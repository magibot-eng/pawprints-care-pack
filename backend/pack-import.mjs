#!/usr/bin/env node
/* Offline operator tool. Validates a separate approval artifact and prints SQL.
 * No database/PostgREST/AWS client, no image redistribution, no payment path. */
import {createHash} from 'node:crypto';
import {readFile,stat} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {isIP} from 'node:net';

const PACK_SCHEMA='pawprints.pack.v1';
const APPROVAL_SCHEMA='pawprints.pack.approval.v1';
const SPCA='https://medical.spca.bc.ca';
const LIMIT=512_000;
const DAY=86_400_000;
const usage='Usage: node backend/pack-import.mjs --draft draft.json --review approval.json --start <ISO timestamp with timezone> --days <7–14> --approve-offline';
const digest=value=>createHash('sha256').update(value).digest('hex');
const isObject=value=>Boolean(value)&&typeof value==='object'&&!Array.isArray(value);
const fail=message=>{throw new Error(message);};
const ensure=(condition,message)=>{if(!condition)fail(message);};
function parseSource(value,label) {
  ensure(typeof value==='string'&&value.length<=2048&&!/[\\\s\p{Cc}\p{Cf}\p{Cs}]/u.test(value),`${label} must be a canonical public HTTPS URL.`);
  let url;
  try { url=new URL(value); } catch { fail(`${label} must be a canonical public HTTPS URL.`); }
  const host=url.hostname;
  const validHost=host.length<=253&&!isIP(host)&&/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]$/.test(host)&&!/\.(?:local|localhost|internal|test|invalid|example|onion|home|lan)$/i.test(host);
  ensure(url.protocol==='https:'&&validHost&&!url.username&&!url.password&&!url.port&&!url.hash&&url.href===value&&!value.endsWith('?'),`${label} must be a canonical public HTTPS URL.`);
  ensure(!url.pathname.includes('//')&&!/%(?:00|2f|5c)/i.test(url.pathname),`${label} contains an ambiguous URL path.`);
  const dedupe=new URL(url);
  for(const key of [...dedupe.searchParams.keys()])if(/^(utm_|fbclid$|gclid$|msclkid$|mc_)/i.test(key))dedupe.searchParams.delete(key);
  dedupe.searchParams.sort();
  dedupe.pathname=dedupe.pathname.replace(/\/+$/,'')||'/';
  const unescapeUnreserved=t=>t.replace(/%([a-f0-9]{2})/ig,(m,c)=>{const x=String.fromCharCode(parseInt(c,16));return /^[a-z0-9._~-]$/i.test(x)?x:m.toUpperCase();});
  return {url,key:unescapeUnreserved(dedupe.href)};
}

