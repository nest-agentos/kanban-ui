// @vitest-environment jsdom
import {expect,it,vi} from 'vitest';
import {recordDetail} from '../src/context-view';
import {panelHeader} from '../src/panel-header';
import {taskControls} from '../src/task-state';
import {copyReference} from '../src/references';
const icon='<svg viewBox="0 0 24 24"></svg>';
const ui={text:(key:string)=>key,icons:{more:icon,close:icon,refreshView:icon,copy:icon,link:icon,archive:icon,delete:icon}};
const board={id:'development',number:2,items:[]} as any;
it('renders decision menus with only labeled actions, leaving scope and cleanup explanation outside',()=>{
 const root=document.createElement('div');root.innerHTML=recordDetail(ui,{id:'mail',number:5,kind:'decision',title:'Mail read state',content:'Complete scope',rationale:'Reason',itemIds:[],sources:[],status:'confirmed',author:{id:'owner'},createdAt:1,origin:'manual'} as any,board,[],true);
 const menu=root.querySelector('.kanban__menu-content')!;
 expect([...menu.children].every(node=>node.tagName==='BUTTON')).toBe(true);
 expect(menu.querySelectorAll('button')).toHaveLength(6);
 expect(menu.querySelector('[data-action=refresh]')).not.toBeNull();
 for(const button of menu.querySelectorAll('button')){expect(button.querySelector('svg')).not.toBeNull();expect(button.querySelector('[data-action-label]')?.textContent).toBeTruthy();}
 expect(menu.textContent).not.toContain('Mail read state');expect(menu.textContent).not.toContain('KBD-2-5');expect(menu.textContent).not.toContain('recordCleanupHelp');
 expect(root.textContent).toContain('Complete scope');
});
it('labels task cancellation and deletion in the menu and retains icons after copying',async()=>{
 const root=document.createElement('div');root.innerHTML=panelHeader(ui,'Task title',board,{id:'task',number:1},taskControls(ui,{actions:['cancel','delete']} as any,false,true));
 expect(root.querySelector('[data-action=task-delete] [data-action-label]')?.textContent).toBe('taskAction.delete');
 expect(root.querySelector('[data-action=task-cancel] [data-action-label]')?.textContent).toBe('taskAction.cancel');
 Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:vi.fn().mockResolvedValue(undefined)}});
 const button=root.querySelector<HTMLElement>('[data-action=copy-reference]')!;await copyReference(ui,button);
 expect(button.querySelector('svg')).not.toBeNull();expect(button.querySelector('[data-action-label]')?.textContent).toBe('copied');
});

it('keeps task cleanup visible with domain eligibility and puts help and session association in disclosures',async()=>{
 const {detailView}=await import('../src/forms');
 const item={id:'task',number:2,title:'Task',status:'review',responsibility:'Full scope',acceptance:'Pass conditions',participants:[],sources:[],createdAt:1,updatedAt:1,revision:1,origin:{kind:'manual',principal:{id:'owner'}}} as any;
 const root=document.createElement('div');root.innerHTML=detailView(ui,board,item,undefined,false,[],true,undefined,true,{phase:'error',actions:['fix'],cleanupAllowed:true} as any);
 expect(root.querySelector<HTMLButtonElement>('[data-action=archive]')?.disabled).toBe(false);expect(root.querySelector<HTMLButtonElement>('[data-action=task-delete]')?.disabled).toBe(false);
 const help=root.querySelector<HTMLDetailsElement>('.kanban__review-help details')!;expect(help.open).toBe(false);expect(help.querySelector('summary')?.textContent).toBe('?');
 expect(root.querySelectorAll('[data-form=message]')).toHaveLength(1);expect(root.querySelector('.kanban__comments [data-form=message]')).not.toBeNull();
 expect(root.querySelector('[data-form=session]')?.closest('.kanban__detail-section')?.querySelector('summary')?.textContent).toBe('itemDetails');
 expect(root.querySelector('a[data-item=task]')?.getAttribute('href')).toContain('/board/development/task');
 root.innerHTML=detailView(ui,board,item,undefined,false,[],true,undefined,true,{phase:'running',actions:['pause'],cleanupAllowed:false} as any);
 expect(root.querySelector<HTMLButtonElement>('[data-action=archive]')?.disabled).toBe(true);expect(root.querySelector<HTMLButtonElement>('[data-action=task-delete]')?.disabled).toBe(true);
});
