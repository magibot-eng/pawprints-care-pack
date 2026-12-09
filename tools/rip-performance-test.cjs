// Run from a built checkout. PAW_PRIVATE=1 selects the local photo edition.
// PAW_BASELINE=1 collects the same counters without enforcing optimization budgets.
// PAW_TEST_TIME can pin a date inside an alternate campaign window.
// Pass 'prints' for just the static photo, border and source checks.
// No production instrumentation, network traffic, account or persistent profile.
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs'),{createHash}=require('node:crypto');
const {chromium}=require(process.env.PAW_PLAYWRIGHT||'playwright');
const root=path.resolve(process.env.PAW_DIST||(process.env.PAW_PRIVATE==='1'?'private-review':'dist'));
const baseline=process.env.PAW_BASELINE==='1';
const origin='https://performance.test';

function instrument(){
  const stats=window.ripStats={renders:0,uploads:0,bytes:0,attributes:0};
  const gl=WebGL2RenderingContext.prototype,upload=gl.bufferSubData;
  gl.bufferSubData=function(...args){
    if(this.canvas.classList.contains('rip3d-canvas')){
      stats.uploads++;
      const src=args[2],size=src?.BYTES_PER_ELEMENT||1;
      stats.bytes+=args[4]?args[4]*size:(src?.byteLength||0)-(args[3]||0)*size;
    }
    return upload.apply(this,args);
  };
  // The DOM handoff relies on one data-state notification per painted frame.
  new MutationObserver(records=>{
    for(const r of records)if(r.target.classList.contains('rip3d-canvas')){
      stats.attributes++;
      if(r.attributeName==='data-state')stats.renders++;
    }
  }).observe(document,{subtree:true,attributes:true,attributeFilter:['data-state','data-story','data-peel']});
}
async function printChecks(checkExternal){
  const rows=JSON.parse(document.querySelector('#story-data').textContent).rows;
  const faces=rows.map((s,i)=>window.pawPrint(s,i));
  const digest=async value=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))),n=>n.toString(16).padStart(2,'0')).join('');
  const fingerprint=await digest([...faces,window.pawBack].join('\n'));
  // Compare the image payload and the rendered interior independently of
  // the new bevel. Raster hashes are comparable on the same browser/OS only.
  const canvas=document.createElement('canvas');canvas.width=1000;canvas.height=1400;
  const g=canvas.getContext('2d',{willReadFrequently:true}),interiors=[],photos={};
  const hashBytes=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),n=>n.toString(16).padStart(2,'0')).join('');
  for(const [i,src] of faces.entries()){
    const svg=decodeURIComponent(src.slice(src.indexOf(',')+1));
    const doc=new DOMParser().parseFromString(svg,'image/svg+xml');
    const image=doc.querySelector('image');
    if(image){
      const uri=image.getAttributeNS('http://www.w3.org/1999/xlink','href')||image.getAttribute('href');
      photos[rows[i].id]=await hashBytes(Uint8Array.from(atob(uri.split(',')[1]),c=>c.charCodeAt(0)));
    }
    const im=new Image();im.src=src;await im.decode();
    g.clearRect(0,0,1000,1400);g.drawImage(im,0,0);
    interiors.push(await hashBytes(g.getImageData(32,32,936,1336).data));
    const kind=window.pawPrintFinish(rows[i]);
    if(checkExternal&&kind!=='satin'){
      let warm=0,cool=0,total=0;
      for(const x of [12,987]){
        const strip=g.getImageData(x,80,1,1240).data;
        for(let j=0;j<strip.length;j+=4){
          const [r,g,b]=strip.subarray(j,j+3);
          if(r>b+60&&g>b+25)warm++;
          if(b>r+30||b>g+45)cool++;
          total++;
        }
      }
      if((kind==='gold'?warm:cool)/total<.60)throw Error('Missing distinctive '+kind+' border');
    }
  }
  const samples=[];
  for(let pass=0;pass<6;pass++){
    const start=performance.now();
    for(let i=0;i<180;i++){
      const j=i%rows.length;
      if(window.pawPrint(rows[j],j)!==faces[j])throw Error('Unstable print cache');
    }
    if(pass)samples.push(performance.now()-start);
  }
  if(checkExternal){
    // Reuse a real numeric ID deliberately, including after warming the native
    // cache. No local caption, private photo or charity identity may follow it.
    const native=rows[0],external={...native,id:'1613',name:'Fern & Moss',species:'Wildlife',
      need:'Recovery',url:'https://care.example.org/appeals/1613',accountSource:'care.example.org',serial:3};
    const read=s=>decodeURIComponent(window.pawPrint(s,0).split(',').slice(1).join(','));
    for(const row of [external,{...external,accountSource:null},{...external,accountSource:null,url:'https://medical.spca.bc.ca.example.org/1613'}]){
      const svg=read(row),doc=new DOMParser().parseFromString(svg,'image/svg+xml');
      if(doc.querySelector('parsererror,image,script,foreignObject')||/BC SPCA APPEAL|burns on all four paws/i.test(svg)||
          !doc.documentElement.textContent.includes('Fern & Moss')||!doc.documentElement.textContent.includes(new URL(row.url).hostname))
        throw Error('External print leaked native artwork or lost its source');
    }
    if(window.pawPrint(native,0)!==faces[0])throw Error('Cross-catalog cache contamination');
  }
  return {fingerprint,interior:await digest(interiors.join(',')),cards:rows.length,photos,median180ms:samples.sort((a,b)=>a-b)[2]};
}
async function run(browser,mode){
  const mobile=mode!=='desktop',reduced=mode==='reduced'||mode==='prints';
  const ctx=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1366,height:768},
    hasTouch:mobile,isMobile:mobile,reducedMotion:reduced?'reduce':'no-preference',serviceWorkers:'block'});
  try{
    const p=await ctx.newPage(),errors=[];
    p.setDefaultTimeout(60000);p.on('pageerror',e=>errors.push(e.message));
    await ctx.route('**/*',route=>{
      const u=new URL(route.request().url());
      if(u.origin!==origin||route.request().method()!=='GET')return route.abort();
      const file=({'/':'index.html','/rip3d.js':'rip3d.js'})[u.pathname];
      return file?route.fulfill({path:path.join(root,file)}):route.fulfill({status:404});
    });
    await p.addInitScript(instrument);
    await p.clock.setFixedTime(new Date(process.env.PAW_TEST_TIME||'2026-12-09T00:00:00Z'));
    await p.goto(origin+'/');
    const result={mode,...await p.evaluate(printChecks,!baseline)};
    const photoIds=Object.keys(result.photos);
    if(process.env.PAW_PRIVATE==='1'){
      assert.equal(photoIds.length,result.cards,'Every private case must carry its own original photo');
      for(const id of photoIds){
        assert(/^\d+$/.test(id));
        const original=fs.readFileSync(path.resolve('.private-photos',id+'.webp'));
        assert.equal(result.photos[id],createHash('sha256').update(original).digest('hex'));
      }
    }else assert.equal(photoIds.length,0,'Public fixture must have no embedded photo');
    result.photos=photoIds.length;
    console.log('prints',JSON.stringify(result));
    if(mode==='prints')return;
    const press=s=>mobile?p.tap(s):p.click(s);
    await press('#quantity-more');await press('#purchase-packs button[type=submit]');await press('#place-order');
    await p.waitForURL(/#rip$/);
    if(reduced)assert.equal(await p.locator('.rip3d-canvas').count(),0);
    else await p.waitForFunction(()=>!!window.pawRip3d?.getSeamBounds());
    // Use exactly twelve input samples, separated by real browser frames.
    const sweep=()=>p.evaluate(async()=>{
      const frame=()=>new Promise(done=>requestAnimationFrame(done));
      const stage=document.querySelector('.stage'),before={...window.ripStats};
      for(let i=0;i<12;i++){
        stage.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,pointerType:'mouse',
          clientX:innerWidth*(.3+.03*i),clientY:innerHeight*.45}));
        await frame();await frame();
      }
      return Object.fromEntries(Object.keys(before).map(k=>[k,window.ripStats[k]-before[k]]));
    });
    await p.waitForTimeout(950);
    result.sealed=await sweep();
    if(!reduced){
      assert(result.sealed.renders>=10,'Hover must still move the pack');
      if(!baseline)assert.equal(result.sealed.uploads,0,'Rigid hover should not rewrite mesh buffers');
      const r=await p.evaluate(()=>window.pawRip3d.getSeamBounds());
      const x=r.right-16,y=(r.top+r.bottom)/2,end=x-(r.right-r.left)*.73;
      if(mobile){
        const cdp=await ctx.newCDPSession(p);
        const touch=(type,touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
        await touch('touchStart',[{x,y}]);await touch('touchMove',[{x:end,y}]);await touch('touchEnd',[]);
      }else{
        await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(end,y,{steps:8});await p.mouse.up();
      }
    }else await press('#action');
    await p.waitForSelector('.active-card[data-card="0"]');
    await p.waitForSelector('#action:enabled');
    await press('.active-card');await p.waitForSelector('#inspect[open]');
    await p.keyboard.press('Escape');await p.waitForSelector('#inspect',{state:'hidden'});
    for(let i=1;i<5;i++){
      await press('#action');await p.waitForSelector('.active-card[data-card="'+i+'"]');
    }
    await press('#action');await p.waitForSelector('.stage #recap');
    assert.equal(await p.locator('#grid button[data-case]').count(),5);
    await p.waitForTimeout(1100);
    result.covered=await sweep();
    if(!baseline)assert.equal(result.covered.renders,0,'The opaque recap owns this interaction');
    await press('#reset');
    if(!reduced)await p.waitForFunction(()=>window.pawRip3d?.getSeamBounds()&&!document.querySelector('[data-awaiting-pack]'));
    assert(await p.locator('#action').isEnabled());
    assert.deepEqual(errors,[]);
    console.log('PASS',JSON.stringify(result));
  }finally{await ctx.close();}
}
(async()=>{
  const modes=process.argv.length>2?process.argv.slice(2):['desktop','touch','reduced'];
  assert(modes.every(m=>['desktop','touch','reduced','prints'].includes(m)));
  const browser=await chromium.launch({executablePath:process.env.PAW_CHROMIUM||undefined,
    args:modes.every(m=>m==='reduced'||m==='prints')?['--disable-gpu']:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  try{for(const mode of modes)await run(browser,mode);}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
