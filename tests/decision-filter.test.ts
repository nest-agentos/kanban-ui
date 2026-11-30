// @vitest-environment jsdom
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {createVFS,MemoryBackend} from '@nestos/vfs-core';
import {createKanbanModule,SeqKanbanStore} from '@nestos/kanban';
import {DECISION_SORT_PREFERENCE_KEY} from '@nestos/kanban/contracts';
import {KanbanWorkbench,decisionListPath} from '../src';
const closes:Array<()=>Promise<void>>=[];
let preferences:Pick<Storage,'getItem'|'setItem'>;
beforeEach(()=>{
 const values=new Map<string,string>();preferences={getItem:key=>values.get(key)??null,setItem:(key,value)=>{values.set(key,value);}};
 Object.defineProperty(window,'localStorage',{configurable:true,value:preferences});
});
afterEach(async()=>{for(const close of closes.splice(0).reverse())await close();document.body.replaceChildren();vi.restoreAllMocks();});
const reference=(id:string)=>({system:'projects',id});
async function fixture(initialResource='/board/b/@decision',multiple=false) {
 const {manager}=await createVFS({rootBackend:new MemoryBackend()});closes.push(()=>manager.dispose());
 let timestamp=1000000;
 const service=createKanbanModule({now:()=>timestamp++,store:await SeqKanbanStore.open(await manager.openFileSystem('/')),actor:{kind:'human',id:'owner'},authorize:async()=>{},log(){}});
 for(const id of multiple?['b','other']:['b'])await service.create({id,title:id,scope:{kind:'system'},members:[{kind:'human',id:'owner',responsibility:'Review',roles:['coordinator','reviewer','worker']}]});
 for(const [id,ids,primary] of [['shared',['one','two'],'one'],['only-two',['two'],'two'],['only-one',['one'],'one']] as Array<[string,string[],string]>)await service.execute('b',{operationId:id,expectedRevision:(await service.read('b')).revision,command:{type:'append-record',record:{id,kind:'decision',title:id,content:'Scope',rationale:'Acceptance',itemIds:[],sources:[],externalRefs:[...ids.map(reference),{system:'primary',id:primary}]}}});
 const catalog=vi.fn(async()=>['one','two'].map(id=>({reference:reference(id),label:id,group:'cell'})));
 const start=vi.fn(async(_board:string,request:any)=>({id:request.operationId,boardId:'b',state:'clarifying',createdAt:1,resourceId:'/native/decision'}));
 Object.assign(service,{recordResources:catalog,startRecordConversation:start});
 const records=vi.spyOn(service,'records'),editor=document.createElement('main');document.body.append(editor);
 const selected=vi.fn(),openSession=vi.fn(),view=new KanbanWorkbench({service,editor,initialResource,selected,openSession,presentation:{text:key=>key,icons:{close:'',more:'',refreshView:''},resourceRole:(ref,refs)=>refs.some(row=>row.system==='primary'&&row.id===ref.id)?'primary-role':'secondary-role'}});
 closes.push(()=>view.destroy());await view.start();return {service,editor,view,selected,records,catalog,start,openSession};
}
async function idle(editor:HTMLElement){await vi.waitFor(()=>expect(editor.hasAttribute('aria-busy')).toBe(false));}
it('loads only the selected recurring round operation receipts',async()=>{
 const f=await fixture(),before=await f.service.record('b','shared');
 await f.service.execute('b',{operationId:'confirm-recurrence',expectedRevision:(await f.service.read('b')).revision,command:{type:'review-record',recordId:'shared',accept:true}});
 const confirmed=await f.service.record('b','shared');await f.service.execute('b',{operationId:'set-recurrence',expectedRevision:(await f.service.read('b')).revision,command:{type:'configure-record-recurrence',recordId:'shared',expectedRecordRevision:confirmed.revision,recurrence:{state:'active',firstAt:1000,timeZone:'UTC',cadence:{kind:'interval',milliseconds:60000},trigger:'fixed',maxConcurrency:2}}});
 expect(before.itemIds).toEqual([]);
 const page=vi.fn(async(_board:string,_record:string,query?:{cursor?:string})=>query?.cursor?{items:[{id:'round-three',recordId:'shared',boardId:'b',rootItemId:'three',state:'completed',createdAt:0,updatedAt:1}],active:[]}:{items:[{id:'round-one',recordId:'shared',boardId:'b',rootItemId:'one',state:'completed',createdAt:1,updatedAt:2},{id:'round-two',recordId:'shared',boardId:'b',rootItemId:'two',state:'completed',createdAt:3,updatedAt:4}],active:[],nextCursor:'next-page'});
 const full=vi.fn(async()=>{throw Error('FULL_HISTORY_READ');});
 const itemOperations=vi.fn(async(_board:string,item:string)=>({revision:'v',operations:[],history:[{id:'merge',label:'Merge '+item,state:'succeeded',enabled:false,runId:'receipt-'+item}]}));
 Object.assign(f.service,{recordExecutionPage:page,recordExecutions:full,itemOperations});await f.view.openResource('/board/b/@record/shared');
 await vi.waitFor(()=>expect(f.editor.querySelectorAll('[data-recurrence-run]')).toHaveLength(2));
 const rows=[...f.editor.querySelectorAll<HTMLElement>('[data-recurrence-run]')];rows[1].querySelector<HTMLButtonElement>('[data-action=recurrence-receipts]')!.click();
 await vi.waitFor(()=>expect(rows[1].textContent).toContain('Merge two'));expect(itemOperations).toHaveBeenCalledExactlyOnceWith('b','two');expect(rows[0].textContent).not.toContain('Merge two');expect(full).not.toHaveBeenCalled();
 f.editor.querySelector<HTMLButtonElement>('[data-action=recurrence-next]')!.click();await vi.waitFor(()=>expect(f.editor.querySelector('[data-progress-item=three]')).not.toBeNull());
 expect(page).toHaveBeenLastCalledWith('b','shared',{limit:20,cursor:'next-page',includeManagementTasks:true});
 f.editor.querySelector<HTMLButtonElement>('[data-action=recurrence-previous]')!.click();await vi.waitFor(()=>expect(f.editor.querySelector('[data-progress-item=two]')).not.toBeNull());
});
async function applyFilter(root:HTMLElement,action:string,values:string[]=[]){
 const button=root.querySelector<HTMLButtonElement>(`[data-action=decision-filter-${action}]`)!;
 const details=button.closest('details');
 if(details){details.open=true;for(const input of details.querySelectorAll<HTMLInputElement>('input'))input.checked=values.includes(input.value);}
 button.click();await idle(root);
}
async function filter(f:Awaited<ReturnType<typeof fixture>>,...ids:string[]){await applyFilter(f.editor,'projects',ids.map(id=>JSON.stringify(reference(id))));}
it('keeps decision attention counts across tabs and filters exactly the visibly marked records',async()=>{
 const f=await fixture();
 for(const id of ['shared','only-one','only-two'])await f.service.execute('b',{operationId:'confirm-'+id,expectedRevision:(await f.service.read('b')).revision,command:{type:'review-record',recordId:id,accept:true}});
 const reports=vi.fn(async()=>['draft','blocked'].map((state,index)=>({id:'conversation-'+index,boardId:'b',state,createdAt:index+1,sessionId:'native-'+index,resourceId:'/native/'+index})));
 Object.assign(f.service,{recordConversations:reports});await f.view.openResource('/board/b/@decision');
 const badge=()=>f.editor.querySelector<HTMLElement>('[data-context-count=decision]')!;
 expect(badge().textContent).toBe('2');expect(f.editor.querySelectorAll('[data-decision-attention]')).toHaveLength(2);
 for(const context of ['board','log']){f.editor.querySelector<HTMLButtonElement>('[data-context='+context+']')!.click();await idle(f.editor);expect(badge().hidden).toBe(false);expect(badge().textContent).toBe('2');}
 expect(reports).toHaveBeenCalledOnce();badge().click();await idle(f.editor);
 expect(f.editor.querySelectorAll('[data-decision-row]')).toHaveLength(5);
 await applyFilter(f.editor,'states',['attention']);
 expect(f.editor.querySelectorAll('[data-decision-row]')).toHaveLength(2);expect(f.editor.querySelectorAll('[data-decision-attention]')).toHaveLength(2);
 await applyFilter(f.editor,'states',['attention','waiting']);
 expect(f.editor.querySelectorAll('[data-decision-row]')).toHaveLength(5);
 await applyFilter(f.editor,'states');
 expect(f.editor.querySelectorAll('[data-decision-row]')).toHaveLength(5);
});
it('keeps column sorting through filtering and starts a new page with the default order',async()=>{
 preferences.setItem(DECISION_SORT_PREFERENCE_KEY,'created-asc');
 const f=await fixture();
 expect(f.editor.querySelector('th:nth-child(7)')?.getAttribute('aria-sort')).toBe('none');
 expect(f.editor.querySelector('th:nth-child(3)')?.getAttribute('aria-sort')).toBe('other');
 f.editor.querySelector<HTMLButtonElement>('[data-sort=created-desc]')!.click();await idle(f.editor);f.editor.querySelector<HTMLButtonElement>('[data-sort=created-asc]')!.click();await idle(f.editor);
 expect(f.editor.querySelector('[data-record]')?.getAttribute('data-record')).toBe('shared');
 await filter(f,'two');expect(f.editor.querySelector('th:nth-child(6)')?.getAttribute('aria-sort')).toBe('ascending');
 expect(f.editor.querySelectorAll('[data-record]')).toHaveLength(2);
 const next=await fixture();expect(next.editor.querySelector('th:nth-child(3)')?.getAttribute('aria-sort')).toBe('other');
});
it('shows ended decisions by descending number independently of the other list sort',async()=>{
 const f=await fixture();
 f.editor.querySelector<HTMLButtonElement>('[data-sort=title-asc]')!.click();await idle(f.editor);
 for(const id of ['shared','only-one'])await f.service.execute('b',{operationId:'reject-'+id,
    expectedRevision:(await f.service.read('b')).revision,command:{type:'review-record',recordId:id,accept:false}});
 await f.view.openResource('/board/b/@decision');
 const order=()=>[...f.editor.querySelectorAll('[data-record]')].map(row=>row.getAttribute('data-record'));
 const sort=()=>f.editor.querySelector('th:first-child')?.getAttribute('aria-sort');
 expect(order()).toEqual(['shared','only-two','only-one']);
 const ended=()=>f.editor.querySelector<HTMLButtonElement>('[data-status-group=ended]')!.click();
 ended();await idle(f.editor);
 expect(order()).toEqual(['only-one','shared']);expect(sort()).toBe('none');
 f.editor.querySelector<HTMLButtonElement>('[data-sort=title-asc]')!.click();await idle(f.editor);
 expect(order()).toEqual(['shared','only-one']);
 ended();await idle(f.editor);expect(sort()).toBe('none');
 await applyFilter(f.editor,'states');
 expect(order()).toEqual(['shared','only-two','only-one']);expect(sort()).toBe('ascending');
});
it('sorts displayed project names in both directions and keeps the selected filter',async()=>{
 const f=await fixture();
 f.catalog.mockImplementation(async()=>[{reference:reference('one'),label:'Project 10',group:'cell'},{reference:reference('two'),label:'Project 2',group:'cell'}]);
 f.editor.querySelector<HTMLButtonElement>('[data-titlebar-action][data-action=refresh]')!.click();await idle(f.editor);
 const order=()=>[...f.editor.querySelectorAll('[data-record]')].map(row=>row.getAttribute('data-record'));
 f.editor.querySelector<HTMLButtonElement>('[data-sort=project-desc]')!.click();await idle(f.editor);
 expect(order()).toEqual(['shared','only-one','only-two']);
 expect(f.editor.querySelector('th:nth-child(2)')?.getAttribute('aria-sort')).toBe('descending');
 f.editor.querySelector<HTMLButtonElement>('[data-sort=project-asc]')!.click();await idle(f.editor);
 expect(order()).toEqual(['only-two','only-one','shared']);
 await filter(f,'two');expect(order()).toEqual(['only-two','shared']);
 expect(f.editor.querySelector('th:nth-child(2)')?.getAttribute('aria-sort')).toBe('ascending');
 const next=await fixture();expect(next.editor.querySelector('th:nth-child(3)')?.getAttribute('aria-sort')).toBe('other');
});
it('restores the same grouped default each time the status header is clicked',async()=>{
 const f=await fixture();
 await f.service.execute('b',{operationId:'reject',expectedRevision:(await f.service.read('b')).revision,command:{type:'review-record',recordId:'only-two',accept:false}});
 await f.view.openResource('/board/b/@decision');
 const order=()=>[...f.editor.querySelectorAll('[data-decision-row]')].map(row=>row.getAttribute('data-decision-state'));
 const initial=order();
 f.editor.querySelector<HTMLButtonElement>('[data-sort=created-desc]')!.click();await idle(f.editor);
 for(let attempt=0;attempt<2;attempt++){
  f.editor.querySelector<HTMLButtonElement>('[data-sort=priority]')!.click();await idle(f.editor);
  expect(order()).toEqual(initial);
  expect(f.editor.querySelector('th:nth-child(3)')?.getAttribute('aria-sort')).toBe('other');
 }
});
it('keeps sorting usable when preference storage is unavailable',async()=>{
 vi.spyOn(preferences,'getItem').mockImplementation(()=>{throw new DOMException('PRIVATE_DETAIL','SecurityError');});
 vi.spyOn(preferences,'setItem').mockImplementation(()=>{throw new DOMException('PRIVATE_DETAIL','SecurityError');});
 const f=await fixture();expect(f.editor.querySelector('th:nth-child(7)')?.getAttribute('aria-sort')).toBe('none');
 f.editor.querySelector<HTMLButtonElement>('[data-sort=created-desc]')!.click();await idle(f.editor);f.editor.querySelector<HTMLButtonElement>('[data-sort=created-asc]')!.click();await idle(f.editor);
 expect(f.editor.querySelector('[data-record]')?.getAttribute('data-record')).toBe('shared');
 expect(f.editor.textContent).not.toContain('PRIVATE_DETAIL');expect(f.editor.querySelector('[data-error]')?.textContent).toBe('');
});
it('filters the complete decision list and prefills a new conversation without changing saved ownership',async()=>{
 const f=await fixture();expect(f.editor.querySelectorAll('[data-record]')).toHaveLength(3);
 await filter(f,'two');expect(f.editor.querySelectorAll('[data-record]')).toHaveLength(2);expect(f.editor.querySelector('tbody td:nth-child(2)')?.textContent).toContain('two');expect(f.editor.textContent).not.toContain('secondary-role');expect(f.editor.textContent).not.toContain('primary-role');
 expect(f.view.getActiveResourceId()).toBe(decisionListPath('b'));expect(f.records).toHaveBeenLastCalledWith('b',expect.objectContaining({resources:[reference('two')]}));
 expect(f.catalog).toHaveBeenCalledOnce();
 f.editor.querySelector<HTMLButtonElement>('[data-action=new-decision]')!.click();await idle(f.editor);await vi.waitFor(()=>expect(f.editor.querySelector('[name=primaryResource]')).not.toBeNull());
 expect(JSON.parse(f.editor.querySelector<HTMLSelectElement>('[name=primaryResource]')!.value)).toEqual(reference('two'));expect(f.start).not.toHaveBeenCalled();
 f.editor.querySelector<HTMLButtonElement>('[data-form=decision-conversation] button:not([type])')!.click();await idle(f.editor);
 expect(f.start).toHaveBeenCalledWith('b',expect.objectContaining({primaryResource:reference('two'),resources:[reference('two')]}));expect(f.openSession).toHaveBeenCalledWith('/native/decision');
 expect((await f.service.records('b')).total).toBe(3);
 await filter(f);expect(f.editor.querySelectorAll('[data-record]')).toHaveLength(3);
});
it('combines selected projects and statuses before showing the page',async()=>{
 const f=await fixture();
 for(const [id,accept] of [['only-one',true],['only-two',false]] as const)
  await f.service.execute('b',{operationId:'review-'+id,expectedRevision:(await f.service.read('b')).revision,command:{type:'review-record',recordId:id,accept}});
 await filter(f,'one','two');
 expect(f.editor.querySelectorAll('[data-record]')).toHaveLength(3);
 await applyFilter(f.editor,'states',['waiting','rejected']);
 expect([...f.editor.querySelectorAll('[data-record]')].map(row=>row.getAttribute('data-record'))).toEqual(['only-one','only-two']);
 await filter(f,'one');
 expect(f.editor.querySelectorAll('[data-record]')).toHaveLength(1);
 expect(f.editor.querySelector('[data-record=only-one]')).not.toBeNull();
});
it('checks all project and status options by default and applies the ended status group',async()=>{
 const f=await fixture();
 const filters=f.editor.querySelector('.kanban__decision-filters')!;
 const boxes=[...filters.querySelectorAll<HTMLInputElement>('input[type=checkbox]:not([value=include-archived])')];
 expect(boxes.length).toBeGreaterThan(2);expect(boxes.every(input=>input.checked)).toBe(true);
 await f.service.execute('b',{operationId:'reject-ended',expectedRevision:(await f.service.read('b')).revision,
  command:{type:'review-record',recordId:'only-two',accept:false}});
 const ended=filters.querySelector<HTMLButtonElement>('[data-status-group=ended]')!;
 ended.click();await idle(f.editor);
 expect([...f.editor.querySelectorAll('[data-record]')].map(row=>row.getAttribute('data-record'))).toEqual(['only-two']);
 const selected=[...f.editor.querySelectorAll<HTMLInputElement>('.kanban__decision-filters [data-status-group=ended] ~ [role=group] input:checked')];
 expect(selected.map(input=>input.value)).toEqual(['completed','failed','cancelled','rejected','superseded']);
});
it('submits title search with the selected projects and clears it from the same search form',async()=>{
 const f=await fixture();await filter(f,'one');
 const search=async (value:string)=>{
  const form=f.editor.querySelector<HTMLFormElement>('[data-form=decision-search]')!;
  form.querySelector<HTMLInputElement>('input[type=search]')!.value=value;
  form.querySelector<HTMLButtonElement>('button[type=submit]')!.click();
  await idle(f.editor);
 };
 await search('  SHARED ');
 expect([...f.editor.querySelectorAll('[data-record]')].map(row=>row.getAttribute('data-record'))).toEqual(['shared']);
 expect(f.editor.querySelector('.kanban__filter-checklist input:checked')).not.toBeNull();
 await search('');
 expect(f.editor.querySelectorAll('[data-record]')).toHaveLength(2);
});
it('opens a project shortcut directly for one board and retains its scope through board choice for multiple boards',async()=>{
 const one=await fixture(decisionListPath('',reference('two')));expect(one.view.getActiveResourceId()).toBe(decisionListPath('b',reference('two')));expect(one.editor.querySelectorAll('[data-record]')).toHaveLength(2);
 const many=await fixture(decisionListPath('',reference('two')),true);expect(many.view.getActiveResourceId()).toBe(decisionListPath('',reference('two')));expect(many.records).not.toHaveBeenCalled();
 many.editor.querySelector<HTMLButtonElement>('[data-board=b]')!.click();await idle(many.editor);expect(many.view.getActiveResourceId()).toBe(decisionListPath('b',reference('two')));expect(many.editor.querySelectorAll('[data-record]')).toHaveLength(2);
});
it('retains the previous filter and list after a query fails and provides a successful retry',async()=>{
 const f=await fixture();await filter(f,'one');f.records.mockRejectedValueOnce(Object.assign(Error('PRIVATE_BODY'),{code:'ECONFLICT'}));await filter(f,'two');
 expect(f.view.getActiveResourceId()).toBe(decisionListPath('b'));expect(f.editor.querySelector<HTMLInputElement>('.kanban__filter-checklist input:checked')!.value).toBe(JSON.stringify(reference('one')));expect(f.editor.textContent).not.toContain('PRIVATE_BODY');
 await filter(f,'two');expect(f.editor.querySelector<HTMLInputElement>('.kanban__filter-checklist input:checked')!.value).toBe(JSON.stringify(reference('two')));
});
it('keeps decisions visible when the resource catalog fails and retries without losing the selected project',async()=>{
 const f=await fixture(decisionListPath('b',reference('two')));f.catalog.mockRejectedValueOnce(Object.assign(Error('PRIVATE_METADATA'),{code:'EIO'}));
 f.editor.querySelector<HTMLButtonElement>('[data-titlebar-action][data-action=refresh]')!.click();await idle(f.editor);
 expect(f.editor.querySelectorAll('[data-record]')).toHaveLength(2);expect(f.editor.querySelector('[data-action=decision-filter-projects]')).toBeNull();expect(f.editor.textContent).not.toContain('PRIVATE_METADATA');
 f.editor.querySelector<HTMLButtonElement>('.kanban__decision-filters [data-action=refresh]')!.click();await idle(f.editor);expect(f.editor.querySelector('[data-action=decision-filter-projects]')).not.toBeNull();
 expect(f.view.getActiveResourceId()).toBe(decisionListPath('b',reference('two')));
});

