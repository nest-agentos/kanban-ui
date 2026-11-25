import type {KanbanProjectRecord, KanbanRecordExecution, KanbanRecordResource} from '@nestos/kanban/contracts';
import {formatDateTime} from '@nestos/ui-common';
import {managementTaskLink} from './decision-entry';
import {escapeAttr, escapeHTML} from './html';
import type {KanbanPresentation} from './ports';
import {button} from './view';
import {recurrenceView} from './decision-recurrence';
import {resourceSummary} from './decision-resources';

export interface LoopDecision {
    title: string;
    recordId?: string;
    record?: KanbanProjectRecord;
    project?: {href:string;label:string};
    session?: string;
    content?: string;
    rationale?: string;
    status?: string;
}

export function loopBoardView(ui: KanbanPresentation, decision: LoopDecision, runs: KanbanRecordExecution[], decisionTab: boolean,
    previous: boolean, next: boolean, resources?:readonly KanbanRecordResource[]): string {
    const {title, session} = decision;
    const projects=resourceSummary(ui,decision.record?.externalRefs,resources,true);
    return `<header class="kanban__page-header" data-titlebar><span class="kanban__navigation" data-navigation></span>
        <div class="kanban__board-heading"><h2 data-titlebar-title>${escapeHTML(title)}</h2></div>
        <span class="kanban__window-navigation" data-window-navigation></span>${session ? `<button type="button" data-session="${escapeAttr(session)}">${escapeHTML(ui.text('enterSession'))}</button>` : ''}
        ${button(ui, 'refresh', 'refresh')}</header>
        <nav class="kanban__context-tabs" aria-label="${escapeAttr(title)}">
        ${loopTab(ui, 'decision', decisionTab)}${loopTab(ui, 'board', !decisionTab)}</nav>
        ${decisionTab ? loopDecisionView(ui, decision, projects) : ''}
        ${!decisionTab || decision.record ? loopHistoryView(ui, title, runs, projects, decisionTab, !decisionTab && previous, !decisionTab && next) : ''}`;
}

function loopHistoryView(ui: KanbanPresentation, title: string, runs: KanbanRecordExecution[], projects: string,
    decisionTab: boolean, previous: boolean, next: boolean): string {
    return `<section class="kanban__record-list" aria-label="${escapeAttr(ui.text('recurrence.history'))}">
        ${decisionTab ? `<h3>${escapeHTML(ui.text('recurrence.latestManagementTask'))}</h3>` : ''}
        ${(decisionTab ? runs.filter(run => run.managementTasks?.some(task => task.reference || !task.code)).slice(0,1) : runs)
            .map(run => loopRound(ui, title, run, projects)).join('') || `<p>${escapeHTML(ui.text('emptyItems'))}</p>`}
        ${previous || next ? `<footer class="kanban__toolbar">${previous ? button(ui, 'loop-previous', 'recurrence.previous') : ''}${next ? button(ui, 'loop-next', 'recurrence.more') : ''}</footer>` : ''}
        </section>`;
}

function loopDecisionView(ui: KanbanPresentation, decision: LoopDecision, projects:string): string {
    const {title, session, content, rationale, status, project} = decision;
    const label = escapeHTML(title);
    const heading = session && !decision.record ? `<button type="button" data-session="${escapeAttr(session)}">${label}</button>` : label;
    return `<div class="kanban__record-list"><article class="kanban__card" data-loop-decision>
        <h3>${heading}</h3>${status ? `<p>${escapeHTML(ui.text(status))}</p>` : ''}
        ${content ? `<div class="kanban__prose">${escapeHTML(content)}</div>` : ''}
        ${rationale ? `<h4>${escapeHTML(ui.text('rationale'))}</h4><div class="kanban__prose">${escapeHTML(rationale)}</div>` : ''}
        ${projects}
        ${project ? `<p>${escapeHTML(ui.text('recurrence.projectDirectory'))} <a href="${escapeAttr(project.href)}">${escapeHTML(project.label)}</a></p>` : ''}
        ${decision.record ? recurrenceView(ui, decision.record) + button(ui,'loop-tab-board','recurrence.history') : ''}
        </article></div>`;
}

function loopTab(ui: KanbanPresentation, tab: 'decision' | 'board', active: boolean): string {
    return `<button type="button" data-action="loop-tab-${tab}"${active ? ' aria-current="page"' : ''}>${escapeHTML(ui.text(tab === 'board' ? 'recurrence.history' : 'tabDecision'))}</button>`;
}

function loopRound(ui: KanbanPresentation, title: string, run: KanbanRecordExecution, projects:string): string {
    const date = formatDateTime(new Date(run.scheduledAt ?? run.createdAt));
    const ids = run.rootItemId ? [run.rootItemId] : [...new Set(run.itemIds ?? [])];
    const tasks = ids.map(id => {
        const task = run.managementTasks?.find(task => task.id === id);
        const status = task?.task ? ui.text('taskPhase.' + task.task.phase) : ui.text(run.state);
        const quantity = run.manualCardCount === undefined ? '' : ' · ' + ui.text('recurrence.cardsCreated', {count:run.manualCardCount});
        return loopTask(ui, run.boardId, id, date + ' · ' + (task?.title ?? title), task?.reference, projects, status + quantity);
    }).join('');
    return `<article class="kanban__card" data-loop-round>${tasks || `<strong>${escapeHTML(date + ' · ' + title)}</strong>`}
        ${!tasks || run.code ? `<span role="status">${escapeHTML(ui.text(run.state))}${run.code ? ' · ' + escapeHTML(run.code) : ''}</span>` : ''}</article>`;
}

export function loopTask(ui: KanbanPresentation, boardId: string, itemId: string, title: string, reference?: string, projects='', status?: string): string {
    const attrs = `data-loop-board="${escapeAttr(boardId)}" data-loop-item="${escapeAttr(itemId)}"`;
    return `<section data-loop-task><div class="kanban__actions">${managementTaskLink(ui, {boardId, itemId}, reference ? reference + ' · ' + title : title)}
        ${status ? `<span role="status">${escapeHTML(status)}</span>` : ''}
        <button type="button" data-action="loop-task-detail" ${attrs} aria-expanded="false">${escapeHTML(ui.text('loopTaskDetails'))}</button></div>${projects}<div data-loop-task-detail hidden></div></section>`;
}

export function loopTaskDetail(ui: KanbanPresentation, boardId: string, item: {id: string; title: string; responsibility: string; acceptance: string}): string {
    const fields = [['responsibility', item.responsibility], ['acceptance', item.acceptance]];
    const copy = [item.title, ...fields.map(([label, value]) => ui.text(label) + '\n' + value)].join('\n\n');
    return `<div data-loop-task-links></div><dl>${fields.map(([label, value]) => `<dt>${escapeHTML(ui.text(label))}</dt><dd>${escapeHTML(value)}</dd>`).join('')}</dl>
        <button type="button" data-action="copy-reference" data-copy="${escapeAttr(copy)}">${escapeHTML(ui.text('loopCopyTask'))}</button>
        <div data-loop-children data-loop-board="${escapeAttr(boardId)}" data-loop-item="${escapeAttr(item.id)}"></div>`;
}
