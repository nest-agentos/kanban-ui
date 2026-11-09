import type {KanbanItemOperation, KanbanItemOperations} from '@nestos/kanban/contracts';
import type {KanbanPresentation} from './ports';
import {escapeAttr, escapeHTML} from './html';
import {sessionLink} from './session-links';
export function itemOperationsView(ui: KanbanPresentation, view: KanbanItemOperations, sessionUrl?: (id: string) => string): string {
    return `${view.automatic?`<p class="kanban__automatic-badge">${escapeHTML(ui.text('automaticCompletion'))} · ${escapeHTML(ui.text(view.automatic.waitingForUser?'automaticWaitingReview':view.automatic.waitingForTarget?'automaticWaitingTarget':'operationAction.'+view.automatic.stage))}${view.automatic.code?` · ${escapeHTML(ui.text('errors.'+view.automatic.code))}`:''}</p>`:''}<button type="button" data-action="refresh-item-operations">${escapeHTML(ui.text('operationRefresh'))}</button><h4>${escapeHTML(ui.text('operationsTitle'))}</h4>
        ${operationGroups(view.operations).map(group=>`<section data-operation-group="${escapeAttr(group.map(row=>row.id).join(','))}"><p>${escapeHTML(group.map(row=>row.label).join(' → '))}</p><ol class="kanban__operations">${group.map(operation=>operationCard(ui,view,operation,sessionUrl)).join('')}</ol></section>`).join('')}${waiverHistory(ui,view)}`;
}

