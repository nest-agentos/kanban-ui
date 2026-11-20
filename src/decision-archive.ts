import {decisionDraftAction,decisionDraftResults,type DecisionDraftView} from './decision-drafts';
import {conversationDraftRemovalBlocker,type KanbanRecordConversation,recordArchiveBlocker,type KanbanRecordSummary,type KanbanRecordArchiveResult,type KanbanRecordArchiveRequest} from '@nestos/kanban/contracts';
import type {KanbanPresentation} from './ports';
import {escapeAttr,escapeHTML} from './html';
export type DecisionArchiveView={archived:boolean;available:boolean;drafts?:DecisionDraftView;selected:string[];results:Array<{title:string;outcome:'archived'|'failed'|'unknown';code?:string}>};
export function decisionArchiveScope(ui:KanbanPresentation,view?:DecisionArchiveView):string {
    if(!view)return '';
    const options=['active','archived'].map(value=>`<option value="${value}"${view.archived===(value==='archived')?' selected':''}>${escapeHTML(ui.text('decisionArchive.'+value))}</option>`).join('');
    return `<select data-decision-archive-view aria-label="${escapeAttr(ui.text('decisionArchive.view'))}">${options}</select>`;
}
export function decisionArchiveActions(ui:KanbanPresentation,view?:DecisionArchiveView):string {
    if(!view||view.archived)return '';
    const label=ui.text('decisionArchive.selected',{count:view.selected.length});
    const batch=view.available?`<button type="button" data-action="archive-selected-decisions" aria-label="${escapeAttr(label)}"${view.selected.length?'':' disabled'}>${escapeHTML(ui.text('archive'))}</button>`:'';
    return batch+decisionDraftAction(ui,view.drafts);
}
export function decisionArchiveResults(ui:KanbanPresentation,view?:DecisionArchiveView):string {
    const results=view?.results.map(result=>`<li>${escapeHTML(result.title)} · ${escapeHTML(ui.text('decisionArchive.result.'+result.outcome))}${result.code?' · '+escapeHTML(ui.text('errors.'+result.code)):''}</li>`).join('');
    return (results?`<ul data-decision-archive-results aria-live="polite">${results}</ul>`:'')+decisionDraftResults(ui,view?.drafts);
}
export function decisionArchiveCheckbox(ui:KanbanPresentation,record:KanbanRecordSummary,view?:DecisionArchiveView):string {
    if(!view?.available||view.archived||record.archivedAt!==undefined)return '';
    const code=recordArchiveBlocker(record),title=code?ui.text('errors.'+code):ui.text('decisionArchive.select',{title:record.title});
    return `<input type="checkbox" data-decision-select="${escapeAttr(record.id)}" aria-label="${escapeAttr(title)}" title="${escapeAttr(title)}"${code?' disabled':''}${view.selected.includes(record.id)?' checked':''}>`;
}
export class DecisionArchiveSelection {
    readonly items=new Map<string,KanbanRecordSummary>();
    operationId?:string;
    request?:KanbanRecordArchiveRequest;
    private titles=new Map<string,string>();
    results:DecisionArchiveView['results']=[];
    select(record:KanbanRecordSummary,selected:boolean):void {
        if(selected&&!recordArchiveBlocker(record))this.items.set(record.id,record);else this.items.delete(record.id);
        this.operationId=undefined;this.request=undefined;this.results=[];this.titles.clear();
    }
    clear():void {this.items.clear();this.operationId=undefined;this.request=undefined;this.results=[];this.titles.clear();}
    prepare(operationId:string):KanbanRecordArchiveRequest {
        if(!this.request){this.request={operationId,records:[...this.items.values()].map(record=>({recordId:record.id,expectedRevision:record.revision}))};this.titles=new Map([...this.items.values()].map(record=>[record.id,record.title]));}
        return this.request;
    }
    apply(result:KanbanRecordArchiveResult):void {
        this.results=result.items.map(row=>({title:this.titles.get(row.recordId)??this.items.get(row.recordId)?.title??'',outcome:row.outcome,code:row.code}));
        for(const row of result.items)if(row.outcome!=='unknown')this.items.delete(row.recordId);
    }
}

export function decisionArchiveHeader(ui:KanbanPresentation,records:KanbanRecordSummary[],view?:DecisionArchiveView,conversations:KanbanRecordConversation[]=[]):string {
    if(!view||!view.available&&!view.drafts?.available||view.archived)return '';
    const eligible=view.available?records.filter(record=>!recordArchiveBlocker(record)):[];
    const drafts=view.drafts?.available?conversations.filter(value=>!conversationDraftRemovalBlocker(value)):[];
    const checked=eligible.length+drafts.length>0&&eligible.every(record=>view.selected.includes(record.id))&&drafts.every(value=>view.drafts!.selected.includes(value.id));
    return `<input type="checkbox" data-decision-select-all aria-label="${escapeAttr(ui.text('decisionArchive.selectPage'))}"${eligible.length+drafts.length?'':' disabled'}${checked?' checked':''}>`;
}
