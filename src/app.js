const {rows:stories,checked,photoMode}=JSON.parse(document.querySelector('#story-data').textContent);
const $=s=>document.querySelector(s), pack=$('#pack'), deck=$('#deck'), action=$('#action'), recap=$('#recap'), dialog=$('#inspect');
let split=$('#split');
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let page=-1,busy=false,focusBefore=null,practice=false,openingOwned=false;
const catalogIndex=new Map(stories.map((s,i)=>[String(s.id),i]));
const packSize=5;
const originalOrigin='https://medical.spca.bc.ca';
const setupCampaign=window.pawCampaignConfig;
const guestOrigin=setupCampaign?.sourceOrigin||originalOrigin;
const guestCharity=setupCampaign?.charityName||(guestOrigin===originalOrigin?'BC SPCA':new URL(guestOrigin).hostname);
function configuredCharity(origin){
  return setupCampaign?.sourceOrigin===origin?setupCampaign.charityName:null;
}
let drawRows=[],ripGeneration=0,accountView=null;
// Guest saves always refer to the embedded series. An account edition has
// its own immutable serial order and a separate set of collected IDs.
const displayRows=()=>accountView?.roster??stories;
const displayIndex=()=>accountView?.index??catalogIndex;
const visibleStory=i=>{
  const row=displayRows()[i];
  return accountView?.cards.get(String(row?.id))||row;
};
function publishFaces(rows){
  drawRows=rows.slice();
  window.dispatchEvent(new Event('paw:draw'));
}
function randomIds(){
  // Each slot has its own independent draw. Reject the incomplete remainder
  // of the uint32 range so every catalog position has the same probability.
  const ids=[...displayIndex().keys()],n=ids.length;
  if(!n)return [];
  const limit=2**32-(2**32%n),word=new Uint32Array(1);
  return Array.from({length:packSize},()=>{
    do{crypto.getRandomValues(word);}while(word[0]>=limit);
    return ids[word[0]%n];
  });
}
window.pawGetPackDraw=()=>drawRows.map(s=>String(s.id));
window.pawCurrentStory=()=>drawRows[page]||null;
window.pawSetPackDraw=ids=>{
  if(!Array.isArray(ids)||ids.length!==packSize)return false;
  const keys=ids.map(String);
  if(keys.some(id=>!displayIndex().has(id)))return false;
  if(page>=0&&!finished)return keys.every((id,i)=>id===String(drawRows[i]?.id));
  const rows=keys.map(id=>displayRows()[displayIndex().get(id)]);
  if(!Array.isArray(rows)||rows.length!==packSize||rows.some((s,i)=>String(s?.id)!==keys[i]))return false;
  if(accountView&&!practice)return false;
  publishFaces(rows);return true;
};
const ownedKey='pawprints-care-collection',copiesKey='pawprints-print-copies-v1';
function readJSON(key,fallback){try{return JSON.parse(localStorage.getItem(key))??fallback;}catch{return fallback;}}
const owned=new Set(),copies=new Map();
function readCollection(){
  if(accountView){
    owned.clear();copies.clear();
    for(const id of accountView.cards.keys())owned.add(id);
    $('#tally').textContent=collectionCount();return;
  }
  const ids=readJSON(ownedKey,[]),saved=readJSON(copiesKey,{});
  if(Array.isArray(ids))for(const id of ids)owned.add(String(id));
  for(const [id,record] of Object.entries(saved)){
    if(Number.isSafeInteger(record?.count)&&record.count>0)copies.set(id,record);
  }
  $('#tally').textContent=collectionCount();
}
function collectionCount(){
  const rows=displayRows();
  return `${rows.filter(s=>owned.has(String(s.id))).length} of ${rows.length}`;
}
readCollection();
function persist(story,resuming){
  readCollection();
  const id=String(story.id),packId=window.pawShop?.currentProgress?.()?.id;
  const prior=copies.get(id);
  // A copy belongs to one position in one issued pack. Replaying that position
  // is idempotent even after later packs contain the same case.
  if(packId){
    const occurrence=JSON.stringify([packId,page]);
    const seen=Array.isArray(prior?.positions)?prior.positions.slice():[];
    if(!seen.includes(occurrence)){
      const count=prior?.count??(owned.has(id)?1:0);
      const migrated=resuming&&count>0&&!Array.isArray(prior?.positions);
      seen.push(occurrence);
      copies.set(id,{count:migrated?count:count+1,positions:seen});
    }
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
  const tag=clickable?'button':'span',serial=s.serial!=null?s.serial-1:catalogIndex.get(String(s.id));
  const attrs=clickable?`type="button" data-card="${i}" data-case="${esc(s.id)}" aria-label="Inspect ${esc(printLabel(s,serial))}"`:'';
  return `<${tag} class="card printed ${extra} ${s.tone==='rose'?'foil-print':''}" ${attrs}><img draggable="false" alt="${esc(printLabel(s,serial))}" src="${esc(window.pawPrint(s,serial))}"></${tag}>`;
}
function storyLink(s){
  if(s.cardId&&s.campaignId){const link=new URL(location.href);link.search='';link.hash='';link.searchParams.set('edition',s.campaignId);link.searchParams.set('card',s.cardId);return link.href;}
  if(s.cardId||guestOrigin!==originalOrigin)return s.url;
  if(location.protocol==='file:'||/^(localhost|127\.0\.0\.1|0\.0\.0\.0)$/.test(location.hostname))return s.url;
  const link=new URL(location.href);link.search='';link.hash='';link.searchParams.set('pet',String(s.id));return link.href;
}
const quietMotion=matchMedia('(prefers-reduced-motion: reduce)');
const closeStoryButton=$('#close');
let sourceCard=null,closingStory=false;
const motionEase='cubic-bezier(.19,.78,.2,1)';
function displacement(from,to){
  const dx=from.left+from.width/2-to.left-to.width/2;
  const dy=from.top+from.height/2-to.top-to.height/2;
  return `translate3d(${dx}px,${dy}px,0) scale(${from.width/to.width},${from.height/to.height})`;
}
function storyMotion(leaving){
  const flight=dialog.querySelector('.inspect-flight'),panel=dialog.querySelector('.story-copy');
  if(quietMotion.matches||!panel)return Promise.resolve();
  const duration=leaving?235:425;
  const animations=[];
  const origin=sourceCard?.getBoundingClientRect();
  if(flight&&origin?.width&&origin.height){
    // The animated layer carries the exact print. Its child owns the flip,
    // so rotation and travel never overwrite one another.
    const first=displacement(origin,flight.getBoundingClientRect());
    const frames=[{transform:first},{transform:'none'}];
    animations.push(flight.animate(leaving?frames.reverse():frames,{duration,easing:motionEase}));
  }
  const shift=matchMedia('(max-width:700px)').matches?'translateY(16px)':'translateX(-22px)';
  const panelFrames=[{opacity:0,transform:shift},{opacity:1,transform:'none'}];
  animations.push(panel.animate(leaving?panelFrames.reverse():panelFrames,{
    duration:leaving?150:290,delay:leaving?0:100,easing:motionEase,fill:'both'
  }));
  const flip=dialog.querySelector('#inspect-flip');
  if(flip)animations.push(flip.animate(leaving?[{opacity:1},{opacity:0}]:[{opacity:0},{opacity:1}],
    {duration:140,delay:leaving?0:210,fill:'both'}));
  return Promise.all(animations.map(a=>a.finished.catch(()=>{})));
}
function dismissStory(){
  if(!dialog.open||closingStory)return;
  closingStory=true;
  const turn=dialog.querySelector('.inspect-turn');
  if(turn){turn.classList.remove('is-back');turn.removeAttribute('style');}
  for(const animation of dialog.getAnimations({subtree:true}))animation.cancel();
  storyMotion(true).then(()=>{if(closingStory&&dialog.open)dialog.close();});
}
function openStory(s,i,origin=null){
  if(dialog.open)return;
  finishSpread();
  closingStory=false;
  sourceCard=origin;
  focusBefore=origin||document.activeElement;
  const preview=i>=0?'<div class="inspect-print"><div class="inspect-flight"><div class="inspect-turn">'+card(s,i,false)+cardback+'</div></div><button type="button" id="inspect-flip" aria-pressed="false">Flip card</button></div>':'<div class="archive-mark" aria-hidden="true">✦</div>';
  // The source entry for Figaro ends mid-list. Preserve the original
  // record for attribution, and display only the complete verified facts.
  const printedStory=s.url==='https://medical.spca.bc.ca/animal/1613/'&&s.story.endsWith('his legs, and…')
    ?'Figaro jumped into a tub of boiling water and suffered severe burns to all four paws and his legs.'
    :s.story;
  const source=s.accountSource||guestCharity;
  const label=i<0?'Earlier pack':`${source}   /   Appeal ${s.id}`;
  const linkLabel=s.accountSource||guestOrigin!==originalOrigin?'Original appeal':'BC SPCA appeal';
  $('#detail').innerHTML=preview+`<div class="story-copy">
    <p class="eyebrow">${esc(label)}</p>
    <h3 id="pet-name">${esc(s.name)}</h3>
    <p>${esc(printedStory)}</p>
    <div class="story-actions"><a class="primary" href="${esc(s.url)}" target="_blank" rel="noopener noreferrer" aria-label="Read original appeal">${linkLabel} <span aria-hidden="true">↗</span></a>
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
  dialog.querySelector('.story-copy').prepend(closeStoryButton);
  dialog.classList.toggle('from-table',document.body.dataset.screen==='rip');
  sourceCard?.classList.add('story-origin');
  dialog.showModal();dialog.scrollTop=0;closeStoryButton.focus({preventScroll:true});
  storyMotion(false);
  void window.pawCreator?.attach(dialog.querySelector('.story-copy'),s);
}
window.pawOpenSharedStory=s=>openStory(s,0);
function inspect(i,origin){const s=visibleStory(i);if(s)openStory(s,i,origin);}
function openLinkedStory(){
  const id=new URLSearchParams(location.search).get('pet');
  if(!id||!/^(?:\d{1,18}|[a-f0-9]{14})$/.test(id))return;
  const i=stories.findIndex(s=>String(s.id)===id);
  if(i>=0){openStory(stories[i],i);return;}
  if(guestOrigin!==originalOrigin||!/^\d{1,12}$/.test(id))return;
  openStory({id,name:'An earlier BC SPCA story',story:'This story is no longer in the featured pack. You can still check the original appeal on the BC SPCA website.',url:'https://medical.spca.bc.ca/animal/'+id+'/'},-1);
}

$('#back').hidden=true;

closeStoryButton.onclick=dismissStory;
dialog.setAttribute('closedby','closerequest');
dialog.addEventListener('cancel',e=>{e.preventDefault();dismissStory();});
dialog.addEventListener('click',e=>{
  if(!e.target.closest('.story-copy,.inspect-flight,#inspect-flip'))dismissStory();
});
dialog.addEventListener('close',()=>{
  if(dialog.open)return;
  closingStory=false;
  sourceCard?.classList.remove('story-origin');sourceCard=null;
  if(focusBefore?.isConnected)focusBefore.focus({preventScroll:true});
});
const cardback=`<span class="card-back" aria-hidden="true"><img draggable="false" alt="" src="${esc(window.pawBack)}"></span>`;
$('#flip').onclick=()=>{const el=deck.querySelector('.active-card');const flipped=el?.classList.toggle('flipped');$('#flip').textContent=flipped?'Show front':'Flip card';if(el)el.setAttribute('aria-label',flipped?'Flip card to show its front':'Read '+drawRows[page].name+'’s story')};
function showCard(first,resuming=false){
  // A restored held pack can bypass advance() after the campaign closes.
  action.hidden=false;tryPractice.hidden=true;
  $('.stage').classList.remove('shop-empty','practice-offer');
  const s=drawRows[page];
  const remote=accountView&&!practice;
  if(openingOwned&&!remote)window.pawShop?.recordProgress?.(page);
  const canScore=!window.pawCampaign||window.pawCampaign.isOpen();
  if(remote)readCollection();
  else if(!practice&&(canScore||openingOwned)){persist(s,resuming);window.pawCampaign?.onReveal(s,{collectAfterClose:openingOwned});}
  else{practice=true;$('.stage').classList.add('practice');}
  $('.stage').classList.toggle('late-held',!remote&&!practice&&!canScore);
  pack.classList.add('torn');deck.hidden=false;deck.classList.remove('dragging','committing');deck.style.removeProperty('--pull');
  const next=page<packSize-1,knownNext=drawRows[page+1];
  deck.innerHTML=(next?'<div class="deck-back">'+cardback+'</div><div class="peek-card" aria-hidden="true">'+(knownNext?card(knownNext,page+1,false):cardback)+'</div>':'')+'<button class="card active-card'+(first?' enter':'')+'" data-card="'+page+'" data-case="'+esc(s.id)+'" aria-label="Read '+esc(s.name)+'’s story"><span class="rotator">'+card(s,page,false,'face')+cardback+'</span></button>';
  const finish=window.pawPrintFinish?.(s)??(s.tone==='rose'?'holo':s.tone==='gold'?'gold':'satin');
  deck.dataset.finish=finish==='holo'?'foil':finish==='gold'?'gold':'standard';
  deck.dataset.nextCase=knownNext?String(knownNext.id):next?'sealed':'';
  const el=deck.querySelector('button');el.addEventListener('animationend',e=>{if(e.target.classList.contains('rotator'))el.classList.remove('enter');});
  $('#flip').hidden=false;$('#flip').textContent='Flip card';
  action.hidden=false;
  action.textContent=next?'Next card':'Show all 5';
  action.setAttribute('aria-label',next?'Reveal next card':'Show all 5');
  $('#hint').textContent=next?'Drag down to reveal · Tap to read':'Drag down to see all five · Tap to read';
  deck.classList.toggle('last-face',!next);
  deck.dataset.position=`${page+1} / ${packSize}`;
  deck.querySelector('.active-card').setAttribute('aria-describedby','hint');
  $('#live').textContent=s.name+' revealed. Card '+(page+1)+' of '+packSize+(practice?'. Practice only.':'');
}
// Returning from Collection restores the completed spread, never advances a
// card. Only a deliberate final pull or the equivalent button ends the pack.
let finished=false;
new MutationObserver(()=>{
  if(document.body.dataset.screen==='rip'&&finished&&recap.hidden)showRecap(false);
}).observe(document.body,{attributes:true,attributeFilter:['data-screen']});

function showAllocation(rows){
  const recipients=new Map();
  for(const row of rows){
    const id=String(row.id);
    const group=recipients.get(id)||{name:row.name,count:0};
    group.count++;recipients.set(id,group);
  }
  const items=[...recipients].map(([id,{name,count}])=>
    `<li data-case="${esc(id)}"><span>${esc(name)}${count>1?` <small>×${count}</small>`:''}</span><b>C$${count}</b></li>`
  ).join('');
  split.innerHTML=`<h3>How the C$5 is split</h3><ul id="amounts">${items}</ul>
    <p>C$1 per card · Demo only. No money was sent.</p>`;
}
// Replace the old collapsible example with a permanently visible breakdown.
if(split.tagName==='DETAILS'){
  const section=document.createElement('section');
  section.id='split';split.replaceWith(section);split=section;
}
split.setAttribute('aria-label','Demo allocation');
split.innerHTML='<ul id="amounts"></ul>';

// The same selectable grid lives on the table for a completed pack and
// returns to the ordinary document flow for the collection route.
const binderHome=recap.parentElement;
let spreadAnimations=[];
function finishSpread(){
  for(const animation of spreadAnimations)animation.cancel();
  spreadAnimations=[];
  recap.classList.remove('dealing');
}
function spreadFrom(lastFace){
  if(quietMotion.matches||!lastFace?.width)return;
  const faces=[...recap.querySelectorAll('#grid .printed')];
  if(faces.length!==packSize)return;
  recap.classList.add('dealing');
  // Keep the real buttons in their final hit boxes. Only their printed faces
  // move, and the fifth face carries directly from the last reveal.
  faces.forEach((button,index)=>{
    const image=button.querySelector('img'),target=button.getBoundingClientRect();
    const start=displacement(lastFace,target),last=index===faces.length-1;
    const frames=last?[{transform:start},{transform:'none'}]:[
      {transform:start,opacity:0},
      {offset:.32,opacity:0},
      {offset:.77,opacity:1},
      {transform:'none',opacity:1}
    ];
    spreadAnimations.push(image.animate(frames,{duration:last?565:515,
      delay:last?0:55+index*42,easing:motionEase,fill:'both'}));
  });
  for(const node of recap.querySelectorAll(':scope > :not(#grid),.print-slot small')){
    spreadAnimations.push(node.animate([{opacity:0,transform:'translateY(7px)'},{opacity:1,transform:'none'}],
      {duration:230,delay:390,easing:motionEase,fill:'both'}));
  }
  const batch=spreadAnimations;
  Promise.all(batch.map(a=>a.finished.catch(()=>{}))).then(()=>{if(batch===spreadAnimations)finishSpread();});
}
function spreadOrigin(){
  const r=deck.getBoundingClientRect();
  const pull=parseFloat(deck.style.getPropertyValue('--pull'))||0;
  const amount=Math.min(.2,pull/Math.max(1,r.height));
  return {left:r.left+r.width*amount/2,top:r.top+r.height*amount*.91,
    width:r.width*(1-amount),height:r.height*(1-amount)};
}
function showRecap(collection){
  finishSpread();
  const lastFace=!collection&&!finished?spreadOrigin():null;
  (collection?binderHome:ripStage).append(recap);
  recap.hidden=false;
  readCollection();
  $('#recap-label').textContent=collection?collectionCount()+' collected':practice?(setupCampaign?.portable?setupCampaign.title+' · Practice · No cards saved':'Practice · No cards saved'):accountView?.externalTitle||(setupCampaign?.portable?setupCampaign.title:'Field Notes · Series 01');
  $('#recap-title').textContent=collection?'My collection':'Your five cards';
  $('#reset').textContent=collection&&page>=0&&!finished?'Return to pack':practice?'Practice again':'Open another pack';
  $('#campaign-profile').hidden=!!accountView||(!collection&&practice);
  if(!collection){
    finished=true;
    deck.hidden=true;controls.hidden=true;$('#hint').hidden=true;
    if(openingOwned){openingOwned=false;window.pawShop?.finishPack?.();}
  }
  const rows=collection?displayRows().map((_,i)=>visibleStory(i)):drawRows;
  $('#grid').innerHTML=rows.map((s,i)=>{
    const id=String(s.id),serial=String(displayIndex().get(id)+1).padStart(3,'0');
    if(collection&&!owned.has(id))return `<span class="locked-print" aria-label="Card ${serial}, not collected">${serial}</span>`;
    const count=copies.get(id)?.count||1;
    if(!collection||count===1)return card(s,i);
    return `<div class="print-slot">${card(s,i)}<small>${count} copies</small></div>`;
  }).join('');
  $('#follow-toggle').hidden=!collection||!window.pawAccount?.snapshot()?.signedIn;
  if(!collection){$('#follow-panel').hidden=true;$('#follow-toggle').setAttribute('aria-expanded','false');}
  split.hidden=collection;
  if(!collection)showAllocation(drawRows);
  if(!accountView)window.pawCampaign?.renderProfile(collection);
  if(!collection){
    const heading=$('#recap-title');
    heading.tabIndex=-1;heading.focus({preventScroll:true});
  }
  window.scrollTo(0,0);
  if(!collection)spreadFrom(lastFace);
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
  action.disabled=!ready||(!accountView&&!practice&&phase==='upcoming');
  tryPractice.hidden=!!accountView||ready||phase!=='ended';
  $('.stage').classList.toggle('practice-offer',!tryPractice.hidden);
  action.textContent='Open without dragging';
  action.setAttribute('aria-label',practice?'Open practice pack without dragging':'Open pack without dragging');
  $('#hint').textContent=ready?'Pull the gold tab to the left':'';
}
async function advance(){
  if(busy||dialog.open||window.pawShop?.inputLocked())return;
  const phase=window.pawCampaign?.getSummary().phase||'open';
  if(!accountView&&page===-1&&!practice&&(phase==='upcoming'||(phase==='ended'&&window.pawShop?.canOpen()!==true)))return;
  if(page===packSize-1){showRecap(false);return;}
  const keyboard=document.activeElement.matches(':focus-visible')&&ripStage.contains(document.activeElement);
  const first=page===-1,generation=ripGeneration;
  if(accountView&&!practice){
    busy=true;action.disabled=true;$('#flip').disabled=true;
    deck.classList.remove('dragging','disclose');deck.style.removeProperty('--pull');
    clearPeel();
    const position=page+2;
    const message=position===1?'Opening your account pack…':'Revealing card '+position+'…';
    $('#hint').textContent=$('#live').textContent=message;
    try{
      const rows=await window.pawShop.revealPosition(position);
      if(generation!==ripGeneration)return;
      publishFaces(rows);openingOwned=true;
      action.hidden=false;tryPractice.hidden=true;
    }catch{
      if(generation!==ripGeneration)return;
      busy=false;action.disabled=false;$('#flip').disabled=false;
      $('#hint').textContent=$('#live').textContent='Couldn’t confirm this card. Try the same reveal again.';
      action.textContent='Retry reveal';action.setAttribute('aria-label','Retry reveal');
      action.focus({preventScroll:true});return;
    }
  }else if(first){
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
  if(current){current.classList.remove('enter');deck.classList.remove('dragging','disclose');deck.classList.add('committing');deck.style.setProperty('--pull',deck.clientHeight+'px');}
  else pack.classList.add('opening');
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const unlock=()=>{
    if(generation!==ripGeneration)return;
    busy=false;action.disabled=false;$('#flip').disabled=false;
    deck.removeAttribute('inert');deck.classList.remove('arriving');
    if(keyboard&&!dialog.open&&document.activeElement===document.body&&document.body.dataset.screen==='rip')deck.querySelector('.active-card')?.focus({preventScroll:true});
  };
  $('#flip').disabled=true;deck.inert=true;
  setTimeout(()=>{
    if(generation!==ripGeneration)return;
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
  if(!force&&(busy||(page>=0&&page<packSize-1)))return false;
  ripGeneration++;busy=false;
  if(dialog.open)dialog.close();
  pack.hidden=false;pack.classList.remove('opening');
  deck.inert=false;deck.classList.remove('arriving','committing','dragging');
  deck.style.removeProperty('--pull');delete deck.dataset.nextCase;
  $('#flip').disabled=false;$('#rip-award').hidden=true;
  finish(null,true);clearPeel();finishSpread();
  finished=false;page=-1;practice=false;openingOwned=false;drawRows=[];
  controls.hidden=false;$('#hint').hidden=false;
  ripStage.classList.remove('practice','late-held');
  $('#flip').hidden=true;recap.hidden=true;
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
  practice=true;
  if(!window.pawSetPackDraw(randomIds())){practice=false;return false;}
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
// A previously initialized canvas can still contain the old deck while new
// textures decode. Keep the functional DOM wrapper until a fresh sealed frame.
// Swap renderers atomically. Fading the DOM opacity here would briefly paint
// two different wrappers and two seam targets over one another.
pack.style.transitionProperty='transform';
let frameWatch=null;
function showSealedImmediately(){
  frameWatch?.disconnect();
  const canvas=ripStage.querySelector('.rip3d-canvas');
  if(!canvas||ripStage.dataset.rip3d!=='ready')return;
  ripStage.setAttribute('data-awaiting-pack','');
  pack.style.setProperty('opacity','1','important');
  pack.style.pointerEvents='auto';
  const layers=[canvas,...ripStage.querySelectorAll('.rip3d-seam-cue,.rip3d-seam-sensor')];
  for(const layer of layers)layer.style.visibility='hidden';
  frameWatch=new MutationObserver(records=>{
    const fresh=records.some(record=>record.target===canvas&&record.attributeName==='data-state');
    if(canvas.isConnected&&!fresh&&!pack.classList.contains('opening')&&!pack.classList.contains('torn'))return;
    if(canvas.isConnected&&canvas.dataset.state!=='sealed'&&!pack.classList.contains('opening')&&!pack.classList.contains('torn'))return;
    frameWatch.disconnect();frameWatch=null;
    ripStage.removeAttribute('data-awaiting-pack');
    pack.style.removeProperty('opacity');pack.style.removeProperty('pointer-events');
    for(const layer of layers)layer.style.removeProperty('visibility');
  });
  frameWatch.observe(canvas,{attributes:true,attributeFilter:['data-state']});
  frameWatch.observe(ripStage,{childList:true,subtree:true,attributes:true,attributeFilter:['class','data-rip3d']});
}
window.pawResetPack=resetPack;
window.pawRefreshPack=updatePackStart;

const ripStage=$('.stage'), tearCommit=.72, peekCommit=.22;
let drag=null,suppress=0;
function clearPeel(){
  if(pack.classList.contains('peeling')&&page===-1)$('#hint').textContent='Pull the gold tab to the left';
  pack.classList.remove('peeling','release-ready');
  for(const name of ['--tear','--seam-x','--seam-y'])pack.style.removeProperty(name);
}
function beginDrag(e,start,target,width){
  if(drag||!e.isPrimary||e.button!==0||busy||dialog.open||window.pawShop?.inputLocked())return;
  suppress=0;
  drag={id:e.pointerId,x:e.clientX,y:e.clientY,start,width,axis:null,progress:0};
  target.setPointerCapture(e.pointerId);
}
ripStage.addEventListener('pointerdown',e=>{
  if(page!==-1||e.target.closest('button,a,input,summary')||(action.disabled&&tryPractice.hidden))return;
  const webgl=ripStage.dataset.rip3d==='ready'&&!ripStage.hasAttribute('data-awaiting-pack');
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
    pack.style.setProperty('--seam-y',Math.min(19,Math.max(-90,dy))+'px');
  }else if(d.axis==='peek'&&page<packSize){
    const distance=Math.max(0,Math.min(d.width-24,dy));
    d.progress=distance/d.width;
    const pull=distance;
    deck.classList.toggle('disclose',d.progress>=peekCommit);
    deck.classList.add('dragging');deck.style.setProperty('--pull',pull+'px');
  }
}
function finish(e,cancel){
  if(!drag||(e&&drag.id!==e.pointerId))return;
  if(!cancel)track(e);
  const d=drag;drag=null;
  if(d.axis&&!d.start)suppress=performance.now()+350;
  deck.classList.remove('dragging','disclose');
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
document.addEventListener('click',e=>{const b=e.target.closest('[data-card]');if(!b)return;if(deck.contains(b)&&performance.now()<suppress&&e.detail!==0)return;if(b.classList.contains('flipped')){$('#flip').click();return}inspect(displayIndex().get(b.dataset.case),b)});

// A scope transition invalidates both in-flight RPCs and already scheduled
// animation callbacks. No guest storage is copied into an account or vice versa.
function switchRipOwner(view){
  ripGeneration++;busy=false;focusBefore=null;
  if(dialog.open)dialog.close();
  $('#detail').replaceChildren();$('#grid').replaceChildren();$('#amounts').replaceChildren();
  $('#campaign-profile').replaceChildren();$('#live').textContent='';
  deck.inert=false;deck.classList.remove('arriving','committing','dragging');
  deck.style.removeProperty('--pull');pack.classList.remove('opening');
  delete deck.dataset.nextCase;$('#flip').disabled=false;
  accountView=view;owned.clear();copies.clear();readCollection();
  resetPack({force:true});publishFaces([]);
}
function restorePracticeFace(saved){
  practice=true;
  if(!window.pawSetPackDraw(saved.ids))return;
  page=saved.page;action.hidden=false;tryPractice.hidden=true;
  ripStage.classList.remove('practice-offer');
  showCard(false,true);action.disabled=false;
  deck.querySelector('.active-card')?.focus({preventScroll:true});
}
function restoreAccountFaces(rows){
  if(!accountView||!rows.length)return;
  publishFaces(rows);openingOwned=true;page=rows.length-1;
  showCard(false,true);action.disabled=false;
}
function restoreGuestFaces(){
  if(accountView)return;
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
}
// Deferred account bootstrap begins before DOMContentLoaded. Do not replay
// a guest face while a configured session is being identified.
function startOpening(){
  if(!accountView&&!openingOwned)restoreGuestFaces();
  openLinkedStory();
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',startOpening,{once:true});
else queueMicrotask(startOpening);
