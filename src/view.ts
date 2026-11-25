import {entityTypeIcon} from './entity-identity';
import {cardSessionId,cardSessionView} from './card-session';
import {taskStatus, phaseFilter} from './task-state';
import type {KanbanPresentation} from './ports';
import {referenceMenu} from './references';
import {kanbanReference,kanbanTaskType,kanbanColumnStatus,isKanbanRecurringRunBoard} from '@nestos/kanban/contracts';
import {suggestionField} from './suggestion-field';
import {escapeHTML, escapeAttr} from './html';
import type {KanbanBoardSummary, KanbanItem, KanbanSessionItemPage, KanbanSessionActivityQuery, KanbanPrincipal, KanbanRecordResource} from '@nestos/kanban/contracts';
import {itemMetadata} from './item-summary';
import {executionFilter} from './session-view';

export const states: KanbanItem['status'][] = ['proposed', 'backlog', 'open', 'claimed', 'review', 'completed', 'cancelled'];
export const button = (ui: KanbanPresentation, action: string, key: string, primary = false) => `<button type="button"${primary ? ' class="kanban__primary"' : ''} data-action="${escapeAttr(action)}">${escapeHTML(ui.text(key))}</button>`;
export function contextTabs(ui: KanbanPresentation, active = 'board',attention?:KanbanBoardSummary['attention'],resources=false): string {
    return `<nav class="kanban__context-tabs" aria-label="${escapeAttr(ui.text('recordContext'))}">${[['decision', 'tabDecision'], ['board', 'tabBoard'], ['log', 'tabLog'],...(resources?[['worktrees','initialization']]:[])].map(([value, key]) =>
        `<button type="button" data-context="${value}" ${active === value ? 'aria-current="page"' : ''}>${escapeHTML(ui.text(key))}<span class="kanban__attention" data-context-count="${value}" ${(attention?.[value as 'board'|'decision'|'log']??0)>0?'':'hidden'} title="${escapeAttr(ui.text('needsAttention'))}">${attention?.[value as 'board'|'decision'|'log']??0}</span></button>`).join('')}</nav>`;
}
export function field(ui: KanbanPresentation, name: string, key: string, value = '', required = true, type = 'text'): string {
    return `<label>${escapeHTML(ui.text(key))}<input name="${name}" type="${type}" value="${escapeAttr(value)}" ${required ? 'required' : ''}></label>`;
}
export function textarea(ui: KanbanPresentation, name: string, key: string, value = ''): string {
    return `<label>${escapeHTML(ui.text(key))}<textarea name="${name}" required>${escapeHTML(value)}</textarea></label>`;
}
export function owns(item: KanbanItem, actor?: KanbanPrincipal): boolean {
    return !!actor && !!item.owner && (item.owner.kind ?? 'agent') === actor.kind && (item.owner.id ?? item.owner.agentId) === actor.id;
}
export function navigation(ui: KanbanPresentation, boards: KanbanBoardSummary[], selected: string): string {
    return `<header class="kanban__sidebar-header"><h2>${escapeHTML(ui.text('title'))}</h2>${button(ui, 'new-board', 'createShort')}</header>
        <section class="kanban__board-list"><p class="kanban__caption">${escapeHTML(ui.text('scope'))}</p><nav aria-label="${escapeAttr(ui.text('title'))}">${boards.filter(board=>!isKanbanRecurringRunBoard(board)).map(board =>
            `<button type="button" data-board="${escapeAttr(board.id)}" ${board.id === selected ? 'aria-current="page"' : ''}><small>${escapeHTML(kanbanReference(board))}</small><span>${escapeHTML(board.title)}</span></button>`).join('')}</nav></section>
        <footer class="kanban__sidebar-tools"><details class="kanban__reference-lookup"><summary>${escapeHTML(ui.text('openReference'))}</summary>${referenceLookup(ui)}</details>
        <details class="kanban__scope-note"><summary>${escapeHTML(ui.text('scopeInfo'))}</summary><p>${escapeHTML(ui.text('scopeHelp'))}</p></details></footer>`;
}
export function referenceLookup(ui: KanbanPresentation): string {
    return `<form data-form="reference"><input name="reference" aria-label="${escapeAttr(ui.text('reference'))}" placeholder="${escapeAttr(ui.text('referencePlaceholder'))}" required><button>${escapeHTML(ui.text('openShort'))}</button></form>`;
}
export function boardHeader(ui: KanbanPresentation, board: KanbanBoardSummary, active = 'board', automation = false, stopAvailable = false): string {
    const [action, key] = active === 'log' ? ['new-log', 'newLog'] : active === 'decision' ? ['new-decision', 'newDecision'] : ['new-item', 'newItem'];
    const actions = `${board.lifecycle||active==='worktrees' ? '' : `<div class="kanban__mobile-create">${button(ui, action, key)}</div>`}${stopAvailable && !board.lifecycle ? button(ui,'cancel-board','cancelBoard') : ''}${automation && !board.lifecycle ? button(ui, 'automation', 'automationTitle') : ''}${ui.settingsAvailable&&!board.lifecycle?button(ui,'board-settings','settingsTitle')+button(ui,'verification-queue','verificationQueue'):''}`;
    return `<header class="kanban__page-header" data-titlebar><span class="kanban__navigation" data-navigation></span><div class="kanban__board-heading"><h2 data-titlebar-title title="${escapeAttr(board.title)}">${escapeHTML(board.title)}</h2></div>
        <div class="kanban__header-actions"><span class="kanban__desktop-create">${board.lifecycle||active==='worktrees' ? '' : button(ui, action, key, true)}</span><span class="kanban__window-navigation" data-window-navigation></span><button type="button" class="kanban__icon-button" data-action="refresh" data-titlebar-action title="${escapeAttr(ui.text('refresh'))}" aria-label="${escapeAttr(ui.text('refresh'))}">${ui.icons.refreshView}</button>${referenceMenu(ui, board, undefined, actions)}</div></header>`;
}
export function catalogView(ui: KanbanPresentation, boards: KanbanBoardSummary[]): string {
    return `<header class="kanban__page-header" data-titlebar><span class="kanban__navigation" data-navigation></span><div class="kanban__board-heading"><h2 data-titlebar-title>${escapeHTML(ui.text('title'))}</h2></div><span class="kanban__window-navigation" data-window-navigation></span>${button(ui, 'new-board', 'createShort')}</header>
        <div class="kanban__record-list">${boards.filter(board=>!isKanbanRecurringRunBoard(board)).map(board => `<button type="button" class="kanban__card" data-board="${escapeAttr(board.id)}"><strong>${escapeHTML(board.title)}</strong><small>${escapeHTML(kanbanReference(board))}</small></button>`).join('') || `<p>${escapeHTML(ui.text('emptyBoards'))}</p>`}</div>`;
}
export function filterBar(ui:KanbanPresentation,options:{form:string;label:string;submit:string;search?:string;maxLength?:number;extraClass?:string;extras:string}):string {
    const label=escapeAttr(ui.text(options.label)),submit=escapeAttr(ui.text(options.submit));
    return `<form data-form="${escapeAttr(options.form)}" class="kanban__filters" role="search">
        <input type="search" name="search" aria-label="${label}" placeholder="${label}" value="${escapeAttr(options.search??'')}"${options.maxLength?` maxlength="${options.maxLength}"`:''}>
        <div class="kanban__filter-extras${options.extraClass?' '+options.extraClass:''}">${options.extras}</div>
        <button type="submit" class="kanban__filter-submit" aria-label="${submit}" title="${submit}">${ui.icons.search??ui.icons.filter??ui.icons.more}</button>
    </form>`;
}

