import type {KanbanItem} from '@nestos/kanban/contracts';
/** Activity updates retain card/link identity so a touch gesture keeps its original target. */
export function updateChildrenSection(slot:HTMLElement,html:string):void {
    if(slot.innerHTML===html)return;
    const next=document.createElement('div');next.innerHTML=html;
    const list=slot.querySelector<HTMLElement>('[data-children-list]'),incoming=next.querySelector<HTMLElement>('[data-children-list]');
    if(!list||!incoming){slot.innerHTML=html;return;}
    for(const selector of ['[data-children-heading]','[data-children-pager]']) {
        const current=slot.querySelector(selector),replacement=next.querySelector(selector);
        if(current&&replacement)patchNode(current,replacement);
    }
    const cards=new Map([...list.children].map(node=>[(node as HTMLElement).dataset.childId,node]));
    for(const [index,source] of [...incoming.children].entries()) {
        const id=(source as HTMLElement).dataset.childId,existing=cards.get(id),node=existing??source.cloneNode(true);
        if(existing)patchNode(existing,source);
        if(list.children[index]!==node)list.insertBefore(node,list.children[index]??null);
        cards.delete(id);
    }
    for(const node of cards.values())node.remove();
}
function patchNode(current:Node,next:Node):void {
    if(current.isEqualNode(next))return;
    if(current.nodeName!==next.nodeName){current.parentNode!.replaceChild(next.cloneNode(true),current);return;}
    if(current.nodeType===Node.TEXT_NODE){current.nodeValue=next.nodeValue;return;}
    if(current instanceof Element&&next instanceof Element)syncAttributes(current,next);
    for(const [index,source] of [...next.childNodes].entries()) {
        const child=current.childNodes[index];if(child)patchNode(child,source);else current.appendChild(source.cloneNode(true));
    }
    while(current.childNodes.length>next.childNodes.length)current.removeChild(current.lastChild!);
}
function syncAttributes(current:Element,next:Element):void {
    for(const attribute of [...current.attributes])if(!next.hasAttribute(attribute.name))current.removeAttribute(attribute.name);
    for(const attribute of [...next.attributes])if(current.getAttribute(attribute.name)!==attribute.value)current.setAttribute(attribute.name,attribute.value);
}

/** Runtime revisions/references do not change a frozen group's detail form. */
export function sameGroupDetails(previous:KanbanItem|undefined,next:KanbanItem):boolean {
    if(previous?.planning?.execution!=='children'||next.planning?.execution!=='children')return false;
    const fields=(item:KanbanItem)=>[item.id,item.title,item.responsibility,item.acceptance,item.planning,item.status,item.control,item.issues,item.deletedAt,item.closedAt];
    return JSON.stringify(fields(previous))===JSON.stringify(fields(next));
}
