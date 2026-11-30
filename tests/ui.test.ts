// @vitest-environment jsdom
import {afterEach, expect, it, vi} from 'vitest';
import {createVFS, MemoryBackend} from '@nestos/vfs-core';
import {createKanbanModule, SeqKanbanStore} from '@nestos/kanban';
import {mountKanban, type KanbanPresentation, type KanbanUIOptions} from '../src';
const closes: Array<() => Promise<void>> = [];
afterEach(async () => {for (const close of closes.splice(0).reverse()) await close(); document.body.replaceChildren();});
const presentation = (prefix: string): KanbanPresentation => ({text: (key,values) => key==='recurrence.projectIdentity'?`Project:${values?.id} ${values?.name}`:`${prefix}:${key}`, icons: {refreshView: '', more: '', close: ''}, log: vi.fn()});
async function fixture(prefix = 'one', mountNavigation?: (container: HTMLElement) => () => void, referenceLink?:KanbanUIOptions['referenceLink'], openTaskDiscussion?:KanbanUIOptions['openTaskDiscussion']) {
    const {manager} = await createVFS({rootBackend: new MemoryBackend()});
    closes.push(() => manager.dispose());
    const store = await SeqKanbanStore.open(await manager.openFileSystem('/'));
    const service = createKanbanModule({store, actor: {kind: 'human', id: 'person'}, authorize: async () => {}, log: vi.fn()});
    const root = document.createElement('section'); document.body.append(root);
    Object.assign(service,{recordResources:async()=>[{reference:{system:'project',id:'one'},label:'One',group:'cell'}]});
    const openSession=vi.fn();
    const view = await mountKanban(root, {service, presentation: presentation(prefix), selected: vi.fn(), openSession, mountNavigation, referenceLink, openTaskDiscussion});
    closes.push(() => view.destroy());
    return {root, service, view,openSession};
}
async function idle(root: HTMLElement) {await vi.waitFor(() => expect(root.querySelector('main')!.hasAttribute('aria-busy')).toBe(false));}
async function click(root: HTMLElement, selector: string) {await vi.waitFor(() => expect(root.querySelector(selector)).not.toBeNull()); root.querySelector<HTMLButtonElement>(selector)!.click(); await idle(root);}
function fill(root: HTMLElement, name: string, value: string) {
    const field = root.querySelector<HTMLInputElement>(`[name=${name}]`)!;
    field.value = value; field.dispatchEvent(new Event('input', {bubbles: true}));
}
async function submit(root: HTMLElement, kind: string) {if(kind==='decision-conversation')await vi.waitFor(()=>expect(root.querySelector('[name=primaryResource]')).not.toBeNull());if (kind === 'board') fill(root, 'id', 'test-board'); await click(root, `[data-form=${kind}] button:not([type])`);}
it('mounts an independent board, completes and restores work entirely through DOM controls', async () => {
    const {root, service} = await fixture();
    await click(root, '[data-action=new-board]'); fill(root, 'title', '<Independent>'); await submit(root, 'board');
    expect(root.querySelector('main h2')?.textContent).toBe('<Independent>'); expect(root.querySelector('independent')).toBeNull();
    expect(root.querySelector('[name=execution]')).toBeNull();
    await service.execute('test-board',{operationId:'first',expectedRevision:1,command:{type:'create-item',item:{id:'first',taskType:'coordination',title:'First',responsibility:'Do work',acceptance:'Verify'}}});
    await click(root,'[data-action=refresh]');
    const board = (await service.list())[0], id = board.items[0].id;
    await click(root, `[data-item="${id}"]`);
    const header = root.querySelector('[data-panel] .kanban__panel-header')!;
    expect(header.querySelector('.ui-content-titlebar')?.firstElementChild?.getAttribute('data-action')).toBe('close-panel');
    expect(header.querySelector('h3')?.getAttribute('title')).toContain('First');
    expect(header.querySelector('h3')?.getAttribute('title')).toContain('KBC-1-1');
    expect(header.querySelector('[data-action=copy-link]')?.getAttribute('data-copy')).toBe(`/board/${board.id}/${id}`);
    expect(root.querySelector('[data-panel] .kanban__reference')).toBeNull();
    await click(root, '[data-panel] .kanban__panel-back');
    expect(root.querySelector<HTMLElement>('[data-panel]')!.hidden).toBe(true);
    await click(root, `[data-item="${id}"]`);
    await click(root,'[data-action=new-child]');fill(root,'title','Execution');fill(root,'responsibility','Do work');fill(root,'acceptance','Verify');await submit(root,'item');
    await click(root, '[data-action=ready]'); await submit(root, 'claim'); fill(root, 'resultRef', 'record:result'); await submit(root, 'submit');
    const child=(await service.read(board.id)).items.find(item=>item.title==='Execution')!;expect(child.status).toBe('completed');
    await click(root,`[data-panel] [data-item="${id}"]`);
    root.querySelector<HTMLButtonElement>('[data-action=archive]')!.click();await vi.waitFor(()=>expect(document.querySelector('.settings-modal-confirm')).not.toBeNull());document.querySelector<HTMLButtonElement>('.settings-modal-confirm')!.click();await idle(root); expect((await service.item(board.id, id)).archive).toBeDefined();
    await click(root, '[data-action=restore]'); expect((await service.item(board.id, id)).archive).toBeUndefined();
});
it('keeps reference and secondary actions in the menu and preserves filters and host navigation across refreshes', async () => {
    const release = vi.fn(), mount = vi.fn((container: HTMLElement) => {
        const button = document.createElement('button'); button.dataset.hostNavigation = ''; container.append(button); return release;
    });
    const {root, view} = await fixture('one', mount);
    await click(root, '[data-action=new-board]'); fill(root, 'title', 'Mobile board'); await submit(root, 'board');
    const header = root.querySelector('main .kanban__page-header')!;
    expect(header.querySelector('.kanban__board-heading code')).toBeNull();
    expect(header.querySelector('.kanban__menu-reference')).toBeNull();
    expect(header.querySelector('.kanban__menu [data-action=refresh]')).toBeNull();
    expect(header.querySelector('[data-titlebar-action][data-action=refresh]')).not.toBeNull();
    expect(root.querySelector('[data-host-navigation]')).not.toBeNull();
    const filter = root.querySelector<HTMLSelectElement>('[name=view]')!; filter.value = 'archive';
    expect(filter.parentElement?.classList.contains('kanban__filter-extras')).toBe(true);
    await click(root, '[data-form=filter] button[type=submit]');
    expect(root.querySelector<HTMLSelectElement>('[name=view]')!.value).toBe('archive');
    expect(mount).toHaveBeenCalledTimes(3); expect(release).toHaveBeenCalledTimes(2);
    await view.destroy(); expect(release).toHaveBeenCalledTimes(3);
});
it('isolates presentation between simultaneous instances and preserves drafts through failed writes', async () => {
    const first = await fixture('first'), second = await fixture('second');
    await click(first.root, '[data-action=new-board]'); fill(first.root, 'title', 'Draft');
    first.view.invalidateFromEvents();
    await expect(first.view.openResource('/')).rejects.toThrow('first:unsaved');
    vi.spyOn(first.service, 'create').mockRejectedValueOnce(Object.assign(new Error('private text'), {code: 'EIO'}));
    await submit(first.root, 'board');
    expect(first.root.querySelector<HTMLInputElement>('[name=title]')!.value).toBe('Draft');
    expect(first.root.textContent).toContain('EIO'); expect(first.root.textContent).not.toContain('private text');
    expect(first.root.textContent).not.toContain('second:'); expect(second.root.textContent).not.toContain('first:');
    await submit(first.root, 'board'); expect((await first.service.list())).toHaveLength(1);
});
it('configures published AI targets through the board menu and defaults to independent acceptance', async () => {
    const {root, service} = await fixture();
    const catalog = {targets: [{label: 'Planner', reference: {system: 'published', id: 'planner', revision: '1'}},
        {label: 'Executor', reference: {system: 'published', id: 'executor', revision: '1'}}],
        coordinator: {kind: 'service' as const, id: 'planner'}, worker: {kind: 'service' as const, id: 'worker'}};
    Object.assign(service, {automationCatalog: async () => catalog});
    await click(root, '[data-action=new-board]'); fill(root, 'title', 'AI work'); await submit(root, 'board');
    expect(root.querySelector('.kanban__menu [data-action=automation]')).not.toBeNull();
    await click(root, '[data-action=automation]');
    expect(root.querySelector<HTMLInputElement>('[name=autoAccept]')!.checked).toBe(false);
    fill(root, 'planner', JSON.stringify(catalog.targets[0].reference)); fill(root, 'executor', JSON.stringify(catalog.targets[1].reference));
    root.querySelector<HTMLInputElement>('[name=enabled]')!.checked = true;
    await submit(root, 'automation');
    const board = (await service.list())[0];
    expect(board.automation).toMatchObject({enabled: true, autoAccept: false, planner: catalog.targets[0].reference});
    expect(board.policy.review).toBe('independent');
    expect(board.members?.find(member => member.id === 'worker')?.roles).toContain('worker');
    expect(root.querySelector<HTMLElement>('[data-panel]')!.hidden).toBe(true);
});
it('shows host preparation choices when selected and persists explicit commit policy', async () => {
    const {root, service} = await fixture();
    const reference = {system: 'host-preparation', id: 'isolated', revision: '1'};
    const catalog = {targets: [{label: 'Agent', reference: {system: 'published', id: 'agent', revision: '1'}}],
        preparations: [{label: 'Workspace', reference, options: [{name: 'commit', label: 'Commit policy', defaultValue: 'changes', choices: [
            {value: 'changes', label: 'Keep changes'}, {value: 'worktree', label: 'Commit in task branch'}]}]}],
        coordinator: {kind: 'service' as const, id: 'planner'}, worker: {kind: 'service' as const, id: 'worker'}};
    Object.assign(service, {automationCatalog: async () => catalog});
    await click(root, '[data-action=new-board]'); fill(root, 'title', 'Policy'); await submit(root, 'board');
    await click(root, '[data-action=automation]');
    const preparation = root.querySelector<HTMLSelectElement>('[name=preparation]')!;
    preparation.value = JSON.stringify(reference); preparation.dispatchEvent(new Event('change', {bubbles: true}));
    expect(root.querySelector<HTMLSelectElement>('[name=preparation-option-commit]')?.value).toBe('changes');
    fill(root, 'preparation-option-commit', 'worktree');
    fill(root, 'planner', JSON.stringify(catalog.targets[0].reference)); fill(root, 'executor', JSON.stringify(catalog.targets[0].reference));
    await submit(root, 'automation');
    expect((await service.list())[0].automation).toMatchObject({preparation: reference, preparationOptions: {commit: 'worktree'}});
    const board = (await service.list())[0];
    await service.execute(board.id, {operationId: 'reorder-reference', expectedRevision: board.revision, command: {
        type: 'configure-automation', settings: {...board.automation!, preparation: {id: reference.id, revision: reference.revision, system: reference.system}}}});
    await viewRefresh();
    async function viewRefresh() {
        await click(root, '[data-action=refresh]'); await click(root, '[data-action=automation]');
        expect(root.querySelector<HTMLSelectElement>('[name=preparation-option-commit]')?.value).toBe('worktree');
    }

});

