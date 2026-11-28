// @vitest-environment jsdom
import {afterEach, expect, it, vi} from 'vitest';
import {createVFS, MemoryBackend} from '@nestos/vfs-core';
import {createKanbanModule, SeqKanbanStore} from '@nestos/kanban';
import {KanbanWorkbench} from '../src';
import type {KanbanClient, KanbanSessionItemPage, KanbanExecutionSessionDetail} from '@nestos/kanban/contracts';

const closes: Array<() => Promise<void>> = [];
afterEach(async () => {for (const close of closes.splice(0).reverse()) await close(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); document.body.replaceChildren();});
function deferred<T>() {let resolve!: (value: T) => void; const promise = new Promise<T>(done => {resolve = done;}); return {promise, resolve};}
async function fixture(management=false) {
    const {manager} = await createVFS({rootBackend: new MemoryBackend()}); closes.push(() => manager.dispose());
    const store = await SeqKanbanStore.open(await manager.openFileSystem('/'));
    const service: KanbanClient = createKanbanModule({store, actor: {kind: 'human', id: 'owner'}, authorize: async () => {}, log: vi.fn()});
    await service.create({id: 'work', title: 'Work', scope: {kind: 'system'}, members: [{kind: 'human', id: 'owner', responsibility: 'Manage'}]});
    await service.execute('work',{operationId:'management',expectedRevision:1,command:{type:'create-item',item:{id:'management-root',taskType:'coordination',title:'Manage work',responsibility:'Coordinate',acceptance:'All children accepted'}}});
    await service.execute('work', {operationId: 'create', expectedRevision: 2, command: {type: 'create-item', item: {id: 'one', title: 'Primary task', responsibility: 'Work', acceptance: 'Reviewed'},planning:{kind:'task',parentId:management?undefined:'management-root',priority:2,dependencies:[],references:[]}}});
    const editor = document.createElement('main'); document.body.append(editor); const log = vi.fn(), openSession = vi.fn();
    const mount = async (path = '/board/work/one', getBoardSnapshot?: import('../src/ports').KanbanUIOptions['getBoardSnapshot'],initialTask?:import('@nestos/kanban/contracts').KanbanPreparedTask) => {
        const view = new KanbanWorkbench({editor, service, presentation: {resourceLabel:(ref,resources)=>ref.system==='project'?resources?.find(row=>row.reference.id===ref.id)?.label??'projectNamesUnavailable':undefined,text: key => key, icons: {refreshView: '', more: '', close: ''}, log}, selected: vi.fn(), openSession, sessionUrl: id => '#/workbench/' + encodeURIComponent(id), initialResource: path, getBoardSnapshot,initialTask});
        closes.push(() => view.destroy()); await view.start(); return view;
    };
    return {service, editor, mount, log, openSession};
}
it('consumes the prepared task once without reading board cards or repeating any hydrated section',async()=>{
    const f=await fixture(),detail=await f.service.item('work','one');
    const snapshot={boards:await f.service.catalog(),actor:await f.service.currentPrincipal(),detail,
        operations:{value:{revision:'receipt',operations:[]}},execution:{code:'EACCES'}} satisfies import('@nestos/kanban/contracts').KanbanTaskSnapshot;
    const query=vi.spyOn(f.service,'query'),item=vi.spyOn(f.service,'item'),catalog=vi.spyOn(f.service,'catalog');
    f.service.taskSnapshot=vi.fn(async()=>snapshot);
    f.service.executionSession=vi.fn(async()=>({history:[]}));
    f.service.itemOperations=vi.fn(async()=>({revision:'unused',operations:[]}));
    const view=await f.mount('/board/work/one',undefined,{boardId:'work',itemId:'one',value:snapshot});
    await vi.waitFor(()=>expect(f.editor.querySelector('[data-execution-session]')?.textContent).toContain('EACCES'));
    for(const read of [query,item,catalog,f.service.taskSnapshot,f.service.executionSession,f.service.itemOperations])expect(read).not.toHaveBeenCalled();
    await view.openResource('/board/work/one');expect(f.service.taskSnapshot).toHaveBeenCalledExactlyOnceWith('work','one');
    expect(query).not.toHaveBeenCalled();
    await view.openResource('/board/work');expect(query).toHaveBeenCalledOnce();
});
it('links the original execution when the dispatch projection reports a missing result', async () => {
    const f = await fixture(), detail = await f.service.item('work', 'one');
    const resourceId = '/folder:local/@harness/profile/original';
    const snapshot = {
        boards: await f.service.catalog(), actor: await f.service.currentPrincipal(),
        detail: {...detail, item: {...detail.item, status: 'claimed' as const},
            task: {...detail.task!, phase: 'unknown' as const, reason: 'WORKSPACE_RESULT_MISSING'}},
        recovery: {value: {itemId: 'one', revision: 'current', code: 'WORKSPACE_RESULT_MISSING', resourceId,
            canRetry: false, canSelectCurrentVersion: false, related: []}},
    } satisfies import('@nestos/kanban/contracts').KanbanTaskSnapshot;
    f.service.taskSnapshot = vi.fn(async () => snapshot);
    f.service.taskRecovery = vi.fn();
    f.service.openTaskRecovery = vi.fn(async () => ({operationId: 'accepted', state: 'accepted' as const, resourceId}))
        .mockRejectedValueOnce(Object.assign(new Error('Stale'), {code: 'RECOVERY_STALE_REFRESH'}));
    await f.mount();
    await vi.waitFor(() => expect(f.editor.querySelector('[data-result-recovery] a')?.getAttribute('href'))
        .toBe('#/workbench/' + encodeURIComponent(resourceId)));
    const assist = f.editor.querySelector<HTMLButtonElement>('[data-result-recovery] [data-action="recovery-session"]');
    expect(assist).not.toBeNull();
    expect(f.service.taskRecovery).not.toHaveBeenCalled();
    expect(f.service.openTaskRecovery).not.toHaveBeenCalled();
    expect(f.editor.querySelector('[data-action="recovery-retry"]')).toBeNull();
    assist!.click();
    await vi.waitFor(() => expect(f.editor.querySelector('[data-panel-error]')?.textContent).toContain('RECOVERY_STALE_REFRESH'));
    expect(f.openSession).not.toHaveBeenCalled();
    expect(f.editor.querySelector('[data-result-recovery] a')).not.toBeNull();
    assist!.click();
    await vi.waitFor(() => expect(f.openSession).toHaveBeenCalledExactlyOnceWith(resourceId));
    expect(f.service.openTaskRecovery).toHaveBeenCalledTimes(2);
    expect(vi.mocked(f.service.openTaskRecovery).mock.calls[1]).toEqual(vi.mocked(f.service.openTaskRecovery).mock.calls[0]);
});
it('refreshes an unconfirmed execution from one task snapshot without submitting work', async () => {
    const f = await fixture(), detail = await f.service.item('work', 'one');
    const snapshot = {boards: await f.service.catalog(), actor: await f.service.currentPrincipal(), detail,
        execution: {value: {history: [], continuation: {previousDispatchId: 'settled-dispatch'}}}};
    const task = {...detail.task!, phase: 'unknown' as const, reason: 'WORK_EXECUTION_UNSETTLED'};
    f.service.taskSnapshot = vi.fn(async () => snapshot)
        .mockResolvedValueOnce({...snapshot, detail: {...detail, task}, execution: {value: {history: []}}});
    f.service.executionSession = vi.fn();
    const execute = vi.spyOn(f.service, 'execute');
    await f.mount();
    const button = f.editor.querySelector<HTMLButtonElement>('[data-item-diagnostic] [data-action="refresh"]');
    expect(button?.textContent).toBe('refreshExecutionStatus');
    expect(f.editor.querySelector('[data-action="continue-execution"]')).toBeNull();
    button!.click();
    await vi.waitFor(() => expect(f.editor.querySelector('[data-action="continue-execution"]')?.textContent).toBe('continueExecution'));
    expect(f.editor.querySelector('[data-item-diagnostic] [data-action="refresh"]')).toBeNull();
    expect(f.service.taskSnapshot).toHaveBeenCalledTimes(2);
    expect(f.service.executionSession).not.toHaveBeenCalled();
    expect(execute).not.toHaveBeenCalled();
});
it('links the active delivery session next to coordination status from the existing snapshot',async()=>{
    const f=await fixture(),detail=await f.service.item('work','management-root');
    const resource='/folder:project/@harness/profile/build';
    const snapshot={boards:await f.service.catalog(),actor:await f.service.currentPrincipal(),detail,
        operations:{value:{revision:'build-running',operations:[
            {id:'merge',label:'Merge',state:'succeeded' as const,enabled:false,sessionId:'past-session'},
            {id:'build',label:'Build',state:'running' as const,enabled:false,sessionId:resource},
        ]}}} satisfies import('@nestos/kanban/contracts').KanbanTaskSnapshot;
    f.service.taskSnapshot=vi.fn(async()=>snapshot);
    f.service.itemOperations=vi.fn();
    await f.mount('/board/work/management-root',undefined,{boardId:'work',itemId:'management-root',value:snapshot});
    const slot=()=>f.editor.querySelector('[data-active-delivery-session]');
    await vi.waitFor(()=>expect(slot()?.querySelector('a')?.getAttribute('href')).toBe('#/workbench/'+encodeURIComponent(resource)));
    expect(slot()?.querySelectorAll('a')).toHaveLength(1);
    expect(f.service.itemOperations).not.toHaveBeenCalled();
    expect(f.openSession).not.toHaveBeenCalled();
});
it('reads a context tab in parallel with its catalog without a principal lookup', async () => {
    const f = await fixture(), summaries = await f.service.catalog(), gate = deferred<typeof summaries>();
    const catalog = vi.spyOn(f.service,'catalog').mockReturnValue(gate.promise), records = vi.spyOn(f.service,'records');
    const principal = vi.spyOn(f.service,'currentPrincipal');
    const opening = f.mount('/board/work/@log');
    try {await vi.waitFor(() => expect(records).toHaveBeenCalledOnce()); expect(principal).not.toHaveBeenCalled();}
    finally {gate.resolve(summaries);}
    await opening; expect(catalog).toHaveBeenCalledOnce(); expect(records).toHaveBeenCalledOnce();
});
it('reuses a host board projection for navigation and revalidates it after invalidation', async () => {
    const f = await fixture(), board = (await f.service.catalog())[0];
    const catalog = vi.spyOn(f.service,'catalog'), principal = vi.spyOn(f.service,'currentPrincipal'), records = vi.spyOn(f.service,'records');
    const view = await f.mount('/board/work/@decision', () => Object.freeze(board));
    expect(catalog).not.toHaveBeenCalled(); expect(principal).not.toHaveBeenCalled(); expect(records).toHaveBeenCalledOnce();
    const attention = board.attention;
    const overview = await f.service.overview('work');
    vi.spyOn(f.service,'overview').mockResolvedValue({...overview,attention:{board:1,decision:2,log:3}});
    await (view as any).refreshActivity((view as any).generation);
    expect(board.attention).toBe(attention);
    expect(f.log).not.toHaveBeenCalledWith(expect.objectContaining({stage:'ui.attention',result:'failure'}));
    view.setVisible(false); view.invalidateFromEvents(); await view.openResource('/board/work/@log');
    expect(catalog).toHaveBeenCalledOnce(); expect(records).toHaveBeenCalledTimes(3);
});
it('keeps server permission failures visible when using a host board projection', async () => {
    const f = await fixture(), board = (await f.service.catalog())[0];
    vi.spyOn(f.service,'records').mockRejectedValue(Object.assign(new Error('PRIVATE_BODY'),{code:'EACCES'}));
    await f.mount('/board/work/@log', () => board);
    expect(f.editor.querySelector('[data-error]')?.textContent).toContain('EACCES');
    expect(f.log).toHaveBeenCalledWith(expect.objectContaining({result:'failure',code:'EACCES'}));
    expect(JSON.stringify(f.log.mock.calls)).not.toContain('PRIVATE_BODY');
});
it('shows and unlocks the primary task while supplementary reads remain pending', async () => {
    const f = await fixture(), gate = deferred<never>();
    f.service.executionSession = vi.fn(() => gate.promise);
    f.service.events = vi.fn(() => gate.promise); f.service.records = vi.fn(() => gate.promise);
    f.service.queryActivity = vi.fn(() => gate.promise);
    const view = await f.mount();
    expect(f.editor.querySelector('[data-panel]')?.textContent).toContain('Primary task');
    expect(f.editor.hasAttribute('aria-busy')).toBe(false); expect(f.editor.inert).not.toBe(true);
    expect(vi.mocked(f.service.queryActivity!).mock.calls.every(([, query]) => query?.parentId === 'one' && query?.sort === 'unfinished-number-asc')).toBe(true);
    await view.openResource('/'); expect(view.getActiveResourceId()).toBe('/');
});
it('opens the catalog without a principal read and loads it when creating a board', async () => {
    const f = await fixture(), principal = await f.service.currentPrincipal();
    const gate = deferred<typeof principal>(), read = vi.spyOn(f.service, 'currentPrincipal').mockReturnValue(gate.promise);
    const view = await f.mount('/');
    expect(read).not.toHaveBeenCalled(); expect(f.editor.hasAttribute('aria-busy')).toBe(false);
    const creating = view.createBoard();
    await vi.waitFor(() => expect(read).toHaveBeenCalledTimes(1));
    expect(f.editor.querySelector('[data-form=board]')).toBeNull();
    gate.resolve(principal); await creating;
    expect(f.editor.querySelector('[data-form=board]')).not.toBeNull();
    expect(f.editor.hasAttribute('aria-busy')).toBe(false);
});
it('reports a deferred principal failure without opening a board form or blocking the catalog', async () => {
    const f = await fixture();
    vi.spyOn(f.service, 'currentPrincipal').mockRejectedValue(Object.assign(new Error('PRIVATE_BODY'), {code:'FORBIDDEN'}));
    const view = await f.mount('/'); await view.createBoard();
    expect(f.editor.querySelector('[data-form=board]')).toBeNull();
    expect(f.editor.hasAttribute('aria-busy')).toBe(false);
    expect(f.log).toHaveBeenCalledWith(expect.objectContaining({stage:'ui.principal',result:'failure'}));
    expect(JSON.stringify(f.log.mock.calls)).not.toContain('PRIVATE_BODY');
});
it('loads the related Session list only on expansion, links the native Session, and preserves it across activity polling', async () => {
    const f = await fixture(), state = {sessionId:'original',resourceId:'/native/original',title:'Original <Session>',state:'running' as const,stale:false,recent:true};
    const detail: KanbanExecutionSessionDetail = {current:state,history:[{sessionId:'original',current:true}],sessions:[{...state,current:true,purposes:['execution'],executions:[
        {id:'first',purpose:'execution',attempt:1,outcome:'failed'}, {id:'second',purpose:'execution',attempt:2,previousDispatchId:'first',roundId:'second',turnId:'turn-2',state:'running'},
    ]}]};
    const execution = vi.fn(async (_board, _item, query) => query?.includeRelated ? detail : {current:state,history:detail.history});
    f.service.executionSession = execution; const view = await f.mount();
    await vi.waitFor(()=>expect(f.editor.querySelector('[data-related-sessions]')).not.toBeNull());
    expect(execution.mock.calls.filter(([, , query])=>query?.includeRelated)).toHaveLength(0);
    const section = f.editor.querySelector<HTMLDetailsElement>('[data-related-sessions]')!;
    section.open = true; section.dispatchEvent(new Event('toggle'));
    await vi.waitFor(()=>expect(f.editor.querySelectorAll('[data-related-session]')).toHaveLength(1));
    expect(execution.mock.calls.filter(([, , query])=>query?.includeRelated)).toHaveLength(1);
    expect(section.querySelector('a')?.getAttribute('href')).toBe('#/workbench/%2Fnative%2Foriginal');
    expect(section.querySelector('a[target="_blank"]')).toBeNull(); expect(section.querySelector('session')).toBeNull();
    expect(section.textContent).toContain('turn-2'); expect(section.textContent).toContain('sessionContinuation');
    await (view as any).refreshActivity((view as any).generation);
    expect(f.editor.querySelector('[data-related-sessions]')).toBe(section); expect(section.open).toBe(true);
    expect(execution.mock.calls.filter(([, , query])=>query?.includeRelated)).toHaveLength(1);
    section.querySelector<HTMLButtonElement>('[data-action="refresh-related-sessions"]')!.click();
    await vi.waitFor(()=>expect(execution.mock.calls.filter(([, , query])=>query?.includeRelated)).toHaveLength(2));
});
it('shows an unfiltered board before activity is available and preserves card DOM on activity updates', async () => {
    const f = await fixture(), page = await f.service.query('work', {view: 'all',excludeArchived:true,groupBy:'management', limit: 50}), gate = deferred<KanbanSessionItemPage>();
    f.service.queryActivity = vi.fn(() => gate.promise);
    await f.mount('/board/work');
    const card = f.editor.querySelector('[data-item=one]')!;
    expect(card).not.toBeNull(); expect(f.editor.hasAttribute('aria-busy')).toBe(false);
    const decorate=(item:any)=>({...item,execution:{sessionId:'original',resourceId:'/native/original',state:'running',stale:false,recent:true}});
    gate.resolve({...page,items:page.items.map(decorate),groups:page.groups?.map(group=>({...group,items:group.items.map(decorate)}))});
    await vi.waitFor(() => expect(f.editor.querySelector('[data-session="/native/original"]')).not.toBeNull());
    expect(f.editor.querySelector('.kanban__item-open[data-item=one]')).toBe(card);
});
it('keeps background refresh nonblocking and discards a late snapshot after editing begins', async () => {
    const f = await fixture(), view = await f.mount('/board/work'), boards = await f.service.catalog(), gate = deferred<typeof boards>();
    const catalog = vi.spyOn(f.service, 'catalog').mockReturnValue(gate.promise);
    view.invalidateFromEvents(); view.invalidateFromEvents(); await Promise.resolve();
    expect(catalog).toHaveBeenCalledOnce(); expect(f.editor.hasAttribute('aria-busy')).toBe(false); expect(f.editor.inert).not.toBe(true);
    Object.assign(f.service, {startRecordConversation: vi.fn(), recordResources: async () => [{reference: {system: 'project', id: 'p'}, label: 'P'}]});
    f.editor.querySelector<HTMLButtonElement>('[data-action=new-decision]')!.click();
    await vi.waitFor(() => expect(f.editor.querySelector('[data-form=decision-conversation] [name=minutes]')).not.toBeNull());
    const field = f.editor.querySelector<HTMLInputElement>('[name=minutes]')!; field.value = '15'; field.dispatchEvent(new Event('input', {bubbles: true}));
    gate.resolve(boards); await Promise.resolve(); await Promise.resolve();
    expect(f.editor.querySelector('[name=minutes]')).toBe(field); expect(field.value).toBe('15');
});
it('does not replace an unsubmitted filter when a background activity response arrives', async () => {
    const f = await fixture(), gate = deferred<KanbanSessionItemPage>(), page = await f.service.query('work', {view: 'all'});
    f.service.queryActivity = vi.fn(() => gate.promise); await f.mount('/board/work');
    const field = f.editor.querySelector<HTMLInputElement>('[name=search]')!;
    field.focus(); field.value = 'Still typing'; field.dispatchEvent(new Event('input', {bubbles: true}));
    gate.resolve({...page, total: 2}); await Promise.resolve(); await Promise.resolve();
    expect(f.editor.querySelector('[name=search]')).toBe(field); expect(field.value).toBe('Still typing');
    expect(document.activeElement).toBe(field);
});
it('refreshes activity without rereading catalog, task bodies, events or records on the 15 second poll', async () => {
    vi.useFakeTimers(); vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
    const f = await fixture(), board = await f.service.read('work');
    await f.service.execute('work', {operationId: 'automation', expectedRevision: board.revision, command: {type: 'configure-automation', settings: {
        enabled: true, autoAccept: false, planner: {system: 'published', id: 'planner', revision: '1'}, executor: {system: 'published', id: 'worker', revision: '1'},
        coordinator: {kind: 'service', id: 'planner'}, worker: {kind: 'service', id: 'worker'},
    }}});
    f.service.queryActivity = vi.fn(async () => f.service.query('work'));
    const execution = vi.fn(async () => ({history: []})); f.service.executionSession = execution;
    const catalog = vi.spyOn(f.service, 'catalog'), item = vi.spyOn(f.service, 'item'), events = vi.spyOn(f.service, 'events'), records = vi.spyOn(f.service, 'records');
    await f.mount(); await vi.advanceTimersByTimeAsync(0);
    const before = [catalog.mock.calls.length, item.mock.calls.length, events.mock.calls.length, records.mock.calls.length];
    await vi.advanceTimersByTimeAsync(15000);
    expect([catalog.mock.calls.length, item.mock.calls.length, events.mock.calls.length, records.mock.calls.length]).toEqual(before);
    expect(execution).toHaveBeenCalledTimes(2); expect(f.editor.hasAttribute('aria-busy')).toBe(false); expect(f.editor.inert).not.toBe(true);
});
it('isolates supplementary failures and reports safe stage diagnostics without hiding the task', async () => {
    const f = await fixture();
    f.service.executionSession = vi.fn(async () => {throw Object.assign(new Error('PRIVATE_MESSAGE'), {code: 'EIO'});});
    await f.mount();
    await vi.waitFor(() => expect(f.editor.querySelector('[data-execution-session] [role=alert]')?.textContent).toContain('EIO'));
    expect(f.editor.querySelector('[data-panel]')?.textContent).toContain('Primary task');
    expect(f.editor.textContent).not.toContain('PRIVATE_MESSAGE'); expect(f.editor.hasAttribute('aria-busy')).toBe(false);
    expect(f.log).toHaveBeenCalledWith(expect.objectContaining({stage: 'ui.item.session', result: 'failure', code: 'EIO'}));
    expect(JSON.stringify(f.log.mock.calls)).not.toContain('PRIVATE_MESSAGE');
});
it('loads host work resources only on expansion and leaves retained resources protected', async () => {
    const f = await fixture();
    f.service.workResources = vi.fn(async () => [{id: 'tree', kind: 'opaque', title: 'Workspace', location: '/retained',
        version: 'v1', state: 'retained', reasons: ['UNMERGED'], properties: [{label: 'Branch', value: 'work/one'}], canCleanup: false}]);
    f.service.cleanupWorkResource = vi.fn();
    await f.mount(); expect(f.service.workResources).not.toHaveBeenCalled();
    const section = f.editor.querySelector<HTMLDetailsElement>('[data-work-resources]')!;
    section.open = true; section.dispatchEvent(new Event('toggle'));
    await vi.waitFor(() => expect(f.editor.querySelector('[data-work-resource]')?.textContent).toContain('work/one'));
    expect(f.editor.querySelector<HTMLButtonElement>('[data-action=cleanup-work-resource]')!.disabled).toBe(true);
    expect(f.service.cleanupWorkResource).not.toHaveBeenCalled(); expect(f.editor.inert).not.toBe(true);
});
it('preserves an expanded resource section and its single pending read across repeated background events', async () => {
    const f = await fixture(), gate = deferred<any[]>();
    const resources = [{id: 'tree', kind: 'opaque', title: 'Workspace', location: '/retained', version: 'v1',
        state: 'retained' as const, reasons: ['UNMERGED'], properties: [], canCleanup: false}];
    f.service.workResources = vi.fn().mockReturnValueOnce(gate.promise).mockResolvedValue(resources);
    const view = await f.mount(), section = f.editor.querySelector<HTMLDetailsElement>('[data-work-resources]')!;
    section.open = true;
    await vi.waitFor(() => expect(f.service.workResources).toHaveBeenCalledOnce());
    view.invalidateFromEvents();
    gate.resolve(resources);
    await vi.waitFor(() => expect(f.editor.querySelector('[data-work-resource]')).not.toBeNull());
    expect(f.editor.querySelector('[data-work-resources]')).toBe(section); expect(section.open).toBe(true);
    view.invalidateFromEvents(); await new Promise(resolve=>setTimeout(resolve,30));
    expect(f.service.workResources).toHaveBeenCalledExactlyOnceWith('work','one',{inspect:false});
    expect(f.editor.querySelector('[data-work-resource]')).not.toBeNull();
});
it('re-reads associations once when the item links change while an older read is pending', async () => {
    const f=await fixture(), gate=deferred<any[]>();
    const resource=(id:string)=>({id,kind:'opaque',title:id,location:'/'+id,version:'',state:'associated',reasons:[],properties:[],canCleanup:false});
    f.service.workResources=vi.fn().mockReturnValueOnce(gate.promise).mockResolvedValue([resource('new-tree')]);
    const view=await f.mount(),section=f.editor.querySelector<HTMLDetailsElement>('[data-work-resources]')!;
    section.open=true;section.dispatchEvent(new Event('toggle'));
    await vi.waitFor(()=>expect(f.service.workResources).toHaveBeenCalledOnce());
    await f.service.execute('work',{operationId:'associate-resource',expectedRevision:(await f.service.read('work')).revision,
        command:{type:'link-reference',itemId:'one',reference:{system:'external-resource',id:'new-tree'}}});
    view.invalidateFromEvents();
    await vi.waitFor(()=>expect(section.dataset.associationRevision).toBe('1'));
    gate.resolve([resource('old-tree')]);
    await vi.waitFor(()=>expect(f.editor.querySelector('[data-work-resource="new-tree"]')).not.toBeNull());
    expect(f.editor.querySelector('[data-work-resource="old-tree"]')).toBeNull();
    expect(f.service.workResources).toHaveBeenCalledTimes(2);
    expect(f.service.workResources).toHaveBeenLastCalledWith('work','one',{inspect:false});
});
it('copies saved workspace fields and checks cleanup only after an explicit request', async () => {
    const f = await fixture(), writeText = vi.fn(async () => {});
    vi.stubGlobal('navigator', Object.create(navigator, {clipboard: {value: {writeText}}}));
    f.service.workResources = vi.fn(async () => [{id:'tree',kind:'opaque',title:'work/one',location:'/retained',version:'',state:'associated',reasons:[],properties:[],canCleanup:false}]);
    await f.mount(); const section=f.editor.querySelector<HTMLDetailsElement>('[data-work-resources]')!;
    section.open=true; section.dispatchEvent(new Event('toggle'));
    await vi.waitFor(()=>expect(section.querySelector('[data-work-resource]')).not.toBeNull());
    section.querySelector<HTMLButtonElement>('[data-copy="/retained"]')!.click();
    await vi.waitFor(()=>expect(writeText).toHaveBeenCalledExactlyOnceWith('/retained'));
    await vi.waitFor(()=>expect(f.editor.hasAttribute('aria-busy')).toBe(false));
    expect(f.service.workResources).toHaveBeenCalledTimes(1);
    section.querySelector<HTMLButtonElement>('[data-action="inspect-work-resources"]')!.click();
    await vi.waitFor(()=>expect(f.service.workResources).toHaveBeenCalledTimes(2));
    expect(f.service.workResources).toHaveBeenLastCalledWith('work','one',{inspect:true});
});
it('shows continuation only when the host provides an eligible predecessor', async () => {
    const f = await fixture();
    f.service.executionSession = vi.fn(async () => ({history: [], continuation: {previousDispatchId: 'failed'}}));
    await f.mount();
    await vi.waitFor(() => expect(f.editor.querySelector('[data-action=continue-execution]')?.getAttribute('data-dispatch')).toBe('failed'));
});

