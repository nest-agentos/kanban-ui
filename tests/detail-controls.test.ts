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

it('renders Markdown read-only and only offers expansion for overflowing text',async()=>{
    const {detailText,measureDetailText,renderDetailMarkdown,commentsView}=await import('../src/detail-content');
    const ui={text:(key:string)=>key,icons:{more:'',close:'',refreshView:''}},panel=document.createElement('div');
    panel.innerHTML='<details>'+detailText(ui,'responsibility','# Scope\n\n- One\n- Two\n\n<script>unsafe()</script>')+'</details>';
    await renderDetailMarkdown(panel,new AbortController().signal);
    expect(panel.querySelector('[data-text-body] h1')).toBeNull();
    panel.querySelector('details')!.open=true;
    await renderDetailMarkdown(panel,new AbortController().signal);
    expect(panel.querySelector('[data-text-body] h1')?.textContent).toBe('Scope');expect(panel.querySelectorAll('li')).toHaveLength(2);expect(panel.querySelector('script')).toBeNull();
    const heading=panel.querySelector('[data-text-body] h1');
    expect(heading?.closest('.mdx-editor-renderer')).not.toBeNull();
    await renderDetailMarkdown(panel,new AbortController().signal);
    expect(panel.querySelector('[data-text-body] h1')).toBe(heading);
    const text=panel.querySelector<HTMLElement>('[data-text-body]')!,button=panel.querySelector<HTMLButtonElement>('button')!;
    Object.defineProperties(text,{clientHeight:{configurable:true,value:170},scrollHeight:{configurable:true,value:340}});measureDetailText(panel);expect(button.hidden).toBe(false);
    Object.defineProperty(text,'scrollHeight',{value:170});measureDetailText(panel);expect(button.hidden).toBe(true);
    panel.innerHTML=commentsView(ui,[{kind:'message',actor:{id:'Alice'},at:1,data:{message:'Useful comment'}},{kind:'scan',actor:{id:'worker'},at:2,data:{message:'System event'}}] as any);
    expect(panel.textContent).toContain('Useful comment');expect(panel.textContent).not.toContain('System event');
});
