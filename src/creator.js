(() => {
 const root=document.querySelector('#creator-view'), menu=document.querySelector('#creator-link');
 const q=s=>root.querySelector(s), app=s=>document.querySelector(s);
 const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const copy=value=>JSON.parse(JSON.stringify(value));
 const tone={standard:'clay',gold:'gold',foil:'rose'};
 const label={standard:'Satin',gold:'Gold',foil:'Holographic'};
 const keys=['standard','gold','foil'];
 const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
 const identities=()=>window.pawAccount?.snapshot();
 const signed=()=>identities()?.signedIn===true;
 const active=()=>document.body.dataset.screen==='creator';
 let owner=null, workspace=null, draft=null, dirty=false, busy=false, epoch=0, linked=false, load=null;
 const refreshes=new Map();
 const events=new Set();
 function msg(t){q('#creator-status').textContent=t;}
 function api(name,args={}){
  const client=window.pawprintsBackend;
  if(!client)throw new Error('This build is not connected to Amplify.');
  return client.rpc(name,args).then(r=>{
   if(r?.error)throw r.error;
   return r?.data;
  });
 }
 const empty=()=>({title:'',start:'',end:'',cards:[]});
 function set(w){workspace=w;draft=copy(w?.draft||empty());dirty=false;menu.hidden=!w;paint();}
 function error(e){const m=String(e?.message||'');return /^(Creator access|Draft changed|Save the current draft|Invalid campaign|Use up to|Enter a |Choose |That window|Use specific|Each approved|Check card|Approve at least|This story)|^Story unavailable/.test(m)?m:e?.code==='23P01'?'That window overlaps a published edition.':'Couldn’t complete that action. Try again or reopen the workspace.';}
 function enabled(){return draft?.cards.filter(r=>r.approved&&!r.retired)||[];}
 function counts(){
  if(!draft)return;
  const pool=enabled(),p=(n,d)=>d?Math.round(n*1000/d)/10:0;
  q('#creator-count').textContent=pool.length+' approved · 5 minimum';
  q('#creator-odds').textContent=keys.map(f=>label[f]+' '+p(pool.filter(r=>r.finish===f).length,pool.length)+'%').join('  /  ');
  q('#creator-save').disabled=busy||!dirty;
  q('#creator-preview').disabled=busy||pool.length<5;
  q('#creator-publish').disabled=busy||pool.length<5;
 }
 function paint(){
  q('#creator-gate').hidden=!!workspace;
  q('#creator-gate p').textContent=signed()?'Creator access is not assigned to this account.':'Sign in with your creator account to manage your campaign.';
  q('#creator-gate a').hidden=signed();
  q('#creator-workspace').hidden=!workspace;
  if(!workspace)return;
  q('#creator-charity').textContent=workspace.charity_name;
  q('#creator-origin').textContent=workspace.source_origin;
  q('#creator-title').value=draft.title||'';
  q('#creator-start').value=draft.start?.slice(0,16)||'';
  q('#creator-end').value=draft.end?.slice(0,16)||'';
  q('#creator-metrics').hidden=!workspace.edition;
  for(const k of ['packs','stories','sources'])q('[data-metric='+k+']').textContent=workspace.metrics?.[k]??0;
  q('#creator-cards').innerHTML=draft.cards.map((r,i)=>{
   let link='';try{const u=new URL(r.url);if(u.origin===workspace.source_origin)link='<a href="'+esc(u.href)+'" target="_blank" rel="noopener noreferrer">Read original ↗</a>';}catch{}
   return '<article class="creator-card" data-row="'+i+'"><div class="creator-card-head"><span class="eyebrow">Story '+String(i+1).padStart(2,'0')+'</span><button type="button" class="creator-retire">'+(r.retired?'Restore to draft':'Retire from next edition')+'</button></div>'
   +'<div class="creator-card-body"><section><label>Title<input data-field="title" maxlength="120" value="'+esc(r.title)+'"></label><label>Story<textarea data-field="story" maxlength="900" rows="3">'+esc(r.story)+'</textarea></label></section>'
   +'<aside><p class="eyebrow">Source evidence</p><p>'+esc(r.evidence||'Open the source and check the wording before approving.')+'</p>'+link+'<label>Story URL<input type="url" data-field="url" maxlength="1024" value="'+esc(r.url)+'"></label></aside></div>'
   +'<div class="creator-card-foot"><label>Finish <select data-field="finish">'+keys.map(f=>'<option value="'+f+'"'+(r.finish===f?' selected':'')+'>'+label[f]+'</option>').join('')+'</select></label>'
   +'<label><input type="checkbox" data-field="approved" '+(r.approved?'checked ':'')+(r.retired?'disabled':'')+'>I checked this story</label></div></article>';
  }).join('');
  q('#creator-add').disabled=draft.cards.length>=12;
  const updates=q('#creator-updates');
  updates.hidden=!workspace.published_cards?.length;
  const opts=(workspace.published_cards||[]);
  const select=q('#creator-story-select'), previous=select.value;
  const group=(name,earlier)=>{
   const items=opts.filter(r=>!!r.earlier===earlier);
   return !items.length?'':'<optgroup label="'+name+'">'+items.map(r=>'<option value="'+esc(r.url)+'">'+esc(r.title)+'</option>').join('')+'</optgroup>';
  };
  select.innerHTML=group('Latest edition',false)+group('Earlier stories',true);
  if(opts.some(r=>r.url===previous))select.value=previous;
  updateLink();
  counts();
 }
 function updateLink(){
  const url=q('#creator-story-select').value, row=workspace?.published_cards?.find(x=>x.url===url);
  const link=q('#creator-live-source');link.hidden=!row;
  if(row)link.href=row.url;
  q('#creator-prior-update').textContent=row?.update||'No update yet.';
  q('#creator-update-checked').checked=false;
  const staged=refreshes.get(url);q('#creator-new-evidence').hidden=!staged;
  q('#creator-new-evidence span').textContent=staged?.evidence||'';
 }
 async function bind(force=false){
  const next=identities()?.userId||null;
  if(!force&&owner===next&&((!active()&&load!==null)||workspace||draft))return;
  if(!force&&load?.id===next)return load.promise;
  const token=++epoch;
  if(owner!==next)refreshes.clear();
  owner=next;busy=false;set(null);msg('');
  if(!next||!window.pawprintsBackend)return;
  const promise=(async()=>{
   try{const w=await api('creator_workspace_get');if(token===epoch)set(w);}
   catch{if(active()&&token===epoch)msg('Creator tools are not available on this deployment.');}
   finally{if(load?.token===token)load=null;}
  })();
  load={id:next,promise,token};return promise;
 }
 function track(name){
  if(!signed()||!window.pawprintsBackend)return;
  const sig=identities().userId+':'+name.campaign+':'+name.id+':'+name.kind;
  if(events.has(sig))return;
  events.add(sig);void api('paw_story_engage',{p_campaign:name.campaign,p_card:name.id,p_kind:name.kind}).catch(()=>events.delete(sig));
 }
 function mark(){dirty=true;counts();}
 root.addEventListener('input',e=>{
  if(!workspace||busy)return;
  const t=e.target,row=t.closest('[data-row]'), f=t.dataset.field;
  if(row&&f){const r=draft.cards[+row.dataset.row];r[f]=t.type==='checkbox'?t.checked:t.value;
   if(['title','story','url'].includes(f)&&r.approved){r.approved=false;row.querySelector('[data-field=approved]').checked=false;}
   mark();
  }
  if(t.id==='creator-title'){draft.title=t.value;mark();}
  if(['creator-start','creator-end'].includes(t.id)){
   const k=t.id.split('-').at(-1);const d=new Date(t.value? t.value+'Z':NaN);
   draft[k]=Number.isFinite(+d)?d.toISOString():'';mark();
  }
 });
 q('#creator-file').onchange=async e=>{
  const f=e.target.files[0], token=epoch;e.target.value='';
  if(!workspace||busy||!f)return;
  try{
   if(f.size>160000)throw Error();
   const x=JSON.parse(await f.text());
   if(token!==epoch||!workspace)return;
   if(x.schema!=='pawprints.pack.v1'||!Array.isArray(x.cards)||x.cards.length===0||x.cards.length>12||new URL(x.source_root).origin!==workspace.source_origin)throw Error();
   const cards=x.cards.map(c=>{
    const u=new URL(c.source_url);
    if(u.origin!==workspace.source_origin||u.username||u.password||typeof c.title!=='string'||typeof c.story!=='string')throw Error();
    return {title:c.title.slice(0,120),story:c.story.slice(0,900),evidence:String(c.evidence_quote||'').slice(0,480),url:u.href,finish:'standard',approved:false,retired:false};
   });
   let refreshed=0;
   const seen=new Set(draft.cards.map(r=>r.url)), published=new Set(workspace.published_cards.map(r=>r.url));
   const newer=cards.filter(x=>{
    if(seen.has(x.url)||published.has(x.url)){refreshes.set(x.url,x);refreshed++;return false;}
    seen.add(x.url);return true;
   });
   if(draft.cards.length+newer.length>12){msg('Import would exceed 12 stories. Start a fresh draft first.');return;}
   draft.cards.push(...newer);
   if(!draft.title&&typeof x.title==='string')draft.title=x.title.slice(0,120);
   if(newer.length)dirty=true;
   paint();msg(newer.length+' new stories imported'+(refreshed?' · '+refreshed+' refreshed sources available for review.':'. Compare each draft with its source.'));
  }catch{if(token===epoch)msg('Choose a campaign draft JSON from the approved source.');}
 };
 async function run(task){
  if(!workspace||busy)return;
  busy=true;const id=epoch; q('#creator-workspace').inert=true;msg('Working…');
  try{await task(()=>id===epoch);}
  catch(e){if(id===epoch)msg(error(e));}
  finally{if(id===epoch){busy=false;q('#creator-workspace').inert=false;counts();}}
 }
 async function save(still){
  if(!dirty)return;
  const w=await api('creator_workspace_save',{p_revision:workspace.revision,p_draft:draft});
  if(still())set(w);
 }
 function preview(){
  const pool=enabled(); if(pool.length<5)return;
  const modal=app('#creator-pack-preview'), draw=Array.from({length:5},()=>pool[Math.floor(Math.random()*pool.length)]);
  let step=-1;
  const advance=modal.querySelector('button[data-advance]'), body=modal.querySelector('.creator-preview-body');
  const print=(r,i)=>'<img alt="'+esc(r.title)+'" src="'+esc(window.pawPrint({id:'draft-'+i,name:r.title,story:r.story,tone:tone[r.finish],species:'STORY',need:label[r.finish],serial:i+1},i))+'">';
  const frame=()=>{
   modal.querySelector('[data-preview-count]').textContent=step===-1?'Five draws · '+pool.length+' stories':step===5?'All five cards':(step+1)+' / 5';
   body.innerHTML=step===-1?'<div class="creator-preview-seal"><span>STORY PACK</span><strong>'+esc(draft.title||'Untitled edition')+'</strong></div>':step===5?draw.map(print).join(''):print(draw[step],step);
   advance.textContent=step===-1?'Open preview pack':step===5?'Done':step===4?'See all five':'Reveal next card';
  };
  advance.onclick=()=>{if(step===5){modal.close();return;}step++;frame();};
  frame();modal.showModal();
 }
 q('#creator-add').onclick=()=>{if(draft.cards.length>=12)return;draft.cards.push({title:'',story:'',url:'',evidence:'',approved:false,retired:false,finish:'standard'});dirty=true;paint();q('#creator-cards article:last-child input')?.focus();};
 q('#creator-cards').addEventListener('click',e=>{if(!e.target.matches('.creator-retire'))return;
  const r=draft.cards[+e.target.closest('[data-row]').dataset.row];r.retired=!r.retired;r.approved=false;dirty=true;paint();});
 q('#creator-save').onclick=()=>run(async still=>{await save(still);if(still())msg('Draft saved.');});
 q('#creator-preview').onclick=preview;
 q('#creator-publish').onclick=()=>app('#creator-publish-confirm').showModal();
 app('#creator-publish-confirm').querySelector('[data-confirm]').onclick=()=>{
  app('#creator-publish-confirm').close();
  void run(async still=>{
   await save(still);if(!still())return;
   await api('creator_workspace_publish',{p_revision:workspace.revision});if(!still())return;
   const w=await api('creator_workspace_get');if(still()){set(w);msg('Edition published. Signed-in ordering starts at the scheduled UTC time.');}
  });
 };
 q('#creator-story-select').onchange=()=>{q('#creator-update-note').value='';updateLink();};
 q('#creator-new-evidence button').onclick=()=>{const r=refreshes.get(q('#creator-story-select').value);if(r){q('#creator-update-note').value=r.story;q('#creator-update-checked').checked=false;q('#creator-update-note').focus();}};
 q('#creator-update-submit').onclick=()=>{
  const note=q('#creator-update-note').value.trim(),url=q('#creator-story-select').value;
  if(!note||!q('#creator-update-checked').checked){msg('Write an update and confirm you checked the source.');return;}
  void run(async still=>{
   await api('creator_story_update',{p_url:url,p_note:note});if(!still())return;
   const w=await api('creator_workspace_get');if(still()){workspace=w;paint();q('#creator-story-select').value=url;updateLink();q('#creator-update-note').value='';msg('Story update published. The printed card is unchanged.');}
  });
 };
 const sourceOkay=url=>{try{const u=new URL(url);return u.protocol==='https:'&&!u.username&&!u.password;}catch{return false;}};
 async function attach(box,story){
  const campaign=story.campaignId,id=story.cardId;if(!uuid.test(campaign)||!uuid.test(id)||!window.pawprintsBackend)return;
  const host=document.createElement('div');host.className='creator-story-tools';box.append(host);
  const a=box.querySelector('a.primary');a?.addEventListener('click',()=>track({campaign,id,kind:'source'}));
  track({campaign,id,kind:'view'});
  try {
   const user=identities()?.userId;
   const card=await api('paw_story_card',{p_campaign:campaign,p_card:id});
   if(!host.isConnected||!card||user!==identities()?.userId)return;
   if(card.update){const p=document.createElement('p');p.className='creator-story-note';p.textContent='Story update: '+card.update;host.append(p);}
   if(signed()){
    const b=document.createElement('button');b.type='button';host.append(b);let following=!!card.following;
    const decorate=()=>{b.textContent=following?'Following story':'Follow this story';b.setAttribute('aria-pressed',String(following));};
    decorate(); b.onclick=async()=>{b.disabled=true;try{following=await api('paw_story_follow',{p_campaign:campaign,p_card:id,p_follow:!following});decorate();}catch{b.textContent='Try again';}finally{b.disabled=false;}};
   }
  }catch{}
 }
 const follows=app('#follow-panel');
 app('#follow-toggle').onclick=async()=>{
  const list=app('#follow-list'), opens=follows.hidden;follows.hidden=!opens;
  app('#follow-toggle').setAttribute('aria-expanded',String(opens));
  if(!opens)return;
  const user=identities()?.userId;list.textContent='Loading followed stories…';
  try {
   const rows=await api('paw_story_following');
   if(!Array.isArray(rows)||!user||user!==identities()?.userId||follows.hidden)return;
   list.innerHTML=rows.length?rows.map(r=>'<article><h3>'+esc(r.title)+'</h3><p>'+esc(r.update||'No update yet.')+'</p>'+
     (sourceOkay(r.url)?'<a href="'+esc(r.url)+'" target="_blank" rel="noopener noreferrer">Original story ↗</a>':'')+'</article>').join(''):'Follow a story from a card to see its updates here.';
  }catch{if(user===identities()?.userId)list.textContent='Story updates couldn’t load. Open this panel again to retry.';}
 };
 function accountChanged(){
  const next=identities()?.userId||null;
  if(owner!==next){q('#creator-workspace').inert=false;void bind();}
  app('#follow-toggle').hidden=!signed()||document.body.dataset.screen!=='collection';
  if(!signed()){follows.hidden=true;app('#follow-list').replaceChildren();app('#follow-toggle').setAttribute('aria-expanded','false');}
 }
 async function shareRoute(){
  if(linked||!window.pawprintsBackend)return;
  const p=new URL(location.href).searchParams,c=p.get('edition'),id=p.get('card');
  if(!uuid.test(c)||!uuid.test(id))return;
  linked=true;
  try {
   const r=await api('paw_story_card',{p_campaign:c,p_card:id});
   if(!r||!sourceOkay(r.url))return;
   const native=JSON.parse(app('#story-data').textContent).rows.find(s=>s.url===r.url);
   const story={...native,id:native?.id??id,serial:native?.serial??1,name:r.title,story:r.story||'Read the original story.',url:r.url,campaignId:c,cardId:id,tone:tone[r.finish],species:native?.species||'STORY',need:native?.need||label[r.finish],accountSource:native?.photo?null:'Campaign story'};
   if(typeof window.pawOpenSharedStory==='function')window.pawOpenSharedStory(story);
  }catch{}
 }
 window.pawCreator={show:()=>{if(!workspace)void bind(true);},attach};
 window.addEventListener('paw:account-changed',accountChanged);
 window.addEventListener('paw:backend-ready',()=>{void shareRoute();accountChanged();});
 window.addEventListener('load',()=>{void shareRoute();accountChanged();},{once:true});
})();
