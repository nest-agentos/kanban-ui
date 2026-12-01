import type {KanbanBatchVerificationEntry,KanbanBatchVerificationPage,KanbanVerificationBatch,KanbanVerificationBatchItem,KanbanVerificationCaseResult} from '@nestos/kanban/contracts';
import {escapeAttr,escapeHTML} from './html';
import type {KanbanPresentation} from './ports';
import {formatDateTime,Modal} from '@nestos/ui-common';
import {verificationLink,verificationPath} from './verification-status';

type Batch=KanbanVerificationBatch;
type LabelFn=(key:string)=>string;

const ENTRY_ORDER:Record<string,number>={manual:0,failed:1,verifying:2,repairing:3,retry:4,'waiting-verification':5,'waiting-deployment':6};
const REPORT_ORDER:Record<string,number>={failed:0,manual:1,retry:2,verifying:3};
const SUMMARY_KEYS=['failed','manual','retry','verifying','waived','passed'] as const;
const CASE_LINE=/^([a-zA-Z0-9][\w.-]{0,79})\s+\[(passed|failed|retry|manual|missing)\](?::\s*(.*))?$/;
const CHECK_LINE=/^check=([a-f0-9]+)$/i;
const ENV_ERROR_HINT=/complete execution report|timed out|exit \d+|missing .*\.test\.|vitest/i;
const TIMEOUT_PRESETS=[60,120,180,300,480,570] as const;

export function batchVerificationView(ui:KanbanPresentation,page:KanbanBatchVerificationPage,
    boardId:string,canRun:boolean,canConfigure:boolean,sessionUrl?:(id:string)=>string,before?:string,selectedBatch?:string,canWaive=false):string {
    const label:LabelFn=key=>escapeHTML(ui.text('batchVerification.'+key));
    const state:LabelFn=key=>label('state.'+key);
    const allowed=new Set(canWaive?page.entries.filter(row=>row.batchId&&['manual','failed','retry'].includes(row.state)).map(row=>row.batchId+'/'+row.id):[]);
    const projectNames=new Map(page.projectTasks?.map(task=>[task.projectId,task.projectName]));
    if(selectedBatch)return renderReport(ui,page.batches,selectedBatch,boardId,projectNames,allowed,label,state,sessionUrl);
    return `${renderMainHeader(ui,page,canRun,canConfigure,label)}
        <div class="kanban__verification-body">
            ${canConfigure?renderTimeoutControl(ui,page,label):''}
            ${renderProjectTasks(page.projectTasks,ui,label,state)}
            ${renderPendingSection(ui,page.entries,label,state,sessionUrl)}
            ${renderHistorySection(ui,page,boardId,projectNames,label,before)}
        </div>`;
}

function renderTimeoutControl(ui:KanbanPresentation,page:KanbanBatchVerificationPage,label:LabelFn):string {
    const current=page.timeoutSeconds??180;
    const options=[...new Set([...TIMEOUT_PRESETS,current])].sort((a,b)=>a-b)
        .map(seconds=>`<option value="${seconds}"${seconds===current?' selected':''}>${escapeHTML(ui.text('batchVerification.timeoutSeconds',{seconds}))}</option>`).join('');
    return `<div class="kanban__verification-settings"><label class="kanban__verification-timeout"><span>${label('timeout')}</span>
        <select data-verification-timeout data-auto-repair="${page.automaticRepair}" aria-label="${label('timeout')}">${options}</select></label></div>`;
}

function renderMainHeader(ui:KanbanPresentation,page:KanbanBatchVerificationPage,canRun:boolean,canConfigure:boolean,label:LabelFn):string {
    const policyLabel=label(page.automaticRepair?'autoRepairOn':'autoRepairOff');
    return `<header class="kanban__page-header" data-titlebar><span class="kanban__navigation" data-navigation></span>
        <h2 data-titlebar-title>${label('title')}</h2><div class="kanban__actions">
        <button type="button" data-titlebar-action data-action="batch-verification-refresh">${escapeHTML(ui.text('refresh'))}</button>
        ${canRun?`<button type="button" class="kanban__primary" data-titlebar-action data-action="batch-verification-run">${label('run')}</button>`:''}
        ${canConfigure?`<button type="button" class="kanban__verification-toggle" data-titlebar-action aria-pressed="${page.automaticRepair}" data-auto-repair="${!page.automaticRepair}" data-action="batch-verification-policy">${policyLabel}</button>`:''}
        </div></header>`;
}

