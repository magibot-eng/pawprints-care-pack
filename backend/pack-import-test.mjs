import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {makeSQL,preparePack} from './pack-import.mjs';

const hash=value=>createHash('sha256').update(value).digest('hex');
const bytes=value=>Buffer.from(JSON.stringify(value));
const origin='https://stories.charity.example.org';
const urls=[1,2,3,4,5].map(i=>origin+'/appeals/story-'+i+'?language=en');
const reviewedTitle='Harbour Hearts, 2027';
const approvedStory="O’Malley was brought to the shelter in January; a volunteer described the arrival.";
function fixture(links=urls,{sourceRoot=origin+'/',start='2027-01-04T09:00:00-08:00',days=10,patchDraft=()=>{},patchReview=()=>{}}={}){
  const draft={schema:'pawprints.pack.v1',status:'review_required',retrieved_at:'2026-12-08T20:30:00.924765+00:00',source_root:sourceRoot,title:'UNAPPROVED MODEL CAMPAIGN TITLE',
    payment:'payment metadata not used',cards:links.map((source_url,i)=>({id:hash(source_url).slice(0,14),source_url,title:'UNAPPROVED MODEL TITLE',story:'UNAPPROVED MODEL STORY',evidence_quote:'PRIVATE REVIEW QUOTE',
      image_reference:'https://images.example.org/private-photo.png',source_title:'PRIVATE SOURCE TITLE',image_status:'reference_only',i}))};
  patchDraft(draft);
  const draftBytes=bytes(draft);
  const review={schema:'pawprints.pack.approval.v1',approved:true,title:reviewedTitle,draft_sha256:hash(draftBytes),cards:draft.cards.map((card,i)=>({draft_card_id:card.id,source_url:card.source_url,approved:true,title:'Story '+(i+1),story:approvedStory,finish:i===4?'gold':'standard'}))};
  patchReview(review);
  return {draftBytes,reviewBytes:bytes(review),approvedOffline:true,start,days};
}

