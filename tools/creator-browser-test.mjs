import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PAW_PLAYWRIGHT||'playwright');
const {PGlite}=await import(process.env.PGLITE_MODULE||'@electric-sql/pglite');
const db=await PGlite.create();
const origin='https://framework.test', source='https://care.community-charity.org';
const q=async(sql,args=[]) => (await db.query(sql,args)).rows;
await db.exec("create role anon; create role authenticated; create schema auth; create function auth.uid() returns text language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')$$; grant usage on schema auth to anon,authenticated;");
for(const file of ['campaign-schema.sql','pack-editions-v2.sql','pack-duplicates-v3.sql','pack-roster-v4.sql','creator-workspace-v5.sql','creator-earlier-stories-v6.sql'])await db.exec(await readFile(new URL('../backend/'+file,import.meta.url),'utf8'));
await q('insert into private.creator_workspace(owner_id,source_origin,charity_name) values ($1,$2,$3)',['creator',source,'Community Care']);
const rpcNames=new Set(['creator_workspace_get','creator_workspace_save','creator_workspace_publish','creator_story_update','paw_story_card','paw_story_follow','paw_story_following','paw_story_engage']);
const browser=await chromium.launch({executablePath:process.env.PAW_CHROMIUM||undefined,args:['--disable-gpu']});
const errors=[];
async function pageFor(user,width,url='/'){
 const page=await browser.newPage({viewport:{width,height:width===390?844:768},reducedMotion:'reduce'});
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',route=>{
  const u=new URL(route.request().url());
  if(u.origin!==origin||!['/','/rip3d.js'].includes(u.pathname))return route.abort();
  return route.fulfill({path:resolve('dist',u.pathname==='/'?'index.html':'rip3d.js')});
 });
 await page.exposeFunction('fixtureRpc',async(name,params)=>{
  if(!rpcNames.has(name))return {error:{message:'Unknown fixture RPC'}};
  try {
   return await db.transaction(async tx=>{
    await tx.query("select set_config('request.jwt.claim.sub',$1,true)",[user||'']);
    await tx.exec('set local role '+(user?'authenticated':'anon'));
    const keys=Object.keys(params);
    if(keys.some(k=>!/^p_[a-z_]+$/.test(k)))throw Error('Bad fixture input');
    const result=await tx.query('select public.'+name+'('+keys.map((k,i)=>k+' => $'+(i+1)).join(',')+') as v',keys.map(k=>params[k]));
    return {data:result.rows[0]?.v};
   });
  }catch(e){return {error:{message:e.message,code:e.code}};}
 });
 await page.addInitScript(user=>{
  window.addEventListener('DOMContentLoaded',()=>{
   window.pawAccount.snapshot=()=>({signedIn:!!user,userId:user});
   window.pawprintsBackend={rpc:(name,params={})=>window.fixtureRpc(name,params)};
   window.dispatchEvent(new Event('paw:backend-ready'));
  });
 },user);
 await page.goto(origin+url);
 return page;
}
const date=delta=>new Date(Math.floor(Date.now()/60000)*60000+delta).toISOString().slice(0,16);
const cards=Array.from({length:5},(_,i)=>({title:'Community story '+i,story:'The neighborhood is building a shared garden.',source_url:source+'/stories/'+i,evidence_quote:'The neighborhood is building a shared garden.'}));
const evidence=(rows)=>({name:'evidence.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({schema:'pawprints.pack.v1',title:'Community garden pack',source_root:source+'/',cards:rows}))});
try {
 const guest=await pageFor(null,390,'/#creator');
 await guest.getByText('Sign in with your creator account').waitFor();
 assert.equal(await guest.locator('#creator-link').isHidden(),true);
 await guest.close();
 const other=await pageFor('other',1366,'/#creator');
 await other.getByText('Creator access is not assigned').waitFor();
 assert.equal(await other.locator('#creator-workspace').isHidden(),true);
 await other.close();
 const creator=await pageFor('creator',1366,'/#creator');
 await creator.getByRole('heading',{name:'Community Care'}).waitFor();
 assert.ok((await creator.locator('.creator-intro').boundingBox()).width>850,'Creator should use the whole desktop layout');
 await creator.locator('#creator-file').setInputFiles(evidence(cards));
 assert.equal(await creator.locator('#creator-cards article').count(),5);
 await creator.locator('#creator-start').fill(date(-60000));
 await creator.locator('#creator-end').fill(date(9*86400000));
 for(const box of await creator.getByRole('checkbox',{name:'I checked this story',exact:true}).all())await box.check();
 await creator.locator('[data-row="0"] select').selectOption('foil');
 assert.match(await creator.locator('#creator-odds').innerText(),/Holographic 20%/);
 await creator.getByRole('button',{name:'Save draft'}).click();
 await creator.getByText('Draft saved.').waitFor();
 const phone=await pageFor('creator',390,'/#creator');
 await phone.getByRole('heading',{name:'Community Care'}).waitFor();
 assert.equal(await phone.locator('#creator-title').inputValue(),'Community garden pack');
 assert.equal(await phone.evaluate(()=>document.documentElement.scrollWidth===innerWidth),true);
 await phone.getByRole('button',{name:'Preview pack',exact:true}).click();
 const preview=phone.locator('#creator-pack-preview');
 assert.ok(await preview.isVisible());
 await preview.getByRole('button',{name:'Open preview pack'}).click();
 for(let i=0;i<4;i++)await preview.getByRole('button',{name:'Reveal next card'}).click();
 await preview.getByRole('button',{name:'See all five'}).click();
 assert.equal(await preview.locator('img').count(),5);
 await preview.getByRole('button',{name:'Done'}).click();
 await phone.getByRole('button',{name:'Publish demo edition',exact:true}).click();
 await phone.locator('#creator-publish-confirm').getByRole('button',{name:'Publish demo edition'}).click();
 await phone.getByText('Edition published.').waitFor();
 const [c]=await q('select campaign_id,card_id from public.campaign_cards where source_url=$1',[cards[0].source_url]);
 const url='/?edition='+c.campaign_id+'&card='+c.card_id;
 const player=await pageFor('reader',390,url);
 await player.getByRole('heading',{name:'Community story 0'}).waitFor();
 await player.getByRole('button',{name:'Follow this story'}).click();
 await player.getByRole('button',{name:'Following story'}).waitFor();
 const earlierCard=await player.locator('#detail .printed img').getAttribute('src');
 const successor={...cards[0],title:'A new garden story',source_url:source+'/stories/new'};
 await phone.locator('#creator-file').setInputFiles(evidence([successor]));
 await phone.locator('[data-row="5"] [data-field=approved]').check();
 await phone.locator('[data-row="0"] .creator-retire').click();
 await phone.locator('#creator-title').fill('Community garden pack II');
 await phone.locator('#creator-start').fill(date(9*86400000));
 await phone.locator('#creator-end').fill(date(18*86400000));
 await phone.getByRole('button',{name:'Publish demo edition',exact:true}).click();
 await phone.locator('#creator-publish-confirm').getByRole('button',{name:'Publish demo edition'}).click();
 await phone.getByText('Edition published.').waitFor();
 assert.equal(await phone.locator('#creator-story-select optgroup[label="Earlier stories"] option').count(),1);
 assert.equal(await phone.locator('#creator-story-select optgroup[label="Earlier stories"] option').first().textContent(),cards[0].title);
 const retired=await q('select count(*)::int n from public.campaign_cards c join public.campaigns e on e.id=c.campaign_id where e.title=$1 and c.source_url=$2',['Community garden pack II',cards[0].source_url]);
 assert.equal(retired[0].n,0);
 await phone.locator('#creator-file').setInputFiles(evidence([{...cards[0],story:'The garden’s first planting is complete.',evidence_quote:'The garden’s first planting is complete.'}]));
 await phone.locator('#creator-story-select').selectOption(cards[0].source_url);
 await phone.getByRole('button',{name:'Use draft update'}).click();
 await phone.locator('#creator-update-checked').check();
 await phone.getByRole('button',{name:'Publish story update'}).click();
 await phone.getByText('Story update published.').waitFor();
 const desktop=await pageFor('reader',1366,url);
 await desktop.getByText('Story update: The garden’s first planting is complete.').waitFor();
 assert.equal(await desktop.locator('#detail .printed img').getAttribute('src'),earlierCard);
 await desktop.getByRole('button',{name:'Close story'}).click();
 await desktop.evaluate(()=>window.pawRoutes.go('collection'));
 await desktop.getByRole('button',{name:'Followed stories'}).click();
 await desktop.locator('#follow-list').getByText('The garden’s first planting is complete.').waitFor();
 const shared=await pageFor(null,390,url);
 await shared.getByRole('heading',{name:'Community story 0'}).waitFor();
 await shared.getByText('Story update: The garden’s first planting is complete.').waitFor();
 assert.equal(await shared.getByRole('button',{name:'Follow this story'}).count(),0);
 assert.deepEqual(errors,[]);
 if(process.env.PAW_CREATOR_SHOT){await creator.reload();await creator.getByRole('heading',{name:'Community Care'}).waitFor();await creator.screenshot({path:process.env.PAW_CREATOR_SHOT});}
 console.log('Browser (desktop/mobile, real Postgres test RPCs): creator gate, evidence import, saved draft, odds, private five-card preview, publication, follow on phone, and the same update on desktop and a public deep link.');
} finally {await browser.close();await db.close();}
