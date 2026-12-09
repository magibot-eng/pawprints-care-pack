// From a built checkout: node tools/print-finish-test.cjs
// Set PAW_PRIVATE=1 for the local private build. No network requests or image exports.
const assert = require('node:assert/strict');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require(process.env.PAW_PLAYWRIGHT || 'playwright');
const privateMode = process.env.PAW_PRIVATE === '1';
const entry = pathToFileURL(path.resolve(privateMode ? 'private-review' : 'dist', 'index.html'));

async function inspectPrints(page) {
  // Compare the private bytes in the browser. Do not return them in assertion errors.
  const checks = await page.evaluate(async () => {
    const data = JSON.parse(document.querySelector('#story-data').textContent);
    const rows = data.rows;
    const prints = rows.map((row,i) => window.pawPrint(row,i));
    const normalize = text => text.toLowerCase().replace(/\s+/g,'');
    const faces = [];
    for (const [i,row] of rows.entries()) {
      const src = prints[i];
      const xml = decodeURIComponent(src.slice(src.indexOf(',')+1));
      const doc = new DOMParser().parseFromString(xml,'image/svg+xml');
      const labels = Array.from(doc.querySelectorAll('text'),el=>el.textContent).join(' ');
      const images = Array.from(doc.querySelectorAll('image'),el=>
        el.getAttribute('href') || el.getAttributeNS('http://www.w3.org/1999/xlink','href'));
      const image = new Image();
      image.src = src;
      await image.decode();
      faces.push({
        id:String(row.id), tone:row.tone, finish:doc.documentElement.getAttribute('data-finish'),
        valid:!doc.querySelector('parsererror') && image.naturalWidth>0 &&
          image.naturalWidth*7===image.naturalHeight*5,
        name:normalize(labels).includes(normalize(row.name)),
        caseId:labels.includes(String(row.id)),
        photo:data.photoMode
          ? /^data:image\/(webp|jpeg|png);base64,/.test(row.photo||'') && images.length===1 && images[0]===row.photo
          : !row.photo && !row.photoUrl && !images.length && !/data:image\/(webp|jpeg|png)/i.test(xml)
      });
    }
    const preview = async selector => {
      const art = Array.from(document.querySelectorAll(selector+' .shop-sample img'));
      await Promise.all(art.map(image=>image.decode()));
      return art.map(image=>image.src===window.pawBack ? 'back' : prints.indexOf(image.src));
    };
    return {privateMode:data.photoMode, faces, shop:await preview('#shop-pack-visual'),
      review:await preview('#checkout-pack-visual')};
  });
  assert.equal(checks.privateMode,privateMode);
  assert.equal(new Set(checks.faces.map(f=>f.id)).size,9);
  assert.equal(checks.faces.length,9);
  for (const face of checks.faces) {
    const expected = face.tone==='rose' ? 'iridescent' : face.tone==='gold' ? 'brass' : 'satin';
    assert.equal(face.finish,expected,'Finish for case '+face.id);
    for (const field of ['valid','name','caseId','photo']) assert.ok(face[field],field+' for case '+face.id);
  }
  assert.deepEqual(new Set(checks.faces.map(f=>f.finish)),new Set(['satin','brass','iridescent']));
  assert.deepEqual(checks.shop,checks.review);
  assert.ok(checks.shop.some(i=>Number.isInteger(i)&&i>=0),'Missing shared print in shop');
  assert.ok(!checks.shop.includes(-1),'Unexpected separate preview artwork');
  if (privateMode) assert.deepEqual(checks.shop.filter(i=>i!=='back').length,2);
}

async function fits(page,width,label) {
  assert.ok(await page.evaluate(w=>innerWidth<=w && document.documentElement.scrollWidth<=w,width),
    label+' exceeds '+width+'px');
}

async function run(browser,width,height) {
  const mobile = width<600;
  const ctx = await browser.newContext({viewport:{width,height},isMobile:mobile,hasTouch:mobile,
    serviceWorkers:'block',reducedMotion:'reduce'});
  try {
    const failures = [];
    await ctx.route(/^https?:/,route=>route.abort());
    const p = await ctx.newPage();
    p.on('pageerror',e=>failures.push(e.name));
    p.setDefaultTimeout(15000);
    await p.clock.setFixedTime(new Date('2026-12-09T00:00:00Z'));
    await p.goto(entry.href);
    await p.locator('#shop-view').waitFor();
    await inspectPrints(p);
    await fits(p,width,'Shop');
    assert.equal(await p.innerText('#landing-standings-title'),'Sample standings');
    const ranks = await p.locator('#landing-board li').evaluateAll(rows=>rows.map(row=>{
      const rank=row.firstElementChild;
      return {
        medal:rank.dataset.medal || null, number:rank.textContent.trim(),
        visible:rank.getBoundingClientRect().width>0 && getComputedStyle(rank).visibility==='visible',
        exposed:!rank.closest('[aria-hidden=true]')
      };
    }));
    assert.deepEqual(ranks.map(r=>r.medal),['gold','silver','bronze',null,null]);
    ranks.forEach((r,i)=>{
      assert.equal(r.number,String(i+1));
      assert.ok(r.visible&&r.exposed,'Missing visible and accessible rank '+(i+1));
    });
    const press = selector => mobile ? p.tap(selector) : p.click(selector);
    await press('#quantity-more');
    await press('#purchase-packs button[type=submit]');
    await p.waitForURL(/#checkout$/);
    await fits(p,width,'Review');
    assert.match(await p.innerText('#order-review'),/no charge/i);
    await press('#place-order');
    await p.waitForURL(/#rip$/);
    await p.locator('#pack:not(.torn)').waitFor();
    await fits(p,width,'Opening table');
    assert.equal(await p.locator('.active-card').count(),0);
    assert.equal(await p.locator('#rail-items button').count(),2);
    assert.deepEqual(failures,[]);
    console.log(width+'px '+(privateMode?'private':'public')+': nine shared prints, photo boundaries, medals, review and sealed handoff passed');
  } finally {await ctx.close();}
}
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.PAW_CHROMIUM || undefined});
  try {for (const [w,h] of [[1440,900],[390,844]])await run(browser,w,h);}
  finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
