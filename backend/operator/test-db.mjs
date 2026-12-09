import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {makeV2} from './import-v2.mjs';
const {PGlite}=await import(process.env.PGLITE_MODULE);
const hash=x=>createHash('sha256').update(x).digest('hex'),root='https://stories.charity.example.org/';
const cards=Array.from({length:12},(_,i)=>{let source_url=root+'story/'+i;return {source_url,id:hash(source_url).slice(0,14),title:'Story '+i,story:'A volunteer helped this animal receive care.',evidence_quote:'A volunteer helped this animal receive care.'}});
const draftBytes=Buffer.from(JSON.stringify({schema:'pawprints.pack.v1',status:'review_required',source_root:root,retrieved_at:'2026-12-08T20:30:00Z',cards}));
const reviewBytes=Buffer.from(JSON.stringify({schema:'pawprints.pack.approval.v1',approved:true,draft_sha256:hash(draftBytes),title:'Care Stories',cards:cards.map(c=>({draft_card_id:c.id,source_url:c.source_url,approved:true,title:c.title,story:c.story}))}));
const sql=makeV2({draftBytes,reviewBytes,start:'2027-01-04T00:00:00Z',days:10,approvedOffline:true});
const db=await PGlite.create();
try {
 await db.exec(`create role anon; create role authenticated; create schema auth; create function auth.uid() returns text language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')$$; grant usage on schema auth to anon, authenticated;`);
 await db.exec(await readFile(new URL('../campaign-schema.sql',import.meta.url),'utf8'));
 await db.exec(await readFile(new URL('../pack-editions-v2.sql',import.meta.url),'utf8'));
 await db.exec(sql);
 assert.equal((await db.query('select count(*)::int as n from public.campaign_cards')).rows[0].n,12);
 assert.equal((await db.query('select pack_api_version as v,published from public.campaigns')).rows[0].v,2);
 await assert.rejects(db.exec("update public.campaigns set title='Changed'"),/immutable/);
 console.log('V2 offline SQL applied to PGlite: 12 cards, edition version 2, published edition immutable.');
} finally {await db.close();}
