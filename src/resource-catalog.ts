import type {KanbanExternalReference,KanbanRecordResource} from '@nestos/kanban/contracts';
import type {KanbanPresentation} from './ports';
import {randomUUID} from './random';

/** One workbench owns the authorized catalog and the presentation used by every renderer. */
export class ResourceCatalog {
    resources?:KanbanRecordResource[];
    error?:unknown;
    readonly presentation:KanbanPresentation;
    private pending?:Promise<KanbanRecordResource[]|undefined>;
    private generation=0;
    constructor(private readonly load:()=>Promise<KanbanRecordResource[]>,private readonly base:KanbanPresentation) {
        this.presentation={...base,resourceLabel:(reference,resources)=>this.label(reference,resources??this.resources)};
    }
    invalidate():void {this.generation++;this.resources=undefined;this.error=undefined;this.pending=undefined;}
    accept(resources:KanbanRecordResource[]|undefined,code?:string):void {
        this.generation++;this.pending=undefined;this.resources=resources;
        this.error=code?Object.assign(new Error('Resource catalog unavailable'),{code}):undefined;
    }
    read():Promise<KanbanRecordResource[]|undefined> {
        if(this.resources)return Promise.resolve(this.resources);
        if(this.pending)return this.pending;
        const request=this.readOnce(this.generation);this.pending=request;
        void request.finally(()=>{if(this.pending===request)this.pending=undefined;});return request;
    }
    private label(reference:KanbanExternalReference,resources?:readonly KanbanRecordResource[]):string|undefined {
        if(this.base.resourceLabel)return this.base.resourceLabel(reference,resources);
        return resources?.find(row=>row.reference.system===reference.system&&row.reference.id===reference.id)?.label;
    }
    private async readOnce(generation:number):Promise<KanbanRecordResource[]|undefined> {
        const started=Date.now(),operationId=randomUUID();
        try {
            const resources=await this.load();if(generation!==this.generation)return;
            this.resources=resources;this.error=undefined;
            this.report({operationId,stage:'ui.resource-catalog',result:'success',count:resources.length,durationMs:Date.now()-started});return resources;
        }catch(error){
            if(generation!==this.generation)return;this.error=error;
            const raw=(error as {code?:unknown})?.code;
            this.report({operationId,stage:'ui.resource-catalog',result:'failure',code:typeof raw==='string'&&/^[A-Z][A-Z0-9_]{0,79}$/.test(raw)?raw:'RESOURCE_CATALOG_FAILED',durationMs:Date.now()-started});
        }
    }
    private report(event:Parameters<NonNullable<KanbanPresentation['log']>>[0]):void {
        try{this.base.log?.(event);}catch{/* Diagnostics cannot change catalog state. */}
    }
}
