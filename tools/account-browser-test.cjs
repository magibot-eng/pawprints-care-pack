/* Requires Playwright + a Chromium binary (PAW_CHROMIUM can override default). No AWS network. */
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const src=fs.readFileSync(new URL('../src/account.js','file://'+__filename),'utf8');
const css=fs.readFileSync(new URL('../src/account.css','file://'+__filename),'utf8');
const fake=String.raw`
const uid='cloud-user', id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0'), campaign=id(14);
const metadata=[1,2,3,4,5].map(i=>({card_id:id(i),campaign_id:campaign,pet_name:'Pet '+i,source_url:'https://medical.spca.bc.ca/animal/'+i+'/',finish:'standard',position:i}));
window.events=[];
window.stats={profile:null,consent:false,attempts:0,issued:false,session:null};
window.pawprintsBackend={
  auth:{
    getSession:async()=>({data:{session:window.stats.session}}),
    emailOtp:{sendVerificationOtp:async arg=>(window.events.push(['requestCode',arg.email]),{data:{}})},
    signIn:{emailOtp:async arg=>{
      if(arg.otp!=='123456')return {error:{code:'INVALID_OTP'}};
      window.stats.session={user:{id:uid,email:arg.email}};
      return {data:{session:window.stats.session}};
    }},
    signOut:async()=>{window.stats.session=null;return {data:{}};}
  },
  from:table=>{
    let write=null; const result=()=>{
      if(write){window.events.push([table,write]);window.stats.profile=write.display_name;return {data:null};}
      if(table==='profiles')return {data:window.stats.profile?{display_name:window.stats.profile,leaderboard_opt_in:window.stats.consent}:null};
      if(table==='campaigns')return {data:[{id:campaign,title:'Test campaign',published:true,starts_at:'2026-12-08T08:00:00Z',ends_at:'2026-12-18T08:00:00Z'}]};
      if(table==='point_events')return {data:window.stats.issued?metadata.map(()=>({points:15})):[]};
      if(table==='collection_cards')return {data:window.stats.issued?metadata.map(row=>({campaign_id:campaign,card_id:row.card_id})):[]};
      if(table==='campaign_cards')return {data:metadata};
      if(table==='campaign_standings')return {data:window.stats.consent&&window.stats.issued?[{pseudonym:window.stats.profile,score:75}]:[]};
      return {data:[]};
    };
    const query={select:()=>query,eq:()=>query,lte:()=>query,gt:()=>query,in:()=>query,order:()=>query,limit:()=>query,maybeSingle:()=>query,
      insert:data=>{write=data;return query;},update:data=>{write=data;return query;},then:(resolve,reject)=>Promise.resolve().then(result).then(resolve,reject)};
    return query;
  },
  rpc:async (name,args)=>{
    window.events.push([name,args]);
    if(name==='set_leaderboard_consent'){window.stats.consent=args.p_opt_in;return {data:args.p_opt_in};}
    if(name==='open_campaign_pack'){
      window.stats.attempts++;
      if(window.stats.attempts===1)throw {status:503};
      window.stats.issued=true;
      return {data:{campaign_id:campaign,opening_id:id(15),new_points:75,cards:metadata.map(row=>({...row,id:row.card_id}))}};
    }
    throw Error('unexpected rpc');
  }
};
`;
(async()=>{
 let browser;
 try{
  browser=await chromium.launch(process.env.PAW_CHROMIUM?{executablePath:process.env.PAW_CHROMIUM}:{});
  for(const width of [1366,390]){
    const page=await browser.newPage({viewport:{width,height:844}});
    await page.clock.setFixedTime(new Date('2026-12-08T21:00Z'));
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    const url='https://paw-account.example/';
    await page.route(url,route=>route.fulfill({status:200,contentType:'text/html',body:'<!doctype html><meta charset=utf-8><meta name="viewport" content="width=device-width"><style>'+css+'</style><section id="paw-account"></section><script>'+fake+'\n'+src+'</script>'}));
    await page.goto(url);await page.locator('#paw-email').fill('friend@example.com');await page.getByText('Email me a sign-in code').click();
    await page.locator('#paw-otp').fill('000000');await page.getByText('Verify code').click();
    await page.getByText('That code is incorrect or expired.',{exact:false}).waitFor();
    await page.locator('#paw-otp').fill('123456');await page.getByText('Verify code').click();
    await page.getByText('0 verified points').waitFor();
    assert.equal(await page.locator('input[name=consent]').isChecked(),false);
    await page.locator('#paw-name').fill('Seaside collector');await page.getByText('Save display name').click();
    await page.getByText('Display name saved.').waitFor();
    await page.getByText('Open free account pack').click();
    await page.getByText('Couldn’t open this account pack.',{exact:false}).waitFor();
    await page.getByText('Resume account pack').click();
    await page.getByText('CARD 1 / 5').waitFor();
    assert.equal(await page.getByText('75 verified points').count(),1);
    for(let i=1;i<=4;i++)await page.getByText('Reveal next story').click();
    await page.getByText('Finish and see collection').click();
    assert.equal(await page.locator('.paw-account-cards li').count(),5);
    assert.equal(await page.locator('.paw-account-standings li').count(),0);
    await page.locator('input[name=consent]').check();await page.getByText('Save visibility').click();
    await page.locator('.paw-account-standings li').waitFor();
    assert.match(await page.locator('.paw-account-standings').innerText(),/Seaside collector.*75 pts/s);
    await page.locator('input[name=consent]').uncheck();await page.getByText('Save visibility').click();
    await page.getByText('Leaderboard sharing is off.').waitFor();
    assert.equal(await page.locator('.paw-account-standings li').count(),0);
    const attempts=await page.evaluate(()=>window.events.filter(e=>e[0]==='open_campaign_pack'));
    assert.equal(attempts.length,2);assert.deepEqual(attempts[0][1],attempts[1][1]);
    assert.equal(await page.evaluate(()=>Object.keys(localStorage).includes('friend@example.com')),false);
    await page.getByText('Sign out',{exact:true}).click();await page.locator('#paw-email').waitFor();
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    assert.deepEqual(errors,[]);
    console.log(width+'px: email-code failure/retry, consent off by default, same-key open retry, five stories, cloud points, opt-in/out, sign-out passed.');
    await page.close();
  }
 }finally{await browser?.close();}
})().catch(error=>{console.error(error);process.exit(1);});
