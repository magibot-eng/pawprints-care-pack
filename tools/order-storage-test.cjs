const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {chromium}=require(process.env.PAW_PLAYWRIGHT||'playwright');
const key='pawprints-demo-packs-v1';
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.PAW_CHROMIUM||undefined,args:['--no-sandbox']});
 try{
  const ctx=await browser.newContext({reducedMotion:'reduce'});
  await ctx.route('https://pawprints-local.test/**',route=>route.fulfill({contentType:'text/html',body:readFileSync('dist/index.html','utf8')}));
  const a=await ctx.newPage(),b=await ctx.newPage();
  for(const p of [a,b]){await p.clock.setFixedTime(new Date('2026-12-08T21:36:00Z'));await p.goto('https://pawprints-local.test/')}
  await a.evaluate(k=>localStorage.setItem(k,JSON.stringify({inventory:Array.from({length:132},(_,i)=>({id:'sample-'+i,number:i+1,opened:false})),active:null,draft:null,receipt:null})),key);
  await b.waitForFunction(()=>document.querySelector('#pack-tray-count').textContent==='132');
  await a.reload();
  assert.equal(await a.locator('#pack-tray-count').textContent(),'132');
  await a.locator('#purchase-packs button[type=submit]').press('Enter');
  await a.locator('#checkout-heading').waitFor();
  await a.waitForFunction(()=>document.activeElement?.id==='checkout-heading');
  await a.locator('#place-order').click();
  await a.locator('#order-receipt').waitFor();
  await b.waitForFunction(()=>document.querySelector('#pack-tray-count').textContent==='133');
  await a.reload();
  assert.equal(await a.locator('#pack-tray-count').textContent(),'133');
  console.log('Order focus, same-origin tab synchronization, and 133-pack reload passed');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
