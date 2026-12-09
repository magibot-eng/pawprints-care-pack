// Run with node tools/account-tray-test.cjs. The configured app uses the
// installed Amplify SDK and an intercepted gateway. PAW_ACCOUNT_SHOTS may
// name an existing directory for screenshots of each handoff.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {chromium}=require(process.env.PAW_PLAYWRIGHT||'playwright');
const {build,mockGateway,origin,now,login}=require('./account-wire-test.cjs');

const guestKey='pawprints-demo-packs-v1';
const snapshot=page=>page.evaluate(()=>window.pawAccount.snapshot());
const guest=page=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)),guestKey);
const progress=page=>page.evaluate(()=>({
  active:window.pawShop.currentProgress(),
  draw:window.pawGetPackDraw().map(String),
  face:document.querySelector('.active-card')?.dataset.case,
  sealed:window.pawShop.remaining()
}));

async function onScreen(locator){
  await locator.waitFor();
  assert.ok(await locator.evaluate(el=>{
    const r=el.getBoundingClientRect(),style=getComputedStyle(el);
    return r.width>0&&r.height>0&&r.left>=-1&&r.top>=-1&&r.right<=innerWidth+1&&
      r.bottom<=innerHeight+1&&style.visibility==='visible'&&Number(style.opacity)>0;
  }),'Expected a visible control in the viewport: '+locator);
}

