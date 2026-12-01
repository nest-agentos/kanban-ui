import {priorityBadge,recordPriorityForm} from './record-priority';
import {entityTypeIcon,entityTime} from './entity-identity';
import {decisionArchiveToolbar} from './decision-archive';
import {formatDateTime} from '@nestos/ui-common';
import {decisionEntry,managementTaskLink} from './decision-entry';
import {recurrenceView} from './decision-recurrence';
import {decisionTable} from './decision-table';
import {verificationLink} from './verification-status';
import {DEFAULT_DECISION_SORT,type DecisionSort} from './decision-sort';
import type {DecisionTablePage} from './decision-table-data';
import {menuButton} from './references';
import {resourceSummary} from './decision-resources';
import {decisionFiltersView} from './decision-filters';
import {decisionFailure} from './decision-conversations';
import {sessionLink,sessionIconLink} from './session-links';
import {DECISION_SEARCH_LIMIT,kanbanVerificationMode} from '@nestos/kanban/contracts';
import {decisionActions} from './decision-actions';
import type {KanbanPresentation} from './ports';
import {panelHeader} from './panel-header';
import {kanbanReference} from '@nestos/kanban/contracts';
import {suggestionField, selectedItems} from './suggestion-field';
import {escapeHTML, escapeAttr} from './html';
import type {KanbanBoardSummary, KanbanItem, KanbanProjectRecord, KanbanRecordPage, KanbanSourceRef, KanbanDecisionFilters, KanbanRecordResource} from '@nestos/kanban/contracts';
import {button, field, textarea, contextTabs, boardHeader, filterBar} from './view';
export function recordsView(ui: KanbanPresentation, page: KanbanRecordPage, kind: KanbanProjectRecord['kind'], hasPrevious: boolean, board?: KanbanBoardSummary,resources=false,catalog?:{resources:KanbanRecordResource[]|undefined},sort:DecisionSort=DEFAULT_DECISION_SORT,filters:KanbanDecisionFilters={},batchVerification=false): string {
    const verification=board&&batchVerification?verificationLink(ui,board.id):'';
    return `${board ? boardHeader(ui, board, kind) : `<header class="kanban__toolbar"><h2>${escapeHTML(ui.text(kind))}</h2></header>`}
        ${contextTabs(ui,kind,board?.attention,resources)}${kind==='decision'?`${decisionToolbar(ui,(page as DecisionTablePage).archiveView,filters,catalog,verification)}${decisionTable(ui,page as DecisionTablePage,board,undefined,undefined,catalog?.resources,sort)}`:`<p>${escapeHTML(ui.text('recordHelp'))}</p><div class="kanban__record-list" tabindex="0" aria-label="${escapeAttr(ui.text(kind))}">${recordLinks(ui,page,board)}${!page.total?`<p>${escapeHTML(ui.text('emptyRecords'))}</p>`:''}</div>`}
        <footer class="kanban__toolbar">${hasPrevious ? button(ui, 'records-first', 'first') : ''}${page.nextCursor ? button(ui, 'records-next', 'next') : ''}</footer>`;
}
function decisionToolbar(ui:KanbanPresentation,archive:Parameters<typeof decisionArchiveToolbar>[1],filters:KanbanDecisionFilters,catalog?:{resources:KanbanRecordResource[]|undefined},verification=''):string {
    const {actions,results}=decisionArchiveToolbar(ui,archive);
    return filterBar(ui,{form:'decision-search',label:'decisionFilters.search',submit:'decisionFilters.submitSearch',search:filters.search,maxLength:DECISION_SEARCH_LIMIT,
        extraClass:'kanban__decision-filters',extras:decisionFiltersView(ui,filters,catalog?.resources,!!catalog)+verification+actions})+results;
}
function executionRun(ui:KanbanPresentation,board:KanbanBoardSummary,run:import('@nestos/kanban/contracts').KanbanRecordExecution):string {
    if(run.code==='DECISION_DEPENDENCY_WAITING')return `<p role="status">${escapeHTML(ui.text('errors.DECISION_DEPENDENCY_WAITING'))}</p>`;
    if(run.stage==='planning'&&run.archivedAt===undefined)return `<p>${run.rootItemId||run.itemIds?.length?`<button type="button" ${run.boardId===board.id?`data-item="${escapeAttr(run.rootItemId??run.itemIds![0])}"`:`data-board="${escapeAttr(run.boardId)}"`}>${escapeHTML(ui.text('viewCoordinationTask'))}</button>`:''}${escapeHTML(ui.text('decisionPlanning'))} · ${escapeHTML(ui.text(run.code==='DECISION_INPUT_REQUIRED'?'taskPhase.waiting-input':run.state))}</p>`;
    return `<p><button type="button" ${run.rootItemId&&run.boardId===board.id?`data-item="${escapeAttr(run.rootItemId)}"`:`data-board="${escapeAttr(run.boardId)}"`}>${escapeHTML(ui.text(run.rootItemId&&run.boardId===board.id?'executionWork':'executionBoard'))}</button> · ${escapeHTML(ui.text(run.archivedAt!==undefined?'archive':run.state))}${run.code?' · '+escapeHTML(run.code):''}</p>`;
}
export function recordLinks(ui: KanbanPresentation, page: KanbanRecordPage, board?: KanbanBoardSummary,selected?:import('@nestos/kanban/contracts').KanbanExternalReference,resourceCatalog?:readonly import('@nestos/kanban/contracts').KanbanRecordResource[]): string {
    return page.items.map(record => `<article class="kanban__card"><div class="kanban__entity-row"><button type="button" class="kanban__record-open" data-record="${escapeAttr(record.id)}" title="${escapeAttr(record.title)}">${entityTypeIcon(ui,record.kind)}${board&&!record.activity?`<small class="kanban__item-reference">${escapeHTML(kanbanReference(board,record))}</small>`:''}${priorityBadge(ui,record.priority)}<strong>${escapeHTML(record.title)}</strong></button><span class="kanban__entity-meta">${entityTime(ui,record.createdAt,record.updatedAt)}${record.discussionSessionId?sessionIconLink(ui,record.discussionSessionId,ui.text('enterDecisionSession')):''}</span></div>
        ${record.completion==='automatic'?`<small class="kanban__automatic-badge">${escapeHTML(ui.text('automaticCompletion'))}</small>`:''}${record.attention?`<small class="kanban__record-attention">${escapeHTML(ui.text('taskPhase.'+record.attention))}</small>`:''}<small>${record.activity?escapeHTML(ui.text('automaticLog'))+' · ':''}${escapeHTML(ui.text(record.archivedAt!==undefined?'archive':record.status))}</small>
        ${selected&&ui.resourceRole?.(selected,record.externalRefs??[])?`<small class="kanban__resource-summary">${escapeHTML(ui.resourceRole(selected,record.externalRefs??[])!)}</small>`:''}${resourceSummary(ui,record.externalRefs,resourceCatalog)}${record.attentionItemId?`<button type="button" data-item="${escapeAttr(record.attentionItemId)}">${escapeHTML(ui.text('viewCoordinationTask'))}</button>`:''}</article>`).join('');
}
export function sourcesView(ui: KanbanPresentation, sources: KanbanSourceRef[],url?:(id:string)=>string): string {
    return sources.length ? `<ul>${sources.map(source => `<li>${sessionLink(ui,source.sessionId,ui.text('sourceConversation'),url?.(source.sessionId))}</li>`).join('')}</ul>` : `<p>${escapeHTML(ui.text('noSources'))}</p>`;
}
export function logForm(ui: KanbanPresentation, board: KanbanBoardSummary, itemId = ''): string {
    return `${panelHeader(ui, ui.text('newLog'))}<form data-form="record">
        <input type="hidden" name="kind" value="log">${field(ui, 'title', 'name')}${textarea(ui, 'content', 'content')}
        ${itemChoices(board, itemId)}<details><summary>${escapeHTML(ui.text('sources'))}</summary>${suggestionField({name: 'sourceSession', label: 'sourceSession', kind: 'session', manual: true})}${field(ui, 'sourceMessage', 'sourceMessage', '', false)}${field(ui, 'sourceRevision', 'sourceRevision', '', false)}</details><button>${escapeHTML(ui.text('save'))}</button></form>`;
}
export function recordDetail(ui: KanbanPresentation, record: KanbanProjectRecord, board: KanbanBoardSummary, executions?: import('@nestos/kanban/contracts').KanbanRecordExecution[], controls = false, resourceCatalog?:readonly import('@nestos/kanban/contracts').KanbanRecordResource[],sessionUrl?:(id:string)=>string,modules?:readonly import('@nestos/kanban/contracts').KanbanDecisionModule[],history?:{previous:boolean;next:boolean;activeIds:string[]},fixAvailable=false): string {
    const priorityMenu=record.kind==='decision'&&record.deletedAt===undefined&&record.archivedAt===undefined?menuButton(ui,'record-priority','priority',ui.icons.edit):'';
    const menu=priorityMenu+(controls&&record.kind==='decision'&&record.deletedAt===undefined?`${menuButton(ui,'record-control-archive','archiveDecision',ui.icons.archive)}${menuButton(ui,'record-control-delete','deleteRecord',ui.icons.delete)}`:'');
    return `${panelHeader(ui, record.title, board, record,menu,entityTime(ui,record.createdAt,record.updatedAt)+(record.discussionSessionId?sessionIconLink(ui,record.discussionSessionId,ui.text('enterDecisionSession'),sessionUrl?.(record.discussionSessionId)):''))}${record.archivedAt!==undefined?`<p>${escapeHTML(ui.text('archive'))}</p>`:''}${record.deletedAt !== undefined ? `<p>${escapeHTML(ui.text('deletedHistory'))}</p>` : ''}
        ${record.kind==='decision'&&record.deletedAt===undefined&&record.archivedAt===undefined?recordPriorityForm(ui,record):''}<p>${escapeHTML(ui.text(record.archivedAt!==undefined?'archive':record.status))} · ${escapeHTML(ui.text(record.origin))}</p>${record.activity ? '' : `<small>${escapeHTML(ui.text('recordId'))}: ${escapeHTML(record.id)}</small>`}<p>${escapeHTML(ui.text('author'))}: ${escapeHTML(record.author.id)} · ${escapeHTML(formatDateTime(new Date(record.createdAt)))}</p>
        ${decisionEntry(ui,record,board,executions??[],fixAvailable)}${dependencyLinks(ui,record)}${decisionModuleSummary(ui,record,modules)}${resourceSummary(ui,record.externalRefs,resourceCatalog)}${record.kind==='decision'?recordFailures(ui,record,board,executions??[])+'<section data-decision-reports></section>':''}${record.kind==='decision'?decisionOptionsSummary(ui,record):''}${record.completion==='automatic'?`<p class="kanban__automatic-badge">${escapeHTML(ui.text('automaticCompletion'))}</p>`:''}${decisionActions(ui,record,executions??[],controls)}${record.status === 'draft' && record.archivedAt===undefined && !record.discussionSessionId ? `<div class="kanban__actions" data-detail-actions>${button(ui, 'confirm-record', 'confirmRecord')}${button(ui, 'reject-record', 'rejectRecord')}</div>` : ''}${record.kind==='decision'?`<details data-decision-sessions><summary>${escapeHTML(ui.text('relatedSessions'))}</summary><section data-record-sessions></section></details>`:''}<section data-reference-links></section><section class="kanban__prose"><h4>${escapeHTML(ui.text('content'))}</h4><p>${escapeHTML(record.content)}</p>${record.rationale ? `<h4>${escapeHTML(ui.text('rationale'))}</h4><p>${escapeHTML(record.rationale)}</p>` : ''}</section>


        ${record.kind==='decision'&&record.deletedAt===undefined?recurrenceView(ui,record):''}
        ${record.kind === 'decision' && record.status === 'confirmed' &&record.archivedAt===undefined && executions ? recordExecutionView(ui, board, executions,!!(record.recurrence||record.hadRecurrence),history) : ''}

        ${record.supersedes ? recordLink(ui, record.supersedes, 'supersedes') : ''}${record.supersededBy ? recordLink(ui, record.supersededBy, 'superseded') : ''}
        <h4>${escapeHTML(ui.text('itemIds'))}</h4>${record.itemIds.map(id => `<button type="button" data-item="${escapeAttr(id)}">${escapeHTML(board.items.find(item => item.id === id)?.title ?? id)}</button>`).join('')}
        ${record.activity || record.deletedAt !== undefined || record.archivedAt!==undefined || ['cancelling','cancelled'].includes(record.status) ? '' : `<form data-form="record-link">${suggestionField({name: 'itemId', label: 'itemIds', kind: 'item', required: true})}<button>${escapeHTML(ui.text('linkRecord'))}</button></form>`}<section data-source-context><h4>${escapeHTML(ui.text('sources'))}</h4>${recordSources(ui,record,sessionUrl)}</section>`;
}
function decisionModuleSummary(ui:KanbanPresentation,record:KanbanProjectRecord,modules?:readonly import('@nestos/kanban/contracts').KanbanDecisionModule[]):string {
    const selected=record.externalRefs?.filter(ref=>ref.system==='nestos-decision-module');
    if(!selected?.length)return '';
    const labels=selected.map(ref=>modules?.find(module=>module.id===ref.id&&module.version===ref.revision)?.label??ref.id);
    return `<p>${escapeHTML(ui.text('decisionModules'))} · ${labels.map(escapeHTML).join(' · ')}</p>`;
}

