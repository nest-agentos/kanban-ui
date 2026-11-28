import {formatDateTime} from '@nestos/ui-common';
import type {KanbanItemOperation, KanbanItemOperations} from '@nestos/kanban/contracts';
import type {KanbanPresentation} from './ports';
import {escapeAttr, escapeHTML} from './html';
import {sessionLink} from './session-links';
export function scopeOperationView(view:KanbanItemOperations|undefined,scopeId?:string,pluginId?:string):KanbanItemOperations|undefined {
    const selected=pluginId?view?.plugins?.find(plugin=>plugin.id===pluginId)?.view??(view?.pluginId===pluginId?view:undefined):view;
    return scopeId?selected?.scopes?.find(scope=>scope.id===scopeId)?.view:selected;
}
export function operationEntries(view:KanbanItemOperations|undefined):KanbanItemOperation[] {
    if(view?.plugins)return view.plugins.flatMap(plugin=>operationEntries(plugin.view));
    return view?.scopes?view.scopes.flatMap(scope=>operationEntries(scope.view)):view?.operations??[];
}
export function activeDeliverySessions(ui:KanbanPresentation,view:KanbanItemOperations,sessionUrl?: (id:string)=>string):string {
    return operationEntries(view).flatMap(operation=>{
        const id=operation.sessionId,url=id&&sessionUrl?.(id);
        if(!id||!url||!['running','unknown','cancelling'].includes(operation.state))return [];
        return sessionLink(ui,id,ui.text('activeDeliverySession',{operation:operation.label}),url);
    }).join(' ');
}
export function itemOperationsView(ui: KanbanPresentation, view: KanbanItemOperations, sessionUrl?: (id: string) => string, focusCurrent=false, scopeChild=false): string {
    if(view.plugins)return view.plugins.map(plugin=>`<section data-operation-plugin="${escapeAttr(plugin.id)}"><h4>${escapeHTML(plugin.label)}</h4>${itemOperationsView(ui,plugin.view,sessionUrl,focusCurrent)}</section>`).join('');
    const owner=view.owner?`<p><a data-action="open-decision-task" data-progress-board="${escapeAttr(view.owner.boardId)}" data-progress-item="${escapeAttr(view.owner.itemId)}" href="${escapeAttr(ui.referenceUrl?.(`/board/${encodeURIComponent(view.owner.boardId)}/${encodeURIComponent(view.owner.itemId)}`)??'#')}">${escapeHTML(ui.text('viewCoordinationTask'))}</a></p>`:'';
    if(view.scopes)return view.scopes.map(scope=>`<section class="kanban__operation-scope" data-operation-scope="${escapeAttr(scope.id)}" aria-label="${escapeAttr(scope.label)}"><header class="kanban__scope-heading" title="${escapeAttr(ui.text('operationScopeHelp'))}"><strong tabindex="0" role="button" data-context-help="${escapeAttr(ui.text('operationScopeHelp'))}">${escapeHTML(scope.label)}</strong><span>${scope.contributors.map(item=>`<button type="button" data-item="${escapeAttr(item.itemId)}" title="${escapeAttr(item.title)}">${escapeHTML(item.title)}</button>`).join('')}</span><span class="kanban__scope-controls">${refreshOperations(ui)}</span></header>${scope.contributors.map(item=>contributorBlocker(ui,item)).join('')}<div class="kanban__scope-operations">${itemOperationsView(ui,scope.view,sessionUrl,true,true)}</div></section>`).join('');
    const groups=operationGroups(view.operations);
    const error=view.code?`<p role="alert">${escapeHTML(ui.text('errors.'+view.code))}</p>`:'';
    if(view.owner&&!view.operations.length)return owner+error;
    return owner+error+(scopeChild?'':`<div class="kanban__operation-toolbar">${refreshOperations(ui)}</div>`)
        +groups.map((group,index)=>operationGroupView(ui,view,group,sessionUrl,index)).join('')+waiverHistory(ui,view);
}
function contributorBlocker(ui:KanbanPresentation,item:import('@nestos/kanban/contracts').KanbanOperationContributor):string {
    const blocker=item.blocker;
    if(!blocker)return '';
    const detail=blocker.summary||ui.text('errors.'+blocker.code);
    const handler=blocker.handler?ui.text('verificationHandler.'+blocker.handler):'';
    return `<p><button type="button" data-item="${escapeAttr(item.itemId)}">${escapeHTML(item.title)}</button>
        ${handler?`<strong>${escapeHTML(handler)}</strong>`:''} ${escapeHTML(detail)}</p>`;
}
function refreshOperations(ui:KanbanPresentation):string {
    return `<button type="button" class="kanban__icon-button" data-action="refresh-item-operations" title="${escapeAttr(ui.text('operationRefresh'))}" aria-label="${escapeAttr(ui.text('operationRefresh'))}">${ui.icons.refreshView}</button>`;
}

