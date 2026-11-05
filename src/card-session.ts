import type {KanbanSessionItemSummary} from '@nestos/kanban/contracts';
import type {KanbanPresentation} from './ports';
import {sessionLink} from './session-links';
import {executionBadge} from './session-view';
export function cardSessionId(item:KanbanSessionItemSummary):string|undefined{
    return item.execution?.resourceId??item.task?.sessionId??item.execution?.sessionId??item.planningSession?.resourceId??item.planningSession?.sessionId;
}
export function cardSessionView(ui:KanbanPresentation,item:KanbanSessionItemSummary,url?: (id:string)=>string):string{
    if(item.execution)return executionBadge(ui,item.execution,url);
    const id=cardSessionId(item);
    if(!id)return '';
    const label=item.planningSession?item.planningSession.state==='waiting-input'?'continueClarification':'planningSession':'executionSession';
    return sessionLink(ui,id,ui.text(label),url?.(id));
}
