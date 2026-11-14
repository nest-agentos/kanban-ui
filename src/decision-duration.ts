import {formatDateTime} from '@nestos/ui-common';
import type {KanbanRecordProgress} from '@nestos/kanban/contracts';
import type {KanbanPresentation} from './ports';
import {escapeAttr,escapeHTML} from './html';
import {timeHint} from './context-hint';

export function executionDuration(start:number,end=Date.now()):string {
    const minutes=Math.floor(Math.max(0,end-start)/60000),hours=Math.floor(minutes/60),days=Math.floor(hours/24);
    return days?days+'d'+(hours%24?hours%24+'h':''):hours?hours+'h':minutes?minutes+'m':'<1m';
}
/** Only the persisted current attempt supplies the clock; creation and observation times cannot start it. */
export function decisionStatus(ui:KanbanPresentation,progress:KanbanRecordProgress,lifecycle?:string):string {
    const state=progress.state==='needs-action'&&progress.reason==='authorization-required'?'waiting-approval':progress.state;
    const label=ui.text('decisionTable.state.'+state),start=progress.startedAt,end=progress.finishedAt;
    const lifecycleText=lifecycle?ui.text('decisionTable.state.'+lifecycle):'';
    const timed=start!==undefined&&Number.isFinite(start);
    const title=timed?[lifecycleText,ui.text('decisionDurationHelp'),ui.text('executionStartedAt')+' · '+formatDateTime(new Date(start)),end===undefined?ui.text('executionInProgress'):ui.text('executionFinishedAt')+' · '+formatDateTime(new Date(end))].filter(Boolean).join('\n'):lifecycleText;
    const duration=timed?`<span data-execution-started-at="${start}"${end===undefined?'':` data-execution-finished-at="${end}"`}>${escapeHTML(executionDuration(start,end))}</span>`:'';
    const content=escapeHTML(label)+(timed?'（'+duration+'）':'');
    const approval=state==='waiting-approval'?progress.interactions?.find(row=>row.kind==='approval'):undefined;
    if(approval)return `<button type="button" class="kanban__decision-status kanban__decision-time" data-action="open-session-interaction" data-interaction-resource="${escapeAttr(approval.resourceId)}" title="${escapeAttr(title)}">${content}</button>`;
    return `<span class="kanban__decision-status" title="${escapeAttr(title)}">${timed?timeHint(content,title,'kanban__decision-time'):content}</span>`;
}
export function updateDecisionDurations(editor:HTMLElement):void {
    for(const node of editor.querySelectorAll<HTMLElement>('[data-execution-started-at]')){
        const start=Number(node.dataset.executionStartedAt),end=node.dataset.executionFinishedAt===undefined?undefined:Number(node.dataset.executionFinishedAt);
        if(Number.isFinite(start)&&(end===undefined||Number.isFinite(end)))node.textContent=executionDuration(start,end);
    }
}
