(() => {
  const q=s=>document.querySelector(s), MAX=12, key='pawprints-demo-packs-v1';
  let inventory=[], selected=null, active=null, qty=1, noteTimer, draft=null, receipt=null, placing=false;
  const validOrder=x=>x&&/^PP-[A-F0-9]{12}$/.test(x.ref)&&Number.isInteger(x.qty)&&x.qty>=1&&x.qty<=MAX;
  const money=n=>'C$'+(n*5).toFixed(2);
  const state=(next={})=>({inventory,active,draft,receipt,...next});
  const ref=()=>{let bytes=new Uint8Array(6);crypto.getRandomValues(bytes);return 'PP-'+Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join('').toUpperCase()};
  const catalog=new Set(stories.map(row=>String(row.id)));
  q('#edition-count').textContent=String(catalog.size);
  const complete=ids=>Array.isArray(ids)&&ids.length===5&&ids.every(id=>catalog.has(id));
  // Five independent slots: when an appeal repeats, it receives another share.
  const catalogIds=[...catalog];
  function randomCase(){
    const word=new Uint32Array(1), limit=2**32-(2**32%catalogIds.length);
    do{crypto.getRandomValues(word);}while(word[0]>=limit);
    return catalogIds[word[0]%catalogIds.length];
  }
  function draw(){return Array.from({length:5},randomCase);}
  const moneyHelp=q('#money-info');
  function closeMoneyHelp(restore=false){
    if(!moneyHelp.open)return;
    moneyHelp.open=false;
    if(restore)moneyHelp.querySelector('summary').focus();
  }
  document.addEventListener('click',event=>{if(!moneyHelp.contains(event.target))closeMoneyHelp();});
  document.addEventListener('keydown',event=>{if(event.key==='Escape'&&moneyHelp.open){event.preventDefault();closeMoneyHelp(true);}});
  new MutationObserver(()=>{if(document.body.dataset.screen!=='shop')closeMoneyHelp();})
    .observe(document.body,{attributes:true,attributeFilter:['data-screen']});
  const write=next=>localStorage.setItem(key,JSON.stringify(next));
  // Before randomized packs, these were the five cards in reveal order.
  // Keep a legacy reader on the same face, even when the catalog is reordered.
  const original=['1613','1606','1601','1596','1574'];
  function repair(item,progress){
    if(complete(item.caseIds))return item.caseIds;
    if(complete(progress?.caseIds))return progress.caseIds.slice();
    const prior=Array.isArray(item.caseIds)?item.caseIds:progress?.caseIds;
    if(!Array.isArray(prior)&&!item.opened)return draw();
    const ids=Array.from({length:5},(_,i)=>{
      const id=String(prior?.[i]);
      return catalog.has(id)?id:null;
    });
    const used=new Set(ids);
    const spare=[...new Set([...original,...catalog])].filter(id=>catalog.has(id)&&!used.has(id));
    // Keep the known sequence, including repeats. Stable replacements are
    // only for damaged legacy saves; current packs always persist all slots.
    return ids.map(id=>id??(item.opened?spare.shift()||catalogIds[0]:randomCase()));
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
      if(!item.opened||!Number.isInteger(item.pausedPage)||item.pausedPage< -1||item.pausedPage>4||!complete(item.caseIds))
        delete normalized.pausedPage;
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
  /**
   * @typedef {{id:string,revealed_count:number}} AccountPack
   * @typedef {{ownerId:string,campaignId:string,version:2,canOrder:boolean,
   * packs:AccountPack[],collection:Array<{source_case_id:string}>,points:number,
   * placeOrder:(order:{quantity:number,requestId:string})=>Promise<object>,
   * reveal:(request:{packId:string,position:number})=>Promise<object>}} PackAdapter
   *
   * The account layer owns authentication and transport. null means confirmed
   * guest. Any other value without the V2 capability fails closed.
   */
  let cloud=null,scope=0,restoring=false,restoreFailed=false;
  const uuid=id=>typeof id==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id);
  const requireValue=ok=>{if(!ok)throw new Error('Invalid account pack response');};
  const validCount=n=>Number.isInteger(n)&&n>=0&&n<=5;
  const validDraft=d=>uuid(d?.ref)&&Number.isInteger(d.qty)&&d.qty>=1&&d.qty<=MAX;
  const current=s=>{if(scope!==s)throw new Error('Account changed');};
  const notifyScope=()=>window.dispatchEvent(new Event('paw:pack-state'));
  async function request(call){
    let timer;
    try{
      return await Promise.race([Promise.resolve().then(call),new Promise((_,reject)=>{
        timer=setTimeout(()=>reject(new Error('Account request timed out')),20000);
      })]);
    }finally{clearTimeout(timer);}
  }
  function accountKey(adapter){
    return 'pawprints-account-packs-v2:'+encodeURIComponent(adapter.ownerId)+':'+adapter.campaignId;
  }
  // Only opaque pack handles, navigation and retry intent survive locally.
  // The account snapshot always decides ownership and the allowed replay limit.
  function saveCloud(writeDraft=false,navigation={}){
    if(!cloud?.ready)return false;
    try{
      const saved=readJSON(cloud.key,{});
      localStorage.setItem(cloud.key,JSON.stringify({
        packs:inventory.map(x=>x.id),staged:selected,active:active?.id||null,
        paused:inventory.filter(x=>x.paused).map(x=>x.id),...navigation,
        draft:writeDraft?draft:(saved?.draft||null)
      }));
      return true;
    }catch{return false;}
  }
  function installRoster(adapter){
    // Only a published, validated account catalog crosses this boundary.
    // Keep the original edition's serials and species when every URL matches.
    requireValue(adapter.edition?.id===adapter.campaignId&&Array.isArray(adapter.catalog)&&adapter.catalog.length>=5);
    const origin=adapter.edition.source_origin;
    const native=origin===originalOrigin&&guestOrigin===origin&&adapter.catalog.length===stories.length&&
      adapter.catalog.every((c,i)=>c.source_url===stories[i].url&&c.source_case_id===String(stories[i].id)&&c.pet_name===stories[i].name);
    cloud.externalTitle=native?null:adapter.edition.title;
    cloud.source=new URL(origin).hostname;
    cloud.roster=adapter.catalog.map((c,i)=>{
      requireValue(c.serial===i+1&&uuid(c.id)&&new URL(c.source_url).origin===origin);
      // A photo and its exact original excerpt are one approved local asset.
      // Never match by position, name or a case ID from another charity.
      const candidate=stories[catalogIndex.get(c.source_case_id)];
      const base=origin===originalOrigin&&guestOrigin===origin&&candidate?.url===c.source_url?candidate:null;
      return {
        id:c.source_case_id,cardId:c.id,campaignId:adapter.campaignId,serial:c.serial,name:c.pet_name,
        species:base?.species||'Appeal',need:base?.need||'Approved story',
        photo:base?.photo,isExcerpt:!!base?.photo&&base.isExcerpt,
        story:base?.photo?base.story:c.approved_story||base?.story||'',url:c.source_url,
        tone:c.finish==='foil'?'rose':c.finish==='gold'?'gold':'clay',
        accountSource:base?null:cloud.source
      };
    });
    cloud.index=new Map(cloud.roster.map((row,i)=>[row.id,i]));
    requireValue(cloud.index.size===cloud.roster.length);
  }
  function accountCard(raw){
    const i=cloud.index.get(raw?.source_case_id);
    const expected=cloud.adapter.catalog[i];
    requireValue(expected&&['id','source_case_id','source_url','pet_name','approved_story','finish']
      .every(field=>raw[field]===expected[field]));
    return cloud.roster[i];
  }
  function validateReveal(result,id,position,rows){
    requireValue(result?.pack_id===id&&result.position===position&&validCount(result.revealed_count)&&
      result.revealed_count>=position&&result.card?.position===position&&uuid(result.card.id)&&
      typeof result.card.pet_name==='string'&&Number.isInteger(result.points_awarded_this_call)&&
      result.points_awarded_this_call>=0&&result.points_awarded_this_call<=100);
    // Reveal identity is pack + position, not the case ID. The same appeal
    // can occupy several slots; the server still awards unique points once.
    requireValue(result.demo_share_cents==null||result.demo_share_cents===100);
    return accountCard(result.card);
  }
  function nativeSnapshot(){
    const state=window.pawAccount?.snapshot?.();
    return cloud&&state?.signedIn&&state.userId===cloud.adapter.ownerId&&
      state.edition?.id===cloud.adapter.campaignId?state:null;
  }
  async function fetchFace(s,id,position,rows,replay=false){
    current(s);
    const adapter=cloud.adapter;
    const result=await request(()=>{
      current(s);
      if(replay&&nativeSnapshot()&&window.pawAccount.readCard)return window.pawAccount.readCard(id,position);
      return adapter.reveal({packId:id,position});
    });
    current(s);
    return {row:validateReveal(result,id,position,rows),result};
  }
  async function revealPosition(position){
    const s=scope,id=active?.id||selected,item=inventory.find(x=>x.id===id);
    requireValue(cloud?.ready&&!restoring&&!restoreFailed&&item&&position===cloud.faces.length+1&&position<=5);
    const {row,result}=await fetchFace(s,id,position,cloud.faces);
    current(s);
    item.opened=true;item.count=result.revealed_count;
    cloud.faces.push(row);cloud.cards.set(String(row.id),row);
    active={id,page:position-1};selected=id;
    saveCloud();render();notifyScope();
    // Only display server-reported awards. The account layer refreshes totals.
    if(result.points_awarded_this_call>0){
      const award=q('#rip-award');award.textContent='+'+result.points_awarded_this_call+' discovery points';
      award.hidden=false;clearTimeout(cloud.awardTimer);
      cloud.awardTimer=setTimeout(()=>{if(scope===s)award.hidden=true;},3500);
    }
    window.dispatchEvent(new CustomEvent('paw:account-revealed',{detail:{packId:id,position}}));
    return cloud.faces.slice();
  }
  function scopeNotice(){
    if(!cloud)return '';
    if(!cloud.ready)return cloud.adapter?.ownerId
      ?'Account packs are unavailable. Refresh your profile or sign out to use guest packs.'
      :'Checking your account…';
    if(restoring)return 'Restoring your account pack…';
    if(restoreFailed)return 'Couldn’t load your revealed cards. Your pack is saved.';
    return 'Account packs and cards are separate from this browser’s guest collection.';
  }
  const scopeLine=document.createElement('p');
  scopeLine.id='pack-scope';scopeLine.setAttribute('role','status');
  q('#shop-feedback').before(scopeLine);
  const retryRestore=document.createElement('button');
  retryRestore.type='button';retryRestore.textContent='Retry restore';retryRestore.hidden=true;
  retryRestore.onclick=()=>restoreCloud(scope);
  q('.rip-controls').append(retryRestore);
  const noCharge=q('#order-review .no-charge');
  const guestTerms=noCharge.innerHTML;
  function paintScope(){
    scopeLine.hidden=!cloud;scopeLine.textContent=scopeNotice();
    noCharge.innerHTML=cloud?'<strong>No charge or donation.</strong> Your packs are saved to this account.':guestTerms;
    q('#pack').hidden=restoring||restoreFailed;
    retryRestore.hidden=!restoreFailed||restoring;
    q('#campaign').hidden=!!cloud;
    q('#checkout-qty').textContent='';q('#checkout-total').textContent='';
    q('#shop-feedback').textContent='';
    q('#campaign-profile').hidden=!!cloud;
    q('.stage').classList.toggle('shop-empty',!active&&!selected&&!practice&&page<0);
    q('.stage').classList.toggle('pack-staged',!!selected&&!active);
    updateQty();render();renderCheckout();
    if(page<0)updatePackStart();
    if(restoring||restoreFailed){
      q('#action').hidden=true;q('#action').disabled=true;q('#practice-pack').hidden=true;
      q('#hint').textContent=scopeNotice();
    }
    if(document.body.dataset.screen==='collection')showRecap(true);
    if(document.body.dataset.screen==='rip'&&!restoring&&!restoreFailed&&!active&&selected)
      q('#action').focus({preventScroll:true});
    notifyScope();
  }
  async function restoreCloud(s){
    if(scope!==s||!cloud?.ready||!active||restoring)return;
    const item=inventory.find(x=>x.id===active.id);
    restoring=true;restoreFailed=false;paintScope();
    try{
      const rows=[];
      // Only replay positions already confirmed by the account snapshot.
      for(let pos=1;pos<=item.count;pos++){
        const {row}=await fetchFace(s,item.id,pos,rows,true);
        rows.push(row);
      }
      current(s);
      cloud.faces=rows;
      for(const row of rows)cloud.cards.set(String(row.id),row);
      restoreAccountFaces(rows);
    }catch{if(scope===s)restoreFailed=true;}
    finally{
      if(scope===s){
        restoring=false;paintScope();
        if(document.body.dataset.screen==='rip'){
          (restoreFailed?retryRestore:q('.active-card'))?.focus({preventScroll:true});
        }
      }
    }
  }
  /** @param {PackAdapter|null} adapter */
  async function setCloud(adapter){
    const account=window.pawAccount?.snapshot?.();
    if(adapter===null&&account?.signedIn)adapter={ownerId:account.userId,version:0};
    if(adapter===null&&!cloud)return;
    const s=++scope;
    clearTimeout(cloud?.awardTimer);clearTimeout(noteTimer);
    q('#rip-award').hidden=true;q('#shop-feedback').textContent='';q('#checkout-feedback').textContent='';
    inventory=[];selected=active=draft=receipt=pausedPractice=null;qty=1;placing=restoring=restoreFailed=false;
    cloud=adapter===null?null:{adapter,ready:false,cards:new Map(),faces:[],roster:[],index:new Map()};
    switchRipOwner(cloud);
    if(!cloud){
      presentEdition();
      try{loadGuestInventory();restoreGuestFaces();}catch{inform('Couldn’t restore this browser’s guest packs.');}
      paintScope();return;
    }
    try{
      requireValue(adapter?.version===2&&typeof adapter.ownerId==='string'&&adapter.ownerId&&uuid(adapter.campaignId)&&
        typeof adapter.placeOrder==='function'&&typeof adapter.reveal==='function'&&
        Array.isArray(adapter.packs)&&Array.isArray(adapter.collection));
      installRoster(adapter);
      cloud.key=accountKey(adapter);
      const saved=readJSON(cloud.key,{})||{};
      const seen=new Set();
      inventory=adapter.packs.map((p,i)=>{
        requireValue(uuid(p.id)&&!seen.has(p.id)&&validCount(p.revealed_count)&&
          (!p.owner_id||p.owner_id===adapter.ownerId)&&(!p.campaign_id||p.campaign_id===adapter.campaignId));
        seen.add(p.id);
        return {id:p.id,number:i+1,count:p.revealed_count,opened:p.revealed_count>0,
          paused:p.revealed_count>0&&Array.isArray(saved.paused)&&saved.paused.includes(p.id)};
      });
      const previous=new Map((Array.isArray(saved.packs)?saved.packs:[]).map((id,i)=>[id,i]));
      inventory.sort((a,b)=>(previous.get(a.id)??Infinity)-(previous.get(b.id)??Infinity));
      inventory.forEach((item,i)=>{item.number=i+1;});
      for(const raw of adapter.collection){
        requireValue(!raw.campaign_id||raw.campaign_id===adapter.campaignId);
        const row=accountCard(raw.card||raw);cloud.cards.set(String(row.id),row);
      }
      draft=validDraft(saved.draft)?{ref:saved.draft.ref,qty:saved.draft.qty,sent:!!saved.draft.sent}:null;
      qty=draft?.qty||1;
      const staged=inventory.find(x=>x.id===saved.staged&&!x.opened);
      const pending=inventory.find(x=>x.id===saved.active&&x.count>0)||(!staged&&inventory.find(x=>x.count>0&&x.count<5));
      active=pending?{id:pending.id,page:pending.count-1}:null;
      selected=active?.id||inventory.find(x=>x.id===saved.staged&&!x.opened)?.id||inventory.find(x=>!x.opened)?.id||null;
      cloud.ready=true;saveCloud();readCollection();
    }catch{
      inventory=[];active=selected=draft=null;cloud.cards.clear();cloud.ready=false;
    }
    presentEdition();
    if(active)await restoreCloud(s);
    else paintScope();
  }
  async function placeCloudOrder(){
    if(!cloud?.ready||placing||!draft||(!campaignOpen()&&!draft.sent))return;
    const s=scope,adapter=cloud.adapter,choice=draft;
    const saved=readJSON(cloud.key,{});
    if(saved?.draft?.ref!==choice.ref){renderCheckout('This review changed in another tab. Reload to continue.');return;}
    choice.sent=true;
    if(!saveCloud(true)){renderCheckout('Allow browser storage to safely retry this order.');return;}
    placing=true;renderCheckout('Confirming your no-charge account order…');
    let note='';
    try{
      const result=await request(()=>{current(s);return adapter.placeOrder({quantity:choice.qty,requestId:choice.ref});});
      current(s);
      const ids=result?.sealed_pack_ids;
      requireValue(uuid(result?.order_id)&&result.campaign_id===adapter.campaignId&&result.quantity===choice.qty&&
        result.demo_total_cents===choice.qty*500&&Array.isArray(ids)&&ids.length===choice.qty&&
        ids.every(uuid)&&new Set(ids).size===ids.length);
      for(const id of ids)if(!inventory.some(x=>x.id===id)){
        inventory.push({id,number:inventory.length+1,count:0,opened:false});
      }
      draft=null;saveCloud(true);render();
      const first=ids.find(id=>inventory.some(x=>x.id===id&&!x.opened));
      placing=false;
      if(first)stageSealed(first);
      else window.pawRoutes.go('rip',{replace:true});
      window.dispatchEvent(new Event('paw:account-ordered'));
    }catch{note='Couldn’t confirm the order. Retry to check the same request. No payment is taken.';}
    finally{if(scope===s){placing=false;renderCheckout(note);}}
  }
  function loadGuestInventory(){
    const saved=read()||{};
    draft=validOrder(saved.draft)?saved.draft:null;qty=draft?.qty||1;
    receipt=validOrder(saved.receipt)?saved.receipt:null;
    inventory=saved.inventory||[];active=saved.active||null;
    selected=active?.id||inventory.find(x=>x.id===saved.staged&&!x.opened)?.id||null;
    const item=inventory.find(x=>x.id===selected);
    if(item)window.pawSetPackDraw(item.caseIds);
  }
  try{loadGuestInventory();}catch{}
  if(window.pawFoil){
    const foil=new Image();foil.className='forest-foil';foil.alt='';foil.src=window.pawFoil;
    q('#pack').append(foil);
  }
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
  const guestHeading=q('#shop-view .screen-heading').cloneNode(true);
  const guestPreview=preview.cloneNode(true);
  const guestTitle=document.title,guestCheckout=q('.checkout-product h2').textContent;
  const guestArtLabel=q('#shop-view .shop-preview').getAttribute('aria-label');
  const guestClock=q('.landing-clock .eyebrow').textContent;
  const support=[...document.querySelectorAll('a[data-charity-donation]')]
    .map(link=>({link,href:link.getAttribute('href'),label:link.textContent,hidden:link.hidden}));
  function donationFor(origin){
    // The operator may approve a separate payment processor. Never derive a
    // donation destination from a published story, display name or account.
    if(!setupCampaign||!configuredCharity(origin)||!setupCampaign.donationUrl)return null;
    try{
      const url=new URL(setupCampaign.donationUrl);
      if(url.protocol!=='https:'||url.username||url.password||url.port||url.hash)return null;
      return url.href;
    }catch{return null;}
  }
  function showSupport(){
    const origin=cloud?.ready?cloud.adapter.edition.source_origin:null;
    for(const {link,href,label,hidden} of support){
      if(!cloud||(!setupCampaign&&origin===guestOrigin)){
        link.hidden=hidden;
        link.textContent=label;
        if(href===null)link.removeAttribute('href');else link.setAttribute('href',href);
        continue;
      }
      const destination=donationFor(origin);
      link.hidden=!destination;
      if(!destination){link.removeAttribute('href');link.textContent='';continue;}
      link.href=destination;
      link.textContent='Support '+configuredCharity(origin)+(link.closest('.game-menu')?' ↗':'');
    }
  }
  function presentEdition(){
    const external=cloud?.ready&&cloud.externalTitle;
    const archived=cloud?.ready&&cloud.adapter.campaignId!==window.pawAccount.snapshot().editions[0]?.id;
    // The public board is for the current campaign. Never place those ranks
    // beside an older edition's personal score.
    q('.landing-clock .eyebrow').textContent=external?'Campaign':guestClock;
    for(const el of document.querySelectorAll('.landing-clock,#landing-board,#landing-standings-title'))el.hidden=!!archived;
    const heading=q('#shop-view .screen-heading');
    heading.style.removeProperty('overflow-wrap');
    heading.replaceChildren(...guestHeading.cloneNode(true).childNodes);
    preview.replaceChildren(...guestPreview.cloneNode(true).childNodes);
    document.title=external?(window.pawCampaignConfig?.portable?window.pawCampaignConfig.charityName:'Pawprints')+' • '+external:guestTitle;
    q('.checkout-product h2').textContent=external||guestCheckout;
    q('#shop-view .shop-preview').setAttribute('aria-label',external?'Sealed pack with a sample edition card':guestArtLabel);
    showSupport();
    if(external){
      heading.style.overflowWrap='anywhere';
      heading.querySelector('h1').textContent=external;
      heading.querySelector('.eyebrow').textContent=configuredCharity(cloud.adapter.edition.source_origin)||cloud.source;
      const count=q('#edition-count');
      count.textContent=String(cloud.roster.length);
      count.parentElement.replaceChildren('Open five cards drawn at random from ',count,' approved stories.');
      // A fixed catalog example has no relationship to any sealed draw.
      preview.querySelector('.sample-left').innerHTML=card(cloud.roster[0],0,false);
      preview.querySelector('.sample-right').innerHTML=cardback;
    }
    reviewArt.replaceChildren(...preview.cloneNode(true).childNodes);
  }
  // Patch only the fields this interaction owns. A stale tab must never write
  // its old inventory across a freshly confirmed order in another tab.
  const latest=()=>state(read()||{});
  function persist(patch){try{const next={...latest(),...patch};write(next);if(Array.isArray(next.inventory))inventory=next.inventory;return true}catch{return false}}
  function inform(text){q('#shop-feedback').textContent=text;clearTimeout(noteTimer);noteTimer=setTimeout(()=>q('#shop-feedback').textContent='',7000);}
  function inProgress(){return !!active||busy||(page>=0&&!finished);}
  const campaignOpen=()=>{
    if(!cloud)return !window.pawCampaign||window.pawCampaign.isOpen();
    const live=nativeSnapshot();
    return cloud.ready&&(live?live.canOrder:cloud.adapter.canOrder)===true;
  };
  function applyPhase(){
    const open=campaignOpen(), ended=cloud?cloud.ready&&!open:window.pawCampaign?.getSummary().phase==='ended';
    q('#purchase-packs').hidden=!open&&!draft?.sent;
    q('#purchase-packs button[type=submit]').disabled=placing||(!open&&!draft?.sent);
    q('#purchase-packs button[type=submit]').textContent=draft?.sent?'Resume order':'Review order';
    if(draft?.sent){qty=draft.qty;q('#pack-quantity').value=qty;q('#purchase-total').textContent=money(qty);}
    q('#checkout-cancel').disabled=placing;
    q('#checkout-edit').hidden=!!draft?.sent||placing;
    q('#quantity-less').disabled=!open||!!draft?.sent||qty<=1;
    q('#quantity-more').disabled=!open||!!draft?.sent||qty>=MAX;
    q('#pack-quantity').disabled=!open||!!draft?.sent;
    q('#place-order').disabled=(!open&&!draft?.sent)||placing;
    q('#shop-closed').hidden=open||!!cloud&&!ended;
    q('#shop-practice').hidden=!ended||inProgress()||!!cloud?.externalTitle;

    q('.shop-simulation').textContent=cloud?.externalTitle?'Orders are closed. Previously issued packs remain available.':!ended?'Orders open when the campaign begins.':
      'Demo cards earn no points and aren’t saved to your collection.'+
      (inventory.some(x=>!x.opened)?' Your sealed packs still count toward your collection.':'');
  }
  function resume(){
    window.pawRoutes.go('rip');
    (restoreFailed?retryRestore:q('.active-card')||q('#action')).focus({preventScroll:true});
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
          q('#rail-status').textContent='Switch in the shop to pause this pack and resume it later.';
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
  const pausedList=document.createElement('div');
  pausedList.id='paused-packs';
  q('#pack-tray-items').after(pausedList);
  let pausedPractice=null;
  function isPaused(item){
    return item.id!==active?.id&&item.opened&&(cloud?item.count>0&&(item.count<5||item.paused):Number.isInteger(item.pausedPage));
  }
  function pauseGuest(rows,progress){
    if(!progress)return rows;
    return rows.map(item=>item.id===progress.id?{...item,pausedPage:Math.max(item.pausedPage??-1,progress.page)}:item);
  }
  function blockedSwitch(message){
    // Route without resetting the renderer or enabling its input while a
    // reveal, restore or storage transaction is outstanding.
    window.pawRoutes.go('rip');
    q('#rail-status').textContent=message;
    q('#live').textContent=message;
    if(q('#pack-rail').hidden)q('#hint').textContent=message;
    (restoreFailed?retryRestore:q('.active-card')||q('#action')).focus({preventScroll:true});
  }
  const switchingLocked=()=>placing||restoring||restoreFailed||busy;
  function waitForCurrent(){
    blockedSwitch(restoreFailed?'Retry the current pack before switching.':
      restoring?'Restoring your current pack. Choose another pack when it finishes.':
      placing?'Your order is still being confirmed.':'Your current card is still being revealed. Choose another pack when it finishes.');
  }
  // Commit navigation before clearing the old face. Guest positions live on
  // the inventory row. Account positions already live on the server, so only
  // opaque handles are needed, including a fifth face awaiting its recap.
  function saveSwitch(id,resuming){
    if(cloud){
      const paused=inventory.filter(item=>item.id!==id&&(item.paused||item.id===active?.id)).map(item=>item.id);
      if(!saveCloud(false,{staged:id,active:resuming?id:null,paused}))return false;
      for(const item of inventory)item.paused=paused.includes(item.id);
      active=resuming?{id,page:inventory.find(x=>x.id===id).count-1}:null;
      return true;
    }
    try{
      const saved=latest();
      const rows=pauseGuest(saved.inventory,saved.active);
      const row=rows.find(x=>x.id===id);
      if(id&&(!row||(resuming?!Number.isInteger(row.pausedPage):row.opened)))return false;
      const progress=resuming?{id,page:row.pausedPage,caseIds:row.caseIds.slice()}:null;
      if(resuming)delete row.pausedPage;
      write({...saved,inventory:rows,active:progress,staged:resuming?null:id});
      inventory=rows;active=progress;
      return true;
    }catch{return false;}
  }
  function switchFromShop(id,resuming=false){
    if(switchingLocked()){waitForCurrent();return;}
    // Practice never goes into account or guest storage. Keep its place only
    // for this page, just as when navigating away from a practice reveal.
    const practiceFace=practice&&page>=0&&!finished?{ids:window.pawGetPackDraw(),page}:null;
    if(!saveSwitch(id,resuming)){
      blockedSwitch('Couldn’t save the switch. Your current pack is unchanged. Refresh and try again.');
      return;
    }
    if(practiceFace)pausedPractice=practiceFace;
    if(!resuming&&id){stageSealed(id,false);return;}
    selected=id;
    window.pawResetPack({force:true});
    q('.stage').classList.remove('shop-empty');
    window.pawRoutes.go('rip');
    if(!id){
      const saved=pausedPractice;pausedPractice=null;
      restorePracticeFace(saved);render();
    }else if(cloud)void restoreCloud(scope);
    else{window.pawSetPackDraw(active.caseIds);restoreGuestFaces();render();}
  }
  function render(){
    const paused=inventory.filter(isPaused);
    pausedList.replaceChildren();
    for(const item of paused){
      const button=document.createElement('button');
      button.type='button';button.textContent='Resume pack '+item.number;
      button.onclick=()=>switchFromShop(item.id,true);pausedList.append(button);
    }
    if(pausedPractice){
      const button=document.createElement('button');
      button.type='button';button.textContent='Resume practice';
      button.onclick=()=>switchFromShop(null);pausedList.append(button);
    }
    const unopened=inventory.filter(x=>!x.opened);
    renderRail(unopened);
    applyPhase();
    q('.pack-tray').hidden=!unopened.length&&!paused.length&&!pausedPractice&&!inProgress();
    q('#tray-progress').hidden=!inProgress();
    q('#tray-progress p').textContent=unopened.length?'Choosing a sealed pack pauses your current pack.':'Your current pack is still open.';
    q('.tray-help').hidden=!unopened.length||inProgress();
    q('#pack-tray-count').textContent=String(unopened.length);q('#rip-shop-label').textContent=unopened.length?'Choose a sealed pack ('+unopened.length+')':'Choose a pack';
    q('#pack-tray-items').innerHTML='';
    if(!unopened.length){return;}
    for(const item of unopened){
      const b=document.createElement('button');b.type='button';b.className='tray-pack'+(selected===item.id?' selected':'');b.setAttribute('aria-label','Bring pack '+item.number+' forward');b.setAttribute('aria-pressed',String(selected===item.id));b.innerHTML='<span class="mini-wrapper" aria-hidden="true">'+packArt+'</span><span class="tray-pack-label">Pack '+item.number+'</span>';
      b.onclick=()=>switchFromShop(item.id);q('#pack-tray-items').append(b);
    }
  }
  function select(id){
    if(switchingLocked()||inProgress())return;
    if(!saveSwitch(id,false)){blockedSwitch('Couldn’t save this selection. Try again.');return;}
    stageSealed(id,false);
  }
  // A confirmed order and a direct Shop selection share the same sealed
  // presentation. Only checkout replaces a spent history entry.
  function stageSealed(id,replace=true){
    const item=inventory.find(x=>x.id===id&&!x.opened);if(!item)return;
    if(cloud){
      if(active){const previous=inventory.find(x=>x.id===active.id);if(previous)previous.paused=true;}
      scope++;restoring=restoreFailed=false;retryRestore.hidden=true;cloud.faces=[];renderCheckout();
    }
    active=null;selected=id;
    window.pawResetPack({force:true});
    if(cloud){publishFaces([]);if(replace)saveCloud();}
    else if(window.pawSetPackDraw(item.caseIds.slice(),item.id)===false)return;
    q('.stage').classList.remove('shop-empty');
    q('.stage').classList.add('pack-staged');
    render();
    window.pawRefreshPack?.();
    showSealedImmediately();
    window.pawRoutes?.go('rip',{replace});
    window.scrollTo(0,0);q('#action').focus({preventScroll:true});
  }
  q('#quantity-less').onclick=()=>{qty=Math.max(1,qty-1);updateQty();};q('#quantity-more').onclick=()=>{qty=Math.min(MAX,qty+1);updateQty();};
  q('#pack-quantity').oninput=e=>{
    const value=e.target.valueAsNumber;
    if(!Number.isInteger(value)||value<1||value>MAX)return;
    qty=value;q('#purchase-total').textContent=money(qty);applyPhase();
  };
  q('#pack-quantity').onchange=e=>{qty=Math.max(1,Math.min(MAX,Math.floor(Number(e.target.value)||1)));updateQty();};
  function renderCheckout(message=''){
    q('#order-review').setAttribute('aria-busy',String(placing));
    q('#order-review').hidden=!draft;q('#checkout-empty').hidden=!!draft;
    if(draft){
      q('#checkout-qty').textContent=draft.qty+' '+(draft.qty===1?'pack':'packs');
      q('#checkout-total').textContent=money(draft.qty);
      q('#checkout-feedback').textContent=message||(placing?'Confirming your no-charge account order…':draft.sent?'Retry this request to confirm its status.':!campaignOpen()?'This campaign has ended.':'');
      q('#checkout-cancel').textContent=draft.sent?'Back to shop':'Cancel order';
      q('#place-order').textContent=placing?'Confirming…':draft.sent?'Retry same order':'Confirm demo order';
    }
    applyPhase();
  }
  q('#purchase-packs').onsubmit=e=>{
    e.preventDefault();if(placing)return;if(cloud&&draft?.sent){window.pawRoutes.go('checkout');return;}if(!campaignOpen()){applyPhase();inform('This campaign has ended.');return;}
    qty=Math.max(1,Math.min(MAX,Math.floor(Number(q('#pack-quantity').value)||1)));updateQty();
    if(cloud){
      const saved=readJSON(cloud.key,{});
      if(validDraft(saved?.draft)&&saved.draft.sent){
        draft=saved.draft;qty=draft.qty;updateQty();window.pawRoutes.go('checkout');return;
      }
      if(!crypto.randomUUID){inform('A secure browser connection is required.');return;}
      draft={ref:crypto.randomUUID(),qty,sent:false};
      if(!saveCloud(true)){draft=null;inform('Allow browser storage to review this order.');return;}
      window.pawRoutes.go('checkout');return;
    }
    draft={ref:ref(),qty};if(!persist({draft})){draft=null;inform('Your browser couldn’t save this order.');return;}window.pawRoutes?.go('checkout');
  };
  q('#checkout-cancel').onclick=()=>{if(placing)return;
    if(cloud){if(!draft?.sent){draft=null;saveCloud(true);}renderCheckout();window.pawRoutes.go('shop');return;}
    const ref=draft?.ref;draft=null;try{const saved=latest();if(saved.draft?.ref===ref)write({...saved,draft:null})}catch{}renderCheckout();window.pawRoutes?.go('shop');};
  q('#place-order').onclick=async()=>{
    if(placing||!draft)return;
    if(cloud)return placeCloudOrder();
    if(!campaignOpen()){renderCheckout('This campaign has ended. No order was placed.');return;}
    placing=true;q('#place-order').disabled=true;let note='';
    const choice={...draft},guestScope=scope;
    try{
      const commit=()=>{
        if(scope!==guestScope)return 'Account changed.';
        if(!campaignOpen())return 'This campaign has ended. No order was placed.';
        const saved=read();
        let current=saved?.inventory||inventory;
        if(saved?.receipt?.ref===choice.ref||current.some(x=>x.id?.startsWith(choice.ref+'-'))){
          const issued=current.find(item=>!item.opened&&item.id.startsWith(choice.ref+'-'));
          if(issued){
            current=pauseGuest(current,saved.active);
            write({...saved,inventory:current,active:null,staged:issued.id,draft:null});
          }
          inventory=current;active=issued?null:saved.active||null;receipt=choice;draft=null;return '';
        }
        if(saved&&saved.draft?.ref!==choice.ref)return 'This order changed in another tab. Return to the Pack Shop to review it again.';
        const latestActive=saved?saved.active:active;
        const first=current.reduce((n,x)=>Math.max(n,x.number||0),0)+1;
        const added=Array.from({length:choice.qty},(_,i)=>({id:choice.ref+'-'+(i+1),number:first+i,opened:false,caseIds:draw()}));
        current=pauseGuest(current,latestActive).concat(added);
        write(state({inventory:current,active:null,receipt:choice,draft:null,staged:added[0].id}));
        inventory=current;active=null;receipt=choice;draft=null;
        return '';
      };
      note=navigator.locks?.request?await navigator.locks.request(key,commit):commit();
      if(scope!==guestScope)return;
      render();
    }catch{note='Your browser couldn’t save the order. No packs were added.';}
    finally{if(scope===guestScope){placing=false;renderCheckout(note);}}
    if(scope!==guestScope||note)return;
    // Replace the spent review entry so Back cannot resubmit it.
    const purchased=inventory.find(x=>!x.opened&&x.id.startsWith(choice.ref+'-'));
    if(purchased)stageSealed(purchased.id);
    else window.pawRoutes.go('shop',{replace:true});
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
    setCloud,revealPosition,
    inputLocked:()=>restoring||restoreFailed||placing,
    accountSummary:()=>{
      if(!cloud)return null;
      const points=cloud.ready?(nativeSnapshot()?.points??cloud.adapter.points):null;
      return {ready:cloud.ready,points:Number.isSafeInteger(points)?points:null};
    },
    renderCheckout, renderTray:render,
    canOpen:()=>!!inventory.find(x=>x.id===selected&&!x.opened),
    consumeSelected:()=>{if(cloud)return false;let saved;try{saved=latest()}catch{return false}
      const item=saved.inventory.find(x=>x.id===selected&&!x.opened);
      if(!item||saved.active){inform(saved.active?'Finish the pack already open in your tray.':'Select a pack from your tray first.');return false;}
      // A second tab may have repaired an old allocation since it was staged.
      const displayed=window.pawGetPackDraw();
      if(!item.caseIds.every((id,i)=>id===displayed[i])&&window.pawSetPackDraw(item.caseIds.slice(),item.id)===false)return false;
      const nextInventory=saved.inventory.map(x=>x.id===item.id?{...x,opened:true}:x), nextActive={id:item.id,page:-1,caseIds:item.caseIds.slice()};
      try{write({...saved,inventory:nextInventory,active:nextActive,staged:null})}catch{inform('This pack could not be saved.');return false}
      inventory=nextInventory;active=nextActive;render();return true;},
    selectNext:()=>{if(inProgress()){inform('Finish this pack first.');return;}const next=inventory.find(x=>!x.opened);if(next){select(next.id);return;}selected=null;window.pawResetPack?.();q('.stage').classList.add('shop-empty');inform('Your tray is empty. Add more demo packs to continue.');window.pawRoutes?.go('shop');q('#pack-quantity').focus();},
    currentProgress:()=>active?(cloud?{...active}:{...active,caseIds:active.caseIds.slice()}):null,
    recordProgress:index=>{if(!cloud&&active&&Number.isInteger(index)&&index>=0&&index<5){try{const saved=latest();if(saved.active?.id!==active.id)return;active={...active,page:Math.max(saved.active.page,index)};write({...saved,active});}catch{}}},
    finishPack:()=>{if(cloud){active=null;selected=null;saveCloud();render();return;}try{const saved=latest();if(saved.active?.id===active?.id){write({...saved,active:null});inventory=saved.inventory;}}catch{}active=null;selected=null;render();},
    remaining:()=>inventory.filter(x=>!x.opened).length,
    showPractice:()=>{selected=null;if(cloud)saveCloud();else persist({staged:null});q('.stage').classList.remove('shop-empty');q('.stage').classList.add('pack-staged');},
  };
  window.addEventListener('storage',event=>{
    if(cloud){
      if(cloud.ready&&event.key===cloud.key&&!placing){
        const saved=readJSON(cloud.key,{});
        draft=validDraft(saved?.draft)?saved.draft:null;
        if(draft)qty=draft.qty;
        updateQty();renderCheckout();
      }
      return;
    }
    if(event.key!==key||placing)return;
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
  // Account publishes during RPC reconciliation too. Never reset the opener
  // on those notifications. The adapter is installed at session boundaries.
  window.addEventListener('paw:account-changed',()=>{
    const state=window.pawAccount?.snapshot?.();
    if(!state?.configured)return;
    if(!state.ready||state.signedIn){
      if(!cloud||cloud.adapter.ownerId!==state.userId)void setCloud({ownerId:state.userId,version:0});
    }else if(cloud)void setCloud(null);
    applyPhase();notifyScope();
  });
  scopeLine.hidden=true;updateQty();render();setInterval(()=>{applyPhase();if(!q('#checkout-view').hidden&&!campaignOpen())renderCheckout();},60000);
})();
