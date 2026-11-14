import type {KanbanPresentation} from './ports';
import {escapeAttr,escapeHTML} from './html';
import {timeHint} from './context-hint';
import {date} from './item-summary';

export function entityTypeIcon(ui:KanbanPresentation,kind:'execution'|'coordination'|'decision'|'log'):string {
    const label=ui.text(kind==='execution'||kind==='coordination'?'taskType.'+kind:kind);
    const icon=ui.typeIcons?.[kind]??(kind==='execution'?ui.icons.run:kind==='log'?ui.icons.edit:ui.icons.link)??ui.icons.more;
    return `<span class="kanban__type-icon" data-entity-type="${kind}" role="img" title="${escapeAttr(label)}" aria-label="${escapeAttr(label)}">${icon}</span>`;
}

export function entityTime(ui:KanbanPresentation,createdAt:number,updatedAt=createdAt):string {
    const title=ui.text('itemUpdatedAt')+' · '+date(updatedAt)+'\n'+ui.text('itemCreatedAt')+' · '+date(createdAt);
    const clock=new Intl.DateTimeFormat(undefined,{hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(updatedAt);
    return timeHint(`<time datetime="${new Date(updatedAt).toISOString()}">${escapeHTML(clock)}</time>`,title,'kanban__item-times');
}