it('loads comments, history and fixes on expansion and posts comments without reloading the task', async () => {
    const f = await fixture();
    const events = vi.spyOn(f.service, 'events'), records = vi.spyOn(f.service, 'records');
    const item=vi.spyOn(f.service,'item'), query=vi.spyOn(f.service,'query');
    const fixes=vi.fn(async()=>[]);f.service.taskFixes=fixes;
    f.service.recordConversations=vi.fn(async()=>[]);
    await f.mount();
    expect(events).not.toHaveBeenCalled();expect(records).not.toHaveBeenCalled();expect(fixes).not.toHaveBeenCalled();
    expect(f.service.recordConversations).not.toHaveBeenCalled();
    const comments=f.editor.querySelector<HTMLDetailsElement>('[data-item-comments]')!;
    const history = f.editor.querySelector<HTMLDetailsElement>('[data-item-history]')!;
    expect(comments.open).toBe(false);expect(history.open).toBe(false);
    comments.open=true;
    await vi.waitFor(()=>expect(comments.querySelector('[data-comments-list]')?.textContent).toContain('noComments'));
    history.open = true;
    await vi.waitFor(()=>expect(records).toHaveBeenCalledOnce());expect(events).toHaveBeenCalledOnce();
    const repairs=f.editor.querySelector<HTMLDetailsElement>('[data-item-fixes]')!;
    repairs.open=true;
    await vi.waitFor(()=>expect(fixes).toHaveBeenCalledExactlyOnceWith('work','one'));
    item.mockClear();query.mockClear();records.mockClear();
    const form=comments.querySelector<HTMLFormElement>('form')!,message=form.querySelector<HTMLTextAreaElement>('textarea')!;
    message.value='verified comment';message.dispatchEvent(new Event('input',{bubbles:true}));form.requestSubmit();
    await vi.waitFor(()=>expect(comments.querySelector('[data-comments-list]')?.textContent).toContain('verified comment'));
    expect(message.value).toBe('');expect(comments.open).toBe(true);
    expect(events).toHaveBeenCalledTimes(2);expect(item).not.toHaveBeenCalled();expect(query).not.toHaveBeenCalled();expect(records).not.toHaveBeenCalled();
});
it('shows the fresh successor on a cancelled task instead of replacing its historical Session', async () => {
    const f = await fixture();
    const run = async (command: any) => f.service.execute('work', {operationId: command.type, expectedRevision: (await f.service.read('work')).revision, command});
    await run({type:'cancel-item',itemId:'one',reason:'Restart'});
    await run({type:'restart-item',itemId:'one',replacementId:'fresh'});
    await f.mount();
    await vi.waitFor(() => expect(f.editor.querySelector('[data-restarted-items] [data-item="fresh"]')).not.toBeNull());
    f.editor.querySelector<HTMLButtonElement>('[data-restarted-items] [data-item="fresh"]')!.click();
    await vi.waitFor(() => expect(f.editor.querySelector('[data-panel]')?.textContent).toContain('fresh'));
});
it('keeps planning sessions on decisions and does not read them for task details',async()=>{
    const f=await fixture();f.service.planningSession=vi.fn(async()=>undefined);
    await f.mount();expect(f.editor.textContent).toContain('Primary task');
    expect(f.service.planningSession).not.toHaveBeenCalled();
    expect(f.editor.querySelector('[data-planning-session]')).toBeNull();
});
it('shows the original execution session as the clarification entry instead of a separate reply form',async()=>{
    const f=await fixture(),item=f.service.item.bind(f.service);
    vi.spyOn(f.service,'item').mockImplementation(async(...args)=>{
        const value=await item(...args);
        return {...value,task:{...value.task!,phase:'waiting-input',reason:'q'},item:{...value.item,issues:[{id:'q',attemptId:'attempt',type:'clarification'}]}};
    });
    f.service.executionSession=vi.fn(async()=>({current:{sessionId:'original',resourceId:'/native/original',state:'idle',stale:false,recent:false},history:[]}));
    await f.mount();
    await vi.waitFor(()=>expect(f.editor.querySelector('[data-execution-session] [data-session]')?.getAttribute('aria-label')).toBe('continueClarification'));
    expect(f.editor.querySelector('[data-form="task-reply"]')).toBeNull();
});
it('shows a decision before planning metadata arrives, then links its original conversation',async()=>{
    const f=await fixture();
    await f.service.execute('work',{operationId:'decision',expectedRevision:(await f.service.read('work')).revision,command:{type:'append-record',record:{id:'dec',kind:'decision',title:'Decision',content:'Scope',rationale:'Review scope',origin:'manual',sources:[],itemIds:['one']}}});
    const gate=deferred<import('@nestos/kanban/contracts').KanbanPlanningSession[]>();
    f.service.recordSessions=vi.fn(()=>gate.promise);
    await f.mount('/board/work/@record/dec');
    // Open through the supported record route if the initial view is the decision collection.
    if(!f.editor.querySelector('[data-record-sessions]'))f.editor.querySelector<HTMLButtonElement>('[data-record="dec"]')?.click();
    await vi.waitFor(()=>expect(f.editor.querySelector('[data-record-sessions]')).not.toBeNull());
    expect(f.editor.textContent).toContain('Scope');
    expect(f.service.recordSessions).not.toHaveBeenCalled();
    f.editor.querySelector<HTMLDetailsElement>('[data-decision-sessions]')!.open=true;
    await vi.waitFor(()=>expect(f.service.recordSessions).toHaveBeenCalledTimes(1));
    gate.resolve([{itemId:'one',analysisId:'analysis',sessionId:'local',resourceId:'/native/plan',state:'waiting-input',stale:false,recent:false}]);
    await vi.waitFor(()=>expect(f.editor.querySelector('[data-record-sessions] [data-session]')?.getAttribute('data-session')).toBe('/native/plan'));
});

