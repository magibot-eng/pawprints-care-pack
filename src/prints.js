// The same self-contained 5:7 print feeds every DOM image and WebGL texture.
// The build supplies the original paired photographs only in private mode.
(()=>{
  const cache=new Map(), edition='field-notes-01.v4';
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
  const many=(n,fn)=>Array.from({length:n},(_,i)=>fn(i)).join('');
  const rect=(fill,opacity=1)=>`<rect width="500" height="700" fill="${fill}" opacity="${opacity}"/>`;
  const path=(d,fill='none',stroke='none',width=1)=>`<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${width}" stroke-linejoin="round"/>`;
  const group=(transform,body,opacity=1)=>`<g transform="${transform}" opacity="${opacity}">${body}</g>`;
  const at=(x,y,body,scale=1)=>group(`translate(${x} ${y}) scale(${scale})`,body);
  const circle=(r,fill='none',stroke='none',width=1)=>`<circle r="${r}" fill="${fill}" stroke="${stroke}" stroke-width="${width}"/>`;
  const text=(x,y,t,size,fill,{serif=false,weight=serif?500:650,space=0,align='start'}={})=>
    `<text x="${x}" y="${y}" text-anchor="${align}" font-family="${serif?'Georgia,serif':'Helvetica,Arial,sans-serif'}" font-weight="${weight}" font-size="${size}" letter-spacing="${space}" fill="${fill}">${esc(t)}</text>`;
  const center={align:'middle'}, end={align:'end'}, paper='#fff5dc',ink='#081e19',metal='url(#metal)';
  const stops=rows=>rows.map(([o,c,a=1])=>`<stop offset="${o}" stop-color="${c}" stop-opacity="${a}"/>`).join('');
  const linear=(id,rows,axis='x2="1" y2=".35"')=>`<linearGradient id="${id}" ${axis}>${stops(rows)}</linearGradient>`;
  const alloys={
    satin:['#ae8957','#fae6b5','#c2a16e','#ffefc9','#977044','#ebce93'],
    brass:['#8e5018','#fff5aa','#dd9428','#fff5af','#a96018','#ffda63'],
    iridescent:['#ac91ed','#a6fff4','#fff1a0','#ffb2d6','#95cbff','#e0ffbd']
  };
  const palette=colors=>colors.map((c,i)=>[i/(colors.length-1),c]);
  const spectrum=['#9b72ff','#72ccff','#64ffd2','#f6ff95','#ffba64','#ff8cc5','#ac8cff'];
  function definitions(kind){
    return '<defs>'+
      linear('metal',palette(alloys[kind]))+
      linear('rim',palette([...alloys[kind],...alloys[kind].slice().reverse()]),'x2=".8" y2="1"')+
      linear('spectrum',palette(spectrum.concat(spectrum)), 'x2="1" y2=".72"')+
      linear('shade',[[0,ink,.28],[.14,ink,0],[.49,ink,0],[.58,ink,.24],[.69,'#061a16',.91],[.81,'#0a241e'],[1,'#041511']],'x2="0" y2="1"')+
      linear('gloss',[[0,'#fff',0],[.10,'#fff',.03],[.22,'#fff',.27],[.223,'#fff',.09],[.247,'#fff',.15],[.32,'#fff',0],[.56,'#fff',0],[.68,'#fff',.10],[.73,'#fff',.19],[.733,'#fff',.03],[.82,'#fff',0]],'x2="1" y2=".52"')+
      linear('edge',[[0,'white'],[.12,'white',.3],[.24,'white',0],[.70,'white',0],[.87,'white',.32],[1,'white']],'x2="1" y2="0"')+
      linear('band',[[0,'white',0],[.13,'white',.05],[.21,'white',.83],[.25,'white',.28],[.33,'white',0],[.56,'white',0],[.66,'white',.64],[.71,'white',.18],[.81,'white',0],[1,'white',.38]],'x2=".94" y2=".67"')+
      '<radialGradient id="pool" cy=".36" r=".73"><stop stop-color="#477966"/><stop offset=".65" stop-color="#103b32"/><stop offset="1" stop-color="#061712"/></radialGradient>'+
      '<clipPath id="sheet"><rect width="500" height="700" rx="19"/></clipPath>'+
      '<clipPath id="art"><rect x="5" y="5" width="490" height="565" rx="15"/></clipPath>'+
      '<mask id="edges">'+rect('url(#edge)')+'</mask><mask id="bands">'+rect('url(#band)')+'</mask>'+
      '<pattern id="etch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(32)"><path d="M0 0V5" stroke="#fff7cb" stroke-width="1.1"/></pattern>'+
      '<pattern id="prism" width="36" height="48" patternUnits="userSpaceOnUse">'+
        path('M18 0 36 24 18 48 0 24Z','none','#fff',.85)+path('M18 0 18 24 0 24Z','#fff')+path('M18 48 18 24 36 24Z','#fff','none')+'</pattern>'+
      '<g id="paw" fill="currentColor"><ellipse cx="-14" cy="-4" rx="4" ry="5.9" transform="rotate(-23 -14 -4)"/><ellipse cx="-5" cy="-12" rx="4.4" ry="6.2"/><ellipse cx="5" cy="-12" rx="4.4" ry="6.2"/><ellipse cx="14" cy="-4" rx="4" ry="5.9" transform="rotate(23 14 -4)"/><path d="M-13 10C-13 5-6-3 0-3S13 5 13 10C13 17 5 13 0 13S-13 17-13 10Z"/></g>'+
      '<g id="spark">'+path('M0-12Q1-1 8 0Q1 1 0 12Q-1 1-8 0Q-1-1 0-12Z','#fffbe1')+'</g>'+
      '<g id="leaf">'+path('M0 0Q-19-21 1-52Q17-22 0 0ZM0 0 1-46M0-12-6-23M0-22 6-31','none',metal,1.4)+'</g></defs>';
  }
  const cases=new Map([
    ['1613',{caption:'Treatment for burns on all four paws',tint:'#285748'}],
    ['1606',{caption:'Care for a nursing mother and five kittens',tint:'#515c39'}],
    ['1601',{caption:'A group brought into care over several days',tint:'#254854'}],
    ['1596',{caption:'One of ten dogs brought in from outdoors',tint:'#594322'}],
    ['1574',{caption:'Urgent treatment for a facial abscess',tint:'#513550'}],
    ['1583',{species:'Cat',caption:'A new home for Lindsay',tint:'#2c4f43'}],
    ['1577',{species:'Cats',caption:'Two companions whose guardian fell ill',tint:'#46563e'}],
    ['1592',{right:true,caption:'Found injured at just two months old',tint:'#294954'}],
    ['1588',{species:'Wildlife',caption:'Care for a young raccoon caught in a trap',tint:'#53402f'}]
  ]);
  function portrait(photo,entry){
    // Crop one 370px half of the paired 760×428 source, excluding the white gutter.
    const h=565,w=entry?h*760/428:490,x=entry?.right?495-w:5;
    return `<g clip-path="url(#art)"><image x="${x}" y="5" width="${w}" height="${h}" preserveAspectRatio="xMidYMid slice" xlink:href="${photo}"/></g>`;
  }
  const ticks=(radius,n,length)=>many(n,i=>group('rotate('+360*i/n+')',
    path('M0 -'+radius+'v'+(i%5===0?length*1.7:length),'none',metal,i%5===0?1.7:.85)));
  const ring=circle(30,'#061a15','#231805',4)+circle(29,metal)+circle(25.8,'#11342a','#fff0bc',1.1)+ticks(24,48,2);
  const seal=ring+at(0,1,'<use xlink:href="#paw" color="#f8d58a"/>',.94);
  const storySeal=ring+path('M-13 -17H13V17H-13ZM-8 8 -3 2 1 6 6 -2 11 8Z',metal,'#f8d58a',1);
  const glint=(x,y,s)=>at(x,y,'<use xlink:href="#spark"/>',s);
  function frond(){
    return path('M0 0Q39-98 16-192','none',metal,1.6)+many(5,i=>{
      const x=[11,19,23,22,18][i],y=-34-i*32,k=1.15-i*.11;
      return [-1,1].map(side=>group(`translate(${x} ${y}) rotate(${side*(63-i*5)}) scale(${k})`,'<use xlink:href="#leaf"/>')).join('');
    })+at(16,-187,'<use xlink:href="#leaf"/>',.68);
  }
  const branch=frond();
  const waves=many(33,i=>path(`M-15 ${328+5*i}C155 ${190+12*i} 310 ${570-i*3} 520 ${298+i*6}`,'none',metal,.9));
  const rosette=many(42,i=>group('rotate('+i*360/42+')','<ellipse cx="0" cy="-63" rx="45" ry="94" fill="none" stroke="url(#metal)" stroke-width=".9"/>'));
  function sourcePanel(id,tint){
    return rect(tint)+rect('url(#pool)',.63)+group('',waves,.36)+
      at(250,252,group('',rosette,.65)+circle(117,ink,metal,2)+ticks(110,100,6)+circle(95,'none',metal,1))+
      text(250,276,id,Math.min(67,265/id.length),paper,{...center,serif:true})+
      group('translate(4 472) rotate(12)',branch,.7)+group('translate(496 472) scale(-1 1) rotate(12)',branch,.7);
  }
  // Fine interlocking press lines remain visible in the dark stock beneath
  // the type. Edge highlights are offset from their shadows like a struck die.
  const pressLines=many(26,i=>path(
    `M-30 ${596+i*4}Q100 ${560+i*7} 250 ${638+i*1.8}T530 ${585+i*4}`,
    'none',metal,.85));
  const edgeLines=many(18,i=>path(
    `M${15+i*2} 92Q${-10+i} 238 ${21+i*1.8} 382T${15+i*2} 604`,
    'none',metal,.65));
  function laminate(kind){
    const holo=kind==='iridescent',special=kind!=='satin';
    const shine=holo?'url(#spectrum)':metal;
    const pressed=group('',edgeLines,.57)+group('translate(500 0) scale(-1 1)',edgeLines,.57);
    // Printed light is present in the GPU texture, small binder and static fallback.
    // Keep faces clear. Concentrate diffraction at the edges and in two reflected bands.
    return '<g pointer-events="none">'+
      '<g mask="url(#edges)">'+rect(shine,special ? .37 : .14)+rect('url(#etch)',special ? .21 : .09)+
        (holo?rect('url(#prism)',.17):'')+'</g>'+
      '<g mask="url(#bands)">'+rect(shine,holo ? .39 : special ? .26 : .07)+
        (special?rect(holo?'url(#prism)':'url(#etch)',holo ? .11 : .18):'')+'</g>'+
      rect('url(#gloss)',special ? .84 : .56)+group('',pressLines,special ? .18 : .10)+
      (special?pressed:'')+
      (special?[[36,182,1.3],[69,361,.64],[433,111,.81],[460,339,1.5],[395,416,.6],[57,442,1.1],[451,571,.72]].map(a=>glint(...a)).join(''):'')+
      '</g>';
  }
  function frame(kind){
    const edge=kind==='satin'?2.3:4.2;
    const outline='M36 13H464L487 36V664L464 687H36L13 664V36Z';
    const corner=path('M0 72V21L21 0H76M7 52V25L25 7H53','none',metal,2)+
      path('M5 5H19L5 19Z',metal)+path('M0 86l4 7-4 7-4-7Z',metal);
    return '<rect x="3" y="3" width="494" height="694" rx="17" fill="none" stroke="#061712" stroke-width="7"/>'+
      '<rect x="4" y="4" width="492" height="692" rx="16" fill="none" stroke="url(#rim)" stroke-width="'+edge+'"/>'+
      group('translate(0 1.5)',path(outline,'none','#1b1009',2.5),.8)+path(outline,'none',metal,1.3)+
      at(13,13,corner)+group('translate(487 13) scale(-1 1)',corner)+group('translate(13 687) scale(1 -1)',corner)+group('translate(487 687) scale(-1 -1)',corner);
  }
  // The finish remains legible in still thumbnails and reduced motion.
  // Keep the bevel inside the existing 13-unit margin, clear of the portrait.
  function foilRim(kind){
    if(kind==='satin')return '';
    const holo=kind==='iridescent';
    const colors=holo
      ? [[0,'#7160ef'],[.14,'#1ce6de'],[.23,'#acfff5'],[.26,'#26ddff'],
         [.42,'#7459f7'],[.53,'#cd88ff'],[.64,'#805bff'],[.8,'#16f1df'],
         [.89,'#b5faff'],[1,'#8162ff']]
      : [[0,'#995310'],[.12,'#ffc43b'],[.24,'#ffe58a'],[.265,'#fff9ca'],
         [.29,'#ffce42'],[.46,'#c47b0c'],[.57,'#ffbf1d'],[.72,'#ffe378'],
         [.755,'#fff2ad'],[.79,'#f8b420'],[1,'#b06910']];
    const rim=(inset,r,color,width)=>`<rect x="${inset}" y="${inset}" width="${500-2*inset}" height="${700-2*inset}" rx="${r}" fill="none" stroke="${color}" stroke-width="${width}"/>`;
    return '<defs>'+linear('finish-rim',colors,'x2=".65" y2="1"')+'</defs>'+
      rim(6.5,12.5,holo?'#281d59':'#653704',13)+
      rim(6,13,'url(#finish-rim)',10)+
      rim(2,17,holo?'#b2fffa':'#fff1a1',1)+
      rim(10,9,holo?'#5348ad':'#92530d',1);
  }
  function print(kind,body,trim=''){
    const svg=`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1000" height="1400" viewBox="0 0 500 700" data-edition="${edition}" data-finish="${kind}">`+
      definitions(kind)+'<g clip-path="url(#sheet)">'+body+frame(kind)+trim+'</g></svg>';
    return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);
  }
  window.pawPrintFinish=story=>story?.tone==='rose'?'holo':story?.tone==='gold'?'gold':'satin';
  // IDs are local to their publisher. A matching number alone must never
  // select a BC SPCA caption, paired-photo crop or credit in another edition.
  function sourceHost(url){
    try{
      const u=new URL(url);
      return u.protocol==='https:'&&!u.username&&!u.password?u.hostname:'';
    }catch{return '';}
  }
  const shorten=(value,n)=>Array.from(value).length>n?Array.from(value).slice(0,n-1).join('')+'…':value;
  window.pawPrint=(s,i)=>{
    const id=String(s.id),kind=({satin:'satin',gold:'brass',holo:'iridescent'})[window.pawPrintFinish(s)];
    const native=!s.accountSource&&s.url==='https://medical.spca.bc.ca/animal/'+id+'/';
    const entry=native?cases.get(id):undefined;
    const serial=String(s.serial??(i+1)).padStart(3,'0');
    // Compare the immutable string directly. Serializing and revalidating
    // a base64 photograph on every lookup was more costly than the lookup.
    const candidate=entry&&typeof s.photo==='string'?s.photo:'';
    const key=JSON.stringify([id,serial,s.name,s.species,s.need,kind,s.url,native]);
    const cached=cache.get(key);
    if(cached&&cached.photo===candidate)return cached.value;
    const photo=/^data:image\/(?:webp|jpeg|png);base64,[A-Za-z0-9+/]+=*$/.test(candidate)?candidate:'';
    const species=shorten(String(entry?.species||s.species||'Animal').toUpperCase(),16);
    const caption=native?(photo&&id==='1606'?'One of Dorthea’s five newborn kittens':entry?.caption||String(s.need||'Animal care')):
      sourceHost(s.url)||'Source appeal';
    const name=shorten(String(s.name||'Animal story'),34);
    const size=Math.min(68,905/name.length);
    const marks=kind==='satin'?1:kind==='brass'?2:3;
    const label=kind==='iridescent'?'HOLO FOIL':kind==='brass'?'GOLD FOIL':'SATIN';
    const title=color=>text(35,513,name,size,color,{serif:true,space:-1.5});
    const tagWidth=Math.max(102,39+species.length*12);
    const body=rect(ink)+(photo?portrait(photo,entry):sourcePanel(native?id:serial,entry?.tint||'#214a3e'))+
      rect('url(#shade)')+laminate(kind)+
      at(53,53,native?seal:storySeal)+group('translate('+(466-tagWidth)+' 34)',path('M0 0H'+tagWidth+'V33H12L0 21Z',ink,metal,1.3)+
        text(tagWidth/2+2,23,species,16,paper,{...center,space:1.7}))+
      group('translate(0 2)',title('#020b09'))+title(kind==='satin'?paper:metal)+
      text(36,552,caption,Math.min(23,906/caption.length),paper,{weight:400})+
      path('M33 580H225L234 586H266L275 580H467','none',metal,1.4)+
      at(250,584,path('M0-9 7 0 0 9-7 0Z',metal))+glint(250,584,.42)+
      text(36,617,native?'BC SPCA APPEAL':'SOURCE ID',15,'#e4cf9f',{space:1.65})+
      text(36,657,id,native?31:Math.min(26,205/id.length),paper,{serif:true})+
      text(250,617,label,15,metal,{...center,space:1.55})+
      at(250,647,many(marks,j=>at((j-(marks-1)/2)*19,0,path('M0-9 6 0 0 9-6 0Z',metal))))+
      text(464,617,'FIELD NOTES',15,'#e4cf9f',{...end,space:1.65})+
      text(464,657,(native?'01   /   ':'No. ')+serial,22,paper,{...end,space:1.1});
    const value=print(kind,body,foilRim(kind));
    cache.set(key,{photo:candidate,value});
    return value;
  };

  const branding=window.pawCampaignConfig;
  const backBrand=branding?.portable?branding.charityName:'Pawprints';
  const backTitle=branding?.portable?branding.title:'THE CARE PACK';
  window.pawBack=print('brass',rect('url(#pool)')+group('translate(0 125)',waves,.44)+
    at(250,294,group('',rosette,.8)+circle(104,ink,metal,2)+ticks(96,96,7)+circle(77,'none',metal,1)+
      at(0,3,branding?.portable?path('M0-14 10 0 0 14 -10 0Z',metal):'<use xlink:href="#paw" color="#f5d493"/>',2.5))+
    group('translate(25 685) rotate(16)',branch,.75)+group('translate(475 685) scale(-1 1) rotate(16)',branch,.75)+
    text(250,87,'FIELD NOTES   /   01',18,metal,{...center,space:3.1})+
    text(250,527,backBrand,branding?.portable?Math.min(60,500/backBrand.length):79,paper,{...center,serif:true,space:-3})+
    text(250,566,backTitle,branding?.portable?Math.min(18,410/backTitle.length):18,metal,{...center,space:3.5})+laminate('satin'));
})();
