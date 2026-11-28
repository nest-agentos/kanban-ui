import {kanbanTaskType,type KanbanSessionItemSummary} from '@nestos/kanban/contracts';
import type {KanbanPresentation} from './ports';
import {sessionLink,sessionIconLink} from './session-links';
import {escapeAttr,escapeHTML} from './html';
import {date,compactActivityTime} from './item-summary';
export function cardSessionId(item:KanbanSessionItemSummary):string|undefined{
    if(kanbanTaskType(item)==='coordination')return undefined;
    return item.execution?.resourceId??item.task?.sessionId??item.execution?.sessionId;
}
export function cardSessionView(ui:KanbanPresentation,item:KanbanSessionItemSummary,url?: (id:string)=>string,compact=false):string {
    const management=kanbanTaskType(item)==='coordination';
    const label=ui.text(management?'openCoordinationConversation':'enterSession');
    const icon=ui.icons.session??ui.icons.link??ui.icons.more;
    if(management)return `<span class="kanban__card-session" data-session-kind="management"><button type="button" class="${compact?'kanban__icon-button':'kanban__card-session-link'}" data-action="open-task-session" data-participation-kind="management" data-progress-item="${escapeAttr(item.id)}" title="${escapeAttr(label)}" aria-label="${escapeAttr(label)}">${compact?icon:`<span class="kanban__session-dot" aria-hidden="true"></span>${icon?`<span class="kanban__session-badge-icon" aria-hidden="true">${icon}</span>`:''}<span>${escapeHTML(ui.text('enterSession'))}</span>`}</button></span>`;
    const id=cardSessionId(item);if(!id)return '';
    const session=item.execution;
    const title=[label,session?.title,session?ui.text('sessionState.'+session.state):undefined,
        session?.stale?ui.text('activityStale'):undefined,session?.code,
        session?ui.text('lastActivity')+' · '+(session.lastActivityAt===undefined?ui.text('activityUnknown'):date(session.lastActivityAt)):undefined].filter(Boolean).join('\n');
    const link=compact?sessionIconLink(ui,id,label,url?.(id),title):sessionLink(ui,id,label,url?.(id),title);
    const times=compact?'':`<span class="kanban__card-session-times">${sessionTime(ui,'sessionCreatedAt',session?.createdAt,'created')}${sessionTime(ui,'lastActivity',session?.lastActivityAt,'activity')}</span>`;
    return `<span class="kanban__card-session" data-execution-state="${escapeAttr(session?.state??'unknown')}" data-stale="${!!session?.stale}" title="${escapeAttr(title)}">${compact?link:`<span class="kanban__card-session-entry"><span class="kanban__session-dot" aria-hidden="true"></span>${link}</span>${times}`}</span>`;
}
function sessionTime(ui:KanbanPresentation,label:string,at:number|undefined,kind:string):string {
    if(at===undefined)return '';
    const title=ui.text(label)+' · '+date(at);
    return `<time data-session-${kind} datetime="${new Date(at).toISOString()}" title="${escapeAttr(title)}" aria-label="${escapeAttr(title)}">${escapeHTML(compactActivityTime(at))}</time>`;
}
