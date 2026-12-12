// Offline browser integration. The real SDK talks only to intercepted .test
// origins. No request may reach the external charity, including image requests.
const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {chromium} = require(process.env.PAW_PLAYWRIGHT || 'playwright');
const {build,mockGateway,origin,now,uuid,login,submitLogin} = require('./account-wire-test.cjs');

const charity='https://care.example.org';
const sourceId=url=>createHash('sha256').update(url).digest('hex').slice(0,14);
const bc=/BC\s*SPCA|spca\.bc\.ca|bcspca\./i;
const snapshot=page=>page.evaluate(()=>window.pawAccount.snapshot());
const go=(page,route)=>page.goto(origin+'/?release=full-bleed#'+route);

// Storage order differs from UUID order, URL order and the five reveal slots.
// The published source ID follows the importer's canonical URL digest rule.
function externalCatalog() {
  const edition={id:uuid(71),title:'Harbour Care & Recovery',source_origin:charity};
  const names=['Pip & Dot','Juniper','Robin','Bay','Tern','Willow','Sage','Ash','Gale'];
  const cards=[7,2,9,1,6,8,4,3,5].map((number,i)=>{
    const source_url=charity+'/story/'+(i+1)+'/?case=harbour&year=2026';
    return {
      campaign_id:edition.id,card_id:uuid(300+number),source_url,
      source_case_id:sourceId(source_url),pet_name:names[i],
      approved_story:'The team called this “a fresh start” for '+names[i]+'. Care & follow-up continued nearby.',
      finish:['gold','standard','foil'][i%3]
    };
  });
  return {edition,cards};
}

const donationLinks=page=>page.locator('a[data-charity-donation]').evaluateAll(links=>
  links.map(link=>({href:link.getAttribute('href'),hidden:link.hidden,label:link.textContent})));
async function noDonation(page){
  const links=await donationLinks(page);
  assert.equal(links.length,2);
  for(const link of links){assert.equal(link.href,null);assert.equal(link.hidden,true);}
}
async function guestState(page) {
  return page.evaluate(()=>({
    title:document.querySelector('#shop-view h1').textContent,
    description:document.querySelector('#shop-view .screen-heading').textContent,
    shell:document.querySelector('#story-data').textContent,
    packs:localStorage.getItem('pawprints-demo-packs-v1'),
    collection:localStorage.getItem('pawprints-care-collection'),
    copies:localStorage.getItem('pawprints-print-copies-v1'),
    score:localStorage.getItem('pawprints-profile-v1')
  }));
}

async function externalScreen(page) {
  const visible=await page.evaluate(()=>({
    text:document.body.innerText,
    labels:Array.from(document.querySelectorAll('a,button,img'))
      .filter(node=>node.getClientRects().length)
      .map(node=>[node.getAttribute('href'),node.getAttribute('aria-label'),node.getAttribute('alt')]),
    unsafePrint:Array.from(document.images).some(image=>{
      if(!image.getClientRects().length)return false;
      if(!image.src.startsWith('data:image/svg+xml'))return true;
      const svg=decodeURIComponent(image.src.slice(image.src.indexOf(',')+1));
      return /BC\s*SPCA|spca\.bc\.ca|bcspca\.|<image\b|<script\b|<foreignObject\b/i.test(svg);
    }),
    width:document.documentElement.scrollWidth
  }));
  assert.doesNotMatch(JSON.stringify(visible),bc,'Guest attribution leaked into the external edition');
  assert.equal(visible.unsafePrint,false,'Visible external prints must use safe, source-specific artwork');
  assert.ok(visible.width<=page.viewportSize().width,'External screen overflowed the viewport');
}

async function checkPrint(image,card,serial) {
  const print=await image.evaluate(node=>{
    if(!node.src.startsWith('data:image/svg+xml'))throw Error('Expected an embedded print');
    const svg=decodeURIComponent(node.src.slice(node.src.indexOf(',')+1));
    const doc=new DOMParser().parseFromString(svg,'image/svg+xml');
    return {
      invalid:!!doc.querySelector('parsererror,script,image,foreignObject'),
      bc:/BC\s*SPCA|spca\.bc\.ca|bcspca\./i.test(svg),
      labels:Array.from(doc.querySelectorAll('text'),n=>n.textContent.trim())
    };
  });
  assert.equal(print.invalid,false);
  assert.equal(print.bc,false);
  assert.ok(print.labels.includes(card.pet_name),'The approved title must survive SVG escaping');
  assert.match(print.labels.join(' '),/care\.example\.org/i);
  assert.ok(print.labels.some(text=>text.endsWith(String(serial).padStart(3,'0'))),
    'The print must keep its UUID-ordered serial across duplicate positions');
}

