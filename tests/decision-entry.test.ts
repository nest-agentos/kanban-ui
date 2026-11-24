// @vitest-environment jsdom
import {expect,it} from 'vitest';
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
