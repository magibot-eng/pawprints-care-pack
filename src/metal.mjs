import * as T from 'three';

// Stamp and laminate are evaluated in the same pass as the print. Highlights
// key from surface curvature and view, never a luminous rectangle over a photo.
export function press(){
  const sweep={value:-2},lamp={value:new T.Vector2()},heat={value:0},beat={value:0};
  function material(map,kind){
    const m=new T.ShaderMaterial({
      uniforms:{art:{value:map},kind:{value:kind},lamp,sweep,heat,beat},
      toneMapped:false,side:kind===4?T.DoubleSide:T.FrontSide,
      vertexShader:`
        varying vec3 N,V;varying vec2 st;
        void main(){
          vec4 mv=modelViewMatrix*vec4(position,1.);
          N=normalMatrix*normal;
          V=-mv.xyz; st=uv;
          gl_Position=projectionMatrix*mv;
        }
      `,
      fragmentShader:`
        varying vec3 N,V;varying vec2 st;
        uniform sampler2D art;
        uniform float kind,sweep,heat,beat;
        uniform vec2 lamp;
        float hash(vec2 id){
          vec3 p=fract(vec3(id.xyx)*vec3(.1031,.103,.0973));
          p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);
        }
        float band(float k,float w){return exp(-k*k*w);}
        void main(){
          vec3 n=normalize(N),v=normalize(V);
          if(!gl_FrontFacing)n=-n;
          vec3 r=reflect(-v,n);
          vec2 p=st-.5;
          float edge=min(.5-abs(p.x),(.5-abs(p.y))*1.4);
          vec3 paint=texture2D(art,st).rgb;
          float x=p.x+.48*p.y;
          float aim=x-.38*lamp.x+.16*lamp.y-.20*r.x;
          float soft=band(aim+.27,21.)+.28*band(aim-.37,128.);
          float sharp=band(aim+.32,1350.)+band(aim-.4,780.);
          float reveal=band(x-sweep,17.);
          float noise=hash(floor(st*vec2(350.,490.)));
          float mask=1.-smoothstep(.032,.082,edge);
          vec3 sun=vec3(1.,.69,.29),silver=vec3(.67,.93,1.);
          if(kind>=3.){
            // Crimped foil: curved shoulders reflect two strip softboxes and
            // the underside of the tab reflects the silver vacuum coating.
            float br=band(r.x+.36+.16*r.y,55.)+.8*band(r.x-.36+.11*r.y,110.);
            float die=smoothstep(.025,.32,paint.r-paint.b);
            float stamp=die*.82+mask*.46;
            if(!gl_FrontFacing)paint=mix(vec3(.09,.125,.14),silver,.43+.35*sin(11.*r.x+6.*r.y));
            paint*=.80+.14*noise+.10*soft+br*.32;
            paint+=mix(silver,sun,die)*((.026+.29*stamp)*br+.035*soft+.35*sharp*stamp+.1*soft*stamp);
            paint+=sun*heat*(kind>3.5?.03:band(st.y-1.,160.)*.29);
          }else{
            float foil=float(kind>=1.0);
            float holo=float(kind>=2.0);
            vec3 prism=.50+.48*cos(6.283*vec3(0.,.34,.65)+13.5*aim+8.*r.x+2.1*sin(7.*p.y+beat));
            vec3 hue=mix(silver,mix(sun,prism,holo),foil);
            float frame=1.-smoothstep(.30,.38,st.y);
            float coating=max(mask,frame*.61);
            float wave=sin(103.*length(p+vec2(.25,-.16))+.5*sin(p.x*83.));
            float thin=smoothstep(.7,.98,wave);
            float irid=foil*(.3+holo*.62);
            float spot=(reveal*.95+.51*soft+.38*sharp);
            // Keep faces and small type out of the high-energy bands.
            float body=(1.-smoothstep(.14,.6,max(paint.r,max(paint.g,paint.b))));
            float vignette=smoothstep(.19,.51,length(p*vec2(1.2,.68)));
            paint+=hue*(.01+.08*foil)*spot*(.035+vignette);
            paint+=hue*coating*spot*(.095+.44*irid)*(.32+.68*body);
            paint+=hue*thin*coating*irid*.16*(.2+spot)*body;
            vec2 cells=st*vec2(20.,28.);
            vec2 d=abs(fract(cells)-.5);
            float seed=hash(floor(cells));
            float spark=band(d.x,800.)*band(d.y,23.)+band(d.y,800.)*band(d.x,21.);
            float twinkle=band(sin(15.*seed+beat+aim*3.),14.);
            paint+=hue*spark*twinkle*step(.66,seed)*irid*(vignette*.52+coating)*(.8+reveal);
            paint+=hue*step(.965,noise)*(.025+.06*spot)*irid*vignette;
          }
          gl_FragColor=vec4(paint,1.);
          #include <colorspace_fragment>
        }
      `
    });
    m.map=map;return m;
  }
  function light(x,y,t,progress){
    lamp.value.set(x,y);
    beat.value=4.*x-2.*y+(t>0?Math.min(6,t*.006):0);
    sweep.value=t<0?-2:(t-290)/280;
    heat.value=progress;
  }
  return {material,light};
}
