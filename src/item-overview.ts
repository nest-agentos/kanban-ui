import type {KanbanItem,KanbanTaskProjection} from '@nestos/kanban/contracts';
import type {KanbanPresentation} from './ports';
import {escapeHTML} from './html';
import {date} from './item-summary';
import {entityTime} from './entity-identity';
import {kanbanTaskType} from '@nestos/kanban/contracts';
import {taskDiagnostic,taskStatus} from './task-state';
import {resourceSummary} from './decision-resources';

export function itemOverview(ui:KanbanPresentation,item:KanbanItem,task:KanbanTaskProjection,items:Array<{id:string;title:string}>,resources?:readonly import('@nestos/kanban/contracts').KanbanRecordResource[]):string {
    const pending=task.phase==='unknown'&&item.control?`<p>${escapeHTML(ui.text('pendingControl'))} · ${escapeHTML(ui.text('taskAction.'+item.control.action))}</p>`:'';
    const decision=item.externalRefs?.some(ref=>ref.system==='nestos-decision-run')?`<button type="button" data-action="view-item-decision">${escapeHTML(ui.text('viewDecision'))}</button>`:'';
    const delivery=kanbanTaskType(item)==='coordination'?'<div data-active-delivery-session></div>':'';
    return `<section class="kanban__item-overview" aria-label="${escapeHTML(ui.text('taskState'))}"><div class="kanban__item-meta">${resourceSummary(ui,item.externalRefs,resources)}${decision}</div><div data-item-diagnostic>${itemOverviewStatus(ui,item,task,items)}</div>${delivery}${pending}
</section>`;
}

export function itemFacts(ui:KanbanPresentation,item:KanbanItem):string {
    return `<div class="kanban__item-facts"><span>${escapeHTML(ui.text('itemCreatedAt'))} · ${escapeHTML(date(item.createdAt))}</span><span>${escapeHTML(ui.text('itemUpdatedAt'))} · ${escapeHTML(date(item.updatedAt))}</span>${kanbanTaskType(item)==='coordination'?'':`<span>${escapeHTML(ui.text('owner'))} · <strong>${escapeHTML(item.owner?.id??item.owner?.agentId??ui.text('unassigned'))}</strong></span>`}</div>`;
}
export function itemHeaderMeta(ui:KanbanPresentation,item:KanbanItem):string {
    return `<span data-item-header-time>${entityTime(ui,item.createdAt,item.updatedAt)}</span><span data-execution-session></span>`;
}

export function itemOverviewStatus(ui:KanbanPresentation,item:KanbanItem,task:KanbanTaskProjection,items:Array<{id:string;title:string}>):string {
    if(kanbanTaskType(item)!=='coordination'){
        const diagnostic=taskDiagnostic(ui,task,items);
        if(task.phase!=='unknown'||task.reason!=='WORK_EXECUTION_UNSETTLED')return diagnostic;
        return `${diagnostic}<button type="button" data-action="refresh">${escapeHTML(ui.text('refreshExecutionStatus'))}</button>`;
    }
    return `<div class="kanban__overall-state" data-management-status><strong>${escapeHTML(ui.text('managementOverallStatus'))}</strong>${taskStatus(ui,task,items)}</div>`;
}
