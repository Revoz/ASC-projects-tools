/* view3d.js - raw WebGL2 renderer for the agitated tank model. API per CONTRACT.md. */
(function(root){
'use strict';
const APP=root.APP=root.APP||{};
const PI=Math.PI,TAU=2*PI,D2R=PI/180,cos=Math.cos,sin=Math.sin,sqrt=Math.sqrt,min=Math.min,max=Math.max,abs=Math.abs,exp=Math.exp;
const clamp=(x,a,b)=>x<a?a:x>b?b:x,mix=(a,b,t)=>a+(b-a)*t;
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],add=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]],mul=(a,s)=>[a[0]*s,a[1]*s,a[2]*s],dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],norm=a=>{const l=Math.hypot(a[0],a[1],a[2])||1;return[a[0]/l,a[1]/l,a[2]/l]};
let UID=0;
/* ---------- matrices, column major ---------- */
function mmul(a,b){const o=new Float32Array(16);for(let c=0;c<4;c++)for(let r=0;r<4;r++)o[c*4+r]=a[r]*b[c*4]+a[4+r]*b[c*4+1]+a[8+r]*b[c*4+2]+a[12+r]*b[c*4+3];return o}
function look(e,t,up){const z=norm(sub(e,t)),x=norm(cross(up,z)),y=cross(z,x);return new Float32Array([x[0],y[0],z[0],0,x[1],y[1],z[1],0,x[2],y[2],z[2],0,-dot(x,e),-dot(y,e),-dot(z,e),1])}
function persp(f,a,n,r,ox=0,oy=0){const t=1/Math.tan(f/2);return new Float32Array([t/a,0,0,0,0,t,0,0,ox,oy,(r+n)/(n-r),-1,0,0,2*r*n/(n-r),0])}
function ortho(w,h,n,f){return new Float32Array([1/w,0,0,0,0,1/h,0,0,0,0,-2/(f-n),0,0,0,-(f+n)/(f-n),1])}
function inv(m){const r=new Float32Array(16),i=new Float64Array(32);for(let a=0;a<4;a++){for(let b=0;b<4;b++)i[a*8+b]=m[b*4+a];i[a*8+4+a]=1}
 for(let c=0;c<4;c++){let p=c;for(let a=c+1;a<4;a++)if(abs(i[a*8+c])>abs(i[p*8+c]))p=a;for(let k=0;k<8;k++){const t=i[c*8+k];i[c*8+k]=i[p*8+k];i[p*8+k]=t}const d=i[c*8+c];for(let k=0;k<8;k++)i[c*8+k]/=d;for(let a=0;a<4;a++)if(a!==c){const f=i[a*8+c];for(let k=0;k<8;k++)i[a*8+k]-=f*i[c*8+k]}}
 for(let a=0;a<4;a++)for(let b=0;b<4;b++)r[b*4+a]=i[a*8+4+b];return r}

/* ---------- studio environment: analytic soft boxes, blurred per mip by roughness ---------- */
const BOX=[/* direction, up hint, half w, half h, colour */
 [[-.62,-.62,.42],.42,.62,[4.6,4.65,4.8]],   /* key, front left */
 [[.95,-.42,.16],.075,.95,[6.5,6.6,6.8]],  /* thin rim strip, right */
 [[.5,-.9,.3],.12,.7,[1.9,1.95,2.05]],      /* soft fill strip, front */
 [[-.98,.25,.12],.1,.9,[4.6,4.8,5.1]],    /* back left strip */
 [[.55,.8,.35],.34,.6,[2.6,2.7,2.9]],       /* back right */
 [[-.15,.1,1],.75,.55,[1.9,1.95,2.05]]];    /* overhead */
const BX=BOX.map(([d,w,h,c])=>{const D=norm(d),U=abs(D[2])>.9?[1,0,0]:[0,0,1],X=norm(cross(U,D));return{D,X,Y:cross(D,X),w,h,c}});
const S=x=>1/(1+exp(-x));
function envAt(d,rough){const z=d[2],k=.03+rough*rough*.55+rough*.12,o=[0,0,0],hz=S(z/(.05+rough*.35)*1.7),g=mix(.2,mix(.44,.74,clamp(z,0,1)),hz);o[0]=g*.97;o[1]=g;o[2]=g*1.05;
 for(const b of BX){const q=dot(d,b.D);if(q<.02)continue;const x=dot(d,b.X)/q,y=dot(d,b.Y)/q,s=k*.55,w=(S((x+b.w)/s)-S((x-b.w)/s))*(S((y+b.h)/s)-S((y-b.h)/s))*min(1,q*4);o[0]+=b.c[0]*w;o[1]+=b.c[1]*w;o[2]+=b.c[2]*w}return o}
function envDiffuse(){/* 6 axis ambient cube, cosine weighted */const ax=[[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]],o=[];for(const a of ax){const s=[0,0,0];let W=0;for(let i=0;i<14;i++)for(let j=0;j<28;j++){const z=-1+2*(i+.5)/14,p=j/28*TAU,r=sqrt(1-z*z),d=[r*cos(p),r*sin(p),z],w=max(0,dot(a,d));if(!w)continue;const e=envAt(d,.6);W+=w;for(let k=0;k<3;k++)s[k]+=e[k]*w}o.push(s[0]/W,s[1]/W,s[2]/W)}return new Float32Array(o)}
let ENV=null;
function envMaps(){if(ENV)return ENV;const N=64,L=7,lv=[];for(let m=0;m<L;m++){const n=max(1,N>>m),rough=m/(L-1.5),fc=[];for(let f=0;f<6;f++){const a=new Float32Array(n*n*3);for(let y=0;y<n;y++)for(let x=0;x<n;x++){const u=2*(x+.5)/n-1,v=2*(y+.5)/n-1,d=norm(f===0?[1,-v,-u]:f===1?[-1,-v,u]:f===2?[u,1,v]:f===3?[u,-1,-v]:f===4?[u,-v,1]:[-u,-v,-1]),e=envAt(d,rough);a.set(e,(y*n+x)*3)}fc.push(a)}lv.push([n,fc])}return ENV={lv,L,amb:envDiffuse()}}
/* tiling value noise, R fine grain, G soft blotches */
function noiseTex(N=256){const rnd=(()=>{let s=1234567;return()=>{s=(s*16807)%2147483647;return s/2147483647}})(),g=new Float32Array(N*N),b=new Float32Array(N*N);for(let i=0;i<N*N;i++)g[i]=rnd();
 for(let o=8;o<=64;o*=2){const G=new Float32Array(o*o).map(rnd);for(let y=0;y<N;y++)for(let x=0;x<N;x++){const u=x/N*o,v=y/N*o,a=u|0,c=v|0,s=t=>t*t*(3-2*t),fu=s(u-a),fv=s(v-c),q=(i,j)=>G[(j%o)*o+i%o];b[y*N+x]+=mix(mix(q(a,c),q(a+1,c),fu),mix(q(a,c+1),q(a+1,c+1),fu),fv)*8/o*.55}}
 const t=new Uint8Array(N*N*2);for(let i=0;i<N*N;i++){t[i*2]=g[i]*255;t[i*2+1]=clamp(b[i],0,1)*255}return t}