it('omits failed creations without a Session and includes failed Sessions as table rows',async()=>{
 const f=await fixture();Object.assign(f.service,{recordConversations:async()=>[
  {id:'legacy-operation',boardId:'b',state:'error',createdAt:1,code:'DECISION_PROJECTS_REQUIRED',scopeSelectionRequired:true},
  {id:'session-operation',boardId:'b',state:'error',createdAt:2,sessionId:'native',resourceId:'/native/original',title:'Original discussion',code:'EIO'}]});
 await f.view.openResource('/board/b/@decision');await vi.waitFor(()=>expect(f.editor.querySelector('[data-decision-row=conversation][data-decision-state=failed]')).not.toBeNull());
 const section=f.editor.querySelector<HTMLTableRowElement>('[data-decision-row=conversation][data-decision-state=failed]')!;
 expect(section.closest('table')).not.toBeNull();expect(section.querySelector('.kanban__decision-reason')?.textContent).toContain('EIO');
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
 expect(f.editor.textContent).toContain('decisionTable.state.failed');f.editor.querySelector<HTMLButtonElement>('[data-action=open-decision-task][data-progress-item=coord]')!.click();await idle(f.editor);
 expect(f.editor.querySelector('[data-panel]')?.textContent).toContain('Coordination');expect(f.editor.querySelector('[data-action=retry-analysis]')).not.toBeNull();
 const before=(await f.service.read('b')).items.length;
 const submit=f.service.execute.bind(f.service),write=vi.spyOn(f.service,'execute');
 let release!:()=>void;
 write.mockImplementationOnce(async(board,request)=>{await new Promise<void>(resolve=>{release=resolve;});return submit(board,request);});
 const button=()=>f.editor.querySelector<HTMLButtonElement>('[data-action=retry-analysis]');
 button()!.click();
 expect(button()?.disabled).toBe(true);expect(button()?.textContent).toBe('planningRetrySubmitting');
 button()!.click();expect(write).toHaveBeenCalledTimes(1);
 release();await idle(f.editor);
 expect(button()?.disabled).toBe(true);expect(button()?.textContent).toBe('planningRetryRunning');
 const item=(await f.service.item('b','coord')).item;expect(item.analysis).toBeUndefined();expect(item.launch?.analysisEpoch).toBeDefined();expect((await f.service.read('b')).items.length).toBe(before);
 await execute({type:'report-analysis',itemId:'coord',operationId:'failed-again',status:{itemId:'coord',state:'failed',code:'GIT_RELATIVE_WORKTREES_UNSUPPORTED'}});
 f.view.invalidateFromEvents();
 await vi.waitFor(()=>expect(button()?.disabled).toBe(false));
 expect(button()?.textContent).toBe('retryCoordinationPlanning');
});

