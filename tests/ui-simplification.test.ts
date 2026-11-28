// @vitest-environment jsdom
import {expect,it} from 'vitest';
import {decisionResourcesForm} from '../src/decision-resources';
import {newItemForm} from '../src/forms';
import {cardSessionView} from '../src/card-session';
import type {KanbanPresentation} from '../src/ports';
import type {KanbanBoardSummary,KanbanSessionItemSummary} from '@nestos/kanban/contracts';

const ui:KanbanPresentation={
    text:key=>key,
    icons:{refreshView:'',close:'',more:'',session:'<svg></svg>'},
};

const board:KanbanBoardSummary={
    id:'dev',
    title:'Development',
    scope:{kind:'system'},
    policy:{requireEstimate:true},
    revision:1,
    items:[],
};

it('keeps primary project visible and folds secondary decision options into advanced details',()=>{
    const html=decisionResourcesForm(
        ui,
        [{reference:{system:'nestos-project',id:'p1'},label:'Project 1'},{reference:{system:'nestos-project',id:'p2'},label:'Project 2'}],
        false,
        {system:'nestos-project',id:'p1'},
        [{id:'m1',version:'1',label:'Module 1'}],
    );
    const root=document.createElement('div');
    root.innerHTML=html;
    const form=root.querySelector('[data-form="decision-conversation"]')!;
    const advanced=form.querySelector<HTMLDetailsElement>('.kanban__form-advanced')!;
    expect(advanced).not.toBeNull();
    expect(advanced.open).toBe(false);
    expect(form.querySelector('[name="primaryResource"]')?.closest('.kanban__form-advanced')).toBeNull();
    expect(advanced.querySelector('[name="decisionResource"]')).not.toBeNull();
    expect(advanced.querySelector('[name="decisionModule"]')).not.toBeNull();
    expect(form.querySelector('button.kanban__primary:not([type])')).not.toBeNull();
});

it('keeps core item fields visible and folds optional planning fields in newItemForm',()=>{
    const html=newItemForm(ui,board);
    const root=document.createElement('div');
    root.innerHTML=html;
    const form=root.querySelector('[data-form="item"]')!;
    const advanced=form.querySelector<HTMLDetailsElement>('.kanban__form-advanced')!;
    expect(advanced).not.toBeNull();
    expect(advanced.open).toBe(false);
    expect(form.querySelector('[name="title"]')?.closest('.kanban__form-advanced')).toBeNull();
    expect(form.querySelector('[name="kind"]')?.closest('.kanban__form-grid')).not.toBeNull();
    expect(form.querySelector('[name="priority"]')?.closest('.kanban__form-grid')).not.toBeNull();
    expect(form.querySelector('[name="responsibility"]')?.closest('.kanban__form-advanced')).toBeNull();
    expect(form.querySelector('[name="acceptance"]')?.closest('.kanban__form-advanced')).toBeNull();
    expect(advanced.querySelector('[name="id"]')).not.toBeNull();
    expect(advanced.querySelector('[name="launchMode"]')).not.toBeNull();
    expect(form.querySelector('button.kanban__primary:not([type])')).not.toBeNull();
});

it('renders clear harness session bar with status dot and timestamps on task cards',()=>{
    const item:KanbanSessionItemSummary={
        id:'t1',
        title:'Task 1',
        status:'claimed',
        planning:{kind:'task',execution:'direct',priority:1,dependencies:[],references:[]},
        execution:{sessionId:'s1',resourceId:'/s/1',state:'running',stale:false,createdAt:1000,lastActivityAt:2000},
    };
    const root=document.createElement('div');
    root.innerHTML=cardSessionView(ui,item,id=>'#/session/'+id);
    const bar=root.querySelector('.kanban__card-session')!;
    expect(bar.getAttribute('data-execution-state')).toBe('running');
    expect(bar.querySelector('.kanban__session-dot')).not.toBeNull();
    expect(bar.querySelector('[data-session="/s/1"]')).not.toBeNull();
    expect(bar.querySelector('[data-session-created]')).not.toBeNull();
    expect(bar.querySelector('[data-session-activity]')).not.toBeNull();
});
