import type {KanbanVerificationStatus} from '@nestos/kanban/contracts';
import {decisionFailure} from './decision-conversations';
import {escapeAttr,escapeHTML} from './html';
import type {KanbanPresentation} from './ports';

export function verificationStatus(ui:KanbanPresentation,rows:KanbanVerificationStatus[]):string {
    const results=rows.map(row=>{
        const state=row.code==='BATCH_VERIFICATION_RUNNER_UNAVAILABLE'?'not-run':row.state;
        const label=ui.text('batchVerification.state.'+state);
        const path='/board/'+encodeURIComponent(row.boardId)+'/@verification'+(row.batchId?'/'+encodeURIComponent(row.batchId):'');
        const reason=row.code?' · '+decisionFailure(ui,row.code):'';
        return `<small data-decision-verification="${escapeAttr(state)}"><a href="${escapeAttr(ui.referenceUrl?.(path)??'#')}" data-action="batch-verification-open" data-verification-path="${escapeAttr(path)}" title="${escapeAttr(ui.text('batchVerification.title'))}">${escapeHTML(label)}</a>${escapeHTML(reason)}</small>`;
    });
    return `<small data-source-delivered>${escapeHTML(ui.text('decisionTable.sourceDelivered'))}</small>`+results.join('');
}
