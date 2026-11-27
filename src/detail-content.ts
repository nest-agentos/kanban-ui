import {formatDateTime} from '@nestos/ui-common';
import type {KanbanPresentation} from './ports';
import type {KanbanEvent} from '@nestos/kanban/contracts';
import {escapeHTML,escapeAttr} from './html';

export function detailText(ui:KanbanPresentation,key:string,text:string):string {
    return `<section class="kanban__detail-text"><h4>${escapeHTML(ui.text(key))}</h4><div data-detail-text="${escapeAttr(key)}"><div class="kanban__description" data-text-body>${escapeHTML(text)}</div><button type="button" data-action="toggle-detail-text" aria-expanded="false" aria-label="${escapeAttr(ui.text('expandText'))}" hidden>…</button></div></section>`;
}
/** A layout measurement keeps short text free of unnecessary expand controls. */
export function measureDetailText(panel:HTMLElement):void {
    for(const region of panel.querySelectorAll<HTMLElement>('[data-detail-text]')) {
        const text=region.querySelector<HTMLElement>('[data-text-body]')!,button=region.querySelector<HTMLButtonElement>('button')!;
        button.hidden=button.getAttribute('aria-expanded')!=='true'&&text.scrollHeight<=text.clientHeight+1;
    }
}
export function commentsView(ui:KanbanPresentation,events:KanbanEvent[]):string {
    const comments=events.filter(event=>event.kind==='message'&&typeof event.data.message==='string').sort((left,right)=>right.at-left.at||right.sequence-left.sequence);
    return comments.map(event=>`<article class="kanban__comment"><header><strong>${escapeHTML(event.actor.id??event.actor.agentId??'')}</strong><time datetime="${new Date(event.at).toISOString()}">${escapeHTML(formatDateTime(new Date(event.at)))}</time></header><p>${escapeHTML(event.data.message||(event.data.requirementChange?ui.text('requirementChangeConfirmed'):''))}</p>${requirementChangeLink(ui,event)}</article>`).join('')||`<p>${escapeHTML(ui.text('noComments'))}</p>`;
}

export async function renderDetailMarkdown(panel:HTMLElement,signal:AbortSignal):Promise<void> {
    const elements=[...panel.querySelectorAll<HTMLElement>('[data-text-body]:not([data-markdown-loading], .mdx-editor-renderer)')]
        .filter(element=>!element.closest('details:not([open])'));
    if(signal.aborted||!elements.length)return;
    for(const element of elements)element.dataset.markdownLoading='';
    try {
        const {MDxRenderer}=await import('@nestos/mdxeditor');
        if(signal.aborted)return;
        await Promise.all(elements.map(async element=>{
            if(element.closest('details:not([open])'))return;
            const renderer=new MDxRenderer({htmlPolicy:'literal',signal});
            try{await renderer.render(element,element.textContent??'');}
            finally{renderer.destroy();}
            if(!signal.aborted)element.classList.add('mdx-editor-renderer');
        }));
        if(!signal.aborted)measureDetailText(panel);
    } finally {
        for(const element of elements)delete element.dataset.markdownLoading;
    }
}

function requirementChangeLink(ui:KanbanPresentation,event:KanbanEvent):string {
    const {recordId,requirementChange}=event.data;
    if(!recordId||!requirementChange)return '';
    const {revision}=requirementChange;
    return `<button type="button" data-record="${escapeAttr(recordId)}">${escapeHTML(ui.text('requirementChangeDecision',{revision}))}</button>`;
}
