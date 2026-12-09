import { isIP } from 'node:net';

const daylight=86400000;
const rowKeys=['id','name','species','need','story','tone','url'];
const manifestKeys=['schema','charityName','sourceOrigin','donationUrl','title','startsAt','endsAt','id','rows'];
function fail(message){throw new Error(message);}
function shape(object,allowed,label){
 if(!object||typeof object!=='object'||Array.isArray(object)||Object.keys(object).length!==allowed.length||
   Object.keys(object).some(k=>!allowed.includes(k))) fail('Unexpected '+label+' fields; private evidence and photo fields are not accepted');
}
function plain(value,label,max){
 if(typeof value!=='string'||!value.trim()||value.length>max||/[<>\p{C}]/u.test(value)) fail('Invalid plain '+label);
 return value.trim();
}
function url(value,label,originOnly=false){
 if(typeof value!=='string'||value.length>2048||/[\s\\]/u.test(value)) fail('Invalid '+label);
 const u=new URL(value);
 if(u.protocol!=='https:'||u.username||u.password||u.port||u.hash||
  isIP(u.hostname.replace(/^\[|\]$/g,''))||!/^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9]$/.test(u.hostname)||
  /\.(?:internal|local|localhost|home|lan|test|invalid|example|onion)$/.test(u.hostname)||
  (originOnly&&(u.pathname!=='/'||u.search))) fail('Invalid public HTTPS '+label);
 return u;
}
function timestamp(v){
 if(typeof v!=='string'||!/T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(v)||
  !Number.isFinite(Date.parse(v)))fail('Expected an ISO timestamp with timezone');
 return new Date(v).toISOString();
}
export function validateDonationLink(value,donationOrigin){
 if(value===null){
   if(donationOrigin)fail('No donation URL was provided for the approved origin');
   return null;
 }
 if(!donationOrigin)fail('A separately operator-approved donation origin is required');
 const allowed=url(donationOrigin,'donation origin',true);
 const donate=url(value,'donation URL');
 if(donate.origin!==allowed.origin)fail('Donation URL does not match the approved recipient origin');
 return donate.href;
}
export function validateCampaign(raw,{donationOrigin}={}){
 shape(raw,manifestKeys,'campaign');
 if(raw.schema!=='pawprints.campaign.v1')fail('Unexpected campaign schema');
 const src=url(raw.sourceOrigin,'source origin',true);
 const begins=timestamp(raw.startsAt), ends=timestamp(raw.endsAt), days=(Date.parse(ends)-Date.parse(begins))/daylight;
 if(days<7||days>14)fail('Campaign must last between seven and fourteen days');
 if(!/^[a-zA-Z0-9][a-zA-Z0-9_-]{1,79}$/.test(raw.id)||typeof raw.id!=='string')fail('Invalid campaign id');
 if(!Array.isArray(raw.rows)||raw.rows.length<5||raw.rows.length>200)fail('Campaign needs 5–200 reviewed stories');
 const donationUrl=validateDonationLink(raw.donationUrl,donationOrigin);
 const ids=new Set(), sources=new Set();
 const rows=raw.rows.map(row=>{
   shape(row,rowKeys,'row');
   if(typeof row.id!=='string'||!(/^(?:[0-9]{1,12}|[a-f0-9]{14})$/.test(row.id))||ids.has(row.id))
     fail('Use unique numeric case IDs or normalized 14-hex importer IDs');
   const appeal=url(row.url,'appeal URL');
   if(appeal.origin!==src.origin||appeal.pathname==='/'||sources.has(appeal.href))fail('Duplicate or off-origin appeal');
   if(!['clay','olive','blue','gold','rose'].includes(row.tone))fail('Invalid print tone');
   ids.add(row.id); sources.add(appeal.href);
   return {id:row.id,name:plain(row.name,'name',120),species:plain(row.species,'species',40),need:plain(row.need,'need',80),
    story:plain(row.story,'story',900),tone:row.tone,url:appeal.href};
 });
 return {schema:raw.schema,charityName:plain(raw.charityName,'charity name',80),sourceOrigin:src.origin,donationUrl,
   title:plain(raw.title,'title',120),startsAt:begins,endsAt:ends,id:raw.id,rows};
}
