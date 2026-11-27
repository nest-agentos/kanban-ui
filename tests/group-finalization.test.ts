// @vitest-environment jsdom
import {afterEach,expect,it,vi} from 'vitest';
import {KanbanWorkbench} from '../src';
import {finalizationStatus} from '../src/group-finalization';
const closes:Array<()=>Promise<void>>=[];
afterEach(async()=>{for(const close of closes.splice(0))await close();document.body.replaceChildren();});
async function fixture(){
 const group={id:'group',number:1,title:'Coordinate',status:'completed',revision:3,createdAt:1,updatedAt:2,responsibility:'Original definition',acceptance:'Original criteria',planning:{kind:'coordination',execution:'children',priority:1,dependencies:[],references:[]},externalRefs:[],participants:[],sources:[]};
 const board={id:'b',number:2,title:'Board',items:[group],policy:{},revision:3};
 const resources=[{id:'unknown',title:'Unknown resource',location:'/unknown',version:'',state:'unknown',reasons:['WORKTREE_ASSOCIATION_UNKNOWN'],properties:[],canCleanup:false},{id:'child-tree',title:'Child worktree',location:'/child',version:'v1',state:'retained',reasons:['WORKTREE_TASK_UNFINISHED'],properties:[],canCleanup:false,ownership:'current',owner:{boardId:'b',itemId:'child'}},{id:'ready',title:'Ready worktree',location:'/ready',version:'v2',state:'cleanup-ready',reasons:[],properties:[],canCleanup:true}];
 const workResources=vi.fn(async()=>resources),itemOperations=vi.fn(async()=>({revision:'v',operations:[{id:'accept',label:'Accept',enabled:true,state:'succeeded'}],automatic:{state:'running',stage:'cleanup'}}));
 const navigate=vi.fn(),openTaskCommunication=vi.fn(async()=>({resourceId:'/native/coordination'}));
 const cleanup=vi.fn(async(_board:string,request:any)=>{const row=resources.find(row=>row.id===request.resourceId)!;Object.assign(row,{resolution:{kind:'ignored',operationId:request.operationId,reason:request.reason,actor:{kind:'human',id:'owner'},at:1}});return row;});
 const service={catalog:async()=>[board],currentPrincipal:async()=>({kind:'human',id:'owner'}),item:async()=>({item:group,task:{phase:'completed',actions:[],completion:'children'}}),query:async()=>({revision:3,total:0,items:[],progress:{completed:1,total:1,inProgress:0,waiting:0,cancelled:0}}),workResources,itemOperations,openTaskCommunication,planningSession:async()=>({sessionId:'native',title:'Coordinate',coordination:{state:'succeeded',summary:'Old review request',suggestions:[{itemId:'child',action:'accept',reason:'Old suggestion'}]}})} as any;
 service.cleanupWorkResource=cleanup;
 const editor=document.createElement('main');document.body.append(editor);
 const view=new KanbanWorkbench({service,editor,navigate,selected(){},openSession:async()=>{},initialResource:'/board/b/group',presentation:{text:(key,values)=>key+(values?' '+JSON.stringify(values):''),icons:{more:'',close:'',refreshView:''}}});
 closes.push(()=>view.destroy());await view.start();await vi.waitFor(()=>expect(editor.querySelector('[data-finalization-state=blocked]')).not.toBeNull());
 return {editor,view,workResources,itemOperations,navigate,cleanup};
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
it('shows a repository delivery waiting for its target in the group finalization summary',()=>{
 const ui={text:(key:string)=>key} as Parameters<typeof finalizationStatus>[0];
 const view={revision:'v',operations:[],scopes:[{id:'repo',label:'Repository',contributors:[],view:{revision:'v',operations:[],
  automatic:{state:'running' as const,stage:'analyze',waitingForTarget:true}}}]};
 expect(finalizationStatus(ui,view,[])).toContain('data-finalization-state="waiting-target">automaticWaitingTarget');
 view.scopes[0].view.automatic.waitingForTarget=false;
 expect(finalizationStatus(ui,view,[])).toContain('data-finalization-state="pending"');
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
