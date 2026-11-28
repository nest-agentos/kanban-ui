// @vitest-environment jsdom
import {afterEach,expect,it,vi} from 'vitest';
import {DecisionRecurrenceEditor,recurrenceView} from '../src/decision-recurrence';
afterEach(()=>document.body.replaceChildren());
const ui={text:(key:string)=>key,icons:{}};
const record={id:'decision',kind:'decision',status:'confirmed',revision:3} as any;
it('renders state and next time without starting work',()=>{
 const root=document.createElement('div');root.innerHTML=recurrenceView(ui as never,{...record,recurrence:{state:'active'},recurrenceNextAt:1000});
 expect(root.textContent).toContain('recurrence.state.active');expect(root.textContent).toContain('recurrence.next');
 expect(root.querySelector('[data-action=recurrence-pause]')).not.toBeNull();
});
it.each(['recurring','once'])('saves %s mode with one stable identity after a lost response',async mode=>{
 const execute=vi.fn().mockRejectedValueOnce(Object.assign(Error('lost'),{code:'HTTP_CONNECTION_LOST',outcome:'unknown'})).mockResolvedValue({});
 const service={read:vi.fn(async()=>({revision:7})),execute},changed=vi.fn(async()=>{}),failure=vi.fn(),dirty=vi.fn(),element=document.createElement('section');document.body.append(element);
 const recurrence={state:'active',firstAt:Date.now()+60000,timeZone:'UTC',cadence:{kind:'interval',milliseconds:60000},trigger:'fixed',maxConcurrency:1};
 const editor=new DecisionRecurrenceEditor(service as never,ui as never,dirty,changed,failure);editor.open(element,mode==='once'?{...record,recurrence}:record,'board');
 const form=element.querySelector('form')!,radio=form.querySelector<HTMLInputElement>(`input[name=decisionRunMode][value="${mode}"]`)!;
 radio.checked=true;radio.dispatchEvent(new Event('change',{bubbles:true}));
 expect(form.querySelector<HTMLFieldSetElement>('[data-recurrence-fields]')!.disabled).toBe(mode==='once');
 form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));
 await vi.waitFor(()=>expect(failure).toHaveBeenCalledOnce());expect(element.querySelector<HTMLInputElement>('[name=zone]')!.disabled).toBe(true);
 form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await vi.waitFor(()=>expect(changed).toHaveBeenCalledOnce());
 expect(execute.mock.calls[0]).toEqual(execute.mock.calls[1]);expect(execute.mock.calls[0][1].command).toMatchObject({type:'configure-record-recurrence',recordId:'decision',expectedRecordRevision:3,recurrence:mode==='once'?null:{state:'active',maxConcurrency:1}});
});
it('preserves the configuration when pausing a running schedule',async()=>{
 const execute=vi.fn(async()=>({})),service={read:async()=>({revision:8}),execute},changed=vi.fn(async()=>{});
 const recurrence={state:'active',firstAt:1000,timeZone:'UTC',cadence:{kind:'interval',milliseconds:60000},trigger:'fixed',maxConcurrency:1};
 const editor=new DecisionRecurrenceEditor(service as never,ui as never,()=>{},changed,()=>{});
 await editor.control('board',{...record,recurrence},'paused');expect(execute.mock.calls[0][1].command.recurrence).toEqual({...recurrence,state:'paused'});
});
it('edits calendar weekdays without replacing an existing selection',async()=>{
 const execute=vi.fn(async()=>({})),service={read:async()=>({revision:7}),execute},changed=vi.fn(async()=>{}),element=document.createElement('section');document.body.append(element);
 const recurrence={state:'active',firstAt:Date.now()+60000,timeZone:'UTC',cadence:{kind:'calendar',hour:9,minute:30,weekdays:[1,3]},trigger:'fixed',maxConcurrency:1};
 const editor=new DecisionRecurrenceEditor(service as never,ui as never,()=>{},changed,()=>{});editor.open(element,{...record,recurrence},'board');
 expect([...element.querySelectorAll<HTMLInputElement>('[name=weekday]:checked')].map(row=>row.value)).toEqual(['1','3']);
 element.querySelector('form')!.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await vi.waitFor(()=>expect(changed).toHaveBeenCalledOnce());
 expect(execute.mock.calls[0][1].command.recurrence.cadence.weekdays).toEqual([1,3]);
});
it('keeps a committed save successful when the following refresh fails',async()=>{
 const execute=vi.fn(async()=>({})),service={read:async()=>({revision:7}),execute},saveFailure=vi.fn(),refreshFailure=vi.fn();
 const editor=new DecisionRecurrenceEditor(service as never,ui as never,()=>{},async()=>{throw Error('refresh');},saveFailure,refreshFailure);
 const recurrence={state:'active',firstAt:1000,timeZone:'UTC',cadence:{kind:'interval',milliseconds:60000},trigger:'fixed',maxConcurrency:1};
 await expect(editor.control('board',{...record,recurrence},'paused')).resolves.toBeUndefined();
 expect(execute).toHaveBeenCalledOnce();expect(saveFailure).not.toHaveBeenCalled();expect(refreshFailure).toHaveBeenCalledOnce();
});
