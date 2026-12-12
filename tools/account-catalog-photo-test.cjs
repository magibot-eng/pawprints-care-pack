// Offline only. Requires the nine local .private-photos/<case>.webp files.
// Run with node tools/account-catalog-photo-test.cjs. The real SDK uses an
// intercepted gateway. No images or screenshots are written to the checkout.
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {chromium}=require(process.env.PAW_PLAYWRIGHT||'playwright');
const {build,mockGateway,origin,now,uuid,login}=require('./account-wire-test.cjs');
const {externalCatalog}=require('./account-catalog-test.cjs');

const root=path.resolve(__dirname,'..');
const originals=JSON.parse(fs.readFileSync(path.join(root,'data/care-pack-edition.json'),'utf8')).rows;
assert.equal(originals.length,9);
const draws=[[0,1,2,3,4],[5,6,7,8,0]];
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const expectedPhotos=new Map(originals.map(row=>[
  String(row.id),digest(fs.readFileSync(path.join(root,'.private-photos',row.id+'.webp')))
]));
assert.equal(new Set(expectedPhotos.values()).size,9);

function nativeCatalog(){
  const edition={id:uuid(1),title:'The Care Pack',source_origin:'https://medical.spca.bc.ca'};
  const cards=originals.map((row,index)=>({
    campaign_id:edition.id,card_id:uuid(300-index),source_case_id:String(row.id),
    source_url:row.url,pet_name:row.name,finish:'standard',
    // Deliberately different from every source excerpt. This catches a
    // signed-in mapping that replaces the photo edition's original text.
    approved_story:'Reviewed account summary for '+row.name+'.'
  }));
  return {edition,cards,draws};
}

// Compare hashes with disk, independently of the application's embedded
// catalog. Keep private image data out of test logs even on assertion failure.
async function printDigest(image){
  return image.evaluate(async node=>{
    await node.decode();
    if(!node.src.startsWith('data:image/svg+xml'))throw Error('Expected an embedded print');
    const svg=decodeURIComponent(node.src.slice(node.src.indexOf(',')+1));
    const doc=new DOMParser().parseFromString(svg,'image/svg+xml');
    if(doc.querySelector('parsererror,foreignObject,script'))throw Error('Invalid print');
    const photos=doc.querySelectorAll('image');
    if(!photos.length){
      if(/data:image\/(webp|jpeg|png)/i.test(svg))throw Error('Unexpected raster bytes');
      return null;
    }
    if(photos.length!==1)throw Error('Expected a single embedded photograph');
    const href=photos[0].getAttribute('href')||photos[0].getAttribute('xlink:href');
    const prefix='data:image/webp;base64,';
    if(!href?.startsWith(prefix))throw Error('Expected embedded WebP bytes');
    const bytes=Uint8Array.from(atob(href.slice(prefix.length)),c=>c.charCodeAt(0));
    const hash=await crypto.subtle.digest('SHA-256',bytes);
    return Array.from(new Uint8Array(hash),byte=>byte.toString(16).padStart(2,'0')).join('');
  });
}

async function previews(page,photos){
  const other=originals.find(row=>row.species!==originals[0].species);
  for(const selector of ['#shop-pack-visual','#checkout-pack-visual']){
    const prints=page.locator(selector+' .shop-sample img');
    assert.equal(await prints.count(),2);
    const expected=photos?[expectedPhotos.get(originals[0].id),expectedPhotos.get(other.id)]:[null,null];
    for(let i=0;i<2;i++)assert.equal(await printDigest(prints.nth(i)),expected[i],selector+' sample '+i);
  }
}

async function inspect(page,face,card,expected,story){
  assert.equal(await face.getAttribute('data-case'),card.source_case_id);
  assert.equal(await printDigest(face.locator('.face img')),expected);
  await face.click();
  await page.waitForSelector('#inspect[open]');
  assert.equal(await printDigest(page.locator('#detail .printed img')),expected);
  assert.equal(await page.textContent('#pet-name'),card.pet_name);
  // One imported excerpt ends mid-list. Only its displayed copy is condensed;
  // the original bytes and article URL must remain untouched in the catalog.
  const expectedText=card.source_url==='https://medical.spca.bc.ca/animal/1613/' && story.endsWith('his legs, and…')
    ?'Figaro jumped into a tub of boiling water and suffered severe burns to all four paws and his legs.'
    :story;
  assert.equal(await page.textContent('#detail .story-copy p:not(.eyebrow)'),expectedText);
  assert.equal(await page.getAttribute('#detail a[href]','href'),card.source_url);
  await page.click('#close');
  await page.waitForSelector('#inspect',{state:'hidden'});
}

