import {sessionLink} from './session-links';
import {kanbanVerificationMode} from '@nestos/kanban/contracts';
import {decisionActions} from './decision-actions';
import type {KanbanPresentation} from './ports';
import {panelHeader} from './panel-header';
import {kanbanReference} from '@nestos/kanban/contracts';
import {suggestionField, selectedItems} from './suggestion-field';
import {escapeHTML, escapeAttr} from './html';
import type {KanbanBoardSummary, KanbanItem, KanbanProjectRecord, KanbanRecordPage, KanbanSourceRef} from '@nestos/kanban/contracts';
import {button, field, textarea, contextTabs, boardHeader} from './view';
export function recordsView(ui: KanbanPresentation, page: KanbanRecordPage, kind: KanbanProjectRecord['kind'], hasPrevious: boolean, board?: KanbanBoardSummary,includeArchived=false): string {
    return `${board ? boardHeader(ui, board, kind) : `<header class="kanban__toolbar"><h2>${escapeHTML(ui.text(kind))}</h2></header>`}
        ${contextTabs(ui,kind,board?.attention)}${kind==='decision'?`<button type="button" data-action="toggle-record-archive" aria-pressed="${includeArchived}">${escapeHTML(ui.text('includeArchivedRecords'))}</button>`:''}<p>${escapeHTML(ui.text('recordHelp'))}</p><div class="kanban__record-list" tabindex="0" aria-label="${escapeAttr(ui.text(kind))}"><div data-decision-conversations></div>${recordLinks(ui, page, board)}${!page.total ? `<p>${escapeHTML(ui.text('emptyRecords'))}</p>` : ''}</div>
        <footer class="kanban__toolbar">${hasPrevious ? button(ui, 'records-first', 'first') : ''}${page.nextCursor ? button(ui, 'records-next', 'next') : ''}</footer>`;
}
function executionRun(ui:KanbanPresentation,board:KanbanBoardSummary,run:import('@nestos/kanban/contracts').KanbanRecordExecution):string {
    if(run.stage==='planning'&&run.archivedAt===undefined)return `<p>${escapeHTML(ui.text('decisionPlanning'))} · ${escapeHTML(ui.text(run.code==='DECISION_INPUT_REQUIRED'?'taskPhase.waiting-input':run.state))}</p>`;
    return `<p><button type="button" ${run.rootItemId&&run.boardId===board.id?`data-item="${escapeAttr(run.rootItemId)}"`:`data-board="${escapeAttr(run.boardId)}"`}>${escapeHTML(ui.text(run.rootItemId&&run.boardId===board.id?'executionWork':'executionBoard'))}</button> · ${escapeHTML(ui.text(run.archivedAt!==undefined?'archive':run.state))}${run.code?' · '+escapeHTML(run.code):''}</p>`;
}
export function recordLinks(ui: KanbanPresentation, page: KanbanRecordPage, board?: KanbanBoardSummary): string {
    return page.items.map(record => `<article class="kanban__card"><button type="button" data-record="${escapeAttr(record.id)}"><strong>${escapeHTML(record.title)}</strong>${record.completion==='automatic'?`<small class="kanban__automatic-badge">${escapeHTML(ui.text('automaticCompletion'))}</small>`:''}${record.attention?`<small class="kanban__record-attention">${escapeHTML(ui.text('taskPhase.'+record.attention))}</small>`:''}${board && !record.activity ? `<small>${escapeHTML(kanbanReference(board, record))}</small>` : ''}<small>${escapeHTML(ui.text(record.activity ? 'automaticLog' : record.kind))} · ${escapeHTML(ui.text(record.archivedAt!==undefined?'archive':record.status))} · ${escapeHTML(new Date(record.createdAt).toLocaleString())}</small></button>${record.discussionSessionId?sessionLink(ui,record.discussionSessionId,ui.text('enterDecisionSession')):''}</article>`).join('');
}
export function sourcesView(ui: KanbanPresentation, sources: KanbanSourceRef[]): string {
    return sources.length ? `<ul>${sources.map(source => `<li><button type="button" data-session="${escapeAttr(source.sessionId)}">${escapeHTML(source.sessionId)}</button><small>${escapeHTML(source.messageId)} · ${escapeHTML(source.revision)} · ${escapeHTML(source.role)}</small></li>`).join('')}</ul>` : `<p>${escapeHTML(ui.text('noSources'))}</p>`;
}
export function recordForm(ui: KanbanPresentation, kind: KanbanProjectRecord['kind'], board: KanbanBoardSummary, itemId = '', resources: import('@nestos/kanban/contracts').KanbanRecordResource[] = []): string {
    return `${panelHeader(ui, ui.text(kind === 'log' ? 'newLog' : 'newDecision'))}<form data-form="record">
        <input type="hidden" name="kind" value="${kind}">${field(ui, 'title', 'name')}${textarea(ui, 'content', 'content')}${kind === 'decision' ? textarea(ui, 'rationale', 'rationale') + suggestionField({name: 'supersedes', label: 'supersedes', kind: 'decision'}) : ''}
        ${kind === 'decision' && resources.length ? `<label>${escapeHTML(ui.text('recordResources'))}<select name="recordResources" multiple>${resources.map(resource => `<option value="${escapeAttr(JSON.stringify(resource.reference))}">${escapeHTML(resource.label)}</option>`).join('')}</select></label>` : ''}
        ${kind==='decision'?decisionOptions(ui):''}${itemChoices(board, itemId)}<details><summary>${escapeHTML(ui.text('sources'))}</summary>${suggestionField({name: 'sourceSession', label: 'sourceSession', kind: 'session', manual: true})}${field(ui, 'sourceMessage', 'sourceMessage', '', false)}${field(ui, 'sourceRevision', 'sourceRevision', '', false)}</details><button>${escapeHTML(ui.text('save'))}</button></form>`;
}
export function recordDetail(ui: KanbanPresentation, record: KanbanProjectRecord, board: KanbanBoardSummary, executions?: import('@nestos/kanban/contracts').KanbanRecordExecution[], controls = false): string {
    const menu=controls&&record.kind==='decision'&&record.deletedAt===undefined?`${button(ui,'record-control-archive','archiveDecision')}${button(ui,'record-control-delete','deleteRecord')}<p>${escapeHTML(ui.text('recordCleanupHelp'))}</p>`:'';
    return `${panelHeader(ui, record.title, board, record,menu)}${record.archivedAt!==undefined?`<p>${escapeHTML(ui.text('archive'))}</p>`:''}${record.deletedAt !== undefined ? `<p>${escapeHTML(ui.text('deletedHistory'))}</p>` : ''}
        <p>${escapeHTML(ui.text(record.kind))} · ${escapeHTML(ui.text(record.archivedAt!==undefined?'archive':record.status))} · ${escapeHTML(ui.text(record.origin))}</p>${record.activity ? '' : `<small>${escapeHTML(ui.text('recordId'))}: ${escapeHTML(record.id)}</small>`}<p>${escapeHTML(ui.text('author'))}: ${escapeHTML(record.author.id)} · ${escapeHTML(new Date(record.createdAt).toLocaleString())}</p>
        ${record.discussionSessionId?sessionLink(ui,record.discussionSessionId,ui.text('enterDecisionSession')):''}${record.kind==='decision'?decisionOptionsSummary(ui,record):''}${record.completion==='automatic'?`<p class="kanban__automatic-badge">${escapeHTML(ui.text('automaticCompletion'))}</p>`:''}${decisionActions(ui,record,executions??[],controls)}<section data-record-sessions></section><section data-reference-links></section><section class="kanban__prose"><h4>${escapeHTML(ui.text('content'))}</h4><p>${escapeHTML(record.content)}</p>${record.rationale ? `<h4>${escapeHTML(ui.text('rationale'))}</h4><p>${escapeHTML(record.rationale)}</p>` : ''}</section>
        ${record.status === 'draft' && !record.discussionSessionId ? `<div class="kanban__actions">${button(ui, 'confirm-record', 'confirmRecord')}${button(ui, 'reject-record', 'rejectRecord')}</div>` : ''}

        ${record.kind === 'decision' && record.status === 'confirmed' &&record.archivedAt===undefined && executions ? recordExecutionView(ui, board, executions) : ''}
        ${(record.externalRefs ?? []).map(ref => `<p>${escapeHTML(ref.system)}: ${escapeHTML(ref.id)}</p>`).join('')}
        ${record.supersedes ? recordLink(ui, record.supersedes, 'supersedes') : ''}${record.supersededBy ? recordLink(ui, record.supersededBy, 'superseded') : ''}
        <h4>${escapeHTML(ui.text('itemIds'))}</h4>${record.itemIds.map(id => `<button type="button" data-item="${escapeAttr(id)}">${escapeHTML(board.items.find(item => item.id === id)?.title ?? id)}</button>`).join('')}
        ${record.activity || record.deletedAt !== undefined || ['cancelling','cancelled'].includes(record.status) ? '' : `<form data-form="record-link">${suggestionField({name: 'itemId', label: 'itemIds', kind: 'item', required: true})}<button>${escapeHTML(ui.text('linkRecord'))}</button></form>`}<h4>${escapeHTML(ui.text('sources'))}</h4>${sourcesView(ui, record.sources)}`;
}
function recordExecutionView(ui: KanbanPresentation, board: KanbanBoardSummary, executions: import('@nestos/kanban/contracts').KanbanRecordExecution[]): string {
    const active=executions.filter(run=>run.archivedAt===undefined),archived=executions.filter(run=>run.archivedAt!==undefined),completed=active.some(run=>run.state==='completed');
    return `${completed?`<p>${escapeHTML(ui.text('completedFollowup'))}</p>`:''}
        ${active.map(run=>executionRun(ui,board,run)).join('')}${archived.length?`<details><summary>${escapeHTML(ui.text('previousDecisionRuns'))} (${archived.length})</summary>${archived.map(run=>executionRun(ui,board,run)).join('')}</details>`:''}`;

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

function decisionOptions(ui: KanbanPresentation): string {
    return `<label>${escapeHTML(ui.text('verificationMode'))}<select name="verificationMode">${['full','quick','release','build','source'].map(mode=>`<option value="${mode}" ${mode==='quick'?'selected':''}>${escapeHTML(ui.text('verificationMode.'+mode))}</option>`).join('')}</select></label>
        <p>${escapeHTML(ui.text('verificationModeHelp'))}</p><p>${escapeHTML(ui.text('automaticCompletionHelp'))}</p>`;
}
function decisionOptionsSummary(ui: KanbanPresentation, record: KanbanProjectRecord): string {
    return `<p>${escapeHTML(ui.text('verificationMode'))} · ${escapeHTML(ui.text('verificationMode.'+kanbanVerificationMode(record)))}</p>`;
}
