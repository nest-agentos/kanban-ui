import type {KanbanBoardSummary,KanbanBoardWorkResource,KanbanBoardWorkResourcePage,KanbanWorkResourceTask} from '@nestos/kanban/contracts';
import {kanbanReference} from '@nestos/kanban/contracts';
import type {KanbanPresentation} from './ports';
import {escapeHTML,escapeAttr} from './html';
import {boardHeader,contextTabs,button} from './view';
import {workResourcesView} from './work-resources';

export function boardWorkResourcesView(ui:KanbanPresentation,board:KanbanBoardSummary,page:KanbanBoardWorkResourcePage,includeCleaned:boolean,previous:boolean):string {
    return `${boardHeader(ui,board,'initialization')}${contextTabs(ui,'worktrees',board.attention,true)}<div class="kanban__toolbar"><button type="button" data-action="toggle-cleaned-worktrees" aria-pressed="${includeCleaned}">${escapeHTML(ui.text('includeCleanedWorktrees'))}</button><span>${page.total} ${escapeHTML(ui.text('worktrees'))}</span></div><div class="kanban__resource-list">${page.items.map(row=>boardResourceRow(ui,board,row)).join('')||`<p>${escapeHTML(ui.text('emptyWorktrees'))}</p>`}</div><footer class="kanban__toolbar">${previous?button(ui,'worktrees-first','first'):''}${page.nextCursor?`<button type="button" data-action="worktrees-next" data-cursor="${escapeAttr(page.nextCursor)}">${escapeHTML(ui.text('next'))}</button>`:''}</footer>`;
}
export function boardResourceRow(ui:KanbanPresentation,board:KanbanBoardSummary,row:KanbanBoardWorkResource):string {
    return `<article class="kanban__resource-row" data-board-work-resource="${escapeAttr(row.id)}"><header><strong>${escapeHTML(row.title)}</strong><small>${escapeHTML(row.project?.label??'')}</small></header><div class="kanban__resource-tasks">${task(ui,board,row.task,'resourceExecutionTask')}${task(ui,board,row.coordinationTask,'resourceCoordinationTask')}</div><button type="button" data-action="inspect-board-work-resource" data-resource="${escapeAttr(row.id)}" data-owner-item="${escapeAttr(row.itemId)}">${escapeHTML(ui.text('inspectWorkResources'))}</button>${row.state==='associated'&&!row.resolution?`<button type="button" disabled title="${escapeAttr(ui.text('inspectBeforeCleanup'))}">${escapeHTML(ui.text('cleanupWorkResource'))}</button>`:''}<div data-board-resource-details>${row.state==='associated'&&!row.resolution?`<p>${escapeHTML(row.location)}</p><small>${escapeHTML(ui.text('inspectBeforeCleanup'))}</small>`:workResourcesView(ui,[row],row.itemId)}</div></article>`;
}
function task(ui:KanbanPresentation,board:KanbanBoardSummary,item:KanbanWorkResourceTask|undefined,label:string):string {
    if(!item)return `<div><small>${escapeHTML(ui.text(label))}</small><span>${escapeHTML(ui.text('resourceTaskUnassociated'))}</span></div>`;
    return `<div><small>${escapeHTML(ui.text(label))}</small><a data-item="${escapeAttr(item.id)}" href="${escapeAttr(ui.referenceUrl?.(`/board/${encodeURIComponent(board.id)}/${encodeURIComponent(item.id)}`)??'#')}">${escapeHTML(kanbanReference(board,item))} · ${escapeHTML(item.title)}</a><span>${escapeHTML(ui.text(item.phase?'taskPhase.'+item.phase:item.status))}${item.archived?' · '+escapeHTML(ui.text('archive')):''}${item.deleted?' · '+escapeHTML(ui.text('deletedHistory')):''}${item.progress?' · '+item.progress.completed+'/'+item.progress.total:''}</span></div>`;
}
