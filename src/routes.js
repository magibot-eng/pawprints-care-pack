(() => {
  const q=s=>document.querySelector(s), mode=new Set(['rip','shop','collection','profile','checkout','tray','quantity','creator']);
  let current=null, updating=false, lastScore=window.pawCampaign?.getSummary().points||0, awardTimer;
  const shopTargets={tray:'#tray-title',quantity:'#pack-quantity'};
  const resolve=()=>{const tag=location.hash.slice(1).toLowerCase();return mode.has(tag)?tag:'shop';};
  let publicCampaign=null, publicRows=[], checkingBoard=false;
  // These examples exist only in this view. Never merge them into account or score data.
  const examples=[['Cedar Finch',100],['Moss & Maple',80],['Harbour Fox',60],['Rainy Otter',40],['Fern Scout',20]]
    .map(([pseudonym,score])=>({pseudonym,score}));
  function countdown(end){
    const time=Date.parse(end)-Date.now();
    if(!Number.isFinite(time))return '';
    if(time<=0)return 'Campaign closed';
    const hours=Math.floor(time/3600000), minutes=Math.floor(time/60000)%60;
    return hours>=24?Math.floor(hours/24)+'d '+hours%24+'h remaining':hours>0?hours+'h '+minutes+'m remaining':Math.max(1,minutes)+'m remaining';
  }
  function landing(){
    const stageStatus=q('#campaign .campaign-status');
    q('#landing-time').textContent=(publicCampaign&&countdown(publicCampaign.ends_at))||stageStatus?.textContent||'Campaign dates unavailable';
    const account=window.pawShop?.accountSummary?.();
    q('.landing-local-score span').textContent=account?'Account points':'Your points on this device';
    q('#landing-local-points').textContent=account?String(account.points??'—'):String(window.pawCampaign?.getSummary().points||0);
    const sample=!publicRows.length, rows=sample?examples:publicRows;
    const dst=q('#landing-board'), sig=JSON.stringify([sample,rows,publicCampaign?.id]);
    if(dst.dataset.signature===sig)return;
    dst.dataset.signature=sig;
    q('#landing-standings-title').textContent=sample?'Sample standings':'Campaign standings';
    const dates=q('#landing-dates');
    const c=window.pawCampaignConfig;
    const begin=Date.parse(publicCampaign?.starts_at||c?.startsAt), end=Date.parse(publicCampaign?.ends_at||c?.endsAt)-1;
    const fmt=new Intl.DateTimeFormat('en-CA',{month:'short',day:'numeric',year:'numeric',timeZone:c?.timeZone||'America/Vancouver'});
    dates.textContent=Number.isFinite(begin)&&end>=begin?fmt.formatRange(begin,end):'';
    const list=document.createElement('ol');
    const medals=['gold','silver','bronze'];
    for(const [i,row] of rows.entries()){
      const item=document.createElement('li');
      const rank=document.createElement('span');
      rank.textContent=String(i+1);
      if(medals[i]){
        rank.dataset.medal=medals[i];
        rank.title=medals[i][0].toUpperCase()+medals[i].slice(1)+' · Rank '+(i+1);
      }
      item.append(rank);
      for(const part of [row.pseudonym,row.score+' pts']){
        item.append(Object.assign(document.createElement('span'),{textContent:String(part)}));
      }
      list.append(item);
    }
    dst.replaceChildren(list);
  }
  async function fetchPublicBoard(){
    const client=window.pawprintsBackend;
    if(!client||checkingBoard)return;checkingBoard=true;
    try{
      const now=new Date().toISOString(), list=await client.from('campaigns').select('id,starts_at,ends_at').eq('published',true).lte('starts_at',now).gt('ends_at',now).order('starts_at',{ascending:false}).limit(1);
      if(list?.error)return;
      // Keep published final standings available after the campaign ends.
      const result=list?.data?.length?list:await client.from('campaigns').select('id,starts_at,ends_at')
        .eq('published',true).lte('starts_at',now).order('ends_at',{ascending:false}).limit(1);
      if(result?.error)return;
      const campaign=result?.data?.[0]||null;
      if(!campaign){publicCampaign=null;publicRows=[];return;}
      if(publicCampaign?.id!==campaign.id)publicRows=[];
      publicCampaign=campaign;
      const answer=await client.from('campaign_standings').select('pseudonym,score').eq('campaign_id',campaign.id).order('score',{ascending:false}).order('public_entry_id',{ascending:true}).limit(5);
      if(!answer?.error&&Array.isArray(answer?.data))publicRows=answer.data.filter(x=>typeof x.pseudonym==='string'&&Number.isSafeInteger(x.score)&&x.score>=0).slice(0,5);
    }catch{}finally{checkingBoard=false;landing();}
  }
  function scores(){landing();const account=window.pawShop?.accountSummary?.();
    if(account){q('#top-points strong').textContent=String(account.points??'—');return;}
    const points=window.pawCampaign?.getSummary().points||0;q('#top-points strong').textContent=String(points);if(current==='rip'&&points>lastScore){const award=q('#rip-award');award.textContent='+'+(points-lastScore)+' discovery points';award.hidden=false;clearTimeout(awardTimer);awardTimer=setTimeout(()=>award.hidden=true,3500);}lastScore=points;}
  function render(route,scroll){
    const target=Object.hasOwn(shopTargets,route)?shopTargets[route]:null;
    if(target)route='shop';
    if(current===route&&!target){if(scroll&&route==='shop')window.scrollTo(0,0);return;}
    const old=current;current=route;
    document.body.dataset.screen=route;
    const isRip=route==='rip'||route==='collection';
    q('#rip-view').hidden=!isRip;q('#shop-view').hidden=route!=='shop';q('#profile-view').hidden=route!=='profile';q('#checkout-view').hidden=route!=='checkout';q('#creator-view').hidden=route!=='creator';
    if(route==='creator')window.pawCreator?.show();
    if(route==='checkout')window.pawShop?.renderCheckout();
    if(route==='checkout'&&!q('#order-review').hidden)q('#checkout-heading')?.focus({preventScroll:true});if(route==='shop')window.pawShop?.renderTray();
    document.querySelectorAll('[data-screen]').forEach(el=>el.dataset.screen===route?el.setAttribute('aria-current','page'):el.removeAttribute('aria-current'));
    route==='collection'?q('#binder').setAttribute('aria-current','page'):q('#binder').removeAttribute('aria-current');
    q('#menu-popover').open=false;
    if(route==='collection'){updating=true;try{q('#binder').click();}finally{updating=false;}}
    if(old==='collection'&&route==='rip'&&q('#recap-title').textContent==='My collection'){q('#recap').hidden=true;}
    if(target){const el=q(target).closest('[hidden]')?q('#shop-view h1'):q(target);el.focus({preventScroll:true});el.scrollIntoView({block:'center'});}
    else if(scroll&&route!=='collection')window.scrollTo(0,0);
    scores();
  }
  function go(route,{replace=false}={}){
    if(!mode.has(route))return;
    if(resolve()!==route||!location.hash)history[replace?'replaceState':'pushState'](null,'','#'+route);
    render(route,true);
  }
  window.pawRoutes={go};
  q('#binder').addEventListener('click',e=>{if(!updating){e.preventDefault();e.stopImmediatePropagation();go('collection');}},true);
  q('#top-points').onclick=()=>{go('profile');const b=q('[data-campaign-pane=standings]');if(b&&b.getAttribute('aria-pressed')!=='true')b.click();};
  document.addEventListener('click',e=>{const a=e.target.closest('a[href^="#"]');if(a&&mode.has(a.hash.slice(1))&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&!e.altKey){e.preventDefault();go(a.hash.slice(1));}else if(!e.target.closest('#menu-popover'))q('#menu-popover').open=false;});
  window.addEventListener('hashchange',()=>render(resolve(),true));window.addEventListener('popstate',()=>render(resolve(),true));
  const campaign=q('#campaign');if(campaign)new MutationObserver(scores).observe(campaign,{childList:true,subtree:true,characterData:true});
  window.addEventListener('paw:pack-state',scores);
  window.addEventListener('paw:backend-ready',fetchPublicBoard);
  window.addEventListener('load',fetchPublicBoard,{once:true});
  setInterval(()=>{landing();fetchPublicBoard();},60000);
  document.addEventListener('keydown',event=>{if(event.key==='Escape'&&q('#menu-popover').open){q('#menu-popover').open=false;q('#menu-popover summary').focus();}});
  render(resolve(),false);
})();