it('keeps unconfirmed Sessions as resumable decision drafts without showing them as failures',async()=>{
 const f=await fixture();Object.assign(f.service,{recordConversations:async()=>[
  {id:'unfinished',boardId:'b',state:'clarifying',createdAt:1,sessionId:'native-a',resourceId:'/native/a'},
  {id:'proposed',boardId:'b',state:'draft',createdAt:2,sessionId:'native-b',resourceId:'/native/b',title:'Waiting for confirmation'}]});
 await f.view.openResource('/board/b/@decision');await vi.waitFor(()=>expect(f.editor.querySelectorAll('[data-decision-row=conversation]')).toHaveLength(2));
 const section=f.editor.querySelector('tbody')!;
 expect(section.querySelectorAll('[data-decision-row=conversation]')).toHaveLength(2);expect(section.textContent).toContain('decisionTable.state.needs-action');
 expect(section.textContent).toContain('Waiting for confirmation');expect(f.editor.querySelector('[data-decision-row=conversation][data-decision-state=failed]')).toBeNull();
 section.querySelector<HTMLButtonElement>('[data-session="/native/a"]')!.click();await idle(f.editor);expect(f.openSession).toHaveBeenCalledWith('/native/a');
 expect((await f.service.records('b')).total).toBe(3);expect((await f.service.read('b')).items).toHaveLength(0);
});

