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
 expect(ids).toHaveLength(120);expect(new Set(ids).size).toBe(120);expect(ids.indexOf('draft-0')).toBeLessThan(ids.indexOf('record-20'));expect(f.records).toHaveBeenCalledTimes(3);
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
it('links a confirmed decision to report metadata without adding a duplicate row or rereading preloaded conversations',async()=>{
 const f=fixture(),conversations=[{id:'discussion',boardId:'b',recordId:'record-0',createdAt:1,state:'blocked',sessionId:'native',pendingReports:[{id:'error',type:'error'}]}] as any;
 const page=await readDecisionTablePage(f.client,'b',undefined,undefined,undefined,conversations);
 expect(f.recordConversations).not.toHaveBeenCalled();
 expect(page.decisionRows.find(row=>row.kind==='record'&&row.value.id==='record-0')).toMatchObject({conversation:{id:'discussion',state:'blocked'}});
 expect(page.decisionRows.filter(row=>row.kind==='conversation')).toHaveLength(0);
});
