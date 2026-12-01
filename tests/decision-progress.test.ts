// @vitest-environment jsdom
import {expect,it,vi} from 'vitest';
import {decisionTable} from '../src/decision-table';
import {taskStatus} from '../src/task-state';
import {decisionRowState} from '../src/decision-row-state';
import {readDecisionTablePage} from '../src/decision-table-data';
import {recordAttentionFingerprint} from '@nestos/kanban/contracts';
import {decisionRowPriority} from '../src/decision-row-state';
const ui={text:(key:string)=>key,icons:{refreshView:'',more:'',close:''}};
const record=(state='running')=>({id:'decision',kind:'decision',title:'Delivery',status:'confirmed',createdAt:1,updatedAt:2,itemIds:['task'],externalRefs:[],discussionSessionId:'/native/requirements',progress:{state,phase:'running',itemId:'task',boardId:'target',lastActivityAt:9}} as any);
const conversation={id:'coord',recordId:'decision',purpose:'coordination',createdAt:3,lastActivityAt:7,state:'confirmed',resourceId:'/native/coordination'} as any;
const row=(state='running')=>({kind:'record' as const,value:record(state),conversation,conversations:[conversation]});
function render(value:any,presentation=ui){const root=document.createElement('div');root.innerHTML=decisionTable(presentation,{items:[],decisionRows:[value]} as any);return root;}
it('places the stable decision reference before its name in the same link',()=>{
 const root=document.createElement('div');
 root.innerHTML=decisionTable(ui,{items:[],decisionRows:[{kind:'record',value:{...record(),number:4}}]} as any,{number:2} as any);
 expect(root.querySelector('[data-record]')?.textContent).toBe('KBD-2-4Delivery');
 expect(root.querySelector('td')?.title).toBe('decision');
});
it('prioritizes participation and management without repeating historical discussion',()=>{
 const root=render(row());expect(root.querySelector('tr[data-decision-row]')?.getAttribute('data-decision-state')).toBe('running');
 expect(root.querySelector('td:nth-child(5) [data-action=open-decision-task-session]')).not.toBeNull();
 expect(root.querySelector('[data-decision-source]')).toBeNull();
 expect(root.querySelector('[data-session="/native/requirements"]')).toBeNull();expect(root.querySelector('[data-session="/native/coordination"]')).toBeNull();
 expect(root.querySelector('[data-action=open-record-coordination]')).toBeNull();
 expect(root.querySelector('[data-action=open-decision-task]')?.getAttribute('data-progress-board')).toBe('target');expect(root.querySelector('[data-action=open-decision-task-session]')).not.toBeNull();
 expect(root.querySelectorAll('th')).toHaveLength(8);
});
it.each(['completed','failed','cancelled'])('preserves %s independently of archive state, time and retained Session links',state=>{
 const value=row(state);value.value.archivedAt=20;value.value.progress.reason=state==='failed'?'BUILD_FAILED':undefined;
 const root=render(value);expect(root.querySelector('tr[data-decision-row]')?.getAttribute('data-decision-state')).toBe(state);
 expect(root.querySelector('[data-decision-archived]')?.textContent).toBe('decisionTable.state.archived');
 expect(root.querySelector('td:nth-child(7)')?.textContent).toContain('decisionTable.archivedAt');expect(root.querySelector('[data-session="/native/coordination"]')).toBeNull();
 if(state==='failed')expect(root.querySelector('td:nth-child(3)')?.textContent).toContain('BUILD_FAILED');
});
it('uses real activity timestamps and does not turn a completed decision into a failure because its discussion is blocked',()=>{
 const value=row('completed');value.conversation={...conversation,state:'blocked',code:'SESSION_ISSUE',lastActivityAt:12};value.conversations=[value.conversation];
 expect(decisionRowState(value)).toMatchObject({state:'completed',lastActivityAt:12});
 const first=render(value).querySelector('td:nth-child(7) time')?.getAttribute('datetime');
 expect(render(value).querySelector('td:nth-child(7) time')?.getAttribute('datetime')).toBe(first);
});
it('sorts active decisions with actionable ones first and invalidates a cursor when activity changes the order',async()=>{
 const rows=Array.from({length:55},(_,n)=>({...record(),id:'r'+n,createdAt:n,progress:{state:n===0?'failed':'running',lastActivityAt:n}}));
 rows[54].archivedAt=100;
 const client={records:vi.fn(async()=>({revision:1,items:rows,total:55})),recordConversations:vi.fn(async()=>[])} as any;
 const first=await readDecisionTablePage(client,'b',undefined,undefined,undefined,undefined,'attention');expect(first.decisionRows[0].value.id).toBe('r0');
 const second=await readDecisionTablePage(client,'b',undefined,first.nextCursor,undefined,undefined,'attention');
 const third=await readDecisionTablePage(client,'b',undefined,second.nextCursor,undefined,undefined,'attention');
 const all=[...first.decisionRows,...second.decisionRows,...third.decisionRows];
 expect(all).toHaveLength(54);expect(all.every(row=>row.kind!=='record'||row.value.archivedAt===undefined)).toBe(true);
 rows[1].progress.lastActivityAt=1000;
 await expect(readDecisionTablePage(client,'b',undefined,first.nextCursor,undefined,undefined,'attention')).rejects.toMatchObject({code:'CURSOR_STALE'});
 expect(client.records).toHaveBeenCalledTimes(4);expect(client.recordConversations).toHaveBeenCalledTimes(4);
});

