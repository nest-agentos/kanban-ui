// @vitest-environment jsdom
import {afterEach,expect,it,vi} from 'vitest';
import {createVFS,MemoryBackend} from '@nestos/vfs-core';
import {createKanbanModule,SeqKanbanStore} from '@nestos/kanban';
import {KanbanWorkbench,decisionListPath} from '../src';
const closes:Array<()=>Promise<void>>=[];
afterEach(async()=>{for(const close of closes.splice(0).reverse())await close();document.body.replaceChildren();});
const reference=(id:string)=>({system:'projects',id});
async function fixture(initialResource='/board/b/@decision',multiple=false) {
 const {manager}=await createVFS({rootBackend:new MemoryBackend()});closes.push(()=>manager.dispose());
 const service=createKanbanModule({store:await SeqKanbanStore.open(await manager.openFileSystem('/')),actor:{kind:'human',id:'owner'},authorize:async()=>{},log(){}});
 for(const id of multiple?['b','other']:['b'])await service.create({id,title:id,scope:{kind:'system'},members:[{kind:'human',id:'owner',responsibility:'Review',roles:['coordinator','reviewer']}]});
 for(const [id,ids,primary] of [['shared',['one','two'],'one'],['only-two',['two'],'two'],['only-one',['one'],'one']] as Array<[string,string[],string]>)await service.execute('b',{operationId:id,expectedRevision:(await service.read('b')).revision,command:{type:'append-record',record:{id,kind:'decision',title:id,content:'Scope',rationale:'Acceptance',itemIds:[],sources:[],externalRefs:[...ids.map(reference),{system:'primary',id:primary}]}}});
 const catalog=vi.fn(async()=>['one','two'].map(id=>({reference:reference(id),label:id,group:'cell'})));
 const start=vi.fn(async(_board:string,request:any)=>({id:request.operationId,boardId:'b',state:'clarifying',createdAt:1,resourceId:'/native/decision'}));
 Object.assign(service,{recordResources:catalog,startRecordConversation:start});
 const records=vi.spyOn(service,'records'),editor=document.createElement('main');document.body.append(editor);
 const selected=vi.fn(),openSession=vi.fn(),view=new KanbanWorkbench({service,editor,initialResource,selected,openSession,presentation:{text:key=>key,icons:{close:'',more:'',refreshView:''},resourceRole:(ref,refs)=>refs.some(row=>row.system==='primary'&&row.id===ref.id)?'primary-role':'secondary-role'}});
 closes.push(()=>view.destroy());await view.start();return {service,editor,view,selected,records,catalog,start,openSession};
}
async function idle(editor:HTMLElement){await vi.waitFor(()=>expect(editor.hasAttribute('aria-busy')).toBe(false));}
async function filter(f:Awaited<ReturnType<typeof fixture>>,id?:string){const select=f.editor.querySelector<HTMLSelectElement>('[data-record-resource]')!;select.value=id?JSON.stringify(reference(id)):'';select.dispatchEvent(new Event('change',{bubbles:true}));await idle(f.editor);}
it('filters the complete decision list and prefills a new conversation without changing saved ownership',async()=>{
 const f=await fixture();expect(f.editor.querySelectorAll('[data-record]')).toHaveLength(3);
 await filter(f,'two');expect(f.editor.querySelectorAll('[data-record]')).toHaveLength(2);expect(f.editor.textContent).toContain('secondary-role');expect(f.editor.textContent).toContain('primary-role');
 expect(f.view.getActiveResourceId()).toBe(decisionListPath('b',reference('two')));expect(f.records).toHaveBeenLastCalledWith('b',expect.objectContaining({resource:reference('two')}));
 expect(f.catalog).toHaveBeenCalledOnce();
 f.editor.querySelector<HTMLButtonElement>('[data-action=new-decision]')!.click();await idle(f.editor);await vi.waitFor(()=>expect(f.editor.querySelector('[name=primaryResource]')).not.toBeNull());
 expect(JSON.parse(f.editor.querySelector<HTMLSelectElement>('[name=primaryResource]')!.value)).toEqual(reference('two'));expect(f.start).not.toHaveBeenCalled();
 f.editor.querySelector<HTMLButtonElement>('[data-form=decision-conversation] button:not([type])')!.click();await idle(f.editor);
 expect(f.start).toHaveBeenCalledWith('b',expect.objectContaining({primaryResource:reference('two'),resources:[reference('two')]}));expect(f.openSession).toHaveBeenCalledWith('/native/decision');
 expect((await f.service.records('b')).total).toBe(3);
 await filter(f);expect(f.editor.querySelectorAll('[data-record]')).toHaveLength(3);
});
it('opens a project shortcut directly for one board and retains its scope through board choice for multiple boards',async()=>{
 const one=await fixture(decisionListPath('',reference('two')));expect(one.view.getActiveResourceId()).toBe(decisionListPath('b',reference('two')));expect(one.editor.querySelectorAll('[data-record]')).toHaveLength(2);
 const many=await fixture(decisionListPath('',reference('two')),true);expect(many.view.getActiveResourceId()).toBe(decisionListPath('',reference('two')));expect(many.records).not.toHaveBeenCalled();
 many.editor.querySelector<HTMLButtonElement>('[data-board=b]')!.click();await idle(many.editor);expect(many.view.getActiveResourceId()).toBe(decisionListPath('b',reference('two')));expect(many.editor.querySelectorAll('[data-record]')).toHaveLength(2);
});
it('retains the previous filter and list after a query fails and provides a successful retry',async()=>{
 const f=await fixture();await filter(f,'one');f.records.mockRejectedValueOnce(Object.assign(Error('PRIVATE_BODY'),{code:'ECONFLICT'}));await filter(f,'two');
 expect(f.view.getActiveResourceId()).toBe(decisionListPath('b',reference('one')));expect(f.editor.querySelector<HTMLSelectElement>('[data-record-resource]')!.value).toBe(JSON.stringify(reference('one')));expect(f.editor.textContent).not.toContain('PRIVATE_BODY');
 await filter(f,'two');expect(f.view.getActiveResourceId()).toBe(decisionListPath('b',reference('two')));
});
it('keeps decisions visible when the resource catalog fails and retries without losing the selected project',async()=>{
 const f=await fixture(decisionListPath('b',reference('two')));f.catalog.mockRejectedValueOnce(Object.assign(Error('PRIVATE_METADATA'),{code:'EIO'}));
 f.editor.querySelector<HTMLButtonElement>('[data-titlebar-action][data-action=refresh]')!.click();await idle(f.editor);
 expect(f.editor.querySelectorAll('[data-record]')).toHaveLength(2);expect(f.editor.querySelector<HTMLSelectElement>('[data-record-resource]')!.disabled).toBe(true);expect(f.editor.textContent).not.toContain('PRIVATE_METADATA');
 f.editor.querySelector<HTMLButtonElement>('.kanban__project-filter [data-action=refresh]')!.click();await idle(f.editor);expect(f.editor.querySelector<HTMLSelectElement>('[data-record-resource]')!.disabled).toBe(false);
 expect(f.view.getActiveResourceId()).toBe(decisionListPath('b',reference('two')));
});