it('lists children on a feature, prefills its parent when creating work, and opens the parent from a task', async () => {
    const f = await fixture();
    const board = await f.service.create({id: 'hierarchy', title: 'Project', scope: {kind: 'system'}, members: [{kind: 'human', id: 'person', responsibility: 'Manage'}]});
    await f.service.execute(board.id, {operationId: 'feature', expectedRevision: board.revision, command: {type: 'create-item',
        item: {id: 'feature', title: 'Cloze modes', responsibility: 'Support modes', acceptance: 'Verified'}, planning: {kind: 'feature', priority: 2, dependencies: [], references: []}}});
    await f.view.openResource('/board/hierarchy/feature');
    await vi.waitFor(() => expect(f.root.querySelector('[data-children-list]')?.children).toHaveLength(0));
    await click(f.root, '[data-action=new-child]');
    expect(new FormData(f.root.querySelector('[data-form=item]')!).get('parentId')).toBe('feature');
    expect(new FormData(f.root.querySelector('[data-form=item]')!).get('kind')).toBe('task');
    fill(f.root, 'title', 'Implement'); fill(f.root, 'responsibility', 'Code'); fill(f.root, 'acceptance', 'Tests'); await submit(f.root, 'item');
    const child = (await f.service.read(board.id)).items.find(item => item.title === 'Implement')!;
    expect(child.planning?.parentId).toBe('feature');
    await click(f.root, '[data-panel] [data-item=feature]');
    await vi.waitFor(() => expect(f.root.querySelector('[data-children]')?.textContent).toContain('Implement'));
    await click(f.root, '[data-children] [data-item]'); expect(f.view.getActiveResourceId()).toBe('/board/hierarchy/' + child.id);
});
it('runs a decision on its current board by default and requires an explicit action for a new board', async () => {
    const f = await fixture();
    const board = await f.service.create({id: 'development', title: 'Development', scope: {kind: 'system'}, members: [{kind: 'human', id: 'person', responsibility: 'Manage', roles: ['worker', 'reviewer', 'coordinator']}]});
    let state = await f.service.execute(board.id, {operationId: 'decision', expectedRevision: board.revision, command: {type: 'append-record',
        record: {id: 'cloze', kind: 'decision', title: 'Cloze', content: 'Add modes', rationale: 'Tested', itemIds: [], sources: []}}});
    await f.service.execute(board.id, {operationId: 'approve', expectedRevision: state.revision, command: {type: 'review-record', recordId: 'cloze', accept: true}});
    const runRecord = vi.fn(async () => ({id: 'run', recordId: 'cloze', recordRevision: 2, boardId: board.id, state: 'running', createdAt: 1, updatedAt: 1}));
    Object.assign(f.service, {recordExecutions: async () => [], runRecord});
    await f.view.openResource('/board/development/@record/cloze');
    await click(f.root, '[data-action=run-record]');
    expect(runRecord).toHaveBeenLastCalledWith(board.id, expect.objectContaining({placement: 'current-board'}));
    const separate = f.root.querySelector<HTMLButtonElement>('[data-action=run-record-separate]')!;
    separate.closest('details')!.open = true; await click(f.root, '[data-action=run-record-separate]');
    expect(runRecord).toHaveBeenLastCalledWith(board.id, expect.objectContaining({placement: 'new-board'}));
});
it('opens the existing task repair flow directly from a decision card', async () => {
    const {root,service,view,openSession}=await fixture();
    const board=await service.create({id:'source',title:'Decisions',scope:{kind:'system'},
        members:[{kind:'human',id:'person',responsibility:'Manage',roles:['reviewer','coordinator']}]});
    const state=await service.execute(board.id,{operationId:'propose',expectedRevision:board.revision,command:{type:'append-record',
        record:{id:'decision',kind:'decision',title:'Decision',content:'Scope',rationale:'Reason',itemIds:[],sources:[]}}});
    await service.execute(board.id,{operationId:'approve',expectedRevision:state.revision,
        command:{type:'review-record',recordId:'decision',accept:true}});
    const recordExecutions=vi.fn(async()=>[{id:'run',recordId:'decision',recordRevision:2,boardId:'work',state:'running',
        createdAt:1,updatedAt:1,rootItemId:'manager',managementTasks:[{id:'manager',
            task:{phase:'error',reason:'GROUP_CHILD_ERROR',actions:['fix']}}]}]);
    const fixTask=vi.fn(async()=>({sessionId:'repair'}));
    Object.assign(service,{recordExecutions,fixTask});

    await view.openResource('/board/source/@record/decision');
    expect(recordExecutions).toHaveBeenCalledWith('source','decision',{includeManagementTasks:true});
    expect(root.querySelector('[data-decision-management-task] [data-task-phase=error]')).not.toBeNull();
    expect(root.querySelector('[data-decision-management-task]')?.closest('.kanban__detail-chrome')).toBeNull();
    await click(root,'[data-decision-management-task] [data-action=task-fix]');
    expect(fixTask).toHaveBeenCalledWith('work',{itemId:'manager',operationId:expect.any(String)});
    expect(openSession).toHaveBeenCalledWith('repair');
});

it.each(['coordination','execution'] as const)('reloads system configuration from the %s task session controls',async taskType=>{
    const {root,service,view}=await fixture();
    const board=await service.create({id:'config-board',title:'Board',scope:{kind:'system'},
        members:[{kind:'human',id:'person',responsibility:'Manage',roles:['coordinator','worker']}]});
    const parent=taskType==='execution'?await service.execute(board.id,{operationId:'parent',expectedRevision:board.revision,command:{type:'create-item',
        item:{id:'manager',title:'Manager',taskType:'coordination',responsibility:'Manage',acceptance:'Delivered'}}}):board;
    await service.execute(board.id,{operationId:'create',expectedRevision:parent.revision,command:{type:'create-item',
        item:{id:'task',title:'Task',taskType,responsibility:'Work',acceptance:'Verified'},
        ...(taskType==='execution'?{planning:{kind:'task',parentId:'manager',priority:2,dependencies:[],references:[]}}:{})}});
    const current={sessionId:'current-session',resourceId:'/folder:cx1/@harness/codex/native',state:'idle',stale:false,recent:false};
    const reloadTaskConfiguration=vi.fn(async()=>({revision:'a'.repeat(64)}));
    Object.assign(service,{reloadTaskConfiguration,executionSession:async()=>({current,history:[]}),
        planningSession:async()=>({...current,itemId:'task',analysisId:'analysis'})});
    await view.openResource('/board/config-board/task');
    const selector='[data-execution-session] [data-action=reload-task-configuration]';
    await vi.waitFor(()=>expect(root.querySelector(selector)?.getAttribute('title')).toContain('reloadTaskConfigurationHelp'));
    await click(root,selector);
    expect(reloadTaskConfiguration).toHaveBeenCalledWith('config-board',{itemId:'task',sessionId:'current-session',operationId:expect.any(String)});
    expect(root.querySelector('[data-configuration-status]')?.textContent).toContain('aaaaaaaaaaaa');
});

