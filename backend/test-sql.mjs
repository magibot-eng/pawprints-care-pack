import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const {PGlite}=await import(process.env.PGLITE_MODULE || '@electric-sql/pglite');
const db=await PGlite.create();
await db.exec(`
  create role anon; create role authenticated; create schema auth;
  create function auth.uid() returns text language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub',true),'')
  $$;
  grant usage on schema auth to anon,authenticated;
`);
await db.exec(await readFile(new URL('./campaign-schema.sql',import.meta.url),'utf8'));
const A='00000000-0000-0000-0000-000000000001', D='00000000-0000-0000-0000-000000000002', P='00000000-0000-0000-0000-000000000003';
const X='10000000-0000-0000-0000-000000000001', Y='10000000-0000-0000-0000-000000000002';
for(const [id,name,lo,hi] of [[A,'Current','-1 day','9 days'],[D,'Closed','-12 days','-2 days'],[P,'Future','11 days','21 days']]){
  await db.query('insert into public.campaigns(id,title,starts_at,ends_at) values($1,$2,now()+$3::interval,now()+$4::interval)',[id,name,lo,hi]);
  await db.query(`insert into public.campaign_cards(campaign_id,source_case_id,source_url,source_checked_at,pet_name)
    select $1,i::text,'https://medical.spca.bc.ca/animal/'||i||'/',now(),'Pet '||i from generate_series(1,5)i`,[id]);
  await db.query('update public.campaigns set published=true where id=$1',[id]);
}
const G='00000000-0000-0000-0000-000000000004';
await db.query("insert into public.campaigns(id,title,source_origin,starts_at,ends_at) values($1,'Other charity','https://charity.example.org',now()+interval '22 days',now()+interval '32 days')",[G]);
await assert.rejects(db.query("insert into public.campaign_cards(campaign_id,source_case_id,source_url,source_checked_at,pet_name) values($1,'123','https://medical.spca.bc.ca/animal/123/',now(),'Wrong origin')",[G]),/approved origin/);
await db.query(`insert into public.campaign_cards(campaign_id,source_case_id,source_url,source_checked_at,pet_name,approved_story)
  values($1,'4a001dd9a9202e','https://charity.example.org/help/one?lang=en',now(),'Other case','Editor-approved story')`,[G]);
await assert.rejects(db.query("update public.campaigns set published=true where id=$1",[G]),/exactly five/);
await assert.rejects(db.query('update public.campaigns set title=$2 where id=$1',[A,'Edited']),/immutable/);
await assert.rejects(db.query('delete from public.campaign_cards where campaign_id=$1',[A]),/immutable/);
const set=async(user)=>{
  await db.exec('RESET ROLE');
  await db.query("select set_config('request.jwt.claim.sub',$1,false)",[user||'']);
  await db.exec(user?'SET ROLE authenticated':'SET ROLE anon');
};
const rows=async(sql,params=[]) => (await db.query(sql,params)).rows;
const open=async(c,k)=> (await rows('select public.open_campaign_pack($1,$2) as result',[c,k]))[0].result;
const consent=async(value)=> rows('select public.set_leaderboard_consent($1)',[value]);
await set(null);
assert.equal((await rows('select id from public.campaigns')).length,3);
await assert.rejects(open(A,X),/permission denied/);
await assert.rejects(rows('select * from public.collection_cards'),/permission denied/);
await set('alice');
await rows("insert into public.profiles(display_name) values('Cedar')");
await assert.rejects(rows("update public.profiles set leaderboard_opt_in=true"),/permission denied/);
const result=await open(A,X);
assert.equal(result.cards.length,5);
assert.equal(result.new_points,50);
assert.equal(result.points_awarded_this_call,50);
assert.deepEqual(await open(A,X),{...result,points_awarded_this_call:0});
assert.deepEqual(await open(A,Y),{...result,points_awarded_this_call:0});
await assert.rejects(open(D,X),/not open/);
await assert.rejects(open(P,X),/not open/);
assert.equal((await rows('select * from public.point_events')).length,5);
assert.equal((await rows('select * from public.collection_cards')).length,5);
await assert.rejects(rows('delete from public.point_events'),/permission denied/);
assert.deepEqual(await rows('select pseudonym,score from public.campaign_standings'),[]);
await consent(true);
assert.deepEqual(await rows('select pseudonym,score from public.campaign_standings'),[{pseudonym:'Cedar',score:50}]);
await rows("update public.profiles set display_name='Birch'");
assert.deepEqual(await rows('select pseudonym from public.campaign_standings'),[{pseudonym:'Birch'}]);
await set('bob');
await rows("insert into public.profiles(display_name) values('Juniper')");
assert.deepEqual(await rows("SELECT id FROM public.profiles WHERE id='alice'"),[]);
assert.deepEqual(await rows('select * from public.collection_cards'),[]);
assert.deepEqual(await rows('select * from public.point_events'),[]);
assert.deepEqual(await rows("update public.profiles set display_name='Other' where id='alice' returning id"),[]);
await assert.rejects(rows("insert into public.profiles(id,display_name) values('alice','Other')"),/row-level security/);
const bob=await open(A,X);assert.notEqual(bob.opening_id,result.opening_id);
assert.deepEqual(await rows('select pseudonym from public.campaign_standings'),[{pseudonym:'Birch'}]);
await set(null);
assert.deepEqual(await rows('select pseudonym,score from public.campaign_standings'),[{pseudonym:'Birch',score:50}]);
await assert.rejects(rows('select owner_id from public.campaign_standings'),/does not exist/);
await set('alice');
await consent(false);
await set(null);
assert.deepEqual(await rows('select pseudonym from public.campaign_standings'),[]);
await db.close();
console.log('PASS real PostgreSQL SQL: published freeze, signed-out denials, active/open windows, one pack and 50 points under retries, owner isolation, explicit opt-in/opt-out, approved generic source and wrong-origin refusal.');
