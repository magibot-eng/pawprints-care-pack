// Build first, then node tools/craft-table-test.cjs [desktop mobile fallback].
// PAW_PRIVATE=1 selects the local private-review build. Evidence always stays
// in a fresh temporary directory. No orders, analytics or photos leave Chrome.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {chromium} = require(process.env.PAW_PLAYWRIGHT || 'playwright');
const privateMode = process.env.PAW_PRIVATE === '1';
const root = path.resolve(__dirname, '..', privateMode ? 'private-review' : 'dist');
const evidence = fs.mkdtempSync(path.join(os.tmpdir(), privateMode ? 'paw-private-table-' : 'paw-table-'));
const origin = 'https://pawprints.test';
const modes = process.argv.length > 2 ? process.argv.slice(2) : ['desktop','mobile','fallback'];
console.log('Local screenshots:', evidence);

async function run(browser, mode) {
  assert(['desktop','mobile','fallback'].includes(mode), 'Unknown test mode');
  const touch = mode !== 'desktop', reduced = mode === 'fallback';
  const viewport = touch ? {width:390,height:844} : {width:1366,height:768};
  const page = await browser.newPage({
    viewport, isMobile:touch, hasTouch:touch, serviceWorkers:'block',
    reducedMotion:reduced ? 'reduce' : 'no-preference'
  });
  page.setDefaultTimeout(60000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const $ = s => page.locator(s);
  const activate = l => touch ? l.tap() : l.click();
  const press = s => activate($(s));
  const snap = name => page.screenshot({path:path.join(evidence,mode+'-'+name+'.png')});
  const wait = ms => page.waitForTimeout(ms);
  const remaining = () => page.evaluate(() => window.pawShop.remaining());
  const active = i => $('.active-card[data-card="'+i+'"]');
  const dialog = $('#inspect[open]');
  const tiles = $('#grid button[data-case]');
  const stagePaint = () => $('.stage').evaluate(el => {
    const css=getComputedStyle(el);
    return [css.backgroundImage,css.backgroundColor];
  });
  const cdp = touch && await page.context().newCDPSession(page);
  async function drag(x,y,dx,dy,shot) {
    const send = (type,points) => cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points});
    if(touch)await send('touchStart',[{x,y}]);
    else {await page.mouse.move(x,y);await page.mouse.down();}
    for(let i=1;i<=8;i++){
      const point={x:x+dx*i/8,y:y+dy*i/8};
      if(touch)await send('touchMove',[point]);
      else await page.mouse.move(point.x,point.y);
      if(shot && i===5)await snap(shot);
    }
    if(touch)await send('touchEnd',[]);
    else await page.mouse.up();
  }
  async function sealed(n) {
    await page.waitForURL(/#rip$/);
    await $('#action:enabled').waitFor();
    assert.equal(await remaining(),n);
    assert(!await $('.active-card').isVisible());
    assert(!await $('#recap').isVisible());
    if(reduced){
      await $('#pack .seal').waitFor();
      assert(!await $('.rip3d-canvas').isVisible());
    }else{
      await page.waitForFunction(()=>window.pawRip3d?.getSeamBounds());
      const canvas=$('.stage[data-rip3d=ready] canvas.rip3d-canvas');
      await canvas.waitFor();
      assert(await canvas.evaluate(el=>{
        const gl=el.getContext('webgl2');
        return gl && !gl.isContextLost() && gl.drawingBufferWidth>0 && gl.drawingBufferHeight>0;
      }),'A live WebGL drawing buffer is required');
    }
  }
  async function inspectFrom(trigger, dismissal, shot) {
    // Keep the actual originating node. Matching another card by name or
    // selecting the first button on close would miss lost or misplaced focus.
    const source=await trigger.elementHandle();
    const id=await trigger.getAttribute('data-case');
    await activate(trigger);
    await dialog.waitFor();
    await $('#detail .inspect-turn').waitFor();
    await $('#detail .story-copy').waitFor();
    await page.waitForFunction(()=>document.activeElement===document.querySelector('#close'));
    assert(await source.evaluate(async el=>{
      const row=JSON.parse(document.querySelector('#story-data').textContent).rows.find(r=>String(r.id)===el.dataset.case);
      const image=document.querySelector('#detail .inspect-turn .printed img');
      await image.decode();
      return image.naturalWidth>0 && image.src===el.querySelector('.face img, img').src &&
        document.querySelector('#detail .story-copy a').href===row.url &&
        document.querySelector('#pet-name').textContent===row.name;
    }),'Inspected print, title and appeal must match case '+id);
    if(shot){await wait(550);await snap(shot);}
    if(dismissal==='outside'){
      // Use a real viewport press outside both content panels. Also works
      // when the native dialog itself is a transparent full-screen layer.
      const point=await page.evaluate(()=>{
        const occupied=[...document.querySelectorAll('#detail .inspect-turn,#detail .story-copy,#close,#inspect-flip')]
          .map(el=>el.getBoundingClientRect());
        const dialog=document.querySelector('#inspect').getBoundingClientRect();
        const candidates=[[5,innerHeight/2],[innerWidth-5,innerHeight/2],[innerWidth/2,5],
          [innerWidth/2,innerHeight-5],[5,5],[innerWidth-5,innerHeight-5]];
        const inside=([x,y],r)=>x>=r.left&&x<=r.right&&y>=r.top&&y<=r.bottom;
        return candidates.find(p=>!inside(p,dialog)) || candidates.find(p=>!occupied.some(r=>inside(p,r)));
      });
      assert(point,'Inspector needs an exposed backdrop');
      if(touch)await page.touchscreen.tap(...point);
      else await page.mouse.click(...point);
    }else if(dismissal==='escape')await page.keyboard.press('Escape');
    else await press('#close');
    await dialog.waitFor({state:'hidden',timeout:5000});
    await page.waitForFunction(el=>el.isConnected&&document.activeElement===el,source,{timeout:3500})
      .catch(()=>{throw Error('Focus did not return to the exact '+id+' trigger after '+dismissal);});
    await source.dispose();
  }
  const counts=ids=>ids.reduce((map,id)=>map.set(id,(map.get(id)||0)+1),new Map());
  const progress=()=>page.evaluate(()=>{
    const {points,cardCount}=window.pawCampaign.getSummary();
    const records=JSON.parse(localStorage.getItem('pawprints-print-copies-v1')||'{}');
    return {points,cardCount,remaining:window.pawShop.remaining(),
      copies:Object.fromEntries(Object.entries(records).map(([id,entry])=>[id,entry.count]))};
  });
  async function groupedAmounts(draw){
    const expected=counts(draw);
    const rows=$('#amounts li');
    assert.equal(await rows.count(),expected.size,'One allocation row per distinct appeal');
    const seen=new Set();
    let total=0;
    for(const row of await rows.all()){
      assert(await row.isVisible(),'Allocation must be visible without expanding a disclosure');
      const id=await row.getAttribute('data-case');
      assert(expected.has(id)&&!seen.has(id),'Each allocation needs a unique drawn case ID');
      seen.add(id);
      const match=(await row.innerText()).match(/C\$\s*(\d+)(?:\.00)?(?![\d.])/);
      assert(match,'Missing C$ amount for '+id);
      const dollars=Number(match[1]);
      assert.equal(dollars,expected.get(id),'Each occurrence contributes C$1');
      total+=dollars;
    }
    assert.equal(total,5,'The grouped allocation must account for all C$5');
  }
  async function checkSpread(draw,paint) {
    assert.equal(new URL(page.url()).hash,'#rip');
    await $('.stage #recap').waitFor();
    await $('#reset').waitFor();
    await $('#pack-rail').waitFor();
    assert.deepEqual(await stagePaint(),paint,'The opening table background changed at recap');
    assert.deepEqual(await tiles.evaluateAll(nodes=>nodes.map(el=>el.dataset.case)),draw);
    await groupedAmounts(draw);
    const faults=await page.evaluate(async()=>{
      const cards=[...document.querySelectorAll('#grid button[data-case]')];
      await Promise.all(cards.map(c=>c.querySelector('img').decode()));
      const rail=document.querySelector('#pack-rail'),reset=document.querySelector('#reset');
      const nodes=[...cards,rail,reset],errors=[];
      const rects=nodes.map(el=>el.getBoundingClientRect());
      const label=i=>i<5?'card '+(i+1):i===5?'rail':'next pack';
      for(let i=0;i<nodes.length;i++){
        const r=rects[i];
        if(r.width<1||r.height<1||r.left<-.5||r.top<-.5||r.right>innerWidth+.5||r.bottom>innerHeight+.5)
          errors.push(label(i)+' outside viewport '+JSON.stringify(r));
        for(let j=0;j<i;j++){
          const q=rects[j];
          if(Math.min(r.right,q.right)-Math.max(r.left,q.left)>.5 &&
             Math.min(r.bottom,q.bottom)-Math.max(r.top,q.top)>.5)
            errors.push(label(j)+' overlaps '+label(i));
        }
        if(i===5)continue;
        for(const [u,v] of i<5?[[.5,.5],[.15,.15],[.85,.15],[.15,.85],[.85,.85]]:[[.5,.5]]){
          const hit=document.elementFromPoint(r.left+u*r.width,r.top+v*r.height);
          if(!nodes[i].contains(hit))errors.push(label(i)+' obscured at '+u+','+v+' by '+hit?.tagName+'#'+hit?.id);
        }
      }
      const pack=rail.querySelector('button'),r=pack?.getBoundingClientRect();
      if(!r||!pack.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)))errors.push('Remaining sealed pack is obscured');
      return errors;
    });
    assert.deepEqual(faults,[],'Spread must fit the viewport without scrolling or covering controls: '+faults.join(', '));
  }
  try{
    await page.route('**/*',route=>{
      const req=route.request(),u=new URL(req.url());
      if(u.origin!==origin||req.method()!=='GET')return route.abort();
      const file=path.resolve(root,u.pathname==='/'?'index.html':u.pathname.slice(1));
      if(!file.startsWith(root+path.sep)||!fs.existsSync(file))return route.fulfill({status:404,body:''});
      return route.fulfill({path:file});
    });
    await page.clock.setFixedTime(new Date('2026-12-09T00:00:00Z'));
    await page.goto(origin+'/');
    assert.equal(await page.evaluate(()=>!!JSON.parse(document.querySelector('#story-data').textContent).photoMode),privateMode);
    await press('#quantity-more');
    await page.waitForFunction(()=>document.querySelector('#pack-quantity').value==='2');
    await press('#purchase-packs button[type=submit]');
    await page.waitForURL(/#checkout$/);
    await press('#place-order');
    await sealed(2);
    // Exercise the normal random draw on desktop. In disposable touch sessions
    // repeat two appeals in nonadjacent slots, including the final face.
    let fixture=null;
    if(touch){
      fixture=await page.evaluate(()=>{
        const key='pawprints-demo-packs-v1',saved=JSON.parse(localStorage.getItem(key));
        const [a,b]=JSON.parse(document.querySelector('#story-data').textContent).rows.map(r=>String(r.id));
        const staged=saved.inventory.find(item=>item.id===saved.staged&&!item.opened);
        staged.caseIds=[a,b,a,b,a];
        localStorage.setItem(key,JSON.stringify(saved));
        return staged.caseIds;
      });
      await page.reload();
      await sealed(2);
    }
    await wait(650);
    const paint=await stagePaint();
    await snap('sealed');
    const seam=()=>page.evaluate(()=>window.pawRip3d?.getSeamBounds()||document.querySelector('#pack .seal').getBoundingClientRect().toJSON());
    const r=await seam();
    assert(r.left>=0&&r.right<=viewport.width&&r.top>=0&&r.bottom<=viewport.height,'Seam must fit before interaction');
    await drag(r.right-18,(r.top+r.bottom)/2,0,85);
    await wait(350);
    assert.equal(await remaining(),2,'Vertical motion consumed a pack');
    if(reduced){
      await $('#action').focus();
      await page.keyboard.press('Enter');
    }else{
      const s=await seam();
      await drag(s.right-18,(s.top+s.bottom)/2,-.76*(s.right-s.left),-6,'tear');
    }
    await active(0).waitFor();
    assert.equal(await remaining(),1);
    const draw=await page.evaluate(()=>window.pawGetPackDraw().map(String));
    assert.equal(draw.length,5);
    if(fixture)assert.deepEqual(draw,fixture,'Staged repeats must survive reload in slot order');
    assert.equal(await active(0).getAttribute('data-case'),draw[0]);
    await wait(1000);
    await snap('first');
    await inspectFrom(active(0),'outside','inspect');
    await inspectFrom(active(0),'escape');
    const face=await active(0).boundingBox();
    await drag(face.x+face.width*.5,face.y+face.height*.27,0,face.height*.48,'pull');
    await active(1).waitFor();
    assert(!await dialog.isVisible(),'A downward drag also opened inspection');
    for(let i=1;i<5;i++){
      await active(i).waitFor();
      assert.equal(await active(i).getAttribute('data-case'),draw[i]);
      if(i<4){await $('#action').focus();await page.keyboard.press('Enter');}
    }
    await inspectFrom(active(4),'outside','fifth-inspect');
    // Outlast the former 4.5 s automatic recap, including after inspection.
    await wait(5100);
    assert(await active(4).isVisible(),'Fifth card advanced without an intentional release');
    assert(!await $('#recap').isVisible());
    await snap('fifth-held');
    const unique=counts(draw),beforeReload=await progress();
    assert.deepEqual(beforeReload,{points:unique.size*20,cardCount:unique.size,
      remaining:1,copies:Object.fromEntries(unique)},'Score unique discoveries once and retain every physical copy');
    await page.reload();
    await active(4).waitFor();
    if(!reduced)await $('.stage[data-rip3d=ready] canvas.rip3d-canvas').waitFor();
    assert.deepEqual(await page.evaluate(()=>window.pawGetPackDraw().map(String)),draw);
    assert.equal(await active(4).getAttribute('data-case'),draw[4]);
    assert.deepEqual(await progress(),beforeReload,'Reload minted an extra copy or scored a repeat');
    if(reduced){
      await $('#action').focus();
      await page.keyboard.press('Enter');
    }else{
      const last=await active(4).boundingBox();
      await drag(last.x+last.width*.5,last.y+last.height*.27,0,last.height*.55,'final-pull');
    }
    await $('#recap').waitFor({timeout:18000});
    await wait(reduced?100:1100);
    await snap('spread');
    await checkSpread(draw,paint);
    await inspectFrom(tiles.nth(3),'escape','spread-inspect');
    await checkSpread(draw,paint);
    await snap('spread-return');
    await press('#reset');
    await sealed(1);
    await snap('next-sealed');
    if(await $('#binder').isVisible())await press('#binder');
    else {await press('#menu-popover summary');await press('#menu-popover a[href="#collection"]');}
    await page.waitForURL(/#collection$/);
    await $('#recap').waitFor();
    assert.deepEqual((await tiles.evaluateAll(nodes=>nodes.map(el=>el.dataset.case))).sort(),[...unique.keys()].sort());
    for(const tile of await tiles.all()){
      const n=unique.get(await tile.getAttribute('data-case'));
      if(n>1)assert((await tile.locator('..').innerText()).includes(n+' copies'),'Missing binder copy count '+n);
    }
    assert.deepEqual(await progress(),beforeReload,'Spreading, inspecting or staging another pack changed the collection');
    await snap('collection');
    await inspectFrom(tiles.last(),'button');
    assert.equal(new URL(page.url()).hash,'#collection');
    assert.equal(await remaining(),1);
    assert.deepEqual(errors,[]);
    console.log(mode,'PASS');
  }catch(error){
    console.error(error.message);
    await snap('failure').catch(()=>{});
    console.error(mode,page.url(),errors);
    throw error;
  }finally{await page.close();}
}

(async()=>{
  assert(fs.existsSync(path.join(root,'index.html')),'Build the offline app first');
  const browser=await chromium.launch({executablePath:process.env.PAW_CHROMIUM||undefined,
    args:modes.every(m=>m==='fallback')?['--disable-gpu']:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  try{for(const mode of modes)await run(browser,mode);}
  finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
