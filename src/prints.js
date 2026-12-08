// One self-contained print per face, shared by the gallery, inspector and GPU.
// Only the private importer supplies photographs. No remote images are fetched.
(()=>{
  const edition='field-notes-01.v3',cache=new Map();
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
  const url=body=>'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1000" height="1400" viewBox="0 0 500 700" data-edition="'+edition+'">'+body+'</svg>');
  const forest='#153b2d',ink='#17372a',paper='#f8f1df',brass='#ddbe80',metal='url(#brass)';
  const many=(n,draw)=>Array.from({length:n},(_,i)=>draw(i)).join('');
  const rect=(x,y,w,h,fill,r=0)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}"/>`;
  const rule=(d,color,width=1)=>`<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}"/>`;
  const type=(x,y,t,size,color,{serif=false,weight=serif?400:650,space=0,align='start'}={})=>
    `<text x="${x}" y="${y}" text-anchor="${align}" font-family="${serif?'Georgia,serif':'Helvetica,Arial,sans-serif'}" font-weight="${weight}" font-size="${size}" letter-spacing="${space}" fill="${color}">${esc(t)}</text>`;
  const defs=`<defs>
    <linearGradient id="brass" x2="1" y2=".28"><stop stop-color="#ac7c3d"/><stop offset=".27" stop-color="#f4d99a"/><stop offset=".55" stop-color="#c09a57"/><stop offset=".82" stop-color="#f5daa1"/><stop offset="1" stop-color="#bb8a45"/></linearGradient>
    <linearGradient id="paper" x2=".3" y2="1"><stop stop-color="#fffaf0"/><stop offset="1" stop-color="#eee3c9"/></linearGradient>
    <clipPath id="sheet"><rect x="3" y="3" width="494" height="694" rx="16"/></clipPath>
    <clipPath id="window"><rect x="10" y="10" width="480" height="460" rx="8"/></clipPath>
  </defs>`;
  const stamp=(x,y,scale)=>`<g transform="translate(${x} ${y}) scale(${scale})" fill="url(#brass)">
    <ellipse cx="-21" cy="-5" rx="6.5" ry="9" transform="rotate(-24 -21 -5)"/>
    <ellipse cx="-8" cy="-17" rx="7" ry="10"/><ellipse cx="8" cy="-17" rx="7" ry="10"/>
    <ellipse cx="21" cy="-5" rx="6.5" ry="9" transform="rotate(24 21 -5)"/>
    <path d="M-19 15C-19 7-8-5 0-5S19 7 19 15C19 26 6 21 0 20S-19 26-19 15Z"/></g>`;
  // The archival files are paired 760 × 428 photographs. Keep the original
  // portrait, with no stretching, gutter, overlays or synthesized edges.
  const cases=new Map([
    ['1613',{top:0,caption:'Treatment for burns on all four paws',tint:'#28493c'}],
    ['1606',{top:.21,caption:'Care for a nursing mother and five kittens',tint:'#41553f'}],
    ['1601',{top:.12,caption:'A group brought into care over several days',tint:'#254854'}],
    ['1596',{top:.18,caption:'One of ten dogs brought in from outdoors',tint:'#514635'}],
    ['1574',{top:.02,caption:'Urgent treatment for a facial abscess',tint:'#453846'}],
    ['1583',{top:.16,species:'Cat',caption:'A new home for Lindsay',tint:'#2c4f43'}],
    ['1577',{top:0,species:'Cats',caption:'Two companions whose guardian fell ill',tint:'#46563e'}],
    ['1592',{top:0,right:true,caption:'Found injured at just two months old',tint:'#294954'}],
    ['1588',{top:.86,species:'Wildlife',caption:'Care for a young raccoon caught in a trap',tint:'#53402f'}]
  ]);
  function portrait(photo,entry){
    const w=entry?480*760/370:480,h=entry?480*428/370:460;
    const y=entry?10-(h-460)*entry.top:10;
    const x=entry?.right?490-w:10;
    return `<image x="${x}" y="${y}" width="${w}" height="${h}" preserveAspectRatio="xMidYMid slice" xlink:href="${photo}"/>`;
  }
  // Fine engraved curves give the numbered source panel its own identity.
  function engraving(offset=0){
    return '<g opacity=".34">'+many(42,i=>{
      const y=355+i*5.5;
      return rule(`M-20 ${y-95+offset} C110 ${y+95-i*2},290 ${y-98+offset},530 ${y-16-i*2}`,brass,.9);
    })+'</g>';
  }
  function sourcePanel(id,i,tint){
    return rect(10,10,480,460,tint)+engraving(i*12)+
      type(250,112,'BC SPCA APPEAL',19,brass,{space:3.1,align:'middle'})+
      type(250,279,id,Math.min(172,610/id.length),paper,{serif:true,space:-5,align:'middle'});
  }
  const finish=body=>url(defs+rect(0,0,500,700,metal,18)+'<g clip-path="url(#sheet)">'+body+'</g>');
  window.pawPrint=(s,i)=>{
    const id=String(s.id),entry=cases.get(id),foil=s.tone==='rose';
    const photo=typeof s.photo==='string'&&/^data:image\/(?:webp|jpeg|png);base64,[A-Za-z0-9+/]+=*$/.test(s.photo)?s.photo:'';
    const key=JSON.stringify([edition,id,i,s.name,s.species,s.need,foil,photo]);
    if(cache.has(key))return cache.get(key);
    const name=String(s.name||'Animal story'),species=String(entry?.species||s.species||'Animal').toUpperCase();
    const caption=photo&&id==='1606'?'One of Dorthea’s five newborn kittens':entry?.caption||String(s.need||'Animal care');
    const serial=String(i+1).padStart(3,'0');
    const art=photo?portrait(photo,entry):sourcePanel(id,i,entry?.tint||forest);
    const print=finish(rect(0,0,500,700,forest)+
      '<g clip-path="url(#window)">'+art+'</g>'+
      rect(10,470,480,151,'url(#paper)')+rect(10,470,480,3,metal)+
      type(29,546,name,Math.min(67,850/name.length),ink,{serif:true,space:-1.8})+
      type(31,591,caption,Math.min(23,894/caption.length),'#34483c',{weight:400})+
      type(30,666,'FIELD NOTES  01',16,brass,{space:1.8})+
      type(250,666,species,16,paper,{space:1.8,align:'middle'})+
      (foil?type(385,666,'FOIL',15,brass,{space:1.2,align:'end'}):'')+
      type(469,667,serial,27,metal,{serif:true,align:'end'}));
    cache.set(key,print);return print;
  };
  window.pawBack=finish(rect(0,0,500,700,forest)+
    '<g transform="translate(0 190)">'+engraving(18)+'</g>'+
    type(250,78,'FIELD NOTES     /     01',17,brass,{space:2.6,align:'middle'})+
    stamp(250,278,1.65)+type(250,389,'Pawprints',79,paper,{serif:true,space:-3,align:'middle'})+
    type(250,436,'THE CARE PACK',18,brass,{space:3.4,align:'middle'}));
})();
