import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const {PGlite}=await import(process.env.PGLITE_MODULE || '@electric-sql/pglite');
const db=await PGlite.create();
const exec=sql=>db.exec(sql);
const rows=async(sql,args=[]) => (await db.query(sql,args)).rows;
const one=async(sql,args=[]) => (await rows(sql,args))[0];
const from=n=>'00000000-0000-0000-0000-'+String(n).padStart(12,'0');
const edition=from(100), old=from(200), bad=from(300), a='alice', b='bob';
async function asUser(user){
  await exec('reset role');await rows("select set_config('request.jwt.claim.sub',$1,false)",[user||'']);
  await exec(user?'set role authenticated':'set role anon');
}
const order=async(c,qty,key)=>(await one('select public.place_demo_pack_order_v2($1,$2,$3) as data',[c,qty,key])).data;
const reveal=async(pack,pos)=>(await one('select public.reveal_pack_card_v2($1,$2) as data',[pack,pos])).data;
const scalar=async(sql,args=[]) => Object.values(await one(sql,args))[0];

await exec(`create role anon; create role authenticated; create schema auth;
create function auth.uid() returns text language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub',true),'')
$$;
grant usage on schema auth to anon,authenticated;`);
await exec(await readFile(new URL('./campaign-schema.sql',import.meta.url),'utf8'));
// Issue genuine V1 data before the additive migration; historical account state must survive.
await rows("insert into campaigns(id,title,starts_at,ends_at) values($1,'Legacy',now()-interval '20 days',now()-interval '10 days')",[old]);
await rows(`insert into campaign_cards(campaign_id,source_case_id,source_url,source_checked_at,pet_name) select $1,i::text,'https://medical.spca.bc.ca/animal/'||i||'/',now(),'Pet '||i from generate_series(1,5)i`,[old]);
await rows("update campaigns set starts_at=now()-interval '1 day',ends_at=now()+interval '9 days' where id=$1",[old]);
await rows("update campaigns set published=true where id=$1",[old]);
await asUser(a);
await exec("insert into profiles(display_name) values('Animal friend')");
assert.equal((await one('select open_campaign_pack($1,$2) as data',[old,from(1)])).data.cards.length,5);
await exec('select public.set_leaderboard_consent(true)');
await exec('reset role');
// Test fixture only: advance beyond legacy campaign so its window will not overlap V2.
await exec('alter table campaigns disable trigger freeze_campaign');
await rows("update campaigns set starts_at=now()-interval '20 days',ends_at=now()-interval '10 days' where id=$1",[old]);
await exec('alter table campaigns enable trigger freeze_campaign');

await exec(await readFile(new URL('./pack-editions-v2.sql',import.meta.url),'utf8'));
await rows("insert into campaigns(id,title,starts_at,ends_at,pack_api_version,first_card_points) values($1,'Nine cases',now()-interval '1 day',now()+interval '9 days',2,20),($2,'Not enough',now()+interval '12 days',now()+interval '22 days',2,20)",[edition,bad]);
for(const [id,n] of [[edition,9],[bad,4]]){
 await rows(`insert into campaign_cards(campaign_id,source_case_id,source_url,source_checked_at,pet_name) select $1,i::text,'https://medical.spca.bc.ca/animal/'||i||'/',now(),'Pet '||i from generate_series(1,$2::integer)i`,[id,n]);
}
await assert.rejects(rows('update campaigns set published=true where id=$1',[bad]),/distinct source cases/);
await rows('update campaigns set published=true where id=$1',[edition]);
await assert.rejects(rows("update campaigns set title='Changed' where id=$1",[edition]),/immutable/);
await assert.rejects(rows("delete from campaign_cards where campaign_id=$1",[edition]),/immutable/);

await asUser(null);
assert.equal(await scalar('select count(*)::int from campaign_cards where campaign_id=$1',[edition]),9);
await assert.rejects(order(edition,1,from(2)),/permission denied/);
await assert.rejects(rows('select * from sealed_packs_v2'),/permission denied/);

