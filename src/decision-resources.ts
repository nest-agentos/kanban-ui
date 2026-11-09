import type {KanbanExternalReference,KanbanRecordResource} from '@nestos/kanban/contracts';
import type {KanbanPresentation} from './ports';
import {panelHeader} from './panel-header';
import {escapeHTML,escapeAttr} from './html';

export function decisionResourcesForm(ui:KanbanPresentation,resources?:KanbanRecordResource[],failed=false,preferred?:KanbanExternalReference):string {
    const choices=resources?.map(row=>`<label><input type="checkbox" name="decisionResource" data-group="${escapeAttr(row.group??'')}" value="${escapeAttr(JSON.stringify(row.reference))}">${escapeHTML(row.label)} <small>${escapeHTML(row.reference.id)}</small></label>`).join('');
    const missing=preferred&&!resources?.some(row=>row.reference.system===preferred.system&&row.reference.id===preferred.id);
    const primary=resources?.length?`<label>${escapeHTML(ui.text('primaryProject'))}<select name="primaryResource" required>${missing?`<option selected data-unavailable="true" value="${escapeAttr(JSON.stringify(preferred))}">${escapeHTML(preferred.id)} · ${escapeHTML(ui.text('decisionProjectUnavailable'))}</option>`:''}${resources.map(row=>`<option data-group="${escapeAttr(row.group??'')}" value="${escapeAttr(JSON.stringify(row.reference))}" ${preferred?.system===row.reference.system&&preferred.id===row.reference.id?'selected':''}>${escapeHTML(row.label)} · ${escapeHTML(row.reference.id)}</option>`).join('')}</select></label><fieldset><legend>${escapeHTML(ui.text('secondaryProjects'))}</legend>${choices}</fieldset>`:'';
    return `${panelHeader(ui,ui.text('newDecision'))}<form data-form="decision-conversation"><p>${escapeHTML(ui.text('decisionProjectsHelp'))}</p>
        ${resources===undefined?`<p role="status">${escapeHTML(ui.text(failed?'decisionProjectsFailed':'loading'))}</p>${failed?`<button type="button" data-action="decision-resources-retry">${escapeHTML(ui.text('retry'))}</button>`:''}`:primary||`<p>${escapeHTML(ui.text('decisionProjectsEmpty'))}</p>`}
        <div class="kanban__actions"><button ${resources?.length?'':'disabled'}>${escapeHTML(ui.text('createDecisionSession'))}</button></div></form>`;
}

export function syncDecisionResources(form:HTMLElement):void {
    const primary=form.querySelector<HTMLSelectElement>('[name=primaryResource]');
    if(!primary)return;
    const unavailable=primary.options[primary.selectedIndex]?.dataset.unavailable==='true';
    const submit=form.querySelector<HTMLButtonElement>('button:not([type])');if(submit)submit.disabled=unavailable;
    for(const input of form.querySelectorAll<HTMLInputElement>('[name=decisionResource]')) {
        input.disabled=unavailable||input.value===primary.value||input.dataset.group!==primary.options[primary.selectedIndex]?.dataset.group;
        if(input.disabled)input.checked=false;
    }
}

export function selectedDecisionResources(data:FormData):{resources:KanbanExternalReference[];primaryResource:KanbanExternalReference} {
    const primary=data.get('primaryResource'),values=data.getAll('decisionResource');
    if(!primary||values.length>15)throw Object.assign(new Error('Select decision resources'),{code:'DECISION_PROJECTS_REQUIRED'});
    const primaryResource=JSON.parse(String(primary)) as KanbanExternalReference;
    return {primaryResource,resources:[primaryResource,...values.map(value=>JSON.parse(String(value)) as KanbanExternalReference)]};
}

export function resourceSummary(ui:KanbanPresentation,references:KanbanExternalReference[]=[]):string {
    const labels=references.flatMap(ref=>{const label=ui.resourceLabel?.(ref);return label?[label]:[];});
    return labels.length?`<small class="kanban__resource-summary">${escapeHTML(ui.text('resourceProjects'))} · ${labels.map(escapeHTML).join('、')}</small>`:'';
}