function renderProjectTasks(tasks:KanbanBatchVerificationPage['projectTasks'],ui:KanbanPresentation,label:LabelFn,state:LabelFn):string {
    if(!tasks?.length)return '';
    const items=tasks.map(task=>`<li class="kanban__verification-project" data-verification-project-task="${escapeAttr(task.id)}" data-verification-state="${escapeAttr(task.state)}">
        <div class="kanban__verification-project-head">
            <strong>${task.projectName?escapeHTML(task.projectName):label('unnamedProject')}</strong>
            ${statusBadge(task.state,state(task.state))}
        </div>
        <div class="kanban__verification-meta">
            <span>${escapeHTML(ui.text('batchVerification.projectPending',{count:task.pending}))}</span>
            ${task.lastCheckedAt===undefined?'':`<time>${escapeHTML(ui.text('batchVerification.lastChecked',{time:formatDateTime(new Date(task.lastCheckedAt))}))}</time>`}
        </div></li>`).join('');
    return `<section class="kanban__verification-section"><h3>${label('projectTasks')}</h3><ul class="kanban__verification-projects">${items}</ul></section>`;
}

function renderPendingSection(ui:KanbanPresentation,entries:KanbanBatchVerificationEntry[],label:LabelFn,state:LabelFn,sessionUrl?:(id:string)=>string):string {
    const sorted=[...entries].sort((left,right)=>(ENTRY_ORDER[left.state]??9)-(ENTRY_ORDER[right.state]??9));
    const body=sorted.length
        ?`<div class="kanban__verification-list">${sorted.map(row=>renderPendingCard(ui,row,label,state,sessionUrl)).join('')}</div>`
        :`<p class="kanban__verification-empty">${label('empty')}</p>`;
    return `<section class="kanban__verification-section"><h3>${label('pending')}${entries.length?`<span class="kanban__verification-count">${entries.length}</span>`:''}</h3>${body}</section>`;
}

function renderPendingCard(ui:KanbanPresentation,row:KanbanBatchVerificationEntry,label:LabelFn,state:LabelFn,sessionUrl?:(id:string)=>string):string {
    const cases=parseEvidence(row.evidence).cases;
    const actions=[
        row.batchId?verificationLink(ui,row.boardId,row.batchId,ui.text('batchVerification.viewReport')):'',
        row.sessionResource&&sessionUrl?`<a class="kanban__verification-action-link" href="${escapeAttr(sessionUrl(row.sessionResource))}">${escapeHTML(ui.text('enterSession'))}</a>`:'',
    ].filter(Boolean).join('');
    const meta=[
        row.version?`<code class="kanban__verification-version">${escapeHTML(row.version)}</code>`:'',
        row.repairAttempts?`<span>${label('repairAttempts')} ${row.repairAttempts}</span>`:'',
    ].filter(Boolean).join('');
    return `<article class="kanban__verification-card" data-verification-state="${escapeAttr(row.state)}">
        <div class="kanban__verification-card-head">
            <a class="kanban__verification-title" href="${escapeAttr(taskUrl(ui,row.taskBoardId,row.itemId))}" data-action="batch-verification-task" data-batch-task="${escapeAttr(row.itemId)}" data-batch-board="${escapeAttr(row.taskBoardId)}">${escapeHTML(row.title)}</a>
            ${statusBadge(row.state,environmentState(ui,row.code,cases,state(row.state)))}
        </div>
        ${meta?`<div class="kanban__verification-meta">${meta}</div>`:''}
        ${row.code?`<p class="kanban__verification-reason">${entryReason(ui,row.code,cases)}</p>`:''}
        ${row.evidence?renderEvidenceDetails(ui,{cases,evidence:row.evidence},false,false):''}
        ${actions?`<div class="kanban__verification-card-actions">${actions}</div>`:''}
    </article>`;
}

