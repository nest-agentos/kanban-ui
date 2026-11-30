// @vitest-environment jsdom
import {expect,it,vi} from 'vitest';
import {decisionHarnessDraft,decisionResourcesForm,selectedDecisionResources,taskHarnessRecoveryForm} from '../src/decision-resources';
import {bindDecisionHarnessModels,selectedDecisionHarnessModels} from '../src/decision-harness-models';
import {recordDetail} from '../src/context-view';
import {managementTasks} from '../src/decision-entry';
const ui={text:(key:string)=>key,icons:{}},board={id:'source',items:[]} as any;
const record={id:'decision',kind:'decision',title:'Decision',status:'draft',origin:'manual',author:{id:'owner'},createdAt:1,
    itemIds:['fallback'],content:'Scope',sources:[{sessionId:'/native/source',messageId:'private-message',revision:'private-revision',role:'assistant'}],discussionSessionId:'/native/discussion'} as any;
it('uses the original discussion before confirmation and readable source anchors without implementation metadata',()=>{
    const root=document.createElement('div');root.innerHTML=recordDetail(ui as any,record,board,[],false,[],id=>'#/session/'+encodeURIComponent(id));
    expect(root.querySelector('.kanban__entity-meta a[data-session]')?.getAttribute('data-session')).toBe('/native/discussion');
    expect(root.querySelector('[data-source-context] a')?.getAttribute('href')).toBe('#/session/%2Fnative%2Fsource');
    expect(root.querySelector('[data-source-context]')?.textContent).not.toMatch(/private-message|private-revision|assistant|native\/source/);
});
it('uses the existing cross-board root after confirmation and keeps coordination Sessions secondary',()=>{
    const run={id:'run',boardId:'target',rootItemId:'manager',itemIds:['child'],state:'running',stage:'execution',
        managementTasks:[{id:'manager',title:'Manage delivery',task:{phase:'error',reason:'GROUP_CHILD_ERROR',blockingChild:{id:'child',title:'Execution'},actions:['fix']}}]} as any;
    const root=document.createElement('div');root.innerHTML=recordDetail(ui as any,{...record,status:'confirmed'},board,[run],false,undefined,undefined,undefined,undefined,true);
    const entry=root.querySelector('[data-decision-entry=management] a[data-progress-item=manager]')!;
    const child=root.querySelector('[data-decision-entry=management] a[data-progress-item=child]')!;
    expect(entry.getAttribute('data-progress-board')).toBe('target');expect(entry.getAttribute('data-progress-item')).toBe('manager');
    expect(entry.textContent).toBe('viewCoordinationTask');
    expect(child.textContent).toBe('decisionTable.handleBlockedChild');
    expect(child.getAttribute('data-progress-board')).toBe('target');
    expect(root.querySelector('[data-decision-management-task] strong')?.textContent).toBe('managementOverallStatus');
    const fix=root.querySelector('[data-action=task-fix]');
    expect(fix).toBeNull();
    expect(root.querySelector('[data-decision-management-task] [data-task-phase]')?.getAttribute('data-task-phase')).toBe('error');
    expect(root.querySelector('[data-decision-management-task] small')?.getAttribute('title')).toBe('GROUP_CHILD_ERROR');
    expect(root.querySelector('[data-action=open-record-coordination]')).toBeNull();expect(root.querySelector<HTMLDetailsElement>('[data-decision-sessions]')?.open).toBe(false);
    expect(managementTasks(record,[run,{...run,id:'older',archivedAt:1}],board.id)).toEqual([{boardId:'target',itemId:'manager'}]);
});
it('shows each recurring round with its own task and Session entry',()=>{
 const runs=[{id:'one',boardId:'source',rootItemId:'first',state:'completed',createdAt:1000},{id:'two',boardId:'source',rootItemId:'second',state:'running',createdAt:2000}] as any;
 const root=document.createElement('div');root.innerHTML=recordDetail(ui as any,{...record,status:'confirmed',recurrence:{state:'active'}},board,runs);
 const rounds=[...root.querySelectorAll('[data-recurrence-run]')];expect(rounds).toHaveLength(2);
 expect(rounds.map(row=>row.querySelector('[data-action=open-decision-task]')?.getAttribute('data-progress-item'))).toEqual(['first','second']);
 expect(rounds.map(row=>row.querySelector('[data-action=open-decision-task-session]')?.getAttribute('data-progress-item'))).toEqual(['first','second']);
});