/* ---------- shaders ---------- */
const H='#version 300 es\nprecision highp float;precision highp int;precision highp sampler2DShadow;\n';
const VS=H+`layout(location=0)in vec3 aP;layout(location=1)in vec3 aN;layout(location=2)in vec3 aT;layout(location=3)in vec2 aU;layout(location=4)in uvec4 aI;
uniform mat4 uVP;uniform vec4 uG[8];uniform float uAng;
centroid out vec3 vP;centroid out vec3 vC;centroid out vec3 vN;out vec3 vT;out vec2 vU;flat out uvec3 vI;
void main(){vec3 p=aP,n=aN,t=aT;if(aI.y==4u){float c=cos(uAng),s=sin(uAng);mat2 m=mat2(c,s,-s,c);p.xy=m*p.xy;n.xy=m*n.xy;t.xy=m*t.xy;}
vC=p;vP=p+uG[aI.y].xyz;vN=n;vT=t;vU=aU;vI=aI.xyz;gl_Position=uVP*vec4(vP,1.);}`;
const CUTF=`uniform float uCutN;uniform vec2 uCa,uCb;uniform float uR0,uZt;uniform int uNH;uniform vec4 uHa[24],uHb[24];
bool gone(vec3 p){if(uCutN<.5)return false;bool a=dot(p.xy,uCa)>.045;return uCutN<1.5?a:a&&dot(p.xy,uCb)>.045;}
bool holed(vec3 p,uint g){for(int i=0;i<uNH;i++){if(uint(uHb[i].w)!=g)continue;vec3 d=p-uHa[i].xyz;float t=dot(d,uHb[i].xyz);if(uHb[i].z<.5&&t<0.)continue;if(length(d-uHb[i].xyz*t)<uHa[i].w)return true;}return false;}
bool cutAway(vec3 c,uvec3 id){uint f=id.z;if((f&1u)!=0u&&gone(c))return true;if((f&2u)!=0u&&holed(c,id.y))return true;if((f&4u)!=0u&&length(c.xy)<uR0)return true;return false;}
`;
const FD=H+`centroid in vec3 vC;flat in uvec3 vI;`+CUTF+`void main(){if(cutAway(vC,vI))discard;}`;
const SHAD=`uniform sampler2DShadow uSh;uniform mat4 uLVP;uniform vec3 uL;uniform float uShT;
const vec2 PD[12]=vec2[](vec2(-.326,-.406),vec2(-.84,-.074),vec2(-.696,.457),vec2(-.203,.621),vec2(.962,-.195),vec2(.473,-.48),vec2(.519,.767),vec2(.185,-.893),vec2(.507,.064),vec2(.896,.412),vec2(-.322,-.933),vec2(-.792,-.598));
float shadow(vec3 p,float r){vec4 q=uLVP*vec4(p,1.);vec3 s=q.xyz*.5+.5;if(s.x<0.||s.x>1.||s.y<0.||s.y>1.||s.z>1.)return 1.;float a=0.;for(int i=0;i<12;i++)a+=texture(uSh,vec3(s.xy+PD[i]*r*uShT,s.z));return a/12.;}
`;
const TONE=`vec3 aces(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}vec3 outc(vec3 c){return pow(aces(c),vec3(1./2.2));}
`;
const ENVF=`uniform samplerCube uEnv;uniform vec3 uAmb[6];vec3 env(vec3 d,float r){return textureLod(uEnv,d,r*5.5).rgb;}vec3 amb(vec3 n){vec3 s=n*n;return s.x*(n.x>0.?uAmb[0]:uAmb[1])+s.y*(n.y>0.?uAmb[2]:uAmb[3])+s.z*(n.z>0.?uAmb[4]:uAmb[5]);}
`;
const FM=H+`centroid in vec3 vP;centroid in vec3 vC;centroid in vec3 vN;in vec3 vT;in vec2 vU;flat in uvec3 vI;out vec4 o;
uniform vec3 uE;uniform vec4 uMa[19];uniform vec4 uMb[19];uniform sampler2D uNo,uAO;uniform vec2 uRes;uniform float uAOn,uHd,uExp,uLiq,uPx;uniform vec3 uCap;uniform float uHi,uGh;
`+CUTF+SHAD+TONE+ENVF+`
/* interior of the vessel: reflections that hit another wall see steel, those that leave through the section see the studio */
vec3 inside(vec3 p,vec3 r,float ro,out float open){open=1.;if(length(p.xy)>uR0+.002||p.z>uZt+.0||p.z<-uHd-.01)return env(r,ro);
 float a=dot(r.xy,r.xy),b=dot(p.xy,r.xy),c=dot(p.xy,p.xy)-uR0*uR0,t=a<1e-5?1e3:(-b+sqrt(max(0.,b*b-a*c)))/a;if(r.z>0.)t=min(t,(uZt-p.z)/r.z);if(r.z<0.)t=min(t,(min(-uHd*.45,p.z-.25)-p.z)/r.z);t=max(t,0.);
 vec3 h=p+r*t;bool g=gone(h);vec3 e=env(r,ro);
 float dd=uCutN<.5?1.:clamp(-dot(h.xy,uCutN<1.5?uCa:normalize(uCa+uCb))/uR0,-.35,1.);
 float edge=uCutN<.5?1.:uCutN<1.5?-dot(h.xy,uCa):max(-dot(h.xy,uCa),-dot(h.xy,uCb));float w=smoothstep(-.12-ro*.6,.12+ro*.6,edge/uR0*1.4);
 vec3 hn=normalize(vec3(-h.xy/uR0*(1.-smoothstep(uZt-.5,uZt,h.z)),1.2*smoothstep(.25,-.35,h.z)-smoothstep(uZt-.5,uZt,h.z))+vec3(0.,0.,1e-4));vec3 r2=reflect(r,hn);
 vec3 wall=(env(r2,min(1.,ro+.6))*.2+max(amb(hn),vec3(.8))*.36)*(.95-.45*dd);open=mix(1.,.55,w);return mix(e,wall,w);}
void main(){uvec3 id=vI;if(uGh>.5){float f=abs(dot(normalize(vN),normalize(uE-vP)));o=vec4(vec3(.82,.13,.14),1.)*mix(.6,.38,f);return;}if(cutAway(vC,id))discard;int m=int(id.x);vec3 V=normalize(uE-vP);
 if(!gl_FrontFacing&&uCutN>.5&&(id.z&1u)!=0u){/* section cap: solid seen through the cut plane */
  vec3 d=-V;float t=1e6;vec2 pn=uCa;vec3 off=vP-vC;vec3 e=uE-off;float da=dot(d.xy,uCa),db=dot(d.xy,uCb);if(da<0.){float q=(.045-dot(e.xy,uCa))/da;if(q>0.&&q<t){t=q;}}
  if(uCutN>1.5&&db<0.){float q=(.045-dot(e.xy,uCb))/db;if(q>0.&&q<t){t=q;pn=uCb;}}
  vec3 q=e+d*t;float s=dot(q.xy,vec2(-pn.y,pn.x))+q.z,per=max(.022,uPx*9.);float w=fwidth(s)/per,l=abs(fract(s/per)-.5)*2.;float ln=smoothstep(.62-w*2.,.62+w*2.,l);
  float vis=clamp(1.4-w*2.,0.,1.);vec3 k0=m==16?vec3(.52,.33,.09):m==18?vec3(.30,.31,.31):uCap;if(m==16){vec2 z=vec2(dot(q.xy,vec2(-pn.y,pn.x)),q.z)/max(.03,uPx*12.);float y=abs(fract(z.y+.28*sin(z.x*6.283))-.5)*2.;ln=smoothstep(.55,.8,y);}vec3 c=mix(k0,k0*1.7+.12,ln*vis*.8);float sh=.86+.14*max(dot(vec3(pn,0.),uL),0.);o=vec4(pow(c*sh,vec3(1./2.2)),1.);return;}
 vec3 N=normalize(vN);if(!gl_FrontFacing)N=-N;float fz=clamp(1.5-length(fwidth(vU))*220.,0.,1.);vec3 T=normalize(vT-N*dot(vT,N)+1e-5);vec3 B=cross(N,T);
 vec4 A=uMa[m],K=uMb[m];vec3 col=A.rgb;float met=A.a,ro=K.x,br=K.y,an=K.z;
 vec2 g=texture(uNo,vec2(vU.x*.9,vU.y*26.)).rg,g2=texture(uNo,vec2(vU.x*.21+.3,vU.y*5.3)).rg;float bl=texture(uNo,vU*.31).g;
 if(br>0.){float s=(g.x-.5)*.6+(g2.x-.5)*.5;N=normalize(N+B*s*br*.055);ro+=((g2.y-.5)*.1+(bl-.5)*.12)*br;col*=1.+((g.x-.5)*.09*fz+(g2.x-.5)*.05+(bl-.5)*.09)*br;}
 if(m==7){float w=sin(vU.x*520.)*clamp(1.3-fwidth(vU.x)*260.,0.,1.);N=normalize(N+T*w*.2);col=mix(col,vec3(.52,.47,.42),.35);}
 if(m==9){vec2 c=vec2(vU.x*95.,vU.y*95.);c.x+=floor(c.y)*.5;vec2 f=fract(c)-.5;float h=smoothstep(.3,.24,length(f));col*=1.-h*.93;met*=1.-h;}
 if(m==16){float a=texture(uNo,vU*vec2(9.,9.)).r-.5,b=texture(uNo,vU*vec2(2.2,3.1)).g-.5;col*=1.+a*.5+b*.7;N=normalize(N+(T*a+B*b)*.35);}
 if(m==18){float a=texture(uNo,vU*2.7).r-.5,b=texture(uNo,vU*.6).g-.5;col*=1.+a*.14+b*.25;}
 if(m==11){col=mix(vec3(.02,.03,.04),vec3(.25,.42,.36),step(.3,fract(vU.y*3.)));}
 float nv=max(dot(N,V),.02);vec3 F0=mix(vec3(.04),col,met);
 vec3 aB=normalize(cross(cross(B,V),B)+1e-5);vec3 Nb=normalize(mix(N,cross(normalize(cross(T,V)+1e-5),T),an*.45*0.+0.));vec3 R=reflect(-V,Nb);R=normalize(mix(R,N,ro*ro*.6));
 ro=clamp(ro,.06,1.);float ao=1.;if(uAOn>.5){ao=texture(uAO,gl_FragCoord.xy/uRes).r;}
 float op;vec3 sp=inside(vC,R,ro,op),dfl;{float o2;vec3 dn=normalize(N+vec3(0,0,.001));dfl=amb(N);if(length(vC.xy)<uR0+.002&&vC.z<uZt&&vC.z>-uHd-.01){vec3 q=inside(vC,dn,.9,o2);dfl=mix(dfl,q,.65)*mix(.55,1.,o2);}}
 vec4 r4=ro*vec4(-1.,-.0275,-.572,.022)+vec4(1.,.0425,1.04,-.04);float a4=min(r4.x*r4.x,exp2(-9.28*nv))*r4.x+r4.y;vec2 ab=vec2(-1.04,1.04)*a4+r4.zw;
 float so=clamp(pow(nv+ao,exp2(-16.*ro-1.))-1.+ao,0.,1.);
 vec3 c=sp*(F0*ab.x+ab.y)*mix(so,ao,.5)+dfl*col*(1.-met)*ao*.95;
 float nl=dot(N,uL);if(nl>0.){float s=shadow(vP+normalize(vN)*(gl_FrontFacing?1.:-1.)*.012,1.6);vec3 h=normalize(uL+V);float nh=max(dot(N,h),0.),vh=max(dot(V,h),0.),a=max(ro*ro,.03),at=a*(1.+an*.6),ab2=a*(1.-an*.35),th=dot(T,h),bh=dot(B,h);
  float q=th*th/(at*at)+bh*bh/(ab2*ab2)+nh*nh;float D=1./(PI_*at*ab2*q*q);float kk=a*.5;float G=1./((nv*(1.-kk)+kk)*(nl*(1.-kk)+kk)*4.);vec3 F=F0+(1.-F0)*pow(1.-vh,5.);
  c+=(min(D*G,12.)*F+(1.-F)*(1.-met)*col/PI_)*nl*s*vec3(2.5,2.46,2.36);}
 if(uLiq>-50.&&vC.z<uLiq&&length(vC.xy)<uR0+.002&&vI.y!=7u)c*=vec3(.86,.95,1.);
 if(uHi>=0.&&abs(float(id.y)-uHi)<.5)c+=vec3(.02,.1,.2);
 o=vec4(outc(c*uExp),1.);}`.replace(/PI_/g,'3.14159265');
const VQ=H+`out vec2 vQ;void main(){vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);vQ=p*.5+.5;gl_Position=vec4(p,1.,1.);}`;
const FBG=H+`in vec2 vQ;out vec4 o;uniform vec3 uB0,uB1,uB2;uniform float uAl,uAsp;void main(){vec2 q=(vQ-vec2(.5,.56))*vec2(min(uAsp,1.4),1.);float d=smoothstep(.05,.85,length(q));vec3 c=mix(uB0,uB1,d);c=mix(c,uB2,smoothstep(.42,.0,vQ.y)*.45);o=vec4(c,1.)*uAl;}`;
const VG=H+`uniform mat4 uVP;uniform float uZg,uGr;out vec3 vP;void main(){vec2 p=vec2((gl_VertexID&1)*2-1,(gl_VertexID>>1)*2-1);vP=vec3(p*uGr,uZg);gl_Position=uVP*vec4(vP,1.);}`;
const FG=H+`in vec3 vP;out vec4 o;uniform float uGr,uDk,uR0,uH;uniform int uNF;uniform vec3 uFt[8];uniform sampler2D uAO;uniform vec2 uRes;uniform float uAOn;`+SHAD+`
void main(){float r=length(vP.xy)/uGr;float fade=smoothstep(1.,.35,r);float s=shadow(vP+vec3(0,0,.004),3.4);float sh=(1.-s)*.42;float b=.34*exp(-dot(vP.xy,vP.xy)/(uR0*uR0)*.9);
 for(int i=0;i<uNF;i++){vec2 d=vP.xy-uFt[i].xy;b=max(b,.62*exp(-dot(d,d)/.035));}float ao=uAOn>.5?texture(uAO,gl_FragCoord.xy/uRes).r:1.;
 float a=1.-(1.-sh)*(1.-b)*mix(1.,ao,.6);float g=0.;{vec2 q=vP.xy;vec2 w=fwidth(q)*1.2,l=abs(fract(q+.5)-.5);vec2 k=smoothstep(w,vec2(0.),l);g=max(k.x,k.y)*.10;}
 vec3 c=mix(vec3(.03,.07,.12),vec3(0.),uDk);float al=a*mix(.72,.85,uDk);vec3 ln=mix(vec3(.25,.36,.47),vec3(.6,.72,.85),uDk);float ga=g*(1.-al);o=vec4(c*al+ln*ga,al+ga)*fade;}`;
/* SSAO on half resolution from the depth prepass */
const FAO=H+`in vec2 vQ;out vec4 o;uniform sampler2D uD;uniform mat4 uIP,uPr;uniform float uRad;uniform vec2 uRes;uniform int uNS;
vec3 vp(vec2 q){float d=textureLod(uD,q,0.).r;vec4 p=uIP*vec4(vec3(q,d)*2.-1.,1.);return p.xyz/p.w;}
void main(){float d=textureLod(uD,vQ,0.).r;if(d>=.99999){o=vec4(1.);return;}vec3 p=vp(vQ);vec2 e=1./uRes;vec3 l=vp(vQ-vec2(e.x,0)),r=vp(vQ+vec2(e.x,0)),u=vp(vQ+vec2(0,e.y)),b=vp(vQ-vec2(0,e.y));
 vec3 dx=abs(r.z-p.z)<abs(p.z-l.z)?r-p:p-l,dy=abs(u.z-p.z)<abs(p.z-b.z)?u-p:p-b;vec3 n=normalize(cross(dx,dy));
 float a0=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))*6.2831853;float s=0.;
 for(int i=0;i<uNS;i++){float k=(float(i)+.5)/float(uNS);float a=a0+float(i)*2.3999632,z=1.-k*.95,q=sqrt(1.-z*z);vec3 v=vec3(cos(a)*q,sin(a)*q,z);vec3 t=normalize(abs(n.z)<.9?cross(n,vec3(0,0,1)):cross(n,vec3(1,0,0)));v=t*v.x+cross(n,t)*v.y+n*v.z;float R=uRad*mix(.12,1.,fract(float(i)*.618+k*.3));vec3 c=p+n*uRad*.02+v*R;vec4 h=uPr*vec4(c,1.);vec2 w=h.xy/h.w*.5+.5;float zz=vp(w).z;float dz=zz-c.z;s+=step(uRad*.012,dz)*smoothstep(1.,.3,abs(p.z-zz)/(uRad*1.6));}
 float a=1.-s/float(uNS);o=vec4(pow(clamp(a*1.08,0.,1.),1.5),-p.z/100.,0.,1.);}`;
