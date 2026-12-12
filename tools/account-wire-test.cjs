// Run with node tools/account-wire-test.cjs. Build the configured public app in a
// scratch directory and intercept every request before DNS. The browser runs
// the shipped Amplify SDK, including its cross-origin session and JWT exchange.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const {execFileSync} = require('node:child_process');
const {chromium} = require(process.env.PAW_PLAYWRIGHT || 'playwright');

const root = path.resolve(__dirname, '..');
const origin = 'https://pawprints.test';
const backend = 'https://account.test';
const keySegment=value=>Buffer.from(JSON.stringify(value)).toString('base64url');
const apiKey = [keySegment({alg:'HS256',kid:'amplifygen3-apikey-hmac-v1'}),keySegment({
  'https://amplifygen3.aws/claims/apikey_type':'publishable',aud:backend,fixture:'x'.repeat(930)
}),'b2ZmbGluZS10ZXN0'].join('.');
const uid = 'test-reader';
const email = 'reader@example.test';
const uuid = n => '00000000-0000-4000-8000-' + String(n).padStart(12,'0');
const defaultEdition = {
  id:uuid(1), title:'Field Notes', published:true, pack_api_version:2,
  source_origin:'https://medical.spca.bc.ca', first_card_points:20,
  starts_at:'2026-12-08T08:00:00Z', ends_at:'2026-12-18T08:00:00Z'
};
const requestId = uuid(2);
const now = '2026-12-09T18:00:00Z';
const user = {id:uid, email, name:'Reader', emailVerified:true, createdAt:now, updatedAt:now};
const secondUser = {...user,id:'second-reader',email:'another@example.test'};
const jarFor = id => '__Host-amplifygen3.session_token=offline-'+id;
const encode = data => Buffer.from(JSON.stringify(data)).toString('base64url');
const tokenFor = id => [encode({alg:'RS256', typ:'JWT'}), encode({
  sub:id, iss:backend, aud:backend, role:'authenticated', exp:Date.parse(defaultEdition.ends_at)/1000
}), 'dGVzdA'].join('.');

function build(dir,{campaignFile,hackathonPhotos=false}={}) {
  for (const entry of ['src','data','package.json','tools/build.mjs','tools/campaign-validate.mjs']) {
    fs.cpSync(path.join(root,entry), path.join(dir,entry), {recursive:true});
  }
  fs.symlinkSync(path.join(root,'node_modules'),path.join(dir,'node_modules'),'dir');
  const env={...process.env,AMPLIFY_BACKEND_URL:backend,AMPLIFY_BACKEND_PUBLISHABLE_KEY:apiKey};
  delete env.PAW_CAMPAIGN_FILE;
  if(campaignFile)env.PAW_CAMPAIGN_FILE=campaignFile;
  const args=['tools/build.mjs'];
  if(hackathonPhotos){
    // The link and photo-bearing output live only in the caller's scratch directory.
    fs.symlinkSync(path.join(root,'.private-photos'),path.join(dir,'hackathon-demo-assets'),'dir');
    args.push('--hackathon-photos');
  }
  execFileSync(process.execPath,args,{cwd:dir,env});
}

// Return only the requested projection. An overgenerous fixture can hide a
// missing select column, a bad filter or a read of an unrevealed outcome.
function select(rows, params) {
  for (const [field,filter] of params) {
    if (['select','order','limit','offset'].includes(field)) continue;
    const dot = filter.indexOf('.');
    const op = filter.slice(0,dot), value = filter.slice(dot+1);
    rows = rows.filter(row => {
      if (op==='eq') return String(row[field])===value;
      if (op==='in') return value.slice(1,-1).split(',').map(x=>x.replaceAll('"','')).includes(String(row[field]));
      if (op==='lte') return Date.parse(row[field])<=Date.parse(value);
      if (op==='gt') return Date.parse(row[field])>Date.parse(value);
      throw Error('Unexpected filter '+field+' '+op);
    });
  }
  if (params.get('order')==='card_id.asc') {
    rows=[...rows].sort((a,b)=>a.card_id.localeCompare(b.card_id));
  }
  const offset = Number(params.get('offset')||0);
  const columns = params.get('select');
  assert.ok(columns && !columns.includes('*'), 'Expected explicit read columns');
  return rows.slice(offset,offset+Number(params.get('limit')||1000)).map(row=>
    Object.fromEntries(columns.split(',').map(name=>{
      assert.ok(Object.hasOwn(row,name),'Unexpected projected column '+name);
      return [name,row[name]];
    })));
}

