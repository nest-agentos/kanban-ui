// @vitest-environment jsdom
import {expect,it} from 'vitest';
import type {KanbanBatchVerificationPage} from '@nestos/kanban/contracts';
import {batchVerificationView} from '../src/batch-verification';
import {verificationStatus} from '../src/verification-status';

it('renders a waiver confirmation entry only for the current unresolved check and retains its original result after waiver',()=>{
    const ui={text:(key:string)=>key,icons:{}} as never;
    const entry={id:'entry',boardId:'board',taskBoardId:'board',itemId:'task',projectId:'repo',title:'Case',
        batchId:'new',state:'manual',code:'BATCH_VERIFICATION_SANDBOX_UNAVAILABLE'} as KanbanBatchVerificationPage['entries'][number];
    const item={id:entry.id,title:entry.title,outcome:'manual' as const,code:entry.code};
    const batches=['new','old'].map(id=>({id,version:'release-1',serviceId:'service',sourceCommit:'abc',createdAt:1,completedAt:2,items:[item]}));
    const page:KanbanBatchVerificationPage={entries:[entry],batches,automaticRepair:false};
    const root=document.createElement('div');
    root.innerHTML=batchVerificationView(ui,page,false,false,undefined,undefined,'new',true);
    expect(root.querySelectorAll('[data-action=batch-verification-waive][data-verification-batch=new]')).toHaveLength(2);
    expect(root.querySelector('[data-verification-batch=old]')).toBeNull();
    const waiver={operationId:'waive',entryId:'entry',batchId:'new',at:3,reason:'No test interface <button>',actor:{kind:'human' as const,id:'owner'}};
    page.entries=[];page.batches[0].items=[{...item,waiver}];
    root.innerHTML=batchVerificationView(ui,page,false,false,undefined,undefined,'new',true);
    expect(root.querySelector('[data-verification-waiver]')?.textContent).toContain(waiver.reason);
    expect(root.querySelector('[data-verification-waiver] button')).toBeNull();
    expect(root.textContent).toContain('BATCH_VERIFICATION_SANDBOX_UNAVAILABLE');
    expect(root.querySelector('[data-action=batch-verification-waive]')).toBeNull();
    root.innerHTML=verificationStatus(ui,[{...entry,state:'waived',waiver}]);
    expect(root.querySelector('[data-decision-verification=waived]')?.textContent).toContain(waiver.reason);
});