it('renders coordination summary directly below the execution list and hides configuration controls on closed tasks', async () => {
    const {root,service,view}=await fixture();
    const board=await service.create({id:'coord-board',title:'Board',scope:{kind:'system'},
        members:[{kind:'human',id:'person',responsibility:'Manage',roles:['coordinator','worker']}]});
    const created=await service.execute(board.id,{operationId:'create',expectedRevision:board.revision,command:{type:'create-item',
        item:{id:'coord',title:'Coord',taskType:'coordination',responsibility:'Manage',acceptance:'Delivered'}}});
    const readItem=service.item.bind(service);
    const current={sessionId:'coord-session',itemId:'coord',analysisId:'analysis',resourceId:'/folder:cx1/@harness/codex/native',state:'idle' as const,stale:false,recent:false,
        coordination:{state:'idle' as const,summary:'All child tasks are completed.'}};
    Object.assign(service,{item:async(boardId:string,itemId:string)=>{
        const result=await readItem(boardId,itemId);
        return itemId==='coord'&&created?{...result,item:{...result.item,status:'completed' as const}}:result;
    },reloadTaskConfiguration:vi.fn(),checkTaskConfiguration:vi.fn(),planningSession:async()=>current});
    await view.openResource('/board/coord-board/coord');
    await vi.waitFor(()=>expect(root.querySelector('[data-coordination-summary]')?.textContent).toContain('All child tasks are completed.'));
    expect(root.querySelector('[data-coordination-summary] details')).toBeNull();
    expect(root.querySelector('[data-coordination-details]')?.textContent).not.toContain('All child tasks are completed.');
    const participationChildren=[...(root.querySelector('.kanban__participation')?.children??[])];
    const execIdx=participationChildren.findIndex(el=>el.classList.contains('kanban__execution-list'));
    const summaryIdx=participationChildren.findIndex(el=>el.hasAttribute('data-coordination-summary'));
    expect(execIdx).toBeGreaterThanOrEqual(0);
    expect(summaryIdx).toBeGreaterThan(execIdx);
    expect(root.querySelector('[data-action=reload-task-configuration]')).toBeNull();
    expect(root.querySelector('[data-action=check-task-configuration]')).toBeNull();
});

it('guides report recovery with one action and checks pending delivery without replaying it',async()=>{
    const {root,service,view}=await fixture();
    const board=await service.create({id:'reports',title:'Reports',scope:{kind:'system'},
        members:[{kind:'human',id:'person',responsibility:'Manage',roles:['coordinator','worker']}]});
    const parent=await service.execute(board.id,{operationId:'parent',expectedRevision:board.revision,command:{type:'create-item',
        item:{id:'manager',title:'Manager',taskType:'coordination',responsibility:'Manage',acceptance:'Delivered'}}});
    await service.execute(board.id,{operationId:'child',expectedRevision:parent.revision,command:{type:'create-item',
        item:{id:'task',title:'Task',taskType:'execution',responsibility:'Work',acceptance:'Verified'},
        planning:{kind:'task',parentId:'manager',priority:2,dependencies:[],references:[]}}});
    const item=service.item.bind(service);
    let receipt:import('@nestos/kanban/contracts').KanbanRecoveryReceipt|undefined,files=12;
    const inspectTaskReports=vi.fn(async()=>({files,bytes:10,maxFiles:10,maxBytes:100,directories:[]}));
    const reloadTaskConfiguration=vi.fn(async()=>({revision:'a'.repeat(64)}));
    const recoverTask=vi.fn(async(_board,request)=>{
        receipt={operationId:request.operationId,state:'pending',checkedAt:1,code:request.action==='reconcile-report'?'REPORT_HANDOFF_SETTLEMENT_PENDING':'ECANCELLED'};
        return receipt;
    });
    const taskRecovery=vi.fn(async()=>({itemId:'task',sessionId:'original',revision:'r',related:[],
        canRetry:false,canSelectCurrentVersion:false,reportHandoff:{code:'SOFTWARE_REPORT_BUDGET_EXCEEDED',canRecheck:true,receipt}}));
    Object.assign(service,{item:async(boardId:string,itemId:string)=>{
        const result=await item(boardId,itemId);
        return itemId==='task'?{...result,task:{phase:'error',actions:[]}}:result;
    },inspectTaskReports,reloadTaskConfiguration,recoverTask,taskRecovery});
    await view.openResource('/board/reports/task');
    await click(root,'[data-action=report-resolve]');
    expect(recoverTask).not.toHaveBeenCalled();
    await click(root,'[data-action=report-organize]');
    expect(reloadTaskConfiguration).toHaveBeenCalledWith('reports',expect.objectContaining({sessionId:'original',purpose:'report-handoff'}));
    files=4;
    await click(root,'[data-action=report-resolve]');
    await click(root,'[data-action=report-check-receipt]');
    const first=recoverTask.mock.calls[0][1];
    expect(recoverTask).toHaveBeenLastCalledWith('reports',expect.objectContaining({action:'reconcile-report',operationId:first.operationId}));
    await click(root,'[data-action=report-check-receipt]');
    expect(recoverTask).toHaveBeenCalledTimes(2);
});

it('renders real Session anchors and preserves modified clicks for browser tabs', async () => {
    const f = await fixture();
    const board = await f.service.create({id: 'links', title: 'Links', scope: {kind: 'system'}, members: [{kind: 'human', id: 'person', responsibility: 'Manage'}]});
    await f.service.execute('links',{operationId:'management',expectedRevision:1,command:{type:'create-item',item:{id:'management-root',taskType:'coordination',title:'Manage work',responsibility:'Coordinate',acceptance:'All children accepted'}}});
    await f.service.execute(board.id, {operationId: 'task', expectedRevision: 2, command: {type: 'create-item', item: {id: 'task', title: 'Task', responsibility: 'Work', acceptance: 'Verified'},planning:{kind:'task',parentId:'management-root',priority:2,dependencies:[],references:[]}}});
    Object.assign(f.service, {executionSession: async () => ({current: {sessionId: 'execution', title: 'Execution', state: 'running', observedAt: 1}, history: [{sessionId: 'execution', current: true}]})});
    const {KanbanWorkbench} = await import('../src');
    const editor = document.createElement('main'); document.body.append(editor); const openSession = vi.fn(async () => {});
    const view = new KanbanWorkbench({editor, service: f.service, presentation: presentation('links'), selected: vi.fn(), openSession,
        sessionUrl: id => '#/workbench/' + id, initialResource: '/board/links/task'}); closes.push(() => view.destroy()); await view.start();
    const anchor = editor.querySelector<HTMLAnchorElement>('a[data-session=execution]')!;
    expect(anchor.href).toContain('#/workbench/execution'); expect(editor.querySelector('a[target=_blank]')).toBeNull();
    expect(editor.querySelectorAll('.kanban__execution-detail a[data-session=execution]')).toHaveLength(1);
    const modified = new MouseEvent('click', {bubbles: true, cancelable: true, ctrlKey: true}); anchor.dispatchEvent(modified);
    expect(modified.defaultPrevented).toBe(false); expect(openSession).not.toHaveBeenCalled();
    anchor.click(); await vi.waitFor(() => expect(openSession).toHaveBeenCalledWith('execution'));
});
it('shows projected activity as a read-only record with independently resolved Session links', async () => {
    const f = await fixture(); const board = await f.service.create({id: 'logs', title: 'Logs', scope: {kind: 'system'}, members: [{kind: 'human', id: 'person', responsibility: 'Manage'}]});
    const record = {id: 'activity-one', title: 'Completed', kind: 'log', content: 'Verified', status: 'confirmed', origin: 'flow', author: {kind: 'service', id: 'system'}, createdAt: 1, updatedAt: 1,
        itemIds: [], sources: [], revision: 1, activity: {stage: 'execution.succeeded', result: 'success'}, externalRefs: [{system: 'opaque', id: 'session'}, {system: 'opaque', id: 'alias'}]};
    const executions = vi.fn(async () => {throw new Error('Must not query a log as a decision');});
    Object.assign(f.service, {record: async () => record, recordExecutions: executions});
    const {KanbanWorkbench} = await import('../src'); const editor = document.createElement('main'); document.body.append(editor);
    const view = new KanbanWorkbench({editor, service: f.service, presentation: presentation('logs'), selected: vi.fn(), openSession: vi.fn(), initialResource: '/board/logs/@record/activity-one',
        referenceLink: async () => ({href: '#/workbench/session', label: 'Execution', sessionId: 'session'})}); closes.push(() => view.destroy()); await view.start();
    expect(editor.querySelector('[data-form=record-link]')).toBeNull(); expect(executions).not.toHaveBeenCalled();
    expect(editor.querySelector<HTMLAnchorElement>('[data-reference-links] a')!.href).toContain('#/workbench/session');
    expect(editor.querySelectorAll('[data-reference-links] a[data-session=session]')).toHaveLength(1);
    expect(editor.querySelectorAll('[data-reference-links] a[target=_blank]')).toHaveLength(0);
});
it('returns an updated log view to the first page when background activity invalidates its cursor', async () => {
    const f = await fixture();
    await f.service.create({id: 'paging', title: 'Paging', scope: {kind: 'system'}, members: [{kind: 'human', id: 'person', responsibility: 'Manage'}]});
    const records = vi.fn(async (_board: string, query?: {cursor?: string}) => {
        if (query?.cursor) throw Object.assign(new Error('Stale'), {code: 'CURSOR_STALE'});
        return {revision: 1, total: 100, items: [], nextCursor: 'first-page'};
    }); Object.assign(f.service, {records});
    await f.view.openResource('/board/paging/@log'); await click(f.root, '[data-action=records-next]');
    expect(records.mock.calls.some(call => call[1]?.cursor === 'first-page')).toBe(true);
    expect(records.mock.calls.at(-1)![1]?.cursor).toBeUndefined();
    expect(f.root.querySelector('[data-action=records-first]')).toBeNull();
    expect(f.root.querySelector('[data-error]')?.textContent).toBe('');
});

