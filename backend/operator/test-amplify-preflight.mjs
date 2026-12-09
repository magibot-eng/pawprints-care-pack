import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {mkdtemp,readFile,writeFile,rm,symlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {preflight} from './amplify-preflight.mjs';
import {makeV2} from './import-v2.mjs';
import {prepareCampaign} from '../../tools/prepare-campaign.mjs';
const hash=x=>createHash('sha256').update(x).digest('hex');
const bytes=x=>Buffer.from(JSON.stringify(x));
const root='https://stories.charity.example.org/';
const target={app:'pawprints-aws',deployment:'abcd1234',profile:'pawprints',region:'us-east-2'};
const time=(days)=>new Date(Date.now()+days*86400000).toISOString();
const base=await mkdtemp(join(tmpdir(),'pawprints-preflight-'));
async function archive(n){
 const folder=await mkdtemp(join(base,'archive-'));
 const cards=Array.from({length:n},(_,i)=>{const u=root+'appeals/story-'+i;return {source_url:u,id:hash(u).slice(0,14),title:'Story '+(i+1),story:'An animal was brought in for care.',evidence_quote:'An animal was brought in for care.'};});
 const d={schema:'pawprints.pack.v1',status:'review_required',source_root:root,retrieved_at:time(-2),cards};
 const dBytes=bytes(d),review=bytes({schema:'pawprints.pack.approval.v1',approved:true,draft_sha256:hash(dBytes),title:'Care Stories',cards:cards.map(c=>({draft_card_id:c.id,source_url:c.source_url,approved:true,title:c.title,story:c.story}))});
 const start=time(-1),days=10;
 const sql=makeV2({draftBytes:dBytes,reviewBytes:review,start,days,approvedOffline:true});
 const files={'original-draft.json':dBytes,'selected-draft.json':dBytes,'approval.json':review,'offline.sql':sql};
 const manifest={schema:'pawprints.operator.export.v1',source_use:'operator-declared-authorized',asset_rights:'no-assets',original_draft_sha256:hash(dBytes),campaign_start:start,duration_days:days,artifacts:Object.fromEntries(Object.entries(files).map(([k,v])=>[k,hash(v)]))};
 await Promise.all(Object.entries({...files,'manifest.json':bytes(manifest)}).map(([name,value])=>writeFile(join(folder,name),value)));
 return {folder,sql,manifest};
}
try{
 const nine=await archive(9), ready=await preflight(nine.folder,target);
 assert.equal(ready.status,'ready_for_review');
 assert.match(ready.previewSeedCommand,/'--env' 'preview'/);
 assert.doesNotMatch(ready.previewSeedCommand,/production/);
 assert.equal(ready.sqlSha256,hash(nine.sql));
 const cfg=await prepareCampaign(nine.folder,{charityName:'Example Rescue',
   donationUrl:'https://donations.charity.example.org/give',donationOrigin:'https://donations.charity.example.org/'});
 assert.equal(cfg.title,'Care Stories');assert.equal(cfg.rows.length,9);
 assert.equal(cfg.donationUrl,'https://donations.charity.example.org/give');
 assert.equal(cfg.rows[0].need,'Charity appeal');
 assert.equal(cfg.rows[0].id,hash(cfg.rows[0].url).slice(0,14));
 assert.ok(!JSON.stringify(cfg).includes('evidence_quote'));
 await assert.rejects(prepareCampaign(nine.folder,{charityName:'Example Rescue',
   donationUrl:'https://wrong.example.org/give',donationOrigin:'https://donations.charity.example.org/'}),/approved recipient/);

 await assert.rejects(preflight(nine.folder,{...target,app:'--allow-destroy'}),/Invalid app/);
 for(const count of [5,8,10,12]){
   const {folder}=await archive(count), held=await preflight(folder,target);
   assert.equal(held.status,'hold_offline');assert.equal(held.approvedCards,count);assert.equal(held.previewSeedCommand,undefined);
   assert.equal((await preflight(folder,{...target,rosterVersion:4})).status,'ready_for_review');
 }
 const altered=await archive(9);await writeFile(join(altered.folder,'offline.sql'),'select 1;');
 await assert.rejects(preflight(altered.folder,target),/manifest hash/);
 altered.manifest.artifacts['offline.sql']=hash('select 1;');
 await writeFile(join(altered.folder,'manifest.json'),bytes(altered.manifest));
 await assert.rejects(preflight(altered.folder,target),/fresh regeneration/);
 await rm(join(altered.folder,'offline.sql'));await symlink(join(nine.folder,'offline.sql'),join(altered.folder,'offline.sql'));
 await assert.rejects(preflight(altered.folder,target),/ELOOP/);
 console.log('Offline seed preflight: exact nine, preview only; older V3 wrong size held, V4 approved, portable config, altered and symlinked SQL refused.');
 if(process.env.PGLITE_MODULE){
   const {PGlite}=await import(process.env.PGLITE_MODULE);
   const db=await PGlite.create();
   try{
     const exec=sql=>db.exec(sql);
     await exec(`create role anon; create role authenticated; create schema auth;
       create function auth.uid() returns text language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')$$;
       grant usage on schema auth to anon, authenticated;`);
     for(const f of ['campaign-schema.sql','pack-editions-v2.sql','pack-duplicates-v3.sql'])await exec(await readFile(new URL('../'+f,import.meta.url),'utf8'));
     await exec(nine.sql);
     const e=(await db.query('select id,title from public.campaigns where published=true')).rows[0];
     assert.equal(e.title,'Care Stories');
     await exec(`select set_config('request.jwt.claim.sub','fixture-tester',false);set role authenticated;
         insert into public.profiles(display_name) values ('Fixture Tester');`);
     const id=(await db.query('select public.place_demo_pack_order_v2($1,1,$2) as data',[e.id,randomUUID()])).rows[0].data.sealed_pack_ids[0];
     for(let p=1;p<=5;p++){
       const {data}= (await db.query('select public.reveal_pack_card_v2($1,$2) as data',[id,p])).rows[0];
       assert.match(data.card.source_url,/^https:\/\/stories\.charity\.example\.org\/appeals\//);
       assert.equal(data.card.pet_name.startsWith('Story '),true);
     }
     console.log('PGlite V3: 9 reviewed non-BC-SPCA stories published locally, order placed, five source-backed slots revealed through existing RPCs.');
   }finally{await db.close();}
 }
}finally{await rm(base,{recursive:true,force:true});}
