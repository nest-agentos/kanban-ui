import {extractManualChecklist,manualChecklistText,parseManualChecklist} from './manual-checklist';
import type {KanbanClient,KanbanProjectRecord,KanbanRecurrence,KanbanRequest} from '@nestos/kanban/contracts';
import type {KanbanPresentation} from './ports';
import {escapeAttr,escapeHTML} from './html';
import {randomUUID} from './random';

function inputTime(value:number):string {
    const date=new Date(value);return new Date(value-date.getTimezoneOffset()*60000).toISOString().slice(0,16);
}
export function decisionRunMode(ui:KanbanPresentation,config?:KanbanRecurrence,recurringOnly=false,manualStart?:boolean):string {
    const label=(key:string)=>escapeHTML(ui.text('recurrence.'+key));
    const current=config||recurringOnly?'recurring':manualStart?'manual':'once';
    const modes=recurringOnly?['recurring']:manualStart===undefined?['once','recurring']:['once','manual','recurring'];
    const radios=modes.map(value=>`<label><input type="radio" name="decisionRunMode" value="${value}"${value===current?' checked':''}>${label(value)}</label>`).join('');
    return `<fieldset class="kanban__run-mode"><legend>${label('mode')}</legend>${radios}</fieldset>${recurrenceFields(ui,config)}${config?`<p data-recurrence-once-help hidden>${label('onceHelp')}</p>`:''}`;
}

function recurrenceFields(ui:KanbanPresentation,config?:KanbanRecurrence):string {
    const interval=config?.cadence.kind==='interval'?config.cadence.milliseconds/60000:60;
    const calendar=config?.cadence.kind==='calendar'?config.cadence:undefined,zone=config?.timeZone??Intl.DateTimeFormat().resolvedOptions().timeZone;
    const label=(key:string)=>escapeHTML(ui.text('recurrence.'+key));
    const weekdays=[0,1,2,3,4,5,6].map(day=>`<label><input type="checkbox" name="weekday" value="${day}"${!calendar||calendar.weekdays.includes(day)?' checked':''}>${label('weekday.'+day)}</label>`).join('');
    return `<fieldset data-recurrence-fields${config?'':' hidden disabled'}>
        <label>${label('firstLocal')} <input name="firstAt" type="datetime-local" required value="${escapeAttr(inputTime(config?.firstAt??Date.now()+60000))}"></label>
        <label>${label('zone')} <input name="zone" required value="${escapeAttr(zone)}"></label>
        <label>${label('cadence')} <select name="cadence"><option value="interval">${label('interval')}</option><option value="calendar"${calendar?' selected':''}>${label('calendar')}</option></select></label>
        <label>${label('minutes')} <input name="minutes" type="number" min="1" required value="${interval}"></label>
        <div data-recurrence-clock>
            <label>${label('hour')} <input name="hour" type="number" min="0" max="23" value="${calendar?.hour??9}"></label>
            <label>${label('minute')} <input name="minute" type="number" min="0" max="59" value="${calendar?.minute??0}"></label>
        </div>
        <fieldset data-recurrence-weekdays><legend>${label('weekdays')}</legend>${weekdays}</fieldset>
        <label>${label('trigger')} <select name="trigger"><option value="fixed">${label('fixed')}</option><option value="after-settlement"${config?.trigger==='after-settlement'?' selected':''}>${label('afterSettlement')}</option></select></label>
        <label>${label('concurrency')} <input name="concurrency" type="number" min="1" max="20" value="${config?.maxConcurrency??1}"></label>
    </fieldset>`;
}