async function exercise(browser,dir,{photoBuild,external,width}){
  const fixture=external?{...externalCatalog(),draws}:nativeCatalog();
  const photos=photoBuild&&!external;
  const expected=card=>photos?expectedPhotos.get(card.source_case_id):null;
  const failures=[];
  const gateway=mockGateway(dir,failures,true,false,fixture);
  const mobile=width===390;
  const context=await browser.newContext({
    viewport:{width,height:mobile?844:900},isMobile:mobile,hasTouch:mobile,
    serviceWorkers:'block',reducedMotion:'reduce'
  });
  try{
    await context.route('**/*',gateway.route);
    const page=await context.newPage();
    page.on('pageerror',e=>failures.push(e));
    page.setDefaultTimeout(15000);
    await page.clock.setFixedTime(new Date(now));
    const go=route=>page.goto(origin+'/?release=full-bleed#'+route);
    await go('shop');
    await previews(page,photoBuild);
    await go('profile');
    await login(page);
    await go('shop');
    await previews(page,photos);
    await page.fill('#pack-quantity','2');
    await page.click('#purchase-packs button[type=submit]');
    await page.click('#place-order');
    await page.getByRole('button',{name:'Retry same order'}).click();
    await page.waitForURL(/#rip$/);
    assert.deepEqual(gateway.state.revealCalls,[]);
    for(const [packIndex,slots] of draws.entries()){
      if(packIndex)await page.click('#reset');
      for(const [position,index] of slots.entries()){
        const card=fixture.cards[index];
        const text=photos?originals[index].story:card.approved_story;
        await page.click('#action');
        const face=page.locator('.active-card[data-card="'+position+'"]');
        await face.waitFor();
        await inspect(page,face,card,expected(card),text);
        if(position===2){
          await page.reload();
          await face.waitFor();
          await inspect(page,face,card,expected(card),text);
          await previews(page,photos);
        }
      }
      if(await page.isVisible('#action'))await page.click('#action');
      await page.waitForSelector('#recap');
      const recap=page.locator('#grid [data-case]');
      assert.equal(await recap.count(),5);
      for(const [i,index] of slots.entries()){
        const card=fixture.cards[index];
        assert.equal(await recap.nth(i).getAttribute('data-case'),card.source_case_id);
        assert.equal(await printDigest(recap.nth(i).locator('img')),expected(card));
      }
    }
    await go('collection');
    await page.reload();
    await page.waitForFunction(()=>document.querySelectorAll('#grid [data-case]').length===9);
    for(const card of fixture.cards){
      const image=page.locator('#grid [data-case="'+card.source_case_id+'"] img');
      assert.equal(await printDigest(image),expected(card));
    }
    assert.equal(gateway.state.collection.length,9);
    await go('profile');
    await page.click('#paw-signout');
    await page.waitForSelector('#paw-send button:enabled');
    await go('shop');
    await previews(page,photoBuild);
    assert.deepEqual(failures,[]);
    console.log(width,photoBuild?'photo-enabled':'default',external?'external':'BC SPCA',
      'passed both previews, nine signed-in faces and stories, reload, inspectors, recaps, collection and guest restoration');
  }catch(error){
    console.error(...failures);
    throw error;
  }finally{
    await context.close();
  }
}

(async()=>{
  const scratch=fs.mkdtempSync(path.join(os.tmpdir(),'paw-account-photo-'));
  let browser;
  try{
    browser=await chromium.launch({executablePath:process.env.PAW_CHROMIUM||undefined});
    for(const photoBuild of [false,true]){
      const dir=path.join(scratch,photoBuild?'photos':'default');
      build(dir,{hackathonPhotos:photoBuild});
      const html=fs.readFileSync(path.join(dir,'dist/index.html'),'utf8');
      const shell=JSON.parse(html.match(/<script type="application\/json" id="story-data">([\s\S]*?)<\/script>/)[1]);
      assert.equal(shell.photoMode,photoBuild);
      assert.equal(shell.rows.length,9);
      assert.ok(!html.includes('https://medical.spca.bc.ca/wp-content/uploads/'),'Remote photo URL in build');
      if(!photoBuild)assert.ok(!html.includes('data:image/webp;base64,'),'Unexpected photo in default build');
      for(const [index,row] of shell.rows.entries()){
        assert.equal(row.id,originals[index].id);
        assert.equal(row.photoUrl,undefined);
        if(photoBuild){
          assert.equal(row.story,originals[index].story);
          assert.equal(row.isExcerpt,true);
          assert.equal(digest(Buffer.from(row.photo.split(',')[1],'base64')),expectedPhotos.get(row.id));
        }else assert.ok(!row.photo);
      }
      for(const width of [1440,390]){
        await exercise(browser,dir,{photoBuild,external:false,width});
        if(photoBuild)await exercise(browser,dir,{photoBuild,external:true,width});
      }
    }
  }finally{
    await browser?.close();
    fs.rmSync(scratch,{recursive:true,force:true});
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
