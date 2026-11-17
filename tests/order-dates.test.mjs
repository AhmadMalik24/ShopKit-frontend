import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
const compiled=ts.transpileModule(readFileSync(new URL('../src/lib/order-dates.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {orderWithinDays}=await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);
test('order ranges preserve timezone and time precision at the cutoff',()=>{
 const now=Date.parse('2026-11-17T12:00:00Z');
 assert.equal(orderWithinDays('2026-11-14T17:00:00+05:00',3,now),true);
 assert.equal(orderWithinDays('2026-11-14T16:59:59+05:00',3,now),false);
 assert.equal(orderWithinDays('2026-11-17T18:00:00+05:00',3,now),false);
 assert.equal(orderWithinDays('not a timestamp',Infinity,now),false);
 assert.equal(orderWithinDays('2026-11-18T00:00:00Z',Infinity,now),false);
});
