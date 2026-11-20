// @vitest-environment jsdom
import {afterEach,expect,it,vi} from 'vitest';
import {KanbanWorkbench} from '../src';
const closes:Array<()=>Promise<void>>=[];
afterEach(async()=>{for(const close of closes.splice(0))await close();document.body.replaceChildren();});
async function fixture(sourcePending=false){
 const group={id:'group',number:1,title:'Coordinate',status:sourcePending?'backlog':'completed',revision:3,createdAt:1,updatedAt:2,responsibility:'Original definition',acceptance:'Original criteria',planning:{kind:'coordination',execution:'children',priority:1,dependencies:[],references:[]},externalRefs:[],participants:[],sources:[]};
 const board={id:'b',number:2,title:'Board',items:[group],policy:{},revision:3};
 const resources=[{id:'unknown',title:'Unknown resource',location:'/unknown',version:'',state:'unknown',reasons:['WORKTREE_ASSOCIATION_UNKNOWN'],properties:[],canCleanup:false},{id:'child-tree',title:'Child worktree',location:'/child',version:'v1',state:'retained',reasons:['WORKTREE_TASK_UNFINISHED'],properties:[],canCleanup:false,ownership:'current',owner:{boardId:'b',itemId:'child'}},{id:'ready',title:'Ready worktree',location:'/ready',version:'v2',state:'cleanup-ready',reasons:[],properties:[],canCleanup:true}];
 const workResources=vi.fn(async()=>resources),itemOperations=vi.fn(async()=>({revision:'v',operations:[{id:'accept',label:'Accept',enabled:true,state:'succeeded'}],automatic:{state:'running',stage:'cleanup'}}));
 const navigate=vi.fn(),openTaskCommunication=vi.fn(async()=>({resourceId:'/native/coordination'}));
 const cleanup=vi.fn(async(_board:string,request:any)=>{const row=resources.find(row=>row.id===request.resourceId)!;Object.assign(row,{resolution:{kind:'ignored',operationId:request.operationId,reason:request.reason,actor:{kind:'human',id:'owner'},at:1}});return row;});
 const service={catalog:async()=>[board],currentPrincipal:async()=>({kind:'human',id:'owner'}),item:async()=>({item:group,task:{phase:'completed',actions:[],completion:'children'}}),query:async()=>({revision:3,total:0,items:[],progress:{completed:1,total:1,inProgress:0,waiting:0,cancelled:0}}),workResources,itemOperations,openTaskCommunication,planningSession:async()=>({sessionId:'native',title:'Coordinate',coordination:{state:'succeeded',summary:'Old review request',suggestions:[{itemId:'child',action:'accept',reason:'Old suggestion'}]}})} as any;
 service.cleanupWorkResource=cleanup;
 const recoverTask=vi.fn(async()=>({state:'accepted'}));
 if(sourcePending){
  const task={phase:'waiting-dependency',reason:'SOURCE_HANDOFF_PENDING',actions:[]};
  const child={...group,id:'child',title:'Source',planning:{...group.planning,parentId:'group',execution:'direct'},
   task:{phase:'waiting-input',reason:'SOURCE_HANDOFF_PENDING',waitRevision:4,dispatchId:'attempt',actions:[]},
   issues:[{id:'env',attemptId:'attempt',handler:'parent',deferredChecks:['Exercise integration <safely>']}]};
  service.item=async()=>({item:group,task});
  service.query=async()=>({revision:3,total:1,items:[child],parentTask:task});
  service.taskRecovery=vi.fn(async()=>({revision:'frozen-recovery'}));
  service.recoverTask=recoverTask;
 }
 const editor=document.createElement('main');document.body.append(editor);
 const view=new KanbanWorkbench({service,editor,navigate,selected(){},openSession:async()=>{},initialResource:'/board/b/group',presentation:{text:(key,values)=>key+(values?' '+JSON.stringify(values):''),icons:{more:'',close:'',refreshView:''}}});
 closes.push(()=>view.destroy());await view.start();await vi.waitFor(()=>expect(editor.querySelector('[data-finalization-state=blocked]')).not.toBeNull());
 return {editor,view,workResources,itemOperations,navigate,cleanup,recoverTask};
}
it('shows blocked workspace finalization independently of a completed task without acceptance buttons or expanded historical text',async()=>{
 const f=await fixture(),result=f.editor.querySelector('[data-children]')!,finalization=f.editor.querySelector('[data-group-finalization]')!;
 expect(f.editor.querySelector('[data-participation=coordination] [data-children-progress]')).not.toBeNull();expect(finalization.querySelector('table')).not.toBeNull();
 expect(f.workResources).toHaveBeenCalledExactlyOnceWith('b','group',{inspect:false});
 expect(finalization.querySelector('details[data-work-resources]')).toBeNull();
 expect(finalization.querySelector('[data-work-resource=unknown]')?.textContent).toContain('WORKTREE_ASSOCIATION_UNKNOWN');
 expect(finalization.querySelector<HTMLButtonElement>('[data-work-resource=unknown] [data-action=cleanup-work-resource]')!.disabled).toBe(true);
 expect(finalization.querySelector<HTMLButtonElement>('[data-work-resource=ready] [data-action=cleanup-work-resource]')!.disabled).toBe(false);
 expect(f.editor.querySelector('[data-operation=accept]')).toBeNull();expect(result.querySelector('[data-item=child]')).toBeNull();
 expect(result.querySelector('details')).toBeNull();
 expect(finalization.querySelector('[data-action=open-task-communication]')).not.toBeNull();
});
it('routes another owners worktree to its actual task and rechecks conditions without creating or cleaning a resource',async()=>{
 const f=await fixture();f.editor.querySelector<HTMLButtonElement>('[data-work-resource=child-tree] [data-action=open-decision-task]')!.click();
 await vi.waitFor(()=>expect(f.navigate).toHaveBeenCalledWith('/board/b/child'));
 await vi.waitFor(()=>expect(f.editor.hasAttribute('aria-busy')).toBe(false));
 f.editor.querySelector<HTMLButtonElement>('[data-action=inspect-work-resources]')!.click();await vi.waitFor(()=>expect(f.workResources).toHaveBeenCalledTimes(2));
 expect(f.workResources).toHaveBeenLastCalledWith('b','group',{inspect:true});
});
it('offers ignore for every unresolved resource and separates retained finalization from physical cleanup',async()=>{
 const f=await fixture();
 for(const id of ['unknown','child-tree','ready']){
  f.editor.querySelector<HTMLButtonElement>('[data-work-resource='+id+'] [data-action=ignore-work-resource]')!.click();
  await vi.waitFor(()=>expect(f.editor.hasAttribute('aria-busy')).toBe(false));
 }
 expect(f.cleanup).toHaveBeenCalledTimes(3);expect(f.cleanup.mock.calls.every(([,request])=>request.resolution==='ignore'&&request.itemId===(request.resourceId==='child-tree'?'child':'group'))).toBe(true);
 expect(f.editor.querySelector('[data-finalization-state=completed-retained]')).not.toBeNull();
 expect(f.editor.querySelector('[data-action=ignore-work-resource]')).toBeNull();expect(f.editor.textContent).toContain('workResourceIgnored');
});

