import {kanbanVerificationOptions} from '@nestos/kanban/contracts';
// @vitest-environment jsdom
import {expect,it} from 'vitest';
import {logForm,recordDetail} from '../src/context-view';
import {formCommand} from '../src/commands';
import {decisionActions} from '../src/decision-actions';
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
 const root=document.createElement('div');root.innerHTML=executionSessionView(ui,{current:{sessionId:'node',resourceId:'/native/original',state:'idle',stale:false,recent:false},history:[]} as any,id=>'#/workbench/'+encodeURIComponent(id));
 const links=root.querySelectorAll('[data-session]');expect(links).toHaveLength(1);
 expect(links[0].getAttribute('aria-label')).toBe('enterSession');expect(links[0].textContent).toBe('');expect(links[0].getAttribute('data-session')).toBe('/native/original');
 expect(links[0].getAttribute('title')).toContain('sessionState.idle');expect(root.querySelector('form')).toBeNull();
});
it('selects one primary project and only allows secondary projects from its Cell',()=>{
 const root=document.createElement('div'),reference=(id:string)=>({system:'projects',id});
 root.innerHTML=decisionResourcesForm(ui,[{reference:reference('one'),label:'<One>',group:'a'},{reference:reference('two'),label:'Two',group:'a'},{reference:reference('three'),label:'Three',group:'b'}]);
 syncDecisionResources(root);const inputs=[...root.querySelectorAll<HTMLInputElement>('[name=decisionResource]')];
 expect(inputs.map(row=>row.closest('label')!.hidden)).toEqual([true,false,false]);
 expect(inputs[2].closest('label')!.querySelector<HTMLElement>('[data-resource-unavailable]')!.hidden).toBe(false);
 expect(inputs.map(row=>row.disabled)).toEqual([true,false,true]);expect(root.querySelector('one')).toBeNull();inputs[1].checked=true;
 expect(selectedDecisionResources(new FormData(root.querySelector('form')!))).toEqual({primaryResource:reference('one'),resources:[reference('one'),reference('two')]});
 const primary=root.querySelector<HTMLSelectElement>('[name=primaryResource]')!;primary.selectedIndex=2;syncDecisionResources(root);
 expect(inputs.map(row=>row.closest('label')!.hidden)).toEqual([false,false,true]);
 expect(inputs.map(row=>row.disabled)).toEqual([true,true,true]);expect(inputs[1].checked).toBe(false);
 expect(selectedDecisionResources(new FormData(root.querySelector('form')!))).toEqual({primaryResource:reference('three'),resources:[reference('three')]});
 primary.selectedIndex=1;syncDecisionResources(root);expect(inputs[0].disabled).toBe(false);inputs[0].click();
 expect(selectedDecisionResources(new FormData(root.querySelector('form')!))).toEqual({primaryResource:reference('two'),resources:[reference('two'),reference('one')]});
});
it('shows project ownership in summaries without exposing other internal references',()=>{
 const root=document.createElement('div');root.innerHTML=resourceSummary({...ui,resourceLabel:ref=>ref.system==='project'?ref.id:undefined},[{system:'project',id:'<main>'},{system:'native',id:'internal'}]);
 expect(root.textContent).toContain('<main>');expect(root.textContent).not.toContain('internal');expect(root.querySelector('main')).toBeNull();
});
it('places decision failure near the primary entry with its affected task and Session',()=>{
 const root=document.createElement('div');root.innerHTML=recordDetail(ui,{id:'decision',kind:'decision',title:'Extract scanner',content:'Scope',rationale:'Reason',itemIds:['coord'],sources:[],status:'confirmed',author:{id:'owner'},createdAt:1,origin:'manual'} as any,board,[{id:'run',recordId:'decision',recordRevision:1,boardId:board.id,itemIds:['coord'],stage:'planning',state:'blocked',code:'GIT_RELATIVE_WORKTREES_UNSUPPORTED',createdAt:1,updatedAt:2}]);
 const section=root.querySelector('[data-decision-failures]')!;
 expect(section.compareDocumentPosition(root.querySelector('.kanban__prose')!)&Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
 expect(section.textContent).toContain('Extract scanner');expect(section.textContent).toContain('GIT_RELATIVE_WORKTREES_UNSUPPORTED');
 expect(section.querySelector('[data-action=open-decision-task][data-progress-item=coord]')).not.toBeNull();
 expect(section.querySelector('[data-action=open-decision-task-session][data-progress-item=coord]')).not.toBeNull();
});
it('shows a concrete Git preparation cause without a generic instruction paragraph',async()=>{
 const {itemOverview}=await import('../src/item-overview'),presentation={...ui,text:(key:string)=>key==='errors.GIT_BASE_READ_FAILED'?'Cell Git baseline read failed':key};
 const root=document.createElement('div');root.innerHTML=itemOverview(presentation,{id:'coord',purpose:'planning',createdAt:1,updatedAt:1,planning:{kind:'coordination'},analysis:{state:'failed',code:'GIT_BASE_READ_FAILED'}} as any,{phase:'error',reason:'GIT_BASE_READ_FAILED'} as any,[]);
 expect(root.textContent).toContain('Cell Git baseline read failed');expect(root.textContent).not.toContain('taskReason.DIAGNOSTIC_REQUIRED');expect(root.textContent).not.toContain('planningEnvironmentRetryHelp');
});
it('uses resource catalog names for generic ownership summaries and keeps unknown namespaces out',()=>{
 const root=document.createElement('div');root.innerHTML=resourceSummary(ui,[{system:'project',id:'primary'},{system:'internal',id:'secret'}],[{reference:{system:'project',id:'primary'},label:'Project name'}]);
 expect(root.textContent).toBe('Project name');expect(root.textContent).not.toContain('resourceProjects');expect(root.textContent).not.toContain('secret');
});

it('offers only recurring execution when creating from the loop tree', () => {
 const root = document.createElement('div');
 root.innerHTML = decisionResourcesForm(ui, [{reference:{system:'projects',id:'one'},label:'One'}], false, undefined, [], true);
 syncDecisionResources(root);
 const modes = [...root.querySelectorAll<HTMLInputElement>('input[name=decisionRunMode]')];
 expect(modes.map(option => option.value)).toEqual(['once', 'recurring'].filter(v => modes.some(m => m.value === v)));
 expect(modes.map(option => option.value)).toEqual(['recurring']);
 expect(root.querySelector<HTMLFieldSetElement>('[data-recurrence-fields]')!.disabled).toBe(false);
});

it('keeps the workbench source project as primary while retaining other eligible project selections', () => {
 const root = document.createElement('div');
 const reference = (id: string) => ({system:'nestos-remote-project',id});
 root.innerHTML = decisionResourcesForm(ui, [
  {reference:reference('other'),label:'Other',group:'cell'},
  {reference:reference('source'),label:'Source',group:'cell'},
 ],false,reference('source'),[],true,true);
 syncDecisionResources(root);
 const form = root.querySelector('form')!;
 expect(root.querySelector<HTMLSelectElement>('[name=primaryResource]')?.options).toHaveLength(1);
 expect(selectedDecisionResources(new FormData(form)).primaryResource).toEqual(reference('source'));
 expect(root.querySelector<HTMLInputElement>('[name=decisionRunMode]')?.value).toBe('recurring');
});

it('preselects an available host default and preserves an explicit empty or alternative selection',()=>{
 const root=document.createElement('div'),host={...ui,defaultDecisionModuleId:'software-development'};
 const projects=[{reference:{system:'project',id:'one'},label:'One'}];
 const modules=[{id:'software-development',label:'Software',revision:'1'},{id:'alternative',label:'Alternative',revision:'1'}];
 const render=(catalog=modules,selected?:string[])=>{
  root.innerHTML=decisionResourcesForm(host,projects,false,undefined,catalog,false,false,selected);
 };
 const selection=()=>selectedDecisionResources(new FormData(root.querySelector('form')!)).moduleIds;
 render(modules.slice(1));expect(selection()).toEqual([]);
 render();expect(selection()).toEqual(['software-development']);
 root.querySelector<HTMLInputElement>('[value=software-development]')!.click();
 render(modules,selection());expect(selection()).toEqual([]);
 root.querySelector<HTMLInputElement>('[value=alternative]')!.click();
 render(modules,selection());expect(selection()).toEqual(['alternative']);
});

it('offers a manual-start choice and keeps the explicit Start action after confirmation',()=>{
 const root=document.createElement('div');
 root.innerHTML=decisionResourcesForm(ui,[{reference:{system:'projects',id:'one'},label:'One'}]);
 const once=root.querySelector<HTMLInputElement>('input[name=decisionRunMode][value=once]')!;
 const manual=root.querySelector<HTMLInputElement>('input[name=decisionRunMode][value=manual]')!;
 expect(once.checked).toBe(true);manual.checked=true;syncDecisionResources(root);
 expect(root.querySelector('.kanban__form-advanced')).toBeNull();
 expect(root.querySelector<HTMLFieldSetElement>('[data-recurrence-fields]')?.disabled).toBe(true);
 root.innerHTML=decisionActions(ui,{id:'record',kind:'decision',status:'confirmed',manualStart:true} as never,[],true);
 expect(root.querySelector('[data-action=run-record]')).not.toBeNull();
});
