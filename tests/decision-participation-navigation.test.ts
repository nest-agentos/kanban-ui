// @vitest-environment jsdom
import {afterEach,expect,it,vi} from 'vitest';
import {createVFS,MemoryBackend} from '@nestos/vfs-core';
import {createKanbanModule,SeqKanbanStore} from '@nestos/kanban';
import {KanbanWorkbench} from '../src';
const closes:Array<()=>Promise<void>>=[];
afterEach(async()=>{for(const close of closes.splice(0).reverse())await close();document.body.replaceChildren();});
async function fixture(resourceId?:string){
    const {manager}=await createVFS({rootBackend:new MemoryBackend()});closes.push(()=>manager.dispose());
    const store=await SeqKanbanStore.open(await manager.openFileSystem('/'));
    const service=createKanbanModule({store,actor:{kind:'human',id:'owner'},authorize:async()=>{},log:vi.fn()});
    await service.create({id:'b',title:'Board',scope:{kind:'system'},members:[{kind:'human',id:'owner',responsibility:'Manage'}]});
    for(const id of ['manager','child'])await service.execute('b',{operationId:'create-'+id,expectedRevision:(await service.read('b')).revision,
        command:{type:'create-item',item:{id,title:id,responsibility:'Work',acceptance:'Done'}}});
    const item=service.item.bind(service);service.item=vi.fn(async(board:string,id:string)=>{const detail=await item(board,id);return id==='manager'?{...detail,item:{...detail.item,taskType:'coordination' as const}}:detail;});
    service.records=vi.fn(async()=>({revision:1,total:1,items:[{id:'decision',kind:'decision',title:'Feature',status:'confirmed',createdAt:1,updatedAt:2,itemIds:['manager'],sessionIds:[],
        progress:{state:'running',lastActivityAt:2,groupIds:['manager'],participation:{reason:'running',targets:[
            {itemId:'child',title:'Child',purpose:'execution',phase:'running',resourceId},{itemId:'manager',title:'Manager',purpose:'management',phase:'waiting-input'}]}}}]} as any));
    service.recordConversations=vi.fn(async()=>[]);
    const execution=vi.fn(async()=>({current:{sessionId:'execution',resourceId:'/native/execution',state:'running',stale:false,recent:true},history:[]} as any));
    const planning=vi.fn(async()=>({sessionId:'management',resourceId:'/native/management',state:'completed',stale:false,recent:false} as any));
    const create=vi.fn();Object.assign(service,{executionSession:execution,planningSession:planning,openRecordCoordination:create});
    const root=document.createElement('main');document.body.append(root);const openSession=vi.fn(async()=>{});
    const view=new KanbanWorkbench({editor:root,service,initialResource:'/board/b/@decision',selected:vi.fn(),openSession,presentation:{text:key=>key,icons:{refreshView:'',more:'',close:''}}});
    closes.push(()=>view.dispose());await view.start();return {root,service,execution,planning,create,openSession};
}
it('reads only the selected existing Session and does not create or read every conversation during rendering',async()=>{
    const f=await fixture();vi.mocked(f.service.item).mockClear();expect(f.execution).not.toHaveBeenCalled();expect(f.planning).not.toHaveBeenCalled();expect(f.create).not.toHaveBeenCalled();
    const chooser=f.root.querySelector<HTMLDetailsElement>('[data-decision-participation]')!;chooser.open=true;chooser.dispatchEvent(new Event('toggle'));
    expect(f.execution).not.toHaveBeenCalled();expect(f.planning).not.toHaveBeenCalled();
    chooser.querySelector<HTMLButtonElement>('[data-participation-kind=execution]')!.click();
    await vi.waitFor(()=>expect(f.openSession).toHaveBeenCalledWith('/native/execution'));expect(f.execution).toHaveBeenCalledWith('b','child');expect(f.planning).not.toHaveBeenCalled();
    await vi.waitFor(()=>expect(f.root.hasAttribute('aria-busy')).toBe(false));
    f.root.querySelector<HTMLButtonElement>('[data-participation-kind=management]')!.click();
    await vi.waitFor(()=>expect(f.openSession).toHaveBeenCalledWith('/native/management'));expect(f.planning).toHaveBeenCalledWith('b','manager');expect(f.create).not.toHaveBeenCalled();expect(f.service.item).not.toHaveBeenCalled();
});
it('keeps an unavailable binding explicit rather than creating a replacement conversation',async()=>{
    const f=await fixture();f.execution.mockResolvedValue({history:[]} as any);
    f.root.querySelector<HTMLButtonElement>('[data-participation-kind=execution]')!.click();
    await vi.waitFor(()=>expect(f.root.textContent).toContain('DECISION_TASK_SESSION_UNAVAILABLE'));
    expect(f.openSession).not.toHaveBeenCalled();expect(f.create).not.toHaveBeenCalled();
});

it('opens the projected bound resource without another task or Session lookup',async()=>{
    const f=await fixture('/native/projected');vi.mocked(f.service.item).mockClear();
    f.root.querySelector<HTMLButtonElement>('[data-participation-kind=execution]')!.click();
    await vi.waitFor(()=>expect(f.openSession).toHaveBeenCalledWith('/native/projected'));
    expect(f.execution).not.toHaveBeenCalled();expect(f.planning).not.toHaveBeenCalled();
    expect(f.service.item).not.toHaveBeenCalled();expect(f.create).not.toHaveBeenCalled();
});
