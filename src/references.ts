import type {KanbanPresentation} from './ports';
import {escapeHTML, escapeAttr} from './html';
import {kanbanReference, type KanbanBoardSummary} from '@nestos/kanban/contracts';

export function referenceView(ui: KanbanPresentation, board: KanbanBoardSummary, entity?: {id: string; number?: number; kind?: 'log' | 'decision'}): string {
    return `<div class="kanban__reference"><code>${escapeHTML(kanbanReference(board, entity))}</code>${referenceMenu(ui, board, entity)}</div>`;
}
export function referenceMenu(ui: KanbanPresentation, board: KanbanBoardSummary, entity?: {id: string; number?: number; kind?: 'log' | 'decision'}, actions = ''): string {
    const reference = kanbanReference(board, entity);
    const path = `/board/${encodeURIComponent(board.id)}${entity ? entity.kind ? '/@record/' + encodeURIComponent(entity.id) : '/' + encodeURIComponent(entity.id) : ''}`;
    return `<details class="kanban__menu" data-popover><summary aria-label="${escapeAttr(ui.text('referenceActions'))}" title="${escapeAttr(ui.text('referenceActions'))}">${ui.icons.more}</summary>
        <div class="kanban__menu-content">${actions}${menuButton(ui,'copy-reference','copyReference',ui.icons.copy,reference)}
        ${menuButton(ui,'copy-link','copyLink',ui.icons.link??ui.icons.copy,path)}</div></details>`;
}
export async function copyReference(ui: KanbanPresentation, button: HTMLElement): Promise<void> {
    const value = button.dataset.copy ?? '';
    const text = button.dataset.action === 'copy-link' ? ui.referenceUrl?.(value) ?? value : value;
    try {
        await navigator.clipboard.writeText(text);
        if (button.dataset.action === 'copy-resource') {button.title = ui.text('copied'); button.setAttribute('aria-label', ui.text('copied'));}
        else (button.querySelector('[data-action-label]') ?? button).textContent = ui.text('copied');
    }
    catch {throw Object.assign(new Error(ui.text('copyFailed')), {code:'COPY_FAILED'});}
}

export function menuButton(ui: KanbanPresentation, action: string, label: string, icon = ui.icons.more, copy?: string): string {
    return `<button type="button" data-action="${escapeAttr(action)}"${copy===undefined?'':` data-copy="${escapeAttr(copy)}"`}><span class="kanban__menu-icon" aria-hidden="true">${icon}</span><span data-action-label>${escapeHTML(ui.text(label))}</span></button>`;
}

export function iconAction(action:string,label:string,icon:string,disabled:boolean):string {
    const title=escapeAttr(label);
    return `<span class="kanban__icon-action" title="${title}"><button type="button" data-action="${escapeAttr(action)}" aria-label="${title}"${disabled?' disabled':''}><span aria-hidden="true">${icon}</span></button></span>`;
}

export function itemReferenceLink(ui:KanbanPresentation,board:KanbanBoardSummary,item:{id:string},label:string):string {
    const path=`/board/${encodeURIComponent(board.id)}/${encodeURIComponent(item.id)}`;
    return `<a data-item="${escapeAttr(item.id)}" href="${escapeAttr(ui.referenceUrl?.(path)??'#'+path)}">${escapeHTML(label)}</a>`;
}