function boardFilterOptions(ui:KanbanPresentation,query:KanbanSessionActivityQuery,activity:boolean):string {
    return `<details class="kanban__filter-more" data-popover><summary title="${escapeAttr(ui.text('moreFilters'))}" aria-label="${escapeAttr(ui.text('moreFilters'))}">${ui.icons.filter??ui.icons.more}${query.area || query.milestone || query.phase || query.view !== 'all' || query.execution && query.execution !== 'all' ? '<span class="kanban__filter-dot" aria-hidden="true"></span>' : ''}</summary><div class="kanban__filter-fields"><label>${escapeHTML(ui.text('filter'))}<select name="view" aria-label="${escapeAttr(ui.text('filter'))}">${['all', 'backlog', 'ready', 'in-progress', 'review', 'closed', 'proposed', 'archive'].map(view => `<option value="${view}" ${view === query.view ? 'selected' : ''}>${escapeHTML(ui.text(view === 'ready' ? 'open' : view === 'in-progress' ? 'claimed' : view === 'closed' ? 'completed' : view))}</option>`).join('')}</select></label>${phaseFilter(ui,query.phase)}${activity ? executionFilter(ui, query.execution) : ''}${suggestionField({name: 'area', label: 'area', kind: 'area', free: true, selected: query.area ? [{id: query.area, label: query.area}] : []})}
        ${suggestionField({name: 'milestone', label: 'milestone', kind: 'milestone', free: true, selected: query.milestone ? [{id: query.milestone, label: query.milestone}] : []})}</div></details>`;
}
export function boardView(ui: KanbanPresentation, board: KanbanBoardSummary, page: KanbanSessionItemPage, query: KanbanSessionActivityQuery, activity = false, automation = false, sessionUrl?: (id:string)=>string, stopAvailable = false,resources=false,resourceCatalog?:readonly KanbanRecordResource[]): string {
    const columns = query.view === 'archive' ? [{id: 'archive', label: ui.text('archive'), states}] : board.columns ?? states.map(state => ({id: state, label: ui.text(state), states: [state]}));
    return `${boardHeader(ui, board, 'board', automation, stopAvailable)}${board.lifecycle ? `<p role="status">${escapeHTML(ui.text('boardControl.' + (board.lifecycle.intent === 'delete' ? 'waiting-deletion' : board.lifecycle.phase === 'ready' ? 'cancelled' : 'cancelling')))} · ${escapeHTML(ui.text('boardStopHelp'))}${board.lifecycle.code ? ' · ' + escapeHTML(board.lifecycle.code) : ''}</p>` : ''}${contextTabs(ui,'board',board.attention,resources)}${filterBar(ui,{form:'filter',label:'search',submit:'filter',search:query.search,extras:boardFilterOptions(ui,query,activity)})}
        <p class="kanban__count" role="status">${escapeHTML(ui.text('total', {count: page.total}))}</p><div class="kanban__columns">${columns.map(column => {
            const items = page.items.filter(item => column.states.includes(kanbanColumnStatus(item)));
            return `<section class="kanban__column"><h3>${escapeHTML(column.label)} <small>${items.length}</small></h3><div class="kanban__column-items" data-column="${escapeAttr(column.id)}" tabindex="0" aria-label="${escapeAttr(column.label + ' · ' + ui.text('columnItems'))}">${items.map(item=>itemCard(ui,board,item,sessionUrl,resourceCatalog,page.groups?.find(group=>group.parentId===item.id))).join('')}</div></section>`;
        }).join('') || `<p>${escapeHTML(ui.text('emptyItems'))}</p>`}</div><footer class="kanban__toolbar">${query.cursor ? button(ui, 'first', 'first') : ''}${page.nextCursor ? button(ui, 'next', 'next') : ''}</footer>`;
}