function operationGroupView(ui:KanbanPresentation,view:KanbanItemOperations,group:KanbanItemOperation[],url?: (id:string)=>string,index=0):string {
    const presentation=group[0].group;
    if(!presentation)return `<section data-operation-group="${escapeAttr(group.map(row=>row.id).join(','))}"><ol class="kanban__operations">${group.map(op=>operationCard(ui,view,op,url)).join('')}</ol></section>`;
    const active=group.find(row=>row.progress)||group.find(row=>['running','unknown','cancelling','failed'].includes(row.state));
    const current=active??group.find(row=>!['succeeded','skipped'].includes(row.state))??group.at(-1)!;
    const label=current.group?.label??presentation.label;
    const operation={...current,label,runLabel:current.runLabel??current.label};
    const phase=group.length>1&&current.label!==label?current.label:undefined;
    return `<section data-operation-group="${escapeAttr(group.map(row=>row.id).join(','))}"><ol class="kanban__operations" start="${index+1}">${operationCard(ui,view,operation,url,phase)}</ol></section>`;
}

/** Group connected operations using the host's dependency projection. */
function operationGroups(operations:KanbanItemOperation[]):KanbanItemOperation[][] {
    if(operations.some(row=>row.group)){const groups=new Map<string,KanbanItemOperation[]>();for(const row of operations){const key=row.group?.id??row.id;groups.set(key,[...groups.get(key)??[],row]);}return [...groups.values()];}
    const remaining=new Set(operations.map(row=>row.id)),groups:KanbanItemOperation[][]=[];
    while(remaining.size){
        const ids=connectedOperations(operations,remaining),pending=operations.filter(row=>ids.has(row.id)),ordered:KanbanItemOperation[]=[];
        while(pending.length){const index=pending.findIndex(row=>!row.dependsOn?.some(id=>pending.some(candidate=>candidate.id===id)));
            ordered.push(...pending.splice(index<0?0:index,1));}
        groups.push(ordered);for(const id of ids)remaining.delete(id);
    }
    return groups;
}

function connectedOperations(operations:KanbanItemOperation[],remaining:Set<string>):Set<string> {
    const ids=new Set([remaining.values().next().value!]);let count=0;
    while(count!==ids.size){count=ids.size;for(const row of operations){
        if(ids.has(row.id))for(const dependency of row.dependsOn??[])if(remaining.has(dependency))ids.add(dependency);
        if(row.dependsOn?.some(id=>ids.has(id)))ids.add(row.id);
    }}
    return ids;
}

