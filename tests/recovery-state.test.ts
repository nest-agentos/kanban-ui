// @vitest-environment jsdom
import {expect,it} from 'vitest';
import {recoveryView} from '../src/recovery';
const ui={text:(key:string)=>key,icons:{}} as any;
it('shows unresolved issue identities and a direct original-session link for a live blocker',()=>{
 const root=document.createElement('div');root.innerHTML=recoveryView(ui,{state:'blocked',pendingIssueIds:['registration-error'],itemId:'task',revision:'r',resourceId:'/native/original',related:[],canRetry:false,canSelectCurrentVersion:false});
 expect(root.textContent).toContain('blockedSessionHelp');expect(root.textContent).toContain('registration-error');
 expect(root.querySelector('[data-session="/native/original"]')).not.toBeNull();
 expect(root.textContent).not.toContain('recoveryHelp');expect(root.querySelector('[data-action=recovery-session]')).toBeNull();expect(root.querySelector('[data-action=recovery-fix]')).toBeNull();
});
it('preserves formal recovery actions for a settled failure',()=>{
 const root=document.createElement('div');root.innerHTML=recoveryView(ui,{itemId:'task',revision:'r',resourceId:'/native/original',related:[],canRetry:true,canSelectCurrentVersion:false});
 expect(root.textContent).toContain('recoveryHelp');expect(root.querySelector('[data-action=recovery-session]')).not.toBeNull();expect(root.querySelector('[data-action=recovery-retry]')).not.toBeNull();
});
