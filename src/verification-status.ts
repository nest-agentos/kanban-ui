import type {KanbanVerificationStatus} from '@nestos/kanban/contracts';
import {decisionFailure} from './decision-conversations';
import {escapeAttr,escapeHTML} from './html';
import type {KanbanPresentation} from './ports';

export function verificationStatus(ui:KanbanPresentation,rows:KanbanVerificationStatus[]):string {
    const results=rows.map(row=>{
        const state=row.state==='waived'?'waived':row.code==='BATCH_VERIFICATION_RUNNER_UNAVAILABLE'?'not-run':row.state;
        const label=ui.text('batchVerification.state.'+state);
        const reason=row.waiver?' · '+row.waiver.reason:row.code?' · '+decisionFailure(ui,row.code):'';
        return `<small data-decision-verification="${escapeAttr(state)}">${verificationLink(ui,row.boardId,row.batchId,label)}${escapeHTML(reason)}</small>`;
    });
    return `<small data-source-delivered>${escapeHTML(ui.text('decisionTable.sourceDelivered'))}</small>`+results.join('');
}

export function verificationPath(boardId:string,batchId?:string):string {
    return '/board/'+encodeURIComponent(boardId)+'/@verification'+(batchId?'/'+encodeURIComponent(batchId):'');
}

export function verificationLink(ui:KanbanPresentation,boardId:string,batchId?:string,label=ui.text('batchVerification.title')):string {
    const path=verificationPath(boardId,batchId);
    return `<a href="${escapeAttr(ui.referenceUrl?.(path)??'#')}" data-action="batch-verification-open" data-verification-path="${escapeAttr(path)}">${escapeHTML(label)}</a>`;
}
