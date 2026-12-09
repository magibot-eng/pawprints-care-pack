import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const host={innerHTML:'',querySelector(){return null}};
const bridges=[],events=[];
const window={__PAW_ACCOUNT_TEST__:true,pawShop:{setCloud:value=>bridges.push(value)},dispatchEvent:e=>events.push(e.type)};
vm.runInNewContext(readFileSync(new URL('../src/account.js',import.meta.url),'utf8'),{
  window,document:{querySelector:()=>host},Date,URL,crypto,TextEncoder,queueMicrotask,CustomEvent:class{constructor(type){this.type=type;}}
});
const api=window.pawAccount;
assert.equal(host.hidden,true);
assert.equal(host.innerHTML,'');
assert.equal(api.snapshot().configured,false);
assert.equal(await api.connect({}),false);
await assert.rejects(api.readRevealed('guest'));
const {validateOrder,validateReveal}=api.test;
const id=n=>'00000000-0000-8000-a000-'+String(n).padStart(12,'0');
const edition={id:id(1),published:true,source_origin:'https://medical.spca.bc.ca',pack_api_version:2,title:'Winter',starts_at:'2020-01-01',ends_at:'2099-01-01'};
const pack=id(2),orderId=id(3),requestId=id(4);
const order={order_id:orderId,campaign_id:edition.id,quantity:1,demo_total_cents:500,sealed_pack_ids:[pack]};
const card={id:id(5),source_case_id:'1613',source_url:'https://medical.spca.bc.ca/animal/1613/',pet_name:'Figaro',approved_story:'Care',finish:'gold',position:1};
const reveal={demo_share_cents:100,pack_id:pack,position:1,revealed_count:1,new_collection_card:true,points_awarded_this_call:17,card_earned_points:17,card};
assert.equal(validateOrder(order,edition.id,1).sealed_pack_ids[0],pack);
for(const bad of [{quantity:0},{order_id:'x'},{demo_total_cents:0},{sealed_pack_ids:[]}])
  assert.throws(()=>validateOrder({...order,...bad},edition.id,1));
assert.throws(()=>validateOrder({...order,quantity:2,demo_total_cents:1000,sealed_pack_ids:[pack,pack]},edition.id,2));
assert.equal(validateReveal({...reveal,future:['secret']},pack,1).future,undefined);
assert.equal(validateReveal(reveal,pack,1,true).demo_share_cents,100);
assert.throws(()=>validateReveal({...reveal,demo_share_cents:undefined},pack,1,true));
assert.equal(validateReveal({...reveal,demo_share_cents:undefined},pack,1,false).demo_share_cents,null);
for(const bad of [{demo_share_cents:200},{demo_share_cents:'100'},{new_collection_card:false},{card_earned_points:0},{pack_id:id(6)},{position:2},{revealed_count:6},{points_awarded_this_call:-1},
  {card:{...card,position:2}},{card:{...card,source_url:'https://example.org/animal/1613/'}},
  {card:{...card,source_case_id:'1606'}},{card:{...card,finish:'unknown'}}])
  assert.throws(()=>validateReveal({...reveal,...bad},pack,1));

