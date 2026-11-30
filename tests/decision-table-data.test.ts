import {expect,it,vi} from 'vitest';
import {readDecisionTablePage} from '../src/decision-table-data';
import type {KanbanClient} from '@nestos/kanban/contracts';
function fixture(){
 const records=vi.fn(async()=>({revision:7,total:100,items:Array.from({length:100},(_,n)=>({id:'record-'+n,createdAt:200-n,status:'confirmed',kind:'decision'}))}));
 const recordConversations=vi.fn(async()=>Array.from({length:20},(_,n)=>({id:'draft-'+n,createdAt:195-n*4,state:'draft',sessionId:'native-'+n,resources:[{system:'projects',id:'one'}]})));
 return {records,recordConversations,client:{records,recordConversations} as unknown as KanbanClient};
}
it('merges drafts and saved decisions before pagination without duplicates or gaps',async()=>{
 const f=fixture(),ids:string[]=[];let cursor:string|undefined;
 do{const page=await readDecisionTablePage(f.client,'board',undefined,cursor);expect(page.decisionRows.length).toBeLessThanOrEqual(50);expect(page.total).toBe(120);ids.push(...page.decisionRows.map(row=>row.value.id));cursor=page.nextCursor;}while(cursor);
 expect(ids).toHaveLength(120);expect(new Set(ids).size).toBe(120);expect(ids.slice(0,20)).toEqual(Array.from({length:20},(_,n)=>'draft-'+n));expect(f.records).toHaveBeenCalledTimes(3);
});
it('retains saved decisions and a safe retry reason when drafts cannot be read',async()=>{
 const f=fixture(),report=vi.fn();f.recordConversations.mockRejectedValue(Object.assign(Error('PRIVATE_CONTENT'),{code:'EIO'}));
 const page=await readDecisionTablePage(f.client,'board',undefined,undefined,report);expect(page.total).toBe(100);expect(page.decisionRows).toHaveLength(50);expect(page.conversationCode).toBe('EIO');expect(JSON.stringify(page)).not.toContain('PRIVATE_CONTENT');expect(report).toHaveBeenCalledOnce();
});
it('rejects a cursor if the selected project or board revision changes',async()=>{
 const f=fixture(),first=await readDecisionTablePage(f.client,'board');
 await expect(readDecisionTablePage(f.client,'board',{system:'projects',id:'one'},first.nextCursor)).rejects.toMatchObject({code:'CURSOR_STALE'});
 f.records.mockResolvedValueOnce({revision:8,total:100,items:[]});await expect(readDecisionTablePage(f.client,'board',undefined,first.nextCursor)).rejects.toMatchObject({code:'CURSOR_STALE'});
});
it('prioritizes blocked decisions by default and keeps explicit sorts and archived history',async()=>{
 const rows=[
  {id:'old-action',number:2,title:'Alpha',kind:'decision',status:'confirmed',createdAt:1,updatedAt:2,progress:{state:'needs-action',reason:'input-required',lastActivityAt:2}},
  {id:'active',number:10,title:'Zulu',kind:'decision',status:'confirmed',createdAt:4,updatedAt:6,progress:{state:'running',lastActivityAt:6}},
  {id:'archived',kind:'decision',status:'confirmed',createdAt:3,updatedAt:8,archivedAt:8,progress:{state:'completed',lastActivityAt:8}},
 ];
 const client={records:async()=>({revision:1,total:3,items:rows}),recordConversations:async()=>[]} as unknown as KanbanClient;
 const ids=async(sort?:import('../src/decision-sort').DecisionSort)=>(await readDecisionTablePage(client,'b',undefined,undefined,undefined,undefined,sort)).decisionRows.map(row=>row.value.id);
 expect(await ids()).toEqual(['old-action','active']);
 expect(await ids('title-asc')).toEqual(['old-action','active']);
 expect(await ids('title-desc')).toEqual(['active','old-action']);
 expect(await ids('activity-desc')).toEqual(['active','old-action']);
 expect(await ids('activity-asc')).toEqual(['old-action','active']);
 expect(await ids('created-desc')).toEqual(['active','old-action']);
 expect(await ids('created-asc')).toEqual(['old-action','active']);
 expect(await ids('attention')).toEqual(['old-action','active']);
 expect((await readDecisionTablePage(client,'b',undefined,undefined,undefined,undefined,'activity-desc',false,true)).decisionRows.map(row=>row.value.id)).toEqual(['archived']);
});
it('invalidates pagination when sorting changes and keeps stable activity ties',async()=>{
 const f=fixture(),first=await readDecisionTablePage(f.client,'board');
 await expect(readDecisionTablePage(f.client,'board',undefined,first.nextCursor,undefined,undefined,'created-desc')).rejects.toMatchObject({code:'CURSOR_STALE'});
 expect((await readDecisionTablePage(f.client,'board')).decisionRows.map(row=>row.value.id)).toEqual(first.decisionRows.map(row=>row.value.id));
});
it('links a confirmed decision to report metadata without adding a duplicate row or rereading preloaded conversations',async()=>{
 const f=fixture(),conversations=[{id:'discussion',boardId:'b',recordId:'record-0',createdAt:1,state:'blocked',sessionId:'native',pendingReports:[{id:'error',type:'error'}]}] as any;
 const page=await readDecisionTablePage(f.client,'b',undefined,undefined,undefined,conversations);
 expect(f.recordConversations).not.toHaveBeenCalled();
 expect(page.decisionRows.find(row=>row.kind==='record'&&row.value.id==='record-0')).toMatchObject({conversation:{id:'discussion',state:'blocked'}});
 expect(page.decisionRows.filter(row=>row.kind==='conversation')).toHaveLength(0);
});
