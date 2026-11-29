// @vitest-environment jsdom
import {afterEach,expect,it,vi} from 'vitest';
import {createVFS,MemoryBackend} from '@nestos/vfs-core';
import {createKanbanRuntime} from '@nestos/kanban/runtime';
import {KanbanWorkbench} from '../src';
import type {KanbanCommand} from '@nestos/kanban/contracts';
const closes:Array<()=>Promise<void>>=[];
afterEach(async()=>{for(const close of closes.splice(0).reverse())await close();document.body.replaceChildren();});
async function fixture(){
    const {manager}=await createVFS({rootBackend:new MemoryBackend()});closes.push(()=>manager.dispose());
    const service=await createKanbanRuntime({fs:await manager.openFileSystem('/'),actor:{kind:'human',id:'owner'},authorize:async()=>{}});closes.push(()=>service.dispose());
    await service.create({id:'b',title:'Board',scope:{kind:'system'},members:[{kind:'human',id:'owner',roles:['reviewer','coordinator','worker'],responsibility:'Manage'}]});
    let serial=0;const command=async(command:KanbanCommand)=>service.execute('b',{operationId:'op-'+ ++serial,expectedRevision:(await service.read('b')).revision,command});
    for(const id of ['closed-a','closed-b','running']){
        await command({type:'append-record',record:{id,kind:'decision',title:'Title '+id,content:'Scope',rationale:'Done',itemIds:[],sources:[]}});
        await command({type:'review-record',recordId:id,accept:id==='running'});
    }
    await command({type:'create-item',item:{id:'running-task',title:'Work',responsibility:'Execute',acceptance:'Verify'}});
    await command({type:'link-record',recordId:'running',itemId:'running-task'});
    const archive=vi.spyOn(service,'archiveRecords'),root=document.createElement('main');document.body.append(root);
    const view=new KanbanWorkbench({editor:root,service,initialResource:'/board/b/@decision',selected:vi.fn(),openSession:vi.fn(),presentation:{text:(key,values)=>key==='decisionArchive.selected'?'Archive '+values!.count:key,icons:{more:'',close:'',refreshView:''}}});
    closes.push(()=>view.dispose());await view.start();return {root,view,service,archive,command};
}
function choose(root:HTMLElement,selector:string){const input=root.querySelector<HTMLInputElement>(selector)!;input.checked=true;input.dispatchEvent(new Event('change',{bubbles:true}));}
async function idle(root:HTMLElement){await vi.waitFor(()=>expect(root.hasAttribute('aria-busy')).toBe(false));}
it('selects only settled records and submits a single batch while preserving archived detail access',async()=>{
    const f=await fixture();expect(f.root.querySelector<HTMLInputElement>('[data-decision-select=running]')!.disabled).toBe(true);
    const toolbar=f.root.querySelector('.kanban__decision-filters')!;
    const archiveAction=toolbar.querySelector<HTMLButtonElement>('[data-action=archive-selected-decisions]')!;
    expect(archiveAction.textContent).toBe('');
    expect(archiveAction.parentElement?.title).toBe('Archive 0');
    expect(archiveAction.getAttribute('aria-label')).toBe('Archive 0');
    choose(f.root,'[data-decision-select-all]');expect(f.archive).not.toHaveBeenCalled();
    expect(f.root.querySelectorAll('[data-decision-select]:checked')).toHaveLength(2);
    f.root.querySelector<HTMLButtonElement>('[data-action=archive-selected-decisions]')!.click();await idle(f.root);
    expect(f.archive).toHaveBeenCalledOnce();expect(f.archive.mock.calls[0][1].records.map(row=>row.recordId).sort()).toEqual(['closed-a','closed-b']);
    expect(f.root.querySelectorAll('[data-record]')).toHaveLength(1);expect(f.root.querySelector('[data-record=running]')).not.toBeNull();
    expect(f.root.querySelector('[data-decision-archive-results]')?.textContent).toContain('Title closed-a');
    const apply=f.root.querySelector<HTMLButtonElement>('[data-action=decision-filter-states]')!;
    apply.closest('details')!.querySelector<HTMLInputElement>('input[value=include-archived]')!.checked=true;
    apply.click();await idle(f.root);
    expect(f.root.querySelectorAll('[data-record]')).toHaveLength(3);expect(f.root.querySelector('[data-record=running]')).not.toBeNull();expect(f.root.querySelector('[data-decision-select=closed-a]')).toBeNull();
    f.root.querySelector<HTMLButtonElement>('[data-record=closed-a]')!.click();await idle(f.root);
    expect(f.root.querySelector('[data-panel]')?.textContent).toContain('Title closed-a');
});
it('reports a stale selection without cancelling or silently archiving a changed record',async()=>{
    const f=await fixture();choose(f.root,'[data-decision-select=closed-a]');
    await f.command({type:'create-item',item:{id:'task',title:'Task',responsibility:'Work',acceptance:'Done'}});
    await f.command({type:'link-record',recordId:'closed-a',itemId:'task'});
    f.root.querySelector<HTMLButtonElement>('[data-action=archive-selected-decisions]')!.click();await idle(f.root);
    expect((await f.service.record('b','closed-a')).archivedAt).toBeUndefined();
    expect(f.root.querySelector('[data-decision-archive-results]')?.textContent).toContain('errors.REVISION_CONFLICT');
});
it('reconciles unknown batch results using the same frozen request and operation identity',async()=>{
    const f=await fixture();f.archive.mockResolvedValueOnce({operationId:'receipt',items:[{recordId:'closed-a',outcome:'unknown',code:'EIO'}]});
    choose(f.root,'[data-decision-select=closed-a]');f.root.querySelector<HTMLButtonElement>('[data-action=archive-selected-decisions]')!.click();await idle(f.root);
    expect(f.root.querySelector('[data-decision-archive-results]')?.textContent).toContain('result.unknown');
    f.root.querySelector<HTMLButtonElement>('[data-action=archive-selected-decisions]')!.click();await idle(f.root);
    expect(f.archive.mock.calls[0]).toEqual(f.archive.mock.calls[1]);expect((await f.service.record('b','closed-a')).archivedAt).toBeTypeOf('number');
});

