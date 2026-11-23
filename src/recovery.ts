import type {KanbanTaskRecovery} from '@nestos/kanban/contracts';
import type {KanbanPresentation} from './ports';
import {escapeHTML,escapeAttr} from './html';
import {sessionLink} from './session-links';
export function recoveryView(ui:KanbanPresentation,value:KanbanTaskRecovery,url?:(id:string)=>string):string {
    if(value.code==='WORKSPACE_RESULT_MISSING'&&value.state!=='blocked'){
        const link=value.resourceId?sessionLink(ui,value.resourceId,ui.text('recoveryOpenSession'),url?.(value.resourceId)):'';
        return `<section class="kanban__actions" data-result-recovery>${link||`<p role="status">${escapeHTML(ui.text('sessionLinkUnavailable'))}</p>`}</section>`;
    }
    if(value.state==='blocked')return `<section class="kanban__detail-section" data-session-blocked><h4>${escapeHTML(ui.text('blockedSessionTitle'))}</h4><p>${escapeHTML(ui.text('blockedSessionHelp'))}</p>${(value.pendingIssueIds??[]).map(id=>`<p><code>${escapeHTML(id)}</code></p>`).join('')}${value.resourceId?sessionLink(ui,value.resourceId,ui.text('recoveryOpenSession'),url?.(value.resourceId)):''}${value.canRecheck?recheckButton(ui)+'<p data-recovery-status role="status"></p>':''}</section>`;
    return `<section class="kanban__detail-section"><h4>${escapeHTML(ui.text('recoveryTitle'))}</h4>
        <p>${escapeHTML(ui.text(value.expectedVersion&&value.actualVersion!==value.expectedVersion?'recoveryVersionMismatch':'recoveryHelp'))}</p>
        ${value.expectedVersion?`<dl><dt>${escapeHTML(ui.text('recoveryExpectedVersion'))}</dt><dd>${escapeHTML(value.expectedVersion)}</dd><dt>${escapeHTML(ui.text('recoveryActualVersion'))}</dt><dd>${escapeHTML(value.actualVersion??ui.text('activityUnknown'))}</dd></dl>`:''}
        ${value.blockingItems?.length?`<p>${escapeHTML(ui.text('recoveryRepairPending'))}</p>${value.blockingItems.map(item=>`<button type="button" data-item="${escapeAttr(item.id)}">${escapeHTML(item.title)}</button>`).join('')}`:''}
        <div class="kanban__actions">${value.resourceId?`<button type="button" data-action="recovery-session">${escapeHTML(ui.text('recoveryOpenSession'))}</button>`:''}
        ${value.canRecheck?recheckButton(ui):''}
        ${value.canRetry&&!value.canRecheck?`<button type="button" data-action="recovery-retry">${escapeHTML(ui.text(value.deliveryOperationId&&value.expectedVersion!==value.actualVersion?'recoveryRetryLatest':'recoveryRetry'))}</button>`:''}
        ${value.canSelectCurrentVersion?`<button type="button" data-action="recovery-current">${escapeHTML(ui.text('recoveryUseCurrent'))}</button>`:''}</div>
        ${value.related.length?`<h5>${escapeHTML(ui.text('recoveryDeliveryTasks'))}</h5>${value.related.map(row=>`<article><button type="button" data-item="${escapeAttr(row.itemId)}">${row.number?'#'+row.number+' · ':''}${escapeHTML(row.title)}</button>${row.resourceId?sessionLink(ui,row.resourceId,ui.text('recoveryOpenDelivery'),url?.(row.resourceId)):''}<button type="button" data-action="recovery-fix" data-source-item="${escapeAttr(row.itemId)}">${escapeHTML(ui.text('recoveryCreateFix'))}</button></article>`).join('')}`:`<button type="button" data-action="recovery-fix">${escapeHTML(ui.text('recoveryCreateFix'))}</button>`}
        <p data-recovery-status role="status"></p></section>`;
}
function recheckButton(ui:KanbanPresentation):string {
    return `<button type="button" data-action="recovery-recheck">${escapeHTML(ui.text('recoveryRecheck'))}</button>`;
}
