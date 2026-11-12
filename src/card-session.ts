import {kanbanTaskType,type KanbanSessionItemSummary} from '@nestos/kanban/contracts';
import type {KanbanPresentation} from './ports';
import {sessionLink} from './session-links';
import {escapeHTML,escapeAttr} from './html';
import {date} from './item-summary';
export function cardSessionId(item:KanbanSessionItemSummary):string|undefined{
    if(kanbanTaskType(item)==='coordination')return undefined;
    return item.execution?.resourceId??item.task?.sessionId??item.execution?.sessionId;
}
export function cardSessionView(ui:KanbanPresentation,item:KanbanSessionItemSummary,url?: (id:string)=>string,compact=false):string{

    if(kanbanTaskType(item)==='coordination')return `<button type="button" class="kanban__card-session" data-action="open-task-session" data-participation-kind="management" data-progress-item="${escapeAttr(item.id)}">${escapeHTML(ui.text('openCoordinationConversation'))}</button>`;
    const id=cardSessionId(item);
    if(!id)return '';
    const label='enterSession';
    const session=item.execution;
    return `<div class="kanban__card-session">${sessionLink(ui,id,ui.text(label),url?.(id))}${session&&!compact?`<small>${escapeHTML(ui.text('sessionState.'+session.state))}${session.stale?' · '+escapeHTML(ui.text('activityStale')):''}</small><small>${escapeHTML(ui.text('lastActivity'))} · ${escapeHTML(session.lastActivityAt===undefined?ui.text('activityUnknown'):date(session.lastActivityAt))}</small>`:''}</div>`;
}
