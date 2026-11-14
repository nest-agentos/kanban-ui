import {DECISION_SORT_PREFERENCE_KEY,decisionSort,type DecisionSort} from '@nestos/kanban/contracts';
export {DEFAULT_DECISION_SORT,decisionSorts,decisionSort,compareDecisionRows,type DecisionSort} from '@nestos/kanban/contracts';
const preferenceKey=DECISION_SORT_PREFERENCE_KEY;
/** Sorting remains available when browser preference storage is disabled. */
export function decisionSortPreference(editor:HTMLElement,report:(error:unknown)=>void,value?:DecisionSort):DecisionSort {
    try {
        const storage=editor.ownerDocument.defaultView?.localStorage;
        if(value!==undefined){storage?.setItem(preferenceKey,value);return value;}
        return decisionSort(storage?.getItem(preferenceKey));
    }catch(error){report(error);return value??decisionSort(undefined);}
}