it('shows cancelled and pending drafts in the same table with distinct statuses and original Session links',async()=>{
 const f=await fixture();Object.assign(f.service,{recordConversations:async()=>[
  {id:'cancelled',boardId:'b',state:'cancelled',createdAt:1,sessionId:'original',resourceId:'/native/cancelled',title:'Cancelled proposal'},
  {id:'open',boardId:'b',state:'draft',createdAt:2,sessionId:'open',resourceId:'/native/open',title:'Pending proposal'}]});
 await f.view.openResource('/board/b/@decision');await vi.waitFor(()=>expect(f.editor.querySelector('[data-decision-row=conversation][data-decision-state=cancelled]')).not.toBeNull());
 const pending=f.editor.querySelector('[data-decision-row=conversation][data-decision-state=needs-action]')!,history=f.editor.querySelector<HTMLTableRowElement>('[data-decision-row=conversation][data-decision-state=cancelled]')!;
 expect(pending.textContent).toContain('Pending proposal');expect(pending.textContent).not.toContain('Cancelled proposal');expect(history.closest('table')).toBe(pending.closest('table'));
 expect(history.textContent).toContain('decisionTable.state.cancelled');
 history.querySelector<HTMLButtonElement>('[data-session]')!.click();await idle(f.editor);expect(f.openSession).toHaveBeenCalledWith('/native/cancelled');expect((await f.service.read('b')).items).toHaveLength(0);
});

