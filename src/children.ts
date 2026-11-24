import {entityTypeIcon} from './entity-identity';
import {kanbanTaskType} from '@nestos/kanban/contracts';
import {timeHint} from './context-hint';
import {compactActivityTime} from './item-summary';
import {resourceSummary} from './decision-resources';
import {formatDateTime} from '@nestos/ui-common';
import {cardSessionView} from './card-session';
import {taskIndicator,taskDiagnostic} from './task-state';
import {kanbanReference, type KanbanBoardSummary, type KanbanSessionItemPage} from '@nestos/kanban/contracts';
export {kanbanChildWorkType as childType} from '@nestos/kanban/contracts';
import type {KanbanPresentation} from './ports';
import {escapeAttr, escapeHTML} from './html';
import {button} from './view';

export function childrenView(ui: KanbanPresentation, board:KanbanBoardSummary, page: KanbanSessionItemPage, cursor: string | undefined, canCreate: boolean, sessionUrl?: (id: string) => string, parentRefs: readonly import('@nestos/kanban/contracts').KanbanExternalReference[] = []): string {
    return `<div data-children-heading>${canCreate ? button(ui, 'new-child', 'newChild') : ''}</div>
        <div class="kanban__child-list" data-children-list>${page.items.map(item => {
            return `<article class="kanban__child-row" data-child-id="${escapeAttr(item.id)}">${taskIndicator(ui,item.task)}<button type="button" class="kanban__item-open" data-item="${escapeAttr(item.id)}" title="${escapeAttr(item.id)}">${entityTypeIcon(ui,kanbanTaskType(item))}<small class="kanban__item-reference">${escapeHTML(kanbanReference(board,item))}</small><strong title="${escapeAttr(item.title)}">${escapeHTML(item.title)}</strong>${resourceSummary(ui,item.externalRefs?.filter(ref=>!parentRefs.some(parent=>parent.system===ref.system&&parent.id===ref.id)))}</button>${childActivity(ui,item)}${cardSessionView(ui,item,sessionUrl,true)}<div class="kanban__child-diagnostic">${taskDiagnostic(ui,item.task,page.items)}</div></article>`;
        }).join('')}</div>
        <div class="kanban__actions" data-children-pager>${cursor ? button(ui, 'children-first', 'first') : ''}${page.nextCursor ? `<button type="button" data-action="children-next" data-cursor="${escapeAttr(page.nextCursor)}">${escapeHTML(ui.text('next'))}</button>` : ''}</div>`;
}

export function childrenProgressView(ui:KanbanPresentation,page:KanbanSessionItemPage,_url?:(id:string)=>string):string {
    const progress=page.progress;if(!progress)return '';
    return `<div class="kanban__children-progress" role="status"><progress aria-label="${escapeAttr(ui.text('childrenProgress'))}" value="${progress.completed}" max="${Math.max(1,progress.total)}">${progress.completed}/${progress.total}</progress><span>${progress.completed}/${progress.total}</span></div>`;
}

export function childrenApprovalsView(ui:KanbanPresentation,page:KanbanSessionItemPage):string {
    const items=new Map([...page.attentionItems??[],...page.items].map(item=>[item.id,item]));
    const buttons=[...items.values()].flatMap(item=>{
        const session=item.execution,task=item.task;
        if(item.deletedAt!==undefined||item.archivedAt!==undefined||kanbanTaskType(item)!=='execution'||
            !session?.resourceId||session.stale||session.state!=='waiting-approval'||
            !task||task.sessionId!==session.sessionId||!['running','waiting-input','analyzing'].includes(task.phase))return [];
        return [`<button type="button" data-action="open-session-interaction" data-interaction-resource="${escapeAttr(session.resourceId)}">${escapeHTML(ui.text('viewAuthorization'))} · ${escapeHTML(item.title)}</button>`];
    });
    return buttons.length?`<div class="kanban__actions">${buttons.join('')}</div>`:'';
}

function childActivity(ui:KanbanPresentation,item:import('@nestos/kanban/contracts').KanbanSessionItemSummary):string {
    const activity=item.execution?.lastActivityAt,title=ui.text('lastActivity')+' · '+(activity===undefined?ui.text('activityUnknown'):formatDateTime(new Date(activity)))+'\n'+ui.text('itemCreatedAt')+' · '+formatDateTime(new Date(item.createdAt));
    return timeHint(`<time title="${escapeAttr(title)}"${activity===undefined?'':` datetime="${new Date(activity).toISOString()}"`}>${ui.icons.clock??''}${escapeHTML(activity===undefined?'—':compactActivityTime(activity))}</time>`,title,'kanban__child-activity');
}
