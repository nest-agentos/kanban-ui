import type {KanbanPresentation} from './ports';
import {escapeHTML, escapeAttr} from './html';

export function sessionIconLink(ui:KanbanPresentation,id:string,label:string,url?:string,tooltip=label):string {
    const attrs=`class="kanban__icon-button kanban__session-icon" data-session="${escapeAttr(id)}" title="${escapeAttr(tooltip)}" aria-label="${escapeAttr(label)}"`;
    const icon=ui.icons.session??ui.icons.link??ui.icons.more;
    return url?`<a href="${escapeAttr(url)}" ${attrs}>${icon}</a>`:`<button type="button" ${attrs}>${icon}</button>`;
}

export function sessionLink(ui: KanbanPresentation, id: string, label = id, url?: string, tooltip?:string): string {
    if (!url) return `<button type="button" data-session="${escapeAttr(id)}"${tooltip?` title="${escapeAttr(tooltip)}"`:''}>${escapeHTML(label)}</button>`;
    return linkPair(ui, url, label, id,tooltip);
}
export function linkPair(ui: KanbanPresentation, href: string, label: string, sessionId?: string,tooltip?:string): string {
    return `<span class="kanban__session-links"><a href="${escapeAttr(href)}"${sessionId ? ` data-session="${escapeAttr(sessionId)}" title="${escapeAttr(tooltip??ui.text('openSessionInTab'))}"` : ''}>${escapeHTML(label)}</a></span>`;
}
