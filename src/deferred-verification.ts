import type {KanbanDeferredVerification} from '@nestos/kanban/contracts';
import {escapeAttr, escapeHTML} from './html';
import {panelHeader} from './panel-header';
import type {KanbanPresentation} from './ports';

export function verificationQueue(ui: KanbanPresentation, entries: readonly KanbanDeferredVerification[], canStart: boolean, itemId?: string): string {
    const label = (key: string) => escapeHTML(ui.text(key));
    const pending = entries.filter(row => row.result?.outcome !== 'passed');
    return `${panelHeader(ui, ui.text('verificationQueue'))}
        <form data-form="defer-verification">
            ${itemId ? `<input type="hidden" name="itemId" value="${escapeAttr(itemId)}">` : ''}
            <label>${label('verificationTitle')}<input name="title" required maxlength="160"></label>
            <label>${label('verificationInstructions')}<textarea name="instructions" required maxlength="4000"></textarea></label>
            <button>${label('verificationAdd')}</button>
        </form>
        ${!pending.length ? `<p>${label('verificationEmpty')}</p>` : ''}
        ${canStart && pending.length ? `<button type="button" data-action="verification-start">${label('verificationStart')}</button>` : ''}
        ${entries.map(row => verificationEntry(ui, row)).join('')}`;
}

function verificationEntry(ui: KanbanPresentation, row: KanbanDeferredVerification): string {
    const state = row.result?.outcome ?? 'pending';
    return `<section class="kanban__detail-section"><h4>${escapeHTML(row.title)}</h4>
        <p>${escapeHTML(ui.text('verificationState.' + state))}</p><p>${escapeHTML(row.instructions)}</p>
        ${row.itemId ? `<button type="button" data-item="${escapeAttr(row.itemId)}">${escapeHTML(ui.text('verificationSource'))}</button>` : ''}
        ${row.result ? `<p>${escapeHTML(row.result.evidence)}</p>` : ''}
        ${state === 'passed' ? '' : `<form data-form="verification-result">
            <input type="hidden" name="verificationId" value="${escapeAttr(row.id)}">
            <label>${escapeHTML(ui.text('verificationEvidence'))}<textarea name="evidence" required maxlength="4000"></textarea></label>
            <button name="outcome" value="passed">${escapeHTML(ui.text('verificationState.passed'))}</button>
            <button name="outcome" value="failed">${escapeHTML(ui.text('verificationState.failed'))}</button>
        </form>`}</section>`;
}
