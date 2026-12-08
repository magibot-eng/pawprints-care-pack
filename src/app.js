const {rows:stories,checked,photoMode}=JSON.parse(document.querySelector('#story-data').textContent);
const $=s=>document.querySelector(s), pack=$('#pack'), deck=$('#deck'), action=$('#action'), split=$('#split'), recap=$('#recap'), dialog=$('#inspect');
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let page=-1,busy=false,focusBefore=null,practice=false,openingOwned=false;
const catalogIndex=new Map(stories.map((s,i)=>[String(s.id),i]));
const packSize=5;
let drawRows=[];
function randomIds(){
  if(window.pawPackPool)return window.pawPackPool.draw(stories);
  const ids=[...catalogIndex.keys()];
  for(let i=ids.length-1;i>0;i--){
    const n=i+1,limit=2**32-(2**32%n),word=new Uint32Array(1);
    do{crypto.getRandomValues(word);}while(word[0]>=limit);
    const j=word[0]%n;[ids[i],ids[j]]=[ids[j],ids[i]];
  }
  return ids.slice(0,packSize);
}
window.pawGetPackDraw=()=>drawRows.map(s=>String(s.id));
window.pawCurrentStory=()=>drawRows[page]||null;
window.pawSetPackDraw=ids=>{
  if(!Array.isArray(ids)||ids.length!==packSize)return false;
  const keys=ids.map(String);
  if(new Set(keys).size!==packSize||keys.some(id=>!catalogIndex.has(id)))return false;
  if(page>=0&&!finished)return keys.every((id,i)=>id===String(drawRows[i]?.id));
  const rows=window.pawPackPool?window.pawPackPool.resolve(stories,keys):keys.map(id=>stories[catalogIndex.get(id)]);
  if(!Array.isArray(rows)||rows.length!==packSize||rows.some((s,i)=>String(s?.id)!==keys[i]))return false;
  drawRows=rows.slice();
  window.dispatchEvent(new Event('paw:draw'));
  return true;
};
const ownedKey='pawprints-care-collection',copiesKey='pawprints-print-copies-v1';
function readJSON(key,fallback){try{return JSON.parse(localStorage.getItem(key))??fallback;}catch{return fallback;}}
const owned=new Set(),copies=new Map();
function readCollection(){
  const ids=readJSON(ownedKey,[]),saved=readJSON(copiesKey,{});
  if(Array.isArray(ids))for(const id of ids)owned.add(String(id));
  for(const [id,record] of Object.entries(saved)){
    if(Number.isSafeInteger(record?.count)&&record.count>0)copies.set(id,record);
  }
  $('#tally').textContent=collectionCount();
}
function collectionCount(){
  return `${stories.filter(s=>owned.has(String(s.id))).length} of ${stories.length}`;
}
readCollection();
function persist(story,resuming){
  readCollection();
  const id=String(story.id),packId=window.pawShop?.currentProgress?.()?.id;
  const prior=copies.get(id);
  // Resuming a saved face must not mint a second copy. Older collections
  // have only a membership list, so retain one known copy when migrating.
  if(packId&&prior?.packId!==packId){
    const count=prior?.count??(owned.has(id)?1:0);
    copies.set(id,{packId,count:resuming&&count?count:count+1});
  }
  owned.add(id);
  try{
    localStorage.setItem(ownedKey,JSON.stringify([...owned]));
    localStorage.setItem(copiesKey,JSON.stringify(Object.fromEntries(copies)));
  }catch{}
  $('#tally').textContent=collectionCount();
}
// Every surface uses the same finished print, including its typography and finish mark.
function printLabel(s,i){
  return `${s.name}, card ${i+1}, appeal ${s.id}, ${s.species}, ${s.need}${s.tone==='rose'?', foil':''}`;
}
function card(s,i,clickable=true,extra=''){
  const tag=clickable?'button':'span',serial=catalogIndex.get(String(s.id));
  const attrs=clickable?`type="button" data-card="${i}" data-case="${esc(s.id)}" aria-label="Inspect ${esc(printLabel(s,serial))}"`:'';
  return `<${tag} class="card printed ${extra} ${s.tone==='rose'?'foil-print':''}" ${attrs}><img draggable="false" alt="${esc(printLabel(s,serial))}" src="${esc(window.pawPrint(s,serial))}"></${tag}>`;
}
function storyLink(s){
  if(photoMode||location.protocol==='file:'||/^(localhost|127\.0\.0\.1|0\.0\.0\.0)$/.test(location.hostname))return s.url;
  const link=new URL(location.href);link.search='';link.hash='';link.searchParams.set('pet',String(s.id));return link.href;
}
function openStory(s,i){
  if(dialog.open)return;
  cancelRecap();
  focusBefore=document.activeElement;
  const preview=i>=0?'<div class="inspect-print"><div class="inspect-turn">'+card(s,i,false)+cardback+'</div><button type="button" id="inspect-flip" aria-pressed="false">Flip card</button></div>':'<div class="archive-mark" aria-hidden="true">✦</div>';
  const label=i<0?'Earlier pack':`BC SPCA   /   Appeal ${s.id}`;
  $('#detail').innerHTML=preview+`<div class="story-copy">
    <p class="eyebrow">${esc(label)}</p>
    <h3 id="pet-name">${esc(s.name)}</h3>
    <p>${esc(s.story)}</p>
    <div class="story-actions"><a class="primary" href="${esc(s.url)}" target="_blank" rel="noopener noreferrer" aria-label="Read original appeal">BC SPCA appeal <span aria-hidden="true">↗</span></a>
    <button type="button" id="share-detail">Share</button></div>
    <input id="share-fallback" aria-label="Story link" hidden readonly></div>`;
  $('#share-detail').onclick=async()=>{const url=storyLink(s);try{if(typeof navigator.share==='function'){try{await navigator.share({title:s.name,url});return;}catch(e){if(e?.name==='AbortError')return;}}await navigator.clipboard.writeText(url);$('#share-detail').textContent='Story link copied';}catch{const field=$('#share-fallback');field.hidden=false;field.value=url;field.focus();field.select()}};
  const turn=dialog.querySelector('.inspect-turn'),flip=$('#inspect-flip');
  if(turn){
    flip.onclick=()=>{
      const back=turn.classList.toggle('is-back');
      flip.textContent=back?'Show front':'Flip card';
      flip.setAttribute('aria-pressed',String(back));
    };
    turn.onpointermove=e=>{
      if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;
      const r=turn.parentElement.getBoundingClientRect();
      turn.style.setProperty('--yaw',((e.clientX-r.left)/r.width-.5)*19+'deg');
      turn.style.setProperty('--pitch',(.5-(e.clientY-r.top)/r.height)*15+'deg');
      turn.style.setProperty('--light',100*(e.clientX-r.left)/r.width+'%');
    };
    turn.onpointerleave=()=>turn.removeAttribute('style');
  }
  dialog.showModal();dialog.scrollTop=0;$('#close').focus({preventScroll:true});
}
function inspect(i){const s=stories[i];if(s)openStory(s,i);}
function openLinkedStory(){
  const id=new URLSearchParams(location.search).get('pet');
  if(!id||!/^\d{1,12}$/.test(id))return;
  const i=stories.findIndex(s=>String(s.id)===id);
  if(i>=0){inspect(i);return;}
  openStory({id,name:'An earlier BC SPCA story',story:'This story is no longer in the featured pack. You can still check the original appeal on the BC SPCA website.',url:'https://medical.spca.bc.ca/animal/'+id+'/'},-1);
}

