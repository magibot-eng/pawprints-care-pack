/** Offline payment handoff. Never creates a checkout, charges, or contacts a provider. */
import {stat,readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {validateDonationLink} from './campaign-validate.mjs';

const reject=(message)=>{throw new Error(message);};
const own=(record,key)=>Object.prototype.hasOwnProperty.call(record,key);
const record=(value)=>value!==null&&typeof value==='object'&&!Array.isArray(value);
function fields(value,keys,label){
 if(!record(value)||Object.keys(value).length!==keys.length||keys.some(k=>!own(value,k)))reject('Invalid '+label+' fields');
}
function code(value,label,pattern){
 if(typeof value!=='string'||!pattern.test(value))reject('Invalid '+label);
 return value;
}
const cardId=/^(?:[0-9]{1,12}|[a-f0-9]{14})$/;
const publicId=/^[A-Za-z0-9][A-Za-z0-9_-]{1,79}$/;

export function paymentPlan(config={},draw=[]){
 if(!Array.isArray(draw))reject('Invalid card draw');
 const {provider}=config??{};
 if(provider==='demo'){
   fields(config,['provider'],'demo config');
   if(draw.length)reject('Demo does not take card IDs');
   return {provider,mode:'demo',takesPayment:false};
 }
 if(provider==='manual'){
   fields(config,['provider','donationUrl','donationOrigin'],'manual config');
   if(draw.length)reject('Manual checkout does not take card IDs');
   if(typeof config.donationUrl!=='string')reject('Manual checkout requires a donation URL');
   return {provider,mode:'external-link',url:validateDonationLink(config.donationUrl,config.donationOrigin),split:'provider-managed'};
 }
 if(provider==='pledge'){
   fields(config,['provider','fundraiserId','partnerKey','sandbox'],'Pledge config');
   if(draw.length)reject('The Pledge hosted fundraiser uses its configured beneficiaries, not card IDs');
   if(typeof config.sandbox!=='boolean')reject('Pledge sandbox must be true or false');
   const fundraiserId=code(config.fundraiserId,'Pledge fundraiser ID',publicId);
   const partnerKey=code(config.partnerKey,'Pledge public partner key',/^[a-fA-F0-9]{32}$/);
   const origin=config.sandbox?'https://staging.pledge.to':'https://www.pledge.to';
   return {provider,mode:'provider-hosted-widget',sandbox:config.sandbox,split:'provider-managed',
     markup:`<script async src="${origin}/embed/widget.js"></script>\n<div class="plg-donate" data-partner-key="${partnerKey}" data-item-id="${fundraiserId}"></div>`};
 }
 if(provider==='benevity'){
   fields(config,['provider','currencyCode','perCardCents','cardCauses'],'Benevity config');
   if(!['CAD','USD'].includes(config.currencyCode))reject('Specify CAD or USD for the starter');
   if(!Number.isSafeInteger(config.perCardCents)||config.perCardCents<1||config.perCardCents>10000)reject('Invalid cents per card');
   if(!record(config.cardCauses))reject('Expected explicit card-to-cause mappings');
   const mapping=Object.entries(config.cardCauses);
   if(mapping.length<1||mapping.length>200)reject('Expected 1–200 card-to-cause mappings');
   for(const [id,destination] of mapping){
     code(id,'card ID',cardId);
     fields(destination,['causeCode','name'],'cause mapping');
     code(destination.causeCode,'provider cause code',publicId);
     if(typeof destination.name!=='string'||!destination.name.trim()||destination.name.length>100||/[<>\p{C}]/u.test(destination.name))
       reject('Invalid cause name');
   }
   if(draw.length!==5)reject('A pack allocation needs exactly five server-recorded card IDs');
   const lines=new Map();
   for(const value of draw){
     const id=code(value,'card ID',cardId);
     if(!own(config.cardCauses,id))reject('No approved cause mapping for card '+id);
     const {causeCode,name}=config.cardCauses[id];
     const line=lines.get(causeCode)||{causeCode,name,slots:0,amountCents:0};
     if(line.name!==name)reject('Inconsistent disclosure names for the same cause');
     line.slots++;line.amountCents+=config.perCardCents;
     lines.set(causeCode,line);
   }
   const lineItems=[...lines.values()],total=draw.length*config.perCardCents;
   return {provider,mode:'server-allocation-draft',currencyCode:config.currencyCode,total,lineItems,
     allocations:lineItems.map(({causeCode,amountCents})=>({causeCode,amountCents}))};
 }
 reject('Choose demo, manual, pledge, or benevity');
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
    const [file,...draw]=process.argv.slice(2);
    if(!file)reject('Usage: node tools/payment-plan.mjs <config.json> [<card-id> ...]');
    if((await stat(file)).size>150000)reject('Payment config is too large');
    console.log(JSON.stringify(paymentPlan(JSON.parse(await readFile(file,'utf8')),draw),null,2));
 }catch(error){console.error('Checkout plan not prepared: '+error.message);process.exitCode=1;}
}
