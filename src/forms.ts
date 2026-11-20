import {localDateTimeInput,getDisplayTimeZone,formatDateTime} from '@nestos/ui-common';

import {detailText} from './detail-content';
import {groupDeliveryLayout} from './group-finalization';
import {itemReferenceLink} from './references';
import {menuButton} from './references';
import {itemLineage} from './item-summary';
import {itemOverview,itemFacts,itemHeaderMeta} from './item-overview';
import {FORMAL_VERIFICATION_REQUIRED,SOURCE_HANDOFF_PENDING,projectKanbanTask,kanbanReference,kanbanTaskType} from '@nestos/kanban/contracts';
import {taskControls,taskIndicator} from './task-state';
import {executableWorkItem, DEFAULT_KANBAN_WORK_TYPES} from '@nestos/kanban/contracts';
import type {KanbanPresentation, KanbanReviewGuidance} from './ports';
import {childType} from './children';
import {panelHeader} from './panel-header';
import {suggestionField, selectedItems} from './suggestion-field';
import {amendmentsView, sourcesView} from './context-view';
import {escapeHTML, escapeAttr} from './html';
import type {KanbanBoardSummary, KanbanEvent, KanbanItem, KanbanPrincipal, KanbanPlanning, KanbanItemResourceCatalog} from '@nestos/kanban/contracts';
import {button, field, textarea, owns} from './view';
import {meaningfulItemEvents} from './event-history';

