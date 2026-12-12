import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { isAbsolute, join, resolve, sep } from 'node:path';

import { validateCampaign } from '../../tools/campaign-validate.mjs';
const [ref, outInput, exactOrigin, ...extra] = process.argv.slice(2);
const fail = message => { throw new Error(message); };
const usage='Usage: node backend/preview/stage.mjs <reviewed-git-ref> <new-absolute-folder> <verified-Amplify-preview-origin> [--app <name>] [--campaign-override <absolute-approved-json> [--donation-origin <approved-https-origin>]] [--hackathon-photos <absolute-approved-assets-dir>]';
if (!ref || !outInput || !exactOrigin || !isAbsolute(outInput) || extra.length%2) fail(usage);
const options=new Map();
for(let i=0;i<extra.length;i+=2){
  const [flag,value]=extra.slice(i,i+2);
  if(!['--app','--campaign-override','--donation-origin','--hackathon-photos'].includes(flag)||options.has(flag)||!value||value.startsWith('--')) fail(usage);
  options.set(flag,value);
}
const assetsDir=options.get('--hackathon-photos'), campaignPath=options.get('--campaign-override');
const appOverride=options.get('--app'), donationOrigin=options.get('--donation-origin');
if((assetsDir&&!isAbsolute(assetsDir))||(campaignPath&&!isAbsolute(campaignPath))||
   (assetsDir&&campaignPath)||(donationOrigin&&!campaignPath))fail(usage);
if(appOverride&&!/^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/.test(appOverride))fail('Invalid explicit Amplify app DNS name');
let campaign;
if(campaignPath){
  if(!statSync(campaignPath).isFile() || statSync(campaignPath).size>512000)fail('Invalid or oversized campaign file');
  campaign=validateCampaign(JSON.parse(readFileSync(campaignPath,'utf8')),{donationOrigin});
}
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
for(const path of ['campaign.override.json','.private-photos','private-review','hackathon-demo-assets','.secrets','.env','.env.local','amplify.local.json'])
  if (existsSync(join(out,path))) fail('Unsafe path in reviewed commit: '+path);
if(existsSync(join(out,'migrations'))) fail('Root migrations already exist; review migration ordering before continuing');
const parseJsonc = source => JSON.parse(source.replace(/"(?:\\.|[^"\\])*"|\/\*[\s\S]*?\*\/|\/\/[^\r\n]*/g, match=>match.startsWith('"')?match:''));
const project = parseJsonc(readFileSync(join(out,'amplify.jsonc'),'utf8'));
if(project.backend || project.env?.preview?.backend || project.env?.production?.backend)
  fail('Existing backend configuration in source; do not replace it');
if(project.deploy?.output_directory!=='dist' || !project.deploy?.install || !project.deploy?.build)
  fail('Unexpected frontend build configuration');
if(appOverride)project.name=appOverride;
if(!origin.hostname.endsWith('--'+project.name+'.amplify.app'))
  fail('Preview hostname does not belong to the selected Amplify app');
if(campaign){
  writeFileSync(join(out,'campaign.override.json'), JSON.stringify(campaign,null,2)+'\n', {flag:'wx'});
  // Amplify honors both ignore files. Permit just this reviewed payload in
  // the isolated archive without ever modifying the source ignore rules.
  for(const file of ['.gitignore','.amplifyignore']){
    const path=join(out,file);
    if(!existsSync(path))continue;
    const rules=readFileSync(path,'utf8').split(/\r?\n/)
      .filter(line=>!['/campaign.override.json','campaign.override.json','!/campaign.override.json'].includes(line.trim()));
    writeFileSync(path,rules.join('\n').trimEnd()+'\n!/campaign.override.json\n');
  }
}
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
  // Only the reviewed IDs may leave the isolated archive. Keep all other
  // assets blocked, even if more files appear in this directory before upload.
  for(const file of ['.gitignore','.amplifyignore']){
    const path=join(out,file);
    const source=existsSync(path)?readFileSync(path,'utf8').trimEnd():'';
    const rules=['!/hackathon-demo-assets/','/hackathon-demo-assets/*',
      ...ids.map(id=>'!/hackathon-demo-assets/'+id+'.webp')];
    writeFileSync(path,[source,...rules,''].join('\n'));
  }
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
  ['backend/pack-roster-v4.sql','20261209002000_pawprints_pack_roster_v4.sql','a955109f5172cbcc4a89bb7651c3fff704dba68a714255fb00718b3d684b6ca0'],
  ['backend/creator-workspace-v5.sql','20261209020000_pawprints_creator_workspace_v5.sql','2d028ae331fe10aeb95bfc3bc00065381185e12dc57350812ab7114330dbd21f'],
  ['backend/creator-earlier-stories-v6.sql','20261209021000_pawprints_creator_earlier_stories_v6.sql','819a63d9f38c95985622039f7cb749e26975a91491075fe59f080119080e90d9'],
];
const migrations=expected.map(([source,migration,wanted])=>{
  const sql=readFileSync(join(out,source));
  const sha=createHash('sha256').update(sql).digest('hex');
  if(sha!==wanted)fail('Migration bytes differ from the reviewed identity: '+migration);
  writeFileSync(join(out,'migrations',migration),sql,{flag:'wx'});
  return {migration,sha};
});
const manifest={commit,...migrations[0],migrations,app:project.name,environment:'preview',origin:origin.origin,...(photoCount?{photoCount}:{}),...(campaign?{campaignId:campaign.id,campaignSha:createHash('sha256').update(readFileSync(join(out,'campaign.override.json'))).digest('hex')}:{})};
writeFileSync(join(out,'preview-stage.json'),JSON.stringify(manifest,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({out,...manifest},null,2));