it('hides archived decisions by default and retains detail access through the archived view',async()=>{
 const f=await fixture();let serial=0;
 for(const type of ['request-record-cancellation','cancel-record','archive-record'] as const)await f.service.execute('b',{operationId:'archive-'+ ++serial,expectedRevision:(await f.service.read('b')).revision,command:{type,recordId:'only-one'}});
 await f.view.openResource('/board/b/@decision');expect(f.editor.querySelector('[data-record=only-one]')).toBeNull();
 expect(f.records).toHaveBeenLastCalledWith('b',expect.objectContaining({includeArchived:false,limit:200}));
 await applyFilter(f.editor,'states',['include-archived']);
 expect(f.editor.querySelectorAll('[data-record]')).toHaveLength(3);
 const row=f.editor.querySelector('[data-decision-state=cancelled]')!;
 expect(row.querySelector('[data-record=only-one]')).not.toBeNull();expect(row.textContent).toContain('decisionTable.state.archived');
 expect(f.records).toHaveBeenLastCalledWith('b',expect.objectContaining({includeArchived:true,limit:200}));
 row.querySelector<HTMLButtonElement>('[data-record]')!.click();await idle(f.editor);expect(f.editor.querySelector('[data-panel]')?.textContent).toContain('archive');
});
it('refreshes blocked decision sessions without a board revision and preserves their original links',async()=>{
 vi.useFakeTimers();const f=await fixture();let blocked=true;
 const reports=vi.fn(async()=>[{id:'conversation',boardId:'b',recordId:'shared',sessionId:'original',resourceId:'/native/original',state:blocked?'blocked':'draft',createdAt:1,code:blocked?'DECISION_SESSION_ERROR_REPORTED':undefined,pendingReports:blocked?[{id:'error',type:'error'}]:[]}]);
 Object.assign(f.service,{recordConversations:reports});
 await f.view.openResource('/board/b/@decision');
 expect(f.editor.querySelector('[data-record=shared]')!.closest('tr')!.dataset.decisionState).toBe('needs-action');
 vi.useFakeTimers();
 try{
  blocked=false;await vi.advanceTimersByTimeAsync(15000);await Promise.resolve();
  expect(f.editor.querySelector('[data-record=shared]')!.closest('tr')!.querySelector('td:nth-child(5)')!.textContent).not.toContain('DECISION_SESSION_ERROR_REPORTED');
  expect(reports).toHaveBeenCalledTimes(2);
 }finally{vi.useRealTimers();}
});
it('routes confirmed decisions to their management task without creating a conversation',async()=>{
 const f=await fixture(),open=vi.fn();Object.assign(f.service,{openRecordCoordination:open});
 await f.service.execute('b',{operationId:'root',expectedRevision:(await f.service.read('b')).revision,command:{type:'create-item',item:{id:'manager',title:'Manage',purpose:'planning',responsibility:'Plan',acceptance:'Checked'},planning:{kind:'coordination',priority:2,dependencies:[],references:[]}}});
 await f.service.execute('b',{operationId:'link-root',expectedRevision:(await f.service.read('b')).revision,command:{type:'link-record',recordId:'shared',itemId:'manager'}});
 await f.service.execute('b',{operationId:'confirm-shared',expectedRevision:(await f.service.read('b')).revision,command:{type:'review-record',recordId:'shared',accept:true}});
 await f.view.openResource('/board/b/@decision');
 const entry=f.editor.querySelector<HTMLAnchorElement>('[data-action=open-decision-task][data-progress-item=manager]')!;
 expect(entry).not.toBeNull();expect(entry.getAttribute('href')).toContain('/board/b/manager');entry.click();await idle(f.editor);
 expect(f.editor.querySelector('[data-panel]')?.textContent).toContain('Manage');expect(open).not.toHaveBeenCalled();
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
 expect(button.parentElement?.textContent).toContain('Scanner implementation');button.click();await idle(f.editor);
 expect(open).toHaveBeenCalledWith('b',expect.objectContaining({itemId:'pending-task'}));expect(f.openSession).toHaveBeenCalledWith('/native/executor');
});

