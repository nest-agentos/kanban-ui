// @vitest-environment jsdom
import {afterEach,expect,it,vi} from 'vitest';
import {DecisionDeliveryEditor} from '../src/decision-delivery-editor';
import {decisionActions} from '../src/decision-actions';
afterEach(()=>document.body.replaceChildren());
const ui={text:(key:string)=>key,icons:{refreshView:'',close:'',more:''}};
it('edits delivery through a real form and retains the exact request after an uncertain response',async()=>{
 const execute=vi.fn().mockRejectedValueOnce(Object.assign(Error('Lost'),{code:'HTTP_CONNECTION_LOST',outcome:'unknown'})).mockResolvedValue({});
 const service={read:vi.fn(async()=>({revision:7})),execute,recordDelivery:vi.fn(async()=>({boardId:'source',recordId:'decision',revision:3,mode:'build',editable:true}))};
 const changed=vi.fn(async()=>{}),dirty=vi.fn(),failed=vi.fn(),element=document.createElement('section');document.body.append(element);
 const editor=new DecisionDeliveryEditor(service as never,ui,dirty,changed,failed);await editor.open(element,'tasks','manager');
 expect(element.textContent).not.toContain('deliveryOptionsEffect');expect(element.querySelector('label')?.title).toBe('deliveryOptionsEffect');
 const select=element.querySelector<HTMLSelectElement>('select')!;select.value='release';select.dispatchEvent(new Event('change',{bubbles:true}));
 const submit=()=>element.querySelector('form')!.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));submit();
 await vi.waitFor(()=>expect(failed).toHaveBeenCalledOnce());expect(select.disabled).toBe(true);expect(element.querySelector<HTMLButtonElement>('[data-delivery-close]')!.disabled).toBe(true);
 submit();await vi.waitFor(()=>expect(changed).toHaveBeenCalledOnce());expect(execute.mock.calls[0]).toEqual(execute.mock.calls[1]);
 expect(execute.mock.calls[0]).toEqual(['source',expect.objectContaining({expectedRevision:7,command:{type:'configure-record-delivery',recordId:'decision',expectedRecordRevision:3,verificationLevel:'none',deliveryMode:'release'}})]);
});
it.each(['running','failed','unknown'])('offers cancellation for an unfinished %s decision while retaining the settled state boundary',state=>{
 const record={id:'decision',kind:'decision',status:'confirmed'} as any,runs=[{state}] as any;
 expect(decisionActions(ui,record,runs,true)).toContain('record-control-cancel');
 expect(decisionActions(ui,{...record,status:'cancelled'},runs,true)).not.toContain('record-control-cancel');
 expect(decisionActions(ui,record,[{state:'completed'}] as any,true)).not.toContain('record-control-cancel');
});
