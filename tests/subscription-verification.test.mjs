import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
const compiled = ts.transpileModule(readFileSync(new URL('../src/lib/subscription-verification.ts', import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const { createSubscriptionVerifier, subscriptionIsVerified } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);
const target = { operationId:'operation-1', subscriptionId:'sub_new', plan:'pro', startedAt:0 };
const baseline = {plan:'starter',status:'trialing',stripeSubscriptionId:'sub_new',access:{canUseWorkspace:true,canUseAnalytics:false},limits:{products:25}};
const verified = {...baseline,plan:'pro',status:'active',access:{canUseWorkspace:true,canUseAnalytics:true},limits:{products:null}};
const operation = (changes={}) => ({operationId:'operation-1',subscriptionId:'sub_new',outcome:'pending',reason:'payment_processing',terminal:false,canRetryPayment:false,subscription:baseline,...changes});
function harness(read) {
 let time=0, scheduled, displayed=baseline, stopped;
 const phases=[];
 const poller=createSubscriptionVerifier(target,{read,now:()=>time,schedule:(callback,delay)=>{scheduled={callback,delay};return 1;},cancel:()=>{scheduled=undefined;},onLookupError:()=>{stopped={phase:"review"};},onWaiting:(_,phase)=>phases.push(phase),onConfirmed:value=>{displayed=value;},onStopped:(value,phase)=>{stopped={value,phase};displayed=value.subscription;}});
 return {poller,phases,get displayed(){return displayed;},get scheduled(){return scheduled;},get stopped(){return stopped;},advance:value=>{time=value;}};
}
test('only exact subscription, plan, active status and backend access satisfy verification',()=>{
 assert.equal(subscriptionIsVerified(baseline,target),false);
 for(const patch of [{stripeSubscriptionId:'sub_old'},{plan:'growth'},{status:'incomplete'},{access:{canUseWorkspace:false}}])assert.equal(subscriptionIsVerified({...verified,...patch},target),false);
 assert.equal(subscriptionIsVerified(verified,target),true);
});
test('operation completion and matching canonical access are both required',async()=>{
 let value=operation({subscription:verified});const h=harness(async()=>value);
 await h.poller.check();assert.equal(h.displayed,baseline);assert.equal(h.scheduled.delay,2000);
 value=operation({outcome:'completed',subscription:{...verified,stripeSubscriptionId:'sub_old'}});h.advance(2000);await h.poller.check();assert.equal(h.displayed,baseline);
 value=operation({outcome:'completed',subscription:verified});h.advance(7000);await h.poller.check();assert.equal(h.displayed,verified);assert.equal(h.scheduled,undefined);
});
test('server pollAfterSeconds and nextCheckAt constrain automatic and manual checks',async()=>{
 let calls=0;const h=harness(async()=>{calls++;return operation({pollAfterSeconds:10,nextCheckAt:new Date(20000).toISOString()});});
 await h.poller.check();assert.equal(h.scheduled.delay,20000);h.advance(19000);await h.poller.check();assert.equal(calls,1);
 h.advance(20000);await h.poller.check();assert.equal(calls,2);h.poller.stop();
});
test('retry-after errors retain access, respect rate limit and back off',async()=>{
 const h=harness(async()=>{throw Object.assign(Error('Rate limited'),{retryAfterSeconds:60});});
 await h.poller.check();assert.equal(h.displayed,baseline);assert.equal(h.scheduled.delay,60000);
 h.advance(60000);await h.poller.check();assert.equal(h.phases.at(-1),'pending');h.poller.stop();
});
test('unsuccessful and manual-review outcomes stop automatic polling and expose canonical current access',async()=>{
 for(const value of [operation({outcome:'unsuccessful',reason:'payment_failed',canRetryPayment:true}),operation({manualReviewRequired:true,reason:'operation_unresolved'})]){
  let calls=0;const h=harness(async()=>{calls++;return value;});await h.poller.check();
  assert.equal(h.stopped.phase,value.outcome==='unsuccessful'?'unsuccessful':'review');assert.equal(h.scheduled,undefined);
  await h.poller.check();assert.equal(calls,1);assert.equal(h.displayed,value.subscription);
 }
});
test('concurrent checks share a read and stopped verifiers ignore late completion',async()=>{
 let resolve,signal,calls=0;const h=harness(input=>{signal=input;calls++;return new Promise(done=>{resolve=done;});});
 const first=h.poller.check();assert.equal(first,h.poller.check());assert.equal(calls,1);h.poller.stop();assert.equal(signal.aborted,true);
 resolve(operation({outcome:'completed',subscription:verified}));await first;assert.equal(h.displayed,baseline);assert.equal(h.scheduled,undefined);
});
test('scheduled checks discover a reconciled payment without a manual refresh',async()=>{
 let calls=0;const h=harness(async()=>++calls===1?operation():operation({outcome:'completed',subscription:verified}));
 await h.poller.check();h.advance(2000);h.scheduled.callback();await Promise.resolve();assert.equal(h.displayed,verified);assert.equal(h.scheduled,undefined);
});

test('permanent operation errors stop polling for review instead of retrying forever',async()=>{
 for(const status of [400,401,403,404,410]){
   const h=harness(async()=>{throw Object.assign(Error('lookup rejected'),{status});});
   await h.poller.check();assert.equal(h.stopped.phase,'review');assert.equal(h.scheduled,undefined);
 }
});
