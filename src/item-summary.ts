import {kanbanReference,type KanbanBoardSummary,type KanbanItemSummary} from '@nestos/kanban/contracts';
import type {KanbanPresentation} from './ports';
import {escapeHTML,escapeAttr} from './html';

export function itemMetadata(ui:KanbanPresentation,item:KanbanItemSummary,board?:KanbanBoardSummary):string {
    const fields=[['owner',item.assignee?.id??ui.text('unassigned')],['itemCreatedAt',date(item.createdAt)]];
    const plan=[`P${item.planning.priority}`,item.planning.area,item.planning.milestone].filter(Boolean).join(' · ');
    return `${itemLineage(ui,item,board)}<div class="kanban__card-meta"><small>${escapeHTML(plan)}${item.progress?' · '+item.progress.completed+'/'+item.progress.total:''}</small>${fields.map(([key,value])=>`<small>${escapeHTML(ui.text(key))} · ${escapeHTML(value)}</small>`).join('')}</div>`;
}
export function date(value?:number):string {return value===undefined?'—':new Date(value).toLocaleString();}

export function itemLineage(ui:KanbanPresentation,item:Pick<KanbanItemSummary,'planning'|'progress'>,board?:KanbanBoardSummary):string {
    const parent=board?.items.find(row=>row.id===item.planning.parentId);
    if(item.planning.parentId&&board){const title=parent?kanbanReference(board,parent)+' · '+parent.title:item.planning.parentId;
        return `<div class="kanban__lineage"><small>${escapeHTML(ui.text('subtaskOf'))}</small><button type="button" data-item="${escapeAttr(item.planning.parentId)}" title="${escapeAttr(title)}">${escapeHTML(title)}</button></div>`;}
    return item.planning.execution==='children'?`<small class="kanban__aggregate">${escapeHTML(ui.text('aggregateTask'))}${item.progress?' · '+item.progress.completed+'/'+item.progress.total:''}</small>`:'';
}
