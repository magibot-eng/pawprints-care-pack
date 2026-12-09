/* Offline V2 edition adapter. Reuse V1's exact URL/editorial/approval checks,
 * while leaving V1's five-card semantics and APIs unchanged. Never executes SQL. */
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {preparePack} from '../pack-import.mjs';
const hash=x=>createHash('sha256').update(x).digest('hex');
const bytes=x=>Buffer.from(JSON.stringify(x));
const lit=x=>`convert_from(decode('${Buffer.from(x,'utf8').toString('base64')}', 'base64'), 'UTF8')`;
function uuid(...parts){const b=createHash('sha256').update(JSON.stringify(parts)).digest().subarray(0,16);b[6]=(b[6]&15)|128;b[8]=(b[8]&63)|128;const h=b.toString('hex');return [h.slice(0,8),h.slice(8,12),h.slice(12,16),h.slice(16,20),h.slice(20)].join('-')}
export function prepareEditionV2({draftBytes,reviewBytes,start,days,approvedOffline=false}){
 if(!approvedOffline)throw Error('Explicit approval required.');
 if(draftBytes.length>512000||reviewBytes.length>512000)throw Error('Input too large.');
 const d=JSON.parse(draftBytes),r=JSON.parse(reviewBytes);
 if(!Array.isArray(d.cards)||d.cards.length<5||d.cards.length>12||!Array.isArray(r.cards)||r.cards.length!==d.cards.length)throw Error('V2 requires 5–12 individually approved cards.');
 if(r.draft_sha256!==hash(draftBytes)||r.approved!==true||r.schema!=='pawprints.pack.approval.v1')throw Error('Exact draft approval required.');
 const n=d.cards.length, out=new Map(); let common;
 // Checking all pairs in valid five-card windows retains V1's normalization and
 // cross-origin/duplicate defense even when duplicates occur across batches.
 for(let i=0;i<n;i++)for(let j=i+1;j<n;j++){
   const idx=[i,j];for(let k=0;k<n&&idx.length<5;k++)if(!idx.includes(k))idx.push(k);
   const child={...d,cards:idx.map(x=>d.cards[x])}, childBytes=bytes(child);
   const childReview={...r,draft_sha256:hash(childBytes),cards:idx.map(x=>r.cards[x])};
   const pack=preparePack({draftBytes:childBytes,reviewBytes:bytes(childReview),start,days,approvedOffline:true});
   common??=pack; for(const card of pack.cards)out.set(card.sourceUrl,card);
 }
 if(out.size!==n)throw Error('Every card needs a unique source.');
 const records=[...out.values()].sort((a,b)=>a.sourceUrl.localeCompare(b.sourceUrl,'en'));
 const id=uuid('pawprints.v2.edition',common.begins,common.ends,records.map(c=>c.sourceUrl));
 return {...common,id,cards:records.map(c=>({...c,id:uuid('pawprints.v2.card',id,c.sourceUrl)}))};
}
export function makeV2(input){
 const common=prepareEditionV2(input),{id}=common;
 const rows=common.cards.map(c=>[id,c.id,c.caseId,c.sourceUrl,c.sourceCheckedAt,c.title,c.story,c.finish]);
 const result=`-- Offline V2 edition; reviewed artifact only, SQL is not executed.
begin;
set local timezone = 'UTC';
insert into public.campaigns (id,title,starts_at,ends_at,source_origin,pack_api_version)
values (${lit(id)}::uuid,${lit(common.title)},${lit(common.begins)}::timestamptz,${lit(common.ends)}::timestamptz,${lit(common.sourceOrigin)},2);
insert into public.campaign_cards (campaign_id,card_id,source_case_id,source_url,source_checked_at,pet_name,approved_story,finish) values
${rows.map(r=>' ('+r.map((v,i)=>lit(v)+(i<2?'::uuid':i===4?'::timestamptz':'')).join(', ')+')').join(',\n')};
update public.campaigns set published=true where id=${lit(id)}::uuid;
commit;
`;
 return result;
}
if(process.argv[1]&&import.meta.url===new URL('file://'+process.argv[1]).href){
 const [draft,review,start,days,flag]=process.argv.slice(2);
 if(flag!=='--approve-offline')throw Error('Usage: import-v2.mjs draft approval start days --approve-offline');
 process.stdout.write(makeV2({draftBytes:await readFile(draft),reviewBytes:await readFile(review),start,days:Number(days),approvedOffline:true}));
}