it('opens a healthy execution through its participation entry without creating coordination',async()=>{
 const f=await fixture();
 await f.service.execute('b',{operationId:'manager',expectedRevision:(await f.service.read('b')).revision,command:{type:'create-item',item:{id:'management-root',taskType:'coordination',title:'Manage work',responsibility:'Coordinate',acceptance:'All children accepted'}}});
 await f.service.execute('b',{operationId:'active-task',expectedRevision:(await f.service.read('b')).revision,command:{type:'create-item',item:{id:'active',title:'Active work',responsibility:'Build',acceptance:'Checked',eligiblePrincipals:[{kind:'human',id:'owner'}]},planning:{kind:'task',parentId:'management-root',priority:2,dependencies:[],references:[]}}});
 await f.service.execute('b',{operationId:'link-active',expectedRevision:(await f.service.read('b')).revision,command:{type:'link-record',recordId:'shared',itemId:'active'}});
 await f.service.execute('b',{operationId:'confirm-active',expectedRevision:(await f.service.read('b')).revision,command:{type:'review-record',recordId:'shared',accept:true}});
 const execution=vi.fn(async()=>({current:{sessionId:'actual',resourceId:'/native/actual',state:'running',stale:false,recent:false},history:[]}));
 const coordination=vi.fn();Object.assign(f.service,{executionSession:execution,openRecordCoordination:coordination});
 await f.view.openResource('/board/b/@decision');expect(execution).not.toHaveBeenCalled();
 const entry=f.editor.querySelector<HTMLButtonElement>('[data-action=open-decision-task-session][data-progress-item=active]')!;expect(entry).not.toBeNull();
 entry.click();await vi.waitFor(()=>expect(f.openSession).toHaveBeenCalledWith('/native/actual'));expect(execution).toHaveBeenCalledWith('b','active');
 expect(f.editor.querySelector('[data-action=open-decision-task][data-progress-item=active]')).not.toBeNull();expect(coordination).not.toHaveBeenCalled();
});


