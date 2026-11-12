import type {KanbanRecordProgress,KanbanProgress} from '@nestos/kanban/contracts';
import type {KanbanPresentation} from './ports';
import {escapeHTML} from './html';

const phases:Array<[Exclude<keyof KanbanProgress,'phases'>,string]>=[['inProgress','running'],['waitingInput','waiting-input'],['errors','issue-count'],['review','review'],['paused','paused'],['waiting','waiting-start'],['cancelled','cancelled']];
/** Render domain counters without deriving a second decision state in the browser. */
export function decisionTaskProgress(ui:KanbanPresentation,progress:KanbanRecordProgress,fallback:string):string {
    if(!progress.tasks)return escapeHTML(fallback);
    const value=progress.tasks.execution;
    if(!value.total)return escapeHTML(fallback);
    const entries=value.phases&&Object.keys(value.phases).length?Object.entries(value.phases).filter(([phase])=>phase!=='completed')
        :phases.filter(([field])=>value[field]>0).map(([field,phase])=>[phase,value[field]] as const);
    const active=entries.filter(([,count])=>count&&count>0);
    const detailed=active.length>1||active.some(([phase])=>!['running','waiting-start'].includes(phase));
    const counts=detailed?active.map(([phase,count])=>escapeHTML(ui.text(phase==='issue-count'?'decisionTable.taskIssues':'taskPhase.'+phase))+' '+count).join(' · '):'';
    return `<div data-decision-task-kind="execution">${escapeHTML(ui.text('decisionTable.tasks.execution'))} ${escapeHTML(ui.text('decisionTable.taskCompletion',{completed:value.completed,total:value.total}))}${counts?`<small>${counts}</small>`:''}</div>`;
}
