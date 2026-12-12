import {mkdirSync,readFileSync,writeFileSync,rmSync,existsSync} from 'node:fs';
import {resolve} from 'node:path';
import {validateCampaign} from './campaign-validate.mjs';
const privatePhotos=process.argv.includes('--private-photos'), hackathonPhotos=process.argv.includes('--hackathon-photos');
if(privatePhotos&&hackathonPhotos)throw new Error('Choose one photo build.');
const photoMode=privatePhotos||hackathonPhotos, out=resolve(privatePhotos?'private-review':'dist');
// A published series keeps its case IDs and print order when the daily feed refreshes.
const edition='data/care-pack-edition.json';
const data=JSON.parse(readFileSync(existsSync(edition)?edition:'data/appeals.json','utf8'));
const baseCampaign={
  id:'care-pack-2026-12',title:'The Care Pack',charityName:'BC SPCA',
  sourceOrigin:'https://medical.spca.bc.ca',donationUrl:'https://bcspca.donorsupport.co/-/XSQEKDUZ',
  startsAt:'2026-12-08T00:00:00-08:00',endsAt:'2026-12-18T00:00:00-08:00',timeZone:'America/Vancouver'
};
const override=process.env.PAW_CAMPAIGN_FILE||(existsSync('campaign.override.json')?'campaign.override.json':'');
let campaign=baseCampaign;
if(override){
  if(photoMode)throw new Error('The nine-photo BC SPCA fixture cannot be applied to a different charity.');
  const raw=JSON.parse(readFileSync(override,'utf8'));
  const c=validateCampaign(raw,{donationOrigin:raw.donationUrl?new URL(raw.donationUrl).origin:undefined});
  const {rows,schema,...settings}=c;
  campaign={...settings,timeZone:'UTC',portable:true};
  data.rows=rows;
  delete data.checked;
}
data.campaign=campaign;
const ids=data.rows.map(row=>String(row.id));
if(ids.length<5||new Set(ids).size!==ids.length)throw new Error('The edition needs at least five distinct case IDs.');
data.photoMode=photoMode;
const notes = {
 '1613':'Figaro needed treatment for burns after an accident. The appeal describes his care and recovery.',
 '1606':'Dorthea came into care with an infection while nursing five newborn kittens.',
 '1601':'BC SPCA took in 19 cats and kittens over several days from one property.',
 '1596':'Spot and nine other dogs came into care after living outdoors.',
 '1574':'Fluffy’s guardians reached out when they couldn’t provide the urgent care she needed. Her appeal follows the treatment of an abscess.'
};
for(const row of data.rows){
  // No implicit photo fallback. The default build never packages photo bytes,
  // even if an imported row already contains an embedded private photo.
  delete row.photo;
  delete row.photoUrl;
  if(photoMode){
    if(!/^\d+$/.test(String(row.id)))throw new Error('Invalid private photo case ID');
    const bytes=readFileSync((hackathonPhotos?'hackathon-demo-assets':'.private-photos')+'/'+row.id+'.webp');
    if(bytes.toString('ascii',0,4)!=='RIFF'||bytes.toString('ascii',8,12)!=='WEBP')throw new Error('Expected WebP for case '+row.id);
    row.photo='data:image/webp;base64,'+bytes.toString('base64');
  }
  row.isExcerpt=!override&&(photoMode||!notes[row.id]);
  if(!override&&!row.isExcerpt)row.story=notes[row.id];
}
const escape=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const neutralMark='<svg viewBox="0 0 40 40" aria-hidden="true"><rect x="10" y="6" width="21" height="28" rx="4" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M11 24 17 19l4 4 5-8 4 4v10H11Z" fill="currentColor"/><circle cx="17" cy="14" r="2" fill="currentColor"/></svg>';
let template=readFileSync('src/template.html','utf8');
if(override)template=template.replace('<body>', '<body data-portable>').replace(/(<(?:a class="logo"|span class="rip-ghost-wrapper"|div id="pack")[^>]*>.*?)<svg\b.*?<\/svg>/gs,(_,before)=>before+neutralMark);
let html=template
 .replaceAll('__BRAND__',()=>escape(override?campaign.charityName:'Pawprints'))
 .replaceAll('__PREVIEW_LABEL__',()=>escape(override?'Sealed pack and two sample cards':'The sealed Care Pack and two sample cards'))
 .replaceAll('__PACK_LINE_1__',()=>override?'STORY':'THE')
 .replaceAll('__PACK_LINE_2__',()=>override?'PACK':'CARE PACK')
 .replaceAll('__PACK_CAPTION__',()=>override?'FIVE STORIES':'FIVE ANIMAL STORIES')
 .replaceAll('__RIP_LABEL__',()=>escape(override?campaign.title:'THE CARE PACK / CAMPAIGN 01'))
 .replaceAll('__RECAP_LABEL__',()=>escape(override?campaign.title:'THE CARE PACK · 01'))
 .replaceAll('__TRAY_PROMPT__',()=>override?'Choose one from your tray to discover the stories inside.':'Choose one from your tray to meet the animals inside.')
 .replaceAll('__TITLE__',()=>escape(campaign.title))
 .replaceAll('__CHARITY_NAME__',()=>escape(campaign.charityName))
 .replaceAll('__DONATION_LINK__',()=>campaign.donationUrl?'href="'+escape(campaign.donationUrl)+'"':'hidden')
 .replace('__DATA__',()=>JSON.stringify(data).replaceAll('<','\\u003c'))
 .replace('__STYLE__',()=>['style','shop','account','routes','creator','rip3d','creator','sanctuary'].filter(n=>existsSync('src/'+n+'.css')).map(n=>readFileSync('src/'+n+'.css','utf8')).join('\n'))
 .replace('__APP__',()=>"window.pawCampaignConfig=Object.freeze(JSON.parse(document.querySelector('#story-data').textContent).campaign);\n"+['sanctuary','prints','app','campaign','shop','account','routes','creator'].map(n=>readFileSync('src/'+n+'.js','utf8')).join('\n'));
