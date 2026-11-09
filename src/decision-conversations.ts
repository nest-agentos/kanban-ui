import type {KanbanPresentation} from './ports';

export function decisionFailure(ui:KanbanPresentation,code:string):string {
    const label=ui.text('errors.'+code);
    return label==='errors.'+code||label==='kanban.errors.'+code?code:label+' ('+code+')';
}