const input=fixture();
const pack=preparePack(input);
assert.match(pack.id,/^[a-f0-9]{8}-[a-f0-9]{4}-8[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/);
assert.equal(pack.title,reviewedTitle);
assert.equal(pack.sourceOrigin,origin);
assert.equal(pack.cards.length,5);
assert.equal(pack.begins,'2027-01-04T17:00:00.000Z');
assert.equal(pack.ends,'2027-01-14T17:00:00.000Z');
assert.equal(pack.cards[0].sourceCheckedAt,'2026-12-08T20:30:00.924Z');
assert.equal(pack.cards[0].story,approvedStory);
assert.equal(pack.cards[0].caseId,hash(urls[0]).slice(0,14));
assert.equal(preparePack(fixture(urls.toReversed())).id,pack.id);
assert.deepEqual(preparePack(fixture(urls.toReversed())).cards.map(card=>card.id),pack.cards.map(card=>card.id));
assert.equal(preparePack(fixture(urls,{start:'2027-01-04T17:00:00Z'})).id,pack.id);
assert.notEqual(preparePack({...input,days:11}).id,pack.id);
const spca='https://medical.spca.bc.ca';
assert.equal(preparePack(fixture([1,2,3,4,5].map(i=>spca+'/animal/'+i+'/'),{sourceRoot:spca+'/'})).cards[0].caseId,'1');

assert.throws(()=>preparePack({...input,approvedOffline:false}),/approve-offline/);
assert.throws(()=>preparePack({...input,days:6}),/7 to 14/);
assert.throws(()=>preparePack({...input,days:15}),/7 to 14/);
assert.throws(()=>preparePack({...input,days:7.5}),/integer/);
for(const date of ['2027-02-29T10:20:00Z','2027-01-04T08:30','2027-01-04T08:30:00-14:30','2027-01-04T25:00:00Z','2027-04-31T00:00:00Z'])
  assert.throws(()=>preparePack({...input,start:date}),/Campaign start/);
assert.throws(()=>preparePack({...input,start:'2026-12-01T10:00:00Z'}),/predate/);
assert.throws(()=>preparePack(fixture(urls,{patchDraft:d=>d.status='published'})),/unpublished/);
assert.throws(()=>preparePack(fixture(urls,{patchDraft:d=>d.cards[0].id='aaaaaaaaaaaaaa'})),/ID does not match/);
assert.throws(()=>preparePack(fixture(urls.slice(0,4))),/Exactly five/);
assert.throws(()=>preparePack(fixture(urls,{patchReview:r=>r.approved=false})),/approved: true/);
assert.throws(()=>preparePack(fixture(urls,{patchReview:r=>r.cards[0].approved=false})),/Every approval/);
assert.throws(()=>preparePack(fixture(urls,{patchReview:r=>delete r.cards[0].story})),/plain text/);
assert.throws(()=>preparePack(fixture(urls,{patchReview:r=>r.cards[0].source_url=urls[1]})),/exact canonical/);
assert.throws(()=>preparePack(fixture(urls,{patchReview:r=>r.cards[0].story='Donate now and we promise $10 for this case.'})),/donation promises/);
assert.throws(()=>preparePack(fixture(urls,{patchReview:r=>r.cards[0].story='<img src=x onerror="bad">'})),/markup/);
assert.throws(()=>preparePack({...input,draftBytes:Buffer.concat([input.draftBytes,Buffer.from(' ')])}),/does not match/);
assert.throws(()=>preparePack(fixture([...urls.slice(0,4),urls[0]+'&utm_source=campaign'])),/sources must be distinct/);
assert.throws(()=>preparePack(fixture([...urls.slice(0,4),origin+'/appeals/%73tory-1?language=en'])),/sources must be distinct/);
assert.throws(()=>preparePack(fixture([...urls.slice(0,4),origin+'/appeals/story-1/?language=en'])),/sources must be distinct/);
assert.throws(()=>preparePack(fixture([...urls.slice(0,4),'https://another-charity.example.org/appeal/9'])),/draft origin/);
assert.throws(()=>preparePack(fixture([...urls.slice(0,4),origin+'/'])),/specific story/);
for(const url of ['http://stories.charity.example.org/a','https://127.1/x','https://169.254.169.254/x','https://[::1]/x','https://a.local/x','https://a.internal/x','https://u@stories.charity.example.org/x','https://stories.charity.example.org:8443/x',origin+'/a#b',origin+'/a\\b',origin+'/a/%2f/b'])
  assert.throws(()=>preparePack(fixture([...urls.slice(0,4),url])),/canonical public HTTPS|ambiguous URL path/);

const hostile="O'Malley'); DROP TABLE public.campaign_cards; --";
const marked=fixture(urls,{patchReview:r=>{r.cards[0].title=hostile;r.cards[0].story+=" Quotes ' \\ semicolon; and Unicode survive."; }});
const sql=makeSQL(marked);
assert.ok(!sql.includes('DROP TABLE')&&!sql.includes('PRIVATE REVIEW QUOTE')&&!sql.includes('UNAPPROVED MODEL STORY')&&!sql.includes('private-photo'));
assert.ok(!sql.includes(Buffer.from('https://images.example.org/private-photo.png').toString('base64'))&&!sql.includes(Buffer.from('UNAPPROVED MODEL STORY').toString('base64')));
assert.match(sql,/approved_story,finish/);
assert.match(sql,/source_origin/);
assert.match(sql,/set published = true/);
assert.equal(makeSQL(marked),sql);

const folder=await mkdtemp(join(tmpdir(),'pawprints-approval-test-'));
try{
  const cli=fileURLToPath(new URL('./pack-import.mjs',import.meta.url));
  const draft=join(folder,'draft.json'),review=join(folder,'approval.json');
  await writeFile(draft,marked.draftBytes);await writeFile(review,marked.reviewBytes);
  const args=[cli,'--draft',draft,'--review',review,'--start',marked.start,'--days',String(marked.days)];
  const refused=spawnSync(process.execPath,args,{encoding:'utf8'});
  assert.equal(refused.status,1);assert.equal(refused.stdout,'');assert.match(refused.stderr,/approve-offline/);
  const printed=spawnSync(process.execPath,[...args,'--approve-offline'],{encoding:'utf8'});
  assert.equal(printed.status,0);assert.equal(printed.stdout,sql);
}finally{await rm(folder,{recursive:true,force:true});}
console.log('Offline importer: exact-byte approval, independent rewrites, canonical same-origin/deduplication, deterministic UUIDs, schedule, proposal stripping, SQL quoting and CLI refusal passed.');

if(process.env.PGLITE_MODULE){
  const {PGlite}=await import(process.env.PGLITE_MODULE);
  const db=await PGlite.create();
  try{
    await db.exec(`create role anon; create role authenticated; create schema auth;
      create function auth.uid() returns text language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')$$;
      grant usage on schema auth to anon,authenticated;`);
    await db.exec(await readFile(new URL('./campaign-schema.sql',import.meta.url),'utf8'));
    await db.exec(sql);
    const result=await db.query('select campaign.source_origin, campaign.published,card.pet_name,card.approved_story,card.source_url from public.campaigns campaign join public.campaign_cards card on card.campaign_id=campaign.id order by card.source_url');
    assert.equal(result.rows.length,5);assert.equal(result.rows[0].pet_name,hostile);
    assert.equal(result.rows[0].approved_story,preparePack(marked).cards[0].story);
    assert.equal(result.rows[0].source_origin,origin);assert.equal(result.rows[0].published,true);
    await assert.rejects(db.exec(sql),/duplicate key/);
    await db.exec('rollback;');
    assert.equal((await db.query('select count(*)::int as n from public.campaign_cards')).rows[0].n,5);
    console.log('PGlite engine: emitted non-SPCA campaign applied locally, exact safe text round-tripped, deterministic retry refused with no duplicate rows.');
  }finally{await db.close();}
}
