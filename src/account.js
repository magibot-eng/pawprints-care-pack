/* Pawprints account panel. A hosted integration supplies an official Amplify Gen 3
 * backend-client-js client. The downloaded prototype never needs a backend. */
(() => {
  'use strict';
  const host=document.querySelector('#paw-account');
  if(!host)return;
  const safe=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const keyPrefix='pawprints-open-request-v1:';
  const selectCampaign='id,title,starts_at,ends_at,published,first_card_points';
  const validSource=url=>typeof url==='string'&&/^https:\/\/medical\.spca\.bc\.ca\/animal\/\d{1,12}\/$/.test(url);
  const isUuid=key=>typeof key==='string'&&/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(key);
  const dateLabel=date=>new Date(date).toLocaleDateString('en-CA',{timeZone:'America/Vancouver',month:'short',day:'numeric',year:'numeric'});
  const pointsFrom=rows=>Array.isArray(rows)?rows.reduce((n,row)=>n+(Number.isInteger(row.points)?row.points:0),0):0;
  let client=null, session=null, campaign=null, profile=null, collection=[], standings=[], ownPoints=0, lastOpening=null, revealIndex=-1;
  let ready=false, busy=false, email='', mode='email', note='', tone='', generation=0, loadError=false;
  const q=s=>host.querySelector(s);
  const inWindow=()=>campaign&&Date.parse(campaign.starts_at)<=Date.now()&&Date.parse(campaign.ends_at)>Date.now();
  function currentUser(){return session?.user?.id||null;}
  function read(result){
    if(!result||result.error)throw result?.error||{code:'UNKNOWN_RESPONSE'};
    return result.data;
  }
  function say(text,type=''){note=text;tone=type;}
  function clearUser(){session=null;profile=null;collection=[];ownPoints=0;lastOpening=null;revealIndex=-1;email='';mode='email';}
  function msg(error, fallback){
    const code=String(error?.code||'').toUpperCase();
    if(error?.status===401||code==='INVALID_CREDENTIAL')return 'Your session ended. Sign in again to use your account.';
    if(['INVALID_OTP','OTP_EXPIRED','TOO_MANY_ATTEMPTS'].includes(code))return 'That code is incorrect or expired. Request a new code.';
    if(code==='INVALID_EMAIL'||code==='VALIDATION_ERROR')return 'Check the email address and try again.';
    if(error?.status===429||code==='OVER_REQUEST_RATE_LIMIT')return 'Too many attempts. Wait a moment before trying again.';
    if(/campaign is not open/i.test(String(error?.message||'')))return 'This account campaign is closed. Your existing collection is still yours.';
    return fallback;
  }
  function focus(id){q('#'+id)?.focus({preventScroll:true});}
  function linkCard(row){
    const card=row.campaign_cards||row;
    const href=validSource(card.source_url)?card.source_url:'https://medical.spca.bc.ca/';
    return `<li><span class="paw-account-finish">${safe(card.finish||'Standard')}</span><a href="${safe(href)}" target="_blank" rel="noopener noreferrer">${safe(card.pet_name||'Animal story')} <span aria-hidden="true">↗</span></a></li>`;
  }
  function render(){
    const intro='<div class="paw-account-label"><p class="eyebrow">YOUR PAWPRINTS ACCOUNT</p><h2>Field notes, kept.</h2></div>';
    const feedback=`<p class="paw-account-feedback" data-tone="${safe(tone)}" role="status">${safe(note)}</p>`;
    const live=client&&ready;
    const heading=`<div class="paw-account-header">${intro}<span class="paw-account-state">${!client?'BROWSER DEMO':!ready?'CONNECTING':currentUser()?'SIGNED IN':'SIGN IN ANYTIME'}</span></div>`;
    if(!client){
      host.innerHTML=heading+'<p>Online accounts aren’t connected in this build. You can still open demo packs, save a collection in this browser, and share individual stories. No sign-in or payment needed.</p>'+feedback;
      return;
    }
    if(!ready){host.innerHTML=heading+'<p>Checking your account session. The demo works while this loads.</p>'+feedback;return;}
    if(!currentUser()){
      const account=mode==='otp'
        ? `<form id="paw-verify" class="paw-account-form"><label for="paw-otp">Email code</label><input id="paw-otp" name="otp" required type="text" inputmode="numeric" maxlength="10" pattern="[0-9]{4,10}" autocomplete="one-time-code"><button type="submit" class="primary" ${busy?'disabled':''}>Verify code</button><button type="button" id="paw-change-email" ${busy?'disabled':''}>Use another email</button><button type="button" id="paw-resend" ${busy?'disabled':''}>New code</button></form>`
        : `<form id="paw-send" class="paw-account-form"><label for="paw-email">Email address</label><input id="paw-email" name="email" type="email" maxlength="254" required autocomplete="email" value="${safe(email)}"><button type="submit" class="primary" ${busy?'disabled':''}>Email me a sign-in code</button></form>`;
      host.innerHTML=heading+'<p>Sign in to keep a collection across devices. The demo above stays free without an account.</p>'+account+feedback;
      if(mode==='otp'){
        q('#paw-verify').onsubmit=e=>{e.preventDefault();const otp=q('#paw-otp').value.trim();run(async()=>{read(await client.auth.signIn.emailOtp({email,otp}));await loadSession();email='';mode='email';say('Signed in. Your account collection is separate from the local demo.');},'Could not confirm the code. Try again.');};
        q('#paw-change-email').onclick=()=>{email='';mode='email';say('');render();focus('paw-email');};
        q('#paw-resend').onclick=sendCode;
      }else q('#paw-send').onsubmit=e=>{e.preventDefault();email=q('#paw-email').value.trim();sendCode();};
      return;
    }
    const active=live&&inWindow();
    const sealedRetained=currentUser()&&campaign&&pendingKey(false);
    const hasThisPack=Boolean(campaign&&collection.some(entry=>entry.campaign_id===campaign.id));
    const hasReveal=lastOpening&&revealIndex>=0;
    const card=hasReveal?lastOpening.cards[revealIndex]:null;
    const openLabel=hasThisPack?'See my campaign pack':sealedRetained?'Resume account pack':'Open free account pack';
    const packAction=(!hasReveal&&campaign&&(active||sealedRetained))?`<button class="primary" id="paw-open-cloud" ${busy||loadError?'disabled':''}>${openLabel}</button>`:'';
    const cardReveal=hasReveal?`<article class="paw-account-reveal"><p class="eyebrow">CARD ${revealIndex+1} / ${lastOpening.cards.length}</p><ul>${linkCard(card)}</ul><button type="button" id="paw-cloud-next" class="primary">${revealIndex<lastOpening.cards.length-1?'Reveal next story':'Finish and see collection'}</button></article>`:'';
    const campaignText=campaign? `${safe(campaign.title)} · ${active?'Closes':'Closed'} ${safe(dateLabel(campaign.ends_at))} Pacific time`:'No published account campaign yet.';
    const board=standings.length?`<ol class="paw-account-standings">${standings.map((row,i)=>`<li><span class="paw-rank">${i+1}</span><span>${safe(row.pseudonym)}</span><strong>${safe(row.score)} pts</strong></li>`).join('')}</ol>`:'<p>No opted-in scores to show yet.</p>';
    const binder=collection.length?`<ul class="paw-account-cards">${collection.map(linkCard).join('')}</ul>`:'<p>No account cards yet. Your demo cards remain in this browser and don’t count toward verified scores.</p>';
    const checked=profile?.leaderboard_opt_in===true;
    host.innerHTML=heading+`<div class="paw-account-actions"><button type="button" id="paw-signout" ${busy?'disabled':''}>Sign out</button><button type="button" id="paw-refresh" ${busy?'disabled':''}>Refresh account</button></div>`+feedback+
      (loadError?'<p>Account data could not load. Refresh to try again, or continue with the browser demo above.</p>':`
      <div class="paw-account-columns">
        <section class="paw-account-panel"><p class="eyebrow">MY PROFILE</p><h3>${safe(profile?.display_name||'Animal friend')}</h3>
          <form id="paw-profile" class="paw-account-form"><label for="paw-name">Display name</label><input id="paw-name" name="name" maxlength="32" required value="${safe(profile?.display_name||'Animal friend')}" autocomplete="nickname"><button type="submit" ${busy?'disabled':''}>Save display name</button></form>
          <form id="paw-consent"><label class="paw-account-checkbox"><input type="checkbox" name="consent" ${checked?'checked':''} ${busy?'disabled':''}> List my display name and verified score on the public leaderboard.</label><small>Your account email never appears there. Leave unchecked to stay off the leaderboard.</small><button type="submit" ${busy?'disabled':''}>Save visibility</button></form>
        </section>
        <section class="paw-account-panel"><p class="eyebrow">CAMPAIGN</p><h3>${ownPoints} verified points</h3><p>${campaignText}</p><p>One saved pack per account per campaign. No payment or donations are processed here.</p>${packAction}${cardReveal}</section>
        <section class="paw-account-panel"><p class="eyebrow">ACCOUNT COLLECTION</p><h3>Your saved cards</h3>${binder}</section>
        <section class="paw-account-panel"><p class="eyebrow">LEADERBOARD</p><h3>Campaign standings</h3>${board}</section>
      </div>`);
    q('#paw-signout').onclick=()=>run(async()=>{const response=await client.auth.signOut();clearUser();say(response?.error?'Signed out on this device. Server confirmation was unavailable.':'Signed out. Your browser demo is unchanged.');},'Could not sign out. Try again.');
    q('#paw-refresh').onclick=()=>run(async()=>{await loadSession();say(currentUser()?'Account refreshed.':'Your session ended. Sign in again.');},'Account is temporarily unavailable.');
    if(loadError)return;
    q('#paw-profile').onsubmit=e=>{e.preventDefault();const name=q('#paw-name').value.trim().replace(/\s+/g,' ');if(!name||name.includes('@')){say('Choose a display name, not an email address.','error');render();focus('paw-name');return;}run(async()=>{const id=currentUser();read(profile?await client.from('profiles').update({display_name:name.slice(0,32)}).eq('id',id):await client.from('profiles').insert({display_name:name.slice(0,32)}));await loadData();say('Display name saved.');},'Display name was not saved. Try again.');};
    q('#paw-consent').onsubmit=e=>{e.preventDefault();const consent=e.currentTarget.elements.consent.checked;run(async()=>{await ensureProfile();read(await client.rpc('set_leaderboard_consent',{p_opt_in:consent}));await loadData();say(consent?'Leaderboard sharing is on.':'Leaderboard sharing is off.');},'Visibility was not saved. Try again.');};
    if(q('#paw-open-cloud'))q('#paw-open-cloud').onclick=openCloud;
    if(q('#paw-cloud-next'))q('#paw-cloud-next').onclick=()=>{if(revealIndex===lastOpening.cards.length-1){revealIndex=-1;say('Pack finished. Your cards are in your account collection.');render();focus('paw-open-cloud');}else{revealIndex++;render();focus('paw-cloud-next');}};
  }
  async function run(fn, fallback){
    if(busy||!client)return;
    const version=generation;
    busy=true;say('');render();
    try{await fn();}
    catch(e){if(e?.status===401||String(e?.code).toLowerCase()==='invalid_credential')clearUser();say(msg(e,fallback),'error');}
    finally{if(version===generation){busy=false;render();if(mode==='otp'&&note&&!currentUser())focus('paw-otp');}}
  }
  function sendCode(){
    if(!email)return;
    run(async()=>{read(await client.auth.emailOtp.sendVerificationOtp({email}));mode='otp';say('If this address can receive a sign-in code, it will arrive shortly.');},'Could not send a code right now. Try again.');
  }
  async function loadSession(){
    const result=read(await client.auth.getSession());
    const next=result?.session||null;
    if(currentUser()!==next?.user?.id)clearUser();
    session=next;
    if(currentUser())await loadData();
    else loadError=false;
  }
  async function loadData(){
    const id=currentUser();if(!id)return;
    loadError=false;
    try{
      const now=new Date().toISOString();
      const current=read(await client.from('campaigns').select(selectCampaign).eq('published',true).lte('starts_at',now).gt('ends_at',now).order('starts_at',{ascending:false}).limit(1));
      const recent=Array.isArray(current)&&current.length?current:read(await client.from('campaigns').select(selectCampaign).eq('published',true).lte('starts_at',now).order('ends_at',{ascending:false}).limit(1));
      const nextCampaign=recent?.[0]||null;
      const jobs=[
        client.from('profiles').select('display_name,leaderboard_opt_in').eq('id',id).maybeSingle(),
        client.from('collection_cards').select('campaign_id,card_id,first_acquired_at').order('first_acquired_at',{ascending:false}).limit(100),
        nextCampaign?client.from('campaign_standings').select('pseudonym,score,public_entry_id').eq('campaign_id',nextCampaign.id).order('score',{ascending:false}).order('public_entry_id',{ascending:true}).limit(25):Promise.resolve({data:[]}),
        nextCampaign?client.from('point_events').select('points').eq('campaign_id',nextCampaign.id).limit(100):Promise.resolve({data:[]}),
      ];
      const [p,c,s,points]=await Promise.all(jobs);if(currentUser()!==id)return;
      const owned=read(c)||[];
      const metadata=owned.length?read(await client.from('campaign_cards').select('campaign_id,card_id,pet_name,source_url,finish').in('card_id',owned.map(row=>row.card_id)).limit(100)):[];
      if(currentUser()!==id)return;
      const byId=new Map((metadata||[]).map(card=>[card.campaign_id+':'+card.card_id,card]));
      profile=read(p);collection=owned.map(row=>({...row,campaign_cards:byId.get(row.campaign_id+':'+row.card_id)}));standings=read(s)||[];ownPoints=pointsFrom(read(points));campaign=nextCampaign;
    }catch(e){loadError=true;throw e;}
  }
  async function ensureProfile(){
    if(!profile){const id=currentUser();if(!id)throw {status:401};const result=await client.from('profiles').insert({display_name:'Animal friend'});
      if(result?.error?.code==='23505')profile=read(await client.from('profiles').select('display_name,leaderboard_opt_in').eq('id',id).maybeSingle());
      else {read(result);profile={display_name:'Animal friend',leaderboard_opt_in:false};}}
  }
  const volatileKeys=new Map();
  function pendingKey(create){
    const user=currentUser();if(!user||!campaign?.id)return null;
    const vault=keyPrefix+user+':'+campaign.id;
    let prior;try{prior=localStorage.getItem(vault);}catch{}
    if(isUuid(prior))return prior;
    if(volatileKeys.has(vault))return volatileKeys.get(vault);
    if(!create)return null;
    const id=globalThis.crypto?.randomUUID?.();if(!id)throw {code:'SECURE_CONTEXT_REQUIRED'};
    volatileKeys.set(vault,id);try{localStorage.setItem(vault,id);}catch{}
    return id;
  }
  function validatedOpening(raw,campaignId){
    if(!raw||!isUuid(raw.opening_id)||raw.campaign_id!==campaignId||!Array.isArray(raw.cards)||raw.cards.length!==5)return null;
    const cards=raw.cards.slice().sort((a,b)=>a.position-b.position);
    if(cards.some((c,i)=>!isUuid(c.id)||!validSource(c.source_url)||typeof c.pet_name!=='string'||!/^(standard|foil|gold)$/.test(c.finish)||c.position!==i+1)||new Set(cards.map(c=>c.id)).size!==5)return null;
    return {...raw,cards};
  }
  function openCloud(){
    run(async()=>{
      const id=campaign?.id;if(!isUuid(id))throw {code:'NO_CAMPAIGN'};
      const request=pendingKey(inWindow());
      if(!request){say('This campaign has closed. Your cards are in the account collection.');return;}
      await ensureProfile();
      const open=validatedOpening(read(await client.rpc('open_campaign_pack',{p_campaign_id:id,p_idempotency_key:request})),id);
      if(!open)throw {code:'INVALID_PACK'};
      lastOpening=open;revealIndex=0;
      try{await loadData();say('Your five stories are saved. Uncover them one at a time.');}
      catch{loadError=false;say('Your pack is saved. Refresh the account to update your collection and points.');}
      window.dispatchEvent(new CustomEvent('paw:account-opening',{detail:{...open,cards:open.cards.map(c=>({...c}))}}));
    },'Couldn’t open this account pack. Try again to resume the same request.');
  }
  async function connect(backend){
    if(!backend?.auth?.getSession||!backend?.from||!backend?.rpc)return false;
    if(client===backend)return true;
    generation++;client=backend;ready=false;busy=false;loadError=false;clearUser();say('');render();
    const version=generation;
    try{await loadSession();}
    catch(e){if(version===generation)say(msg(e,'Online account sign-in is temporarily unavailable. The browser demo still works.'),'error');}
    finally{if(version===generation){ready=true;render();}}
    return true;
  }
  window.pawAccount={connect,getLastOpening:()=>lastOpening?{...lastOpening,cards:lastOpening.cards.map(c=>({...c}))}:null};
  if(window.__PAW_ACCOUNT_TEST__)window.pawAccount.test={validatedOpening,pointsFrom,dateLabel};
  render();
  if(window.pawprintsBackend)void connect(window.pawprintsBackend);
})();
