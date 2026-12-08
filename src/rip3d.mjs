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
  shadeGrad.addColorStop(0,'rgba(17,43,30,.50)');shadeGrad.addColorStop(.42,'rgba(17,43,30,.23)');shadeGrad.addColorStop(1,'rgba(17,43,30,0)');
  shadeCtx.scale(1,.50);shadeCtx.fillStyle=shadeGrad;shadeCtx.fillRect(0,0,128,128);
  const shadowTex=new T.CanvasTexture(shadeCanvas),shadow=new T.Mesh(new T.PlaneGeometry(284,120),new T.MeshBasicMaterial({map:shadowTex,transparent:true,depthWrite:false,opacity:.48}));
  shadow.renderOrder=-10;scene.add(shadow);
  const noCap=new T.MeshBasicMaterial({visible:false});
  const frame=new T.Group();scene.add(frame);
  const discard=new T.Group();scene.add(discard);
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
  const hue='#e8ba67', paper='#f7ebd6', green='#124735';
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
    g.fillStyle=gradient;g.fillRect(0,0,w,h);linen(g,w,h,.1);
    g.strokeStyle='#e1af607c';g.lineWidth=2;rrect(g,27,31,w-54,h-65,11);g.stroke();
    g.strokeStyle='#e1af6030';g.lineWidth=1;rrect(g,37,41,w-74,h-85,8);g.stroke();
    if(isBack){
      paw(g,w*.5,h*.43,3.1,hue);line(g,'PAWPRINTS',w*.5,h*.62,36,paper,'Georgia');line(g,'FIVE TRUE ANIMAL STORIES',w*.5,h*.705,14,'#e6cda7');
      for(let i=0;i<25;i++){g.fillStyle=i%3?'#c6a76c':'#66543e';g.fillRect(w*.37+i*5,h*.79,1+(i%3),38);}
    }else{
      line(g,'FIELD NOTES     /     01',w*.5,h*.143,17,'#f3d8a9');
      if(fig)g.drawImage(fig,w*.137,h*.175,w*.725,h*.43);else heroFallback(g,w*.2,h*.19,w*.6,h*.34);
      line(g,'THE',w*.5,h*.633,36,'#f9e6bb','Georgia');line(g,'CARE PACK',w*.5,h*.716,70,'#f9e6bb','Georgia');
      line(g,'FIVE TRUE ANIMAL STORIES',w*.5,h*.82,17,'#e4c99c');
    }
    for(let x=1;x<w;x+=5){g.fillStyle=x%2?'#9ab29a42':'#50766166';g.fillRect(x,h-23,2,18);}
    g.strokeStyle='#d6dbb37a';g.lineWidth=2;g.beginPath();g.moveTo(0,h-21);g.lineTo(w,h-21);g.stroke();
  }
  const wrapperFront=panelTexture((g,w,h)=>drawWrapper(g,w,h,false));
  const wrapperBack=panelTexture((g,w,h)=>drawWrapper(g,w,h,true));
  if(petURL)loadImage(petURL,im=>{drawWrapper(wrapperFront.g,wrapperFront.w,wrapperFront.h,false,im);wrapperFront.tex.needsUpdate=true;dirty();});
  const seamArt=panelTexture((g,w,h)=>{
    const gr=g.createLinearGradient(0,0,0,h);gr.addColorStop(0,'#7e5427');gr.addColorStop(.2,'#f2d387');gr.addColorStop(.51,'#d7a64f');gr.addColorStop(.82,'#ffe0a0');gr.addColorStop(1,'#6c461f');g.fillStyle=gr;g.fillRect(0,0,w,h);
    for(let x=2;x<w;x+=8){g.fillStyle=x%3?'#80542042':'#fff2bc66';g.fillRect(x,1,3,h-3);}
    line(g,'+       P E E L   H E R E       +',w/2,h*.49,20,'#282414');
  },512,64);
  const backArt=panelTexture((g,w,h)=>{
    const gr=g.createLinearGradient(0,0,w,h);gr.addColorStop(0,'#286446');gr.addColorStop(1,'#092f25');g.fillStyle=gr;g.fillRect(0,0,w,h);linen(g,w,h,.11);
    g.strokeStyle='#d7aa65';g.lineWidth=8;rrect(g,15,15,w-30,h-30,17);g.stroke();
    g.lineWidth=2;rrect(g,30,30,w-60,h-60,13);g.stroke();
    for(const u of [65,w-65])for(const v of [65,h-65])paw(g,u,v,.42,'#d7aa65');
    g.strokeStyle='#dfb76e8f';g.beginPath();g.arc(w/2,h*.47,140,0,Math.PI*2);g.stroke();g.beginPath();g.arc(w/2,h*.47,128,0,Math.PI*2);g.stroke();
    paw(g,w/2,h*.47,3.15,hue);line(g,'PAWPRINTS',w/2,h*.74,43,paper,'Georgia');line(g,'THE CARE PACK',w/2,h*.80,19,'#e7c995');
  },468,654);
  const paintColors={clay:['#694731','#dec3a2'],olive:['#4c562b','#d9dec0'],blue:['#244d56','#c4dce3'],gold:['#614b1b','#f0dca0'],rose:['#743f4d','#e8bec2']};
  const storyData=(()=>{try{return JSON.parse(document.querySelector('#story-data')?.textContent||'{}').rows||[];}catch{return[];}})();
  function cover(g,img,x,y,w,h){
    const k=Math.max(w/img.naturalWidth,h/img.naturalHeight);
    const dw=img.naturalWidth*k,dh=img.naturalHeight*k;
    g.drawImage(img,x+(w-dw)/2,y+(h-dh)/2,dw,dh);
  }
  function drawFront(g,w,h,s,i,img){
    const [ink,tint]=paintColors[s.tone]||paintColors.clay;
    g.fillStyle='#eee4c9';g.fillRect(0,0,w,h);
    const root=g.createLinearGradient(0,0,w,h);root.addColorStop(0,'#fffaed');root.addColorStop(.78,'#f6efdb');root.addColorStop(1,'#e6d3aa');
    rrect(g,9,9,w-18,h-18,17);g.fillStyle=root;g.fill();
    g.strokeStyle=ink;g.lineWidth=2;rrect(g,15,15,w-30,h-30,13);g.stroke();
    line(g,'CASE '+String(i+1).padStart(2,'0')+'   /   '+String(s.species||'Animal').toUpperCase(),w/2,55,24,ink);
    const x=28,y=91,iw=w-56,ih=h-245;
    g.save();rrect(g,x,y,iw,ih,12);g.clip();g.fillStyle=tint;g.fillRect(x,y,iw,ih);linen(g,w,h,.07);
    if(img)cover(g,img,x,y,iw,ih);else{
      g.fillStyle=ink;g.beginPath();g.arc(w/2,y+ih*.53,ih*.27,0,Math.PI*2);g.fill();paw(g,w/2,y+ih*.52,3.1,paper);
    }
    g.restore();
    g.strokeStyle=ink+'80';g.lineWidth=1;rrect(g,x,y,iw,ih,12);g.stroke();
    let size=52;
    while(size>22){g.font='600 '+size+'px Georgia';if(g.measureText(String(s.name||'An animal story')).width<w-65)break;size-=2;}
    line(g,s.name||'An animal story',w/2,h-102,size,ink,'Georgia','600');
    const caption=s.tone==='rose'?'MEDICAL EMERGENCY     /     FOIL':(s.need||'Medical Emergency').toUpperCase();
    line(g,caption,w/2,h-50,17,ink);
    paw(g,34,h-49,.27,ink);paw(g,w-34,h-49,.27,ink);
  }
  const fronts=storyData.map((s,i)=>{
    const t=panelTexture((g,w,h)=>drawFront(g,w,h,s,i),468,654);
    if(s.photo)loadImage(s.photo,im=>{
      try{
        drawFront(t.g,t.w,t.h,s,i,im);
        // Bail back to the painted design if the image cannot become a readable texture.
        t.g.getImageData(0,0,1,1);t.tex.needsUpdate=true;dirty();
      }catch{/* same-origin/data assets are preferred */}
    });
    return t;
  });
  const fallbackFront=panelTexture((g,w,h)=>drawFront(g,w,h,{},0),468,654);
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
  const softMat=lit(wrapperFront.tex,{roughness:.38,metalness:.58,clearcoat:.7});
  const rearMat=lit(wrapperBack.tex,{roughness:.4,metalness:.52,clearcoat:.7});
  const metalEdge=lit(null,{color:0xb6c3a5,metalness:.83,roughness:.35});
  const seamMat=lit(seamArt.tex,{roughness:.28,metalness:.59,clearcoat:.86,side:T.DoubleSide});
  const geoFrame=new T.ExtrudeGeometry(rounded(wrapW,bodyH,5,true),{depth:4,steps:1,bevelEnabled:true,bevelSegments:2,bevelThickness:1.6,bevelSize:1.4,curveSegments:6});
  geoFrame.translate(0,0,-2);
  const bodyFace=face(wrapW,bodyH,5,true), bodyBack=face(wrapW,bodyH,5,true);
  const makeBody=()=>{
    const g=new T.Group(),core=new T.Mesh(geoFrame,[noCap,metalEdge]),back=new T.Mesh(bodyBack,rearMat),surface=new T.Mesh(bodyFace,softMat);
    back.position.z=-4.65;back.rotation.y=Math.PI;surface.position.z=4.65;
    g.add(core,back,surface);
    g.position.y=-seamH*.5;
    return g;
  };
  const mainBody=makeBody(), discarded=makeBody();frame.add(mainBody);discard.add(discarded);
  function seamMesh(){
    const g=new T.PlaneGeometry(wrapW,20,34,2);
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
  let releaseShape=null;
  const cardCore=new T.ExtrudeGeometry(rounded(cardW,cardH,7),{depth:1.6,bevelEnabled:true,bevelSegments:2,bevelSize:.72,bevelThickness:.75,curveSegments:6});
  cardCore.translate(0,0,-.8);
  const cardGeo=face(cardW,cardH,7);
  const edgeMat=lit(null,{color:0xe6d2b2,metalness:.27,roughness:.50,clippingPlanes:[plateClip]});
  const cardBackMat=lit(backArt.tex,{roughness:.45,metalness:.29,envMapIntensity:.56,clippingPlanes:[plateClip]});
  const printed=map=>new T.MeshBasicMaterial({map,color:0xffffff,toneMapped:false,clippingPlanes:[plateClip]});
  const frontMaterials=fronts.map(t=>printed(t.tex));
  const frontMissing=printed(fallbackFront.tex);
  const foilGlint=lit(null,{color:0xeedccd,roughness:.25,metalness:.79,clearcoat:.92,
    iridescence:.94,iridescenceIOR:1.38,iridescenceThicknessRange:[110,355],envMapIntensity:1.25,
    transparent:true,opacity:.19,depthWrite:false,clippingPlanes:[plateClip]});
  function makeCard(){
    const base=new T.Group(),front=new T.Mesh(cardGeo,frontMissing),foil=new T.Mesh(cardGeo,foilGlint),back=new T.Mesh(cardGeo,cardBackMat),middle=new T.Mesh(cardCore,[noCap,edgeMat]);
    front.position.z=1.93;foil.position.z=2.02;foil.visible=false;back.position.z=-1.93;back.rotation.y=Math.PI;
    base.add(middle,front,foil,back);cards.add(base);return {base,front,foil};
  }
  const stack=[makeCard(),makeCard(),makeCard()];
  const next=makeCard(),current=makeCard();

  let w=0,h=0,raf=0,visible=true,stopped=false,pointerX=0,pointerY=0,targetX=0,targetY=0;
  let secure=false,lastTime=-1,phase='idle',phaseAt=-9999,oldIndex=-1,firstSeen=-9999,detachedAt=-9999,lastPull=0,turn=0;
  let seamX=0,seamY=0,lastSeamX=0,lastSeamY=0,seamDirection=1,peelProgress=0;
  const openOrigin=new T.Vector2(), baseTilt=new T.Euler(), rememberedSize=new T.Vector2(1,1);
  let projectedSeam=null,sensorCss='',cueCss='';
  const projectedVertex=new T.Vector3(), seamSensor=document.createElement('div');
  seamSensor.className='rip3d-seam-sensor';seamSensor.setAttribute('aria-hidden','true');seamSensor.hidden=true;
  stage.append(seamSensor);
  const seamCue=document.createElement('div');
  seamCue.className='rip3d-seam-cue';seamCue.setAttribute('aria-hidden','true');seamCue.hidden=true;
  seamCue.innerHTML='<svg viewBox="0 0 39 20" width="39" height="20" focusable="false"><path d="M4 7v6M8 5v10" stroke="#f5c879" stroke-width="1.7" stroke-linecap="round"/><path d="M14 10h18m-5-5 6 5-6 5" fill="none" stroke="#fff3d4" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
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
    const css='left:'+Math.floor(left-pad)+'px;top:'+Math.floor(top-pad)+'px;width:'+Math.ceil(right-left+pad*2)+'px;height:'+Math.ceil(bottom-top+pad*2)+'px';
    if(css!==sensorCss){seamSensor.style.cssText=css;sensorCss=css;}
    if(seamSensor.hidden)seamSensor.hidden=false;
    // Anchor the cue to the actual world-turned right crimp, not to CSS bounds.
    if(peelProgress>.04){
      if(!seamCue.hidden)seamCue.hidden=true;
    }else{
      projectedVertex.set(wrapW*.5-1,1,1).applyMatrix4(sealedStrip.matrixWorld).project(camera);
      const cx=clamp((projectedVertex.x*.5+.5)*w+10,0,w-45);
      const cy=(.5-projectedVertex.y*.5)*h;
      const cue='left:'+Math.round(cx)+'px;top:'+Math.round(cy)+'px';
      if(cue!==cueCss){seamCue.style.cssText=cue;cueCss=cue;}
      if(seamCue.hidden)seamCue.hidden=false;
    }
  }
  const clamp=(x,min,max)=>Math.max(min,Math.min(max,x));
  const lerp=(a,b,x)=>a+(b-a)*x;
  const ease=x=>1-Math.pow(1-clamp(x,0,1),3);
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
  function peelFoil(mesh,progress,dir,dx,dy) {
    const p=mesh.geometry.attributes.position,O=mesh.userData.origin;
    const cut=1-progress;
    for(let i=0;i<p.count;i++){
      const x=O[i*3],y=O[i*3+1],u=(dir*x/wrapW)+.5;
      const f=progress>.001?clamp((u-cut)/progress,0,1):0;
      const load=f*f*(3-2*f);
      const coil=Math.sin(f*Math.PI)*progress;
      p.setXYZ(i,x+dx*.87*load-dir*coil*7,y+load*(dy+progress*4)+coil*(9+y*.22),25*coil+load*Math.abs(dx)*.13);
    }
    p.needsUpdate=true;mesh.geometry.computeVertexNormals();
    mesh.rotation.set(0,0,0);
    const lip=wrapH*.5-seamH;
    tearTrace.visible=tearTip.visible=progress>.035;
    if(tearTip.visible){
      for(let j=0;j<tearPoints.count;j++){
        const at=(cut+(1-cut)*j/(tearPoints.count-1)-.5)*wrapW*dir;
        tearPoints.setXYZ(j,at,lip+0.25+Math.sin(j*1.9)*1.15,6.0);
      }
      tearPoints.needsUpdate=true;
      const heat=Math.min(1,progress*3.8);
      tearTip.position.set((cut-.5)*wrapW*dir,lip+.5,6.4);tearTip.scale.setScalar(19+7*heat);
      tearTip.material.opacity=.52+heat*.36;
    }
  }
  function draw(now){
    raf=0;if(stopped||!visible)return;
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
      if(state==='tearing'&&phase!=='tearing'){
        detachedAt=now;
        if(pr&&pr.offsetW){openOrigin.set(pr.x,pr.y);rememberedSize.set(pr.offsetW/wrapW,pr.offsetH/wrapH);}
        lastSeamX=seamX;lastSeamY=seamY;
        if(phase==='sealed'){
          sealedStrip.matrixWorld.decompose(releasePosition,releaseRotation,releaseScale);
          releaseShape=sealedStrip.geometry.attributes.position.array.slice();
        }else{
          releasePosition.set(openOrigin.x,openOrigin.y+wrapH*.5-seamH*.5,6);
          releaseRotation.identity();releaseScale.set(rememberedSize.x,rememberedSize.y,1);releaseShape=null;
        }
        if(Math.abs(lastSeamX)<15)lastSeamX=seamDirection*55;
      }
      if(index!==oldIndex){
        turn=index===0&&oldIndex===-1&&now-detachedAt<900?Math.PI*.11:0;
        if(index===0&&oldIndex===-1&&now-detachedAt<900)firstSeen=now;
        if(index===-1&&phase==='revealed'){firstSeen=detachedAt=-9999;lastPull=0;}
        lastPull=0;oldIndex=index;
      }
      if(state!==phase)phaseAt=now;
      phase=state;
      frame.visible=full||((index>=0)&&now-detachedAt<900);
      discard.visible=false;film.visible=false;cards.visible=index>=0;
      tearTrace.visible=tearTip.visible=false;
      if(frame.visible){
        const fx=pr?.x??openOrigin.x,fy=pr?.y??openOrigin.y;
        const shut=state==='sealed';
        const lower=ease((now-detachedAt)/220);
        const fall=ease((now-detachedAt-365)/530);
        const size=pr?new T.Vector2(pr.offsetW/wrapW,pr.offsetH/wrapH):rememberedSize;
        frame.position.set(shut?fx:lerp(openOrigin.x,-w*.34,fall),shut?fy:lerp(openOrigin.y-42*lower,h*.27,fall),shut?0:22);
        frame.scale.set(size.x*lerp(1,.49,shut?0:fall),size.y*lerp(1,.25,shut?0:fall),1);
        baseTilt.set(shut?-pointerY*.19:.05,shut?pointerX*.22:lerp(.03,-.2,fall),shut?.06:-.09+fall*.42);
        frame.rotation.copy(baseTilt);
        const x=peeling?parseFloat(wrapper.style.getPropertyValue('--seam-x'))||0:0;
        const y=peeling?-(parseFloat(wrapper.style.getPropertyValue('--seam-y'))||0):0;
        seamX=lerp(seamX,x,peeling?perFrame(.66):settle);seamY=lerp(seamY,y,peeling?perFrame(.66):settle);
        if(peeling&&Math.abs(x)>4)seamDirection=x<0?-1:1;
        const nextProgress=clamp(Math.hypot(seamX,seamY)/59,0,.96);
        peelProgress=nextProgress<.016?0:nextProgress;
        seam.visible=shut;
        seam.position.set(0,wrapH/2-seamH/2,5);
        if(shut)peelFoil(sealedStrip,peelProgress,seamDirection,seamX,seamY);
      }
      if(now-detachedAt<865){
        const f=(now-detachedAt)/865,dir=lastSeamX<0?-1:1;
        film.visible=true;
        const impulse=Math.min(1,Math.abs(lastSeamX)/59),travel=(70+116*impulse)*f;
        film.position.set(releasePosition.x+dir*travel,releasePosition.y+(120+lastSeamY*1.3)*f-360*f*f,releasePosition.z+62*Math.sin(f*Math.PI*.86));
        film.scale.copy(releaseScale);film.scale.multiplyScalar(lerp(1,.62,f));
        releaseEuler.set(f*4.2,dir*f*-2.15,dir*f*3.2);
        releaseSpin.setFromEuler(releaseEuler);film.quaternion.copy(releaseRotation).multiply(releaseSpin);
        bend(tornStrip,Math.sin(f*Math.PI)*.9,1);
        if(releaseShape&&f<.26){
          const pos=tornStrip.geometry.attributes.position;
          const blend=ease(f/.26);
          for(let j=0;j<pos.array.length;j++)pos.array[j]=lerp(releaseShape[j],pos.array[j],blend);
          pos.needsUpdate=true;tornStrip.geometry.computeVertexNormals();
        }
        tearTip.visible=f<.18;
        if(tearTip.visible){tearTip.position.set(-dir*wrapW*.48,wrapH*.5-seamH,7);tearTip.scale.setScalar(27);tearTip.material.opacity=1-f/.18;}
      }
      if(torn&&(!frame.visible||now-detachedAt>=899)){
        discard.visible=true;
        discard.position.set(-w*.34,h*.27,13);discard.scale.set(.49,.25,1);discard.rotation.set(.05,-.20,.33);
      }
      let turning=false;
      if(index>=0){
        const rect=localRect(deck), inFlight=now-firstSeen<710;
        const t=ease((now-firstSeen-24)/655);
        const drop=parseFloat(deck.style.getPropertyValue('--pull'))||0;
        lastPull=lerp(lastPull,drop,commit?perFrame(.58):dragging?perFrame(.79):settle);
        if(!dragging&&!commit&&lastPull<.25)lastPull=0;
        plateClip.constant=(dragging||commit||lastPull>1)?-rect.y+rect.height*.5+1:99999;
        const sx=rect.offsetW/cardW,sy=rect.offsetH/cardH;
        const cardRoots=[current,next,...stack];
        for(const item of cardRoots)item.base.scale.set(sx,sy,1);
        // The next card stays rigid below the current card on a separate plane.
        // Panels remain above the deck's lower clip, never over the CTA.
        for(let i=0;i<stack.length;i++){
          const s=stack[i].base;s.visible=index<storyData.length-1&&!inFlight;
          stack[i].front.material=cardBackMat;
          s.position.set(rect.x+3.2*(i+1),rect.y-2*(i+1),-19-3*i);
          s.rotation.set(-pointerY*.025,pointerX*.034,-.015*(i+1));
        }
        next.base.visible=(lastPull>1||dragging||commit)&&index<storyData.length-1;
        next.front.material=frontMaterials[index+1]||frontMissing;next.foil.visible=storyData[index+1]?.tone==='rose';
        next.base.position.set(rect.x,rect.y,-12);
        next.base.rotation.set(-pointerY*.038,pointerX*.04,0);
        current.front.material=frontMaterials[index]||frontMissing;current.foil.visible=storyData[index]?.tone==='rose';
        const flipped=active.classList.contains('flipped');
        const target=flipped?Math.PI:0;
        turn=lerp(turn,target,1-Math.exp(-dt*13));turning=Math.abs(turn-target)>.003;
        const arrival=inFlight?t:1;
        const cx=inFlight?lerp(openOrigin.x,rect.x,t):rect.x;
        // The card begins entirely behind the opaque foil lip and only clears it
        // as it lifts. The wrapper stays in front until the lateral discard.
        const cy=inFlight?lerp(openOrigin.y-48,rect.y,t)+Math.sin(t*Math.PI)*30:rect.y;
        current.base.position.set(cx,cy-lastPull,lerp(-24,28,arrival));
        current.base.scale.set(sx*lerp(.90,1,arrival),sy*lerp(.9,1,arrival),1);
        current.base.rotation.set(-pointerY*.125+lerp(.14,0,arrival),turn+pointerX*.17+lerp(-.16,0,arrival),lerp(.083,0,arrival)+pointerX*.015);
      }
      const object=cards.visible?current.base:frame;
      shadow.visible=frame.visible||cards.visible;
      shadow.position.set(object.position.x+8,object.position.y-59,-53);
      renderer.render(scene,camera);
      projectSeam();
      canvas.dataset.state=state;canvas.dataset.story=index<0?'':String(index);canvas.dataset.peel=state==='sealed'?peelProgress.toFixed(3):'0';
      if(!secure){secure=true;window.pawRip3d=hitAPI;stage.dataset.rip3d='ready';window.dispatchEvent(new CustomEvent('paw:rip3d-ready'));}
      // Pause entirely when no actors are in view. Mutation/hover/resizing wakes it.
      const settleTail=Math.abs(targetX-pointerX)+Math.abs(targetY-pointerY)>.008;
      const settlingPull=index>=0&&Math.abs((parseFloat(deck.style.getPropertyValue('--pull'))||0)-lastPull)>.06;
      const settlingSeam=state==='sealed'&&!peeling&&peelProgress>.001;
      if(now-phaseAt<570||now-detachedAt<950||settleTail||turning||settlingPull||settlingSeam)dirty();
    }catch{disable();}
  }
  dirty();
}