async function sealed(page,number){
  await page.waitForURL(/#rip$/);
  const selected=page.locator('#rail-items button[aria-pressed=true]');
  await selected.waitFor();
  assert.equal(await selected.getAttribute('aria-label'),'Pack '+number);
  await onScreen(page.locator('#pack:not(.torn)'));
  await onScreen(page.locator('#action:enabled'));
  assert.equal(await page.locator('.active-card').count(),0);
  assert.equal((await progress(page)).active,null);
}

// Exercise the picture itself. The wrapper may delegate pointer handling to
// the parent button, so use real mouse or touch coordinates inside the art.
async function chooseFourth(page,mobile){
  const picture=page.locator('#pack-tray-items button')
    .filter({hasText:/Pack 4$/}).locator('.mini-wrapper');
  await picture.scrollIntoViewIfNeeded();
  const r=await picture.boundingBox();
  assert.ok(r&&r.width>0&&r.height>0,'The tray needs visible artwork for pack 4');
  const x=r.x+r.width/2,y=r.y+r.height/2;
  if(mobile)await page.touchscreen.tap(x,y);
  else await page.mouse.click(x,y);
  await page.waitForURL(/#rip$/);
}

// Pause one committed reply at the gateway. While the user is looking at
// the lock message no other position should have been fetched or advanced.
async function whilePending(state,start,check){
  const entered=Promise.withResolvers(),release=Promise.withResolvers();
  let timer;
  state.holdReveal=()=>{
    state.holdReveal=null;
    entered.resolve();
    return release.promise;
  };
  try{
    await start();
    timer=setTimeout(()=>entered.reject(Error('Expected an intercepted reveal request')),10000);
    await entered.promise;
    const calls=state.revealCalls.slice();
    await check();
    assert.deepEqual(state.revealCalls,calls);
  }finally{
    clearTimeout(timer);
    state.holdReveal=null;
    release.resolve();
  }
}

async function exercise(browser,dir,width,signedIn){
  const mobile=width===390,mode=signedIn?'account':'guest';
  const failures=[],gateway=mockGateway(dir,failures,true,false,{quantity:4});
  const {state}=gateway;
  const context=await browser.newContext({
    viewport:{width,height:mobile?844:900},isMobile:mobile,hasTouch:mobile,
    reducedMotion:'reduce',serviceWorkers:'block'
  });
  try{
    await context.route('**/*',gateway.route);
    const page=await context.newPage();
    page.setDefaultTimeout(10000);
    page.on('pageerror',error=>failures.push(error));
    const click=selector=>mobile?page.tap(selector):page.click(selector);
    const shop=async()=>{
      await click('.leave-table');
      await page.locator('#pack-tray-items').waitFor();
    };
    const shot=async name=>{
      assert.ok(await page.evaluate(w=>document.documentElement.scrollWidth<=w,width),'Overflow at '+name);
      if(process.env.PAW_ACCOUNT_SHOTS){
        await page.screenshot({animations:'disabled',
          path:path.join(process.env.PAW_ACCOUNT_SHOTS,'tray-'+mode+'-'+width+'-'+name+'.png')});
      }
    };
    const locked=async name=>{
      await shop();
      await chooseFourth(page,mobile);
      const message=page.locator('#rail-status');
      await onScreen(message);
      assert.match(await message.innerText(),/before switching|when it finishes/i);
      assert.equal(await page.locator('#rail-items [aria-pressed=true]').count(),0);
      await shot(name);
    };

    await page.clock.setFixedTime(new Date(now));
    await page.goto(origin+'/?release=full-bleed'+(signedIn?'#profile':'#shop'));
    if(signedIn){
      await login(page);
      await click('.game-nav [data-screen=shop]');
    }
    await page.fill('#pack-quantity','4');
    await click('#purchase-packs button[type=submit]');
    assert.equal(await page.innerText('#checkout-total'),'C$20.00');
    await click('#place-order');
    if(signedIn){
      // The gateway deliberately drops the first order reply after commit.
      const retry=page.getByRole('button',{name:'Retry same order'});
      if(mobile)await retry.tap();else await retry.click();
    }
    await sealed(page,1);
    const issued=signedIn?(await snapshot(page)).packs:(await guest(page)).inventory;
    assert.equal(issued.length,4);
    const first=issued[0],fourth=issued[3];
    await click('#action');
    await page.locator('.active-card[data-card="0"]').waitFor();
    if(signedIn){
      await whilePending(state,()=>click('#action'),()=>locked('waiting-for-reveal'));
    }else await click('#action');
    await page.locator('.active-card[data-card="1"]').waitFor();
    const before=await progress(page);
    assert.equal(before.active.id,first.id);
    assert.equal(before.active.page,1);
    assert.equal(before.face,before.draw[1]);
    assert.equal(before.sealed,3);
    const score=()=>page.evaluate(signed=>signed?window.pawAccount.snapshot().points:window.pawCampaign.getSummary().points,signedIn);
    const points=await score();
    assert.equal(points,new Set(before.draw.slice(0,2)).size*20);
    if(signedIn)assert.deepEqual(state.revealCalls,[1,2]);

    await shop();
    await shot('shop');
    await chooseFourth(page,mobile);
    await sealed(page,4);
    await shot('sealed-four');
    await page.reload();
    await sealed(page,4);
    await shot('reloaded-four');
    assert.equal(await score(),points);
    if(signedIn){
      assert.deepEqual(state.revealCalls,[1,2]);
      assert.equal((await snapshot(page)).packs.find(row=>row.id===fourth.id).revealed_count,0);
      assert.deepEqual((await progress(page)).draw,[],'A sealed account pack cannot expose its draw');
    }else{
      assert.equal((await guest(page)).staged,fourth.id);
      assert.deepEqual((await progress(page)).draw,fourth.caseIds);
    }

    await shop();
    const resume=page.getByRole('button',{name:'Resume pack 1',exact:true});
    await resume.scrollIntoViewIfNeeded();
    await shot('resume-choice');
    const resumeFirst=()=>mobile?resume.tap():resume.click();
    if(signedIn){
      await whilePending(state,resumeFirst,()=>locked('waiting-for-restore'));
    }else await resumeFirst();
    await page.waitForURL(/#rip$/);
    await page.locator('.active-card[data-card="1"]').waitFor();
    assert.deepEqual(await progress(page),before,'Resume must preserve the pack, position and exact draw');
    assert.equal(await score(),points);
    await shot('resumed-one');
    if(signedIn){
      assert.equal(state.orderCalls,2,'Only the original request and its idempotent retry are expected');
      assert.equal((await snapshot(page)).orders.length,1);
      assert.deepEqual(state.packs.map(row=>row.revealed_count),[2,0,0,0]);
      assert.deepEqual(state.revealCalls,[1,2,1,2],'Resume may replay exactly the two known slots');
      assert.equal(state.collection.length,2);

      // Fail the second replay on a fresh page. The partially restored pack
      // stays locked until the explicit retry restores both known positions.
      state.timeoutPosition=2;
      await page.reload();
      const retry=page.getByRole('button',{name:'Retry restore',exact:true});
      await retry.waitFor();
      const failedCalls=state.revealCalls.slice();
      assert.deepEqual(failedCalls,[1,2,1,2,1,2]);
      await locked('retry-required');
      assert.deepEqual(state.revealCalls,failedCalls);
      await onScreen(retry);
      if(mobile)await retry.tap();else await retry.click();
      await page.locator('.active-card[data-card="1"]').waitFor();
      assert.deepEqual(await progress(page),before);
      assert.deepEqual(state.revealCalls,[...failedCalls,1,2]);
      assert.equal(state.orderCalls,2);
      assert.equal(await score(),points);
      await shot('retry-restored');
    }else{
      const restored=await guest(page);
      assert.equal(restored.inventory.length,4);
      assert.deepEqual(restored.inventory.map(row=>row.id),issued.map(row=>row.id));
      assert.deepEqual(restored.inventory.map(row=>row.opened),[true,false,false,false]);
      assert.deepEqual(restored.inventory.map(row=>row.caseIds),issued.map(row=>row.caseIds));
      assert.equal(state.orderCalls,0);
      assert.deepEqual(state.revealCalls,[]);
    }
    assert.deepEqual(failures,[]);
    console.log(width,mode,'four-pack order, pictured switch, sealed reload and exact two-card resume passed');
  }catch(error){
    console.error(width,mode,...failures);
    throw error;
  }finally{await context.close();}
}

(async()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'paw-account-tray-'));
  let browser;
  try{
    build(dir);
    browser=await chromium.launch({executablePath:process.env.PAW_CHROMIUM||undefined});
    for(const width of [1440,390]){
      await exercise(browser,dir,width,false);
      await exercise(browser,dir,width,true);
    }
  }finally{
    await browser?.close();
    fs.rmSync(dir,{recursive:true,force:true});
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
