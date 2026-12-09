// Exercise a real peel with the configured SDK and intercepted fixture gateway.
// PAW_ACCOUNT_SHOTS optionally captures local evidence from the synthetic edition.
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {chromium}=require(process.env.PAW_PLAYWRIGHT||'playwright');
const {build,mockGateway,origin,now,login}=require('./account-wire-test.cjs');
const {externalCatalog}=require('./account-catalog-test.cjs');
async function exercise(browser,dir,width){
  const mobile=width===390,errors=[],fixture={...externalCatalog(),quantity:4};
  const ctx=await browser.newContext({viewport:{width,height:mobile?844:900},isMobile:mobile,hasTouch:mobile,
    reducedMotion:'no-preference',serviceWorkers:'block'});
  try{
    const gateway=mockGateway(dir,errors,true,true,fixture);
    await ctx.route('**/*',gateway.route);
    const p=await ctx.newPage();
    p.setDefaultTimeout(60000);
    p.on('pageerror',e=>errors.push(e));
    await p.clock.setFixedTime(new Date(now));
    const url=origin+'/?release=full-bleed';
    await p.goto(url+'#profile');
    await login(p);
    await p.goto(url+'#shop');
    await p.fill('#pack-quantity','4');
    await p.click('#purchase-packs button[type=submit]');
    await p.click('#place-order');
    await p.getByRole('button',{name:'Retry same order'}).click();
    await p.waitForURL(/#rip$/);
    await p.waitForFunction(()=>{
      const stage=document.querySelector('.stage'),canvas=stage.querySelector('.rip3d-canvas');
      return !stage.hasAttribute('data-awaiting-pack')&&canvas?.dataset.state==='sealed'&&
        getComputedStyle(canvas).visibility==='visible'&&!document.querySelector('#action').disabled&&
        !!window.pawRip3d?.getSeamBounds();
    });
    assert.deepEqual(gateway.state.revealCalls,[]);
    const cdp=await ctx.newCDPSession(p);
    async function drag(x,y,dx,dy){
      if(mobile){
        const touch=(type,touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
        await touch('touchStart',[{x,y}]);
        for(let n=1;n<=5;n++)await touch('touchMove',[{x:x+dx*n/5,y:y+dy*n/5}]);
        await touch('touchEnd',[]);
      }else{
        await p.mouse.move(x,y);await p.mouse.down();
        await p.mouse.move(x+dx,y+dy,{steps:8});await p.mouse.up();
      }
    }
    const seam=await p.evaluate(()=>window.pawRip3d.getSeamBounds());
    await drag(seam.right-18,(seam.top+seam.bottom)/2,-.75*(seam.right-seam.left),0);
    await p.waitForSelector('.active-card[data-card="0"]');
    await p.waitForFunction(()=>document.querySelector('.stage').dataset.rip3d==='ready'&&!document.querySelector('#action').disabled);
    assert.deepEqual(gateway.state.revealCalls,[1]);
    assert.deepEqual(await p.evaluate(()=>window.pawGetPackDraw()),[fixture.cards[0].source_case_id]);
    if(process.env.PAW_ACCOUNT_SHOTS)await p.screenshot({path:path.join(process.env.PAW_ACCOUNT_SHOTS,'webgl-'+width+'.png')});
    await p.click('.active-card');
    assert.equal(await p.getAttribute('#detail a[href]','href'),fixture.cards[0].source_url);
    assert.equal(await p.evaluate(()=>document.querySelector('#detail .printed img').src===document.querySelector('.active-card .face img').src),true);
    await p.click('#close');
    await p.waitForSelector('#inspect',{state:'hidden'});
    const box=await p.locator('.active-card').boundingBox();
    await drag(box.x+box.width/2,box.y+box.height*.32,0,box.height*.65);
    await p.waitForSelector('.active-card[data-card="1"]');
    assert.deepEqual(gateway.state.revealCalls,[1,2]);
    assert.deepEqual(await p.evaluate(()=>window.pawGetPackDraw()),fixture.cards.slice(0,2).map(row=>row.source_case_id));
    await p.click('.leave-table');
    const fourth=p.getByRole('button',{name:'Bring pack 4 forward'});
    if(mobile)await fourth.tap();else await fourth.click();
    async function checkFourth(){
      await p.waitForURL(/#rip$/);
      await p.waitForFunction(()=>{
        const canvas=document.querySelector('.rip3d-canvas');
        return canvas?.dataset.state==='sealed'&&getComputedStyle(canvas).visibility==='visible'&&
          !!window.pawRip3d?.getSeamBounds()&&document.querySelector('#rail-items [aria-pressed=true]')?.getAttribute('aria-label')==='Pack 4';
      });
      assert.deepEqual(gateway.state.revealCalls,[1,2]);
      assert.equal(gateway.state.packs[3].revealed_count,0);
    }
    await checkFourth();
    if(process.env.PAW_ACCOUNT_SHOTS)await p.screenshot({path:path.join(process.env.PAW_ACCOUNT_SHOTS,'webgl-four-'+width+'.png')});
    await p.reload();await checkFourth();
    await p.click('.leave-table');
    await p.getByRole('button',{name:'Resume pack 1',exact:true}).click();
    await p.waitForSelector('.active-card[data-card="1"]');
    assert.deepEqual(await p.evaluate(()=>window.pawGetPackDraw()),fixture.cards.slice(0,2).map(row=>row.source_case_id));
    assert.deepEqual(gateway.state.revealCalls,[1,2,1,2]);
    assert.deepEqual(errors,[]);
    console.log(width,'WebGL peel, external print inspection drag, pack 4 staging, reload and resume passed');
  }catch(error){
    const page=ctx.pages()[0];
    if(page){
      console.error(width,await page.evaluate(()=>({
        route:location.hash,canvas:document.querySelector('.rip3d-canvas')?.dataset.state,
        seam:window.pawRip3d?.getSeamBounds(),hint:document.querySelector('#hint')?.textContent,
        face:document.querySelector('.active-card')?.dataset.card,
        active:document.activeElement?.id,accountError:window.pawAccount?.snapshot().error
      })).catch(()=>null),errors);
      if(process.env.PAW_ACCOUNT_SHOTS)await page.screenshot({path:path.join(process.env.PAW_ACCOUNT_SHOTS,'webgl-failure-'+width+'.png')}).catch(()=>{});
    }
    throw error;
  }finally{await ctx.close();}
}
(async()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'paw-catalog-webgl-'));
  let browser;
  try{
    build(dir);
    browser=await chromium.launch({executablePath:process.env.PAW_CHROMIUM||undefined,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
    for(const width of [390,1440])await exercise(browser,dir,width);
  }finally{await browser?.close();fs.rmSync(dir,{recursive:true,force:true});}
})().catch(error=>{console.error(error);process.exitCode=1;});