function renderHistorySection(ui:KanbanPresentation,page:KanbanBatchVerificationPage,boardId:string,projects:Map<string,string|undefined>,label:LabelFn,before?:string):string {
    const items=page.batches.length
        ?`<div class="kanban__verification-history">${page.batches.map(batch=>renderHistoryRow(ui,batch,boardId,projects)).join('')}</div>`
        :`<p class="kanban__verification-empty">${label('noHistory')}</p>`;
    const pager=[
        before?`<button type="button" data-action="batch-verification-refresh">${label('latest')}</button>`:'',
        page.before?`<button type="button" data-action="batch-verification-older" data-cursor="${escapeAttr(page.before)}">${label('older')}</button>`:'',
    ].filter(Boolean).join('');
    return `<section class="kanban__verification-section"><h3>${label('history')}</h3>${items}${pager?`<div class="kanban__actions">${pager}</div>`:''}</section>`;
}

function renderHistoryRow(ui:KanbanPresentation,batch:Batch,boardId:string,projects:Map<string,string|undefined>):string {
    const path=verificationPath(boardId,batch.id);
    const project=batch.projectId?projects.get(batch.projectId):undefined;
    const pills=outcomePills(batch,ui);
    return `<article class="kanban__verification-history-item"><a class="kanban__verification-batch" href="${escapeAttr(ui.referenceUrl?.(path)??'#')}" data-action="batch-verification-open" data-verification-path="${escapeAttr(path)}">
        <div class="kanban__verification-batch-meta">
            ${project?`<strong>${escapeHTML(project)}</strong>`:''}
            <code class="kanban__verification-version">${escapeHTML(batch.version)}</code>
            <time>${escapeHTML(formatDateTime(new Date(batch.createdAt)))}</time>
        </div>
        ${pills?`<div class="kanban__verification-pills">${pills}</div>`:''}
    </a></article>`;
}

function renderReport(ui:KanbanPresentation,batches:Batch[],selectedId:string,boardId:string,projects:Map<string,string|undefined>,
    allowed:ReadonlySet<string>,label:LabelFn,state:LabelFn,sessionUrl?:(id:string)=>string):string {
    const batch=batches.find(row=>row.id===selectedId);
    // A direct link may put the selected historical batch before the latest history page.
    const latest=batches.reduce<Batch|undefined>((newest,row)=>!newest||row.createdAt>newest.createdAt?row:newest,undefined);
    const latestButton=latest&&latest.id!==selectedId
        ?`<button type="button" data-titlebar-action data-action="batch-verification-open" data-verification-path="${escapeAttr(verificationPath(boardId,latest.id))}">${label('latestReport')}</button>`:'';
    return `<header class="kanban__page-header" data-titlebar><span class="kanban__navigation" data-navigation></span>
        <h2 data-titlebar-title>${label('report')}</h2><div class="kanban__actions">
        ${latestButton}<button type="button" data-titlebar-action data-action="batch-verification-refresh">${label('refreshReport')}</button></div></header>
        <div class="kanban__verification-body" data-verification-report>
            ${renderReportOverview(ui,batch,boardId,projects)}
            ${batch?renderReportGroups(ui,batch,allowed,label,state,sessionUrl):''}
        </div>`;
}

function renderReportOverview(ui:KanbanPresentation,batch:Batch|undefined,boardId:string,projects:Map<string,string|undefined>):string {
    const back=`<div class="kanban__verification-back">${verificationLink(ui,boardId)}</div>`;
    if(!batch)return `<section class="kanban__verification-overview">${back}<p class="kanban__verification-reason">${batchVerificationReason(ui,'BATCH_VERIFICATION_NOT_FOUND')}</p></section>`;
    const project=batch.projectId?projects.get(batch.projectId):undefined;
    const pills=outcomePills(batch,ui);
    return `<section class="kanban__verification-overview">${back}
        <div class="kanban__verification-batch-meta">
            ${project?`<h3>${escapeHTML(project)}</h3>`:''}
            <code class="kanban__verification-version">${escapeHTML(batch.version)}</code>
            <time>${escapeHTML(formatDateTime(new Date(batch.createdAt)))}</time>
        </div>
        ${pills?`<div class="kanban__verification-pills">${pills}</div>`:''}
        ${batch.code?`<p class="kanban__verification-reason">${batchVerificationReason(ui,batch.code)}</p>`:''}
    </section>`;
}

