// Exercise the actual shop, rip and profile against the intercepted Amplify SDK.
// Set PAW_ACCOUNT_SHOTS to an existing local folder for optional UI evidence.
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {chromium}=require(process.env.PAW_PLAYWRIGHT||'playwright');
const {build,mockGateway,origin,email,now,uuid}=require('./account-wire-test.cjs');
async function exercise(browser,dir,width,duplicate){
  const failures=[],gateway=mockGateway(dir,failures,true,duplicate),mobile=width===390;
  const ctx=await browser.newContext({viewport:{width,height:mobile?844:900},isMobile:mobile,hasTouch:mobile,
    reducedMotion:'reduce',serviceWorkers:'block'});
  await ctx.route('**/*',gateway.route);
  const p=await ctx.newPage();
  p.setDefaultTimeout(15000);
  p.on('pageerror',e=>failures.push(e));
  const go=route=>p.goto(origin+'/?release=full-bleed#'+route);
  const snapshot=()=>p.evaluate(()=>window.pawAccount.snapshot());
  const shot=async name=>{
    assert.ok(await p.evaluate(w=>document.documentElement.scrollWidth<=w,width),'Overflow at '+name);
    if(process.env.PAW_ACCOUNT_SHOTS)await p.screenshot({fullPage:true,path:path.join(process.env.PAW_ACCOUNT_SHOTS,name+width+(duplicate?'-duplicates':'')+'.png')});
  };
  try{
    await p.clock.setFixedTime(new Date(now));
    await go('profile');
    await p.waitForSelector('#paw-email');
    await shot('signin');
    await p.fill('#paw-email',email);await p.click('#paw-send button');
    await p.fill('#paw-otp','000000');await p.click('#paw-verify button[type=submit]');
    await p.locator('.paw-account-feedback[data-tone=error]').waitFor();
    await p.fill('#paw-otp','123456');await p.click('#paw-verify button[type=submit]');
    await p.waitForSelector('#paw-name');
    assert.equal(await p.isChecked('#paw-consent input'),false);
    await go('shop');await p.fill('#pack-quantity','2');
    await p.click('#purchase-packs button[type=submit]');await p.click('#place-order');
    await p.getByRole('button',{name:'Retry same order'}).waitFor();
    await p.click('#place-order');await p.waitForURL(/#rip$/);
    assert.equal(gateway.state.orderCalls,2);
    assert.equal((await snapshot()).orders.length,1);
    assert.equal(await p.locator('#rail-items button').count(),2);
    assert.deepEqual(gateway.state.revealCalls,[]);
    await p.click('#action');await p.waitForSelector('.active-card[data-card="0"]');
    assert.equal((await snapshot()).points,20);
    await p.reload();await p.waitForSelector('.active-card[data-card="0"]');
    assert.ok(gateway.state.revealCalls.every(n=>n===1));
    assert.equal((await snapshot()).points,20);
    for(let i=1;i<5;i++){
      await p.click('#action');await p.waitForSelector('.active-card[data-card="'+i+'"]');
      if(duplicate&&i===2){
        await p.reload();
        await p.waitForSelector('.active-card[data-card="2"]');
        assert.equal((await snapshot()).points,40);
      }
    }
    if(await p.locator('#action').isVisible())await p.click('#action');
    await p.waitForSelector('#recap');
    const unique=duplicate?3:5;
    assert.equal((await snapshot()).points,unique*20);
    const sequence=await p.locator('#grid [data-case]').evaluateAll(nodes=>nodes.map(el=>el.dataset.case));
    assert.equal(sequence.length,5);
    assert.equal(new Set(sequence).size,unique);
    if(duplicate)assert.deepEqual(sequence,[sequence[0],sequence[1],sequence[0],sequence[3],sequence[0]]);
    const shares=await p.locator('#amounts li').evaluateAll(nodes=>nodes.map(el=>[el.dataset.case,el.querySelector('b').textContent]));
    assert.deepEqual(shares,[...new Set(sequence)].map(id=>[id,'C$'+sequence.filter(x=>x===id).length]));
    await shot('recap');
    await go('collection');
    await p.waitForFunction(n=>document.querySelectorAll('#grid [data-case]').length===n,unique);
    await shot('binder');
    await go('profile');await p.click('#paw-account details summary');
    await p.click('[data-replay="'+uuid(4)+'"]');
    await p.waitForFunction(()=>document.querySelectorAll('.account-replay li').length===5);
    assert.equal(gateway.state.packs[1].revealed_count,0);
    assert.equal((await snapshot()).collection.length,unique);
    const replay=await p.locator('.account-replay li').allInnerTexts();
    for(const [i,text] of replay.entries()){
      assert.ok(text.startsWith((i+1)+'. '));
      assert.match(text,/C\$1 demo share/);
      assert.ok(text.endsWith((duplicate&&[2,4].includes(i)?0:20)+' pts'));
    }
    assert.equal((await snapshot()).points,unique*20);
    await shot('history');
    await p.click('#paw-signout');await p.waitForSelector('#paw-email');
    assert.equal(await p.locator('[data-replay]').count(),0);
    assert.equal(await p.evaluate(()=>window.pawShop.remaining()),0);
    assert.equal((await snapshot()).points,0);
    assert.deepEqual(failures,[]);
    console.log(width,duplicate?'repeated positions':'distinct positions','real SDK shop retry, sealed handoff, resume, five reveals, recap, history, sign-out and layout passed');
  }catch(e){console.error(...failures);throw e;}finally{await ctx.close();}
}
(async()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'paw-account-ui-'));
  let browser;
  try{
    build(dir);
    browser=await chromium.launch({executablePath:process.env.PAW_CHROMIUM||undefined});
    const cases=process.argv.includes('--duplicates')?[true]:[false,true];
    for(const duplicate of cases)for(const width of [1440,390])await exercise(browser,dir,width,duplicate);
  }finally{await browser?.close();fs.rmSync(dir,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1;});
