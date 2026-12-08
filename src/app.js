const {rows:stories,checked,photoMode}=JSON.parse(document.querySelector('#story-data').textContent);
const $=s=>document.querySelector(s), pack=$('#pack'), deck=$('#deck'), action=$('#action'), split=$('#split'), recap=$('#recap'), dialog=$('#inspect');
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let page=-1, busy=false, focusBefore=null, owned=[], practice=false, openingOwned=false;
try{owned=JSON.parse(localStorage.getItem('pawprints-care-collection')||'[]');if(!Array.isArray(owned))owned=[]}catch{}
function persist(story){if(!owned.includes(story.id))owned.push(story.id);try{localStorage.setItem('pawprints-care-collection',JSON.stringify(owned))}catch{} $('#tally').textContent=owned.length}
$('#tally').textContent=owned.length;
// Every surface uses the same finished print, including its typography and finish mark.
function printLabel(s,i){
  return `${s.name}, case ${i+1}, ${s.species}, ${s.need}${s.tone==='rose'?', foil':''}`;
}
function card(s,i,clickable=true,extra=''){
  const tag=clickable?'button':'span';
  const attrs=clickable?`type="button" data-card="${i}" aria-label="Inspect ${esc(printLabel(s,i))}"`:'';
  return `<${tag} class="card printed ${extra} ${s.tone==='rose'?'foil-print':''}" ${attrs}><img draggable="false" alt="${esc(printLabel(s,i))}" src="${esc(window.pawPrint(s,i))}"></${tag}>`;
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
  $('#detail').innerHTML=preview+'<div><p class="eyebrow">'+(i<0?'FROM AN EARLIER PACK':s.isExcerpt?'FROM THE ORIGINAL APPEAL':'THE ORIGINAL APPEAL')+'</p><h3 id="pet-name">'+esc(s.name)+'</h3><p>'+esc(s.story)+'</p><a class="primary" href="'+esc(s.url)+'" target="_blank" rel="noopener noreferrer">Read original appeal</a> <button type="button" id="share-detail">Share this story</button><input id="share-fallback" hidden readonly aria-label="Story link"></div>';
  $('#share-detail').onclick=async()=>{const url=storyLink(s);try{if(typeof navigator.share==='function'){try{await navigator.share({title:s.name,url});return;}catch(e){if(e?.name==='AbortError')return;}}await navigator.clipboard.writeText(url);$('#share-detail').textContent='Story link copied';}catch{const field=$('#share-fallback');field.hidden=false;field.value=url;field.focus();field.select()}};
  if(i>=0&&s.photo)$('#pet-name').insertAdjacentHTML('afterend','<small class="photo-credit">BC SPCA appeal photo · Private preview</small>');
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

for(const id of ['#close','#back'])$(id).onclick=()=>dialog.close();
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
$('#flip').onclick=()=>{scheduleRecap();const el=deck.querySelector('.active-card');const flipped=el?.classList.toggle('flipped');$('#flip').textContent=flipped?'Show front':'Flip card';if(el)el.setAttribute('aria-label',flipped?'Flip card to show its front':'Read '+stories[page].name+'’s story')};
function showCard(first){
  // A restored held pack can bypass advance() after the campaign closes.
  action.hidden=false;tryPractice.hidden=true;
  $('.stage').classList.remove('shop-empty','practice-offer');
  const s=stories[page];
  if(openingOwned)window.pawShop?.recordProgress?.(page);
  const canScore=!window.pawCampaign||window.pawCampaign.isOpen();
  if(!practice&&(canScore||openingOwned)){persist(s);window.pawCampaign?.onReveal(s,{collectAfterClose:openingOwned});}
  else{practice=true;$('.stage').classList.add('practice');}
  $('.stage').classList.toggle('late-held',!practice&&!canScore);
  pack.classList.add('torn');deck.hidden=false;deck.classList.remove('dragging','committing');deck.style.removeProperty('--pull');
  const next=stories[page+1];
  deck.innerHTML=(next?'<div class="deck-back">'+cardback+'</div><div class="peek-card" aria-hidden="true">'+card(next,page+1,false)+'</div>':'')+'<button class="card active-card'+(first?' enter':'')+'" data-card="'+page+'" aria-label="Read '+esc(s.name)+'’s story"><span class="rotator">'+card(s,page,false,'face')+cardback+'</span></button>';
  const el=deck.querySelector('button');el.addEventListener('animationend',e=>{if(e.target.classList.contains('rotator'))el.classList.remove('enter');});
  $('#flip').hidden=false;$('#flip').textContent='Flip card';
  action.hidden=!next;
  action.textContent='Next card ↓';
  if(next)action.setAttribute('aria-label','Reveal next card');
  $('#hint').textContent=`${page+1} of ${stories.length} · Tap for the story`+
    (next?' · Pull down for the next card':' · All five cards will appear shortly');
  if(!next)scheduleRecap();
  $('#live').textContent=s.name+' revealed. Card '+(page+1)+' of '+stories.length+(practice?'. Practice only.':'');
}
// Give the last face a full reading beat each time the visitor returns.
let recapTimer=0,recapFrame=0,finished=false;
function cancelRecap(){
  clearTimeout(recapTimer);
  cancelAnimationFrame(recapFrame);
}
function scheduleRecap(){
  cancelRecap();
  if(page!==stories.length-1||document.body.dataset.screen!=='rip'||dialog.open||document.hidden)return;
  if(finished){
    if(recap.hidden)showRecap(false);
    return;
  }
  // Begin counting only after the face has had a chance to paint. A slow
  // renderer or a background tab must not use up the viewing interval.
  recapFrame=requestAnimationFrame(()=>{
    recapFrame=requestAnimationFrame(()=>{
      recapTimer=setTimeout(finishReading,2600);
    });
  });
}
function finishReading(){
  if(dialog.open||document.hidden||document.body.dataset.screen!=='rip'||page!==stories.length-1)return;
  if(drag){scheduleRecap();return;}
  showRecap(false);
}
new MutationObserver(scheduleRecap).observe(document.body,{attributes:true,attributeFilter:['data-screen']});
document.addEventListener('visibilitychange',scheduleRecap);
function showRecap(collection){
  cancelRecap();
  recap.hidden=false;$('#recap-title').textContent=collection?'My collection':practice?'Practice pack recap':'Meet the pack';
  if(!collection){
    finished=true;
    if(openingOwned){openingOwned=false;window.pawShop?.finishPack?.();}
  }
  const rows=collection?stories.filter(s=>owned.includes(s.id)):stories;
  $('#grid').innerHTML=rows.length?rows.map(s=>card(s,stories.indexOf(s))).join(''):'<p>No cards yet. Open your first campaign pack to start.</p>';
  split.hidden=collection;$('#amounts').innerHTML=stories.map(s=>'<li><span>'+esc(s.name)+'</span><b>C$1</b></li>').join('');
  window.pawCampaign?.renderProfile(collection);
  if(!collection){
    const heading=$('#recap-title');
    heading.tabIndex=-1;heading.focus({preventScroll:true});
  }
  recap.scrollIntoView({block:'start'});

}
const tryPractice=document.createElement('button');
tryPractice.id='practice-pack';tryPractice.className='primary';tryPractice.hidden=true;tryPractice.textContent='Open practice pack';
const controls=document.createElement('div');
controls.className='rip-controls';
action.before(controls);
controls.append(action,tryPractice,$('#flip'));
$('.stage').insertAdjacentHTML('afterbegin','<a class="leave-table" href="#tray"><span aria-hidden="true">‹</span> Packs</a><div class="table-surface" aria-hidden="true"></div>');
action.setAttribute('aria-describedby','hint');
tryPractice.onclick=()=>advance(true);
function updatePackStart(){
  if(page!==-1||busy)return;
  action.removeAttribute('aria-label');
  const phase=window.pawCampaign?.getSummary().phase||'open';
  const hasPack=!window.pawShop||window.pawShop.canOpen()!==false;
  const held=window.pawShop?.canOpen()===true;
  action.hidden=phase==='ended'&&!held;
  tryPractice.hidden=phase!=='ended';
  $('.stage').classList.toggle('practice-offer',phase==='ended');
  action.disabled=phase==='upcoming'||!hasPack;
  action.textContent=phase==='upcoming'?'Pack opens December 8':phase==='ended'&&held?'Open held pack':'Open the pack';
  $('#hint').textContent=phase==='ended'?(held?'Your held pack still adds cards. Campaign points are closed.':'Open a held pack or practice without adding cards or points.'):phase==='upcoming'?'Come back when this campaign begins.':hasPack?'Pull the gold tab left or use the button.':'Select a pack from your tray first.';
}
function advance(asPractice=false){
  if(busy||dialog.open)return;
  const phase=window.pawCampaign?.getSummary().phase||'open';
  if(page===-1&&(phase==='upcoming'||(phase==='ended'&&asPractice!==true&&window.pawShop?.canOpen()!==true)))return;
  if(page===stories.length-1)return;
  const keyboard=document.activeElement.matches(':focus-visible')&&ripStage.contains(document.activeElement);
  const first=page===-1;
  if(first){
    practice=asPractice===true;
    if(!practice&&window.pawShop){if(window.pawShop.canOpen()===false||window.pawShop.consumeSelected()===false)return;openingOwned=true;}
    $('.stage').classList.remove('practice-offer');
    if(practice){$('.stage').classList.add('practice');window.pawShop?.showPractice?.();}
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
function resetPack({advance:open=false,force=false}={}){if(busy||(!force&&page>=0&&page<stories.length-1))return false;cancelRecap();finished=false;page=-1;practice=false;openingOwned=false;$('.stage').classList.remove('practice','late-held');$('#flip').hidden=true;recap.hidden=true;split.open=false;deck.hidden=true;deck.innerHTML='';pack.classList.remove('torn');updatePackStart();(tryPractice.hidden?action:tryPractice).focus();if(open)advance();return true;}
$('#reset').onclick=()=>{if(window.pawShop?.selectNext&&!practice&&(window.pawCampaign?.isOpen()||window.pawShop.remaining()>0))window.pawShop.selectNext();else resetPack({force:true});};
window.pawResetPack=resetPack;
window.pawRefreshPack=updatePackStart;
$('#hide-split').onclick=()=>{split.open=false;split.querySelector('summary').focus({preventScroll:true})};
const ripStage=$('.stage'), tearCommit=.72, peekCommit=.22;
let drag=null,suppress=0;
function clearPeel(){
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
    pack.style.setProperty('--tear',String(d.progress));
    pack.style.setProperty('--seam-x',-travel*d.progress+'px');
    pack.style.setProperty('--seam-y',Math.min(0,Math.max(-42,dy*.24-20*d.progress))+'px');
  }else if(d.axis==='peek'&&page<stories.length-1){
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
    advance(d.start&&!tryPractice.hidden&&window.pawShop?.canOpen()!==true);
  }
  if(!pack.classList.contains('opening'))clearPeel();
  if(!deck.classList.contains('committing'))deck.style.removeProperty('--pull');
}
window.addEventListener('pointermove',track);
window.addEventListener('pointerup',e=>finish(e,false));
for(const type of ['pointercancel','lostpointercapture'])ripStage.addEventListener(type,e=>finish(e,true));
window.addEventListener('blur',()=>finish(null,true));
window.addEventListener('keydown',e=>{if(e.key==='Escape')finish(null,true);});
document.addEventListener('click',e=>{const b=e.target.closest('[data-card]');if(!b)return;if(deck.contains(b)&&performance.now()<suppress&&e.detail!==0)return;if(b.classList.contains('flipped')){$('#flip').click();return}inspect(Number(b.dataset.card))});

queueMicrotask(()=>{
  const saved=window.pawShop?.currentProgress?.();
  if(saved&&stories.length){
    openingOwned=true;page=Math.max(0,Math.min(stories.length-1,Number.isInteger(saved.page)?saved.page:0));
    showCard(false);action.disabled=false;
  }else updatePackStart();
  openLinkedStory();
});