function renderReportGroups(ui:KanbanPresentation,batch:Batch,allowed:ReadonlySet<string>,label:LabelFn,state:LabelFn,sessionUrl?:(id:string)=>string):string {
    const attention=batch.items.filter(row=>!row.waiver&&(row.outcome??'verifying')!=='passed')
        .sort((left,right)=>(REPORT_ORDER[left.outcome??'verifying']??9)-(REPORT_ORDER[right.outcome??'verifying']??9));
    const waived=batch.items.filter(row=>!!row.waiver);
    const passed=batch.items.filter(row=>!row.waiver&&row.outcome==='passed');
    const sections:string[]=[];
    if(attention.length){
        sections.push(`<section class="kanban__verification-section"><h3>${label('needsAttention')}<span class="kanban__verification-count">${attention.length}</span></h3>
            <div class="kanban__verification-list">${attention.map(row=>renderReportItem(ui,batch.id,row,allowed,label,state,true,sessionUrl)).join('')}</div></section>`);
    }
    if(waived.length){
        sections.push(`<section class="kanban__verification-section"><h3>${state('waived')}<span class="kanban__verification-count">${waived.length}</span></h3>
            <div class="kanban__verification-list">${waived.map(row=>renderReportItem(ui,batch.id,row,allowed,label,state,false,sessionUrl)).join('')}</div></section>`);
    }
    if(passed.length){
        const open=attention.length===0&&waived.length===0?' open':'';
        sections.push(`<details class="kanban__verification-group"${open}><summary><span>${state('passed')}</span><span class="kanban__verification-count">${passed.length}</span></summary>
            <div class="kanban__verification-list">${passed.map(row=>renderReportItem(ui,batch.id,row,allowed,label,state,false,sessionUrl)).join('')}</div></details>`);
    }
    return sections.join('');
}

function renderReportItem(ui:KanbanPresentation,batchId:string,row:KanbanVerificationBatchItem,
    allowed:ReadonlySet<string>,label:LabelFn,state:LabelFn,expanded:boolean,sessionUrl?:(id:string)=>string):string {
    const outcome=row.outcome??'verifying';
    const cardState=row.waiver?'waived':outcome;
    const canWaiveItem=!row.waiver&&allowed.has(batchId+'/'+row.id);
    const title=row.taskBoardId&&row.itemId
        ?`<a class="kanban__verification-title" href="${escapeAttr(taskUrl(ui,row.taskBoardId,row.itemId))}" data-action="batch-verification-task" data-batch-task="${escapeAttr(row.itemId)}" data-batch-board="${escapeAttr(row.taskBoardId)}">${escapeHTML(row.title)}</a>`
        :`<strong class="kanban__verification-title">${escapeHTML(row.title)}</strong>`;
    const cases=row.cases?.length?row.cases:parseEvidence(row.evidence).cases;
    const labelForOutcome=environmentState(ui,row.code,cases,state(outcome));
    const badges=row.waiver?`${statusBadge('waived',state('waived'))}${statusBadge(outcome,labelForOutcome)}`:statusBadge(outcome,labelForOutcome);
    const actions=renderReportItemActions(ui,batchId,row,canWaiveItem,label,sessionUrl);
    return `<article class="kanban__verification-card" data-verification-result="${escapeAttr(outcome)}" data-verification-state="${escapeAttr(cardState)}">
        <div class="kanban__verification-card-head">${title}<div class="kanban__verification-pills">${badges}</div></div>
        ${row.code?`<p class="kanban__verification-reason">${entryReason(ui,row.code,cases)}</p>`:''}
        ${row.waiver?renderWaiver(ui,row.waiver):''}
        ${row.cases?.length||row.evidence?renderEvidenceDetails(ui,row,expanded,canWaiveItem):''}
        ${actions?`<div class="kanban__verification-card-actions">${actions}</div>`:''}
    </article>`;
}

