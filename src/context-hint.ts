import {randomUUID} from './random';
import {escapeAttr} from './html';

/** Non-mutating context remains available to pointer, touch and keyboard users. */
export class ContextHint {
    private dispose?:()=>void;
    anchor?:HTMLElement;
    close():void {this.dispose?.();this.dispose=undefined;this.anchor=undefined;}
    show(anchor:HTMLElement,text:string):void {
        if(this.anchor===anchor){this.close();return;}
        this.close();this.anchor=anchor;
        const popup=document.createElement('div'),id='kanban-hint-'+randomUUID();
        popup.className='kanban__context-hint';popup.id=id;popup.setAttribute('role','tooltip');popup.textContent=text;
        const theme=getComputedStyle(anchor);for(const name of ['--kanban-bg-primary','--kanban-text-primary','--kanban-border-color']){const value=theme.getPropertyValue(name);if(value)popup.style.setProperty(name,value);}
        document.body.append(popup);anchor.setAttribute('aria-describedby',id);
        const rect=anchor.getBoundingClientRect(),size=popup.getBoundingClientRect();
        popup.style.left=Math.max(12,Math.min(rect.left,window.innerWidth-size.width-12))+'px';
        popup.style.top=Math.max(12,Math.min(rect.bottom+6,window.innerHeight-size.height-12))+'px';
        const outside=(event:Event)=>{if(!anchor.contains(event.target as Node)&&!popup.contains(event.target as Node))this.close();};
        const key=(event:KeyboardEvent)=>{if(event.key==='Escape')this.close();};
        const resize=()=>this.close();
        document.addEventListener('pointerdown',outside,true);document.addEventListener('keydown',key);window.addEventListener('resize',resize);
        this.dispose=()=>{popup.remove();anchor.removeAttribute('aria-describedby');document.removeEventListener('pointerdown',outside,true);document.removeEventListener('keydown',key);window.removeEventListener('resize',resize);};
    }
}
export function timeHint(content:string,title:string,className:string):string {
    return `<button type="button" class="kanban__time-help ${className}" data-context-help="${escapeAttr(title)}" title="${escapeAttr(title)}" aria-label="${escapeAttr(title)}">${content}</button>`;
}
