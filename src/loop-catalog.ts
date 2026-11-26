import {filterBar} from './view';
import {resourceSummary} from './decision-resources';
import {decisionFiltersView} from './decision-filters';
import {decisionProjectReferences} from './decision-table-data';
import {sameResource} from './decision-navigation';
import {decisionRows,decisionPageFilter,type KanbanDecisionFilters,type KanbanRecordResource, type KanbanBoardSummary, type KanbanClient, type KanbanRecordSummary} from '@nestos/kanban/contracts';
import {decisionTable} from './decision-table';
import {compareDecisionRows, type DecisionSort} from './decision-sort';
import type {DecisionTableRow} from './decision-table-data';
import type {KanbanPresentation} from './ports';
import {escapeAttr, escapeHTML} from './html';

export const LOOP_BOARD_PATH = '/@loops';
export const LOOP_CATALOG_PAGE_SIZE = 50;
export type LoopCatalogRow = DecisionTableRow & {sourceBoard: KanbanBoardSummary};

export async function readLoopCatalog(service: KanbanClient, boards: readonly KanbanBoardSummary[], signal: AbortSignal): Promise<LoopCatalogRow[]> {
    const rows: LoopCatalogRow[] = [];
    for (let index = 0; index < boards.length && !signal.aborted; index += 4) {
        const groups = await Promise.all(boards.slice(index, index + 4).map(board => boardRows(service, board, signal)));
        for (const group of groups) rows.push(...group);
    }
    return rows;
}

async function boardRows(service: KanbanClient, sourceBoard: KanbanBoardSummary, signal: AbortSignal): Promise<LoopCatalogRow[]> {
    const [records, conversations] = await Promise.all([
        loopRecords(service, sourceBoard.id, signal), service.recordConversations?.(sourceBoard.id) ?? [],
    ]);
    const recordSessions = new Set(records.map(record => record.discussionSessionId));
    const relevant = conversations.filter(row => row.recordId || (row.recurrence && row.purpose !== 'coordination' && (!row.resourceId || !recordSessions.has(row.resourceId))));
    return decisionRows(records, relevant, {includeArchived:true,recurring:true}).map(row => ({...row, sourceBoard}));
}

async function loopRecords(service: KanbanClient, boardId: string, signal: AbortSignal): Promise<KanbanRecordSummary[]> {
    const records: KanbanRecordSummary[] = [];
    let cursor: string | undefined;
    do {
        if (signal.aborted) break;
        const page = await service.records(boardId, {kind:'decision', includeArchived:true, recurring:true, limit:200, cursor});
        records.push(...page.items.filter(record => record.recurrence));
        cursor = page.nextCursor;
    } while (cursor);
    return records;
}

export function loopCatalogView(ui: KanbanPresentation, rows: LoopCatalogRow[], options: {
    boardTab: boolean; canControl: boolean; sort: DecisionSort; offset: number; canCreate: boolean; sessionUrl?: (id: string) => string;
    projectLabel?: (row: DecisionTableRow) => string;
    filters:KanbanDecisionFilters; resources?:KanbanRecordResource[];
}): string {
    const {boardTab, sort, offset, canCreate, sessionUrl} = options, title = ui.text('loops');
    const selected = filterLoopRows(rows,options.filters);
    const sorted = selected.sort((a,b) => compareDecisionRows(a,b,sort,options.projectLabel));
    const page = sorted.slice(offset, offset + LOOP_CATALOG_PAGE_SIZE);
    const filters=decisionFiltersView(ui,options.filters,options.resources,!!options.resources);
    const header = loopCatalogHeader(ui,title,boardTab?undefined:canCreate);
    const toolbar=filterBar(ui,{form:'decision-search',label:'decisionFilters.search',submit:'decisionFilters.submitSearch',search:options.filters.search,
        maxLength:200,extraClass:'kanban__decision-filters',extras:filters});
    const table = boardTab ? loopCatalogBoards(ui, page, options.canControl, options.resources) : decisionTable(ui, {
        decisionRows:page, items:[], revision:0, total:selected.length,
    }, undefined, undefined, sessionUrl, options.resources, sort, row => (row as LoopCatalogRow).sourceBoard,
        options.canControl?row=>loopRecurrenceControl(ui,row as LoopCatalogRow):undefined);
    return `${header}<nav class="kanban__context-tabs" aria-label="${escapeAttr(title)}">
        ${catalogTab(ui,'decision',!boardTab)}${catalogTab(ui,'board',boardTab)}</nav>${toolbar}${table}
        <footer class="kanban__toolbar">${offset ? pageButton(ui,'first') : ''}${offset + LOOP_CATALOG_PAGE_SIZE < selected.length ? pageButton(ui,'next') : ''}</footer>`;
}

