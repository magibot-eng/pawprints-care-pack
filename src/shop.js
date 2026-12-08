(() => {
  const q=s=>document.querySelector(s), MAX=12, key='pawprints-demo-packs-v1';
  let inventory=[], selected=null, active=null, qty=1, noteTimer, draft=null, receipt=null, placing=false;
  const validOrder=x=>x&&/^PP-[A-F0-9]{12}$/.test(x.ref)&&Number.isInteger(x.qty)&&x.qty>=1&&x.qty<=MAX;
  const money=n=>'C$'+(n*5).toFixed(2);
  const state=(next={})=>({inventory,active,draft,receipt,...next});
  const ref=()=>{let bytes=new Uint8Array(6);crypto.getRandomValues(bytes);return 'PP-'+Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join('').toUpperCase()};
  const catalog=new Set(stories.map(row=>String(row.id)));
  q('#edition-count').textContent=String(catalog.size);
  const complete=ids=>Array.isArray(ids)&&ids.length===5&&new Set(ids).size===5&&ids.every(id=>catalog.has(id));
  function draw(){
    const ids=(window.pawPackPool?window.pawPackPool.draw(stories):randomIds()).map(String);
    if(!complete(ids))throw new Error('A pack needs five distinct catalog cases.');
    return ids;
  }
  const write=next=>localStorage.setItem(key,JSON.stringify(next));
  // Before randomized packs, these were the five cards in reveal order.
  // Keep a legacy reader on the same face, even when the catalog is reordered.
  const original=['1613','1606','1601','1596','1574'];
  function repair(item,progress){
    if(complete(item.caseIds))return item.caseIds;
    if(complete(progress?.caseIds))return progress.caseIds.slice();
    const prior=Array.isArray(item.caseIds)?item.caseIds:progress?.caseIds;
    if(!Array.isArray(prior)&&!item.opened)return draw();
    const used=new Set();
    const ids=Array.from({length:5},(_,i)=>{
      const id=String(prior?.[i]);
      if(!catalog.has(id)||used.has(id))return null;
      used.add(id);return id;
    });
    const candidates=item.opened?[...new Set([...original,...catalog])]:draw();
    const spare=candidates.filter(id=>catalog.has(id)&&!used.has(id));
    return ids.map(id=>id??spare.shift());
  }
  function read(){
    const raw=JSON.parse(localStorage.getItem(key)||'null');
    if(!raw)return null;
    const saved=Array.isArray(raw)?{inventory:raw}:raw;
    const rows=Array.isArray(saved.inventory)?saved.inventory:[];
    const seen=new Set();
    const inventory=[];
    let active=null, staged=saved.staged;
    for(const item of rows){
      if(!item||typeof item.id!=='string'||!item.id||seen.has(item.id)||typeof item.opened!=='boolean')continue;
      seen.add(item.id);
      const progress=item.opened&&saved.active?.id===item.id?saved.active:null;
      const caseIds=repair(item,progress);
      const number=Number.isSafeInteger(item.number)&&item.number>0?item.number:inventory.length+1;
      const normalized={...item,number,caseIds};
      inventory.push(normalized);
      if(progress){
        const pos=progress.page;
        const known=complete(item.caseIds)?item.caseIds:complete(progress.caseIds)?progress.caseIds:
          item.caseIds??progress.caseIds??original;
        if(Number.isInteger(pos)&&pos>=-1&&pos<5&&(pos===-1||String(known[pos])===caseIds[pos])){
          active={id:item.id,page:pos,caseIds:caseIds.slice()};
        }else{
          // Never award a replacement case on reload when the saved face is gone.
          normalized.opened=false;
          staged=item.id;
        }
      }
    }
    const next={...saved,inventory,active,staged};
    if(JSON.stringify(raw)!==JSON.stringify(next))write(next);
    return next;
  }
  try{
    const saved=read();
    if(saved){
      if(validOrder(saved.draft)){draft=saved.draft;qty=draft.qty;}
      if(validOrder(saved.receipt))receipt=saved.receipt;
      inventory=saved.inventory;active=saved.active;
      selected=active?.id||inventory.find(x=>x.id===saved.staged&&!x.opened)?.id||null;
      const restored=inventory.find(x=>x.id===selected);
      if(restored)window.pawSetPackDraw(restored.caseIds.slice(),restored.id);
    }
  }catch{}
  const packArt=q('#pack').innerHTML;
  q('#shop-pack-visual').innerHTML='<div class="mini-wrapper preview-wrapper">'+packArt+'</div>';
  // Use the same non-interactive faces as the rip. Never source separate preview art.
  const otherSpecies=stories.findIndex(story=>story.species!==stories[0]?.species);
  const samples=[0,otherSpecies>0?otherSpecies:stories.length-1];
  for(const [side,index] of samples.entries()){
    const holder=document.createElement('div');
    holder.className='shop-sample '+(side?'sample-right':'sample-left');
    holder.innerHTML=stories[index]&&(!side||stories[index].photo)?card(stories[index],index,false):cardback;
    q('#shop-pack-visual').append(holder);
  }
  // A single presentation is reused at review, including the shared print faces.
  const preview=q('#shop-pack-visual');
  preview.classList.add('pack-display');
  const reviewArt=preview.cloneNode(true);
  reviewArt.removeAttribute('id');
  q('#checkout-pack-visual').append(q('.field-art').cloneNode(true),reviewArt);
  // Patch only the fields this interaction owns. A stale tab must never write
  // its old inventory across a freshly confirmed order in another tab.
  const latest=()=>state(read()||{});
  function persist(patch){try{const next={...latest(),...patch};write(next);if(Array.isArray(next.inventory))inventory=next.inventory;return true}catch{return false}}
  function inform(text){q('#shop-feedback').textContent=text;clearTimeout(noteTimer);noteTimer=setTimeout(()=>q('#shop-feedback').textContent='',7000);}
  function inProgress(){return !!active||(page>=0&&!finished);}
  const campaignOpen=()=>!window.pawCampaign||window.pawCampaign.isOpen();
  function applyPhase(){
    const open=campaignOpen(), ended=window.pawCampaign?.getSummary().phase==='ended';
    q('#purchase-packs').hidden=!open;
    q('#purchase-packs button[type=submit]').disabled=!open;
    q('#quantity-less').disabled=!open||qty<=1;
    q('#quantity-more').disabled=!open||qty>=MAX;
    q('#pack-quantity').disabled=!open;
    q('#place-order').disabled=!open||placing;
    q('#shop-closed').hidden=open;
    q('#shop-practice').hidden=!ended||inProgress();

    q('.shop-simulation').textContent=!ended?'Orders open when the campaign begins.':
      'Demo cards earn no points and aren’t saved to your collection.'+
      (inventory.some(x=>!x.opened)?' Your sealed packs still count toward your collection.':'');
  }
  function resume(){
    window.pawRoutes.go('rip');
    q('#action').focus({preventScroll:true});
  }
  q('#resume-pack').onclick=resume;
  q('#shop-practice').onclick=()=>{
    if(inProgress()){resume();return;}
    window.pawStagePractice();
  };
  function updateQty(){q('#pack-quantity').value=String(qty);q('#purchase-total').textContent=money(qty);applyPhase();}
  function renderRail(unopened){
    const rail=q('#pack-rail'), list=q('#rail-items');
    rail.hidden=!unopened.length;
    q('#rail-count').textContent=String(unopened.length);
    q('#rail-status').textContent='';
    list.replaceChildren();
    for(const item of unopened){
      const button=document.createElement('button');
      button.type='button';
      button.setAttribute('aria-pressed',String(item.id===selected));
      button.setAttribute('aria-label','Pack '+item.number);
      button.innerHTML='<span class="mini-wrapper" aria-hidden="true">'+packArt+'</span>';
      button.append('Pack '+item.number);
      button.onclick=()=>{
        if(inProgress()){
          q('#rail-status').textContent='Finish this pack before switching.';
          return;
        }
        select(item.id);
      };
      list.append(button);
    }
    requestAnimationFrame(()=>{
      const chosen=list.querySelector('[aria-pressed=true]');
      if(!chosen)return;
      list.scrollTop=chosen.offsetTop-(list.clientHeight-chosen.offsetHeight)/2;
      list.scrollLeft=chosen.offsetLeft-(list.clientWidth-chosen.offsetWidth)/2;
    });
  }
  function render(){
    const unopened=inventory.filter(x=>!x.opened);
    renderRail(unopened);
    applyPhase();
    q('.pack-tray').hidden=!unopened.length&&!inProgress();
    q('#tray-progress').hidden=!inProgress();
    q('.tray-help').hidden=!unopened.length||inProgress();
    q('#pack-tray-count').textContent=String(unopened.length);q('#rip-shop-label').textContent=unopened.length?'Choose a sealed pack ('+unopened.length+')':'Choose a pack';
    q('#pack-tray-items').innerHTML='';
    if(!unopened.length){return;}
    for(const item of unopened){
      const b=document.createElement('button');b.type='button';b.className='tray-pack'+(selected===item.id?' selected':'');b.setAttribute('aria-label','Bring pack '+item.number+' forward');b.setAttribute('aria-pressed',String(selected===item.id));b.innerHTML='<span class="mini-wrapper" aria-hidden="true">'+packArt+'</span><span class="tray-pack-label">Pack '+item.number+'</span>';
      b.onclick=()=>select(item.id);q('#pack-tray-items').append(b);
    }
  }
  function select(id,replace=false){
    if(inProgress()){q('#tray-progress').hidden=false;q('#resume-pack').focus();q('#tray-progress').scrollIntoView({block:'nearest'});return;}
    const item=inventory.find(x=>x.id===id&&!x.opened);if(!item)return;
    if(window.pawResetPack?.()===false)return;
    if(window.pawSetPackDraw(item.caseIds.slice(),item.id)===false)return;
    selected=id;
    // Confirmation already persisted its first pack with the order.
    if(!replace)persist({staged:id});
    q('.stage').classList.remove('shop-empty');
    q('.stage').classList.add('pack-staged');
    render();
    window.pawRefreshPack?.();
    window.pawRoutes?.go('rip',{replace});q('#action').focus({preventScroll:true});
  }
  q('#quantity-less').onclick=()=>{qty=Math.max(1,qty-1);updateQty();};q('#quantity-more').onclick=()=>{qty=Math.min(MAX,qty+1);updateQty();};
  q('#pack-quantity').oninput=e=>{
    const value=e.target.valueAsNumber;
    if(!Number.isInteger(value)||value<1||value>MAX)return;
    qty=value;q('#purchase-total').textContent=money(qty);applyPhase();
  };
  q('#pack-quantity').onchange=e=>{qty=Math.max(1,Math.min(MAX,Math.floor(Number(e.target.value)||1)));updateQty();};
  function renderCheckout(message=''){
    q('#order-review').hidden=!draft;q('#checkout-empty').hidden=!!draft;
    if(draft){
      q('#checkout-qty').textContent=draft.qty+' '+(draft.qty===1?'pack':'packs');
      q('#checkout-total').textContent=money(draft.qty);
      q('#checkout-feedback').textContent=message||(!campaignOpen()?'This campaign has ended.':'');
    }
    applyPhase();
  }
  q('#purchase-packs').onsubmit=e=>{
    e.preventDefault();if(!campaignOpen()){applyPhase();inform('This campaign has ended.');return;}
    qty=Math.max(1,Math.min(MAX,Math.floor(Number(q('#pack-quantity').value)||1)));updateQty();
    draft={ref:ref(),qty};if(!persist({draft})){draft=null;inform('Your browser couldn’t save this order.');return;}window.pawRoutes?.go('checkout');
  };
  q('#checkout-cancel').onclick=()=>{if(placing)return;const ref=draft?.ref;draft=null;try{const saved=latest();if(saved.draft?.ref===ref)write({...saved,draft:null})}catch{}renderCheckout();window.pawRoutes?.go('shop');};
  q('#place-order').onclick=async()=>{
    if(placing||!draft)return;
    if(!campaignOpen()){renderCheckout('This campaign has ended. No order was placed.');return;}
    placing=true;q('#place-order').disabled=true;let note='';
    const choice={...draft}, previousActive=active?.id;
    try{
      const commit=()=>{
        if(!campaignOpen())return 'This campaign has ended. No order was placed.';
        const saved=read();
        let current=saved?.inventory||inventory;
        if(saved?.receipt?.ref===choice.ref||current.some(x=>x.id?.startsWith(choice.ref+'-'))){
          inventory=current;active=saved?.active||null;receipt=choice;draft=null;return '';
        }
        if(saved&&saved.draft?.ref!==choice.ref)return 'This order changed in another tab. Return to the Pack Shop to review it again.';
        const latestActive=saved?saved.active:active;
        const first=current.reduce((n,x)=>Math.max(n,x.number||0),0)+1;
        const added=Array.from({length:choice.qty},(_,i)=>({id:choice.ref+'-'+(i+1),number:first+i,opened:false,caseIds:draw()}));
        current=[...current,...added];
        localStorage.setItem(key,JSON.stringify(state({inventory:current,active:latestActive,receipt:choice,draft:null,staged:latestActive?null:added[0].id})));
        inventory=current;active=latestActive;receipt=choice;draft=null;
        return '';
      };
      note=navigator.locks?.request?await navigator.locks.request(key,commit):commit();
      render();
    }catch{note='Your browser couldn’t save the order. No packs were added.';}
    finally{placing=false;renderCheckout(note);}
    if(note)return;
    // Replace the spent review entry so Back cannot resubmit it.
    const purchased=inventory.find(x=>!x.opened&&x.id.startsWith(choice.ref+'-'));
    if(active&&active.id!==previousActive){
      // Another tab started the saved rip. Restore it through the normal boot path.
      window.pawRoutes.go('rip',{replace:true});
      location.reload();
    }else if(inProgress()||!purchased){
      window.pawRoutes.go('rip',{replace:true});
      q('#rail-status').textContent='New packs saved. Finish this pack before switching.';
      q('#action').focus({preventScroll:true});
    }else select(purchased.id,true);
  };
  q('.stage').classList.toggle('shop-empty',!active&&!selected);
  q('.stage').classList.toggle('pack-staged',!!selected&&!active);
  // Campaign startup runs before inventory restoration. A held rip must keep
  // its reveal control even when the signed-out landing offers practice.
  if(active){
    q('.stage').classList.remove('practice-offer');
    q('#practice-pack').hidden=true;
    q('#action').hidden=false;
  }
  window.pawShop={
    renderCheckout, renderTray:render,
    canOpen:()=>!!inventory.find(x=>x.id===selected&&!x.opened),
    consumeSelected:()=>{let saved;try{saved=latest()}catch{return false}
      const item=saved.inventory.find(x=>x.id===selected&&!x.opened);
      if(!item||saved.active){inform(saved.active?'Finish the pack already open in your tray.':'Select a pack from your tray first.');return false;}
      // A second tab may have repaired an old allocation since it was staged.
      const displayed=window.pawGetPackDraw();
      if(!item.caseIds.every((id,i)=>id===displayed[i])&&window.pawSetPackDraw(item.caseIds.slice(),item.id)===false)return false;
      const nextInventory=saved.inventory.map(x=>x.id===item.id?{...x,opened:true}:x), nextActive={id:item.id,page:-1,caseIds:item.caseIds.slice()};
      try{write({...saved,inventory:nextInventory,active:nextActive,staged:null})}catch{inform('This pack could not be saved.');return false}
      inventory=nextInventory;active=nextActive;render();return true;},
    selectNext:()=>{if(inProgress()){inform('Finish this pack first.');return;}const next=inventory.find(x=>!x.opened);if(next){select(next.id);return;}selected=null;window.pawResetPack?.();q('.stage').classList.add('shop-empty');inform('Your tray is empty. Add more demo packs to continue.');window.pawRoutes?.go('shop');q('#pack-quantity').focus();},
    currentProgress:()=>active?{...active,caseIds:active.caseIds.slice()}:null,
    recordProgress:index=>{if(active&&Number.isInteger(index)&&index>=0&&index<5){try{const saved=latest();if(saved.active?.id!==active.id)return;active={...active,page:Math.max(saved.active.page,index)};write({...saved,active});}catch{}}},
    finishPack:()=>{try{const saved=latest();if(saved.active?.id===active?.id){write({...saved,active:null});inventory=saved.inventory;}}catch{}active=null;selected=null;render();},
    remaining:()=>inventory.filter(x=>!x.opened).length,
    showPractice:()=>{selected=null;persist({staged:null});q('.stage').classList.remove('shop-empty');q('.stage').classList.add('pack-staged');},
  };
  window.addEventListener('storage',event=>{
    if(event.key!==key || placing)return;
    try{
      const next=read();
      if(!next)return;
      inventory=next.inventory;
      const ownRef=draft?.ref;
      if(ownRef&&next.receipt?.ref===ownRef){receipt=next.receipt;draft=null;}
      render();
      if(!q('#checkout-view').hidden)renderCheckout();
    }catch{}
  });
  updateQty();render();setInterval(()=>{applyPhase();if(!q('#checkout-view').hidden&&!campaignOpen())renderCheckout();},60000);
})();
