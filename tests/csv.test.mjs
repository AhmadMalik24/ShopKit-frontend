import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import ts from 'typescript';
const code=ts.transpileModule(readFileSync(new URL('../src/lib/csv.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {csvContent}=await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
test('CSV exports quote commas, line breaks and quotes and neutralize spreadsheet formulas',()=>{const data=csvContent(['Name','Value'],[['A,"B"','a\nb'],['=SUM(A1:A2)',29],[' +cmd','@call']]);assert.match(data,/"A,""B"""/);assert.match(data,/"a\nb"/);assert.match(data,/"'=SUM/);assert.match(data,/"' \+cmd"/);assert.match(data,/"'@call"/);assert.match(data,/"29"/);});
