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
    return comments.map(event=>`<article class="kanban__comment"><header><strong>${escapeHTML(event.actor.id??event.actor.agentId??'')}</strong><time datetime="${new Date(event.at).toISOString()}">${escapeHTML(formatDateTime(new Date(event.at)))}</time></header><p>${escapeHTML(event.data.message)}</p></article>`).join('')||`<p>${escapeHTML(ui.text('noComments'))}</p>`;
}

export async function renderDetailMarkdown(panel:HTMLElement,signal:AbortSignal):Promise<void> {
    const {MDxRenderer} = await import('@nestos/mdxeditor');
    if (signal.aborted) return;
    const jobs=[...panel.querySelectorAll<HTMLElement>('[data-text-body]')].map(async element=>{
        const renderer=new MDxRenderer({htmlPolicy:'literal',signal});
        try{await renderer.render(element,element.textContent??'');}finally{renderer.destroy();element.classList.add('mdx-editor-renderer');}
    });
    await Promise.all(jobs);if(!signal.aborted)measureDetailText(panel);
}
