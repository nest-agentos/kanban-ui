import type {KanbanItem,KanbanTaskProjection} from '@nestos/kanban/contracts';
import type {KanbanPresentation} from './ports';
import {escapeHTML} from './html';
import {date} from './item-summary';
import {kanbanTaskType} from '@nestos/kanban/contracts';
import {taskStatus} from './task-state';
import {resourceSummary} from './decision-resources';

export function itemOverview(ui:KanbanPresentation,item:KanbanItem,task:KanbanTaskProjection,items:Array<{id:string;title:string}>,resources?:readonly import('@nestos/kanban/contracts').KanbanRecordResource[]):string {
    const pending=task.phase==='unknown'&&item.control?`<p>${escapeHTML(ui.text('pendingControl'))} · ${escapeHTML(ui.text('taskAction.'+item.control.action))}</p>`:'';
    return `<section class="kanban__item-overview" aria-label="${escapeHTML(ui.text('taskState'))}">${resourceSummary(ui,item.externalRefs,resources)}${taskStatus(ui,task,items)}${pending}
</section>`;
}

export function itemFacts(ui:KanbanPresentation,item:KanbanItem):string {
    return `<div class="kanban__item-facts"><span>${escapeHTML(ui.text('taskType.'+kanbanTaskType(item)))}</span><span>${escapeHTML(ui.text('owner'))} · <strong>${escapeHTML(kanbanTaskType(item)==='coordination'?ui.text('groupExecution'):item.owner?.id??item.owner?.agentId??ui.text('unassigned'))}</strong></span><span>${escapeHTML(ui.text('itemCreatedAt'))} · ${escapeHTML(date(item.createdAt))}</span><span>${escapeHTML(ui.text('itemUpdatedAt'))} · ${escapeHTML(date(item.updatedAt))}</span></div>`;
}