it('selects and removes conversation drafts after one confirmation while retaining formal decisions and Sessions',async()=>{
 const f=await fixture();let drafts=[{id:'draft-a',boardId:'b',title:'Draft A',state:'draft' as const,createdAt:1,sessionId:'native-a',resourceId:'/native/a'},{id:'draft-b',boardId:'b',title:'Draft B',state:'clarifying' as const,createdAt:2,sessionId:'native-b',resourceId:'/native/b'}];
 const control=vi.fn(async(_board:string,request:any)=>{drafts=drafts.filter(row=>row.id!==request.conversationId);});
 Object.assign(f.service,{decisionSnapshot:undefined,recordConversations:async()=>drafts,removeRecordConversations:vi.fn(async(board:string,request:any)=>{for(const row of request.requests)await control(board,row);return {items:request.requests.map((row:any)=>({conversationId:row.conversationId,outcome:'removed'}))};})});await f.view.openResource('/board/b/@decision');
 choose(f.root,'[data-decision-select-all]');expect(f.root.querySelectorAll('[data-decision-draft-select]:checked')).toHaveLength(2);
 f.root.querySelector<HTMLButtonElement>('[data-action=remove-selected-decision-drafts]')!.click();
 await vi.waitFor(()=>expect(document.querySelector('.settings-modal-overlay.show .settings-modal-confirm')).not.toBeNull());
 expect(control).not.toHaveBeenCalled();expect(document.querySelector('.settings-modal-overlay.show [role=dialog]')?.textContent).toContain('decisionDraft.removeHelp');
 document.querySelector<HTMLButtonElement>('.settings-modal-overlay.show .settings-modal-cancel')!.click();await idle(f.root);expect(control).not.toHaveBeenCalled();
 f.root.querySelector<HTMLButtonElement>('[data-action=remove-selected-decision-drafts]')!.click();
 await vi.waitFor(()=>expect(document.querySelector('.settings-modal-overlay.show .settings-modal-confirm')).not.toBeNull());document.querySelector<HTMLButtonElement>('.settings-modal-overlay.show .settings-modal-confirm')!.click();await idle(f.root);
 expect(f.service.removeRecordConversations).toHaveBeenCalledOnce();expect(control).toHaveBeenCalledTimes(2);expect(control.mock.calls.map(call=>call[1].conversationId).sort()).toEqual(['draft-a','draft-b']);
 for(const [,request] of control.mock.calls)expect(request).toMatchObject({action:'remove-draft',confirmed:true,operationId:expect.any(String),fingerprint:expect.stringMatching(/^[a-f0-9]{64}$/)});
 expect(f.archive).not.toHaveBeenCalled();expect(f.root.querySelectorAll('[data-decision-draft-select]')).toHaveLength(0);
 expect(f.root.querySelectorAll('[data-record]')).toHaveLength(3);expect(f.root.querySelector('[data-decision-draft-results]')?.textContent).toContain('Draft A');
});
it('keeps an unknown draft removal frozen for explicit retry and exposes each failure',async()=>{
 const f=await fixture(),draft={id:'draft',boardId:'b',title:'Draft',state:'draft',createdAt:1,sessionId:'native',resourceId:'/native/original'};
 const control=vi.fn().mockRejectedValueOnce(Object.assign(Error('PRIVATE_BODY'),{code:'HTTP_CONNECTION_LOST',outcome:'unknown'})).mockResolvedValue({items:[{conversationId:'draft',outcome:'removed'}]});
 Object.assign(f.service,{decisionSnapshot:undefined,recordConversations:async()=>[draft],removeRecordConversations:control});await f.view.openResource('/board/b/@decision');
 choose(f.root,'[data-decision-draft-select=draft]');
 for(let attempt=0;attempt<2;attempt++){
  f.root.querySelector<HTMLButtonElement>('[data-action=remove-selected-decision-drafts]')!.click();await vi.waitFor(()=>expect(document.querySelector('.settings-modal-overlay.show .settings-modal-confirm')).not.toBeNull());
  document.querySelector<HTMLButtonElement>('.settings-modal-overlay.show .settings-modal-confirm')!.click();await idle(f.root);
  if(!attempt){expect(f.root.querySelector('[data-decision-draft-results]')?.textContent).toContain('decisionDraft.result.unknown');expect(f.root.textContent).not.toContain('PRIVATE_BODY');}
 }
 expect(control.mock.calls[0]).toEqual(control.mock.calls[1]);
});

