import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const {PGlite}=await import(process.env.PGLITE_MODULE || '@electric-sql/pglite');
const db=await PGlite.create();
const q=async(sql,p=[])=>(await db.query(sql,p)).rows;
const first=async(sql,p=[]) => (await q(sql,p))[0];
const id=n=>'00000000-0000-0000-0000-'+String(n).padStart(12,'0');
const origin='https://stories.charity.example.org';
const exe=sql=>db.exec(sql);
const apply=async(name)=>exe(await readFile(new URL(name,import.meta.url),'utf8'));
const order=async(c,n,k)=>(await first('select public.place_demo_pack_order_v2($1,$2,$3) as o',[c,n,k])).o;
const reveal=async(p,i)=>(await first('select public.reveal_pack_card_v2($1,$2) as r',[p,i])).r;
const role=async(user)=>{
 await exe('reset role');
 await q("select set_config('request.jwt.claim.sub',$1,false)",[user||'']);
 await exe(user?'set role authenticated':'set role anon');
};
async function draft(c,n,duplicate=false) {
 await q(`insert into public.campaigns(id,title,starts_at,ends_at,source_origin,pack_api_version,first_card_points)
 values($1,'Editor-approved case roster',now()-interval '1 day',now()+interval '9 days',$2,2,20)`,[c,origin]);
 await q(`insert into public.campaign_cards(campaign_id,source_case_id,source_url,source_checked_at,pet_name,approved_story,finish)
 select $1,case when $4 and i=$3 then 'case-1' else 'case-'||i end,$2||'/appeal/'||i,now(),
 'Case '||i,'Reviewed facts for case '||i,case when $4 and i=$3 then 'foil' else 'standard' end
 from pg_catalog.generate_series(1,$3::int)i`,[c,origin,n,duplicate]);
}
const publish=c=>q('update public.campaigns set published=true where id=$1',[c]);
// Only for fixture progression across multiple nonoverlapping campaigns.
async function archive(c,offset) {
 await exe('alter table public.campaigns disable trigger freeze_campaign');
 await q("update public.campaigns set starts_at=now()-make_interval(days=>$2+10),ends_at=now()-make_interval(days=>$2) where id=$1",[c,offset]);
 await exe('alter table public.campaigns enable trigger freeze_campaign');
}
try {
 await exe(`create role anon; create role authenticated; create schema auth;
 create function auth.uid() returns text language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')$$;
 grant usage on schema auth to anon,authenticated;`);
 for(const name of ['./campaign-schema.sql','./pack-editions-v2.sql','./pack-duplicates-v3.sql'])await apply(name);
 const old=id(900);
 await draft(old,9);
 await publish(old);
 await role('alice');
 await exe("insert into public.profiles(display_name) values('Care volunteer')");
 const earlier=await order(old,2,id(10)), existing=earlier.sealed_pack_ids[0];
 const previously=await reveal(existing,1);
 await exe('reset role');
 const slots=await q('select pack_id,position,card_id from private.pack_draws_v2 order by pack_id,position');
 await apply('./pack-roster-v4.sql');
 assert.deepEqual(await q('select pack_id,position,card_id from private.pack_draws_v2 order by pack_id,position'),slots);
 await role('alice');
 assert.deepEqual(await order(old,2,id(10)),earlier);
 assert.deepEqual((await reveal(existing,1)).card,previously.card);
 assert.equal((await reveal(existing,1)).points_awarded_this_call,0);
 const later=await order(old,1,id(11));
 assert.equal(later.sealed_pack_ids.length,1);
 await exe('reset role');
 await archive(old,70);
 for(const [j,[n,dup]] of [[4,false],[201,false],[8,true]].entries()) {
   await draft(id(910+j),n,dup);
   await assert.rejects(publish(id(910+j)),/5 to 200 distinct source cases/);
 }
 for(const [j,n] of [5,7,12,200].entries()) {
   const c=id(920+j),key=id(20+j);
   await draft(c,n);
   await publish(c);
   await role('alice');
   const issued=await order(c,2,key), pack=issued.sealed_pack_ids[0], seen=new Set();
   assert.equal(issued.demo_total_cents,1000);
   assert.deepEqual(await order(c,2,key),issued);
   assert.equal((await first('select count(*)::int as n from public.collection_cards_v2 where campaign_id=$1',[c])).n,0);
   await assert.rejects(reveal(pack,2),/next card/);
   for(let pos=1;pos<=5;pos++) {
     const r=await reveal(pack,pos);
     assert.equal(r.position,pos);assert.equal(r.demo_share_cents,100);
     assert.ok(r.card.source_url.startsWith(origin+'/appeal/'));
     assert.equal(r.points_awarded_this_call,seen.has(r.card.id)?0:20);
     seen.add(r.card.id);
     const repeated=await reveal(pack,pos);
     assert.deepEqual(repeated.card,r.card);assert.equal(repeated.points_awarded_this_call,0);
   }
   await exe('reset role');
   await archive(c,50-12*j);
 }
 await role(null);
 await assert.rejects(order(old,1,id(500)),/permission denied/);
 console.log('V4 roster passed: retained existing V3 slots and replay, accepted 5/7/9/12/200 sources, refused 4/201/duplicate publication, kept demo-only order and reveal rules.');
} finally {await db.close();}
