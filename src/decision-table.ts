import {decisionDraftCheckbox} from './decision-drafts';
import {priorityBadge} from './record-priority';
import {entityTypeIcon} from './entity-identity';
import {decisionStatus} from './decision-duration';
import {decisionArchiveCheckbox,decisionArchiveHeader,type DecisionArchiveView} from './decision-archive';
import {formatDateTime} from '@nestos/ui-common';
import {managementTasks,managementTaskLink} from './decision-entry';
import {kanbanReference,recordAttentionFingerprint,conversationAttentionFingerprint} from '@nestos/kanban/contracts';
import type {KanbanBoardSummary,KanbanExternalReference,KanbanRecordProgress,KanbanRecordResource} from '@nestos/kanban/contracts';
import type {KanbanPresentation} from './ports';
import {decisionProjectReferences,type DecisionTablePage,type DecisionTableRow} from './decision-table-data';
import {escapeAttr,escapeHTML} from './html';
import {resourceSummary} from './decision-resources';
import {decisionFailure} from './decision-conversations';
import {sessionLink} from './session-links';
import {decisionRowState,decisionRowPriority} from './decision-row-state';
import {DEFAULT_DECISION_SORT,type DecisionSort} from './decision-sort';
import {decisionTaskProgress} from './decision-task-progress';
import {decisionParticipation} from './decision-participation';
import {verificationStatus} from './verification-status';

