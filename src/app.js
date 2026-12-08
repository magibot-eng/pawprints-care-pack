const {rows:stories,checked,photoMode}=JSON.parse(document.querySelector('#story-data').textContent);
const $=s=>document.querySelector(s), pack=$('#pack'), deck=$('#deck'), action=$('#action'), split=$('#split'), recap=$('#recap'), dialog=$('#inspect');
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let page=-1, busy=false, focusBefore=null, owned=[], practice=false, openingOwned=false;
try{owned=JSON.parse(localStorage.getItem('pawprints-care-collection')||'[]');if(!Array.isArray(owned))owned=[]}catch{}
function persist(story){if(!owned.includes(story.id))owned.push(story.id);try{localStorage.setItem('pawprints-care-collection',JSON.stringify(owned))}catch{} $('#tally').textContent=owned.length}
$('#tally').textContent=owned.length;
function icon(s){return '<svg aria-hidden="true" viewBox="0 0 160 180"><circle cx="80" cy="88" r="58" fill="#fff7e8" opacity=".67"/><path fill="#476b58" d="'+(/^dog/i.test(s.species)?'M35 75q-1-37 26-24 18-15 40 0 23-14 24 22l-4 35q-10 21-40 24-37-2-44-25Z':'M38 87 36 46l31 20q15-3 29 0l29-20-3 42q9 40-41 43-50-3-43-44Z')+'"/><g fill="#fff0cc"><circle cx="64" cy="90" r="4"/><circle cx="98" cy="90" r="4"/><path d="m73 100 16 0-8 9Z"/></g><path d="M27 141q54 20 106 0" fill="none" stroke="#476b58" stroke-width="2" stroke-dasharray="3 5"/></svg>'}
function art(s){return s.photo?'<img src="'+esc(s.photo)+'" alt="'+esc(s.name)+' · BC SPCA appeal photo" draggable="false">':icon(s)}
function card(s,i,clickable=true,extra=''){const tag=clickable?'button':'span';return '<'+tag+' class="card '+extra+'" '+(clickable?'data-card="'+i+'" aria-label="Read '+esc(s.name)+'’s story"':'')+'><span class="meta">CASE '+('0'+(i+1)).slice(-2)+' / '+esc(s.species)+'</span><span class="art '+esc(s.tone)+'">'+art(s)+'</span><strong>'+esc(s.name)+'</strong><span class="num">'+esc(s.need)+'</span></'+tag+'>'}
function storyLink(s){
  if(photoMode||location.protocol==='file:'||/^(localhost|127\.0\.0\.1|0\.0\.0\.0)$/.test(location.hostname))return s.url;
  const link=new URL(location.href);link.search='';link.hash='';link.searchParams.set('pet',String(s.id));return link.href;
}
function openStory(s,i){
  if(dialog.open)return;
  focusBefore=document.activeElement;
  const preview=i>=0?card(s,i,false):'<div class="archive-mark" aria-hidden="true">✦</div>';
  $('#detail').innerHTML=preview+'<div><p class="eyebrow">'+(i<0?'FROM AN EARLIER PACK':s.isExcerpt?'FROM THE ORIGINAL APPEAL':'THE ORIGINAL APPEAL')+'</p><h3 id="pet-name">'+esc(s.name)+'</h3><p>'+esc(s.story)+'</p><a class="primary" href="'+esc(s.url)+'" target="_blank" rel="noopener noreferrer">Read original appeal</a> <button type="button" id="share-detail">Share this story</button><input id="share-fallback" hidden readonly aria-label="Story link"></div>';
  $('#share-detail').onclick=async()=>{const url=storyLink(s);try{if(typeof navigator.share==='function'){try{await navigator.share({title:s.name,url});return;}catch(e){if(e?.name==='AbortError')return;}}await navigator.clipboard.writeText(url);$('#share-detail').textContent='Story link copied';}catch{const field=$('#share-fallback');field.hidden=false;field.value=url;field.focus();field.select()}};
  dialog.showModal();$('#close').focus();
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
dialog.addEventListener('click',e=>{if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close()}});
dialog.addEventListener('close',()=>{if(focusBefore?.isConnected)focusBefore.focus({preventScroll:true})});
const cardback='<span class="card-back" aria-hidden="true"><svg viewBox="0 0 64 64"><g fill="#f2c581"><ellipse cx="14" cy="27" rx="7" ry="9" transform="rotate(-20 14 27)"/><ellipse cx="25" cy="15" rx="6" ry="10"/><ellipse cx="40" cy="15" rx="6" ry="10"/><ellipse cx="51" cy="27" rx="7" ry="9" transform="rotate(20 51 27)"/><path d="M15 47c0-9 8-18 17-18 10 0 17 9 17 18 0 12-11 10-17 8-7 2-17 3-17-8Z"/></g></svg><small>PAWPRINTS</small></span>';
function playSpark(rare){document.querySelectorAll('.spark').forEach(x=>x.remove());for(let i=0;i<(rare?11:6);i++){const angle=(i/(rare?11:6))*Math.PI*2, t=document.createElement('span');t.className='spark';t.classList.toggle('speck',i%2===0);t.setAttribute('aria-hidden','true');t.style.setProperty('--dx',Math.cos(angle)*(120+i*4)+'px');t.style.setProperty('--dy',Math.sin(angle)*(105+i*5)+'px');t.style.setProperty('--delay',(220+i*21)+'ms');deck.append(t)}}
$('#flip').onclick=()=>{const el=deck.querySelector('.active-card');const flipped=el?.classList.toggle('flipped');$('#flip').textContent=flipped?'Show front':'Flip card';if(el)el.setAttribute('aria-label',flipped?'Flip card to show its front':'Read '+stories[page].name+'’s story')};
function showCard(first){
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
  $('#flip').hidden=false;$('#flip').textContent='Flip card';playSpark(s.tone==='rose');action.textContent=next?'Reveal next card':'See all five cards';
  $('#hint').textContent=next?'Tap for the story · Drag down to peek at the next card':'Tap for the story · See all five in the recap';
  $('#live').textContent=s.name+' revealed. Card '+(page+1)+' of '+stories.length+(practice?'. Practice only.':'');
}
function showRecap(collection){
  if(!collection&&openingOwned){window.pawShop?.finishPack?.();openingOwned=false;}
  recap.hidden=false;$('#recap-title').textContent=collection?'My collection':practice?'Practice pack recap':'Meet the pack';
  const rows=collection?stories.filter(s=>owned.includes(s.id)):stories;
  $('#grid').innerHTML=rows.length?rows.map(s=>card(s,stories.indexOf(s))).join(''):'<p>No cards yet. Open your first campaign pack to start.</p>';
  split.hidden=collection;$('#amounts').innerHTML=stories.map(s=>'<li><span>'+esc(s.name)+'</span><b>C$1</b></li>').join('');
  window.pawCampaign?.renderProfile(collection);recap.scrollIntoView({block:'start'});
}
const tryPractice=document.createElement('button');
tryPractice.id='practice-pack';tryPractice.className='primary';tryPractice.hidden=true;tryPractice.textContent='Open practice pack';
action.after(tryPractice);
tryPractice.onclick=()=>advance(true);
function updatePackStart(){
  if(page!==-1||busy)return;
  const phase=window.pawCampaign?.getSummary().phase||'open';
  const hasPack=!window.pawShop||window.pawShop.canOpen()!==false;
  const held=window.pawShop?.canOpen()===true;
  action.hidden=phase==='ended'&&!held;
  tryPractice.hidden=phase!=='ended';
  $('.stage').classList.toggle('practice-offer',phase==='ended');
  action.disabled=phase==='upcoming'||!hasPack;
  action.textContent=phase==='upcoming'?'Pack opens December 8':phase==='ended'&&held?'Open held pack':'Open the pack';
  $('#hint').textContent=phase==='ended'?(held?'Your held pack still adds cards. Campaign points are closed.':'Open a held pack or practice without adding cards or points.'):phase==='upcoming'?'Come back when this campaign begins.':hasPack?'Drag the top seam or use the button.':'Select a pack from your tray first.';
}
function advance(asPractice=false){
  if(busy||dialog.open)return;
  const phase=window.pawCampaign?.getSummary().phase||'open';
  if(page===-1&&(phase==='upcoming'||(phase==='ended'&&asPractice!==true&&window.pawShop?.canOpen()!==true)))return;
  if(page===stories.length-1){showRecap(false);return;}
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
  setTimeout(()=>{page++;pack.classList.remove('opening');showCard(first);busy=false;action.disabled=false},matchMedia('(prefers-reduced-motion: reduce)').matches?0:240);
}
action.onclick=()=>advance();$('#binder').onclick=()=>showRecap(true);
function resetPack({advance:open=false,force=false}={}){if(busy||(!force&&page>=0&&page<stories.length-1))return false;page=-1;practice=false;openingOwned=false;$('.stage').classList.remove('practice','late-held');$('#flip').hidden=true;recap.hidden=true;split.open=false;deck.hidden=true;deck.innerHTML='';pack.classList.remove('torn');updatePackStart();(tryPractice.hidden?action:tryPractice).focus();if(open)advance();return true;}
$('#reset').onclick=()=>{if(window.pawShop?.selectNext&&!practice&&(window.pawCampaign?.isOpen()||window.pawShop.remaining()>0))window.pawShop.selectNext();else resetPack({force:true});};
window.pawResetPack=resetPack;
window.pawRefreshPack=updatePackStart;
$('#hide-split').onclick=()=>{split.open=false;split.querySelector('summary').focus({preventScroll:true})};
let drag=null,suppress=0;
function pointer(e,start){if(!e.isPrimary||e.button!==0||busy||dialog.open)return;suppress=0;drag={x:e.clientX,y:e.clientY,id:e.pointerId,target:e.currentTarget,start,engaged:false}}
const ripStage=$('.stage');
pack.onpointerdown=e=>{if(ripStage.dataset.rip3d!=='ready'&&e.clientY-pack.getBoundingClientRect().top<58&&page===-1)pointer(e,true)};
ripStage.addEventListener('pointerdown',e=>{
  if(page!==-1||ripStage.dataset.rip3d!=='ready'||e.target.closest('button,a,input,summary'))return;
  if(window.pawRip3d?.hitSeam?.(e.clientX,e.clientY,e.pointerType)){
    pointer(e,true);
    if(drag?.id===e.pointerId){ripStage.setPointerCapture?.(e.pointerId);if(e.cancelable)e.preventDefault();}
  }
});
deck.onpointerdown=e=>{if(e.target.closest('.active-card'))pointer(e,false)};
deck.addEventListener('pointermove',e=>{
  const art=e.target.closest('.active-card .art.rose');
  if(!art||drag?.engaged)return;
  const r=art.getBoundingClientRect();
  const x=Math.max(0,Math.min(100,(e.clientX-r.left)/r.width*100)), y=Math.max(0,Math.min(100,(e.clientY-r.top)/r.height*100));
  art.style.setProperty('--foil-x',x+'%');art.style.setProperty('--foil-y',y+'%');art.classList.add('foil-live');
});
deck.addEventListener('pointerleave',()=>deck.querySelector('.foil-live')?.classList.remove('foil-live'));
window.addEventListener('pointermove',e=>{
  if(drag?.id===e.pointerId){
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
    if(Math.hypot(dx,dy)>10)drag.engaged=true;
    if(drag.engaged&&drag.start){pack.classList.add('peeling');pack.style.setProperty('--seam-x',Math.max(-70,Math.min(70,dx))+'px');pack.style.setProperty('--seam-y',Math.min(-3,Math.max(-30,-Math.abs(dx)/3+Math.min(0,dy)))+'px');}
    if(drag.engaged&&!drag.start&&page<stories.length-1){
      const el=deck.querySelector('.active-card');
      if(el){el.classList.remove('enter');deck.classList.add('dragging');deck.style.setProperty('--pull',Math.max(0,Math.min(deck.clientHeight-28,dy))+'px');}
    }
  }else if(e.pointerType==='mouse'&&page===-1){
    const r=pack.getBoundingClientRect();
    if(e.clientX>=r.left&&e.clientX<=r.right&&e.clientY>=r.top&&e.clientY<=r.bottom){pack.style.setProperty('--rx',((r.top+r.height/2-e.clientY)/15)+'deg');pack.style.setProperty('--ry',((e.clientX-r.left-r.width/2)/15)+'deg');}
  }
});
function finish(e,cancel){
  if(drag?.id!==e.pointerId)return;
  const d=drag;drag=null;
  if(d.start){pack.classList.remove('peeling');pack.style.removeProperty('--seam-x');pack.style.removeProperty('--seam-y');}
  if(d.engaged)suppress=performance.now()+300;
  if(d.engaged&&!cancel&&(d.start?Math.hypot(e.clientX-d.x,e.clientY-d.y)>46:e.clientY-d.y>64)){deck.classList.remove('dragging');advance(d.start&&tryPractice.hidden===false&&window.pawShop?.canOpen()!==true);}
  else{deck.classList.remove('dragging');deck.style.removeProperty('--pull');}
}
ripStage.addEventListener('lostpointercapture',e=>finish(e,true));
window.addEventListener('pointerup',e=>finish(e,false));window.addEventListener('pointercancel',e=>finish(e,true));pack.onpointerleave=()=>{pack.style.removeProperty('--rx');pack.style.removeProperty('--ry')};
document.addEventListener('click',e=>{const b=e.target.closest('[data-card]');if(!b)return;if(deck.contains(b)&&performance.now()<suppress&&e.detail!==0)return;if(b.classList.contains('flipped')){$('#flip').click();return}inspect(Number(b.dataset.card))});

queueMicrotask(()=>{
  const saved=window.pawShop?.currentProgress?.();
  if(saved&&stories.length){
    openingOwned=true;page=Math.max(0,Math.min(stories.length-1,Number.isInteger(saved.page)?saved.page:0));
    showCard(false);action.disabled=false;
  }else updatePackStart();
  openLinkedStory();
});
