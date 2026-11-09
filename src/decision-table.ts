import {kanbanReference} from '@nestos/kanban/contracts';
import type {KanbanBoardSummary,KanbanExternalReference,KanbanRecordSummary} from '@nestos/kanban/contracts';
import type {KanbanPresentation} from './ports';
import type {DecisionTablePage,DecisionTableRow} from './decision-table-data';
import {escapeAttr,escapeHTML} from './html';
import {resourceSummary} from './decision-resources';
import {decisionFailure} from './decision-conversations';
import {sessionLink} from './session-links';

export function decisionTable(ui:KanbanPresentation,page:DecisionTablePage,board?:KanbanBoardSummary,selected?:KanbanExternalReference,url?:(id:string)=>string):string {
    const rows=page.decisionRows??page.items.map(value=>({kind:'record' as const,value}));
    return `${page.conversationCode?`<p role="alert">${escapeHTML(ui.text('decisionTable.draftsReadFailed'))} ${escapeHTML(decisionFailure(ui,page.conversationCode))} <button type="button" data-action="refresh">${escapeHTML(ui.text('retry'))}</button></p>`:''}<div class="kanban__decision-scroll" tabindex="0" aria-label="${escapeAttr(ui.text('decision'))}"><table class="kanban__decision-table"><thead><tr>${['name','resourceProjects','decisionTable.status','itemCreatedAt','decisionTable.actions'].map(key=>`<th scope="col">${escapeHTML(ui.text(key))}</th>`).join('')}</tr></thead><tbody>${rows.map(row=>tableRow(ui,row,board,selected,url)).join('')||`<tr><td colspan="5">${escapeHTML(ui.text('emptyRecords'))}</td></tr>`}</tbody></table></div>`;
}
function tableRow(ui:KanbanPresentation,row:DecisionTableRow,board?:KanbanBoardSummary,selected?:KanbanExternalReference,url?:(id:string)=>string):string {
    const value=row.value,record=row.kind==='record'?row.value:undefined,conversation=row.kind==='conversation'?row.value:row.conversation;
    const title=value.title??ui.text('decisionDiscussion')+' · '+new Date(value.createdAt).toLocaleString();
    const identity=record?board?kanbanReference(board,record):record.id:value.id.slice(0,8);
    const state=record?conversation?.state==='blocked'?'discussion-blocked':recordState(record):'conversation.'+conversation!.state;
    const titleLink=rowTitle(ui,row,title,url);
    const reason=conversation?.code;
    return `<tr data-decision-row="${row.kind}" data-decision-state="${escapeAttr(state)}"><td>${titleLink}<small title="${escapeAttr(value.id)}">${escapeHTML(identity)}</small></td><td>${projectCell(ui,row,selected)}</td><td><span class="kanban__decision-status">${escapeHTML(ui.text('decisionTable.state.'+state))}</span>${record?.archivedAt!==undefined?`<small>${escapeHTML(ui.text(record.status))}</small>`:''}${reason?`<details><summary>${escapeHTML(ui.text('decisionTable.failureReason'))}</summary><p>${escapeHTML(decisionFailure(ui,reason))}</p></details>`:''}</td><td>${timeCell(ui,value.createdAt)}</td><td>${rowActions(ui,row,url)}</td></tr>`;
}
function rowTitle(ui:KanbanPresentation,row:DecisionTableRow,title:string,url?:(id:string)=>string):string {
    if(row.kind==='record')return `<button type="button" data-record="${escapeAttr(row.value.id)}">${escapeHTML(title)}</button>`;
    const id=row.value.resourceId;return id?sessionLink(ui,id,title,url?.(id)):escapeHTML(title);
}
function projectCell(ui:KanbanPresentation,row:DecisionTableRow,selected?:KanbanExternalReference):string {
    const references=(row.kind==='record'?row.value.externalRefs:row.value.resources)??[],role=selected?ui.resourceRole?.(selected,references):undefined;
    return `${resourceSummary(ui,references)||escapeHTML(ui.text('decisionTable.unassignedProjects'))}${role?`<small>${escapeHTML(role)}</small>`:''}`;
}
function rowActions(ui:KanbanPresentation,row:DecisionTableRow,url?:(id:string)=>string):string {
    const record=row.kind==='record'?row.value:undefined,sessionId=row.kind==='record'?row.value.discussionSessionId??row.conversation?.resourceId:row.value.resourceId;
    const task=record?.attentionItemId?`<button type="button" data-item="${escapeAttr(record.attentionItemId)}">${escapeHTML(ui.text('viewCoordinationTask'))}</button>`:'';
    const session=record&&record.status!=='draft'?`<button type="button" data-action="open-record-coordination" data-coordination-record="${escapeAttr(record.id)}">${escapeHTML(ui.text('openCoordinationConversation'))}</button>`:sessionId?sessionLink(ui,sessionId,ui.text(record?'enterDecisionSession':'decisionTable.openDraft'),url?.(sessionId)):row.kind==='conversation'?`<span>${escapeHTML(ui.text('decisionSessionNotReady'))}</span>`:'';
    const pending=(record?.attentionTasks??[]).map(issue=>`<button type="button" data-action="open-task-communication" data-communication-item="${escapeAttr(issue.itemId)}">${escapeHTML(issue.title)} · ${escapeHTML(ui.text('openPendingSession'))}</button>`).join('');
    return `<div class="kanban__decision-table-actions">${pending}${task}${session}</div>`;
}
function recordState(record:KanbanRecordSummary):string {
    if(record.archivedAt!==undefined)return 'archived';
    if(record.status==='cancelling'||record.status==='cancelled'||record.status==='rejected'||record.status==='superseded')return record.status;
    if(record.attention==='error'||record.attention==='waiting-input')return record.attention;
    return record.status==='draft'?'draft':'confirmed';
}

function timeCell(ui:KanbanPresentation,at:number):string {
    const date=new Date(at);if(!Number.isFinite(date.getTime()))return escapeHTML(ui.text('unknown'));
    return `<time datetime="${escapeAttr(date.toISOString())}">${escapeHTML(date.toLocaleString())}</time>`;
}
