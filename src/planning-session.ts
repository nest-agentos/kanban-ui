import type {KanbanPlanningSession} from '@nestos/kanban/contracts';
import type {KanbanPresentation} from './ports';
import {escapeHTML} from './html';
import {sessionLink} from './session-links';

export function planningSessionsView(ui: KanbanPresentation, sessions: KanbanPlanningSession[], sessionUrl?: (id:string)=>string|undefined): string {
    if (!sessions.length) return '';
    return `<h4>${escapeHTML(ui.text('planningSession'))}</h4>${sessions.map(session => {
        const id = session.resourceId ?? session.sessionId, waiting = session.state === 'waiting-input';
        return `<p>${sessionLink(ui,id,ui.text(waiting?'continueClarification':'openPlanningSession'),sessionUrl?.(id))} · ${escapeHTML(session.title ?? session.itemId)} · ${escapeHTML(ui.text('sessionState.'+session.state))}</p>${waiting?`<p>${escapeHTML(ui.text('clarificationSessionHelp'))}</p>`:''}`;
    }).join('')}`;
}
