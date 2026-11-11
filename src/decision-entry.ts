import type {KanbanBoardSummary,KanbanProjectRecord,KanbanRecordExecution} from '@nestos/kanban/contracts';
import type {KanbanPresentation} from './ports';
import {escapeAttr,escapeHTML} from './html';
import {sessionLink} from './session-links';

export interface ManagementTask {boardId:string;itemId:string}
/** Existing run associations define task identity; titles and Session state never infer it. */
export function managementTasks(record:Pick<KanbanProjectRecord,'itemIds'>,runs:KanbanRecordExecution[],boardId:string):ManagementTask[] {
    const current=runs.filter(run=>run.archivedAt===undefined);
    const targets=current.flatMap(run=>(run.rootItemId?[run.rootItemId]:run.itemIds??[]).map(itemId=>({boardId:run.boardId,itemId})));
    const rows=targets.length?targets:current.length?[]:record.itemIds.map(itemId=>({boardId,itemId}));
    return [...new Map(rows.map(row=>[JSON.stringify([row.boardId,row.itemId]),row])).values()];
}
export function managementTaskLink(ui:KanbanPresentation,target:ManagementTask,label:string,primary=false):string {
    const path=`/board/${encodeURIComponent(target.boardId)}/${encodeURIComponent(target.itemId)}`;
    return `<a${primary?' class="kanban__primary"':''} data-action="open-decision-task" data-progress-item="${escapeAttr(target.itemId)}" data-progress-board="${escapeAttr(target.boardId)}" href="${escapeAttr(ui.referenceUrl?.(path)??'#'+path)}">${escapeHTML(label)}</a>`;
}
export function decisionEntry(ui:KanbanPresentation,record:KanbanProjectRecord,board:KanbanBoardSummary,runs:KanbanRecordExecution[],url?:(id:string)=>string):string {
    if(record.kind!=='decision'||record.deletedAt!==undefined||record.archivedAt!==undefined)return '';
    if(record.status==='draft')return record.discussionSessionId?`<div class="kanban__decision-entry" data-detail-actions data-decision-entry="discussion">${sessionLink(ui,record.discussionSessionId,ui.text('enterDecisionSession'),url?.(record.discussionSessionId))}</div>`:'';
    if(record.status!=='confirmed')return '';
    const tasks=managementTasks(record,runs,board.id);
    return tasks.length?`<div class="kanban__decision-entry" data-detail-actions data-decision-entry="management">${tasks.map(target=>managementTaskLink(ui,target,ui.text('viewCoordinationTask'),true)).join('')}</div>`:'';
}
