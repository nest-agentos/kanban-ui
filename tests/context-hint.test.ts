// @vitest-environment jsdom
import {afterEach,expect,it} from 'vitest';
import {ContextHint,timeHint} from '../src/context-hint';
const hints:ContextHint[]=[];
afterEach(()=>{for(const hint of hints.splice(0))hint.close();document.body.replaceChildren();});
it('provides touch-readable creation and activity context with an accessible association',()=>{
 const hint=new ContextHint();hints.push(hint);
 document.body.innerHTML=timeHint('<time>07:54</time>','Activity 07:54\nCreated 01:05','kanban__child-activity');
 const anchor=document.querySelector('button')!;hint.show(anchor,anchor.dataset.contextHelp!);
 const popup=document.querySelector('[role=tooltip]')!;
 expect(popup.textContent).toBe('Activity 07:54\nCreated 01:05');expect(anchor.getAttribute('aria-describedby')).toBe(popup.id);
 hint.show(anchor,anchor.dataset.contextHelp!);expect(document.querySelector('[role=tooltip]')).toBeNull();
});
it.each(['outside','escape','resize'])('closes a contextual hint on %s without changing the action behind it',mode=>{
 const hint=new ContextHint();hints.push(hint);const anchor=document.createElement('button');document.body.append(anchor);hint.show(anchor,'Context');
 if(mode==='outside')document.body.dispatchEvent(new Event('pointerdown',{bubbles:true}));
 if(mode==='escape')document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}));
 if(mode==='resize')window.dispatchEvent(new Event('resize'));
 expect(document.querySelector('[role=tooltip]')).toBeNull();expect(anchor.hasAttribute('aria-describedby')).toBe(false);
});
