/* Campaign layer. Standalone by design; the account-backed board is a later adapter. */
(() => {
  'use strict';
  const CAMPAIGN = Object.freeze({
    id: 'care-pack-2026-12', title: 'The Care Pack',
    start: Date.parse('2026-12-08T00:00:00-08:00'),
    end: Date.parse('2026-12-18T00:00:00-08:00'),
    startLabel: 'December 8', endLabel: 'December 17, 2026', pointsPerCard: 20,
  });
  const STORE = 'pawprints-profile-v1';
  const q = s => document.querySelector(s);
  const safe = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const sourceRows = typeof stories === 'undefined' ? [] : stories;
  const validId = id => typeof id === 'string' && /^[\w-]{1,80}$/.test(id);
  function phaseAt(now) { return now < CAMPAIGN.start ? 'upcoming' : now >= CAMPAIGN.end ? 'ended' : 'open'; }
  function normalize(raw) {
    const p = raw && typeof raw === 'object' ? raw : {};
    const archive = Object.create(null);
    for (const [id, value] of Object.entries(p.cards || {})) {
      if (validId(id) && value && typeof value.name === 'string') archive[id] = value;
    }
    return {
      version: 1, campaignId: CAMPAIGN.id, name: typeof p.name === 'string' ? p.name.slice(0,28) : 'Animal friend',
      cards: archive, campaignCards: p.campaignId === CAMPAIGN.id && Array.isArray(p.campaignCards) ? [...new Set(p.campaignCards.filter(validId))] : [],
    };
  }
  let storageWorks = true, state;
  try { state = normalize(JSON.parse(localStorage.getItem(STORE) || '{}')); } catch { state = normalize({}); storageWorks = false; }
  // Older builds stored IDs only. Migrate any rows available in this snapshot without awarding campaign points.
  try {
    for (const id of JSON.parse(localStorage.getItem('pawprints-care-collection') || '[]')) {
      const row = sourceRows.find(s => s.id === id);
      if (row && !state.cards[id]) state.cards[id] = snapshot(row, new Date().toISOString());
    }
  } catch {}
  function snapshot(row, at) {
    const url = String(row.url || '');
    return {id: String(row.id), name: String(row.name || 'Animal story'), species: String(row.species || 'Animal'),
      need: String(row.need || 'Medical Emergency'), story: String(row.story || ''),
      url: /^https:\/\/medical\.spca\.bc\.ca\/animal\/\d+\/$/.test(url) ? url : 'https://medical.spca.bc.ca/',
      tone: String(row.tone || 'clay'), photo: typeof row.photo === 'string' && /^(data:image\/|https:\/\/medical\.spca\.bc\.ca\/)/.test(row.photo) ? row.photo : '',
      collectedAt: at, campaignId: CAMPAIGN.id};
  }
  function save() {
    try { localStorage.setItem(STORE, JSON.stringify(state)); storageWorks = true; }
    catch { storageWorks = false; }
  }
  function points() { return state.campaignCards.length * CAMPAIGN.pointsPerCard; }
  function status(now = Date.now()) {
    const phase = phaseAt(now);
    const remaining = Math.max(0, CAMPAIGN.end - now);
    const days = Math.floor(remaining / 86400000), hours = Math.floor(remaining % 86400000 / 3600000);
    return { phase, remaining, label: phase === 'upcoming' ? 'Opens December 8' : phase === 'ended' ? 'Campaign ended' : `${days}d ${hours}h remaining` };
  }
  const styles = document.createElement('style');
  styles.textContent = `
    #campaign{max-width:1160px;margin:0 auto;padding:0 clamp(18px,5vw,60px) 30px}
    .campaign-band{display:flex;flex-wrap:wrap;align-items:center;gap:16px;border-top:1px solid #a5b6a1;border-bottom:1px solid #a5b6a1;padding:16px 0}
    .campaign-label{flex:1;min-width:200px}.campaign-label p{margin:3px 0}.campaign-status{display:inline-block;background:#d5e2c8;color:#294a37;padding:4px 11px;border-radius:20px;font-size:12px;font-weight:750}
    .campaign-status[data-phase="ended"]{background:#e0d8cc;color:#5c5042}.campaign-score{text-align:right;min-width:110px}.campaign-score strong{display:block;font:500 32px/1 Georgia,serif}.campaign-score span{font-size:11px;letter-spacing:.06em}
    .campaign-nav{display:flex;gap:8px;flex-wrap:wrap;margin:14px 0 0}.campaign-nav button{padding:7px 13px;font-size:13px}.campaign-nav button[aria-pressed="true"]{background:#233a31;color:#fff9e9}
    .campaign-pane{padding:15px 0 0;max-width:710px}.campaign-pane p{margin:0 0 12px}.campaign-pane h3{font-size:27px;margin-bottom:12px}.campaign-name{display:flex;align-items:center;gap:9px;flex-wrap:wrap}.campaign-name label{font-size:13px;font-weight:700}.campaign-name input{font:inherit;color:inherit;background:#fffdf4;border:1px solid #92a58f;border-radius:6px;padding:9px 11px;width:210px;max-width:100%}.campaign-name button{padding:8px 13px}.campaign-note{font-size:12px;color:#536b58}.campaign-feedback{font-size:13px;min-height:1.5em;color:#35653c}.campaign-progress{height:5px;max-width:220px;background:#becfb8;border-radius:8px;overflow:hidden;margin-top:8px}.campaign-progress i{display:block;height:100%;background:#ad6429}
    .collection-note{display:flex;justify-content:space-between;gap:14px;align-items:center;margin:18px 0 8px;border-bottom:1px solid #a9b8a4;padding-bottom:12px}.collection-note p{margin:0}.collection-note strong{font-weight:750}.collection-note .campaign-note{max-width:440px}
    .campaign-archive{display:grid;grid-template-columns:repeat(auto-fill,minmax(125px,1fr));gap:12px;margin:16px 0}.campaign-archive button{padding:0;position:relative;display:block;border-radius:8px;overflow:hidden;background:#f8f8ee;text-align:left;min-height:165px}.campaign-archive img{display:block;width:100%;height:116px;object-fit:cover}.campaign-archive b{display:block;padding:9px 10px;font:500 18px/1.1 Georgia,serif}.campaign-archive small{display:block;padding:0 10px 10px;color:#52664f;font-size:10px}.campaign-archive .no-photo{display:grid;place-items:center;height:116px;background:#d7e2c5;font-size:40px;color:#47654d}
    .campaign-profile-line{border-top:1px solid #a9b8a4;margin:18px 0;padding:12px 0;display:flex;flex-wrap:wrap;gap:6px 18px;font-size:13px}.campaign-profile-line span{color:#52694e}
    #campaign .campaign-share-url{width:min(100%,540px);font-size:13px;padding:7px;margin-top:7px;background:#fffdf3;color:#23402e;border:1px solid #8b9d84;border-radius:4px}.campaign-board{padding:16px 0;border-top:1px solid #ccd4c1;margin-top:12px}.campaign-board strong{display:block}.campaign-board p{font-size:13px;margin:6px 0}
    @media(max-width:600px){.campaign-score{text-align:left}.collection-note{display:block}.campaign-label{min-width:170px}.campaign-nav{gap:6px}.campaign-nav button{font-size:12px}}
  `;
  document.head.append(styles);
  let activePane = '', feedbackTimer;
  function flash(text) {
    const el = q('#campaign-feedback'); if (!el) return;
    clearTimeout(feedbackTimer); el.textContent = text;
    feedbackTimer = setTimeout(() => { if(el.isConnected) el.textContent=''; }, 7000);
  }
  function renderCampaign() {
    const host = q('#campaign'); if (!host) return;
    const st = status();
    host.innerHTML = `<div class="campaign-band"><div class="campaign-label"><p class="eyebrow">CAMPAIGN 01 · TEN DAYS OF DISCOVERY</p><p><strong>${CAMPAIGN.startLabel}–17, 2026</strong> · Pacific time</p><span class="campaign-status" data-phase="${st.phase}">${st.label}</span></div><div class="campaign-score"><strong>${points()}</strong><span>DISCOVERY POINTS</span><div class="campaign-progress"><i style="width:${Math.min(100,state.campaignCards.length/Math.max(1,sourceRows.length)*100)}%"></i></div></div></div><nav class="campaign-nav" aria-label="Campaign and profile"><button data-campaign-pane="profile" aria-pressed="${activePane==='profile'}">My profile</button><button data-campaign-pane="standings" aria-pressed="${activePane==='standings'}">Campaign standings</button><button id="campaign-share">Share a story ↗</button></nav><div id="campaign-pane" class="campaign-pane"></div><p id="campaign-feedback" class="campaign-feedback" role="status"></p>`;
    host.querySelectorAll('[data-campaign-pane]').forEach(b => b.onclick=()=>{activePane=activePane===b.dataset.campaignPane?'':b.dataset.campaignPane;renderCampaign();});
    q('#campaign-share').onclick=share;
    renderPane();
    if (st.phase !== 'open' && typeof page !== 'undefined' && page === -1) {
      const a=q('#action'); if(a){a.disabled=true;a.textContent=st.phase==='ended'?'Campaign closed':'Pack opens December 8';}
      const hint=q('#hint');if(hint)hint.textContent=st.phase==='ended'?'Your collected cards are still in My collection.':'Come back when this campaign begins.';
    }
  }
  function renderPane() {
    const pane=q('#campaign-pane');if(!pane)return;
    if(activePane==='profile') {
      pane.innerHTML=`<h3>${safe(state.name)}’s field notes</h3><p>${Object.keys(state.cards).length} stories kept · ${points()} campaign points</p><form class="campaign-name" id="campaign-name-form"><label for="campaign-name">Display name</label><input id="campaign-name" maxlength="28" autocomplete="nickname" value="${safe(state.name)}"><button type="submit">Save name</button></form><p class="campaign-note" style="margin-top:10px">This review profile is saved in this browser, not a signed-in account. ${storageWorks?'Your collection stays after the campaign ends.':'Browser storage is unavailable; progress will last only for this session.'}</p>`;
      q('#campaign-name-form').onsubmit=e=>{e.preventDefault();const name=q('#campaign-name').value.trim().replace(/\s+/g,' ');if(!name){flash('Enter a display name first.');q('#campaign-name').focus();return;}state.name=name.slice(0,28);save();renderPane();renderProfile();flash(storageWorks?'Display name saved.':'Name updated for this session.');};
    } else if(activePane==='standings') {
      pane.innerHTML=`<h3>Every story counts.</h3><p><strong>${safe(state.name)}</strong> · ${points()} points · ${state.campaignCards.length} unique stories discovered this campaign.</p><p class="campaign-note">Each unique card earns 20 discovery points once. Reopening a pack does not earn more points. Points do not represent donations or an animal’s need.</p><div class="campaign-board"><strong>Community leaderboard</strong><p>Not connected in this review build. Your score is local; there are no fabricated competitors or rankings.</p><p class="campaign-note">The live platform needs signed-in profiles and server-verified scores before a shared board is fair.</p></div>`;
    } else pane.innerHTML='';
  }
  function renderProfile(collection=false) {
    const host=q('#campaign-profile');if(!host)return;
    host.innerHTML=`<div class="campaign-profile-line"><strong>${safe(state.name)}</strong><span>${Object.keys(state.cards).length} collected stories</span><span>${points()} campaign points</span><span>Yours to keep after December 17</span></div>`;
    if(!collection)return;
    const currentIds=new Set(sourceRows.map(s=>s.id));
    const older=Object.values(state.cards).filter(s=>!currentIds.has(s.id));
    if(!older.length)return;
    const section=document.createElement('div');section.innerHTML='<p class="eyebrow">FROM PAST PACKS</p><div class="campaign-archive"></div>';
    const grid=section.querySelector('.campaign-archive');
    for(const s of older){const b=document.createElement('button');b.innerHTML=(s.photo?`<img src="${safe(s.photo)}" alt="${safe(s.name)} · original appeal photo">`:'<span class="no-photo" aria-hidden="true">✦</span>')+`<b>${safe(s.name)}</b><small>Read original appeal ↗</small>`;b.onclick=()=>window.open(s.url,'_blank','noopener,noreferrer');grid.append(b);}
    host.append(section);
  }
  async function share() {
    const current=sourceRows[typeof page==='number'&&page>=0?page:0];
    if(!current){flash('Open a pack first to find a story to share.');return;}
    // The private file is not reachable by another person; share the actual appeal instead.
    const privatePreview=location.protocol==='file:'||/^(localhost|127\.0\.0\.1|0\.0\.0\.0)$/.test(location.hostname);
    const url=privatePreview?current.url:location.href.split('#')[0];
    const payload={title:`Meet ${current.name} · Pawprints`,text:`I discovered ${current.name}’s BC SPCA care story in Pawprints. Meet the animals behind the appeals.`,url};
    if(typeof navigator.share==='function'){
      try{await navigator.share(payload);flash('Story shared.');return;}catch(err){if(err?.name==='AbortError')return;}
    }
    try{await navigator.clipboard.writeText(`${payload.text}\n${url}`);flash('Story link copied.');}
    catch{const host=q('#campaign-pane');if(host){activePane='';host.innerHTML=`<label class="campaign-note" for="campaign-share-url">Copy this story link</label><br><input id="campaign-share-url" class="campaign-share-url" readonly value="${safe(url)}">`;const input=q('#campaign-share-url');input.focus();input.select();}flash('Copy the selected link to share this story.');}
  }
  function onReveal(row) {
    if(!row||!validId(String(row.id)))return;
    state.cards[String(row.id)]=snapshot(row,new Date().toISOString());
    let awarded=false;
    if(phaseAt(Date.now())==='open'&&!state.campaignCards.includes(String(row.id))){state.campaignCards.push(String(row.id));awarded=true;}
    save();renderCampaign();renderProfile();
    if(awarded)flash(`+${CAMPAIGN.pointsPerCard} discovery points · ${row.name} added to your collection.`);
  }
  window.pawCampaign={onReveal,renderProfile,isOpen:()=>phaseAt(Date.now())==='open',share,
    getSummary:()=>({name:state.name,points:points(),cardCount:Object.keys(state.cards).length,campaign:CAMPAIGN.id,phase:phaseAt(Date.now())})};
  if(window.__PAW_TEST__)window.pawCampaign.test={phaseAt,normalize,snapshot,CAMPAIGN};
  save();renderCampaign();
  setInterval(()=>{const tag=q('.campaign-status');if(tag){const st=status();tag.textContent=st.label;tag.dataset.phase=st.phase;}if(phaseAt(Date.now())!=='open'&&typeof page!=='undefined'&&page===-1)renderCampaign();},60000);
})();