it('uses a single locked resource for a task child and keeps decision resource selection multiple',async()=>{
    const f=await fixture(),reference={system:'project',id:'one'},resources=[{reference,label:'One'},{reference:{system:'project',id:'two'},label:'Two'}];
    Object.assign(f.service,{itemResources:vi.fn(async()=>({resources,selected:reference,required:true,readonly:true})),recordResources:async()=>resources});
    const board=await f.service.create({id:'resource-work',title:'Work',scope:{kind:'system'},members:[{kind:'human',id:'person',responsibility:'Manage'}]});
    await f.service.execute(board.id,{operationId:'create-parent',expectedRevision:board.revision,command:{type:'create-item',item:{id:'parent',title:'Parent',responsibility:'Work',acceptance:'Reviewed',externalRefs:[reference]}}});
    await f.view.openResource('/board/resource-work/parent');await click(f.root,'[data-action=new-child]');
    const form=f.root.querySelector<HTMLFormElement>('[data-form=item]')!,select=form.querySelector<HTMLSelectElement>('[name=itemResource]')!;
    expect(select.multiple).toBe(false);expect(select.disabled).toBe(true);expect(new FormData(form).get('kind')).toBe('task');
    expect(JSON.parse(String(new FormData(form).get('itemResource')))).toEqual(reference);
    fill(f.root,'title','Child');fill(f.root,'responsibility','Only child work');fill(f.root,'acceptance','Checked');await submit(f.root,'item');
    const child=(await f.service.read(board.id)).items.find(item=>item.title==='Child')!;
    expect(child.externalRefs).toEqual([reference]);expect(child.planning?.parentId).toBe('parent');
    const start=vi.fn(async()=>({id:'discussion',boardId:board.id,state:'clarifying',resourceId:'/native/decision',createdAt:1}));
    Object.assign(f.service,{startRecordConversation:start});
    await f.view.openResource('/board/resource-work/@decision');await click(f.root,'[data-action=new-decision]');
    const once=f.root.querySelector<HTMLInputElement>('input[name=decisionRunMode][value=once]')!;
    const recurring=f.root.querySelector<HTMLInputElement>('input[name=decisionRunMode][value=recurring]')!;
    const fields=f.root.querySelector<HTMLFieldSetElement>('[data-recurrence-fields]')!;
    expect(once.checked).toBe(true);expect(fields.disabled).toBe(true);
    recurring.checked=true;recurring.dispatchEvent(new Event('change',{bubbles:true}));
    expect(fields.disabled).toBe(false);
    await submit(f.root,'decision-conversation');
    expect(start).toHaveBeenCalledWith(board.id,{operationId:expect.any(String),resources:[reference],primaryResource:reference,
        recurrence:expect.objectContaining({state:'active',trigger:'fixed',maxConcurrency:1,cadence:{kind:'interval',milliseconds:3600000}})});
    expect(f.openSession).toHaveBeenCalledWith('/native/decision');
    expect(f.root.querySelector('[data-form=record]')).toBeNull();
});

it('opens the card execution link directly without opening task details or nesting interactive controls',async()=>{
    const f=await fixture();
    await f.service.create({id:'direct-session',title:'Board',scope:{kind:'system'},members:[{kind:'human',id:'person',responsibility:'Manage'}],policy:{requireEstimate:false}});
    await f.service.execute('direct-session',{operationId:'management',expectedRevision:1,command:{type:'create-item',item:{id:'management-root',taskType:'coordination',title:'Manage work',responsibility:'Coordinate',acceptance:'All children accepted'}}});
    await f.service.execute('direct-session',{operationId:'create',expectedRevision:2,command:{type:'create-item',item:{id:'task',title:'Task',responsibility:'Work',acceptance:'Verified'},planning:{kind:'task',parentId:'management-root',priority:2,dependencies:[],references:[]}}});
    Object.assign(f.service,{queryActivity:async(board:string,query:Parameters<typeof f.service.query>[1])=>{
        const page=await f.service.query(board,query);
        const decorate=(item:any)=>({...item,execution:{sessionId:'execution',resourceId:'/native/execution',state:'running',observedAt:1}});
        return {...page,items:page.items.map(decorate),groups:page.groups?.map(group=>({...group,items:group.items.map(decorate)}))};
    }});
    const {KanbanWorkbench}=await import('../src');
    const editor=document.createElement('main');document.body.append(editor);const openSession=vi.fn(async()=>{});
    const view=new KanbanWorkbench({editor,service:f.service,presentation:presentation('direct'),selected:vi.fn(),openSession,
        sessionUrl:id=>'#/workbench/'+id,initialResource:'/board/direct-session'});closes.push(()=>view.destroy());await view.start();
    await vi.waitFor(()=>expect(editor.querySelector('.kanban__card a[data-session]')).not.toBeNull());
    const link=editor.querySelector<HTMLAnchorElement>('.kanban__card a[data-session="/native/execution"]')!;
    expect(link.textContent).toBe('direct:enterSession');expect(link.closest('button')).toBeNull();
    expect(editor.querySelector('.kanban__card button[data-item=task]')).not.toBeNull();
    const title=editor.querySelector<HTMLButtonElement>('.kanban__item-open[data-item=task]')!;
    expect(title.dataset.item).toBe('task');expect(title.dataset.session).toBeUndefined();
    expect(editor.querySelector('[data-item-summary]')?.textContent).not.toContain('direct:itemCreatedAt');
    link.click();await vi.waitFor(()=>expect(openSession).toHaveBeenCalledExactlyOnceWith('/native/execution'));
    expect(editor.querySelector<HTMLElement>('[data-panel]')!.hidden).toBe(true);
    editor.querySelector<HTMLButtonElement>('.kanban__item-open')!.click();
    expect(openSession).toHaveBeenCalledTimes(1);
});

it('removes run actions for completed decisions and directs users to new follow-up tasks',async()=>{
    const {recordDetail}=await import('../src/context-view');
    const html=recordDetail(presentation('done'),{id:'decision',kind:'decision',status:'confirmed',title:'Done',author:{id:'person'},itemIds:[],sources:[],createdAt:1} as never,
        {id:'board',title:'Board',items:[]} as never,[{id:'run',boardId:'board',state:'completed'} as never]);
    const root=document.createElement('div');root.innerHTML=html;
    expect(root.querySelector('[data-action=run-record]')).toBeNull();expect(root.querySelector('[data-action=run-record-separate]')).toBeNull();
    expect(root.textContent).toContain('done:completedFollowup');
});

it('exposes cancellation and deletion through DOM controls and keeps deleted item history readable', async () => {
    const {root,service}=await fixture();
    await click(root,'[data-action=new-board]');fill(root,'title','Lifecycle');await submit(root,'board');
    await service.execute('test-board',{operationId:'cancel-me',expectedRevision:1,command:{type:'create-item',item:{id:'cancel-me',taskType:'coordination',title:'Cancel me',responsibility:'Work',acceptance:'Verify'}}});
    await click(root,'[data-action=refresh]');
    const board=(await service.list())[0],id=board.items[0].id;
    await click(root,`[data-item="${id}"]`);
    await click(root,'[data-action=task-cancel]');
    const pending=(await service.item(board.id,id)).item;
    expect(pending.control?.action).toBe('cancel');
    expect(root.querySelector('[data-task-phase=cancelling]')).not.toBeNull();
    await service.execute(board.id,{operationId:'stopped',expectedRevision:(await service.read(board.id)).revision,command:{type:'control-receipt',itemId:id,controlId:pending.control!.id,state:'cancelled'}});
    await click(root,'[data-action=refresh]');
    root.querySelector<HTMLButtonElement>('[data-action=task-delete]')!.click();
    await vi.waitFor(()=>expect(document.querySelector('.settings-modal-confirm')).not.toBeNull());document.querySelector<HTMLButtonElement>('.settings-modal-confirm')!.click();await idle(root);
    expect((await service.query(board.id,{view:'all'})).items).toEqual([]);
    expect((await service.item(board.id,id)).item.deletedAt).toBeTypeOf('number');
});