const FBL=H+`in vec2 vQ;out vec4 o;uniform sampler2D uA;uniform vec2 uDir;void main(){vec2 c=texture(uA,vQ).rg;float s=c.r,w=1.;for(int i=-3;i<=3;i++){if(i==0)continue;vec2 t=texture(uA,vQ+uDir*float(i)).rg;float k=exp(-float(i*i)*.12)*step(abs(t.g-c.g),.012*c.g+.0006);s+=t.r*k;w+=k;}o=vec4(s/w,c.g,0.,1.);}`;
/* liquid volume: analytic path length through the vessel minus the removed sector */
const FL=H+`in vec2 vQ;out vec4 o;uniform sampler2D uD;uniform mat4 uIVP;uniform vec3 uE,uL;uniform float uHd,uLz,uVx,uTm;uniform int uBt;uniform vec3 uLc,uLd;uniform float uCutN,uR0;uniform vec2 uCa,uCb;
vec2 X(vec2 a,vec2 b){return vec2(max(a.x,b.x),min(a.y,b.y));}
vec2 slab(float p,float d,float a,float b){if(abs(d)<1e-6)return p>=a&&p<=b?vec2(-1e5,1e5):vec2(1.,-1.);float u=(a-p)/d,v=(b-p)/d;return vec2(min(u,v),max(u,v));}
vec2 hs(vec2 p,vec2 d,vec2 n){float a=dot(p,n)-.045,b=dot(d,n);if(abs(b)<1e-6)return a>0.?vec2(-1e5,1e5):vec2(1.,-1.);float t=-a/b;return b>0.?vec2(t,1e5):vec2(-1e5,t);}
vec2 quad(float a,float b,float c,float dz){float q=b*b-a*c;if(a>0.){if(q<0.)return vec2(1.,-1.);q=sqrt(q);return vec2((-b-q)/a,(-b+q)/a);}q=sqrt(max(q,0.));float u=(-b-q)/a,v=(-b+q)/a;return dz>0.?vec2(max(u,v),1e5):vec2(-1e5,min(u,v));}
float surfZ(vec2 p){float r=length(p)/uR0;return uLz-uVx*exp(-r*r*7.)+uVx*.14;}
float len(vec2 a){return max(0.,a.y-a.x);}
void main(){float dp=textureLod(uD,vQ,0.).r;vec4 f=uIVP*vec4(vQ*2.-1.,1.,1.),h=uIVP*vec4(vec3(vQ,dp)*2.-1.,1.);vec3 d=normalize(f.xyz/f.w-uE);float to=dp>=.99999?1e4:length(h.xyz/h.w-uE);
 vec3 e=uE;vec2 cy=quad(dot(d.xy,d.xy),dot(e.xy,d.xy),dot(e.xy,e.xy)-uR0*uR0,1.);if(cy.y<cy.x)discard;vec2 ra=vec2(0.,to),W=vec2(1.,-1.);
 if(uCutN>.5){W=hs(e.xy,d.xy,uCa);if(uCutN>1.5)W=X(W,hs(e.xy,d.xy,uCb));}
 vec2 s1=X(X(cy,slab(e.z,d.z,0.,uLz)),ra),s2=vec2(1.,-1.);if(uHd>0.){s2=X(X(cy,slab(e.z,d.z,-uHd,0.)),ra);if(uBt==1){float k=uR0/uHd,z=e.z+uHd;s2=X(s2,quad(dot(d.xy,d.xy)-k*k*d.z*d.z,dot(e.xy,d.xy)-k*k*z*d.z,dot(e.xy,e.xy)-k*k*z*z,d.z));}else if(uBt==2){float k=uR0/(uHd*.97);s2=X(s2,quad(dot(d.xy,d.xy)+k*k*d.z*d.z,dot(e.xy,d.xy)+k*k*e.z*d.z,dot(e.xy,e.xy)+k*k*e.z*e.z-uR0*uR0,1.));}}
 float L=0.;float cap=0.;float t0=1e5;if(len(s1)>0.){L+=len(s1)-len(X(s1,W));}if(len(s2)>0.){L+=len(s2)-len(X(s2,W));}if(L<=4e-3)discard;
 /* entry on the section face: follow the dished free surface */
 if(W.y>W.x&&W.y>0.&&W.y<to){vec3 q=e+d*W.y;if(length(q.xy)<uR0&&q.z<uLz+.001&&q.z>-uHd){float zs=surfZ(q.xy);if(q.z>zs){float t=W.y;for(int i=0;i<14;i++){vec3 u=e+d*t;float g=u.z-surfZ(u.xy);if(g<.002)break;t+=max(g*.8,.01);if(t>to)discard;}L=max(0.,L-(t-W.y));}else{cap=1.;float b=zs-q.z;cap+=smoothstep(.022,.0,b)*3.;}}}
 float a=1.-exp(-L*uTm);vec3 c=mix(uLc,uLd,1.-exp(-L*.5));a=clamp(a*.72+min(cap,1.)*.07+max(cap-1.,0.)*.12,0.,.86);o=vec4(c*a,a);}`;
const VS2=H+`layout(location=0)in vec2 aQ;uniform mat4 uVP;uniform float uR0,uLz,uVx;out vec3 vP;void main(){float r=aQ.x;vP=vec3(r*uR0*vec2(cos(aQ.y),sin(aQ.y)),uLz-uVx*exp(-r*r*7.)+uVx*.14);gl_Position=uVP*vec4(vP,1.);}`;
const FS2=H+`in vec3 vP;out vec4 o;uniform vec3 uE,uL;uniform float uVx,uTm,uExp,uRp;uniform vec3 uLc;`+CUTF+TONE+ENVF+`
void main(){if(gone(vP))discard;vec2 p=vP.xy;float r=length(p)/uR0;vec2 g=p/uR0/uR0*14.*uVx*exp(-r*r*7.)*-1.;float a=atan(p.y,p.x);
 vec2 w=vec2(0.);float t=uTm;w+=vec2(cos(p.x*17.+t*2.1+sin(p.y*5.)*1.3),0.)*.5;w+=vec2(0.,cos(p.y*21.-t*2.6+sin(p.x*7.)))*.5;float sp=cos(r*34.-a*2.-t*5.);w+=normalize(p+1e-4)*sp*.8*(1.-r*.6);
 vec3 N=normalize(vec3(g-w*.035*uRp,1.));vec3 V=normalize(uE-vP);if(dot(N,V)<0.)N=-N;float f=.03+.97*pow(1.-max(dot(N,V),0.),5.);vec3 R=reflect(-V,N);R.z=abs(R.z);
 vec3 e=env(R,.12);vec3 h=normalize(uL+V);float s=pow(max(dot(N,h),0.),260.)*3.;float rim=smoothstep(.985,1.,r)*.35;vec3 c=outc((e*f*1.1+s)*uExp);float al=clamp(f*1.1+.2+rim+s*.4,0.,.92);vec3 k=mix(uLc,vec3(1.),rim);o=vec4(k*.2*(1.-f)+k*rim*.4+c*min(1.,f*1.5+.25*s),al);}`;
/* particle ribbons */
const VP=H+`layout(location=0)in vec4 aA;layout(location=1)in vec4 aB;uniform mat4 uVP;uniform vec2 uRes;uniform float uVm,uW;uniform int uK;out vec4 vC;out float vS;`+`
uniform float uCutN;uniform vec2 uCa,uCb;
vec3 ramp(float t){vec3 a=vec3(.05,.24,.62),b=vec3(.02,.56,.86),c=vec3(.2,.82,.72),d=vec3(.96,.9,.36),e=vec3(1.,.62,.12);t=clamp(t,0.,1.)*4.;return t<1.?mix(a,b,t):t<2.?mix(b,c,t-1.):t<3.?mix(c,d,t-2.):mix(d,e,t-3.);}
void main(){int k=gl_InstanceID%uK;vec4 pa=uVP*vec4(aA.xyz,1.),pb=uVP*vec4(aB.xyz,1.);float u=float(gl_VertexID&1),s=float(gl_VertexID>>1)*2.-1.;
 bool bad=k==uK-1||pa.w<.05||pb.w<.05||aA.w<0.||aB.w<0.;vec2 a=pa.xy/pa.w,b=pb.xy/pb.w,d=(b-a)*uRes;float l=length(d);d=l>1e-4?d/l:vec2(1.,0.);vec2 n=vec2(-d.y,d.x);vec4 p=mix(pa,pb,u);float f=(float(k)+u)/float(uK-1);float w=uW*mix(1.,.35,f);
 p.xy+=(n*s*w+d*(u*2.-1.)*.4)/uRes*p.w;gl_Position=bad?vec4(2.,2.,2.,1.):p;float v=mix(aA.w,aB.w,u);vC=vec4(ramp(pow(v/uVm,.75)),(1.-f)*(1.-f*.4));vS=s;
 vec3 q=mix(aA.xyz,aB.xyz,u);if(uCutN>.5){float g=uCutN<1.5?dot(q.xy,uCa):min(dot(q.xy,uCa),dot(q.xy,uCb));vC.a*=smoothstep(.045,-.01,g);}}`;
const FP=H+`in vec4 vC;in float vS;out vec4 o;uniform float uPa;void main(){float a=vC.a*uPa*smoothstep(1.,.45,abs(vS));o=vec4(vC.rgb*a,a);}`;
/* resolve pass: subtle depth outline, dither */
const FO=H+`in vec2 vQ;out vec4 o;uniform sampler2D uC,uD;uniform vec2 uRes;uniform float uNr,uFr,uEd,uDk;float lz(vec2 q){float d=textureLod(uD,q,0.).r*2.-1.;return 2.*uNr*uFr/(uFr+uNr-d*(uFr-uNr));}
float ed(vec2 q){vec2 e=abs(uEd)/uRes;float z=lz(q),a=lz(q+vec2(e.x,0)),b=lz(q-vec2(e.x,0)),u=lz(q+vec2(0,e.y)),v=lz(q-vec2(0,e.y));float g=max(max(a+b-2.*z,u+v-2.*z),0.);return z<uFr*.98?smoothstep(.02,.09,g-z*.0016):0.;}
void main(){vec4 c=texture(uC,vQ);if(uEd!=0.){float k=ed(vQ);if(uEd>0.){vec2 e=1./uRes;k=k*.4+.15*(ed(vQ+vec2(e.x,0))+ed(vQ-vec2(e.x,0))+ed(vQ+vec2(0,e.y))+ed(vQ-vec2(0,e.y)));}c.rgb*=1.-k*mix(.36,.44,uDk);}
 float n=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5;o=vec4(c.rgb+n/255.*(c.a>0.?1.:0.),c.a);}`;

/* materials: linear rgb + metal ; roughness, brush, anisotropy */
const lin=h=>[1,3,5].map(i=>Math.pow(parseInt(h.substr(i,2),16)/255,2.2));
const MATS=[[.61,.62,.63,1,.4,1,.7],[.66,.665,.67,1,.2,.35,.4],[...lin('#1E5A9C'),0,.36,0,0],[...lin('#23508A'),0,.42,0,0],[...lin('#D9A514'),0,.38,0,0],[.018,.019,.021,0,.45,0,0],[.62,.61,.58,1,.3,.15,0],[.56,.54,.52,1,.36,0,0],[.35,.36,.37,.6,.55,0,0],[.7,.7,.7,1,.16,0,0],[.5,.51,.52,1,.42,.9,.5],[.05,.06,.07,0,.08,0,0],[.60,.61,.62,1,.3,.7,.6],[.55,.56,.57,1,.4,.5,0],[...lin('#2A3440'),0,.42,0,0],[.5,.5,.47,0,.6,0,0],[...lin('#B08A3E'),0,.95,0,0],[.74,.75,.77,1,.34,.25,.2],[...lin('#9A9C9A'),0,.9,0,0]];

