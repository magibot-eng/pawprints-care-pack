(() => {
  const q=s=>document.querySelector(s), mode=new Set(['rip','shop','collection','profile']);
  let current=null, updating=false, lastScore=window.pawCampaign?.getSummary().points||0, awardTimer;
  const resolve=()=>{const tag=location.hash.slice(1).toLowerCase();return mode.has(tag)?tag:'rip';};
  function scores(){const points=window.pawCampaign?.getSummary().points||0;q('#top-points strong').textContent=String(points);if(current==='rip'&&points>lastScore){const award=q('#rip-award');award.textContent='+'+(points-lastScore)+' discovery points';award.hidden=false;clearTimeout(awardTimer);awardTimer=setTimeout(()=>award.hidden=true,3500);}lastScore=points;}
  function render(route,scroll){
    if(current===route)return;
    const old=current;current=route;
    document.body.dataset.screen=route;
    const isRip=route==='rip'||route==='collection';
    q('#rip-view').hidden=!isRip;q('#shop-view').hidden=route!=='shop';q('#profile-view').hidden=route!=='profile';
    document.querySelectorAll('[data-screen]').forEach(el=>el.dataset.screen===route?el.setAttribute('aria-current','page'):el.removeAttribute('aria-current'));
    route==='collection'?q('#binder').setAttribute('aria-current','page'):q('#binder').removeAttribute('aria-current');
    q('#menu-popover').open=false;
    if(route==='collection'){updating=true;try{q('#binder').click();}finally{updating=false;}}
    if(old==='collection'&&route==='rip'&&q('#recap-title').textContent==='My collection'){q('#recap').hidden=true;}
    if(scroll&&route!=='collection')window.scrollTo(0,0);
    scores();
  }
  function go(route){if(!mode.has(route))return;if(resolve()!==route||!location.hash)history.pushState(null,'','#'+route);render(route,true);}
  window.pawRoutes={go};
  q('#binder').addEventListener('click',e=>{if(!updating){e.preventDefault();e.stopImmediatePropagation();go('collection');}},true);
  q('#top-points').onclick=()=>{go('profile');const b=q('[data-campaign-pane=standings]');if(b&&b.getAttribute('aria-pressed')!=='true')b.click();};
  document.addEventListener('click',e=>{const a=e.target.closest('a[href^="#"]');if(a&&mode.has(a.hash.slice(1))&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&!e.altKey){e.preventDefault();go(a.hash.slice(1));}else if(!e.target.closest('#menu-popover'))q('#menu-popover').open=false;});
  window.addEventListener('hashchange',()=>render(resolve(),true));window.addEventListener('popstate',()=>render(resolve(),true));
  const campaign=q('#campaign');if(campaign)new MutationObserver(scores).observe(campaign,{childList:true,subtree:true,characterData:true});
  render(resolve(),false);
})();
