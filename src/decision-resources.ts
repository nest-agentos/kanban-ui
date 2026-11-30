import type {KanbanBoardSettingsCatalog,KanbanRecordConversation,KanbanTaskRecovery,KanbanStageHarnesses,KanbanDecisionModule,KanbanExternalReference,KanbanRecordResource} from '@nestos/kanban/contracts';
import type {KanbanPresentation} from './ports';
import {decisionRunMode,syncDecisionRunMode} from './decision-recurrence';
import {decisionFailure} from './decision-conversations';
import {panelHeader} from './panel-header';
import {escapeHTML,escapeAttr} from './html';

export function decisionHarnessDraft(catalog?:KanbanBoardSettingsCatalog,
    frozen?:Pick<KanbanRecordConversation,'harnesses'|'harnessModels'>):Pick<KanbanRecordConversation,'harnesses'|'harnessModels'> {
    if(frozen)return {harnesses:frozen.harnesses,harnessModels:frozen.harnessModels};
    return {harnesses:catalog?.harnessDefaults?.harnesses,harnessModels:catalog?.harnessDefaults?.models};
}

export function decisionResourcesForm(ui:KanbanPresentation,resources?:KanbanRecordResource[],failed=false,preferred?:KanbanExternalReference,modules:readonly KanbanDecisionModule[]=[],recurringOnly=false,sourceLocked=false,selectedModules?:readonly string[],harnessCatalog?:KanbanBoardSettingsCatalog,harnesses?:KanbanStageHarnesses,manualStart=false):string {
    const choices=resources?.map(row=>`<label><input type="checkbox" name="decisionResource" data-group="${escapeAttr(row.group??'')}" data-label="${escapeAttr(row.label)}" value="${escapeAttr(JSON.stringify(row.reference))}">${escapeHTML(row.label)} <small>${escapeHTML(row.reference.id)}</small><small data-resource-unavailable hidden>${escapeHTML(ui.text('secondaryProjectOtherCell'))}</small></label>`).join('');
    const missing=preferred&&!resources?.some(row=>row.reference.system===preferred.system&&row.reference.id===preferred.id);
    const primaryOptions=sourceLocked?resources?.filter(row=>row.reference.system===preferred?.system&&row.reference.id===preferred.id):resources;
    const secondary=resources?.length?multiselectField(ui,ui.text('secondaryProjects'),choices??''):'';
    const primary=resources?.length?`<label>${escapeHTML(ui.text('primaryProject'))}<select name="primaryResource" required>${missing?`<option selected data-unavailable="true" value="${escapeAttr(JSON.stringify(preferred))}">${escapeHTML(preferred.id)} · ${escapeHTML(ui.text('decisionProjectUnavailable'))}</option>`:''}${primaryOptions?.map(row=>`<option data-group="${escapeAttr(row.group??'')}" value="${escapeAttr(JSON.stringify(row.reference))}" ${preferred?.system===row.reference.system&&preferred.id===row.reference.id?'selected':''}>${escapeHTML(row.label)} · ${escapeHTML(row.reference.id)}</option>`).join('')}</select></label>`:'';
    const harnessFields=decisionHarnessFields(harnessCatalog,harnesses,undefined,true,true);
    const details=resources?.length?`${secondary}${decisionModuleChoices(ui,modules,selectedModules??(ui.defaultDecisionModuleId?[ui.defaultDecisionModuleId]:[]))}
        ${decisionRunMode(ui,undefined,recurringOnly,manualStart)}
        ${harnessFields?`<details class="kanban__decision-models" data-decision-models><summary>${escapeHTML(ui.text('decisionSessionModels'))}</summary>${harnessFields}</details>`:''}`:'';
    return `${panelHeader(ui,ui.text(recurringOnly?'newLoopDecision':'newDecision'))}<form data-form="decision-conversation"><p class="kanban__form-hint">${escapeHTML(ui.text(sourceLocked?'loopSourceHelp':'decisionProjectsHelp'))}</p>
        ${resources===undefined?`<p role="status">${escapeHTML(ui.text(failed?'decisionProjectsFailed':'loading'))}</p>${failed?`<button type="button" data-action="decision-resources-retry" data-recurring-only="${recurringOnly}">${escapeHTML(ui.text('retry'))}</button>`:''}`:primary||`<p>${escapeHTML(ui.text('decisionProjectsEmpty'))}</p>`}
        ${details}
        <div class="kanban__actions kanban__decision-submit"><button class="kanban__primary" ${resources?.length?'':'disabled'}>${escapeHTML(ui.text('createDecisionSession'))}</button></div></form>`;
}

