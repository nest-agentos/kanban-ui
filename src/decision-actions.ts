import type {KanbanProjectRecord,KanbanRecordExecution,KanbanPlanningSession} from '@nestos/kanban/contracts';
import type {KanbanPresentation} from './ports';
import {escapeHTML} from './html';
import {sessionLink} from './session-links';
import {button} from './view';

export function decisionActions(ui:KanbanPresentation,record:KanbanProjectRecord,runs:KanbanRecordExecution[],controls:boolean):string {
    if(record.kind!=='decision'||record.deletedAt!==undefined||record.archivedAt!==undefined)return '';
    if(record.status==='draft')return controls?`<div class="kanban__actions">${button(ui,'record-control-cancel','cancelDecision')}</div>`:'';
    const active=runs.filter(run=>run.archivedAt===undefined),paused=active.some(run=>['paused','pausing','resuming'].includes(run.state));
    const start=record.status==='confirmed'&&!record.recurrence&&!active.some(run=>run.scheduledAt===undefined)&&!record.recurrenceFence?.pending.length;
    return `<div class="kanban__decision-actions kanban__actions" data-detail-actions aria-label="${escapeHTML(ui.text('decisionActions'))}">
        ${paused&&controls?button(ui,'record-control-resume','resumeDecision',true):'<span data-decision-continue></span>'}
        ${start?`${button(ui,'run-record','runRecord',true)}<details><summary>${escapeHTML(ui.text('referenceActions'))}</summary>${button(ui,'run-record-separate','runRecordSeparate')}</details>`:''}
        ${controls?button(ui,'record-control-restart','restartDecision'):''}
        ${controls&&record.status==='confirmed'&&(!active.length||active.some(run=>!['completed','cancelled'].includes(run.state)))?button(ui,'record-control-cancel','cancelDecision'):''}
        ${controls&&!paused&&active.some(run=>!['completed','cancelled','failed'].includes(run.state))?button(ui,'record-control-pause','pauseDecision'):''}
        </div>`;
}
export function decisionContinue(ui:KanbanPresentation,sessions:KanbanPlanningSession[],url?: (id:string)=>string|undefined):string {
    return sessions.map(session=>{const id=session.resourceId??session.sessionId;
        return sessionLink(ui,id,ui.text(session.state==='waiting-input'?'continueClarification':session.state==='completed'?'openPlanningSession':'continueDecisionSession'),url?.(id));
    }).join('');
}