let user='reader-a',listener,pending,legacyOnly=false,failRead=false,failAfterCommit=false;
const calls=[],session=()=>user?{user:{id:user}}:null;
const tableData={
  campaigns:[edition],profiles:[{display_name:'Cedar',leaderboard_opt_in:false}],
  pack_orders_v2:[{id:orderId,request_id:requestId,campaign_id:edition.id,quantity:1,demo_total_cents:500}],
  sealed_packs_v2:[{id:pack,order_id:orderId,campaign_id:edition.id,order_position:1,revealed_count:0}],
  collection_cards_v2:[],collection_cards:[{campaign_id:id(8),card_id:id(9)}],
  point_events:[{id:id(10),points:13}],campaign_standings:[],
  campaign_cards:[{...card,campaign_id:id(8),card_id:id(9),pet_name:'Historical & private'},
    {...card,campaign_id:edition.id,card_id:card.id}]
};
function addCatalog(edition,offset){
  for(let n=1;n<=5;n++){
    const source=String(2000+offset+n);
    tableData.campaign_cards.push({...card,campaign_id:edition.id,card_id:id(offset+n),
      source_case_id:source,source_url:'https://medical.spca.bc.ca/animal/'+source+'/'});
  }
}
addCatalog(edition,100);
const backend={
  auth:{getSession:async()=>({data:{session:session()}}),signOut:async()=>{user=null;return {error:null};},
    $store:{subscribe:fn=>{listener=fn;return ()=>{listener=null;};}}},
  from(table){
    assert.ok(Object.hasOwn(tableData,table),'Unexpected table '+table);
    if(legacyOnly)assert.ok(!table.endsWith('_v2'));
    const filters={},q={select:()=>q,eq:(k,v)=>(filters[k]=v,q),in:(k,v)=>(filters[k]=v,q),lte:()=>q,order:()=>q,
      limit:()=>q,range:(a,b)=>(filters.range=[a,b],q),maybeSingle:()=>(filters.single=true,q),
      then(ok,bad){return Promise.resolve().then(()=>{
        if(table==='campaigns'&&legacyOnly)return {error:{code:'42703'}};
        if(table==='campaigns'&&failRead)return {error:{code:'NETWORK'}};
        if(!['campaigns','campaign_cards','campaign_standings','profiles'].includes(table))assert.equal(filters.owner_id,user);
        let rows=tableData[table];
        if(user!=='reader-a'&&!['campaigns','campaign_cards'].includes(table))rows=[];
        if(table==='campaign_cards')rows=rows.filter(row=>row.campaign_id===filters.campaign_id&&(!filters.card_id||filters.card_id.includes(row.card_id)));
        if(filters.range)rows=rows.slice(filters.range[0],filters.range[1]+1);
        return {data:structuredClone(filters.single?rows[0]||null:rows)};
      }).then(ok,bad);}
    };return q;
  },
  async rpc(name,args){
    calls.push([name,args]);
    if(pending)return pending;
    assert.equal(name,'reveal_pack_card_v2');
    assert.equal(args.p_pack_id,pack);assert.equal(args.p_position,1);
    const prior=tableData.sealed_packs_v2[0].revealed_count;
    tableData.sealed_packs_v2[0].revealed_count=1;
    tableData.collection_cards_v2=[{campaign_id:edition.id,card_id:card.id,first_pack_id:pack,first_pack_position:1,points:17}];
    if(failAfterCommit){failAfterCommit=false;throw Error('Dropped response');}
    return {data:prior?{...reveal,new_collection_card:false,points_awarded_this_call:0}:reveal};
  }
};
await api.connect(backend);
assert.equal(api.snapshot().userId,user);
assert.equal(api.snapshot().legacyPoints,13);
assert.equal(api.snapshot().collection.length,0);
assert.match(host.innerHTML,/Earlier editions/);
assert.match(host.innerHTML,/Historical &amp; private/);
assert.equal(api.snapshot().points,0);
const bridge=bridges.at(-1);
assert.equal(bridge.ownerId,user);assert.equal(bridge.version,2);
assert.equal((await api.readRevealed(pack)).length,0);
await assert.rejects(api.readCard(pack,1));await assert.rejects(api.revealNext(pack,3));
assert.equal(calls.length,0);
failAfterCommit=true;
await assert.rejects(bridge.reveal({packId:pack,position:1}));
const retried=await bridge.reveal({packId:pack,position:1});
assert.equal(retried.points_awarded_this_call,0);
assert.equal(api.snapshot().points,17);
assert.equal(api.snapshot().collection[0].source_case_id,'1613');
assert.equal((await api.readRevealed(pack)).length,1);
api.snapshot().packs[0].revealed_count=5;
await assert.rejects(api.readCard(pack,2));
failRead=true;await assert.rejects(api.refresh());assert.match(host.innerHTML,/Refresh account/);
failRead=false;await api.refresh();assert.equal(api.snapshot().error,'');
// An older V2 edition remains available for held packs without enabling new orders.
const earlier={...edition,id:id(11),title:'Earlier',starts_at:'2018-01-01',ends_at:'2018-02-01'};
tableData.campaigns.push(earlier);addCatalog(earlier,200);
tableData.pack_orders_v2.push({id:id(12),campaign_id:earlier.id,request_id:id(13),quantity:1,demo_total_cents:500});
tableData.sealed_packs_v2.push({id:id(14),order_id:id(12),campaign_id:earlier.id,order_position:1,revealed_count:0});
await api.refresh();
assert.equal(api.snapshot().edition.id,edition.id);
await api.selectEdition(earlier.id);
assert.equal(api.snapshot().canOrder,false);
assert.equal(api.snapshot().points,0);
assert.equal(bridges.at(-1).packs.length,1);
assert.equal(bridges.at(-1).packs[0].id,id(14));
await assert.rejects(bridge.reveal({packId:pack,position:1}));
await api.selectEdition(edition.id);
assert.equal(api.snapshot().points,17);
let release,started;
const reached=new Promise(resolve=>{started=resolve;});
pending={then(resolve){release=resolve;started();}};
const late=api.readCard(pack,1);
await reached;
user='reader-b';listener({data:{user:{id:user}}});
await api.refresh();
release({data:reveal});await assert.rejects(late);pending=null;
assert.equal(api.snapshot().userId,user);assert.equal(api.snapshot().collection.length,0);
assert.doesNotMatch(host.innerHTML,/Historical|Figaro/);
await assert.rejects(bridge.placeOrder({quantity:1,requestId}));
assert.equal(api.snapshot().error,'');
user=null;listener({data:null});
assert.equal(api.snapshot().signedIn,false);
assert.equal(bridges.at(-1),null);
legacyOnly=true;user='reader-a';
tableData.campaign_cards[0].source_url='https://unapproved.example/old';
tableData.point_events=Array.from({length:105},(_,i)=>({id:id(i+100),points:1}));
await api.refresh();
assert.equal(api.snapshot().edition,null);assert.equal(api.snapshot().canOrder,false);
assert.equal(api.snapshot().legacy.length,1);
assert.equal(api.snapshot().legacyPoints,105);
assert.match(host.innerHTML,/Historical &amp; private/);
assert.doesNotMatch(host.innerHTML,/unapproved.example/);
await api.signOut();
assert.equal(api.snapshot().legacy.length,0);
assert.ok(events.includes('paw:account-changed'));
console.log('Account validation, V1 separation, replay bounds, dropped reveal retry, refetch and stale-owner isolation passed.');
