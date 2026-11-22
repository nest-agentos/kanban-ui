import type {KanbanClient,KanbanExternalReference,KanbanRecordConversation,KanbanRecordPage,KanbanRecordSummary} from '@nestos/kanban/contracts';
import {decisionRowState,decisionRecordsQuery,decisionRows as composeRows,decisionPageFilter,type KanbanDecisionFilters} from '@nestos/kanban/contracts';
import {DEFAULT_DECISION_SORT,compareDecisionRows,type DecisionSort} from './decision-sort';

export type DecisionTableRow={kind:'record';value:KanbanRecordSummary;conversation?:KanbanRecordConversation;conversations?:KanbanRecordConversation[]}|{kind:'conversation';value:KanbanRecordConversation};
export interface DecisionTablePage extends KanbanRecordPage {decisionRows:DecisionTableRow[];conversationCode?:string;conversationSignature?:string;attentionTotal?:number;dismissAvailable?:boolean;dismissConversationAvailable?:boolean;archiveView?:import('./decision-archive').DecisionArchiveView}

/** Preserve the same primary project order for rendering and sorting. */
export function decisionProjectReferences(row:DecisionTableRow):KanbanExternalReference[] {
    const references=(row.kind==='record'?row.value.externalRefs:row.value.resources)??[];
    const primary=row.kind==='conversation'?row.value.primaryResource:undefined;
    return primary?[...references].sort((left,right)=>Number(right.system===primary.system&&right.id===primary.id)-Number(left.system===primary.system&&left.id===primary.id)):references;
}

/** Decision metadata is bounded by the domain's 200-record limit; dialogue history is never loaded. */
export async function readDecisionTablePage(service:KanbanClient,boardId:string,resource?:KanbanExternalReference,cursor?:string,onConversationError?:(error:unknown)=>void,loadedConversations?:KanbanRecordConversation[],sort:DecisionSort=DEFAULT_DECISION_SORT,attentionOnly=false,archived=false,projectLabel?:(row:DecisionTableRow)=>string,filters:KanbanDecisionFilters={}):Promise<DecisionTablePage> {
    const query={resource,attentionOnly,archived,...filters};
    const [records,conversations]=await Promise.allSettled([service.records(boardId,decisionRecordsQuery(query)),loadedConversations?Promise.resolve(loadedConversations):service.recordConversations?.(boardId)??Promise.resolve([])]);
    if(records.status==='rejected')throw records.reason;
    if(records.value.nextCursor)throw Object.assign(Error('Decision metadata page incomplete'),{code:'DECISION_RECORD_PAGE_INCOMPLETE'});
    let conversationCode:string|undefined;
    if(conversations.status==='rejected'){
        onConversationError?.(conversations.reason);const code=(conversations.reason as {code?:string})?.code;
        conversationCode=code&&/^[A-Z][A-Z0-9_]{0,79}$/.test(code)?code:'DECISION_CONVERSATIONS_READ_FAILED';
    }
    const rows=composeRows(records.value.items,conversations.status==='fulfilled'?conversations.value:[],query);
    rows.sort((a,b)=>compareDecisionRows(a,b,sort,projectLabel));
    const {attentionTotal,visible}=decisionPageFilter(rows,query);
    const scope={boardId,resource:resource??null,filters,sort,attentionOnly,archived,revision:records.value.revision,total:rows.length,order:rows.map(row=>[row.kind,row.value.id,decisionRowState(row).state,row.value.createdAt,decisionRowState(row).lastActivityAt,row.kind==='record'?row.value.archivedAt:null])};
    let offset=0;
    if(cursor){
        let saved;try{saved=JSON.parse(cursor);}catch{throw Object.assign(Error('Invalid cursor'),{code:'CURSOR_STALE'});}
        if(!saved||JSON.stringify(saved.scope)!==JSON.stringify(scope)||!Number.isSafeInteger(saved.offset)||saved.offset<0)throw Object.assign(Error('Changed decision page'),{code:'CURSOR_STALE'});
        offset=saved.offset;
    }
    const decisionRows=visible.slice(offset,offset+50),items=decisionRows.flatMap(row=>row.kind==='record'?[row.value]:[]);
    return {revision:records.value.revision,total:visible.length,items,decisionRows,attentionTotal,conversationCode,dismissAvailable:!!service.controlRecord,dismissConversationAvailable:!!service.controlRecordConversation,...(conversations.status==='fulfilled'?{conversationSignature:JSON.stringify(conversations.value)}:{}),...(offset+50<visible.length?{nextCursor:JSON.stringify({scope,offset:offset+50})}:{})};
}
