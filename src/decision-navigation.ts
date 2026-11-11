import type {KanbanExternalReference,KanbanRecordResource} from '@nestos/kanban/contracts';
import type {KanbanPresentation} from './ports';
import {escapeAttr,escapeHTML} from './html';

/** Project shortcuts and list filters point to the same canonical decision resources. */
export function decisionListPath(boardId:string,resource?:KanbanExternalReference):string {
    const suffix=resource?'/'+[resource.system,resource.id].map(encodeURIComponent).join('/'):'';
    return boardId?`/board/${encodeURIComponent(boardId)}/@decision${suffix}`:resource?'/@resource'+suffix:'/';
}
export function decisionResourceFilter(ui:KanbanPresentation,resources:KanbanRecordResource[]|undefined,selected?:KanbanExternalReference):string {
    const rows=[...resources??[]];
    if(selected&&!rows.some(row=>sameResource(row.reference,selected)))rows.push({reference:selected,label:ui.text(resources===undefined?'projectNamesUnavailable':'projectReferenceUnavailable')});
    return `<div class="kanban__project-filter"><label>${escapeHTML(ui.text('decisionProjectFilter'))}<select data-record-resource ${resources===undefined?'disabled':''}>
        <option value="">${escapeHTML(ui.text('allProjects'))}</option>${rows.map(row=>`<option title="${escapeAttr(row.reference.id)}" value="${escapeAttr(JSON.stringify(row.reference))}" ${sameResource(row.reference,selected)?'selected':''}>${escapeHTML(row.label)}</option>`).join('')}</select></label>${resources===undefined?`<button type="button" data-action="refresh">${escapeHTML(ui.text('retry'))}</button>`:''}</div>`;
}
export function sameResource(left:KanbanExternalReference,right?:KanbanExternalReference):boolean {return left.system===right?.system&&left.id===right.id;}
