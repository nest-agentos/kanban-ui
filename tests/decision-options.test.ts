import {kanbanVerificationOptions} from '@nestos/kanban/contracts';
// @vitest-environment jsdom
import {expect,it} from 'vitest';
import {logForm,recordDetail} from '../src/context-view';
import {formCommand} from '../src/commands';
import {executionSessionView} from '../src/session-view';
import {decisionResourcesForm,syncDecisionResources,selectedDecisionResources,resourceSummary} from '../src/decision-resources';
const ui={text:(key:string)=>key,icons:{refreshView:'',more:'',close:''}};
const board={id:'development',items:[]} as any;
it.each([['source','source'],['release','release'],['build','build'],['quick','quick'],['full','full']])('displays saved %s preferences without offering a manual decision form', (mode,label)=>{
 const preferences=kanbanVerificationOptions(mode as never),root=document.createElement('div');
 root.innerHTML=recordDetail(ui,{...preferences,id:'decision',kind:'decision',title:'Decision',content:'Scope',rationale:'Reason',itemIds:[],sources:[],externalRefs:[],status:'draft',author:{id:'owner'},createdAt:1,origin:'manual'} as any,board);
 expect(root.textContent).toContain('verificationMode.'+label);expect(root.querySelector('[name=verificationMode]')).toBeNull();
 root.innerHTML=logForm(ui,board);expect(root.querySelector('[name=verificationMode]')).toBeNull();
});
it('rejects the obsolete manual decision submission route',()=>{
 const data=new FormData();data.set('kind','decision');
 expect(()=>formCommand('record',data,board)).toThrowError(expect.objectContaining({code:'DECISION_SESSION_REQUIRED'}));
});
it('offers a single enter-session action in task details with the original resource identity',()=>{
 const root=document.createElement('div');root.innerHTML=executionSessionView(ui,{current:{sessionId:'node',resourceId:'/native/original',state:'idle',stale:false,recent:false},history:[]} as any,false,id=>'#/workbench/'+encodeURIComponent(id));
 const links=root.querySelectorAll('[data-session]');expect(links).toHaveLength(1);
 expect(links[0].textContent).toBe('enterSession');expect(links[0].getAttribute('data-session')).toBe('/native/original');
 expect(root.textContent).toContain('sessionState.idle');
});
it('selects one primary project and only allows secondary projects from its Cell',()=>{
 const root=document.createElement('div'),reference=(id:string)=>({system:'projects',id});
 root.innerHTML=decisionResourcesForm(ui,[{reference:reference('one'),label:'<One>',group:'a'},{reference:reference('two'),label:'Two',group:'a'},{reference:reference('three'),label:'Three',group:'b'}]);
 syncDecisionResources(root);const inputs=[...root.querySelectorAll<HTMLInputElement>('[name=decisionResource]')];
 expect(inputs.map(row=>row.disabled)).toEqual([true,false,true]);expect(root.querySelector('one')).toBeNull();inputs[1].checked=true;
 expect(selectedDecisionResources(new FormData(root.querySelector('form')!))).toEqual({primaryResource:reference('one'),resources:[reference('one'),reference('two')]});
 const primary=root.querySelector<HTMLSelectElement>('[name=primaryResource]')!;primary.selectedIndex=2;syncDecisionResources(root);
 expect(inputs.map(row=>row.disabled)).toEqual([true,true,true]);expect(inputs[1].checked).toBe(false);
 expect(selectedDecisionResources(new FormData(root.querySelector('form')!))).toEqual({primaryResource:reference('three'),resources:[reference('three')]});
});
it('shows project ownership in summaries without exposing other internal references',()=>{
 const root=document.createElement('div');root.innerHTML=resourceSummary({...ui,resourceLabel:ref=>ref.system==='project'?ref.id:undefined},[{system:'project',id:'<main>'},{system:'native',id:'internal'}]);
 expect(root.textContent).toContain('<main>');expect(root.textContent).not.toContain('internal');expect(root.querySelector('main')).toBeNull();
});
it('places the named decision failure at the bottom with its coordination task and safe cause',()=>{
 const root=document.createElement('div');root.innerHTML=recordDetail(ui,{id:'decision',kind:'decision',title:'Extract scanner',content:'Scope',rationale:'Reason',itemIds:['coord'],sources:[],status:'confirmed',author:{id:'owner'},createdAt:1,origin:'manual'} as any,board,[{id:'run',recordId:'decision',recordRevision:1,boardId:board.id,itemIds:['coord'],stage:'planning',state:'blocked',code:'GIT_RELATIVE_WORKTREES_UNSUPPORTED',createdAt:1,updatedAt:2}]);
 const section=root.querySelector('[data-decision-failures]')!;expect(root.lastElementChild?.hasAttribute('data-decision-reports')).toBe(true);expect(root.lastElementChild?.previousElementSibling).toBe(section);expect(section.textContent).toContain('Extract scanner');expect(section.textContent).toContain('GIT_RELATIVE_WORKTREES_UNSUPPORTED');expect(section.querySelector('[data-item=coord]')).not.toBeNull();
});
it('shows a known Git preparation cause and explains that opening a Session does not retry planning',async()=>{
 const {itemOverview}=await import('../src/item-overview'),presentation={...ui,text:(key:string)=>key==='errors.GIT_BASE_READ_FAILED'?'Cell Git baseline read failed':key};
 const root=document.createElement('div');root.innerHTML=itemOverview(presentation,{id:'coord',purpose:'planning',createdAt:1,updatedAt:1,planning:{kind:'coordination'},analysis:{state:'failed',code:'GIT_BASE_READ_FAILED'}} as any,{phase:'error',reason:'GIT_BASE_READ_FAILED'} as any,[]);
 expect(root.textContent).toContain('Cell Git baseline read failed');expect(root.textContent).not.toContain('taskReason.DIAGNOSTIC_REQUIRED');expect(root.textContent).toContain('planningEnvironmentRetryHelp');
});
