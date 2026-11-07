import ts from 'typescript';
import {readFileSync, existsSync, readdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve, dirname, relative} from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'));
const entries = pkg.publishConfig?.exports ?? pkg.exports;
let checked = 0;
function visit(value) {
    if (typeof value === 'string') {
        if (!value.startsWith('./dist/') || !existsSync(resolve(root, value))) throw new Error(`Missing published entry: ${value}`);
        checked++; return;
    }
    for (const child of Object.values(value)) visit(child);
}
visit(entries);
for (const group of ['dependencies', 'peerDependencies', 'devDependencies']) {
    for (const [name, version] of Object.entries(pkg[group] ?? {})) {
        if (/^(workspace:|file:|link:)/.test(version)) throw new Error(`Nonportable dependency: ${name}`);
    }
}
console.log(JSON.stringify({operation: 'package.check', package: pkg.name, result: 'success', entries: checked}));

function sources(directory) {
    return readdirSync(directory,{withFileTypes:true}).flatMap(entry=>{
        const file=resolve(directory,entry.name);return entry.isDirectory()?sources(file):file.endsWith('.ts')?[file]:[];
    });
}
const sourceRoot=resolve(root,'src'),allowed=new Set(['@nestos/kanban/contracts','@nestos/ui-common','@nestos/mdxeditor']);
let sourceCount=0;
for(const file of sources(sourceRoot)) {
    const ast=ts.createSourceFile(file,readFileSync(file,'utf8'),ts.ScriptTarget.Latest,true);
    const visit=node=>{
        const name=ts.isImportDeclaration(node)||ts.isExportDeclaration(node)?node.moduleSpecifier
            :ts.isImportTypeNode(node)&&ts.isLiteralTypeNode(node.argument)?node.argument.literal
            :ts.isCallExpression(node)&&(node.expression.kind===ts.SyntaxKind.ImportKeyword||node.expression.getText(ast)==='require')?node.arguments[0]:undefined;
        if(name&&ts.isStringLiteralLike(name)) {
            const internal=name.text.startsWith('.');
            if(internal?relative(sourceRoot,resolve(dirname(file),name.text)).startsWith('..'):!allowed.has(name.text))
                throw new Error(`UI implementation dependency: ${file} -> ${name.text}`);
        }
        ts.forEachChild(node,visit);
    };
    visit(ast);sourceCount++;
}
console.log(JSON.stringify({operation:'package.boundary',package:pkg.name,result:'success',sourceCount}));
