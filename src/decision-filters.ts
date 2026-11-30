import {decisionFilterStates,type DecisionFilterState,type KanbanDecisionFilters,type KanbanRecordResource} from '@nestos/kanban/contracts';
import type {KanbanPresentation} from './ports';
import {sameResource} from './decision-navigation';
import {escapeAttr,escapeHTML} from './html';
import {button} from './view';

const statusGroups = {
    active:['waiting','running','needs-action','checking','waiting-verification','cancelling'],
    ended:['completed','cancelled','failed','rejected','superseded'],
} as const;

export function endedDecisionFilter(states?:readonly DecisionFilterState[]):boolean {
    const ended:readonly DecisionFilterState[]=statusGroups.ended;
    return !!states?.length&&states.every(state=>ended.includes(state));
}

function checklist(ui:KanbanPresentation,key:string,action:string,options:Array<{value:string;label:string;checked:boolean}>):string {
    const count=options.filter(option=>option.checked).length;
    const bulk=options.filter(option=>option.value!=='include-archived');
    const keyAll=bulk.every(option=>option.checked)?'decisionFilters.clearAll':'decisionFilters.selectAll';
    const presets=action==='decision-filter-states'?Object.keys(statusGroups).map(group=>`<button type="button" data-action="decision-filter-status-group" data-status-group="${group}">${escapeHTML(ui.text('decisionFilters.group.'+group))}</button>`).join(''):'';
    return `<details data-popover class="kanban__filter-checklist"><summary>${escapeHTML(ui.text(key))}${count&&count!==bulk.length?' · '+count:''}</summary>
        <div class="kanban__filter-options">${bulk.length?button(ui,'decision-filter-toggle-all',keyAll):''}${presets}<div role="group" aria-label="${escapeAttr(ui.text(key))}">${options.map(option=>
            `<label><input type="checkbox" value="${escapeAttr(option.value)}"${option.checked?' checked':''}>${escapeHTML(option.label)}</label>`).join('')}</div>
        ${button(ui,action,'decisionFilters.apply')}</div></details>`;
}

export function decisionFiltersView(ui:KanbanPresentation,filters:KanbanDecisionFilters,catalog?:KanbanRecordResource[],hasProjects=false):string {
    const projects=[...catalog??[]];
    for(const reference of filters.resources??[])if(!projects.some(project=>sameResource(project.reference,reference)))
        projects.push({reference,label:ui.text('projectReferenceUnavailable')});
    const projectFilter=catalog?checklist(ui,'decisionProjectFilter','decision-filter-projects',projects.map(project=>({
        value:JSON.stringify(project.reference),label:project.label,checked:!filters.resources?.length||filters.resources.some(ref=>sameResource(project.reference,ref))}))):
        hasProjects?button(ui,'refresh','projectNamesUnavailable'):'';
    const statuses:Array<{value:string;label:string;checked:boolean}>=decisionFilterStates.map(value=>({
        value,label:ui.text(value==='attention'?'decisionFilters.attention':'decisionTable.state.'+value),checked:!filters.states?.length||filters.states.includes(value),
    }));
    statuses.push({value:'include-archived',label:ui.text('decisionFilters.includeArchived'),checked:!!filters.includeArchived});
    return projectFilter+checklist(ui,'decisionFilters.status','decision-filter-states',statuses);
}

export function syncFilterSelection(ui:KanbanPresentation,details:HTMLElement,toggle=false):void {
    const button=details.querySelector<HTMLButtonElement>('[data-action=decision-filter-toggle-all]');
    if(!button)return;
    const inputs=[...details.querySelectorAll<HTMLInputElement>('input[type=checkbox]:not([value=include-archived])')];
    if(toggle){
        const checked=!inputs.every(input=>input.checked);
        for(const input of inputs)input.checked=checked;
    }
    button.textContent=ui.text(inputs.every(input=>input.checked)?'decisionFilters.clearAll':'decisionFilters.selectAll');
}

export function selectDecisionStatusGroup(details:HTMLElement,group:string|undefined):boolean {
    if(group!=='active'&&group!=='ended')return false;
    const values:readonly string[]=statusGroups[group];
    for(const input of details.querySelectorAll<HTMLInputElement>('input[type=checkbox]:not([value=include-archived])'))
        input.checked=values.includes(input.value);
    return true;
}
