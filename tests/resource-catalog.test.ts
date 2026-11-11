import {it,expect,vi} from 'vitest';
import {ResourceCatalog} from '../src/resource-catalog';
import {resourceSummary} from '../src/decision-resources';
const rows=[{reference:{system:'project',id:'one'},label:'Project One'}];
const ui={text:(key:string)=>key,icons:{refreshView:'',more:'',close:''}};
it('shares one pending read and resolves all renderers through the current catalog',async()=>{
 let finish!:(value:typeof rows)=>void;const load=vi.fn(()=>new Promise<typeof rows>(resolve=>{finish=resolve;}));
 const catalog=new ResourceCatalog(load,ui),first=catalog.read(),second=catalog.read();
 expect(first).toBe(second);finish(rows);await first;
 expect(resourceSummary(catalog.presentation,[rows[0].reference])).toContain('Project One');
 expect(await catalog.read()).toBe(rows);expect(load).toHaveBeenCalledOnce();
});
it('discards an invalidated read and shares failure, refresh and names in the same presentation',async()=>{
 let finish!:(value:typeof rows)=>void;const log=vi.fn();
 const load=vi.fn().mockImplementationOnce(()=>new Promise<typeof rows>(resolve=>{finish=resolve;}))
  .mockRejectedValueOnce(Object.assign(new Error('SECRET BODY'),{code:'EACCES'})).mockResolvedValue(rows);
 const catalog=new ResourceCatalog(load,{...ui,log});const stale=catalog.read();catalog.invalidate();finish(rows);await stale;
 expect(catalog.resources).toBeUndefined();await catalog.read();expect(catalog.error).toMatchObject({code:'EACCES'});
 expect(JSON.stringify(log.mock.calls)).not.toContain('SECRET BODY');catalog.invalidate();await catalog.read();
 expect(resourceSummary(catalog.presentation,[rows[0].reference])).toContain('Project One');expect(catalog.error).toBeUndefined();
});
