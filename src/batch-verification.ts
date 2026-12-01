import type {KanbanBatchVerificationPage} from '@nestos/kanban/contracts';
import {escapeAttr,escapeHTML} from './html';
import type {KanbanPresentation} from './ports';
import {formatDateTime,Modal} from '@nestos/ui-common';

export function batchVerificationView(ui:KanbanPresentation,page:KanbanBatchVerificationPage,
    canRun:boolean,canConfigure:boolean,sessionUrl?:(id:string)=>string,before?:string,selectedBatch?:string,canWaive=false):string {
    const label=(key:string)=>escapeHTML(ui.text('batchVerification.'+key));
    const state=(key:string)=>label('state.'+key);
    const allowed=new Set(canWaive?page.entries.filter(row=>row.batchId&&['manual','failed','retry'].includes(row.state)).map(row=>row.batchId+'/'+row.id):[]);
    const projectNames=new Map(page.projectTasks?.map(task=>[task.projectId,task.projectName]));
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
        ${allowed.has(row.batchId+'/'+row.id)?waiverButton(label,row.batchId!,row.id):''}
        ${row.sessionResource&&sessionUrl?`<a href="${escapeAttr(sessionUrl(row.sessionResource))}">${escapeHTML(ui.text('enterSession'))}</a>`:''}</article>`).join('')||`<p>${label('empty')}</p>`}</section>
        <section class="kanban__detail-section"><h3>${label('history')}</h3>${page.batches.map(batch=>`<details${batch.id===selectedBatch?' open':''}><summary>${batch.projectId&&projectNames.get(batch.projectId)?escapeHTML(projectNames.get(batch.projectId)!)+' · ':''}${escapeHTML(batch.version)} · ${escapeHTML(formatDateTime(new Date(batch.createdAt)))} · ${batchOutcomes(batch,state)}</summary>
        ${batch.code?`<p>${batchVerificationReason(ui,batch.code)}</p>`:''}${batch.items.map(row=>`<p><strong>${escapeHTML(row.title)}</strong> · ${state(row.outcome??'verifying')}${row.code&&row.code!==batch.code?' · '+batchVerificationReason(ui,row.code):''}${row.evidence?' · '+escapeHTML(row.evidence):''}</p>${row.waiver?renderWaiver(ui,row.waiver):''}${allowed.has(batch.id+'/'+row.id)?waiverButton(label,batch.id,row.id):''}`).join('')}</details>`).join('')||`<p>${label('noHistory')}</p>`}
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

function batchOutcomes(batch:KanbanBatchVerificationPage['batches'][number],label:(state:string)=>string):string {
    const counts=new Map<string,number>();
    for(const item of batch.items){const key=item.waiver?'waived':item.outcome??'verifying';counts.set(key,(counts.get(key)??0)+1);}
    return ['passed','waived','failed','retry','manual','verifying'].flatMap(key=>counts.has(key)?[label(key)+' '+counts.get(key)]:[]).join(' · ');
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