it('resumes a child from its management task and displays the real admission response',async()=>{
 const f=await fixture(true),button=()=>f.editor.querySelector<HTMLButtonElement>('[data-action=recover-child-source]');
 await vi.waitFor(()=>expect(button()).not.toBeNull());
 const row=button()!.closest('[data-child-id=child]')!;
 expect(row.querySelector('li')?.textContent).toBe('Exercise integration <safely>');
 button()!.click();
 await vi.waitFor(()=>expect(f.recoverTask).toHaveBeenCalledExactlyOnceWith('b',expect.objectContaining({
   itemId:'child',managementItemId:'group',action:'resume-source',expectedRevision:'frozen-recovery',
 })));
 await vi.waitFor(()=>expect(row.querySelector('[role=status]')?.textContent).toBe('sourceRecoveryAccepted'));
 expect(button()).toBeNull();expect(f.navigate).not.toHaveBeenCalled();
});

it('shows the actionable cleanup failure on the board and registers it only after confirmation',async()=>{
 const management={id:'group',title:'Managed task',status:'backlog',createdAt:1,updatedAt:1,revision:1,
  planning:{kind:'coordination',execution:'children',priority:1,dependencies:[],references:[]},sessionIds:[],
  task:{phase:'waiting-dependency',reason:'GROUP_SETTLEMENT_PENDING',actions:[]},
  delivery:{state:'blocked',stage:'cleanup',scopeId:'repo',retryCleanup:true,code:'SOFTWARE_REPORT_BUDGET_EXCEEDED'}};
 const board={id:'b',title:'Board',revision:1,items:[management],policy:{}};
 const itemOperations=vi.fn(async()=>({revision:'outer',operations:[],scopes:[{id:'repo',view:{revision:'fresh-rev',
  operations:[{id:'merge',runAction:'cleanup',enabled:true,state:'failed'}]}}]}));
 const runItemOperation=vi.fn(async()=>{
  Object.assign(management.delivery,{state:'running',retryCleanup:false,code:undefined});
  return {revision:'registered',operations:[]};
 });
 const service={catalog:async()=>[board],currentPrincipal:async()=>({kind:'human',id:'owner'}),query:async()=>({revision:1,total:1,items:[management]}),itemOperations,runItemOperation} as any;
 const editor=document.createElement('main');document.body.append(editor);
 const view=new KanbanWorkbench({service,editor,selected(){},openSession:async()=>{},initialResource:'/board/b',presentation:{text:key=>key,icons:{more:'',close:'',refreshView:''}}});
 closes.push(()=>view.destroy());await view.start();
 const card=editor.querySelector('[data-item-card=group]')!;
 expect(card.querySelector('[data-task-label]')?.textContent).toBe('deliveryCleanupFailed');
 expect(card.textContent).not.toContain('GROUP_SETTLEMENT_PENDING');
 card.querySelector<HTMLButtonElement>('[data-action=retry-card-cleanup]')!.click();
 await vi.waitFor(()=>expect(document.querySelector('.settings-modal-overlay.show')).not.toBeNull());
 expect(runItemOperation).not.toHaveBeenCalled();
 document.querySelector<HTMLButtonElement>('.settings-modal-overlay.show .settings-modal-confirm')!.click();
 await vi.waitFor(()=>expect(runItemOperation).toHaveBeenCalledExactlyOnceWith('b',expect.objectContaining({
  itemId:'group',scopeId:'repo',expectedRevision:'fresh-rev',action:'cleanup',
 })));
 await vi.waitFor(()=>expect(editor.querySelector('[data-item-card=group] [data-task-label]')?.textContent).toBe('deliveryCleanupRunning'));
});
