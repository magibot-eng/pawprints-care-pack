import assert from 'node:assert/strict';
import {execFileSync,spawnSync} from 'node:child_process';
import {cpSync,mkdtempSync,readFileSync,rmSync,symlinkSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';

const dir=mkdtempSync(join(tmpdir(),'pawprints-custom-test-'));
try{
  for(const f of ['data','src','tools/build.mjs','tools/campaign-validate.mjs'])cpSync(f,join(dir,f),{recursive:true});
  symlinkSync(resolve('node_modules'),join(dir,'node_modules'),'dir');
  const rows=Array.from({length:5},(_,i)=>{
    const url='https://example.org/stories/'+(i+1);
    return {id:createHash('sha256').update(url).digest('hex').slice(0,14),url,name:'Story '+(i+1),
      species:'Animal',need:'Community care',story:i===0?'Photo not included. This is a synthetic test.':'An independently reviewed story.',tone:'olive'};
  });
  const manifest={schema:'pawprints.campaign.v1',id:'fixture-winter-2027',charityName:'Example Rescue',title:'Winter Stories',
    startsAt:'2027-02-10T12:00:00Z',endsAt:'2027-02-20T12:00:00Z',sourceOrigin:'https://example.org',
    donationUrl:'https://donate.example.org/official',rows};
  const config=join(dir,'campaign.override.json');
  const write=(v)=>writeFileSync(config,JSON.stringify(v));
  const env={...process.env};for(const k of ['PAW_CAMPAIGN_FILE','AMPLIFY_BACKEND_URL','AMPLIFY_BACKEND_PUBLISHABLE_KEY'])delete env[k];
  const build=()=>execFileSync(process.execPath,['tools/build.mjs','tools/campaign-validate.mjs'],{cwd:dir,env,stdio:'pipe'});
  write(manifest);build();
  let html=readFileSync(join(dir,'dist/index.html'),'utf8');
  let roster=JSON.parse(html.match(/<script type="application\/json" id="story-data">(.*?)<\/script>/s)[1]);
  assert.equal(roster.rows.length,5);
  assert.equal(roster.rows[0].story,rows[0].story);
  assert.equal(roster.campaign.charityName,'Example Rescue');
  assert.match(html,/real Example Rescue stories/);
  for(const pattern of [/<title>Example Rescue • Winter Stories/,/aria-label="Example Rescue home"/,
    /class="wrapper-title">STORY<br>PACK/,/id="recap-label">Winter Stories/,/class="screen-heading rip-heading"><p class="eyebrow">Winter Stories/])
    assert.match(html,pattern);
  assert.doesNotMatch(html.split('<script type="application/json"')[0],/Pawprints|The sealed Care Pack|FIVE ANIMAL STORIES|meet the animals/);
  assert.match(html,/data-charity-donation href="https:\/\/donate\.example\.org\/official"/);
  assert.ok(!/<a[^>]+href="https:\/\/bcspca\.donorsupport\.co|__TITLE__/.test(html),'No baked-in sample donation anchor or title placeholder');
  write({...manifest,donationUrl:null});build();
  html=readFileSync(join(dir,'dist/index.html'),'utf8');
  assert.match(html,/data-charity-donation hidden/);
  for(const bad of [
    {...manifest,donationUrl:'javascript:alert(1)'},
    {...manifest,endsAt:'2027-02-12T12:00:00Z'},
    {...manifest,rows:[{...rows[0],url:'https://other.example.com/evil'},...rows.slice(1)]},
    {...manifest,rows:[rows[0],rows[0],...rows.slice(2)]}
  ]){
    write(bad);
    const r=spawnSync(process.execPath,['tools/build.mjs','tools/campaign-validate.mjs'],{cwd:dir,env});
    assert.notEqual(r.status,0,'Invalid campaign override must fail the build');
  }
  console.log('Portable campaign build verified: links, title, dates, neutral roster and invalid input rejection.');
}finally{rmSync(dir,{recursive:true,force:true});}
