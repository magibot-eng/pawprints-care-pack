// The Night Sanctuary edition. One drawing is projected onto the physical foil,
// stamped in miniature in the shop, and reused on the reverse of every print.
(()=>{
 const silk='#092527',amber='#ffca70',copper='#c97535';
 const seq=(n,f)=>Array.from({length:n},(_,i)=>f(i)).join('');
 const id=(seed)=>{const s=Math.sin(seed*357.123)*36031;return s-Math.floor(s)};
 const dual=d=>'<g>'+d+'</g><g transform="translate(500) scale(-1 1)">'+d+'</g>';
 const glint=(x,y,r,fill=amber)=>'<path fill="'+fill+'" transform="translate('+x+' '+y+') scale('+r+')" d="M0-1Q.06-.05.76 0Q.06.05 0 1Q-.06.05-.76 0Q-.06-.05 0-1"/>';
 const text=(label,y,size,fill,spacing,font='Arial',weight=700)=>'<text x="250" y="'+y+'" font-family="'+font+'" font-size="'+size+'" font-weight="'+weight+'" letter-spacing="'+spacing+'" text-anchor="middle" fill="'+fill+'">'+label+'</text>';
 const defs=`<defs>
  <linearGradient id="brass" x2=".94" y2=".34"><stop stop-color="#a9602c"/><stop offset=".15" stop-color="#ffbf55"/><stop offset=".28" stop-color="#ffefae"/><stop offset=".56" stop-color="#ffbb50"/><stop offset=".74" stop-color="#ffefac"/><stop offset=".9" stop-color="#db8f3b"/><stop offset="1" stop-color="#ffc36a"/></linearGradient>
  <linearGradient id="sky" x2="0" y2="1"><stop stop-color="#07171f"/><stop offset=".38" stop-color="#01665e"/><stop offset=".74" stop-color="#5bb9a0"/><stop offset="1" stop-color="#ffd87e"/></linearGradient>
  <linearGradient id="dawn" x2="0" y2="1"><stop stop-color="#ffe894"/><stop offset="1" stop-color="#ff733c"/></linearGradient>
  <linearGradient id="fur" x2=".18" y2="1"><stop stop-color="#d3e8cf"/><stop offset=".51" stop-color="#689189"/><stop offset="1" stop-color="#164a4b"/></linearGradient>
  <linearGradient id="heart" x2=".22" y2="1"><stop stop-color="#fff7d5"/><stop offset=".65" stop-color="#ffdea2"/><stop offset="1" stop-color="#d98d45"/></linearGradient>
  <linearGradient id="etch" x2="1" y2=".07"><stop stop-color="#000" stop-opacity=".6"/><stop offset=".06" stop-color="white" stop-opacity=".19"/><stop offset=".1" stop-opacity=".12"/><stop offset=".4" stop-opacity="0"/><stop offset=".8" stop-opacity="0"/><stop offset=".94" stop-color="white" stop-opacity=".21"/><stop offset="1" stop-opacity=".53"/></linearGradient>
  <path id="pine" d="M0 0 4 12 2 11 7 19 4 18 10 27 5 25 13 35 7 33 15 43 7 41 19 51 11 50 21 60 12 58 23 67 11 66 21 73 2 70 1 79H-2L-3 70-22 73-11 66-22 67-13 59-20 60-10 50-19 51-7 41-16 43-7 33-12 35-5 25-10 27-4 18-6 20-2 10-4 12Z"/>
  <path id="bough" d="M0 0C3-36 19-63 16-104M1-10Q-21-23-10-52Q2-38 1-10M5-25Q17-53 41-55Q33-35 5-25M10-42Q-6-61 0-80Q14-69 10-42M14-63Q28-86 42-86Q36-73 14-63M15-79Q9-102 21-117Q29-98 15-79" fill="url(#brass)"/>
 </defs>`;
 const treeLine=(n,y,h,fill)=>'<g fill="'+fill+'">'+seq(n,i=>{let s=(.4+.6*id(i+33))*h;return '<use xlink:href="#pine" transform="translate('+Math.floor(500*i/(n-1))+' '+Math.round(y-s*70)+') scale('+s.toFixed(2)+')"/>'})+'</g>';
 const edge=dual(`<path d="M240 28H65L26 67V582L62 618H240 M26 140V27H114 M33 29L26 44 41 27 33 29M30 148V69L70 30" stroke="url(#brass)" stroke-width="2" fill="none"/><path fill="url(#brass)" d="M15 432L25 391 35 432 25 455ZM17 118L26 91 35 118 26 149Z"/>`);
 // Paired, asymmetric cuts in the fur keep the bandit mask readable at tray scale.
 const face=dual(`<path fill="#071f25" stroke="#ffd481" stroke-width="5" d="M203 191Q169 142 119 150Q97 183 137 235L89 307 114 304 90 330 116 325 103 346Q169 342 215 384H251V183Z"/>
 <path fill="url(#fur)" d="M250 177Q221 178 201 190Q162 143 120 151Q107 192 142 230L104 293 121 288 99 323 129 309 116 331Q150 326 167 333L250 376Z"/>
 <path d="M184 195Q151 158 125 159Q122 184 149 222L147 202 157 212 155 198 168 202 165 194Z" fill="#0b3133"/>
 <path d="M166 196L132 166Q133 190 147 203L144 186 155 196 151 187Z" fill="#da7e42"/>
 <path d="M250 182L235 203 217 211 228 209 201 239 211 236 192 276 250 350Z" fill="#326461"/>
 <path d="M250 194L237 233 226 242 234 244 230 321H250Z" fill="#0b3437"/>
 <path d="M250 324L234 264Q219 226 196 222Q174 218 149 234L165 231 135 263 149 255 117 297 138 287 125 309Q179 306 202 341L250 376Z" fill="#fdf5cf"/>
 <path d="M238 314Q224 267 204 254Q185 241 159 263L174 260 121 310 134 308 105 330Q161 316 186 331L169 319Q189 325 209 337Z" fill="#071d24"/>
 <path d="M135 328Q196 336 224 373L204 365 225 403 250 429V352Z" fill="#23594f"/>
 <path d="M217 317Q211 334 238 360L250 365V309Z" fill="#ffd791"/>
 <g transform="translate(194 279)"><circle r="16" fill="#d99545"/><circle cy="-3" r="15" fill="#000e19"/><circle cx="5" cy="-9" r="5" fill="white"/><circle cx="-6" cy="4" r="2" fill="#ffe3b1"/></g>
 <path d="M123 352L87 365 99 361ZM155 349L98 386 144 350ZM175 358L141 393 151 375Z" fill="url(#brass)"/>
 <g fill="none" stroke="#ffe3ac" stroke-width="1.6" opacity=".88"><path d="M208 333Q161 313 85 338M208 339Q160 332 105 359M214 347Q179 350 146 372"/></g>`)+
 `<path fill="url(#heart)" d="M250 296Q209 294 206 324Q204 348 250 366Q296 348 294 324Q291 294 250 296Z"/>
 <path d="M231 315Q225 307 250 306Q275 307 269 315L255 327Q250 331 245 327Z" fill="#00191e"/>
 <path d="M240 311Q248 309 256 311" fill="none" stroke="#7aa899" stroke-width="3"/>
 <path d="M250 325V334Q240 344 229 337M250 334Q260 344 271 337" fill="none" stroke="#263538" stroke-linecap="round" stroke-width="3"/>`;
 const halo=seq(69,i=>'<path transform="rotate('+i*360/69+' 250 262)" d="M250 122V'+(i%3?110:95)+'" stroke="#ffcb6a" stroke-width="2"/>');
 const poster=defs+`<rect width="500" height="700" fill="#06242a"/><rect width="500" height="392" fill="url(#sky)"/>`+
 seq(86,i=>glint(25+id(i)*450,15+id(208+i)*272,i%13===0?9:1+id(i*5)*2))+
 halo+`<circle cx="250" cy="262" r="137" fill="none" stroke="#ffe98f" stroke-width="2"/><circle cx="250" cy="262" r="129" fill="url(#dawn)"/>
 <path d="M0 208L41 179 121 249 160 245 220 300 345 260 424 194 445 199 500 139V400H0Z" fill="#338575"/>
 <path d="M0 222L41 179 121 249 72 218 51 219 39 194ZM424 194L445 199 500 139 492 177 482 160 436 213 424 201 369 246Z" fill="#ffca70"/>
 <path d="M0 236L47 222 226 330 369 303 435 251 467 261 500 220V400H0Z" fill="#16534e"/>`+
 treeLine(27,390,1.8,'#0b3737')+treeLine(18,413,2,'#06242a')+edge+
 dual(`<use xlink:href="#bough" transform="translate(218 421) rotate(-67) scale(1.25 .87)"/><use xlink:href="#bough" transform="translate(110 425) rotate(-34) scale(.77 .9)"/><circle fill="#db7140" cx="72" cy="428" r="6"/><circle fill="#ffb849" cx="54" cy="418" r="4"/>`)+face+
 text('P A W P R I N T S',70,22,'#ffdda0',3)+glint(91,61,14)+glint(409,61,14)+glint(250,401,24)+
 text('THE',460,22,amber,5)+text('Care Pack',541,87,'url(#brass)',-4,'Georgia')+
 text('5 ANIMAL STORIES',586,19,'#fef1c4',2.9)+glint(250,618,13)+`<rect width="500" height="700" fill="url(#etch)"/>`;
 const asImage=(body,w=1000,h=1400)=>'data:image/svg+xml;charset=utf-8,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="'+w+'" height="'+h+'" viewBox="0 0 500 700">'+body+'</svg>');
 if(!window.pawCampaignConfig?.portable)window.pawFoil=asImage(poster);
 // Repeating engravings behind the pocket. The card's sky and coastline
 // align with the stage at the middle of a tear, not a mounted backdrop.
 const vista=(draw)=>'url("data:image/svg+xml;charset=utf-8,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 1440 810" preserveAspectRatio="none">'+defs+draw+'</svg>')+'")';
 const ridge=(y,scale,fill,seed=1)=>{
  const height=k=>y-scale*(Math.abs(k/72-1)*.77+.14*Math.sin(k*.26+seed)+.11*Math.cos(k*.17-seed)+.13*id(k+seed));
  const mountain='<path fill="'+fill+'" d="M0 620 '+seq(145,i=>'L'+(i*10)+' '+Math.round(height(i)))+' V568Z"/>';
  return mountain
 };
 const shore=(n,start,end,z,fill,seed)=>{
  const trees=seq(n,i=>{let x=start+i*(end-start)/(n-1),k=Math.abs(x/720-1),s=z*(.4+.6*id(i+seed))*(.12+.98*k*k);return '<use xlink:href="#pine" transform="translate('+x.toFixed(0)+' '+(569-70*s).toFixed(0)+') scale('+(s*.75).toFixed(2)+' '+s.toFixed(2)+')"/>'});
  return '<g fill="'+fill+'">'+trees+'</g>'
 };
 const mountains='<g id="range">'+ridge(541,296,'#246264',7)+ridge(564,228,'#1c4d54',2)+ridge(560,120,'#143739',13)+
 shore(135,0,1440,2.3,'#0e3336',21)+shore(45,0,450,3.4,'#08252b',73)+shore(45,990,1440,3.4,'#08252b',34)+
 shore(13,-42,274,5.7,'#03161d',51)+shore(17,1116,1477,5.5,'#03161d',9)+
 '<path d="M0 480Q183 536 277 543L388 559H1064Q1212 551 1440 499V572H0Z" fill="#08252b"/><path d="M0 484Q250 561 355 558L473 574H931L1128 558L1440 504V588H0Z" fill="#05161c"/></g>';
 const night='<defs><radialGradient id="air" cx=".5" cy=".7" r=".7"><stop stop-color="#ffd395"/><stop offset=".27" stop-color="#d38c53"/><stop offset=".5" stop-color="#1a6464"/><stop offset=".8" stop-color="#072431"/><stop offset="1" stop-color="#041219"/></radialGradient><linearGradient id="sea" x2="0" y2="1"><stop stop-color="#397879"/><stop offset=".38" stop-color="#0a2c32"/><stop offset="1" stop-color="#020f15"/></linearGradient></defs>'+
 '<rect width="1440" height="810" fill="url(#air)"/>'+
 seq(136,i=>glint(1440*id(32+i),470*id(65+i),i%11?1+id(i)*1.5:2+id(i)*4,i%3?'#fff4cd':'#8afff2'))+
 '<g fill="none" stroke="#ffdd99" opacity=".35"><circle cx="720" cy="393" r="291"/><circle cx="720" cy="393" r="276" stroke-dasharray="1 12" stroke-width="6"/><circle cx="720" cy="393" r="303" stroke-dasharray="48 13 1 233"/></g>'+
 mountains+'<rect y="572" width="1440" height="238" fill="url(#sea)"/><use xlink:href="#range" opacity=".6" transform="translate(0 904) scale(1 -.58)"/>'+
 seq(214,i=>'<path stroke="'+(i%4?'#64ceb9':'#ffd891')+'" stroke-width="'+(.3+id(456+i)*2).toFixed(2)+'" opacity="'+(.04+id(564+i)**3*.25).toFixed(2)+'" d="M'+(id(i*13)*1440|0)+' '+(574+id(i+141)**2*210|0)+' h'+Math.round(id(i+624)*123)+'"/>');
 const room=document.querySelector('#rip-view .stage');
 if(room&&!window.pawCampaignConfig?.portable){
  document.body.style.setProperty('--vista',vista(night));
  const air=document.createElement('div');
  air.setAttribute('aria-hidden','true');
  air.className='woodland';
  air.innerHTML=seq(26,i=>'<i style="left:'+(100*id(i+7)).toFixed(2)+'%;top:'+(25+65*id(i+110)).toFixed(2)+'%;animation-delay:-'+(id(i*445)*8).toFixed(1)+'s;animation-duration:'+(4+id(i+4)*5).toFixed(1)+'s"></i>');
  room.prepend(air);
 }

 window.nightStamp={asImage,face,glint,treeLine,defs,dual};
})();