export function syncDecisionRunMode(form:HTMLElement):void {
    const fields=form.querySelector<HTMLFieldSetElement>('[data-recurrence-fields]');
    if(!fields)return;
    const mode=form.querySelector<HTMLInputElement>('input[name=decisionRunMode]:checked')?.value
        ??form.querySelector<HTMLSelectElement>('select[name=decisionRunMode]')?.value;
    const periodic=mode==='recurring';
    fields.hidden=fields.disabled=!periodic;
    const help=form.querySelector<HTMLElement>('[data-recurrence-once-help]');
    if(help)help.hidden=periodic;
    const calendar=fields.querySelector<HTMLSelectElement>('[name=cadence]')!.value==='calendar';
    const minutes=fields.querySelector<HTMLInputElement>('[name=minutes]')!;
    minutes.disabled=minutes.closest('label')!.hidden=calendar;
    const clock=fields.querySelector<HTMLElement>('[data-recurrence-clock]')!;
    clock.hidden=!calendar;
    for(const input of clock.querySelectorAll('input'))input.disabled=!calendar;
    fields.querySelector<HTMLElement>('[data-recurrence-weekdays]')!.hidden=!calendar;
    const concurrency=fields.querySelector<HTMLInputElement>('[name=concurrency]')!;
    const serial=fields.querySelector<HTMLSelectElement>('[name=trigger]')!.value==='after-settlement';
    if(serial)concurrency.value='1';
    concurrency.readOnly=serial;
}

export function readDecisionRecurrence(data:FormData,state:KanbanRecurrence['state']='active'):KanbanRecurrence|null {
    if(data.get('decisionRunMode')!=='recurring')return null;
    const cadence=data.get('cadence')==='calendar'
        ?{kind:'calendar' as const,hour:Number(data.get('hour')),minute:Number(data.get('minute')),weekdays:data.getAll('weekday').map(Number)}
        :{kind:'interval' as const,milliseconds:Number(data.get('minutes'))*60000};
    const manualChecklist=parseManualChecklist(String(data.get('manualChecklist')??''));
    return {state,firstAt:new Date(String(data.get('firstAt'))).getTime(),timeZone:String(data.get('zone')),cadence,...(manualChecklist.length?{manualChecklist}:{}),
        trigger:data.get('trigger')==='after-settlement'?'after-settlement':'fixed',maxConcurrency:Number(data.get('concurrency'))};
}

