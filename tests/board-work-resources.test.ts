// @vitest-environment jsdom
import {afterEach,expect,it,vi} from 'vitest';
import {mountKanban} from '../src';
const close:Array<()=>Promise<void>>=[];
afterEach(async()=>{for(const fn of close.splice(0))await fn();document.body.replaceChildren();});
async function fixture(){
 const root=document.createElement('div');document.body.append(root);
 const row={id:'tree',itemId:'child',title:'work/tree',location:'/workspace/tree',state:'associated',properties:[],reasons:[],version:'',canCleanup:false,project:{id:'p',label:'Project'},task:{id:'child',number:2,title:'Build',taskType:'execution',status:'completed',phase:'completed'},coordinationTask:{id:'group',number:1,title:'Coordinate',taskType:'coordination',status:'open',phase:'running',progress:{completed:1,total:2}}};
 let cleaned=false;const query=vi.fn(async()=>{throw new Error('Unused task page');}),boardWorkResources=vi.fn(async()=>({items:cleaned?[]:[structuredClone(row)],total:cleaned?0:1}));
 const inspect=vi.fn(async()=>[{...row,canCleanup:true,state:'cleanup-ready',version:'version-1'}]);
 const cleanup=vi.fn(async()=>{cleaned=true;return {...row,state:'cleaned'};});
 const navigate=vi.fn(),service={catalog:async()=>[{id:'b',number:2,title:'Board',items:[],policy:{}}],currentPrincipal:async()=>({kind:'human',id:'owner'}),query,boardWorkResources,workResources:inspect,cleanupWorkResource:cleanup};
 const view=await mountKanban(root,{service:service as any,presentation:{text:key=>key,icons:{more:'',close:'',refreshView:''}},openSession:async()=>{},selected(){},navigate,initialResource:'/board/b/@worktrees'});close.push(()=>view.destroy());
 return {root,view,query,boardWorkResources,inspect,cleanup,navigate};
}
async function idle(root:HTMLElement){await vi.waitFor(()=>expect(root.querySelector('main')?.hasAttribute('aria-busy')??root.hasAttribute('aria-busy')).toBe(false));}
it('loads the worktree tab without loading a task page or inspecting remote Git, and links both task roles',async()=>{
 const f=await fixture();expect(f.query).not.toHaveBeenCalled();expect(f.inspect).not.toHaveBeenCalled();expect(f.boardWorkResources).toHaveBeenCalledOnce();
 expect(f.root.textContent).toContain('KBT-2-2');expect(f.root.textContent).toContain('KBC-2-1');expect(f.root.textContent).toContain('1/2');expect(f.view.getActiveResourceId()).toBe('/board/b/@worktrees');
 f.root.querySelector<HTMLAnchorElement>('[data-item=group]')!.click();await idle(f.root);expect(f.navigate).toHaveBeenCalledWith('/board/b/group');
});
it('inspects one resource and cleans it with its real owner and the inspected version',async()=>{
 const f=await fixture();f.root.querySelector<HTMLButtonElement>('[data-action=inspect-board-work-resource]')!.click();await idle(f.root);
 expect(f.inspect).toHaveBeenCalledWith('b','child',{inspect:true,resourceId:'tree'});
 f.root.querySelector<HTMLButtonElement>('[data-action=cleanup-work-resource]')!.click();await vi.waitFor(()=>expect(document.querySelector('.settings-modal-confirm')).not.toBeNull());document.querySelector<HTMLButtonElement>('.settings-modal-confirm')!.click();await idle(f.root);
 expect(f.cleanup).toHaveBeenCalledWith('b',expect.objectContaining({itemId:'child',resourceId:'tree',version:'version-1',operationId:expect.any(String)}));expect(f.root.textContent).toContain('emptyWorktrees');
});