it('shows completion with waivers and a separate finalization problem without reopening the decision',()=>{
 const value=row('completed');value.value.progress.completion='waived';value.value.progress.followUps=[{boardId:'target',itemId:'task',state:'blocked',phase:'cleanup',code:'WORKTREE_MISSING'}];
 const root=render(value);
 expect(root.querySelector('tr[data-decision-row]')?.getAttribute('data-decision-state')).toBe('completed');
 expect(root.querySelector('[data-decision-completion]')?.textContent).toBe('decisionTable.waived');
 expect(root.querySelector('[data-decision-follow-up]')?.textContent).toContain('WORKTREE_MISSING');
 expect(root.querySelector('[data-action=open-decision-task][data-progress-board=target]')).not.toBeNull();
 expect(root.textContent).toContain('decisionTable.openFollowUp');
});
it('dismisses only the acknowledged issue and requires attention again after a task or Session changes',()=>{
 const value=row('checking');value.value.progress.reason='TASK_GROUP_UNAVAILABLE';
 value.value.attentionDismissal={fingerprint:recordAttentionFingerprint(value.value,value.conversations),operationId:'dismiss',actor:{kind:'human',id:'owner'},at:20};
 expect(decisionRowPriority(value)).toBe(1);expect(decisionRowState(value).state).toBe('checking');
 value.value.progress.lastActivityAt++;
 expect(decisionRowPriority(value)).toBe(0);
 value.value.attentionDismissal.fingerprint=recordAttentionFingerprint(value.value,value.conversations);
 value.conversations[0]={...value.conversations[0],state:'blocked',code:'NEW_ERROR',lastActivityAt:30};
 expect(decisionRowPriority(value)).toBe(0);
});

