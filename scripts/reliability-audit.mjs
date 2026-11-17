import {writeFile,mkdir} from 'node:fs/promises';import {fileURLToPath} from 'node:url';const projectRoot=fileURLToPath(new URL('../',import.meta.url));
// All account/billing APIs are intercepted: this tests presentation and behavior,
// never owner authentication, Stripe payments or outbound sharing.
await mkdir(projectRoot+'artifacts',{recursive:true});
const state={plan:'pro',status:'active',stripeSubscriptionId:'sub_browser_test',stripeCustomerId:'cus_browser_test',currentPeriodEnd:new Date(Date.now()+30*86400000).toISOString(),trialEndsAt:null,cancelAtPeriodEnd:false,limits:{products:null},access:{canUseWorkspace:true,canManageProducts:true,canManageOrders:true,canManageCustomers:true,canManageStoreSettings:true,canAcceptOrders:true,canUseCustomDomain:true,canUseAnalytics:true,canManageAccount:true}};
const receipt={id:'in_browserTest',number:'TEST-2026-001',description:'Pro monthly subscription',status:'paid',currency:'usd',amountPaidCents:2900,totalCents:2900,subtotalCents:2900,createdAt:'2026-11-17T07:00:00Z',paidAt:'2026-11-17T07:00:00Z',storeName:'Browser Audit Store',customerName:'Test Owner',customerEmail:'owner@example.test',hostedInvoiceUrl:'https://invoice.stripe.com/i/browser-test',hasPdf:true,lines:[{description:'Pro monthly subscription',quantity:1,amountCents:2900}],linesHasMore:false};
const real={receipt,page:{invoices:[receipt],nextCursor:null}};
const plans={plans:[{id:'starter_trial',plan:'starter',name:'Starter trial',amountCents:0,currency:'usd',interval:null,trialDays:14,available:true,limits:{products:25},features:{analytics:false,customDomain:false}},{id:'growth_monthly',plan:'growth',name:'Growth',amountCents:1200,currency:'usd',interval:'month',trialDays:0,available:true,limits:{products:250},features:{analytics:false,customDomain:true}},{id:'pro_monthly',plan:'pro',name:'Pro',amountCents:2900,currency:'usd',interval:'month',trialDays:0,available:true,limits:{products:null},features:{analytics:true,customDomain:true}}]};
const target=await(await fetch('http://localhost:9223/json/new?about:blank',{method:'PUT'})).json();
const ws=new WebSocket(target.webSocketDebuggerUrl);await new Promise(r=>ws.addEventListener('open',r,{once:true}));let id=0;const pending=new Map();const runtimeErrors=[];const protocolErrors=[];const requests=[];let invoiceMode='real'; let draft={revision:0,blocks:[],pageMetadata:{},published:false};let saveMode='lost';let operationMode='unsuccessful';let lastSave;let draftWrites=[];let conflictWrites=0;
function send(method,params={}){const n=++id;return new Promise((resolve,reject)=>{pending.set(n,{resolve,reject});ws.send(JSON.stringify({id:n,method,params}));});}
ws.addEventListener('message',event=>{const m=JSON.parse(event.data);if(m.id){const p=pending.get(m.id);pending.delete(m.id);if(p){if(m.error)p.reject(Error(m.error.message));else p.resolve(m.result);}return;}if(m.method==='Runtime.exceptionThrown')runtimeErrors.push(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text);if(m.method==='Fetch.requestPaused')void(async()=>{
 const {requestId,request}=m.params;const path=new URL(request.url).pathname;requests.push({method:request.method,path});let data=[];let status=200;
 if(path.endsWith('/blocks/draft')&&request.method==='PUT'){
 const body=JSON.parse(request.postData);const key=Object.entries(request.headers).find(([name])=>name.toLowerCase()==='idempotency-key')?.[1];draftWrites.push({body:request.postData,key});
 if(saveMode==='conflict'){status=409;data=null;conflictWrites++;}
 else {
 if(!lastSave){draft={revision:1,blocks:body.blocks.map((block,index)=>({...block,id:'server-block-'+index,position:index})),pageMetadata:body.pageMetadata,published:false};lastSave={draft,savedRevision:1,idMap:Object.fromEntries(draft.blocks.map(block=>[block.clientId,block.id])),idempotencyReplayed:false};}
 if(saveMode==='lost'){status=503;data=null;saveMode='retry';}else data={...lastSave,idempotencyReplayed:true};
 }
 }
 else if(request.method!=='GET'){status=403;data=null;}
 else if(path.endsWith('/auth/me'))data={user:{name:'UI Audit',email:'invoice-audit@example.test'},tenant:{name:'Postman Test Store',slug:'invoice-audit'}};
 else if(path.endsWith('/blocks/draft'))data=draft;
 else if(path.includes('/billing/operations/'))data={operationId:'operation_test',subscriptionId:'sub_browser_test',outcome:operationMode,reason:operationMode==='unsuccessful'?'payment_failed':'subscription_verified',terminal:false,canRetryPayment:true,subscription:state,pollAfterSeconds:10};
 else if(path.endsWith('/billing/subscription'))data=state;
 else if(path.endsWith('/billing/plans'))data=plans;
 else if(path.endsWith('/billing/invoices')){if(invoiceMode==='error'){status=503;data=null;}else data=invoiceMode==='empty'?{invoices:[],nextCursor:null}:real.page;}
 else if(path.includes('/billing/invoices/'))data=real.receipt;
 else if(path.endsWith('/stripe/wallet'))data={balanceCents:991900};
 else if(path.endsWith('/tenants/me'))data={id:'audit',name:'Postman Test Store',slug:'invoice-audit',primary_color:'#0f766e',secondary_color:'#55DBE1',custom_domain:null};
 await send('Fetch.fulfillRequest',{requestId,responseCode:status,responseHeaders:[{name:'Content-Type',value:'application/json'}],body:Buffer.from(JSON.stringify({success:status===200,data,code:status===409?'draft_revision_conflict':undefined,error:status===200?null:status===409?'Draft revision conflict':'Temporary invoice service error'})).toString('base64')});
 })().catch(error=>{if(!error.message.includes('Invalid InterceptionId'))protocolErrors.push(error.message);});});