it('keeps confirmed decision discussion in the header without duplicate links or an empty-source hint',()=>{
    const root=document.createElement('div');root.innerHTML=recordDetail(ui as any,{...record,status:'confirmed',sources:[{sessionId:'/native/discussion'}]},board,[]);
    const sources=root.querySelector('[data-source-context]')!;
    expect(root.querySelectorAll('[data-session="/native/discussion"]')).toHaveLength(1);
    expect(root.querySelector('.kanban__entity-meta [data-session]')?.getAttribute('aria-label')).toBe('enterDecisionSession');
    expect(sources.textContent).not.toContain('enterDecisionSession');expect(sources.textContent).not.toContain('noSources');
});
it('shows prerequisite names and a waiting state without an uncreated management task link',()=>{
 const root=document.createElement('div');root.innerHTML=recordDetail(ui as never,{...record,status:'confirmed',itemIds:[],dependsOn:[{boardId:'source',recordId:'server',title:'WebDAV Server'}]},board,[{id:'pending',boardId:'source',recordId:'decision',rootItemId:'not-created',itemIds:['not-created'],state:'blocked',stage:'planning',code:'DECISION_DEPENDENCY_WAITING'}] as never);
 expect(root.querySelector('[data-action=open-decision-task]')).toBeNull();expect(root.querySelector('[data-item=not-created]')).toBeNull();
 expect(root.querySelector('[role=status]')?.textContent).toBe('errors.DECISION_DEPENDENCY_WAITING');expect(root.querySelector('a[href*="server"]')?.textContent).toBe('WebDAV Server');
 expect(root.querySelector('[data-decision-failures]')).toBeNull();
});