export function newBoardForm(ui: KanbanPresentation): string {
    return `${panelHeader(ui, ui.text('newBoard'))}<form data-form="board">${field(ui, 'title', 'boardName')}
        <label>${escapeHTML(ui.text('boardId'))}<input name="id" required pattern="[a-zA-Z0-9](?:[a-zA-Z0-9_]|-){0,63}" maxlength="64" placeholder="development" autocapitalize="none" spellcheck="false"><small>${escapeHTML(ui.text('boardIdHelp'))}</small></label>
        <label><input name="requireEstimate" type="checkbox">${escapeHTML(ui.text('requireEstimate'))}</label>
        ${save(ui)}</form>`;
}
export function newItemForm(ui: KanbanPresentation, board: KanbanBoardSummary, parent?: KanbanItem, resources?:KanbanItemResourceCatalog): string {
    const preset:KanbanPlanning=parent?{kind:childType(board,parent)!,parentId:parent.id,execution:'direct',priority:parent.planning?.priority??2,dependencies:[],references:[]}:{kind:(board.workTypes??DEFAULT_KANBAN_WORK_TYPES).find(type=>!type.executable)?.id??board.defaultWorkType??'task',execution:'children',priority:2,dependencies:[],references:[]};
    return `${panelHeader(ui, ui.text('newItem'))}<form data-form="item">${field(ui, 'title', 'name')}<label>${escapeHTML(ui.text('itemId'))}<input name="id" pattern="[a-zA-Z0-9](?:[a-zA-Z0-9_]|-){0,63}" maxlength="64" autocapitalize="none" spellcheck="false" placeholder="task-003"><small>${escapeHTML(ui.text('itemIdHelp'))}</small></label>
        <input type="hidden" name="taskType" value="${parent?'execution':'coordination'}">${textarea(ui, 'responsibility', 'responsibility')}${textarea(ui, 'acceptance', 'acceptance')}${launchModeField(ui)}${planningFields(ui, board, undefined, preset)}${itemResourceField(ui,resources,(board.workTypes??DEFAULT_KANBAN_WORK_TYPES).some(type=>type.id===(preset?.kind??board.defaultWorkType??'task')&&type.executable))}${save(ui)}</form>`;
}
export function planningFields(ui: KanbanPresentation, board: KanbanBoardSummary, item?: KanbanItem, preset?: KanbanPlanning): string {
    const plan = preset ?? item?.planning, types = board.workTypes ?? DEFAULT_KANBAN_WORK_TYPES;
    return `<label>${escapeHTML(ui.text('type'))}<select name="kind">${types.map(type => `<option data-executable="${type.executable}" value="${escapeAttr(type.id)}" ${type.id === (plan?.kind ?? board.defaultWorkType ?? 'task') ? 'selected' : ''}>${escapeHTML(type.label)}</option>`).join('')}</select></label>
        ${field(ui, 'priority', 'priority', String(plan?.priority ?? 2), true, 'number')}
        ${suggestionField({name: 'area', label: 'area', kind: 'area', free: true, selected: plan?.area ? [{id: plan.area, label: plan.area}] : []})}${suggestionField({name: 'milestone', label: 'milestone', kind: 'milestone', free: true, selected: plan?.milestone ? [{id: plan.milestone, label: plan.milestone}] : []})}
        ${plan?.parentId?suggestionField({name:'parentId',label:'parent',kind:'parent',excludeItemId:item?.id,selected:selectedItems(board,[plan.parentId])}):''}${suggestionField({name: 'dependencies', label: 'dependencies', kind: 'dependency', multiple: true, excludeItemId: item?.id, selected: selectedItems(board, plan?.dependencies ?? [])})}
        ${field(ui, 'dueAt', 'dueAt', dateInput(plan?.dueAt), false, 'datetime-local')}<small>${escapeHTML(getDisplayTimeZone())}</small>`;
}
function dateInput(at?: number): string {
    if (at === undefined) return '';
    return localDateTimeInput(at);
}
const save = (ui: KanbanPresentation) => `<div class="kanban__actions"><button>${escapeHTML(ui.text('save'))}</button>${button(ui, 'close-panel', 'close')}</div>`;
export function detailView(ui: KanbanPresentation, board: KanbanBoardSummary, item: KanbanItem, actor: KanbanPrincipal | undefined, archived: boolean, events: KanbanEvent[], relatedSessions = false, guidance?: KanbanReviewGuidance, interactive = false, task = projectKanbanTask(item), fixAvailable = false,resourceCatalog?:readonly import('@nestos/kanban/contracts').KanbanRecordResource[]): string {
    const menu = menuButton(ui,'show-item-details','itemDetails',ui.icons.more)+(item.planning?.execution==='children'&&!item.closedAt&&!archived&&item.deletedAt===undefined&&childType(board,item)&&!['completed','cancelled'].includes(item.status)?menuButton(ui,'new-child','newChild'):'' ) + (item.deletedAt !== undefined ? '' : controls(ui,board,item,actor,archived,interactive) + (archived ? '' : taskControls(ui,{...task,actions:task.actions.filter(action=>action==='cancel'||action==='fix'||action==='edit')},fixAvailable,true)+(item.planning?.execution!=='children'&&['error','unknown','completed','cancelled'].includes(task.phase)?menuButton(ui,'task-restart','restartTask',ui.icons.resume):'')));
    const lifecycle=item.deletedAt!==undefined?'':itemLifecycle(ui,item,archived,task.cleanupAllowed);
    const reviewOperations=interactive&&task.phase==='review'&&!archived&&item.deletedAt===undefined;
    return `${panelHeader(ui, item.title, board, {...item,taskType:kanbanTaskType(item)}, menu+lifecycle,itemHeaderMeta(ui,item))}${item.deletedAt !== undefined ? `<p>${escapeHTML(ui.text('deletedHistory'))}</p>` : ''}${item.planning?.parentId?itemLineage(ui,{planning:item.planning},board):''}${itemOverview(ui,item,task,board.items,resourceCatalog)}${archived?'':formalVerificationPrompt(ui,item,task)}

        ${item.status==='completed'&&item.acceptanceResult?.outcome==='waived'?`<p role="status">${escapeHTML(ui.text('operationAcceptanceWaived'))}</p>`:''}${item.restartedFrom ? `<p>${escapeHTML(ui.text('restartedFrom'))}: <button type="button" data-item="${escapeAttr(item.restartedFrom)}">${escapeHTML(board.items?.find(row => row.id === item.restartedFrom)?.title ?? item.restartedFrom)}</button></p>` : ''}
        <section data-planning-retry aria-live="polite"></section><section class="kanban__participation" data-participation="${kanbanTaskType(item)}">${kanbanTaskType(item)==='coordination'?'<section data-coordination-details></section>':''}<section class="kanban__execution-list"><header class="kanban__execution-heading">${archived || item.deletedAt !== undefined ? '' : `<div class="kanban__actions" data-detail-actions>${taskControls(ui,{...task,actions:task.actions.filter(action=>['run','pause','resume'].includes(action))},fixAvailable)||taskIndicator(ui,task)}</div>`}<strong>${escapeHTML(ui.text('children'))}</strong><div data-children-progress></div></header>${item.planning?.execution==='children'?'<section data-children></section>':''}</section><section data-task-recovery></section><section data-item-operations${reviewOperations?' data-review-operations':''}${item.planning?.execution==='children'?' data-group-operations':''}></section></section><section data-restarted-items></section>${item.planning?.execution==='children'?groupDeliveryLayout(ui,item):''}<details class="kanban__detail-section"><summary>${escapeHTML(ui.text('taskDefinition'))}</summary>${detailText(ui,'responsibility',item.responsibility)}${detailText(ui,'acceptance',item.acceptance)}</details>

        ${item.status === 'review' ? reviewGuidance(ui, guidance) : ''}
        ${executionCheckWaivers(ui,item)}<section data-task-fixes></section>
        ${amendmentsView(ui, item)}

        ${(item.planning?.dependencies ?? []).length ? `<p>${escapeHTML(ui.text('dependencies'))}: ${(item.planning?.dependencies ?? []).map(id => `<button type="button" data-item="${escapeAttr(id)}">${escapeHTML(board.items.find(i => i.id === id)?.title ?? id)}</button>`).join(' ')}</p>` : ''}

        ${item.planning?.execution==='children'?'':'<section class="kanban__detail-section" data-children></section>'}
        <details class="kanban__detail-section" data-item-details hidden><summary>${escapeHTML(ui.text('itemDetails'))}</summary>${itemFacts(ui,item)}<dl><dt>${escapeHTML(ui.text('reference'))}</dt><dd>${itemReferenceLink(ui,board,item,kanbanReference(board,item))}</dd><dt>${escapeHTML(ui.text('itemId'))}</dt><dd>${itemReferenceLink(ui,board,item,item.id)}</dd><dt>${escapeHTML(ui.text('origin'))}</dt><dd>${escapeHTML(item.origin?ui.text(item.origin.kind==='discovery'?'flow':'manual')+' · '+item.origin.principal.id:ui.text('unknownOrigin'))}</dd></dl><h4>${escapeHTML(ui.text('sources'))}</h4>${sourcesView(ui,item.sources??[])}${archived || item.deletedAt !== undefined ? '' : `${detailForms(ui, board, item, actor)}`}${archived||item.deletedAt!==undefined||item.planning?.execution==='children'?'':`<details><summary>${escapeHTML(ui.text('registerSession'))}</summary><p>${escapeHTML(ui.text('registerSessionHelp'))}</p><form data-form="session">${suggestionField({name: 'sessionId', label: 'session', kind: 'session', manual: true, required: true})}<button>${escapeHTML(ui.text('registerSession'))}</button></form></details>`}<section data-related-sessions-section></section></details>
        <section data-reference-links></section>${item.planning?.execution==='children'?'':'<section data-work-resource-section></section>'}
        ${relatedSessions ? '' : `<h4>${escapeHTML(ui.text('sessions'))}</h4>${item.participants.map(p => `<button type="button" data-session="${escapeAttr(p.sessionId)}">${escapeHTML(p.sessionId)} · ${escapeHTML(p.roles.join(', '))}</button>`).join('') || `<p>${escapeHTML(ui.text('none'))}</p>`}`}

        <section class="kanban__comments"><h4>${escapeHTML(ui.text('comments'))}</h4><div data-item-comments><div data-comments-list></div></div>${archived||item.deletedAt!==undefined?'':`<form data-form="message"><label>${escapeHTML(ui.text('addComment'))}<textarea name="message" required rows="2"></textarea></label><button>${escapeHTML(ui.text('postComment'))}</button></form>`}</section>
        <details data-item-history><summary>${escapeHTML(ui.text('activityHistory'))}</summary><section data-related-records></section><section data-item-events>${itemEventsView(ui, events)}</section></details>`;
}
function reviewGuidance(ui: KanbanPresentation, guidance?: KanbanReviewGuidance): string {
    const paragraphs=guidance?.paragraphs??[ui.text('reviewHelp')];
    return `<section class="kanban__review-help"><span>${escapeHTML(ui.text('reviewAndDelivery'))}</span><details><summary aria-label="${escapeHTML(ui.text('reviewFlow'))}" title="${escapeHTML(ui.text('reviewFlow'))}">?</summary><div><strong>${escapeHTML(guidance?.title??ui.text('reviewHelpTitle'))}</strong>${paragraphs.map(text=>`<p>${escapeHTML(text)}</p>`).join('')}</div></details></section>`;
}
function itemLifecycle(ui:KanbanPresentation,item:KanbanItem,archived:boolean,allowed?:boolean):string {
    if(item.planning?.parentId)return menuButton(ui,'open-task-group','manageInTaskGroup',ui.icons.archive);
    const closed=allowed??(['completed','cancelled'].includes(item.status)&&!item.restartPending);
    const reason=ui.text(archived?'restoreBeforeDelete':'closeBeforeCleanup');
    const disabled=(html:string)=>closed&&!archived?html:html.replace('<button ',`<button disabled title="${escapeAttr(reason)}" `);
    return (archived?'':disabled(menuButton(ui,'archive','archiveItem',ui.icons.archive)))+disabled(menuButton(ui,'task-delete','taskAction.delete',ui.icons.delete));
}
export function itemEventsView(ui: KanbanPresentation, events: KanbanEvent[]): string {
    return `<details><summary>${escapeHTML(ui.text('eventsHelp'))}</summary><ol>${meaningfulItemEvents(events).map(event => `<li>${escapeHTML(event.kind)} · ${escapeHTML(event.actor.id ?? event.actor.agentId ?? '')} · ${escapeHTML(formatDateTime(new Date(event.at)))}${event.data.message ? `<p>${escapeHTML(event.data.message)}</p>` : ''}</li>`).join('')}</ol></details>`;
}
function controls(ui: KanbanPresentation, board: KanbanBoardSummary, item: KanbanItem, actor: KanbanPrincipal | undefined, archived: boolean, interactive = false): string {
    if (item.deletedAt !== undefined) return '';
    if (archived) return menuButton(ui, 'restore', 'restore');
    if (['completed', 'cancelled'].includes(item.status)) return '';
    const executable = executableWorkItem(board,item);
    let result = item.status === 'proposed' ? menuButton(ui, 'publish', 'publish') : item.status === 'backlog' && executable ? menuButton(ui, 'ready', 'ready') : item.status === 'open' ? menuButton(ui, 'defer', 'defer') : '';
    if (owns(item, actor) && item.status === 'claimed') result += menuButton(ui, 'renew', 'renew');
    if (item.status === 'review' && !owns(item, actor)) result += interactive ? '' : menuButton(ui, 'accept', 'accept') + menuButton(ui, 'reject', 'reject');
    if (item.blocked && (item.status !== 'claimed' || owns(item, actor))) result += menuButton(ui, 'unblock', 'unblock');
    return result;
}
function detailForms(ui: KanbanPresentation, board: KanbanBoardSummary, item: KanbanItem, actor?: KanbanPrincipal): string {
    if (['completed', 'cancelled'].includes(item.status)) return '';
    let forms = '';
    const executable = executableWorkItem(board,item);
    if (!executable&&item.planning?.execution!=='children' && ['backlog', 'proposed', 'open'].includes(item.status)) forms += `<form data-form="close-plan">${field(ui, 'resultRef', 'result')}<button>${escapeHTML(ui.text('closePlan'))}</button></form>`;
    if (!board.automation && executable && item.status === 'open' && !item.blocked) forms += `<form data-form="claim">${board.policy.requireEstimate !== false ? estimates(ui) : ''}<button>${escapeHTML(ui.text('claim'))}</button></form>`;
    if (item.status === 'claimed' && owns(item, actor)) forms += `<form data-form="submit">${field(ui, 'resultRef', 'result')}<button>${escapeHTML(ui.text('submit'))}</button></form>`;
    const automatic = item.eligiblePrincipals?.some(principal => principal.kind === board.automation?.worker.kind && principal.id === board.automation.worker.id);
    let secondary = '';
    if (['proposed', 'backlog', 'open'].includes(item.status) && !automatic && !board.automation) secondary += `<details><summary>${escapeHTML(ui.text('editItem'))}</summary><form data-form="edit-item">${field(ui, 'title', 'name', item.title)}${textarea(ui, 'responsibility', 'responsibility', item.responsibility)}${textarea(ui, 'acceptance', 'acceptance', item.acceptance)}<button>${escapeHTML(ui.text('save'))}</button></form></details>`;
    if (!board.automation && item.launch?.admittedAt === undefined && ['proposed', 'backlog', 'open'].includes(item.status)) secondary += `<details><summary>${escapeHTML(ui.text('plan'))}</summary><form data-form="plan">${planningFields(ui, board, item)}<button>${escapeHTML(ui.text('save'))}</button></form></details><form data-form="cancel">${field(ui, 'reason', 'reason')}<button>${escapeHTML(ui.text('cancel'))}</button></form>`;
    if (owns(item, actor)) secondary += `<details><summary>${escapeHTML(ui.text('release'))}</summary><form data-form="release">${field(ui, 'reason', 'reason')}<button>${escapeHTML(ui.text('release'))}</button></form></details>`;
    if (!item.blocked && (!item.owner || owns(item, actor))) secondary += `<details><summary>${escapeHTML(ui.text('block'))}</summary><form data-form="block">${field(ui, 'reason', 'reason')}<button>${escapeHTML(ui.text('block'))}</button></form></details>`;
    return forms+secondary;
}
function estimates(ui: KanbanPresentation): string {
    return `${field(ui, 'complexity', 'complexity', '1', true, 'number')}${field(ui, 'workUnits', 'workUnits', '1', true, 'number')}
        ${field(ui, 'duration', 'duration', '30', true, 'number')}<label>${escapeHTML(ui.text('confidence'))}<select name="confidence">${['low', 'medium', 'high'].map(value => `<option value="${value}">${escapeHTML(ui.text(value))}</option>`).join('')}</select></label>`;
}

