import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import ts from 'typescript';
const code=ts.transpileModule(readFileSync(new URL('../src/lib/product-price.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {parseProductPrice}=await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
test('product prices preserve valid decimal amounts and reject silent negative/malformed conversion',()=>{assert.equal(parseProductPrice('$1,234.50'),1234.5);assert.equal(parseProductPrice('0.00'),0);for(const value of ['-29','$-29','abc','1.2.3','1,2,3','1.234',''])assert.throws(()=>parseProductPrice(value));});
