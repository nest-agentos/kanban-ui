import type {KanbanTaskRecovery,KanbanReportUsage,KanbanRecoveryReceipt,KanbanTaskIssue} from '@nestos/kanban/contracts';
import type {KanbanPresentation} from './ports';
import {escapeHTML,escapeAttr} from './html';
import {decisionFailure} from './decision-conversations';
import {formatDateTime} from '@nestos/ui-common';
import {sessionLink} from './session-links';
export function recoveryView(ui:KanbanPresentation,value:KanbanTaskRecovery,url?:(id:string)=>string,canInspect=false,canOpenRecovery=false,blockers:{issues?:readonly KanbanTaskIssue[];canFix?:boolean;canReply?:boolean}={}):string {
    if(value.harnessReselection)return `<div class="kanban__actions"><p role="alert">${escapeHTML(decisionFailure(ui,value.code??'KANBAN_HARNESS_UNAVAILABLE'))}</p>
        <button type="button" data-action="reselect-task-harness">${escapeHTML(ui.text('reselectDecisionHarness'))}</button></div>`;
    if(value.reportReceipt)return reportReceiptView(ui,value.reportReceipt);
    if(value.reportHandoff)return reportHandoffView(ui,value,value.reportHandoff,url,canInspect);
    if(value.code==='WORKSPACE_RESULT_MISSING'&&value.state!=='blocked'){
        const link=value.resourceId?sessionLink(ui,value.resourceId,ui.text('recoveryOpenSession'),url?.(value.resourceId)):'';
        const assist=canOpenRecovery&&value.resourceId?.includes('/@harness/')
            ? `<button type="button" data-action="recovery-session" data-missing-result>${escapeHTML(ui.text('recoveryAssistMissingResult'))}</button>`:'';
        return `<section class="kanban__actions" data-result-recovery>${link||`<p role="status">${escapeHTML(ui.text('sessionLinkUnavailable'))}</p>`}${assist}</section>`;
    }
    if(value.state==='blocked')return blockedView(ui,value,url,blockers);
    if(value.code==='WORK_EXECUTION_UNSETTLED'){
        const session=value.resourceId?sessionLink(ui,value.resourceId,ui.text('recoveryOpenSession'),url?.(value.resourceId)):'';
        return session?`<div class="kanban__actions">${session}</div>`:'';
    }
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
function blockedView(ui:KanbanPresentation,value:KanbanTaskRecovery,url:((id:string)=>string)|undefined,
    {issues,canFix,canReply}:{issues?:readonly KanbanTaskIssue[];canFix?:boolean;canReply?:boolean}):string {
    const pending=issues?.filter(issue=>!issue.resolvedBy&&value.pendingIssueIds?.includes(issue.id))??[];
    const details=pending.map(issue=>issue.summary?.trim()).filter(Boolean);
    const replyIssues=pending.filter(issue=>issue.handler==='self').reverse();
    const replies=canReply&&value.resourceId&&replyIssues.length?replyForm(ui,replyIssues):'';
    const management=pending.some(issue=>issue.handler==='parent');
    const link=value.resourceId?sessionLink(ui,value.resourceId,ui.text('recoveryOpenSession'),url?.(value.resourceId)):'';
    const settle=value.canSettleDelivery?`<button type="button" data-action="recovery-settle-delivery">${escapeHTML(ui.text('recoverySettleDelivery'))}</button>`:'';
    const fix=!settle&&management&&canFix?`<button type="button" data-action="task-fix">${escapeHTML(ui.text('recoveryCreateFix'))}</button>`:'';
    return `<section class="kanban__detail-section" data-session-blocked><h4>${escapeHTML(ui.text('blockedSessionTitle'))}</h4>
        ${details.length?details.map(summary=>`<p>${escapeHTML(summary!)}</p>`).join(''):`<p>${escapeHTML(ui.text('blockedSessionHelp'))}</p>`}
        <div class="kanban__actions">${link}${value.canRecheck?recheckButton(ui):''}${settle}${fix}<button type="button" data-action="verification-queue">${escapeHTML(ui.text('verificationQueue'))}</button></div>${replies}<p data-recovery-status role="status"></p></section>`;
}
function replyForm(ui:KanbanPresentation,issues:KanbanTaskIssue[]):string {
    const target=issues.length===1? `<input type="hidden" name="replyTo" value="${escapeAttr(issues[0].id)}">`:
        `<label>${escapeHTML(ui.text('recoveryReplyTarget'))}<select name="replyTo">${issues.map(issue=>
            `<option data-attempt-id="${escapeAttr(issue.attemptId)}" value="${escapeAttr(issue.id)}">${escapeHTML(issue.summary?.trim()||issue.id)}</option>`).join('')}</select></label>`;
    return `<details><summary>${escapeHTML(ui.text('recoveryReply'))}</summary><form data-form="task-reply">
        <input type="hidden" name="attemptId" value="${escapeAttr(issues[0].attemptId)}">
        ${target}
        <label>${escapeHTML(ui.text('recoveryReplyContent'))}<textarea name="content" maxlength="8000" required></textarea></label>
        <button type="submit">${escapeHTML(ui.text('recoveryReplySend'))}</button></form></details>`;
}
function reportHandoffView(ui:KanbanPresentation,value:KanbanTaskRecovery,handoff:NonNullable<KanbanTaskRecovery['reportHandoff']>,url:((id:string)=>string)|undefined,canInspect:boolean):string {
    const {code,canRecheck,reportResourceId,receipt}=handoff;
    const session=value.resourceId?sessionLink(ui,value.resourceId,ui.text('recoveryOpenSession'),url?.(value.resourceId)):'';
    const directory=reportResourceId&&url?`<a href="${escapeAttr(url(reportResourceId))}">${escapeHTML(ui.text('reportOpenDirectory'))}</a>`:'';
    const pending=receipt?.state==='pending';
    const action=pending?'report-check-receipt':canInspect?'report-resolve':'recovery-recheck';
    const label=pending?'reportCheckReceipt':canInspect?'reportResolve':'reportHandoffRecheck';
    return `<section class="kanban__detail-section" data-report-handoff><h4>${escapeHTML(ui.text('reportHandoffTitle'))}</h4>
        <div class="kanban__actions"><span>${escapeHTML(ui.text('reportResultSubmitted'))}</span><span>·</span><strong>${escapeHTML(decisionFailure(ui,code))}</strong></div>
        ${pending||canRecheck?`<button type="button" class="kanban__primary" data-action="${action}" data-report-primary>${escapeHTML(ui.text(label))}</button>`:session}
        <p data-recovery-status role="status"></p>
        <details data-report-details><summary>${escapeHTML(ui.text('reportDetails'))}</summary><div class="kanban__actions">${directory}${pending||canRecheck?session:''}</div>
        <div data-report-usage></div><div data-report-receipt>${reportReceiptView(ui,receipt)}</div></details></section>`;
}
export function reportUsageView(ui:KanbanPresentation,usage:KanbanReportUsage):string {
    const number=(value:number)=>new Intl.NumberFormat().format(value);
    const mib=(value:number)=>new Intl.NumberFormat(undefined,{maximumFractionDigits:2}).format(value/1048576)+' MiB';
    const summary=ui.text('reportUsage',{files:number(usage.files),maxFiles:number(usage.maxFiles),bytes:mib(usage.bytes),maxBytes:mib(usage.maxBytes)});
    return `<p>${escapeHTML(summary)}</p>${usage.directories.length?`<ul>${usage.directories.map(row=>`<li>${escapeHTML(row.path)} · ${escapeHTML(ui.text('reportDirectoryUsage',{count:number(row.files),bytes:mib(row.bytes)}))}</li>`).join('')}</ul>`:''}`;
}
export function reportReceiptView(ui:KanbanPresentation,receipt?:KanbanRecoveryReceipt):string {
    if(!receipt)return '';
    return `<p>${escapeHTML(ui.text('reportReceipt.'+receipt.state))} · ${escapeHTML(formatDateTime(new Date(receipt.checkedAt)))}${receipt.code?' · '+escapeHTML(decisionFailure(ui,receipt.code)):''}</p>`;
}
function recheckButton(ui:KanbanPresentation):string {
    return `<button type="button" data-action="recovery-recheck">${escapeHTML(ui.text('recoveryRecheck'))}</button>`;
}
