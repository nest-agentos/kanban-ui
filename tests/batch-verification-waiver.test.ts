// @vitest-environment jsdom
import {expect,it} from 'vitest';
import type {KanbanBatchVerificationPage} from '@nestos/kanban/contracts';
import {batchVerificationView} from '../src/batch-verification';
import {verificationStatus} from '../src/verification-status';

it('renders a waiver confirmation entry only for the current unresolved check and retains its original result after waiver',()=>{
    const ui={text:(key:string)=>key,icons:{}} as never;
    const entry={id:'entry',boardId:'board',taskBoardId:'board',itemId:'task',projectId:'repo',title:'Case',
        batchId:'new',state:'manual',code:'BATCH_VERIFICATION_SANDBOX_UNAVAILABLE'} as KanbanBatchVerificationPage['entries'][number];
    const item={id:entry.id,title:entry.title,outcome:'manual' as const,code:entry.code,evidence:'tmux missing <button>'};
    const passed={id:'passed',title:'Build',outcome:'passed' as const,evidence:'Build passed'};
    const batches=['new','old'].map(id=>({id,version:'release-1',serviceId:'service',sourceCommit:'abc',createdAt:1,completedAt:2,items:[passed,item]}));
    const page:KanbanBatchVerificationPage={entries:[entry],batches,automaticRepair:false};
    const root=document.createElement('div');
    root.innerHTML=batchVerificationView(ui,page,'board',false,false,undefined,undefined,undefined,true);
    const pending=root.querySelector('[data-batch-task=task]')!.closest('article')!;
    expect(pending.querySelector('[data-verification-path="/board/board/@verification/new"]')?.textContent).toBe('batchVerification.viewReport');
    expect(root.querySelector('[data-action=batch-verification-waive]')).toBeNull();
    root.innerHTML=batchVerificationView(ui,page,'board',false,false,undefined,undefined,'old',true);
    expect(root.querySelector('[data-action=batch-verification-waive]')).toBeNull();
    root.innerHTML=batchVerificationView(ui,page,'board',false,false,undefined,undefined,'new',false);
    expect(root.querySelector('[data-action=batch-verification-waive]')).toBeNull();
    root.innerHTML=batchVerificationView(ui,page,'board',false,false,undefined,undefined,'new',true);
    expect(root.querySelector('[data-verification-result=passed]')?.textContent).toContain('Build passed');
    const manual=root.querySelector('[data-verification-result=manual]')!;
    expect(manual.textContent).toContain(item.code);
    expect(manual.textContent).toContain(item.evidence);
    expect(root.querySelectorAll('button')).toHaveLength(2);
    expect(manual.querySelector('[data-action=batch-verification-waive][data-verification-batch=new]')).not.toBeNull();
    const waiver={operationId:'waive',entryId:'entry',batchId:'new',at:3,reason:'No test interface <button>',actor:{kind:'human' as const,id:'owner'}};
    page.entries=[];page.batches[0].items=[passed,{...item,waiver}];
    root.innerHTML=batchVerificationView(ui,page,'board',false,false,undefined,undefined,'new',true);
    expect(root.querySelector('[data-verification-waiver]')?.textContent).toContain(waiver.reason);
    expect(root.querySelector('[data-verification-waiver] button')).toBeNull();
    expect(root.textContent).toContain('BATCH_VERIFICATION_SANDBOX_UNAVAILABLE');
    expect(root.querySelector('[data-action=batch-verification-waive]')).toBeNull();
    root.innerHTML=verificationStatus(ui,[{...entry,state:'waived',waiver}]);
    expect(root.querySelector('[data-decision-verification=waived]')?.textContent).toContain(waiver.reason);
});

it('prioritizes unresolved report items, folds passed checks, parses case evidence, and links coordination tasks and sessions',()=>{
    const ui={text:(key:string)=>key,icons:{}} as never;
    const failed={id:'failed',title:'Fix mobile header',outcome:'failed' as const,code:'BATCH_VERIFICATION_FAILED',
        taskBoardId:'board',itemId:'task-1',
        evidence:'check=527d963f3b8f6b99af90d434bee032646d042ee5721ad6c21e70c762fc824e46\nrelease.source [passed]: Clean checkout\nkanban.header [failed]: 1 failed'};
    const passed={id:'passed',title:'Build check',outcome:'passed' as const,evidence:'release.source [passed]: Clean checkout'};
    const page:KanbanBatchVerificationPage={
        entries:[],automaticRepair:true,
        batches:[{id:'b1',version:'release-2',serviceId:'web',sourceCommit:'abc',createdAt:10,completedAt:20,items:[passed,failed]}],
    };
    const root=document.createElement('div');
    root.innerHTML=batchVerificationView(ui,page,'board',true,true,id=>'#/session/'+id,undefined,undefined,false);
    expect(root.querySelector('[data-action=batch-verification-policy]')?.textContent).toBe('batchVerification.autoRepairOn');
    expect(root.querySelector('[data-action=batch-verification-run]')?.classList.contains('kanban__primary')).toBe(true);

    root.innerHTML=batchVerificationView(ui,page,'board',true,true,id=>'#/session/'+id,undefined,'b1',false);
    const cards=[...root.querySelectorAll('[data-verification-result]')];
    expect(cards.map(card=>card.getAttribute('data-verification-result'))).toEqual(['failed','passed']);
    expect(root.querySelector<HTMLDetailsElement>('.kanban__verification-group')?.open).toBe(false);
    const failedCard=cards[0]!;
    expect(failedCard.querySelector('[data-case-outcome=failed]')?.textContent).toContain('kanban.header');
    expect(failedCard.querySelector('.kanban__verification-fingerprint')?.textContent).toContain('check=527d963f');
    expect(failedCard.querySelector('[data-action=batch-verification-task][data-batch-task="task-1"]')).not.toBeNull();
    expect(failedCard.querySelector('[data-action=open-decision-task-session][data-progress-item="task-1"]')).not.toBeNull();

    const allPassed:KanbanBatchVerificationPage={...page,batches:[{...page.batches[0],items:[passed]}]};
    root.innerHTML=batchVerificationView(ui,allPassed,'board',false,false,undefined,undefined,'b1',false);
    expect(root.querySelector<HTMLDetailsElement>('.kanban__verification-group')?.open).toBe(true);
});

