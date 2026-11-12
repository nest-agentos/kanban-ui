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
    const archive=vi.spyOn(service,'archiveRecords'),root=document.createElement('main');document.body.append(root);
    const view=new KanbanWorkbench({editor:root,service,initialResource:'/board/b/@decision',selected:vi.fn(),openSession:vi.fn(),presentation:{text:(key,values)=>key==='decisionArchive.selected'?'Archive '+values!.count:key,icons:{more:'',close:'',refreshView:''}}});
    closes.push(()=>view.dispose());await view.start();return {root,view,service,archive,command};
}
function choose(root:HTMLElement,selector:string){const input=root.querySelector<HTMLInputElement>(selector)!;input.checked=true;input.dispatchEvent(new Event('change',{bubbles:true}));}
async function idle(root:HTMLElement){await vi.waitFor(()=>expect(root.hasAttribute('aria-busy')).toBe(false));}
it('selects only settled records and submits a single batch while preserving archived detail access',async()=>{
    const f=await fixture();expect(f.root.querySelector<HTMLInputElement>('[data-decision-select=running]')!.disabled).toBe(true);
    choose(f.root,'[data-decision-select-all]');expect(f.archive).not.toHaveBeenCalled();
    expect(f.root.querySelectorAll('[data-decision-select]:checked')).toHaveLength(2);
    f.root.querySelector<HTMLButtonElement>('[data-action=archive-selected-decisions]')!.click();await idle(f.root);
    expect(f.archive).toHaveBeenCalledOnce();expect(f.archive.mock.calls[0][1].records.map(row=>row.recordId).sort()).toEqual(['closed-a','closed-b']);
    expect(f.root.querySelectorAll('[data-record]')).toHaveLength(1);expect(f.root.querySelector('[data-record=running]')).not.toBeNull();
    expect(f.root.querySelector('[data-decision-archive-results]')?.textContent).toContain('Title closed-a');
    const scope=f.root.querySelector<HTMLSelectElement>('[data-decision-archive-view]')!;scope.value='archived';scope.dispatchEvent(new Event('change',{bubbles:true}));await idle(f.root);
    expect(f.root.querySelectorAll('[data-record]')).toHaveLength(2);expect(f.root.querySelector('[data-record=running]')).toBeNull();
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
