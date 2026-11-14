import type {KanbanItem,KanbanItemOperations,KanbanWorkResource} from '@nestos/kanban/contracts';
import type {KanbanPresentation} from './ports';
import {escapeHTML} from './html';

export function groupDeliveryLayout(ui:KanbanPresentation,item:KanbanItem):string {
    if(item.planning?.execution!=='children')return '';
    return `<details class="kanban__delivery-section" data-group-finalization${['completed','cancelled'].includes(item.status)?' open':''}><summary><strong>${escapeHTML(ui.text('workspaceFinalization'))}</strong><span data-finalization-status></span></summary><section data-work-resource-section></section></details>`;
}
export function finalizationStatus(ui:KanbanPresentation,view?:KanbanItemOperations,resources?:KanbanWorkResource[]):string {
    const ignored=resources?.filter(row=>row.resolution?.kind==='ignored').length??0;
    const blocked=resources?.filter(row=>row.state!=='cleaned'&&!row.resolution&&!row.canCleanup&&row.state!=='associated').length??0;
    const state=blocked?'blocked':resources?.length&&resources.every(row=>row.state==='cleaned'||row.resolution)?ignored?'completed-retained':'completed':view?.automatic?.state==='blocked'?'blocked':view?.automatic?.state==='completed'?'completed':resources===undefined?'checking':'pending';
    return `<span class="kanban__finalization-state" data-finalization-state="${state}">${escapeHTML(ui.text('finalizationState.'+state))}</span>${resources?`<span>${escapeHTML(ui.text('finalizationResources',{done:resources.filter(row=>row.state==='cleaned').length,total:resources.length}))}${ignored?' · '+escapeHTML(ui.text('finalizationIgnored',{count:ignored})):''}</span>`:''}`;
}