export function itemResourceField(ui:KanbanPresentation,catalog:KanbanItemResourceCatalog|undefined,executable:boolean):string {
    if(!catalog||!catalog.resources.length&&!catalog.selected)return '';
    const options=[...catalog.resources],selected=catalog.selected?JSON.stringify(catalog.selected):'';
    if(catalog.selected&&!options.some(option=>option.reference.system===catalog.selected!.system&&option.reference.id===catalog.selected!.id))options.push({reference:catalog.selected,label:catalog.selected.id});
    return `<label>${escapeHTML(ui.text('itemResource'))}<select name="itemResource" data-resource-required="${catalog.required===true}" ${catalog.required&&executable?'required':''} ${catalog.readonly?'disabled':''}>
        <option value="">${escapeHTML(ui.text('none'))}</option>${options.map(option=>`<option value="${escapeAttr(JSON.stringify(option.reference))}" ${JSON.stringify(option.reference)===selected?'selected':''}>${escapeHTML(option.label)}</option>`).join('')}</select>
        ${catalog.readonly?`<input type="hidden" name="itemResource" value="${escapeAttr(selected)}">`:''}</label>`;
}

export function editTaskForm(ui: KanbanPresentation, board: KanbanBoardSummary, item: KanbanItem, editId: string, resources?: KanbanItemResourceCatalog): string {
    return `${panelHeader(ui, item.title, board, {...item,taskType:kanbanTaskType(item)},'',itemHeaderMeta(ui,item))}${item.deletedAt !== undefined ? `<p>${escapeHTML(ui.text('deletedHistory'))}</p>` : ''}<p>${escapeHTML(ui.text('editLeaseHelp'))}</p><form data-form="save-edit"><input type="hidden" name="editId" value="${escapeAttr(editId)}">${field(ui,'title','name',item.title)}${textarea(ui,'responsibility','responsibility',item.responsibility)}${textarea(ui,'acceptance','acceptance',item.acceptance)}${launchModeField(ui,item.launch?.mode)}${planningFields(ui,board,item)}${itemResourceField(ui,resources,true)}${save(ui)}</form>`;
}

