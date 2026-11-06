// @vitest-environment jsdom
import {expect,it} from 'vitest';
import {recordForm,recordDetail} from '../src/context-view';
import {formCommand} from '../src/commands';
import {executionSessionView} from '../src/session-view';
const ui={text:(key:string)=>key,icons:{refreshView:'',more:'',close:''}};
const board={id:'development',items:[]} as any;
it('submits explicit choices from the decision form and displays the saved preferences',()=>{
 const root=document.createElement('div');root.innerHTML=recordForm(ui,'decision',board);
 const form=root.querySelector('form')!;
 expect((form.elements.namedItem('verificationMode') as HTMLSelectElement).value).toBe('quick');
 (form.elements.namedItem('verificationMode') as HTMLSelectElement).value='source';
 expect(form.elements.namedItem('deliveryMode')).toBeNull();expect(form.elements.namedItem('automaticCompletion')).toBeNull();
 const command=formCommand('record',new FormData(form),board,undefined,'decision') as any;
 expect(command.record).toMatchObject({verificationLevel:'none',deliveryMode:'source',completion:'automatic'});
 root.innerHTML=recordDetail(ui,{...command.record,status:'draft',author:{id:'owner'},createdAt:1,origin:'manual'} as any,board);
 expect(root.textContent).toContain('verificationMode.source');
 root.innerHTML=recordForm(ui,'log',board);expect(root.querySelector('[name=verificationMode]')).toBeNull();
});
it('offers a single enter-session action in task details with the original resource identity',()=>{
 const root=document.createElement('div');root.innerHTML=executionSessionView(ui,{current:{sessionId:'node',resourceId:'/native/original',state:'idle',stale:false,recent:false},history:[]} as any,false,id=>'#/workbench/'+encodeURIComponent(id));
 const links=root.querySelectorAll('[data-session]');expect(links).toHaveLength(1);
 expect(links[0].textContent).toBe('enterSession');expect(links[0].getAttribute('data-session')).toBe('/native/original');
 expect(root.textContent).toContain('sessionState.idle');
});

it('offers no-verification replacement and preserves it in decision details',()=>{
 const root=document.createElement('div');root.innerHTML=recordForm(ui,'decision',board);const form=root.querySelector('form')!;
 (form.elements.namedItem('verificationMode') as HTMLSelectElement).value='release';
 const command=formCommand('record',new FormData(form),board,undefined,'decision') as any;
 expect(command.record).toMatchObject({verificationLevel:'none',deliveryMode:'release',completion:'automatic'});
 root.innerHTML=recordDetail(ui,{...command.record,status:'draft',author:{id:'owner'},createdAt:1,origin:'manual'} as any,board);
 expect(root.textContent).toContain('verificationMode.release');expect(root.textContent).not.toContain('verificationMode.build');
});