it('separates unresolved and passed cases with environment labels, advice, folded tech details, and per-case checkboxes',()=>{
    const ui={text:(key:string)=>key,icons:{}} as never;
    const entry={id:'e1',boardId:'board',taskBoardId:'board',itemId:'task-1',projectId:'repo',title:'Dream gitlog',
        batchId:'b1',state:'manual',code:'BATCH_VERIFICATION_MANUAL_CASES'} as KanbanBatchVerificationPage['entries'][number];
    const item={
        id:'e1',title:'Dream gitlog',outcome:'manual' as const,code:'BATCH_VERIFICATION_MANUAL_CASES',
        taskBoardId:'board',itemId:'task-1',
        evidence:'check=719e06e8a51df49a84f819f9f0713b4b3ebd5eabb1c3d5a2e6510bf642108d98',
        cases:[
            {id:'release.source',kind:'baseline' as const,outcome:'passed' as const,evidence:'Clean checkout'},
            {id:'dream.gitlog',kind:'check' as const,outcome:'manual' as const,code:'VERIFICATION_TEST_ENVIRONMENT',evidence:'ui/app-shell (project-navigation-reads): timed out after 75s'},
            {id:'baseline.broken',kind:'baseline' as const,outcome:'failed' as const,evidence:'version mismatch'},
        ],
    };
    const page:KanbanBatchVerificationPage={entries:[entry],automaticRepair:false,
        batches:[{id:'b1',version:'release-3',serviceId:'web',sourceCommit:'abc',createdAt:10,completedAt:20,items:[item]}]};
    const root=document.createElement('div');
    root.innerHTML=batchVerificationView(ui,page,'board',false,false,undefined,undefined,'b1',true);
    expect(root.querySelector('[data-case-badge=environment]')).not.toBeNull();
    expect(root.querySelector('.kanban__verification-case-advice')?.textContent).toContain('batchVerification.caseAdvice.environment');
    expect(root.querySelector<HTMLDetailsElement>('.kanban__verification-passed-cases')?.open).toBe(false);
    expect(root.querySelector<HTMLDetailsElement>('.kanban__verification-tech')?.open).toBe(false);
    expect(root.querySelector('input[data-waive-case="dream.gitlog"]')).not.toBeNull();
    expect(root.querySelector('input[data-waive-case="baseline.broken"]')).toBeNull();
    expect(root.querySelector('input[data-waive-case="release.source"]')).toBeNull();

    root.innerHTML=batchVerificationView(ui,{...page,timeoutSeconds:300},'board',true,true,undefined,undefined,undefined,false);
    const select=root.querySelector<HTMLSelectElement>('select[data-verification-timeout]');
    expect(select?.value).toBe('300');
});

it('tells the operator how to recover from a test runner startup error',()=>{
    const ui={text:(key:string)=>key,icons:{}} as never;
    const item={id:'e1',title:'Dictation',outcome:'retry' as const,code:'BATCH_VERIFICATION_TEST_ENVIRONMENT',
        cases:[{id:'chat.dictation',kind:'check' as const,outcome:'retry' as const,code:'VERIFICATION_TEST_OPTIONS_UNSUPPORTED'}]};
    const page:KanbanBatchVerificationPage={entries:[],automaticRepair:false,
        batches:[{id:'b1',version:'v1',serviceId:'web',sourceCommit:'abc',createdAt:10,completedAt:20,items:[item]}]};
    const root=document.createElement('div');
    root.innerHTML=batchVerificationView(ui,page,'board',false,false,undefined,undefined,'b1');
    expect(root.querySelector('.kanban__verification-reason')?.textContent).toContain('BATCH_VERIFICATION_TEST_ENVIRONMENT');
    expect(root.querySelector('.kanban__verification-case-advice')?.textContent).toBe('batchVerification.caseAdvice.environmentOptions');
});

it('offers the newest batch on a historical report and refreshes the selected report independently',()=>{
    const ui={text:(key:string)=>key,icons:{}} as never;
    const history=[['old',1],['newest',3],['middle',2]] as const;
    const page:KanbanBatchVerificationPage={entries:[],automaticRepair:false,batches:history.map(([id,createdAt])=>({
        id,createdAt,version:id,serviceId:'web',sourceCommit:'abc',items:[],
    }))};
    const root=document.createElement('div');
    root.innerHTML=batchVerificationView(ui,page,'board',false,false,undefined,undefined,'old');
    const latest=root.querySelector('[data-titlebar-action][data-action=batch-verification-open]');
    expect(latest?.textContent).toBe('batchVerification.latestReport');
    expect(latest?.getAttribute('data-verification-path')).toBe('/board/board/@verification/newest');
    expect(root.querySelector('[data-action=batch-verification-refresh]')?.textContent).toBe('batchVerification.refreshReport');
    expect(root.querySelector('.kanban__verification-version')?.textContent).toBe('old');

    root.innerHTML=batchVerificationView(ui,page,'board',false,false,undefined,undefined,'newest');
    expect(root.querySelector('[data-titlebar-action][data-action=batch-verification-open]')).toBeNull();
});
