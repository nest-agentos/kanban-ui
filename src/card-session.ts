import type {KanbanSessionItemSummary} from '@nestos/kanban/contracts';
import type {KanbanPresentation} from './ports';
import {sessionLink} from './session-links';
import {escapeHTML} from './html';
import {date} from './item-summary';
export function cardSessionId(item:KanbanSessionItemSummary):string|undefined{
    return item.execution?.resourceId??item.task?.sessionId??item.execution?.sessionId??item.planningSession?.resourceId??item.planningSession?.sessionId;
}
export function cardSessionView(ui:KanbanPresentation,item:KanbanSessionItemSummary,url?: (id:string)=>string):string{

    const id=cardSessionId(item);
    if(!id)return `<small class="kanban__card-session">${escapeHTML(ui.text('noExecutionSession'))}</small>`;
    const label=!item.execution&&item.planningSession?item.planningSession.state==='waiting-input'?'continueClarification':'planningSession':'executionSession';
    const session=item.execution??item.planningSession;
    return `<div class="kanban__card-session">${sessionLink(ui,id,ui.text(label),url?.(id))}${session?`<small>${escapeHTML(ui.text('sessionState.'+session.state))}${session.stale?' · '+escapeHTML(ui.text('activityStale')):''}</small><small>${escapeHTML(ui.text('lastActivity'))} · ${escapeHTML(session.lastActivityAt===undefined?ui.text('activityUnknown'):date(session.lastActivityAt))}</small>`:''}</div>`;
}