function operationCard(ui: KanbanPresentation, view: KanbanItemOperations, operation: KanbanItemOperation, url?: (id: string) => string, phase?:string): string {
    const automatic=view.automatic?.state==='running'&&!view.automatic.waitingForUser&&operation.state==='waiting-confirmation'&&!operation.fields?.length;
    const historical=!!operation.waiver||operation.state==='cancelled';
    const reason=operation.code?ui.text('errors.'+operation.code):'';
    const tooltip=[ui.text('operationState.'+operation.state),view.automatic?ui.text('automaticCompletion')+' · '+automaticStatus(ui,view):undefined,phase,operation.reason,operation.statusText,operation.progress?.label,
        operation.progress?.requestedAt?ui.text('operationRequestedAt')+' · '+formatDateTime(new Date(operation.progress.requestedAt)):undefined,
        operation.waiver?ui.text(operation.waiver.cause==='direct'?'operationSkipDirect':'operationSkipDependency')+' · '+operation.waiver.reason:undefined,operation.summary].filter(Boolean).join('\n');
    const action=operation.hideRun||automatic||operation.recovery?`<div class="kanban__operation-launch"><span class="kanban__operation-action-placeholder"></span><strong tabindex="0" role="button" data-context-help="${escapeAttr(tooltip)}" title="${escapeAttr(tooltip)}">${escapeHTML(operation.label)}</strong></div>`:operationLaunch(ui,view,operation,tooltip);
    return `<li class="kanban__operation-row" data-operation-id="${escapeAttr(operation.id)}"><div class="kanban__operation-line">${operationIndicator(ui,operation,tooltip)}${action}${operation.sessionId?operationSession(ui,operation.sessionId,url,!!operation.recovery):''}${operationTools(ui,operation)}</div>
        ${operation.statusText&&(operation.state==='unavailable'||operation.enabled&&operation.state==='waiting-confirmation')?`<p data-operation-status>${escapeHTML(operation.statusText)}</p>`:''}
        ${operation.code?`<p data-operation-failure${historical?'':' role="alert"'}>${historical?escapeHTML(ui.text('operationPreviousFailure'))+' · ':''}${escapeHTML(reason.endsWith('errors.'+operation.code)?operation.code:reason)}</p>`:''}
        ${operation.state==='failed'&&operation.summary?`<p class="kanban__operation-diagnostic" data-operation-diagnostic>${escapeHTML(operation.summary)}</p>`:''}
        ${operation.state==='failed'&&!operation.enabled&&operation.reason?`<p>${escapeHTML(operation.reason)}</p>`:''}
        ${operation.inspectWorkResources?`<div class="kanban__actions"><button type="button" data-action="inspect-work-resources" data-reveal-resources>${escapeHTML(ui.text('inspectWorkResources'))}</button></div>`:''}
        ${operation.progress?`<span class="kanban__operation-progress kanban__operation-announcement" role="status" aria-live="polite" data-operation-progress="${escapeAttr(operation.progress.stage)}" title="${escapeAttr(tooltip)}">${escapeHTML(operation.progress.stage==='reconciling'&&operation.recovery?ui.text('automaticReconciling',{operation:phase??operation.label}):operation.progress.label)}</span>`:''}
        ${operation.recovery?operationRecovery(ui,view,operation):''}${configuration(ui,view,operation)}${skipForm(ui,view,operation)}${cancelForm(ui,view,operation)}</li>`;
}
function operationIndicator(ui:KanbanPresentation,operation:KanbanItemOperation,tooltip:string):string {
    const phases={unavailable:'queued',ready:'waiting-start',running:'running',unknown:'unknown',succeeded:'completed',failed:'error','waiting-confirmation':'waiting-input',skipped:'completed',cancelling:'cancelling',cancelled:'cancelled'} as const;
    return `<button type="button" class="kanban__indicator-button" data-context-help="${escapeAttr(tooltip)}" title="${escapeAttr(tooltip)}"><span class="kanban__task-indicator" data-task-phase="${phases[operation.state]}" role="img" aria-label="${escapeAttr(ui.text('operationState.'+operation.state))}" title="${escapeAttr(tooltip)}">${ui.statusIcons?.[phases[operation.state]]??ui.icons.refreshView}</span></button>`;
}
function operationLaunch(ui:KanbanPresentation,view:KanbanItemOperations,operation:KanbanItemOperation,tooltip:string):string {
    const label=operation.runLabel??operation.label;
    const textButton=operation.inspectWorkResources||operation.enabled&&(operation.state==='waiting-confirmation'||operation.state==='failed'||!!operation.confirmation);
    const action=textButton?escapeHTML(label):ui.icons.run??ui.icons.more;
    const heading=textButton&&!operation.inspectWorkResources?'':`<strong tabindex="0" role="button" data-context-help="${escapeAttr(tooltip)}" title="${escapeAttr(tooltip)}">${escapeHTML(operation.label)}</strong>`;
    return `<form class="kanban__operation-form" data-form="item-operation" data-operation="${escapeAttr(operation.runAction??operation.id)}" data-revision="${escapeAttr(view.revision)}"${view.pluginId?` data-plugin-id="${escapeAttr(view.pluginId)}"`:''}>
        <div class="kanban__operation-launch"><button type="submit"${textButton?'':' class="kanban__icon-button"'} title="${escapeAttr(label+' · '+tooltip)}" aria-label="${escapeAttr(label)}"${operation.enabled?'':' disabled'}>${action}</button>${heading}</div>
        ${operation.fields?.length||operation.followUp||operation.confirmation?`<div class="kanban__operation-inputs"${operation.enabled?'':' hidden'}>${choices(ui,operation)}${operation.followUp?`<label><input type="checkbox" name="follow-up" value="${escapeAttr(operation.followUp.action)}">${escapeHTML(operation.followUp.label)} · ${escapeHTML(operation.followUp.confirmation)}</label>`:''}${operation.confirmation?`<label><input type="checkbox" name="confirmed" required>${escapeHTML(operation.confirmation)}</label>`:''}</div>`:''}</form>`;
}
function operationTools(ui:KanbanPresentation,operation:KanbanItemOperation):string {
    const cancel=operation.cancel&&!['cancelled','not-required'].includes(operation.cancel.state??'');
    const action=cancel?'operation-cancel-open':operation.skip?'operation-skip-open':undefined;
    if(!action)return '';
    const label=ui.text(cancel?'operationCancel':'operationSkip'),icon=cancel?ui.icons.close:ui.icons.skip??ui.icons.more;
    return `<span class="kanban__operation-tools"><button type="button" class="kanban__icon-button" data-action="${action}" title="${escapeAttr(label)}" aria-label="${escapeAttr(label)}">${icon}</button></span>`;
}
function operationRecovery(ui:KanbanPresentation,view:KanbanItemOperations,operation:KanbanItemOperation):string {
    const recovery=operation.recovery!;
    return `<section data-operation-recovery><p>${escapeHTML(recovery.reason)}</p>
        <form data-form="item-operation-reconcile" data-operation="${escapeAttr(operation.id)}" data-run-id="${escapeAttr(recovery.runId)}" data-revision="${escapeAttr(view.revision)}"${view.pluginId?` data-plugin-id="${escapeAttr(view.pluginId)}"`:''}>
        <button type="submit">${escapeHTML(recovery.label)}</button></form>
        ${recovery.prompt?'<button type="button" data-action="copy-resource" data-copy="'+escapeAttr(recovery.prompt)+'">'+escapeHTML(ui.text('operationRecoveryCopy'))+'</button>':''}</section>`;
}
function operationSession(ui:KanbanPresentation,id:string,url?: (id:string)=>string,recovery=false):string {
    return `<span data-operation-session title="${escapeAttr(ui.text(recovery?'operationRecoverySession':'operationSessionLink'))}">${sessionLink(ui,id,ui.text('enterSession'),url?.(id))}</span>`;
}