// mockGateway(dir, failures, dynamicOrder = false, duplicate = false, fixture = {})
// fixture.edition overrides campaign fields. fixture.cards supplies its public
// catalog in storage order. Set fixture.priorGuest to include an earlier native
// edition and a sealed order. PostgREST applies the requested order before paging.
// dynamicOrder accepts the shop's own request UUID. The default deck contains
// five distinct cards. duplicate uses the fixed V3 sequence A, B, A, C, A.
// fixture.quantity defaults to two. fixture.draws may specify each pack’s five indices.
// Only this Node fixture knows the future draw. The browser receives one
// position per reveal and a single collection row per distinct card.
function mockGateway(dir, failures, dynamicOrder=false, duplicate=false, fixture={}) {
  const edition={...defaultEdition,...fixture.edition};
  const cases = JSON.parse(fs.readFileSync(path.join(root,'data/care-pack-edition.json'),'utf8')).rows;
  assert.equal(cases.length,9);
  const cards = fixture.cards ?? cases.map((row,i)=>({
    campaign_id:edition.id,card_id:uuid(100+i),source_case_id:String(row.id),
    source_url:row.url,pet_name:row.name,approved_story:row.story,finish:'standard'
  }));
  // Reverse the old edition's UUIDs to prove native printed numbers stay in
  // original shell order even when external editions use lexical UUID order.
  const prior={...defaultEdition,id:uuid(72),title:'Earlier Care Pack',
    starts_at:'2026-11-08T08:00:00Z',ends_at:'2026-11-18T08:00:00Z'};
  const archived=fixture.priorGuest?cases.map((row,i)=>({
    campaign_id:prior.id,card_id:uuid(500-i),source_case_id:String(row.id),
    source_url:row.url,pet_name:row.name,approved_story:row.story,finish:'standard'
  })):[];
  const sequence=duplicate?[0,1,0,2,0]:[0,1,2,3,4];
  const emptyOwner=()=>({profile:null,order:null,packs:[],collection:[]});
  const state = {
    ...emptyOwner(),signedIn:false,legacyV2:false,timeoutPosition:null,holdReveal:null,
    orderCalls:0, revealCalls:[], catalogReads:0, signOuts:0, tokens:0, refusals:0, consents:[]
  };
  const owners=new Map([[uid,state],[secondUser.id,emptyOwner()]]);
  let sessionUser=user;

  async function handle(route) {
    const request = route.request(), url = new URL(request.url());
    const method = request.method(), headers = request.headers();
    assert.notEqual(request.resourceType(),'image','The shell must not fetch image assets');
    if (url.origin===origin) {
      assert.equal(method,'GET');
      const file = url.pathname==='/' ? 'index.html' : url.pathname.slice(1);
      if (file==='favicon.ico') return route.fulfill({status:404});
      assert.ok(['index.html','account-bootstrap.js','rip3d.js'].includes(file));
      return route.fulfill({path:path.join(dir,'dist',file)});
    }
    assert.equal(url.origin,backend);
    const cors = {
      'access-control-allow-origin':origin,
      'access-control-allow-credentials':'true',
      'access-control-allow-methods':'GET,POST,PATCH,OPTIONS',
      'access-control-allow-headers':headers['access-control-request-headers']||'*',
      'access-control-expose-headers':'X-AmplifyGen3-Set-Session,Content-Range'
    };
    const reply = (data,status=200,extra={}) => route.fulfill({
      status,headers:{...cors,...extra},contentType:'application/json',
      body:status===204?'':JSON.stringify(data)
    });
    if (method==='OPTIONS') return reply(null,204);
    assert.equal(headers.apikey,apiKey);
    const body = request.postData() ? request.postDataJSON() : null;
    const jar=jarFor(sessionUser.id);
    const signed = state.signedIn && headers['x-amplifygen3-session']===jar;
    const setJar = seconds => ({
      'X-AmplifyGen3-Set-Session':JSON.stringify([jarFor(sessionUser.id)+'; Max-Age='+seconds+'; Path=/; Secure; HttpOnly'])
    });
    switch (method+' '+url.pathname) {
      case 'POST /auth/email-otp/send-verification-otp':
        assert.ok([email,secondUser.email].includes(body.email));
        assert.deepEqual(body,{email:body.email,type:'sign-in'});
        return reply({success:true});
      case 'POST /auth/sign-in/email-otp':
        if(body.otp==='000000')return reply({code:'INVALID_OTP',message:'Invalid code'},400);
        sessionUser=body.email===secondUser.email?secondUser:user;
        assert.deepEqual(body,{email:sessionUser.email,otp:'123456'});
        state.signedIn=true;
        return reply({user:sessionUser,token:'test-session'},200,setJar(3600));
      case 'GET /auth/get-session':
        return reply(signed ? {user:sessionUser,session:{id:'session',userId:sessionUser.id,expiresAt:edition.ends_at}} : null);
      case 'GET /auth/token':
        assert.ok(signed,'JWT exchange must carry the SDK session header');
        state.tokens++;
        return reply({token:tokenFor(sessionUser.id)});
      case 'POST /auth/sign-out':
        assert.ok(signed);
        state.signedIn=false;
        state.signOuts++;
        return reply({success:true},200,setJar(0));
    }
    assert.ok(url.pathname.startsWith('/rest/'), 'Unexpected path '+url.pathname);
    const table = url.pathname.slice('/rest/'.length);
    // Capture the authenticated owner at request time. A delayed reply may
    // cross sign-out and a subsequent sign-in from a different account.
    const ownerId=sessionUser.id;
    const owner=owners.get(ownerId);
    const publicRead = method==='GET' && ['campaigns','campaign_standings','campaign_cards'].includes(table);
    if (!publicRead) {
      assert.equal(headers.authorization,'Bearer '+tokenFor(ownerId));
      if(state.revokeAtRead&&table==='rpc/reveal_pack_card_v2'){state.revokeAtRead=false;state.signedIn=false;}
      if (!state.signedIn) {
        state.refusals++;
        return reply({code:'invalid_credential',message:'JWT expired'},401);
      }
    }
    // Creator V5/V6 queries also run when a signed-in reader is not a
    // creator. Keep them behind the same session + bearer checks as orders.
    if(method==='POST' && table==='rpc/creator_workspace_get'){
      assert.deepEqual(body,{});
      return reply(null);
    }
    if(method==='POST' && ['rpc/paw_story_engage','rpc/paw_story_card'].includes(table)){
      const {p_campaign,p_card,p_kind}=body;
      assert.ok([...cards,...archived].some(c=>c.campaign_id===p_campaign&&c.card_id===p_card));
      if(table==='rpc/paw_story_engage'){
        assert.ok(['view','source'].includes(p_kind));
        assert.deepEqual(body,{p_campaign,p_card,p_kind});
        return reply(null,204);
      }
      assert.deepEqual(body,{p_campaign,p_card});
      return reply({following:false,update:null});
    }
    if (table==='profiles' && ['POST','PATCH'].includes(method)) {
      assert.deepEqual(Object.keys(body).filter(k=>k!=='id'),['display_name']);
      if ('id' in body) assert.equal(body.id,ownerId);
      if (method==='PATCH') assert.equal(url.searchParams.get('id'),'eq.'+ownerId);
      owner.profile={id:ownerId,leaderboard_opt_in:false,...owner.profile,...body};
      return reply(null,method==='POST'?201:204);
    }
    if (method==='POST' && table==='rpc/set_leaderboard_consent') {
      assert.ok(owner.profile);
      assert.deepEqual(Object.keys(body),['p_opt_in']);
      assert.equal(typeof body.p_opt_in,'boolean');
      owner.profile.leaderboard_opt_in=body.p_opt_in;
      state.consents.push(body.p_opt_in);
      return reply(body.p_opt_in);
    }
    if (method==='POST' && table==='rpc/place_demo_pack_order_v2') {
      assert.ok(owner.profile);
      const expected=dynamicOrder?(owner.order?.request_id||body.p_request_id):requestId;
      assert.match(expected,/^[0-9a-f-]{36}$/i);
      const quantity=fixture.quantity??2;
      assert.ok(Number.isInteger(quantity)&&quantity>=1&&quantity<=12);
      assert.deepEqual(body,{p_campaign_id:edition.id,p_quantity:quantity,p_request_id:expected});
      state.orderCalls++;
      if (!owner.order) {
        owner.order={id:uuid(3),owner_id:ownerId,campaign_id:edition.id,request_id:expected,
          quantity,demo_total_cents:quantity*500,created_at:now};
        owner.packs=Array.from({length:quantity},(_,i)=>({id:uuid(4+i),order_id:owner.order.id,owner_id:ownerId,
          campaign_id:edition.id,order_position:i+1,revealed_count:0}));
        // The database committed but the caller lost the reply. An explicit
        // retry with the original checkout ID must recover the same order.
        return route.abort('connectionreset');
      }
      return reply({order_id:owner.order.id,campaign_id:edition.id,quantity,
        demo_total_cents:owner.order.demo_total_cents,sealed_pack_ids:owner.packs.map(p=>p.id)});
    }
    if (method==='POST' && table==='rpc/reveal_pack_card_v2') {
      const pack=owner.packs.find(item=>item.id===body.p_pack_id);
      if(!pack)return reply({code:'42501',message:'Pack not available'},403);
      const position=body.p_position;
      assert.deepEqual(body,{p_pack_id:pack.id,p_position:position});
      assert.ok(Number.isInteger(position)&&position>=1&&position<=5&&position<=pack.revealed_count+1);
      state.revealCalls.push(position);
      const slots=fixture.draws?.[pack.order_position-1]??sequence;
      const {campaign_id,card_id,...card}=cards[slots[position-1]];
      const first=position>pack.revealed_count;
      let entry=owner.collection.find(row=>row.campaign_id===campaign_id&&row.card_id===card_id);
      const isNew=first&&!entry;
      if(isNew){
        entry={campaign_id,card_id,owner_id:ownerId,first_pack_id:pack.id,
          first_pack_position:position,first_acquired_at:now,points:20};
        owner.collection.push(entry);
      }
      pack.revealed_count=Math.max(pack.revealed_count,position);
      const earned=entry.first_pack_id===pack.id&&entry.first_pack_position===position?entry.points:0;
      const result={pack_id:pack.id,position,revealed_count:pack.revealed_count,
        new_collection_card:isNew,points_awarded_this_call:isNew?earned:0,
        card_earned_points:earned,card:{...card,id:card_id,position}};
      if(!state.legacyV2)result.demo_share_cents=100;
      // Both failure modes happen after the database has committed the slot.
      if(state.timeoutPosition===position){
        state.timeoutPosition=null;
        return route.abort('timedout');
      }
      if(state.holdReveal)await state.holdReveal();
      if(state.alterReveal)state.alterReveal(result);
      return reply(result);
    }
    assert.equal(method,'GET');
    const orders=owner.order?[owner.order]:[];
    const packs=owner.packs.slice();
    if(fixture.priorGuest&&ownerId===uid){
      orders.push({id:uuid(73),owner_id:uid,campaign_id:prior.id,request_id:uuid(74),
        quantity:1,demo_total_cents:500,created_at:'2026-11-10T12:00:00Z'});
      packs.push({id:uuid(75),owner_id:uid,campaign_id:prior.id,order_id:uuid(73),
        order_position:1,revealed_count:0});
    }
    const tables={
      campaigns:fixture.priorGuest?[edition,prior]:[edition],profiles:owner.profile?[owner.profile]:[],
      campaign_standings:owner.profile?.leaderboard_opt_in&&owner.collection.length?
        [{campaign_id:edition.id,public_entry_id:uuid(9),pseudonym:owner.profile.display_name,score:owner.collection.reduce((sum,row)=>sum+row.points,0)}]:[],
      pack_orders_v2:orders,sealed_packs_v2:packs,
      collection_cards_v2:owner.collection,campaign_cards:[...cards,...archived],
      collection_cards:[],point_events:[],pack_openings:[]
    };
    assert.ok(Object.hasOwn(tables,table),'Unexpected relation '+table);
    if(table==='profiles'&&state.failProfile)return reply({code:'TEST_UNAVAILABLE',message:'Temporary failure'},500);
    if (table==='profiles') assert.equal(url.searchParams.get('id'),'eq.'+ownerId);
    if (['collection_cards','collection_cards_v2','point_events','pack_orders_v2','sealed_packs_v2'].includes(table)) {
      assert.equal(url.searchParams.get('owner_id'),'eq.'+ownerId);
    }
    if(table==='campaigns'&&url.searchParams.has('pack_api_version')){
      assert.ok(url.searchParams.get('select')?.split(',').includes('source_origin'),
        'The account edition must identify its approved source');
    }
    if (table==='campaign_cards') {
      const params=url.searchParams;
      const scope=params.get('campaign_id');
      assert.ok(scope==='eq.'+edition.id||(fixture.priorGuest&&scope==='eq.'+prior.id),'Scope catalog reads to a published edition');
      assert.deepEqual(params.get('select')?.split(',').sort(),
        ['campaign_id','card_id','source_case_id','pet_name','approved_story','source_url','finish'].sort(),
        'Only approved public catalog fields may be requested');
      const filter=params.get('card_id');
      if(filter){
        const ids=filter.startsWith('eq.')?[filter.slice(3)]:filter.slice(4,-1).split(',').map(x=>x.replaceAll('"',''));
        assert.ok(ids.length&&ids.every(id=>owner.collection.some(row=>'eq.'+row.campaign_id===scope&&row.card_id===id)),'Read only owned historical metadata');
      }else{
        assert.equal(params.get('order'),'card_id.asc','Catalog pagination needs a stable UUID order');
        state.catalogReads++;
      }
    }
    if(state.legacyV2&&table==='collection_cards_v2'&&url.searchParams.get('select')?.includes('first_pack_position')){
      return reply({code:'42703',message:'column collection_cards_v2.first_pack_position does not exist'},400);
    }
    const rows=select(tables[table],url.searchParams);
    if (headers.accept?.includes('vnd.pgrst.object')) {
      return rows.length===1?reply(rows[0]):reply({code:'PGRST116',details:'The result contains 0 rows',message:'Expected one row'},406);
    }
    return reply(rows);
  }
  return {state,route:async route=>{
    try {await handle(route);}
    catch(error){failures.push(error);await route.abort().catch(()=>{});}
  }};
}