$('#back').hidden=true;
$('#hide-split').hidden=true;
$('#close').onclick=()=>dialog.close();
// Keep native dialog focus trapping and Escape. Older Safari versions need
// the explicit hit test because backdrop clicks are retargeted to the dialog.
dialog.setAttribute('closedby','any');
dialog.addEventListener('click',e=>{
  if(e.target!==dialog)return;
  const r=dialog.getBoundingClientRect();
  if(e.clientX<r.left||e.clientX>=r.right||e.clientY<r.top||e.clientY>=r.bottom)dialog.close();
});
dialog.addEventListener('close',()=>{
  if(focusBefore?.isConnected)focusBefore.focus({preventScroll:true});
  scheduleRecap();
});
const cardback=`<span class="card-back" aria-hidden="true"><img draggable="false" alt="" src="${esc(window.pawBack)}"></span>`;
$('#flip').onclick=()=>{scheduleRecap();const el=deck.querySelector('.active-card');const flipped=el?.classList.toggle('flipped');$('#flip').textContent=flipped?'Show front':'Flip card';if(el)el.setAttribute('aria-label',flipped?'Flip card to show its front':'Read '+drawRows[page].name+'’s story')};
function showCard(first,resuming=false){
  // A restored held pack can bypass advance() after the campaign closes.
  action.hidden=false;tryPractice.hidden=true;
  $('.stage').classList.remove('shop-empty','practice-offer');
  const s=drawRows[page];
  if(openingOwned)window.pawShop?.recordProgress?.(page);
  const canScore=!window.pawCampaign||window.pawCampaign.isOpen();
  if(!practice&&(canScore||openingOwned)){persist(s,resuming);window.pawCampaign?.onReveal(s,{collectAfterClose:openingOwned});}
  else{practice=true;$('.stage').classList.add('practice');}
  $('.stage').classList.toggle('late-held',!practice&&!canScore);
  pack.classList.add('torn');deck.hidden=false;deck.classList.remove('dragging','committing');deck.style.removeProperty('--pull');
  const next=drawRows[page+1];
  deck.innerHTML=(next?'<div class="deck-back">'+cardback+'</div><div class="peek-card" aria-hidden="true">'+card(next,page+1,false)+'</div>':'')+'<button class="card active-card'+(first?' enter':'')+'" data-card="'+page+'" data-case="'+esc(s.id)+'" aria-label="Read '+esc(s.name)+'’s story"><span class="rotator">'+card(s,page,false,'face')+cardback+'</span></button>';
  deck.dataset.nextCase=next?String(next.id):'';
  const el=deck.querySelector('button');el.addEventListener('animationend',e=>{if(e.target.classList.contains('rotator'))el.classList.remove('enter');});
  $('#flip').hidden=false;$('#flip').textContent='Flip card';
  action.hidden=!next;
  action.textContent='Next card';
  if(next)action.setAttribute('aria-label','Reveal next card');
  $('#hint').textContent=next?'Drag down to reveal · Tap to read':'Tap to read before the recap';
  deck.dataset.position=`${page+1} / ${packSize}`;
  deck.querySelector('.active-card').setAttribute('aria-describedby','hint');
  if(!next)scheduleRecap();
  $('#live').textContent=s.name+' revealed. Card '+(page+1)+' of '+packSize+(practice?'. Practice only.':'');
}
// Give the last face a full reading beat each time the visitor returns.
let recapTimer=0,recapFrame=0,finished=false;
function cancelRecap(){
  clearTimeout(recapTimer);
  cancelAnimationFrame(recapFrame);
}
function scheduleRecap(){
  cancelRecap();
  if(page!==packSize-1||document.body.dataset.screen!=='rip'||dialog.open||document.hidden)return;
  if(finished){
    if(recap.hidden)showRecap(false);
    return;
  }
  // Begin counting only after the face has had a chance to paint. A slow
  // renderer or a background tab must not use up the viewing interval.
  recapFrame=requestAnimationFrame(()=>{
    recapFrame=requestAnimationFrame(()=>{
      recapTimer=setTimeout(finishReading,4500);
    });
  });
}
function finishReading(){
  if(dialog.open||document.hidden||document.body.dataset.screen!=='rip'||page!==packSize-1)return;
  if(drag){scheduleRecap();return;}
  showRecap(false);
}
new MutationObserver(scheduleRecap).observe(document.body,{attributes:true,attributeFilter:['data-screen']});
document.addEventListener('visibilitychange',scheduleRecap);
function showRecap(collection){
  cancelRecap();
  recap.hidden=false;
  readCollection();
  $('#recap-label').textContent=collection?collectionCount()+' collected':practice?'Practice · No cards saved':'Field Notes · Series 01';
  $('#recap-title').textContent=collection?'My collection':'Your five cards';
  $('#reset').textContent=collection&&page>=0&&!finished?'Return to pack':practice?'Practice again':'Open another pack';
  $('#campaign-profile').hidden=!collection&&practice;
  if(!collection){
    finished=true;
    if(openingOwned){openingOwned=false;window.pawShop?.finishPack?.();}
  }
  const rows=collection?stories:drawRows;
  $('#grid').innerHTML=rows.map((s,i)=>{
    const id=String(s.id),serial=String(catalogIndex.get(id)+1).padStart(3,'0');
    if(collection&&!owned.has(id))return `<span class="locked-print" aria-label="Card ${serial}, not collected">${serial}</span>`;
    const count=copies.get(id)?.count||1;
    if(count===1||(!collection&&practice))return card(s,i);
    return `<div class="print-slot">${card(s,i)}<small>${count} copies</small></div>`;
  }).join('');
  split.hidden=collection||practice;
  $('#amounts').innerHTML=drawRows.map(s=>'<li><span>'+esc(s.name)+'</span><b>C$1</b></li>').join('');
  window.pawCampaign?.renderProfile(collection);
  if(!collection){
    const heading=$('#recap-title');
    heading.tabIndex=-1;heading.focus({preventScroll:true});
  }
  if(collection)window.scrollTo(0,0);
  else recap.scrollIntoView({block:'start'});
}
const tryPractice=document.createElement('button');
tryPractice.id='practice-pack';tryPractice.className='primary';tryPractice.hidden=true;tryPractice.textContent='Try a practice pack';
const controls=document.createElement('div');
controls.className='rip-controls';
action.before(controls);
controls.append(action,tryPractice,$('#flip'));
$('.stage').insertAdjacentHTML('afterbegin','<a class="leave-table" href="#tray"><span aria-hidden="true">‹</span> Packs</a><div class="table-surface" aria-hidden="true"></div>');
action.setAttribute('aria-describedby','hint');
tryPractice.onclick=()=>window.pawStagePractice();
function updatePackStart(){
  if(page!==-1||busy)return;
  action.removeAttribute('aria-label');
  const phase=window.pawCampaign?.getSummary().phase||'open';
  const held=window.pawShop?.canOpen()===true;
  const ready=practice||held||!window.pawShop;
  action.hidden=!ready;
  action.disabled=!ready||(!practice&&phase==='upcoming');
  tryPractice.hidden=ready||phase!=='ended';
  $('.stage').classList.toggle('practice-offer',!tryPractice.hidden);
  action.textContent='Open without dragging';
  action.setAttribute('aria-label',practice?'Open practice pack without dragging':'Open pack without dragging');
  $('#hint').textContent=ready?'Pull the gold tab to the left':'';
}
function advance(){
  if(busy||dialog.open)return;
  const phase=window.pawCampaign?.getSummary().phase||'open';
  if(page===-1&&!practice&&(phase==='upcoming'||(phase==='ended'&&window.pawShop?.canOpen()!==true)))return;
  if(page===packSize-1)return;
  const keyboard=document.activeElement.matches(':focus-visible')&&ripStage.contains(document.activeElement);
  const first=page===-1;
  if(first){
    // The shop owns the paid allocation. Never replace a missing paid draw
    // at tear time or consume its inventory before the five IDs resolve.
    if(drawRows.length!==packSize)return;
    if(!practice&&window.pawShop){
      if(!window.pawShop.canOpen()||!window.pawShop.consumeSelected())return;
      openingOwned=true;
    }
    $('.stage').classList.remove('practice-offer');
    tryPractice.hidden=true;action.hidden=false;
  }
  busy=true;action.disabled=true;
  const current=deck.querySelector('.active-card');
  if(current){current.classList.remove('enter');deck.classList.remove('dragging');deck.classList.add('committing');deck.style.setProperty('--pull',deck.clientHeight+'px');}
  else pack.classList.add('opening');
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const unlock=()=>{
    busy=false;action.disabled=false;$('#flip').disabled=false;
    deck.removeAttribute('inert');deck.classList.remove('arriving');
    if(keyboard&&!dialog.open&&document.activeElement===document.body&&document.body.dataset.screen==='rip')deck.querySelector('.active-card')?.focus({preventScroll:true});
  };
  $('#flip').disabled=true;deck.inert=true;
  setTimeout(()=>{
    page++;pack.classList.remove('opening');clearPeel();showCard(first);
    if(!first||reduced){unlock();return;}
    // The very first tap on the emerging face must reach the story.
    // Only advancing stays locked while the wrapper clears the card.
    deck.inert=false;
    deck.classList.add('arriving');
    setTimeout(unlock,ripStage.dataset.rip3d==='ready'?970:570);
  },reduced?0:first?300:240);
}
action.onclick=()=>advance();$('#binder').onclick=()=>showRecap(true);
function resetPack({advance:open=false,force=false}={}){
  if(busy||(!force&&page>=0&&page<packSize-1))return false;
  finish(null,true);clearPeel();cancelRecap();
  finished=false;page=-1;practice=false;openingOwned=false;drawRows=[];
  ripStage.classList.remove('practice','late-held');
  $('#flip').hidden=true;recap.hidden=true;split.open=false;
  deck.hidden=true;deck.innerHTML='';delete deck.dataset.position;
  pack.classList.remove('torn');updatePackStart();
  if(open)advance();
  return true;
}
// Practice is a sealed stage state. Both opening paths consult that same state
// before consuming inventory. Never interrupt a paid or partially read pack.
window.pawStagePractice=()=>{
  if(busy||dialog.open||openingOwned||window.pawShop?.currentProgress?.()||(page>=0&&!finished))return false;
  if(!resetPack())return false;
  if(!window.pawSetPackDraw(randomIds()))return false;
  practice=true;
  window.pawShop?.showPractice?.();
  ripStage.classList.remove('shop-empty');
  ripStage.classList.add('practice','pack-staged');
  window.pawShop?.renderTray?.();
  updatePackStart();
  if(document.body.dataset.screen!=='rip')window.pawRoutes?.go('rip');
  window.scrollTo(0,0);
  action.focus({preventScroll:true});
  $('#live').textContent='Practice pack ready. Nothing will be added to your collection or score.';
  return true;
};
$('#reset').onclick=()=>{
  if(document.body.dataset.screen==='collection'&&page>=0&&!finished){
    window.pawRoutes?.go('rip');deck.querySelector('.active-card')?.focus({preventScroll:true});return;
  }
  if(practice){window.pawStagePractice();return;}
  if(window.pawShop?.selectNext)window.pawShop.selectNext();
  else resetPack({force:true});
};
window.pawResetPack=resetPack;
window.pawRefreshPack=updatePackStart;
$('#hide-split').onclick=()=>{split.open=false;split.querySelector('summary').focus({preventScroll:true})};
const ripStage=$('.stage'), tearCommit=.72, peekCommit=.22;
let drag=null,suppress=0;
function clearPeel(){
  if(pack.classList.contains('peeling')&&page===-1)$('#hint').textContent='Pull the gold tab to the left';
  pack.classList.remove('peeling','release-ready');
  for(const name of ['--tear','--seam-x','--seam-y'])pack.style.removeProperty(name);
}
function beginDrag(e,start,target,width){
  if(drag||!e.isPrimary||e.button!==0||busy||dialog.open)return;
  suppress=0;
  drag={id:e.pointerId,x:e.clientX,y:e.clientY,start,width,axis:null,progress:0};
  target.setPointerCapture(e.pointerId);
}
ripStage.addEventListener('pointerdown',e=>{
  if(page!==-1||e.target.closest('button,a,input,summary')||(action.disabled&&tryPractice.hidden))return;
  const webgl=ripStage.dataset.rip3d==='ready';
  const seam=webgl?window.pawRip3d?.getSeamBounds():pack.querySelector('.seal').getBoundingClientRect();
  if(!seam)return;
  const width=seam.right-seam.left;
  const hit=webgl?window.pawRip3d.hitSeam(e.clientX,e.clientY,e.pointerType):
    e.clientY>=seam.top-12&&e.clientY<=seam.bottom+17;
  if(!hit||e.clientX<seam.right-Math.max(64,width*.32)||e.clientX>seam.right+19)return;
  beginDrag(e,true,ripStage,width);
  if(drag?.id===e.pointerId&&e.cancelable)e.preventDefault();
});
deck.addEventListener('pointerdown',e=>{
  const active=e.target.closest('.active-card');
  if(active)beginDrag(e,false,active,deck.clientHeight);
});
// Lock the intended axis once. Reversing unwinds the same progress used by the
// mesh, the release indicator and the commit decision. Vertical travel adds none.
function track(e){
  const d=drag;
  if(!d||e.pointerId!==d.id)return;
  const dx=e.clientX-d.x,dy=e.clientY-d.y;
  if(!d.axis&&Math.hypot(dx,dy)>9){
    d.axis=d.start?(dx<0&&-dx>Math.abs(dy)*1.2?'tear':'cancel'):
      (dy>0&&dy>Math.abs(dx)?'peek':'cancel');
  }
  if(d.axis==='tear'){
    const travel=d.width*.76;
    d.progress=Math.max(0,Math.min(1,-dx/travel));
    pack.classList.add('peeling');
    pack.classList.toggle('release-ready',d.progress>=tearCommit);
    const hint=d.progress>=tearCommit?'Release to open':'Keep pulling left';
    if($('#hint').textContent!==hint)$('#hint').textContent=hint;
    pack.style.setProperty('--tear',String(d.progress));
    pack.style.setProperty('--seam-x',-travel*d.progress+'px');
    pack.style.setProperty('--seam-y',Math.min(0,Math.max(-42,dy*.24-20*d.progress))+'px');
  }else if(d.axis==='peek'&&page<packSize-1){
    const distance=Math.max(0,Math.min(d.width-24,dy));
    d.progress=distance/d.width;
    deck.classList.add('dragging');deck.style.setProperty('--pull',distance+'px');
  }
}
function finish(e,cancel){
  if(!drag||(e&&drag.id!==e.pointerId))return;
  if(!cancel)track(e);
  const d=drag;drag=null;
  if(d.axis&&!d.start)suppress=performance.now()+350;
  deck.classList.remove('dragging');
  if(!cancel&&d.progress>=(d.start ? tearCommit : peekCommit)){
    advance();
  }
  if(!pack.classList.contains('opening'))clearPeel();
  if(!deck.classList.contains('committing'))deck.style.removeProperty('--pull');
}
window.addEventListener('pointermove',track);
window.addEventListener('pointerup',e=>finish(e,false));
for(const type of ['pointercancel','lostpointercapture'])ripStage.addEventListener(type,e=>finish(e,true));
window.addEventListener('blur',()=>finish(null,true));
window.addEventListener('keydown',e=>{if(e.key==='Escape')finish(null,true);});
document.addEventListener('click',e=>{const b=e.target.closest('[data-card]');if(!b)return;if(deck.contains(b)&&performance.now()<suppress&&e.detail!==0)return;if(b.classList.contains('flipped')){$('#flip').click();return}inspect(catalogIndex.get(b.dataset.case))});

queueMicrotask(()=>{
  const saved=window.pawShop?.currentProgress?.();
  if(saved&&stories.length){
    if(!drawRows.length){
      // Legacy saved packs predate randomized draws and opened in catalog order.
      if(!window.pawSetPackDraw(saved.caseIds||stories.slice(0,packSize).map(s=>s.id)))return;
    }
    openingOwned=true;page=Math.max(0,Math.min(packSize-1,Number.isInteger(saved.page)?saved.page:0));
    showCard(false,true);action.disabled=false;
  }else updatePackStart();
  if(document.body.dataset.screen==='rip'){
    const target=deck.querySelector('.active-card')||(!action.hidden&&!action.disabled?action:!tryPractice.hidden?tryPractice:$('.rip-empty a'));
    target?.focus({preventScroll:true});
  }
  openLinkedStory();
});
