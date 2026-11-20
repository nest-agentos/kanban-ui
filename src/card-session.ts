import {kanbanTaskType,type KanbanSessionItemSummary} from '@nestos/kanban/contracts';
import type {KanbanPresentation} from './ports';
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
    const id=cardSessionId(item);
    return cardApprovalStatus(ui,item)||taskStatus(ui,item.task,items,id?{id,href:url?.(id)}:undefined);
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