it('allows an unstarted confirmed decision to be selected and archived directly',async()=>{
    const f=await fixture();await f.command({type:'append-record',record:{id:'unstarted',kind:'decision',title:'Unstarted',content:'Scope',rationale:'Verify',itemIds:[],sources:[]}});
    await f.command({type:'review-record',recordId:'unstarted',accept:true});await f.view.openResource('/board/b/@decision');
    expect(f.root.querySelector<HTMLInputElement>('[data-decision-select=unstarted]')!.disabled).toBe(false);
    choose(f.root,'[data-decision-select=unstarted]');f.root.querySelector<HTMLButtonElement>('[data-action=archive-selected-decisions]')!.click();await idle(f.root);
    expect(await f.service.record('b','unstarted')).toMatchObject({status:'confirmed',archivedAt:expect.any(Number)});
    expect(f.archive).toHaveBeenCalledOnce();
});

it('selects and archives a confirmed decision after its task is cancelled',async()=>{
    const f=await fixture();
    await f.command({type:'cancel-item',itemId:'running-task',reason:'No longer needed'});
    await f.view.openResource('/board/b/@decision');
    expect(f.root.querySelector<HTMLInputElement>('[data-decision-select=running]')!.disabled).toBe(false);
    choose(f.root,'[data-decision-select=running]');
    f.root.querySelector<HTMLButtonElement>('[data-action=archive-selected-decisions]')!.click();await idle(f.root);
    expect(await f.service.record('b','running')).toMatchObject({status:'confirmed',archivedAt:expect.any(Number)});
    expect((await f.service.item('b','running-task')).item.status).toBe('cancelled');
    expect(f.root.querySelector('[data-record=running]')).toBeNull();
});
