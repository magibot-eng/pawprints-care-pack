import * as T from 'three';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';

/* Decorative-only 3D. The original DOM stays in charge of pointer capture, scoring,
 * case dialog, keyboard controls and reduced-motion behavior. */
const stage=document.querySelector('.stage'), wrapper=stage?.querySelector('#pack'), deck=stage?.querySelector('#deck');
if(stage&&wrapper&&deck)start();
function start(){
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  if(reduced.matches)return; // use the proven low-motion CSS path
  let renderer;
  try{
    renderer=new T.WebGLRenderer({alpha:true,antialias:true,powerPreference:'low-power'});
    if(!renderer.getContext())return;
    renderer.outputColorSpace=T.SRGBColorSpace;
    renderer.toneMapping=T.ACESFilmicToneMapping;
    renderer.toneMappingExposure=1.11;
    renderer.localClippingEnabled=true;
  }catch{return;}
  const canvas=renderer.domElement;
  canvas.className='rip3d-canvas';canvas.setAttribute('aria-hidden','true');canvas.tabIndex=-1;
  (stage.querySelector('#rip-3d')||stage).prepend(canvas);

  const scene=new T.Scene(), camera=new T.PerspectiveCamera(35,1,1,2300);
  const cameraZ=840;camera.near=85;camera.far=1600;
  camera.position.set(0,0,cameraZ);
  let env;
  try{
    const room=new RoomEnvironment(), pmrem=new T.PMREMGenerator(renderer);
    env=pmrem.fromScene(room,.04);
    scene.environment=env.texture;scene.environmentIntensity=.71;
    pmrem.dispose();room.dispose();
  }catch{/* direct lights still work */}
  const ambient=new T.AmbientLight(0xfff2d7,.85);scene.add(ambient);
  const key=new T.DirectionalLight(0xfff1d4,1.6), edge=new T.DirectionalLight(0xcbd7ff,.90);
  key.position.set(-270,360,580);edge.position.set(270,-70,165);scene.add(key,edge);
  const pocket=new T.PointLight(0xffffff,32000,750,2);
  pocket.position.set(-120,180,350);scene.add(pocket);

  const shadeCanvas=document.createElement('canvas');shadeCanvas.width=128;shadeCanvas.height=64;
  const shadeCtx=shadeCanvas.getContext('2d'), shadeGrad=shadeCtx.createRadialGradient(64,32,3,64,32,61);
  shadeGrad.addColorStop(0,'rgba(0,0,0,.50)');shadeGrad.addColorStop(.42,'rgba(0,0,0,.23)');shadeGrad.addColorStop(1,'rgba(0,0,0,0)');
  shadeCtx.scale(1,.50);shadeCtx.fillStyle=shadeGrad;shadeCtx.fillRect(0,0,128,128);
  const shadowTex=new T.CanvasTexture(shadeCanvas),shadow=new T.Mesh(new T.PlaneGeometry(284,120),new T.MeshBasicMaterial({map:shadowTex,transparent:true,depthWrite:false,opacity:.48}));
  shadow.renderOrder=-10;scene.add(shadow);
  const noCap=new T.MeshBasicMaterial({visible:false});
  const frame=new T.Group();scene.add(frame);

  const film=new T.Group();scene.add(film);
  const cards=new T.Group();scene.add(cards);
  const seam=new T.Group();frame.add(seam);
  const plateClip=new T.Plane(new T.Vector3(0,1,0),99999);

  function panelTexture(draw,w=512,h=768){
    const c=document.createElement('canvas');c.width=w;c.height=h;
    const g=c.getContext('2d');draw(g,w,h);
    const tex=new T.CanvasTexture(c);tex.colorSpace=T.SRGBColorSpace;
    tex.anisotropy=Math.min(6,renderer.capabilities.getMaxAnisotropy());
    return {tex,g,w,h};
  }
  const hue='#e8ba67', paper='#f7ebd6';
  function linen(g,w,h,bright=.12){
    for(let i=-h;i<w+h;i+=12){g.strokeStyle=i%36===0?`rgba(239,255,207,${bright})`:`rgba(0,27,20,${bright*.68})`;g.lineWidth=i%36===0?1.1:.65;g.beginPath();g.moveTo(i,h);g.lineTo(i+h*.66,0);g.stroke();}
  }
  function rrect(g,x,y,w,h,r){
    g.beginPath();g.roundRect(x,y,w,h,r);
  }
  function paw(g,x,y,s,color){
    g.save();g.translate(x,y);g.scale(s,s);g.fillStyle=color;
    for(const [a,b,c,d,angle] of [[-21,-10,7,10,-.34],[-9,-22,7,11,-.15],[8,-22,7,11,.15],[21,-10,7,10,.34]]){g.beginPath();g.ellipse(a,b,c,d,angle,0,Math.PI*2);g.fill();}
    g.beginPath();g.moveTo(-19,19);g.bezierCurveTo(-18,9,-10,-7,0,-7);g.bezierCurveTo(13,-7,28,18,16,25);g.bezierCurveTo(10,30,4,27,0,25);g.bezierCurveTo(-10,29,-20,27,-19,19);g.fill();g.restore();
  }
  function line(g,t,x,y,size=17,color=paper,fam='system-ui',weight='700'){
    g.fillStyle=color;g.font=weight+' '+size+'px '+fam;g.textAlign='center';g.textBaseline='middle';g.fillText(t,x,y);
  }
  function loadImage(src,on){
    const im=new Image();if(/^https?:/.test(src))im.crossOrigin='anonymous';
    im.onload=()=>on(im);im.src=src;return im;
  }
  const petSVG=wrapper.querySelector('svg');
  const petURL=petSVG?'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(petSVG.outerHTML.replace('<svg','<svg xmlns="http://www.w3.org/2000/svg"')):null;
  function heroFallback(g,x,y,w,h){
    paw(g,x+w*.5,y+h*.5,w*.011,hue);
  }
  function drawWrapper(g,w,h,isBack,fig){
    const gradient=g.createLinearGradient(0,0,w,h);
    gradient.addColorStop(0,'#1c5a43');gradient.addColorStop(.35,'#144535');gradient.addColorStop(.65,'#0b3328');gradient.addColorStop(1,'#235b44');
    g.fillStyle=gradient;g.fillRect(0,0,w,h);linen(g,w,h,.045);
    // Long satin highlights and pleated edge welds stay in the printed foil.
    const sheen=g.createLinearGradient(0,h*.1,w,h*.3);
    for(const [at,col] of [[0,'#0009'],[.04,'#ffeaba45'],[.06,'#00150c75'],[.13,'#87ffe832'],[.24,'#0001'],[.53,'#00181650'],[.69,'#f8d98b26'],[.76,'#fff3c309'],[.92,'#05171048'],[.97,'#85d9d036'],[1,'#0006']])sheen.addColorStop(at,col);
    g.fillStyle=sheen;g.fillRect(0,0,w,h);
    for(const edge of [0,w-14])for(let x=0;x<14;x++){
      g.fillStyle=x%4===0?'#d1ffe147':x%4===1?'#001d1f9c':'#0e332033';g.fillRect(edge+x,0,1,h);
    }
    g.strokeStyle='#e1af607c';g.lineWidth=2;rrect(g,27,31,w-54,h-113,11);g.stroke();
    if(isBack){
      paw(g,w*.5,h*.43,3.1,hue);line(g,'PAWPRINTS',w*.5,h*.62,36,paper,'Georgia');line(g,'FIVE TRUE ANIMAL STORIES',w*.5,h*.705,14,'#e6cda7');
      for(let i=0;i<25;i++){g.fillStyle=i%3?'#c6a76c':'#66543e';g.fillRect(w*.37+i*5,h*.79,1+(i%3),38);}
    }else{
      // Same animal mark, title lockup and caption as the shop wrapper.
      if(fig)g.drawImage(fig,w*.19,h*.058,w*.62,h*.35);
      else heroFallback(g,w*.19,h*.058,w*.62,h*.35);
      const gold=g.createLinearGradient(0,0,w,0);
      for(const [at,col] of [[0,'#c28c40'],[.22,'#ffeec7'],[.5,'#f4c87b'],[.78,'#fff0be'],[1,'#c59347']])gold.addColorStop(at,col);
      line(g,'THE',w*.5,h*.482,64,gold,'Georgia');
      line(g,'CARE PACK',w*.5,h*.570,64,gold,'Georgia');
      const caption=wrapper.querySelector('small')?.textContent.trim()||'FIVE ANIMAL STORIES';
      g.save();g.letterSpacing='2.7px';
      line(g,caption,w*.5,h*.695,19,'#f7e3b4');g.restore();
    }
    // Match the gold lower weld visible on the shop pack.
    const crimp=g.createLinearGradient(0,h-53,0,h);
    for(const [t,c] of [[0,'#98602d'],[.2,'#f1ca78'],[.6,'#c99b48'],[.92,'#ffdf90'],[1,'#855526']])crimp.addColorStop(t,c);
    g.fillStyle=crimp;g.fillRect(0,h-53,w,53);
    for(let x=1;x<w;x+=5){g.fillStyle=x%2?'#fff5be55':'#56351c66';g.fillRect(x,h-53,2,53);}
  }
  const wrapperFront=panelTexture((g,w,h)=>drawWrapper(g,w,h,false));
  const wrapperBack=panelTexture((g,w,h)=>drawWrapper(g,w,h,true));
  if(petURL)loadImage(petURL,im=>{drawWrapper(wrapperFront.g,wrapperFront.w,wrapperFront.h,false,im);wrapperFront.tex.needsUpdate=true;dirty();});
  const seamArt=panelTexture((g,w,h)=>{
    const gr=g.createLinearGradient(0,0,0,h);gr.addColorStop(0,'#7e5427');gr.addColorStop(.2,'#f2d387');gr.addColorStop(.51,'#d7a64f');gr.addColorStop(.82,'#ffe0a0');gr.addColorStop(1,'#6c461f');g.fillStyle=gr;g.fillRect(0,0,w,h);
    for(let x=2;x<w;x+=8){g.fillStyle=x%3?'#80542042':'#fff2bc66';g.fillRect(x,1,3,h-3);}
    const shine=g.createLinearGradient(0,0,w,0);
    for(const [t,c] of [[0,'#43240066'],[.23,'#fff5c77a'],[.49,'#ffce6e55'],[.76,'#ae642722'],[.9,'#fff8b988'],[1,'#76461277']])shine.addColorStop(t,c);
    g.fillStyle=shine;g.fillRect(0,0,w,h);
    line(g,'←     P U L L   L E F T',w/2,h*.49,24,'#161710');
  },512,64);
  // The exact same print is used by the DOM, collection, inspector and WebGL.
  // If any print fails to decode, keep the accessible DOM renderer in charge.
  const storyData=JSON.parse(document.querySelector('#story-data').textContent).rows;
  let pending=0;
  function printTexture(url){
    pending++;
    const t=panelTexture(()=>{},1000,1400);
    const image=loadImage(url,im=>{
      t.g.drawImage(im,0,0,t.w,t.h);
      t.tex.needsUpdate=true;pending--;dirty();
    });
    image.onerror=()=>disable();
    return t.tex;
  }
  const backArt=printTexture(window.pawBack);
  const byId=new Map(storyData.map((s,i)=>[String(s.id),{s,i}]));
  function rounded(w,h,r,jag=false){
    const s=new T.Shape(),x=w*.5,y=h*.5;s.moveTo(-x+r,-y);s.lineTo(x-r,-y);s.quadraticCurveTo(x,-y,x,-y+r);s.lineTo(x,y-r);s.quadraticCurveTo(x,y,x-r,y);
    if(jag){
      for(let i=0;i<=20;i++){const xx=(x-r)-(w-2*r)*i/20;s.lineTo(xx,y+(i%2===1?-3.2:1.8)*Math.sin(i*Math.PI/20));}
    }else s.lineTo(-x+r,y);
    s.quadraticCurveTo(-x,y,-x,y-r);s.lineTo(-x,-y+r);s.quadraticCurveTo(-x,-y,-x+r,-y);return s;
  }
  function face(w,h,r,jag=false){
    const g=new T.ShapeGeometry(rounded(w,h,r,jag),7),p=g.attributes.position,uv=g.attributes.uv;
    for(let i=0;i<p.count;i++)uv.setXY(i,p.getX(i)/w+.5,p.getY(i)/h+.5);uv.needsUpdate=true;return g;
  }
  function lit(map,opts={}){
    return new T.MeshPhysicalMaterial({map,color:0xffffff,roughness:.51,metalness:.12,clearcoat:.48,clearcoatRoughness:.33,...opts});
  }
  const wrapW=197,wrapH=289,seamH=20,bodyH=wrapH-seamH,cardW=186,cardH=260;
  const softMat=lit(wrapperFront.tex,{roughness:.41,metalness:.60,clearcoat:.25,envMapIntensity:.68});
  const rearMat=lit(wrapperBack.tex,{roughness:.4,metalness:.52,clearcoat:.7});
  const metalEdge=lit(null,{color:0xb6c3a5,metalness:.83,roughness:.35});
  // Keep the directional instruction readable at every light angle.
  const seamMat=new T.MeshBasicMaterial({map:seamArt.tex,toneMapped:false,side:T.DoubleSide});
  // Two separate skins leave an actual open pocket. The front bows out between
  // the seals and the rear lip remains behind the sliding card throughout.
  function skin(side){
    const g=new T.PlaneGeometry(wrapW,bodyH,96,88),p=g.attributes.position;
    for(let i=0;i<p.count;i++){
      const x=p.getX(i),y=p.getY(i),u=x/wrapW+.5,v=y/bodyH+.5;
      const edge=Math.min(u,1-u),end=Math.min(v,1-v);
      const fullness=Math.min(1,edge*10,end*18);
      const folds=(Math.sin(u*57+v*7)+.48*Math.sin(u*88-v*13))*
        (.18+.82*Math.exp(-end*13))*(.4+Math.exp(-edge*16));
      const lip=v===1?-.6+1.2*Math.sin(91*u)+.38*Math.sin(223*u):0;
      const z=side*(4.5+fullness*(2.4+2*Math.sin(Math.PI*u))+folds);
      p.setXYZ(i,x,y+lip,z);
    }
    g.computeVertexNormals();return g;
  }
  const surface=new T.Mesh(skin(1),softMat),rear=new T.Mesh(skin(-1),rearMat);
  rear.material.side=T.DoubleSide;
  const rearLip=new T.Mesh(new T.PlaneGeometry(wrapW-1,8),metalEdge);
  rearLip.position.set(0,bodyH/2-2,-4.2);
  const mainBody=new T.Group();mainBody.add(rear,rearLip,surface);
  mainBody.position.y=-seamH*.5;frame.add(mainBody);
  function seamMesh(){
    const g=new T.PlaneGeometry(wrapW,21,64,5);
    const mesh=new T.Mesh(g,seamMat);
    mesh.userData.origin=g.attributes.position.array.slice();
    return mesh;
  }
  const sealedStrip=seamMesh(), tornStrip=seamMesh();
  seam.add(sealedStrip);film.add(tornStrip);
  seam.position.y=wrapH*.5-seamH*.5;
  // Short, warm highlight on the newly exposed seam, not a screen overlay.
  const tearGeometry=new T.BufferGeometry();
  const tearPoints=new T.BufferAttribute(new Float32Array(48*3),3);
  tearGeometry.setAttribute('position',tearPoints);
  const tearTrace=new T.Line(tearGeometry,new T.LineBasicMaterial({color:0xffdb8c,toneMapped:false,transparent:true,opacity:.87}));
  tearTrace.frustumCulled=false;tearTrace.visible=false;frame.add(tearTrace);
  const hotTexture=panelTexture((g,w,h)=>{
    const glow=g.createRadialGradient(w/2,h/2,0,w/2,h/2,w/2);
    glow.addColorStop(0,'#fff8d5');glow.addColorStop(.17,'#ffeaabdd');glow.addColorStop(.45,'#ffdb6b63');glow.addColorStop(1,'#ffab3000');
    g.fillStyle=glow;g.fillRect(0,0,w,h);
  },64,64).tex;
  const tearTip=new T.Sprite(new T.SpriteMaterial({map:hotTexture,transparent:true,depthWrite:false,toneMapped:false,opacity:.88}));
  tearTip.visible=false;frame.add(tearTip);
  const releasePosition=new T.Vector3(), releaseScale=new T.Vector3(1,1,1),releaseRotation=new T.Quaternion(), releaseSpin=new T.Quaternion(), releaseEuler=new T.Euler();
  const rimGlow=new T.Sprite(new T.SpriteMaterial({map:hotTexture,transparent:true,depthWrite:false,toneMapped:false,blending:T.AdditiveBlending}));
  scene.add(rimGlow);
  let releaseShape=null;
  const cardCore=new T.ExtrudeGeometry(rounded(cardW,cardH,7),{depth:1.6,bevelEnabled:true,bevelSegments:2,bevelSize:.72,bevelThickness:.75,curveSegments:6});
  cardCore.translate(0,0,-.8);
  const cardGeo=face(cardW,cardH,7);
  const edgeMat=lit(null,{color:0xe6d2b2,metalness:.27,roughness:.50,clippingPlanes:[plateClip]});

  const printed=map=>new T.MeshBasicMaterial({map,color:0xffffff,toneMapped:false,clippingPlanes:[plateClip]});
  const cardBackMat=printed(backArt),frontMaterials=new Map();
  // The binder can contain a large set. Keep only this pack's five GPU
  // textures resident, keyed by appeal ID rather than reveal position.
  function syncPrints(){
    const ids=new Set(window.pawGetPackDraw?.()||[]);
    for(const [id,material] of frontMaterials){
      if(ids.has(id))continue;
      material.map.dispose();material.dispose();frontMaterials.delete(id);
    }
    for(const id of ids){
      if(frontMaterials.has(id)||!byId.has(id))continue;
      const {s,i}=byId.get(id);
      frontMaterials.set(id,printed(printTexture(window.pawPrint(s,i))));
    }
  }
  window.addEventListener('paw:draw',syncPrints);
  syncPrints();
  const foilMask=panelTexture((g,w,h)=>{
    g.fillStyle='black';g.fillRect(0,0,w,h);
    // Only the pressed rim and the narrow rule catch the moving light.
    g.strokeStyle='white';g.lineWidth=4;rrect(g,2,2,w-4,h-4,16);g.stroke();
    g.fillStyle='white';g.fillRect(10,470,480,3);
  },500,700).tex;foilMask.colorSpace=T.NoColorSpace;
  const foilGlint=lit(null,{color:0xeedccd,roughness:.25,metalness:.79,clearcoat:.92,
    iridescence:.12,iridescenceIOR:1.38,iridescenceThicknessRange:[110,355],envMapIntensity:1.25,
    alphaMap:foilMask,transparent:true,opacity:.46,depthWrite:false,clippingPlanes:[plateClip]});
  function makeCard(){
    const base=new T.Group(),front=new T.Mesh(cardGeo,cardBackMat),foil=new T.Mesh(cardGeo,foilGlint),back=new T.Mesh(cardGeo,cardBackMat),middle=new T.Mesh(cardCore,[noCap,edgeMat]);
    front.position.z=1.93;foil.position.z=2.02;foil.visible=false;back.position.z=-1.93;back.rotation.y=Math.PI;
    base.add(middle,front,foil,back);cards.add(base);return {base,front,foil};
  }
  const stack=[makeCard(),makeCard(),makeCard()];
  const next=makeCard(),current=makeCard();

  let w=0,h=0,raf=0,visible=true,stopped=false,pointerX=0,pointerY=0,targetX=0,targetY=0;
  let secure=false,lastTime=-1,phase='idle',phaseAt=-9999,oldIndex=-1,firstSeen=-9999,detachedAt=-9999,lastPull=0,turn=0;
  let seamX=0,seamY=0,peelProgress=0,releaseProgress=0;
  const openOrigin=new T.Vector2(), releaseTilt=new T.Euler(), rememberedSize=new T.Vector2(1,1);
  let projectedSeam=null,sensorCss='',cueCss='';
  const projectedVertex=new T.Vector3(), seamSensor=document.createElement('div');
  seamSensor.className='rip3d-seam-sensor';seamSensor.setAttribute('aria-hidden','true');seamSensor.hidden=true;
  stage.append(seamSensor);
  const seamCue=document.createElement('div');
  seamCue.className='rip3d-seam-cue';seamCue.setAttribute('aria-hidden','true');seamCue.hidden=true;
  seamCue.innerHTML='<svg viewBox="0 0 39 20" width="39" height="20" focusable="false"><path d="M33 7v6M29 5v10M23 10H5m5-5-5 5 5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  stage.append(seamCue);
  function seamBounds(){
    if(!secure||stopped||phase!=='sealed'||!projectedSeam||!wrapper.offsetWidth||wrapper.classList.contains('opening')||wrapper.classList.contains('torn'))return null;
    const r=stage.getBoundingClientRect();
    return {left:r.left+projectedSeam.left,right:r.left+projectedSeam.right,top:r.top+projectedSeam.top,bottom:r.top+projectedSeam.bottom};
  }
  const hitAPI=Object.freeze({
    getSeamBounds:seamBounds,
    hitSeam(x,y,pointerType){
      const r=seamBounds();if(!r||!Number.isFinite(x)||!Number.isFinite(y))return false;
      const pad=pointerType==='touch'||(!pointerType&&matchMedia('(pointer: coarse)').matches)?19:14;
      return x>=r.left-pad&&x<=r.right+pad&&y>=r.top-pad&&y<=r.bottom+pad;
    },
  });
  function projectSeam(){
    if(phase!=='sealed'||!sealedStrip.visible||!frame.visible){projectedSeam=null;if(!seamSensor.hidden)seamSensor.hidden=true;if(!seamCue.hidden)seamCue.hidden=true;return;}
    let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity;
    const positions=sealedStrip.geometry.attributes.position;
    for(let i=0;i<positions.count;i++){
      projectedVertex.fromBufferAttribute(positions,i).applyMatrix4(sealedStrip.matrixWorld).project(camera);
      const x=(projectedVertex.x*.5+.5)*w,y=(.5-projectedVertex.y*.5)*h;
      left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
    }
    projectedSeam={left,right,top,bottom};
    // Only this patch disables touch scrolling. It bubbles pointer events to the
    // original stage handler but doesn't replace or capture the authoritative drag.
    const pad=19;
    left=right-Math.max(64,(right-left)*.32);
    const css='left:'+Math.floor(left-pad)+'px;top:'+Math.floor(top-pad)+'px;width:'+Math.ceil(right-left+pad*2)+'px;height:'+Math.ceil(bottom-top+pad*2)+'px';
    if(css!==sensorCss){seamSensor.style.cssText=css;sensorCss=css;}
    if(seamSensor.hidden)seamSensor.hidden=false;
    // Anchor the cue to the actual world-turned right crimp, not to CSS bounds.
    if(peelProgress>.04){
      if(!seamCue.hidden)seamCue.hidden=true;
    }else{
      projectedVertex.set(wrapW*.5-1,1,1).applyMatrix4(sealedStrip.matrixWorld).project(camera);
      const cx=clamp((projectedVertex.x*.5+.5)*w-12,24,w-24);
      const cy=(.5-projectedVertex.y*.5)*h;
      const cue='left:'+Math.round(cx)+'px;top:'+Math.round(cy)+'px';
      if(cue!==cueCss){seamCue.style.cssText=cue;cueCss=cue;}
      if(seamCue.hidden)seamCue.hidden=false;
    }
  }
  const clamp=(x,min,max)=>Math.max(min,Math.min(max,x));
  const lerp=(a,b,x)=>a+(b-a)*x;
  const ease=x=>1-Math.pow(1-clamp(x,0,1),3);
  const smooth=x=>{const t=clamp(x,0,1);return t*t*(3-2*t);};
  function dirty(){
    if(!stopped&&visible&&!raf)raf=requestAnimationFrame(draw);
  }
  const ro=new ResizeObserver(dirty);ro.observe(stage);
  const mutation=new MutationObserver(dirty);mutation.observe(stage,{subtree:true,attributes:true,attributeFilter:['class','style','hidden','data-card'],childList:true});
  let io;
  if(typeof IntersectionObserver==='function'){
    io=new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;if(visible)dirty();},{rootMargin:'100px'});
    io.observe(stage);
  }
  function disable(e){
    e?.preventDefault?.();if(stopped)return;stopped=true;cancelAnimationFrame(raf);ro.disconnect();mutation.disconnect();io?.disconnect();
    window.removeEventListener('paw:draw',syncPrints);
    delete stage.dataset.rip3d;if(window.pawRip3d===hitAPI)delete window.pawRip3d;seamSensor.remove();seamCue.remove();canvas.remove();
  }
  canvas.addEventListener('webglcontextlost',disable);
  reduced.addEventListener?.('change',e=>{if(e.matches)disable();});
  stage.addEventListener('pointermove',event=>{
    if(event.pointerType==='touch'&&event.buttons===0)return;
    const r=stage.getBoundingClientRect();
    targetX=clamp((event.clientX-r.left-w/2)/(w/2||1),-1,1);
    targetY=clamp((event.clientY-r.top-h*.43)/(h*.43||1),-1,1);dirty();
  },{passive:true});
  stage.addEventListener('pointerleave',()=>{targetX=targetY=0;dirty();},{passive:true});
  window.addEventListener('scroll',dirty,{passive:true});
  wrapper.addEventListener('animationend',dirty);
  wrapper.addEventListener('transitionend',dirty);
  ro.observe(wrapper);ro.observe(deck);
  function localRect(el){
    const origin=stage.getBoundingClientRect(),b=el.getBoundingClientRect();
    return {x:b.left-origin.left+b.width/2-w/2,y:h/2-(b.top-origin.top+b.height/2),width:b.width,height:b.height,offsetW:el.offsetWidth,offsetH:el.offsetHeight,top:b.top-origin.top};
  }
  function bend(mesh,turnAmount,up,dx=0,dy=0) {
    const p=mesh.geometry.attributes.position, O=mesh.userData.origin;
    for(let i=0;i<p.count;i++){
      const x=O[i*3],n=(x/wrapW)+.5;
      const peel=Math.pow(dx<0?1-n:n,1.5);
      p.setXYZ(i,x+dx*(.18+.82*peel),O[i*3+1]+dy*(.10+.90*peel),((Math.sin(n*Math.PI)*8+Math.cos(n*8)*2)*turnAmount)+(Math.abs(dx)*.16*peel));
    }
    p.needsUpdate=true;mesh.geometry.computeVertexNormals();
    mesh.rotation.y=turnAmount*.36;mesh.rotation.x=up*.14;
  }
  function peelFoil(mesh,progress,dx,dy) {
    const p=mesh.geometry.attributes.position,O=mesh.userData.origin;
    const cut=1-progress;
    for(let i=0;i<p.count;i++){
      const x=O[i*3],y=O[i*3+1],u=x/wrapW+.5;
      const f=progress>.001?clamp((u-cut)/progress,0,1):0;
      const load=f*f*(3-2*f);
      const coil=Math.sin(f*Math.PI)*progress;
      // Roll the freed ribbon towards the viewer. Its end follows the pointer
      // while the yet-unbroken part remains flush with the crimp.
      p.setXYZ(i,x+dx*load+coil*12,y+load*(dy+progress*5)+coil*(29+y*.32),49*coil+load*progress*10);
    }
    p.needsUpdate=true;mesh.geometry.computeVertexNormals();
    mesh.rotation.set(0,0,0);
    const lip=wrapH*.5-seamH;
    tearTrace.visible=tearTip.visible=progress>.035;
    if(tearTip.visible){
      for(let j=0;j<tearPoints.count;j++){
        const at=(cut+(1-cut)*j/(tearPoints.count-1)-.5)*wrapW;
        tearPoints.setXYZ(j,at,lip+0.25+Math.sin(j*1.9)*1.15,6.0);
      }
      tearPoints.needsUpdate=true;
      const heat=Math.min(1,progress*3.8);
      tearTip.position.set((cut-.5)*wrapW,lip+.5,6.4);tearTip.scale.setScalar(19+7*heat);
      tearTip.material.opacity=.52+heat*.36;
    }
  }
  function draw(now){
    raf=0;if(stopped||!visible||pending)return;
    try{
      const width=stage.clientWidth,height=stage.clientHeight;
      if(width<4||height<4){dirty();return;}
      if(w!==width||h!==height){
        w=width;h=height;
        renderer.setPixelRatio(Math.min(1.7,window.devicePixelRatio||1));
        renderer.setSize(w,h,false);
        camera.aspect=w/h;camera.fov=T.MathUtils.radToDeg(2*Math.atan(h/(2*cameraZ)));camera.updateProjectionMatrix();
      }
      const dt=clamp(lastTime<0?.02:(now-lastTime)/1000,.003,.04);lastTime=now;
      const settle=1-Math.exp(-dt*13);
      const perFrame=a=>1-Math.pow(1-a,dt*60);
      pointerX=lerp(pointerX,targetX,settle);pointerY=lerp(pointerY,targetY,settle);
      pocket.position.x=pointerX*200-55;pocket.position.y=-pointerY*130+110;
      const active=deck.querySelector('.active-card'), index=active&&!deck.hidden?Number(active.dataset.card):-1;
      const opening=wrapper.classList.contains('opening');
      const peeling=wrapper.classList.contains('peeling');
      const dragging=deck.classList.contains('dragging');
      const commit=deck.classList.contains('committing');
      const torn=wrapper.classList.contains('torn');
      const full=wrapper.offsetWidth>0&&!torn;
      const state=opening?'tearing':index>=0?(commit?'advance':dragging?'peek':'revealed'):full?'sealed':'idle';
      const pr=full?localRect(wrapper):null;
      const shut=state==='sealed';
      if(shut){
        // The shop may reserve part of the stage for its pack rail. Align
        // the pocket with the same DOM layout box that owns the interaction.
        openOrigin.set(pr.x,pr.y);
        rememberedSize.set(pr.offsetW/wrapW,pr.offsetH/wrapH);
        detachedAt=firstSeen=-9999;
      }
      const started=state==='tearing'&&phase!=='tearing';
      const missedRelease=index===0&&oldIndex===-1&&phase==='sealed';
      if(started||missedRelease){
        detachedAt=now;releaseProgress=peelProgress;releaseTilt.copy(frame.rotation);
        // A fast pointerup can precede the next paint. Sample the final gesture
        // directly while the opening class still retains its committed values.
        if(started&&wrapper.style.getPropertyValue('--tear')){
          releaseProgress=clamp(parseFloat(wrapper.style.getPropertyValue('--tear')),0,1);
          seamX=parseFloat(wrapper.style.getPropertyValue('--seam-x'))/rememberedSize.x||0;
          seamY=-parseFloat(wrapper.style.getPropertyValue('--seam-y'))/rememberedSize.y||0;
        }
        if(phase!=='sealed'&&pr){
          openOrigin.set(pr.x,pr.y);rememberedSize.set(pr.offsetW/wrapW,pr.offsetH/wrapH);
        }
      }
      if(index!==oldIndex){
        firstSeen=index===0&&oldIndex===-1&&detachedAt>=0?Math.max(now,detachedAt+225):-9999;
        turn=lastPull=0;oldIndex=index;
      }
      if(state!==phase)phaseAt=now;
      phase=state;
      const elapsed=now-detachedAt,age=now-firstSeen;
      // Wait for the DOM card even on a throttled frame. The open sleeve
      // stays put until there is a loaded card to slide out of it.
      const emerging=index===0&&age<950;
      const slide=emerging?smooth(age/455):0;
      const rotate=emerging?smooth((age-470)/420):1;
      const settleCard=emerging?smooth((age-415)/535):1;
      const widthAtOpen=rememberedSize.x*wrapW,heightAtOpen=rememberedSize.y*wrapH;
      const insideWidth=Math.min(widthAtOpen*.91,heightAtOpen*.87*5/7);
      const rise=Math.max(0,Math.min(45,h*.5-openOrigin.y-insideWidth*.7-64));
      frame.visible=full||(emerging&&age<465);
      film.visible=rimGlow.visible=false;cards.visible=index>=0&&(!emerging||age>=0);
      tearTrace.visible=tearTip.visible=false;
      if(frame.visible){
        frame.scale.set(rememberedSize.x,rememberedSize.y,1);
        frame.position.set(openOrigin.x,openOrigin.y-slide*(heightAtOpen*.5+h*.5+openOrigin.y+24),0);
        if(shut){
          if(!peeling)frame.rotation.set(-.035-pointerY*.065,-.075+pointerX*.10,.025);
          const read=k=>parseFloat(wrapper.style.getPropertyValue(k))||0;
          const follow=peeling?1:settle;
          seamX=lerp(seamX,peeling?read('--seam-x')/frame.scale.x:0,follow);
          seamY=lerp(seamY,peeling?-read('--seam-y')/frame.scale.y:0,follow);
          peelProgress=lerp(peelProgress,peeling?clamp(read('--tear'),0,1):0,follow);
          if(peelProgress<.001)peelProgress=0;
        }else{
          const straighten=1-smooth(elapsed/220);
          frame.rotation.set(releaseTilt.x*straighten,releaseTilt.y*straighten,releaseTilt.z*straighten);
        }
        seam.position.set(0,wrapH/2-seamH/2,7);
        seam.visible=shut||elapsed<140;
        if(shut)peelFoil(sealedStrip,peelProgress,seamX,seamY);
        else if(elapsed<650){
          // Finish the remaining tear before launching the same curled strip.
          const finish=ease(elapsed/140);
          peelFoil(sealedStrip,lerp(releaseProgress,1,finish),lerp(seamX,-wrapW*.88,finish),lerp(seamY,18,finish));
          if(elapsed>=140&&!releaseShape){
            sealedStrip.updateWorldMatrix(true,false);
            sealedStrip.matrixWorld.decompose(releasePosition,releaseRotation,releaseScale);
            // If a frame was skipped, release at the original mouth, not at
            // the later position of the already falling wrapper.
            releasePosition.y+=openOrigin.y-frame.position.y;
            releaseShape=sealedStrip.geometry.attributes.position.array.slice();
          }
          if(elapsed>=140){
            tearTrace.visible=false;
            tearTip.visible=elapsed<265;
            tearTip.material.opacity=1-smooth((elapsed-140)/125);
            tearTip.scale.setScalar(52);
          }
        }
      }
      if(shut)releaseShape=null;
      if(releaseShape&&elapsed>=140&&elapsed<650){
        const f=(elapsed-140)/510;
        film.visible=true;
        film.position.set(releasePosition.x-(w*.6+100)*f,releasePosition.y+110*f-260*f*f,releasePosition.z+50*f);
        film.scale.copy(releaseScale);
        releaseEuler.set(f*3.2,f*1.7,-f*2.1);
        releaseSpin.setFromEuler(releaseEuler);film.quaternion.copy(releaseRotation).multiply(releaseSpin);
        bend(tornStrip,Math.sin(f*Math.PI)*.9,1);
        const pos=tornStrip.geometry.attributes.position,blend=smooth(f/.76);
        for(let j=0;j<pos.array.length;j++)pos.array[j]=lerp(releaseShape[j],pos.array[j],blend);
        pos.needsUpdate=true;tornStrip.geometry.computeVertexNormals();
      }
      let turning=false;
      if(index>=0){
        const rect=localRect(deck);
        const drop=parseFloat(deck.style.getPropertyValue('--pull'))||0;
        lastPull=lerp(lastPull,drop,commit?perFrame(.58):dragging?perFrame(.79):settle);
        if(!dragging&&!commit&&lastPull<.25)lastPull=0;
        plateClip.constant=(dragging||commit||lastPull>1)?-rect.y+rect.height*.5+1:99999;
        const sx=rect.offsetW/cardW,sy=rect.offsetH/cardH;
        const flipped=active.classList.contains('flipped');
        const target=flipped?Math.PI:0;
        turn=lerp(turn,target,1-Math.exp(-dt*13));turning=Math.abs(turn-target)>.003;
        if(!turning)turn=target;
        // Retract the deck during manual flips by the swept half-width. During
        // peeks both faces share one normal, so the sliding planes cannot cross.
        const tiltX=-pointerY*.062,tiltY=pointerX*.096;
        const clearance=Math.abs(Math.sin(turn))*rect.offsetW*.52;
        const depth=-12-clearance;
        for(let i=0;i<stack.length;i++){
          const s=stack[i].base;
          s.visible=i<frontMaterials.size-index-1&&!emerging;
          stack[i].front.material=cardBackMat;
          s.scale.set(sx,sy,1);s.position.set(rect.x+3.2*(i+1),rect.y-2*(i+1),depth-8-6*i);
          s.rotation.set(tiltX,tiltY,-.012*(i+1));
        }
        next.base.visible=!emerging&&(lastPull>1||dragging||commit)&&!!deck.dataset.nextCase;
        next.front.material=frontMaterials.get(deck.dataset.nextCase)||cardBackMat;
        next.foil.visible=byId.get(deck.dataset.nextCase)?.s.tone==='rose';
        next.base.scale.set(sx,sy,1);next.base.position.set(rect.x,rect.y,depth);
        next.base.rotation.set(tiltX,tiltY,0);
        current.front.material=frontMaterials.get(active.dataset.case)||cardBackMat;current.foil.visible=byId.get(active.dataset.case)?.s.tone==='rose';
        // The back stays between the two skins, aligned with the pocket until
        // the entire mouth has cleared its bottom. Only then can the card turn.
        const lift=emerging?smooth(age/390):1;
        const insideY=openOrigin.y-seamH*rememberedSize.y*.5;
        const cy=lerp(insideY+rise*lift,rect.y,settleCard);
        const angle=Math.PI*(1-rotate)+turn;
        current.base.position.set(lerp(openOrigin.x,rect.x,settleCard),cy,0);
        current.base.scale.set(lerp(insideWidth/cardW,sx,settleCard),lerp(insideWidth*1.4/cardH,sy,settleCard),1);
        current.base.rotation.set(tiltX*settleCard,tiltY*settleCard,0);
        current.base.translateY(-lastPull);
        current.base.rotateY(angle);
        const glint=Math.sin(rotate*Math.PI);
        if(emerging&&glint>.05){
          // A small glint follows the turning edge. Leave the printed face clear.
          const edge=current.base.localToWorld(new T.Vector3(-cardW/2,cardH*.26,0));
          rimGlow.visible=true;rimGlow.position.copy(edge);rimGlow.position.z+=3;
          rimGlow.scale.setScalar(rect.offsetW*.42);rimGlow.material.opacity=glint*.84;
        }
        pocket.color.setHex(glint>.05?0xffd483:0xfff4d2);
        pocket.intensity=32000+glint*125000;
        foilGlint.opacity=.26+.12*Math.abs(pointerX);
      }else{
        pocket.color.setHex(0xfff4d2);pocket.intensity=32000+85000*peelProgress;
      }
      const object=cards.visible?current.base:frame;
      shadow.visible=frame.visible||cards.visible;
      const span=cards.visible?cardW*object.scale.x:widthAtOpen;
      shadow.scale.set(span/190,span/290,1);
      shadow.position.set(object.position.x,object.position.y-span*.72,-53);
      renderer.render(scene,camera);
      projectSeam();
      canvas.dataset.state=state;canvas.dataset.story=index<0?'':String(index);canvas.dataset.peel=state==='sealed'?peelProgress.toFixed(3):'0';
      if(!secure){secure=true;window.pawRip3d=hitAPI;stage.dataset.rip3d='ready';window.dispatchEvent(new CustomEvent('paw:rip3d-ready'));}
      // Pause entirely when no actors are in view. Mutation/hover/resizing wakes it.
      const settleTail=Math.abs(targetX-pointerX)+Math.abs(targetY-pointerY)>.008;
      const settlingPull=index>=0&&Math.abs((parseFloat(deck.style.getPropertyValue('--pull'))||0)-lastPull)>.06;
      const settlingSeam=state==='sealed'&&!peeling&&peelProgress>.001;
      if(now-phaseAt<570||elapsed<650||emerging||settleTail||turning||settlingPull||settlingSeam)dirty();
    }catch(error){console.warn('Using the static pack renderer',error);disable();}
  }
  dirty();
}