it('opens the existing management session directly without a competing coordination action',async()=>{
 const f=await fixture(),open=vi.fn();Object.assign(f.service,{planningSession:async()=>({itemId:'coord',analysisId:'analysis',sessionId:'manager',resourceId:'/native/manager',state:'running',stale:false,recent:false}),openTaskCoordination:open});
 await f.service.execute('b',{operationId:'managed-group',expectedRevision:(await f.service.read('b')).revision,command:{type:'create-item',item:{id:'coord',title:'Management',purpose:'planning',responsibility:'Plan',acceptance:'Checked'},planning:{kind:'coordination',priority:2,dependencies:[],references:[]}}});
 await f.view.openResource('/board/b/coord');await vi.waitFor(()=>expect(f.editor.querySelector('[data-session="/native/manager"]')).not.toBeNull());
 expect(f.editor.querySelector('[data-action=open-task-coordination]')).toBeNull();
 (f.editor.querySelector('[data-session="/native/manager"]') as HTMLElement).click();await idle(f.editor);
 expect(f.openSession).toHaveBeenCalledWith('/native/manager');expect(open).not.toHaveBeenCalled();
});

it('gives discussion reminders their own acknowledgement and never clears them just by opening a Session',async()=>{
 const {conversationAttentionFingerprint}=await import('@nestos/kanban/contracts'),f=await fixture();
 const discussion:any={id:'unconfirmed',boardId:'b',state:'error',code:'OLD_ERROR',createdAt:1,resourceId:'/native/unconfirmed',sessionId:'native'};
 const control=vi.fn(async(_board,request)=>{discussion.attentionDismissal={fingerprint:request.fingerprint,operationId:request.operationId,at:1};});
 Object.assign(f.service,{recordConversations:async()=>[structuredClone(discussion)],controlRecordConversation:control});
 await f.view.openResource('/board/b/@decision');
 const row=()=>f.editor.querySelector('[data-conversation-id=unconfirmed]')!;
 expect(row().querySelector('[data-action=dismiss-conversation-attention]')).not.toBeNull();
 row().querySelector<HTMLButtonElement>('[data-session]')!.click();await idle(f.editor);
 expect(f.openSession).toHaveBeenCalledWith('/native/unconfirmed');expect(control).not.toHaveBeenCalled();
 expect(row().querySelector('[data-decision-attention]')).not.toBeNull();
 row().querySelector<HTMLButtonElement>('[data-action=dismiss-conversation-attention]')!.click();
 await vi.waitFor(()=>expect(control).toHaveBeenCalledWith('b',expect.objectContaining({conversationId:'unconfirmed',action:'dismiss-attention',fingerprint:conversationAttentionFingerprint(discussion)})));
 await idle(f.editor);expect(row().querySelector('[data-decision-attention]')).toBeNull();expect(discussion.state).toBe('error');
 discussion.code='NEW_ERROR';await f.view.openResource('/board/b/@decision');
 expect(row().querySelector('[data-decision-attention]')).not.toBeNull();
});

it('offers retaining an unavailable discussion without cancelling an item or changing its attention',async()=>{
 const f=await fixture(),control=vi.fn();
 Object.assign(f.service,{controlRecordConversation:control,recordConversations:vi.fn(async()=>[{id:'orphan',boardId:'b',state:'error',createdAt:1,resourceId:'/missing/session',unavailable:{kind:'project',code:'DECISION_CONVERSATION_PROJECT_MISSING',cleanupAllowed:true}}])});
 await f.view.openResource('/board/b/@decision');
 f.editor.querySelector<HTMLButtonElement>('[data-action=cleanup-conversation-reference]')!.click();
 await vi.waitFor(()=>expect(document.querySelector('[role=dialog]')).not.toBeNull());
 const cancel=document.querySelector<HTMLButtonElement>('.settings-modal-cancel')!;
 expect(cancel.textContent).toBe('keepConversationReference');cancel.click();
 await idle(f.editor);expect(control).not.toHaveBeenCalled();
 expect(f.editor.querySelector('[data-conversation-id=orphan] [data-decision-attention]')).not.toBeNull();
});