it('omits failed creations without a Session and includes failed Sessions as table rows',async()=>{
 const f=await fixture();Object.assign(f.service,{recordConversations:async()=>[
  {id:'legacy-operation',boardId:'b',state:'error',createdAt:1,code:'DECISION_PROJECTS_REQUIRED',scopeSelectionRequired:true},
  {id:'session-operation',boardId:'b',state:'error',createdAt:2,sessionId:'native',resourceId:'/native/original',title:'Original discussion',code:'EIO'}]});
 await f.view.openResource('/board/b/@decision');await vi.waitFor(()=>expect(f.editor.querySelector('[data-decision-state="conversation.error"]')).not.toBeNull());
 const section=f.editor.querySelector<HTMLTableRowElement>('[data-decision-state="conversation.error"]')!;
 expect(section.closest('table')).not.toBeNull();expect(section.querySelector('details')?.open).toBe(false);
 expect(f.editor.textContent).not.toContain('legacy-o');expect(section.textContent).toContain('Original discussion');
 expect(section.querySelector('[data-session]')?.getAttribute('data-session')).toBe('/native/original');
 expect(section.querySelector('[data-select-scope]')).toBeNull();
});

it('opens a failed coordination task directly and retries planning on that same task without creating another',async()=>{
 const f=await fixture();let serial=0;const execute=async(command:any)=>f.service.execute('b',{operationId:'coord-'+ ++serial,expectedRevision:(await f.service.read('b')).revision,command});
 await execute({type:'create-item',item:{id:'coord',title:'Coordination',responsibility:'Plan',acceptance:'Checked',purpose:'planning'},planning:{kind:'coordination',priority:2,dependencies:[],references:[]}});
 await execute({type:'report-analysis',itemId:'coord',operationId:'failed',status:{itemId:'coord',state:'failed',code:'GIT_RELATIVE_WORKTREES_UNSUPPORTED'}});
 await execute({type:'review-record',recordId:'shared',accept:true});
 await execute({type:'link-record',recordId:'shared',itemId:'coord'});await f.view.openResource('/board/b/@decision');
 expect(f.editor.textContent).toContain('decisionTable.state.error');f.editor.querySelector<HTMLButtonElement>('[data-item=coord]')!.click();await idle(f.editor);
 expect(f.editor.querySelector('[data-panel]')?.textContent).toContain('Coordination');expect(f.editor.querySelector('[data-action=retry-analysis]')).not.toBeNull();
 const before=(await f.service.read('b')).items.length;f.editor.querySelector<HTMLButtonElement>('[data-action=retry-analysis]')!.click();await idle(f.editor);
 const item=(await f.service.item('b','coord')).item;expect(item.analysis).toBeUndefined();expect(item.launch?.analysisEpoch).toBeDefined();expect((await f.service.read('b')).items.length).toBe(before);
});

