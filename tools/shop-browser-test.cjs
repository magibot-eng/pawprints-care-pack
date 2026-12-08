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
const rail = '#rail-items button';
async function packNumbers(buttons) {
  return buttons.evaluateAll(nodes => nodes.map(el => {
    const label = [el.getAttribute('aria-label'), el.textContent].join(' ');
    const match = label.match(/pack\s*#?\s*(\d+)\b/i) || label.match(/\b(\d+)\b/);
    return match ? Number(match[1]) : null;
  }));
}
async function selectedNumber(p) {
  const selected = p.locator('#pack-rail button[aria-pressed=true]');
  assert.equal(await selected.count(), 1, 'Exactly one sealed pack should be staged');
  return (await packNumbers(selected))[0];
}

async function staged(p, count, number) {
  await p.waitForURL(/#rip$/);
  await fits(p, '#pack-rail');
  assert.equal(await p.isVisible('#checkout-view'), false);
  assert.equal(await p.isVisible('.active-card'), false, 'Confirmation should leave the pack sealed');
  assert.ok(await p.isVisible('#action') && await p.isEnabled('#action'));
  assert.equal(await p.locator(rail).count(), count);
  assert.equal((await summary(p)).sealed, count);
  assert.equal(await selectedNumber(p), number);
  if (p.viewportSize().width > 740) {
    assert.ok(await p.evaluate(()=>{
      const rail=document.querySelector('#pack-rail').getBoundingClientRect();
      const pack=document.querySelector('#pack').getBoundingClientRect();
      return rail.left>=0&&rail.right<pack.left&&rail.top>=0&&rail.bottom<=innerHeight+1;
    }), 'Desktop rail must stay left of the staged pack');
  } else {
    assert.ok(await p.locator('#pack-rail').evaluate(el => {
      const r = el.getBoundingClientRect();
      return r.top >= -1 && r.bottom <= innerHeight + 1 && r.left >= -1 && r.right <= innerWidth + 1;
    }), 'The phone rail should fit in the initial viewport');
  }
}

async function choose(p, number) {
  const before = p.url();
  const buttons = p.locator(rail);
  const index = (await packNumbers(buttons)).indexOf(number);
  assert.ok(index >= 0, 'Missing numbered rail button for pack ' + number);
  const button = buttons.nth(index);
  if (p.viewportSize().width === 390) await button.tap();
  else await button.click();
  assert.equal(await selectedNumber(p), number);
  assert.equal(p.url(),before,'Switching packs stays on the opening table');
}

async function buy(p, quantity) {
  await p.fill('#pack-quantity', String(quantity));
  await p.click(review);
  await p.click('#place-order');
  await p.waitForURL(/#rip$/);
}

async function purchaseDuringReveal(p) {
  await buy(p, 1);
  await staged(p, 1, 1);
  await p.goBack();
  await buy(p, 5);
  await staged(p, 6, 2); // New order starts at pack 2 even though pack 1 is still sealed.
  for (let i = 1; i <= 6; i++) await choose(p, i);
  await choose(p, 2);
  await p.click('#action');
  await p.waitForSelector('.active-card[data-card="0"]');
  await p.click('#action');
  await p.waitForSelector('.active-card[data-card="1"]');
  const progress = () => p.evaluate(() => window.pawShop.currentProgress());
  const before = await progress();
  assert.equal(before.page, 1);
  assert.equal(await p.locator(rail).count(), 5);
  await p.locator(rail).first().click();
  assert.match(p.url(), /#rip$/);
  await p.waitForSelector('#rail-status');
  assert.match(await p.innerText('#rail-status'), /finish|resume|continue|already open|in progress/i);
  assert.deepEqual(await progress(), before);
  await p.goBack();
  await buy(p, 2);
  await fits(p, '.active-card[data-card="1"]');
  assert.deepEqual(await progress(), before);
  assert.equal((await summary(p)).sealed, 7);
  assert.equal(await p.locator(rail).count(), 7);
  await p.reload();
  await p.waitForSelector('.active-card[data-card="1"]');
  assert.deepEqual(await progress(), before);
  await p.click('#action');
  await p.waitForSelector('.active-card[data-card="2"]');
  assert.equal((await summary(p)).sealed, 7);
}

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
  await staged(p, 2, 1);
  await choose(p, 2);
  await p.reload();
  await staged(p, 2, 2);
  await p.goBack();
  await fits(p, '#purchase-packs');
  assert.equal(await p.isVisible('#place-order'), false);
  await p.goForward();
  await staged(p, 2, 2);
  await choose(p, 1);
  assert.equal((await summary(p)).sealed, 2, 'History and selection must never repeat an order');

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
      await run(browser, width, purchaseDuringReveal, open);
    }
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
