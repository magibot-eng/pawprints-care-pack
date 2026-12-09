// From a fresh clone: npm ci; PAW_CAMPAIGN_FILE=examples/fictional-campaign.json npm run build.
// Set PAW_PLAYWRIGHT/PAW_CHROMIUM for an existing Playwright/Chrome installation.
const assert=require('node:assert/strict');
const {resolve}=require('node:path');
const {chromium}=require(process.env.PAW_PLAYWRIGHT||'playwright');
const origin='https://framework.test';
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.PAW_CHROMIUM||undefined,args:['--disable-gpu']});
 try{
  for(const width of [1366,390]){
   const page=await browser.newPage({viewport:{width,height:width===390?844:768},reducedMotion:'reduce'});
   const errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.route('**/*',r=>{
     const u=new URL(r.request().url());
     if(u.origin!==origin||!['/','/rip3d.js'].includes(u.pathname))return r.abort();
     return r.fulfill({path:resolve('dist',u.pathname==='/'?'index.html':'rip3d.js')});
   });
   await page.goto(origin);
   assert.equal(await page.title(),'Example Watershed Trust • Watershed Stories');
   assert.equal(await page.getByRole('link',{name:'Example Watershed Trust home'}).count(),1);
   const art=await page.evaluate(()=>decodeURIComponent(window.pawBack.split(',').slice(1).join(',')));
   assert.match(art,/Watershed Stories/);assert.doesNotMatch(art,/Pawprints|THE CARE PACK/);
   await page.getByRole('button',{name:'Open a free demo pack'}).first().click();
   await page.waitForURL(/#rip$/);
   assert.equal((await page.locator('#pack .wrapper-title').innerText()).replace(/\s+/g,' '),'STORY PACK');
   assert.equal(await page.locator('.rip-heading .eyebrow').textContent(),'Watershed Stories');
   const face=await page.evaluate(()=>decodeURIComponent(window.pawPrint(JSON.parse(document.querySelector('#story-data').textContent).rows[0],0).split(',').slice(1).join(',')));
   assert.doesNotMatch(face,/<use[^>]*href="#paw"/);
   await page.locator('#action').click();
   for(let i=0;i<5;i++){
     await page.waitForSelector('.active-card[data-card="'+i+'"]');
     await page.locator('#action').click();
   }
   await page.getByRole('heading',{name:'Your five cards'}).waitFor();
   assert.equal(await page.locator('#grid button[data-case]').count(),5);
   assert.ok(await page.locator('#recap [data-charity-donation]').isHidden());
   assert.match(await page.locator('#recap-label').textContent(),/Watershed Stories · Practice/);
   assert.deepEqual(errors,[]);
   if(width===1366&&process.env.PAW_PORTABLE_SHOT)await page.screenshot({path:process.env.PAW_PORTABLE_SHOT});
   await page.close();
   console.log(width+'px: custom shell, sealed pack, card back, all five reveals and no-payment recap passed');
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