function recordFailures(ui:KanbanPresentation,record:KanbanProjectRecord,board:KanbanBoardSummary,runs:import('@nestos/kanban/contracts').KanbanRecordExecution[]):string {
    const failed=runs.filter(run=>run.archivedAt===undefined&&run.code!=='DECISION_DEPENDENCY_WAITING'&&['blocked','failed','unknown'].includes(run.state));
    if(!failed.length)return '';
    return `<details class="kanban__detail-section" data-decision-failures open><summary>${escapeHTML(ui.text('decisionFailureDetails'))}</summary>${failed.map(run=>`<article><strong>${escapeHTML(record.title)}</strong><small>${escapeHTML(kanbanReference(board,record))} · ${escapeHTML(formatDateTime(new Date(run.updatedAt)))}</small><p>${escapeHTML(ui.text(run.stage==='planning'?'decisionPlanning':'executionWork'))} · ${escapeHTML(ui.text(run.state))}</p><p>${escapeHTML(decisionFailure(ui,run.code??'RECORD_EXECUTION_FAILED'))}</p><p>${run.rootItemId||run.itemIds?.length?managementTaskLink(ui,{boardId:run.boardId,itemId:run.rootItemId??run.itemIds![0]},ui.text('viewCoordinationTask'))+` <button type="button" data-action="open-decision-task-session" data-progress-board="${escapeAttr(run.boardId)}" data-progress-item="${escapeAttr(run.rootItemId??run.itemIds![0])}">${escapeHTML(ui.text('decisionTable.taskSession'))}</button>`:`<button type="button" data-board="${escapeAttr(run.boardId)}">${escapeHTML(ui.text('executionBoard'))}</button>`}</p></article>`).join('')}</details>`;
}
function recordExecutionView(ui: KanbanPresentation, board: KanbanBoardSummary, executions: import('@nestos/kanban/contracts').KanbanRecordExecution[],recurring=false,history?:{previous:boolean;next:boolean;activeIds:string[]}): string {
    if(recurring){const active=new Set(history?.activeIds??[]),current=executions.filter(run=>active.has(run.id)),past=executions.filter(run=>!active.has(run.id));return `${current.length?`<section data-recurrence-current><h4>${escapeHTML(ui.text('recurrence.current'))}</h4>${current.map(run=>recurrenceRun(ui,run)).join('')}</section>`:''}<details data-recurrence-runs open><summary>${escapeHTML(ui.text('recurrence.rounds'))}</summary>${past.map(run=>recurrenceRun(ui,run)).join('')}<div class="kanban__actions">${history?.previous?`<button type="button" data-action="recurrence-previous">${escapeHTML(ui.text('recurrence.previous'))}</button>`:''}${history?.next?`<button type="button" data-action="recurrence-next">${escapeHTML(ui.text('recurrence.more'))}</button>`:''}</div></details>`;}
    const active=executions.filter(run=>run.archivedAt===undefined),archived=executions.filter(run=>run.archivedAt!==undefined),completed=active.some(run=>run.state==='completed');
    return `${completed?`<p>${escapeHTML(ui.text('completedFollowup'))}</p>`:''}
        ${active.map(run=>executionRun(ui,board,run)).join('')}${archived.length?`<details><summary>${escapeHTML(ui.text('previousDecisionRuns'))} (${archived.length})</summary>${archived.map(run=>executionRun(ui,board,run)).join('')}</details>`:''}`;

}
function recurrenceRun(ui:KanbanPresentation,run:import('@nestos/kanban/contracts').KanbanRecordExecution):string {
    const item=run.rootItemId??run.itemIds?.[0],time=formatDateTime(new Date(run.scheduledAt??run.createdAt));
    const link=item?managementTaskLink(ui,{boardId:run.boardId,itemId:item},ui.text('viewCoordinationTask')):'';
    const session=item?` <button type="button" data-action="open-decision-task-session" data-progress-board="${escapeAttr(run.boardId)}" data-progress-item="${escapeAttr(item)}">${escapeHTML(ui.text('decisionTable.taskSession'))}</button>`:'';
    const receipts=item?` <button type="button" data-action="recurrence-receipts" data-progress-board="${escapeAttr(run.boardId)}" data-progress-item="${escapeAttr(item)}">${escapeHTML(ui.text('recurrence.receipts'))}</button>`:'';
    return `<article data-recurrence-run><p>${escapeHTML(time)} · ${escapeHTML(ui.text(run.state))}${run.code?' · '+escapeHTML(decisionFailure(ui,run.code)):''}</p><p>${link}${session}${receipts}</p><section data-recurrence-receipts></section></article>`;
}
function recordLink(ui: KanbanPresentation, id: string, key: string): string {return `<p>${escapeHTML(ui.text(key))}: <button type="button" data-record="${escapeAttr(id)}">${escapeHTML(id)}</button></p>`;}
export function amendmentsView(ui: KanbanPresentation, item: KanbanItem): string {
    const pending = item.amendments?.filter(proposal => proposal.status === 'pending') ?? [];
    if (!pending.length) return '';
    return `<section class="kanban__amendments"><h4>${escapeHTML(ui.text('amendments'))}</h4><p>${escapeHTML(ui.text('amendmentHint'))}</p>${pending.map(proposal => `<article><strong>${escapeHTML(proposal.proposedBy.id)}</strong><small> v${proposal.baseRevision}</small>
        <details><summary>${escapeHTML(ui.text('currentText'))}</summary><p>${escapeHTML(item.title)}</p><p>${escapeHTML(item.responsibility)}</p><p>${escapeHTML(item.acceptance)}</p></details>
        <h5>${escapeHTML(ui.text('proposedText'))}</h5><p>${escapeHTML(proposal.proposed.title)}</p><p>${escapeHTML(proposal.proposed.responsibility)}</p><p>${escapeHTML(proposal.proposed.acceptance)}</p>
        ${sourcesView(ui, proposal.sources)}<form data-form="amendment" data-amendment="${escapeAttr(proposal.id)}"><select name="decision" aria-label="${escapeAttr(ui.text('amendments'))}"><option value="accept">${escapeHTML(ui.text('applyAmendment'))}</option><option value="reject">${escapeHTML(ui.text('rejectAmendment'))}</option></select>${field(ui, 'reason', 'reason', '', false)}<button>${escapeHTML(ui.text('save'))}</button></form></article>`).join('')}</section>`;
}

