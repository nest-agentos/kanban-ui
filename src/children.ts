import {entityTypeIcon} from './entity-identity';
import {kanbanTaskType,SOURCE_HANDOFF_PENDING} from '@nestos/kanban/contracts';
import {timeHint} from './context-hint';
import {compactActivityTime} from './item-summary';
import {resourceSummary} from './decision-resources';
import {formatDateTime} from '@nestos/ui-common';
import {cardApprovalStatus,cardSessionView} from './card-session';
import {taskIndicator,taskDiagnostic} from './task-state';
import {kanbanReference, DEFAULT_KANBAN_WORK_TYPES, type KanbanBoardSummary, type KanbanItem, type KanbanSessionItemPage} from '@nestos/kanban/contracts';
import type {KanbanPresentation} from './ports';
import {escapeAttr, escapeHTML} from './html';
import {button} from './view';

export function childType(board: KanbanBoardSummary, parent: KanbanItem): string | undefined {
    if(kanbanTaskType(parent)!=='coordination'||parent.planning?.parentId)return;
    const types=board.workTypes??DEFAULT_KANBAN_WORK_TYPES;
    return (types.find(type=>type.id===board.defaultWorkType&&type.executable)??types.find(type=>type.executable))?.id;
}
export function childrenView(ui: KanbanPresentation, board:KanbanBoardSummary, page: KanbanSessionItemPage, cursor: string | undefined, canCreate: boolean, sessionUrl?: (id: string) => string, parentRefs: readonly import('@nestos/kanban/contracts').KanbanExternalReference[] = [], sourceRecovery?:ReadonlySet<string>): string {
    return `<div data-children-heading>${canCreate ? button(ui, 'new-child', 'newChild') : ''}</div>
        <div class="kanban__child-list" data-children-list>${page.items.map(item => {
            const approval=cardApprovalStatus(ui,item);
            const recovery=sourceRecovery&&item.task?.reason===SOURCE_HANDOFF_PENDING?sourceRecoveryAction(ui,item,sourceRecovery.has(item.id)):'';
            return `<article class="kanban__child-row" data-child-id="${escapeAttr(item.id)}">${approval?'<span></span>':taskIndicator(ui,item.task)}<button type="button" class="kanban__item-open" data-item="${escapeAttr(item.id)}" title="${escapeAttr(item.id)}">${entityTypeIcon(ui,kanbanTaskType(item))}<small class="kanban__item-reference">${escapeHTML(kanbanReference(board,item))}</small><strong title="${escapeAttr(item.title)}">${escapeHTML(item.title)}</strong>${resourceSummary(ui,item.externalRefs?.filter(ref=>!parentRefs.some(parent=>parent.system===ref.system&&parent.id===ref.id)))}</button>${childActivity(ui,item)}${cardSessionView(ui,item,sessionUrl,true)}<div class="kanban__child-diagnostic">${approval||taskDiagnostic(ui,item.task,page.items)}${recovery}</div></article>`;
        }).join('')}</div>
        <div class="kanban__actions" data-children-pager>${cursor ? button(ui, 'children-first', 'first') : ''}${page.nextCursor ? `<button type="button" data-action="children-next" data-cursor="${escapeAttr(page.nextCursor)}">${escapeHTML(ui.text('next'))}</button>` : ''}</div>`;
}

function sourceRecoveryAction(ui:KanbanPresentation,item:import('@nestos/kanban/contracts').KanbanSessionItemSummary,accepted:boolean):string {
    const waitRevision=item.task?.waitRevision;
    const control=accepted?`<span role="status">${escapeHTML(ui.text('sourceRecoveryAccepted'))}</span>`
        :waitRevision===undefined?'':`<button type="button" data-action="recover-child-source" data-source-item="${escapeAttr(item.id)}" data-wait-revision="${waitRevision}">${escapeHTML(ui.text('sourceRecoveryResume'))}</button>`;
    const checks=[...new Set(item.issues?.filter(row=>!row.resolvedBy&&row.handler==='parent'&&(!item.task?.dispatchId||item.task.dispatchId===row.attemptId)).flatMap(row=>row.deferredChecks??[])??[])];
    return control+(checks.length?`<details><summary>${escapeHTML(ui.text('sourceRecoveryDeferredChecks'))}</summary><ul>${checks.map(text=>`<li>${escapeHTML(text)}</li>`).join('')}</ul></details>`:'');
}

export function childrenProgressView(ui:KanbanPresentation,page:KanbanSessionItemPage,_url?:(id:string)=>string):string {
    const progress=page.progress;if(!progress)return '';
    return `<div class="kanban__children-progress" role="status"><progress aria-label="${escapeAttr(ui.text('childrenProgress'))}" value="${progress.completed}" max="${Math.max(1,progress.total)}">${progress.completed}/${progress.total}</progress><span>${progress.completed}/${progress.total}</span></div>`;
}

function childActivity(ui:KanbanPresentation,item:import('@nestos/kanban/contracts').KanbanSessionItemSummary):string {
    const activity=item.execution?.lastActivityAt,title=ui.text('lastActivity')+' · '+(activity===undefined?ui.text('activityUnknown'):formatDateTime(new Date(activity)))+'\n'+ui.text('itemCreatedAt')+' · '+formatDateTime(new Date(item.createdAt));
    return timeHint(`<time title="${escapeAttr(title)}"${activity===undefined?'':` datetime="${new Date(activity).toISOString()}"`}>${ui.icons.clock??''}${escapeHTML(activity===undefined?'—':compactActivityTime(activity))}</time>`,title,'kanban__child-activity');
}