const evaluate=async expression=>{const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;};
const pause=ms=>new Promise(r=>setTimeout(r,ms));
async function wait(expression,label){for(let i=0;i<60;i++){if(await evaluate(`document.body && (${expression})`))return;await pause(250);}await writeFile('/tmp/shopkit-browser-audit-failure.json',JSON.stringify({label,body:await evaluate('document.body?.innerText'),requests:requests.slice(-20),runtimeErrors,protocolErrors}));throw Error('Timed out: '+label);}
await send('Page.enable');await send('Runtime.enable');await send('Emulation.setTimezoneOverride',{timezoneId:'Asia/Karachi'});await send('Emulation.setDeviceMetricsOverride',{width:1440,height:1100,deviceScaleFactor:1,mobile:false});await send('Fetch.enable',{patterns:[{urlPattern:'http://localhost:3001/api/v1/*',requestStage:'Request'}]});

await send('Page.navigate',{url:'http://localhost:3001/dashboard/store'});
await wait(`!!document.querySelector('.builder-save') && !document.body.innerText.includes('Loading your store…')`,'builder');
await evaluate(`[...document.querySelectorAll('button')].find(b=>b.textContent.includes('Add your first section')).click()`);
await wait(`!!document.querySelector('.field-label input')`,'selected block');
await evaluate(`(()=>{const input=document.querySelector('.field-label input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'My retained banner');input.dispatchEvent(new Event('input',{bubbles:true}));})()`);
await evaluate(`document.querySelector('.builder-save').click()`);
await wait(`document.body.innerText.includes('Retry confirms the same saved request')`,'uncertain save');
await evaluate(`document.querySelector('.builder-save').click()`);
await wait(`document.querySelector('.builder-save').textContent.trim()==='Saved'`,'retry saved');
if(draftWrites.length!==2||draftWrites[0].key!==draftWrites[1].key||draftWrites[0].body!==draftWrites[1].body)throw Error('Retry did not retain exact key/body');
if(draft.blocks[0].config._builderName!=='My retained banner')throw Error('Block name was lost');
await send('Page.navigate',{url:'http://localhost:3001/dashboard/store'});
await wait(`!!document.querySelector('.canvas-block-wrap')&&!document.body.innerText.includes('Loading your store…')`,'saved draft reload');
await evaluate(`document.querySelector('.canvas-block-wrap').click()`);
await wait(`document.querySelector('.field-label input')?.value==='My retained banner'`,'name restored');
saveMode='conflict';
await evaluate(`document.querySelector('.builder-save').click()`);
await wait(`document.body.innerText.includes('Your local edits are retained')`,'conflict shown');
if(conflictWrites!==1)throw Error('Conflict auto-retried');
const liveWrites=requests.filter(r=>r.method!=='GET'&&!r.path.endsWith('/blocks/draft'));
if(liveWrites.length)throw Error('Unexpected live write');
await evaluate(`sessionStorage.setItem('shopkit-pending-subscription:invoice-audit@example.test:invoice-audit',JSON.stringify({operationId:'operation_test',subscriptionId:'sub_browser_test',plan:'pro',startedAt:Date.now()}))`);
await send('Page.navigate',{url:'http://localhost:3001/dashboard/billing'});
await wait(`document.body.innerText.includes('Payment was not verified (payment failed)')`,'unsuccessful payment');
const count=requests.filter(r=>r.path.includes('/billing/operations/')).length;
await pause(700);
if(requests.filter(r=>r.path.includes('/billing/operations/')).length!==count)throw Error('Failure kept polling');
operationMode='completed';
await evaluate(`sessionStorage.setItem('shopkit-pending-subscription:invoice-audit@example.test:invoice-audit',JSON.stringify({operationId:'operation_test',subscriptionId:'sub_browser_test',plan:'pro',startedAt:Date.now()}))`);
await send('Page.navigate',{url:'http://localhost:3001/dashboard/billing'});
await wait(`document.body.innerText.includes('Payment verified successfully')`,'completed payment');
if(runtimeErrors.length||protocolErrors.length)throw Error(JSON.stringify({runtimeErrors,protocolErrors}));
const result={syntheticApis:true,exactDraftRetry:true,nameRestored:true,revisionConflict:true,noLiveWrites:true,unsuccessfulPaymentStops:true,completedPayment:true,runtimeErrors,protocolErrors};
await writeFile(projectRoot+'artifacts/reliability-integration-browser.json',JSON.stringify(result,null,2));
console.log(JSON.stringify(result));await send('Browser.close');
