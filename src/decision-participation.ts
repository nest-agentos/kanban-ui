import type {KanbanRecordProgress,KanbanRecordParticipationTarget} from '@nestos/kanban/contracts';
import type {KanbanPresentation} from './ports';
import {escapeAttr,escapeHTML} from './html';

type Target=Pick<KanbanRecordParticipationTarget,'itemId'|'title'|'resourceId'>&{purpose?:KanbanRecordParticipationTarget['purpose']};
/** Prefer the current bound resource supplied by the backend read model. */
export function decisionParticipation(ui:KanbanPresentation,progress:KanbanRecordProgress,groups:string[],boardId:string):string {
    const targets:Target[]=progress.participation?.targets??fallbackTargets(progress,groups);
    if(!targets.length)return `<small>${escapeHTML(ui.text('decisionTable.participationPending'))}</small>`;
    const board=progress.boardId??boardId;
    if(targets.length===1)return entry(ui,targets[0],board);
    return `<details data-decision-participation><summary>${escapeHTML(ui.text('decisionTable.chooseParticipation',{count:targets.length}))}</summary>${targets.map(target=>`<div>${entry(ui,target,board,true)}</div>`).join('')}</details>`;
}
function fallbackTargets(progress:KanbanRecordProgress,groups:string[]):Target[] {
    if(progress.itemId&&progress.state!=='completed')return [{itemId:progress.itemId,title:''}];
    return (progress.groupIds??groups).map(itemId=>({itemId,title:''}));
}
function entry(ui:KanbanPresentation,target:Target,board:string,multiple=false):string {
    const label=ui.text('decisionTable.participate.'+(target.purpose??'task'));
    return `<button type="button" data-action="open-decision-task-session" ${target.resourceId?`data-session-resource="${escapeAttr(target.resourceId)}"`:""} data-participation-kind="${escapeAttr(target.purpose??'task')}" data-progress-item="${escapeAttr(target.itemId)}" data-progress-board="${escapeAttr(board)}" title="${escapeAttr(target.title||label)}">${escapeHTML(label)}${multiple&&target.title?' · '+escapeHTML(target.title):''}</button>`;
}