it('accepts a readable task ID or lets the host allocate it, always retaining a reference number', async () => {
    const {root,service} = await fixture();
    await click(root,'[data-action=new-board]');fill(root,'title','IDs');await submit(root,'board');
    for (const [title,id] of [['Named','my-task'],['Automatic','']]) {
        await service.execute('test-board',{operationId:'create-'+title,expectedRevision:(await service.read('test-board')).revision,command:{type:'create-item',item:{...(id?{id}:{}),taskType:'coordination',title,responsibility:'Build',acceptance:'Verify'}}});
    }
    const items = (await service.read('test-board')).items;
    expect(items.map(item=>[item.id,item.number])).toEqual([['my-task',1],['task-002',2]]);
});

it('confirms decision cleanup and sends its displayed revision through the lifecycle service',async()=>{
    const f=await fixture();const controlRecord=vi.fn(async()=>{});
    await f.service.create({id:'cleanup',title:'Cleanup',scope:{kind:'system'},members:[{kind:'human',id:'person',responsibility:'Manage',roles:['coordinator','reviewer']}]});
    await f.service.execute('cleanup',{operationId:'decision',expectedRevision:1,command:{type:'append-record',record:{id:'decision',kind:'decision',title:'Decision',content:'Work',rationale:'Verify',itemIds:[],sources:[]}}});
    Object.assign(f.service,{controlRecord,recordExecutions:async()=>[]});
    await f.view.openResource('/board/cleanup/@record/decision');
    const action=f.root.querySelector<HTMLButtonElement>('[data-action=record-control-delete]')!;expect(action).not.toBeNull();
    action.click();await vi.waitFor(()=>expect(document.querySelector('.settings-modal-confirm')).not.toBeNull());
    expect(controlRecord).not.toHaveBeenCalled();
    document.querySelector<HTMLButtonElement>('.settings-modal-confirm')!.click();
    await vi.waitFor(()=>expect(controlRecord).toHaveBeenCalledWith('cleanup',expect.objectContaining({recordId:'decision',action:'delete',expectedRevision:1})));
});
it('keeps parent links in details and marks composite parents as card summaries',async()=>{
    const {itemMetadata,itemLineage}=await import('../src/item-summary');
    const board={id:'dev',number:2,items:[{id:'parent',number:12,title:'Parent task'}]} as never;
    const parent={id:'parent',planning:{priority:2,execution:'children'},progress:{completed:1,total:3}} as never;
    const child={id:'child',planning:{priority:2,parentId:'parent'},createdAt:1} as never;
    const root=document.createElement('div');root.innerHTML=itemMetadata(presentation('hierarchy'),child,board);
    expect(root.querySelector('.kanban__lineage')).toBeNull();
    root.innerHTML=itemLineage(presentation('hierarchy'),child,board);
    expect(root.querySelector('[data-item=parent]')?.textContent).toContain('KBT-2-12');
    expect(root.querySelector('.kanban__lineage')?.textContent).toContain('Parent task');
    root.innerHTML=itemMetadata(presentation('hierarchy'),parent,board);
    expect(root.querySelector('.kanban__aggregate')?.textContent).toContain('1/3');
});
it('puts resume and restart controls on the decision and keeps current sessions separate from history',async()=>{
    const {recordDetail}=await import('../src/context-view');const {decisionContinue}=await import('../src/decision-actions');
    const record={id:'decision',kind:'decision',status:'confirmed',title:'Decision',author:{id:'person'},itemIds:[],sources:[],createdAt:1} as never;
    const board={id:'board',title:'Board',items:[]} as never;
    const runs=[{id:'old',archivedAt:2,state:'cancelled'},{id:'current',state:'paused'}] as never;
    const root=document.createElement('div');root.innerHTML=recordDetail(presentation('decision'),record,board,runs,true);
    expect(root.querySelector('.kanban__decision-actions [data-action=record-control-resume]')).not.toBeNull();
    expect(root.querySelector('.kanban__decision-actions [data-action=record-control-restart]')).not.toBeNull();
    expect(root.querySelectorAll('[data-action=record-control-restart]')).toHaveLength(1);
    const link=decisionContinue(presentation('decision'),[{resourceId:'/native/original',sessionId:'original',state:'waiting-input'}] as never,id=>'#/session/'+id);
    root.innerHTML=link;expect(root.querySelector('a[data-session="/native/original"]')?.textContent).toBe('decision:continueClarification');
});
it('shows actionable tab counts and aggregate progress without duplicate subtask status totals',async()=>{
    const {contextTabs}=await import('../src/view');const {childrenProgressView}=await import('../src/children');
    const root=document.createElement('div');root.innerHTML=contextTabs(presentation('attention'),'decision',{decision:2,board:1,log:0});
    expect(root.querySelector('[data-context-count=decision]')?.textContent).toBe('2');
    expect(root.querySelector<HTMLElement>('[data-context-count=log]')?.hidden).toBe(true);
    root.innerHTML=childrenProgressView(presentation('progress'),{total:3,items:[],progress:{total:3,completed:1,waitingInput:1,errors:0,review:1,inProgress:0,cancelled:0,paused:0,waiting:0}} as never);
    expect(root.querySelector('progress')?.value).toBe(1);
    expect(root.querySelector('.kanban__children-progress progress')?.getAttribute('max')).toBe('3');
    expect(root.querySelector('.kanban__group-attention')).toBeNull();
});
it('surfaces current child approval requests in the management task using the original Session',async()=>{
    const {childrenApprovalsView}=await import('../src/children');
    const child={id:'child',title:'Run verification',taskType:'execution',task:{phase:'running',sessionId:'original'},execution:{sessionId:'original',state:'waiting-approval',resourceId:'/native/original'}};
    const root=document.createElement('div');
    root.innerHTML=childrenApprovalsView(presentation('approval'),{items:[child,{...child,id:'stale',execution:{...child.execution,stale:true}},{...child,id:'changed',task:{...child.task,sessionId:'new'}},{...child,id:'ended',task:{...child.task,phase:'completed'}}],attentionItems:[child]} as never);
    const buttons=root.querySelectorAll('button[data-action=open-session-interaction]');
    expect(buttons).toHaveLength(1);
    expect(buttons[0].getAttribute('data-interaction-resource')).toBe('/native/original');
    expect(buttons[0].textContent).toContain('approval:viewAuthorization');
    expect(childrenApprovalsView(presentation('approval'),{items:[{...child,execution:{...child.execution,state:'running'}}]} as never)).toBe('');
});
it('orders task identity, state, execution and work content and gives groups no execution controls',async()=>{
    const {detailView}=await import('../src/forms');
    const board={id:'board',number:2,title:'Board',items:[],policy:{}} as never;
    const item={id:'task',number:17,title:'Task name',status:'backlog',createdAt:1,updatedAt:1,responsibility:'Work content',acceptance:'Verify',participants:[],planning:{kind:'task',priority:2,dependencies:[],references:[]}} as never;
    const root=document.createElement('div');root.innerHTML=detailView(presentation('layout'),board,item,undefined,false,[]);
    expect(root.querySelector('[data-titlebar-title] .kanban__panel-reference')?.textContent).toBe('KBT-2-17');
    const state=root.querySelector('.kanban__item-overview')!,session=root.querySelector('[data-execution-session]')!,content=root.querySelector('.kanban__description')!;
    expect(session.closest('[data-titlebar]')).toBeNull();expect(session.closest('[data-detail-meta]')).not.toBeNull();
    expect(session.compareDocumentPosition(state)&Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(session.compareDocumentPosition(content)&Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(root.querySelector('[data-planning-session]')).toBeNull();
    root.innerHTML=detailView(presentation('layout'),board,{...item,planning:{...(item as any).planning,execution:'children'}} as never,undefined,false,[]);
    expect(root.querySelector('[data-action=task-run]')).toBeNull();expect(root.querySelector('[data-action=task-fix]')).toBeNull();
    root.innerHTML=detailView(presentation('layout'),board,{...item,planning:{...(item as any).planning,execution:'children'}} as never,undefined,false,[],false,undefined,false,undefined,true);
    expect(root.querySelector('[data-action=task-fix]')).not.toBeNull();expect(root.querySelector('[data-action=task-run]')).toBeNull();
});
it('keeps aggregate progress separate from child navigation and board summary counts',async()=>{
    const {childrenProgressView}=await import('../src/children');
    const {itemMetadata}=await import('../src/item-summary');
    const root=document.createElement('div');
    root.innerHTML=childrenProgressView(presentation('events'),{items:[],attentionItems:[{id:'child',number:17,title:'Shared directory',task:{phase:'unknown',reason:'REVISION_CONFLICT'},execution:{sessionId:'native',resourceId:'/native/original'}}],progress:{completed:0,total:5,errors:1,waiting:4}} as never,id=>'#/session/'+id);
    expect(root.querySelector('progress')?.getAttribute('max')).toBe('5');
    expect(root.querySelector('.kanban__group-attention')).toBeNull();
    expect(root.querySelector('progress')?.getAttribute('value')).toBe('0');
    root.innerHTML=itemMetadata(presentation('events'),{id:'group',planning:{execution:'children',priority:2},progress:{total:5,completed:0,errors:1,waiting:4,inProgress:0}} as never);
    expect(root.querySelector('.kanban__group-counts')?.textContent).toContain('events:waiting 4');
    expect(root.textContent).not.toContain('events:unassigned');
    expect(root.textContent?.match(/0\/5/g)).toHaveLength(1);
});
it('offers explicit build-time replacement consent, rebuild and a retry only after replacement failure',async()=>{
    const {itemOperationsView}=await import('../src/operations'),root=document.createElement('div');
    const build={id:'build',label:'Build',state:'succeeded' as const,enabled:true,runLabel:'Rebuild',followUp:{action:'deploy',label:'Auto replace',confirmation:'Allow a brief interruption'}};
    const deploy={id:'deploy',label:'Replace',state:'running' as const,enabled:false,hideRun:true};
    root.innerHTML=itemOperationsView(presentation('operations'),{revision:'v1',operations:[build,deploy]});
    expect(root.querySelector<HTMLButtonElement>('[data-operation="build"] button')?.getAttribute('aria-label')).toBe('Rebuild');
    expect(root.querySelector<HTMLInputElement>('[name="follow-up"]')?.checked).toBe(false);
    expect(root.querySelector('[data-operation="deploy"]')).toBeNull();
    root.innerHTML=itemOperationsView(presentation('operations'),{revision:'v2',operations:[build,{...deploy,state:'failed',enabled:true,hideRun:false,confirmation:'Confirm replacement'}]});
    expect(root.querySelector('[data-operation="deploy"] button')?.getAttribute('aria-label')).toBe('Replace');
    expect(root.querySelector('[data-operation="deploy"] [name="confirmed"]')).not.toBeNull();
});
it('shows automatic completion consent on decisions and a persistent badge in their list',async()=>{
 const {recordLinks}=await import('../src/context-view');const root=document.createElement('div');
 root.innerHTML=recordLinks(presentation('auto'),{items:[{id:'d',title:'Decision',kind:'decision',completion:'automatic',createdAt:1,status:'confirmed'}]} as never);expect(root.querySelector('.kanban__automatic-badge')?.textContent).toBe('auto:automaticCompletion');
});
it('opens a conversation from a decision detail creation action without creating a record itself',async()=>{
 const f=await fixture(),board=await f.service.create({id:'decision-entry',title:'Board',scope:{kind:'system'},members:[{kind:'human',id:'person',responsibility:'Manage'}]});
 await f.service.execute(board.id,{operationId:'seed-decision',expectedRevision:board.revision,command:{type:'append-record',record:{id:'original',kind:'decision',title:'Original',content:'Scope',rationale:'Reason',itemIds:[],sources:[],externalRefs:[]}}});
 const start=vi.fn(async()=>({id:'discussion',boardId:board.id,state:'clarifying',resourceId:'/native/decision',createdAt:1}));Object.assign(f.service,{startRecordConversation:start});
 await f.view.openResource('/board/decision-entry/@record/original');
 expect(f.root.querySelector('[data-action=new-item]')).toBeNull();await click(f.root,'[data-action=new-decision]');await submit(f.root,'decision-conversation');
 expect(start).toHaveBeenCalledWith(board.id,expect.objectContaining({operationId:expect.any(String),primaryResource:{system:'project',id:'one'}}));expect(f.openSession).toHaveBeenCalledWith('/native/decision');
 expect((await f.service.records(board.id,{kind:'decision'})).total).toBe(1);expect(f.root.querySelector('[data-form=record]')).toBeNull();
});
it('keeps one decision creation identity across unknown admission and failed session navigation',async()=>{
 const f=await fixture();await f.service.create({id:'decision-retry',title:'Board',scope:{kind:'system'},members:[{kind:'human',id:'person',responsibility:'Manage'}]});
 let attempt=0;const start=vi.fn(async(boardId:string,request:{operationId:string})=>{
  if(++attempt===1)throw Object.assign(Error('private endpoint'),{code:'DECISION_CELL_CONNECTION_REFUSED',outcome:'unknown'});
  return {id:request.operationId,boardId,state:'clarifying',resourceId:'/native/decision',createdAt:1};
 });Object.assign(f.service,{startRecordConversation:start});f.openSession.mockRejectedValueOnce(Error('open failed'));
 await f.view.openResource('/board/decision-retry/@decision');
 await click(f.root,'[data-action=new-decision]');
 await submit(f.root,'decision-conversation');
 expect(f.root.textContent).toContain('DECISION_CELL_CONNECTION_REFUSED');
 expect(f.root.textContent).toContain('WRITE_OUTCOME_UNKNOWN');
 expect(f.root.textContent).not.toContain('private endpoint');
 for(let n=0;n<2;n++)await submit(f.root,'decision-conversation');
 expect(new Set(start.mock.calls.map(call=>call[1].operationId)).size).toBe(1);expect(f.openSession).toHaveBeenCalledTimes(2);
 await click(f.root,'[data-action=new-decision]');await submit(f.root,'decision-conversation');expect(start.mock.calls[3][1].operationId).not.toBe(start.mock.calls[0][1].operationId);
});
it('reports an unavailable conversation capability instead of falling back to manual decision creation',async()=>{
 const f=await fixture();await f.service.create({id:'decision-unavailable',title:'Board',scope:{kind:'system'},members:[{kind:'human',id:'person',responsibility:'Manage'}]});
 await f.view.openResource('/board/decision-unavailable/@decision');await click(f.root,'[data-action=new-decision]');
 expect(f.root.textContent).toContain('DECISION_SESSION_UNAVAILABLE');expect(f.root.querySelector('[data-form=record]')).toBeNull();
 expect(f.openSession).not.toHaveBeenCalled();expect((await f.service.records('decision-unavailable',{kind:'decision'})).total).toBe(0);
});
it('shows the safe remote channel error instead of misclassifying it as storage failure',async()=>{
 const f=await fixture();await f.service.create({id:'decision-path-error',title:'Board',scope:{kind:'system'},members:[{kind:'human',id:'person',responsibility:'Manage'}]});
 Object.assign(f.service,{startRecordConversation:vi.fn(async()=>{throw Object.assign(Error('private native response'),{code:'EIO',remoteCode:'CHANNEL_WORKSPACE_INVALID',outcome:'not-committed'});})});
 await f.view.openResource('/board/decision-path-error/@decision');await click(f.root,'[data-action=new-decision]');await submit(f.root,'decision-conversation');
 expect(f.root.textContent).toContain('CHANNEL_WORKSPACE_INVALID');expect(f.root.textContent).not.toContain('(EIO)');
 expect(f.root.textContent).not.toContain('private native response');expect(f.openSession).not.toHaveBeenCalled();
});

it('keeps confirmed task state while a related session read fails and retries only reads', async () => {
    const f = await fixture(), board = await f.service.create({id: 'read-failure', title: 'Board', scope: {kind: 'system'}, members: [{kind: 'human', id: 'person', roles: ['coordinator', 'reviewer'], responsibility: 'Manage'}]});
    await f.service.execute(board.id, {operationId: 'seed', expectedRevision: board.revision, command: {type: 'append-record', record: {id: 'decision', kind: 'decision', title: 'Original decision', content: 'Scope', rationale: 'Why', itemIds: [], sources: []}}});
    await f.service.execute(board.id, {operationId: 'confirm', expectedRevision: (await f.service.read(board.id)).revision, command: {type: 'review-record', recordId: 'decision', accept: true}});
    const read = vi.fn().mockRejectedValueOnce(Object.assign(new Error('Receipt mismatch'), {code: 'CONFLICT'})).mockResolvedValue([]);
    Object.assign(f.service, {recordSessions: read, recordExecutions: async () => [{id: 'run', recordId: 'decision', recordRevision: 1, boardId: board.id, rootItemId: 'done', itemIds: ['done'], state: 'completed', stage: 'execution', createdAt: 1, updatedAt: 1}]});
    const execute = vi.spyOn(f.service, 'execute'); await f.view.openResource('/board/read-failure/@record/decision');
    expect(read).not.toHaveBeenCalled();
    f.root.querySelector<HTMLDetailsElement>('[data-decision-sessions]')!.open=true;
    await vi.waitFor(() => expect(f.root.querySelector('[data-read-error]')?.textContent).toContain('one:readError.recordSessions'));
    expect(f.root.querySelector('[data-read-error]')?.textContent).toContain('CONFLICT');
    expect(f.root.querySelector('[data-item=done]')?.parentElement?.textContent).toContain('one:completed');
    await click(f.root, '[data-action=retry-read-section]');
    await vi.waitFor(() => expect(f.root.querySelector('[data-read-error]')).toBeNull());
    expect(read).toHaveBeenCalledTimes(2); expect(execute).not.toHaveBeenCalled();
});

it('shows waived settlement and blocks the automatic summary when a step is unknown', async () => {
    const {taskStatus} = await import('../src/task-state'), {itemOperationsView} = await import('../src/operations');
    const ui = presentation('state'), root = document.createElement('div');
    root.innerHTML = taskStatus(ui, {phase: 'completed', completion: 'waived', actions: []});
    expect(root.textContent).toContain('state:completionOutcome.waived');
    root.innerHTML = itemOperationsView(ui, {automatic: {state: 'completed', stage: 'completed'}, operations: [{id: 'merge', label: 'Merge', state: 'unknown', enabled: false}], waiverHistory: []} as never);
    expect(root.querySelector('[data-operation-id=merge] [role=img]')?.getAttribute('title')).toContain('state:automaticBlocked');
    expect(root.querySelector('[data-operation-id=merge] [role=img]')?.getAttribute('title')).not.toContain('state:automaticFinished');
});

it('sets P0 and clears decision priority through the menu without displaying an unset badge',async()=>{
 const f=await fixture();await f.service.create({id:'priority',title:'Priority',scope:{kind:'system'},members:[{kind:'human',id:'person',responsibility:'Review',roles:['coordinator','reviewer']}]});
 await f.service.execute('priority',{operationId:'decision',expectedRevision:1,command:{type:'append-record',record:{id:'d',kind:'decision',title:'Decision',content:'Scope',rationale:'Evidence',itemIds:[],sources:[]}}});
 await f.view.openResource('/board/priority/@record/d');expect(f.root.querySelector('[data-priority]')).toBeNull();
 await click(f.root,'[data-action=record-priority]');fill(f.root,'priority','0');await submit(f.root,'record-priority');
 expect((await f.service.record('priority','d')).priority).toBe(0);expect(f.root.querySelector('[data-priority="0"]')?.textContent).toBe('P0');
 await click(f.root,'[data-action=record-priority]');fill(f.root,'priority','');await submit(f.root,'record-priority');
 expect((await f.service.record('priority','d')).priority).toBeUndefined();expect(f.root.querySelector('[data-priority]')).toBeNull();
});

it('shows concrete issue diagnostics as escaped text while retaining the issue identity in the tooltip',async()=>{
 const {taskStatus}=await import('../src/task-state'),root=document.createElement('div');
 const reason='network-blocker',reasonDetail='WebRTC emitted UDP <img src=x onerror=alert(1)>';
 root.innerHTML=taskStatus(presentation('one'),{phase:'error',reason,reasonDetail,actions:['resolve']});
 expect(root.querySelector('small')?.textContent).toBe(reasonDetail);
 expect(root.querySelector('small')?.title).toBe(reason);expect(root.querySelector('img')).toBeNull();
 root.innerHTML=taskStatus(presentation('one'),{phase:'error',reason,actions:['resolve']});
 expect(root.textContent).toContain(reason);
});

it('passes only checked modules to the new decision and displays the confirmed selection',async()=>{
 const f=await fixture(),board=await f.service.create({id:'decision-modules',title:'Board',scope:{kind:'system'},members:[{kind:'human',id:'person',responsibility:'Manage'}]});
 const start=vi.fn(async()=>({id:'discussion',boardId:board.id,state:'clarifying',resourceId:'/native/decision',createdAt:1}));
 const modules=[{id:'software-development',version:'1',label:'Software approvals'},{id:'other-module',version:'1',label:'Other module'}];
 Object.assign(f.service,{startRecordConversation:start,decisionModules:async()=>modules});
 await f.view.openResource('/board/decision-modules/@decision');
 await click(f.root,'[data-action=new-decision]');
 await vi.waitFor(()=>expect(f.root.querySelectorAll('[name=decisionModule]')).toHaveLength(2));
 const choice=f.root.querySelector<HTMLInputElement>('[name=decisionModule][value=software-development]')!;
 expect(choice.checked).toBe(false);
 choice.click();
 await submit(f.root,'decision-conversation');
 expect(start).toHaveBeenCalledWith(board.id,expect.objectContaining({moduleIds:['software-development']}));
 await f.service.execute(board.id,{operationId:'modules',expectedRevision:(await f.service.read(board.id)).revision,command:{type:'append-record',record:{
  id:'record',kind:'decision',title:'Original',content:'Scope',rationale:'Reason',itemIds:[],sources:[],externalRefs:[{system:'nestos-decision-module',id:modules[0].id,revision:'1'}],
 }}});
 await f.view.openResource('/board/decision-modules/@record/record');
 expect(f.root.textContent).toContain('one:decisionModules · Software approvals');
});

it('opens one loop board with dated management tasks and lazily browses the real task tree', async () => {
    const projectLink=vi.fn(async()=>({href:'/project/files',label:'Personal improvement · /workspace'}));
    const {root, view, service} = await fixture('one', undefined, projectLink);
    const scheduledAt = new Date(2026, 10, 23, 10).getTime();
    const recurrence = {state:'active', firstAt:scheduledAt, timeZone:'Asia/Shanghai', trigger:'fixed', maxConcurrency:1,
        cadence:{kind:'interval', milliseconds:3600000}};
    const record = vi.fn(async () => ({id:'one',revision:7,title:'Recurring decision', content:'Sync the reports\n\n'+Array.from({length:18},(_,i)=>`${i+1}. **Practice ${i+1}**：Check ${i+1}`).join('\n'), rationale:'Keep the reports current', status:'confirmed', recurrence, externalRefs:[{system:'nestos-primary-project',id:'self-improve'}]}));
    const recordExecutionPage = vi.fn(async () => ({active:[], items:[
        {id:'older', boardId:'older-board', rootItemId:'older-manager', scheduledAt:scheduledAt-3600000, createdAt:scheduledAt-3600000,
            state:'completed', managementTasks:[{id:'older-manager',title:'Earlier task',reference:'KBLC-2-1'}]},
        {id:'run', boardId:'source', rootItemId:'manager', scheduledAt, createdAt:scheduledAt, state:'completed', manualCardCount:18,
            managementTasks:[{id:'manager', title:'Actual management task',reference:'KBLC-1-2',task:{phase:'running'}}]},
        {id:'once', boardId:'source', rootItemId:'old', state:'completed'},
    ]}));
    const item = vi.fn(async (_board: string, id: string) => ({item:{
        id, title:id === 'manager' ? 'Actual management task' : 'Execution task', responsibility:'Work for ' + id, acceptance:'Check ' + id,
    }}));
    const query = vi.fn(async (_board: string, filter: {parentId?: string}) => ({
        boardNumber:1, items:filter.parentId === 'manager' ? [{id:'child', title:'Execution task', number:3,taskType:'execution',recurring:true}] : [],
    }));
    Object.assign(service, {record, recordExecutionPage, item, query});
    await view.openResource('/board/source/@loop/one');
    expect(view.getActiveResourceId()).toBe('/board/source/@loop/one');
    expect(root.querySelectorAll('[data-loop-round]')).toHaveLength(1);
    expect(root.querySelector('[data-loop-round]')?.textContent).toMatch(/KBLC-1-2.*2026.*Actual management task/);
    expect(root.querySelector('[data-loop-round] [role=status]')?.textContent).toContain('taskPhase.running');
    expect(root.querySelector('[data-loop-round] a')?.getAttribute('href')).toBe('#/board/source/manager');
    expect(item).not.toHaveBeenCalled();
    expect(query).not.toHaveBeenCalled();
    await click(root, '[data-action=loop-tab-board]');
    expect([...root.querySelectorAll('[data-loop-round] a')].map(link=>link.getAttribute('href'))).toEqual([
        '#/board/source/manager', '#/board/older-board/older-manager',
    ]);
    await click(root, '[data-loop-item=manager]');
    expect(query).toHaveBeenCalledWith('source',{parentId:'manager',view:'all',limit:20});
    expect(root.querySelector('[data-loop-item=child]')).not.toBeNull();
    expect(root.querySelector('[data-loop-task-detail]')?.textContent).toContain('KBLT-1-3');
    await click(root, '[data-loop-item=child]');
    expect([...root.querySelectorAll<HTMLElement>('[data-copy]')].map(button => button.dataset.copy)).toEqual([
        expect.stringContaining('Check manager'), expect.stringContaining('Check child'),
    ]);
    await click(root, '[data-action=loop-tab-decision]');
    expect(root.querySelector('[data-action=loop-tab-decision]')?.getAttribute('aria-current')).toBe('page');
    expect(root.querySelectorAll('[data-loop-round]')).toHaveLength(1);
    const decisions = root.querySelectorAll('[data-loop-decision]');
    expect(decisions).toHaveLength(1);
    expect(decisions[0].querySelector('[data-record="one"]')).toBeNull();
    expect(decisions[0].querySelector('h3')?.textContent).toBe('Recurring decision');
    expect(decisions[0].querySelector('a[href="/project/files"]')?.textContent).toContain('Personal improvement');
    expect(decisions[0].querySelector('[data-action=loop-tab-board]')).not.toBeNull();
    expect(decisions[0].textContent).toContain('Sync the reports');
    expect(decisions[0].textContent).toContain('Keep the reports current');
    expect(record).toHaveBeenCalledTimes(1);
    expect(recordExecutionPage).toHaveBeenCalledTimes(1);
    const execute = vi.fn(async () => ({}));
    Object.assign(service, {read:async()=>({revision:9}), execute});
    await click(root, '[data-action=recurrence-edit]');
    const minutes = root.querySelector<HTMLInputElement>('[data-recurrence-form] [name=minutes]')!;
    expect(minutes.value).toBe('60');
    await click(root,'[data-checklist-extract]');
    expect(root.querySelectorAll('[data-checklist-preview] li')).toHaveLength(18);
    minutes.value = '120';
    await click(root, '[data-recurrence-form] [type=submit]');
    await vi.waitFor(()=>expect(execute).toHaveBeenCalledWith('source',expect.objectContaining({
        expectedRevision:9,command:{type:'configure-record-recurrence', recordId:'one', expectedRecordRevision:7,
            recurrence:{...recurrence,manualChecklist:Array.from({length:18},(_,i)=>({title:'Practice '+(i+1),acceptance:'Check '+(i+1)})),cadence:{kind:'interval',milliseconds:7200000}}},
    })));
});

it('lists new recurring drafts in the default loop decision table without changing their source board', async () => {
    const {root, service, view, openSession} = await fixture();
    const board = {id:'source', title:'Source', number:1};
    const recurrence = {state:'active' as const};
    const drafts: Array<{id:string;boardId:string;title:string;resourceId:string;recurrence:typeof recurrence;state:'draft';createdAt:number}> = [];
    const startRecordConversation = vi.fn(async (boardId: string) => {
        const draft = {id:'draft', boardId, title:'New recurring draft', resourceId:'/native/loop', recurrence, state:'draft' as const, createdAt:2};
        drafts.push(draft);
        return draft;
    });
    Object.assign(service, {
        catalog: async () => [board],
        records: async () => ({items:[
            {id:'loop', title:'Recurring record', status:'confirmed', kind:'decision', itemIds:[], recurrence, createdAt:1, externalRefs:[{system:'project',id:'one'}]},
            {id:'once', title:'Single decision', status:'confirmed', kind:'decision', itemIds:[], createdAt:1},
        ]}),
        recordConversations: async () => drafts,
        startRecordConversation,
    });
    await view.openResource('/@loops');
    expect(root.querySelector('[data-action=loop-catalog-decision]')?.getAttribute('aria-current')).toBe('page');
    expect(root.querySelectorAll('tbody [data-decision-row]')).toHaveLength(1);
    expect(root.querySelector('tbody [data-record=loop]')).not.toBeNull();
    expect(root.querySelector('tbody')?.textContent).toContain('Project:one One');
    fill(root,'search','not found');
    await click(root,'[data-form=decision-search] [type=submit]');
    expect(root.querySelectorAll('tbody [data-decision-row]')).toHaveLength(0);
    fill(root,'search','Recurring record');
    await click(root,'[data-form=decision-search] [type=submit]');
    expect(root.querySelector('tbody [data-record=loop]')).not.toBeNull();
    fill(root,'search','');
    await click(root,'[data-form=decision-search] [type=submit]');
    for(const kind of ['projects','states']){
        const apply=root.querySelector(`[data-action=decision-filter-${kind}]`)!;
        const details=apply.closest('details')!;
        details.open=true;
        const toggle=details.querySelector<HTMLButtonElement>('[data-action=decision-filter-toggle-all]')!;
        const choices=[...details.querySelectorAll<HTMLInputElement>('input:not([value=include-archived])')];
        expect(choices.length).toBeGreaterThan(0);
        expect(choices.every(input=>input.checked)).toBe(true);
        expect(toggle.textContent).toContain('clearAll');
        toggle.click();
        await idle(root);
        expect(choices.some(input=>input.checked)).toBe(false);
        expect(toggle.textContent).toContain('selectAll');
        toggle.click();
        await idle(root);
        expect(choices.every(input=>input.checked)).toBe(true);
        await click(root,`[data-action=decision-filter-${kind}]`);
    }
    await click(root, '[data-action=new-loop-decision]');
    await submit(root, 'decision-conversation');
    expect(openSession).toHaveBeenCalledWith('/native/loop');
    expect(startRecordConversation).toHaveBeenCalledWith('source', expect.objectContaining({recurrence:expect.objectContaining({state:'active'})}));
    await vi.waitFor(() => expect(root.querySelector('tbody [data-decision-row=conversation]')?.textContent).toContain('New recurring draft'));
    expect(view.getActiveResourceId()).toBe('/@loops');
});

it('pauses and resumes only the selected recurring decision across source boards',async()=>{
    const {root,service,view,openSession}=await fixture();
    const recurrence={state:'active' as const,firstAt:1000,timeZone:'UTC',cadence:{kind:'interval' as const,milliseconds:60000},maxConcurrency:1,trigger:'fixed' as const};
    for(const id of ['one','two']){
        const board=await service.create({id,title:id,scope:{kind:'system'},members:[{kind:'human',id:'person',responsibility:'Review',roles:['reviewer']}]});
        await service.execute(id,{operationId:'seed-'+id,expectedRevision:board.revision,command:{type:'append-record',
            record:{id:'loop',title:'Loop '+id,kind:'decision',content:'Plan',rationale:'Verify',itemIds:[],sources:[],recurrence}}});
    }
    await view.openResource('/@loops');
    const pause='[data-decision-board=two] [data-action=loop-recurrence-pause]';
    const resume='[data-decision-board=two] [data-action=loop-recurrence-resume]';
    expect(root.querySelector(pause)?.getAttribute('aria-label')).toBe('one:recurrence.pauseDecision');
    const submit=vi.spyOn(service,'execute').mockRejectedValueOnce(Object.assign(Error('private'),{code:'FORBIDDEN'}));
    await click(root,pause);
    expect(root.querySelector('[data-error]')?.textContent).toContain('FORBIDDEN');
    expect(root.querySelector(pause)).not.toBeNull();
    expect((await service.record('two','loop')).recurrence?.state).toBe('active');
    submit.mockRejectedValueOnce(Object.assign(Error('private'),{code:'WRITE_OUTCOME_UNKNOWN',outcome:'unknown'}));
    await click(root,pause);
    expect(root.querySelector('[data-error]')?.textContent).toContain('WRITE_OUTCOME_UNKNOWN');
    await click(root,pause);
    expect(submit.mock.calls[2][1]).toEqual(submit.mock.calls[1][1]);
    expect(root.querySelector(resume)).not.toBeNull();
    expect((await service.record('one','loop')).recurrence?.state).toBe('active');
    expect((await service.record('two','loop')).recurrence?.state).toBe('paused');
    await view.openResource('/@loops');
    await click(root,resume);
    expect((await service.record('two','loop')).recurrence?.state).toBe('active');
    expect(submit.mock.calls.map(([board,request])=>[board,request.command.type])).toEqual(
        Array.from({length:4},()=>['two','configure-record-recurrence']));
    expect(view.getActiveResourceId()).toBe('/@loops');
    expect(openSession).not.toHaveBeenCalled();
});

it('records human task notes and settles a recurring checklist from its task pages', async () => {
    const discussion=vi.fn(async()=>{});
    const {root, view, service} = await fixture('one',undefined,undefined,discussion);
    const board = await service.create({id:'routine',title:'Routine',scope:{kind:'collection',namespace:'recurring-run',id:'round'},
        members:[{kind:'human',id:'person',responsibility:'Run checklist',roles:['coordinator','worker']}],policy:{review:'independent'}});
    const execute=async(command:Parameters<typeof service.execute>[1]['command'])=>service.execute(board.id,{
        expectedRevision:(await service.read(board.id)).revision,operationId:'setup-'+command.type,command,
    });
    await execute({type:'create-item',item:{id:'manager',title:'Routine group',responsibility:'Manage',acceptance:'Settle the checklist',taskType:'coordination'}});
    await execute({type:'create-manual-children',itemId:'manager',workType:'task',children:[
        {title:'Breathe',acceptance:'Record one sentence'}, {title:'Reflect',acceptance:'Record one sentence'},
    ]});
    const children=(await service.query(board.id,{parentId:'manager',view:'all'})).items;
    await execute({type:'register-session',itemId:children[0].id,sessionId:'retained-discussion',role:'discussion',subscribed:false});
    await view.openResource('/board/routine/'+children[0].id);
    expect(root.querySelector('[data-action=task-run]')).toBeNull();
    expect(root.textContent).toContain('Record one sentence');
    fill(root,'note','I felt calmer.');
    await click(root,'[data-action=open-task-discussion]');
    expect(discussion).toHaveBeenCalledWith(board.id,expect.objectContaining({id:children[0].id}),expect.stringContaining('I felt calmer.'));
    expect((await service.item(board.id,children[0].id)).item.status).toBe('backlog');
    await click(root,'[data-form=manual-task] [value=completed]');
    expect((await service.item(board.id,children[0].id)).item).toMatchObject({status:'completed',manualOutcome:{note:'I felt calmer.'}});
    expect(root.textContent).toContain('I felt calmer.');
    expect(root.querySelector('[data-action=open-task-discussion]')?.textContent).toContain('manualTask.continueDiscussion');
    expect((await service.item(board.id,'manager')).item.status).toBe('backlog');
    await view.openResource('/board/routine/'+children[1].id);
    fill(root,'note','Skipped today.');
    root.querySelector<HTMLButtonElement>('[data-form=manual-task] [value=cancelled]')!.click();
    await vi.waitFor(()=>expect(document.querySelector('.settings-modal-confirm')).not.toBeNull());
    document.querySelector<HTMLButtonElement>('.settings-modal-confirm')!.click();
    await idle(root);
    expect((await service.item(board.id,children[1].id)).item).toMatchObject({status:'cancelled',manualOutcome:{note:'Skipped today.'}});
    expect((await service.item(board.id,'manager')).item.status).toBe('cancelled');
});
