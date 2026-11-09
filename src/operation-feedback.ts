import type {KanbanPresentation} from './ports';
/** Submission feedback is local UI state, never evidence of remote admission. */
export function operationFeedback(form:HTMLFormElement,ui:KanbanPresentation,label:string) {
    const container=form.closest('[data-item-operations]')??form;
    const buttons=[...container.querySelectorAll<HTMLButtonElement>('button')].map(button=>({button,disabled:button.disabled}));
    form.querySelector('[data-operation-submit-status]')?.remove();
    const status=document.createElement('p');status.className='kanban__operation-progress';status.dataset.operationSubmitStatus='';
    status.setAttribute('role','status');status.setAttribute('aria-live','polite');
    status.textContent=label+' · '+ui.text('operationSubmitting');form.append(status);form.setAttribute('aria-busy','true');
    for(const {button} of buttons)button.disabled=true;
    return {
        fail(message:string,notStarted=false){status.setAttribute('role','alert');status.textContent=ui.text(notStarted?'operationNotStarted':'operationSubmitFailed')+' · '+message;},
        finish(){form.removeAttribute('aria-busy');for(const {button,disabled} of buttons)button.disabled=disabled;},
    };
}