it('submits three independent Harness choices and omits roles that use board defaults',()=>{
    const root=document.createElement('div');
    const fields=['decision','coordination','execution'].map(name=>({name:'harness-'+name,label:name,choices:[
        {value:'',label:'Use default',disabled:false},{value:'adapter-a',label:'Adapter A',disabled:false},{value:'adapter-b',label:'Adapter B',disabled:false},
    ]}));
    root.innerHTML=decisionResourcesForm(ui as never,[{reference:{system:'projects',id:'project'},label:'Project'}],false,undefined,[],false,false,undefined,{fields});
    const form=root.querySelector('form')!;
    const mode=form.querySelector('[name=decisionRunMode]')!;
    const session=form.querySelector<HTMLSelectElement>('[name=harness-decision]')!;
    expect(mode.compareDocumentPosition(session)&Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(selectedDecisionResources(new FormData(form)).harnesses).toBeUndefined();
    session.value='adapter-a';
    form.querySelector<HTMLSelectElement>('[name=harness-execution]')!.value='adapter-b';
    expect(selectedDecisionResources(new FormData(form)).harnesses).toEqual({decision:'adapter-a',execution:'adapter-b'});
    root.innerHTML=taskHarnessRecoveryForm(ui as never,{itemId:'task',revision:'revision',canRetry:false,canSelectCurrentVersion:false,related:[],
        code:'KANBAN_HARNESS_UNAVAILABLE',harnessReselection:{role:'execution',profileId:'removed'}},{fields});
    const recovery=root.querySelector('form')!;
    expect(root.querySelector('[role=alert]')?.textContent).toBe('KANBAN_HARNESS_UNAVAILABLE');
    expect(recovery.querySelector<HTMLOptionElement>('[name=harness-execution] option:checked')?.disabled).toBe(true);
    expect(recovery.querySelector('[name=harness-coordination]')).toBeNull();
});


it('loads one model catalog for a Harness shared by stages and keeps independent model choices',async()=>{
    const root=document.createElement('div');document.body.append(root);
    try{
        const fields=['decision','coordination','execution'].map(role=>({name:'harness-'+role,label:role,choices:[
            {value:'',label:'Use default',disabled:false},{value:'profile',label:'Profile',disabled:false},
        ]}));
        root.innerHTML=decisionResourcesForm(ui as never,[{reference:{system:'projects',id:'project'},label:'Project'}],false,undefined,[],false,false,undefined,{fields});
        const form=root.querySelector('form')!,lookup=vi.fn(async()=>[{id:'model',label:'Model',reasoningEfforts:[{id:'high',label:'High'}]}]);
        bindDecisionHarnessModels(form,ui as never,lookup);
        expect(lookup).not.toHaveBeenCalled();
        form.querySelector<HTMLDetailsElement>('[data-decision-models]')!.open=true;
        for(const role of ['decision','execution']){
            const select=form.querySelector<HTMLSelectElement>('[name=harness-'+role+']')!;
            select.value='profile';select.dispatchEvent(new Event('change',{bubbles:true}));
        }
        await vi.waitFor(()=>expect(form.querySelector('[name=harness-model-execution]')).not.toBeNull());
        expect(lookup).toHaveBeenCalledExactlyOnceWith('project','profile');
        const model=form.querySelector<HTMLSelectElement>('[name=harness-model-execution]')!;
        model.value='model';model.dispatchEvent(new Event('change',{bubbles:true}));
        form.querySelector<HTMLSelectElement>('[name=harness-effort-execution]')!.value='high';
        expect(selectedDecisionHarnessModels(new FormData(form))).toEqual({execution:{modelId:'model',reasoningEffort:'high'}});
    }finally{root.remove();}
});

it('keeps the frozen model selection while folded and loads the catalog when expanded',async()=>{
    const root=document.createElement('div');document.body.append(root);
    try{
        const harnesses={decision:'agy'},models={decision:{modelId:'neon',reasoningEffort:'high'}};
        const catalog={fields:[{name:'harness-decision',label:'Decision',choices:[{value:'',label:'Default'},{value:'agy',label:'Antigravity'}]}],
            harnessDefaults:{harnesses,models}};
        const draft=decisionHarnessDraft(catalog);
        root.innerHTML=decisionResourcesForm(ui as never,[{reference:{system:'projects',id:'project'},label:'Project'}],false,undefined,[],false,false,undefined,catalog,draft.harnesses);
        const form=root.querySelector('form')!;
        const lookup=vi.fn(async()=>[{id:'neon',label:'Gemini Neon',reasoningEfforts:[{id:'high',label:'High'}]}]);
        const settings=form.querySelector<HTMLDetailsElement>('[data-decision-models]')!;
        bindDecisionHarnessModels(form,ui as never,lookup,draft.harnessModels);
        expect(settings.open).toBe(false);
        expect(lookup).not.toHaveBeenCalled();
        expect(selectedDecisionHarnessModels(new FormData(form))).toEqual(models);
        settings.open=true;
        await vi.waitFor(()=>expect(form.querySelector('[name=harness-model-decision] option:checked')?.textContent).toBe('Gemini Neon'));
        expect(form.querySelector('[name=harness-effort-decision] option:checked')?.textContent).toBe('High');
        expect(selectedDecisionResources(new FormData(form)).harnesses).toEqual(harnesses);
        expect(selectedDecisionHarnessModels(new FormData(form))).toEqual(models);
        expect(decisionHarnessDraft(catalog,{harnesses:{decision:'codex'}})).toEqual({harnesses:{decision:'codex'},harnessModels:undefined});
    }finally{root.remove();}
});
