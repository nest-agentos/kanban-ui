import {conversationDraftRemovalBlocker,conversationAttentionFingerprint,type KanbanRecordConversation,type KanbanRecordConversationControl,type KanbanClient} from '@nestos/kanban/contracts';
import type {KanbanPresentation} from './ports';
import {escapeAttr,escapeHTML} from './html';
import {randomUUID} from './random';
export interface DecisionDraftView {available:boolean;selected:string[];results:Array<{title:string;outcome:'removed'|'failed'|'unknown';code?:string}>}
export function decisionDraftAction(ui:KanbanPresentation,view?:DecisionDraftView):string {
    if(!view?.available)return '';
    const label=ui.text('decisionDraft.removeSelected',{count:view.selected.length});
    return `<button type="button" data-action="remove-selected-decision-drafts" aria-label="${escapeAttr(label)}"${view.selected.length?'':' disabled'}>${escapeHTML(ui.text('decisionDeleteAction'))}</button>`;
}
export function decisionDraftResults(ui:KanbanPresentation,view?:DecisionDraftView):string {
    const results=view?.results.map(row=>`<li>${escapeHTML(row.title||ui.text('decisionDiscussion'))} · ${escapeHTML(ui.text('decisionDraft.result.'+row.outcome))}${row.code?' · '+escapeHTML(ui.text('errors.'+row.code)):''}</li>`).join('');
    return results?`<ul data-decision-draft-results aria-live="polite">${results}</ul>`:'';
}
export function decisionDraftCheckbox(ui:KanbanPresentation,value:KanbanRecordConversation,view?:DecisionDraftView):string {
    if(!view?.available)return '';
    const code=conversationDraftRemovalBlocker(value),title=code?ui.text('errors.'+code):ui.text('decisionDraft.select',{title:value.title??ui.text('decisionDiscussion')});
    return `<input type="checkbox" data-decision-draft-select="${escapeAttr(value.id)}" aria-label="${escapeAttr(title)}" title="${escapeAttr(title)}"${code?' disabled':''}${view.selected.includes(value.id)?' checked':''}>`;
}
export class DecisionDraftSelection {
    readonly items=new Map<string,KanbanRecordConversation>();
    private readonly requests=new Map<string,KanbanRecordConversationControl>();
    results:DecisionDraftView['results']=[];
    select(value:KanbanRecordConversation,selected:boolean):void {
        if(selected&&!conversationDraftRemovalBlocker(value))this.items.set(value.id,value);else this.items.delete(value.id);
        this.results=[];
    }
    clear():void {this.items.clear();this.requests.clear();this.results=[];}
    async remove(service:KanbanClient,board:string,failed:(error:unknown,id:string,started:number)=>void):Promise<void> {
        this.results=[];
        const requests=[...this.items.values()].map(value=>{
            const fingerprint=conversationAttentionFingerprint(value),key=JSON.stringify([value.id,fingerprint]);
            if(!this.requests.has(key))this.requests.set(key,{conversationId:value.id,operationId:randomUUID(),action:'remove-draft',fingerprint,confirmed:true});
            return this.requests.get(key)!;
        });
        const started=Date.now();
        try {
            const result=await service.removeRecordConversations!(board,{requests});
            if(!Array.isArray(result.items)||result.items.length!==requests.length||new Set(result.items.map(row=>row.conversationId)).size!==requests.length||result.items.some(row=>!['removed','failed','unknown'].includes(row.outcome)||!requests.some(request=>request.conversationId===row.conversationId)))
                throw Object.assign(Error('Invalid draft removal receipt'),{code:'CONVERSATION_REMOVAL_REPLY_INVALID',outcome:'unknown'});
            for(const row of result.items){
                this.results.push({title:this.items.get(row.conversationId)?.title??'',outcome:row.outcome,code:row.code});
                if(row.outcome==='removed')this.items.delete(row.conversationId);
                else failed(Object.assign(Error('Draft removal failed'),{code:row.code}),requests.find(value=>value.conversationId===row.conversationId)?.operationId??'',started);
            }
        }catch(error){
            for(const request of requests){const detail=error as {code?:string;outcome?:string};const code=detail.code&&/^[A-Z][A-Z0-9_]{0,79}$/.test(detail.code)?detail.code:'CONVERSATION_CONTROL_FAILED';
                this.results.push({title:this.items.get(request.conversationId)?.title??'',outcome:detail.outcome==='unknown'?'unknown':'failed',code});failed(error,request.operationId,started);}
        }
    }
}