it('opens task details from a card without creating a planning-session shortcut',async()=>{
    const f=await fixture(),page=await f.service.query('work',{view:'all',limit:50});
    f.service.queryActivity=async()=>page;
    await f.mount('/board/work');
    await vi.waitFor(()=>expect(f.editor.querySelector('.kanban__item-open[data-item=one]')).not.toBeNull());
    expect(f.editor.querySelector('.kanban__item-open[data-item=one]')?.getAttribute('data-session')).toBeNull();
    expect(f.editor.querySelector('.kanban__item-open[data-item=one]')?.getAttribute('data-item')).toBe('one');
    expect(f.editor.querySelector('[data-card-details]')).toBeNull();
});

it('shares project names across cards, activity refreshes and task detail with one catalog read',async()=>{
 const f=await fixture();
 await f.service.execute('work',{operationId:'bind-project',expectedRevision:(await f.service.read('work')).revision,
  command:{type:'link-reference',itemId:'one',reference:{system:'project',id:'cx1'}}});
 const resources=vi.fn(async()=>[{reference:{system:'project',id:'cx1'},label:'cr1:cx1'}]);f.service.recordResources=resources;
 let page=await f.service.query('work',{view:'all'});f.service.queryActivity=vi.fn(async()=>page);
 const started=performance.now(),view=await f.mount('/board/work');
 expect(f.editor.querySelector('[data-item-card="one"]')?.textContent).toContain('cr1:cx1');
 expect(f.editor.textContent).not.toContain('projectNamesUnavailable');
 page={...page,items:page.items.map(item=>({...item,task:{...item.task,phase:'running' as const}}))};
 await (view as any).refreshActivity((view as any).generation);
 expect(f.editor.querySelector('[data-item-card="one"]')?.textContent).toContain('cr1:cx1');
 await view.openResource('/board/work/one');
 expect(f.editor.querySelector('[data-panel]')?.textContent).toContain('cr1:cx1');
 expect(resources).toHaveBeenCalledOnce();
 expect(performance.now()-started).toBeLessThan(5000);
});