async function order(page) {
  await page.fill('#pack-quantity','2');
  await page.click('#purchase-packs button[type=submit]');
  await externalScreen(page);
  await page.click('#place-order');
  // The shared gateway drops the first order reply after committing it.
  await page.getByRole('button',{name:'Retry same order'}).click();
  await page.waitForURL(/#rip$/);
}

async function shot(page,name) {
  if(!process.env.PAW_ACCOUNT_SHOTS)return;
  const file='external-'+name+'-'+page.viewportSize().width+'.png';
  await page.screenshot({path:path.join(process.env.PAW_ACCOUNT_SHOTS,file),fullPage:true,animations:'disabled'});
}

async function validCatalog(page,gateway,fixture) {
  const {edition,cards}=fixture;
  const sorted=[...cards].sort((a,b)=>a.card_id.localeCompare(b.card_id));
  const draw=[cards[0],cards[1],cards[0],cards[2],cards[0]];
  await page.addInitScript(()=>{
    Object.defineProperty(navigator,'share',{value:async data=>{window.testShare=data.url;}});
  });
  await go(page,'shop');
  assert.match(await page.innerText('#shop-view'),bc);
  // Leave one guest pack sealed so sign-out must restore actual guest inventory.
  await page.click('#purchase-packs button[type=submit]');
  await page.click('#place-order');
  await page.waitForURL(/#rip$/);
  await go(page,'shop');
  const guest=await guestState(page), guestLinks=await donationLinks(page);
  assert.ok(guestLinks.length===2&&guestLinks.every(link=>link.href&&!link.hidden));
  assert.equal(JSON.parse(guest.packs).inventory.length,1);

  await go(page,'profile');
  await login(page);
  await go(page,'shop');
  await page.waitForFunction(title=>document.querySelector('#shop-view h1').textContent.trim()===title,edition.title);
  await externalScreen(page);
  await page.click('#menu-popover summary');
  await externalScreen(page);
  await page.click('#menu-popover summary');
  await shot(page,'shop');
  await noDonation(page);
  assert.ok(gateway.state.catalogReads>0);
  const account=await snapshot(page);
  assert.equal(account.edition.source_origin,charity);
  assert.deepEqual(account.catalog.map(row=>row.id),sorted.map(row=>row.card_id));
  for(const [i,row] of account.catalog.entries()){
    const {campaign_id,card_id,...fields}=sorted[i];
    assert.equal(row.serial,i+1);
    for(const [name,value] of Object.entries(fields))assert.equal(row[name],value);
  }
  await order(page);
  assert.deepEqual(gateway.state.revealCalls,[]);
  const sealed=await snapshot(page);
  assert.equal(sealed.collection.length,0);
  assert.equal(sealed.packs.length,2);
  // The catalog itself is public. The assignment of cases to positions is private.
  const saved=await page.evaluate(()=>Object.entries(localStorage).filter(([key])=>key.startsWith('pawprints-account-packs-v2:')));
  const inventory=JSON.stringify([sealed.packs,sealed.orders,saved]);
  for(const card of cards){
    assert.ok(!inventory.includes(card.card_id));
    assert.ok(!inventory.includes(card.source_case_id));
  }
  assert.deepEqual(await page.evaluate(()=>window.pawGetPackDraw()),[]);

  for(const [i,card] of draw.entries()){
    await page.click('#action');
    const face=page.locator('.active-card[data-card="'+i+'"]');
    await face.waitFor();
    assert.equal(await face.getAttribute('data-case'),card.source_case_id);
    assert.deepEqual(await page.evaluate(()=>window.pawGetPackDraw()),draw.slice(0,i+1).map(row=>row.source_case_id));
    if(i<4)assert.equal(await page.getAttribute('#deck','data-next-case'),'sealed');
    await externalScreen(page);
    const serial=sorted.indexOf(card)+1;
    await checkPrint(face.locator('.face img'),card,serial);
    if(i===0){
      await face.click();
      await page.waitForSelector('#inspect[open]');
      await externalScreen(page);
      assert.equal(await page.innerText('#pet-name'),card.pet_name);
      const detail=await page.innerText('#detail');
      assert.ok(detail.includes(card.approved_story));
      assert.match(detail,/care\.example\.org/i);
      assert.equal(await page.getAttribute('#detail a[href]','href'),card.source_url);
      await page.click('#share-detail');
      const expected = new URL(page.url());
      expected.search = '';
      expected.hash = '';
      expected.searchParams.set('edition', card.campaign_id);
      expected.searchParams.set('card', card.card_id);
      assert.equal(await page.evaluate(()=>window.testShare),expected.href);
      await shot(page,'inspector');
      await page.click('#close');
      await page.waitForSelector('#inspect',{state:'hidden'});
    }
    if(i===2){
      await page.reload();
      await face.waitFor();
      await checkPrint(face.locator('.face img'),card,serial);
      assert.ok(gateway.state.revealCalls.every(position=>position<=3));
    }
  }
  if(await page.isVisible('#action'))await page.click('#action');
  await page.waitForSelector('#recap');
  await externalScreen(page);
  assert.deepEqual(await page.locator('#grid [data-case]').evaluateAll(nodes=>nodes.map(n=>n.dataset.case)),
    draw.map(card=>card.source_case_id));
  await shot(page,'recap');
  await go(page,'collection');
  await externalScreen(page);
  assert.equal(await page.locator('#grid [data-case]').count(),3);
  await shot(page,'collection');
  const earned=await snapshot(page);
  assert.equal(earned.points,60);
  assert.equal(earned.collection.length,3);
  await go(page,'profile');
  await externalScreen(page);
  await page.click('#paw-signout');
  await page.waitForSelector('#paw-send button:enabled');
  await go(page,'shop');
  assert.deepEqual(await guestState(page),guest);
  assert.deepEqual(await donationLinks(page),guestLinks);
  assert.match(await page.innerText('#shop-view'),bc);
  assert.equal(await page.evaluate(()=>window.pawShop.remaining()),1);
  await shot(page,'guest');
}

async function invalidCatalog(page,gateway) {
  await go(page,'profile');
  await submitLogin(page);
  await page.waitForFunction(()=>{
    const state=window.pawAccount.snapshot();
    return state.signedIn&&state.error;
  });
  const account=await snapshot(page);
  assert.equal(account.canOrder,false);
  assert.ok(account.error);
  assert.equal(account.collection.length,0);
  await assert.rejects(page.evaluate(id=>window.pawAccount.placeOrder(2,id),uuid(89)));
  assert.equal(gateway.state.orderCalls,0);
  assert.equal(await page.locator('[data-untrusted]').count(),0);
  assert.deepEqual(gateway.state.revealCalls,[]);
}

async function alteredReveal(page,gateway) {
  await go(page,'profile');
  await login(page);
  await go(page,'shop');
  await order(page);
  // A valid, published card ID cannot authorize substituted editorial text,
  // a changed destination, a different source case or a forged finish.
  const changes=[
    {approved_story:'Altered story after publication.'},
    {pet_name:'<img data-untrusted src="https://wrong.example.org/pixel">'},
    {source_url:'https://wrong.example.org/story/1/'},
    {source_case_id:'0123456789abcd'},
    {finish:'standard'}
  ];
  for(const change of changes){
    gateway.state.alterReveal=result=>Object.assign(result.card,change);
    await assert.rejects(page.evaluate(id=>window.pawAccount.revealNext(id,1),uuid(4)));
    const account=await snapshot(page);
    assert.equal(account.collection.length,0);
    assert.equal(account.points,0);
    assert.equal(await page.locator('[data-untrusted]').count(),0);
  }
  gateway.state.alterReveal=null;
  const retry=await page.evaluate(id=>window.pawAccount.revealNext(id,1),uuid(4));
  assert.equal(retry.card_earned_points,20);
  assert.equal(retry.points_awarded_this_call,0);
  assert.equal((await snapshot(page)).points,20);
  assert.ok(gateway.state.revealCalls.every(position=>position===1));
}

async function recheckPublication(page,gateway,fixture) {
  await go(page,'profile');
  await login(page);
  await go(page,'shop');
  await page.click('#purchase-packs button[type=submit]');
  await page.waitForSelector('#place-order:enabled');
  const initialReads=gateway.state.catalogReads;
  const original=fixture.cards[0].approved_story;
  fixture.cards[0].approved_story='An otherwise valid edit to the already published story.';
  await assert.rejects(page.evaluate(()=>window.pawAccount.refresh()));
  assert.ok(gateway.state.catalogReads>initialReads,'Explicit refresh must re-read the selected publication');
  const rejected=await snapshot(page);
  assert.ok(rejected.signedIn&&rejected.error);
  assert.equal(rejected.canOrder,false);
  assert.equal(await page.isVisible('#place-order:enabled'),false,'The stale account checkout must close');
  await assert.rejects(page.evaluate(id=>window.pawAccount.placeOrder(2,id),uuid(89)));
  assert.equal(gateway.state.orderCalls,0);

  fixture.cards[0].approved_story=original;
  await go(page,'profile');
  await page.click('#paw-refresh');
  await page.waitForFunction(()=>window.pawAccount.snapshot().canOrder);
  const restored=await snapshot(page);
  assert.equal(restored.error,'');
  assert.equal(restored.catalog.find(card=>card.id===fixture.cards[0].card_id).approved_story,original);
  await go(page,'shop');
  await page.waitForSelector('#purchase-packs button[type=submit]:enabled');
  await externalScreen(page);
}

async function priorEdition(page,gateway,fixture) {
  await go(page,'profile');
  await login(page);
  await go(page,'shop');
  await order(page);
  await page.click('#action');
  await page.waitForSelector('.active-card');
  await go(page,'profile');
  const usePrior=page.locator('[data-edition="'+uuid(72)+'"]');
  await usePrior.locator('xpath=ancestor::details').locator('summary').click();
  await usePrior.click();
  await page.waitForFunction(id=>window.pawAccount.snapshot().edition?.id===id,uuid(72));
  const old=await snapshot(page);
  assert.equal(old.canOrder,false);
  assert.equal(old.points,0);
  assert.equal(old.collection[0].card.pet_name,fixture.cards[0].pet_name,'Preserve historic owned metadata');
  const native=JSON.parse(await page.textContent('#story-data')).rows;
  assert.deepEqual(old.catalog.map(row=>row.source_case_id),native.map(row=>String(row.id)));
  assert.deepEqual(old.catalog.map(row=>row.serial),native.map((_,i)=>i+1));
  await go(page,'shop');
  assert.match(await page.innerText('#shop-view'),bc);
  assert.equal(await page.isVisible('#purchase-packs button[type=submit]'),false);
  await page.reload();
  await page.waitForFunction(id=>window.pawAccount.snapshot().edition?.id===id,uuid(72));
  await go(page,'profile');
  await page.locator('[data-edition="'+fixture.edition.id+'"]:visible').first().click();
  await page.waitForFunction(id=>window.pawAccount.snapshot().edition?.id===id,fixture.edition.id);
  await go(page,'shop');
  await page.waitForFunction(title=>document.querySelector('#shop-view h1').textContent.trim()===title,fixture.edition.title);
  await externalScreen(page);
  assert.equal((await snapshot(page)).points,20);
  assert.ok(gateway.state.revealCalls.every(position=>position===1));
}

async function run(browser,dir,width,name,exercise,edit) {
  const fixture=externalCatalog();
  edit?.(fixture);
  const failures=[];
  const gateway=mockGateway(dir,failures,true,true,fixture);
  const mobile=width===390;
  const context=await browser.newContext({
    viewport:{width,height:mobile?844:900},isMobile:mobile,hasTouch:mobile,
    serviceWorkers:'block',reducedMotion:'reduce'
  });
  try{
    await context.route('**/*',gateway.route);
    const page=await context.newPage();
    page.setDefaultTimeout(15000);
    page.on('pageerror',error=>failures.push(error));
    await page.clock.setFixedTime(new Date(now));
    await exercise(page,gateway,fixture);
    assert.deepEqual(failures,[]);
    console.log(width,name,'passed');
  }catch(error){
    console.error(width,name,...failures);
    throw error;
  }finally{
    await context.close();
  }
}

async function portableCampaign(browser,parent,hasDonation){
  const dir=fs.mkdtempSync(path.join(parent,'portable-'));
  const fixture=externalCatalog();
  const donationUrl=hasDonation?'https://give.example.org/official?ref=field&edition=1':null;
  const manifest={schema:'pawprints.campaign.v1',id:'harbour-2026',title:fixture.edition.title,
    charityName:'Harbour Friends & Rescue',sourceOrigin:charity,donationUrl,
    startsAt:'2026-12-08T08:00:00Z',endsAt:'2026-12-18T08:00:00Z',
    rows:fixture.cards.map(c=>({id:c.source_case_id,name:c.pet_name,url:c.source_url,
      species:'Animal',need:'Care',story:c.approved_story,tone:'olive'}))};
  const campaignFile=path.join(dir,'fixture.json');
  fs.writeFileSync(campaignFile,JSON.stringify(manifest));
  build(dir,{campaignFile});
  await run(browser,dir,390,hasDonation?'matching approved donation processor':'no configured donation link',async page=>{
    await go(page,'shop');
    await externalScreen(page);
    const guestLinks=await donationLinks(page);
    assert.equal(guestLinks.length,2);
    for(const link of guestLinks){assert.equal(link.href,donationUrl);assert.equal(link.hidden,!hasDonation);}
    await go(page,'profile');await login(page);await go(page,'shop');
    await page.waitForFunction(name=>document.querySelector('#shop-view .eyebrow').textContent===name,manifest.charityName);
    await externalScreen(page);
    const links=await donationLinks(page);
    assert.equal(links.length,2);
    for(const link of links){
      assert.equal(link.href,donationUrl);
      assert.equal(link.hidden,!hasDonation);
      if(hasDonation)assert.ok(link.label.includes(manifest.charityName));
    }
    if(hasDonation){
      await go(page,'profile');
      const prior=page.locator('[data-edition="'+uuid(72)+'"]');
      await prior.locator('xpath=ancestor::details').locator('summary').click();
      await prior.click();
      await page.waitForFunction(id=>window.pawAccount.snapshot().edition?.id===id,uuid(72));
      await noDonation(page);
      await page.locator('[data-edition="'+fixture.edition.id+'"]:visible').first().click();
      await page.waitForFunction(id=>window.pawAccount.snapshot().edition?.id===id,fixture.edition.id);
      assert.deepEqual(await donationLinks(page),links);
    }
    await go(page,'profile');await page.click('#paw-signout');
    await page.waitForSelector('#paw-send button:enabled');
    assert.deepEqual(await donationLinks(page),guestLinks);
  },fixture=>{fixture.priorGuest=hasDonation;});
}

module.exports={externalCatalog};
if(require.main===module)(async()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'paw-external-catalog-'));
  let browser;
  try{
    build(dir);
    browser=await chromium.launch({executablePath:process.env.PAW_CHROMIUM||undefined});
    await portableCampaign(browser,dir,true);
    await portableCampaign(browser,dir,false);
    for(const width of [1440,390])await run(browser,dir,width,'external edition and guest restoration',validCatalog);
    await run(browser,dir,1440,'recheck and recover an edited publication',recheckPublication);
    await run(browser,dir,390,'switch between external and earlier native editions',priorEdition,fixture=>{fixture.priorGuest=true;});
    await run(browser,dir,1440,'altered reveal rejected',alteredReveal);
    await run(browser,dir,390,'wrong origin rejected',invalidCatalog,({cards})=>{
      cards[0].source_url='https://wrong.example.org/story/1/';
      cards[0].source_case_id=sourceId(cards[0].source_url);
    });
    await run(browser,dir,390,'wrong digest rejected',invalidCatalog,({cards})=>{
      cards[0].source_case_id='0123456789abcd';
    });
    await run(browser,dir,390,'markup rejected',invalidCatalog,({cards})=>{
      cards[0].approved_story='<img data-untrusted src="https://wrong.example.org/pixel">';
    });
    await run(browser,dir,390,'untrusted campaign title rejected',invalidCatalog,({edition})=>{
      edition.title='<script data-untrusted>alert(1)</script>';
    });
    await run(browser,dir,390,'duplicate canonical story rejected',invalidCatalog,({cards})=>{
      cards[1].source_url=cards[0].source_url+'&utm_source=other';
      cards[1].source_case_id=sourceId(cards[1].source_url);
    });
    await run(browser,dir,390,'image destination rejected',invalidCatalog,({cards})=>{
      cards[0].source_url=charity+'/uploads/pet.webp';
      cards[0].source_case_id=sourceId(cards[0].source_url);
    });
    await run(browser,dir,390,'credential-bearing URL rejected',invalidCatalog,({cards})=>{
      cards[0].source_url='https://user@care.example.org/story/1';
      cards[0].source_case_id=sourceId(cards[0].source_url);
    });
    await run(browser,dir,390,'unsafe URL rejected',invalidCatalog,({cards})=>{
      cards[0].source_url='javascript:alert(1)';
      cards[0].source_case_id=sourceId(cards[0].source_url);
    });
  }finally{
    await browser?.close();
    fs.rmSync(dir,{recursive:true,force:true});
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
