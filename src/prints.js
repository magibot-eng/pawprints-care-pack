// Pawprints, Field Notes 01. The caller supplies approved or private photographs.
// Each edition is a self-contained print. The same bytes feed images and GPU textures.
(()=>{
  const edition='field-notes-01.v2',cache=new Map();
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
  const url=body=>'data:image/svg+xml;charset=utf-8,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1000" height="1400" viewBox="0 0 500 700" data-edition="'+edition+'">'+body+'</svg>');
  const many=(n,f)=>Array.from({length:n},(_,i)=>f(i)).join('');
  const g=(transform,body,attrs='')=>`<g transform="${transform}" ${attrs}>${body}</g>`;
  const path=(d,fill,stroke='none',w=1)=>`<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"/>`;
  const line=(d,c,w)=>path(d,'none',c,w);
  const oval=(x,y,rx,ry,c)=>`<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${c}"/>`;
  const both=f=>f+g('scale(-1 1)',f);
  const at=(x,y,s,a,body)=>g(`translate(${x} ${y}) rotate(${a}) scale(${s})`,body);
  const text=(x,y,t,size,c,serif=false,spacing=0,anchor='middle',weight=serif?600:700)=>`<text x="${x}" y="${y}" fill="${c}" font-family="${serif?'Georgia,serif':'Helvetica,Arial,sans-serif'}" font-size="${size}" font-weight="${weight}" letter-spacing="${spacing}" text-anchor="${anchor}">${esc(t)}</text>`;
  const grad=(id,colors,angle='x2="0" y2="1"')=>`<linearGradient id="${id}" ${angle}>${colors.map((c,i)=>`<stop offset="${i/(colors.length-1)}" stop-color="${c}"/>`).join('')}</linearGradient>`;
  const ink='#121d29',cream='#fff0c9',gold='#f3c87d',metal='url(#metal)';
  const star=path('M0 -12 Q2 -2 9 0 Q2 2 0 12 Q-2 2 -9 0 Q-2 -2 0 -12',cream);
  const paw=oval(0,4,8,6,gold)+both(oval(3.7,-5,2.7,4,gold)+oval(10,-1,2.5,3.6,gold));
  const frame=`<rect x="9" y="9" width="482" height="682" rx="19" stroke="url(#metal)" stroke-width="4" fill="none"/><rect x="16" y="16" width="468" height="668" rx="14" stroke="#f6ca7d" fill="none"/>`+
    many(4,i=>g(`translate(${i%2?500:0} ${i>1?700:0}) scale(${i%2?-1:1} ${i>1?-1:1})`,line('M17 83Q17 18 83 17M21 50Q28 27 50 21',gold,2)+at(33,33,.72,45,star)));
  const defs=(palette,foil)=>'<defs>'+grad('metal',foil?['#b48cd6','#93fff0','#fff6b2','#f69abc','#c7bdff','#adfff0']:['#a46a34','#fff2bb','#c68e47','#ffe6a2','#a86732'],'x2="1" y2=".48"')+grad('sky',palette.slice(0,3))+'</defs>';
  // Tiny deterministic flecks suggest a screen print without SVG filters or external textures.
  const grain='<pattern id="grain" width="103" height="109" patternUnits="userSpaceOnUse">'+many(180,i=>oval(i*71%103,i*i*43%109,.43+i%4*.12,.48,i%2?'#fff6c737':'#10141f33'))+'</pattern>';
  // These appeal images are paired photographs, 760 × 428 with a white gutter.
  // Select one intact panel and tune its vertical crop per subject. Unrecognized
  // photos use the ordinary centered crop. No external URL is ever requested.
  const cases=new Map([
    ['1613',{top:0,colors:['#662d23','#341922'],lines:['Figaro needed treatment for burns','on all four paws after an accident.']}],
    ['1606',{top:.21,colors:['#29543f','#112f2a'],lines:['Dorthea was nursing five newborn','kittens when she needed care for','an infection.']}],
    ['1601',{top:.12,colors:['#254e74','#15233f'],lines:['Nineteen cats and kittens came','into care from one property over','several days.']}],
    ['1596',{top:.18,colors:['#7a5022','#37271c'],lines:['Spot and nine other dogs came','into care after living outdoors.']}],
    ['1574',{top:.02,colors:['#693558','#291b42'],lines:['An abscess left Fluffy struggling','to open one eye. She needed','urgent veterinary care.']}]
  ]);
  const box=(x,y,w,h,fill,stroke='none',sw=1,r=0)=>
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`;
  const trim=(value,n)=>value.length>n?value.slice(0,n-1).trimEnd()+'…':value;
  // The public edition identifies the actual appeal. Its case ID is distinct
  // from the collectible's position in the five-card set.
  function casePanel(id){
    const number=String(id);
    return box(31,96,438,374,'url(#sky)')+
      '<g opacity=".24">'+many(48,i=>g('rotate('+(i*7.5)+' 250 280)',line('M250 75V139',gold,i%3?1:2)))+'</g>'+
      box(45,110,410,346,'none',metal,1,5)+
      line('M87 184H173M327 184H413M110 373H390',gold,1)+
      text(250,192,'C A S E',22,gold)+
      text(250,328,number,Math.min(142,560/number.length),cream,true,-2,'middle',500)+
      at(250,373,.8,0,star)+
      text(250,416,'BC SPCA APPEAL',20,cream,false,2.4);
  }
  function photoWindow(photo,entry){
    const base=box(31,96,438,374,'#313b40');
    // Map the left 370 source pixels to the aperture. Keep both the gutter
    // and the unrelated second composition outside the clipped area.
    const w=entry?438*760/370:438,h=entry?438*428/370:374;
    const y=entry?96-(h-374)*entry.top:96;
    return base+`<image x="31" y="${y}" width="${w}" height="${h}" preserveAspectRatio="xMidYMid slice" xlink:href="${photo}"/>`;
  }
  window.pawPrint=(s,i)=>{
    const entry=cases.get(String(s.id)),foil=s.tone==='rose';
    const photo=typeof s.photo==='string'&&/^data:image\/(?:webp|jpeg|png);base64,[A-Za-z0-9+/]+=*$/.test(s.photo)?s.photo:'';
    const key=JSON.stringify([edition,s.id,i,s.name,s.species,s.need,foil,photo]);
    if(cache.has(key))return cache.get(key);
    const name=trim(String(s.name||'Animal story'),30);
    const species=trim(String(s.species||'Animal').toUpperCase(),11);
    const category=trim(String(s.need||'Care appeal').toUpperCase(),31);
    const serial=String(i+1).padStart(3,'0');
    const colors=entry?.colors||['#20524c','#15262f'];
    const details=[...(entry?.lines||['Open the original appeal to read','the full story.'])];
    if(photo&&String(s.id)==='1606')details[2]+=' One kitten is pictured.';
    const svg=defs([...colors,'#0e1924'],foil)+
      '<defs><clipPath id="photo">'+box(31,96,438,374,'white')+'</clipPath>'+
      grad('stock',['#fff6db','#f3e8cb','#fffae7'],'x2=".94" y2="1"')+'</defs>'+
      box(0,0,500,700,'#0d141b','none',1,24)+
      box(10,10,480,680,'url(#sky)',metal,4,17)+box(18,18,464,664,'none',metal,1,10)+
      text(35,70,name,Math.min(49,650/name.length),cream,true,0,'start')+
      text(462,64,species,Math.min(17,90/species.length),foil?'#baffed':gold,false,1.6,'end')+
      box(27,92,446,382,'#111820',metal,3,2)+
      '<g clip-path="url(#photo)">'+(photo?photoWindow(photo,entry):casePanel(s.id))+'</g>'+
      box(27,483,446,140,'url(#stock)',metal,2,2)+
      text(46,513,category,Math.min(17,420/category.length),'#543b25',false,1.5,'start')+
      line('M46 525H454','#b08a51',1)+
      details.map((t,n)=>text(46,555+27*n,t,24,ink,false,0,'start',400)).join('')+
      text(33,661,'FIELD NOTES   01',16,cream,false,1.65,'start')+
      (foil?text(250,661,'✦  FOIL',17,'#adffeb',false,1):at(250,655,.92,0,star))+
      text(465,661,'NO.  '+serial,17,cream,false,1.5,'end');
    const result=url(svg);cache.set(key,result);return result;
  };
  window.pawBack=url(defs(['#164f49','#092c30','#071f28'],false)+grain+'<rect width="500" height="700" rx="24" fill="url(#sky)"/>'+
    at(250,300,1,0,many(96,i=>g('rotate('+i*3.75+')',line('M0 -85L0 -'+(i%2?153:168),'#bc9d615d',1)))+
      many(4,i=>'<circle r="'+[83,89,165,172][i]+'" fill="none" stroke="url(#metal)" stroke-width="2"/>')+at(0,0,4.1,0,paw))+
    at(250,88,1.8,0,star)+text(250,533,'PAWPRINTS',47,cream,true,2)+text(250,574,'THE CARE PACK',18,gold,false,5)+at(250,616,1,0,star)+
    '<rect x="18" y="18" width="464" height="664" fill="url(#grain)"/>'+frame);
})();