function choices(ui: KanbanPresentation, operation: KanbanItemOperation): string {
    return (operation.fields ?? []).map(field => `<label>${escapeHTML(field.label)}<select name="choice-${escapeAttr(field.id)}" required>
        <option value="">${escapeHTML(ui.text('operationChoose'))}</option>${field.choices.map(choice => `<option value="${escapeAttr(choice.id)}"${field.selected === choice.id ? ' selected' : ''}>${escapeHTML(choice.label + (choice.detail ? ' · ' + choice.detail : ''))}</option>`).join('')}</select></label>`).join('');
}
function configuration(ui: KanbanPresentation, view: KanbanItemOperations, operation: KanbanItemOperation): string {
    if (!operation.configurable) return '';
    return `<details><summary>${escapeHTML(ui.text('operationConfigure'))}</summary><form data-form="operation-binding" data-operation="${escapeAttr(operation.id)}" data-revision="${escapeAttr(view.revision)}"${view.pluginId?` data-plugin-id="${escapeAttr(view.pluginId)}"`:``}>
        <label>${escapeHTML(ui.text('operationFlow'))}<select name="target" required><option value="">${escapeHTML(ui.text('operationChoose'))}</option>
        ${(view.targets ?? []).map(target => `<option value="${escapeAttr(JSON.stringify(target.reference))}"${JSON.stringify(target.reference) === JSON.stringify(operation.binding) ? ' selected' : ''}>${escapeHTML(target.label)}</option>`).join('')}</select></label>
        <button type="submit">${escapeHTML(ui.text('save'))}</button>${view.targets?.length ? '' : `<p>${escapeHTML(ui.text('operationNoFlows'))}</p>`}</form></details>`;
}
function skipForm(ui:KanbanPresentation,view:KanbanItemOperations,operation:KanbanItemOperation):string {
    if(!operation.skip)return '';
    return `<section class="kanban__operation-decision" data-operation-skip-panel hidden><strong>${escapeHTML(ui.text('operationSkip'))}</strong><form data-form="item-operation-skip" data-operation="${escapeAttr(operation.id)}" data-revision="${escapeAttr(view.revision)}"${view.pluginId?` data-plugin-id="${escapeAttr(view.pluginId)}"`:``} data-affected="${escapeAttr(JSON.stringify(operation.skip.affected.map(row=>row.id)))}">
        <p>${escapeHTML(ui.text('operationSkipImpact'))}</p><ul>${impactList(ui,operation.skip.affected,operation.id)}</ul>
        <label>${escapeHTML(ui.text('operationSkipReason'))}<textarea name="skip-reason" required maxlength="2000"></textarea></label>
        <label><input type="checkbox" name="confirmed" required>${escapeHTML(ui.text('operationSkipConfirm'))}</label><button type="submit">${escapeHTML(ui.text('operationSkip'))}</button><button type="button" data-action="operation-panel-close">${escapeHTML(ui.text('operationKeepCurrent'))}</button></form></section>`;
}
function impactList(ui:KanbanPresentation,rows:Array<{id:string;label:string;group?:{id:string;label:string}}>,direct:string):string {
    const groups=new Map<string,{label:string;direct:boolean}>();
    for(const row of rows){const id=row.group?.id??row.id,previous=groups.get(id);groups.set(id,{label:row.group?.label??row.label,direct:previous?.direct===true||row.id===direct});}
    return [...groups.values()].map(row=>`<li>${escapeHTML(row.label)} · ${escapeHTML(ui.text(row.direct?'operationSkipDirect':'operationSkipDependency'))}</li>`).join('');
}

