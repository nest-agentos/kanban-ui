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
export function itemOperationsView(ui: KanbanPresentation, view: KanbanItemOperations, sessionUrl?: (id: string) => string, focusCurrent=false): string {
    if(view.plugins)return view.plugins.map(plugin=>`<section data-operation-plugin="${escapeAttr(plugin.id)}"><h4>${escapeHTML(plugin.label)}</h4>${itemOperationsView(ui,plugin.view,sessionUrl,focusCurrent)}</section>`).join('');
    const owner=view.owner?`<p><a data-action="open-decision-task" data-progress-board="${escapeAttr(view.owner.boardId)}" data-progress-item="${escapeAttr(view.owner.itemId)}" href="${escapeAttr(ui.referenceUrl?.(`/board/${encodeURIComponent(view.owner.boardId)}/${encodeURIComponent(view.owner.itemId)}`)??'#')}">${escapeHTML(ui.text('viewCoordinationTask'))}</a></p>`:'';
    if(view.owner)return owner+(view.code?`<p role="alert">${escapeHTML(ui.text('errors.'+view.code))}</p>`:'')+(view.operations.length?`<button type="button" data-action="refresh-item-operations">${escapeHTML(ui.text('operationRefresh'))}</button><ol class="kanban__operations">${view.operations.map(row=>operationCard(ui,view,row,sessionUrl)).join('')}</ol>`:'');
    if(view.scopes)return view.scopes.map(scope=>`<section class="kanban__operation-scope" data-operation-scope="${escapeAttr(scope.id)}"><h4>${escapeHTML(scope.label)}</h4><ul>${scope.contributors.map(item=>`<li><button type="button" data-item="${escapeAttr(item.itemId)}">${escapeHTML(item.title)}</button></li>`).join('')}</ul>${itemOperationsView(ui,scope.view,sessionUrl,true)}</section>`).join('');
    const grouped=operationGroups(view.operations);
    const groups=focusCurrent?grouped.flatMap(group=>group[0].group?[group]:group.map(row=>[row])):grouped;
    const current=focusCurrent?currentGroup(groups):undefined;
    const render=(group:KanbanItemOperation[])=>operationGroupView(ui,view,group,sessionUrl,groups.indexOf(group));
    const remaining=groups.filter(group=>group!==current).map(render).join('');
    const refresh=`<button type="button" data-action="refresh-item-operations">${escapeHTML(ui.text('operationRefresh'))}</button>`;
    const automatic=view.automatic?`<p class="kanban__automatic-badge">${escapeHTML(ui.text('automaticCompletion'))} · ${escapeHTML(automaticStatus(ui,view))}${view.automatic.code?` · ${escapeHTML(ui.text('errors.'+view.automatic.code))}`:''}</p>`:'';
    const error=view.code?`<p role="alert">${escapeHTML(ui.text('errors.'+view.code))}</p>`:'';
    return owner+error+(focusCurrent
        ? `${view.code?refresh:''}${current?`<div class="kanban__current-operation" data-current-operation>${render(current)}</div>`:''}<details data-operation-history><summary>${escapeHTML(ui.text('operationsTitle'))}</summary>${automatic}${refresh}${remaining}${waiverHistory(ui,view)}</details>`
        : `${automatic}${refresh}<h4>${escapeHTML(ui.text('operationsTitle'))}</h4>${remaining}${waiverHistory(ui,view)}`);
}

/** Backend readiness and progress select the visible step; UI never grants eligibility. */
function currentGroup(groups:KanbanItemOperation[][]):KanbanItemOperation[]|undefined {
    return groups.find(group=>group.some(row=>row.progress||['running','unknown','cancelling'].includes(row.state)))
        ??groups.find(group=>group.some(row=>row.enabled&&!row.hideRun&&!['succeeded','skipped'].includes(row.state)))
        ??groups.find(group=>group.some(row=>['failed','cancelled'].includes(row.state)||row.configurable&&!row.binding));
}