mkdirSync(out,{recursive:true});
if (existsSync('src/rip3d.mjs')) {
  const {build}=await import('esbuild');
  const renderer=await build({entryPoints:['src/rip3d.mjs'],bundle:true,platform:'browser',target:['es2020'],format:'iife',minify:true,write:false,legalComments:'inline'});
  if(privatePhotos){
    const js=renderer.outputFiles[0].text.replace(/<\/script/gi,'<\\/script');
    html=html.replace('</body>',()=>'<script>'+js+'</script></body>');
  } else {
    writeFileSync(out+'/rip3d.js',renderer.outputFiles[0].text);
    html=html.replace('</body>','<script defer src="./rip3d.js"></script></body>');
  }
}
const backendUrl=process.env.AMPLIFY_BACKEND_URL;
const publicKey=process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY;
// AWS injects a branch publishable key as a compact JWS. The gateway
// verifies the signature; this build-time check prevents shipping a secret
// key or bearer token when an environment variable is set incorrectly.
function isPublishableKey(value){
  if(/^hpk_v1\.[A-Za-z0-9_-]{12,4096}$/.test(value))return true;
  if(value.length>4096||!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(value))return false;
  const [header,payload]=value.split('.');
  try{
    const h=JSON.parse(Buffer.from(header,'base64url').toString('utf8'));
    const p=JSON.parse(Buffer.from(payload,'base64url').toString('utf8'));
    return h?.alg==='HS256'&&h?.kid==='amplifygen3-apikey-hmac-v1'&&
      p?.['https://amplifygen3.aws/claims/apikey_type']==='publishable';
  }catch{return false;}
}
const accountPath=out+'/account-bootstrap.js';
if (!privatePhotos && (backendUrl || publicKey)) {
  if(!backendUrl || !publicKey) throw new Error('Amplify Account configuration is incomplete.');
  const u=new URL(backendUrl);
  if(u.protocol!=='https:' || u.username || u.password) throw new Error('Invalid Amplify Account HTTPS URL');
  if(!isPublishableKey(publicKey)) throw new Error('Unexpected Amplify publishable key format');
  const {build}=await import('esbuild');
  await build({entryPoints:['src/account-bootstrap.mjs'],outfile:accountPath,platform:'browser',bundle:true,format:'iife',minify:true,define:{
    __PAW_PUBLIC_BACKEND_URL__:JSON.stringify(backendUrl),__PAW_PUBLIC_BACKEND_KEY__:JSON.stringify(publicKey)
  }});
  html=html.replace('</body>','<script defer src="./account-bootstrap.js"></script></body>');
}else rmSync(accountPath,{force:true});
writeFileSync(out+'/index.html',html);
console.log('Built '+out+'/index.html');