/** Group connected operations using the host's dependency projection. */
function operationGroups(operations:KanbanItemOperation[]):KanbanItemOperation[][] {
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

function operationCard(ui: KanbanPresentation, view: KanbanItemOperations, operation: KanbanItemOperation, url?: (id: string) => string): string {
    const historical=!!operation.waiver||operation.state==='cancelled';
    const reason = operation.code ? ui.text('errors.' + operation.code) : '';
    const expanded=(operation.enabled&&operation.state!=='succeeded')||['running','unknown','cancelling','failed','cancelled'].includes(operation.state);
    return `<li data-operation-id="${escapeAttr(operation.id)}"><details${expanded?' open':''}><summary><strong>${escapeHTML(operation.label)}</strong> · ${escapeHTML(ui.text('operationState.' + operation.state))}${operation.waiver?' · '+escapeHTML(ui.text(operation.waiver.cause==='direct'?'operationSkipDirect':'operationSkipDependency')):''}</summary>
        ${operation.waiver?`<p>${escapeHTML(ui.text(operation.waiver.cause==='direct'?'operationSkipDirect':'operationSkipDependency'))} · ${operation.waiver.cause==='dependency'?escapeHTML(ui.text('operationAction.'+operation.waiver.action))+' · ':''}${escapeHTML(operation.waiver.reason)}</p>`:''}${operation.reason ? `<p>${escapeHTML(operation.reason)}</p>` : ''}${operation.code ? `<p${historical?'':' role="alert"'}>${historical?escapeHTML(ui.text('operationPreviousFailure'))+' · ':''}${escapeHTML(reason.endsWith('errors.' + operation.code) ? operation.code : reason)}</p>` : ''}
        ${operation.progress?`<p class="kanban__operation-progress" role="status" aria-live="polite" data-operation-progress="${escapeAttr(operation.progress.stage)}">${escapeHTML(operation.progress.label)}${operation.progress.requestedAt?`<br>${escapeHTML(ui.text('operationRequestedAt'))} · <time datetime="${new Date(operation.progress.requestedAt).toISOString()}">${escapeHTML(new Date(operation.progress.requestedAt).toLocaleString())}</time>`:''}</p>`:''}
        ${operation.summary ? `<pre class="kanban__operation-summary">${escapeHTML(operation.summary)}</pre>` : ''}
        ${operation.sessionId ? sessionLink(ui, operation.sessionId, ui.text('operationSession'), url?.(operation.sessionId)) : ''}
        ${operation.hideRun?'':`<form data-form="item-operation" data-operation="${escapeAttr(operation.id)}" data-revision="${escapeAttr(view.revision)}">
        ${choices(ui,operation)}${operation.followUp?`<label><input type="checkbox" name="follow-up" value="${escapeAttr(operation.followUp.action)}">${escapeHTML(operation.followUp.label)} · ${escapeHTML(operation.followUp.confirmation)}</label>`:''}${operation.confirmation ? `<label><input type="checkbox" name="confirmed" required>${escapeHTML(operation.confirmation)}</label>` : ''}
        <button type="submit"${operation.enabled ? '' : ' disabled'}>${escapeHTML(operation.runLabel??operation.label)}</button></form>`}${configuration(ui, view, operation)}${skipForm(ui,view,operation)}${cancelForm(ui,view,operation)}</details></li>`;
}
function choices(ui: KanbanPresentation, operation: KanbanItemOperation): string {
    return (operation.fields ?? []).map(field => `<label>${escapeHTML(field.label)}<select name="choice-${escapeAttr(field.id)}" required>
        <option value="">${escapeHTML(ui.text('operationChoose'))}</option>${field.choices.map(choice => `<option value="${escapeAttr(choice.id)}"${field.selected === choice.id ? ' selected' : ''}>${escapeHTML(choice.label + (choice.detail ? ' · ' + choice.detail : ''))}</option>`).join('')}</select></label>`).join('');
}
function configuration(ui: KanbanPresentation, view: KanbanItemOperations, operation: KanbanItemOperation): string {
    if (!operation.configurable) return '';
    return `<details><summary>${escapeHTML(ui.text('operationConfigure'))}</summary><form data-form="operation-binding" data-operation="${escapeAttr(operation.id)}" data-revision="${escapeAttr(view.revision)}">
        <label>${escapeHTML(ui.text('operationFlow'))}<select name="target" required><option value="">${escapeHTML(ui.text('operationChoose'))}</option>
        ${(view.targets ?? []).map(target => `<option value="${escapeAttr(JSON.stringify(target.reference))}"${JSON.stringify(target.reference) === JSON.stringify(operation.binding) ? ' selected' : ''}>${escapeHTML(target.label)}</option>`).join('')}</select></label>
        <button type="submit">${escapeHTML(ui.text('save'))}</button>${view.targets?.length ? '' : `<p>${escapeHTML(ui.text('operationNoFlows'))}</p>`}</form></details>`;
}
function skipForm(ui:KanbanPresentation,view:KanbanItemOperations,operation:KanbanItemOperation):string {
    if(!operation.skip)return '';
    return `<details><summary>${escapeHTML(ui.text('operationSkip'))}</summary><form data-form="item-operation-skip" data-operation="${escapeAttr(operation.id)}" data-revision="${escapeAttr(view.revision)}" data-affected="${escapeAttr(JSON.stringify(operation.skip.affected.map(row=>row.id)))}">
        <p>${escapeHTML(ui.text('operationSkipImpact'))}</p><ul>${operation.skip.affected.map(row=>`<li>${escapeHTML(row.label)} · ${escapeHTML(ui.text(row.id===operation.id?'operationSkipDirect':'operationSkipDependency'))}</li>`).join('')}</ul>
        <label>${escapeHTML(ui.text('operationSkipReason'))}<textarea name="skip-reason" required maxlength="2000"></textarea></label>
        <label><input type="checkbox" name="confirmed" required>${escapeHTML(ui.text('operationSkipConfirm'))}</label><button type="submit">${escapeHTML(ui.text('operationSkip'))}</button></form></details>`;
}
function waiverHistory(ui:KanbanPresentation,view:KanbanItemOperations):string {
    const history=view.waiverHistory??view.waivers;if(!history?.length)return '';
    return `${view.waivers?.length?`<p role="status">${escapeHTML(ui.text(view.acceptance?.outcome==='waived'?'operationAcceptanceWaived':'operationHasWaivers'))}</p>`:''}<details><summary>${escapeHTML(ui.text('operationWaiverHistory'))}</summary>${history.map(row=>`<section><strong>${escapeHTML(ui.text('operationAction.'+row.action))}</strong><p>${escapeHTML(row.reason)}</p><p>${escapeHTML(row.actor.id??row.actor.agentId??'')} · <time datetime="${new Date(row.at).toISOString()}">${escapeHTML(new Date(row.at).toLocaleString())}</time></p><code>${escapeHTML(row.id)} · ${escapeHTML(row.dispatchId)}</code><ul>${row.operations.map(op=>`<li>${escapeHTML(ui.text('operationAction.'+op.id))} · ${escapeHTML(ui.text(op.cause==='direct'?'operationSkipDirect':'operationSkipDependency'))} · ${escapeHTML(ui.text('operationState.'+op.previousState))}${op.previousRunId?` · <code>${escapeHTML(op.previousRunId)}</code>`:''}</li>`).join('')}</ul></section>`).join('')}</details>`;
}

function cancelForm(ui:KanbanPresentation,view:KanbanItemOperations,operation:KanbanItemOperation):string {
    const cancel=operation.cancel;if(!cancel||['cancelled','not-required'].includes(cancel.state??''))return '';
    const pending=['requested','accepted','unknown'].includes(cancel.state??'');
    return `<form data-form="item-operation-cancel" data-operation="${escapeAttr(operation.id)}" data-run-id="${escapeAttr(cancel.runId)}" data-revision="${escapeAttr(view.revision)}"${cancel.operationId&&cancel.state!=='failed'?` data-resource-id="${escapeAttr(cancel.operationId)}"`:''}>
        ${pending?'':`<label><input type="checkbox" name="confirmed" required${cancel.enabled?'':' disabled'}>${escapeHTML(ui.text('operationCancelConfirm'))}</label>`}
        <button type="submit"${cancel.enabled?'':' disabled'}>${escapeHTML(ui.text(pending?'operationState.cancelling':'operationCancel'))}</button>
        ${cancel.reason?`<p>${escapeHTML(cancel.reason)}</p>`:''}${cancel.code?`<p role="alert">${escapeHTML(ui.text('errors.'+cancel.code))}</p>`:''}</form>`;
}
