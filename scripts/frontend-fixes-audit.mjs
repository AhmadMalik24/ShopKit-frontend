import {writeFile,mkdir} from 'node:fs/promises';import {fileURLToPath} from 'node:url';const projectRoot=fileURLToPath(new URL('../',import.meta.url));
// All account/billing APIs are intercepted: this tests presentation and behavior,
// never owner authentication, Stripe payments or outbound sharing.
await mkdir(projectRoot+'artifacts',{recursive:true});
const state={plan:'pro',status:'active',stripeSubscriptionId:'sub_browser_test',stripeCustomerId:'cus_browser_test',currentPeriodEnd:new Date(Date.now()+30*86400000).toISOString(),trialEndsAt:null,cancelAtPeriodEnd:false,limits:{products:null},access:{canUseWorkspace:true,canManageProducts:true,canManageOrders:true,canManageCustomers:true,canManageStoreSettings:true,canAcceptOrders:true,canUseCustomDomain:true,canUseAnalytics:true,canManageAccount:true}};
const receipt={id:'in_browserTest',number:'TEST-2026-001',description:'Pro monthly subscription',status:'paid',currency:'usd',amountPaidCents:2900,totalCents:2900,subtotalCents:2900,createdAt:'2026-11-17T07:00:00Z',paidAt:'2026-11-17T07:00:00Z',storeName:'Browser Audit Store',customerName:'Test Owner',customerEmail:'owner@example.test',hostedInvoiceUrl:'https://invoice.stripe.com/i/browser-test',hasPdf:true,lines:[{description:'Pro monthly subscription',quantity:1,amountCents:2900}],linesHasMore:false};
const real={receipt,page:{invoices:[receipt],nextCursor:null}};
const plans={plans:[{id:'starter_trial',plan:'starter',name:'Starter trial',amountCents:0,currency:'usd',interval:null,trialDays:14,available:true,limits:{products:25},features:{analytics:false,customDomain:false}},{id:'growth_monthly',plan:'growth',name:'Growth',amountCents:1200,currency:'usd',interval:'month',trialDays:0,available:true,limits:{products:250},features:{analytics:false,customDomain:true}},{id:'pro_monthly',plan:'pro',name:'Pro',amountCents:2900,currency:'usd',interval:'month',trialDays:0,available:true,limits:{products:null},features:{analytics:true,customDomain:true}}]};
const target=await(await fetch('http://localhost:9223/json/new?about:blank',{method:'PUT'})).json();
const ws=new WebSocket(target.webSocketDebuggerUrl);await new Promise(r=>ws.addEventListener('open',r,{once:true}));let id=0;const pending=new Map();const runtimeErrors=[];const protocolErrors=[];const requests=[];let invoiceMode='real'; let draft={revision:0,blocks:[],pageMetadata:{pages:['Home page','Page 2']},published:false};let saveMode='lost';let operationMode='unsuccessful';let lastSave;let draftWrites=[];let subscriptionError=false;let catalogError=false;
function send(method,params={}){const n=++id;return new Promise((resolve,reject)=>{pending.set(n,{resolve,reject});ws.send(JSON.stringify({id:n,method,params}));});}
ws.addEventListener('message',event=>{const m=JSON.parse(event.data);if(m.id){const p=pending.get(m.id);pending.delete(m.id);if(p){if(m.error)p.reject(Error(m.error.message));else p.resolve(m.result);}return;}if(m.method==='Page.javascriptDialogOpening')void send('Page.handleJavaScriptDialog',{accept:true});if(m.method==='Runtime.exceptionThrown')runtimeErrors.push(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text);if(m.method==='Fetch.requestPaused')void(async()=>{
 const {requestId,request}=m.params;const path=new URL(request.url).pathname;requests.push({method:request.method,path});let data=[];let status=200;
 if(path.endsWith('/blocks/draft')&&request.method==='PUT'){
 const body=JSON.parse(request.postData);const key=Object.entries(request.headers).find(([name])=>name.toLowerCase()==='idempotency-key')?.[1];draftWrites.push({body:request.postData,key});
 if(saveMode==='invalid'){status=400;data=null;}
 else if(saveMode==='conflict'){status=409;data=null;}
 else {
 if(!lastSave){draft={revision:1,blocks:body.blocks.map((block,index)=>({...block,id:'server-block-'+index,position:index})),pageMetadata:body.pageMetadata,published:false};lastSave={draft,savedRevision:1,idMap:Object.fromEntries(draft.blocks.map(block=>[block.clientId,block.id])),idempotencyReplayed:false};}
 if(saveMode==='lost'){status=503;data=null;saveMode='retry';}else data={...lastSave,idempotencyReplayed:true};
 }
 }
 else if(request.method!=='GET'){status=403;data=null;}
 else if(path.endsWith('/auth/me'))data={user:{name:'UI Audit',email:'invoice-audit@example.test'},tenant:{name:'Postman Test Store',slug:'invoice-audit'}};
 else if(path.endsWith('/blocks/draft'))data=draft;
 else if(path.includes('/billing/operations/')&&operationMode==='missing'){status=404;data=null;}
 else if(path.includes('/billing/operations/'))data={operationId:'operation_test',subscriptionId:'sub_browser_test',outcome:operationMode==='review'?'pending':operationMode,manualReviewRequired:operationMode==='review',reason:operationMode==='unsuccessful'?'payment_failed':'subscription_verified',terminal:false,canRetryPayment:true,subscription:state,pollAfterSeconds:10};
 else if(path.endsWith('/billing/subscription')){data=state;if(subscriptionError){status=503;data=null;}}
 else if(path.endsWith('/products')&&catalogError){status=503;data=null;}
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
await wait(`!!document.querySelector('.builder-save')&&!document.body.innerText.includes('Loading your store…')`,'builder loaded');
await evaluate(`[...document.querySelectorAll('button')].find(b=>b.textContent.includes('Add your first section')).click()`);
await wait(`!!document.querySelector('.field-label input')`,'selected block');
await evaluate(`document.querySelector('button[aria-label="Undo"]').click()`);
await wait(`!![...document.querySelectorAll('button')].find(b=>b.textContent.includes('Add your first section'))`,'undo');
await evaluate(`document.querySelector('button[aria-label="Redo"]').click()`);
await wait(`!!document.querySelector('.canvas-block-wrap')`,'redo');
await evaluate(`document.querySelector('.canvas-block-wrap').click()`);
const setName=async value=>{await evaluate(`(()=>{const input=document.querySelector('.field-label input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,${JSON.stringify(value)});input.dispatchEvent(new Event('input',{bubbles:true}));})()`);await pause(100);};
await setName('Recover this banner');
await send('Page.navigate',{url:'http://localhost:3001/dashboard/store'});
await wait(`document.body.innerText.includes('Your unsaved edits were restored')`,'unsaved recovery');
await evaluate(`document.querySelector('.canvas-block-wrap').click()`);
await wait(`document.querySelector('.field-label input')?.value==='Recover this banner'`,'recovered name');
saveMode='invalid';await evaluate(`document.querySelector('.builder-save').click()`);
await wait(`document.body.innerText.includes('Correct them and save again')`,'validation failure');
await setName('Corrected banner');
if(await evaluate(`document.querySelector('.field-label input').value`)!=='Corrected banner')throw Error('Validation locked edits');
saveMode='lost';await evaluate(`document.querySelector('.builder-save').click()`);
await wait(`document.body.innerText.includes('Retry confirms the same saved request')`,'uncertain save');
await evaluate(`document.querySelector('.builder-save').click()`);
await wait(`document.querySelector('.builder-save').textContent.trim()==='Saved'`,'exact retry');
const writes=draftWrites.slice(-2);if(writes[0].key!==writes[1].key||writes[0].body!==writes[1].body)throw Error('Uncertain retry changed request');
await evaluate(`document.querySelector('.canvas-block-wrap').click()`);await setName('Unsaved after success');
if((await evaluate(`document.querySelector('.builder-save').textContent.trim()`))==='Saved')throw Error('Dirty edits still marked saved');
await evaluate(`document.querySelector('.page-add-button').click()`);
const names=await evaluate(`[...document.querySelectorAll('.page-list button')].map(b=>b.textContent.trim())`);
if(names.length!==new Set(names).size||!names.includes('Page 1')||!names.includes('Page 2'))throw Error('Page naming collision');
// Billing checks never submit payment and all reads are intercepted.
const marker=()=>evaluate(`sessionStorage.setItem('shopkit-pending-subscription:invoice-audit@example.test:invoice-audit',JSON.stringify({operationId:'operation_test',subscriptionId:'sub_browser_test',plan:'pro',startedAt:Date.now()}))`);
operationMode='review';await marker();await send('Page.navigate',{url:'http://localhost:3001/dashboard/billing'});
await wait(`document.body.innerText.includes('Payment needs review')`,'manual review');
const count=requests.filter(r=>r.path.includes('/billing/operations/')).length;
await evaluate(`window.dispatchEvent(new Event('focus'));document.dispatchEvent(new Event('visibilitychange'))`);await pause(600);
if(requests.filter(r=>r.path.includes('/billing/operations/')).length!==count)throw Error('Review restarted on focus');
operationMode='missing';await marker();await send('Page.navigate',{url:'http://localhost:3001/dashboard/billing'});
await wait(`document.body.innerText.includes('This payment could not be checked')`,'permanent lookup error');
await evaluate(`sessionStorage.removeItem('shopkit-pending-subscription:invoice-audit@example.test:invoice-audit')`);
await send('Page.navigate',{url:'http://localhost:3001/dashboard/products'});
await wait(`!!document.querySelector('.products-page')||!!document.querySelector('.catalog-page')`,'products');
subscriptionError=true;await evaluate(`window.dispatchEvent(new Event('focus'))`);
await wait(`document.body.innerText.includes('Showing recently verified access')`,'cached access warning');
if(!await evaluate(`!!document.querySelector('main')`))throw Error('Workspace removed by transient failure');
subscriptionError=false;catalogError=true;await send('Page.navigate',{url:'http://localhost:3001/dashboard/analytics'});
await wait(`document.body.innerText.includes('Product details:')`,'partial report error');
if(runtimeErrors.length||protocolErrors.length)throw Error(JSON.stringify({runtimeErrors,protocolErrors}));
const result={syntheticApis:true,undoRedo:true,unsavedRecovery:true,validationEditable:true,exactRetry:true,dirtyIndicator:true,uniquePageNames:true,reviewDoesNotResumeOnFocus:true,permanentLookupReview:true,cachedAccessWarning:true,catalogErrorVisible:true,runtimeErrors,protocolErrors};
await writeFile(projectRoot+'artifacts/frontend-fixes-browser.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result));await send('Browser.close');
