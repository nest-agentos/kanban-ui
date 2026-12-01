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