function filterLoopRows(rows:LoopCatalogRow[],filters:KanbanDecisionFilters):LoopCatalogRow[] {
    const {resources,includeArchived}=filters;
    const selected=rows.filter(row=>(includeArchived||row.kind!=='record'||row.value.archivedAt===undefined)
        &&(!resources?.length||decisionProjectReferences(row).some(ref=>resources.some(project=>sameResource(project,ref)))));
    const visible=new Set(decisionPageFilter(selected,{...filters,recurring:true},true).visible);
    return selected.filter(row=>visible.has(row));
}

function loopCatalogHeader(ui: KanbanPresentation, title: string, canCreate:boolean|undefined): string {
    const create = canCreate === undefined ? '' : `<button type="button" class="kanban__primary" data-action="new-loop-decision"${canCreate ? '' : ' disabled'}>${escapeHTML(ui.text('newLoopDecision'))}</button>`;
    const refresh = escapeAttr(ui.text('refresh'));
    return `<header class="kanban__page-header" data-titlebar><span class="kanban__navigation" data-navigation></span>
        <div class="kanban__board-heading"><h2 data-titlebar-title>${escapeHTML(title)}</h2></div>
        <div class="kanban__header-actions">${create}<span class="kanban__window-navigation" data-window-navigation></span>
        <button type="button" class="kanban__icon-button" data-titlebar-action data-action="refresh" title="${refresh}" aria-label="${refresh}">${ui.icons.refreshView}</button></div></header>`;
}

function pageButton(ui: KanbanPresentation, action: 'first' | 'next'): string {
    return `<button type="button" data-action="loop-catalog-${action}">${escapeHTML(ui.text(action))}</button>`;
}
function catalogTab(ui: KanbanPresentation, tab: 'board' | 'decision', active: boolean): string {
    return `<button type="button" data-action="loop-catalog-${tab}"${active ? ' aria-current="page"' : ''}>${escapeHTML(ui.text(tab === 'board' ? 'tabBoard' : 'tabDecision'))}</button>`;
}
function loopCatalogBoards(ui: KanbanPresentation, rows: LoopCatalogRow[], canControl:boolean, resources?: readonly KanbanRecordResource[]): string {
    return `<div class="kanban__record-list">${rows.map(row => row.kind === 'record' ?
        `<div data-decision-board="${escapeAttr(row.sourceBoard.id)}"><button type="button" class="kanban__card" data-decision-board="${escapeAttr(row.sourceBoard.id)}" data-record="${escapeAttr(row.value.id)}">${escapeHTML(row.value.title)}${resourceSummary(ui,decisionProjectReferences(row),resources,true)}</button>${canControl?loopRecurrenceControl(ui,row):''}</div>` : '').join('') ||
        `<p>${escapeHTML(ui.text('emptyItems'))}</p>`}</div>`;
}

export function loopRecurrenceAction(row:LoopCatalogRow):'pause'|'resume'|undefined {
    if(row.kind!=='record'||row.sourceBoard.lifecycle||row.value.archivedAt!==undefined
        ||!['draft','confirmed'].includes(row.value.status))return;
    if(row.value.recurrence?.state==='active')return 'pause';
    if(row.value.recurrence?.state==='paused')return 'resume';
}

function loopRecurrenceControl(ui:KanbanPresentation,row:LoopCatalogRow):string {
    const action=loopRecurrenceAction(row);
    if(!action)return '';
    const label=ui.text('recurrence.'+action);
    return `<button type="button" class="kanban__icon-button" data-action="loop-recurrence-${action}"
        data-recurrence-record="${escapeAttr(row.value.id)}" title="${escapeAttr(label)}"
        aria-label="${escapeAttr(ui.text('recurrence.'+action+'Decision',{title:row.value.title??''}))}">${ui.icons[action]||escapeHTML(label)}</button>`;
}