function renderReportItemActions(ui:KanbanPresentation,batchId:string,row:KanbanVerificationBatchItem,
    canWaiveItem:boolean,label:LabelFn,sessionUrl?:(id:string)=>string):string {
    const parts:string[]=[];
    if(row.taskBoardId&&row.itemId){
        parts.push(`<a class="kanban__verification-action-link" href="${escapeAttr(taskUrl(ui,row.taskBoardId,row.itemId))}" data-action="batch-verification-task" data-batch-task="${escapeAttr(row.itemId)}" data-batch-board="${escapeAttr(row.taskBoardId)}">${label('openTask')}</a>`);
        if(row.sessionResource&&sessionUrl){
            parts.push(`<a class="kanban__verification-action-link" href="${escapeAttr(sessionUrl(row.sessionResource))}">${escapeHTML(ui.text('enterSession'))}</a>`);
        }else{
            parts.push(`<button type="button" data-action="open-decision-task-session" data-participation-kind="management" data-progress-board="${escapeAttr(row.taskBoardId)}" data-progress-item="${escapeAttr(row.itemId)}">${escapeHTML(ui.text('decisionTable.participate.management'))}</button>`);
        }
    }
    if(canWaiveItem)parts.push(waiverButton(label,batchId,row.id));
    return parts.join('');
}

function renderEvidenceDetails(ui:KanbanPresentation,row:{cases?:KanbanVerificationCaseResult[];evidence?:string},expanded:boolean,canWaiveItem:boolean):string {
    const parsed=parseEvidence(row.evidence);
    const cases=row.cases?.length?row.cases:parsed.cases;
    const content=renderStructuredEvidence(ui,cases,parsed.notes,parsed.fingerprint,canWaiveItem);
    if(expanded)return `<div class="kanban__verification-evidence-body">${content}</div>`;
    return `<details class="kanban__verification-evidence-details"><summary>${escapeHTML(ui.text('batchVerification.evidence'))}</summary><div class="kanban__verification-evidence-body">${content}</div></details>`;
}

function parseEvidence(evidence:string|undefined):{cases:KanbanVerificationCaseResult[];notes:string[];fingerprint:string} {
    if(!evidence)return {cases:[],notes:[],fingerprint:''};
    const cases:KanbanVerificationCaseResult[]=[],notes:string[]=[];
    let fingerprint='';
    for(const raw of evidence.split(/\r?\n/)){
        const line=raw.trim();
        if(!line)continue;
        if(CHECK_LINE.test(line)){fingerprint=line;continue;}
        const match=CASE_LINE.exec(line);
        if(match){
            const [,id,outcome,detail]=match;
            cases.push({id,outcome:outcome as KanbanVerificationCaseResult['outcome'],...(detail?{evidence:detail}:{})});
            continue;
        }
        notes.push(raw);
    }
    return {cases,notes,fingerprint};
}

function renderStructuredEvidence(ui:KanbanPresentation,cases:KanbanVerificationCaseResult[],notes:string[],fingerprint:string,canWaiveItem:boolean):string {
    const parts:string[]=[];
    if(cases.length){
        const unresolved=cases.filter(row=>row.outcome!=='passed'&&!row.waiver);
        const waived=cases.filter(row=>!!row.waiver);
        const passed=cases.filter(row=>row.outcome==='passed'&&!row.waiver);
        parts.push(renderCaseSummary(ui,cases.length,unresolved.length,passed.length,waived.length));
        if(unresolved.length||waived.length){
            parts.push(`<div class="kanban__verification-case-group"><p class="kanban__verification-subhead">${escapeHTML(ui.text('batchVerification.casesFailed'))}</p>
                <ul class="kanban__verification-cases">${[...unresolved,...waived].map(row=>renderCaseRow(ui,row,canWaiveItem)).join('')}</ul></div>`);
        }
        if(passed.length){
            const list=`<ul class="kanban__verification-cases">${passed.map(row=>renderCaseRow(ui,row,false)).join('')}</ul>`;
            const names=passed.map(row=>row.id).join(', ');
            parts.push(unresolved.length||waived.length
                ?`<details class="kanban__verification-passed-cases"><summary>${escapeHTML(ui.text('batchVerification.casesPassed',{count:passed.length}))}<span>${escapeHTML(names)}</span></summary>${list}</details>`
                :list);
        }
    }
    if(notes.length)parts.push(`<p class="kanban__verification-evidence">${escapeHTML(notes.join('\n'))}</p>`);
    if(fingerprint){
        parts.push(`<details class="kanban__verification-tech"><summary>${escapeHTML(ui.text('batchVerification.techDetails'))}</summary>
            <div class="kanban__verification-fingerprint"><span>${escapeHTML(ui.text('batchVerification.checkFingerprint'))}</span><code>${escapeHTML(fingerprint)}</code></div></details>`);
    }
    return parts.join('');
}

