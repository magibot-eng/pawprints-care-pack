import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { isAbsolute, join, resolve, sep } from 'node:path';

const [ref, outInput, exactOrigin, assetsFlag, assetsDir, ...extra] = process.argv.slice(2);
const fail = message => { throw new Error(message); };
if (!ref || !outInput || !exactOrigin || !isAbsolute(outInput) || extra.length || (assetsFlag && (assetsFlag!=='--hackathon-photos'||!assetsDir||!isAbsolute(assetsDir))))
  fail('Usage: node backend/preview/stage.mjs <reviewed-git-ref> <new-absolute-folder> <verified-Amplify-preview-origin> [--hackathon-photos <absolute-approved-assets-dir>]');
const origin = new URL(exactOrigin);
if (origin.protocol !== 'https:' || origin.username || origin.password ||
    origin.port || origin.pathname !== '/' || origin.search || origin.hash ||
    !/^preview(?:-[a-z0-9]+)?--[a-z0-9.-]+\.amplify\.app$/.test(origin.hostname))
  fail('Expected one exact verified Amplify preview origin (not a wildcard or production URL)');
const root = execFileSync('git', ['rev-parse','--show-toplevel'], {encoding:'utf8'}).trim();
const out = resolve(outInput);
if (existsSync(out) || out===root || out.startsWith(root+sep))
  fail('Choose a nonexistent directory outside the checkout (e.g. /tmp/pawprints-preview-qa)');
const commit = execFileSync('git',['rev-parse','--verify','--end-of-options',ref+'^{commit}'],{cwd:root,encoding:'utf8'}).trim();
const archive = execFileSync('git',['archive','--format=tar',commit],{cwd:root,maxBuffer:80*1024*1024});
mkdirSync(out,{mode:0o700});
execFileSync('tar',['-xf','-','-C',out],{input:archive});
for(const path of ['.private-photos','private-review','hackathon-demo-assets','.secrets','.env','.env.local','amplify.local.json'])
  if (existsSync(join(out,path))) fail('Unsafe path in reviewed commit: '+path);
if(existsSync(join(out,'migrations'))) fail('Root migrations already exist; review migration ordering before continuing');
const parseJsonc = source => JSON.parse(source.replace(/"(?:\\.|[^"\\])*"|\/\*[\s\S]*?\*\/|\/\/[^\r\n]*/g, match=>match.startsWith('"')?match:''));
const project = parseJsonc(readFileSync(join(out,'amplify.jsonc'),'utf8'));
if(project.backend || project.env?.preview?.backend || project.env?.production?.backend)
  fail('Existing backend configuration in source; do not replace it');
if(project.deploy?.output_directory!=='dist' || !project.deploy?.install || !project.deploy?.build)
  fail('Unexpected frontend build configuration');
if(!origin.hostname.endsWith('--'+project.name+'.amplify.app'))
  fail('Preview hostname does not belong to the app named in amplify.jsonc');
const auth = JSON.parse(readFileSync(join(out,'backend/preview/auth-template.json'),'utf8'));
auth.trustedOrigins=[origin.origin];
project.backend={auth};
let photoCount=0;
if(assetsDir){
  if(origin.origin!=='https://preview-nfru--pawprints-aws.amplify.app')
    fail('The photo demo is pinned to the authorized Pawprints preview');
  const roster=JSON.parse(readFileSync(join(out,'data/care-pack-edition.json'),'utf8')).rows;
  const ids=roster.map(row=>String(row.id));
  if(ids.length!==9||new Set(ids).size!==9||ids.some(id=>!/^\d+$/.test(id)))fail('Expected the approved nine-case roster');
  const images=ids.map(id=>{
    const bytes=readFileSync(join(assetsDir,id+'.webp'));
    if(bytes.length>350_000||bytes.toString('ascii',0,4)!=='RIFF'||bytes.toString('ascii',8,12)!=='WEBP')
      fail('Invalid approved WebP '+id);
    return {id,bytes};
  });
  mkdirSync(join(out,'hackathon-demo-assets'),{mode:0o700});
  for(const {id,bytes} of images)writeFileSync(join(out,'hackathon-demo-assets',id+'.webp'),bytes,{flag:'wx'});
  // Amplify also honors .gitignore. Relax the photo staging ignore in
  // this isolated, authorized upload only; the Git checkout stays clean.
  const stagedIgnore=join(out,'.gitignore');
  writeFileSync(stagedIgnore,readFileSync(stagedIgnore,'utf8').split('\n')
    .filter(line=>line.trim()!=='/hackathon-demo-assets/').join('\n'));
  project.deploy.build='npm run build -- --hackathon-photos';
  photoCount=images.length;
}
writeFileSync(join(out,'amplify.preview.jsonc'),JSON.stringify(project,null,2)+'\n',{flag:'wx'});
mkdirSync(join(out,'migrations'));
// Never rename, reorder, or alter the bytes of an existing migration.
const expected=[
  ['backend/campaign-schema.sql','20261208213000_pawprints_campaign_accounts.sql','859d8ff3451e1c8db41ab84893b8150b1044f1cffab3910c181ea15f754d1512'],
  ['backend/pack-editions-v2.sql','20261209000000_pawprints_pack_editions_v2.sql','16cedd9c5099c748617d56beb3e45019254711ba1920ab28429d837b84c0b617'],
  ['backend/pack-duplicates-v3.sql','20261209001000_pawprints_pack_duplicates_v3.sql','a9d1a6fb3c072020fc9537faf715f616d6aa32ea71e67733aa0192d41c428a60'],
];
const migrations=expected.map(([source,migration,wanted])=>{
  const sql=readFileSync(join(out,source));
  const sha=createHash('sha256').update(sql).digest('hex');
  if(sha!==wanted)fail('Migration bytes differ from the reviewed identity: '+migration);
  writeFileSync(join(out,'migrations',migration),sql,{flag:'wx'});
  return {migration,sha};
});
const manifest={commit,...migrations[0],migrations,app:project.name,environment:'preview',origin:origin.origin,...(photoCount?{photoCount}:{})};
writeFileSync(join(out,'preview-stage.json'),JSON.stringify(manifest,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({out,...manifest},null,2));
