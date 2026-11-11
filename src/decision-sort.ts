import type {DecisionTableRow} from './decision-table-data';
import {decisionRowPriority,decisionRowState} from './decision-row-state';

export const decisionSorts=['activity-desc','activity-asc','created-desc','created-asc','attention'] as const;
export type DecisionSort=typeof decisionSorts[number];
const preferenceKey='kanban.decision-sort.v1';
export function decisionSort(value:unknown):DecisionSort {
    return decisionSorts.includes(value as DecisionSort)?value as DecisionSort:'activity-desc';
}
export function compareDecisionRows(left:DecisionTableRow,right:DecisionTableRow,sort:DecisionSort):number {
    const activity=decisionRowState(right).lastActivityAt-decisionRowState(left).lastActivityAt;
    const created=right.value.createdAt-left.value.createdAt;
    const order=sort==='attention'?decisionRowPriority(left)-decisionRowPriority(right)||activity
        :sort==='activity-asc'?-activity:sort==='created-desc'?created:sort==='created-asc'?-created:activity;
    return order||left.value.id.localeCompare(right.value.id)||left.kind.localeCompare(right.kind);
}
/** Sorting remains available when browser preference storage is disabled. */
export function decisionSortPreference(editor:HTMLElement,report:(error:unknown)=>void,value?:DecisionSort):DecisionSort {
    try {
        const storage=editor.ownerDocument.defaultView?.localStorage;
        if(value!==undefined){storage?.setItem(preferenceKey,value);return value;}
        return decisionSort(storage?.getItem(preferenceKey));
    }catch(error){report(error);return value??'activity-desc';}
}
