(() => {
  const q=s=>document.querySelector(s), MAX=12, key='pawprints-demo-packs-v1';
  let inventory=[], selected=null, active=null, qty=1, noteTimer;
  try { const saved=JSON.parse(localStorage.getItem(key)||'[]');const rows=Array.isArray(saved)?saved:saved?.inventory;if(Array.isArray(rows))inventory=rows.filter(x=>x&&typeof x.id==='string'&&typeof x.opened==='boolean').slice(-120);if(saved?.active&&typeof saved.active.id==='string'&&Number.isInteger(saved.active.page)&&saved.active.page>=-1&&saved.active.page<5&&inventory.some(x=>x.id===saved.active.id&&x.opened)){active={id:saved.active.id,page:saved.active.page};selected=active.id;} } catch {}
  const packArt=q('#pack').innerHTML;
  q('#shop-pack-visual').innerHTML='<div class="mini-wrapper preview-wrapper">'+packArt+'</div>';
  const save=()=>{try{localStorage.setItem(key,JSON.stringify({inventory,active}))}catch{}};
  function inform(text){q('#shop-feedback').textContent=text;clearTimeout(noteTimer);noteTimer=setTimeout(()=>q('#shop-feedback').textContent='',7000);}
  function inProgress(){return !!active||typeof page==='number'&&page>=0&&!(typeof stories!=='undefined'&&page===stories.length-1&&q('#recap')&&!q('#recap').hidden);}
  const campaignOpen=()=>!window.pawCampaign||window.pawCampaign.isOpen();
  function applyPhase(){const open=campaignOpen();q('#purchase-packs button[type=submit]').disabled=!open;q('#purchase-packs button[type=submit]').textContent=open?'Purchase demo packs':'Campaign closed';q('#quantity-less').disabled=!open||qty<=1;q('#quantity-more').disabled=!open||qty>=MAX;q('#pack-quantity').disabled=!open;q('.shop-simulation').textContent=open?'Demo checkout · C$5 per pack · No charge':'The campaign has ended. You can still open packs from your tray.';}
  function updateQty(){q('#pack-quantity').value=String(qty);q('#purchase-total').textContent='C$'+(qty*5).toFixed(2);q('#quantity-less').disabled=qty<=1;q('#quantity-more').disabled=qty>=MAX;applyPhase();}
  function render(){
    const unopened=inventory.filter(x=>!x.opened);
    q('#pack-tray-count').textContent=String(unopened.length);q('#rip-shop-label').textContent=unopened.length?'Choose a sealed pack ('+unopened.length+')':'Choose a pack';
    q('#pack-tray-items').innerHTML='';
    if(!unopened.length){q('#pack-tray-items').innerHTML='<p class="tray-empty">Your packs will appear here.<br>Choose a quantity to get started.</p>';return;}
    for(const item of unopened){
      const b=document.createElement('button');b.type='button';b.className='tray-pack'+(selected===item.id?' selected':'');b.setAttribute('aria-label','Bring pack '+item.number+' forward');b.setAttribute('aria-pressed',String(selected===item.id));b.innerHTML='<span class="mini-wrapper" aria-hidden="true">'+packArt+'</span><span class="tray-pack-label">Pack '+item.number+'</span>';
      b.onclick=()=>select(item.id);q('#pack-tray-items').append(b);
    }
  }
  function select(id){
    if(inProgress()){inform('Finish revealing the current pack before choosing another.');window.pawRoutes?.go('rip');return;}
    const item=inventory.find(x=>x.id===id&&!x.opened);if(!item)return;
    window.pawResetPack?.();selected=id;q('.stage').classList.remove('shop-empty');q('.stage').classList.add('pack-staged');render();
    window.pawRefreshPack?.();if(campaignOpen()){q('#action').disabled=false;q('#action').textContent='Open this pack';q('#hint').textContent='Pack '+item.number+' · Drag the top seam to open.';}inform('Pack '+item.number+' is ready to open.');
    window.pawRoutes?.go('rip');q('#action').focus({preventScroll:true});
  }
  q('#quantity-less').onclick=()=>{qty=Math.max(1,qty-1);updateQty();};q('#quantity-more').onclick=()=>{qty=Math.min(MAX,qty+1);updateQty();};
  q('#pack-quantity').onchange=e=>{qty=Math.max(1,Math.min(MAX,Math.floor(Number(e.target.value)||1)));updateQty();};
  q('#purchase-packs').onsubmit=e=>{e.preventDefault();if(!campaignOpen()){applyPhase();inform('This campaign has ended. No packs were added.');return;}const nextNumber=inventory.reduce((a,x)=>Math.max(a,x.number||0),0)+1;for(let i=0;i<qty;i++)inventory.push({id:'demo-'+Date.now()+'-'+Math.random().toString(36).slice(2,8),number:nextNumber+i,opened:false});save();render();inform(qty+(qty===1?' pack added':' packs added')+' to Your Tray. Pick one to open.');const tray=q('#pack-tray-items');const firstNew=tray.querySelectorAll('button')[inventory.filter(x=>!x.opened).length-qty];firstNew?.focus({preventScroll:true});tray.closest('aside')?.scrollIntoView({block:'nearest',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});};
  q('.stage').classList.toggle('shop-empty',!active);
  window.pawShop={
    canOpen:()=>!!inventory.find(x=>x.id===selected&&!x.opened),
    consumeSelected:()=>{const item=inventory.find(x=>x.id===selected&&!x.opened);if(!item){inform('Select a pack from your tray first.');return false;}item.opened=true;active={id:item.id,page:-1};save();render();return true;},
    selectNext:()=>{if(inProgress()){inform('Finish this pack first.');return;}const next=inventory.find(x=>!x.opened);if(next){select(next.id);return;}selected=null;window.pawResetPack?.();q('.stage').classList.add('shop-empty');inform('Your tray is empty. Add more demo packs to continue.');window.pawRoutes?.go('shop');q('#pack-quantity').focus();},
    currentProgress:()=>active?{...active}:null,
    recordProgress:index=>{if(active&&Number.isInteger(index)&&index>=0&&index<5){active.page=index;save();}},
    finishPack:()=>{active=null;selected=null;save();render();},
    remaining:()=>inventory.filter(x=>!x.opened).length,
    showPractice:()=>{selected=null;q('.stage').classList.remove('shop-empty');q('.stage').classList.add('pack-staged');},
  };
  updateQty();render();setInterval(applyPhase,60000);
})();
