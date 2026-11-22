import {expect,it} from 'vitest';
import type {KanbanItem} from '@nestos/kanban/contracts';
import type {KanbanPresentation} from '../src/ports';
import {planningRetryView} from '../src/planning-retry';

const ui:KanbanPresentation={text:key=>key,icons:{close:'',more:'',refreshView:''}};
const item={id:'coord',status:'backlog',purpose:'planning',updatedAt:1000,launch:{startAt:0,analysisEpoch:'retry'}} as KanbanItem;

it('offers a status read after 30 seconds while keeping retry disabled',()=>{
    const fast=planningRetryView(ui,item,undefined,30_999);
    expect(fast.wait).toBe(1);
    expect(fast.html).not.toContain('refresh-planning-retry');
    const slow=planningRetryView(ui,item,undefined,31_000);
    expect(slow.wait).toBeUndefined();
    expect(slow.html).toContain('data-action="retry-analysis" disabled');
    expect(slow.html).toContain('planningRetryWaiting');
    expect(slow.html).toContain('refresh-planning-retry');
});

it('restores the action for a confirmed failure and removes it when planning moves forward',()=>{
    const failed={...item,analysis:{itemId:item.id,state:'failed' as const}};
    expect(planningRetryView(ui,failed).html).toContain('retryCoordinationPlanning');
    expect(planningRetryView(ui,failed).html).not.toContain('disabled');
    expect(planningRetryView(ui,{...item,analysis:{itemId:item.id,state:'ready'}}).html).toBe('');
});
