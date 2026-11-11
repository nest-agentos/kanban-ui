import type {KanbanItem,KanbanItemOperations,KanbanWorkResource} from '@nestos/kanban/contracts';
import type {KanbanPresentation} from './ports';
import {escapeHTML} from './html';

export function groupDeliveryLayout(ui:KanbanPresentation,item:KanbanItem):string {
    if(item.planning?.execution!=='children')return '';
    return `<section class="kanban__delivery-section" data-group-operations><section data-item-operations></section></section><section class="kanban__delivery-section" data-group-result><h4>${escapeHTML(ui.text('taskResult'))}</h4><section data-children-progress></section><div class="kanban__group-records"><details${item.status==='completed'?'':' open'}><summary>${escapeHTML(ui.text('children'))}</summary><section data-children></section></details><details><summary>${escapeHTML(ui.text('coordinationSession'))}</summary><div data-execution-session></div></details></div></section>
        <section class="kanban__delivery-section" data-group-finalization><header><h4>${escapeHTML(ui.text('workspaceFinalization'))}</h4><div data-finalization-status></div></header><section data-work-resource-section></section></section>`;
}
export function finalizationStatus(ui:KanbanPresentation,view?:KanbanItemOperations,resources?:KanbanWorkResource[]):string {
    const ignored=resources?.filter(row=>row.resolution?.kind==='ignored').length??0;
    const blocked=resources?.filter(row=>row.state!=='cleaned'&&!row.resolution&&!row.canCleanup&&row.state!=='associated').length??0;
    const state=blocked?'blocked':resources?.length&&resources.every(row=>row.state==='cleaned'||row.resolution)?ignored?'completed-retained':'completed':view?.automatic?.state==='blocked'?'blocked':view?.automatic?.state==='completed'?'completed':resources===undefined?'checking':'pending';
    return `<span class="kanban__finalization-state" data-finalization-state="${state}">${escapeHTML(ui.text('finalizationState.'+state))}</span>${resources?`<span>${escapeHTML(ui.text('finalizationResources',{done:resources.filter(row=>row.state==='cleaned').length,total:resources.length}))}${ignored?' · '+escapeHTML(ui.text('finalizationIgnored',{count:ignored})):''}</span>`:''}`;
}
