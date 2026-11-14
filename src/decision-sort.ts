import type {DecisionTableRow} from './decision-table-data';
import {decisionRowPriority,decisionRowState} from './decision-row-state';

export const decisionSorts=['activity-desc','activity-asc','created-desc','created-asc','progress-asc','progress-desc','project-asc','project-desc','attention'] as const;
export type DecisionSort=typeof decisionSorts[number];
const projectCollator=new Intl.Collator(undefined,{numeric:true,sensitivity:'base'});
const preferenceKey='kanban.decision-sort.v1';
export function decisionSort(value:unknown):DecisionSort {
    return decisionSorts.includes(value as DecisionSort)?value as DecisionSort:'activity-desc';
}
export function compareDecisionRows(left:DecisionTableRow,right:DecisionTableRow,sort:DecisionSort,projectLabel?:(row:DecisionTableRow)=>string):number {
    const activity=decisionRowState(right).lastActivityAt-decisionRowState(left).lastActivityAt;
    const created=right.value.createdAt-left.value.createdAt;
    const states=['draft','waiting','running','needs-action','checking','failed','cancelling','cancelled','completed','rejected','superseded'];
    const progress=states.indexOf(decisionRowState(left).state)-states.indexOf(decisionRowState(right).state);
    const projects=sort.startsWith('project-')?projectCollator.compare(projectLabel?.(left)??'',projectLabel?.(right)??''):0;
    const orders:Record<DecisionSort,number>={
        'activity-desc':activity,'activity-asc':-activity,'created-desc':created,'created-asc':-created,
        'progress-asc':progress,'progress-desc':-progress,'project-asc':projects,'project-desc':-projects,
        attention:sort==='attention'?decisionRowPriority(left)-decisionRowPriority(right)||activity:0,
    };
    return orders[sort]||left.value.id.localeCompare(right.value.id)||left.kind.localeCompare(right.kind);
}
/** Sorting remains available when browser preference storage is disabled. */
export function decisionSortPreference(editor:HTMLElement,report:(error:unknown)=>void,value?:DecisionSort):DecisionSort {
    try {
        const storage=editor.ownerDocument.defaultView?.localStorage;
        if(value!==undefined){storage?.setItem(preferenceKey,value);return value;}
        return decisionSort(storage?.getItem(preferenceKey));
    }catch(error){report(error);return value??'activity-desc';}
}
