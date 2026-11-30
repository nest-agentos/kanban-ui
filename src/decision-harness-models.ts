import type {KanbanHarnessStage,KanbanStageHarnessModels,KanbanHarnessModel,KanbanHarnessModelSelection} from '@nestos/kanban/contracts';
import type {KanbanPresentation} from './ports';
import {decisionFailure} from './decision-conversations';
import {escapeAttr,escapeHTML} from './html';

const stages=['decision','coordination','execution'] as const;
type Lookup=(projectId:string,profileId:string)=>Promise<KanbanHarnessModel[]>;

export function bindDecisionHarnessModels(form:HTMLFormElement,ui:KanbanPresentation,lookup:Lookup,initial?:KanbanStageHarnessModels):void {
    const requests=new Map<string,Promise<KanbanHarnessModel[]>>(),updates=new Map<KanbanHarnessStage,number>();
    const project=form.querySelector<HTMLSelectElement>('[name=primaryResource]')!;
    const details=form.querySelector<HTMLDetailsElement>('[data-decision-models]');
    const refresh=async(stage:KanbanHarnessStage,selected?:KanbanHarnessModelSelection)=>{
        const slot=form.querySelector<HTMLElement>('[data-harness-models='+stage+']');
        const profile=form.querySelector<HTMLSelectElement>('[name=harness-'+stage+']')?.value;
        if(!slot)return;
        const token=(updates.get(stage)??0)+1;updates.set(stage,token);
        slot.replaceChildren();slot.removeAttribute('aria-busy');
        if(!profile||!project.value||project.selectedOptions[0]?.dataset.unavailable==='true')return;
        if(selected)renderModelFields(slot,ui,stage,[],selected);
        if(details&&!details.open)return;
        const projectId=(JSON.parse(project.value) as {id:string}).id,key=JSON.stringify([projectId,profile]);
        const pending=requests.get(key)??lookup(projectId,profile);
        requests.set(key,pending);
        const status=document.createElement('small');
        status.setAttribute('role','status');status.textContent=ui.text('loading');slot.append(status);
        slot.setAttribute('aria-busy','true');
        try {
            const models=await pending;
            if(form.isConnected&&updates.get(stage)===token)renderModelFields(slot,ui,stage,models,selected);
        }catch(error){
            if(requests.get(key)===pending)requests.delete(key);
            if(form.isConnected&&updates.get(stage)===token)status.textContent=decisionFailure(ui,(error as {code?:string})?.code??'KANBAN_HARNESS_MODEL_UNAVAILABLE');
        }finally{if(updates.get(stage)===token)slot.removeAttribute('aria-busy');}
    };
    const updateAll=(values?:KanbanStageHarnessModels)=>{for(const stage of stages)void refresh(stage,values?.[stage]);};
    form.addEventListener('change',event=>{
        const name=(event.target as HTMLSelectElement).name;
        if(name==='primaryResource')updateAll(selectedDecisionHarnessModels(new FormData(form)));
        else for(const stage of stages)if(name==='harness-'+stage)void refresh(stage);
    });
    details?.addEventListener('toggle',()=>{if(details.open)updateAll(selectedDecisionHarnessModels(new FormData(form)));});
    updateAll(initial);
}
function renderModelFields(slot:HTMLElement,ui:KanbanPresentation,stage:KanbanHarnessStage,models:KanbanHarnessModel[],selected?:KanbanHarnessModelSelection):void {
    if(!models.length&&!selected){slot.replaceChildren();return;}
    const choices=models.map(({id,label})=>({id,label}));
    slot.innerHTML=selectionField(ui,'harnessModel','harness-model-'+stage,choices,selected?.modelId)+'<span class="kanban__harness-models" data-harness-effort></span>';
    const model=slot.querySelector<HTMLSelectElement>('select')!,effort=slot.querySelector<HTMLElement>('[data-harness-effort]')!;
    const update=(id?:string)=>{
        const levels=models.find(row=>row.id===model.value)?.reasoningEfforts??[];
        effort.innerHTML=levels.length||id?selectionField(ui,'harnessEffort','harness-effort-'+stage,levels,id):'';
    };
    model.addEventListener('change',()=>update());
    update(selected?.reasoningEffort);
}
function selectionField(ui:KanbanPresentation,label:string,name:string,choices:{id:string;label:string}[],selected?:string):string {
    const options=[{id:'',label:ui.text('harnessDefault')},...choices];
    const removed=selected&&!options.some(row=>row.id===selected);
    const text=escapeAttr(ui.text(label));
    return `<select name="${escapeAttr(name)}" aria-label="${text}" title="${text}">${options.map(({id,label})=>
        `<option value="${escapeAttr(id)}"${id===selected?' selected':''}>${escapeHTML(label)}</option>`).join('')}${removed?
        `<option value="${escapeAttr(selected)}" selected>${escapeHTML(selected)} · ${escapeHTML(ui.text('harnessUnavailable'))}</option>`:''}</select>`;
}
export function selectedDecisionHarnessModels(data:FormData):KanbanStageHarnessModels|undefined {
    const entries=stages.flatMap(stage=>{
        const modelId=data.get('harness-model-'+stage),reasoningEffort=data.get('harness-effort-'+stage);
        return modelId?[[stage,{modelId:String(modelId),...(reasoningEffort?{reasoningEffort:String(reasoningEffort)}:{})}]]:[];
    });
    return entries.length?Object.fromEntries(entries):undefined;
}
