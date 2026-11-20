// @vitest-environment jsdom
import {afterEach,expect,it,vi} from 'vitest';
import {KanbanWorkbench} from '../src';
const releases:Array<()=>Promise<void>>=[];
afterEach(async()=>{for(const close of releases.splice(0))await close();vi.useRealTimers();document.body.replaceChildren();});
async function fixture(seed=false){
 const record={id:'decision',kind:'decision',title:'Delivery',status:'confirmed',createdAt:1,updatedAt:2,itemIds:[],sessionIds:[],progress:{state:'waiting',lastActivityAt:2}};
 const boards=[{id:'b',number:1,title:'Board',items:[],revision:1,members:[],scope:{kind:'system'},policy:{}}];
 const page={revision:1,total:1,items:[record],decisionRows:[{kind:'record',value:record}],attentionTotal:0};
 const decisionSnapshot=vi.fn(async(_board:string,query:any)=>({page,dependencyBoards:['delivery'],boards:query.sections.includes('catalog')?boards:undefined,resources:query.sections.includes('projects')?[]:undefined,observedAt:3}));
 const service={decisionSnapshot,records:vi.fn(),recordConversations:vi.fn(),recordResources:vi.fn(),catalog:vi.fn()},catalogPrepared=vi.fn();
 const editor=document.createElement('main');document.body.append(editor);
 const initialDecision=seed?{boardId:'b',query:{sort:'title-asc',attentionOnly:false,archived:false,sections:['page','catalog','projects'],locale:navigator.language},value:{page,boards,resources:[],observedAt:3}}:undefined;
 const view=new KanbanWorkbench({initialDecision:initialDecision as never,editor,service:service as never,catalogPrepared,initialResource:'/board/b/@decision',selected:vi.fn(),openSession:vi.fn(),presentation:{text:key=>key,icons:{close:'',refreshView:'',more:''}}});
 releases.push(()=>view.dispose());await view.start();return {view,editor,service,catalogPrepared,page};
}
it('renders one composed response and requests only page facts during periodic reconciliation',async()=>{
 vi.useFakeTimers();const f=await fixture();
 expect(f.service.decisionSnapshot).toHaveBeenCalledExactlyOnceWith('b',expect.objectContaining({sections:['page','catalog','projects']}));
 expect(f.editor.querySelector('[data-record=decision]')).not.toBeNull();expect(f.catalogPrepared).toHaveBeenCalledOnce();
 await vi.advanceTimersByTimeAsync(15000);
 expect(f.service.decisionSnapshot).toHaveBeenCalledTimes(2);expect(f.service.decisionSnapshot.mock.calls[1][1].sections).toEqual(['page']);
 for(const method of ['records','recordConversations','recordResources','catalog'] as const)expect(f.service[method]).not.toHaveBeenCalled();
});
it('coalesces a same-turn event burst into one fresh composed read',async()=>{
 const f=await fixture();f.view.invalidateFromEvents();f.view.invalidateFromEvents();f.view.invalidateFromEvents();
 await vi.waitFor(()=>expect(f.service.decisionSnapshot).toHaveBeenCalledTimes(2));
 await Promise.resolve();expect(f.service.decisionSnapshot).toHaveBeenCalledTimes(2);
});

it('consumes the matching bootstrap response once and uses a fresh query after invalidation',async()=>{
 const f=await fixture(true);expect(f.editor.querySelector('[data-record=decision]')).not.toBeNull();expect(f.service.decisionSnapshot).not.toHaveBeenCalled();
 f.view.invalidateFromEvents();await vi.waitFor(()=>expect(f.service.decisionSnapshot).toHaveBeenCalledOnce());
});

it('refreshes page rows and projects without repeating the board directory read',async()=>{
 const f=await fixture();
 f.editor.querySelector<HTMLButtonElement>('[data-titlebar-action][data-action=refresh]')!.click();
 await vi.waitFor(()=>expect(f.service.decisionSnapshot).toHaveBeenCalledTimes(2));
 expect(f.service.decisionSnapshot.mock.calls[1][1].sections).toEqual(['page','projects']);
 expect(f.catalogPrepared).toHaveBeenCalledOnce();
});

it('refreshes a dependent decision with one rows-only snapshot and keeps the catalog',async()=>{
 const f=await fixture(),value={...f.page.items[0],progress:{state:'needs-action',lastActivityAt:3}};
 expect(f.view.showsDecisionFromBoard('delivery')).toBe(true);
 expect(f.view.showsDecisionFromBoard('unrelated')).toBe(false);
 f.service.decisionSnapshot.mockResolvedValueOnce({page:{...f.page,items:[value],decisionRows:[{kind:'record',value}]},
    dependencyBoards:['delivery'],boards:undefined,resources:undefined,observedAt:4});
 f.view.setVisible(false);
 f.view.invalidateFromEvents(true);
 await Promise.resolve();expect(f.service.decisionSnapshot).toHaveBeenCalledOnce();
 f.view.setVisible(true);
 await vi.waitFor(()=>expect(f.editor.querySelector('[data-decision-row]')?.getAttribute('data-decision-state')).toBe('needs-action'));
 expect(f.service.decisionSnapshot).toHaveBeenCalledTimes(2);
 expect(f.service.decisionSnapshot.mock.calls[1][1].sections).toEqual(['page']);
 expect(f.catalogPrepared).toHaveBeenCalledOnce();
});
