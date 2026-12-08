// Run after npm run build. Each case uses fresh browser storage and local public assets only.
const assert = require('node:assert/strict');
const {existsSync} = require('node:fs');
const {resolve, sep} = require('node:path');
const {chromium} = require(process.env.PAW_PLAYWRIGHT || 'playwright');

const entry = 'https://pawprints-local.test/?release=full-bleed';
const open = new Date('2026-12-08T21:36:00Z');
const closed = new Date('2027-01-18T20:00:00Z');

async function run(browser, width, scenario, date) {
  const mobile = width === 390;
  const context = await browser.newContext({
    viewport: {width, height: mobile ? 844 : 900}, isMobile: mobile, hasTouch: mobile,
    reducedMotion: 'reduce', timezoneId: 'America/Vancouver', serviceWorkers: 'block'
  });
  const errors = [];
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    page.on('pageerror', e => errors.push(e.message));
    await context.route('**/*', route => {
      const req = route.request(), url = new URL(req.url());
      if (req.method() !== 'GET' || url.origin !== new URL(entry).origin) {
        errors.push('Unexpected request ' + req.method() + ' ' + url.origin + url.pathname);
        return route.abort();
      }
      const path = resolve('dist', url.pathname === '/' ? 'index.html' : url.pathname.slice(1));
      if (!path.startsWith(resolve('dist') + sep) || !existsSync(path)) return route.fulfill({status:404});
      return route.fulfill({path});
    });
    await page.clock.setFixedTime(date);
    await page.goto(entry);
    await scenario(page);
    assert.deepEqual(errors, []);
    console.log(width, scenario.name, 'passed');
  } finally { await context.close(); }
}

async function fits(p, selector) {
  await p.locator(selector).waitFor();
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    selector + ' overflows the viewport');
}
const summary = p => p.evaluate(() => {
  const {points, cardCount} = window.pawCampaign.getSummary();
  return {points, cardCount, sealed:window.pawShop.remaining()};
});
const review = '#purchase-packs button[type=submit]';
async function orderAndResume(p) {
  await fits(p, '#purchase-packs');
  assert.match(await p.locator('#shop-view').innerText(), /no charge|no payment/i);
  await p.click('#quantity-more');
  assert.equal(await p.innerText('#purchase-total'), 'C$10.00');
  await p.click(review);
  await fits(p, '#order-review');
  assert.equal(await p.innerText('#checkout-total'), 'C$10.00');
  assert.match(await p.innerText('#order-review'), /no charge|no payment/i);
  await p.goBack();
  await p.waitForSelector('#pack-quantity');
  assert.equal(await p.inputValue('#pack-quantity'), '2');
  await p.goForward();
  await p.click('#checkout-edit');
  assert.equal(await p.evaluate(()=>document.activeElement.id), 'pack-quantity');
  assert.equal(await p.inputValue('#pack-quantity'), '2');
  await p.click(review);
  await p.click('#checkout-cancel');
  await p.waitForSelector(review);
  assert.equal((await summary(p)).sealed, 0);
  await p.goBack();
  await p.waitForSelector('#checkout-empty');
  assert.equal(await p.isVisible('#place-order'), false);
  await p.goForward();
  await p.fill('#pack-quantity', '2');
  await p.click(review);
  await p.click('#place-order');
  await fits(p, '#order-receipt');
  assert.equal((await summary(p)).sealed, 2);
  await p.click('#order-tray-link');
  await fits(p, '#tray-title');
  assert.ok(await p.locator('#tray-title').evaluate(el => {
    const r = el.getBoundingClientRect();
    return document.activeElement === el && r.top >= 0 && r.bottom <= innerHeight;
  }), 'Receipt should focus the visible tray heading');
  assert.equal(await p.locator('.tray-pack').count(), 2);

  // Return as a signed-out visitor with two sealed packs after campaign close.
  await p.clock.setFixedTime(closed);
  await p.goto(entry);
  await p.reload();
  // Exercise the real sign-out UI against a local session stub. No live account is touched.
  await p.evaluate(()=>window.pawAccount.connect({
    auth:{getSession:async()=>({data:{session:{user:{id:'test-user'}}}}),
      signOut:async()=>{window.didSignOut=true;return {data:{}};}},
    from:()=>{const query={select:()=>query,eq:()=>query,lte:()=>query,gt:()=>query,
      order:()=>query,limit:()=>query,maybeSingle:async()=>({data:null}),
      then:(ok,fail)=>Promise.resolve({data:[]}).then(ok,fail)};return query;},
    rpc:async()=>{throw Error('Unexpected account transaction');}
  }));
  await p.click('.profile-link');
  await p.click('#paw-signout');
  await p.waitForSelector('#paw-email');
  assert.equal(await p.evaluate(()=>window.didSignOut),true);
  await p.click('.game-nav [data-screen=shop]');
  assert.equal((await summary(p)).sealed,2);
  await p.locator('.tray-pack').first().click();
  await p.click('#action');
  await p.waitForSelector('.active-card');
  assert.deepEqual(await summary(p), {points:0, cardCount:1, sealed:1});
  await p.goBack();
  const other = p.locator('.tray-pack').last();
  if (await other.isEnabled()) await other.click();
  assert.equal(await p.evaluate(()=>document.activeElement.id),'resume-pack');
  await p.reload();
  await p.click('#resume-pack');
  await p.waitForSelector('.active-card');
  assert.deepEqual(await summary(p), {points:0, cardCount:1, sealed:1});
  await p.click('#action');
  await p.waitForFunction(() => window.pawCampaign.getSummary().cardCount === 2);
  assert.deepEqual(await summary(p), {points:0, cardCount:2, sealed:1});
  await finishPack(p);
  assert.deepEqual(await summary(p), {points:0, cardCount:5, sealed:1});
}

async function finishPack(p) {
  for(let i=2;i<5;i++){
    await p.click('#action');
    await p.waitForSelector('.active-card[data-card="'+i+'"]');
  }
  await p.click('#action');
  await p.waitForSelector('#recap');
}

async function signedOutPractice(p) {
  await fits(p, '#shop-practice');
  assert.equal(await p.isVisible(review), false);
  await p.click('#shop-practice');
  await p.waitForSelector('.active-card');
  assert.match(p.url(), /#rip$/);
  await p.click('#action');
  await p.waitForSelector('.active-card[data-card="1"]');
  await finishPack(p);
  assert.deepEqual(await summary(p), {points:0, cardCount:0, sealed:0});
}

(async () => {
  const browser = await chromium.launch({executablePath:process.env.PAW_CHROMIUM || undefined});
  try {
    for (const width of [1440,390]) {
      await run(browser, width, signedOutPractice, closed);
      await run(browser, width, orderAndResume, open);
    }
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
