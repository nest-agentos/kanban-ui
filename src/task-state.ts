import {formatDateTime} from '@nestos/ui-common';
import {decisionFailure} from './decision-conversations';
import {menuButton} from './references';
import {sessionLink} from './session-links';
import {FORMAL_VERIFICATION_REQUIRED,SOURCE_HANDOFF_PENDING,type KanbanTaskProjection} from '@nestos/kanban/contracts';
import type {KanbanPresentation} from './ports';
import {escapeHTML, escapeAttr} from './html';

export function taskStatus(ui: KanbanPresentation, task?: KanbanTaskProjection, items: Array<{id: string; title: string}> = [],session?:{id:string;href?:string}): string {
    if (!task) return '';
    return `<span class="kanban__task-state" data-task-phase="${escapeAttr(task.phase)}"><span data-task-label>${task.phase==='waiting-input'&&session?sessionLink(ui,session.id,statusLabel(ui,task),session.href):escapeHTML(statusLabel(ui,task))}</span>${task.reason&&task.reason!==SOURCE_HANDOFF_PENDING ? `<small title="${escapeAttr(task.reason)}">${escapeHTML(task.reasonDetail??(task.phase==='waiting-input'&&!/^[A-Z][A-Z0-9_:.-]*$/.test(task.reason)?task.reason:taskReason(ui, task.reason, items)))}</small>` : ''}${task.phase === 'waiting-start' && task.reason !== 'MANUAL_START_REQUIRED' && task.startAt !== undefined ? `<time data-task-start-at="${task.startAt}" datetime="${new Date(task.startAt).toISOString()}">${escapeHTML(startTimeText(ui,task.startAt))}</time>` : ''}</span>`;
}
export function taskControls(ui: KanbanPresentation, task: KanbanTaskProjection, fixAvailable = false, menu = false): string {
    return task.actions.filter(action => ['run', 'pause', 'resume', 'edit', 'cancel', 'delete'].includes(action) || action === 'fix' && fixAvailable).map(action => {
        const label = ui.text('taskAction.' + action), icon = action==='cancel'?ui.icons.close:action==='delete'?ui.icons.delete:ui.icons[action as 'run' | 'pause' | 'resume' | 'fix' | 'edit'];
        if (menu) return menuButton(ui,'task-'+action,'taskAction.'+action,icon);
        return `<button type="button" data-action="task-${action}" title="${escapeAttr(label)}" aria-label="${escapeAttr(label)}">${icon ?? escapeHTML(label)}</button>`;
    }).join('');
}
/** Compact status keeps its accessible name and leaves actionable diagnostics visible. */
export function taskIndicator(ui: KanbanPresentation, task?: KanbanTaskProjection): string {
    if (!task) return '';
    const label = statusLabel(ui,task);
    return `<button type="button" class="kanban__indicator-button" data-context-help="${escapeAttr(label)}" title="${escapeAttr(label)}"><span class="kanban__task-indicator" data-task-phase="${escapeAttr(task.phase)}" role="img" title="${escapeAttr(label)}" aria-label="${escapeAttr(label)}">${ui.statusIcons?.[task.phase] ?? ui.icons.refreshView}</span></button>`;
}
function statusLabel(ui:KanbanPresentation,task:KanbanTaskProjection):string {
    if(task.reason===FORMAL_VERIFICATION_REQUIRED)return ui.text('taskReason.'+FORMAL_VERIFICATION_REQUIRED);
    if(task.reason===SOURCE_HANDOFF_PENDING)return ui.text(task.phase==='waiting-dependency'?'taskReason.GROUP_SOURCE_HANDOFF_PENDING':'taskReason.'+SOURCE_HANDOFF_PENDING);
    return ui.text(task.phase==='completed'&&task.completion&&['waived','mixed'].includes(task.completion)?'completionOutcome.'+task.completion:'taskPhase.'+task.phase);
}
export function taskDiagnostic(ui: KanbanPresentation, task?: KanbanTaskProjection, items: Array<{id: string; title: string}> = []): string {
    if (!task || !['error','unknown','waiting-input','waiting-dependency','paused','waiting-start'].includes(task.phase)) return '';
    return taskStatus(ui, task, items);
}

export function phaseFilter(ui: KanbanPresentation, selected?: string): string {
    const phases = ['cancelling','waiting-start','analyzing','queued','waiting-dependency','preparing','running','pausing','paused','resuming','waiting-input','error','review','completed','cancelled','unknown'];
    return `<label>${escapeHTML(ui.text('taskState'))}<select name="phase"><option value="">${escapeHTML(ui.text('all'))}</option>${phases.map(phase => `<option value="${phase}" ${phase === selected ? 'selected' : ''}>${escapeHTML(ui.text('taskPhase.'+phase))}</option>`).join('')}</select></label>`;
}

function startTimeText(ui:KanbanPresentation,startAt:number):string {
    if(startAt<=Date.now())return ui.text('taskReason.ADMISSION_PENDING');
    return ui.text('taskStartAt')+' '+formatDateTime(new Date(startAt))+' · '+Math.max(0,Math.ceil((startAt-Date.now())/1000))+'s';
}
export function updateTaskCountdowns(editor:HTMLElement,ui:KanbanPresentation):void {
    for(const node of editor.querySelectorAll<HTMLElement>('[data-task-start-at]')) {
        const at=Number(node.dataset.taskStartAt);if(Number.isFinite(at))node.textContent=startTimeText(ui,at);
    }
}

function taskReason(ui: KanbanPresentation, reason: string, items: Array<{id: string; title: string}>): string {
    const dependency=/^(DEPENDENCY_UNFINISHED|DEPENDENCY_FAILED|DEPENDENCY_CANCELLED|DEPENDENCY_MISSING):(.+)$/.exec(reason);
    if(dependency){
        const title=items.find(item=>item.id===dependency[2])?.title;
        return ui.text('taskReason.'+dependency[1])+' · '+(title??dependency[2]);
    }
    const key = 'taskReason.' + reason, value = ui.text(key);
    if(value!==key&&value!=='kanban.'+key)return value;
    const specific=decisionFailure(ui,reason);
    return specific===reason?ui.text('taskReason.DIAGNOSTIC_REQUIRED')+' · '+reason:specific;
}
