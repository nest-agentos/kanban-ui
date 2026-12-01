import type {KanbanBatchVerificationPage} from '@nestos/kanban/contracts';
import {escapeAttr,escapeHTML} from './html';
import type {KanbanPresentation} from './ports';
import {formatDateTime,Modal} from '@nestos/ui-common';
import {verificationLink} from './verification-status';

type Batch=KanbanBatchVerificationPage['batches'][number];

export function batchVerificationView(ui:KanbanPresentation,page:KanbanBatchVerificationPage,
    boardId:string,canRun:boolean,canConfigure:boolean,sessionUrl?:(id:string)=>string,before?:string,selectedBatch?:string,canWaive=false):string {
    const label=(key:string)=>escapeHTML(ui.text('batchVerification.'+key));
    const state=(key:string)=>label('state.'+key);
    const allowed=new Set(canWaive?page.entries.filter(row=>row.batchId&&['manual','failed','retry'].includes(row.state)).map(row=>row.batchId+'/'+row.id):[]);
    const projectNames=new Map(page.projectTasks?.map(task=>[task.projectId,task.projectName]));
    if(selectedBatch)return renderReport(ui,page.batches.find(batch=>batch.id===selectedBatch),boardId,projectNames,allowed,label,state);
    return `<header class="kanban__page-header" data-titlebar><span class="kanban__navigation" data-navigation></span>
        <h2 data-titlebar-title>${label('title')}</h2><div class="kanban__actions">
        <button type="button" data-titlebar-action data-action="batch-verification-refresh">${escapeHTML(ui.text('refresh'))}</button>
        ${canRun?`<button type="button" data-titlebar-action data-action="batch-verification-run">${label('run')}</button>`:''}
        ${canConfigure?`<button type="button" data-titlebar-action aria-pressed="${page.automaticRepair}" data-auto-repair="${!page.automaticRepair}" data-action="batch-verification-policy">${label('autoRepair')}</button>`:''}</div></header>
        ${renderProjectTasks(page.projectTasks,ui,label,state)}
        <section class="kanban__detail-section"><h3>${label('pending')}</h3>
        ${page.entries.map(row=>`<article><a href="${escapeAttr(ui.referenceUrl?.('/board/'+encodeURIComponent(row.taskBoardId)+'/'+encodeURIComponent(row.itemId))??'#')}"
        data-action="batch-verification-task" data-batch-task="${escapeAttr(row.itemId)}" data-batch-board="${escapeAttr(row.taskBoardId)}">${escapeHTML(row.title)}</a>
        <p>${state(row.state)}${row.version?' · '+escapeHTML(row.version):''}
        ${row.repairAttempts?' · '+label('repairAttempts')+' '+row.repairAttempts:''}</p>
        ${row.code?`<p>${batchVerificationReason(ui,row.code)}</p>`:''}
        ${row.evidence?`<p>${escapeHTML(row.evidence)}</p>`:''}
        ${row.batchId?verificationLink(ui,row.boardId,row.batchId,ui.text('batchVerification.viewReport')):''}
        ${row.sessionResource&&sessionUrl?`<a href="${escapeAttr(sessionUrl(row.sessionResource))}">${escapeHTML(ui.text('enterSession'))}</a>`:''}</article>`).join('')||`<p>${label('empty')}</p>`}</section>
        <section class="kanban__detail-section"><h3>${label('history')}</h3>${page.batches.map(batch=>
        `<article>${verificationLink(ui,boardId,batch.id,batchSummary(batch,projectNames,ui))}</article>`).join('')||`<p>${label('noHistory')}</p>`}
        <div class="kanban__actions">${before?`<button type="button" data-action="batch-verification-refresh">${label('latest')}</button>`:''}
        ${page.before?`<button type="button" data-action="batch-verification-older" data-cursor="${escapeAttr(page.before)}">${label('older')}</button>`:''}</div></section>`;
}

function renderProjectTasks(tasks:KanbanBatchVerificationPage['projectTasks'],ui:KanbanPresentation,
    label:(key:string)=>string,state:(state:string)=>string):string {
    if(!tasks?.length)return '';
    return `<section class="kanban__detail-section"><h3>${label('projectTasks')}</h3><ul>${tasks.map(task=>
        `<li data-verification-project-task="${escapeAttr(task.id)}"><strong>${task.projectName?escapeHTML(task.projectName):label('unnamedProject')}</strong>
        · ${state(task.state)} · ${escapeHTML(ui.text('batchVerification.projectPending',{count:task.pending}))}
        ${task.lastCheckedAt===undefined?'':' · '+escapeHTML(ui.text('batchVerification.lastChecked',{
            time:formatDateTime(new Date(task.lastCheckedAt)),
        }))}</li>`).join('')}</ul></section>`;
}

