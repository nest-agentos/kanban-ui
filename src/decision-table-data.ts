import type {KanbanClient,KanbanExternalReference,KanbanRecordConversation,KanbanRecordPage,KanbanRecordSummary} from '@nestos/kanban/contracts';
import {decisionRowState,decisionRowPriority} from './decision-row-state';
import {sameResource} from './decision-navigation';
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
export async function readDecisionTablePage(service:KanbanClient,boardId:string,resource?:KanbanExternalReference,cursor?:string,onConversationError?:(error:unknown)=>void,loadedConversations?:KanbanRecordConversation[],sort:DecisionSort=DEFAULT_DECISION_SORT,attentionOnly=false,archived=false,projectLabel?:(row:DecisionTableRow)=>string):Promise<DecisionTablePage> {
    const [records,conversations]=await Promise.allSettled([service.records(boardId,{kind:'decision',includeArchived:archived,limit:200,...(resource?{resource}:{})}),loadedConversations?Promise.resolve(loadedConversations):service.recordConversations?.(boardId)??Promise.resolve([])]);
    if(records.status==='rejected')throw records.reason;
    if(records.value.nextCursor)throw Object.assign(Error('Decision metadata page incomplete'),{code:'DECISION_RECORD_PAGE_INCOMPLETE'});
    const drafts=!archived&&conversations.status==='fulfilled'?conversations.value.filter(row=>(row.sessionId||row.resourceId)&&!row.recordId&&(!resource||row.resources?.some(ref=>sameResource(ref,resource)))):[];
    let conversationCode:string|undefined;
    if(conversations.status==='rejected'){
        onConversationError?.(conversations.reason);const code=(conversations.reason as {code?:string})?.code;
        conversationCode=code&&/^[A-Z][A-Z0-9_]{0,79}$/.test(code)?code:'DECISION_CONVERSATIONS_READ_FAILED';
    }
    const rows:DecisionTableRow[]=[...records.value.items.filter(value=>archived?value.archivedAt!==undefined:value.archivedAt===undefined).map(value=>({kind:'record' as const,value,conversations:conversations.status==='fulfilled'?conversations.value.filter(row=>row.recordId===value.id):[],conversation:conversations.status==='fulfilled'?conversations.value.find(row=>row.recordId===value.id&&row.purpose==='coordination')??conversations.value.find(row=>row.recordId===value.id):undefined})),...drafts.map(value=>({kind:'conversation' as const,value}))];
    rows.sort((a,b)=>compareDecisionRows(a,b,sort,projectLabel));
    const attentionTotal=rows.filter(row=>decisionRowPriority(row)===0).length,visible=attentionOnly?rows.filter(row=>decisionRowPriority(row)===0):rows;
    const scope={boardId,resource:resource??null,sort,attentionOnly,archived,revision:records.value.revision,total:rows.length,order:rows.map(row=>[row.kind,row.value.id,decisionRowState(row).state,row.value.createdAt,decisionRowState(row).lastActivityAt,row.kind==='record'?row.value.archivedAt:null])};
    let offset=0;
    if(cursor){
        let saved;try{saved=JSON.parse(cursor);}catch{throw Object.assign(Error('Invalid cursor'),{code:'CURSOR_STALE'});}
        if(!saved||JSON.stringify(saved.scope)!==JSON.stringify(scope)||!Number.isSafeInteger(saved.offset)||saved.offset<0)throw Object.assign(Error('Changed decision page'),{code:'CURSOR_STALE'});
        offset=saved.offset;
    }
    const decisionRows=visible.slice(offset,offset+50),items=decisionRows.flatMap(row=>row.kind==='record'?[row.value]:[]);
    return {revision:records.value.revision,total:visible.length,items,decisionRows,attentionTotal,conversationCode,dismissAvailable:!!service.controlRecord,dismissConversationAvailable:!!service.controlRecordConversation,...(conversations.status==='fulfilled'?{conversationSignature:JSON.stringify(conversations.value)}:{}),...(offset+50<visible.length?{nextCursor:JSON.stringify({scope,offset:offset+50})}:{})};
}