it('keeps catalog failure visible and recovers card labels on explicit refresh',async()=>{
 const f=await fixture();
 await f.service.execute('work',{operationId:'bind-project',expectedRevision:(await f.service.read('work')).revision,
  command:{type:'link-reference',itemId:'one',reference:{system:'project',id:'cx1'}}});
 const resources=vi.fn().mockRejectedValueOnce(Object.assign(new Error('PRIVATE_CREDENTIAL'),{code:'EACCES'}))
  .mockResolvedValue([{reference:{system:'project',id:'cx1'},label:'cr1:cx1'}]);f.service.recordResources=resources;
 await f.mount('/board/work');
 expect(f.editor.querySelector('[data-item-card="one"]')?.textContent).toContain('projectNamesUnavailable');
 expect(f.editor.querySelector('[data-error]')?.textContent).toContain('EACCES');
 expect(JSON.stringify(f.log.mock.calls)).not.toContain('PRIVATE_CREDENTIAL');
 f.editor.querySelector<HTMLButtonElement>('[data-action="refresh"]')!.click();
 await vi.waitFor(()=>expect(f.editor.querySelector('[data-item-card="one"]')?.textContent).toContain('cr1:cx1'));
 expect(resources).toHaveBeenCalledTimes(2);
});

it('resolves project names on nested child cards opened through a direct parent URL',async()=>{
 const f=await fixture(true);
 await f.service.execute('work',{operationId:'nested-child',expectedRevision:(await f.service.read('work')).revision,command:{type:'create-item',
  item:{id:'child',title:'Nested task',responsibility:'Child work',acceptance:'Checked',externalRefs:[{system:'project',id:'cx1'}]},
  planning:{kind:'subtask',parentId:'one',priority:2,dependencies:[],references:[]}}});
 const resources=vi.fn(async()=>[{reference:{system:'project',id:'cx1'},label:'cr1:cx1'}]);f.service.recordResources=resources;
 const view=await f.mount('/board/work/one');
 await vi.waitFor(()=>expect(f.editor.querySelector('[data-child-id="child"]')?.textContent).toContain('cr1:cx1'));
 expect(f.editor.querySelector('[data-panel]')?.textContent).not.toContain('projectNamesUnavailable');
 await (view as any).refreshActivity((view as any).generation);
 expect(f.editor.querySelector('[data-child-id="child"]')?.textContent).toContain('cr1:cx1');expect(resources).toHaveBeenCalledOnce();
});
