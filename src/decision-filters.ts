import {decisionFilterStates,type KanbanDecisionFilters,type KanbanRecordResource} from '@nestos/kanban/contracts';
import type {KanbanPresentation} from './ports';
import {sameResource} from './decision-navigation';
import {escapeAttr,escapeHTML} from './html';
import {button} from './view';

function checklist(ui:KanbanPresentation,key:string,action:string,options:Array<{value:string;label:string;checked:boolean}>):string {
    const count=options.filter(option=>option.checked).length;
    return `<details data-popover class="kanban__filter-checklist"><summary>${escapeHTML(ui.text(key))}${count?' · '+count:''}</summary>
        <div class="kanban__filter-options"><div role="group" aria-label="${escapeAttr(ui.text(key))}">${options.map(option=>
            `<label><input type="checkbox" value="${escapeAttr(option.value)}"${option.checked?' checked':''}>${escapeHTML(option.label)}</label>`).join('')}</div>
        ${button(ui,action,'decisionFilters.apply')}</div></details>`;
}

export function decisionFiltersView(ui:KanbanPresentation,filters:KanbanDecisionFilters,catalog?:KanbanRecordResource[],hasProjects=false):string {
    const projects=[...catalog??[]];
    for(const reference of filters.resources??[])if(!projects.some(project=>sameResource(project.reference,reference)))
        projects.push({reference,label:ui.text('projectReferenceUnavailable')});
    const projectFilter=catalog?checklist(ui,'decisionProjectFilter','decision-filter-projects',projects.map(project=>({
        value:JSON.stringify(project.reference),label:project.label,checked:!!filters.resources?.some(ref=>sameResource(project.reference,ref))}))):
        hasProjects?button(ui,'refresh','projectNamesUnavailable'):'';
    const statuses:Array<{value:string;label:string;checked:boolean}>=decisionFilterStates.map(value=>({
        value,label:ui.text(value==='attention'?'decisionFilters.attention':'decisionTable.state.'+value),checked:!!filters.states?.includes(value),
    }));
    statuses.push({value:'include-archived',label:ui.text('decisionFilters.includeArchived'),checked:!!filters.includeArchived});
    return projectFilter+checklist(ui,'decisionFilters.status','decision-filter-states',statuses);
}
