// @vitest-environment jsdom
import {expect,it} from 'vitest';
import {recoveryView} from '../src/recovery';
const ui={text:(key:string)=>key,icons:{}} as any;
it('shows the reason and original-session link for a live blocker',()=>{
 const root=document.createElement('div');root.innerHTML=recoveryView(ui,{state:'blocked',pendingIssueIds:['registration-error'],itemId:'task',revision:'r',resourceId:'/native/original',related:[],canRetry:false,canSelectCurrentVersion:false},undefined,false,false,
  {issues:[{id:'registration-error',attemptId:'original',type:'error',summary:'Repository registration failed',handler:'self'}],canFix:true,canReply:true});
 expect(root.textContent).toContain('Repository registration failed');expect(root.textContent).not.toContain('registration-error');
 expect(root.querySelector('[data-session="/native/original"]')).not.toBeNull();
 const form=root.querySelector<HTMLFormElement>('[data-form="task-reply"]')!;
 const data=new FormData(form);expect(data.get('attemptId')).toBe('original');expect(data.get('replyTo')).toBe('registration-error');
 expect(root.textContent).not.toContain('recoveryHelp');expect(root.querySelector('[data-action=recovery-session]')).toBeNull();expect(root.querySelector('[data-action=recovery-fix]')).toBeNull();
});
it('shows the concrete blocker and management repair action when additional work is needed',()=>{
 const root=document.createElement('div');
 root.innerHTML=recoveryView(ui,{state:'blocked',pendingIssueIds:['missing-delivery'],itemId:'task',revision:'r',resourceId:'/native/original',
  related:[],canRetry:false,canSelectCurrentVersion:false},undefined,false,false,
  {issues:[{id:'missing-delivery',attemptId:'original',type:'error',summary:'No implementation or acceptance evidence',handler:'parent'}],canFix:true});
 expect(root.textContent).toContain('No implementation or acceptance evidence');
 expect(root.querySelector('[data-action=task-fix]')).not.toBeNull();
 expect(root.querySelector('[data-action=recovery-recheck]')).toBeNull();
 expect(root.querySelector('[data-session="/native/original"]')).not.toBeNull();
});

it('offers one reply form with the latest self-handled issue selected',()=>{
 const root=document.createElement('div');
 root.innerHTML=recoveryView(ui,{state:'blocked',pendingIssueIds:['old','current','external'],itemId:'task',revision:'r',resourceId:'/native/original',
  related:[],canRetry:false,canSelectCurrentVersion:false},undefined,false,false,{canReply:true,issues:[
  {id:'old',attemptId:'original',type:'error',summary:'Earlier report',handler:'self'},
  {id:'external',attemptId:'original',type:'clarification',handler:'parent'},
  {id:'current',attemptId:'original',type:'error',summary:'Current report',handler:'self'},
 ]});
 expect(root.querySelectorAll('[data-form="task-reply"]')).toHaveLength(1);
 const select=root.querySelector<HTMLSelectElement>('select[name="replyTo"]')!;
 expect([...select.options].map(option=>option.value)).toEqual(['current','old']);
 expect(select.value).toBe('current');
 select.value='old';
 expect(new FormData(select.form!).get('replyTo')).toBe('old');
 expect(select.selectedOptions[0].dataset.attemptId).toBe('original');
});

it('preserves formal recovery actions for a settled failure',()=>{
 const root=document.createElement('div');root.innerHTML=recoveryView(ui,{itemId:'task',revision:'r',resourceId:'/native/original',related:[],canRetry:true,canSelectCurrentVersion:false});
 expect(root.textContent).toContain('recoveryHelp');expect(root.querySelector('[data-action=recovery-session]')).not.toBeNull();expect(root.querySelector('[data-action=recovery-retry]')).not.toBeNull();
});

it('shows the environment recheck action for a retained software task',()=>{
 const root=document.createElement('div');root.innerHTML=recoveryView(ui,{itemId:'task',revision:'r',resourceId:'/native/original',related:[],canRetry:false,canRecheck:true,canSelectCurrentVersion:false});
 expect(root.querySelector('[data-action=recovery-recheck]')?.textContent).toBe('recoveryRecheck');
 expect(root.querySelector('[data-action=recovery-retry]')).toBeNull();
});

it('offers a report recheck and the original session without execution restart controls',()=>{
    const root=document.createElement('div');
    root.innerHTML=recoveryView(ui,{itemId:'task',revision:'r',resourceId:'/native/original',related:[],
        reportHandoff:{code:'SOFTWARE_REPORT_BUDGET_EXCEEDED',canRecheck:true},canRetry:false,canSelectCurrentVersion:false});
    expect(root.querySelector('[data-report-handoff] [data-action=recovery-recheck]')).not.toBeNull();
    expect(root.querySelector('[data-session="/native/original"]')).not.toBeNull();
    expect(root.textContent).toContain('reportResultSubmitted');
    expect(root.querySelector('[data-action=recovery-fix]')).toBeNull();
});

it('keeps one primary handoff action and folds usage and navigation into details',()=>{
    const root=document.createElement('div'),handoff={code:'SOFTWARE_REPORT_BUDGET_EXCEEDED',canRecheck:true};
    const value={itemId:'task',revision:'r',resourceId:'/native/original',related:[],canRetry:false,canSelectCurrentVersion:false};
    root.innerHTML=recoveryView(ui,{...value,reportHandoff:handoff},id=>'#'+id,true);
    expect([...root.querySelectorAll('button[data-report-primary]')].map(button=>button.dataset.action)).toEqual(['report-resolve']);
    expect(root.querySelector('details')?.open).toBe(false);
    root.innerHTML=recoveryView(ui,{...value,reportHandoff:{...handoff,receipt:{operationId:'original',checkedAt:1,state:'pending'}}},undefined,true);
    expect([...root.querySelectorAll('button[data-report-primary]')].map(button=>button.dataset.action)).toEqual(['report-check-receipt']);
});

it('offers the permitted environment recheck alongside settlement for a management blocker',()=>{
 const root=document.createElement('div');
 root.innerHTML=recoveryView(ui,{state:'blocked',pendingIssueIds:['missing-delivery'],itemId:'task',revision:'r',resourceId:'/native/original',
  related:[],canRetry:false,canRecheck:true,canSettleDelivery:true,canSelectCurrentVersion:false},undefined,false,false,
  {issues:[{id:'missing-delivery',attemptId:'original',type:'error',summary:'Delivery evidence missing',handler:'parent'}],canFix:true});
 expect(root.querySelector('[data-action=recovery-settle-delivery]')).not.toBeNull();
 expect(root.querySelector('[data-action=recovery-recheck]')?.textContent).toBe('recoveryRecheck');
 expect(root.querySelector('[data-session="/native/original"]')).not.toBeNull();
 expect(root.querySelector('[data-action=task-fix]')).toBeNull();
});