it('keeps unconfirmed Sessions as resumable decision drafts without showing them as failures',async()=>{
 const f=await fixture();Object.assign(f.service,{recordConversations:async()=>[
  {id:'unfinished',boardId:'b',state:'clarifying',createdAt:1,sessionId:'native-a',resourceId:'/native/a'},
  {id:'proposed',boardId:'b',state:'draft',createdAt:2,sessionId:'native-b',resourceId:'/native/b',title:'Waiting for confirmation'}]});
 await f.view.openResource('/board/b/@decision');await vi.waitFor(()=>expect(f.editor.querySelectorAll('[data-decision-row=conversation]')).toHaveLength(2));
 const section=f.editor.querySelector('tbody')!;
 expect(section.querySelectorAll('[data-decision-row=conversation]')).toHaveLength(2);expect(section.textContent).toContain('decisionTable.state.conversation.draft');
 expect(section.textContent).toContain('Waiting for confirmation');expect(f.editor.querySelector('[data-decision-state="conversation.error"]')).toBeNull();
 section.querySelector<HTMLButtonElement>('[data-session="/native/a"]')!.click();await idle(f.editor);expect(f.openSession).toHaveBeenCalledWith('/native/a');
 expect((await f.service.records('b')).total).toBe(3);expect((await f.service.read('b')).items).toHaveLength(0);
});

it('shows cancelled and pending drafts in the same table with distinct statuses and original Session links',async()=>{
 const f=await fixture();Object.assign(f.service,{recordConversations:async()=>[
  {id:'cancelled',boardId:'b',state:'cancelled',createdAt:1,sessionId:'original',resourceId:'/native/cancelled',title:'Cancelled proposal'},
  {id:'open',boardId:'b',state:'draft',createdAt:2,sessionId:'open',resourceId:'/native/open',title:'Pending proposal'}]});
 await f.view.openResource('/board/b/@decision');await vi.waitFor(()=>expect(f.editor.querySelector('[data-decision-state="conversation.cancelled"]')).not.toBeNull());
 const pending=f.editor.querySelector('[data-decision-state="conversation.draft"]')!,history=f.editor.querySelector<HTMLTableRowElement>('[data-decision-state="conversation.cancelled"]')!;
 expect(pending.textContent).toContain('Pending proposal');expect(pending.textContent).not.toContain('Cancelled proposal');expect(history.closest('table')).toBe(pending.closest('table'));
 expect(history.textContent).toContain('decisionTable.state.conversation.cancelled');
 history.querySelector<HTMLButtonElement>('[data-session]')!.click();await idle(f.editor);expect(f.openSession).toHaveBeenCalledWith('/native/cancelled');expect((await f.service.read('b')).items).toHaveLength(0);
});

