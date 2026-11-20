// @vitest-environment jsdom
import{expect,it}from'vitest';
import{childrenView}from'../src/children';
import{updateChildrenSection}from'../src/children-render';
const ui={text:(key:string)=>key,icons:{refreshView:'',more:'',close:''}};
const board={id:'development',number:2,title:'Development'} as any;
const item=(id:string,number:number,title:string)=>({id,number,title,status:'backlog',createdAt:1,planning:{kind:'subtask',parentId:'parent',priority:2,dependencies:[],references:[]},task:{phase:'waiting-start',actions:[],startAt:1}});
const render=(items:any[])=>childrenView(ui,board,{revision:1,total:items.length,items} as any,undefined,false);
it('shows the same stable board/item reference used by the board cards',()=>{
 const root=document.createElement('section');root.innerHTML=render([item('internal-long-id',87,'Child')]);
 expect(root.querySelector('.kanban__item-reference')?.textContent).toBe('KBT-2-87');
 expect(root.querySelector('[data-item]')?.getAttribute('title')).toBe('internal-long-id');
 expect(root.querySelector('.kanban__record-list')).toBeNull();
});
it('preserves card, touch target, focus and panel scroll during activity refreshes',()=>{
 const panel=document.createElement('section'),slot=document.createElement('div');panel.append(slot);document.body.append(panel);
 const first=item('a',87,'A');updateChildrenSection(slot,render([first,item('b',88,'B')]));
 const list=slot.querySelector('[data-children-list]'),card=slot.querySelector('[data-child-id=a]'),target=card!.querySelector<HTMLButtonElement>('button')!;
 target.focus();panel.scrollTop=320;
 updateChildrenSection(slot,render([{...first,task:{...first.task,phase:'running'}},item('b',88,'B')]));
 expect(slot.querySelector('[data-children-list]')).toBe(list);expect(slot.querySelector('[data-child-id=a]')).toBe(card);
 expect(card!.querySelector('button')).toBe(target);expect(document.activeElement).toBe(target);expect(panel.scrollTop).toBe(320);
 panel.remove();
});
it('reconciles added, moved and removed cards by identity without recycling another task’s touch target',()=>{
 const slot=document.createElement('div');updateChildrenSection(slot,render([item('a',1,'A'),item('b',2,'B')]));
 const a=slot.querySelector('[data-child-id=a]'),b=slot.querySelector('[data-child-id=b]');
 updateChildrenSection(slot,render([item('b',2,'Updated'),item('c',3,'C'),item('a',1,'A')]));
 expect([...slot.querySelectorAll('[data-child-id]')].map(node=>(node as HTMLElement).dataset.childId)).toEqual(['b','c','a']);
 expect(slot.querySelector('[data-child-id=b]')).toBe(b);expect(slot.querySelector('[data-child-id=a]')).toBe(a);
 expect(b!.textContent).toContain('Updated');updateChildrenSection(slot,render([item('a',1,'A')]));
 expect(slot.querySelector('[data-child-id=b]')).toBeNull();expect(slot.querySelector('[data-child-id=a]')).toBe(a);
});
it('keeps frozen group details stable for runtime-only revisions but refreshes real control changes',async()=>{
 const {sameGroupDetails}=await import('../src/children-render');
 const previous={...item('group',1,'Group'),planning:{execution:'children',kind:'task',priority:2,dependencies:[],references:[]},revision:1,updatedAt:1} as any;
 expect(sameGroupDetails(previous,{...previous,revision:2,updatedAt:2,externalRefs:[{system:'session',id:'new'}]})).toBe(true);
 expect(sameGroupDetails(previous,{...previous,control:{action:'pause',state:'paused'}})).toBe(false);
 expect(sameGroupDetails(previous,{...previous,status:'completed'})).toBe(false);
});

it('uses real activity timestamps and exposes status without duplicating routine state labels',()=>{
 const root=document.createElement('section');root.innerHTML=render([{...item('active',99,'Running task'),updatedAt:999999,
  execution:{sessionId:'native',resourceId:'/native/task',lastActivityAt:1000,state:'running'},task:{phase:'running',actions:[]}}]);
 const row=root.querySelector('[data-child-id=active]')!;
 expect(row.querySelector('[role=img]')?.getAttribute('aria-label')).toBe('taskPhase.running');
 expect(row.querySelector('time')?.getAttribute('datetime')).toBe(new Date(1000).toISOString());
 expect(row.querySelector('a,button[data-session]')?.getAttribute('data-session')).toBe('/native/task');
 expect(row.querySelector('.kanban__child-diagnostic')?.textContent).toBe('');
 expect(row.querySelector('.kanban__item-reference')?.textContent).toBe('KBT-2-99');
});

it('shows authorization on a child with a current pending Session request',()=>{
 const slot=document.createElement('div'),running={...item('active',99,'Running task'),task:{phase:'running',actions:[]}};
 const execution={sessionId:'native',resourceId:'/native/task',state:'waiting-approval',stale:false};
 updateChildrenSection(slot,render([{...running,execution}]));
 const row=slot.querySelector('[data-child-id=active]')!;
 expect(row.querySelector('[data-task-label]')?.textContent).toBe('sessionState.waiting-approval');
 expect(row.querySelector('[data-action=open-session-interaction]')?.getAttribute('data-interaction-resource')).toBe(execution.resourceId);
 expect(row.querySelector('[data-task-phase=running]')).toBeNull();
 updateChildrenSection(slot,render([{...running,execution:{...execution,resourceId:undefined}}]));
 expect(row.querySelector('[data-action=open-session-interaction]')).toBeNull();
 expect(row.querySelector('[data-task-phase=running]')).not.toBeNull();
});
