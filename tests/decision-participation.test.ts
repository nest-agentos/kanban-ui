// @vitest-environment jsdom
import {expect,it} from 'vitest';
import {decisionTable} from '../src/decision-table';
const ui={icons:{},text:(key:string,values?:Record<string,unknown>)=>key==='decisionTable.chooseParticipation'?`Choose (${values!.count})`:key};
const manager={itemId:'manager',title:'Management',purpose:'management',phase:'running'};
const child={itemId:'child',title:'Execution <one>',purpose:'execution',phase:'running'};
function render(status='confirmed',state='running',targets:any[]=[child]){
    const root=document.createElement('div');root.innerHTML=decisionTable(ui as never,{revision:1,total:1,items:[],decisionRows:[{kind:'record',value:{id:'decision',kind:'decision',title:'Feature',status,
        createdAt:1,updatedAt:2,itemIds:['manager'],discussionSessionId:'/decision/source',progress:{state,lastActivityAt:2,groupIds:['manager'],boardId:'work',
            participation:{reason:state==='completed'?'management':'running',targets}}}}]} as never);
    return root;
}
it('uses the decision conversation only before confirmation',()=>{
    const root=render('draft');expect(root.querySelector('td:nth-child(5) [data-session="/decision/source"]')).not.toBeNull();
    expect(root.querySelector('td:nth-child(5) [data-participation-kind]')).toBeNull();
});
it('offers the execution conversation and retains the historical decision in collapsed source context',()=>{
    const root=render(),entry=root.querySelector<HTMLElement>('td:nth-child(5) [data-participation-kind=execution]')!;
    expect(entry.dataset.progressItem).toBe('child');expect(entry.dataset.progressBoard).toBe('work');
    expect(entry.textContent).toBe('decisionTable.participate.execution');
    expect(root.querySelector('td:nth-child(5) [data-session]')).toBeNull();
    expect(root.querySelector<HTMLDetailsElement>('[data-decision-source]')!.open).toBe(false);
    expect(root.querySelector('[data-decision-source] [data-session="/decision/source"]')).not.toBeNull();
});
it.each(['needs-action','completed'])('offers the management conversation for %s when selected by the domain',state=>{
    const root=render('confirmed',state,[manager]);
    expect(root.querySelector('td:nth-child(5) [data-participation-kind=management]')?.textContent).toBe('decisionTable.participate.management');
    expect(root.querySelector('td:nth-child(5) [data-progress-item=manager]')).not.toBeNull();
});
it('offers real task titles for multiple choices without exposing or inventing Session IDs',()=>{
    const root=render('confirmed','running',[child,{...child,itemId:'other',title:'Execution two'}]);
    expect(root.querySelector('[data-decision-participation] summary')?.textContent).toBe('Choose (2)');
    const entries=root.querySelectorAll<HTMLElement>('[data-decision-participation] button');expect(entries).toHaveLength(2);
    expect(entries[0].textContent).toContain('Execution <one>');expect(root.querySelector('one')).toBeNull();
    expect(entries[0].dataset.progressItem).toBe('child');expect(entries[1].dataset.progressItem).toBe('other');
    expect(entries[0].hasAttribute('data-session')).toBe(false);
});
it('shows the missing management association without substituting historical discussion',()=>{
    const root=render('confirmed','waiting',[]);
    expect(root.querySelector('td:nth-child(5)')!.textContent).toBe('decisionTable.participationPending');
    expect(root.querySelector('td:nth-child(5) [data-session]')).toBeNull();
});
