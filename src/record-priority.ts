import type {KanbanPresentation} from './ports';
import type {KanbanProjectRecord} from '@nestos/kanban/contracts';
import {escapeAttr,escapeHTML} from './html';

export function priorityBadge(ui:KanbanPresentation,priority?:number):string {
    if(priority===undefined)return '';
    const label=ui.text('priority')+' · P'+priority;
    return `<small class="kanban__priority" data-priority="${priority}" title="${escapeAttr(label)}" aria-label="${escapeAttr(label)}">P${priority}</small>`;
}

export function recordPriorityForm(ui:KanbanPresentation,record:KanbanProjectRecord):string {
    return `<form data-form="record-priority" hidden><label>${escapeHTML(ui.text('priority'))}<select name="priority"><option value=""${record.priority===undefined?' selected':''}>${escapeHTML(ui.text('priorityUnset'))}</option>${[0,1,2,3,4].map(value=>`<option value="${value}"${record.priority===value?' selected':''}>P${value}</option>`).join('')}</select></label><div class="kanban__actions"><button>${escapeHTML(ui.text('save'))}</button><button type="button" data-action="cancel-record-priority">${escapeHTML(ui.text('cancel'))}</button></div></form>`;
}