it('includes archived decisions by default and uses a status cell instead of an archive toggle',async()=>{
 const f=await fixture();let serial=0;
 for(const type of ['request-record-cancellation','cancel-record','archive-record'] as const)await f.service.execute('b',{operationId:'archive-'+ ++serial,expectedRevision:(await f.service.read('b')).revision,command:{type,recordId:'only-one'}});
 await f.view.openResource('/board/b/@decision');const row=f.editor.querySelector('[data-decision-state=archived]')!;
 expect(row.querySelector('[data-record=only-one]')).not.toBeNull();expect(row.textContent).toContain('decisionTable.state.archived');expect(row.textContent).toContain('cancelled');
 expect(f.editor.querySelector('[data-action=toggle-record-archive]')).toBeNull();expect(f.records).toHaveBeenLastCalledWith('b',expect.objectContaining({includeArchived:true,limit:200}));
 row.querySelector<HTMLButtonElement>('[data-record]')!.click();await idle(f.editor);expect(f.editor.querySelector('[data-panel]')?.textContent).toContain('archive');
});
it('refreshes blocked decision sessions without a board revision and preserves their original links',async()=>{
 vi.useFakeTimers();const f=await fixture();let blocked=true;
 const reports=vi.fn(async()=>[{id:'conversation',boardId:'b',recordId:'shared',sessionId:'original',resourceId:'/native/original',state:blocked?'blocked':'draft',createdAt:1,code:blocked?'DECISION_SESSION_ERROR_REPORTED':undefined,pendingReports:blocked?[{id:'error',type:'error'}]:[]}]);
 Object.assign(f.service,{recordConversations:reports});
 await f.view.openResource('/board/b/@decision');
 expect(f.editor.querySelector('[data-decision-state="discussion-blocked"]')).not.toBeNull();
 vi.useFakeTimers();
 try{
  blocked=false;await vi.advanceTimersByTimeAsync(15000);await Promise.resolve();
  expect(f.editor.querySelector('[data-decision-state="discussion-blocked"]')).toBeNull();
  expect(reports).toHaveBeenCalledTimes(2);
 }finally{vi.useRealTimers();}
});
it('places decisions first and routes confirmed records to a retained coordination window',async()=>{
 const f=await fixture();expect(f.editor.querySelector('[data-context]')?.getAttribute('data-context')).toBe('decision');
 const open=vi.fn(async()=>({id:'coordination',boardId:'b',recordId:'shared',createdAt:1,state:'confirmed',resourceId:'/native/retained'}));
 Object.assign(f.service,{openRecordCoordination:open});
 await f.service.execute('b',{operationId:'confirm-shared',expectedRevision:(await f.service.read('b')).revision,command:{type:'review-record',recordId:'shared',accept:true}});
 await f.view.openResource('/board/b/@decision');
 const button=f.editor.querySelector<HTMLButtonElement>('[data-action=open-record-coordination][data-coordination-record=shared]')!;
 expect(button).not.toBeNull();button.click();await idle(f.editor);
 expect(open).toHaveBeenCalledWith('b',expect.objectContaining({recordId:'shared'}));expect(f.openSession).toHaveBeenCalledWith('/native/retained');
 expect(f.editor.querySelector('[data-record=only-one]')?.closest('tr')?.querySelector('[data-action=open-record-coordination]')).toBeNull();
});
it('offers the persistent coordination entry even when a failed task has no planning Session',async()=>{
 const f=await fixture(),open=vi.fn(async()=>({id:'coordination',boardId:'b',recordId:'shared',createdAt:1,state:'confirmed',resourceId:'/native/retained'}));
 Object.assign(f.service,{planningSession:async()=>undefined,openTaskCoordination:open});
 await f.service.execute('b',{operationId:'group',expectedRevision:(await f.service.read('b')).revision,command:{type:'create-item',item:{id:'coord',title:'Failed worktree',purpose:'planning',responsibility:'Plan',acceptance:'Checked'},planning:{kind:'coordination',priority:2,dependencies:[],references:[]}}});
 await f.view.openResource('/board/b/coord');await vi.waitFor(()=>expect(f.editor.querySelector('[data-action=open-task-coordination]')).not.toBeNull());
 f.editor.querySelector<HTMLButtonElement>('[data-action=open-task-coordination]')!.click();await idle(f.editor);
 expect(open).toHaveBeenCalledWith('b',expect.objectContaining({itemId:'coord'}));expect(f.openSession).toHaveBeenCalledWith('/native/retained');
});

it('names each pending task on the decision and enters the host-selected corresponding session',async()=>{
 const f=await fixture(),open=vi.fn(async()=>({id:'attempt',boardId:'b',createdAt:1,state:'blocked',resourceId:'/native/executor'}));
 Object.assign(f.service,{openTaskCommunication:open});
 await f.service.execute('b',{operationId:'pending',expectedRevision:(await f.service.read('b')).revision,command:{type:'create-item',item:{id:'pending-task',title:'Scanner implementation',purpose:'planning',responsibility:'Plan',acceptance:'Checked'}}});
 await f.service.execute('b',{operationId:'failed',expectedRevision:(await f.service.read('b')).revision,command:{type:'report-analysis',itemId:'pending-task',operationId:'failed',status:{itemId:'pending-task',state:'blocked',code:'PLANNING_ERROR_REPORTED',handler:'self'}}});
 await f.service.execute('b',{operationId:'link',expectedRevision:(await f.service.read('b')).revision,command:{type:'link-record',recordId:'shared',itemId:'pending-task'}});
 await f.view.openResource('/board/b/@decision');
 const button=f.editor.querySelector<HTMLButtonElement>('[data-action=open-task-communication][data-communication-item=pending-task]')!;
 expect(button.textContent).toContain('Scanner implementation');button.click();await idle(f.editor);
 expect(open).toHaveBeenCalledWith('b',expect.objectContaining({itemId:'pending-task'}));expect(f.openSession).toHaveBeenCalledWith('/native/executor');
});
