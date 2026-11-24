import type {KanbanBoardSummary,KanbanProjectRecord,KanbanRecordExecution} from '@nestos/kanban/contracts';
import type {KanbanPresentation} from './ports';
import {escapeAttr,escapeHTML} from './html';
import {taskStatus} from './task-state';

export interface ManagementTask {boardId:string;itemId:string}
/** Existing run associations define task identity; titles and Session state never infer it. */
export function managementTasks(record:Pick<KanbanProjectRecord,'itemIds'>,runs:KanbanRecordExecution[],boardId:string):ManagementTask[] {
    const current=runs.filter(run=>run.archivedAt===undefined&&!run.code?.startsWith('DECISION_DEPENDENCY_'));
    const targets=current.flatMap(run=>(run.rootItemId?[run.rootItemId]:run.itemIds??[]).map(itemId=>({boardId:run.boardId,itemId})));
    const rows=targets.length?targets:runs.some(run=>run.archivedAt===undefined)?[]:record.itemIds.map(itemId=>({boardId,itemId}));
    return [...new Map(rows.map(row=>[JSON.stringify([row.boardId,row.itemId]),row])).values()];
}
export function managementTaskLink(ui:KanbanPresentation,target:ManagementTask,label:string,primary=false):string {
    const path=`/board/${encodeURIComponent(target.boardId)}/${encodeURIComponent(target.itemId)}`;
    return `<a${primary?' class="kanban__primary"':''} data-action="open-decision-task" data-progress-item="${escapeAttr(target.itemId)}" data-progress-board="${escapeAttr(target.boardId)}" href="${escapeAttr(ui.referenceUrl?.(path)??'#'+path)}">${escapeHTML(label)}</a>`;
}
export function decisionEntry(ui:KanbanPresentation,record:KanbanProjectRecord,board:KanbanBoardSummary,runs:KanbanRecordExecution[],fixAvailable=false):string {
    if(record.kind!=='decision'||record.deletedAt!==undefined||record.archivedAt!==undefined)return '';
    if(record.status==='draft')return '';
    if(record.status!=='confirmed')return '';
    const tasks=managementTasks(record,runs,board.id);
    return tasks.length?`<div class="kanban__decision-entry" data-decision-entry="management">${tasks.map(target=>managementTaskEntry(ui,target,runs,board,fixAvailable)).join('')}</div>`:'';
}

function managementTaskEntry(ui:KanbanPresentation,target:ManagementTask,runs:KanbanRecordExecution[],board:KanbanBoardSummary,fixAvailable:boolean):string {
    const info=runs.filter(run=>run.archivedAt===undefined&&run.boardId===target.boardId)
        .flatMap(run=>run.managementTasks??[]).find(row=>row.id===target.itemId);
    const task=info?.task??(info?{phase:'unknown' as const,actions:[],reason:info.code}:undefined);
    const blocked=task&&['error','unknown','waiting-input'].includes(task.phase);
    const child=task?.blockingChild;
    const link=!blocked||child?managementTaskLink(ui,target,ui.text('viewCoordinationTask'),!blocked):'';
    const handle=blocked?managementTaskLink(ui,child?{boardId:target.boardId,itemId:child.id}:target,
        child?.title?ui.text('decisionTable.handleBlockedChild',{title:child.title}):ui.text('decisionTable.openBlockedTask'),true):'';
    const fix=fixAvailable&&!child&&task?.actions.includes('fix')
        ?`<button type="button" data-action="task-fix" data-progress-board="${escapeAttr(target.boardId)}" data-progress-item="${escapeAttr(target.itemId)}">${escapeHTML(ui.text('taskAction.fix'))}</button>`:'';
    return `<section class="kanban__decision-management-task" data-decision-management-task>${task?`<strong>${escapeHTML(ui.text('managementOverallStatus'))}</strong>`:''}${taskStatus(ui,task,target.boardId===board.id?board.items:[])}<div class="kanban__actions">${handle}${link}${fix}</div></section>`;
}
