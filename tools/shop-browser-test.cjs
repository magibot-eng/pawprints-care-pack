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
    console.log(width, scenario.name, date.toISOString(), 'passed');
  } finally { await context.close(); }
}

async function fits(p, selector) {
  await p.locator(selector).waitFor();
  assert.ok(await p.evaluate(width => document.documentElement.scrollWidth <= width && innerWidth <= width, p.viewportSize().width),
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

const packsKey = 'pawprints-demo-packs-v1';
const savedPacks = p => p.evaluate(key => JSON.parse(localStorage.getItem(key)), packsKey);
const replacePacks = async (p, value) => {
  await p.evaluate(([key, state]) => localStorage.setItem(key, JSON.stringify(state)), [packsKey, value]);
  await p.reload();
};
async function catalogIds(p) {
  const data = JSON.parse(await p.textContent('#story-data'));
  return new Set((data.catalog || data.rows).map(row => String(row.id)));
}
function allocations(state, catalog) {
  return state.inventory.map(({id, caseIds}) => {
    assert.ok(Array.isArray(caseIds), 'Missing caseIds for ' + id);
    assert.equal(caseIds.length, 5);
    for (const value of caseIds) assert.ok(catalog.has(String(value)), 'Unknown case ' + value);
    return {id, caseIds};
  });
}
async function assertReveal(p, chosen, page) {
  await p.waitForSelector('.active-card[data-card="' + page + '"]');
  const state = await savedPacks(p);
  assert.equal(state.active.id, chosen.id);
  assert.equal(state.active.page, page);
  assert.deepEqual(state.active.caseIds, chosen.caseIds);
  assert.deepEqual(state.inventory.find(item => item.id === chosen.id).caseIds, chosen.caseIds);
  const alt = await p.locator('.active-card .face img').getAttribute('alt');
  assert.equal(alt.match(/appeal (\d+)/i)?.[1], String(chosen.caseIds[page]),
    'The revealed print must match its allocated catalog case');
}

async function packPool(p) {
  const catalog = await catalogIds(p);
  assert.ok(catalog.size>5,'A random five-card pack needs a larger edition');
  assert.equal(await p.innerText('#edition-count'),String(catalog.size));
  // Fix both random sources inside this disposable context only. Different
  // packs may legitimately overlap or match under real random draws.
  await p.evaluate(() => {
    let seed = 0x51a7cafe;
    const next = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0);
    Math.random = () => next() / 4294967296;
    crypto.getRandomValues = array => {
      for (let i = 0; i < array.length; i++) array[i] = next();
      return array;
    };
  });
  await buy(p, 6);
  const issued = allocations(await savedPacks(p), catalog);
  assert.equal(issued.length, 6);
  assert.ok(issued.some(({caseIds})=>new Set(caseIds).size<5), 'Familiar cases can occur in multiple slots');
  const draws = issued.map(({caseIds}) => JSON.stringify([...caseIds].sort()));
  assert.ok(new Set(draws).size > 1, 'The seeded order must draw independently for each pack');
  for (const number of [6, 1, 4]) {
    await choose(p, number);
    assert.deepEqual(allocations(await savedPacks(p), catalog), issued);
  }
  await p.reload();
  await staged(p, 6, 4);
  assert.deepEqual(allocations(await savedPacks(p), catalog), issued);
  const chosen = issued[3];
  await p.click('#action');
  await assertReveal(p, chosen, 0);
  await p.click('#action');
  await assertReveal(p, chosen, 1);
  await p.reload();
  await assertReveal(p, chosen, 1);
  // A corrupt resume record must not replace an intact issued pack.
  const damaged = await savedPacks(p);
  for (const conflicting of [undefined, ['unknown-case', ...chosen.caseIds.slice(1)], [...chosen.caseIds].reverse()]) {
    damaged.active.caseIds = conflicting;
    await replacePacks(p, damaged);
    await assertReveal(p, chosen, 1);
  }
  assert.deepEqual(allocations(await savedPacks(p), catalog), issued);
  await p.click('#action');
  await assertReveal(p, chosen, 2);
  // Complete two independently allocated packs and compare the binder to
  // their union. Overlap is allowed across packs and scores only once.
  const seen=new Set();
  for(const [pack,start] of [[chosen,3],[issued[0],0]]){
    if(!start)await choose(p,1);
    for(let i=start;i<5;i++){
      await p.click('#action');
      await assertReveal(p,pack,i);
    }
    await p.getByRole('button',{name:'Show all 5'}).click();
    await p.waitForSelector('#recap');
    assert.deepEqual(await p.locator('#grid [data-case]').evaluateAll(nodes=>nodes.map(el=>el.dataset.case)),pack.caseIds);
    pack.caseIds.forEach(id=>seen.add(String(id)));
    assert.equal(await p.innerText('#tally'),seen.size+' of '+catalog.size);
    assert.equal((await summary(p)).points,seen.size*20);
  }
  await p.goto(entry+'#collection');
  await p.waitForSelector('#grid [data-case]');
  assert.equal(await p.locator('#grid [data-case]').count(),seen.size);
  assert.equal(await p.locator('#grid .locked-print').count(),catalog.size-seen.size);
}

async function legacyPacks(p) {
  const catalog = await catalogIds(p);
  const ids = [...catalog].slice(0,5);
  const old = number => ({number, id:'legacy-' + number, opened:false});
  await replacePacks(p, [old(1)]);
  const migrated = await savedPacks(p);
  const original = allocations(migrated, catalog);
  assert.equal(original.length, 1);
  const inventory = [
    ...migrated.inventory, old(2),
    {...old(3), caseIds:[ids[0], ...ids.slice(0,4)]},
    {...old(4), caseIds:['unknown-case', ...ids.slice(1)]},
    {...old(5), caseIds:ids.slice(0,4)}
  ];
  await replacePacks(p, {...migrated, inventory});
  const repaired = allocations(await savedPacks(p), catalog);
  assert.equal(repaired.length, 5);
  assert.deepEqual(repaired[0], original[0]);
  assert.equal((await summary(p)).sealed, 5);
  await p.reload();
  assert.deepEqual(allocations(await savedPacks(p), catalog), repaired);
  await p.locator('.tray-pack').last().click();
  await p.click('#action');
  await assertReveal(p, repaired[4], 0);
  // If neither record identifies the current face, a repaired pack must wait
  // for an explicit tear instead of scoring an unseen replacement on reload.
  const damaged=await savedPacks(p), before=await summary(p);
  damaged.inventory[4].caseIds[0]='removed';
  damaged.active.caseIds[0]='removed';
  await replacePacks(p,damaged);
  await staged(p,5,5);
  assert.deepEqual(await summary(p),{...before,sealed:5});
  assert.equal((await savedPacks(p)).active,null);
  const originalOrder=['1613','1606','1601','1596','1574'];
  if(originalOrder.every(id=>catalog.has(id))){
    const originalPack={...old(9),opened:true};
    await replacePacks(p,{inventory:[originalPack],active:{id:originalPack.id,page:2}});
    await assertReveal(p,{...originalPack,caseIds:originalOrder},2);
    const resumed=await summary(p);
    await p.reload();
    await assertReveal(p,{...originalPack,caseIds:originalOrder},2);
    assert.deepEqual(await summary(p),resumed,'Reload must never score the same face twice');
  }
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
  await staged(p, 7, 7);
  assert.equal(await progress(),null);
  await p.reload();
  await staged(p,7,7);
  await p.goto(entry+'#shop');
  await p.getByRole('button',{name:'Resume pack 2'}).click();
  await p.waitForSelector('.active-card[data-card="1"]');
  assert.deepEqual(await progress(), before);
  await p.click('#action');
  await p.waitForSelector('.active-card[data-card="2"]');
  assert.equal((await summary(p)).sealed, 7);
}

async function orderAndResume(p) {
  await fits(p, '#purchase-packs');
  assert.ok(await p.locator('#shop-pack-visual').evaluate(el=>el.clientHeight>150&&el.clientWidth>260),'Product artwork must have visible dimensions');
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
  await p.locator('.tray-pack').last().click();
  await staged(p,1,2);
  await p.reload();
  await staged(p,1,2);
  await p.goto(entry+'#shop');
  await p.getByRole('button',{name:'Resume pack 1',exact:true}).click();
  await p.waitForSelector('.active-card');
  assert.deepEqual(await summary(p), {points:0, cardCount:1, sealed:1});
  await p.click('#action');
  await p.waitForSelector('.active-card[data-card="1"]');
  const draw=(await savedPacks(p)).active.caseIds;
  assert.deepEqual(await summary(p), {points:0, cardCount:new Set(draw.slice(0,2)).size, sealed:1});
  await finishPack(p);
  assert.deepEqual(await summary(p), {points:0, cardCount:new Set(draw).size, sealed:1});
}

async function finishPack(p) {
  for(let i=2;i<5;i++){
    await p.click('#action');
    await p.waitForSelector('.active-card[data-card="'+i+'"]');
  }
  await p.getByRole('button',{name:'Show all 5'}).click();
  await p.waitForSelector('#recap');
}

async function signedOutPractice(p) {
  await fits(p, '#shop-practice');
  assert.equal(await p.isVisible(review), false);
  assert.equal((await p.textContent('#shop-practice')).trim(), 'Open a free demo pack');
  await p.click('#shop-practice');
  await p.waitForURL(/#rip$/);
  await fits(p, '#pack:not(.torn)');
  assert.equal(await p.locator('.active-card').count(), 0, 'Practice must wait for a deliberate opening');
  assert.deepEqual(await summary(p), {points:0, cardCount:0, sealed:0});
  // Open via the keyboard-accessible control, independently of the pointer tear tests.
  const opener = p.getByRole('button', {name:'Open practice pack without dragging'});
  await opener.press('Enter');
  await p.waitForSelector('.active-card[data-card="0"]');
  assert.deepEqual(await summary(p), {points:0, cardCount:0, sealed:0});
  await p.click('#action');
  await p.waitForSelector('.active-card[data-card="1"]');
  await finishPack(p);
  assert.deepEqual(await summary(p), {points:0, cardCount:0, sealed:0});
}

async function sampleStandings(p) {
  const title = p.locator('#landing-standings-title');
  const rows = p.locator('#landing-board li');
  const read = async () => {
    await fits(p, '#landing-board li:first-child');
    assert.equal((await title.textContent()).trim(), 'Sample standings');
    assert.equal(await rows.count(), 5);
    return rows.allInnerTexts();
  };
  const samples = await read();
  const names = await rows.evaluateAll(items => items.map(row => row.children[1].textContent.trim()));
  assert.equal(new Set(names).size, 5);
  assert.ok(names.every(Boolean));
  const checkStorage = async () => {
    const stored = await p.evaluate(() => JSON.stringify([localStorage, sessionStorage, window.testStorageWrites]));
    for (const name of names) assert.ok(!stored.includes(name), 'Sample name persisted: ' + name);
    assert.deepEqual(await summary(p), {points:0, cardCount:0, sealed:0});
  };
  await checkStorage();
  // Also catch temporary writes that are removed before the next assertion.
  await p.addInitScript(() => {
    window.testStorageWrites = [];
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function(key, value) {
      window.testStorageWrites.push([String(key), String(value)]);
      return write.call(this, key, value);
    };
  });
  await p.reload();
  assert.deepEqual(await read(), samples, 'Sample names, scores and order should survive reload unchanged');
  await checkStorage();

  // The ordinary backend-ready event must replace the entire example list,
  // including its heading, even when only one real public result is available.
  await p.evaluate(() => {
    window.pawprintsBackend = {
      from(table) {
        const rows = table === 'campaigns'
          ? [{id:'live-campaign', ends_at:new Date(Date.now()+86400000).toISOString()}]
          : table === 'campaign_standings' ? [{pseudonym:'Live Otter', score:47}] : [];
        const query = {
          select:()=>query, eq:()=>query, lte:()=>query, gt:()=>query, order:()=>query, limit:()=>query,
          then:(ok, fail)=>Promise.resolve({data:rows}).then(ok, fail)
        };
        return query;
      }
    };
    window.dispatchEvent(new Event('paw:backend-ready'));
  });
  await rows.filter({hasText:'Live Otter'}).waitFor();
  assert.equal(await rows.count(), 1);
  assert.match(await rows.first().innerText(), /47/);
  assert.doesNotMatch(await title.innerText(), /sample/i);
  await checkStorage();
}

(async () => {
  const browser = await chromium.launch({executablePath:process.env.PAW_CHROMIUM || undefined});
  try {
    for (const width of [1440,390]) {
      await run(browser, width, packPool, open);
      await run(browser, width, legacyPacks, open);
      await run(browser, width, sampleStandings, closed);
      await run(browser, width, signedOutPractice, closed);
      // Campaign close and final minute of the judging window, Pacific time.
      for (const boundary of ['2026-12-18T08:00:00Z', '2027-02-13T07:59:59Z']) {
        await run(browser, width, signedOutPractice, new Date(boundary));
      }
      await run(browser, width, orderAndResume, open);
      await run(browser, width, purchaseDuringReveal, open);
    }
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
