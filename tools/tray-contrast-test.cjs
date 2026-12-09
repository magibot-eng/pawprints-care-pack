// Run after npm run build. Uses browser-local demo state only.
const assert=require('node:assert/strict'),path=require('node:path');
const {chromium}=require(process.env.PAW_PLAYWRIGHT||'playwright');
const base='https://paw-tray.test';
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.PAW_CHROMIUM||undefined});
 try{
  for(const width of [1366,390]) {
   const page=await browser.newPage({viewport:{width,height:width===390?844:768},reducedMotion:'reduce'});
   const errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.route(base+'/**',r=>r.fulfill({path:path.resolve('dist',new URL(r.request().url()).pathname.slice(1)||'index.html')}));
   await page.clock.setFixedTime(new Date('2026-12-09T00:30:00Z'));
   await page.goto(base);
   await page.fill('#pack-quantity','2');
   await page.getByRole('button',{name:'Review order'}).click();
   await page.getByRole('button',{name:'Confirm demo order'}).click();
   await page.waitForURL(/#rip$/);
   await page.locator('#action').click();
   await page.waitForSelector('.active-card');
   const old=await page.locator('.active-card').getAttribute('data-case');
   await page.locator('.leave-table').click();
   await page.locator('.pack-tray').waitFor();
   const contrast=await page.locator('.pack-tray').evaluate(el=>{
    const rgb=s=>s.match(/[0-9.]+/g).slice(0,3).map(x=>Number(x)/255);
    const Y=s=>rgb(s).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4).reduce((a,x,i)=>a+x*[.2126,.7152,.0722][i],0);
    const bg=Y(getComputedStyle(el).backgroundColor);
    return ['#tray-title','#tray-progress p','#resume-pack','.tray-pack-label'].map(s=>{
      const fg=Y(getComputedStyle(el.querySelector(s)).color);return (Math.max(bg,fg)+.05)/(Math.min(bg,fg)+.05);
    });
   });
   assert.ok(contrast.every(c=>c>=4.5),'Pack tray text contrast: '+contrast.map(x=>x.toFixed(2)).join(', '));
   await page.getByRole('button',{name:'Bring pack 2 forward'}).click();
   await page.waitForURL(/#rip$/);
   await page.locator('#pack').waitFor();assert.equal(await page.locator('.active-card').count(),0);
   await page.reload();await page.locator('#pack').waitFor();
   await page.locator('.leave-table').click();
   await page.getByRole('button',{name:'Resume pack 1'}).click();
   await page.waitForURL(/#rip$/);
   assert.equal(await page.locator('.active-card').getAttribute('data-case'),old);
   assert.deepEqual(errors,[]);console.log(width,'contrast '+contrast.map(c=>c.toFixed(1)).join('/')+', selected sealed pack visible, previous card resumes');await page.close();
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
