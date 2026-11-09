import type {KanbanClient,KanbanExternalReference,KanbanRecordConversation,KanbanRecordPage,KanbanRecordSummary} from '@nestos/kanban/contracts';
import {sameResource} from './decision-navigation';

export type DecisionTableRow={kind:'record';value:KanbanRecordSummary;conversation?:KanbanRecordConversation}|{kind:'conversation';value:KanbanRecordConversation};
export interface DecisionTablePage extends KanbanRecordPage {decisionRows:DecisionTableRow[];conversationCode?:string;conversationSignature?:string}

/** Decision metadata is bounded by the domain's 200-record limit; dialogue history is never loaded. */
export async function readDecisionTablePage(service:KanbanClient,boardId:string,resource?:KanbanExternalReference,cursor?:string,onConversationError?:(error:unknown)=>void,loadedConversations?:KanbanRecordConversation[]):Promise<DecisionTablePage> {
    const [records,conversations]=await Promise.allSettled([service.records(boardId,{kind:'decision',includeArchived:true,limit:200,...(resource?{resource}:{})}),loadedConversations?Promise.resolve(loadedConversations):service.recordConversations?.(boardId)??Promise.resolve([])]);
    if(records.status==='rejected')throw records.reason;
    if(records.value.nextCursor)throw Object.assign(Error('Decision metadata page incomplete'),{code:'DECISION_RECORD_PAGE_INCOMPLETE'});
    const drafts=conversations.status==='fulfilled'?conversations.value.filter(row=>(row.sessionId||row.resourceId)&&!row.recordId&&(!resource||row.resources?.some(ref=>sameResource(ref,resource)))):[];
    let conversationCode:string|undefined;
    if(conversations.status==='rejected'){
        onConversationError?.(conversations.reason);const code=(conversations.reason as {code?:string})?.code;
        conversationCode=code&&/^[A-Z][A-Z0-9_]{0,79}$/.test(code)?code:'DECISION_CONVERSATIONS_READ_FAILED';
    }
    const rows:DecisionTableRow[]=[...records.value.items.map(value=>({kind:'record' as const,value,conversation:conversations.status==='fulfilled'?conversations.value.find(row=>row.recordId===value.id&&row.purpose==='coordination')??conversations.value.find(row=>row.recordId===value.id):undefined})),...drafts.map(value=>({kind:'conversation' as const,value}))];
    rows.sort((a,b)=>b.value.createdAt-a.value.createdAt||a.value.id.localeCompare(b.value.id)||a.kind.localeCompare(b.kind));
    const scope={boardId,resource:resource??null,revision:records.value.revision,total:rows.length};
    let offset=0;
    if(cursor){
        let saved;try{saved=JSON.parse(cursor);}catch{throw Object.assign(Error('Invalid cursor'),{code:'CURSOR_STALE'});}
        if(!saved||JSON.stringify(saved.scope)!==JSON.stringify(scope)||!Number.isSafeInteger(saved.offset)||saved.offset<0)throw Object.assign(Error('Changed decision page'),{code:'CURSOR_STALE'});
        offset=saved.offset;
    }
    const decisionRows=rows.slice(offset,offset+50),items=decisionRows.flatMap(row=>row.kind==='record'?[row.value]:[]);
    return {revision:records.value.revision,total:rows.length,items,decisionRows,conversationCode,...(conversations.status==='fulfilled'?{conversationSignature:JSON.stringify(conversations.value)}:{}),...(offset+50<rows.length?{nextCursor:JSON.stringify({scope,offset:offset+50})}:{})};
}