async function submitLogin(page,address=email) {
  await page.waitForSelector('#paw-send button[type=submit]:enabled');
  await page.fill('#paw-email',address);
  await page.click('#paw-send button:not([type=button])');
  await page.fill('#paw-otp','123456');
  await page.click('#paw-verify button:not([type=button])');
}

async function login(page,address=email) {
  await submitLogin(page,address);
  await page.waitForFunction(()=>window.pawAccount.snapshot().canOrder);
}

async function exerciseV2(page, state) {
  state.legacyV2=true;
  const snapshot = () => page.evaluate(()=>window.pawAccount.snapshot());
  await login(page);
  assert.ok(state.tokens>0);
  assert.equal((await snapshot()).edition.id,defaultEdition.id);
  assert.equal(await page.isChecked('#paw-consent input[name=consent]'),false);
  await page.fill('#paw-name','Harbour Reader');
  await page.click('#paw-profile button:not([type=button])');
  await page.waitForFunction(()=>window.pawAccount.snapshot().profile?.display_name==='Harbour Reader');
  await page.fill('#paw-name','River Reader');
  await page.click('#paw-profile button:not([type=button])');
  await page.waitForFunction(()=>window.pawAccount.snapshot().profile?.display_name==='River Reader');
  await page.check('#paw-consent input[name=consent]');
  await page.click('#paw-consent button:not([type=button])');
  await page.waitForFunction(()=>window.pawAccount.snapshot().profile?.leaderboard_opt_in);
  assert.deepEqual(state.consents,[true]);

  const order = () => page.evaluate(key=>window.pawAccount.placeOrder(2,key),requestId);
  await assert.rejects(order());
  await page.reload();
  await page.waitForFunction(()=>window.pawAccount.snapshot().canOrder);
  const result = await order();
  assert.equal(result.demo_total_cents,1000);
  assert.deepEqual(result.sealed_pack_ids,[uuid(4),uuid(5)]);
  assert.equal(state.orderCalls,2);
  assert.equal((await snapshot()).orders.length,1);
  assert.equal((await snapshot()).packs.length,2);
  assert.deepEqual(await page.evaluate(id=>window.pawAccount.readRevealed(id),uuid(4)),[]);
  await assert.rejects(page.evaluate(id=>window.pawAccount.readCard(id,1),uuid(4)));
  await assert.rejects(page.evaluate(id=>window.pawAccount.revealNext(id,2),uuid(4)));
  assert.deepEqual(state.revealCalls,[],'A read must never open a sealed pack');
  const first=await page.evaluate(id=>window.pawAccount.revealNext(id,1),uuid(4));
  assert.equal(first.points_awarded_this_call,20);
  assert.equal(first.card.id,uuid(100));
  assert.equal(first.demo_share_cents,null);
  await page.reload();
  await page.waitForFunction(()=>window.pawAccount.snapshot().collection.length===1);
  const restored=await snapshot();
  assert.equal(restored.points,20);
  assert.equal(restored.packs.find(pack=>pack.id===uuid(4)).revealed_count,1);
  assert.equal(restored.collection[0].card_id,first.card.id);
  assert.equal(restored.collection[0].first_pack_position,null);
  const past=await page.evaluate(id=>window.pawAccount.readRevealed(id),uuid(4));
  assert.equal(past.length,1);
  assert.deepEqual(past[0].card,first.card);
  assert.equal(past[0].points_awarded_this_call,0);
  assert.equal(past[0].card_earned_points,20);
  assert.equal(past[0].demo_share_cents,null);
  await assert.rejects(page.evaluate(id=>window.pawAccount.readCard(id,2),uuid(4)));
  assert.ok(state.revealCalls.every(position=>position===1));
  // The edition catalog is public. Pack and collection state may contain only
  // outcomes already disclosed by the reveal RPC.
  const {packs,collection}=await snapshot();
  assert.ok(!JSON.stringify({packs,collection}).includes(uuid(101)));
  await page.uncheck('#paw-consent input[name=consent]');
  await page.click('#paw-consent button:not([type=button])');
  await page.waitForFunction(()=>window.pawAccount.snapshot().profile?.leaderboard_opt_in===false);
  assert.deepEqual(state.consents,[true,false]);
  state.failProfile=true;
  await page.click('#paw-refresh');
  await page.locator('.paw-account-feedback[data-tone=error]').waitFor();
  assert.equal((await snapshot()).signedIn,true);
  state.failProfile=false;
  await page.click('#paw-refresh');
  await page.waitForFunction(()=>!window.pawAccount.snapshot().error&&!document.querySelector('#paw-refresh').disabled);
  assert.equal((await snapshot()).orders.length,1);
  const signedOut=page.waitForResponse(response=>response.url().endsWith('/auth/sign-out'));
  await page.click('#paw-signout');
  await signedOut;
  await page.waitForSelector('#paw-email');
  assert.equal(state.signOuts,1);
  const cleared=await snapshot();
  assert.equal(cleared.signedIn,false);
  for(const field of ['orders','packs','collection']) assert.deepEqual(cleared[field],[]);
  await page.reload();
  await page.waitForSelector('#paw-email');
  assert.equal((await snapshot()).signedIn,false);

  // Simulate the gateway refusing a cached JWT. The SDK checks the underlying
  // session, sees it was revoked and must not advance or retain an open pack.
  await login(page);
  await page.evaluate(id=>window.pawAccount.readRevealed(id),uuid(4));
  state.revokeAtRead=true;
  await assert.rejects(page.evaluate(id=>window.pawAccount.readCard(id,1),uuid(4)));
  await page.waitForSelector('#paw-email');
  assert.ok(state.refusals>0);
  assert.deepEqual((await snapshot()).packs,[]);

  // Explicit refresh must also detect revocation before any JWT refusal.
  await login(page);
  assert.equal((await snapshot()).orders.length,1);
  state.signedIn=false;
  await page.click('#paw-refresh');
  await page.waitForSelector('#paw-email');
  const expired=await snapshot();
  assert.equal(expired.signedIn,false);
  assert.equal(expired.points,0);
  for (const field of ['orders','packs','collection']) assert.deepEqual(expired[field],[]);
}