const progressUi={icons:{},text:(key:string,values?:Record<string,unknown>)=>key==='decisionTable.taskCompletion'?`${values!.completed}/${values!.total} completed`:key};
const counts=(total:number,completed:number,phases:Record<string,number>)=>({total,completed,cancelled:0,inProgress:0,waitingInput:0,errors:0,review:0,paused:0,waiting:0,phases});
function renderTaskLifecycle(state='running',phases:Record<string,number>={running:1}){
 const progress={state,phase:'running',lastActivityAt:2,groupIds:['manager'],tasks:{management:counts(1,0,{running:1}),execution:counts(2,1,{completed:1,...phases})}};
 const record={id:'decision',kind:'decision',title:'Feature',status:'confirmed',itemIds:['manager'],createdAt:1,updatedAt:2,progress};
 const session={id:'source',boardId:'board',recordId:'decision',sessionId:'original',resourceId:'/native/source',state:'clarifying',createdAt:1};
 const element=document.createElement('div');element.innerHTML=decisionTable(progressUi as never,{revision:1,total:1,items:[record],decisionRows:[{kind:'record',value:record,conversations:[session]}]} as never,undefined,undefined,id=>'/session/'+encodeURIComponent(id));return element;
}
it('shows decision confirmation and task aggregates without presenting its historical discussion as current progress',()=>{
 const element=renderTaskLifecycle();expect(element.querySelector('[data-decision-state=running]')).not.toBeNull();
 expect(element.querySelector('[data-decision-lifecycle]')).toBeNull();
 expect(element.querySelector('.kanban__decision-status')?.getAttribute('title')).toContain('confirmed');
 expect(element.querySelector('[data-decision-task-kind=management]')).toBeNull();
 expect(element.querySelector('[data-decision-task-kind=execution] small')).toBeNull();
 expect(element.querySelector('[data-decision-task-kind=execution]')!.textContent).toContain('1/2 completed');
 expect(element.querySelector('[data-session="/native/source"]')).toBeNull();
 expect(element.textContent).not.toContain('sessionState.clarifying');expect(element.textContent).not.toContain('decisionDiscussion');
});
it('preserves exact unknown and acceptance phases instead of labeling all non-success counts as execution failure',()=>{
 const element=renderTaskLifecycle('checking',{unknown:1,review:1}),tasks=element.querySelector('[data-decision-task-kind=execution]')!;
 expect(tasks.textContent).toContain('taskPhase.unknown 1');expect(tasks.textContent).toContain('taskPhase.review 1');expect(tasks.textContent).not.toContain('taskPhase.error');
});

it('keeps task navigation during cancellation while retaining the original decision conversation',()=>{
 const value=row('cancelling');value.value.status='cancelling';
 const root=render(value);expect(root.querySelector('[data-action=open-decision-task]')).not.toBeNull();
 expect(root.querySelector('[data-session="/native/requirements"]')).toBeNull();
 expect(root.querySelector('[data-session="/native/coordination"]')).toBeNull();
});

it('keeps management navigation without a historical source link during ordinary execution',()=>{
 const value=row();value.value.progress.groupIds=['manager'];value.value.progress.itemId='child';
 const root=render(value),actions=root.querySelector('.kanban__decision-table-actions')!;
 expect(actions.querySelectorAll('[data-action=open-decision-task]')).toHaveLength(1);
 expect(actions.querySelector('[data-progress-item=manager]')).not.toBeNull();
 expect(actions.querySelector('[data-progress-item=child]')).toBeNull();
 expect(root.querySelectorAll('[data-session="/native/requirements"]')).toHaveLength(0);
});
it('keeps affected task and session actions next to an actionable decision',()=>{
 const value=row('needs-action');value.value.progress.groupIds=['manager'];value.value.progress.itemId='child';
 const root=render(value);
 expect(root.querySelector('[data-action=open-decision-task][data-progress-item=child]')).not.toBeNull();
 expect(root.querySelector('[data-action=open-decision-task-session][data-progress-item=child]')).not.toBeNull();
});
it('links a decision with an active blocker to the affected task recovery panel',()=>{
 const value=row('needs-action');value.value.progress.groupIds=['manager'];value.value.progress.itemId='child';value.value.progress.phase='error';
 Object.assign(value.value,{attentionTasks:[{itemId:'child',title:'Task',phase:'error',purpose:'execution'}]});
 const root=render(value);
 const links=root.querySelectorAll('[data-action=open-decision-task][data-progress-item=child]');
 expect(links).toHaveLength(1);expect(links[0].textContent).toBe('decisionTable.openBlockedTask');
});
it('groups multiple management targets behind the existing decision detail instead of repeating buttons',()=>{
 const value=row();value.value.progress.groupIds=['manager-a','manager-b'];
 const presentation={...ui,text:(key:string,values?:Record<string,unknown>)=>key==='decisionTable.managementTasks'?`View management tasks (${values!.count})`:key};
 const root=render(value,presentation),actions=root.querySelector('.kanban__decision-table-actions')!;
 expect(actions.querySelectorAll('[data-record=decision]')).toHaveLength(1);
 expect(actions.textContent).toContain('View management tasks (2)');
 expect(actions.querySelectorAll('[data-action=open-decision-task]')).toHaveLength(0);
});
it('shows mixed execution phases and keeps single waiting or failed phases visible',()=>{
 for(const phases of [{running:1,'waiting-input':1},{'waiting-input':1},{error:1}]){
  const root=renderTaskLifecycle('needs-action',phases);
  expect(root.querySelector('[data-decision-task-kind=execution] small')).not.toBeNull();
 }
});
it('falls back to the actual management stage when execution has not been decomposed',()=>{
 const value=row();value.value.progress.phase='planning';value.value.progress.tasks={management:counts(1,0,{running:1}),execution:counts(0,0,{})};
 const root=render(value);expect(root.querySelector('td:nth-child(4)')!.textContent).toBe('decisionTable.phase.planning');
 expect(root.textContent).not.toContain('0/0');expect(root.querySelector('[data-decision-task-kind=management]')).toBeNull();
});