await asUser(a);
assert.equal(await scalar('select count(*)::int from collection_cards'),5);
await assert.rejects(rows('select open_campaign_pack($1,$2)',[edition,from(2)]),/uses sealed packs/);
for(const n of [0,13,null])await assert.rejects(order(edition,n,from(3)),/quantity/);
await assert.rejects(order(bad,1,from(3)),/closed/);
const issued=await order(edition,12,from(3));
assert.equal(issued.demo_total_cents,6000);assert.equal(issued.sealed_pack_ids.length,12);
assert.equal(new Set(issued.sealed_pack_ids).size,12);
assert.deepEqual(await order(edition,12,from(3)),issued);
await assert.rejects(order(edition,2,from(3)),/different order/);
assert.equal(await scalar('select count(*)::int from collection_cards_v2'),0);
assert.equal(await scalar('select count(*)::int from campaign_standings where campaign_id=$1',[edition]),0);
await assert.rejects(rows('select * from private.pack_draws_v2'),/permission denied/);
await assert.rejects(rows('update sealed_packs_v2 set revealed_count=5'),/permission denied/);
const pack=issued.sealed_pack_ids[0];
await assert.rejects(reveal(pack,2),/next card/);
await assert.rejects(reveal(pack,0),/position/);

await asUser(b);
await exec("insert into profiles(display_name) values('Second friend')");
assert.equal(await scalar('select count(*)::int from sealed_packs_v2'),0);
assert.equal(await scalar('select count(*)::int from pack_orders_v2'),0);
await assert.rejects(reveal(pack,1),/not available/);
const other=await order(edition,1,from(3));
assert.notEqual(other.order_id,issued.order_id);
await asUser(a);
const seen=new Set();let awarded=0;const sequences=[];
for(const p of issued.sealed_pack_ids){
  const sequence=[];
  for(let i=1;i<=5;i++){
    const v=await reveal(p,i);sequence.push(v.card.id);
    assert.equal(v.revealed_count,i);
    assert.equal(v.points_awarded_this_call,seen.has(v.card.id)?0:20);
    if(v.new_collection_card)seen.add(v.card.id);
    awarded+=v.points_awarded_this_call;
    const replay=await reveal(p,i);
    assert.equal(replay.card.id,v.card.id);assert.equal(replay.points_awarded_this_call,0);
    assert.equal(replay.card_earned_points,v.card_earned_points);
  }
  assert.equal(new Set(sequence).size,5);
  sequences.push(sequence.join(','));
}
assert.ok(new Set(sequences).size>1,'different sealed packs must not all be identical');
assert.equal(await scalar('select count(*)::int from collection_cards_v2'),seen.size);
assert.equal(awarded,seen.size*20);
assert.equal(await scalar('select score from campaign_standings where campaign_id=$1',[edition]),awarded);
assert.equal(await scalar('select score from campaign_standings where campaign_id=$1',[old]),50);
await exec('select public.set_leaderboard_consent(false)');
assert.equal(await scalar('select count(*)::int from campaign_standings'),0);
const nextOrders=[];
for(let i=10;i<=13;i++)nextOrders.push(await order(edition,12,from(i)));
await assert.rejects(order(edition,1,from(14)),/edition limit/);

await exec('reset role');
// Test fixture only: simulate time moving beyond this edition without sleeping ten days.
await exec('alter table campaigns disable trigger freeze_campaign');
await rows("update campaigns set starts_at=now()-interval '8 days',ends_at=now()-interval '1 second' where id=$1",[edition]);
await exec('alter table campaigns enable trigger freeze_campaign');
await asUser(a);
assert.deepEqual(await order(edition,12,from(3)),issued);
await assert.rejects(order(edition,1,from(21)),/closed/);
await asUser(b);
assert.equal(await scalar('select count(*)::int from collection_cards_v2'),0);
assert.equal((await reveal(other.sealed_pack_ids[0],1)).points_awarded_this_call,0);
assert.equal(await scalar('select count(*)::int from collection_cards_v2'),1);
await db.close();
console.log('V2 packs passed: nine-case publication, V1 preservation, auth/RLS, sealed unique draws, immutable replay, reveal-only points, opt-in, limits, expiry.');