async function exerciseV3(page,state) {
  const snapshot=()=>page.evaluate(()=>window.pawAccount.snapshot());
  await login(page);
  const order=()=>page.evaluate(id=>window.pawAccount.placeOrder(2,id),requestId);
  await assert.rejects(order());
  const {sealed_pack_ids:[pack,other]}=await order();
  const reveal=position=>page.evaluate(([id,pos])=>window.pawAccount.revealNext(id,pos),[pack,position]);
  const expectedCards=[100,101,100,102,100].map(uuid);
  const expectedAwards=[20,20,0,20,0];

  // Lose the reply for a point-earning position. Retrying must recover the
  // original award without granting more points or exposing the next slot.
  state.timeoutPosition=2;
  for(let position=1;position<=5;position++){
    if(position===2){
      await assert.rejects(reveal(position));
      assert.equal(state.packs[0].revealed_count,2);
      assert.equal(state.collection.length,2);
    }
    const result=await reveal(position);
    const thisCall=position===2?0:expectedAwards[position-1];
    assert.equal(result.card.id,expectedCards[position-1]);
    assert.equal(result.position,position);
    assert.equal(result.revealed_count,position);
    assert.equal(result.demo_share_cents,100);
    assert.equal(result.new_collection_card,thisCall>0);
    assert.equal(result.points_awarded_this_call,thisCall);
    assert.equal(result.card_earned_points,expectedAwards[position-1]);
    if(position<5)await assert.rejects(page.evaluate(([id,pos])=>window.pawAccount.readCard(id,pos),[pack,position+1]));
  }
  assert.deepEqual(state.revealCalls,[1,2,2,3,4,5]);
  assert.equal(state.packs[1].revealed_count,0);

  await page.reload();
  await page.waitForFunction(()=>window.pawAccount.snapshot().canOrder);
  const restored=await snapshot();
  assert.equal(restored.points,60);
  assert.equal(restored.collection.length,3);
  assert.deepEqual(restored.collection.map(row=>[row.card_id,row.first_pack_id,row.first_pack_position,row.points]).sort(),
    [[uuid(100),pack,1,20],[uuid(101),pack,2,20],[uuid(102),pack,4,20]]);
  const replay=await page.evaluate(id=>window.pawAccount.readRevealed(id),pack);
  assert.deepEqual(replay.map(row=>row.card.id),expectedCards);
  assert.deepEqual(replay.map(row=>row.position),[1,2,3,4,5]);
  assert.deepEqual(replay.map(row=>row.card_earned_points),expectedAwards);
  assert.ok(replay.every(row=>row.demo_share_cents===100&&row.points_awarded_this_call===0&&!row.new_collection_card));
  assert.equal(replay.reduce((sum,row)=>sum+row.demo_share_cents,0),500);
  assert.equal((await snapshot()).points,60);

  // Verify the account history controls present all five slots in their issued
  // order, including the two repeat appearances with zero original points.
  await page.click('#paw-account details summary');
  await page.click('[data-replay="'+pack+'"]');
  const history=page.locator('#paw-account .account-replay li');
  await history.nth(4).waitFor();
  assert.equal(await history.count(),5);
  for(const [index,row] of replay.entries()){
    const item=history.nth(index);
    const text=(await item.innerText()).replace(/\s+/g,' ').trim();
    assert.equal(text,(index+1)+'. '+row.card.pet_name+' ↗ C$1 demo share · '+expectedAwards[index]+' pts');
  }
  if(process.env.PAW_ACCOUNT_SHOTS){
    await page.screenshot({fullPage:true,path:path.join(process.env.PAW_ACCOUNT_SHOTS,'wire-v3-history.png')});
  }

  // Keep the page alive across the identity change. The first owner commits
  // a reveal, but its HTTP reply arrives after the next owner has signed in.
  const held=Promise.withResolvers(),release=Promise.withResolvers();
  state.holdReveal=()=>{held.resolve();return release.promise;};
  const pending=page.evaluate(id=>window.pawAccount.revealNext(id,1)
    .then(()=> 'unexpected success',error=>error.code),other);
  try{
    await Promise.race([held.promise,pending.then(code=>{throw Error('Reveal ended before the delay: '+code);})]);
    await page.click('#paw-signout');
    await login(page,secondUser.email);
  }finally{
    state.holdReveal=null;
    release.resolve();
  }
  assert.equal(await pending,'SESSION_CHANGED');
  const next=await snapshot();
  assert.equal(next.userId,secondUser.id);
  assert.equal(next.points,0);
  for(const field of ['orders','packs','collection'])assert.deepEqual(next[field],[]);
  const before=state.revealCalls.length;
  await assert.rejects(page.evaluate(id=>window.pawAccount.readCard(id,1),other));
  assert.equal(state.revealCalls.length,before);
  assert.ok(!JSON.stringify(await snapshot()).includes(pack));

  // The original owner's result remains durable and earns no second award
  // when that case is seen again in another pack.
  await page.click('#paw-signout');
  await login(page);
  const owned=await page.evaluate(id=>window.pawAccount.readCard(id,1),other);
  assert.equal(owned.card.id,expectedCards[0]);
  assert.equal(owned.card_earned_points,0);
  assert.equal(owned.points_awarded_this_call,0);
  assert.equal(owned.demo_share_cents,100);
  assert.equal((await snapshot()).points,60);
}

module.exports={build,mockGateway,origin,email,now,uuid,login,submitLogin};
if(require.main===module)(async()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'paw-wire-'));
  const failures=[];
  let browser;
  try {
    build(dir);
    browser=await chromium.launch({executablePath:process.env.PAW_CHROMIUM||undefined});
    for(const exercise of [exerciseV2,exerciseV3]){
      const context=await browser.newContext({serviceWorkers:'block',reducedMotion:'reduce'});
      const gateway=mockGateway(dir,failures,false,exercise===exerciseV3);
      await context.route('**/*',gateway.route);
      const page=await context.newPage();
      page.setDefaultTimeout(10000);
      page.on('pageerror',error=>failures.push(error));
      await page.clock.setFixedTime(new Date(now));
      await page.goto(origin+'/?release=full-bleed#profile');
      await exercise(page,gateway.state);
      assert.deepEqual(failures,[]);
      await context.close();
    }
    console.log('Amplify SDK passed V2 fallback, auth expiry, V3 duplicate positions, committed retry, replay, shares, provenance and delayed account switching.');
  } catch(error) {
    console.error(...failures,error);
    process.exitCode=1;
  } finally {
    await browser?.close();
    fs.rmSync(dir,{recursive:true,force:true});
  }
})();
