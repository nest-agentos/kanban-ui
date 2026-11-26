import {kanbanVerificationOptions,type KanbanClient,type KanbanRecordDelivery,type KanbanRequest} from '@nestos/kanban/contracts';
import type {KanbanPresentation} from './ports';
import {escapeHTML,escapeAttr} from './html';
import {randomUUID} from './random';
export class DecisionDeliveryEditor {
    private request?:KanbanRequest;
    constructor(private readonly service:KanbanClient,private readonly ui:KanbanPresentation,private readonly dirty:(value:boolean)=>void,
        private readonly changed:()=>Promise<void>,private readonly failure:(error:unknown,id:string,started:number)=>void){}
    async open(element:HTMLElement,boardId:string,itemId:string,binding?:KanbanRecordDelivery):Promise<void>{
        if(this.request)throw Object.assign(Error('Pending write'),{code:'WRITE_OUTCOME_UNKNOWN'});
        const value=binding??await this.service.recordDelivery?.(boardId,itemId);
        if(!value)throw Object.assign(Error('Decision delivery unavailable'),{code:'DECISION_DELIVERY_UNAVAILABLE'});
        if(!element.isConnected)return;
        const choices=['build-cleanup','release','quick','full','build','source'].map(mode=>`<option value="${mode}"${value.mode===mode?' selected':''}>${escapeHTML(this.ui.text('verificationMode.'+mode))}</option>`).join('');
        element.innerHTML=`<form data-delivery-options-form data-editable="${value.editable}"><label title="${escapeAttr(this.ui.text('deliveryOptionsEffect'))}">${escapeHTML(this.ui.text('verificationMode'))}<select name="verificationMode"${value.editable?'':' disabled'}>${choices}</select></label><div class="kanban__actions"><button type="submit"${value.editable?'':' disabled'}>${escapeHTML(this.ui.text('save'))}</button><button type="button" data-delivery-close>${escapeHTML(this.ui.text('cancel'))}</button></div><p role="alert" hidden></p></form>`;
        const form=element.querySelector('form')!;form.onchange=()=>this.dirty(true);
        form.querySelector<HTMLButtonElement>('[data-delivery-close]')!.onclick=()=>{element.replaceChildren();this.request=undefined;this.dirty(false);};
        form.onsubmit=event=>{event.preventDefault();event.stopPropagation();void this.save(form,value);};
    }
    private async save(form:HTMLFormElement,value:KanbanRecordDelivery):Promise<void>{
        const mode=String(new FormData(form).get('verificationMode'));
        const started=Date.now();let operationId=this.request?.operationId??randomUUID();this.busy(form,true);
        try {
            if(!this.request){const board=await this.service.read(value.boardId);this.request={operationId,expectedRevision:board.revision,command:{type:'configure-record-delivery',recordId:value.recordId,expectedRecordRevision:value.revision,...kanbanVerificationOptions(mode)} as KanbanRequest['command']};}
            operationId=this.request.operationId;await this.service.execute(value.boardId,this.request);this.request=undefined;this.dirty(false);await this.changed();
        }catch(error){const code=(error as {code?:string;outcome?:string})?.code??'DECISION_DELIVERY_FAILED';this.failure(error,operationId,started);
            const notice=form.querySelector<HTMLElement>('[role=alert]');if(notice){notice.textContent=this.ui.text('errors.'+code);notice.hidden=false;}
            if((error as {outcome?:string})?.outcome!=='unknown')this.request=undefined;
        }finally{this.busy(form,false);}
    }
    private busy(form:HTMLFormElement,busy:boolean):void{
        form.setAttribute('aria-busy',String(busy));for(const input of form.querySelectorAll<HTMLSelectElement|HTMLButtonElement>('select,button'))input.disabled=busy||form.dataset.editable!=='true'||!!this.request&&(input.tagName==='SELECT'||input.hasAttribute('data-delivery-close'));
    }
}