const CSS=`.v3d{position:relative;width:100%;height:100%;min-height:300px;overflow:hidden;background:var(--surface-2,#F7F9FB);font-family:var(--font,system-ui,sans-serif);color:var(--ink,#0F2438);-webkit-user-select:none;user-select:none;container-type:inline-size}
.v3d canvas{position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none;cursor:grab;outline:0}.v3d canvas:active{cursor:grabbing}.v3d canvas:focus-visible{box-shadow:inset 0 0 0 2px var(--accent,#0A6CC2)}
.v3d-ov{position:absolute;inset:0;pointer-events:none;overflow:hidden}.v3d-ov svg{position:absolute;inset:0;width:100%;height:100%}.v3d-ov line,.v3d-ov polyline{stroke:var(--ink-2,#45596C);stroke-width:1;fill:none;opacity:.75}.v3d-ov circle{fill:var(--surface,#fff);stroke:var(--accent,#0A6CC2);stroke-width:1.6}
.v3d-l{position:absolute;left:0;top:0;font-size:12px;line-height:18px;font-weight:600;padding:2px 8px;background:var(--surface,#fff);border:1px solid var(--line,#D5DEE6);border-radius:5px;white-space:nowrap;font-variant-numeric:tabular-nums;will-change:transform}
.v3d-bar{position:absolute;display:flex;gap:2px;padding:3px;background:var(--surface,#fff);border:1px solid var(--line,#D5DEE6);border-radius:var(--r,8px);box-shadow:var(--shadow,none);z-index:2}
.v3d-views{left:10px;top:10px}.v3d-tog{left:50%;bottom:10px;transform:translateX(-50%);max-width:calc(100% - 20px)}
.v3d-bar button{font:600 12px/1 var(--font,system-ui);color:var(--ink-2,#45596C);background:none;border:0;border-radius:6px;min-width:52px;min-height:44px;padding:5px 8px;cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;white-space:nowrap}
.v3d-bar button svg{width:19px;height:19px;fill:none;stroke:currentColor;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}
.v3d-bar button:hover{background:var(--surface-2,#F7F9FB);color:var(--ink,#0F2438)}.v3d-bar button[aria-pressed=true]{background:var(--accent-soft,#E3F0FB);color:var(--accent,#0A6CC2)}.v3d-bar button:focus-visible{outline:2px solid var(--accent,#0A6CC2);outline-offset:-2px}
.v3d-views button{min-height:36px;min-width:48px}
.v3d-info{position:absolute;right:10px;top:10px;display:flex;flex-direction:column;align-items:flex-end;gap:6px;font-size:12px;pointer-events:none;z-index:1}.v3d-chip{background:var(--surface,#fff);border:1px solid var(--line,#D5DEE6);border-radius:6px;padding:4px 8px;color:var(--ink-2,#45596C);font-variant-numeric:tabular-nums}
.v3d-leg i{display:block;width:150px;height:8px;border-radius:2px;margin:4px 0 3px}.v3d-leg span{display:flex;justify-content:space-between}
.v3d-msg{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;padding:24px;text-align:center;color:var(--ink-2,#45596C);font-size:14px;line-height:1.5}
.v3d [hidden]{display:none!important}
@container (max-width:560px){.v3d-l{font-size:11px;line-height:16px;padding:1px 6px}.v3d-views{left:8px;right:8px;top:8px}.v3d-views button{flex:1;min-width:0;min-height:44px}.v3d-tog{left:8px;right:8px;bottom:8px;transform:none;max-width:none}.v3d-tog button{flex:1;min-width:0;padding:5px 0;font-size:11px}.v3d-info{top:64px;right:8px}.v3d-leg i{width:110px}}`;
const IC={cut:'<path d="M12 3a9 9 0 1 0 9 9h-9z"/><path d="M15 3.5A9 9 0 0 1 20.500 9H15z"/>',liquid:'<path d="M12 3.500c3.500 4.300 5.500 7.200 5.500 10a5.500 5.500 0 0 1-11 0c0-2.800 2-5.700 5.500-10z"/>',flow:'<path d="M3 8c3-3 6 3 9 0s6 3 9 0M3 15c3-3 6 3 9 0s6 3 9 0"/>',labels:'<path d="M4 5h9v6H4zM13 8l7 8"/><circle cx="20" cy="17" r="1.500"/>',explode:'<path d="M12 9V3m0 0L9.500 5.500M12 3l2.500 2.500M12 15v6m0 0-2.500-2.500M12 21l2.500-2.500M5 12h14"/>',spin:'<path d="M19.500 9A8 8 0 1 0 20 12"/><path d="M20 4v5h-5"/>',shot:'<path d="M4 8h3.500L9 5.500h6L16.500 8H20v11H4z"/><circle cx="12" cy="13" r="3.200"/>'};

function css(){if(document.getElementById('v3d-css'))return;const s=document.createElement('style');s.id='v3d-css';s.textContent=CSS;document.head.appendChild(s)}
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const EL=(t,c,p)=>{const e=document.createElement(t);if(c)e.className=c;if(p)p.appendChild(e);return e};