function immutableId(...parts) {
  const bytes=createHash('sha256').update(JSON.stringify(['pawprints.approved-pack.v1',...parts])).digest().subarray(0,16);
  bytes[6]=(bytes[6]&0x0f)|0x80; // custom SHA-256 UUID, RFC 9562 version 8
  bytes[8]=(bytes[8]&0x3f)|0x80;
  const h=bytes.toString('hex');
  return [h.slice(0,8),h.slice(8,12),h.slice(12,16),h.slice(16,20),h.slice(20)].join('-');
}
function iso(value,label) {
  const m=typeof value==='string'&&/^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)(?::(\d\d)(?:\.(\d{1,6}))?)?(Z|([+-])(\d\d):(\d\d))$/.exec(value);
  ensure(m,`${label} needs an ISO date and time with explicit timezone.`);
  const [,Y,M,D,H,N,S='00',fraction='',zone,,ZH='00',ZM='00']=m;
  ensure(+Y>=1970&&+M>=1&&+M<=12&&+D>=1&&+D<=31&&+H<24&&+N<60&&+S<60&&+ZH<=14&&+ZM<60&&(+ZH!==14||+ZM===0),`${label} is not a valid date/time.`);
  const d=new Date(Date.UTC(+Y,+M-1,+D,+H,+N,+S));
  ensure(d.getUTCMonth()===+M-1&&d.getUTCDate()===+D,`${label} has a nonexistent calendar day.`);
  return new Date(`${Y}-${M}-${D}T${H}:${N}:${S}.${fraction.padEnd(3,'0').slice(0,3)}${zone}`).toISOString();
}
function cleanEditorial(value,label,min,max){
  ensure(typeof value==='string'&&!/[\p{Cf}\p{Cs}\p{Cc}]/u.test(value.replace(/[\n\r\t]/g,'')),`${label} must be plain text.`);
  const text=value.normalize('NFC').trim().replace(/\s+/gu,' ');
  const n=Array.from(text).length;
  ensure(n>=min&&n<=max,`${label} must have ${min}–${max} characters.`);
  ensure(!/<[^>]*>|https?:\/\/|\b(?:www\.|donate\s+now|tax\s+receipt|guaranteed\s+(?:funding|donation)|(?:USD|CAD|GBP|EUR)\s*\d)\b|[$€£¥]\s*\d/i.test(text),`${label} may not include markup, links, amounts or donation promises.`);
  return text;
}
function parseRecord(bytes,label) {
  ensure(Buffer.isBuffer(bytes)&&bytes.byteLength<=LIMIT,`${label} must be a local JSON file under ${LIMIT} bytes.`);
  let value;
  try { value=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes)); } catch { fail(`${label} is not valid UTF-8 JSON.`); }
  ensure(isObject(value),`${label} must be a JSON object.`);
  return value;
}
/** Returns only deliberately approved editorial text plus verified link/provenance metadata. */
export function preparePack({draftBytes,reviewBytes,start,days,approvedOffline=false}) {
  ensure(approvedOffline===true,'Explicit --approve-offline required; no publication SQL was produced.');
  ensure(Number.isInteger(days)&&days>=7&&days<=14,'Campaign duration must be an integer from 7 to 14 days.');
  const begins=iso(start,'Campaign start');
  const endDate=new Date(Date.parse(begins)+days*DAY);
  ensure(endDate.getUTCFullYear()<=9999,'Campaign end falls outside the supported range.');
  const ends=endDate.toISOString();
  const draft=parseRecord(draftBytes,'Draft');
  const review=parseRecord(reviewBytes,'Approval');
  ensure(draft.schema===PACK_SCHEMA&&draft.status==='review_required','Expected an unpublished pawprints.pack.v1 review draft.');
  ensure(review.schema===APPROVAL_SCHEMA&&review.approved===true,'Approval must use pawprints.pack.approval.v1 with approved: true.');
  ensure(review.draft_sha256===digest(draftBytes),'Approval does not match these draft bytes. Review the current draft again.');
  const root=parseSource(draft.source_root,'Draft source root');
  ensure(Array.isArray(draft.cards)&&draft.cards.length===5&&Array.isArray(review.cards)&&review.cards.length===5,'Exactly five draft cards and five individual approvals are required.');
  const checked=iso(draft.retrieved_at,'Source check');
  ensure(Date.parse(checked)<=Date.parse(begins),'Campaign start must not predate the dated source snapshot.');
  const title=cleanEditorial(review.title,'Approved campaign title',4,120);
  const approvalById=new Map();
  for(const approval of review.cards) {
    ensure(isObject(approval)&&approval.approved===true&&typeof approval.draft_card_id==='string'&&/^[a-f0-9]{14}$/.test(approval.draft_card_id),'Every approval must explicitly name its draft_card_id and set approved: true.');
    ensure(!approvalById.has(approval.draft_card_id),'A draft card was approved more than once.');
    approvalById.set(approval.draft_card_id,approval);
  }
  const seen=new Set();
  const records=draft.cards.map((card,i)=>{
    ensure(isObject(card),`Draft card ${i+1} is invalid.`);
    const source=parseSource(card.source_url,`Draft card ${i+1} source`);
    ensure(source.url.pathname!=='/'||source.url.search,`Draft card ${i+1} source must link to a specific story, not a homepage.`);
    ensure(source.url.origin===root.url.origin,`Draft card ${i+1} source must stay on the draft origin.`);
    ensure(!seen.has(source.key),'All five sources must be distinct.');
    seen.add(source.key);
    ensure(card.id===digest(card.source_url).slice(0,14),`Draft card ${i+1} ID does not match its source.`);
    const nativeCase=source.url.origin===SPCA&&source.url.search===''?/^\/animal\/([1-9]\d{0,11})\/$/.exec(source.url.pathname)?.[1]:null;
    const caseId=nativeCase||card.id;
    const approval=approvalById.get(card.id);
    ensure(approval&&approval.source_url===card.source_url,`Draft card ${i+1} needs its own approval with the exact canonical source URL.`);
    const finish=approval.finish??'standard';
    ensure(['standard','foil','gold'].includes(finish),`Approved card ${i+1} finish is not supported.`);
    return {caseId,sourceUrl:card.source_url,sourceCheckedAt:checked,title:cleanEditorial(approval.title,`Approved card ${i+1} title`,2,120),story:cleanEditorial(approval.story,`Approved card ${i+1} story`,12,900),finish};
  });
  records.sort((a,b)=>a.sourceUrl.localeCompare(b.sourceUrl,'en'));
  const id=immutableId('campaign',begins,ends,records.map(card=>card.sourceUrl));
  return {id,title,begins,ends,sourceOrigin:root.url.origin,cards:records.map(card=>({...card,id:immutableId('card',id,card.sourceUrl)}))};
}
/* All imported text is encoded as base64, so it cannot change query boundaries
 * under any Postgres string setting. Only constants and identifiers are raw SQL. */
