const assert=require('node:assert/strict');

const {chromium}=require(process.env.PAW_PLAYWRIGHT||'playwright');
const key='pawprints-demo-packs-v1';
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.PAW_CHROMIUM||undefined,args:['--no-sandbox']});
 try{
  const ctx=await browser.newContext({reducedMotion:'reduce'});
  await ctx.route('https://pawprints-local.test/**',route=>route.fulfill({path:new URL(route.request().url()).pathname==='/rip3d.js'?'dist/rip3d.js':'dist/index.html'}));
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
  await a.waitForURL(/#rip$/);
  const staged=a.locator('#rail-items button[aria-pressed=true]');
  await staged.waitFor();
  assert.match(await staged.innerText(),/Pack 133/);
  assert.equal(await a.locator('#action').isEnabled(),true);
  assert.equal(await a.locator('#checkout-view').isVisible(),false);
  await b.waitForFunction(()=>document.querySelector('#pack-tray-count').textContent==='133');
  await a.reload();
  assert.equal(await a.locator('#pack-tray-count').textContent(),'133');
  await staged.waitFor();
  assert.match(await staged.innerText(),/Pack 133/);
  await a.waitForFunction(()=>{
    const item=document.querySelector('#rail-items button[aria-pressed=true]').getBoundingClientRect();
    const list=document.querySelector('#rail-items').getBoundingClientRect();
    return item.top>=list.top-1&&item.bottom<=list.bottom+1;
  });
  console.log('Direct handoff, same-origin synchronization and visible staged pack after 133-pack reload passed');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