function create(host,opts={}){
 css();const t_=s=>opts.t?opts.t(s)||s:s;const uid='v3d'+(++UID),el=EL('div','v3d',host),cv=EL('canvas','',el);cv.tabIndex=0;cv.setAttribute('role','img');cv.setAttribute('aria-label',t_('Interactive 3D model of the tank. Arrow keys rotate, plus and minus zoom, zero resets.'));
 const ov=EL('div','v3d-ov',el),info=EL('div','v3d-info',el),mq=root.matchMedia?root.matchMedia('(prefers-reduced-motion: reduce)'):{matches:false};
 const O={cutaway:'half',liquid:true,explode:false,flow:false,labels:true,spin:!mq.matches,view:'iso',autorotate:false,edges:true,clash:false,...(opts.options||{})};
 for(const k of Object.keys(O))if(opts[k]!==undefined)O[k]=opts[k];
 let gl=null,G=null,R=null,Md=null,P=null,dead=false,active=true,vis=true,raf=0,dirty=true,ang=0,ex=O.explode?1:0,tPrev=0,simT=0,field=null,BF=null,W=0,Hh=0,dpr=1,lost=false;
 let tier=opts.quality!=null?opts.quality:(min(screen.width,screen.height)<500?2:3),slow=0,frames=0,lastDraw=0,stillT=0,fpsAvg=0;
 const cam={az:-62,el:17,d:14,t:[0,0,2],px:0,py:0},tgt={az:-62,el:17,d:14,t:[0,0,2]};let anim=null;
 const FOV=26*D2R;
 function msg(t){let m=el.querySelector('.v3d-msg');if(!t){m&&m.remove();return}if(!m)m=EL('div','v3d-msg',el);m.setAttribute('role','status');m.textContent=t}
 /* ---- GL setup ---- */
 function prog(v,f){const p=gl.createProgram();for(const[t,s]of[[gl.VERTEX_SHADER,v],[gl.FRAGMENT_SHADER,f]]){const h=gl.createShader(t);gl.shaderSource(h,s);gl.compileShader(h);if(!gl.getShaderParameter(h,gl.COMPILE_STATUS)&&!gl.isContextLost())throw new Error('shader: '+gl.getShaderInfoLog(h));gl.attachShader(p,h)}gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS)&&!gl.isContextLost())throw new Error('link: '+gl.getProgramInfoLog(p));
  const u={},n=gl.getProgramParameter(p,gl.ACTIVE_UNIFORMS)||0;for(let i=0;i<n;i++){const a=gl.getActiveUniform(p,i);u[a.name.replace('[0]','')]=gl.getUniformLocation(p,a.name)}return{p,u}}
 function tex(tg,mn,mg,wr){const t=gl.createTexture();gl.bindTexture(tg,t);gl.texParameteri(tg,gl.TEXTURE_MIN_FILTER,mn);gl.texParameteri(tg,gl.TEXTURE_MAG_FILTER,mg);gl.texParameteri(tg,gl.TEXTURE_WRAP_S,wr||gl.CLAMP_TO_EDGE);gl.texParameteri(tg,gl.TEXTURE_WRAP_T,wr||gl.CLAMP_TO_EDGE);return t}
 function initGL(){gl=cv.getContext('webgl2',{antialias:false,alpha:false,depth:false,powerPreference:'high-performance'});if(!gl)return false;P={};
  P.main=prog(VS,FM);P.dep=prog(VS,FD);P.bg=prog(VQ,FBG);P.gr=prog(VG,FG);P.ao=prog(VQ,FAO);P.bl=prog(VQ,FBL);P.liq=prog(VQ,FL);P.srf=prog(VS2,FS2);P.par=prog(VP,FP);P.out=prog(VQ,FO);
  const E=envMaps();P.env=tex(gl.TEXTURE_CUBE_MAP,gl.LINEAR_MIPMAP_LINEAR,gl.LINEAR);gl.texParameteri(gl.TEXTURE_CUBE_MAP,gl.TEXTURE_MAX_LEVEL,E.L-1);E.lv.forEach(([n,f],m)=>f.forEach((a,i)=>gl.texImage2D(gl.TEXTURE_CUBE_MAP_POSITIVE_X+i,m,gl.R11F_G11F_B10F,n,n,0,gl.RGB,gl.FLOAT,a)));
  gl.pixelStorei(gl.UNPACK_ALIGNMENT,1);P.noise=tex(gl.TEXTURE_2D,gl.LINEAR_MIPMAP_LINEAR,gl.LINEAR,gl.REPEAT);gl.texImage2D(gl.TEXTURE_2D,0,gl.RG8,256,256,0,gl.RG,gl.UNSIGNED_BYTE,noiseTex());gl.generateMipmap(gl.TEXTURE_2D);
  const af=gl.getExtension('EXT_texture_filter_anisotropic');if(af)gl.texParameterf(gl.TEXTURE_2D,af.TEXTURE_MAX_ANISOTROPY_EXT,4);
  P.shT=tex(gl.TEXTURE_2D,gl.LINEAR,gl.LINEAR);P.shN=0;P.shF=gl.createFramebuffer();
  P.vao=gl.createVertexArray();P.vb=gl.createBuffer();P.ib=gl.createBuffer();P.e=gl.createVertexArray();
  /* liquid surface disc */
  const q=[],qi=[],nr=26,na=96;for(let i=0;i<=nr;i++)for(let j=0;j<=na;j++)q.push(i/nr,j/na*TAU);for(let i=0;i<nr;i++)for(let j=0;j<na;j++){const a=i*(na+1)+j,b=a+na+1;qi.push(a,b,b+1,a,b+1,a+1)}
  P.sv=gl.createVertexArray();gl.bindVertexArray(P.sv);gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(q),gl.STATIC_DRAW);gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(qi),gl.STATIC_DRAW);P.sn=qi.length;
  P.pv=gl.createVertexArray();P.pb=gl.createBuffer();gl.bindVertexArray(P.pv);gl.bindBuffer(gl.ARRAY_BUFFER,P.pb);for(const i of[0,1]){gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,4,gl.FLOAT,false,16,i*16);gl.vertexAttribDivisor(i,1)}gl.bindVertexArray(null);P.tg=null;if(Md)upload();return true}
 function upload(){gl.bindVertexArray(P.vao);gl.bindBuffer(gl.ARRAY_BUFFER,P.vb);gl.bufferData(gl.ARRAY_BUFFER,Md.vb,gl.STATIC_DRAW);gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,P.ib);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,Md.ib,gl.STATIC_DRAW);const s=Md.stride;
  gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,3,gl.FLOAT,false,s,0);gl.enableVertexAttribArray(1);gl.vertexAttribPointer(1,3,gl.SHORT,true,s,12);gl.enableVertexAttribArray(2);gl.vertexAttribPointer(2,3,gl.SHORT,true,s,20);gl.enableVertexAttribArray(3);gl.vertexAttribPointer(3,2,gl.FLOAT,false,s,28);gl.enableVertexAttribArray(4);gl.vertexAttribIPointer(4,4,gl.UNSIGNED_BYTE,s,36);gl.bindVertexArray(null);shDirty=true}
 let shDirty=true;
 function freeT(t){if(!t)return;for(const k of['dT','cT','aT','bT'])gl.deleteTexture(t[k]);for(const k of['dF','cF','mF','aF','bF'])gl.deleteFramebuffer(t[k]);gl.deleteRenderbuffer(t.mC);gl.deleteRenderbuffer(t.mD)}
 function targets(w,h,ms){const t={w,h,ms},fb=(a,x)=>{const f=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,f);gl.framebufferTexture2D(gl.FRAMEBUFFER,a,gl.TEXTURE_2D,x,0);return f};
  t.dT=tex(gl.TEXTURE_2D,gl.NEAREST,gl.NEAREST);gl.texImage2D(gl.TEXTURE_2D,0,gl.DEPTH_COMPONENT24,w,h,0,gl.DEPTH_COMPONENT,gl.UNSIGNED_INT,null);t.dF=fb(gl.DEPTH_ATTACHMENT,t.dT);
  t.cT=tex(gl.TEXTURE_2D,gl.LINEAR,gl.LINEAR);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,null);t.cF=fb(gl.COLOR_ATTACHMENT0,t.cT);
  t.aw=max(1,w>>1);t.ah=max(1,h>>1);for(const k of['a','b']){t[k+'T']=tex(gl.TEXTURE_2D,gl.LINEAR,gl.LINEAR);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,t.aw,t.ah,0,gl.RGBA,gl.UNSIGNED_BYTE,null);t[k+'F']=fb(gl.COLOR_ATTACHMENT0,t[k+'T'])}
  const s=min(ms,gl.getParameter(gl.MAX_SAMPLES));t.mF=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,t.mF);t.mC=gl.createRenderbuffer();gl.bindRenderbuffer(gl.RENDERBUFFER,t.mC);gl.renderbufferStorageMultisample(gl.RENDERBUFFER,s,gl.RGBA8,w,h);gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.RENDERBUFFER,t.mC);t.mD=gl.createRenderbuffer();gl.bindRenderbuffer(gl.RENDERBUFFER,t.mD);gl.renderbufferStorageMultisample(gl.RENDERBUFFER,s,gl.DEPTH_COMPONENT24,w,h);gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,t.mD);return t}
 /* ---- theme ---- */
 let TH=null;const hex=(v,d)=>{v=(v||'').trim();if(/^#[0-9a-f]{3}$/i.test(v))v='#'+v.slice(1).replace(/./g,'$&$&');if(!/^#[0-9a-f]{6}/i.test(v))v=d;return[1,3,5].map(i=>parseInt(v.substr(i,2),16)/255)};
 function theme(){const s=getComputedStyle(el),su=hex(s.getPropertyValue('--surface'),'#FFFFFF'),bg=hex(s.getPropertyValue('--bg'),'#F1F4F7'),ln=hex(s.getPropertyValue('--line'),'#D5DEE6'),dk=(su[0]+su[1]+su[2])/3<.4;
  TH={dk,b0:dk?su.map((v,i)=>v*1.5+.015):su,b1:dk?bg:bg.map((v,i)=>mix(v,ln[i],.55)),b2:dk?bg.map(v=>v*.8):ln.map((v,i)=>mix(v,bg[i],.3)),cap:dk?lin('#3F9BEE'):lin('#0A6CC2'),lc:dk?[.30,.58,.72]:[.50,.76,.86],ld:dk?[.10,.32,.46]:[.20,.52,.68],exp:dk?.92:1.02};dirty=true}
 /* ---- camera ---- */
 let snap=false;const eye=c=>{const a=c.az*D2R,e=c.el*D2R;return[c.t[0]+c.d*cos(e)*cos(a),c.t[1]+c.d*cos(e)*sin(a),c.t[2]+c.d*sin(e)]};
 function corners(){const b=Md.bounds,E=Md.explode,r=b.r,o=[];const ez=O.explode?max(E[3][2],E[2][2]):0,er=O.explode?Math.hypot(E[6][0],E[6][1])*.5:0;for(let i=0;i<16;i++){const a=i/16*TAU;o.push([(r+er)*cos(a),(r+er)*sin(a),b.z0],[(r+er*.5)*cos(a),(r+er*.5)*sin(a),G.Hs+(O.explode?0:G.shaft?.9:min(.9,b.z1-G.Hs))],[G.T*.3*cos(a),G.T*.3*sin(a),b.z1+ez])}return o}
 function fit(az,elv,pts,asp){/* distance and centre so that pts fill the free viewport */const a=az*D2R,e=elv*D2R,f=[-cos(e)*cos(a),-cos(e)*sin(a),-sin(e)],r=[-sin(a),cos(a),0],u=cross(r,f),ph=W<560&&!snap,ty=Math.tan(FOV/2),mx=O.labels&&!ph?.62:.94,my=snap?.95:ph?.76:ag?.88:.84,tx=ty*asp;let c=[0,0,0];for(const p of pts)c=add(c,mul(p,1/pts.length));let d=5;
  for(let it=0;it<12;it++){const lo=[9,9],hi=[-9,-9];d=0;for(const p of pts){const q=sub(p,c),z=dot(q,f);d=max(d,abs(dot(q,r))/(tx*(it<0?1:mxFit(mx,asp)))-z,abs(dot(q,u))/(ty*my)-z)}for(const p of pts){const q=sub(p,c),z=dot(q,f)+d,x=dot(q,r)/z,y=dot(q,u)/z;lo[0]=min(lo[0],x);hi[0]=max(hi[0],x);lo[1]=min(lo[1],y);hi[1]=max(hi[1],y)}c=add(c,add(mul(r,(lo[0]+hi[0])/2*d*.9),mul(u,(lo[1]+hi[1])/2*d*.9)))}return{d,t:c}}
 const mxFit=(m,asp)=>asp<.8?.95:m;
 function viewPose(v,asp){asp=asp||W/Hh||1.4;const q=O.cutaway==='quarter';if(v==='front'){return{az:-90,el:2,...fit(-90,2,corners(),asp)}}if(v==='top'){const r=Md.bounds.r,z=G.Hs+.4+(O.explode?Md.explode[1][2]:0),p=[];for(let i=0;i<16;i++)p.push([r*cos(i/16*TAU),r*sin(i/16*TAU),z]);return{az:-90,el:88.5,...fit(-90,88.5,p,asp)}}
  if(v==='impeller'&&ag){const I=G.impellers.find(i=>i.role!=='foam')||G.impellers[0];if(I){const tall=/anchor|ribbon|spiral/.test(I.key),h=tall?min(I.height,I.D*.85):I.D*.34,zc=(tall?I.z+h*.42:I.z)+(O.explode?Md.explode[4][2]:0),p=[];for(let i=0;i<12;i++)for(const s of[-1,1])p.push([I.D*.5*cos(i/12*TAU),I.D*.5*sin(i/12*TAU),zc+s*h/2]);const el=tall?14:27,f=fit(-68,el,p,asp);return{az:-68,el,d:f.d*.96,t:f.t}}}
  const az=q?-42:-66,e=17;return{az,el:e,...fit(az,e,corners(),asp)}}
 function goView(v,inst){O.view=v;if(!Md)return;const p=viewPose(v);let da=(p.az-cam.az)%360;if(da>180)da-=360;if(da<-180)da+=360;const to={az:cam.az+da,el:p.el,d:p.d,t:p.t};if(inst||mq.matches||!W){Object.assign(cam,to);anim=null}else anim={f:{...cam,t:cam.t.slice()},to,t:0,n:.75};dirty=true;sync()}
 /* ---- approximate flow field when no simulation field is supplied ---- */
 function builtin(){const nr=36,nz=72,R0=G.T/2,z0=-G.headDepth,z1=G.liquidZ,f={nr,nz,rMax:R0,zMin:z0,zMax:z1,ur:new Float32Array(nr*nz),ut:new Float32Array(nr*nz),uz:new Float32Array(nr*nz),Vmax:0},hz=Md.headZ,N=(R.Nrpm||60)/60,main=G.impellers.filter(i=>i.role!=='foam'),psi=new Float32Array((nr+1)*(nz+1));
  const tall=I=>/anchor|ribbon|spiral/.test(I.key),bot=r=>hz(min(r,R0)),ax={hydrofoil:.62,pbt:.55,curved2:.45},rad={rushton:.5,sawtooth:.22};
  const zs=main.map(I=>I.z).sort((a,b)=>a-b),lim=i=>[i?(zs[i-1]+zs[i])/2:null,i<zs.length-1?(zs[i]+zs[i+1])/2:z1];
  for(let j=0;j<=nz;j++)for(let i=0;i<=nr;i++){const r=i/nr*R0,z=z0+(z1-z0)*j/nz,s=r/R0;let p=0;for(const I of main){const vt=PI*I.D*N,k=zs.indexOf(I.z),[a,b]=lim(k),za=a==null?bot(r):a,h=I.D/2/R0,fr=Math.pow(s,2)*max(0,1-Math.pow(s,6))/(1+Math.pow(s/(h*.9),3)*.35);if(z<=za&&a==null)continue;
     if(tall(I)){const up=clamp((z-bot(r))/(z1-bot(r)),0,1),pump=I.key==='anchor'?.015:.1;p+=vt*pump*R0*fr*sin(PI*up)*1.6*(I.key==='anchor'?sin(TAU*up):1)}
     else if(rad[I.key]){const q=clamp((z-za)/(I.z-za),0,1),w=clamp((b-z)/(b-I.z),0,1);const g=z<I.z?-Math.sin(PI*Math.pow(q,1.6)):Math.sin(PI*Math.pow(w,1.6));p+=vt*rad[I.key]*.16*R0*fr*g}
     else{const len=b-za,u=clamp((z-za)/len,0,1),m=clamp((I.z-za)/len,.15,.85),g=sin(PI*(u<m?.5*u/m:.5+.5*(u-m)/(1-m)));p+=vt*(ax[I.key]||.4)*.2*R0*fr*g*(k&&zs.length>1?.9:1)}}
    psi[j*(nr+1)+i]=p}
  const dr=R0/nr,dz=(z1-z0)/nz,Ps=(i,j)=>psi[j*(nr+1)+i];for(let j=0;j<nz;j++)for(let i=0;i<nr;i++){const r=(i+.5)*dr,z=z0+(j+.5)*dz,k=j*nr+i;if(z<bot(r)){continue}f.ur[k]=(Ps(i,j+1)+Ps(i+1,j+1)-Ps(i,j)-Ps(i+1,j))/2/dz/r;f.uz[k]=-(Ps(i+1,j)+Ps(i+1,j+1)-Ps(i,j)-Ps(i,j+1))/2/dr/r;
    let t=0;for(const I of main){const vt=PI*I.D*N,rr=r/(I.D/2);if(tall(I))t=max(t,vt*.62*(rr<1?rr:max(0,(R0-r)/(R0-I.D/2)))*(z<I.z+I.height+.1?1:.5));else{const sw=(rr<1?rr:1/rr)*(G.baffles?.17:.5);t=max(t,vt*sw*exp(-(((z-I.z)/(I.D*.55))**2))+vt*.05*(G.baffles?1:3)*min(1,rr))}}f.ut[k]=t*min(1,(R0-r)/(R0*.06));f.Vmax=max(f.Vmax,Math.hypot(f.ur[k],f.ut[k],f.uz[k]))}
  return f}
 /* ---- particles ---- */
 let PT=null,sR=0,ag=true;const K=14;
 const F=()=>field||BF||(BF=builtin());
 const sam=(f,r,z,o)=>{const u=clamp(r/f.rMax*f.nr-.5,0,f.nr-1.001),v=clamp((z-f.zMin)/(f.zMax-f.zMin)*f.nz-.5,0,f.nz-1.001),i=u|0,j=v|0,a=u-i,b=v-j,k=j*f.nr+i,w0=(1-a)*(1-b),w1=a*(1-b),w2=(1-a)*b,w3=a*b,n=f.nr;o[0]=f.ur[k]*w0+f.ur[k+1]*w1+f.ur[k+n]*w2+f.ur[k+n+1]*w3;o[1]=f.ut[k]*w0+f.ut[k+1]*w1+f.ut[k+n]*w2+f.ut[k+n+1]*w3;o[2]=f.uz[k]*w0+f.uz[k+1]*w1+f.uz[k+n]*w2+f.uz[k+n+1]*w3;if(r<f.rMax/f.nr*.5)o[0]*=r/(f.rMax/f.nr*.5)};
 function spawn(i){const R0=G.T/2-.015;let r,z,g=0;do{r=R0*sqrt(Math.random());z=-G.headDepth+(G.liquidZ+G.headDepth)*Math.random()}while((z<Md.headZ(r)+.015||r<sR+.01)&&g++<30);const a=Math.random()*TAU;PT.p[i*3]=r*cos(a);PT.p[i*3+1]=r*sin(a);PT.p[i*3+2]=z;PT.life[i]=2+Math.random()*7}
 function initPart(){const n=opts.particles||(tier>=3?3600:tier===2?2200:1200);PT={n,p:new Float32Array(n*3),life:new Float32Array(n),tr:new Float32Array(n*(K+1)*4).fill(-1),acc:0};for(let i=0;i<n;i++)spawn(i);for(let k=0;k<K+2;k++)step(.04)}
 const o3=[0,0,0];
 function step(dt){const f=F(),{n,p,life,tr}=PT,R0=G.T/2-.008,w=(K+1)*4;tr.copyWithin(4,0,tr.length-4);const jit=(f.Vmax||.5)*.022*sqrt(dt);for(let i=0;i<n;i++){let x=p[i*3],y=p[i*3+1],z=p[i*3+2],r=Math.hypot(x,y)||1e-6;sam(f,r,z,o3);let c=x/r,s=y/r;const hx=x+(o3[0]*c-o3[1]*s)*dt*.5,hy=y+(o3[0]*s+o3[1]*c)*dt*.5,hz2=z+o3[2]*dt*.5;r=Math.hypot(hx,hy)||1e-6;sam(f,r,hz2,o3);c=hx/r;s=hy/r;const v=Math.hypot(o3[0],o3[1],o3[2]);
    x+=(o3[0]*c-o3[1]*s)*dt+(Math.random()-.5)*jit;y+=(o3[0]*s+o3[1]*c)*dt+(Math.random()-.5)*jit;z+=o3[2]*dt+(Math.random()-.5)*jit;r=Math.hypot(x,y);life[i]-=dt;const zb=Md.headZ(min(r,R0))+.012;let re=life[i]<0;if(r>R0){x*=R0/r;y*=R0/r}if(z>G.liquidZ-.01)z=G.liquidZ-.01;if(z<zb)z=zb;if(r<sR+.005&&r>1e-4){const q=(sR+.006)/r;x*=q;y*=q}
    p[i*3]=x;p[i*3+1]=y;p[i*3+2]=z;const k=i*w;if(re){spawn(i);for(let q=0;q<=K;q++)tr[k+q*4+3]=-1;tr[k]=p[i*3];tr[k+1]=p[i*3+1];tr[k+2]=p[i*3+2];tr[k+3]=v}else{tr[k]=x;tr[k+1]=y;tr[k+2]=z;tr[k+3]=v}}}
 /* ---- render ---- */
 const LD=norm([-.5,-.62,.95]);
 function cutU(u,c){const q=O.cutaway;gl.uniform1f(u.uCutN,q==='half'?1:q==='quarter'?2:0);if(u.uCa)gl.uniform2f(u.uCa,0,-1);if(u.uCb)gl.uniform2f(u.uCb,1,0);if(u.uR0)gl.uniform1f(u.uR0,G.T/2);if(u.uZt)gl.uniform1f(u.uZt,G.Hs);if(u.uNH){const h=Md.holes.slice(0,24),a=new Float32Array(96),b=new Float32Array(96);h.forEach((e,i)=>{a.set([e[0],e[1],e[2],e[6]],i*4);b.set([e[3],e[4],e[5],e[7]],i*4)});gl.uniform1i(u.uNH,h.length);gl.uniform4fv(u.uHa,a);gl.uniform4fv(u.uHb,b)}}
 function geoU(u,vp){gl.uniformMatrix4fv(u.uVP,false,vp);const e=ex*ex*(3-2*ex),g=new Float32Array(32);Md.explode.forEach((q,i)=>g.set([q[0]*e,q[1]*e,q[2]*e,0],i*4));gl.uniform4fv(u.uG,g);gl.uniform1f(u.uAng,ang)}
 const bt=(i,t,tg)=>{gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(tg||gl.TEXTURE_2D,t)};
 const quad=()=>{gl.bindVertexArray(P.e);gl.drawArrays(gl.TRIANGLES,0,3)};
 function shadowPass(sz){const b=Md.bounds,ez=ex*Md.explode[2][2]*1.2,zc=(b.z0+b.z1+ez)/2,hh=(b.z1+ez-b.z0)/2,rad=Math.hypot(b.r+.3,hh)+.2,c=[0,0,zc],V=look(add(c,mul(LD,rad*2)),c,[0,0,1]),sw=b.r+.5,sh=hh*sqrt(1-LD[2]**2)+b.r*LD[2]+.5,M=mmul(ortho(sw,sh,rad*.4,rad*6),V);P.lvp=M;
  if(P.shN!==sz){P.shN=sz;gl.bindTexture(gl.TEXTURE_2D,P.shT);gl.texImage2D(gl.TEXTURE_2D,0,gl.DEPTH_COMPONENT24,sz,sz,0,gl.DEPTH_COMPONENT,gl.UNSIGNED_INT,null);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_COMPARE_MODE,gl.COMPARE_REF_TO_TEXTURE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_COMPARE_FUNC,gl.LEQUAL);gl.bindFramebuffer(gl.FRAMEBUFFER,P.shF);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,P.shT,0)}
  bt(5,null);gl.bindFramebuffer(gl.FRAMEBUFFER,P.shF);gl.viewport(0,0,sz,sz);gl.enable(gl.DEPTH_TEST);gl.depthMask(true);gl.clear(gl.DEPTH_BUFFER_BIT);gl.enable(gl.POLYGON_OFFSET_FILL);gl.polygonOffset(1.6,3);gl.useProgram(P.dep.p);geoU(P.dep.u,M);cutU(P.dep.u);gl.bindVertexArray(P.vao);gl.drawElements(gl.TRIANGLES,Md.ni,gl.UNSIGNED_INT,0);gl.disable(gl.POLYGON_OFFSET_FILL);shDirty=false}
 function render(t,out,c,q,extra={}){/* t targets, q quality 0..3 */
  const w=t.w,h=t.h,asp=w/h,E=eye(c),rad=Math.hypot(Md.bounds.r,(Md.bounds.z1-Md.bounds.z0)/2+ex*2)+1,dc=Math.hypot(...sub(E,[0,0,(Md.bounds.z0+Md.bounds.z1)/2])),nr=max(.06,dc-rad*1.15),fr=dc+rad*2.4,V=look(E,c.t,c.el>89?[0,1,0]:[0,0,1]),Pr=persp(FOV,asp,nr,fr),VP_=mmul(Pr,V),ground=c.el>1;
  gl.disable(gl.BLEND);gl.disable(gl.CULL_FACE);if(shDirty)shadowPass(q>=2?2048:1024);
  /* depth prepass */
  const useD=q>0||O.liquid;gl.enable(gl.DEPTH_TEST);gl.depthMask(true);gl.depthFunc(gl.LEQUAL);
  if(useD){bt(3,null);bt(4,null);gl.bindFramebuffer(gl.FRAMEBUFFER,t.dF);gl.viewport(0,0,w,h);gl.clear(gl.DEPTH_BUFFER_BIT);gl.useProgram(P.dep.p);geoU(P.dep.u,VP_);cutU(P.dep.u);gl.bindVertexArray(P.vao);gl.drawElements(gl.TRIANGLES,Md.ni,gl.UNSIGNED_INT,0)}
  if(q>0){gl.disable(gl.DEPTH_TEST);const u=P.ao.u;gl.useProgram(P.ao.p);bt(3,null);bt(4,t.dT);gl.uniform1i(u.uD,4);gl.uniformMatrix4fv(u.uIP,false,inv(Pr));gl.uniformMatrix4fv(u.uPr,false,Pr);gl.uniform1f(u.uRad,min(G.T*.12,c.d*.05));gl.uniform2f(u.uRes,t.aw,t.ah);gl.uniform1i(u.uNS,q>=3?18:q===2?12:7);gl.bindFramebuffer(gl.FRAMEBUFFER,t.aF);gl.viewport(0,0,t.aw,t.ah);quad();
   gl.useProgram(P.bl.p);gl.uniform1i(P.bl.u.uA,3);for(const[s,d,x,y]of[[t.aT,t.bF,1,0],[t.bT,t.aF,0,1]]){bt(3,s);gl.uniform2f(P.bl.u.uDir,x/t.aw,y/t.ah);gl.bindFramebuffer(gl.FRAMEBUFFER,d);quad()}}
  /* main */
  gl.bindFramebuffer(gl.FRAMEBUFFER,t.mF);gl.viewport(0,0,w,h);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.disable(gl.DEPTH_TEST);
  if(!extra.transparent){gl.useProgram(P.bg.p);gl.uniform3fv(P.bg.u.uB0,TH.b0);gl.uniform3fv(P.bg.u.uB1,TH.b1);gl.uniform3fv(P.bg.u.uB2,TH.b2);gl.uniform1f(P.bg.u.uAl,1);gl.uniform1f(P.bg.u.uAsp,asp);quad()}
  bt(0,P.env,gl.TEXTURE_CUBE_MAP);bt(1,P.noise);bt(2,P.shT);bt(3,q>0?t.aT:P.noise);bt(4,useD?t.dT:P.noise);
  const px=1/w;gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
  if(ground){const u=P.gr.u;gl.useProgram(P.gr.p);gl.uniformMatrix4fv(u.uVP,false,VP_);gl.uniform1f(u.uZg,Md.ground);gl.uniform1f(u.uGr,G.T*2.1);gl.uniform1f(u.uDk,TH.dk?1:0);gl.uniform1f(u.uR0,G.T/2);const ft=Md.feet.filter(p=>!gone(p)).slice(0,8);gl.uniform1i(u.uNF,ft.length);if(ft.length)gl.uniform3fv(u.uFt,ft.flat());gl.uniform1i(u.uSh,2);gl.uniform1i(u.uAO,3);gl.uniform1f(u.uAOn,q>0?1:0);gl.uniform2f(u.uRes,w,h);gl.uniformMatrix4fv(u.uLVP,false,P.lvp);gl.uniform1f(u.uShT,1/P.shN);gl.bindVertexArray(P.e);gl.drawArrays(gl.TRIANGLE_STRIP,0,4)}
  gl.disable(gl.BLEND);gl.enable(gl.DEPTH_TEST);{const u=P.main.u;gl.useProgram(P.main.p);geoU(u,VP_);cutU(u);gl.uniform3fv(u.uE,E);gl.uniform1i(u.uEnv,0);gl.uniform1i(u.uNo,1);gl.uniform1i(u.uSh,2);gl.uniform1i(u.uAO,3);gl.uniform1f(u.uAOn,q>0?1:0);gl.uniform2f(u.uRes,w,h);gl.uniform1f(u.uHd,G.headDepth);gl.uniform1f(u.uExp,TH.exp);gl.uniform1f(u.uLiq,O.liquid?G.liquidZ:-99);gl.uniform1f(u.uHi,-1);gl.uniform1f(u.uGh,0);gl.uniform1f(u.uPx,2*c.d*Math.tan(FOV/2)/h);gl.uniform3fv(u.uCap,TH.cap);gl.uniform3fv(u.uL,LD);gl.uniformMatrix4fv(u.uLVP,false,P.lvp);gl.uniform1f(u.uShT,1/P.shN);gl.uniform3fv(u.uAmb,ENV.amb);
   const a=new Float32Array(76),b=new Float32Array(76);MATS.forEach((m,i)=>{a.set(m.slice(0,4),i*4);b.set([m[4],m[5],m[6],0],i*4)});gl.uniform4fv(u.uMa,a);gl.uniform4fv(u.uMb,b);gl.bindVertexArray(P.vao);gl.drawElements(gl.TRIANGLES,Md.ni,gl.UNSIGNED_INT,0)}
  gl.enable(gl.BLEND);gl.depthMask(false);if(O.clash&&Md.nGhost&&O.cutaway!=='none'){gl.uniform1f(P.main.u.uGh,1);gl.drawElements(gl.TRIANGLES,Md.nGhost,gl.UNSIGNED_INT,Md.ni*4)}const vx=O.liquid?vortex():0;
  if(O.liquid&&(O.cutaway!=='none'||G.roof==='open')){const above=E[2]>G.liquidZ;const sf=()=>{const u=P.srf.u;gl.useProgram(P.srf.p);gl.uniformMatrix4fv(u.uVP,false,VP_);cutU(u);gl.uniform1f(u.uLz,G.liquidZ);gl.uniform1f(u.uVx,vx);gl.uniform3fv(u.uE,E);gl.uniform3fv(u.uL,LD);gl.uniform1f(u.uTm,O.spin?simT%1000:2);gl.uniform1f(u.uRp,ag?clamp((R.tip||1.5)/2.5,.25,1.2):.12);gl.uniform1f(u.uExp,TH.exp);gl.uniform3fv(u.uLc,TH.lc);gl.uniform1i(u.uEnv,0);gl.uniform3fv(u.uAmb,ENV.amb);gl.bindVertexArray(P.sv);gl.drawElements(gl.TRIANGLES,P.sn,gl.UNSIGNED_SHORT,0)};
   if(O.cutaway==='none'){sf()}else{if(!above)sf();gl.disable(gl.DEPTH_TEST);const u=P.liq.u;gl.useProgram(P.liq.p);gl.uniform1i(u.uD,4);gl.uniformMatrix4fv(u.uIVP,false,inv(VP_));gl.uniform3fv(u.uE,E);cutU(u);gl.uniform1f(u.uHd,G.headDepth);gl.uniform1f(u.uLz,G.liquidZ+vx*.14);gl.uniform1f(u.uVx,vx);gl.uniform1f(u.uTm,min(.46,.052*c.d*.65));gl.uniform1i(u.uBt,G.bottom==='cone'?1:G.bottom==='dished'?2:0);gl.uniform3fv(u.uLc,TH.lc);gl.uniform3fv(u.uLd,TH.ld);quad();gl.enable(gl.DEPTH_TEST);if(above)sf()}}
  if(ag&&O.flow&&PT&&O.cutaway!=='none'){const u=P.par.u;gl.useProgram(P.par.p);gl.bindVertexArray(P.pv);gl.bindBuffer(gl.ARRAY_BUFFER,P.pb);gl.bufferData(gl.ARRAY_BUFFER,PT.tr,gl.DYNAMIC_DRAW);gl.uniformMatrix4fv(u.uVP,false,VP_);gl.uniform2f(u.uRes,w,h);cutU(u);gl.uniform1f(u.uVm,F().Vmax||1);gl.uniform1f(u.uW,max(1.4,h/620)*1.25);gl.uniform1i(u.uK,K+1);gl.uniform1f(u.uPa,TH.dk?.95:.9);gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,4,PT.n*(K+1)-1)}
  gl.depthMask(true);gl.disable(gl.BLEND);gl.disable(gl.DEPTH_TEST);
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER,t.mF);gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,t.cF);gl.blitFramebuffer(0,0,w,h,0,0,w,h,gl.COLOR_BUFFER_BIT,gl.NEAREST);gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER,[gl.COLOR_ATTACHMENT0,gl.DEPTH_ATTACHMENT]);
  gl.bindFramebuffer(gl.FRAMEBUFFER,out.f);gl.viewport(0,0,out.w,out.h);gl.useProgram(P.out.p);bt(3,t.cT);gl.uniform1i(P.out.u.uC,3);gl.uniform1i(P.out.u.uD,4);gl.uniform2f(P.out.u.uRes,w,h);gl.uniform1f(P.out.u.uNr,nr);gl.uniform1f(P.out.u.uFr,fr);gl.uniform1f(P.out.u.uEd,O.edges&&useD?max(1,h/900)*(q>=3?1:-1):0);gl.uniform1f(P.out.u.uDk,TH.dk?1:0);quad();P.vpm=VP_}
 const vortex=()=>!ag?0:G.T*(G.baffles?.008:/anchor|ribbon|spiral/.test((G.impellers[0]||{}).key)?.006:.03)*clamp((R.tip||1.5)/2,.3,2);
 /* ---- labels ---- */
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');ov.appendChild(svg);let LB=[];
 function buildLabels(){for(const l of LB){l.e.remove();l.p.remove();l.c.remove()}LB=Md.labels.map(l=>{const e=EL('div','v3d-l',ov);e.textContent=l.text;const p=document.createElementNS(svg.namespaceURI,'polyline'),c=document.createElementNS(svg.namespaceURI,'circle');c.setAttribute('r','2.6');svg.append(p,c);return{...l,e,p,c,w:0,h:0}});requestAnimationFrame(()=>{for(const l of LB){l.w=l.e.offsetWidth;l.h=l.e.offsetHeight}dirty=true})}
 const gone=p=>O.cutaway==='half'?p[1]<-.045:O.cutaway==='quarter'?p[1]<-.045&&p[0]>.045:false;
 function place(){/* choose anchors, stack left and right columns without overlap */
  ov.style.display=O.labels?'':'none';if(!O.labels||!P.vpm)return[];const ph=W<560,E=eye(cam),m=P.vpm,x3=ex*ex*(3-2*ex),mrg=ph?6:max(14,W/2-520),top=ph?(leg.hidden?(chip.hidden?62:96):chip.hidden?124:154):58,botm=ph?72:74,hL=(LB[0]&&LB[0].h||22)+5,cols=[[],[]],hidden=[];const cx0=W/2;
  const inV=/^(imp|foam|shaft|coup|baf|trip|spray)$/;let c=[];
  for(const l of LB){l.on=false;if(O.cutaway==='none'&&(inV.test(l.id)||l.hid)&&!(O.explode&&0)){continue}let b=null,bd=1e9;for(let p of l.pts){let q=p.rot?(()=>{const a=ang,x=p.p[0],y=p.p[1];const s=[[x*cos(a)-y*sin(a),x*sin(a)+y*cos(a),p.p[2]]];return s[0]})():p;if(p.rot)q=[p.p[0]*.0+0,-G.shaft.d*.6,p.p[2]];if(l.clip&&gone(q))continue;if(cam.el>62&&O.cutaway==='none'&&q[2]<G.Hs-.05)continue;{const rr=Math.hypot(q[0],q[1]);if(rr>G.T*.49&&q[2]<G.Hs&&q[0]*(E[0]-q[0])+q[1]*(E[1]-q[1])<-rr*.6*Math.hypot(E[0],E[1])*.5&&O.cutaway==='none')continue}const g=Md.explode[l.grp],w=[q[0]+g[0]*x3,q[1]+g[1]*x3,q[2]+g[2]*x3],W4=m[3]*w[0]+m[7]*w[1]+m[11]*w[2]+m[15];if(W4<.1)continue;const sx=((m[0]*w[0]+m[4]*w[1]+m[8]*w[2]+m[12])/W4*.5+.5)*W,sy=(.5-(m[1]*w[0]+m[5]*w[1]+m[9]*w[2]+m[13])/W4*.5)*Hh;if(sx<mrg||sx>W-mrg||sy<top-10||sy>Hh-botm+20)continue;const d=Math.hypot(...sub(w,E))-(abs(sx-cx0)*.002);if(d<bd){bd=d;b=[sx,sy]}}if(b){l.a=b;c.push(l)}}
  c.sort((a,b)=>b.prio-a.prio);const cap=max(2,Math.floor((Hh-top-botm)/hL)),mxn=ph?4:min(9,cap);const bal=[0,0];for(const l of c){let s=l.a[0]<cx0?0:1;if(abs(l.a[0]-cx0)<W*.09&&bal[s]>bal[1-s])s=1-s;if(cols[s].length>=mxn){if(cols[1-s].length<mxn&&abs(l.a[0]-cx0)<W*.2)s=1-s;else continue}cols[s].push(l);bal[s]++;l.on=true}
  cols.forEach((L,s)=>{L.sort((a,b)=>a.a[1]-b.a[1]);const n=L.length;if(!n)return;const y=L.map(l=>clamp(l.a[1]-hL/2-8,top,Hh-botm-hL));for(let k=0;k<30;k++){for(let i=1;i<n;i++){const o=y[i-1]+hL-y[i];if(o>0){y[i-1]-=o/2;y[i]+=o/2}}y[0]=max(y[0],top);for(let i=1;i<n;i++)y[i]=max(y[i],y[i-1]+hL*.999);if(y[n-1]>Hh-botm-hL){y[n-1]=Hh-botm-hL;for(let i=n-2;i>=0;i--)y[i]=min(y[i],y[i+1]-hL)}}
   L.forEach((l,i)=>{l.x=s?W-mrg-l.w:mrg;l.y=y[i];l.s=s})});return LB}
 let lbT=0;function drawLabels(){for(const l of place()){l.e.style.visibility=l.on&&l.w?'visible':'hidden';l.p.style.display=l.c.style.display=l.on&&l.w?'':'none';if(!l.on)continue;l.e.style.transform=`translate(${l.x.toFixed(1)}px,${l.y.toFixed(1)}px)`;const x0=l.s?l.x:l.x+l.w,y0=l.y+l.h/2,k=l.s?-10:10;l.p.setAttribute('points',`${x0.toFixed(1)},${y0.toFixed(1)} ${(x0+k).toFixed(1)},${y0.toFixed(1)} ${l.a[0].toFixed(1)},${l.a[1].toFixed(1)}`);l.c.setAttribute('cx',l.a[0].toFixed(1));l.c.setAttribute('cy',l.a[1].toFixed(1))}}
 /* ---- loop: continuous only while something moves; a full quality frame follows when it stops ---- */
 const SC=[.6,.8,1,1];
 function size(){const r=el.getBoundingClientRect();const w=Math.round(r.width),h=Math.round(r.height);if(w===W&&h===Hh)return;const first=!W;W=w;Hh=h;if(Md&&W&&Hh&&!userCam)goView(O.view,true);dirty=true;kick()}
 let userCam=false,slowGfx=false;
 const moving=()=>!!Md&&((O.spin&&(R.Nrpm||0)>0&&(O.cutaway!=='none'||O.explode))||(ag&&O.flow&&!mq.matches&&O.cutaway!=='none')||anim||O.autorotate||abs(ex-(O.explode?1:0))>.001);
 function draw(q){if(!gl||lost||!Md||W<2||Hh<2)return;dpr=min(root.devicePixelRatio||1,2);const s=q>=3||!0?SC[q]:1,cw=Math.round(W*dpr),ch=Math.round(Hh*dpr);if(cv.width!==cw||cv.height!==ch){cv.width=cw;cv.height=ch}
  const kq=q<=1?min(dpr,1.25):q===2?min(dpr,1.6):dpr,w=max(2,Math.round(W*kq*s)),h=max(2,Math.round(Hh*kq*s)),ms=q>=2?4:q===1?2:0;let t=P.tg&&P.tg[q>=2?'hi':'lo'];P.tg=P.tg||{};const key=q>=2?'hi':'lo';if(!t||t.w!==w||t.h!==h||t.ms!==ms){freeT(t);t=P.tg[key]=targets(w,h,ms)}
  render(t,{f:null,w:cw,h:ch},cam,q);drawLabels();dirty=false}
 function loop(now){raf=0;if(dead||!active||!vis||lost)return;const dt=min(.1,(now-(tPrev||now))/1000);const mv=moving();
  if(mv||dirty){if(tPrev&&mv){const d=now-tPrev;fpsAvg=fpsAvg?mix(fpsAvg,d,.15):d;if(++frames>6&&opts.quality==null){if(fpsAvg>42&&tier>0){tier--;frames=0;fpsAvg=0;if(O.flow&&PT&&tier<2)initPart()}else if(fpsAvg>160&&tier===0&&O.spin&&frames>8){O.spin=false;slowGfx=true;sync()}}}
   if(anim){anim.t=min(1,anim.t+max(dt,.001)/anim.n);const k=anim.t<.5?4*anim.t**3:1-(-2*anim.t+2)**3/2,a=anim.f,b=anim.to;cam.az=mix(a.az,b.az,k);cam.el=mix(a.el,b.el,k);cam.d=mix(a.d,b.d,k);cam.t=a.t.map((v,i)=>mix(v,b.t[i],k));if(anim.t>=1)anim=null}
   if(O.autorotate&&!drag)cam.az+=dt*9;const te=O.explode?1:0;if(abs(ex-te)>.001){ex=mq.matches?te:clamp(ex+(te-ex>0?1:-1)*dt/.9,0,1);shDirty=true}
   if(O.spin&&R&&(O.cutaway!=='none'||O.explode)){const s=slowF();ang=(ang+(R.Nrpm||0)/60*TAU*dt/s)%TAU;simT+=dt/s;shDirty=true}
   if(ag&&O.flow&&O.cutaway!=='none'){if(!PT)initPart();if(!mq.matches){PT.acc+=dt/slowF();let g=0;while(PT.acc>=.033&&g++<4){step(.033);PT.acc-=.033}PT.acc=min(PT.acc,.033)}}
   const q=mv||drag?tier:3;draw(q);if(!mv&&!drag&&q<3)dirty=true}
  tPrev=mv?now:0;if(moving()||dirty||drag)kick()}
 function kick(){if(!raf&&!dead&&active&&vis&&!lost)raf=requestAnimationFrame(loop)}
 const inval=()=>{dirty=true;kick()};
 /* keep blade motion readable: slow the display when a blade would pass more than 5 times a second */
 const slowF=()=>{const I=G&&G.impellers.find(i=>i.role!=='foam');if(!I||!R)return 1;const f=(R.Nrpm||0)/60*min(I.blades||2,6);return f>5?Math.ceil(f/5):1};
 /* ---- interaction ---- */
 let drag=null;const ptr=new Map();
 cv.addEventListener('pointerdown',e=>{cv.setPointerCapture(e.pointerId);ptr.set(e.pointerId,[e.clientX,e.clientY]);drag={b:e.button,sh:e.shiftKey||e.button===1||e.button===2};anim=null;cv.focus({preventScroll:true});kick()});
 const pan=(dx,dy)=>{const k=2*cam.d*Math.tan(FOV/2)/Hh,a=cam.az*D2R,e=cam.el*D2R,r=[-sin(a),cos(a),0],u=[-sin(e)*cos(a),-sin(e)*sin(a),cos(e)];const t=add(cam.t,add(mul(r,-dx*k),mul(u,dy*k))),b=Md.bounds,L=G.T*1.2;cam.t=[clamp(t[0],-L,L),clamp(t[1],-L,L),clamp(t[2],b.z0-.5,b.z1+G.Hs)]};
 const zoom=f=>{if(!Md)return;anim=null;userCam=true;cam.d=clamp(cam.d*f,G.T*.35,G.Hs*8+8);inval()};
 cv.addEventListener('pointermove',e=>{const p=ptr.get(e.pointerId);if(!p||!Md)return;const dx=e.clientX-p[0],dy=e.clientY-p[1];userCam=true;if(ptr.size===2){const o=[...ptr.entries()].find(q=>q[0]!==e.pointerId)[1],d0=Math.hypot(p[0]-o[0],p[1]-o[1]),d1=Math.hypot(e.clientX-o[0],e.clientY-o[1]);if(d0>4&&d1>4)cam.d=clamp(cam.d*d0/d1,G.T*.35,G.Hs*8+8);pan(dx/2,dy/2)}else if(drag&&drag.sh)pan(dx,dy);else{cam.az-=dx*.32;cam.el=clamp(cam.el+dy*.28,-28,89)}p[0]=e.clientX;p[1]=e.clientY;O.view=null;sync();inval()});
 const up=e=>{ptr.delete(e.pointerId);if(!ptr.size){drag=null;inval()}};cv.addEventListener('pointerup',up);cv.addEventListener('pointercancel',up);cv.addEventListener('contextmenu',e=>e.preventDefault());
 cv.addEventListener('wheel',e=>{e.preventDefault();zoom(exp(clamp(e.deltaY*(e.deltaMode?18:1),-160,160)*.0014))},{passive:false});
 const reset=()=>{userCam=false;goView('iso');kick()};cv.addEventListener('dblclick',reset);
 cv.addEventListener('keydown',e=>{if(!Md)return;const s=e.shiftKey,k=e.key,m={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,1],ArrowDown:[0,-1]}[k];if(m){anim=null;userCam=true;if(s)pan(-m[0]*24,m[1]*24);else{cam.az+=m[0]*6;cam.el=clamp(cam.el+m[1]*5,-28,89)}O.view=null;sync();inval()}else if(k==='+'||k==='=')zoom(.88);else if(k==='-'||k==='_')zoom(1.14);else if(k==='0'||k==='Home')reset();else return;e.preventDefault()});
 /* ---- controls ---- */
 let btn={},vb=null,tb=null;const SEC=['none','half','quarter'],SL={none:'Section off',half:'Half section',quarter:'Quarter section'};
 if(opts.controls!==false){vb=EL('div','v3d-bar v3d-views',el);vb.setAttribute('role','group');vb.setAttribute('aria-label',t_('Views'));for(const[k,t]of[['iso','Iso'],['front','Front'],['top','Top'],['impeller','Impeller']]){const b=EL('button','',vb);b.type='button';b.textContent=t_(t);b.onclick=()=>{userCam=false;goView(k);kick()};btn['v_'+k]=b}
  tb=EL('div','v3d-bar v3d-tog',el);tb.setAttribute('role','toolbar');tb.setAttribute('aria-label',t_('3D display options'));for(const[k,t]of[['cutaway','Section','cut'],['liquid','Liquid','liquid'],['flow','Flow','flow'],['labels','Labels','labels'],['explode','Explode','explode'],['spin','Rotate','spin'],['shot','Save','shot']].map(q=>q)){const b=EL('button','',tb);b.type='button';b.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true">'+(IC[k==='cutaway'?'cut':k])+'</svg><span>'+esc(t_(t))+'</span>';btn[k]=b;b.onclick=()=>{if(k==='shot'){snapshot().then(u=>{const a=document.createElement('a');a.href=u;a.download='tank-3d.png';a.click()});return}setOptions(k==='cutaway'?{cutaway:SEC[(SEC.indexOf(O.cutaway)+1)%3]}:{[k]:!O[k]})}}btn.shot.title=t_('Save a PNG picture');btn.spin.title=t_('Rotate the impellers')}
 const chip=EL('div','v3d-chip',info),leg=EL('div','v3d-chip v3d-leg',info);chip.hidden=leg.hidden=true;leg.innerHTML='<b></b><i style="background:linear-gradient(90deg,#4086cc,#24c6ef 25%,#7be9dc 50%,#fbf3a2 75%,#ffcf65)"></i><span><u style="text-decoration:none">0</u><u style="text-decoration:none"></u></span>';
 leg.querySelector('i').style.background='linear-gradient(90deg,#0d3d9e,#058fdb 25%,#33d1b8 50%,#f5e65c 75%,#ff9e1f)';
 function sync(){for(const k of['iso','front','top','impeller'])if(btn['v_'+k])btn['v_'+k].setAttribute('aria-pressed',O.view===k);for(const k of['liquid','flow','labels','explode','spin'])if(btn[k])btn[k].setAttribute('aria-pressed',!!O[k]);if(btn.cutaway){btn.cutaway.setAttribute('aria-pressed',O.cutaway!=='none');btn.cutaway.lastChild.textContent=t_({none:'Section',half:'Half cut',quarter:'Quarter'}[O.cutaway]);btn.cutaway.title=t_(SL[O.cutaway])+'. '+t_('Press to change.')}
  if(!Md)return;for(const k of['v_impeller','flow','spin'])if(btn[k])btn[k].hidden=!ag;const s=slowF(),on=ag&&O.spin&&O.cutaway!=='none';chip.hidden=slowGfx&&ag?false:!on||!(R.Nrpm>0);chip.textContent=slowGfx?t_('Rotation paused: slow graphics'):Math.round(R.Nrpm||0)+' '+t_('rpm')+(s>1?', '+t_('shown at')+' 1/'+s+' '+t_('speed'):'');const f=ag&&O.flow&&O.cutaway!=='none';leg.hidden=!f;if(f){leg.firstChild.textContent=t_(field?'Simulated velocity':'Indicative flow pattern');leg.querySelectorAll('u')[1].textContent=(F().Vmax||0).toFixed(2)+' m/s'}}
 /* ---- API ---- */
 function setDesign(r){if(!r||!r.geom)return;R=r;const first=!Md,old=G;G=r.geom;ag=!!G.shaft;sR=ag?G.shaft.d/2:0;if(!ag&&O.view==='impeller')O.view='iso';Md=APP.geom3d.build(G,t_);Md.headZ=APP.geom3d.headFns(G).z;if(Md.issues.length)console.warn('view3d: '+Md.issues.join('; '));field=field&&old&&old.T===G.T&&old.Hs===G.Hs&&old.liquidZ===G.liquidZ?field:null;BF=null;PT=null;buildLabels();if(gl&&!lost)upload();shDirty=true;if(first||!userCam||!old||abs(old.T/G.T-1)>.1||abs(old.Hs/G.Hs-1)>.1){userCam=false;goView(O.view||'iso',first)}sync();inval()}
 function setField(f){field=f&&f.nr&&f.ur?f:null;if(field&&!field.Vmax){let v=0;for(let i=0;i<f.ur.length;i++)v=max(v,Math.hypot(f.ur[i],f.ut[i],f.uz[i]));field={...f,Vmax:v}}sync();inval()}
 function setOptions(o={}){const p={...O};for(const k of Object.keys(o))if(o[k]!==undefined)O[k]=o[k];if(O.cutaway===true)O.cutaway='half';if(!O.cutaway)O.cutaway='none';if(o.spin!==undefined)slowGfx=false;if(o.flow&&!p.flow&&O.cutaway==='none')O.cutaway='half';if(p.cutaway!==O.cutaway)shDirty=true;if(O.flow&&!p.flow)PT=null;
  if(o.view||(p.explode!==O.explode&&!userCam)||(p.labels!==O.labels&&!userCam)){if(o.view)userCam=false;goView(O.view||'iso')}else if(p.cutaway!==O.cutaway&&!userCam&&O.view==='iso')goView('iso');sync();inval()}
 function snapshot(o={}){return new Promise((res,rej)=>{if(!gl||lost||!Md){rej(new Error('3D view is not available'));return}
  let w=o.width||Math.round(max(1600,min(2400,W*2))),h=o.height||Math.round(w*(Hh||3)/(W||4));const mxs=min(4096,gl.getParameter(gl.MAX_RENDERBUFFER_SIZE)),k=min(1,mxs/max(w,h));w=Math.round(w*k);h=Math.round(h*k);const sO={...O},sx=ex;let t=null,ft=null,ff=null;
  try{Object.assign(O,{cutaway:o.cutaway===true?'half':o.cutaway===false?'none':o.cutaway||O.cutaway});for(const q of['liquid','flow','edges'])if(o[q]!==undefined)O[q]=o[q];if(o.explode!==undefined){O.explode=!!o.explode;ex=O.explode?1:0}if(ag&&O.flow&&O.cutaway!=='none'&&!PT)initPart();O.labels=false;shDirty=true;snap=true;const c=o.view||!(W&&Hh)?viewPose(o.view||'iso',w/h):{...cam};
   t=targets(w,h,4);ft=tex(gl.TEXTURE_2D,gl.LINEAR,gl.LINEAR);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,null);ff=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,ff);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,ft,0);const vpm=P.vpm;render(t,{f:ff,w,h},c,3,{transparent:!!o.transparent});P.vpm=vpm;
   const px=new Uint8Array(w*h*4);gl.bindFramebuffer(gl.FRAMEBUFFER,ff);gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,px);const c2=document.createElement('canvas');c2.width=w;c2.height=h;const x=c2.getContext('2d'),im=x.createImageData(w,h);for(let y=0;y<h;y++)im.data.set(px.subarray((h-1-y)*w*4,(h-y)*w*4),y*w*4);if(o.transparent){const d=im.data;for(let i=0;i<d.length;i+=4){const a=d[i+3];if(a&&a<255){d[i]=min(255,d[i]*255/a);d[i+1]=min(255,d[i+1]*255/a);d[i+2]=min(255,d[i+2]*255/a)}}}else for(let i=3;i<im.data.length;i+=4)im.data[i]=255;x.putImageData(im,0,0);res(c2.toDataURL('image/png'))}
  catch(e){rej(e)}finally{snap=false;Object.assign(O,sO);ex=sx;freeT(t);gl.deleteTexture(ft);gl.deleteFramebuffer(ff);shDirty=true;gl.bindFramebuffer(gl.FRAMEBUFFER,null);inval()}})}
 function setActive(b){active=!!b;tPrev=0;if(active){size();theme();inval()}else if(raf){cancelAnimationFrame(raf);raf=0}}
 const ro=new ResizeObserver(size);ro.observe(el);const io=root.IntersectionObserver?new IntersectionObserver(e=>{vis=e[e.length-1].isIntersecting;tPrev=0;if(vis)inval()}):null;io&&io.observe(el);
 const mo=new MutationObserver(()=>{theme();kick()});mo.observe(document.documentElement,{attributes:true,attributeFilter:['data-theme','class','style']});if(document.body)mo.observe(document.body,{attributes:true,attributeFilter:['data-theme','class']});
 const onVis=()=>{tPrev=0;if(!document.hidden)inval()};document.addEventListener('visibilitychange',onVis);
 cv.addEventListener('webglcontextlost',e=>{e.preventDefault();lost=true;msg(t_('The 3D view was paused by the browser. It will restart by itself.'))});
 cv.addEventListener('webglcontextrestored',()=>{lost=false;msg('');try{initGL();shDirty=true;inval()}catch(e){fail(e)}});
 function fail(e){gl=null;if(e)console.error(e);cv.style.display='none';ov.style.display='none';info.hidden=true;if(vb)vb.hidden=tb.hidden=true;msg(t_('The 3D view needs WebGL 2, which this browser or graphics driver does not provide. The 2D drawings and all results still work.'))}
 function destroy(){dead=true;if(raf)cancelAnimationFrame(raf);ro.disconnect();io&&io.disconnect();mo.disconnect();document.removeEventListener('visibilitychange',onVis);if(gl){const x=gl.getExtension('WEBGL_lose_context');x&&x.loseContext()}el.remove()}
 if(O.cutaway===true)O.cutaway='half';if(!O.cutaway)O.cutaway='none';
 theme();try{if(!initGL())fail()}catch(e){fail(e)}size();sync();
 return{setDesign,setField,setOptions,snapshot,setActive,destroy,resetView:reset,getOptions:()=>({...O}),stats:()=>({tier,frameMs:fpsAvg,triangles:Md?Md.ni/3:0,issues:Md?Md.issues:[]}),renderNow(q){draw(q==null?3:q);gl&&gl.finish()},_dbg:{cam,inval,setAng:a=>{ang=a;shDirty=true}}}}
APP.view3d={create};
})(window);