function renderCaseSummary(ui:KanbanPresentation,total:number,unresolved:number,passed:number,waived:number):string {
    const items=[escapeHTML(ui.text('batchVerification.caseSummary',{total}))];
    if(unresolved)items.push(`${escapeHTML(ui.text('batchVerification.needsAttention'))} ${unresolved}`);
    if(waived)items.push(`${escapeHTML(ui.text('batchVerification.state.waived'))} ${waived}`);
    if(passed)items.push(`${escapeHTML(ui.text('batchVerification.state.passed'))} ${passed}`);
    return `<div class="kanban__verification-case-summary">${items.join(' · ')}</div>`;
}

function renderCaseRow(ui:KanbanPresentation,row:KanbanVerificationCaseResult,canWaiveItem:boolean):string {
    const envIssue=isEnvironmentIssue(row);
    const badgeKey=row.waiver?'waived':envIssue?'environment':row.outcome;
    const badgeText=row.waiver?ui.text('batchVerification.state.waived'):ui.text('batchVerification.caseOutcome.'+badgeKey);
    const selectable=canWaiveItem&&!row.waiver&&row.outcome!=='passed'&&row.kind!=='baseline';
    const advice=row.outcome!=='passed'&&!row.waiver?caseAdvice(ui,row,envIssue):'';
    return `<li class="kanban__verification-case" data-case-outcome="${escapeAttr(row.waiver?'waived':row.outcome)}">
        <div class="kanban__verification-case-head">
            ${selectable?`<input type="checkbox" class="kanban__verification-case-check" data-waive-case="${escapeAttr(row.id)}" aria-label="${escapeAttr(row.id)}">`:`<span class="kanban__verification-case-dot" aria-hidden="true"></span>`}
            <code>${escapeHTML(row.id)}</code>
            <span class="kanban__verification-case-badge" data-case-badge="${escapeAttr(badgeKey)}">${escapeHTML(badgeText)}</span>
        </div>
        ${row.evidence?`<p class="kanban__verification-case-detail">${escapeHTML(row.evidence)}</p>`:''}
        ${advice?`<p class="kanban__verification-case-advice">${escapeHTML(advice)}</p>`:''}
        ${row.waiver?`<p class="kanban__verification-case-waived">${escapeHTML(ui.text('batchVerification.waivedBy',{actor:row.waiver.actor.id}))} · ${escapeHTML(row.waiver.reason)}</p>`:''}
    </li>`;
}

function isEnvironmentIssue(row:KanbanVerificationCaseResult):boolean {
    return row.code?.startsWith('VERIFICATION_TEST_')===true||row.outcome==='manual'&&ENV_ERROR_HINT.test(row.evidence??'');
}

function caseAdvice(ui:KanbanPresentation,row:KanbanVerificationCaseResult,envIssue:boolean):string {
    const key=row.kind==='baseline'?'baseline':envIssue?environmentAdvice[row.code??'']??'environment':row.outcome;
    return ui.text('batchVerification.caseAdvice.'+key);
}

