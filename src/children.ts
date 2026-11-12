import {sessionLink} from './session-links';
import {itemMetadata} from './item-summary';
import {cardSessionId,cardSessionView} from './card-session';
import {taskStatus} from './task-state';
import {kanbanReference, kanbanAttentionRank, DEFAULT_KANBAN_WORK_TYPES, type KanbanBoardSummary, type KanbanItem, type KanbanSessionItemPage} from '@nestos/kanban/contracts';
import type {KanbanPresentation} from './ports';
import {escapeAttr, escapeHTML} from './html';
import {button} from './view';

export function childType(board: KanbanBoardSummary, parent: KanbanItem): string | undefined {
    const types = board.workTypes ?? DEFAULT_KANBAN_WORK_TYPES;
    const rank = types.find(type => type.id === (parent.planning?.kind ?? board.defaultWorkType ?? 'task'))?.rank;
    const candidates = types.filter(type => rank !== undefined && type.rank > rank);
    return (candidates.find(type => type.id === (board.defaultWorkType ?? 'task')) ?? candidates.sort((a, b) => a.rank - b.rank)[0])?.id;
}
export function childrenView(ui: KanbanPresentation, board:KanbanBoardSummary, page: KanbanSessionItemPage, cursor: string | undefined, canCreate: boolean, sessionUrl?: (id: string) => string): string {
    return `${page.total===0?'<details class="kanban__empty-children"><summary>'+escapeHTML(ui.text('children'))+'</summary>':''}<div data-children-heading><h4>${escapeHTML(ui.text('children'))} (${page.total})</h4><div class="kanban__actions">${canCreate ? button(ui, 'new-child', 'newChild') : ''}</div></div>
        <div class="kanban__child-list" data-children-list>${page.items.map(item => `<article class="kanban__card" data-child-id="${escapeAttr(item.id)}"><button type="button" class="kanban__item-open" data-item="${escapeAttr(item.id)}" title="${escapeAttr(item.id)}"><small class="kanban__item-reference">${escapeHTML(kanbanReference(board,item))}</small><strong>${escapeHTML(item.title)}</strong></button><div>${taskStatus(ui,item.task,page.items)}</div><div>${itemMetadata(ui,item)}</div><div>${cardSessionView(ui,item,sessionUrl)}</div></article>`).join('')}</div>
        <div class="kanban__actions" data-children-pager>${cursor ? button(ui, 'children-first', 'first') : ''}${page.nextCursor ? `<button type="button" data-action="children-next" data-cursor="${escapeAttr(page.nextCursor)}">${escapeHTML(ui.text('next'))}</button>` : ''}</div>${page.total===0?'</details>':''}`;
}

export function childrenProgressView(ui:KanbanPresentation,page:KanbanSessionItemPage,url?:(id:string)=>string):string {
    const progress=page.progress;if(!progress)return '';
    const fields=[['completed',progress.completed],['taskPhase.running',progress.inProgress],['taskPhase.waiting-input',progress.waitingInput],['taskPhase.error',progress.errors],['review',progress.review],['taskPhase.paused',progress.paused],['cancelled',progress.cancelled],['waiting',progress.waiting]] as const;
    return `<section class="kanban__children-progress" role="status"><strong>${escapeHTML(ui.text('childrenProgress'))} · ${progress.completed}/${progress.total}</strong><progress value="${progress.completed}" max="${Math.max(1,progress.total)}">${progress.completed}/${progress.total}</progress><div>${fields.filter(([,count])=>count>0).map(([key,count])=>`<span>${escapeHTML(ui.text(key))} ${count}</span>`).join(' · ')}</div>${attentionEvents(ui,page,url)}</section>`;
}

function attentionEvents(ui:KanbanPresentation,page:KanbanSessionItemPage,url?: (id:string)=>string):string {
    const items=(page.attentionItems??page.items.filter(item=>['waiting-input','error','unknown','review'].includes(item.task?.phase??''))).slice().sort((a,b)=>kanbanAttentionRank(a)-kanbanAttentionRank(b));
    if(!items.length)return '';
    return `<div class="kanban__group-attention"><strong>${escapeHTML(ui.text('pendingEvents'))}</strong>${items.map(item=>{
        const session=cardSessionId(item);
        return `<article><button type="button" data-item="${escapeAttr(item.id)}">${item.number?'#'+item.number+' · ':''}${escapeHTML(item.title)}</button>${taskStatus(ui,item.task,page.items)}${session?sessionLink(ui,session,ui.text(item.task?.phase==='waiting-input'?'continueClarification':'enterSession'),url?.(session)):''}</article>`;
    }).join('')}</div>`;
}