function itemCard(ui:KanbanPresentation,board:KanbanBoardSummary,item:KanbanSessionItemPage['items'][number],sessionUrl?: (id:string)=>string,resourceCatalog?:readonly KanbanRecordResource[],group?:NonNullable<KanbanSessionItemPage['groups']>[number],nested=false):string {
    const id=cardSessionId(item),session=id?{id,href:sessionUrl?.(id)}:undefined;
    return `<article class="kanban__card" data-task-type="${kanbanTaskType(item)}"${nested?' data-managed-child="true"':''} data-item-card="${escapeAttr(item.id)}"${item.planning.parentId?' data-subtask="true"':''}><div class="kanban__entity-row"><button type="button" class="kanban__item-open" data-item="${escapeAttr(item.id)}" title="${escapeAttr(item.title)}">${entityTypeIcon(ui,kanbanTaskType(item))}<small class="kanban__item-reference">${escapeHTML(kanbanReference(board,item))}</small><strong>${escapeHTML(item.title)}</strong></button></div><span data-item-execution="${escapeAttr(item.id)}">${cardSessionView(ui,item,sessionUrl)}</span>
        <div data-item-summary="${escapeAttr(item.id)}">${taskStatus(ui,item.task,board.items,session)}${itemMetadata(ui,item,board,resourceCatalog)}</div>
        ${group?`<div class="kanban__managed-items">${group.items.map(child=>itemCard(ui,board,child,sessionUrl,resourceCatalog,undefined,true)).join('')}</div>${group.total>group.items.length?`<button type="button" data-item="${escapeAttr(item.id)}">${escapeHTML(ui.text('children'))} · ${group.total}</button>`:''}`:''}</article>`;
}