const environmentAdvice:Readonly<Record<string,string>>={
    VERIFICATION_TEST_TIMED_OUT:'environmentTimeout',
    VERIFICATION_TEST_BATCH_BUDGET:'environmentBatchBudget',
    VERIFICATION_TEST_SOURCE_MISSING:'environmentSource',
    VERIFICATION_TEST_RUNNER_UNAVAILABLE:'environmentRunner',
    VERIFICATION_TEST_OPTIONS_UNSUPPORTED:'environmentOptions',
    VERIFICATION_TEST_ACCESS_DENIED:'environmentAccess',
    VERIFICATION_TEST_START_FAILED:'environmentStart',
    VERIFICATION_TEST_SUITE_FAILED:'environmentSuite',
    VERIFICATION_TEST_REPORT_MISSING:'environmentReport',
    VERIFICATION_TEST_REPORT_INVALID:'environmentReport',
};

function environmentBlocked(code:string|undefined,cases:KanbanVerificationCaseResult[]):boolean {
    const open=cases.filter(row=>row.outcome!=='passed'&&!row.waiver);
    return code==='BATCH_VERIFICATION_TEST_ENVIRONMENT'
        ||code==='BATCH_VERIFICATION_MANUAL_CASES'&&open.length>0&&open.every(isEnvironmentIssue);
}

function environmentState(ui:KanbanPresentation,code:string|undefined,cases:KanbanVerificationCaseResult[],fallback:string):string {
    return environmentBlocked(code,cases)?escapeHTML(ui.text('batchVerification.caseOutcome.environment')):fallback;
}

function entryReason(ui:KanbanPresentation,code:string,cases:KanbanVerificationCaseResult[]):string {
    return batchVerificationReason(ui,environmentBlocked(code,cases)?'BATCH_VERIFICATION_TEST_ENVIRONMENT':code);
}

function outcomePills(batch:Batch,ui:KanbanPresentation):string {
    const counts=new Map<string,number>();
    for(const item of batch.items){
        const key=item.outcome??'verifying';
        counts.set(key,(counts.get(key)??0)+1);
        if(item.waiver)counts.set('waived',(counts.get('waived')??0)+1);
    }
    return SUMMARY_KEYS.filter(key=>counts.has(key))
        .map(key=>statusBadge(key,`${escapeHTML(ui.text('batchVerification.state.'+key))} ${counts.get(key)}`)).join('');
}

function statusBadge(stateKey:string,text:string):string {
    return `<span class="kanban__verification-badge" data-verification-state="${escapeAttr(stateKey)}">${text}</span>`;
}

function taskUrl(ui:KanbanPresentation,boardId:string,itemId:string):string {
    return ui.referenceUrl?.('/board/'+encodeURIComponent(boardId)+'/'+encodeURIComponent(itemId))??'#';
}

function batchVerificationReason(ui:KanbanPresentation,code:string):string {
    const label=ui.text('errors.'+code);
    return escapeHTML(label==='kanban.errors.'+code||label==='errors.'+code?code:label);
}

function waiverButton(label:LabelFn,batchId:string,entryId:string):string{
    return `<button type="button" data-action="batch-verification-waive" data-verification-batch="${escapeAttr(batchId)}" data-verification-entry="${escapeAttr(entryId)}">${label('waive')}</button>`;
}

function renderWaiver(ui:KanbanPresentation,waiver:NonNullable<KanbanBatchVerificationPage['entries'][number]['waiver']>):string{
    return `<div class="kanban__verification-waiver" data-verification-waiver><strong>${escapeHTML(ui.text('batchVerification.state.waived'))}</strong>
        <span>${escapeHTML(ui.text('batchVerification.waivedBy',{actor:waiver.actor.id}))} · ${escapeHTML(formatDateTime(new Date(waiver.at)))}</span>
        <p>${escapeHTML(waiver.reason)}</p></div>`;
}

export function requestVerificationWaiverReason(ui:KanbanPresentation,previous='',cases:readonly string[]=[]):Promise<string|undefined>{
    const text=(key:string)=>ui.text('batchVerification.'+key);
    const list=cases.length?`<div class="kanban__verification-modal-cases"><p>${escapeHTML(text('waiveModalCases'))}</p><ul>${cases.map(id=>`<li><code>${escapeHTML(id)}</code></li>`).join('')}</ul></div>`:'';
    return new Promise(resolve=>{
        const body=`${list}<p>${escapeHTML(text('waiverHelp'))}</p><label>${escapeHTML(text('waiverReason'))}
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
