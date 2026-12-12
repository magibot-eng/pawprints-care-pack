// Shared 5:7 issuance. Text and photography are immutable campaign data.
(()=>{
  const {asImage,glint,face,treeLine,dual,defs}=window.nightStamp;
  const amber='#ffca70';
  const cache=new Map(), esc=x=>String(x).replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[x]));
  const label=(x,y,content,size,fill,align='middle',space=0,font='Arial',weight=700)=>'<text x="'+x+'" y="'+y+'" fill="'+fill+'" text-anchor="'+align+'" font-weight="'+weight+'" font-family="'+font+'" font-size="'+size+'" letter-spacing="'+space+'">'+esc(content)+'</text>';
  const palette={
    satin:['#c9e9da','#497b7b','#edfff0','#62aea6','#f3ffe9','#032628','#113b39','SATIN'],
    brass:['#eda22c','#ffd76a','#ffae28','#fff1a1','#a6580d','#291510','#662b15','GOLD'],
    iridescent:['#9e76ff','#2ee9ed','#bf92ff','#a3fff5','#8062f5','#160e32','#382169','HOLOGRAPHIC']
  };
  const star=(x,y,fill)=>'<path transform="translate('+x+' '+y+')" fill="'+fill+'" d="M0 -10 3 -3 10 0 3 3 0 10 -3 3 -10 0 -3 -3Z"/>';
  const badge=dual('<use xlink:href="#bough" transform="translate(215 465) rotate(-92) scale(.56 .78)"/>');
  const mark='<g fill="currentColor"><ellipse cx="-14" cy="-4" rx="4" ry="5.9" transform="rotate(-23 -14 -4)"/><ellipse cx="-5" cy="-12" rx="4.4" ry="6.2"/><ellipse cx="5" cy="-12" rx="4.4" ry="6.2"/><ellipse cx="14" cy="-4" rx="4" ry="5.9" transform="rotate(23 14 -4)"/><path d="M-13 10C-13 5-6-3 0-3S13 5 13 10C13 17 5 13 0 13S-13 17-13 10Z"/></g>';
  const trim='url(#ore)',paper='#fff7e5';
  function engrave(kind,body){
    const p=palette[kind],stops=p.slice(0,5).concat(p.slice(0,5).reverse()).map((c,i)=>'<stop offset="'+i/9+'" stop-color="'+c+'"/>').join('');
    const decor=dual('<path d="M19 126V54L54 19H145M26 91V57L57 26H99M19 603V646L54 681H126M25 625V643L57 675H99" fill="none" stroke="url(#ore)" stroke-width="2"/><path d="M19 19H44L19 44ZM19 681H43L19 657Z" fill="url(#ore)"/>');
    return asImage(defs+'<defs><linearGradient id="ore" x2=".75" y2="1">'+stops+'</linearGradient><linearGradient id="stock" x2=".18" y2="1"><stop stop-color="'+p[6]+'"/><stop offset="1" stop-color="'+p[5]+'"/></linearGradient><linearGradient id="lip" x2="0" y2="1"><stop offset=".6" stop-opacity="0"/><stop offset=".97" stop-color="'+p[5]+'" stop-opacity=".92"/></linearGradient><clipPath id="view"><path d="M22 58 58 22H442L478 58V411Q391 470 250 470Q109 470 22 411Z"/></clipPath><clipPath id="shape"><rect width="500" height="700" rx="20"/></clipPath></defs><g clip-path="url(#shape)"><rect width="500" height="700" fill="'+trim+'"/><rect x="13" y="13" width="474" height="674" rx="9" fill="url(#stock)"/>'+body+decor+'<rect x="2" y="2" width="496" height="696" rx="18" fill="none" stroke="#fff" stroke-opacity=".78" stroke-width="2"/><rect x="10" y="10" width="480" height="680" rx="12" fill="none" stroke="#041521" stroke-opacity=".72" stroke-width="2"/></g>').replace('%3Csvg','%3Csvg%20data-finish%3D%22'+kind+'%22');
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
  window.pawPrintFinish=story=>story?.tone==='rose'?'holo':story?.tone==='gold'?'gold':'satin';
  function sourceHost(url){try{const u=new URL(url);return u.protocol==='https:'&&!u.username&&!u.password?u.hostname:'';}catch{return '';}}
  const shorten=(s,n)=>[...s].length>n?[...s].slice(0,n-1).join('')+'…':s;
  window.pawPrint=(s,i)=>{
    const id=String(s.id),kind=({satin:'satin',gold:'brass',holo:'iridescent'})[window.pawPrintFinish(s)];
    const native=!s.accountSource&&s.url==='https://medical.spca.bc.ca/animal/'+id+'/';
    const entry=native?cases.get(id):undefined;
    const serial=String(s.serial??(i+1)).padStart(3,'0');
    const candidate=entry&&typeof s.photo==='string'?s.photo:'';
    const key=JSON.stringify([id,serial,s.name,s.species,s.need,kind,s.url,native]);
    const cached=cache.get(key);
    if(cached&&cached.photo===candidate)return cached.value;
    const photo=/^data:image\/(?:webp|jpeg|png);base64,[A-Za-z0-9+/]+=*$/.test(candidate)?candidate:'';
    const species=shorten(String(entry?.species||s.species||'Animal').toUpperCase(),16);
    const caption=native?(photo&&id==='1606'?'One of Dorthea’s five newborn kittens':entry?.caption||String(s.need||'Animal care')):
      sourceHost(s.url)||'Source appeal';
    const name=shorten(String(s.name||'Animal story'),34);
    const p=palette[kind],marks=kind==='satin'?1:kind==='brass'?2:3,accent=kind==='brass'?'#ffcd68':kind==='iridescent'?'#96f9fc':'#c1e4ce';
    const photoH=id==='1574'?585:id==='1613'?652:536,photoW=photoH*760/428;
    const art=photo?'<image x="'+(entry.right?478-photoW:id==='1574'?-32:id==='1613'?-88:22)+'" y="-12" width="'+photoW+'" height="'+photoH+'" xlink:href="'+photo+'"/>':
      '<rect width="500" height="520" fill="url(#sky)"/>'+treeLine(17,489,3,'#163c3f')+label(250,255,serial,94,paper,'middle',-4,'Georgia');
    const type=species.length*14+37, badgeColor=kind==='brass'?'#ffd37b':kind==='iridescent'?'#b3fffb':'#ccf5e2';
    const epaulette=dual('<g transform="translate(202 473) rotate(-93) scale(.42 .78)"><use xlink:href="#bough"/></g>');
    const lower='<g opacity=".23" fill="none" stroke="'+trim+'">'+Array.from({length:18},(_,i)=>'<path d="M18 '+(445+4*i)+'Q76 '+(486+5*i)+' 136 '+(475+i)+'M482 '+(445+4*i)+'Q424 '+(486+5*i)+' 364 '+(475+i)+'"/>').join('')+'</g>';
    const body='<g clip-path="url(#view)">'+art+'<rect width="500" height="472" fill="url(#lip)"/><rect width="500" height="472" fill="url(#etch)" opacity=".53"/></g>'+
      '<path d="M20 408Q106 470 250 470T480 408M20 418Q106 478 250 478T480 418" fill="none" stroke="'+trim+'" stroke-width="3"/>'+lower+'<g opacity=".88">'+epaulette+'</g>'+
      '<path d="M48 46H'+(48+type)+'L'+(36+type)+' 80H36Z" fill="'+p[5]+'" stroke="'+trim+'" stroke-width="2"/>'+
      label(42+type/2,70,species,19,paper,'middle',1.2)+
      '<path d="M350 22H444L465 45V84L450 99H365L350 84Z" fill="'+p[5]+'" stroke="'+trim+'" stroke-width="2"/>'+
      label(407,61,serial,31,accent,'middle',1,'Georgia')+Array.from({length:marks},(_,n)=>star(407+(n-(marks-1)/2)*22,80,accent)).join('')+
      '<circle cx="250" cy="467" r="34" fill="'+p[5]+'" stroke="'+trim+'" stroke-width="5"/><circle cx="250" cy="467" r="28" fill="none" stroke="'+trim+'" stroke-width="1"/>'+
      (native?'<g transform="translate(250 469)" color="'+badgeColor+'">'+mark+'</g>':glint(250,467,20,accent))+
      label(250,557,name,Math.min(67,790/name.length),paper,'middle',-1.3,'Georgia',500)+
      label(250,592,caption,Math.min(25,838/caption.length),paper,'middle',0,'Arial',400)+
      '<path d="M43 616H231M269 616H457" stroke="'+trim+'" stroke-width="1.5"/>'+glint(250,616,12,accent)+
      label(50,652,native?'BC SPCA · '+id:'ID '+id,native?19:Math.min(19,250/id.length),accent,'start',.8)+label(450,652,p[7],18,accent,'end',1.8);
    const value=engrave(kind,body);cache.set(key,{photo:candidate,value});return value;
  };
  const cfg=window.pawCampaignConfig;
  const brand=cfg?.portable?cfg.charityName:'Pawprints';
  const back=cfg?.portable?glint(250,285,120,amber):face;
  window.pawBack=engrave('brass',
    '<rect x="24" y="24" width="452" height="652" fill="#07292c"/><g transform="translate(250 305)">'+
    Array.from({length:91},(_,i)=>'<ellipse rx="91" ry="201" fill="none" stroke="#ffcb75" stroke-opacity=".47" stroke-width="1.2" transform="rotate('+i*180/91+')"/>').join('')+
    '</g><circle cx="250" cy="305" r="151" fill="#064341" stroke="url(#ore)" stroke-width="4"/><g transform="translate(60 88) scale(.76)">'+back+'</g>'+badge+
    label(250,84,'FIELD NOTES',19,amber,'middle',3.5)+label(250,564,brand,Math.min(72,660/brand.length),trim,'middle',-3,'Georgia')+
    label(250,616,cfg?.portable?shorten(String(cfg.title),24):'THE CARE PACK',19,paper,'middle',cfg?.portable?1:3.5)+glint(250,650,16,amber));
})();