function launchModeField(ui: KanbanPresentation, mode = 'automatic'): string {
    return `<label>${escapeHTML(ui.text('taskStartMode'))}<select name="launchMode">${['automatic', 'manual'].map(value => `<option value="${value}" ${mode === value ? 'selected' : ''}>${escapeHTML(ui.text('taskMode.' + value))}</option>`).join('')}</select></label>`;
}

function formalVerificationPrompt(ui:KanbanPresentation,item:KanbanItem,task:ReturnType<typeof projectKanbanTask>):string {
 const handoff=task.reason===SOURCE_HANDOFF_PENDING;
 if(!handoff&&task.reason!==FORMAL_VERIFICATION_REQUIRED)return '';
 const issue=item.issues?.find(row=>!row.resolvedBy&&row.deferredChecks&&(!task.dispatchId||row.attemptId===task.dispatchId));
 if(!issue)return '';
 const approved=item.executionCheckWaivers?.some(row=>row.dispatchId===issue.attemptId&&row.deferredIssueId===issue.id);
 if(approved)return '';
 const cause=handoff&&issue.summary?`<p>${escapeHTML(issue.summary)}</p>`:'';
 const resume=handoff&&task.actions.includes('open-session')?`<button type="button" data-action="open-task-session" data-participation-kind="execution" data-progress-item="${escapeAttr(item.id)}">${escapeHTML(ui.text('formalVerificationResumeExecution'))}</button>`:'';
 return `<section class="kanban__detail-section" data-formal-verification><p>${escapeHTML(ui.text(handoff?'formalVerificationSourceHandoff':'formalVerificationQuestion'))}</p>${cause}<ul>${issue.deferredChecks!.map(check=>`<li>${escapeHTML(check)}</li>`).join('')}</ul>${resume}</section>`;
}

function executionCheckWaivers(ui:KanbanPresentation,item:KanbanItem):string {
 const rows=item.executionCheckWaivers??[];if(!rows.length)return '';
 const hasDeferred=rows.some(row=>row.deferredIssueId);
 return `<details class="kanban__detail-section"${hasDeferred?' open':''}><summary>${escapeHTML(ui.text(hasDeferred?'formalVerificationDeferred':'executionChecksWaived'))}</summary>${rows.map(row=>`<section>${hasDeferred&&!row.deferredIssueId?`<h4>${escapeHTML(ui.text('executionChecksWaived'))}</h4>`:''}<p>${escapeHTML(row.reason)}</p><ul>${row.checks.map(check=>`<li>${escapeHTML(check)}</li>`).join('')}</ul><p>${escapeHTML(row.actor.id??'')} · ${escapeHTML(formatDateTime(new Date(row.at)))}</p></section>`).join('')}</details>`;
}
