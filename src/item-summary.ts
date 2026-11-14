import {formatDateTime} from '@nestos/ui-common';
import {kanbanReference,type KanbanBoardSummary,type KanbanItemSummary,type KanbanRecordResource} from '@nestos/kanban/contracts';
import type {KanbanPresentation} from './ports';
import {escapeHTML,escapeAttr} from './html';
import {resourceSummary} from './decision-resources';

export function itemMetadata(ui:KanbanPresentation,item:KanbanItemSummary,_board?:KanbanBoardSummary,resources?:readonly KanbanRecordResource[]):string {
    const fields=item.planning.execution==='children'||!item.assignee?[]:[['owner',item.assignee.id]];
    const plan=[`P${item.planning.priority}`,item.planning.area,item.planning.milestone].filter(Boolean).join(' · ');
    return `${groupProgress(item)}${resourceSummary(ui,item.externalRefs,resources)}${groupStatusCounts(ui,item)}<div class="kanban__card-meta"><small>${escapeHTML(plan)}${item.progress&&item.planning.execution!=='children'?' · '+item.progress.completed+'/'+item.progress.total:''}</small>${fields.map(([key,value])=>`<small>${escapeHTML(ui.text(key))} · ${escapeHTML(value)}</small>`).join('')}</div>`;
}
export function date(value?:number):string {return value===undefined?'—':formatDateTime(new Date(value));}

export function itemLineage(ui:KanbanPresentation,item:Pick<KanbanItemSummary,'planning'|'progress'>,board?:KanbanBoardSummary):string {
    const parent=board?.items.find(row=>row.id===item.planning.parentId);
    if(item.planning.parentId&&board){const title=parent?kanbanReference(board,parent)+' · '+parent.title:item.planning.parentId;
        const label=escapeAttr(ui.text('subtaskOf'));
        return `<div class="kanban__lineage"><span class="kanban__type-icon" role="img" title="${label}" aria-label="${label}">${ui.typeIcons?.coordination??ui.icons.back??ui.icons.more}</span><button type="button" data-item="${escapeAttr(item.planning.parentId)}" title="${escapeAttr(title)}">${escapeHTML(title)}</button></div>`;}
    return groupProgress(item);
}
function groupProgress(item:Pick<KanbanItemSummary,'planning'|'progress'>):string {
    return item.planning.execution==='children'&&item.progress?`<small class="kanban__aggregate">${item.progress.completed}/${item.progress.total}</small>`:'';
}

function groupStatusCounts(ui:KanbanPresentation,item:KanbanItemSummary):string {
    const progress=item.progress;if(item.planning.execution!=='children'||!progress)return '';
    const fields=[['taskPhase.running',progress.inProgress],['taskPhase.waiting-input',progress.waitingInput],['taskPhase.error',progress.errors],['review',progress.review],['taskPhase.paused',progress.paused],['waiting',progress.waiting]] as const;
    return `<small class="kanban__group-counts">${fields.filter(([,count])=>(count??0)>0).map(([key,count])=>escapeHTML(ui.text(key))+' '+count).join(' · ')}</small>`;
}

/** Compact local wall time; the caller supplies a full timestamp tooltip. */
export function compactActivityTime(value:number):string {
    const at=new Date(value),today=at.toDateString()===new Date().toDateString();
    return new Intl.DateTimeFormat(undefined,{...(today?{}:{month:'2-digit',day:'2-digit'}),hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(at);
}
