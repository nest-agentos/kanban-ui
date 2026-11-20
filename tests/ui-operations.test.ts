// @vitest-environment jsdom
import {afterEach, expect, it, vi} from 'vitest';
import {createVFS, MemoryBackend} from '@nestos/vfs-core';
import {createKanbanModule, SeqKanbanStore} from '@nestos/kanban';
import {KanbanWorkbench} from '../src';
import type {KanbanClient, KanbanItemOperations} from '@nestos/kanban/contracts';
const closes: Array<() => Promise<void>> = [];
afterEach(async () => {for (const close of closes.splice(0).reverse()) await close(); document.body.replaceChildren();});
async function fixture(review=false) {
    const {manager} = await createVFS({rootBackend: new MemoryBackend()}); closes.push(() => manager.dispose());
    const store = await SeqKanbanStore.open(await manager.openFileSystem('/'));
    const service: KanbanClient = createKanbanModule({store, actor: {kind: 'human', id: 'owner'}, authorize: async () => {}, log: vi.fn()});
    await service.create({id: 'work', title: 'Work', scope: {kind: 'system'}, members: [{kind: 'human', id: 'owner', responsibility: 'Manage'}]});
    await service.execute('work',{operationId:'management',expectedRevision:1,command:{type:'create-item',item:{id:'management-root',taskType:'coordination',title:'Manage work',responsibility:'Coordinate',acceptance:'All children accepted'}}});
    await service.execute('work', {operationId: 'create', expectedRevision: 2, command: {type: 'create-item', item: {id: 'one', title: 'Task', responsibility: 'Work', acceptance: 'Reviewed'},planning:{kind:'task',parentId:'management-root',priority:2,dependencies:[],references:[]}}});
    if(review){const read=service.item.bind(service);service.item=async(...args)=>{const detail=await read(...args);
        return {...detail,item:{...detail.item,status:'review'},task:{...detail.task!,phase:'review',actions:[]}};};}
    const editor = document.createElement('main'); document.body.append(editor); const openSession = vi.fn(async () => {});
    let state: KanbanItemOperations = {revision: 'revision', operations: [{id: 'analyze', label: 'Analyze original', state: 'ready', enabled: true, openSessionOnRun: true},
        {id: 'merge', label: 'Merge', state: 'waiting-confirmation', enabled: true, confirmation: 'I approve this plan', fields: [{id: 'confirmed', label: '<file.ts>', choices: [{id: 'keep', label: 'Keep <target>'}, {id: 'combine', label: 'Combine'}]}]}]};
    if(review)state.automatic={state:'running',stage:'build'};
    service.itemOperations = vi.fn(async () => state); service.runItemOperation = vi.fn(async (_board, request) => ({...state, operations: state.operations.map(operation => operation.id === request.action ? {...operation, state: 'running', sessionId: '/native/original'} : operation)}));
    service.bindItemOperation = vi.fn(async () => state);
    const view = new KanbanWorkbench({editor, service, presentation: {text: key => key, icons: {refreshView: '', more: '', close: ''}}, itemOperationsAvailable: () => true,
        selected: vi.fn(), openSession, initialResource: '/board/work/one'}); closes.push(() => view.destroy()); await view.start();
    await vi.waitFor(() => expect(editor.querySelector('[data-form=item-operation]')).not.toBeNull());
    return {editor, service, view, openSession, setState: (value: KanbanItemOperations) => {state = value;}};
}
it('submits an original-session analysis from the UI and opens that same Session', async () => {
    const f = await fixture(); f.editor.querySelector<HTMLButtonElement>('[data-operation=analyze] button')!.click();
    await vi.waitFor(() => expect(f.service.runItemOperation).toHaveBeenCalledOnce());
    expect(f.service.runItemOperation).toHaveBeenCalledWith('work', expect.objectContaining({itemId: 'one', action: 'analyze', expectedRevision: 'revision', operationId: expect.any(String)}));
    expect(f.openSession).toHaveBeenCalledWith('/native/original'); expect(f.editor.querySelector('[data-operation-id=analyze] [role=img]')?.getAttribute('aria-label')).toBe('operationState.running');
});
it('offers immediate original receipt reconciliation and session recovery while execution remains disabled',async()=>{
    const f=await fixture(true);
    f.setState({revision:'recovery-revision',operations:[{id:'merge',label:'Merge',state:'unknown',enabled:false,sessionId:'/native/original',runId:'original-merge',
        fields:[{id:'conflict',label:'Conflict',choices:[{id:'keep',label:'Keep'}]}],confirmation:'Approve merge',
        recovery:{runId:'original-merge',label:'Check original',reason:'Original result missing',prompt:'Inspect original-merge; do not repeat the merge.'}}]});
    f.editor.querySelector<HTMLButtonElement>('[data-action=refresh-item-operations]')!.click();
    await vi.waitFor(()=>expect(f.editor.querySelector('[data-form=item-operation-reconcile]')).not.toBeNull());
    expect(f.editor.querySelector('[data-form=item-operation]')).toBeNull();
    expect(f.editor.querySelector('[data-operation-recovery]')?.textContent).toContain('Original result missing');
    expect(f.editor.querySelector<HTMLElement>('[data-operation-recovery] [data-copy]')?.dataset.copy).toContain('original-merge');
    f.editor.querySelector<HTMLButtonElement>('[data-form=item-operation-reconcile] button')!.click();
    await vi.waitFor(()=>expect(f.service.runItemOperation).toHaveBeenCalledOnce());
    expect(f.service.runItemOperation).toHaveBeenCalledWith('work',expect.objectContaining({action:'merge',expectedRevision:'recovery-revision',confirmed:false,
        reconcile:{runId:'original-merge'},selections:{}}));
    expect(f.openSession).not.toHaveBeenCalled();
    await vi.waitFor(()=>expect(f.editor.hasAttribute('aria-busy')).toBe(false));
    f.editor.querySelector<HTMLButtonElement>('[data-operation-session] [data-session]')!.click();
    await vi.waitFor(()=>expect(f.openSession).toHaveBeenCalledWith('/native/original'));
});
it('routes equal action names to the selected plugin and keeps its own revision and label',async()=>{
 const f=await fixture();
 f.setState({revision:'aggregate',operations:[],plugins:['documents','inventory'].map(id=>({id,version:'1',label:id,view:{pluginId:id,revision:id+'-revision',operations:[{id:'publish',label:id+' publish',state:'ready',enabled:true}]}}))});
 f.editor.querySelector<HTMLButtonElement>('[data-action=refresh-item-operations]')!.click();
 await vi.waitFor(()=>expect(f.editor.querySelector('[data-operation-plugin=inventory]')).not.toBeNull());
 f.editor.querySelector<HTMLButtonElement>('[data-operation-plugin=inventory] [data-operation=publish] button')!.click();
 await vi.waitFor(()=>expect(f.service.runItemOperation).toHaveBeenCalledOnce());
 expect(f.service.runItemOperation).toHaveBeenCalledWith('work',expect.objectContaining({pluginId:'inventory',action:'publish',expectedRevision:'inventory-revision'}));
 expect(f.editor.textContent).toContain('documents publish');
});
it('shows delivery actions directly beside their Sessions and updates readiness from backend state',async()=>{
    const f=await fixture(true),overview=f.editor.querySelector('.kanban__item-overview')!;
    const participation=f.editor.querySelector('[data-participation=execution]')!,slot=participation.querySelector('[data-review-operations]')!;
    expect(overview.compareDocumentPosition(participation)&Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(f.editor.querySelectorAll('[data-item-operations]')).toHaveLength(1);
    expect(overview.textContent).not.toContain('reviewNext');
    expect(slot.querySelector('[data-operation=analyze]')).not.toBeNull();
    expect(slot.querySelector('[data-operation-history]')).toBeNull();
    expect(slot.querySelector('[data-operation-id] > details')).toBeNull();
    expect(f.service.itemOperations).toHaveBeenCalledOnce();
    f.setState({revision:'next',operations:[{id:'analyze',label:'Analyze',state:'succeeded',enabled:true},
        {id:'merge',label:'Merge',state:'waiting-confirmation',enabled:true,dependsOn:['analyze'],confirmation:'Confirm merge'}]});
    f.editor.querySelector<HTMLButtonElement>('[data-action=refresh-item-operations]')!.click();
    await vi.waitFor(()=>expect(slot.querySelector('[data-operation=merge]')).not.toBeNull());
    expect(slot.querySelectorAll('[data-operation=merge]')).toHaveLength(1);
    expect(slot.querySelectorAll('[data-operation-id]')).toHaveLength(2);
    expect(slot.querySelector('[data-operation-id=merge] [name=confirmed]')).not.toBeNull();
    expect(slot.querySelector('[data-operation=analyze]')).not.toBeNull();
    expect(f.service.runItemOperation).not.toHaveBeenCalled();
});
it('keeps an in-flight operation visible and never promotes a disabled successor to an executable action',async()=>{
    const f=await fixture(true);
    f.setState({revision:'pending',operations:[{id:'build',label:'Build',state:'unknown',enabled:false,hideRun:true},
        {id:'deploy',label:'Replace',state:'unavailable',enabled:false}]});
    f.editor.querySelector<HTMLButtonElement>('[data-action=refresh-item-operations]')!.click();
    await vi.waitFor(()=>expect(f.editor.querySelector('[data-operation-id=build]')).not.toBeNull());
    expect(f.editor.querySelector('[data-operation-id=build] [data-form=item-operation]')).toBeNull();
    expect(f.editor.querySelector<HTMLButtonElement>('[data-operation=deploy] button')!.disabled).toBe(true);
    expect(f.service.runItemOperation).not.toHaveBeenCalled();
});
it('requires explicit conflict and confirmation choices and preserves draft choices on polling', async () => {
    const f = await fixture(), form = f.editor.querySelector<HTMLFormElement>('[data-operation=merge]')!;
    const select = form.querySelector<HTMLSelectElement>('select')!;
    expect(select.value).toBe(''); expect(select.name).toBe('choice-confirmed'); expect(form.reportValidity()).toBe(false);
    expect(form.querySelector('file')).toBeNull(); select.value = 'combine'; select.dispatchEvent(new Event('input', {bubbles: true}));
    await (f.view as any).refreshActivity((f.view as any).generation); expect(f.editor.querySelector('[name=choice-confirmed]')).toBe(select); expect(select.value).toBe('combine');
    const check = form.querySelector<HTMLInputElement>('[name=confirmed]')!; check.checked = true; form.querySelector<HTMLButtonElement>('button')!.click();
    await vi.waitFor(() => expect(f.service.runItemOperation).toHaveBeenCalledOnce());
    expect(f.service.runItemOperation).toHaveBeenCalledWith('work', expect.objectContaining({action: 'merge', confirmed: true, selections: {confirmed: 'combine'}}));
});
it('keeps initial render independent of the operation query and allows explicit refresh', async () => {
    const f = await fixture(); f.setState({revision: 'fresh', operations: [{id: 'deploy', label: 'Replace', state: 'unavailable', enabled: false, configurable: true}], targets: []});
    f.editor.querySelector<HTMLButtonElement>('[data-action=refresh-item-operations]')!.click();
    await vi.waitFor(() => expect(f.editor.querySelector('[data-operation=deploy]')).not.toBeNull());
    expect(f.editor.querySelector<HTMLButtonElement>('[data-operation=deploy] button')!.disabled).toBe(true);
    expect(f.editor.textContent).toContain('operationNoFlows'); expect(f.service.runItemOperation).not.toHaveBeenCalled();
});
it('binds a published Flow through the configuration form without starting it', async () => {
    const f = await fixture(), reference = {system: 'project-flow', id: 'replace', revision: 'frozen'};
    f.setState({revision: 'configure', operations: [{id: 'deploy', label: 'Replace', state: 'unavailable', enabled: false, configurable: true}], targets: [{label: 'Project replace', reference}]});
    f.editor.querySelector<HTMLButtonElement>('[data-action=refresh-item-operations]')!.click();
    await vi.waitFor(() => expect(f.editor.querySelector('[data-form=operation-binding]')).not.toBeNull());
    const form = f.editor.querySelector<HTMLFormElement>('[data-form=operation-binding]')!;
    (form.parentElement as HTMLDetailsElement).open = true;
    const select = form.querySelector<HTMLSelectElement>('select')!; select.value = JSON.stringify(reference); select.dispatchEvent(new Event('input', {bubbles: true}));
    form.querySelector<HTMLButtonElement>('button')!.click();
    await vi.waitFor(() => expect(f.service.bindItemOperation).toHaveBeenCalledWith('work', expect.objectContaining({action: 'deploy', itemId: 'one', expectedRevision: 'configure', target: reference})));
    expect(f.service.runItemOperation).not.toHaveBeenCalled();
});
it('previews every dependent skip, requires a reason and confirmation, and sends the frozen impact list',async()=>{
    const f=await fixture();
    f.setState({revision:'skip-version',operations:[{id:'deploy',label:'Deploy',state:'failed',enabled:false,skip:{affected:[{id:'deploy',label:'Deploy'},{id:'accept',label:'Acceptance'},{id:'merge',label:'Merge'},{id:'cleanup',label:'Cleanup'}]}}]});
    f.editor.querySelector<HTMLButtonElement>('[data-action=refresh-item-operations]')!.click();
    await vi.waitFor(()=>expect(f.editor.querySelector('[data-form=item-operation-skip]')).not.toBeNull());
    const form=f.editor.querySelector<HTMLFormElement>('[data-form=item-operation-skip]')!;
    expect(form.textContent).toContain('Acceptance');expect(form.textContent).toContain('Cleanup');
    expect(form.querySelector<HTMLTextAreaElement>('textarea')!.required).toBe(true);
    expect(form.querySelector<HTMLInputElement>('[name=confirmed]')!.required).toBe(true);
    form.querySelector<HTMLTextAreaElement>('textarea')!.value='Human waiver';form.querySelector<HTMLInputElement>('[name=confirmed]')!.checked=true;
    form.requestSubmit();await vi.waitFor(()=>expect(f.service.runItemOperation).toHaveBeenCalledOnce());
    expect(f.service.runItemOperation).toHaveBeenCalledWith('work',expect.objectContaining({action:'skip',confirmed:true,expectedRevision:'skip-version',skip:{action:'deploy',reason:'Human waiver',affected:['deploy','accept','merge','cleanup']}}));
});
it('shows immediate feedback during a suspended submission and prevents duplicate requests',async()=>{
 const f=await fixture();let release!:(value:KanbanItemOperations)=>void;
 vi.mocked(f.service.runItemOperation!).mockImplementationOnce(()=>new Promise(resolve=>{release=resolve;}));
 const form=f.editor.querySelector<HTMLFormElement>('[data-form=item-operation][data-operation=analyze]')!,button=form.querySelector<HTMLButtonElement>('button')!;
 button.click();
 expect(form.querySelector('[data-operation-submit-status]')!.textContent).toContain('operationSubmitting');
 expect(form.getAttribute('aria-busy')).toBe('true');expect(button.disabled).toBe(true);
 button.click();expect(f.service.runItemOperation).toHaveBeenCalledOnce();
 release({revision:'running',operations:[{id:'analyze',label:'Analyze',state:'running',enabled:false,sessionId:'/native/original',progress:{stage:'running',label:'Execution started; waiting for result',requestedAt:1000}}]});
 await vi.waitFor(()=>expect(f.editor.querySelector('[data-operation-progress=running]')).not.toBeNull());
 expect(f.editor.textContent).toContain('Execution started; waiting for result');
 expect(f.editor.querySelector('[data-operation-submit-status]')).toBeNull();
});
it('retains an actionable local error, restores buttons and retries with the original operation identity',async()=>{
 const f=await fixture();vi.mocked(f.service.runItemOperation!).mockRejectedValueOnce(Object.assign(new Error('OPERATION_FLOW_REQUIRED'),{code:'OPERATION_FLOW_REQUIRED'}));
 const form=f.editor.querySelector<HTMLFormElement>('[data-form=item-operation][data-operation=analyze]')!,button=form.querySelector<HTMLButtonElement>('button')!;
 button.click();await vi.waitFor(()=>expect(form.querySelector('[data-operation-submit-status]')!.getAttribute('role')).toBe('alert'));
 expect(form.textContent).toContain('OPERATION_FLOW_REQUIRED');expect(button.disabled).toBe(false);expect(form.hasAttribute('aria-busy')).toBe(false);
 const original=vi.mocked(f.service.runItemOperation!).mock.calls[0][1].operationId;
 button.click();await vi.waitFor(()=>expect(f.service.runItemOperation).toHaveBeenCalledTimes(2));
 expect(vi.mocked(f.service.runItemOperation!).mock.calls[1][1].operationId).toBe(original);
});
it('checks a lost operation reply by identity and renders an admitted run without another write',async()=>{
 const f=await fixture();
 vi.mocked(f.service.runItemOperation!).mockImplementationOnce(async(_board,request)=>{
  f.setState({revision:'observed',operations:[{id:'analyze',label:'Analyze',enabled:false,state:'running',runId:request.operationId,
   progress:{stage:'running',label:'Original run admitted',requestedAt:1000}}]});
  throw Object.assign(Error('Connection lost'),{code:'HTTP_CONNECTION_LOST',outcome:'unknown'});
 });
 f.editor.querySelector<HTMLButtonElement>('[data-operation=analyze] button')!.click();
 await vi.waitFor(()=>expect(f.editor.querySelector('[data-operation-progress=running]')?.textContent).toBe('Original run admitted'));
 expect(f.service.itemOperations).toHaveBeenCalledTimes(2);expect(f.service.runItemOperation).toHaveBeenCalledOnce();
 expect(f.editor.querySelector('[data-operation-submit-status]')).toBeNull();
});
it('preserves the original submission when a read cannot confirm its receipt',async()=>{
 const f=await fixture();
 vi.mocked(f.service.runItemOperation!).mockRejectedValueOnce(Object.assign(Error('Connection lost'),{code:'HTTP_CONNECTION_LOST',outcome:'unknown'}));
 const form=f.editor.querySelector<HTMLFormElement>('[data-operation=merge]')!,check=form.querySelector<HTMLInputElement>('[name=confirmed]')!;
 form.querySelector<HTMLSelectElement>('select')!.value='combine';check.click();form.requestSubmit();
 await vi.waitFor(()=>expect(form.querySelector('[data-operation-submit-status]')?.textContent).toContain('operationReceiptAwaitingConfirmation'));
 expect(f.service.itemOperations).toHaveBeenCalledTimes(2);expect(f.service.runItemOperation).toHaveBeenCalledOnce();
 expect(check.checked).toBe(true);
 form.requestSubmit();await vi.waitFor(()=>expect(f.service.runItemOperation).toHaveBeenCalledTimes(2));
 const calls=vi.mocked(f.service.runItemOperation!).mock.calls;
 expect(calls[0][1]).toEqual(calls[1][1]);
});
it('keeps rebuild available and submits artifact verification as a readback of the original run',async()=>{
 const f=await fixture(),state:KanbanItemOperations={revision:'artifact-check',operations:[{id:'build',label:'Build',state:'failed',enabled:true,
  code:'OPERATION_RESULT_ARTIFACT_UNVERIFIED',runId:'original-build',recovery:{runId:'original-build',label:'Verify original artifact',reason:'Verify the original copy'}}]};
 f.setState(state);f.editor.querySelector<HTMLButtonElement>('[data-action=refresh-item-operations]')!.click();
 await vi.waitFor(()=>expect(f.editor.querySelector('[data-operation-recovery]')).not.toBeNull());
 expect(f.editor.querySelector('[data-form=item-operation][data-operation=build] button')).toHaveProperty('disabled',false);
 expect(f.editor.querySelector('[data-operation-recovery] [data-copy]')).toBeNull();
 f.editor.querySelector<HTMLButtonElement>('[data-form=item-operation-reconcile] button')!.click();
 await vi.waitFor(()=>expect(f.service.runItemOperation).toHaveBeenCalledExactlyOnceWith('work',expect.objectContaining({
  action:'build',reconcile:{runId:'original-build'},expectedRevision:'artifact-check',confirmed:false})));
 expect(f.openSession).not.toHaveBeenCalled();
});
it('shows replacement and skip choices together and previews the dependent acceptance',async()=>{
 const f=await fixture(),affected=[{id:'deploy',label:'Replace current service'},{id:'accept',label:'Runtime acceptance'}];
 f.setState({revision:'scope',operations:[{id:'deploy',label:'Replace current service',state:'waiting-confirmation',enabled:true,
  confirmation:'Approve candidate',skip:{label:'Skip replacement',affected}}]});
 f.editor.querySelector<HTMLButtonElement>('[data-action=refresh-item-operations]')!.click();
 const skip=()=>f.editor.querySelector<HTMLButtonElement>('[data-form=item-operation] [data-action=operation-skip-open]');
 await vi.waitFor(()=>expect(skip()?.textContent).toBe('Skip replacement'));
 expect(f.editor.querySelector('[data-operation-confirmation]')?.textContent).toBe('Replace current service');
 skip()!.click();
 const panel=f.editor.querySelector<HTMLElement>('[data-operation-skip-panel]')!;
 expect(panel.hidden).toBe(false);expect(panel.querySelector('ul')?.textContent).toContain('Runtime acceptance · operationSkipDependency');
 expect(f.service.runItemOperation).not.toHaveBeenCalled();
});
it('confirms cancellation for the exact run and shows cancelling without cancelling the task',async()=>{
 const f=await fixture();f.setState({revision:'cancel-revision',operations:[{id:'build',label:'Build',state:'running',enabled:false,runId:'original-build',cancel:{runId:'original-build',enabled:true}}]});
 f.editor.querySelector<HTMLButtonElement>('[data-action=refresh-item-operations]')!.click();await vi.waitFor(()=>expect(f.editor.querySelector('[data-form=item-operation-cancel]')).not.toBeNull());
 vi.mocked(f.service.runItemOperation!).mockResolvedValueOnce({revision:'cancel-pending',operations:[{id:'build',label:'Build',state:'cancelling',enabled:false,cancel:{runId:'original-build',operationId:'cancel-request',enabled:false,state:'accepted'},progress:{stage:'cancelling',label:'Waiting for stop evidence'}}]});
 const form=f.editor.querySelector<HTMLFormElement>('[data-form=item-operation-cancel]')!;
 expect(form.querySelector<HTMLInputElement>('[name=confirmed]')!.required).toBe(true);form.querySelector<HTMLInputElement>('[name=confirmed]')!.checked=true;form.requestSubmit();
 await vi.waitFor(()=>expect(f.service.runItemOperation).toHaveBeenCalledOnce());
 expect(f.service.runItemOperation).toHaveBeenCalledWith('work',expect.objectContaining({action:'cancel',cancel:{runId:'original-build'},expectedRevision:'cancel-revision',confirmed:true}));
 await vi.waitFor(()=>expect(f.editor.querySelector('[data-operation-progress=cancelling]')).not.toBeNull());expect(f.openSession).not.toHaveBeenCalled();
 expect(f.editor.querySelector<HTMLButtonElement>('[data-form=item-operation-cancel] button')!.disabled).toBe(true);
});

it('shows dependency chains as direct rows without granting unavailable steps',async()=>{
 const f=await fixture();f.setState({revision:'steps',operations:[
 {id:'accept',label:'Accept',state:'unavailable',enabled:false,dependsOn:['deploy']},
 {id:'merge',label:'Merge',state:'unavailable',enabled:false,dependsOn:['analyze']},
 {id:'build',label:'Build',state:'succeeded',enabled:true,dependsOn:[]},
 {id:'deploy',label:'Replace',state:'ready',enabled:true,dependsOn:['build']},
 {id:'analyze',label:'Analyze',state:'ready',enabled:true,dependsOn:[]}]});
 f.editor.querySelector<HTMLButtonElement>('[data-action=refresh-item-operations]')!.click();
 await vi.waitFor(()=>expect(f.editor.querySelector('[data-operation-group="build,deploy,accept"]')).not.toBeNull());
 expect(f.editor.querySelector('[data-operation-group="analyze,merge"]')).not.toBeNull();
 expect(f.editor.querySelectorAll('[data-operation-id] > details')).toHaveLength(0);
 expect(f.editor.querySelector<HTMLButtonElement>('[data-operation=accept] button')!.disabled).toBe(true);
 expect(f.editor.querySelector<HTMLButtonElement>('[data-operation=deploy] button')!.disabled).toBe(false);
});

it('explains a proven workspace admission rejection as not started and permits explicit retry',async()=>{
 const f=await fixture();vi.mocked(f.service.runItemOperation!).mockRejectedValueOnce(Object.assign(new Error('busy'),{code:'OPERATION_WORKSPACE_BUSY'}));
 const form=f.editor.querySelector<HTMLFormElement>('[data-form=item-operation][data-operation=analyze]')!;
 form.querySelector<HTMLButtonElement>('button')!.click();await vi.waitFor(()=>expect(form.querySelector('[data-operation-submit-status]')?.textContent).toContain('operationNotStarted'));
 expect(form.textContent).not.toContain('operationSubmitFailed');expect(form.querySelector<HTMLButtonElement>('button')!.disabled).toBe(false);
});

it('shows four stages and keeps an uncertain submission linked to its exact original Session',async()=>{
 const f=await fixture();f.setState({revision:'four',operations:[
 {id:'build',label:'Build',state:'succeeded',enabled:false,group:{id:'build',label:'构建'}},
 {id:'deploy',label:'Replace',state:'succeeded',enabled:false,group:{id:'deploy',label:'替换'}},
 {id:'accept',label:'Accept',state:'succeeded',enabled:false,group:{id:'accept',label:'验收'}},
 {id:'analyze',label:'Analyze plan',state:'unknown',enabled:false,sessionId:'/native/original',progress:{stage:'reconciling',label:'核对原执行'},group:{id:'merge',label:'提交'},cancel:{runId:'analysis-run',enabled:true,affected:[{id:'analyze',label:'Analyze',group:{id:'merge',label:'提交'}},{id:'merge',label:'Merge',group:{id:'merge',label:'提交'}},{id:'cleanup',label:'Cleanup',group:{id:'merge',label:'提交'}}]}},
 {id:'merge',label:'Confirm Git merge',state:'unavailable',enabled:false,group:{id:'merge',label:'提交'}}]});
 f.editor.querySelector<HTMLButtonElement>('[data-action=refresh-item-operations]')!.click();
 await vi.waitFor(()=>expect(f.editor.querySelector('[data-operation-progress=reconciling]')).not.toBeNull());
 expect(f.editor.querySelectorAll('[data-operation-group]')).toHaveLength(4);
 expect(f.editor.querySelector('[data-operation-id=merge]')).toBeNull();
 const section=f.editor.querySelector('[data-operation-group="analyze,merge"]')!;
 expect(section.textContent).toContain('提交');expect(section.querySelectorAll('[data-form=item-operation-cancel] li')).toHaveLength(1);
 section.querySelector<HTMLButtonElement>('[data-session="/native/original"]')!.click();
 await vi.waitFor(()=>{expect(f.openSession).toHaveBeenCalledWith('/native/original');expect(f.editor.hasAttribute('aria-busy')).toBe(false);});
 const cancel=f.editor.querySelector<HTMLFormElement>('[data-form=item-operation-cancel]')!;
 cancel.querySelector<HTMLInputElement>('[name=confirmed]')!.checked=true;cancel.requestSubmit();
 await vi.waitFor(()=>expect(f.service.runItemOperation).toHaveBeenCalledWith('work',expect.objectContaining({action:'cancel',cancel:{runId:'analysis-run'}})));
});
it('routes a submission cleanup retry to cleanup instead of repeating Git merge',async()=>{
 const f=await fixture();f.setState({revision:'cleanup',operations:[
 {id:'analyze',label:'Analyze',state:'succeeded',enabled:false,group:{id:'merge',label:'提交'}},
 {id:'merge',label:'Cleanup',state:'failed',enabled:true,runAction:'cleanup',runLabel:'Retry cleanup',group:{id:'merge',label:'提交'}}]});
 f.editor.querySelector<HTMLButtonElement>('[data-action=refresh-item-operations]')!.click();
 await vi.waitFor(()=>expect(f.editor.querySelector('[data-operation=cleanup]')).not.toBeNull());
 f.editor.querySelector<HTMLButtonElement>('[data-operation=cleanup] button')!.click();
 await vi.waitFor(()=>expect(f.service.runItemOperation).toHaveBeenCalledWith('work',expect.objectContaining({action:'cleanup'})));
});

it('keeps each repository action, revision and related Session on its own management scope',async()=>{
 const f=await fixture(),scopes=['repo-a','repo-b'].map(id=>({id,label:id,contributors:[{itemId:id+'-source',title:id+' source'}],view:{revision:id+'-revision',operations:[{id:'analyze',label:'Analyze',state:'ready' as const,enabled:true,sessionId:'/native/'+id,summary:'Long analysis '.repeat(100),openSessionOnRun:true}]}}));
 f.setState({revision:'root',operations:[],scopes});
 f.service.runItemOperation=vi.fn(async()=>({revision:'root',operations:[],scopes}));
 f.editor.querySelector<HTMLButtonElement>('[data-action=refresh-item-operations]')!.click();
 await vi.waitFor(()=>expect(f.editor.querySelectorAll('[data-operation-scope]')).toHaveLength(2));
 const second=f.editor.querySelector<HTMLElement>('[data-operation-scope=repo-b]')!;
 const link=second.querySelector('[data-session]')??second.querySelector('[data-action=open-session]');
 expect(link).not.toBeNull();expect(second.querySelector('.kanban__operation-launch strong')?.getAttribute('title')).toContain('Long analysis');
 second.querySelector<HTMLButtonElement>('[data-operation=analyze] button')!.click();
 await vi.waitFor(()=>expect(f.service.runItemOperation).toHaveBeenCalledOnce());
 expect(f.service.runItemOperation).toHaveBeenCalledWith('work',expect.objectContaining({itemId:'one',scopeId:'repo-b',expectedRevision:'repo-b-revision',action:'analyze'}));
 expect(f.openSession).toHaveBeenCalledWith('/native/repo-b');
});

it('leads from management status to the required delivery confirmation and submits only that scope',async()=>{
 const f=await fixture(),manager='management-root',read=f.service.item.bind(f.service),query=f.service.query.bind(f.service);
 const task={phase:'waiting-dependency' as const,reason:'GROUP_SETTLEMENT_PENDING',actions:[]};
 f.service.item=async(board,id)=>{const detail=await read(board,id);return id===manager?{...detail,task,item:{...detail.item,planning:{...detail.item.planning!,execution:'children'}}}:detail;};
 f.service.query=async(board,input)=>{const page=await query(board,input);return input?.parentId===manager?{...page,parentTask:task}:page;};
 const delivery=(merged:boolean):KanbanItemOperations=>({revision:'root',operations:[],scopes:[{id:'repo',label:'cx1',contributors:[],view:{
  revision:merged?'after-merge':'review-merge',verificationChecks:['Check formal runtime'],operations:[
   {id:'merge',group:{id:'submit',label:'Submit'},label:'Confirm Git merge',state:merged?'succeeded':'waiting-confirmation',enabled:!merged,confirmation:'Agree to merge first'},
   {id:'accept',label:'Confirm acceptance',state:merged?'waiting-confirmation':'unavailable',enabled:merged,confirmation:'Formal checks passed'}]}}]});
 f.setState(delivery(false));await f.view.openResource('/board/work/'+manager);
 const shortcut=()=>f.editor.querySelector<HTMLButtonElement>('[data-action=show-delivery-confirmation]');
 await vi.waitFor(()=>expect(shortcut()).not.toBeNull());
 expect(f.editor.querySelector('[data-item-diagnostic]')?.textContent).toBe('reviewDeliveryConfirmation');
 expect(f.editor.querySelector('[data-management-verification] li')?.textContent).toBe('Check formal runtime');
 const form=f.editor.querySelector<HTMLFormElement>('[data-operation=merge]')!;
 const confirmation=form.querySelector<HTMLInputElement>('[name=confirmed]')!,submit=form.querySelector<HTMLButtonElement>('button[type=submit]')!;
 expect(submit.textContent).toBe('Confirm Git merge');
 expect(f.editor.querySelector('[data-operation=accept] [data-operation-confirmation]')).toBeNull();
 shortcut()!.click();expect(document.activeElement).toBe(confirmation);
 submit.click();expect(f.service.runItemOperation).not.toHaveBeenCalled();
 f.service.runItemOperation=vi.fn(async()=>{const view=delivery(true);f.setState(view);return view;});
 confirmation.click();submit.click();
 await vi.waitFor(()=>expect(f.service.runItemOperation).toHaveBeenCalledExactlyOnceWith('work',expect.objectContaining({
  itemId:manager,scopeId:'repo',action:'merge',expectedRevision:'review-merge',confirmed:true,operationId:expect.any(String)})));
 await vi.waitFor(()=>expect(f.editor.querySelector('[data-operation=accept] [data-operation-confirmation]')?.textContent).toBe('Confirm acceptance'));
 expect(f.editor.querySelector('[data-operation=accept] [name=confirmed]')).toHaveProperty('checked',false);
});

it('keeps explicit confirmation visible and puts long analysis in contextual hover',async()=>{
 const {itemOperationsView}=await import('../src/operations'),root=document.createElement('div');
 root.innerHTML=itemOperationsView({text:key=>({operationSession:'在 {session} 中执行',operationSessionLink:'会话'}[key]??key),icons:{}} as any,{revision:'r',operations:[{id:'merge',label:'Merge',enabled:true,state:'waiting-confirmation',confirmation:'Confirm',sessionId:'original',statusText:'No conflicts; not merged',summary:'Long report'}]},()=>'/session/original');
 const action=root.querySelector('[data-operation-session]')!;expect(action.textContent).toBe('enterSession');expect(action.querySelector('a')?.textContent).toBe('enterSession');
 expect(action.querySelector('a')?.getAttribute('href')).toBe('/session/original');
 expect(root.querySelector<HTMLInputElement>('[name=confirmed]')?.required).toBe(true);
 expect(root.querySelector('.kanban__operation-launch strong')?.getAttribute('title')).toContain('Long report');
 expect(root.querySelector('.kanban__operation-launch strong')?.getAttribute('title')).toContain('not merged');
 expect(root.querySelector('pre')).toBeNull();
});
it('clears old conflict choices and approval and reloads the scope after source or target invalidation',async()=>{
 const f=await fixture(),form=f.editor.querySelector<HTMLFormElement>('[data-operation=merge]')!;
 const checkbox=form.querySelector<HTMLInputElement>('[name=confirmed]')!,choice=form.querySelector<HTMLSelectElement>('select')!;
 checkbox.checked=true;choice.value='combine';choice.dispatchEvent(new Event('input',{bubbles:true}));
 f.service.runItemOperation=vi.fn(async()=>{throw Object.assign(Error('target changed'),{code:'OPERATION_TARGET_CHANGED_REANALYZE'});});
 f.setState({revision:'updated',code:'OPERATION_TARGET_CHANGED_REANALYZE',operations:[{id:'analyze',label:'Analyze again',enabled:true,state:'ready'}]});
 form.querySelector<HTMLButtonElement>('button')!.click();await vi.waitFor(()=>expect(f.service.itemOperations).toHaveBeenCalledTimes(2));
 expect(checkbox.checked).toBe(false);expect(choice.value).toBe('');
 await vi.waitFor(()=>expect(f.editor.querySelector('[data-operation=merge]')).toBeNull());
 expect(f.editor.querySelector('[data-operation=analyze]')).not.toBeNull();
});

it('keeps successful execution handoff quiet and links its actual management task',async()=>{
 const {itemOperationsView}=await import('../src/operations');const root=document.createElement('div');
 root.innerHTML=itemOperationsView({text:key=>key,icons:{more:'',close:'',refreshView:''}},{revision:'r',owner:{boardId:'b',itemId:'manager'},operations:[],automatic:{state:'completed',stage:'completed'}});
 expect(root.querySelector('[data-progress-item=manager]')).not.toBeNull();
 expect(root.querySelector('form')).toBeNull();expect(root.querySelector('[data-action=refresh-item-operations]')).toBeNull();
 expect(root.textContent).not.toContain('automaticCompletion');expect(root.textContent).not.toContain('operationsTitle');
});

it('shows unavailable management steps directly and omits redundant automatic confirmations',async()=>{
 const {itemOperationsView}=await import('../src/operations'),ui={text:(key:string)=>key,icons:{more:'',close:'',refreshView:''}},root=document.createElement('div');
 const operation={id:'accept',label:'Accept',state:'unavailable' as const,enabled:false,confirmation:'Do not ask before ready'};
 root.innerHTML=itemOperationsView(ui,{revision:'r',operations:[operation]},undefined,true);
 expect(root.querySelector('[data-operation-history]')).toBeNull();expect(root.querySelector('[data-operation-id=accept]')).not.toBeNull();
 root.innerHTML=itemOperationsView(ui,{revision:'r',operations:[{...operation,id:'build',configurable:true}]},undefined,true);
 expect(root.querySelector('[data-form=operation-binding]')).not.toBeNull();
 root.innerHTML=itemOperationsView(ui,{revision:'r',operations:[{...operation,state:'waiting-confirmation',enabled:true}],automatic:{state:'running',stage:'accept'}},undefined,true);
 expect(root.querySelector('[data-operation-id=accept]')).not.toBeNull();expect(root.querySelector('[name=confirmed]')).toBeNull();
 root.innerHTML=itemOperationsView(ui,{revision:'r',operations:[{...operation,state:'waiting-confirmation',enabled:true,fields:[{id:'overlap',label:'Conflicting behavior',choices:[{id:'retain',label:'Retain'}]}]}],automatic:{state:'blocked',stage:'merge',code:'OPERATION_SELECTION_REQUIRED'}},undefined,true);
 expect(root.querySelector('[name=confirmed]')).not.toBeNull();
});

it('shows scope contributors on one heading and direct operation rows with contextual reasons',async()=>{
 const {itemOperationsView}=await import('../src/operations'),root=document.createElement('div');
 const ui={text:(key:string)=>key,icons:{run:'<svg></svg>',refreshView:'<svg></svg>',more:'<svg></svg>',close:''}};
 root.innerHTML=itemOperationsView(ui,{revision:'root',operations:[],scopes:[{id:'repo',label:'cx1',contributors:[{itemId:'source',title:'Implementation'}],view:{revision:'scope-version',operations:[
  {id:'build',label:'Build',state:'unavailable',enabled:false,reason:'Wait for execution'},
  {id:'deploy',label:'Replace',state:'ready',enabled:true,sessionId:'native'}]}}]},id=>'#/session/'+id);
 expect(root.querySelector('.kanban__scope-heading')?.textContent).toContain('cx1Implementation');
 expect(root.querySelector('.kanban__scope-heading [data-action=refresh-item-operations]')?.getAttribute('title')).toBe('operationRefresh');
 expect(root.querySelector('[data-operation-scopes],[data-operation-history],[data-operation-id] > details')).toBeNull();
 expect(root.querySelector('[data-operation=build] button')?.getAttribute('disabled')).not.toBeNull();
 expect(root.querySelector('[data-operation-id=build] [role=img]')?.getAttribute('title')).toContain('Wait for execution');
 expect(root.textContent).not.toContain('Wait for execution');
 expect(root.querySelector('[data-operation-id=deploy] [data-session]')?.getAttribute('data-session')).toBe('native');
 expect(root.querySelectorAll('[data-action=refresh-item-operations]')).toHaveLength(1);
});
it('does not discard unsaved choices or execute anything through the status reload control',async()=>{
 const f=await fixture(),select=f.editor.querySelector<HTMLSelectElement>('[name=choice-confirmed]')!;
 select.value='combine';select.dispatchEvent(new Event('input',{bubbles:true}));
 const reads=vi.mocked(f.service.itemOperations!).mock.calls.length;
 f.editor.querySelector<HTMLButtonElement>('[data-action=refresh-item-operations]')!.click();
 await vi.waitFor(()=>expect(f.editor.querySelector('[data-panel-error]')?.textContent).toContain('unsaved'));
 expect(f.service.itemOperations).toHaveBeenCalledTimes(reads);expect(f.service.runItemOperation).not.toHaveBeenCalled();
 expect(f.editor.querySelector('[name=choice-confirmed]')).toBe(select);expect(select.value).toBe('combine');
});

it('offers stopping dependencies and not-required completion as separate explicit decisions',async()=>{
 const f=await fixture();f.setState({revision:'stop-or-waive',operations:[{id:'build',label:'Build',state:'running',enabled:false,hideRun:true,
  cancel:{runId:'original-build',enabled:true,affected:[{id:'build',label:'Build'},{id:'deploy',label:'Replace'}]},skip:{affected:[{id:'build',label:'Build'},{id:'deploy',label:'Replace'}]}}]});
 f.editor.querySelector<HTMLButtonElement>('[data-action=refresh-item-operations]')!.click();
 await vi.waitFor(()=>expect(f.editor.querySelector('[data-action=operation-cancel-open]')).not.toBeNull());
 const cancel=f.editor.querySelector<HTMLElement>('[data-operation-cancel-panel]')!,skip=f.editor.querySelector<HTMLElement>('[data-operation-skip-panel]')!;
 expect(cancel.hidden).toBe(true);expect(skip.hidden).toBe(true);
 f.editor.querySelector<HTMLButtonElement>('[data-action=operation-cancel-open]')!.click();await vi.waitFor(()=>expect(cancel.hidden).toBe(false));
 expect(cancel.textContent).toContain('operationCancelSkipQuestion');expect(cancel.textContent).toContain('Replace');
 await vi.waitFor(()=>expect(f.editor.hasAttribute('aria-busy')).toBe(false));
 cancel.querySelector<HTMLButtonElement>('[data-action=operation-skip-open]')!.click();await vi.waitFor(()=>expect(skip.hidden).toBe(false));
 expect(cancel.hidden).toBe(true);expect(skip.querySelector<HTMLTextAreaElement>('[name=skip-reason]')?.required).toBe(true);
 expect(skip.querySelector<HTMLInputElement>('[name=confirmed]')?.required).toBe(true);expect(f.service.runItemOperation).not.toHaveBeenCalled();
});

it('shows the concrete failed operation diagnosis beside its original Session link',async()=>{
 const f=await fixture();f.setState({revision:'failed',operations:[{id:'build',label:'Build',state:'failed',enabled:true,code:'OPERATION_RESULT_AGENT_BLOCKED',summary:'BUILD_TARGET_COMPONENT_MISMATCH: expected node, received web <unsafe>',sessionId:'/original'}]});
 f.editor.querySelector<HTMLButtonElement>('[data-action=refresh-item-operations]')!.click();
 await vi.waitFor(()=>expect(f.editor.querySelector('.kanban__operation-diagnostic')?.textContent).toContain('BUILD_TARGET_COMPONENT_MISMATCH'));
 expect(f.editor.querySelector('.kanban__operation-diagnostic unsafe')).toBeNull();
 expect(f.editor.querySelector('[data-operation-id=build] [data-operation-session]')).not.toBeNull();
});

it('chooses the delivery scope and submits one approval without moving to the session',async()=>{
 const f=await fixture(true);
 f.setState({revision:'delivery',deliveryChoices:{action:'merge',steps:[{id:'build',label:'Build'},{id:'deploy',label:'Deploy'},{id:'accept',label:'Verify'}]},
  operations:[{id:'merge',label:'Merge',state:'waiting-confirmation',enabled:true,confirmation:'Approve merge',openSessionOnRun:true}]});
 f.editor.querySelector<HTMLButtonElement>('[data-action=refresh-item-operations]')!.click();
 await vi.waitFor(()=>expect(f.editor.querySelector('[data-delivery-choices]')).not.toBeNull());
 const step=(id:string)=>f.editor.querySelector<HTMLInputElement>(`[name=delivery-step][value=${id}]`)!;
 expect(step('build').checked).toBe(true);
 expect(step('accept').disabled).toBe(true);
 step('deploy').click();step('accept').click();
 expect(f.editor.querySelector<HTMLElement>('[data-delivery-accept-note]')?.hidden).toBe(false);
 step('build').click();
 expect(step('deploy').checked).toBe(false);expect(step('deploy').disabled).toBe(true);expect(step('accept').checked).toBe(false);
 step('build').click();step('deploy').click();
 f.editor.querySelector<HTMLButtonElement>('form[data-operation=merge] button[type=submit]')!.click();
 await vi.waitFor(()=>expect(f.service.runItemOperation).toHaveBeenCalledOnce());
 expect(f.service.runItemOperation).toHaveBeenCalledWith('work',expect.objectContaining({action:'merge',confirmed:true,deliveryThrough:'deploy'}));
 expect(f.openSession).not.toHaveBeenCalled();
});

it('opens a real scoped cleanup retry from the management diagnostic and preserves confirmation',async()=>{
 const f=await fixture(),manager='management-root',read=f.service.item.bind(f.service),query=f.service.query.bind(f.service);
 const task={phase:'waiting-dependency' as const,reason:'GROUP_SETTLEMENT_PENDING',actions:[]};
 f.service.item=async(board,id)=>{const detail=await read(board,id);return id===manager?{...detail,task,item:{...detail.item,planning:{...detail.item.planning!,execution:'children'}}}:detail;};
 f.service.query=async(board,input)=>{const page=await query(board,input);return input?.parentId===manager?{...page,parentTask:task}:page;};
 const delivery=(running:boolean):KanbanItemOperations=>({revision:'aggregate',operations:[],plugins:[{
  id:'software',version:'1',label:'Software',view:{revision:'plugin',operations:[],scopes:[
   {id:'repo',label:'Project',contributors:[],view:{revision:'scope-revision',operations:[{
    id:'merge',runAction:'cleanup',label:'Cleanup',state:running?'running':'failed',enabled:!running,
    ...(running?{}:{code:'WORKTREE_NOT_INTEGRATED'}),
   }]}},
  ]},
 }]});
 f.setState(delivery(false));await f.view.openResource('/board/work/'+manager);
 f.service.runItemOperation=vi.fn(async()=>{const view=delivery(true);f.setState(view);return view;});
 const action=()=>f.editor.querySelector<HTMLButtonElement>('[data-item-diagnostic] [data-action=retry-card-cleanup]');
 await vi.waitFor(()=>expect(action()?.textContent).toBe('operationRetryCleanup'));
 action()!.click();
 await vi.waitFor(()=>expect(document.querySelector('.settings-modal-overlay.show')).not.toBeNull());
 expect(f.service.runItemOperation).not.toHaveBeenCalled();
 document.querySelector<HTMLButtonElement>('.settings-modal-overlay.show .settings-modal-confirm')!.click();
 await vi.waitFor(()=>expect(f.service.runItemOperation).toHaveBeenCalledExactlyOnceWith('work',expect.objectContaining({
  itemId:manager,scopeId:'repo',pluginId:'software',expectedRevision:'scope-revision',action:'cleanup',confirmed:true,
 })));
 await vi.waitFor(()=>expect(f.editor.querySelector('[data-item-diagnostic] [role=status]')?.textContent).toBe('deliveryCleanupRunning'));
 expect(action()).toBeNull();expect(f.openSession).not.toHaveBeenCalled();
});
