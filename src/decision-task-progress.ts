import type {KanbanRecordProgress,KanbanProgress} from '@nestos/kanban/contracts';
import type {KanbanPresentation} from './ports';
import {escapeHTML} from './html';

const phases:Array<[Exclude<keyof KanbanProgress,'phases'>,string]>=[['inProgress','running'],['waitingInput','waiting-input'],['errors','issue-count'],['review','review'],['paused','paused'],['waiting','waiting-start'],['cancelled','cancelled']];
/** Render domain counters without deriving a second decision state in the browser. */
export function decisionTaskProgress(ui:KanbanPresentation,progress:KanbanRecordProgress,fallback:string):string {
    if(!progress.tasks)return escapeHTML(fallback);
    return (['management','execution'] as const).map(kind=>{
        const value=progress.tasks![kind],entries=value.phases&&Object.keys(value.phases).length?Object.entries(value.phases).filter(([phase])=>phase!=='completed')
            :phases.filter(([field])=>value[field]>0).map(([field,phase])=>[phase,value[field]] as const);
        const counts=entries.filter(([,count])=>count&&count>0).map(([phase,count])=>escapeHTML(ui.text(phase==='issue-count'?'decisionTable.taskIssues':'taskPhase.'+phase))+' '+count).join(' · ');
        const completed=value.total?ui.text('decisionTable.taskCompletion',{completed:value.completed,total:value.total}):ui.text('decisionTable.noTasks');
        return `<div data-decision-task-kind="${kind}">${escapeHTML(ui.text('decisionTable.tasks.'+kind))} ${escapeHTML(completed)}${counts?`<small>${counts}</small>`:''}</div>`;
    }).join('');
}
