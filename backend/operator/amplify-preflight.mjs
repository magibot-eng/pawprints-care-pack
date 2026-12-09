/* Offline-only handoff. No AWS client, credentials, source/Bedrock request,
 * subprocess or DB connection. A separate approved operator runs the command. */
import {createHash} from 'node:crypto';
import {constants} from 'node:fs';
import {open,lstat} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {makeV2,prepareEditionV2} from './import-v2.mjs';
const limit=512_000;
const expected=['original-draft.json','selected-draft.json','approval.json','offline.sql'];
const hex=x=>createHash('sha256').update(x).digest('hex');
const plainStats=async p=>{const s=await lstat(p);return !s.isSymbolicLink()&&s;};
async function readRegular(folder,name){
  const path=join(folder,name), handle=await open(path,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
  try {
    const before=await handle.stat();
    if(!before.isFile()||before.size>limit)throw Error('Invalid or oversized '+name+'.');
    const b=Buffer.alloc(before.size+1);
    let used=0;
    while(used<b.length){const {bytesRead}=await handle.read(b,used,b.length-used,used);if(!bytesRead)break;used+=bytesRead;}
    if(used!==before.size)throw Error(name+' changed during preflight.');
    return b.subarray(0,used);
  }finally{await handle.close();}
}
function json(b){return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(b));}
function sha(x){return typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);}
function literal(x){return "'"+x.replaceAll("'","'\"'\"'")+"'";}
function identifier(x,regex,name){if(typeof x!=='string'||!regex.test(x))throw Error('Invalid '+name+'.');return x;}
export async function readReviewedEdition(folder){
  const dir=resolve(folder);
  if(!(await plainStats(dir))?.isDirectory?.())throw Error('Use an ordinary private review directory.');
  const manifest=json(await readRegular(dir,'manifest.json'));
  if(manifest?.schema!=='pawprints.operator.export.v1'||manifest.source_use!=='operator-declared-authorized'
   ||!['no-assets','permission-obtained'].includes(manifest.asset_rights)
   ||(manifest.asset_rights==='permission-obtained'&&!(typeof manifest.rights_evidence==='string'&&manifest.rights_evidence.trim().length>=8)))
    throw Error('Source and asset-rights declarations are required.');
  if(!manifest.artifacts||Object.keys(manifest.artifacts).length!==expected.length)throw Error('Invalid archive manifest.');
  const docs={};
  for(const name of expected){
    docs[name]=await readRegular(dir,name);
    if(!sha(manifest.artifacts[name])||manifest.artifacts[name]!==hex(docs[name]))throw Error(name+' does not match the manifest hash. Review again.');
  }
  if(manifest.original_draft_sha256!==hex(docs['original-draft.json']))throw Error('Unmatched original draft hash.');
  const original=json(docs['original-draft.json']),draft=json(docs['selected-draft.json']);
  if(original.schema!==draft.schema||original.source_root!==draft.source_root||original.retrieved_at!==draft.retrieved_at||
     !Array.isArray(original.cards)||!Array.isArray(draft.cards)||draft.cards.some(x=>!original.cards.some(y=>JSON.stringify(x)===JSON.stringify(y))))
    throw Error('Exact selected evidence is missing from the original draft.');
  const input={draftBytes:docs['selected-draft.json'],reviewBytes:docs['approval.json'],
    start:manifest.campaign_start,days:manifest.duration_days,approvedOffline:true};
  const generated=makeV2(input);
  if(!Buffer.from(generated).equals(docs['offline.sql']))throw Error('SQL differs from a fresh regeneration of the approved edition.');
  return {dir,manifest,edition:prepareEditionV2(input),sqlSha256:hex(docs['offline.sql'])};
}
export async function preflight(folder,target){
  const {dir,manifest,edition,sqlSha256}=await readReviewedEdition(folder);
  const count=edition.cards.length, variableRoster=target.rosterVersion===4;
  if(!variableRoster&&count!==9)return {status:'hold_offline',reason:'The current V3 order function accepts exactly nine approved stories. Do not seed this archive.',approvedCards:count};
  const app=identifier(target.app,/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/,'app'),region=identifier(target.region,/^[a-z]{2}(?:-[a-z0-9]+)+-\d+$/,'region'),
    deployment=identifier(target.deployment,/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,159}$/,'deployment ID'),
    profile=identifier(target.profile,/^[a-zA-Z0-9_][a-zA-Z0-9_.@-]{0,127}$/,'profile');
  const sqlPath=join(dir,'offline.sql');
  return {status:'ready_for_review',environment:'preview',approvedCards:count,start:manifest.campaign_start,days:manifest.duration_days,sqlSha256,
    target:{app,region,deployment,profile},note:'No command executed. Verify the target is on '+(variableRoster?'V4':'V3')+', the source catalog is compatible and the schedule does not overlap. Obtain approval before seeding.',
    previewSeedCommand:['aws','amplifygen3','backend','seed','--app',app,'--env','preview','--deployment-id',deployment,'--file',sqlPath,'--profile',profile,'--region',region].map(literal).join(' ')};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const [folder,app,deployment,profile,region,mode,...extra]=process.argv.slice(2);
  if(!folder||!app||!deployment||!profile||!region||extra.length||(mode&&mode!=='--v4')){
    console.error('Usage: node backend/operator/amplify-preflight.mjs <review-folder> <app> <preview-deployment-id> <profile> <region> [--v4]');process.exitCode=1;
  }else try{
    const r=await preflight(folder,{app,deployment,profile,region,rosterVersion:mode==='--v4'?4:3});console.log(JSON.stringify(r,null,2));
    if(r.status==='hold_offline')process.exitCode=2;
  }catch(e){console.error('Preflight refused: '+e.message);process.exitCode=1;}
}