function waiverHistory(ui:KanbanPresentation,view:KanbanItemOperations):string {
    const history=view.waiverHistory??view.waivers;if(!history?.length)return '';
    return `${view.waivers?.length?`<p role="status">${escapeHTML(ui.text(view.acceptance?.outcome==='waived'?'operationAcceptanceWaived':'operationHasWaivers'))}</p>`:''}<details><summary>${escapeHTML(ui.text('operationWaiverHistory'))}</summary>${history.map(row=>`<section><strong>${escapeHTML(ui.text('operationAction.'+row.action))}</strong><p>${escapeHTML(row.reason)}</p><p>${escapeHTML(row.actor.id??row.actor.agentId??'')} · <time datetime="${new Date(row.at).toISOString()}">${escapeHTML(formatDateTime(new Date(row.at)))}</time></p><code>${escapeHTML(row.id)} · ${escapeHTML(row.dispatchId)}</code><ul>${row.operations.map(op=>`<li>${escapeHTML(ui.text('operationAction.'+op.id))} · ${escapeHTML(ui.text(op.cause==='direct'?'operationSkipDirect':'operationSkipDependency'))} · ${escapeHTML(ui.text('operationState.'+op.previousState))}${op.previousRunId?` · <code>${escapeHTML(op.previousRunId)}</code>`:''}</li>`).join('')}</ul></section>`).join('')}</details>`;
}

function cancelForm(ui:KanbanPresentation,view:KanbanItemOperations,operation:KanbanItemOperation):string {
    const cancel=operation.cancel;if(!cancel||['cancelled','not-required'].includes(cancel.state??''))return '';
    const pending=['requested','accepted','unknown'].includes(cancel.state??'');
    return `<section class="kanban__operation-decision" data-operation-cancel-panel${pending?'':' hidden'}><strong>${escapeHTML(ui.text('operationCancel'))}</strong><form data-form="item-operation-cancel" data-operation="${escapeAttr(operation.id)}" data-run-id="${escapeAttr(cancel.runId)}" data-revision="${escapeAttr(view.revision)}"${view.pluginId?` data-plugin-id="${escapeAttr(view.pluginId)}"`:``}${cancel.operationId&&cancel.state!=='failed'?` data-resource-id="${escapeAttr(cancel.operationId)}"`:''}>
        ${pending?'':`<label><input type="checkbox" name="confirmed" required${cancel.enabled?'':' disabled'}>${escapeHTML(ui.text('operationCancelConfirm'))}</label>${cancel.affected?.length?`<ul>${impactList(ui,cancel.affected,operation.id)}</ul>`:''}`}
        <button type="submit"${cancel.enabled?'':' disabled'}>${escapeHTML(ui.text(pending?'operationState.cancelling':'operationCancel'))}</button>
        ${operation.skip&&!pending?`<p>${escapeHTML(ui.text('operationCancelSkipQuestion'))}</p><button type="button" data-action="operation-skip-open">${escapeHTML(ui.text('operationSkip'))}</button>`:''}<button type="button" data-action="operation-panel-close">${escapeHTML(ui.text('operationKeepCurrent'))}</button>${cancel.reason?`<p>${escapeHTML(cancel.reason)}</p>`:''}${cancel.code?`<p role="alert">${escapeHTML(ui.text('errors.'+cancel.code))}</p>`:''}</form></section>`;
}

function automaticStatus(ui:KanbanPresentation,view: KanbanItemOperations): string {
    const state = view.automatic!;
    const step=view.operations.find(row=>row.id===state.stage);
    if(step?.state==='unknown'&&step.recovery) return ui.text('automaticReconciling',{operation:step.label});
    if (state.code || state.state === 'blocked' || view.operations.some(row => ['failed', 'unknown', 'cancelling'].includes(row.state))) return ui.text('automaticBlocked');
    if (state.state === 'completed') return ui.text('automaticFinished');
    if (state.waitingForTarget) return ui.text('automaticWaitingTarget');
    if (state.waitingForUser || state.state === 'waiting-confirmation') return ui.text('automaticWaitingReview');
    return step?.label??ui.text('operationAction.'+state.stage);
}
