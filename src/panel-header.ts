import type {KanbanPresentation} from './ports';
import {kanbanReference,type KanbanBoardSummary} from '@nestos/kanban/contracts';
import {referenceMenu,menuButton} from './references';
import {escapeHTML, escapeAttr} from './html';

/** Detail and creation panels use the same compact navigation row. */
export function panelHeader(ui: KanbanPresentation, title: string, board?: KanbanBoardSummary,
    entity?: {id: string; number?: number; kind?: 'log' | 'decision'}, actions = ''): string {
    const label = escapeAttr(ui.text('close'));
    return `<header class="kanban__panel-header" data-titlebar><button type="button" class="kanban__panel-back" data-titlebar-back data-action="close-panel" aria-label="${label}" title="${label}">${ui.icons.back ?? ui.icons.close}</button>
        <h3 data-titlebar-title title="${escapeAttr(title)}">${board&&entity?`<small class="kanban__panel-reference">${escapeHTML(kanbanReference(board,entity))}</small>`:''}<span>${escapeHTML(title)}</span></h3><span class="kanban__window-navigation" data-window-navigation></span>${board&&!entity ? `<button type="button" class="kanban__icon-button" data-action="refresh" data-titlebar-action title="${escapeAttr(ui.text('refresh'))}" aria-label="${escapeAttr(ui.text('refresh'))}">${ui.icons.refreshView}</button>` : ''}${board ? referenceMenu(ui, board, entity, actions+(entity?menuButton(ui,'refresh','refresh',ui.icons.refreshView):'')) : ''}<button type="button" class="kanban__icon-button" data-titlebar-action data-action="close-panel" aria-label="${label}" title="${label}">${ui.icons.close}</button></header>`;
}
