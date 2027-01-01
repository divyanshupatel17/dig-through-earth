// The Earth stays still in world space; camera, sun and cut move around it.
const COMMON = /* glsl */ `
uniform vec3 uSun; uniform vec3 uAxis; uniform vec3 uCut; uniform float uOpen; uniform sampler2D uNoise; uniform float uTime;
float n2(vec2 p){ return texture2D(uNoise, p).r; }
float fbm(vec2 p){ return n2(p)*.5 + n2(p*2.03+.17)*.25 + n2(p*4.1+.31)*.15 + n2(p*8.3+.57)*.1; }
bool removed(vec3 p){ if(uOpen<.001) return false; return abs(atan(dot(p,cross(uAxis,uCut)),dot(p,uCut)))<uOpen; }
`;
const VERT = /* glsl */ `varying vec3 vP; varying vec2 vUv; void main(){ vUv=uv; vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`;

export const earthVert = VERT;
export const earthFrag = COMMON + /* glsl */ `
varying vec3 vP; varying vec2 vUv;
uniform sampler2D uDay, uSurface, uSky; uniform float uDrift, uLights;
void main(){
  if(removed(vP)) discard;
  vec3 n=normalize(vP), v=normalize(cameraPosition-vP);
  float cl=max(length(n.xz),.05);
  vec3 e=vec3(n.z,0.,-n.x)/cl, no=cross(n,e);
  vec3 day=texture2D(uDay,vUv).rgb;
  vec3 s=texture2D(uSurface,vUv).rgb;
  float sea=smoothstep(.35,.65,s.b);
  vec2 b=(s.rg*2.-1.)*(1.-sea)*1.5; b*=step(.03,length(b));
  float w1=n2(vUv*vec2(60.,30.)+uTime*.004)-n2(vUv*vec2(58.,31.)-uTime*.003+.4);
  vec3 nn=normalize(n+e*(b.x+w1*.02*sea)+no*(b.y-w1*.02*sea));
  float ndl=dot(n,uSun), d=max(dot(nn,uSun),0.);
  float lit=smoothstep(-.12,.22,ndl);
  vec2 off=vec2(dot(uSun,e)/cl*.0016,dot(uSun,no)*.0032);
  float cs=texture2D(uSky,vUv+vec2(uDrift,0.)+off).r;
  day=mix(day,day*vec3(.72,.95,1.12)+vec3(0.,.004,.012),sea);
  day=mix(vec3(dot(day,vec3(.3,.6,.1))),day,1.12);
  vec3 c=day*(d*3.1*lit+.018)*(1.-smoothstep(.15,1.,cs)*.6*lit);
  // sunset band
  c*=mix(vec3(1.35,.72,.45),vec3(1.),smoothstep(-.02,.34,ndl));
  vec3 h=normalize(uSun+v);
  float nh=max(dot(nn,h),0.), fr=pow(clamp(1.-dot(n,v),0.,1.),5.);
  c+=sea*lit*(1.-cs*.85)*vec3(1.,.86,.66)*(pow(nh,220.)*.55+pow(nh,30.)*.022);
  c+=sea*lit*fr*vec3(.10,.2,.36);
  float l=texture2D(uSky,vUv).g; 
  c+=vec3(1.,.62,.26)*l*l*2.6*(1.-smoothstep(-.16,.1,ndl))*uLights;
  // air between us and the ground
  float rim=pow(clamp(1.-dot(n,v),0.,1.),3.);
  c+=vec3(.16,.42,1.)*rim*(smoothstep(-.25,.5,ndl)*.7+.01);
  gl_FragColor=vec4(c,1.);
}`;

export const cloudFrag = COMMON + /* glsl */ `
varying vec3 vP; varying vec2 vUv; uniform sampler2D uSky; uniform float uDrift, uFade;
void main(){
  if(removed(vP)) discard;
  vec3 n=normalize(vP), v=normalize(cameraPosition-vP);
  float a=texture2D(uSky,vUv+vec2(uDrift,0.)).r;
  float fine=n2(vUv*vec2(34.,17.)+uTime*.0008);
  a=smoothstep(.2,1.08,a*(.78+.45*fine));
  float ndl=dot(n,uSun);
  float lit=smoothstep(-.14,.5,ndl);
  vec3 c=mix(vec3(1.3,.66,.42),vec3(1.,1.02,1.06),smoothstep(0.,.35,ndl))*lit*1.5+vec3(.006,.009,.016);
  float edge=smoothstep(0.,.25,dot(n,v));
  gl_FragColor=vec4(c,a*.93*uFade*edge);
}`;

// Glow from how close each view ray passes to the planet, so it hugs the limb at any distance.
export const airFrag = COMMON + /* glsl */ `
varying vec3 vP; uniform float uFade;
void main(){
  vec3 d=normalize(vP-cameraPosition); float t=-dot(cameraPosition,d); vec3 q=cameraPosition+d*t; float h=length(q)-1.;
  vec3 n=normalize(q); float s=smoothstep(-.35,.65,dot(n,uSun));
  float g=exp(-max(h,0.)*62.)*.8+exp(-max(h,0.)*17.)*.085; if(h<0.) g*=exp(h*70.);
  g*=smoothstep(.155,.05,h);
  vec3 c=mix(vec3(.10,.28,1.),vec3(.34,.68,1.),exp(-max(h,0.)*60.));
  gl_FragColor=vec4(c*g*(s*1.5+.035)*uFade,1.);
}`;