function operationGroupView(ui:KanbanPresentation,view:KanbanItemOperations,group:KanbanItemOperation[],url?: (id:string)=>string,index=0):string {
    const presentation=group[0].group;
    if(!presentation)return `<section data-operation-group="${escapeAttr(group.map(row=>row.id).join(','))}"><p>${escapeHTML(group.map(row=>row.label).join(' → '))}</p><ol class="kanban__operations">${group.map(op=>operationCard(ui,view,op,url)).join('')}</ol></section>`;
    const active=group.find(row=>row.progress)||group.find(row=>['running','unknown','cancelling','failed'].includes(row.state));
    const current=active??group.find(row=>!['succeeded','skipped'].includes(row.state))??group.at(-1)!;
    const operation={...current,label:presentation.label,runLabel:current.runLabel??current.label};
    const phase=group.length>1?current.label:undefined;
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
    const reason = operation.code ? ui.text('errors.' + operation.code) : '';
    const expanded=(operation.enabled&&operation.state!=='succeeded')||['running','unknown','cancelling','failed','cancelled'].includes(operation.state);
    return `<li data-operation-id="${escapeAttr(operation.id)}"><details${expanded?' open':''}><summary><strong>${escapeHTML(operation.label)}</strong> · ${escapeHTML(ui.text('operationState.' + operation.state))}${operation.waiver?' · '+escapeHTML(ui.text(operation.waiver.cause==='direct'?'operationSkipDirect':'operationSkipDependency')):''}</summary>
        ${phase&&!operation.enabled?`<p data-operation-phase="${escapeAttr(operation.id)}">${escapeHTML(phase)}</p>`:''}${operation.waiver?`<p>${escapeHTML(ui.text(operation.waiver.cause==='direct'?'operationSkipDirect':'operationSkipDependency'))} · ${operation.waiver.cause==='dependency'?escapeHTML(ui.text('operationAction.'+operation.waiver.action))+' · ':''}${escapeHTML(operation.waiver.reason)}</p>`:''}${operation.reason ? `<p>${escapeHTML(operation.reason)}</p>` : ''}${operation.code ? `<p${historical?'':' role="alert"'}>${historical?escapeHTML(ui.text('operationPreviousFailure'))+' · ':''}${escapeHTML(reason.endsWith('errors.' + operation.code) ? operation.code : reason)}</p>` : ''}
        ${operation.progress?`<p class="kanban__operation-progress" role="status" aria-live="polite" data-operation-progress="${escapeAttr(operation.progress.stage)}">${escapeHTML(operation.progress.label)}${operation.progress.requestedAt?`<br>${escapeHTML(ui.text('operationRequestedAt'))} · <time datetime="${new Date(operation.progress.requestedAt).toISOString()}">${escapeHTML(formatDateTime(new Date(operation.progress.requestedAt)))}</time>`:''}</p>`:''}
        ${operation.statusText?`<p data-operation-status>${escapeHTML(operation.statusText)}</p>`:''}
        ${operation.sessionId ? operationSession(ui,operation.sessionId,url) : ''}
        ${operation.hideRun||automatic?'':`<form data-form="item-operation" data-operation="${escapeAttr(operation.runAction??operation.id)}" data-revision="${escapeAttr(view.revision)}"${view.pluginId?` data-plugin-id="${escapeAttr(view.pluginId)}"`:``}>
        ${choices(ui,operation)}${operation.followUp?`<label><input type="checkbox" name="follow-up" value="${escapeAttr(operation.followUp.action)}">${escapeHTML(operation.followUp.label)} · ${escapeHTML(operation.followUp.confirmation)}</label>`:''}${operation.confirmation ? `<label><input type="checkbox" name="confirmed" required>${escapeHTML(operation.confirmation)}</label>` : ''}
        <button type="submit"${operation.enabled ? '' : ' disabled'}>${escapeHTML(operation.runLabel??operation.label)}</button></form>`}${configuration(ui, view, operation)}${skipForm(ui,view,operation)}${cancelForm(ui,view,operation)}${operation.summary?`<pre class="kanban__operation-summary">${escapeHTML(operation.summary)}</pre>`:''}</details></li>`;
}
function operationSession(ui:KanbanPresentation,id:string,url?: (id:string)=>string):string {
    const parts=ui.text('operationSession').split('{session}');
    const link=sessionLink(ui,id,ui.text(parts.length===2?'operationSessionLink':'operationSession'),url?.(id));
    return `<p data-operation-session>${parts.length===2?escapeHTML(parts[0])+link+escapeHTML(parts[1]):link}</p>`;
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
    return `<details><summary>${escapeHTML(ui.text('operationSkip'))}</summary><form data-form="item-operation-skip" data-operation="${escapeAttr(operation.id)}" data-revision="${escapeAttr(view.revision)}"${view.pluginId?` data-plugin-id="${escapeAttr(view.pluginId)}"`:``} data-affected="${escapeAttr(JSON.stringify(operation.skip.affected.map(row=>row.id)))}">
        <p>${escapeHTML(ui.text('operationSkipImpact'))}</p><ul>${impactList(ui,operation.skip.affected,operation.id)}</ul>
        <label>${escapeHTML(ui.text('operationSkipReason'))}<textarea name="skip-reason" required maxlength="2000"></textarea></label>
        <label><input type="checkbox" name="confirmed" required>${escapeHTML(ui.text('operationSkipConfirm'))}</label><button type="submit">${escapeHTML(ui.text('operationSkip'))}</button></form></details>`;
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
    return `<form data-form="item-operation-cancel" data-operation="${escapeAttr(operation.id)}" data-run-id="${escapeAttr(cancel.runId)}" data-revision="${escapeAttr(view.revision)}"${view.pluginId?` data-plugin-id="${escapeAttr(view.pluginId)}"`:``}${cancel.operationId&&cancel.state!=='failed'?` data-resource-id="${escapeAttr(cancel.operationId)}"`:''}>
        ${pending?'':`<label><input type="checkbox" name="confirmed" required${cancel.enabled?'':' disabled'}>${escapeHTML(ui.text('operationCancelConfirm'))}</label>${cancel.affected?.length?`<ul>${impactList(ui,cancel.affected,operation.id)}</ul>`:''}`}
        <button type="submit"${cancel.enabled?'':' disabled'}>${escapeHTML(ui.text(pending?'operationState.cancelling':'operationCancel'))}</button>
        ${cancel.reason?`<p>${escapeHTML(cancel.reason)}</p>`:''}${cancel.code?`<p role="alert">${escapeHTML(ui.text('errors.'+cancel.code))}</p>`:''}</form>`;
}

function automaticStatus(ui:KanbanPresentation,view: KanbanItemOperations): string {
    const state = view.automatic!;
    if (state.code || state.state === 'blocked' || view.operations.some(row => ['failed', 'unknown', 'cancelling'].includes(row.state))) return ui.text('automaticBlocked');
    if (state.state === 'completed') return ui.text('automaticFinished');
    if (state.waitingForTarget) return ui.text('automaticWaitingTarget');
    if (state.waitingForUser || state.state === 'waiting-confirmation') return ui.text('automaticWaitingReview');
    return view.operations.find(operation=>operation.id===state.stage)?.label??ui.text('operationAction.'+state.stage);
}
