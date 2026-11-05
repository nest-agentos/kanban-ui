// @vitest-environment jsdom
import {afterEach,expect,it,vi} from 'vitest';
import type {KanbanClient} from '@nestos/kanban/contracts';
import {mountKanban} from '../src';
const disposers:Array<()=>void>=[];
afterEach(()=>{for(const dispose of disposers.splice(0))dispose();document.body.replaceChildren();});
const presentation={text:(key:string)=>key,icons:{refreshView:'',more:'',close:''},log:vi.fn()};
/** Transport-only fixture deliberately has no VFS, store or backend factory. */
function client(failure=false) {
    const rpc=vi.fn(async(operation:string)=>{
        if(failure)throw Object.assign(new Error('secret transport response body'),{code:'CONNECTION_OFFLINE'});
        return operation==='catalog'?[]:{kind:'human',id:'owner'};
    });
    return {rpc,service:{catalog:()=>rpc('catalog'),currentPrincipal:()=>rpc('currentPrincipal')} as unknown as KanbanClient};
}
it('mounts a remote client without creating or importing any backend runtime',async()=>{
    const f=client(),container=document.createElement('main');document.body.append(container);
    const view=await mountKanban(container,{service:f.service,presentation,selected:()=>{},openSession:async()=>{}});disposers.push(()=>view.dispose());
    expect(f.rpc.mock.calls.map(([name])=>name)).toEqual(['catalog','currentPrincipal']);
    expect(container.querySelector('[data-error]')?.textContent).toBe('');
    expect(container.querySelector('[data-content]')?.textContent).toContain('emptyBoards');
});
it('retains the remote error category without exposing response bodies',async()=>{
    const f=client(true),container=document.createElement('main');document.body.append(container);
    const view=await mountKanban(container,{service:f.service,presentation,selected:()=>{},openSession:async()=>{}});disposers.push(()=>view.dispose());
    expect(container.querySelector('[data-error]')?.textContent).toContain('CONNECTION_OFFLINE');
    expect(container.textContent).not.toContain('secret transport response body');
    expect(JSON.stringify(presentation.log.mock.calls)).not.toContain('secret transport response body');
});