it('shows native approval as attention with both review and original task Session entry points',()=>{
 const value=row('needs-action');Object.assign(value.value.progress,{reason:'authorization-required',interactions:[{kind:'approval',itemId:'task',sessionId:'execution',resourceId:'/native/approval',title:'Current work'}]});
 const root=render(value);
 expect(root.querySelector('td:nth-child(3)')?.textContent).toContain('decisionTable.state.waiting-approval');
 expect(root.querySelector('[data-action=open-session-interaction]')?.getAttribute('data-interaction-resource')).toBe('/native/approval');
 expect(root.querySelector('[data-action=open-decision-task-session]')).not.toBeNull();expect(root.querySelector('[data-decision-attention]')).not.toBeNull();
});

it('shows source delivery, the exact verification blocker and batch, and the independent cleanup issue',()=>{
 const value=row('needs-action');
 const verification=[{boardId:'/board/development',projectId:'project',batchId:'verify-existing',state:'manual' as const,code:'BATCH_VERIFICATION_RUNNER_UNAVAILABLE'}];
 Object.assign(value.value.progress,{sourceDelivered:true,verification,reason:'BATCH_VERIFICATION_NEEDS_ACTION',
  followUps:[{boardId:'target',itemId:'task',state:'blocked',phase:'cleanup',code:'SERVICE_STOPPING'}]});
 const root=render(value,{...ui,referenceUrl:(path:string)=>'#/kanban/'+encodeURIComponent(path)} as typeof ui);
 const status=root.querySelector('[data-decision-verification=not-run]')!;
 expect(root.querySelector('[data-source-delivered]')?.textContent).toBe('decisionTable.sourceDelivered');
 expect(status.textContent).toContain('BATCH_VERIFICATION_RUNNER_UNAVAILABLE');
 expect(status.querySelector('a')?.getAttribute('href')).toBe('#/kanban/'+encodeURIComponent('/board/'+encodeURIComponent('/board/development')+'/@verification/verify-existing'));
 expect(root.textContent).not.toContain('BATCH_VERIFICATION_NEEDS_ACTION');
 expect(root.querySelector('[data-decision-follow-up]')?.textContent).toContain('SERVICE_STOPPING');
 expect(taskStatus(ui,{phase:'completed',actions:[],verification})).toContain('data-task-phase="completed"');
});

it('makes a changed verification result actionable again without changing its aggregate state',()=>{
 const value=row('needs-action');
 value.value.progress.verification=[{boardId:'board',projectId:'repo',state:'manual',code:'BATCH_VERIFICATION_RUNNER_UNAVAILABLE'}];
 value.value.attentionDismissal={fingerprint:recordAttentionFingerprint(value.value,value.conversations)};
 expect(decisionRowPriority(value)).toBe(1);
 value.value.progress.verification[0].code='BATCH_VERIFICATION_REPAIR_LIMIT';
 expect(decisionRowPriority(value)).toBe(0);
});
