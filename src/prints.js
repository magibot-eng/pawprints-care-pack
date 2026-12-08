// Pawprints, Field Notes 01. Original vector illustrations, not likenesses.
// Each edition is a self-contained print. The same bytes feed images and GPU textures.
(()=>{
  const edition='field-notes-01.v1',cache=new Map();
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
  const url=body=>'data:image/svg+xml;charset=utf-8,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="1400" viewBox="0 0 500 700" data-edition="'+edition+'">'+body+'</svg>');
  const many=(n,f)=>Array.from({length:n},(_,i)=>f(i)).join('');
  const g=(transform,body,attrs='')=>`<g transform="${transform}" ${attrs}>${body}</g>`;
  const path=(d,fill,stroke='none',w=1)=>`<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"/>`;
  const line=(d,c,w)=>path(d,'none',c,w);
  const oval=(x,y,rx,ry,c)=>`<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${c}"/>`;
  const disc=(x,y,r,c)=>oval(x,y,r,r,c);
  const both=f=>f+g('scale(-1 1)',f);
  const at=(x,y,s,a,body)=>g(`translate(${x} ${y}) rotate(${a}) scale(${s})`,body);
  const text=(x,y,t,size,c,serif=false,spacing=0,anchor='middle')=>`<text x="${x}" y="${y}" fill="${c}" font-family="${serif?'Georgia,serif':'Helvetica,Arial,sans-serif'}" font-size="${size}" font-weight="${serif?600:700}" letter-spacing="${spacing}" text-anchor="${anchor}">${esc(t)}</text>`;
  const grad=(id,colors,angle='x2="0" y2="1"')=>`<linearGradient id="${id}" ${angle}>${colors.map((c,i)=>`<stop offset="${i/(colors.length-1)}" stop-color="${c}"/>`).join('')}</linearGradient>`;
  const ink='#121d29',cream='#fff0c9',gold='#f3c87d',metal='url(#metal)';
  const star=path('M0 -12 Q2 -2 9 0 Q2 2 0 12 Q-2 2 -9 0 Q-2 -2 0 -12',cream);
  const paw=oval(0,4,8,6,gold)+both(oval(3.7,-5,2.7,4,gold)+oval(10,-1,2.5,3.6,gold));
  const frame=`<rect x="9" y="9" width="482" height="682" rx="19" stroke="url(#metal)" stroke-width="4" fill="none"/><rect x="16" y="16" width="468" height="668" rx="14" stroke="#f6ca7d" fill="none"/>`+
    many(4,i=>g(`translate(${i%2?500:0} ${i>1?700:0}) scale(${i%2?-1:1} ${i>1?-1:1})`,line('M17 83Q17 18 83 17M21 50Q28 27 50 21',gold,2)+at(33,33,.72,45,star)));
  const defs=(palette,foil)=>'<defs>'+grad('metal',foil?['#b48cd6','#93fff0','#fff6b2','#f69abc','#c7bdff','#adfff0']:['#a46a34','#fff2bb','#c68e47','#ffe6a2','#a86732'],'x2="1" y2=".48"')+grad('sky',palette.slice(0,3))+grad('panel',['#101a2600','#101a26ed','#0e1823'])+'<clipPath id="trim"><rect x="17" y="17" width="466" height="666" rx="14"/></clipPath></defs>';
  // Tiny deterministic flecks suggest a screen print without SVG filters or external textures.
  const grain='<pattern id="grain" width="103" height="109" patternUnits="userSpaceOnUse">'+many(180,i=>oval(i*71%103,i*i*43%109,.43+i%4*.12,.48,i%2?'#fff6c737':'#10141f33'))+'</pattern>';
  const palettes={
    1613:['#122840','#b6503d','#ffaf53','#1a5b59','#469085','#ff6037','#ffd776'],
    1606:['#133b35','#709774','#f5d798','#214b3b','#91ad65','#fff3bc','#fcb653'],
    1601:['#181c52','#4065a2','#7ccee6','#192f57','#4a899c','#a5e4fe','#f4c18b'],
    1596:['#124f65','#72b5ba','#ffbf49','#244d42','#78a05b','#ffb312','#ffef9c'],
    1574:['#331c55','#ad4681','#ffad94','#422b56','#9e5287','#ffa7be','#fff4bc']
  };
  function sky(p,id){
    const night=id==='1601'||id==='1574',cy=night?206:245;
    return '<rect width="500" height="700" fill="url(#sky)"/>'+
      at(250,cy,1,0,many(56,i=>g('rotate('+i*360/56+')',path('M-1 -122L-7 -400L6 -400L1 -122','#ffdfa318')))+disc(0,0,161,night?'#fff0c7':'#ffce6d')+
        '<circle r="170" fill="none" stroke="#ffdb91" stroke-width="1.5"/><circle r="176" fill="none" stroke="#ffdb91" stroke-dasharray="1 6" stroke-width="2"/>'+
        many(25,i=>line('M-'+Math.floor(Math.sqrt(161**2-(i*10-85)**2))+' '+(i*10-85)+'h'+2*Math.floor(Math.sqrt(161**2-(i*10-85)**2)),night?'#e7afe24d':'#bc553f45',.8+i*.22)))+
      many(30,i=>at(28+i*139%446,80+i*i*41%295,.2+(i%6)/10,0,star))+
      path('M0 302L69 252L135 323L172 296L291 388L385 265L500 324V700H0',p[4])+
      path('M0 296Q140 408 257 384T500 280V700H0',p[3]);
  }
  function branch(c,d){
    return line('M0 0Q-8 -85 0 -161',d,2)+many(5,i=>both(at(-3,-i*26-6,1-i*.105,i*3,path('M0 0Q-61 -3 -58 -60Q-14 -59 0 0',c)+path('M0 0Q-31 -9 -58 -60Q-14 -59 0 0',d)+line('M0 0L-48 -46','#ffda8c88',1))))+oval(0,-158,7,20,d);
  }
  function flower(c,d,n){
    return many(n,i=>g('rotate('+i*360/n+')',path('M0 0Q-24 -29 -9 -42Q-3 -48 0 -44Q14 -49 15 -32Q15 -17 0 0',c)+line('M0 -4L-5 -29M0 -5L6 -32','#57294066',1.3)))+disc(0,0,11,d)+many(14,i=>at(0,0,1,i*137,disc(i*.65,0,1.4,ink)));
  }
  function garden(p,id,front){
    const sprig='<use href="#sprig"/>',bloom='<use href="#bloom"/>';
    if(!front)return '<defs><g id="sprig">'+branch(p[3],p[4])+'</g><g id="bloom">'+flower(p[5],p[6],id==='1596'?14:id==='1574'?6:9)+'</g></defs>'+at(18,485,1.44,9,sprig)+at(480,438,1.18,-21,sprig)+at(48,331,.72,18,sprig)+at(475,286,.6,-10,sprig);
    return [[3,580,1.1,25],[485,580,1.27,-33],[98,584,.88,-27],[390,577,.83,31]].map(a=>at(...a,sprig)).join('')+
      [[55,415,.63,18],[97,490,1.05,-16],[29,525,.73,7],[453,383,.48,6],[428,464,.89,23],[475,519,1.2,7],[357,522,.58,5],[151,540,.46,0]].map(a=>at(...a,bloom)).join('');
  }
  const coats={
    tux:[ink,'#344052','#101823','#fff0cd','#7ce0ba'],ginger:['#ce6432','#f9a651','#803d2c','#ffedc2','#a9ddac'],
    grey:['#586b83','#8298af','#243853','#f6e8cc','#ffce5f'],snow:['#eacbc4','#fff3db','#ad8b9f','#fff9ec','#75cbe5'],
    black:['#191e31','#3b3453','#151728','#3c3c5c','#f6c453']
  };
  function eye(color,closed){
    if(closed)return line('M27 15Q53 -3 79 13',ink,6);
    return path('M24 11 Q50 -18 86 0 Q76 37 44 31 Q30 28 24 11',ink,ink,4)+
      path('M30 12 Q52 -9 79 3 Q70 31 46 26 Q35 24 30 12',color)+
      path('M31 12Q53 -9 79 3L74 11Q54 4 31 17','#24404472')+
      oval(54,12,9,16,ink)+disc(48,5,4.7,'white')+disc(64,18,2.4,cream)+line('M36 36Q64 48 83 23','#d9b571',1.3);
  }
  function cat(type,closed=false,ruff=false){
    const [base,light,dark,bib,iris]=coats[type];
    const head='M0 -82Q-29 -82 -62 -70L-117 -136Q-133 -114 -119 -9L-132 26L-119 21L-128 48Q-82 99 0 106Q82 99 128 48L119 21L132 26L119 -9Q133 -114 117 -136L62 -70Q29 -82 0 -82Z';
    return path('M-157 246 Q-151 116 -76 66 L76 66 Q149 124 157 246',base,dark,3)+
      path('M-74 63L-98 139L-69 124L-54 186L-38 171L-11 234L19 188L33 203L52 159L68 169L92 117L69 57',bib)+
      (ruff?many(20,i=>g('rotate('+(i*9-85)+' 0 12)',path('M-28 68L-8 157L26 68',i%2?bib:light))):'')+
      path(head,base,dark,3)+both(path('M79 -66L114 -119L108 -29',dark)+path('M85 -66L111 -106L102 -44L99 -60L94 -53','#ea937c')+
      path('M2 -78Q42 -79 85 -51L64 -51L101 -23Q70 -43 24 -12L8 -15',light)+
      path('M111 -28L102 2L124 26L104 19L111 42L82 61L88 43L56 50L69 35L89 25',light)+
      path('M14 -80L17 -36L33 -77M45 -72L39 -44L62 -64M115 3L86 17L113 15M117 34L94 37L110 44',dark)+
      line('M87 -50L103 -80M91 -45L103 -60M32 -23L44 -31M41 -22L58 -31M54 -22L72 -29',gold,1.6))+
      path('M0 -37Q-6 -5 -17 29Q-42 42 -64 64L-47 65L-59 73Q-25 101 0 104Q25 101 59 73L47 65L64 64Q42 42 17 29Q6 -5 0 -37',bib)+
      both(eye(iris,closed)+oval(21,58,24,16,bib)+line('M0 57Q12 75 29 62',ink,2.4)+
        many(3,i=>line('M40 '+(53+i*7)+'Q100 '+(40+i*13)+' 163 '+(35+i*24),cream,1.9))+
        disc(27,53,1.5,dark)+disc(34,57,1.4,dark)+disc(26,60,1.4,dark))+
      line('M0 45V59',ink,2.5)+path('M-14 42Q0 37 14 42Q9 53 0 54Q-9 53 -14 42','#e98b7b',ink,2)+
      line('M-7 78Q0 82 7 78',dark,1.5);
  }
  function dog(){
    return path('M-141 242Q-145 119 -85 48H85Q145 119 141 242',cream)+
      path('M-89 75Q0 127 89 75L98 104L0 162L-98 104','#c64737',ink,3)+disc(0,146,17,gold)+at(0,146,.85,0,paw)+
      path('M0 -103Q-105 -109 -115 -16L-105 38Q-61 110 0 112Q61 110 105 38L115 -16Q105 -109 0 -103',cream,ink,3)+
      path('M-6 -102Q-112 -98 -105 -4Q-99 49 -54 42Q3 32 -6 -102','#b66a36')+
      both(path('M82 -77Q112 -92 165 -32L143 53Q101 57 98 11L76 -49',ink)+path('M96 -68Q118 -64 149 -29L137 25Q126 -32 96 -68','#49516a')+
      oval(49,0,17,21,ink)+oval(49,5,12,13,'#b87b46')+disc(49,1,10,ink)+disc(43,-5,4,cream)+line('M33 -27Q48 -40 63 -30',ink,4))+
      path('M-53 55Q0 76 53 55Q29 123 0 115Q-29 123 -53 55',ink)+
      path('M-25 81Q0 73 25 81V105Q0 143 -25 105','#ee8474')+line('M0 81V103','#bd564f',2)+
      both(oval(24,49,35,22,'#fff6df')+disc(30,45,2,ink)+disc(38,51,2,ink)+disc(29,55,2,ink))+
      path('M-26 31Q0 19 26 31Q19 54 0 55Q-19 54 -26 31',ink)+oval(-7,32,8,3,'#71818c');
  }
  function portrait(id,species){
    switch(id){
      case '1613':return at(245,304,1.37,-9,cat('tux'));
      case '1606':return at(249,252,1.06,13,cat('ginger',true))+at(157,396,.53,-15,cat('grey'))+at(339,396,.52,13,cat('ginger'))+at(250,436,.54,-4,cat('tux',true))+at(190,503,.42,-8,cat('snow',true))+at(308,506,.41,12,cat('grey',true));
      case '1601':return at(244,205,.78,0,cat('black'))+at(121,333,.68,-14,cat('snow'))+at(376,327,.68,14,cat('grey'))+at(248,384,.85,1,cat('ginger'))+at(169,502,.56,-8,cat('tux'))+at(343,504,.58,10,cat('snow',true));
      case '1596':return at(252,281,1.26,13,dog());
      case '1574':return at(253,288,1.23,8,cat('snow',false,true))+at(347,171,.55,8,star)+at(132,265,.84,0,star);
      default:return /^dog/i.test(species)?at(250,286,1.25,0,dog()):/^cat/i.test(species)?at(250,300,1.27,0,cat('grey')):at(250,252,7,0,paw);
    }
  }
  window.pawPrint=(s,i)=>{
    const id=String(s.id),foil=s.tone==='rose',p=Object.hasOwn(palettes,id)?palettes[id]:palettes[1613];
    const key=JSON.stringify([edition,id,i,s.name,s.species,s.need,foil]);
    if(cache.has(key))return cache.get(key);
    const name=String(s.name||'Animal story'),need=String(s.need||'Care appeal').toUpperCase(),species=String(s.species||'Animal').toUpperCase();
    const titleSize=Math.min(67,790/Math.max(1,name.length));
    const caption=need+(foil?'   ✦   FOIL':''),serial='CASE '+String(i+1).padStart(2,'0')+'   /   '+species;
    const svg=defs(p,foil)+grain+'<rect width="500" height="700" rx="24" fill="#101a26"/><g clip-path="url(#trim)">'+
      sky(p,id)+garden(p,id,false)+portrait(id,species)+garden(p,id,true)+
      '<rect width="500" height="192" y="470" fill="url(#panel)"/><rect y="660" width="500" height="40" fill="#0e1823"/><rect width="500" height="700" fill="url(#grain)"/>'+
      path('M92 17H408L379 58H121Z','#101a26',metal,2)+text(250,44,'FIELD NOTES   /   01',16,gold,false,3)+
      line('M48 546H203M297 546H452',metal,1.5)+at(250,546,1.12,0,paw)+at(217,546,.45,0,star)+at(283,546,.45,0,star)+
      text(250,611,name,titleSize,cream,true)+
      text(250,644,caption,Math.min(17,470/caption.length),foil?'#aef6ef':gold,false,Math.min(1.7,40/caption.length))+
      text(250,670,serial,Math.min(14,420/serial.length),cream,false,Math.min(2.4,45/serial.length))+'</g>'+frame;
    const result=url(svg);cache.set(key,result);return result;
  };
  window.pawBack=url(defs(['#164f49','#092c30','#071f28'],false)+grain+'<rect width="500" height="700" rx="24" fill="url(#sky)"/>'+
    at(250,300,1,0,many(96,i=>g('rotate('+i*3.75+')',line('M0 -85L0 -'+(i%2?153:168),'#bc9d615d',1)))+
      many(4,i=>'<circle r="'+[83,89,165,172][i]+'" fill="none" stroke="url(#metal)" stroke-width="2"/>')+at(0,0,4.1,0,paw))+
    at(250,88,1.8,0,star)+text(250,533,'PAWPRINTS',47,cream,true,2)+text(250,574,'THE CARE PACK',18,gold,false,5)+at(250,616,1,0,star)+
    '<rect x="18" y="18" width="464" height="664" fill="url(#grain)"/>'+frame);
})();