export function decisionHarnessRecoveryForm(ui:KanbanPresentation,conversation:KanbanRecordConversation,catalog:KanbanBoardSettingsCatalog):string {
    return `${panelHeader(ui,ui.text('reselectDecisionHarness'))}<form data-form="decision-harness-recovery">
        <p role="alert">${escapeHTML(decisionFailure(ui,conversation.code??'KANBAN_HARNESS_UNAVAILABLE'))}</p>
        ${decisionHarnessFields(catalog,conversation.harnesses,['decision'])}
        <button>${escapeHTML(ui.text('retry'))}</button></form>`;
}

export function taskHarnessRecoveryForm(ui:KanbanPresentation,recovery:KanbanTaskRecovery,catalog:KanbanBoardSettingsCatalog):string {
    const selected=recovery.harnessReselection!;
    return `${panelHeader(ui,ui.text('reselectDecisionHarness'))}<form data-form="task-harness-recovery">
        <p role="alert">${escapeHTML(decisionFailure(ui,recovery.code??'KANBAN_HARNESS_UNAVAILABLE'))}</p>
        ${decisionHarnessFields(catalog,{[selected.role]:selected.profileId},[selected.role],false)}
        <button>${escapeHTML(ui.text('retry'))}</button></form>`;
}

function decisionHarnessFields(catalog?:KanbanBoardSettingsCatalog,harnesses?:KanbanStageHarnesses,roles: Array<keyof KanbanStageHarnesses>=['decision','coordination','execution'],allowDefault=true,includeModels=false):string {
    return roles.map(role=>{
        const field=catalog?.fields.find(row=>row.name==='harness-'+role);
        if(!field)return '';
        const selected=harnesses?.[role]??'';
        const choices=field.choices.filter(choice=>allowDefault||choice.value);
        if(selected&&!choices.some(choice=>choice.value===selected))
            choices.push({value:selected,label:selected,disabled:true});
        const select=`<select name="${escapeAttr(field.name)}" aria-label="${escapeAttr(field.label)}"${allowDefault?'':' required'}>${choices.map(choice=>
            `<option value="${escapeAttr(choice.value)}"${choice.value===selected?' selected':''}${choice.disabled?' disabled':''}>${escapeHTML(choice.label)}</option>`).join('')}</select>`;
        return includeModels
            ?`<div class="kanban__harness-row"><span>${escapeHTML(field.label)}</span><div class="kanban__harness-controls">${select}<span class="kanban__harness-models" data-harness-models="${role}"></span></div></div>`
            :`<label>${escapeHTML(field.label)}${select}</label>`;
    }).join('');
}

function multiselectField(ui:KanbanPresentation,label:string,choices:string):string {
    const empty=escapeAttr(ui.text('none'));
    return `<div class="kanban__multiselect-field"><span>${escapeHTML(label)}</span><details class="kanban__multiselect" data-multiselect data-empty-label="${empty}"><summary><span data-multiselect-summary>${escapeHTML(ui.text('none'))}</span></summary><div class="kanban__multiselect-menu">${choices}</div></details></div>`;
}

function decisionModuleChoices(ui:KanbanPresentation,modules:readonly KanbanDecisionModule[],selected:readonly string[]):string {
    if(!modules.length)return '';
    const choices=modules.map(module=>`<label><input type="checkbox" name="decisionModule" data-label="${escapeAttr(module.label)}" value="${escapeAttr(module.id)}"${selected.includes(module.id)?' checked':''}>${escapeHTML(module.label)}${module.description?` <small>${escapeHTML(module.description)}</small>`:''}</label>`).join('');
    return `<input type="hidden" name="decisionModuleCatalog" value="available">${multiselectField(ui,ui.text('decisionModules'),choices)}`;
}

