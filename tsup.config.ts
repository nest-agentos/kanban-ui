import {defineConfig} from 'tsup';
import {copyFile} from 'node:fs/promises';
export default defineConfig({
    entry:{index:'src/index.ts'},format:['esm','cjs'],dts:true,clean:true,sourcemap:true,
    onSuccess:async()=>{await copyFile('src/kanban.css','dist/kanban.css');},
});
