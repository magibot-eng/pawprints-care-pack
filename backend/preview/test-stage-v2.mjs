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
const files=['amplify.jsonc','backend/preview/stage.mjs','backend/preview/auth-template.json','backend/campaign-schema.sql',
  'backend/pack-editions-v2.sql','backend/pack-duplicates-v3.sql','backend/make-pack-edition-v2-seed.mjs','data/care-pack-edition.json'];
const git=(...args)=>execFileSync('git',args,{cwd:repo,encoding:'utf8',stdio:['ignore','pipe','pipe']});
const safeOrigin='https://preview-fixture--pawprints-aws.amplify.app/';
const stage=(dest,origin=safeOrigin)=>JSON.parse(execFileSync(process.execPath,['backend/preview/stage.mjs','HEAD',dest,origin],{
  cwd:repo,encoding:'utf8',stdio:['ignore','pipe','pipe']
}));
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
let db;
try {
  for(const path of files){await mkdir(dirname(join(repo,path)),{recursive:true});await cp(join(root,path),join(repo,path));}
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
    '20261209001000_pawprints_pack_duplicates_v3.sql'
  ]);
  assert.deepEqual(info.migrations.map(x=>x.sha),[
    '859d8ff3451e1c8db41ab84893b8150b1044f1cffab3910c181ea15f754d1512',
    '16cedd9c5099c748617d56beb3e45019254711ba1920ab28429d837b84c0b617',
    'a9d1a6fb3c072020fc9537faf715f616d6aa32ea71e67733aa0192d41c428a60'
  ]);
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
  console.log('V1/V2/V3 stage/seed passed: append-only checksums, reviewed Git bytes, sibling and preview safety, ordered SQL apply, dated nine-case photo-free seed, deterministic duplicate refusal.');
} finally {
  await db?.close();
  await rm(tmp,{recursive:true,force:true});
}
