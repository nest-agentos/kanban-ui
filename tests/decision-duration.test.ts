// @vitest-environment jsdom
import {expect,it,vi} from 'vitest';
import {executionDuration,decisionStatus,updateDecisionDurations} from '../src/decision-duration';
const ui={text:(key:string)=>key,icons:{refreshView:'',more:'',close:''}};
it.each([[30*60000,'30m'],[10*3600000,'10h'],[26*3600000,'1d2h'],[24*3600000,'1d'],[1,'<1m']])('formats %s milliseconds as %s',(elapsed,label)=>{expect(executionDuration(0,elapsed as number)).toBe(label);});
it('updates live elapsed time locally and freezes the confirmed terminal timestamp',()=>{
 vi.useFakeTimers();try{
  vi.setSystemTime(10*3600000);const root=document.createElement('div');
  root.innerHTML=decisionStatus(ui,{state:'running',startedAt:0,lastActivityAt:123})+decisionStatus(ui,{state:'completed',startedAt:0,finishedAt:60000,lastActivityAt:999});
  expect(root.textContent).toContain('10h');expect(root.textContent).toContain('1m');
  vi.setSystemTime(26*3600000);updateDecisionDurations(root);
  expect(root.textContent).toContain('1d2h');expect(root.querySelector('[data-execution-finished-at]')?.textContent).toBe('1m');
 }finally{vi.useRealTimers();}
});
it('does not invent execution duration from record creation or last observation',()=>{
 const root=document.createElement('div');root.innerHTML=decisionStatus(ui,{state:'running',lastActivityAt:1},'confirmed');
 expect(root.querySelector('[data-execution-started-at]')).toBeNull();expect(root.querySelector('.kanban__decision-status')?.getAttribute('title')).toBe('decisionTable.state.confirmed');
});
