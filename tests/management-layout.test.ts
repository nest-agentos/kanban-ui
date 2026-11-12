// @vitest-environment jsdom
import {afterEach,expect,it,vi} from 'vitest';
import {createVFS,MemoryBackend} from '@nestos/vfs-core';
import {createKanbanModule,SeqKanbanStore} from '@nestos/kanban';
import {KanbanWorkbench} from '../src';
import type {KanbanClient,KanbanCommand} from '@nestos/kanban/contracts';
const closes:Array<()=>Promise<void>>=[];
afterEach(async()=>{for(const close of closes.splice(0).reverse())await close();document.body.replaceChildren();});
async function fixture(){
    const {manager}=await createVFS({rootBackend:new MemoryBackend()});closes.push(()=>manager.dispose());
    const service:KanbanClient=createKanbanModule({store:await SeqKanbanStore.open(await manager.openFileSystem('/')),actor:{kind:'human',id:'owner'},authorize:async()=>{},log(){}});
    await service.create({id:'b',title:'Board',scope:{kind:'system'},members:[{kind:'human',id:'owner',responsibility:'Manage',roles:['coordinator','worker','reviewer']}]});
    let seq=0;const run=async(command:KanbanCommand)=>service.execute('b',{operationId:'seed-'+ ++seq,expectedRevision:(await service.read('b')).revision,command});
    await run({type:'create-item',item:{id:'manager',title:'Deliver project',responsibility:'Original definition',acceptance:'Verified',purpose:'planning'},planning:{kind:'coordination',execution:'children',priority:2,dependencies:[],references:[]}});
    for(const id of ['waiting','input'])await run({type:'create-item',item:{id,title:id,responsibility:'Work',acceptance:'Verified'},planning:{kind:'task',parentId:'manager',priority:2,dependencies:[],references:[]}});
    await run({type:'report-analysis',itemId:'input',operationId:'clarify',status:{itemId:'input',state:'clarification',reason:'Choose target version'}});
    service.planningSession=vi.fn(async()=>({itemId:'manager',analysisId:'plan',sessionId:'internal-manager',resourceId:'/native/manager',state:'waiting-input',stale:false,recent:true}));
    service.executionSession=vi.fn(async(_board,id)=>({current:{sessionId:'internal-'+id,resourceId:'/native/'+id,state:'waiting-input',stale:false,recent:true},history:[]}));
    const editor=document.createElement('main');document.body.append(editor);const openSession=vi.fn(async()=>{}),log=vi.fn();
    const mount=async(path='/board/b')=>{
        const view=new KanbanWorkbench({service,editor,initialResource:path,selected(){},openSession,sessionUrl:id=>'#/session/'+encodeURIComponent(id),presentation:{text:key=>key,icons:{refreshView:'',close:'',more:''},log}});
        closes.push(()=>view.destroy());await view.start();return view;
    };
    return {service,editor,mount,openSession,log};
}
it('nests unfinished execution tasks in the active management card and retains empty stages without instructions',async()=>{
    const f=await fixture();await f.mount();
    const parent=f.editor.querySelector('[data-item-card=manager]')!;
    expect(parent.closest('[data-column]')?.getAttribute('data-column')).toBe('claimed');
    expect(parent.querySelector('[data-item-card=input]')).not.toBeNull();
    expect(parent.querySelector('[data-managed-child]')?.getAttribute('data-item-card')).toBe('input');
    expect(parent.textContent).toContain('taskType.coordination');expect(parent.textContent).toContain('taskType.execution');
    expect(f.editor.querySelectorAll('.kanban__column')).toHaveLength(7);
    expect(f.editor.textContent).not.toContain('scrollHint');expect(f.editor.querySelector('[data-action=scroll-left]')).toBeNull();
    parent.querySelector<HTMLButtonElement>('[data-action=open-task-session]')!.click();
    await vi.waitFor(()=>expect(f.openSession).toHaveBeenCalledWith('/native/manager'));
});
it('places coordination and actionable child attention before definitions without creating a Session on read',async()=>{
    const f=await fixture(),create=vi.fn();f.service.openTaskCoordination=create;await f.mount('/board/b/manager');
    await vi.waitFor(()=>expect(f.editor.querySelector('[data-participation] [data-session="/native/manager"]')).not.toBeNull());
    const participation=f.editor.querySelector('[data-participation=coordination]')!,definition=f.editor.querySelector('[data-detail-text=responsibility]')!;
    expect(participation.compareDocumentPosition(definition)&Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await vi.waitFor(()=>expect(participation.querySelector('.kanban__group-attention [data-item=input]')).not.toBeNull());
    expect(f.editor.querySelector<HTMLDetailsElement>('[data-detail-text=responsibility]')!.closest('details')?.open).toBe(false);
    expect(create).not.toHaveBeenCalled();expect(f.service.executionSession).not.toHaveBeenCalledWith('b','manager');
});
it('prioritizes the original execution Session and preserves concrete read failures and retry actions',async()=>{
    const f=await fixture();await f.mount('/board/b/input');
    await vi.waitFor(()=>expect(f.editor.querySelector('[data-participation=execution] [data-session="/native/input"]')).not.toBeNull());
    expect(f.editor.querySelector('[data-participation]')?.textContent).not.toContain('taskClarificationSessionHelp');
    await (f.editor.querySelector('[data-participation]')!.querySelector<HTMLAnchorElement>('a')!).click();
    await vi.waitFor(()=>expect(f.openSession).toHaveBeenCalledWith('/native/input'));
});
it('shows a specific missing-session state or sanitized failure near participation and never creates during reads',async()=>{
    const f=await fixture();f.service.planningSession=vi.fn(async()=>{throw Object.assign(new Error('PRIVATE_BODY'),{code:'EACCES'});});
    f.service.openTaskCoordination=vi.fn();await f.mount('/board/b/manager');
    await vi.waitFor(()=>expect(f.editor.querySelector('[data-participation] [data-read-error]')?.textContent).toContain('EACCES'));
    expect(f.editor.querySelector('[data-participation] [data-action=retry-read-section]')).not.toBeNull();
    expect(JSON.stringify(f.log.mock.calls)).not.toContain('PRIVATE_BODY');expect(f.service.openTaskCoordination).not.toHaveBeenCalled();
});

it('creates management and execution tasks with explicit responsibility independent of the work-type rank',async()=>{
 const {newItemForm}=await import('../src/forms'),{formCommand}=await import('../src/commands');
 const f=await fixture(),board=(await f.service.catalog())[0],root=document.createElement('div');
 root.innerHTML=newItemForm({text:key=>key,icons:{refreshView:'',close:'',more:''}},board);
 const form=root.querySelector('form')!,select=form.querySelector<HTMLSelectElement>('[name=taskType]')!;
 expect(select.value).toBe('execution');select.value='coordination';
 const command=formCommand('item',new FormData(form),board);
 expect(command).toMatchObject({type:'create-item',item:{taskType:'coordination'},planning:{kind:'task'}});
});
