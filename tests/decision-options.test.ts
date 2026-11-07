import {kanbanVerificationOptions} from '@nestos/kanban/contracts';
// @vitest-environment jsdom
import {expect,it} from 'vitest';
import {logForm,recordDetail} from '../src/context-view';
import {formCommand} from '../src/commands';
import {executionSessionView} from '../src/session-view';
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