function renderReport(ui:KanbanPresentation,batch:Batch|undefined,boardId:string,projects:Map<string,string|undefined>,
    allowed:ReadonlySet<string>,label:(key:string)=>string,state:(key:string)=>string):string {
    return `<header class="kanban__page-header" data-titlebar><span class="kanban__navigation" data-navigation></span>
        <h2 data-titlebar-title>${label('report')}</h2><div class="kanban__actions">
        <button type="button" data-titlebar-action data-action="batch-verification-refresh">${escapeHTML(ui.text('refresh'))}</button></div></header>
        <section class="kanban__detail-section" data-verification-report>
        ${verificationLink(ui,boardId)}
        ${batch?`<h3>${escapeHTML(batchSummary(batch,projects,ui))}</h3>
        ${batch.code?`<p>${batchVerificationReason(ui,batch.code)}</p>`:''}
        ${batch.items.map(row=>`<article data-verification-result="${escapeAttr(row.outcome??'verifying')}">
        <p><strong>${escapeHTML(row.title)}</strong> · ${state(row.outcome??'verifying')}</p>
        ${row.code?`<p>${batchVerificationReason(ui,row.code)}</p>`:''}
        ${row.evidence?`<p class="kanban__verification-evidence">${escapeHTML(row.evidence)}</p>`:''}
        ${row.waiver?renderWaiver(ui,row.waiver):allowed.has(batch.id+'/'+row.id)?waiverButton(label,batch.id,row.id):''}</article>`).join('')}`
        :`<p>${batchVerificationReason(ui,'BATCH_VERIFICATION_NOT_FOUND')}</p>`}</section>`;
}

function batchSummary(batch:Batch,projects:Map<string,string|undefined>,ui:KanbanPresentation):string {
    const counts=new Map<string,number>();
    for(const item of batch.items){
        const key=item.outcome??'verifying';
        counts.set(key,(counts.get(key)??0)+1);
        if(item.waiver)counts.set('waived',(counts.get('waived')??0)+1);
    }
    const results=['passed','failed','retry','manual','verifying','waived']
        .flatMap(key=>counts.has(key)?[ui.text('batchVerification.state.'+key)+' '+counts.get(key)]:[]);
    const project=batch.projectId?projects.get(batch.projectId):undefined;
    return [project,batch.version,formatDateTime(new Date(batch.createdAt)),...results].filter(Boolean).join(' · ');
}

function batchVerificationReason(ui:KanbanPresentation,code:string):string {
    const label=ui.text('errors.'+code);
    return escapeHTML(label==='kanban.errors.'+code||label==='errors.'+code?code:label);
}

function waiverButton(label:(key:string)=>string,batchId:string,entryId:string):string{
    return `<button type="button" data-action="batch-verification-waive" data-verification-batch="${escapeAttr(batchId)}" data-verification-entry="${escapeAttr(entryId)}">${label('waive')}</button>`;
}

function renderWaiver(ui:KanbanPresentation,waiver:NonNullable<KanbanBatchVerificationPage['entries'][number]['waiver']>):string{
    return `<p data-verification-waiver>${escapeHTML(ui.text('batchVerification.state.waived'))} ·
        ${escapeHTML(ui.text('batchVerification.waivedBy',{actor:waiver.actor.id}))} ·
        ${escapeHTML(formatDateTime(new Date(waiver.at)))} · ${escapeHTML(waiver.reason)}</p>`;
}

export function requestVerificationWaiverReason(ui:KanbanPresentation,previous=''):Promise<string|undefined>{
    const text=(key:string)=>ui.text('batchVerification.'+key);
    return new Promise(resolve=>{
        const body=`<p>${escapeHTML(text('waiverHelp'))}</p><label>${escapeHTML(text('waiverReason'))}
            <textarea data-waiver-reason maxlength="500" required>${escapeHTML(previous)}</textarea></label>`;
        new Modal(text('waive'),body,{
            confirmText:text('waiveConfirm'),cancelText:ui.text('cancel'),closeLabel:ui.text('close'),
            onCancel:()=>resolve(undefined),onConfirm:element=>{
                const input=element.querySelector<HTMLTextAreaElement>('[data-waiver-reason]')!;
                const reason=input.value.trim();
                if(!reason){input.value='';input.reportValidity();input.focus();return false;}
                resolve(reason);
            },
        }).show();
    });
}
