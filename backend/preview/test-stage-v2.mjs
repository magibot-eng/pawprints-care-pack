import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, readdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { editionSeed } from '../make-pack-edition-v2-seed.mjs';

const { PGlite } = await import(process.env.PGLITE_MODULE || '@electric-sql/pglite');
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const tmp=await mkdtemp(join(tmpdir(),'paw-v2-stage-QA-')), repo=join(tmp,'reviewed-repo'), out=join(tmp,'stage');
const files=['.gitignore','.amplifyignore','amplify.jsonc','backend/preview/stage.mjs','backend/preview/auth-template.json','tools/campaign-validate.mjs','backend/campaign-schema.sql',
  'backend/pack-editions-v2.sql','backend/pack-duplicates-v3.sql','backend/pack-roster-v4.sql','backend/creator-workspace-v5.sql','backend/creator-earlier-stories-v6.sql','backend/make-pack-edition-v2-seed.mjs','data/care-pack-edition.json'];
const git=(...args)=>execFileSync('git',args,{cwd:repo,encoding:'utf8',stdio:['ignore','pipe','pipe']});
const safeOrigin='https://preview-fixture--pawprints-aws.amplify.app/';
const stage=(dest,origin=safeOrigin,...options)=>JSON.parse(execFileSync(process.execPath,['backend/preview/stage.mjs','HEAD',dest,origin,...options],{
  cwd:repo,encoding:'utf8',stdio:['ignore','pipe','pipe']
}));
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
let db;
try {
  for(const path of files){await mkdir(dirname(join(repo,path)),{recursive:true});await cp(join(root,path),join(repo,path));}
  // Exercise both upload ignore paths, including a generic pattern that
  // would still block the reviewed file without an explicit exception.
  await writeFile(join(repo,'.amplifyignore'), (await readFile(join(repo,'.amplifyignore'),'utf8'))+'\n/*.json\n/campaign.override.json\n');
  const sourceIgnore=await readFile(join(repo,'.gitignore'),'utf8');
  const sourceAmplifyIgnore=await readFile(join(repo,'.amplifyignore'),'utf8');
  assert.ok(sourceIgnore.includes('/campaign.override.json'));
  git('init','-q');git('add','--',...files);git('-c','user.name=Fixture','-c','user.email=fixture@example.invalid','commit','-qm','Fixture only');
  const approved=git('rev-parse','HEAD').trim();
  const existing=join(tmp,'sibling');
  await mkdir(existing);await writeFile(join(existing,'sentinel.txt'),'unchanged');
  assert.throws(()=>stage(existing),e=>/nonexistent directory/.test(e.stderr));
  assert.equal(await readFile(join(existing,'sentinel.txt'),'utf8'),'unchanged');
  assert.throws(()=>stage(join(tmp,'forbidden'),'https://pawprints-aws.amplify.app/'),e=>/exact verified Amplify preview origin/.test(e.stderr));
  await writeFile(join(repo,'backend/pack-editions-v2.sql'),'-- unreviewed worktree V2 content');
  await writeFile(join(repo,'backend/pack-duplicates-v3.sql'),'-- unreviewed worktree V3 content');
  const info=stage(out);
  assert.equal(info.commit,approved);
  assert.equal(info.environment,'preview');
  assert.deepEqual(info.migrations.map(x=>x.migration),[
    '20261208213000_pawprints_campaign_accounts.sql',
    '20261209000000_pawprints_pack_editions_v2.sql',
    '20261209001000_pawprints_pack_duplicates_v3.sql',
    '20261209002000_pawprints_pack_roster_v4.sql',
    '20261209020000_pawprints_creator_workspace_v5.sql',
    '20261209021000_pawprints_creator_earlier_stories_v6.sql'
  ]);
  assert.deepEqual(info.migrations.map(x=>x.sha),[
    '859d8ff3451e1c8db41ab84893b8150b1044f1cffab3910c181ea15f754d1512',
    '16cedd9c5099c748617d56beb3e45019254711ba1920ab28429d837b84c0b617',
    'a9d1a6fb3c072020fc9537faf715f616d6aa32ea71e67733aa0192d41c428a60',
    'a955109f5172cbcc4a89bb7651c3fff704dba68a714255fb00718b3d684b6ca0',
    '2d028ae331fe10aeb95bfc3bc00065381185e12dc57350812ab7114330dbd21f',
    '819a63d9f38c95985622039f7cb749e26975a91491075fe59f080119080e90d9'
  ]);
  const file=join(tmp,'approved.json'), url='https://preview-abcd--another-care-pack.amplify.app/';
  const sample={schema:'pawprints.campaign.v1',charityName:'Example Care',sourceOrigin:'https://care.example.org',
    donationUrl:'https://give.example.org/charity/',title:'Example Campaign',startsAt:'2026-12-08T00:00:00Z',
    endsAt:'2026-12-18T00:00:00Z',id:'example-edition',
    rows:Array.from({length:5},(_,i)=>({id:String(i+1),name:'Case '+i,species:'Other',need:'Care',
      story:'An approved case record.',tone:'clay',url:'https://care.example.org/appeal/'+i}))};
  await writeFile(file,JSON.stringify(sample));
  assert.throws(()=>stage(join(tmp,'noapp'),url,'--campaign-override',file,'--donation-origin','https://give.example.org'),e=>/selected Amplify app/.test(e.stderr));
  const cloneOut=join(tmp,'cloned-stage');
  const cloned=stage(cloneOut,url,'--app','another-care-pack','--campaign-override',file,'--donation-origin','https://give.example.org');
  assert.equal(cloned.app,'another-care-pack');
  const bundled=await readFile(join(cloneOut,'campaign.override.json'));
  assert.equal(digest(bundled),cloned.campaignSha);
  assert.equal(JSON.parse(bundled).donationUrl,sample.donationUrl);
  for(const [file,initial] of [['.gitignore',sourceIgnore],['.amplifyignore',sourceAmplifyIgnore]]){
    const overlay=(await readFile(join(cloneOut,file),'utf8')).split('\n');
    assert.ok(!overlay.includes('/campaign.override.json'));
    assert.ok(overlay.includes('!/campaign.override.json'));
    assert.equal(await readFile(join(repo,file),'utf8'),initial,'source ignore unchanged');
    assert.equal(await readFile(join(out,file),'utf8'),initial,'non-campaign staging unchanged');
  }
  assert.doesNotMatch((await readFile(join(out,'.gitignore'),'utf8')),/^!\/campaign\.override\.json$/m);
  assert.equal(JSON.parse(await readFile(join(cloneOut,'amplify.preview.jsonc'),'utf8')).name,cloned.app);
  assert.throws(()=>stage(join(tmp,'bad-donation'),url,'--app','another-care-pack','--campaign-override',file,
    '--donation-origin','https://different.example.org'),e=>/approved recipient origin/.test(e.stderr));
  await writeFile(file,JSON.stringify({...sample,rows:sample.rows.map((r,i)=>i===0?{...r,photoUrl:'https://care.example.org/private.jpg'}:r)}));
  assert.throws(()=>stage(join(tmp,'photo-leak'),url,'--app','another-care-pack','--campaign-override',file,
    '--donation-origin','https://give.example.org'),e=>/private evidence and photo fields/.test(e.stderr));
  const config=JSON.parse(await readFile(join(out,'amplify.preview.jsonc'),'utf8'));
  assert.deepEqual(config.backend.auth.trustedOrigins,[new URL(safeOrigin).origin]);
  assert.deepEqual(config.env.production,{});
  assert.equal(config.deploy.output_directory,'dist');
  assert.deepEqual((await readdir(join(out,'migrations'))).sort(),info.migrations.map(x=>x.migration));
  git('add','--','backend/pack-editions-v2.sql');
  git('-c','user.name=Fixture','-c','user.email=fixture@example.invalid','commit','-qm','Tampered checksum fixture');
  assert.throws(()=>stage(join(tmp,'tampered-v2')),e=>/Migration bytes differ.*pack_editions_v2/.test(e.stderr));
  git('restore','--source',approved,'--staged','--worktree','--','backend/pack-editions-v2.sql');
  git('add','--','backend/pack-duplicates-v3.sql');
  git('-c','user.name=Fixture','-c','user.email=fixture@example.invalid','commit','-qm','Tampered V3 checksum fixture');
  assert.throws(()=>stage(join(tmp,'tampered-v3')),e=>/Migration bytes differ.*pack_duplicates_v3/.test(e.stderr));
  db=await PGlite.create();
  await db.exec(`create role anon; create role authenticated; create schema auth;
    create function auth.uid() returns text language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'') $$;
    grant usage on schema auth to anon, authenticated;`);
  for(const item of info.migrations){
    const bytes=await readFile(join(out,'migrations',item.migration));
    assert.equal(digest(bytes),item.sha);
    await db.exec(bytes.toString('utf8'));
  }
  const manifest=JSON.parse(await readFile(join(out,'data/care-pack-edition.json'),'utf8'));
  manifest.rows[0].photo='data:image/png;base64,FIXTURE';
  manifest.rows[0].photoUrl='https://private.example.invalid/not-allowed.webp';
  const start='2026-12-08T17:00:00-08:00', title="Care Pack's reviewed preview";
  const seed=editionSeed(start,10,title,manifest);
  assert.equal(seed,editionSeed(start,10,title,manifest));
  assert.doesNotMatch(seed,/data:image|not-allowed|wp-content|photo/i);
  assert.throws(()=>editionSeed('2026-12-08',10,title,manifest),/explicit ISO/);
  assert.throws(()=>editionSeed(start,10,title,{...manifest,rows:manifest.rows.slice(0,8)}),/nine-case/);
  await db.exec(seed);
  const [campaign]=(await db.query('select title,published,pack_api_version,first_card_points,ends_at-starts_at as duration from campaigns')).rows;
  assert.equal(campaign.title,title);
  assert.equal(campaign.published,true);
  assert.equal(campaign.pack_api_version,2);
  assert.equal(campaign.first_card_points,20);
  const roster=(await db.query('select source_case_id,approved_story,source_url,source_checked_at from campaign_cards')).rows;
  assert.equal(roster.length,9);
  assert.equal(new Set(roster.map(x=>x.source_case_id)).size,9);
  assert.ok(roster.every(r=>r.approved_story && r.source_url==='https://medical.spca.bc.ca/animal/'+r.source_case_id+'/' &&
    new Date(r.source_checked_at).toISOString()==='2026-12-08T00:00:00.000Z'));
  await assert.rejects(db.exec(seed),/duplicate key/);
  await db.exec('rollback');
  assert.equal((await db.query('select count(*)::int as count from campaign_cards')).rows[0].count,9);
  const [slotSchema]=(await db.query("select is_nullable from information_schema.columns where table_schema='public' and table_name='collection_cards_v2' and column_name='first_pack_position'")).rows;
  assert.equal(slotSchema.is_nullable,'NO');
  console.log('V1–V6 stage/seed passed: append-only checksums, reviewed Git bytes, sibling and preview safety, ordered SQL apply, dated nine-case photo-free seed, clone name/origin validation, neutral catalog and donation boundaries, deterministic duplicate refusal.');
} finally {
  await db?.close();
  await rm(tmp,{recursive:true,force:true});
}
