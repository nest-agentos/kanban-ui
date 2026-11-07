// @vitest-environment jsdom
import {expect,it} from 'vitest';
import {KanbanDrawer} from '../src/drawer';

it('keeps primary controls with the header while preserving complete detail text and refresh position',()=>{
    const root=document.createElement('div');
    root.innerHTML='<main data-content></main><button data-backdrop hidden></button><section data-panel hidden></section>';
    const drawer=new KanbanDrawer(root),content='Long requirement\n'.repeat(500);
    const html='<header class="kanban__panel-header">Task</header><p>'+content+'</p><div data-detail-actions><button data-action="task-pause">Pause</button></div><details><summary>History</summary>Events</details>';
    drawer.show(html,'task');
    const panel=drawer.element,chrome=panel.querySelector('.kanban__detail-chrome')!;
    expect(panel.firstElementChild).toBe(chrome);
    expect(chrome.querySelector('[data-action=task-pause]')).not.toBeNull();
    expect(chrome.querySelector('p:not([data-panel-error])')).toBeNull();
    expect(panel.querySelector(':scope > p')?.textContent).toBe(content);
    expect(panel.querySelector(':scope > details')).not.toBeNull();
    panel.scrollTop=700;drawer.show(html,'task');expect(panel.scrollTop).toBe(700);
    drawer.show(html,'other');expect(panel.scrollTop).toBe(0);drawer.close();expect(panel.hidden).toBe(true);
});