export function recurrenceView(ui:KanbanPresentation,record:KanbanProjectRecord):string {
    const value=record.recurrence,editable=record.status==='confirmed'&&record.archivedAt===undefined&&record.deletedAt===undefined;
    const next=value?.state==='active'?(record.recurrenceNextAt===undefined?ui.text('recurrence.nextUnavailable'):new Date(record.recurrenceNextAt).toLocaleString()):'';
    const state=value?ui.text('recurrence.recurring')+' · '+ui.text('recurrence.state.'+value.state):ui.text(record.manualStart?'recurrence.manual':'recurrence.once');
    const actions=editable?`<button type="button" data-action="recurrence-edit">${escapeHTML(ui.text('recurrence.editMode'))}</button>${value?`<button type="button" data-action="recurrence-${value.state==='active'?'pause':'resume'}">${escapeHTML(ui.text('recurrence.'+(value.state==='active'?'pause':'resume')))}</button>${value.state!=='stopped'?`<button type="button" data-action="recurrence-stop">${escapeHTML(ui.text('recurrence.stop'))}</button>`:''}`:''}`:'';
    const code=record.recurrenceAdmissionCode;
    const notice=code?ui.text('errors.'+code):'';
    return `<section data-recurrence><h4>${escapeHTML(ui.text('recurrence.mode'))}</h4><p>${escapeHTML(state)}${next?' · '+escapeHTML(ui.text('recurrence.next'))+' '+escapeHTML(next):''}</p>${code?`<p role="status">${escapeHTML(notice.endsWith(code)?code:notice)}</p>`: ''}<div class="kanban__actions">${actions}${editable&&value?.state==='active'&&value.manualChecklist?.length?`<button type="button" data-action="recurrence-rebuild">${escapeHTML(ui.text('recurrence.rebuild'))}</button>`:''}</div>${value?.manualChecklist?`<p>${escapeHTML(ui.text('recurrence.checklistSummary',{count:value.manualChecklist.length}))}</p>`:''}<section data-recurrence-editor></section></section>`;
}
export function recurrenceReceipts(ui:KanbanPresentation,view:import('@nestos/kanban/contracts').KanbanItemOperations):string {
    const entries=receiptEntries(view);
    if(!entries.length)return `<p role="status">${escapeHTML(receiptCode(view)??ui.text('recurrence.noReceipts'))}</p>`;
    return `<ul>${entries.map(row=>`<li>${escapeHTML(row.label)} · ${escapeHTML(ui.text('operationState.'+row.state))}${row.code?' · '+escapeHTML(row.code):''}${row.summary?' · '+escapeHTML(row.summary):''}</li>`).join('')}</ul>`;
}
function receiptCode(view:import('@nestos/kanban/contracts').KanbanItemOperations):string|undefined {
    return view.code??view.plugins?.map(row=>receiptCode(row.view)).find(Boolean)??view.scopes?.map(row=>receiptCode(row.view)).find(Boolean);
}
function receiptEntries(view:import('@nestos/kanban/contracts').KanbanItemOperations,prefix=''):import('@nestos/kanban/contracts').KanbanItemOperation[] {
    const own=[...view.operations,...view.history??[]].map(row=>prefix?{...row,label:prefix+' · '+row.label}:row);
    return [...own,...view.plugins?.flatMap(row=>receiptEntries(row.view,prefix?prefix+' · '+row.label:row.label))??[],...view.scopes?.flatMap(row=>receiptEntries(row.view,prefix?prefix+' · '+row.label:row.label))??[]];
}
function checklistFields(ui:KanbanPresentation,record:KanbanProjectRecord):string {
    return `<label>${escapeHTML(ui.text('recurrence.checklist'))}<textarea name="manualChecklist" rows="6" placeholder="${escapeAttr(ui.text('recurrence.checklistPlaceholder'))}">${escapeHTML(manualChecklistText(record.recurrence?.manualChecklist??[]))}</textarea></label>
        <button type="button" data-checklist-extract>${escapeHTML(ui.text('recurrence.checklistExtract'))}</button><div data-checklist-preview aria-live="polite"></div>`;
}
export class DecisionRecurrenceEditor {
    private request?:KanbanRequest;
    private saving=false;
    private requestBoard?:string;
    get pending():boolean {return this.request!==undefined;}
    constructor(private readonly service:KanbanClient,private readonly ui:KanbanPresentation,private readonly dirty:(value:boolean)=>void,
        private readonly changed:()=>Promise<void>,private readonly failure:(error:unknown,id:string,started:number)=>void,
        private readonly refreshFailure:(error:unknown,id:string,started:number)=>void=failure){}
    open(element:HTMLElement,record:KanbanProjectRecord,boardId:string):void {
        if(this.request)throw Object.assign(Error('Pending write'),{code:'WRITE_OUTCOME_UNKNOWN'});
        element.innerHTML=`<form data-recurrence-form>${decisionRunMode(this.ui,record.recurrence)}${record.recurrence?checklistFields(this.ui,record):''}<div class="kanban__actions"><button type="submit">${escapeHTML(this.ui.text('save'))}</button><button type="button" data-recurrence-close>${escapeHTML(this.ui.text('cancel'))}</button></div><p role="alert" hidden></p></form>`;
        const form=element.querySelector('form')!;
        syncDecisionRunMode(form);
        this.bindChecklist(form,record);
        form.onchange=()=>{syncDecisionRunMode(form);this.dirty(true);};
        form.querySelector<HTMLButtonElement>('[data-recurrence-close]')!.onclick=()=>{if(this.request||this.saving)return;element.replaceChildren();this.dirty(false);};
        form.onsubmit=event=>{event.preventDefault();event.stopPropagation();void this.save(form,record,boardId);};
    }
    private bindChecklist(form:HTMLFormElement,record:KanbanProjectRecord):void {
        const input=form.querySelector<HTMLTextAreaElement>('[name=manualChecklist]');
        const preview=form.querySelector<HTMLElement>('[data-checklist-preview]');
        if(!input||!preview)return;
        const render=()=>{
            try{
                const rows=parseManualChecklist(input.value);
                preview.innerHTML=rows.length?`<p>${escapeHTML(this.ui.text('recurrence.checklistSummary',{count:rows.length}))}</p><ol>${rows.map(row=>`<li><strong>${escapeHTML(row.title)}</strong> · ${escapeHTML(row.acceptance)}</li>`).join('')}</ol>`:'';
            }catch(error){preview.textContent=this.ui.text('errors.'+(error as {code:string}).code);}
        };
        input.oninput=()=>{this.dirty(true);render();};
        form.querySelector<HTMLButtonElement>('[data-checklist-extract]')!.onclick=()=>{
            input.value=manualChecklistText(extractManualChecklist(record.content));
            this.dirty(true);render();
        };
        render();
    }
    async rebuild(boardId:string,record:KanbanProjectRecord):Promise<void> {
        if(this.saving)return;
        if(this.request&&(this.requestBoard!==boardId||this.request.command.type!=='rebuild-record-recurrence'||this.request.command.recordId!==record.id))throw Object.assign(Error('Pending write'),{code:'WRITE_OUTCOME_UNKNOWN'});
        const started=Date.now(),operationId=this.request?.operationId??randomUUID();
        this.saving=true;
        try{
            if(!this.request){
                const board=await this.service.read(boardId);
                this.requestBoard=boardId;
                this.request={operationId,expectedRevision:board.revision,command:{type:'rebuild-record-recurrence',recordId:record.id,configRevision:record.recurrenceRevision!}};
            }
            await this.service.execute(boardId,this.request);
            this.request=undefined;
        }catch(error){
            if((error as {outcome?:string}).outcome!=='unknown')this.request=undefined;
            this.failure(error,operationId,started);throw error;
        }finally{this.saving=false;}
        try{await this.changed();}catch(error){this.refreshFailure(error,operationId,started);}
    }
    async control(boardId:string,record:Pick<KanbanProjectRecord,'id'|'revision'|'recurrence'>,state:KanbanRecurrence['state']):Promise<void> {
        const command=this.request?.command;
        const recurrence=command?.type==='configure-record-recurrence'?command.recurrence:record.recurrence;
        if(!recurrence)return;
        await this.write(boardId,record,{...recurrence,state});
    }
    private async save(form:HTMLFormElement,record:KanbanProjectRecord,boardId:string):Promise<void> {
        try{
            const recurrence=this.request?.command.type==='configure-record-recurrence'
                ?this.request.command.recurrence:readDecisionRecurrence(new FormData(form),record.recurrence?.state);
            await this.write(boardId,record,recurrence);
        }catch(error){const alert=form.querySelector<HTMLElement>('[role=alert]');if(alert){const code=(error as {code?:string}).code??'RECURRENCE_SAVE_FAILED',text=this.ui.text('errors.'+code);alert.textContent=text.endsWith(code)?code:text;alert.hidden=false;}
            if(this.request)for(const field of form.querySelectorAll<HTMLInputElement|HTMLSelectElement|HTMLButtonElement>('input,select,[data-recurrence-close]'))field.disabled=true;}
    }
    private async write(boardId:string,record:Pick<KanbanProjectRecord,'id'|'revision'>,recurrence:KanbanRecurrence|null):Promise<void> {
        if(this.saving)return;
        this.saving=true;
        const started=Date.now();let operationId=this.request?.operationId??randomUUID();
        try{
            if(this.request){const command=this.request.command;if(this.requestBoard!==boardId||command.type!=='configure-record-recurrence'||command.recordId!==record.id||JSON.stringify(command.recurrence)!==JSON.stringify(recurrence))throw Object.assign(Error('Pending write'),{code:'WRITE_OUTCOME_UNKNOWN',outcome:'unknown'});}
            if(!this.request){const board=await this.service.read(boardId);this.requestBoard=boardId;this.request={operationId,expectedRevision:board.revision,command:{type:'configure-record-recurrence',recordId:record.id,expectedRecordRevision:record.revision,recurrence}};}
            operationId=this.request.operationId;await this.service.execute(boardId,this.request);this.request=undefined;this.dirty(false);
            try{this.ui.log?.({operationId,stage:'ui.record.recurrence.save',result:'success',durationMs:Date.now()-started});}catch{/* Diagnostics cannot change the saved result. */}
        }catch(error){this.failure(error,operationId,started);if((error as {outcome?:string}).outcome!=='unknown')this.request=undefined;throw error;}
        finally{this.saving=false;}
        try{await this.changed();}catch(error){this.refreshFailure(error,operationId,started);}
    }
}