it('defaults to grouped status order and toggles the title column while preserving project filters',async()=>{
 const f=await fixture(),order=()=>[...f.editor.querySelectorAll('[data-record]')].map(row=>row.getAttribute('data-record'));
 expect(f.editor.querySelector('th:nth-child(7)')?.getAttribute('aria-sort')).toBe('none');expect(order()).toEqual(['shared','only-two','only-one']);
 f.editor.querySelector<HTMLButtonElement>('[data-sort=title-asc]')!.click();await idle(f.editor);
 expect(order()).toEqual(['shared','only-two','only-one']);
 f.editor.querySelector<HTMLButtonElement>('[data-sort=title-desc]')!.click();await idle(f.editor);
 expect(order()).toEqual(['only-one','only-two','shared']);expect(f.editor.querySelector('th:first-child')?.getAttribute('aria-sort')).toBe('descending');
 await filter(f,'two');expect(order()).toEqual(['only-two','shared']);
 const next=await fixture();expect(next.editor.querySelector('th:nth-child(3)')?.getAttribute('aria-sort')).toBe('other');
 next.editor.querySelector<HTMLButtonElement>('[data-sort=title-asc]')!.click();await idle(next.editor);
 expect([...next.editor.querySelectorAll('[data-record]')].map(row=>row.getAttribute('data-record'))).toEqual(['shared','only-two','only-one']);
});

it('keeps conversations without a formal decision ID above numbered records for both title directions',async()=>{
 const f=await fixture();Object.assign(f.service,{recordConversations:async()=>[{id:'internal-draft',boardId:'b',title:'Zulu unfinished discussion',state:'draft',resourceId:'/native/draft',createdAt:1}]});
 await f.view.openResource('/board/b/@decision');
 f.editor.querySelector<HTMLButtonElement>('[data-sort=title-asc]')!.click();await idle(f.editor);
 expect(f.editor.querySelector('tbody tr')?.getAttribute('data-conversation-id')).toBe('internal-draft');
 f.editor.querySelector<HTMLButtonElement>('[data-sort=title-desc]')!.click();await idle(f.editor);
 expect(f.editor.querySelector('tbody tr')?.getAttribute('data-conversation-id')).toBe('internal-draft');
 expect([...f.editor.querySelectorAll('[data-record]')].map(row=>row.getAttribute('data-record'))).toEqual(['only-one','only-two','shared']);
});


it('refreshes a rejected stale retry and shows the other window’s planning attempt',async()=>{
 const f=await fixture();
 let serial=0;
 const command=async(value:Parameters<typeof f.service.execute>[1]['command'])=>f.service.execute('b',{operationId:'retry-race-'+ ++serial,expectedRevision:(await f.service.read('b')).revision,command:value});
 await command({type:'create-item',item:{id:'coord',title:'Coordination',responsibility:'Plan',acceptance:'Checked',purpose:'planning'},planning:{kind:'coordination',priority:2,dependencies:[],references:[]}});
 await command({type:'report-analysis',itemId:'coord',operationId:'failure',status:{itemId:'coord',state:'failed'}});
 await f.view.openResource('/board/b/coord');
 await command({type:'retry-analysis',itemId:'coord',retryId:'other-window'});
 const submit=vi.spyOn(f.service,'execute');
 f.editor.querySelector<HTMLButtonElement>('[data-action=retry-analysis]')!.click();
 await idle(f.editor);
 expect(submit).toHaveBeenCalledTimes(1);
 const button=f.editor.querySelector<HTMLButtonElement>('[data-action=retry-analysis]');
 expect(button?.disabled).toBe(true);
 expect(button?.textContent).toBe('planningRetryRunning');
 expect(f.editor.querySelector('[data-panel-error]')?.textContent).toBe('');
 expect((await f.service.item('b','coord')).item.launch?.analysisEpoch).toBe('other-window');
});

it('checks a lost retry receipt and only reads status when the wait reaches thirty seconds',async()=>{
 const f=await fixture();let serial=0;
 const command=async(value:Parameters<typeof f.service.execute>[1]['command'])=>f.service.execute('b',{operationId:'retry-receipt-'+ ++serial,expectedRevision:(await f.service.read('b')).revision,command:value});
 await command({type:'create-item',item:{id:'coord',title:'Coordination',responsibility:'Plan',acceptance:'Checked',purpose:'planning'},planning:{kind:'coordination',priority:2,dependencies:[],references:[]}});
 await command({type:'report-analysis',itemId:'coord',operationId:'failure',status:{itemId:'coord',state:'failed'}});
 await f.view.openResource('/board/b/coord');
 const submit=f.service.execute.bind(f.service),write=vi.spyOn(f.service,'execute');
 write.mockImplementationOnce(async(board,request)=>{
  await submit(board,request);
  throw Object.assign(new Error('Response lost'),{code:'ETIMEOUT',outcome:'unknown'});
 });
 const retry=()=>f.editor.querySelector<HTMLButtonElement>('[data-action=retry-analysis]');
 const refresh=()=>f.editor.querySelector<HTMLButtonElement>('[data-action=refresh-planning-retry]');
 vi.useFakeTimers({toFake:['Date','setTimeout','clearTimeout']});
 try {
  retry()!.click();await idle(f.editor);
  expect(retry()?.textContent).toBe('planningRetryUnknown');
  refresh()!.click();await idle(f.editor);
  expect(retry()?.textContent).toBe('planningRetryRunning');
  expect(refresh()).toBeNull();
  await vi.advanceTimersByTimeAsync(30_000);
  expect(retry()?.disabled).toBe(true);
  expect(f.editor.querySelector('[data-planning-retry] [role=status]')?.textContent).toBe('planningRetryWaiting');
  refresh()!.click();await idle(f.editor);
  expect(write).toHaveBeenCalledTimes(1);
  expect(retry()?.disabled).toBe(true);
 }finally{vi.useRealTimers();}
});
