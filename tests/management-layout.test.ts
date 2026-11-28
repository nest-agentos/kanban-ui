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
    expect(parent.querySelector('[data-entity-type=coordination]')?.getAttribute('title')).toBe('taskType.coordination');expect(parent.querySelector('[data-entity-type=execution]')?.getAttribute('title')).toBe('taskType.execution');
    expect(parent.textContent).not.toContain('taskType.coordination');expect(parent.textContent).not.toContain('taskType.execution');
    expect(f.editor.querySelectorAll('.kanban__column')).toHaveLength(7);
    expect(f.editor.textContent).not.toContain('scrollHint');expect(f.editor.querySelector('[data-action=scroll-left]')).toBeNull();
    parent.querySelector<HTMLButtonElement>('[data-action=open-task-session]')!.click();
    await vi.waitFor(()=>expect(f.openSession).toHaveBeenCalledWith('/native/manager'));
});
it('places coordination and actionable child attention before definitions without creating a Session on read',async()=>{
    const f=await fixture(),create=vi.fn();f.service.openTaskCoordination=create;await f.mount('/board/b/manager');
    await vi.waitFor(()=>expect(f.editor.querySelector('[data-execution-session] [data-session="/native/manager"]')).not.toBeNull());
    const participation=f.editor.querySelector('[data-participation=coordination]')!,definition=f.editor.querySelector('[data-detail-text=responsibility]')!;
    const overall=f.editor.querySelector('[data-management-status]')!;
    expect(overall.querySelector('[data-task-label]')?.textContent).toMatch(/^taskPhase\./);
    expect(overall.compareDocumentPosition(participation)&Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(participation.compareDocumentPosition(definition)&Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await vi.waitFor(()=>expect(participation.querySelector('[data-child-id=input] [data-item=input]')).not.toBeNull());
    expect(f.editor.querySelector<HTMLDetailsElement>('[data-detail-text=responsibility]')!.closest('details')?.open).toBe(false);
    expect(create).not.toHaveBeenCalled();expect(f.service.executionSession).not.toHaveBeenCalledWith('b','manager');
});
it('prioritizes the original execution Session and preserves concrete read failures and retry actions',async()=>{
    const f=await fixture();await f.mount('/board/b/input');
    await vi.waitFor(()=>expect(f.editor.querySelector('[data-execution-session] [data-session="/native/input"]')).not.toBeNull());
    expect(f.editor.querySelector('[data-participation]')?.textContent).not.toContain('taskClarificationSessionHelp');
    await (f.editor.querySelector('[data-execution-session]')!.querySelector<HTMLAnchorElement>('a')!).click();
    await vi.waitFor(()=>expect(f.openSession).toHaveBeenCalledWith('/native/input'));
});
it('shows session activity above folded item details while preserving the item update time',async()=>{
    const f=await fixture(),item=(await f.service.item('b','input')).item;
    const activity=item.updatedAt+60000;
    f.service.executionSession=vi.fn(async()=>({current:{sessionId:'input',resourceId:'/native/input',state:'running',stale:false,recent:true,lastActivityAt:activity},history:[]}));
    await f.mount('/board/b/input');
    const time=()=>f.editor.querySelector<HTMLTimeElement>('[data-item-header-time] time');
    await vi.waitFor(()=>expect(time()?.dateTime).toBe(new Date(activity).toISOString()));
    expect(time()?.closest('button')?.title).toContain('itemUpdatedAt');
    expect(time()?.closest('button')?.title).toContain('lastActivity');
    expect(f.editor.querySelector<HTMLDetailsElement>('[data-item-details]')?.open).toBe(false);
    expect(f.service.executionSession).toHaveBeenCalledOnce();
});
it('shows a specific missing-session state or sanitized failure near participation and never creates during reads',async()=>{
    const f=await fixture();f.service.planningSession=vi.fn(async()=>{throw Object.assign(new Error('PRIVATE_BODY'),{code:'EACCES'});});
    f.service.openTaskCoordination=vi.fn();await f.mount('/board/b/manager');
    await vi.waitFor(()=>expect(f.editor.querySelector('[data-execution-session] [data-read-error]')?.textContent).toContain('EACCES'));
    expect(f.editor.querySelector('[data-execution-session] [data-action=retry-read-section]')).not.toBeNull();
    expect(JSON.stringify(f.log.mock.calls)).not.toContain('PRIVATE_BODY');expect(f.service.openTaskCoordination).not.toHaveBeenCalled();
});

it('creates management and execution tasks with explicit responsibility independent of the work-type rank',async()=>{
 const {newItemForm}=await import('../src/forms'),{formCommand}=await import('../src/commands');
 const f=await fixture(),board=(await f.service.catalog())[0],root=document.createElement('div');
 root.innerHTML=newItemForm({text:key=>key,icons:{refreshView:'',close:'',more:''}},board);
 const form=root.querySelector('form')!,select=form.querySelector<HTMLSelectElement>('[name=taskType]')!;
 expect(select.value).toBe('coordination');expect(select.type).toBe('hidden');
 const command=formCommand('item',new FormData(form),board);
 expect(command).toMatchObject({type:'create-item',item:{taskType:'coordination'},planning:{execution:'children'}});
});

it('keeps session navigation beside item metadata and reveals manual reasons only under item details',async()=>{
 const f=await fixture();await f.mount('/board/b/manager');
 await vi.waitFor(()=>expect(f.editor.querySelector('[data-execution-session] [data-session]')).not.toBeNull());
 const meta=f.editor.querySelector('[data-detail-meta] .kanban__entity-meta')!;
 expect(meta.querySelector('[data-session]')).not.toBeNull();
 expect(meta.querySelector('.kanban__item-times')?.getAttribute('title')).toContain('itemCreatedAt');
 expect(meta.querySelector('.kanban__item-times')?.getAttribute('title')).toContain('itemUpdatedAt');
 expect(f.editor.querySelector<HTMLDetailsElement>('[data-item-comments]')?.open).toBe(false);
 const details=f.editor.querySelector<HTMLDetailsElement>('[data-item-details]')!;
 expect(details.hidden).toBe(true);expect(f.editor.textContent).not.toContain('itemActions');
 f.editor.querySelector<HTMLButtonElement>('[data-action=show-item-details]')!.click();
 await vi.waitFor(()=>expect(details.hidden).toBe(false));expect(details.open).toBe(true);
 const form=details.querySelector('[data-form=block]')!;
 expect(form.closest('details')?.open).toBe(false);
});

it('opens time context through delegated clicks and dismisses it without closing the item',async()=>{
 const f=await fixture();await f.mount('/board/b/manager');
 await vi.waitFor(()=>expect(f.editor.querySelector('.kanban__child-activity')).not.toBeNull());
 const activity=f.editor.querySelector<HTMLButtonElement>('.kanban__child-activity')!;
 activity.querySelector('time')!.click();
 await vi.waitFor(()=>expect(document.querySelector('.kanban__context-hint')?.textContent).toContain('itemCreatedAt'));
 expect(document.querySelector('.kanban__context-hint')?.textContent).toContain('lastActivity');
 activity.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
 expect(document.querySelector('.kanban__context-hint')).toBeNull();
 expect(f.editor.querySelector<HTMLElement>('[data-panel]')?.hidden).toBe(false);
 expect(f.openSession).not.toHaveBeenCalled();
});

it('applies board status controls directly and keeps only matching execution previews',async()=>{
    const f=await fixture();await f.mount();
    const select=()=>f.editor.querySelector<HTMLSelectElement>('[data-form=filter] .kanban__filter-extras > select[name=view]')!;
    expect([...select().options].slice(0,6).map(row=>row.value)).toEqual(['all','not-started','active','ended','attention','archive']);
    select().value='not-started';select().dispatchEvent(new Event('change',{bubbles:true}));
    await vi.waitFor(()=>{
        expect(f.editor.querySelector('[data-item-card=waiting]')).not.toBeNull();
        expect(f.editor.querySelector('[data-item-card=input]')).toBeNull();
    });
    select().value='attention';select().dispatchEvent(new Event('change',{bubbles:true}));
    await vi.waitFor(()=>{
        expect(f.editor.querySelector('[data-item-card=input]')).not.toBeNull();
        expect(f.editor.querySelector('[data-item-card=waiting]')).toBeNull();
    });
});
