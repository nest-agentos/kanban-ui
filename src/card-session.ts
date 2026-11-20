import {kanbanTaskType,type KanbanSessionItemSummary} from '@nestos/kanban/contracts';
import type {KanbanPresentation} from './ports';
import {decisionFailure} from './decision-conversations';
import {taskStatus} from './task-state';
import {sessionLink,sessionIconLink} from './session-links';
import {escapeAttr,escapeHTML} from './html';
import {date,compactActivityTime} from './item-summary';
function cardSessionId(item:KanbanSessionItemSummary):string|undefined{
    if(kanbanTaskType(item)==='coordination')return undefined;
    return item.execution?.resourceId??item.task?.sessionId??item.execution?.sessionId;
}
export function cardApprovalStatus(ui:KanbanPresentation,item:KanbanSessionItemSummary):string {
    const session=item.execution;
    if(kanbanTaskType(item)==='coordination'||!session?.resourceId||session.stale||session.state!=='waiting-approval')return '';
    if(item.task?.phase!=='running'&&item.task?.phase!=='waiting-input')return '';
    const label=ui.text('sessionState.waiting-approval'),action=ui.text('viewAuthorization');
    return `<span class="kanban__task-state" data-session-approval><span data-task-label>${escapeHTML(label)}</span><button type="button" class="kanban__card-session-link" data-action="open-session-interaction" data-interaction-resource="${escapeAttr(session.resourceId)}">${escapeHTML(action)}</button></span>`;
}
export function cardTaskStatus(ui:KanbanPresentation,item:KanbanSessionItemSummary,items:Array<{id:string;title:string}>=[],url?:(id:string)=>string):string {
    if(item.delivery)return deliveryCardStatus(ui,item);
    const id=cardSessionId(item);
    return cardApprovalStatus(ui,item)||taskStatus(ui,item.task,items,id?{id,href:url?.(id)}:undefined);
}
function deliveryCardStatus(ui:KanbanPresentation,item:KanbanSessionItemSummary):string {
    const delivery=item.delivery!;
    const mergeApproval=delivery.stage==='merge'&&delivery.state==='waiting-confirmation';
    const label=mergeApproval?ui.text('deliveryAwaitMerge'):delivery.stage==='cleanup'?ui.text(delivery.state==='blocked'?'deliveryCleanupFailed':'deliveryCleanupRunning'):
        ui.text(delivery.state==='blocked'?'deliveryCardBlocked':delivery.state==='waiting-confirmation'?'deliveryCardConfirmation':'deliveryCardRunning');
    const phase=delivery.state==='blocked'?'error':delivery.state==='waiting-confirmation'?'waiting-input':'running';
    const detail=delivery.code?`<small>${escapeHTML(decisionFailure(ui,delivery.code))}</small>`:'';
    const action=delivery.retryCleanup&&delivery.scopeId?
        `<button type="button" data-action="retry-card-cleanup" data-cleanup-item="${escapeAttr(item.id)}" data-cleanup-scope="${escapeAttr(delivery.scopeId)}">${escapeHTML(ui.text('operationRetryCleanup'))}</button>`
        :delivery.state==='running'?'':`<button type="button" data-item="${escapeAttr(item.id)}">${escapeHTML(ui.text(mergeApproval?'deliveryOpenMerge':'deliveryCardOpen'))}</button>`;
    return `<span class="kanban__task-state" data-task-phase="${phase}" data-delivery-state="${delivery.state}"><span data-task-label>${escapeHTML(label)}</span>${detail}${action}</span>`;
}

export function cardSessionView(ui:KanbanPresentation,item:KanbanSessionItemSummary,url?: (id:string)=>string,compact=false):string {
    const management=kanbanTaskType(item)==='coordination';
    const label=ui.text(management?'openCoordinationConversation':'enterSession');
    if(management)return `<span class="kanban__card-session"><button type="button" class="${compact?'kanban__icon-button':'kanban__card-session-link'}" data-action="open-task-session" data-participation-kind="management" data-progress-item="${escapeAttr(item.id)}" title="${escapeAttr(label)}" aria-label="${escapeAttr(label)}">${compact?ui.icons.session??ui.icons.link??ui.icons.more:escapeHTML(ui.text('enterSession'))}</button></span>`;
    const id=cardSessionId(item);if(!id)return '';
    const session=item.execution;
    const title=[label,session?.title,session?ui.text('sessionState.'+session.state):undefined,
        session?.stale?ui.text('activityStale'):undefined,session?.code,
        session?ui.text('lastActivity')+' · '+(session.lastActivityAt===undefined?ui.text('activityUnknown'):date(session.lastActivityAt)):undefined].filter(Boolean).join('\n');
    const link=compact?sessionIconLink(ui,id,label,url?.(id),title):sessionLink(ui,id,label,url?.(id),title);
    return `<span class="kanban__card-session" data-execution-state="${escapeAttr(session?.state??'unknown')}" data-stale="${!!session?.stale}" title="${escapeAttr(title)}">${link}${compact?'':sessionTime(ui,'sessionCreatedAt',session?.createdAt,'created')+sessionTime(ui,'lastActivity',session?.lastActivityAt,'activity')}</span>`;
}
function sessionTime(ui:KanbanPresentation,label:string,at:number|undefined,kind:string):string {
    if(at===undefined)return '';
    const title=ui.text(label)+' · '+date(at);
    return `<time data-session-${kind} datetime="${new Date(at).toISOString()}" title="${escapeAttr(title)}" aria-label="${escapeAttr(title)}">${escapeHTML(compactActivityTime(at))}</time>`;
}
