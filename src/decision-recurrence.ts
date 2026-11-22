import type {KanbanClient,KanbanProjectRecord,KanbanRecurrence,KanbanRequest} from '@nestos/kanban/contracts';
import type {KanbanPresentation} from './ports';
import {escapeAttr,escapeHTML} from './html';
import {randomUUID} from './random';

function inputTime(value:number):string {
    const date=new Date(value);return new Date(value-date.getTimezoneOffset()*60000).toISOString().slice(0,16);
}
export function recurrenceView(ui:KanbanPresentation,record:KanbanProjectRecord):string {
    const value=record.recurrence,editable=record.status==='confirmed'&&record.archivedAt===undefined&&record.deletedAt===undefined;
    const next=value?.state==='active'?(record.recurrenceNextAt===undefined?ui.text('recurrence.nextUnavailable'):new Date(record.recurrenceNextAt).toLocaleString()):'';
    const state=value?ui.text('recurrence.state.'+value.state):ui.text('recurrence.state.off');
    const actions=editable?`<button type="button" data-action="recurrence-edit">${escapeHTML(ui.text('recurrence.edit'))}</button>${value?`<button type="button" data-action="recurrence-${value.state==='active'?'pause':'resume'}">${escapeHTML(ui.text('recurrence.'+(value.state==='active'?'pause':'resume')))}</button>${value.state!=='stopped'?`<button type="button" data-action="recurrence-stop">${escapeHTML(ui.text('recurrence.stop'))}</button>`:''}`:''}`:'';
    return `<section data-recurrence><h4>${escapeHTML(ui.text('recurrence.title'))}</h4><p>${escapeHTML(state)}${next?' · '+escapeHTML(ui.text('recurrence.next'))+' '+escapeHTML(next):''}</p><div class="kanban__actions">${actions}</div><section data-recurrence-editor></section></section>`;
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
export class DecisionRecurrenceEditor {
    private request?:KanbanRequest;
    constructor(private readonly service:KanbanClient,private readonly ui:KanbanPresentation,private readonly dirty:(value:boolean)=>void,
        private readonly changed:()=>Promise<void>,private readonly failure:(error:unknown,id:string,started:number)=>void,
        private readonly refreshFailure:(error:unknown,id:string,started:number)=>void=failure){}
    open(element:HTMLElement,record:KanbanProjectRecord,boardId:string):void {
        if(this.request)throw Object.assign(Error('Pending write'),{code:'WRITE_OUTCOME_UNKNOWN'});
        const config=record.recurrence,interval=config?.cadence.kind==='interval'?config.cadence.milliseconds/60000:60;
        const calendar=config?.cadence.kind==='calendar'?config.cadence:undefined,zone=config?.timeZone??Intl.DateTimeFormat().resolvedOptions().timeZone;
        const label=(key:string)=>escapeHTML(this.ui.text('recurrence.'+key));
        const weekdays=[0,1,2,3,4,5,6].map(day=>`<label><input type="checkbox" name="weekday" value="${day}"${!calendar||calendar.weekdays.includes(day)?' checked':''}>${label('weekday.'+day)}</label>`).join('');
        element.innerHTML=`<form data-recurrence-form><label>${label('firstLocal')} <input name="firstAt" type="datetime-local" required value="${escapeAttr(inputTime(config?.firstAt??Date.now()+60000))}"></label><label>${label('zone')} <input name="zone" required value="${escapeAttr(zone)}"></label><label>${label('cadence')} <select name="cadence"><option value="interval">${label('interval')}</option><option value="calendar"${calendar?' selected':''}>${label('calendar')}</option></select></label><label>${label('minutes')} <input name="minutes" type="number" min="1" value="${interval}"></label><label>${label('hour')} <input name="hour" type="number" min="0" max="23" value="${calendar?.hour??9}"></label><label>${label('minute')} <input name="minute" type="number" min="0" max="59" value="${calendar?.minute??0}"></label><fieldset><legend>${label('weekdays')}</legend>${weekdays}</fieldset><label>${label('trigger')} <select name="trigger"><option value="fixed">${label('fixed')}</option><option value="after-settlement"${config?.trigger==='after-settlement'?' selected':''}>${label('afterSettlement')}</option></select></label><label>${label('concurrency')} <input name="concurrency" type="number" min="1" max="20" value="${config?.maxConcurrency??1}"></label><div class="kanban__actions"><button type="submit">${escapeHTML(this.ui.text('save'))}</button><button type="button" data-recurrence-close>${escapeHTML(this.ui.text('cancel'))}</button></div><p role="alert" hidden></p></form>`;
        const form=element.querySelector('form')!,showCadence=()=>{
            const calendar=form.querySelector<HTMLSelectElement>('[name=cadence]')!.value==='calendar';
            form.querySelector<HTMLInputElement>('[name=minutes]')!.closest('label')!.hidden=calendar;
            for(const name of ['hour','minute'])form.querySelector<HTMLInputElement>(`[name=${name}]`)!.closest('label')!.hidden=!calendar;
            form.querySelector('fieldset')!.hidden=!calendar;
        };
        showCadence();form.onchange=()=>{showCadence();this.dirty(true);};
        form.querySelector<HTMLButtonElement>('[data-recurrence-close]')!.onclick=()=>{if(this.request)return;element.replaceChildren();this.dirty(false);};
        form.onsubmit=event=>{event.preventDefault();event.stopPropagation();void this.save(form,record,boardId);};
    }
    async control(boardId:string,record:KanbanProjectRecord,state:KanbanRecurrence['state']):Promise<void> {
        if(!record.recurrence)return;
        await this.write(boardId,record,{...record.recurrence,state});
    }
    private async save(form:HTMLFormElement,record:KanbanProjectRecord,boardId:string):Promise<void> {
        const data=new FormData(form),cadence=data.get('cadence')==='calendar'
            ?{kind:'calendar' as const,hour:Number(data.get('hour')),minute:Number(data.get('minute')),weekdays:data.getAll('weekday').map(Number)}
            :{kind:'interval' as const,milliseconds:Number(data.get('minutes'))*60000};
        const frozen=this.request?.command.type==='configure-record-recurrence'?this.request.command.recurrence:undefined;
        const recurrence:KanbanRecurrence=frozen??{state:record.recurrence?.state??'active',firstAt:new Date(String(data.get('firstAt'))).getTime(),timeZone:String(data.get('zone')),cadence,trigger:data.get('trigger')==='after-settlement'?'after-settlement':'fixed',maxConcurrency:Number(data.get('concurrency'))};
        try{await this.write(boardId,record,recurrence);}catch(error){const alert=form.querySelector<HTMLElement>('[role=alert]');if(alert){const code=(error as {code?:string}).code??'RECURRENCE_SAVE_FAILED',text=this.ui.text('errors.'+code);alert.textContent=text.endsWith(code)?code:text;alert.hidden=false;}
            if(this.request)for(const field of form.querySelectorAll<HTMLInputElement|HTMLSelectElement|HTMLButtonElement>('input,select,[data-recurrence-close]'))field.disabled=true;}
    }
    private async write(boardId:string,record:KanbanProjectRecord,recurrence:KanbanRecurrence):Promise<void> {
        const started=Date.now();let operationId=this.request?.operationId??randomUUID();
        try{
            if(this.request){const command=this.request.command;if(command.type!=='configure-record-recurrence'||command.recordId!==record.id||JSON.stringify(command.recurrence)!==JSON.stringify(recurrence))throw Object.assign(Error('Pending write'),{code:'WRITE_OUTCOME_UNKNOWN',outcome:'unknown'});}
            if(!this.request){const board=await this.service.read(boardId);this.request={operationId,expectedRevision:board.revision,command:{type:'configure-record-recurrence',recordId:record.id,expectedRecordRevision:record.revision,recurrence}};}
            operationId=this.request.operationId;await this.service.execute(boardId,this.request);this.request=undefined;this.dirty(false);
            try{this.ui.log?.({operationId,stage:'ui.record.recurrence.save',result:'success',durationMs:Date.now()-started});}catch{/* Diagnostics cannot change the saved result. */}
        }catch(error){this.failure(error,operationId,started);if((error as {outcome?:string}).outcome!=='unknown')this.request=undefined;throw error;}
        try{await this.changed();}catch(error){this.refreshFailure(error,operationId,started);}
    }
}