const lit=value=>`convert_from(decode('${Buffer.from(value,'utf8').toString('base64')}', 'base64'), 'UTF8')`;
export function makeSQL(input) {
  const pack=preparePack(input);
  const rowArgs=pack.cards.map(card=>[
    lit(pack.id)+'::uuid',lit(card.id)+'::uuid',lit(card.caseId),lit(card.sourceUrl),lit(card.sourceCheckedAt)+'::timestamptz',
    lit(card.title),lit(card.story),lit(card.finish),
  ]);
  return `-- Offline approval artifact. Review before applying as campaign operator.
-- No SQL was executed by the importer; no payments or images are included.
-- Values are UTF-8/base64 literals; approval JSON is the human-readable source.
begin;
set local timezone = 'UTC';
insert into public.campaigns (id,title,starts_at,ends_at,source_origin)
values (${lit(pack.id)}::uuid, ${lit(pack.title)}, ${lit(pack.begins)}::timestamptz, ${lit(pack.ends)}::timestamptz, ${lit(pack.sourceOrigin)});
insert into public.campaign_cards (campaign_id,card_id,source_case_id,source_url,source_checked_at,pet_name,approved_story,finish)
values
${rowArgs.map(args=>'  ('+args.join(', ')+')').join(',\n')};
-- DB publication guard requires a complete immutable five-card campaign.
update public.campaigns set published = true where id = ${lit(pack.id)}::uuid;
commit;
`;
}
function argumentsFrom(argv) {
  if(argv.length===1&&argv[0]==='--help')return {help:true};
  const opts={};
  const values=new Map([['--draft','draft'],['--review','review'],['--start','start'],['--days','days']]);
  for(let i=0;i<argv.length;i++) {
    const arg=argv[i];
    if(arg==='--approve-offline') {
      ensure(!opts.approvedOffline,'Duplicate --approve-offline.');
      opts.approvedOffline=true;
    } else {
      const name=values.get(arg);
      ensure(name&&!(name in opts)&&argv[i+1]&&!argv[i+1].startsWith('--'),usage);
      opts[name]=argv[++i];
    }
  }
  ensure(opts.approvedOffline,'Explicit --approve-offline required; no publication SQL was produced.');
  ensure(opts.draft&&opts.review&&opts.start&&/^(7|8|9|1[0-4])$/.test(opts.days),usage);
  opts.days=Number(opts.days);
  return opts;
}
async function localJSON(path){
  const file=await stat(path);
  ensure(file.isFile()&&file.size<=LIMIT,'Draft and review must be local JSON files under 512 KB.');
  return readFile(path);
}
async function cli(argv){
  const opts=argumentsFrom(argv);
  if(opts.help){
    console.log(usage+'\n\nApproval JSON: schema=pawprints.pack.approval.v1, approved=true, draft_sha256 (exact draft bytes), title, and exactly five cards. Each card must provide draft_card_id, exact source_url, approved=true, title, story and optional finish. The operator checks the original source and writes or explicitly signs off on each title and story. Output is SQL to stdout only; nothing is applied or published.');
    return;
  }
  const [draftBytes,reviewBytes]=await Promise.all([localJSON(opts.draft),localJSON(opts.review)]);
  process.stdout.write(makeSQL({...opts,draftBytes,reviewBytes}));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href) {
  cli(process.argv.slice(2)).catch(error=>{console.error('Pack import refused: '+error.message);process.exitCode=1;});
}
