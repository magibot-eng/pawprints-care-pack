const assert=require('node:assert/strict');
const {resolve}=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require(process.env.PAW_PLAYWRIGHT||'playwright');
// PAW_PRIVATE=1 node tools/rip-layout-test.cjs uses the local private build.
const privateMode=process.env.PAW_PRIVATE==='1';
const target=privateMode?pathToFileURL(resolve('private-review/index.html')).href:
  process.env.PAW_URL||pathToFileURL(resolve('dist/index.html')).href;
(async()=>{
  for(const width of [1366,390]){
    const browser=await chromium.launch({executablePath:process.env.PAW_CHROMIUM||undefined,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
    try{
      const page=await browser.newPage({viewport:{width,height:width===390?844:768},isMobile:width===390,hasTouch:width===390,reducedMotion:'no-preference'});
      const errors=[];page.on('pageerror',e=>errors.push(e.message));
      await page.clock.setFixedTime(new Date('2026-12-08T21:35:00Z'));
      await page.goto(target);
      assert.equal(await page.locator('body').getAttribute('data-screen'),'shop');
      assert.equal(await page.locator('#rip-view').isVisible(),false);
      // Shop layout and standings can change independently of the rip.
      // Check the actual entry controls and viewport instead of a column ratio.
      await page.locator('#purchase-packs button[type=submit]').waitFor();
      await page.waitForFunction(()=>document.documentElement.scrollWidth<=innerWidth);
      await page.locator('#quantity-more').click();
      await page.locator('#purchase-packs button[type=submit]').click();
      assert.match(page.url(),/#checkout$/);
      assert.equal(await page.evaluate(()=>window.pawShop.remaining()),0);
      await page.goBack();
      await page.locator('#pack-quantity').waitFor();
      assert.equal(await page.locator('#pack-quantity').inputValue(),'2');
      await page.locator('#purchase-packs button[type=submit]').click();
      await page.locator('#place-order').click();
      await page.waitForURL(/#rip$/);
      assert.equal(await page.evaluate(()=>window.pawShop.remaining()),2);
      assert.equal(await page.evaluate(()=>document.activeElement.id),'action');
      await page.reload();
      const rail=page.locator('#rail-items button');
      await rail.last().waitFor();
      assert.equal(await rail.count(),2);
      assert.equal(await page.evaluate(()=>window.pawShop.remaining()),2);
      // Exercise the public staging API during the active campaign, with
      // two paid packs in storage. Keyboard practice cannot consume either.
      const summary=()=>page.evaluate(()=>{
        const {points,cardCount}=window.pawCampaign.getSummary();
        return {points,cardCount,sealed:window.pawShop.remaining()};
      });
      const catalog=await page.evaluate(()=>JSON.parse(document.querySelector('#story-data').textContent).rows.map(row=>String(row.id)));
      assert(catalog.length>5 && new Set(catalog).size===catalog.length);
      const verifyDraw=async()=>{
        const ids=await page.evaluate(()=>window.pawGetPackDraw().map(String));
        assert.equal(ids.length,5);
        // Draws allow repeated cases; all five slots must belong to the roster.
        assert(ids.every(id=>catalog.includes(id)));
        assert.equal(await page.locator('.active-card[data-card="0"]').getAttribute('data-case'),ids[0]);
        return ids;
      };
      const beforePractice=await summary();
      await page.evaluate(()=>window.pawStagePractice());
      await page.locator('#action:enabled').waitFor();
      assert.equal(await page.evaluate(()=>document.activeElement.id),'action');
      assert.equal(await page.locator('.active-card').count(),0);
      await page.keyboard.press('Enter');
      await page.locator('.active-card[data-card="0"]').waitFor();
      await verifyDraw();
      assert.equal((await page.textContent('#tally')).trim(),'0 of '+catalog.length);
      assert.deepEqual(await summary(),beforePractice);
      await page.reload();
      await rail.last().click();
      assert.equal(await page.evaluate(()=>document.activeElement.id),'action');
      assert.match(page.url(),/#rip$/);
      assert.equal(await page.locator('#shop-view').isVisible(),false);
      const open=await page.locator('.stage').evaluate(el=>{const c=getComputedStyle(el),e=getComputedStyle(el,'::before');return {width:el.getBoundingClientRect().width,viewport:innerWidth,border:c.borderRadius,frame:e.content};});
      assert.equal(open.border,'0px');assert.equal(open.frame,'none');assert.ok(open.width>=open.viewport-4);
      await page.waitForSelector('[data-rip3d=ready] canvas',{state:'attached',timeout:60000});
      assert.equal(await page.locator('[data-rip3d=ready] canvas').count(),1);
      const seam=await page.waitForFunction(()=>window.pawRip3d?.getSeamBounds?.()).then(h=>h.jsonValue());
      const point={x:seam.right-16,y:(seam.top+seam.bottom)/2};
      if(width>400){
        await page.mouse.move(point.x,point.y);
        await page.mouse.down();
        await page.mouse.move(point.x-22,point.y,{steps:5});
        await page.mouse.up();
        assert.equal(await page.locator('.active-card').count(),0);
        const retry=await page.evaluate(()=>window.pawRip3d.getSeamBounds());
        const x=retry.right-16,y=(retry.top+retry.bottom)/2;
        await page.mouse.move(x,y);await page.mouse.down();
        await page.mouse.move(x-(retry.right-retry.left)*.7,y-8,{steps:12});await page.mouse.up();
      }else{
        const cdp=await page.context().newCDPSession(page);
        await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]});
        for(let i=1;i<=7;i++)await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:point.x-i*(seam.right-seam.left)*.1,y:point.y-5}]});
        await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      }
      const front=page.locator('.active-card[data-card="0"]'),dialog=page.locator('#inspect[open]');
      // First intentional input on the revealed front, before any flip.
      if(width===390)await front.tap();else await front.click();
      await dialog.waitFor();
      assert(await page.evaluate(()=>document.querySelector('#detail .printed img').src===document.querySelector('.active-card .face img').src),'Inspector must preserve the revealed print');
      await page.keyboard.press('Escape');
      await dialog.waitFor({state:'hidden'});
      assert(await front.isVisible());
      const draw=await verifyDraw();
      assert.equal((await page.textContent('#tally')).trim(),'1 of '+catalog.length);
      const paid=await summary();
      assert.equal(paid.sealed,1);
      assert.equal(paid.cardCount,beforePractice.cardCount+1);
      assert(paid.points>beforePractice.points);
      await page.reload();
      await front.waitFor();
      assert.deepEqual(await verifyDraw(),draw);
      assert.deepEqual(await summary(),paid);
      const body=await page.locator('body').getAttribute('data-screen');
      assert.equal(body,'rip');
      assert.deepEqual(errors,[]);
      console.log(width,'shop entry, viewport, full bleed, WebGL, purchase and first inspection passed');
    }finally{await browser.close()}
  }
})().catch(e=>{console.error(e);process.exitCode=1});
