// @vitest-environment jsdom
import {afterEach,expect,it,vi} from 'vitest';
import {createVFS,MemoryBackend} from '@nestos/vfs-core';
import {createKanbanModule,SeqKanbanStore} from '@nestos/kanban';
import {mountKanban} from '../src';
const cleanup:Array<()=>void|Promise<void>>=[];afterEach(async()=>{for(const close of cleanup.splice(0).reverse())await close();document.body.replaceChildren();});
async function fixture(openSettings?:(id:string)=>Promise<void>,openVerificationSession?:(title:string,instructions:string)=>Promise<void>){
    const {manager}=await createVFS({rootBackend:new MemoryBackend()});cleanup.push(()=>manager.dispose());const store=await SeqKanbanStore.open(await manager.openFileSystem('/'));
    const service=createKanbanModule({store,actor:{kind:'human',id:'owner'},authorize:async()=>{},log(){}});await service.create({id:'one',title:'One',scope:{kind:'system'},members:[{kind:'human',id:'owner',responsibility:'Manage',roles:['coordinator','reviewer','worker']}]});await service.create({id:'two',title:'Two',scope:{kind:'system'},members:[{kind:'human',id:'owner',responsibility:'Manage',roles:['coordinator','reviewer','worker']}]});
    const catalog={fields:[{name:'target',label:'Target',choices:[{value:'',label:'Default'},{value:'profile-a',label:'Profile A'},{value:'missing',label:'Unavailable',disabled:true}]}]};
    Object.assign(service,{boardSettings:vi.fn(async()=>catalog)});const root=document.createElement('main');document.body.append(root);
    const view=await mountKanban(root,{service,presentation:{text:key=>key,icons:{refreshView:'',more:'',close:''}},openSettings,openVerificationSession,selected(){},openSession:async()=>{}});cleanup.push(()=>view.dispose());
    return {service,root};
}
async function open(root:HTMLElement){root.querySelector<HTMLButtonElement>('[data-action="board-settings"]')!.click();await vi.waitFor(()=>expect(root.querySelector('[data-form="board-settings"]')).not.toBeNull());}
async function submit(root:HTMLElement){root.querySelector<HTMLFormElement>('[data-form="board-settings"]')!.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await vi.waitFor(()=>expect(root.querySelector('[data-form="board-settings"]')).toBeNull());}
it('opens settings for the selected board and persists a choice without touching another board',async()=>{
    const f=await fixture();await open(f.root);const select=f.root.querySelector<HTMLSelectElement>('[name="setting-target"]')!;
    expect(select.querySelector<HTMLOptionElement>('[value="missing"]')!.disabled).toBe(true);select.value='profile-a';
    const slots=f.root.querySelector<HTMLInputElement>('[name="executionSlots"]')!;
    const perAssignee=f.root.querySelector<HTMLInputElement>('[name="executionSlotsPerAssignee"]')!;
    expect([slots.value,perAssignee.value]).toEqual(['8','8']);
    slots.value='6';perAssignee.value='2';await submit(f.root);
    expect((await f.service.read('one')).policy).toMatchObject({maxInProgress:6,maxInProgressPerAssignee:2});
    expect((await f.service.read('two')).policy.maxInProgress).toBeUndefined();
    expect((await f.service.read('one')).settings).toEqual({target:'profile-a'});expect((await f.service.read('two')).settings).toBeUndefined();
    await open(f.root);expect(f.root.querySelector<HTMLSelectElement>('[name="setting-target"]')!.value).toBe('profile-a');
});
it('submits the revision captured when settings opened and preserves concurrent changes',async()=>{
    const f=await fixture();await open(f.root);const board=await f.service.read('one');await f.service.execute('one',{operationId:'other',expectedRevision:board.revision,command:{type:'configure-board-settings',settings:{target:'profile-a'}}});
    f.root.querySelector<HTMLFormElement>('[data-form="board-settings"]')!.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));
    await vi.waitFor(()=>expect(f.root.textContent).toContain('conflict'));expect(f.root.querySelector('[data-form="board-settings"]')).not.toBeNull();expect((await f.service.read('one')).settings).toEqual({target:'profile-a'});
});

it('delegates the board menu to the host shared settings entry without opening a second editor',async()=>{
 const openSettings=vi.fn(async()=>{}),f=await fixture(openSettings);
 f.root.querySelector<HTMLButtonElement>('[data-action="board-settings"]')!.click();
 await vi.waitFor(()=>expect(openSettings).toHaveBeenCalledWith('one'));
 expect(f.service.boardSettings).not.toHaveBeenCalled();expect(f.root.querySelector('[data-form="board-settings"]')).toBeNull();
});

it('queues a verification, starts a local checklist explicitly and saves evidence',async()=>{
    const start=vi.fn(async()=>{});
    const f=await fixture(undefined,start);
    f.root.querySelector<HTMLButtonElement>('[data-action=verification-queue]')!.click();
    await vi.waitFor(()=>expect(f.root.querySelector('[data-form=defer-verification]')).not.toBeNull());
    const form=f.root.querySelector<HTMLFormElement>('[data-form=defer-verification]')!;
    form.querySelector<HTMLInputElement>('[name=title]')!.value='Browser performance';
    form.querySelector<HTMLTextAreaElement>('[name=instructions]')!.value='Check build and record requests';
    form.requestSubmit();
    await vi.waitFor(()=>expect(f.root.querySelector('[data-action=verification-start]')).not.toBeNull());
    expect(start).not.toHaveBeenCalled();
    f.root.querySelector<HTMLButtonElement>('[data-action=verification-start]')!.click();
    await vi.waitFor(()=>expect(start).toHaveBeenCalledWith('verificationQueue',expect.stringContaining('Check build and record requests')));
    await vi.waitFor(()=>expect(f.root.querySelector('[aria-busy=true]')).toBeNull());
    const result=f.root.querySelector<HTMLFormElement>('[data-form=verification-result]')!;
    result.querySelector<HTMLTextAreaElement>('textarea')!.value='Release and request count recorded';
    result.requestSubmit(result.querySelector<HTMLButtonElement>('[value=passed]')!);
    await vi.waitFor(()=>expect(f.root.querySelector('[data-action=verification-start]')).toBeNull());
    expect((await f.service.read('one')).deferredVerifications?.[0].result?.outcome).toBe('passed');
});
