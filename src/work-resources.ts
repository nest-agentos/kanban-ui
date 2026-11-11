import {formatDateTime} from '@nestos/ui-common';
import type {KanbanWorkResource} from '@nestos/kanban/contracts';
import type {KanbanPresentation} from './ports';
import {escapeHTML, escapeAttr} from './html';

export function workResourcesView(ui: KanbanPresentation, resources: KanbanWorkResource[],itemId?:string,table=false): string {
    if (!resources.length) return `<p>${escapeHTML(ui.text('none'))}</p>`;
    if(table)return resourceTable(ui,resources,itemId);
    return resources.map(resource => `<article class="kanban__work-resource" data-work-resource="${escapeAttr(resource.id)}">
        <strong>${escapeHTML(resource.title)}</strong>${copy(ui, resource.title, ui.text('copyWorkResourceName'))} · ${resource.archivedAt!==undefined?escapeHTML(ui.text('archive'))+' · ':''}${escapeHTML(ui.text(resource.resolution?'workResourceIgnored':'workResourceState.' + resource.state))}
        <p><code>${escapeHTML(resource.location)}</code>${copy(ui, resource.location, ui.text('copyWorkResourcePath'))}</p>
        <dl>${resource.properties.map(row => `<dt>${escapeHTML(row.label)}</dt><dd>${escapeHTML(row.value)}${copy(ui, row.value, ui.text('copyValue') + ' · ' + row.label)}</dd>`).join('')}</dl>
        ${resource.resolution?`<p>${escapeHTML(resource.resolution.reason)} · ${escapeHTML(resource.resolution.actor.id??'')} · ${escapeHTML(formatDateTime(new Date(resource.resolution.at)))}</p>`:''}${resource.reasons.map(reason => `<p>${escapeHTML(reasonLabel(ui, reason))}</p>`).join('')}
        ${resourceActions(ui,resource,itemId)}${ignoreAction(ui,resource,itemId)}
        </article>`).join('');
}
function resourceTable(ui:KanbanPresentation,resources:KanbanWorkResource[],itemId?:string):string {
    return `<div class="kanban__resource-table-scroll"><table class="kanban__resource-table"><thead><tr>${['workResourceTitle','taskState','resourceBlockers','decisionTable.actions'].map(key=>`<th scope="col">${escapeHTML(ui.text(key))}</th>`).join('')}</tr></thead><tbody>${resources.map(resource=>`<tr data-work-resource="${escapeAttr(resource.id)}"><td><details><summary title="${escapeAttr(resource.id)}">${escapeHTML(resource.title)}</summary><code>${escapeHTML(resource.location)}</code>${copy(ui,resource.location,ui.text('copyWorkResourcePath'))}<dl>${resource.properties.map(row=>`<dt>${escapeHTML(row.label)}</dt><dd>${escapeHTML(row.value)}</dd>`).join('')}</dl>${resource.resolution?`<p>${escapeHTML(resource.resolution.reason)} · ${escapeHTML(resource.resolution.actor.id??'')} · ${escapeHTML(formatDateTime(new Date(resource.resolution.at)))}</p>`:''}</details></td><td>${escapeHTML(ui.text(resource.resolution?'workResourceIgnored':'workResourceState.'+resource.state))}</td><td>${resource.reasons.length&&!resource.resolution?`<ul>${resource.reasons.map(reason=>`<li>${escapeHTML(reasonLabel(ui,reason))}</li>`).join('')}</ul>`:'—'}</td><td>${resourceActions(ui,resource,itemId)}${ignoreAction(ui,resource,itemId)}</td></tr>`).join('')}</tbody></table></div>`;
}
function resourceActions(ui:KanbanPresentation,resource:KanbanWorkResource,itemId?:string):string {
    if(resource.state==='cleaned'||resource.resolution)return '—';
    const owner=resource.owner&&resource.owner.itemId!==itemId?`<button type="button" data-action="open-decision-task" data-progress-board="${escapeAttr(resource.owner.boardId)}" data-progress-item="${escapeAttr(resource.owner.itemId)}">${escapeHTML(ui.text('resourceOwnerTask'))}</button>`:'';
    if(owner&&resource.ownership!=='current')return owner;
    return `${owner}<button type="button" data-action="cleanup-work-resource" data-owner-item="${escapeAttr(resource.owner?.itemId??itemId??'')}" data-resource="${escapeAttr(resource.id)}" data-version="${escapeAttr(resource.version)}"${resource.canCleanup?'':' disabled'}>${escapeHTML(ui.text('cleanupWorkResource'))}</button>`;
}

function copy(ui: KanbanPresentation, value: string, label: string): string {
    return `<button type="button" class="kanban__copy-button" data-action="copy-resource" data-copy="${escapeAttr(value)}" title="${escapeAttr(label)}" aria-label="${escapeAttr(label)}">${ui.icons.copy ?? escapeHTML(ui.text('copyValue'))}</button>`;
}
function reasonLabel(ui: KanbanPresentation, reason: string): string {
    const key = 'workResourceReason.' + reason, label = ui.text(key); return label.includes(key) ? reason : label;
}

function ignoreAction(ui:KanbanPresentation,resource:KanbanWorkResource,itemId?:string):string {
    if(resource.state==='cleaned'||resource.resolution||resource.owner&&resource.owner.itemId!==itemId&&resource.ownership!=='current')return '';
    return `<button type="button" data-action="ignore-work-resource" data-owner-item="${escapeAttr(resource.owner?.itemId??itemId??'')}" data-resource="${escapeAttr(resource.id)}" data-version="${escapeAttr(resource.version)}">${escapeHTML(ui.text('ignoreWorkResource'))}</button>`;
}
