import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const {PGlite}=await import(process.env.PGLITE_MODULE || '@electric-sql/pglite');
const db=await PGlite.create();
const id=n=>'00000000-0000-0000-0000-'+String(n).padStart(12,'0');
const edition=id(900);
const exec=sql=>db.exec(sql);
const query=async(sql,args=[])=>(await db.query(sql,args)).rows;
const first=async(sql,args=[])=>(await query(sql,args))[0];
const rpcOrder=async(q,key)=>(await first('select public.place_demo_pack_order_v2($1,$2,$3) j',[edition,q,key])).j;
const rpcReveal=async(p,pos)=>(await first('select public.reveal_pack_card_v2($1,$2) j',[p,pos])).j;
const role=async(user)=>{
  await exec('RESET ROLE');
  await query("select set_config('request.jwt.claim.sub',$1,false)",[user||'']);
  await exec(user?'SET ROLE authenticated':'SET ROLE anon');
};
try {
  await exec(`create role anon; create role authenticated; create schema auth;
  create function auth.uid() returns text language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub',true),'')
  $$; grant usage on schema auth to anon, authenticated;`);
  async function apply(name){await exec(await readFile(new URL(name,import.meta.url),'utf8'));}
  await apply('./campaign-schema.sql');
  await apply('./pack-editions-v2.sql');
  await query(`insert into campaigns(id,title,starts_at,ends_at,pack_api_version,first_card_points)
    values($1,'Nine stories',now()-interval '1 day',now()+interval '9 days',2,20)`,[edition]);
  await query(`insert into campaign_cards(campaign_id,source_case_id,source_url,source_checked_at,pet_name)
    select $1,i::text,'https://medical.spca.bc.ca/animal/'||i||'/',now(),'Case '||i from generate_series(1,9)i`,[edition]);
  await query('update campaigns set published=true where id=$1',[edition]);
  await role('alice');
  await exec("insert into profiles(display_name) values ('Animal friend')");
  const old=await rpcOrder(2,id(1)), [historical]=old.sealed_pack_ids;
  const oldReveal=await rpcReveal(historical,1);
  assert.equal(oldReveal.points_awarded_this_call,20);
  await exec('RESET ROLE');
  const oldSlots=await query('select pack_id,position,card_id from private.pack_draws_v2 order by pack_id,position');

  await apply('./pack-duplicates-v3.sql');
  assert.deepEqual(await query('select pack_id,position,card_id from private.pack_draws_v2 order by pack_id,position'),oldSlots,'preexisting packs must not reroll');
  assert.deepEqual(await query('select owner_id,first_pack_id,first_pack_position,points from collection_cards_v2'),[{owner_id:'alice',first_pack_id:historical,first_pack_position:1,points:20}]);
  await role('alice');
  assert.deepEqual(await rpcOrder(2,id(1)),old);
  const oldReplay=await rpcReveal(historical,1);
  assert.equal(oldReplay.card.id,oldReveal.card.id);
  assert.equal(oldReplay.points_awarded_this_call,0);
  const issued=await rpcOrder(12,id(2)), more=await rpcOrder(12,id(3));
  assert.equal(issued.demo_total_cents,6000);
  assert.deepEqual(await rpcOrder(12,id(2)),issued);
  await assert.rejects(rpcOrder(11,id(2)),/different order/);
  assert.equal((await query('select count(*)::int n from collection_cards_v2'))[0].n,1,'ordering grants nothing');
  await assert.rejects(query('select * from private.pack_draws_v2'),/permission denied/);
  await exec('RESET ROLE');
  const frozen=await query('select pack_id,position,card_id from private.pack_draws_v2 where pack_id=any($1::uuid[]) order by pack_id,position',[issued.sealed_pack_ids.concat(more.sealed_pack_ids)]);
  const grouped=new Map();
  for(const row of frozen){const list=grouped.get(row.pack_id)||[];list.push(row);grouped.set(row.pack_id,list);}
  assert.equal(grouped.size,24);
  assert.ok([...grouped.values()].every(slots=>slots.length===5));
  const all=new Set(frozen.map(x=>x.card_id));
  assert.equal(all.size,9,'all nine eligible cards encountered over 120 independent draws');
  const repeated=[...grouped].find(([,slots])=>new Set(slots.map(x=>x.card_id)).size<5);
  assert.ok(repeated,'at least one five-slot pack repeats an appeal');
  const [repeatPack,slots]=repeated;

  await role('bob');
  await exec("insert into profiles(display_name) values ('Second friend')");
  await assert.rejects(rpcReveal(repeatPack,1),/not available/);
  await role('alice');
  await exec('select public.set_leaderboard_consent(true)');
  await assert.rejects(rpcReveal(repeatPack,2),/next card/);
  const seen=new Set([oldReveal.card.id]), demoSplit=new Map(), visible=[];
  let awarded=20;
  for(const slot of slots){
    const r=await rpcReveal(repeatPack,slot.position);
    assert.equal(r.card.id,slot.card_id);
    assert.equal(r.card.position,slot.position);
    assert.equal(r.demo_share_cents,100);
    assert.equal(r.points_awarded_this_call,seen.has(slot.card_id)?0:20);
    demoSplit.set(r.card.source_case_id,(demoSplit.get(r.card.source_case_id)||0)+r.demo_share_cents);
    awarded+=r.points_awarded_this_call;seen.add(slot.card_id);visible.push(r);
  }
  assert.equal([...demoSplit.values()].reduce((n,c)=>n+c,0),500);
  assert.ok([...demoSplit.values()].some(c=>c>=200),'repeated slots aggregate to the same appeal');
  assert.equal((await first('select score from campaign_standings where campaign_id=$1',[edition])).score,awarded);
  // Reload equivalent: reset database auth context, reauthenticate the same user,
  // retrieve stored reveal count, and fetch each exact position from the RPC.
  await role(null);
  await role('alice');
  assert.equal((await first('select revealed_count from sealed_packs_v2 where id=$1',[repeatPack])).revealed_count,5);
  for(const initial of visible){
    const replay=await rpcReveal(repeatPack,initial.position);
    assert.deepEqual(replay.card,initial.card);
    assert.equal(replay.demo_share_cents,100);
    assert.equal(replay.points_awarded_this_call,0);
    assert.equal(replay.card_earned_points,initial.card_earned_points);
  }
  assert.equal((await first('select count(*)::int n from collection_cards_v2')).n,seen.size);
  await exec('RESET ROLE');
  assert.deepEqual(await query('select pack_id,position,card_id from private.pack_draws_v2 where pack_id=any($1::uuid[]) order by pack_id,position',[issued.sealed_pack_ids.concat(more.sealed_pack_ids)]),frozen);
  console.log('V3 duplicates passed: V2 preservation; 24 sealed five-slot packs sampled with replacement over nine; idempotent orders and positions; demo C$5 grouped shares; same-account reload and owner isolation; unique-only points.');
} finally {await db.close();}