function itemChoices( board: KanbanBoardSummary, itemId: string): string {
    return suggestionField({name: 'itemIds', label: 'itemIds', kind: 'item', multiple: true, selected: selectedItems(board, itemId ? [itemId] : [])});
}

function decisionOptionsSummary(ui: KanbanPresentation, record: KanbanProjectRecord): string {
    const mode=kanbanVerificationMode(record),editable=record.archivedAt===undefined&&record.deletedAt===undefined&&record.status!=='cancelling';
    return `<div class="kanban__actions"><span>${escapeHTML(ui.text('verificationMode.'+mode))}</span>${editable?`<button type="button" data-action="edit-decision-delivery" data-delivery-mode="${mode}" title="${escapeAttr(ui.text('deliveryOptionsEffect'))}">${escapeHTML(ui.text('editDelivery'))}</button>`:''}</div><section data-decision-delivery-editor></section>`;
}

function recordSources(ui:KanbanPresentation,record:KanbanProjectRecord,url?:(id:string)=>string):string {
    const discussion=record.kind==='decision'&&record.status!=='draft'?record.discussionSessionId:undefined;
    if(!discussion)return sourcesView(ui,record.sources,url);
    const sources=record.sources.filter(source=>source.sessionId!==discussion);
    return sources.length?sourcesView(ui,sources,url):'';
}

function dependencyLinks(ui:KanbanPresentation,record:KanbanProjectRecord):string {
    if(!record.dependsOn?.length)return '';
    return `<section class="kanban__detail-section"><h4>${escapeHTML(ui.text('decisionDependencies'))}</h4>${record.dependsOn.map(ref=>{const path='/board/'+encodeURIComponent(ref.boardId)+'/@record/'+encodeURIComponent(ref.recordId);return `<a href="${escapeAttr(ui.referenceUrl?.(path)??'#'+path)}">${escapeHTML(ref.title??ref.recordId)}</a>`;}).join(' · ')}</section>`;
}
