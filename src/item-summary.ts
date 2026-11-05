import type {KanbanItemSummary} from '@nestos/kanban/contracts';
import type {KanbanPresentation} from './ports';
import {escapeHTML} from './html';

export function itemMetadata(ui:KanbanPresentation,item:KanbanItemSummary):string {
    const fields=[['owner',item.assignee?.id??ui.text('unassigned')],['itemCreatedAt',date(item.createdAt)]];
    const plan=[`P${item.planning.priority}`,item.planning.area,item.planning.milestone].filter(Boolean).join(' · ');
    return `<div class="kanban__card-meta"><small>${escapeHTML(plan)}${item.progress?' · '+item.progress.completed+'/'+item.progress.total:''}</small>${fields.map(([key,value])=>`<small>${escapeHTML(ui.text(key))} · ${escapeHTML(value)}</small>`).join('')}</div>`;
}
export function date(value?:number):string {return value===undefined?'—':new Date(value).toLocaleString();}