export function syncDecisionResources(form:HTMLElement):void {
    syncDecisionRunMode(form);
    const primary=form.querySelector<HTMLSelectElement>('[name=primaryResource]');
    if(primary){
        const unavailable=primary.options[primary.selectedIndex]?.dataset.unavailable==='true';
        const submit=form.querySelector<HTMLButtonElement>('button:not([type])');if(submit)submit.disabled=unavailable;
        for(const input of form.querySelectorAll<HTMLInputElement>('[name=decisionResource]')) {
            const self=input.value===primary.value, otherCell=input.dataset.group!==primary.options[primary.selectedIndex]?.dataset.group;
            input.closest('label')!.hidden=self;
            const hint=input.closest('label')!.querySelector<HTMLElement>('[data-resource-unavailable]');if(hint)hint.hidden=!otherCell||self;
            input.disabled=unavailable||self||otherCell;
            if(input.disabled)input.checked=false;
        }
    }
    for(const box of form.querySelectorAll<HTMLElement>('[data-multiselect]')){
        const summary=box.querySelector<HTMLElement>('[data-multiselect-summary]');
        if(!summary)continue;
        const labels=[...box.querySelectorAll<HTMLInputElement>('input[type=checkbox]:checked')].map(input=>input.dataset.label??input.value);
        summary.textContent=labels.length?labels.join(', '):(box.dataset.emptyLabel??'');
    }
}

export function selectedDecisionResources(data:FormData):{resources:KanbanExternalReference[];primaryResource:KanbanExternalReference;moduleIds?:string[];harnesses?:KanbanStageHarnesses} {
    const primary=data.get('primaryResource'),values=data.getAll('decisionResource');
    if(!primary||values.length>15)throw Object.assign(new Error('Select decision resources'),{code:'DECISION_PROJECTS_REQUIRED'});
    const primaryResource=JSON.parse(String(primary)) as KanbanExternalReference;
    const moduleIds=data.getAll('decisionModule').map(String);
    const harnesses=Object.fromEntries(['decision','coordination','execution'].flatMap(role=>{
        const id=data.get('harness-'+role);return id?[[role,String(id)]]:[];
    }));
    return {...(Object.keys(harnesses).length?{harnesses}:{}),...(moduleIds.length||data.has('decisionModuleCatalog')?{moduleIds}:{}),primaryResource,resources:[primaryResource,...values.map(value=>JSON.parse(String(value)) as KanbanExternalReference)]};
}

export function resourceSummary(ui:KanbanPresentation,references:KanbanExternalReference[]=[],resources?:readonly KanbanRecordResource[],includeIdentity=false):string {
    const labels=resourceLabels(ui,references,resources);
    return labels.length?`<small class="kanban__resource-summary">${labels.map(row=>`<span title="${escapeAttr(row.id)}">${escapeHTML(includeIdentity?ui.text('recurrence.projectIdentity',{id:row.id,name:row.label}):row.label)}</span>`).join('、')}</small>`:'';
}
export function resourceSortText(ui:KanbanPresentation,references:KanbanExternalReference[]=[],resources?:readonly KanbanRecordResource[]):string {
    return resourceLabels(ui,references,resources).map(row=>row.label).join('、');
}
function resourceLabels(ui:KanbanPresentation,references:KanbanExternalReference[],resources?:readonly KanbanRecordResource[]) {
    const seen=new Set<string>();
    return references.flatMap(ref=>{
        const key=JSON.stringify([ref.system,ref.id]);if(seen.has(key))return [];seen.add(key);
        const label=ui.resourceLabel?ui.resourceLabel(ref,resources):resources?.find(row=>row.reference.system===ref.system&&row.reference.id===ref.id)?.label;
        return label?[{label,id:ref.id,order:ui.resourceOrder?.(ref,references)??0}]:[];
    }).sort((left,right)=>left.order-right.order);

}
