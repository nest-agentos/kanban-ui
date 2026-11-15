/** Move existing identity nodes on mobile without duplicating links or their event bindings. */
export function mountDetailIdentity(header:HTMLElement,title?:HTMLElement):()=>void {
    const slot=header.parentElement?.querySelector<HTMLElement>(':scope > [data-detail-identity]');
    const media=header.ownerDocument.defaultView?.matchMedia?.('(max-width: 640px)');
    if(!slot||!title||!media)return ()=>{};
    const session=header.parentElement?.querySelector<HTMLElement>('[data-detail-meta] [data-session]');
    const nodes=[title,...session?[session]:[]].map(node=>{const anchor=document.createComment('detail identity');node.before(anchor);return {node,anchor};});
    const update=()=>{
        slot.hidden=!media.matches;header.toggleAttribute('data-mobile-detail-identity',media.matches);
        for(const {node,anchor} of nodes)if(media.matches)slot.append(node);else anchor.after(node);
    };
    update();media.addEventListener('change',update);
    return ()=>{media.removeEventListener('change',update);for(const {node,anchor} of nodes){anchor.replaceWith(node);}slot.hidden=true;header.removeAttribute('data-mobile-detail-identity');};
}