export function decisionTable(ui:KanbanPresentation,page:DecisionTablePage,board?:KanbanBoardSummary,_selected?:KanbanExternalReference,url?:(id:string)=>string,resources?:readonly KanbanRecordResource[],sort:DecisionSort=DEFAULT_DECISION_SORT,boardForRow?:(row:DecisionTableRow)=>KanbanBoardSummary,extraActions?:(row:DecisionTableRow)=>string):string {
    const rows=page.decisionRows??page.items.map(value=>({kind:'record' as const,value}));
    const selection=decisionArchiveHeader(ui,page.items,page.archiveView,rows.flatMap(row=>row.kind==='conversation'?[row.value]:[]));
    const columns=['name','resourceProjects','decisionTable.status','decisionTable.phase','decisionTable.sessions','itemCreatedAt','lastActivity','decisionTable.actions'];
    return `${page.conversationCode?`<p role="alert">${escapeHTML(ui.text('decisionTable.draftsReadFailed'))} ${escapeHTML(decisionFailure(ui,page.conversationCode))} <button type="button" data-action="refresh">${escapeHTML(ui.text('retry'))}</button></p>`:''}<div class="kanban__decision-scroll" tabindex="0" aria-label="${escapeAttr(ui.text('decision'))}"><table class="kanban__decision-table"><thead><tr>${columns.map(key=>sortHeader(ui,key,sort,selection)).join('')}</tr></thead><tbody>${rows.map(row=>tableRow(ui,row,boardForRow?.(row)??board,url,resources,page.dismissAvailable,page.archiveView,page.dismissConversationAvailable,!!boardForRow,extraActions?.(row))).join('')||`<tr><td colspan="8">${escapeHTML(ui.text('emptyRecords'))}</td></tr>`}</tbody></table></div>`;
}
function sortHeader(ui:KanbanPresentation,key:string,sort:DecisionSort,selection:string):string {
    const field=key==='name'?'title':key==='lastActivity'?'activity':key==='itemCreatedAt'?'created':key==='decisionTable.status'?'progress':key==='resourceProjects'?'project':undefined;
    if(!field)return `<th scope="col">${escapeHTML(ui.text(key))}</th>`;
    const status=field==='progress',selected=status?sort===DEFAULT_DECISION_SORT:sort.startsWith(field+'-');
    const direction=status?'other':sort.endsWith('asc')?'ascending':'descending';
    const next=status?DEFAULT_DECISION_SORT:field+'-'+(selected?(direction==='descending'?'asc':'desc'):field==='title'?'asc':'desc');
    const hint=['title','activity','created'].includes(field)?` title="${escapeAttr(ui.text('decisionTable.sort.'+next))}"`:'';
    return `<th scope="col" aria-sort="${selected?direction:'none'}">${key==='name'?selection:''}<button type="button" data-action="decision-sort-column" data-sort="${next}"${hint}>${escapeHTML(ui.text(key))}<span class="kanban__sort-indicator" aria-hidden="true"></span></button></th>`;
}
function tableRow(ui:KanbanPresentation,row:DecisionTableRow,board?:KanbanBoardSummary,url?:(id:string)=>string,resources?:readonly KanbanRecordResource[],dismiss=false,archiveView?:DecisionArchiveView,dismissConversation=false,multipleBoards=false,extraActions=''):string {
    const value=row.value,record=row.kind==='record'?row.value:undefined,progress=decisionRowState(row);
    const title=value.title??ui.text('decisionDiscussion')+' · '+formatDateTime(new Date(value.createdAt));
    const identity=record?board?kanbanReference(board,record):record.id:value.id.slice(0,8);
    const attention=decisionRowPriority(row)===0?`<span class="kanban__decision-attention" data-decision-attention>${escapeHTML(ui.text('decisionAttention'))}${record&&dismiss&&row.kind==='record'?`<button type="button" data-action="dismiss-decision-attention" data-attention-record="${escapeAttr(record.id)}" data-attention-fingerprint="${recordAttentionFingerprint(record,row.conversations??(row.conversation?[row.conversation]:[]))}" title="${escapeAttr(ui.text('dismissDecisionAttention'))}" aria-label="${escapeAttr(ui.text('dismissDecisionAttention'))}">${ui.icons.close||escapeHTML(ui.text('dismissDecisionAttention'))}</button>`:row.kind==='conversation'&&dismissConversation?`<button type="button" data-action="dismiss-conversation-attention" data-conversation-id="${escapeAttr(value.id)}" data-conversation-fingerprint="${conversationAttentionFingerprint(row.value)}" title="${escapeAttr(ui.text('dismissDecisionAttention'))}" aria-label="${escapeAttr(ui.text('dismissDecisionAttention'))}">${ui.icons.close||escapeHTML(ui.text('dismissDecisionAttention'))}</button>`:''}</span>`:'';
    const phase=progress.state==='completed'?ui.text('taskPhase.completed'):progress.phase?ui.text(['planning','execution'].includes(progress.phase)?'decisionTable.phase.'+progress.phase:'taskPhase.'+progress.phase):'—';
    const archive=record?.archivedAt!==undefined?`<small data-decision-archived>${escapeHTML(ui.text('decisionTable.state.archived'))}</small>`:'';
    const recurring=record?.recurrence?`<small data-recurrence-state>${escapeHTML(ui.text('recurrence.title'))} · ${escapeHTML(ui.text('recurrence.state.'+record.recurrence.state))}</small>`:'';
    return `<tr${multipleBoards&&board?` data-decision-board="${escapeAttr(board.id)}"`:''}${row.kind==='conversation'?` data-conversation-id="${escapeAttr(value.id)}" data-conversation-fingerprint="${conversationAttentionFingerprint(row.value)}"${!multipleBoards&&row.value.unavailable?.cleanupAllowed?' data-reference-unavailable="true"':''}`:''} data-decision-row="${row.kind}" data-decision-state="${escapeAttr(progress.state)}"><td title="${escapeAttr(value.id)}">${record?decisionArchiveCheckbox(ui,record,archiveView):row.kind==='conversation'?decisionDraftCheckbox(ui,row.value,archiveView?.drafts):''}${attention}${rowTitle(ui,row,identity,title,url)}</td><td>${projectCell(ui,row,resources,multipleBoards)}</td><td>${decisionStatus(ui,progress,record?.status)}${archive}${recurring}${['waived','mixed'].includes(progress.completion??'')?`<small data-decision-completion title="${escapeAttr(ui.text('decisionTable.waivedHelp'))}">${escapeHTML(ui.text('decisionTable.waived'))}</small>`:''}${progress.verification?.length?verificationStatus(ui,progress.verification):reasonCell(ui,progress.reason)}${interactionActions(ui,progress)}${followUpCell(ui,progress)}</td><td>${decisionTaskProgress(ui,progress,phase)}</td><td>${conversationCell(ui,row,progress,board?.id??'',url)}</td><td data-label="${escapeAttr(ui.text('itemCreatedAt'))}">${timeCell(ui,value.createdAt)}</td><td data-label="${escapeAttr(ui.text('lastActivity'))}" title="${escapeAttr(ui.text('decisionTable.activityHelp'))}">${timeCell(ui,progress.lastActivityAt)}${record?.archivedAt!==undefined?`<small>${escapeHTML(ui.text('decisionTable.archivedAt'))} ${timeCell(ui,record.archivedAt)}</small>`:''}</td><td>${rowActions(ui,row,progress,url,board?.id,multipleBoards)}${extraActions}</td></tr>`;
}
function interactionActions(ui:KanbanPresentation,progress:KanbanRecordProgress):string {
    const rows=progress.interactions??[];
    const primary=progress.state==='needs-action'&&progress.reason==='authorization-required'?rows.find(row=>row.kind==='approval'):undefined;
    return rows.filter(row=>row!==primary).map(row=>`<button type="button" data-action="open-session-interaction" data-interaction-resource="${escapeAttr(row.resourceId)}" title="${escapeAttr(row.title)}">${escapeHTML(ui.text(row.kind==='approval'?'viewAuthorization':'viewSessionInput'))}${rows.length>1?' · '+escapeHTML(row.title):''}</button>`).join('');
}
function followUpCell(ui:KanbanPresentation,progress:KanbanRecordProgress):string {
    return (progress.followUps??[]).map(followUp=>`<small data-decision-follow-up>${escapeHTML(ui.text(followUp.state==='unknown'?'decisionTable.followUpUnknown':followUp.state==='blocked'?'decisionTable.followUpBlocked':'decisionTable.followUpPending'))} · ${escapeHTML(ui.text('operationAction.'+followUp.phase))}${followUp.code?' · '+escapeHTML(decisionFailure(ui,followUp.code)):''}</small>`).join('');
}
function reasonCell(ui:KanbanPresentation,reason?:string):string {
    if(!reason||reason==='authorization-required')return '';
    const key='decisionTable.reason.'+reason,label=ui.text(key),task=ui.text('taskReason.'+reason.split(':')[0]);
    return `<small class="kanban__decision-reason">${escapeHTML(label===key||label==='kanban.'+key?(task!=='taskReason.'+reason.split(':')[0]&&task!=='kanban.taskReason.'+reason.split(':')[0]?task:decisionFailure(ui,reason)):label)}</small>`;
}
function rowTitle(ui:KanbanPresentation,row:DecisionTableRow,identity:string,title:string,url?:(id:string)=>string):string {
    if(row.kind==='record')return `<button type="button" class="kanban__record-title" data-record="${escapeAttr(row.value.id)}">${entityTypeIcon(ui,'decision')}<small class="kanban__item-reference">${escapeHTML(identity)}</small>${priorityBadge(ui,row.value.priority)}<span>${escapeHTML(title)}</span></button>`;
    const id=row.value.resourceId;return id?sessionLink(ui,id,identity+' · '+title,url?.(id)):escapeHTML(identity+' · '+title);
}
function projectCell(ui:KanbanPresentation,row:DecisionTableRow,resources:readonly KanbanRecordResource[]|undefined,includeIdentity:boolean):string {
    if(row.kind==='conversation'&&row.value.unavailable?.kind==='project')return escapeHTML(ui.text('decisionTable.projectRemoved'));
    return resourceSummary(ui,decisionProjectReferences(row),resources,includeIdentity)||escapeHTML(ui.text('decisionTable.unassignedProjects'));
}
function conversationCell(ui:KanbanPresentation,row:DecisionTableRow,progress:KanbanRecordProgress,boardId:string,url?:(id:string)=>string):string {
    if(row.kind==='record'&&row.value.status!=='draft')return decisionParticipation(ui,progress,row.value.itemIds,boardId);
    const sessions=row.kind==='conversation'?[row.value]:row.conversations??(row.conversation?[row.conversation]:[]);
    const session=sessions.find(session=>session.purpose!=='coordination');
    const resource=row.kind==='record'?row.value.discussionSessionId??session?.resourceId:row.value.resourceId;
    if(!resource)return `<small>${escapeHTML(ui.text('decisionTable.decisionSessionPending'))}</small>`;
    return `<div>${sessionLink(ui,resource,ui.text('enterDecisionSession'),url?.(resource))}${session?`<small>${escapeHTML(ui.text('decisionTable.sessionState.'+session.state))}</small>${reasonCell(ui,session.code)}`:''}</div>`;
}
function rowActions(ui:KanbanPresentation,row:DecisionTableRow,progress:KanbanRecordProgress,url?:(id:string)=>string,boardId?:string,multipleBoards=false):string {
    if(row.kind==='conversation'&&row.value.unavailable?.cleanupAllowed&&!multipleBoards)return `<button type="button" data-action="cleanup-conversation-reference" data-conversation-id="${escapeAttr(row.value.id)}" data-conversation-fingerprint="${conversationAttentionFingerprint(row.value)}">${escapeHTML(ui.text('cleanupConversationReference'))}</button>`;
    if(row.kind==='conversation'&&row.value.harnessSelectionEditable)return `<button type="button" data-action="reselect-decision-harness" data-conversation-id="${escapeAttr(row.value.id)}">${escapeHTML(ui.text('reselectDecisionHarness'))}</button>`;
    const record=row.kind==='record'?row.value:undefined,sessions=row.kind==='record'?row.conversations??(row.conversation?[row.conversation]:[]):[];
    const discussion=record?.discussionSessionId??sessions.find(session=>session.purpose!=='coordination')?.resourceId??(row.kind==='conversation'?row.value.resourceId:undefined);
    const source=row.kind==='conversation'?row.value.sourceResourceId:sessions.find(session=>session.sourceResourceId)?.sourceResourceId;
    const sourceLink=source?sessionLink(ui,source,ui.text('loopSourceSession'),url?.(source)):'';
    const original=discussion?sessionLink(ui,discussion,ui.text(record?'enterDecisionSession':'decisionTable.openDraft'),url?.(discussion)):'';
    const targets=record&&record.status!=='draft'?managementTasks({itemIds:progress.groupIds??record.itemIds},[],progress.boardId??boardId??''):[];
    const primary=targets.length>1?`<button type="button" class="kanban__primary" data-record="${escapeAttr(record!.id)}">${escapeHTML(ui.text('decisionTable.managementTasks',{count:targets.length}))}</button>`
        :targets.map(target=>managementTaskLink(ui,target,ui.text('viewCoordinationTask'),true)).join('');
    const actionable=['needs-action','failed','checking'].includes(progress.state),issues=record?.attentionTasks??[];
    const issueBoard=boardId??progress.boardId??'',targetBoard=progress.boardId??boardId??'';
    const blocked=progress.state==='needs-action'&&progress.phase==='error';
    const listed=issues.some(issue=>issue.itemId===progress.itemId&&issueBoard===targetBoard);
    const affected=actionable&&progress.itemId&&!listed&&!targets.some(target=>target.itemId===progress.itemId&&target.boardId===targetBoard)
        ?managementTaskLink(ui,{boardId:targetBoard,itemId:progress.itemId},ui.text(blocked?'decisionTable.openBlockedTask':'decisionTable.viewTask')):'';
    const pending=issues.map(issue=>`<div class="kanban__decision-issue">${managementTaskLink(ui,{boardId:issueBoard,itemId:issue.itemId},blocked&&issue.itemId===progress.itemId&&issueBoard===targetBoard?ui.text('decisionTable.openBlockedTask'):issue.title)}${multipleBoards?'':`<button type="button" data-action="open-task-communication" data-communication-item="${escapeAttr(issue.itemId)}">${escapeHTML(ui.text('openPendingSession'))}</button>`}</div>`).join('');
    const followUps=(progress.followUps??[]).map(followUp=>managementTaskLink(ui,followUp,ui.text('decisionTable.openFollowUp'))).join('');
    return `<div class="kanban__decision-table-actions">${primary||(record?.status==='draft'||!record?original:'')}${sourceLink}${pending}${affected}${followUps}</div>`;
}
function timeCell(ui:KanbanPresentation,at:number):string {
    const date=new Date(at);if(!Number.isFinite(date.getTime()))return escapeHTML(ui.text('unknown'));
    return `<time datetime="${escapeAttr(date.toISOString())}">${escapeHTML(formatDateTime(date))}</time>`;
}
