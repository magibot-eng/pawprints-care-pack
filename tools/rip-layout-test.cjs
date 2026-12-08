const assert=require('node:assert/strict');
const {resolve}=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require(process.env.PAW_PLAYWRIGHT||'playwright');
const target=process.env.PAW_URL||pathToFileURL(resolve('dist/index.html')).href;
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
      const columns=await page.locator('.landing-layout').evaluate(el=>Array.from(el.children,r=>r.getBoundingClientRect().toJSON()));
      if(width>400){
        assert.ok(columns[0].width>columns[1].width*1.9);
        assert.ok(columns[0].width<columns[1].width*2.1);
      }else assert.ok(columns[1].top>=columns[0].bottom-1);
      assert.match(await page.locator('#landing-time').textContent(),/remaining/);
      assert.notEqual(await page.locator('#landing-board').textContent(),'');
      assert.equal(await page.getByText('Listing is not a claim of current need',{exact:false}).count(),0);
      await page.waitForFunction(()=>document.documentElement.scrollWidth<=innerWidth);
      await page.locator('#quantity-more').click();
      await page.locator('#purchase-packs button[type=submit]').click();
      assert.match(page.url(),/#checkout$/);
      assert.equal(await page.locator('#pack-tray-count').textContent(),'0');
      await page.locator('#checkout-back').click();
      await page.waitForURL(/#shop$/);
      assert.equal(await page.locator('#pack-quantity').inputValue(),'2');
      await page.locator('#purchase-packs button[type=submit]').click();
      await page.locator('#place-order').click();
      await page.locator('#order-receipt').waitFor();
      assert.equal(await page.locator('#pack-tray-count').textContent(),'2');
      await page.reload();
      await page.locator('#order-receipt').waitFor();
      assert.equal(await page.locator('#pack-tray-count').textContent(),'2');
      await page.locator('#order-tray-link').click();
      await page.locator('.tray-pack').last().waitFor();
      await page.locator('.tray-pack').last().click();
      assert.match(page.url(),/#rip$/);
      assert.equal(await page.locator('#shop-view').isVisible(),false);
      const open=await page.locator('.stage').evaluate(el=>{const c=getComputedStyle(el),e=getComputedStyle(el,'::before');return {width:el.getBoundingClientRect().width,viewport:innerWidth,border:c.borderRadius,frame:e.content};});
      assert.equal(open.border,'0px');assert.equal(open.frame,'none');assert.ok(open.width>=open.viewport-4);
      await page.waitForSelector('[data-rip3d=ready] canvas',{state:'attached',timeout:15000});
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
      await page.locator('.active-card').waitFor();
      await page.locator('.active-card').click({timeout:15000});
      assert.equal(await page.locator('#inspect').evaluate(x=>x.open),true);
      await page.locator('#back').click();
      const body=await page.locator('body').getAttribute('data-screen');
      assert.equal(body,'rip');
      assert.deepEqual(errors,[]);
      console.log(width,'landing columns, mobile overflow, full bleed, real WebGL, purchase and reveal passed');
    }finally{await browser.close()}
  }
})().catch(e=>{console.error(e);process.exitCode=1});
