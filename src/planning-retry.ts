import type {KanbanItem} from '@nestos/kanban/contracts';
import type {KanbanPresentation} from './ports';
import {escapeHTML} from './html';
import {button} from './view';

export const planningRetryWaitMs = 30_000;
export interface PlanningRetry {
    boardId: string;
    itemId: string;
    itemRevision: number;
    previousEpoch?: string;
    retryId: string;
    phase: 'submitting' | 'accepted' | 'unknown';
    since: number;
}

export function canRetryPlanning(item: KanbanItem): boolean {
    return activePlanning(item) && item.analysis?.state === 'failed';
}

function activePlanning(item: KanbanItem): boolean {
    return item.purpose === 'planning' && !item.owner && item.deletedAt === undefined && !['completed', 'cancelled'].includes(item.status);
}

export function observedPlanningRetry(item: KanbanItem): boolean {
    return activePlanning(item) && !!item.launch?.analysisEpoch && (!item.analysis || item.analysis.state === 'analyzing');
}

export function planningRetryView(ui: KanbanPresentation, item: KanbanItem, retry?: PlanningRetry, now = Date.now()) {
    if (!activePlanning(item)) return {html: ''};
    const phase = retry?.phase ?? (observedPlanningRetry(item) ? 'accepted' : undefined);
    if (!phase) return {html: canRetryPlanning(item) ? `<div class="kanban__actions">${button(ui, 'retry-analysis', 'retryCoordinationPlanning')}</div>` : ''};

    const since = retry?.since ?? item.updatedAt;
    const wait = Math.min(planningRetryWaitMs, since + planningRetryWaitMs - now);
    const label = phase === 'submitting' ? 'planningRetrySubmitting' : phase === 'unknown' ? 'planningRetryUnknown' : 'planningRetryRunning';
    const check = phase === 'unknown' || (phase === 'accepted' && wait <= 0);
    const status = phase === 'accepted' && check ? `<p role="status">${escapeHTML(ui.text('planningRetryWaiting'))}</p>` : '';
    return {
        html: `<div class="kanban__actions"><button type="button" data-action="retry-analysis" disabled>${escapeHTML(ui.text(label))}</button>${check ? button(ui, 'refresh-planning-retry', 'planningRetryRefresh') : ''}</div>${status}`,
        wait: phase === 'accepted' && wait > 0 ? wait : undefined,
    };
}
