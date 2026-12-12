import {press} from './metal.mjs';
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
  const portable=!!window.pawCampaignConfig?.portable;
  const packTitle=wrapper.querySelector('.wrapper-title');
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
    if(window.pawFoil&&fig&&!isBack){g.drawImage(fig,0,0,w,h);}
    else if(isBack){
      if(portable){
        if(fig)g.drawImage(fig,w*.35,h*.325,w*.30,h*.22);
        line(g,'STORY PACK',w*.5,h*.62,36,paper,'Georgia');line(g,'FIVE STORIES',w*.5,h*.705,14,'#e6cda7');
      }else{
        paw(g,w*.5,h*.43,3.1,hue);line(g,'PAWPRINTS',w*.5,h*.62,36,paper,'Georgia');line(g,'FIVE TRUE ANIMAL STORIES',w*.5,h*.705,14,'#e6cda7');
      }
      for(let i=0;i<25;i++){g.fillStyle=i%3?'#c6a76c':'#66543e';g.fillRect(w*.37+i*5,h*.79,1+(i%3),38);}
    }else{
      // Same animal mark, title lockup and caption as the shop wrapper.
      if(fig)g.drawImage(fig,w*.19,h*.058,w*.62,h*.35);
      else if(!portable)heroFallback(g,w*.19,h*.058,w*.62,h*.35);
      const gold=g.createLinearGradient(0,0,w,0);
      for(const [at,col] of [[0,'#c28c40'],[.22,'#ffeec7'],[.5,'#f4c87b'],[.78,'#fff0be'],[1,'#c59347']])gold.addColorStop(at,col);
      line(g,packTitle?.firstChild?.textContent||'THE',w*.5,h*.482,64,gold,'Georgia');
      line(g,packTitle?.lastChild?.textContent||'CARE PACK',w*.5,h*.570,64,gold,'Georgia');
      const caption=wrapper.querySelector('small')?.textContent.trim()||'FIVE ANIMAL STORIES';
      g.save();g.letterSpacing='2.7px';
      line(g,caption,w*.5,h*.695,19,'#f7e3b4');g.restore();
    }
    // Match the gold lower weld visible on the shop pack.
    const crimp=g.createLinearGradient(0,h-95,0,h);
    for(const [t,c] of [[0,'#98602d'],[.2,'#f1ca78'],[.6,'#c99b48'],[.92,'#ffdf90'],[1,'#855526']])crimp.addColorStop(t,c);
    g.fillStyle=crimp;g.fillRect(0,h-95,w,95);
    for(let x=1;x<w;x+=5){g.fillStyle=x%2?'#fff5be55':'#56351c66';g.fillRect(x,h-95,3,95);}
  }
  const wrapperFront=panelTexture((g,w,h)=>drawWrapper(g,w,h,false),1000,1400);
  const wrapperBack=panelTexture((g,w,h)=>drawWrapper(g,w,h,true));
  if(petURL)loadImage(window.pawFoil||petURL,im=>{drawWrapper(wrapperFront.g,wrapperFront.w,wrapperFront.h,false,im);wrapperFront.tex.needsUpdate=true;if(portable){drawWrapper(wrapperBack.g,wrapperBack.w,wrapperBack.h,true,im);wrapperBack.tex.needsUpdate=true;}dirty();});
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
  const metal=press(),softMat=metal.material(wrapperFront.tex,3);
  const rearMat=lit(wrapperBack.tex,{roughness:.4,metalness:.52,clearcoat:.7});
  const metalEdge=lit(null,{color:0xb6c3a5,metalness:.83,roughness:.35});
  // Keep the directional instruction readable at every light angle.
  const seamMat=metal.material(seamArt.tex,4);
  // Two separate skins leave an actual open pocket. The front bows out between
  // the seals and the rear lip remains behind the sliding card throughout.
  function skin(side){
    const g=new T.PlaneGeometry(wrapW,bodyH,96,88),p=g.attributes.position;
    for(let i=0;i<p.count;i++){
      const x=p.getX(i),y=p.getY(i),u=x/wrapW+.5,v=y/bodyH+.5;
      const edge=Math.min(u,1-u),end=Math.min(v,1-v);
      const weld=Math.min(1,end*16),sideSeal=Math.min(1,edge*26);
      const pillow=Math.sqrt(Math.max(0,1-(u*2-1)**2))*Math.min(weld,sideSeal);
      const fan=Math.sin(105*edge+end*49+3*Math.sin(60*end))+Math.sin(146*edge-82*end);
      const crease=Math.exp(-end*20)*(.5*Math.sin(125*u+v*2)+.64*fan)+
        Math.exp(-edge*22)*(.27*Math.sin(u*202-v*8)+.47*Math.cos(34*v+u*61))+.019*Math.sin(70*u+v*14);
      const lip=0;
      const z=side*(4+pillow*6.3+crease);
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
    const g=new T.PlaneGeometry(wrapW,22,156,9);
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
  // Light stays on the torn lip, on the card edge, or behind the stock.
  // Reuse the same small sprite pool and one instanced set of metal flakes.
  const finishes={
    standard:{rim:0x9ad7d4,accent:0xffda93,core:0xe6ffff,power:.68,count:16},
    gold:{rim:0xffa51f,accent:0xffde67,core:0xfff4bd,power:1,count:32},
    foil:{rim:0x25bfff,accent:0xd278ff,core:0xc7fff8,power:1.18,count:46}
  };
  const bloom=panelTexture((g,w,h)=>{
    const gr=g.createRadialGradient(w/2,h/2,0,w/2,h/2,w/2);
    for(const [t,a] of [[0,1],[.045,.97],[.14,.7],[.31,.32],[.56,.1],[.82,.018],[1,0]])
      gr.addColorStop(t,'rgba(255,255,255,'+a+')');
    g.fillStyle=gr;g.fillRect(0,0,w,h);
  },128,128).tex;
  const lights=[];
  let used=0;
  function shine(x,y,z,sx,sy,color,alpha,rotation=0){
    if(alpha<.006||sx<.1||sy<.1)return;
    let sprite=lights[used++];
    if(!sprite){
      sprite=new T.Sprite(new T.SpriteMaterial({map:bloom,transparent:true,depthWrite:false,
        toneMapped:false,blending:T.AdditiveBlending}));
      scene.add(sprite);lights.push(sprite);
    }
    sprite.visible=true;sprite.position.set(x,y,z);sprite.scale.set(sx,sy,1);
    sprite.material.color.setHex(color);sprite.material.opacity=Math.min(1,alpha);
    sprite.material.rotation=rotation;
  }
  const flakes=new T.InstancedMesh(new T.OctahedronGeometry(1),
    new T.MeshBasicMaterial({transparent:true,blending:T.AdditiveBlending,depthWrite:false,toneMapped:false}),64);
  flakes.frustumCulled=false;scene.add(flakes);
  const flakePose=new T.Object3D(),tint=new T.Color(),sparkOrigin=new T.Vector3();
  function fleck(x,y,z,size,stretch,angle,spin,color,strength){
    if(strength<.025||flakes.count>=64)return;
    flakePose.position.set(x,y,z);
    flakePose.rotation.set(spin,spin*.38,angle);
    flakePose.scale.set(size*stretch,size,size*.42);
    flakePose.updateMatrix();
    flakes.setMatrixAt(flakes.count,flakePose.matrix);
    flakes.setColorAt(flakes.count++,tint.setHex(color).multiplyScalar(strength));
  }
  // Stable trajectories across dropped frames. Each flake tumbles in depth,
  // decelerates on its outward path and starts to fall as the light dies.
  const hash=i=>{const v=Math.sin(i*124.23+17.47)*43758.5453;return v-Math.floor(v);};
  function burst(x,y,size,age,finish,fromSeam=false){
    if(age<0||age>570)return;
    const count=fromSeam?19:finish.count;
    for(let i=0;i<count;i++){
      const u=hash(i),v=hash(i+79),k=hash(i+120),t=(age-65*v)/(330+145*u);
      if(t<0||t>1)continue;
      const a=i*2.39996,dx=Math.cos(a),dy=Math.sin(a),travel=1-Math.exp(-3*t);
      const radius=.52/Math.max(Math.abs(dx),Math.abs(dy)/1.4);
      const distance=size*(radius+(.08+.35*k)*travel);
      const px=fromSeam?x+size*((u-.5)*.9-.11*travel):x+dx*distance;
      const py=(fromSeam?y+size*(.05+.17*k)*travel:y+dy*distance)-size*.19*t*t;
      const z=fromSeam?18+v*18:-18-v*60+42*t;
      const strength=(1-smooth(t))*(.52+.48*Math.cos(10*t+a)**2);
      const color=i%3===0?finish.core:i%3===1?finish.accent:finish.rim;
      const r=size*(.0019+.0042*k);
      fleck(px,py,z,r,1+(fromSeam?2:4)*(1-t),fromSeam?a:a-.15*t,7*t+a,color,strength);
      if(i%4===0)shine(px,py,z,17*r,17*r,color,.46*strength);
    }
  }
  // A very short polished band crosses the printed back. The underlying
  // artwork stays identical to the inspector's back, even during the turn.
  const reflection=panelTexture((g,w,h)=>{
    const gr=g.createLinearGradient(0,0,w,h*.36);
    for(const [t,a] of [[0,0],[.28,0],[.36,.22],[.42,.06],[.52,.85],[.54,.97],[.58,.3],[.78,0],[1,0]])
      gr.addColorStop(t,'rgba(255,255,255,'+a+')');
    g.fillStyle=gr;g.fillRect(0,0,w,h);
  },256,256).tex;
  reflection.wrapS=T.ClampToEdgeWrapping;
  const lipOriginal=surface.geometry.attributes.position.array.slice();
  const lipPoint=new T.Vector3();
  let lastOpening=0;
  function openLip(amount){
    if(amount===lastOpening)return;
    lastOpening=amount;
    const p=surface.geometry.attributes.position;
    for(let i=0;i<p.count;i++){
      const x=lipOriginal[3*i],y=lipOriginal[3*i+1];
      const bow=amount*Math.max(0,1-(2*x/wrapW)**2)*Math.exp((y-bodyH/2)/24);
      p.setXYZ(i,x,y-8*bow,lipOriginal[3*i+2]+14*bow);
    }
    p.needsUpdate=true;surface.geometry.computeVertexNormals();
  }
  function aperture(progress,opening,brightness,pulse,age){
    if(progress<.005||brightness<.005)return;
    const width=wrapW*frame.scale.x;
    frame.updateWorldMatrix(true,false);
    const edge=(u)=>{
      const x=(u-.5)*wrapW,bow=opening*(1-(2*u-1)**2);
      lipPoint.set(x,wrapH/2-seamH-8*bow-.6+1.2*Math.sin(91*u)+.38*Math.sin(223*u),9+14*bow);
      return lipPoint.applyMatrix4(frame.matrixWorld);
    };
    // Stitch a thin, warm highlight along the irregular lip. Its moving hot
    // point tracks exactly the same progress as the bent physical strip.
    for(let i=0;i<24;i++){
      const u=1-progress*(i+.5)/24,p=edge(u);
      const size=width*progress/24;
      shine(p.x,p.y,p.z,size*5.8,19+15*pulse,0xff810e,brightness*.67);
      shine(p.x,p.y,p.z+1,size*5,4.8+3*pulse,0xffdd69,brightness*.9);
    }
    const tip=edge(1-progress);
    shine(tip.x,tip.y,tip.z+3,width*.38,38,0xffb43f,brightness);
    shine(tip.x,tip.y,tip.z+4,width*.21,5,0xfff8c4,brightness);
    if(pulse>0){
      const mid=edge(.5);
      shine(mid.x,mid.y,32,width*1.85,width*.35,0xff8612,pulse*.47);
      shine(mid.x,mid.y,35,width*2.3,7,0xffdf98,pulse);
      shine(mid.x+width*.21,mid.y+5,36,width*1.16,66,0x008eff,pulse);
      shine(mid.x+width*.21,mid.y+5,37,width*.73,5,0xd1ffff,pulse);
      burst(mid.x,mid.y,width,age-113,finishes.gold,true);
    }
  }
  // The travelling glint follows the actual rounded front perimeter, including
  // foreshortening. Its widest halo stays small enough to leave the type clear.
  const perimeter=rounded(181,255,7).getSpacedPoints(256);
  function chase(t,size,finish,strength,offset=0){
    if(t<0||t>=1)return;
    const envelope=smooth(t/.08)*(1-smooth((t-.68)/.32))*strength;
    for(let i=0;i<14;i++){
      const f=(offset+t-i*.005+1)%1,point=perimeter[Math.floor(f*256)];
      const p=sparkOrigin.set(point.x,point.y,2.65).applyMatrix4(current.base.matrixWorld);
      const alpha=(1-i/14)**2*envelope;
      shine(p.x,p.y,p.z,16,16,finish.rim,alpha*.94);
      if(!i){
        shine(p.x,p.y,p.z+1,size*.25,size*.25,finish.rim,alpha*.52);
        shine(p.x,p.y,p.z+2,size*.24,4,finish.core,alpha);
        shine(p.x,p.y,p.z+2,4,size*.14,finish.core,alpha);
      }
    }
  }
  // Trace the centre of the 10-unit pressed band. Project each sample after
  // the card turns so both the light and its trailing streak stay on the rim.
  const band=rounded(cardW*.976,cardH*(688/700),4).getSpacedPoints(384);
  const prism=[0x21ffdb,0x17d5ff,0x5080ff,0x994aff,0xff49ce,0xffb950,0xfff587];
  const tracer=new T.Vector3(),tailPoint=new T.Vector3();
  function bandPoint(out,phase){
    const f=((phase%1)+1)%1*384,i=Math.floor(f),a=band[i],b=band[i+1];
    out.set(lerp(a.x,b.x,f-i),lerp(a.y,b.y,f-i),2.8).applyMatrix4(current.base.matrixWorld);
    // Work in projected pixels. Broad light is placed behind the opaque
    // print, even during the turn when one side is closer to the camera.
    const scale=cameraZ/(cameraZ-out.z);
    out.x*=scale;out.y*=scale;
    return out;
  }
  function behind(x,y,size,width,height,color,alpha,angle=0){
    const z=-size*.85,k=(cameraZ-z)/cameraZ;
    shine(x*k,y*k,z,width*k,height*k,color,alpha,angle);
  }
  function rareChase(t,size,holo,offset,direction){
    if(t<0||t>=1)return;
    const energy=smooth(t/.065)*(1-smooth((t-.69)/.31));
    const head=offset+direction*t,steps=holo?15:22;
    // A long amber comet travels in one direction. The two shorter holo
    // trails counter-rotate, each leaving a changing spectrum in its wake.
    const step=direction*.009;
    for(let i=0;i<steps;i++){
      const u=i/steps,phase=head-i*step;
      const p=bandPoint(tracer,phase),q=bandPoint(tailPoint,phase-step);
      const x=p.x,y=p.y,angle=Math.atan2(y-q.y,x-q.x);
      const color=holo?prism[Math.floor((offset+t+u*.62)*prism.length)%prism.length]:
        i<3?0xfff194:i<9?0xffbb17:0xff6304;
      const a=energy*(1-u)**1.35;
      const k=(cameraZ-p.z)/cameraZ;
      const length=Math.hypot(x-q.x,y-q.y);
      shine((x+q.x)*.5*k,(y+q.y)*.5*k,p.z,Math.max(3,length*4)*k,size*.036*k,color,a,angle);
      if(i%4===0)behind(x,y,size,size*.36,size*.31,color,.95*a);
      if(!i){
        const hot=holo?color:0xff9800;
        behind(x,y,size,size*.76,size*.54,hot,energy);
        behind(x,y,size,size*.76,7,hot,energy);
        shine(x*k,y*k,p.z+1,size*.14*k,size*.14*k,hot,energy);
        shine(x*k,y*k,p.z+2,size*.32*k,4*k,0xfffbd7,energy);
        shine(x*k,y*k,p.z+2,4*k,size*.19*k,0xffffff,energy);
      }
    }
  }
  function rareLight(x,y,size,t,edge,flash,holo){
    if(edge>0){
      // Twin spectral fans separate at the bevel. Gold stays a single
      // concentrated amber reflection along the blade.
      if(holo){
        for(const side of [-1,1]){
          const color=side<0?0x04ffcf:0xb13aff;
          behind(x+side*size*.29,y+side*size*.09,size,size*1.22,size*.68,color,edge,.25);
          behind(x+side*size*.31,y+side*size*.09,size,size*1.05,8,color,edge,.28);
          behind(x+side*size*.19,y-side*size*.09,size,size*.77,5,side<0?0x38aaff:0xff4cc9,.84*edge,-.43);
        }
      }else{
        behind(x,y,size,size*.31,size*2.22,0xff8600,edge);
        behind(x,y+size*.21,size,size*1.52,size*.23,0xffad08,edge,-.21);
        behind(x,y+size*.21,size,size*1.44,5,0xffef98,edge,-.21);
      }
    }
    if(t<0)return;
    if(!holo){
      // Hot pool behind the upper corner sweeps into the clockwise chase.
      behind(x-size*.43,y+size*.53,size,size*.97,size*.87,0xffa310,flash);
      behind(x-size*.43,y+size*.53,size,size*1.35,7,0xffd44a,flash,-.13);
      behind(x+size*.46,y-size*.29,size,size*.62,size*1.18,0xff8b00,.84*flash);
      rareChase(t/510,size,false,.99,-1);
      burst(x,y,size,t,finishes.gold);
      return;
    }
    for(const side of [-1,1]){
      const color=side<0?0x09ffcd:0xad38ff;
      const px=x+side*size*.49,py=y+side*size*(.29-.43*smooth(t/460));
      behind(px,py,size,size*.72,size*1.48,color,flash);
      behind(px,py,size,size*.97,size*.25,color,flash,.21);
      behind(px,py,size,size*1.16,6,side<0?0x84ffff:0xff82f4,flash,.21);
      behind(px,py-side*size*.39,size,size*.76,size*.81,side<0?0x247cff:0xff3596,flash*.82);
    }
    rareChase(t/510,size,true,.1,1);
    rareChase(t/510,size,true,.6,-1);
    // Use the existing instanced flake budget. Emit from the four physical
    // edges, with the short end of each streak pointing back at the print.
    for(let i=0;i<60;i++){
      const u=hash(i),v=hash(i+91),age=(t-60*v)/(340+120*u);
      if(age<0||age>1)continue;
      const side=i%4,dx=side===0?-1:side===1?1:(u-.5)*1.45;
      const dy=side===2?1:side===3?-1:(u-.5)*1.8;
      const travel=(.08+.31*v)*(1-Math.exp(-3.5*age));
      const px=x+size*dx*(.5+travel),py=y+size*(dy*(.7+travel)-.12*age*age);
      const color=prism[(i+Math.floor(age*3))%prism.length];
      const a=1-smooth(age),z=-24-48*v,k=(cameraZ-z)/cameraZ;
      fleck(px*k,py*k,z,size*(.0025+.003*u),1+7*a,Math.atan2(dy,dx),i+age*4,color,a);
      if(i%5===0)behind(px,py,size,26,26,color,.86*a);
    }
  }
  function cardLight(rect,finish,age,first){
    current.base.updateWorldMatrix(true,false);
    const {x,y}=current.base.position,size=rect.offsetW;
    const t=age-(first?735:0);
    const edge=first?smooth((age-525)/105)*(1-smooth((age-735)/115)):0;
    const show=first?smooth(t/110):smooth(t/55);
    const flash=show*(1-smooth((t-120)/325))*finish.power;
    if(edge>0){
      // The upright blade and lateral bloom sit behind the card. A pinpoint
      // on the near bevel keeps a real edge visible through the brightest beat.
      const hot=edge*finish.power;
      shine(x,y,-12,size*1.64,size*1.26,finish.rim,.57*hot);
      shine(x,y,-10,size*1.86,size*.38,finish.rim,.85*hot);
      shine(x,y,-8,size*1.97,5,finish.core,.89*hot);
      shine(x,y,-7,size*.14,size*2.42,finish.rim,.83*hot);
      shine(x,y,-6,5,size*2.24,finish.core,.96*hot);
      const p=current.base.localToWorld(sparkOrigin.set(-cardW/2,0,0));
      shine(p.x,p.y,p.z+3,31,88,finish.core,.6*hot);
      shine(p.x,p.y,p.z+4,3,size*.68,finish.core,hot);
      for(let i=0;i<18;i++){
        const a=i*2.39996,k=hash(i),r=size*(.10+.32*k+.16*edge);
        fleck(x+r*Math.cos(a),y+r*Math.sin(a)*.44,-20-k*60,1,3,a,age*.006+i,
          i%3?finish.rim:finish.core,edge*(.5+.5*k));
      }
    }
    if(finish!==finishes.standard){
      rareLight(x,y,size,t,edge,flash,finish===finishes.foil);
      return;
    }
    if(t<0)return;
    shine(x,y,-35,size*2.15,size*2.55,finish.rim,.46*flash);
    shine(x-size*.39,y+size*.42,-27,size*.81,size*.8,finish.accent,.66*flash);
    shine(x+size*.43,y-size*.37,-28,size*.88,size*.94,finish.rim,.78*flash);
    burst(x,y,size,t,finish);
    chase(t/510,size,finish,finish.power);
  }
  let releaseShape=null;
  const stripCenter=new T.Vector3();
  tornStrip.material=seamMat.clone();tornStrip.material.vertexColors=true;
  tornStrip.geometry.setAttribute('color',new T.Float32BufferAttribute(
    new Float32Array(tornStrip.geometry.attributes.position.count*3).fill(1),3));
  tornStrip.frustumCulled=false;
  const cardCore=new T.ExtrudeGeometry(rounded(cardW,cardH,7),{depth:1.6,bevelEnabled:true,bevelSegments:2,bevelSize:.72,bevelThickness:.75,curveSegments:6});
  cardCore.translate(0,0,-.8);
  const cardGeo=face(cardW,cardH,7);
  const edgeMat=lit(null,{color:0xe6d2b2,metalness:.27,roughness:.50});

  const printed=(map,tier=0)=>metal.material(map,tier);
  const cardBackMat=printed(backArt),frontMaterials=new Map();
  // A case can occur more than once and its server finish may differ from
  // the catalog. Cache the actual print, never infer a future cloud position.
  function materialFor(src){
    if(!src)return cardBackMat;
    if(!frontMaterials.has(src))frontMaterials.set(src,printed(printTexture(src),src.includes("data-finish%3D%22iridescent")?2:src.includes("data-finish%3D%22brass")?1:0));
    return frontMaterials.get(src);
  }
  function syncPrints(){
    const ids=new Set(window.pawGetPackDraw?.()||[]);
    const known=new Set();
    for(const id of ids){
      const entry=byId.get(id);
      if(entry)known.add(window.pawPrint(entry.s,entry.i));
    }
    for(const [src,material] of frontMaterials){
      if(known.has(src))continue;
      material.map.dispose();material.dispose();frontMaterials.delete(src);
    }
    for(const src of known)materialFor(src);
  }
  window.addEventListener('paw:draw',syncPrints);
  syncPrints();
  function makeCard(){
    const base=new T.Group(),front=new T.Mesh(cardGeo,cardBackMat),back=new T.Mesh(cardGeo,cardBackMat),middle=new T.Mesh(cardCore,[noCap,edgeMat]);
    front.position.z=1.93;back.position.z=-1.93;back.rotation.y=Math.PI;
    base.add(middle,front,back);cards.add(base);return {base,front};
  }
  const stack=Array.from({length:4},makeCard);
  const next=makeCard(),current=makeCard();
  const polish=new T.Mesh(cardGeo,new T.MeshBasicMaterial({map:reflection,color:0xb0e6ff,
    blending:T.AdditiveBlending,transparent:true,depthWrite:false,toneMapped:false}));
  polish.position.z=-2.1;polish.rotation.y=Math.PI;polish.visible=false;current.base.add(polish);
  let exposed=null,dropAt=0,revealAt=-9999,arrivalNode=null;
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
  const recap=document.querySelector('#recap');
  // The spread replaces the canvas on the table. Moving or hiding it wakes
  // the stage observer. Always let a pending DOM-to-WebGL handoff paint.
  const covered=()=>recap?.parentElement===stage&&!recap.hidden&&!stage.hasAttribute('data-awaiting-pack');
  function dirty(){
    if(!stopped&&visible&&!raf&&!covered())raf=requestAnimationFrame(draw);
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
  // Fold the released ribbon around its own centre of mass. Its outside
  // end must never stretch back into a full-width flat strip during flight.
  function crumple(f){
    const g=tornStrip.geometry,p=g.attributes.position,c=g.attributes.color;
    const fold=smooth(f/.53),curl=.4+fold;
    for(let i=0;i<p.count;i++){
      const u=g.attributes.uv.getX(i),v=g.attributes.uv.getY(i)-.5;
      const angle=u*10.8+f*2.4,crease=Math.sin(u*44+v*2);
      const radius=14-6*u+v*4+crease*1.7;
      const x=(u-.5)*26+Math.cos(angle)*radius;
      const y=Math.sin(angle)*radius+v*16*Math.cos(angle*.6);
      const z=Math.sin(angle*.6)*15+v*17*Math.sin(angle*.6)+crease*3;
      p.setXYZ(i,lerp(releaseShape[i*3]-stripCenter.x,x,fold),
        lerp(releaseShape[i*3+1]-stripCenter.y,y,fold),
        lerp(releaseShape[i*3+2]-stripCenter.z,z,fold));
      const glint=.38+1.05*Math.pow(Math.abs(Math.cos(angle*curl+crease*.8+f*8)),5);
      const value=lerp(1,glint,smooth(f/.25));
      c.setXYZ(i,value,value*.98,value*.91);
    }
    c.needsUpdate=p.needsUpdate=true;
  }
  function peelFoil(mesh,progress,dx,dy) {
    // A rigid hover changes the world transform, not the local crimp mesh.
    // Restore its flat geometry once after a cancelled peel or a new pack.
    // The caller resets the trace and tip before each frame.
    if(!progress&&mesh.userData.flat)return;
    mesh.userData.flat=!progress;
    const p=mesh.geometry.attributes.position,O=mesh.userData.origin;
    const cut=1-progress;
    for(let i=0;i<p.count;i++){
      const x=O[i*3],y=O[i*3+1],u=x/wrapW+.5;
      const f=progress>.001?clamp((u-cut)/progress,0,1):0;
      // Pivot the freed foil in a half loop around the advancing tear.
      // The uncut part never moves. UV 1 stays on the cursor, with the
      // lightweight foil arcing toward the camera and then unwinding.
      const curl=Math.sin(Math.PI*f),press=Math.sin(Math.PI*f*.5);
      const twist=Math.min(1,progress*5)*press*(2.65+.48*Math.sin(5*f));
      const bend=progress*curl;
      const z=progress*15*f+34*bend*f+y*Math.sin(twist);
      const xx=x+dx*f+59*bend*(1.1+.20*Math.cos(2.76*f))+.22*y*Math.sin(twist);
      const yy=dy*press+30*bend*(2.04*f+.21)-7*progress*Math.sin(2*Math.PI*f)+y*Math.cos(twist);
      const crinkle=.32*Math.sin(210*u+2*f+0.11*y);
      p.setXYZ(i,xx,yy-.23*crinkle,z+crinkle);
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
  function crest(size,x,y,ms,finish){
    if(ms<0||ms>665||finish===finishes.standard)return;
    const holo=finish===finishes.foil;
    const t=ms/665,open=ease(t*1.5),gain=smooth(t/.09)*(1-smooth((t-.3)/.70));
    const count=holo?12:9;
    for(let i=0;i<count;i++){
      const angle=2*Math.PI*(i/count+.025*open)+.18;
      const c=Math.cos(angle),s=Math.sin(angle);
      const col=holo?prism[(i+Math.floor(t*2))%prism.length]:i%2?0xffb532:0xffe4a8;
      const a=gain*(.35+.65*hash(44+i));
      const u=x+c*size*(.45+.36*open),v=y+s*size*(.65+.30*open);
      behind(u,v,size,size*.68,size*.032,col,.64*a,angle);
      behind(u,v,size,size*.99,size*.14,col,.40*a,angle);
      const k=1+(.18*t),gx=(u-x)*k+x,gy=(v-y)*k+y;
      shine(gx,gy,-14,size*.09,size*.11,col,a);
      shine(gx,gy,-14,size*.12,3,0xfff8e1,a);shine(gx,gy,-14,3,size*.16,0xfff8e1,a);
    }
  }
  function draw(now){
    raf=0;if(stopped||!visible||pending||covered())return;
    try{
      const width=stage.clientWidth,height=stage.clientHeight;
      if(width<4||height<4)return; // ResizeObserver wakes the next visible layout.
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
      const wind=Math.round(pointerX*12)+'px';
      if(stage.style.getPropertyValue('--breeze')!==wind)stage.style.setProperty('--breeze',wind);
      pocket.position.x=pointerX*200-55;pocket.position.y=-pointerY*130+110;
      const active=deck.querySelector('.active-card'), index=active&&!deck.hidden?Number(active.dataset.card):-1;
      if(active&&active!==arrivalNode){
        current.front.material=materialFor(active.querySelector('.face img')?.src);
        exposed=materialFor(deck.querySelector('.peek-card .printed img')?.src);
        if(pending)return;
      }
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
      if(active!==arrivalNode){
        // Restored cards are already owned. Only a new reveal gets a burst.
        revealAt=index>0&&oldIndex===index-1?now:-9999;
        arrivalNode=active;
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
      const slide=emerging?(smooth(age/530)*.71+smooth((age-280)/270)*.29):0;
      const compress=emerging?1-.19*smooth(age/220):1;
      // Ease separately into and out of the edge hold, rather than sweeping
      // through the one frame where the printed stock is almost edge-on.
      const rotate=emerging ? .5*smooth((age-510)/155)+.5*smooth((age-735)/195):1;
      const settleCard=emerging?smooth((age-360)/585):1;
      const firstEffect=index===0&&age<1440;
      const effectAge=firstEffect?age:now-revealAt;
      const effect=(firstEffect||effectAge<720)&&!dragging&&!commit;
      used=0;flakes.count=0;polish.visible=false;
      const widthAtOpen=rememberedSize.x*wrapW,heightAtOpen=rememberedSize.y*wrapH;
      const insideWidth=Math.min(widthAtOpen*.91,heightAtOpen*.87*5/7);
      const rise=Math.max(0,Math.min(103,h*.5-openOrigin.y-insideWidth*.7*.81-48));
      frame.visible=full||(emerging&&age<555);
      film.visible=false;cards.visible=index>=0&&(!emerging||age>=0);
      tearTrace.visible=tearTip.visible=false;
      if(frame.visible){
        frame.scale.set(rememberedSize.x*compress,rememberedSize.y*compress,1);
        frame.position.set(openOrigin.x,openOrigin.y-slide*(heightAtOpen*.44+h*.5+openOrigin.y+24),0);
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
          frame.rotation.set(releaseTilt.x*straighten,releaseTilt.y*straighten,releaseTilt.z*straighten-.064*slide*slide);
        }
        seam.position.set(0,wrapH/2-seamH/2,10);
        seam.visible=shut||elapsed<140;
        const mouth=shut?0:smooth((elapsed-72)/155)*(1-smooth((slide-.44)/.55));
        openLip(mouth);
        if(shut){
          peelFoil(sealedStrip,peelProgress,seamX,seamY);
          aperture(peelProgress,0,smooth(peelProgress/.14)*.86,0,-1);
        }
        else if(elapsed<650){
          // Finish the remaining tear before launching the same curled strip.
          const finish=ease(elapsed/140);
          peelFoil(sealedStrip,lerp(releaseProgress,1,finish),lerp(seamX,-wrapW*.88,finish),lerp(seamY,18,finish));
          const pulse=smooth((elapsed-65)/85)*(1-smooth((elapsed-160)/185));
          aperture(lerp(releaseProgress,1,finish),mouth,(1-smooth((elapsed-440)/190)),pulse,elapsed);
          if(elapsed>=140&&!releaseShape){
            sealedStrip.updateWorldMatrix(true,false);
            sealedStrip.matrixWorld.decompose(releasePosition,releaseRotation,releaseScale);
            // If a frame was skipped, release at the original mouth, not at
            // the later position of the already falling wrapper.
            releasePosition.y+=openOrigin.y-frame.position.y;
            releaseShape=sealedStrip.geometry.attributes.position.array.slice();
            stripCenter.set(0,0,0);
            for(let j=0;j<releaseShape.length;j+=3){
              stripCenter.x+=releaseShape[j];stripCenter.y+=releaseShape[j+1];stripCenter.z+=releaseShape[j+2];
            }
            stripCenter.multiplyScalar(3/releaseShape.length);
            releasePosition.add(stripCenter.clone().multiply(releaseScale).applyQuaternion(releaseRotation));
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
      if(releaseShape&&elapsed>=140&&elapsed<600){
        const f=(elapsed-140)/460;
        film.visible=true;
        film.position.set(releasePosition.x-(w*.53+90)*f,releasePosition.y-36*f-214*f*f,releasePosition.z+45*f);
        film.scale.copy(releaseScale);
        releaseEuler.set(f*5.8,f*3.4,f*4.7);
        releaseSpin.setFromEuler(releaseEuler);film.quaternion.copy(releaseRotation).multiply(releaseSpin);
        crumple(f);
      }
      metal.light(pointerX,pointerY,effect?effectAge-(firstEffect?735:0):-1,shut?peelProgress:0);
      let turning=false;
      if(index>=0){
        const rect=localRect(deck);
        const drop=parseFloat(deck.style.getPropertyValue('--pull'))||0;
        const handoff=index===4&&commit?smooth((now-phaseAt)/210):0;
        // The fifth card lands in the same rectangle used by spreadOrigin
        // before the HTML grid takes over. Other cards continue past the frame.
        const destination=index===4?rect.height*.082:h*.5+rect.y+rect.height*.5+34;
        lastPull=commit?lerp(dropAt,destination,smooth((now-phaseAt)/210)):
          dragging?drop:lerp(lastPull,0,perFrame(.34));
        if(!dragging&&!commit&&lastPull<.25)lastPull=0;
        if(!commit)dropAt=lastPull;
        // Never slice the front at its original bottom edge. Below the
        // reversible threshold only the reverse print can appear.
        next.front.material=exposed&&(commit||lastPull>=rect.offsetH*.22)?exposed:cardBackMat;
        const sx=rect.offsetW/cardW,sy=rect.offsetH/cardH;
        const flipped=active.classList.contains('flipped');
        const target=flipped?Math.PI:0;
        turn=lerp(turn,target,1-Math.exp(-dt*13));turning=Math.abs(turn-target)>.003;
        if(!turning)turn=target;
        // Retract the deck during manual flips by the swept half-width. During
        // peeks both faces share one normal, so the sliding planes cannot cross.
        const finish=finishes[deck.dataset.finish]||finishes.standard;
        // Stabilize the card relative to the camera through the edge hold.
        const follow=emerging?smooth((age-780)/170):1;
        const tiltX=-pointerY*.062*follow*(1-handoff),tiltY=pointerX*.096*follow*(1-handoff);
        const kick=!firstEffect&&effect ? .045*Math.sin(Math.PI*clamp(effectAge/380,0,1)) : 0;
        const clearance=(Math.abs(Math.sin(turn))+kick)*rect.offsetW*.52;
        const depth=-12-clearance;
        const peeking=(lastPull>1||dragging||commit)&&index<4;
        for(let i=0;i<stack.length;i++){
          const s=stack[i].base;
          // Depth counts physical positions, even for duplicates or hidden draws.
          s.visible=i<4-index-(peeking?1:0)&&!emerging;
          stack[i].front.material=cardBackMat;
          s.scale.set(sx,sy,1);s.position.set(rect.x+3.2*(i+1),rect.y-2*(i+1),depth-8-6*i);
          s.rotation.set(tiltX,tiltY,-.012*(i+1));
        }
        next.base.visible=!emerging&&peeking;
        next.base.scale.set(sx,sy,1);next.base.position.set(rect.x,rect.y,depth);
        next.base.rotation.set(tiltX,tiltY,0);
        // The back stays between the two skins, aligned with the pocket until
        // the entire mouth has cleared its bottom. Only then can the card turn.
        const lift=emerging?smooth(age/310):1;
        const insideY=openOrigin.y-seamH*rememberedSize.y*.5;
        const cy=lerp(insideY+rise*lift,rect.y,settleCard);
        // Compensate off-axis perspective so the bevel, not the full face,
        // catches the narrow vertical flash even on a shifted desktop stage.
        const edgeHold=emerging?smooth((age-515)/115)*(1-smooth((age-735)/110)):0;
        const angle=Math.PI*(1-rotate)+turn+edgeHold*(.035-Math.atan2(rect.x,cameraZ));
        current.base.position.set(lerp(openOrigin.x,rect.x,settleCard),cy,0);
        current.base.scale.set(lerp(compress*insideWidth/cardW,sx,settleCard),lerp(compress*insideWidth*1.4/cardH,sy,settleCard),1);
        const rock=emerging?smooth((age-414)/66)*(1-smooth((age-477)/135)):0;
        current.base.rotation.set(tiltX*settleCard+rock*.065,tiltY*settleCard+rock*.16+kick,rock*.036);
        current.base.translateY(-lastPull);
        if(lastPull>1){
          const bend=Math.min(lastPull/rect.offsetH,1)*(1-handoff);
          current.base.rotation.z-=bend*.045;
          // Tip the lower edge out towards the viewer without cutting the
          // back of the moving stock through the deck beneath it.
          current.base.rotation.x-=bend*.105;
          current.base.position.z+=rect.offsetH*.054*bend;
        }
        if(handoff>0)current.base.scale.multiplyScalar(1-handoff*.2);
        current.base.rotateY(angle);
        if(effect){cardLight(rect,finish,effectAge,firstEffect);crest(rect.offsetW,rect.x,rect.y,effectAge-(firstEffect?735:0),finish);}
        polish.visible=emerging&&age>120&&age<640;
        if(polish.visible){
          reflection.offset.x=lerp(.78,-.78,smooth((age-125)/510));
          polish.material.opacity=.34*finish.power;
          polish.material.color.setHex(finish.core);
        }
        const glint=effect?smooth((effectAge-(firstEffect?540:0))/80)*
          (1-smooth((effectAge-(firstEffect?750:100))/260)):0;
        pocket.color.setHex(finish.core);
        pocket.intensity=32000+glint*145000;
      }else{
        pocket.color.setHex(0xfff4d2);pocket.intensity=32000+85000*peelProgress;
      }
      const object=cards.visible?current.base:frame;
      shadow.visible=frame.visible||cards.visible;
      const span=cards.visible?cardW*object.scale.x:widthAtOpen;
      shadow.scale.set(span/190,span/290,1);
      shadow.position.set(object.position.x,object.position.y-span*.72,-53);
      for(let i=used;i<lights.length;i++)lights[i].visible=false;
      flakes.visible=flakes.count>0;
      if(flakes.visible){
        flakes.instanceMatrix.needsUpdate=true;
        flakes.instanceColor.needsUpdate=true;
      }
      renderer.render(scene,camera);
      projectSeam();
      // Even a sealed-to-sealed state write acknowledges a fresh paint to
      // showSealedImmediately(). The other two attributes are diagnostics.
      canvas.dataset.state=state;
      const story=index<0?'':String(index),peel=state==='sealed'?peelProgress.toFixed(3):'0';
      if(canvas.dataset.story!==story)canvas.dataset.story=story;
      if(canvas.dataset.peel!==peel)canvas.dataset.peel=peel;
      if(!secure){secure=true;window.pawRip3d=hitAPI;stage.dataset.rip3d='ready';window.dispatchEvent(new CustomEvent('paw:rip3d-ready'));}
      // Pause entirely when no actors are in view. Mutation/hover/resizing wakes it.
      const settleTail=Math.abs(targetX-pointerX)+Math.abs(targetY-pointerY)>.008;
      const settlingPull=index>=0&&Math.abs((parseFloat(deck.style.getPropertyValue('--pull'))||0)-lastPull)>.06;
      const settlingSeam=state==='sealed'&&!peeling&&peelProgress>.001;
      if(now-phaseAt<570||elapsed<650||emerging||effect||settleTail||turning||settlingPull||settlingSeam)dirty();
    }catch(error){console.warn('Using the static pack renderer',error);disable();}
  }
  dirty();
}
