import type {KanbanBoardSummary,KanbanItem,KanbanPrincipal} from '@nestos/kanban/contracts';
import {detailText} from './detail-content';
import {escapeHTML} from './html';
import type {KanbanPresentation} from './ports';

export function humanTaskView(ui:KanbanPresentation,board:KanbanBoardSummary,item:KanbanItem,actor:KanbanPrincipal|undefined,archived:boolean,discussion:boolean):string {
    const workers=item.eligiblePrincipals??board.members?.filter(member=>!member.roles||member.roles.includes('worker'))??[];
    const canSettle=!archived&&item.deletedAt===undefined&&['backlog','open'].includes(item.status)
        &&!item.owner&&item.launch?.admittedAt===undefined&&item.control?.action!=='cancel'
        &&actor?.kind==='human'&&workers.some(worker=>worker.kind===actor.kind&&worker.id===actor.id);
    const note=item.manualOutcome?.note, linked=item.participants.some(participant=>participant.roles.includes('discussion'));
    const discuss=discussion&&(linked||canSettle)?`<button type="button" data-action="open-task-discussion">${escapeHTML(ui.text(linked?'manualTask.continueDiscussion':'manualTask.discuss'))}</button>`:'';

    return `<section class="kanban__detail-section">${detailText(ui,'acceptance',item.acceptance)}
        ${note?detailText(ui,'manualTask.note',note):''}${canSettle?`<form data-form="manual-task">
        <label>${escapeHTML(ui.text('manualTask.note'))}<textarea name="note" maxlength="8000" rows="3"></textarea></label>
        <div class="kanban__actions"><button type="submit" name="outcome" value="completed" class="kanban__primary" ${item.blocked?'disabled':''}>${escapeHTML(ui.text('manualTask.complete'))}</button>
        ${discuss}
        <button type="submit" name="outcome" value="cancelled">${escapeHTML(ui.text('manualTask.cancel'))}</button></div></form>`:discuss}</section>`;
}