export const faceVert = /* glsl */ `
uniform vec3 uAxis, uCut; uniform float uOpen, uSide; varying vec2 vQ;
void main(){ vQ=position.xy; vec3 r=uCut*cos(uOpen)+cross(uAxis,uCut)*sin(uOpen)*uSide;
  gl_Position=projectionMatrix*viewMatrix*vec4(uAxis*position.y+r*position.x,1.); }`;
export const faceFrag = COMMON + /* glsl */ `
varying vec2 vQ; uniform float uSide, uDrill, uHeat;
void main(){
  float r=length(vQ); vec2 q=vec2(vQ.x*uSide,vQ.y); float a=atan(q.y,q.x);
  float t=uTime;
  float wob=(fbm(vec2(a*.32,t*.01))-.5);
  float rIn=.1915+wob*.006, rOut=.546+wob*.014, rMan=.972+(n2(q*1.7)-.5)*.008;
  // inner core: white-hot crystal
  float g=fbm(q*1.5+vec2(t*.006,0.));
  vec3 inner=mix(vec3(2.6,1.75,.8),vec3(3.6,3.1,2.3),smoothstep(.2,0.,r))*(.72+g*.55);
  // outer core: liquid metal, warped and turning
  float ca=cos(t*.03), sa=sin(t*.03); vec2 o=mat2(ca,-sa,sa,ca)*q;
  vec2 w=vec2(fbm(o*.55+vec2(t*.011,0.)),fbm(o*.55+vec2(.4,-t*.013)));
  float f=fbm(o*.5+w*.55);
  float k=smoothstep(.34,.7,f);
  vec3 outer=mix(vec3(.42,.04,.004),vec3(1.9,.42,.035),k); outer=mix(outer,vec3(2.9,1.2,.2),smoothstep(.6,.82,f));
  outer*=mix(1.3,.7,smoothstep(.2,.55,r));
  // mantle: dark rock that flows, with hot seams that fade upward
  float m=fbm(vec2(a*.5,r*1.3-t*.004)+w*.12), rock=fbm(q*2.6);
  float seam=1.-smoothstep(0.,.055,abs(m-.5)); float deep=1.-smoothstep(.546,.95,r);
  vec3 mantle=mix(vec3(.10,.028,.018),vec3(.30,.075,.032),rock)*(.65+deep*1.1);
  mantle+=vec3(1.5,.3,.04)*seam*(deep*deep*.85+.05)*(.5+rock);
  mantle+=vec3(1.1,.2,.02)*pow(deep,4.)*.8;
  mantle*=.82+.3*smoothstep(.4,.6,n2(vec2(r*9.,a*.2)));
  // crust
  vec3 crust=mix(vec3(.15,.10,.075),vec3(.34,.25,.18),n2(q*6.))*(.8+.5*step(.5,fract(r*130.+n2(q*4.)*2.)));
  vec3 c=mix(inner,outer,smoothstep(rIn-.003,rIn+.006,r));
  c+=vec3(2.6,1.5,.6)*exp(-abs(r-rIn)*70.)*.45;
  c=mix(c,mantle,smoothstep(rOut-.004,rOut+.008,r));
  c+=vec3(1.7,.36,.04)*exp(-max(r-rOut,0.)*30.)*.4*step(rOut,r);
  c=mix(c,crust,smoothstep(rMan-.003,rMan+.002,r));
  c*=.35+.65*smoothstep(1.,.93,r)+.25;
  // the tunnel behind the drill
  float x=vQ.x+(n2(vec2(vQ.y*5.,.3))-.5)*.007, up=smoothstep(uDrill-.01,uDrill+.03,vQ.y);
  float wall=smoothstep(.033,.022,x)*up; 
  c=mix(c,vec3(.02,.008,.006)+c*.06,wall);
  c+=vec3(3.,1.,.2)*up*exp(-abs(x-.03)*150.)*(.5+.9*exp(-(vQ.y-uDrill)*2.2));
  float near=length(vec2(vQ.x,vQ.y-uDrill));
  c+=vec3(3.2,1.3,.35)*exp(-near*17.)*uHeat;
  gl_FragColor=vec4(c,1.);
}`;

export const pointVert = /* glsl */ `
attribute vec4 aColor; attribute float aSize; uniform float uScale; varying vec4 vC;
void main(){ vC=aColor; vec4 m=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*m; gl_PointSize=min(aSize*uScale/-m.z,90.); }`;
export const pointFrag = /* glsl */ `varying vec4 vC; uniform float uHard;
void main(){ float d=min(length(gl_PointCoord-.5)*2.,1.); float a=mix(pow(max(1.-d,0.),1.8),smoothstep(1.,.7,d),uHard); if(a<.01) discard; gl_FragColor=vec4(vC.rgb,vC.a*a); }`;

// Rings on the ground: pin pulse, shock wave, ripples.
export const ringFrag = /* glsl */ `varying vec2 vUv; uniform float uT, uWaves; uniform vec3 uColor; uniform float uAlpha;
void main(){ float r=min(length(vUv-.5)*2.,1.); float e=uT; float a=0.;
  for(float i=0.;i<uWaves;i+=1.){ float p=e-i*.13; if(p>0.) a+=exp(-abs(r-p)*(34.-p*14.))*(1.-p)*(1.-i*.16); }
  a*=smoothstep(1.,.85,r); gl_FragColor=vec4(uColor,clamp(a,0.,1.)*uAlpha); }`;
export const beamFrag = /* glsl */ `varying vec2 vUv; uniform vec3 uColor; uniform float uAlpha;
void main(){ float a=pow(clamp(1.-vUv.y,0.,1.),1.6); gl_FragColor=vec4(uColor,a*uAlpha); }`;
export const plainVert = `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`;
