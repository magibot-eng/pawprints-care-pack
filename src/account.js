// Account state is server-owned. Guest inventory, draws and scores never enter this adapter.
(() => {
  'use strict';
  const host=document.querySelector('#paw-account');
  if(!host)return;
  const q=s=>host.querySelector(s);
  const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const copy=value=>JSON.parse(JSON.stringify(value));
  // PostgreSQL accepts every UUID version, including the edition's deterministic v8 IDs.
  const uuid=x=>typeof x==='string'&&/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(x);
  const integer=(n,min,max)=>Number.isInteger(n)&&n>=min&&n<=max;
  const problem=(code,message)=>Object.assign(new Error(message),{code});
  const invalid=()=>problem('INVALID_RESPONSE','The account service returned incomplete data. Refresh your account.');
  const changed=()=>problem('SESSION_CHANGED','Your account changed. Sign in again or refresh your account.');
  const requireValue=ok=>{if(!ok)throw invalid();};
  const expired=e=>e?.status===401||['INVALID_CREDENTIAL','PGRST301','PGRST303','SESSION_EXPIRED','UNAUTHORIZED'].includes(String(e?.code||'').toUpperCase());
  function message(e){
    if(expired(e))return 'Your session ended. Sign in again to use your account.';
    if(['INVALID_OTP','OTP_EXPIRED','TOO_MANY_ATTEMPTS'].includes(e?.code))return 'That code is incorrect or expired. Request a new code.';
    if(e?.status===429||e?.code==='OVER_REQUEST_RATE_LIMIT')return 'Too many attempts. Please try again later.';
    if(/edition limit/i.test(e?.message))return 'You’ve reached the limit of 60 demo packs for this edition.';
    if(/orders are closed/i.test(e?.message))return 'Orders have closed. You can still open saved packs.';
    if(e?.local)return e.message;
    return 'Couldn’t update your account. Refresh and try again.';
  }
  const local=(code,text)=>Object.assign(problem(code,text),{local:true});
  function data(result){
    if(!result||result.error||result.status===401){
      const e=result?.error||{};
      throw Object.assign(new Error(e.message||'Request failed'),{code:e.code,status:result?.status||e.status});
    }
    return result.data;
  }
  const spca='https://medical.spca.bc.ca';
  const catalogs=new Map();
  const unsafeCatalog=()=>local('INVALID_CATALOG','This edition could not be verified. Refresh your account or choose another edition.');
  const approved=ok=>{if(!ok)throw unsafeCatalog();};
  function editorial(value,max){
    approved(typeof value==='string'&&value.trim()&&Array.from(value).length<=max&&
      !/[\p{Cf}\p{Cs}\p{Cc}]/u.test(value.replace(/[\n\r\t]/g,''))&&
      !/[<>]|https?:\/\/|\b(?:www\.|donate\s+now|tax\s+receipt|guaranteed\s+(?:funding|donation))\b|[$€£¥]\s*\d/i.test(value));
    return value;
  }
  function source(value,origin){
    // Match the offline importer's canonical, specific HTTPS story links.
    approved(typeof value==='string'&&value.length<=2048&&!/[\\\s\p{Cc}\p{Cf}\p{Cs}#]/u.test(value));
    let url,decoded;
    try{url=new URL(value);decoded=decodeURIComponent(url.pathname);}catch{throw unsafeCatalog();}
    approved(url.protocol==='https:'&&url.origin===origin&&url.href===value&&!url.username&&!url.password&&!url.port&&
      url.hostname.length<=253&&/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]$/.test(url.hostname)&&
      !/\.(?:local|localhost|internal|test|invalid|example|onion|home|lan)$/.test(url.hostname)&&
      (url.pathname!=='/'||url.search)&&!value.endsWith('?')&&!url.pathname.includes('//')&&
      !/%(?:00|2f|5c)/i.test(url.pathname)&&!/[\\\p{Cc}\p{Cf}]/u.test(decoded)&&
      !/\.(?:svg|png|jpe?g|gif|webp|avif|bmp|ico)$/i.test(decoded));
    return url;
  }
  // Match the importer's duplicate-source comparison without rewriting
  // the actual reviewed link or the bytes used for the external case ID.
  function storyKey(value){
    const url=new URL(value);
    for(const key of [...url.searchParams.keys()]){
      if(/^(utm_|fbclid$|gclid$|msclkid$|mc_)/i.test(key))url.searchParams.delete(key);
    }
    url.searchParams.sort();
    url.pathname=url.pathname.replace(/\/+$/,'')||'/';
    return url.href.replace(/%([a-f\d]{2})/ig,(encoded,hex)=>{
      const c=String.fromCharCode(parseInt(hex,16));
      return /^[a-z\d._~-]$/i.test(c)?c:encoded.toUpperCase();
    });
  }
  function cardFields(row,origin=spca){
    const {source_case_id,pet_name,approved_story,source_url,finish}=row||{};
    const url=source(source_url,origin);
    const native=origin===spca&&!url.search&&/^\/animal\/([1-9]\d{0,11})\/$/.exec(url.pathname);
    approved(typeof source_case_id==='string'&&(native?source_case_id===native[1]:/^[a-f0-9]{14}$/.test(source_case_id)));
    editorial(pet_name,120);
    if(approved_story!=null||!native)editorial(approved_story,900);
    approved(['standard','foil','gold'].includes(finish));
    return {source_case_id,pet_name,approved_story:approved_story??null,source_url,finish};
  }
  async function approvedCard(row,edition){
    approved(row.campaign_id===edition.id&&uuid(row.card_id));
    const fields=cardFields(row,edition.source_origin);
    if(fields.source_case_id.length===14){
      const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(fields.source_url));
      const key=Array.from(new Uint8Array(bytes,0,7),b=>b.toString(16).padStart(2,'0')).join('');
      approved(fields.source_case_id===key);
    }
    return {id:row.card_id,...fields};
  }
  function sameCard(actual,expected){
    return !!expected&&['id','source_case_id','source_url','pet_name','approved_story','finish'].every(k=>actual[k]===expected[k]);
  }
  async function catalogFor(token,edition,recheck=false){
    check(token);
    approved(edition?.pack_api_version===2&&edition.published===true);
    editorial(edition.title,120);
    const prior=catalogs.get(edition.id);
    if(prior&&!recheck)return prior;
    // Public edition membership is independent of a pack's private draw order.
    // No position, asset, draft or owner field is requested here.
    const rows=await pages(token,()=>client.from('campaign_cards').select(cardColumns)
      .eq('campaign_id',edition.id).order('card_id',{ascending:true}));
    approved(rows.length>=5&&rows.length<=200);
    const cards=await Promise.all(rows.map(row=>approvedCard(row,edition)));
    check(token);
    for(const key of ['id','source_case_id'])approved(new Set(cards.map(c=>c[key])).size===cards.length);
    approved(new Set(cards.map(c=>storyKey(c.source_url))).size===cards.length);
    // Preserve the original edition's printed numbering. Other frozen editions
    // use UUID order, independent of transport order, reveal order or locale.
    const embedded=document.querySelector('#story-data')?.textContent;
    const guest=embedded?JSON.parse(embedded).rows:[];
    const original=new Map(guest.map((row,i)=>[row.url,i]));
    const native=edition.source_origin===spca&&cards.length===guest.length&&cards.every(c=>original.has(c.source_url));
    cards.sort((a,b)=>native?original.get(a.source_url)-original.get(b.source_url):a.id<b.id?-1:1);
    cards.forEach((card,i)=>{card.serial=i+1;});
    if(prior)approved(prior.length===cards.length&&cards.every((card,i)=>sameCard(card,prior[i])));
    catalogs.set(edition.id,cards);
    return cards;
  }
  function validateOrder(raw,campaignId,quantity){
    const ids=raw?.sealed_pack_ids;
    requireValue(uuid(raw?.order_id)&&raw.campaign_id===campaignId&&raw.quantity===quantity&&
      raw.demo_total_cents===quantity*500&&Array.isArray(ids)&&ids.length===quantity&&ids.every(uuid)&&new Set(ids).size===quantity);
    return {order_id:raw.order_id,campaign_id:campaignId,quantity,demo_total_cents:quantity*500,sealed_pack_ids:ids.slice()};
  }
  function validateReveal(raw,packId,position,positionShares=false,origin=spca){
    requireValue(raw?.pack_id===packId&&raw.position===position&&integer(raw.revealed_count,position,5)&&
      typeof raw.new_collection_card==='boolean'&&integer(raw.points_awarded_this_call,0,100)&&integer(raw.card_earned_points,0,100)&&
      uuid(raw.card?.id)&&raw.card.position===position);
    // A replay can report an earlier grant, but can never award it again.
    requireValue(raw.points_awarded_this_call===(raw.new_collection_card?raw.card_earned_points:0));
    requireValue(raw.demo_share_cents===100||(!positionShares&&raw.demo_share_cents===undefined));
    return {pack_id:packId,position,revealed_count:raw.revealed_count,new_collection_card:raw.new_collection_card,
      demo_share_cents:raw.demo_share_cents??null,
      points_awarded_this_call:raw.points_awarded_this_call,card_earned_points:raw.card_earned_points,
      card:{id:raw.card.id,position,...cardFields(raw.card,origin)}};
  }

  const confirmedSlots=new Map();
  const empty=()=>({catalog:[],positionShares:false,edition:null,editions:[],profile:null,packs:[],orders:[],collection:[],points:0,standings:[],legacy:[],legacyPoints:0});
  let client=null,unsubscribe=null,userId=null,epoch=0,ready=false,state=empty(),error='',notice='',busy=false;
  let email='',enterCode=false,tail=Promise.resolve(),authIntent=false;
  const open=edition=>!!edition&&Date.parse(edition.starts_at)<=Date.now()&&Date.now()<Date.parse(edition.ends_at);
  function snapshot(){
    return copy({...state,configured:!!client,ready:!client||ready,signedIn:!!userId,userId,error,
      canOrder:!!userId&&ready&&open(state.edition)});
  }
  function refreshBoard(){
    if(window.pawprintsBackend===client)window.dispatchEvent(new CustomEvent('paw:backend-ready'));
  }
  function publish(){
    render();
    if(typeof window.dispatchEvent==='function')window.dispatchEvent(new CustomEvent('paw:account-changed'));
  }
  // Every async continuation is bound to the client and identity that started it.
  // Invalidating the epoch also detaches a slow old request from the new account's queue.
  function identity(id){
    epoch++;catalogs.clear();confirmedSlots.clear();userId=id;state=empty();error='';notice='';email='';enterCode=false;busy=false;
    tail=Promise.resolve();
    if(attached){attached=false;Promise.resolve(window.pawShop?.setCloud?.(null)).catch(()=>{});}
  }
  function check(token){if(token!==epoch)throw changed();}
  async function request(token,query){
    check(token);
    const result=await query;
    check(token);
    return data(result);
  }
  async function sessionId(token){
    check(token);
    const result=await request(token,client.auth.getSession());
    const id=result?.session?.user?.id;
    return typeof id==='string'&&id?id:null;
  }
  async function authoritativeId(token,id){
    if(!id||!client.auth.$fetch)return id;
    const session=await client.auth.$fetch('/get-session');
    check(token);
    if(session?.user?.id!==id)throw {status:401};
    return id;
  }
  async function verify(token){
    check(token);
    const id=await sessionId(token);
    if(!id||id!==userId){identity(null);ready=true;error=message({status:401});publish();throw changed();}
  }
  function failure(token,e){
    if(token!==epoch)return changed();
    if(expired(e))identity(null);
    error=message(e);ready=true;publish();
    return problem(e?.code||'ACCOUNT_ERROR',error);
  }
  function authenticated(fn){
    if(!client||!userId)return Promise.reject(changed());
    const token=epoch;
    const job=tail.then(async()=>{
      try{
        await verify(token);
        await authoritativeId(token,userId);
        check(token);
        const value=await fn(token);
        await verify(token);
        error='';publish();return copy(value);
      }catch(e){throw failure(token,e);}
    });
    tail=job.catch(()=>{});
    return job;
  }

  // Stable pagination avoids silently dropping older editions or completed packs.
  async function pages(token,make){
    const rows=[];
    for(;;){
      const query=make();
      const ranged=typeof query.range==='function';
      const batch=await request(token,ranged?query.range(rows.length,rows.length+99):query.limit(100));
      requireValue(Array.isArray(batch));
      rows.push(...batch);
      if(!ranged||batch.length<100)return rows;
    }
  }
  const cardColumns='campaign_id,card_id,source_case_id,pet_name,approved_story,source_url,finish';
  async function withCards(token,owned,legacy=false,editions=[],selected=null,roster=[]){
    // Other editions contribute only already-owned history, never binder slots.
    const byEdition=new Map(), metadata=new Map();
    for(const row of owned){
      requireValue(uuid(row.campaign_id)&&uuid(row.card_id));
      if(!byEdition.has(row.campaign_id))byEdition.set(row.campaign_id,[]);
      byEdition.get(row.campaign_id).push(row.card_id);
    }
    for(const [edition,ids] of byEdition){
      if(!legacy&&edition===selected?.id){
        for(const card of roster)metadata.set(edition+':'+card.id,card);
        continue;
      }
      const published=editions.find(row=>row.id===edition);
      for(let i=0;i<ids.length;i+=40){
        const subset=ids.slice(i,i+40);
        const rows=await request(token,client.from('campaign_cards').select(cardColumns).eq('campaign_id',edition).in('card_id',subset));
        for(const row of rows){
          requireValue(row.campaign_id===edition&&subset.includes(row.card_id));
          // Historical editions can use other source formats. Retain their
          // labels without turning an unapproved address into a link.
          if(!legacy){
            // An unavailable historical link must not disable a different edition.
            try{metadata.set(edition+':'+row.card_id,await approvedCard(row,published));}
            catch{metadata.set(edition+':'+row.card_id,{id:row.card_id,pet_name:'Earlier card'});}
            continue;
          }
          const fields={
            pet_name:row.pet_name||'Earlier card',finish:row.finish,
            source_case_id:row.source_case_id,
            source_url:/^https:\/\/medical\.spca\.bc\.ca\/animal\/\d{1,12}\/$/.test(row.source_url)?row.source_url:null
          };
          metadata.set(edition+':'+row.card_id,{id:row.card_id,...fields});
        }
      }
    }
    return owned.map(row=>{
      const card=metadata.get(row.campaign_id+':'+row.card_id)||(legacy||row.campaign_id!==selected?.id?{id:row.card_id,pet_name:'Earlier card'}:null);
      requireValue(card);
      return {...row,source_case_id:card.source_case_id,card};
    });
  }
  const editionKey=()=> 'pawprints-account-edition:'+encodeURIComponent(userId);
  function preferredEdition(){
    try{return sessionStorage.getItem(editionKey());}catch{return null;}
  }
  async function ownedCards(token,own){
    // Both migrations use pack_api_version=2 and the same RPC names. Only
    // the old table lacks first_pack_position. Never infer it from card ID.
    const read=columns=>pages(token,()=>own('collection_cards_v2',columns)
      .order('first_acquired_at',{ascending:false}).order('campaign_id').order('card_id'));
    const columns='campaign_id,card_id,first_pack_id,first_acquired_at,points';
    let rows,positionShares=true;
    try{rows=await read(columns+',first_pack_position');}
    catch(e){
      if(!['42703','PGRST204'].includes(e.code))throw e;
      positionShares=false;
      rows=await read(columns);
    }
    const unique=new Map();
    for(const row of rows){
      requireValue(uuid(row.first_pack_id)&&integer(row.points,0,100));
      if(positionShares)requireValue(integer(row.first_pack_position,1,5));
      const key=row.campaign_id+':'+row.card_id;
      const prior=unique.get(key);
      if(prior){
        requireValue(prior.first_pack_id===row.first_pack_id&&prior.first_pack_position===(row.first_pack_position??null)&&prior.points===row.points);
      }else unique.set(key,{...row,first_pack_position:row.first_pack_position??null});
    }
    return {positionShares,owned:[...unique.values()]};
  }
  async function load(token,preferred=state.edition?.id||preferredEdition(),recheck=false){
    check(token);
    const id=userId,now=new Date().toISOString();
    const own=(table,columns)=>client.from(table).select(columns).eq('owner_id',id);
    const profileRequest=()=>client.from('profiles').select('display_name,leaderboard_opt_in').eq('id',id).maybeSingle();
    let edition=null,editions=[],v2=true;
    try{
      editions=await pages(token,()=>client.from('campaigns').select('id,title,starts_at,ends_at,first_card_points,pack_api_version,source_origin,published')
        .eq('published',true).eq('pack_api_version',2).lte('starts_at',now).order('starts_at',{ascending:false}).order('id'));
      for(const item of editions)requireValue(uuid(item.id)&&item.pack_api_version===2&&Date.parse(item.ends_at)>Date.parse(item.starts_at));
      edition=editions.find(item=>item.id===preferred)||editions[0]||null;
    }catch(e){
      // An unmigrated V1 server may still serve its historical collection.
      if(!['42703','PGRST204'].includes(e.code))throw e;
      v2=false;
    }
    const [profile,legacy,legacyEvents,orders,packs,{owned,positionShares},standings]=await Promise.all([
      request(token,profileRequest()),
      pages(token,()=>own('collection_cards','campaign_id,card_id,first_acquired_at').order('campaign_id').order('card_id')),
      pages(token,()=>own('point_events','id,points').order('id')),
      v2?pages(token,()=>own('pack_orders_v2','id,campaign_id,request_id,quantity,demo_total_cents,created_at').order('created_at',{ascending:false}).order('id')):[],
      v2?pages(token,()=>own('sealed_packs_v2','id,order_id,campaign_id,order_position,revealed_count').order('order_id').order('order_position')):[],
      v2?ownedCards(token,own):{owned:[],positionShares:false},
      edition?request(token,client.from('campaign_standings').select('pseudonym,score').eq('campaign_id',edition.id).order('score',{ascending:false}).order('public_entry_id').limit(25)):[]
    ]);
    for(const row of orders)requireValue(uuid(row.id)&&uuid(row.campaign_id)&&uuid(row.request_id)&&integer(row.quantity,1,12)&&row.demo_total_cents===500*row.quantity);
    for(const row of packs)requireValue(uuid(row.id)&&uuid(row.order_id)&&uuid(row.campaign_id)&&integer(row.order_position,1,12)&&integer(row.revealed_count,0,5));
    let catalog=[];
    try{if(edition)catalog=await catalogFor(token,edition,recheck);}
    catch(e){
      check(token);
      if(e.code==='INVALID_CATALOG'&&state.edition?.id===edition.id){
        // Rechecking a previously loaded, now inconsistent publication must
        // close its checkout and discard the detached shop callbacks.
        state=empty();
        await syncShop();
      }
      throw e;
    }
    const [cards,earlier]=await Promise.all([withCards(token,owned,false,editions,edition,catalog),withCards(token,legacy,true)]);
    await verify(token);
    state={catalog,positionShares,edition,editions,profile,orders,packs,collection:cards,legacy:earlier,standings,
      points:owned.reduce((n,row)=>n+(row.campaign_id===edition?.id?row.points:0),0),
      legacyPoints:legacyEvents.reduce((n,row)=>n+row.points,0)};
    ready=true;error='';
  }

  async function ensureProfile(token,name=window.pawCampaignConfig?.portable?'Reader':'Animal friend'){
    if(state.profile)return;
    try{
      await request(token,client.from('profiles').insert({id:userId,display_name:name}));
      state.profile={display_name:name,leaderboard_opt_in:false};
    }catch(e){
      if(e.code!=='23505')throw e;
      check(token);
      state.profile=await request(token,client.from('profiles').select('display_name,leaderboard_opt_in').eq('id',userId).maybeSingle());
      requireValue(state.profile);
    }
  }
  function saveProfile(value){
    const name=String(value??'').trim().replace(/\s+/g,' ');
    return authenticated(async token=>{
      if(!name||name.length>32||name.includes('@'))throw local('INVALID_NAME','Use a display name of up to 32 characters without an email address.');
      await ensureProfile(token,name);
      check(token);
      if(state.profile.display_name!==name)await request(token,client.from('profiles').update({display_name:name}).eq('id',userId));
      await load(token);
      refreshBoard();
      return state.profile;
    });
  }
  function setConsent(value){
    return authenticated(async token=>{
      if(typeof value!=='boolean')throw local('INVALID_CONSENT','Choose whether to share your score.');
      await ensureProfile(token);
      await verify(token);
      requireValue(await request(token,client.rpc('set_leaderboard_consent',{p_opt_in:value}))===value);
      await load(token);
      refreshBoard();
      return value;
    });
  }
  // A committed response is authoritative even if the following history read
  // fails. Never turn that failure into a second order or advance another card.
  async function reconcile(token){
    try{await load(token);}
    catch(e){
      check(token);
      if(expired(e))throw e;
      notice='Saved. Refresh your account to update history and points.';
    }
  }
  function placeOrder(quantity,requestId){
    return authenticated(async token=>{
      if(!integer(quantity,1,12)||!uuid(requestId))throw local('INVALID_ORDER','Choose 1–12 packs and retry the same order.');
      const prior=state.orders.find(row=>row.request_id===requestId);
      const campaignId=prior?.campaign_id||state.edition?.id;
      if(!uuid(campaignId))throw local('NO_EDITION','No account edition is available.');
      if(prior&&prior.quantity!==quantity)throw local('REQUEST_CONFLICT','This order reference already has a different quantity.');
      await ensureProfile(token);
      await verify(token);
      // SQL checks the nonce before the window. A lost response can be retried
      // with the original request ID even after the campaign closes.
      const order=validateOrder(await request(token,client.rpc('place_demo_pack_order_v2',{
        p_campaign_id:campaignId,p_quantity:quantity,p_request_id:requestId
      })),campaignId,quantity);
      if(!state.orders.some(row=>row.id===order.order_id)){
        state.orders.unshift({id:order.order_id,campaign_id:campaignId,request_id:requestId,quantity,demo_total_cents:order.demo_total_cents,created_at:null});
      }
      order.sealed_pack_ids.forEach((id,i)=>{
        if(!state.packs.some(row=>row.id===id))state.packs.push({id,order_id:order.order_id,campaign_id:campaignId,order_position:i+1,revealed_count:0});
      });
      await reconcile(token);
      return order;
    });
  }
  function ownedPack(packId){
    const pack=state.packs.find(row=>row.id===packId);
    if(!pack)throw local('UNKNOWN_PACK','This pack is unavailable. Refresh your account.');
    return pack;
  }
  async function positionResult(token,packId,position,advance){
    const pack=ownedPack(packId);
    // The SQL replay endpoint can also advance. A read must never probe a
    // future position. Server counts are monotonic and scoped to this owner.
    if(!integer(position,1,5)||position>pack.revealed_count+(advance?1:0)){
      throw local('POSITION_UNAVAILABLE','Only revealed cards and the next card are available.');
    }
    check(token);
    const edition=state.editions.find(row=>row.id===pack.campaign_id);
    const catalog=await catalogFor(token,edition);
    check(token);
    const result=validateReveal(await request(token,client.rpc('reveal_pack_card_v2',{
      p_pack_id:packId,p_position:position
    })),packId,position,state.positionShares,edition.source_origin);
    approved(sameCard(result.card,catalog.find(card=>card.id===result.card.id)));
    check(token);
    // Positions are immutable. The same case can appear in several slots,
    // each with its own share and original grant. Only the call award changes.
    const key=packId+':'+position;
    const signature=JSON.stringify([result.card.id,result.card.source_case_id,result.card_earned_points]);
    if(confirmedSlots.has(key))requireValue(confirmedSlots.get(key)===signature);
    const discovery=state.collection.find(row=>row.campaign_id===pack.campaign_id&&row.card_id===result.card.id);
    if(discovery?.first_pack_position!=null){
      const first=discovery.first_pack_id===packId&&discovery.first_pack_position===position;
      requireValue(result.card_earned_points===(first?discovery.points:0)&&!result.new_collection_card);
    }
    if(!advance||confirmedSlots.has(key))requireValue(!result.new_collection_card&&result.points_awarded_this_call===0);
    confirmedSlots.set(key,signature);
    pack.revealed_count=Math.max(pack.revealed_count,result.revealed_count);
    if(advance){await reconcile(token);if(state.profile?.leaderboard_opt_in)refreshBoard();}
    return result;
  }
  const revealNext=(id,position)=>authenticated(token=>positionResult(token,id,position,true));
  const readCard=(id,position)=>authenticated(token=>positionResult(token,id,position,false));
  const readRevealed=id=>authenticated(async token=>{
    const count=ownedPack(id).revealed_count,rows=[];
    for(let position=1;position<=count;position++)rows.push(await positionResult(token,id,position,false));
    return rows;
  });

  // Rebind only at session boundaries and explicit refresh. Resetting the shop
  // after each RPC would interrupt a tear or overwrite its current face.
  function cloud(){
    if(!userId||!ready||!state.edition)return null;
    const token=epoch,campaignId=state.edition.id;
    const guard=()=>{check(token);if(state.edition?.id!==campaignId)throw changed();};
    const current=row=>row.campaign_id===campaignId;
    return {
      ownerId:userId,campaignId,version:2,canOrder:open(state.edition),
      edition:copy(state.edition),catalog:copy(state.catalog),
      packs:copy(state.packs.filter(current)),collection:copy(state.collection.filter(current)),points:state.points,
      placeOrder:async({quantity,requestId})=>{guard();return placeOrder(quantity,requestId);},
      reveal:async({packId,position})=>{
        guard();
        if(!current(ownedPack(packId)))throw changed();
        return revealNext(packId,position);
      }
    };
  }
  let attached=false;
  async function syncShop(){
    const next=cloud();
    if(!window.pawShop?.setCloud||(!next&&!attached))return;
    attached=!!next;
    await window.pawShop.setCloud(next);
  }
  let refreshSerial=0,refreshing=0;
  async function refresh(){
    if(!client)return snapshot();
    const serial=++refreshSerial;refreshing=serial;
    let token=epoch;
    try{
      const id=await sessionId(token);
      if(serial!==refreshSerial)throw changed();
      // getSession can reuse an unexpired JWT. On explicit refresh check the
      // underlying Amplify session as well, including revocation on another device.
      await authoritativeId(token,id);
      check(token);
      if(serial!==refreshSerial)throw changed();
      const previous=userId;
      if(id!==userId){
        identity(id);token=epoch;ready=false;
        await syncShop();check(token);publish();
      }
      if(id){
        const job=tail.then(()=>load(token,preferredEdition(),true));
        tail=job.catch(()=>{});
        await job;
      }else{
        ready=true;error=previous?'Your session ended. Sign in again to use your account.':'';
      }
      check(token);
      if(serial!==refreshSerial)throw changed();
      await syncShop();check(token);publish();
      return snapshot();
    }catch(e){
      if(serial!==refreshSerial||token!==epoch)throw changed();
      throw failure(token,e);
    }finally{if(refreshing===serial)refreshing=0;}
  }
  async function selectEdition(id){
    if(!state.editions.some(row=>row.id===id))throw changed();
    const token=epoch;
    await authenticated(async current=>{await load(current,id,true);return true;});
    check(token);
    try{
      if(id===state.editions[0]?.id)sessionStorage.removeItem(editionKey());
      else sessionStorage.setItem(editionKey(),id);
    }catch{}
    await syncShop();check(token);publish();
    return snapshot();
  }
  async function signOut(){
    if(!client)return;
    const backend=client;
    identity(null);ready=true;authIntent=true;busy=true;
    const token=epoch;
    publish();
    try{
      const result=await backend.auth.signOut();
      check(token);
      if(result?.error)throw result.error;
      notice='Signed out. Your browser demo is unchanged.';
    }catch(e){
      check(token);
      error='Account details are hidden here. Sign-out was not confirmed. Refresh and try again before leaving this device.';
      throw problem('SIGN_OUT_FAILED',error);
    }finally{if(token===epoch){authIntent=false;busy=false;publish();}}
  }
  async function connect(backend){
    if(!backend?.auth?.getSession||!backend?.from||!backend?.rpc)return false;
    unsubscribe?.();unsubscribe=null;
    const campaignPanel=document.querySelector('#campaign');
    if(campaignPanel!==host&&campaignPanel?.parentElement===host.parentElement)campaignPanel?.before?.(host);
    client=backend;identity(null);ready=false;authIntent=false;publish();
    unsubscribe=backend.auth.$store?.subscribe?.(value=>{
      if(client!==backend||authIntent||value.isPending||value.isRefetching||value.error)return;
      const id=value.data?.user?.id||null;
      if(id===userId)return;
      if(refreshing&&id&&!userId)return;
      if(userId){
        identity(null);ready=true;error='Your session changed. Refresh or sign in again.';publish();
      }
      const serial=refreshSerial;
      if(id)queueMicrotask(()=>{
        if(client===backend&&!userId&&serial===refreshSerial)void refresh().catch(()=>{});
      });
    });
    try{await refresh();}catch{/* Refresh renders a retry or sign-in state. */}
    return true;
  }

  const date=value=>value?new Date(value).toLocaleDateString('en-CA',{timeZone:'America/Vancouver',month:'short',day:'numeric',year:'numeric'}):'';
  const disabled=()=>busy?' disabled':'';
  const button=(id,label,primary=false)=>'<button type="button" id="'+id+'"'+(primary?' class="primary"':'')+disabled()+'>'+label+'</button>';
  function cardList(rows){
    return '<ul class="account-list">'+rows.map(({card,position,demo_share_cents,card_earned_points})=>{
      const name=escape(card.pet_name);
      const title=card.source_url?'<a target="_blank" rel="noopener noreferrer" href="'+escape(card.source_url)+'">'+name+' ↗</a>':name;
      if(position){
        const share=demo_share_cents===100?'C$1 demo share · ':'';
        return '<li><span>'+position+'. '+title+'</span><span>'+share+card_earned_points+' pts</span></li>';
      }
      return '<li>'+title+'<small>'+escape(card.finish)+'</small></li>';
    }).join('')+'</ul>';
  }
  function history(){
    if(!state.orders.length)return '<p>No account orders yet.</p>';
    return state.orders.map(order=>{
      const packs=state.packs.filter(p=>p.order_id===order.id).sort((a,b)=>a.order_position-b.order_position);
      const title=state.editions.find(row=>row.id===order.campaign_id)?.title||'Account edition';
      return '<details><summary>'+escape(title)+' · '+escape(date(order.created_at))+' · '+order.quantity+(order.quantity===1?' pack':' packs')+'</summary>'+
        '<p>Demo total C$'+(order.demo_total_cents/100).toFixed(2)+' · No charge</p>'+
        (order.campaign_id!==state.edition?.id?'<button type="button" data-edition="'+order.campaign_id+'">Use this edition</button>':'')+
        '<ul class="account-list">'+packs.map(p=>'<li>Pack '+p.order_position+' · '+(p.revealed_count?p.revealed_count+' of 5 revealed':'Sealed')+
          (p.revealed_count?'<button type="button" data-replay="'+p.id+'">View revealed cards</button>':'')+'</li>').join('')+'</ul><div class="account-replay" role="status"></div></details>';
    }).join('');
  }
  function render(){
    host.hidden=!client;
    if(!client){host.innerHTML='';return;}
    const heading='<div class="paw-account-header"><div><p class="eyebrow">'+(window.pawCampaignConfig?.portable?'Campaign account':'Pawprints account')+'</p><h2>'+
      (userId?'Account collection':'Sign in')+'</h2></div>'+
      (userId?'<button id="paw-signout" type="button">Sign out</button>':'')+'</div>';
    const feedback='<p role="status" class="paw-account-feedback" data-tone="'+(error?'error':'')+'">'+escape(error||notice)+'</p>';
    if(!ready){host.innerHTML=heading+'<p>Checking your account…</p>';return;}
    if(!userId){
      const form=enterCode?
        '<form id="paw-verify"><label for="paw-otp">Email code</label><input id="paw-otp"'+disabled()+' required inputmode="numeric" maxlength="10" pattern="[0-9]{4,10}" autocomplete="one-time-code"><button type="submit" class="primary"'+disabled()+'>Verify code</button>'+button('paw-resend','New code')+button('paw-change-email','Use another email')+'</form>':
        '<form id="paw-send"><label for="paw-email">Email address</label><input id="paw-email" type="email"'+disabled()+' required maxlength="254" autocomplete="email" value="'+escape(email)+'"><button type="submit" class="primary"'+disabled()+'>Email me a sign-in code</button></form>';
      host.innerHTML=heading+'<p>Sign in to see your account packs and saved cards. Guest packs stay in this browser.</p>'+feedback+form+
        (error?button('paw-refresh','Refresh account'):'');
      return;
    }
    const name=escape(state.profile?.display_name||(window.pawCampaignConfig?.portable?'Reader':'Animal friend'));
    const edition=state.edition;
    const selectedCards=state.collection.filter(row=>row.campaign_id===edition?.id);
    const status=edition?(open(edition)?'Orders open':'Orders closed')+' · '+escape(edition.title):'No published account edition yet.';
    const sealed=state.packs.filter(p=>p.campaign_id===edition?.id&&p.revealed_count===0).length;
    const opening=state.packs.filter(p=>p.campaign_id===edition?.id&&p.revealed_count>0&&p.revealed_count<5).length;
    const board=state.standings.map(row=>'<li><span>'+escape(row.pseudonym)+'</span><strong>'+escape(row.score)+' pts</strong></li>').join('');
    host.innerHTML=heading+feedback+button('paw-refresh','Refresh account')+
      (error&&!edition&&!state.profile?'':'<div class="paw-account-columns">'+
      '<section><h3>Account profile</h3><form id="paw-profile"><label for="paw-name">Display name</label><input id="paw-name"'+disabled()+' maxlength="32" required autocomplete="nickname" value="'+name+'"><button type="submit"'+disabled()+'>Save display name</button></form>'+
      '<form id="paw-consent"><label class="account-check"><input name="consent" type="checkbox"'+(state.profile?.leaderboard_opt_in?' checked':'')+disabled()+'>Show my display name and verified scores in public standings.</label><small>Sharing is off by default. Your email stays private.</small><button type="submit"'+disabled()+'>Save visibility</button></form></section>'+
      '<section><h3>'+state.points+' verified points</h3><p>'+status+'</p><p>'+sealed+' sealed · '+opening+' in progress</p>'+
      (edition&&edition.id!==state.editions[0]?.id?'<button type="button" data-edition="'+state.editions[0].id+'">Return to latest edition</button>':'')+
      (board?'<h4>Campaign standings</h4><ol class="account-list">'+board+'</ol>':'')+'</section>'+
      '<section><h3>Saved cards</h3>'+(selectedCards.length?cardList(selectedCards):'<p>No cards revealed in this edition yet.</p>')+'</section>'+
      '<section><h3>Order history</h3>'+history()+'</section>'+
      (state.legacy.length||state.legacyPoints?'<section><h3>Earlier editions (V1)</h3><p>'+state.legacyPoints+' earlier points, counted separately.</p>'+cardList(state.legacy)+'</section>':'')+'</div>');
  }
  async function ui(fn){
    if(busy)return;
    const backend=client;
    busy=true;notice='';error='';render();
    try{await fn();}
    catch(e){if(client===backend&&!error&&e.code!=='SESSION_CHANGED')error=message(e);}
    finally{
      if(client===backend){
        busy=false;render();
        if(enterCode&&!userId)q('#paw-otp')?.focus({preventScroll:true});
      }
    }
  }
  async function sendCode(){
    const token=epoch;
    await request(token,client.auth.emailOtp.sendVerificationOtp({email}));
    enterCode=true;notice='If this address can receive a sign-in code, check your inbox.';
  }
  async function verifyCode(otp){
    const token=epoch;
    authIntent=true;
    try{
      await request(token,client.auth.signIn.emailOtp({email,otp}));
      await refresh();
      if(userId)notice='Signed in.';
    }finally{authIntent=false;}
  }
  if(host.addEventListener){
    host.addEventListener('submit',event=>{
      event.preventDefault();
      switch(event.target.id){
        case 'paw-send':email=q('#paw-email').value.trim();void ui(sendCode);break;
        case 'paw-verify':{const otp=q('#paw-otp').value.trim();void ui(()=>verifyCode(otp));break;}
        case 'paw-profile':{const name=q('#paw-name').value;void ui(async()=>{await saveProfile(name);notice='Display name saved.';});break;}
        case 'paw-consent':{const enabled=event.target.elements.consent.checked;void ui(async()=>{await setConsent(enabled);notice=enabled?'Leaderboard sharing is on.':'Leaderboard sharing is off.';});break;}
      }
    });
    host.addEventListener('click',async event=>{
      const target=event.target.closest('button');
      if(!target)return;
      switch(target.id){
        case 'paw-signout':await signOut().catch(()=>{});return;
        case 'paw-refresh':void ui(async()=>{await refresh();if(userId)notice='Account refreshed.';});return;
        case 'paw-resend':void ui(sendCode);return;
        case 'paw-change-email':enterCode=false;error='';notice='';render();q('#paw-email')?.focus();return;
      }
      if(target.dataset.edition){void ui(()=>selectEdition(target.dataset.edition));return;}
      if(target.dataset.replay){
        const id=target.dataset.replay,token=epoch;
        target.disabled=true;
        try{
          const rows=await readRevealed(id);
          check(token);
          const section=q('[data-replay="'+id+'"]')?.closest('details');
          if(section){section.open=true;section.querySelector('.account-replay').innerHTML='<h4>Pack '+ownedPack(id).order_position+' · Revealed cards</h4>'+cardList(rows);}
        }catch{/* The adapter has rendered the recovery action. */}
      }
    });
  }
  // Recheck a returning tab without resetting its current rip when the owner
  // is unchanged. A revoked session must not leave the previous binder visible.
  document.addEventListener?.('visibilitychange',async()=>{
    if(document.hidden||!client||!userId||authIntent||refreshing)return;
    const token=epoch;
    try{await verify(token);await authoritativeId(token,userId);}
    catch(e){if(token===epoch)failure(token,e);}
  });
  window.pawAccount={connect,snapshot,refresh,selectEdition,signOut,saveProfile,setConsent,placeOrder,revealNext,readCard,readRevealed};
  if(window.__PAW_ACCOUNT_TEST__)window.pawAccount.test={validateOrder,validateReveal};
  render();
  if(window.pawprintsBackend)void connect(window.pawprintsBackend);
})();
