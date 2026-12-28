/* geom3d.js - procedural mesh kit and parametric tank model (storage tank, mixer, reactor). Reads only R.geom (metres, z up). */
(function(root){
'use strict';
const APP=root.APP=root.APP||{};
const PI=Math.PI,TAU=PI*2,D2R=PI/180,cos=Math.cos,sin=Math.sin,sqrt=Math.sqrt,abs=Math.abs,min=Math.min,max=Math.max,hyp=Math.hypot;
const clamp=(x,a,b)=>x<a?a:x>b?b:x,mix=(a,b,t)=>a+(b-a)*t,sstep=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t)};
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],add=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]],mul=(a,s)=>[a[0]*s,a[1]*s,a[2]*s];
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const norm=a=>{const l=hyp(a[0],a[1],a[2])||1;return[a[0]/l,a[1]/l,a[2]/l]};
/* material slots, groups and flags shared with view3d */
const MAT={shell:0,polish:1,paint:2,beam:3,yellow:4,black:5,zinc:6,weld:7,cast:8,spray:9,leg:10,glass:11,inner:12,plate:13,cowl:14,seal:15,wool:16,clad:17,concrete:18};
const GRP={shell:0,roof:1,drive:2,motor:3,rotor:4,baffle:5,door:6,foot:7};
const CUT=1,HOLE=2,OUTSIDE=4;

/* ---------- mesh builder ---------- */
class Mesh{
 constructor(){this.nv=0;this.ni=0;this.V=new Float32Array(11*32768);this.A=new Uint8Array(4*32768);this.I=new Uint32Array(131072);this.M=[1,0,0,0,1,0,0,0,1,0,0,0];this.mat=0;this.grp=0;this.flag=CUT}
 set(mat,grp,flag){if(mat!=null)this.mat=mat;if(grp!=null)this.grp=grp;if(flag!=null)this.flag=flag;return this}
 /* M is column major 3x3 followed by translation */
 at(x,y,z,fn,X,Y,Z){const o=this.M,c=(a)=>[o[0]*a[0]+o[3]*a[1]+o[6]*a[2],o[1]*a[0]+o[4]*a[1]+o[7]*a[2],o[2]*a[0]+o[5]*a[1]+o[8]*a[2]];
  X=X||[1,0,0];Y=Y||[0,1,0];Z=Z||[0,0,1];const p=c([x,y,z]);this.M=[...c(X),...c(Y),...c(Z),p[0]+o[9],p[1]+o[10],p[2]+o[11]];const s=[this.mat,this.grp,this.flag];fn(this);this.M=o;[this.mat,this.grp,this.flag]=s;return this}
 rot(a,fn,x,y,z){const c=cos(a),s=sin(a);return this.at(x||0,y||0,z||0,fn,[c,s,0],[-s,c,0],[0,0,1])}
 /* local z axis pointed along d */
 along(p,d,fn,ref){const Z=norm(d);let X=ref||(abs(Z[2])<.9?[0,0,1]:[1,0,0]);X=norm(sub(X,mul(Z,dot(X,Z))));return this.at(p[0],p[1],p[2],fn,X,cross(Z,X),Z)}
 v(p,n,t,u,w){if((this.nv+1)*11>this.V.length){let a=new Float32Array(this.V.length*2);a.set(this.V);this.V=a;a=new Uint8Array(this.A.length*2);a.set(this.A);this.A=a}
  const m=this.M,V=this.V;let k=this.nv*11;for(let i=0;i<3;i++){V[k+i]=m[i]*p[0]+m[3+i]*p[1]+m[6+i]*p[2]+m[9+i];V[k+3+i]=m[i]*n[0]+m[3+i]*n[1]+m[6+i]*n[2];V[k+6+i]=m[i]*t[0]+m[3+i]*t[1]+m[6+i]*t[2]}
  V[k+9]=u;V[k+10]=w;k=this.nv*4;this.A[k]=this.mat;this.A[k+1]=this.grp;this.A[k+2]=this.flag;return this.nv++}
 /* winding always follows the supplied outward normals */
 tri(a,b,c){const V=this.V,A=a*11,B=b*11,C=c*11,x1=V[B]-V[A],y1=V[B+1]-V[A+1],z1=V[B+2]-V[A+2],x2=V[C]-V[A],y2=V[C+1]-V[A+1],z2=V[C+2]-V[A+2];
  const nx=y1*z2-z1*y2,ny=z1*x2-x1*z2,nz=x1*y2-y1*x2;if(nx*nx+ny*ny+nz*nz<1e-20)return;
  const s=nx*(V[A+3]+V[B+3]+V[C+3])+ny*(V[A+4]+V[B+4]+V[C+4])+nz*(V[A+5]+V[B+5]+V[C+5]);
  if(this.ni+3>this.I.length){const q=new Uint32Array(this.I.length*2);q.set(this.I);this.I=q}
  this.I[this.ni++]=a;this.I[this.ni++]=s<0?c:b;this.I[this.ni++]=s<0?b:c}
 quad(a,b,c,d){this.tri(a,b,c);this.tri(a,c,d)}
}
const P=Mesh.prototype;
const segs=r=>clamp(Math.round(26*sqrt(r/.05)),14,176);
const area2=p=>{let s=0;for(let i=0,n=p.length;i<n;i++){const a=p[i],b=p[(i+1)%n];s+=a[0]*b[1]-b[0]*a[1]}return s};
/* fillet every corner of a closed 2D polygon */
function fillet(p,r,k=2,skip){const o=[],n=p.length;for(let i=0;i<n;i++){const a=p[(i+n-1)%n],b=p[i],c=p[(i+1)%n];if(b[0]<1e-6||(skip&&skip(b,i))){o.push(b);continue}
  const l1=hyp(a[0]-b[0],a[1]-b[1]),l2=hyp(c[0]-b[0],c[1]-b[1]),q=min(r,l1*.45,l2*.45),u=[(a[0]-b[0])/l1,(a[1]-b[1])/l1],w=[(c[0]-b[0])/l2,(c[1]-b[1])/l2];
  if(u[0]*w[0]+u[1]*w[1]<-.94){o.push(b);continue}
  for(let j=0;j<=k;j++){const t=j/k,A=(1-t)*(1-t),C=t*t;o.push([b[0]+q*(A*u[0]+C*w[0]),b[1]+q*(A*u[1]+C*w[1])])}}return o}
/* per-corner normals of a closed polygon: length-weighted smoothing below the crease angle */
function edgeNormals(p,crease=.72){const n=p.length,ccw=area2(p)>0?1:-1,N=[],L=[];for(let i=0;i<n;i++){const a=p[i],b=p[(i+1)%n],dx=b[0]-a[0],dy=b[1]-a[1],l=hyp(dx,dy)||1e-9;N.push([ccw*dy/l,-ccw*dx/l]);L.push(l)}
 const w=(i,j)=>{const a=N[i],b=N[j];if(a[0]*b[0]+a[1]*b[1]<crease)return a;const x=a[0]*L[i]+b[0]*L[j],y=a[1]*L[i]+b[1]*L[j],l=hyp(x,y)||1;return[x/l,y/l]};
 return N.map((q,i)=>[w(i,(i+n-1)%n),w(i,(i+1)%n)])}
/* ear clipping */
function triangulate(p){const n=p.length,id=[];const s=area2(p)>0;for(let i=0;i<n;i++)id.push(s?i:n-1-i);const out=[];let g=0;
 const cr=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
 while(id.length>3&&g++<4000){let ok=false;for(let i=0;i<id.length;i++){const a=id[(i+id.length-1)%id.length],b=id[i],c=id[(i+1)%id.length];if(cr(p[a],p[b],p[c])<=1e-13)continue;
   let bad=false;for(const k of id){if(k===a||k===b||k===c)continue;if(cr(p[a],p[b],p[k])>=0&&cr(p[b],p[c],p[k])>=0&&cr(p[c],p[a],p[k])>=0){bad=true;break}}
   if(!bad){out.push([a,b,c]);id.splice(i,1);ok=true;break}}if(!ok){id.splice(0,1)}}
 if(id.length===3)out.push(id.slice());return out}
/* solid of revolution of a closed [r,z] loop about local z */
P.rev=function(prof,o={}){const p=prof,n=p.length,N=edgeNormals(p,o.crease),rm=max(...p.map(q=>q[0])),S=o.seg||segs(rm),a0=o.a0||0,a1=o.a1==null?a0+TAU:o.a1,full=a1-a0>TAU-1e-6,sg=full?S:max(2,Math.ceil(S*(a1-a0)/TAU));let v=0;
 for(let i=0;i<n;i++){const a=p[i],b=p[(i+1)%n],l=hyp(b[0]-a[0],b[1]-a[1]);if(l<1e-7||(a[0]<1e-7&&b[0]<1e-7)){v+=l;continue}
  let pa=-1,pb=-1;for(let k=0;k<=sg;k++){const t=a0+(a1-a0)*k/sg,c=cos(t),s=sin(t),T=o.planar?[1,0,0]:[-s,c,0],[n0,n1]=N[i],ur=t*(o.planar?0:rm);
   const A=this.v([a[0]*c,a[0]*s,a[1]],[n0[0]*c,n0[0]*s,n0[1]],T,o.planar?a[0]*c:ur,o.planar?a[0]*s:v),B=this.v([b[0]*c,b[0]*s,b[1]],[n1[0]*c,n1[0]*s,n1[1]],T,o.planar?b[0]*c:ur,o.planar?b[0]*s:v+l);
   if(k){this.quad(pa,A,B,pb)}pa=A;pb=B}v+=l}
 if(!full){const tr=triangulate(p);for(const[t,sg2]of[[a0,-1],[a1,1]]){const c=cos(t),s=sin(t),nn=[-s*sg2,c*sg2,0],q=p.map(e=>this.v([e[0]*c,e[0]*s,e[1]],nn,[0,0,1],e[1],e[0]));for(const e of tr)this.tri(q[e[0]],q[e[1]],q[e[2]])}}
 return this};
P.cyl=function(r,z0,z1,b=0,o){let p=[[0,z0],[r,z0],[r,z1],[0,z1]];if(b)p=fillet(p,b,2);return this.rev(p,o)};
P.ring=function(ri,ro,z0,z1,b=0,o){let p=[[ri,z0],[ro,z0],[ro,z1],[ri,z1]];if(b)p=fillet(p,b,2);return this.rev(p,o)};
P.torus=function(R,r,z=0,o={}){const p=[];const k=o.k||12;for(let i=0;i<k;i++){const a=i/k*TAU;p.push([R+r*cos(a),z+r*sin(a)*(o.sq||1)])}return this.rev(p,o)};
P.sphere=function(r,z=0,k=12){const p=[];for(let i=0;i<=k;i++){const a=-PI/2+PI*i/k;p.push([max(0,r*cos(a)),z+r*sin(a)])}return this.rev(p,{seg:max(18,segs(r))})};
/* prism along local z, bevelled top and bottom */
P.ext=function(poly,h,b=0,z0=0){if(area2(poly)<0)poly=poly.slice().reverse();const n=poly.length,N=edgeNormals(poly);
 const ins=d=>poly.map((q,i)=>{const e0=poly[(i+n-1)%n],e2=poly[(i+1)%n],l0=hyp(q[0]-e0[0],q[1]-e0[1])||1,l1=hyp(e2[0]-q[0],e2[1]-q[1])||1,a=[-(q[1]-e0[1])/l0,(q[0]-e0[0])/l0],c=[-(e2[1]-q[1])/l1,(e2[0]-q[0])/l1],k=max(.35,1+a[0]*c[0]+a[1]*c[1]);return[q[0]+d*(a[0]+c[0])/k,q[1]+d*(a[1]+c[1])/k]});
 const rings=b?[[ins(b),z0],[poly,z0+b],[poly,z0+h-b],[ins(b),z0+h]]:[[poly,z0],[poly,z0+h]],tr=triangulate(rings[0][0]);let u=0;
 for(let i=0;i<n;i++){const j=(i+1)%n,l=hyp(poly[j][0]-poly[i][0],poly[j][1]-poly[i][1]),T=[(poly[j][0]-poly[i][0])/l,(poly[j][1]-poly[i][1])/l,0];
  for(let k=0;k<rings.length-1;k++){const[A,za]=rings[k],[B,zb]=rings[k+1],s=b?(k===0?-.7071:k===2?.7071:0):0,c=s?.7071:1,n0=[N[i][0][0]*c,N[i][0][1]*c,s],n1=[N[i][1][0]*c,N[i][1][1]*c,s];
   this.quad(this.v([...A[i],za],n0,T,u,za),this.v([...A[j],za],n1,T,u+l,za),this.v([...B[j],zb],n1,T,u+l,zb),this.v([...B[i],zb],n0,T,u,zb))}u+=l}
 for(const[R,z,s]of[[rings[0][0],z0,-1],[rings[rings.length-1][0],z0+h,1]]){const q=R.map(e=>this.v([e[0],e[1],z],[0,0,s],[1,0,0],e[0],e[1]));for(const t of tr)this.tri(q[t[0]],q[t[1]],q[t[2]])}return this};
const rect=(w,d,c=0)=>c?[[-w/2+c,-d/2],[w/2-c,-d/2],[w/2,-d/2+c],[w/2,d/2-c],[w/2-c,d/2],[-w/2+c,d/2],[-w/2,d/2-c],[-w/2,-d/2+c]]:[[-w/2,-d/2],[w/2,-d/2],[w/2,d/2],[-w/2,d/2]];
const rrect=(w,d,r,k=4)=>fillet(rect(w,d),r,k);
P.box=function(x,y,z,w,d,h,b=.002){return this.at(x,y,z-h/2,m=>m.ext(rect(w,d,b),h,b))};
P.hex=function(s,h,z=0){const p=[];for(let i=0;i<6;i++)p.push([s/sqrt(3)*cos(i*PI/3),s/sqrt(3)*sin(i*PI/3)]);return this.ext(p,h,h*.16,z)};
/* bolt head, washer and optional nut below at distance g */
P.bolt=function(x,y,z,d,g){return this.at(x,y,z,m=>{m.cyl(d*1.05,0,d*.18,0,{seg:14}).hex(d*1.6,d*.7,d*.18);if(g){m.cyl(d*.5,-g-d*1.1,0,0,{seg:10});m.cyl(d*1.05,-g-d*.18,-g,0,{seg:14}).hex(d*1.6,d*.75,-g-d*.93)}})};
P.boltc=function(r,n,z,d,g,ph=0){for(let i=0;i<n;i++){const a=ph+(i+.5)*TAU/n;this.bolt(r*cos(a),r*sin(a),z,d,g)}return this};
/* round polyline corners */
function bend(pts,r,k=8){const o=[pts[0]];for(let i=1;i<pts.length-1;i++){const b=pts[i],u=sub(pts[i-1],b),w=sub(pts[i+1],b),lu=hyp(...u),lw=hyp(...w),U=norm(u),W=norm(w),c=clamp(dot(U,W),-1,1),th=Math.acos(c);if(th>PI-.02){o.push(b);continue}
  const t=min(r/Math.tan(th/2),lu*.49,lw*.49),rr=t*Math.tan(th/2),bis=norm(add(U,W)),C=add(b,mul(bis,rr/sin(th/2))),s=add(b,mul(U,t)),e=add(b,mul(W,t)),A=sub(s,C),B=sub(e,C),ang=Math.acos(clamp(dot(norm(A),norm(B)),-1,1)),K=max(2,Math.ceil(k*ang/(PI/2)));
  for(let j=0;j<=K;j++){const q=j/K,f=sin((1-q)*ang)/sin(ang),g=sin(q*ang)/sin(ang);o.push(add(C,add(mul(A,f),mul(B,g))))}}o.push(pts[pts.length-1]);return o}
/* pipe swept on a path; ri>0 gives a real bore */
P.tube=function(pts,r,o={}){const p=o.bend?bend(pts,o.bend,o.k||8):pts,S=o.seg||max(12,segs(r)),n=p.length,T=p.map((q,i)=>norm(sub(p[min(n-1,i+1)],p[max(0,i-1)])));
 let X=abs(T[0][2])<.9?[0,0,1]:[1,0,0];X=norm(sub(X,mul(T[0],dot(X,T[0]))));const F=[];for(let i=0;i<n;i++){X=norm(sub(X,mul(T[i],dot(X,T[i]))));F.push([X,cross(T[i],X)])}
 const wall=(R,s)=>{let pr=null,u=0;for(let i=0;i<n;i++){if(i)u+=hyp(...sub(p[i],p[i-1]));const row=[];for(let k=0;k<=S;k++){const a=k/S*TAU,d=add(mul(F[i][0],cos(a)),mul(F[i][1],sin(a)));row.push(this.v(add(p[i],mul(d,R)),mul(d,s),T[i],u,a*r))}if(pr)for(let k=0;k<S;k++)this.quad(pr[k],pr[k+1],row[k+1],row[k]);pr=row}};
 wall(r,1);const ri=o.ri||0;if(ri)wall(ri,-1);
 for(const[i,s]of[[0,-1],[n-1,1]]){const nn=mul(T[i],s);let pa,pb;for(let k=0;k<=S;k++){const a=k/S*TAU,d=add(mul(F[i][0],cos(a)),mul(F[i][1],sin(a))),A=this.v(add(p[i],mul(d,r)),nn,F[i][0],0,0),B=this.v(add(p[i],mul(d,ri)),nn,F[i][0],0,.01);if(k)this.quad(pa,A,B,pb);pa=A;pb=B}}
 return this};
/* closed plate around a mid surface f(u,v)->[x,y,z]; th constant or function */
P.surf=function(f,nu,nv,th){const e=1e-3,TH=typeof th==='function'?th:()=>th,Q=[],row=nv+1;for(let i=0;i<=nu;i++)for(let j=0;j<=nv;j++){const u=i/nu,v=j/nv,p=f(u,v),a=mul(sub(f(min(1,u+e),v),f(max(0,u-e),v)),1),b=sub(f(u,min(1,v+e)),f(u,max(0,v-e))),n=norm(cross(a,b));Q.push({p,n,a:norm(a),b:norm(b),h:TH(u,v)/2})}
 const at=(i,j,s)=>{const q=Q[i*row+j];return add(q.p,mul(q.n,s*q.h))},len=hyp(...sub(Q[(nu>>1)*row+(nv>>1)].p,Q[nv>>1].p))*2,wid=hyp(...sub(Q[(nu>>1)*row].p,Q[(nu>>1)*row+nv].p));
 for(const s of[1,-1]){const id=[];for(let i=0;i<=nu;i++)for(let j=0;j<=nv;j++){const q=Q[i*row+j];id.push(this.v(at(i,j,s),mul(q.n,s),q.a,i/nu*len,j/nv*wid))}for(let i=0;i<nu;i++)for(let j=0;j<nv;j++)this.quad(id[i*row+j],id[(i+1)*row+j],id[(i+1)*row+j+1],id[i*row+j+1])}
 const edge=(L,k)=>{let pa,pb;L.forEach(([i,j],m)=>{const q=Q[i*row+j],o=k(q),A=this.v(at(i,j,1),o,q.a,m*.02,0),B=this.v(at(i,j,-1),o,q.a,m*.02,.01);if(m)this.quad(pa,A,B,pb);pa=A;pb=B})};
 const out=(q,d,c)=>{let o=sub(d,mul(c,dot(d,c)));return norm(sub(o,mul(q.n,dot(o,q.n))))};
 const U=[...Array(nu+1).keys()],W=[...Array(nv+1).keys()];edge(U.map(i=>[i,0]),q=>mul(out(q,q.b,q.a),-1));edge(U.map(i=>[i,nv]),q=>out(q,q.b,q.a));edge(W.map(j=>[0,j]),q=>mul(out(q,q.a,q.b),-1));edge(W.map(j=>[nu,j]),q=>out(q,q.a,q.b));return this};
/* flat shaded loft through equal rings */
P.loft=function(R){const n=R[0].length,cen=r=>mul(r.reduce(add),1/n);let u=0;for(let k=0;k<R.length-1;k++){const c=mul(add(cen(R[k]),cen(R[k+1])),.5),L=hyp(...sub(cen(R[k+1]),cen(R[k])));for(let i=0;i<n;i++){const j=(i+1)%n,a=R[k][i],b=R[k][j],d=R[k+1][i],e=R[k+1][j];let N=norm(cross(sub(e,a),sub(d,b)));if(dot(N,sub(mul(add(add(a,b),add(d,e)),.25),c))<0)N=mul(N,-1);const T=norm(sub(d,a)),w=hyp(...sub(b,a));this.quad(this.v(a,N,T,u,0),this.v(b,N,T,u,w),this.v(e,N,T,u+L,w),this.v(d,N,T,u+L,0))}u+=L}
 for(const[k,l]of[[0,1],[R.length-1,R.length-2]]){const c=cen(R[k]);let N=norm(cross(sub(R[k][0],c),sub(R[k][1],c)));if(dot(N,sub(c,cen(R[l])))<0)N=mul(N,-1);const o=this.v(c,N,[1,0,0],0,0),q=R[k].map(e=>this.v(e,N,[1,0,0],e[0],e[1]));for(let i=0;i<n;i++)this.tri(o,q[i],q[(i+1)%n])}return this};

/* ---------- catalogue parts ---------- */
/* approximate PN16 flange proportions, metres: OD, PCD, bolts, bolt dia, thickness, pipe OD */
const FL={15:[.095,.065,4,.012,.014,.0213],25:[.115,.085,4,.012,.016,.0337],32:[.14,.1,4,.016,.018,.0424],40:[.15,.11,4,.016,.018,.0483],50:[.165,.125,4,.016,.018,.0603],65:[.185,.145,8,.016,.018,.0761],80:[.2,.16,8,.016,.02,.0889],100:[.22,.18,8,.016,.02,.1143],125:[.25,.21,8,.016,.022,.1397],150:[.285,.24,8,.02,.022,.1683],200:[.34,.295,12,.02,.024,.2191],250:[.405,.355,12,.024,.026,.273],300:[.46,.41,12,.024,.028,.3239]};
function fl(dn){const k=Object.keys(FL).map(Number);let b=k[0];for(const q of k)if(abs(q-dn)<abs(b-dn))b=q;const f=FL[b],s=(dn>330?dn/b:1);return{od:f[0]*s,pcd:f[1]*s,n:f[2],bd:f[3],t:f[4],po:f[5]*s}}
/* flanged stub: local z outward, starts at z0 */
P.nozzle=function(dn,z0,h,o={}){const f=fl(dn),r=f.po/2,ri=r-.004;this.rev(fillet([[ri,z0],[r,z0],[r,h-f.t-.012],[r+.006,h-f.t],[f.od/2,h-f.t],[f.od/2,h-.002],[f.pcd/2-f.bd*1.1,h-.002],[f.pcd/2-f.bd*1.1,h],[ri,h]],.0015,1));
 if(o.weld!==false)this.weld(r,o.wz||0);
 if(o.mate){this.ring(ri,f.od/2,h+.002,h+.002+f.t,.0015);const s=this.mat;this.set(MAT.zinc).boltc(f.pcd/2,f.n,h+.002+f.t,f.bd,f.t*2+.002);this.set(MAT.seal).ring(ri,f.pcd/2-f.bd*1.1,h-.0002,h+.0022);this.set(s);return h+.002+f.t}
 if(o.bolts!==false){const s=this.mat;this.set(MAT.zinc).boltc(f.pcd/2,f.n,h-.002,f.bd,f.t-.002);this.set(s)}return h};
P.weld=function(r,z,w=.007){const s=this.mat;this.set(MAT.weld).torus(r+w*.15,w,z,{k:8,seg:max(28,segs(r))});return this.set(s)};
/* round door with ring, hinge, swing bar and handwheel */
P.manway=function(dn,z0,h,lidGrp){const r=dn/2000,ro=r+.006,F=this.flag,m=this.mat;
 this.set(MAT.shell,null,F).rev([[r,z0],[ro,z0],[ro,h],[r,h]]);this.set(null,null,F&~OUTSIDE).rev(fillet([[r,h-.012],[ro+.034,h-.012],[ro+.034,h],[r,h]],.003));
 this.set(null,lidGrp);const H=h+.012;this.set(MAT.black).torus(r+.016,.0075,h+.005,{k:10});
 const lid=[],k=14,dm=r*.24;for(let i=0;i<=k;i++){const t=i/k;lid.push([(r-.012)*t,H+dm*(1-t*t)+.006])}
 const inn=lid.map(q=>[q[0],q[1]-.006]).reverse();this.set(MAT.polish).rev([...lid,[r+.004,H+.006],[ro+.036,H+.006],[ro+.036,H-.004],[r-.004,H-.004],...inn.slice(1)],{crease:.8});
 this.torus(ro+.036,.0055,H+.001,{k:10});
 /* hinge on -x, screw clamp on +x */
 const zt=H+dm+.045,R=ro+.062;this.set(MAT.polish);
 this.tube([[-R,0,H+.012],[-r*.72,0,zt-.012],[0,0,zt],[r*.72,0,zt-.012],[R,0,H+.03]],.013,{bend:.12,seg:12});this.cyl(.028,H+dm-.002,zt+.006,.004);
 for(const y of[-.024,.024]){this.at(-R,y,0,q=>q.ext(rrect(.05,.01,.003,2),.075,.002,h-.05));this.at(R,y,0,q=>q.ext(rrect(.05,.01,.003,2),.075,.002,h-.05))}
 this.along([-R,-.042,h+.012],[0,1,0],q=>q.cyl(.009,0,.084,.002));this.along([R,-.042,h-.012],[0,1,0],q=>q.cyl(.009,0,.084,.002));this.tube([[-R,0,h+.012],[-R,0,H+.012]],.013,{seg:12});
 this.at(R,0,0,q=>{q.set(MAT.zinc).cyl(.009,h-.012,H+.1,.001);q.set(MAT.polish).cyl(.019,H+.016,H+.048,.004);q.set(MAT.black).torus(.046,.0095,H+.085,{k:10});q.cyl(.017,H+.066,H+.1,.004);for(let i=0;i<4;i++)q.rot(i*PI/2,w=>w.tube([[.012,0,H+.085],[.046,0,H+.085]],.006,{seg:8}))});
 /* rim clamps */
 for(const a of[60,120,240,300])this.rot(a*D2R,q=>{q.set(MAT.polish).box(ro+.036,0,h+.004,.034,.04,.042,.003);q.set(MAT.zinc).bolt(ro+.036,0,h+.025,.012)});
 return this.set(m,null,F)};
P.instrument=function(z){this.set(MAT.zinc).cyl(.02,z,z+.05,.002).hex(.05,.02,z+.03);this.at(0,0,z+.11,m=>{m.along([-.05,0,0],[1,0,0],q=>{q.set(MAT.paint).rev(fillet([[0,0],[.046,0],[.052,.012],[.052,.088],[.046,.1],[0,.1]],.003));q.set(MAT.glass).cyl(.036,.1,.1025);q.set(MAT.paint).ring(.036,.05,.098,.108,.002)});m.set(MAT.paint).cyl(.022,-.06,-.03,.002);m.set(MAT.black).along([0,.045,-.01],[0,1,0],q=>q.cyl(.012,0,.03,.002).hex(.026,.012,.004))})};

/* TEFC motor standing on local z=0 */
P.motor=function(D,H){const r=D/2,zf=.02,z1=H*.13,z2=H*.7,z3=H;this.set(MAT.paint).rev(fillet([[0,0],[r*1.18,0],[r*1.18,zf],[r*.78,zf],[r*.86,z1],[0,z1]],.004));this.set(MAT.zinc).boltc(r*1.05,8,zf,.012);
 this.set(MAT.paint);const n=44,p=[];for(let i=0;i<n;i++){const a=i/n*TAU,w=TAU/n*.17,g=TAU/n*.26;p.push([r*.83*cos(a-g),r*.83*sin(a-g)],[r*cos(a-w),r*sin(a-w)],[r*cos(a+w),r*sin(a+w)],[r*.83*cos(a+g),r*.83*sin(a+g)])}this.ext(p,z2-z1+.004,0,z1-.002);
 this.rev(fillet([[0,z1-.012],[r*.97,z1-.012],[r*.97,z1+.012],[0,z1+.012]],.004));this.rev(fillet([[0,z2-.012],[r*.95,z2-.012],[r*.95,z2+.02],[0,z2+.02]],.004));
 /* fan cowl with grille rings */
 const g=[[0,z2+.015],[r*1.02,z2+.015],[r*1.02,z3-.03],[r*.99,z3-.008],[r*.94,z3]];for(let i=0;i<7;i++){const a=r*(.88-i*.115);g.push([a,z3],[a-.002,z3-.009],[a-r*.05,z3-.009],[a-r*.05-.002,z3])}g.push([0,z3]);this.set(MAT.cowl).rev(g,{crease:.8,seg:56});this.set(MAT.zinc);for(let i=0;i<4;i++)this.rot(PI/4+i*PI/2,q=>q.along([r*1.02,0,z2+.035],[1,0,0],w=>w.cyl(.007,0,.005,.001,{seg:10})));
 /* terminal box, glands, nameplate, eye bolt */
 this.at(r*.86,0,(z1+z2)/2,q=>{q.set(MAT.paint).along([0,0,0],[1,0,0],w=>{w.ext(rrect(D*.5,D*.42,.012,3),.03,.002);w.ext(rrect(D*.46,D*.38,.012,3),.085,.003);w.ext(rrect(D*.49,D*.41,.012,3),.012,.002,.085);w.set(MAT.zinc);for(const x of[-1,1])for(const y of[-1,1])w.bolt(x*D*.21,y*D*.17,.097,.006)});q.set(MAT.black);for(const y of[-.035,.035])q.along([.05,y,-D*.23],[0,0,-1],w=>w.hex(.032,.014).cyl(.012,.014,.03,.002))});
 this.set(MAT.zinc).rot(2.2,q=>q.along([r*.985,0,(z1+z2)/2],[1,0,0],w=>w.ext(rrect(.05,.09,.004),.004,.0005)));
 this.rot(PI,q=>q.at(r*.98,0,z2-.02,w=>{w.set(MAT.zinc).along([0,0,0],[1,0,0],e=>{e.cyl(.014,0,.012,.002);e.at(0,0,.03,f=>f.torus(.02,.006,0,{k:8,seg:20}),[1,0,0],[0,0,1],[0,-1,0])})}))};
P.gearbox=function(d,az){const fam=d.family,r=d.gearD/2,H=d.gearH,rf=d.flangeOD/2;
 this.set(MAT.paint).rev(fillet([[0,0],[rf,0],[rf,.024],[0,.024]],.003));this.set(MAT.zinc).boltc(rf*.88,fam==='planetary'?16:8,.024,.016);this.set(MAT.paint);
 if(d.layout==='parallel'&&fam!=='planetary'&&fam!=='bevel'){const y=r*.8,xm=max(r*.7,d.motorD*.52)+r*.42,x1=xm+d.motorD*.56,hb=.024+H*.6,ht=H;this.cyl(r*.84,.02,.066,.006);
  /* housing outline: round output end blending into the motor end */
  const out=(k)=>{const p=[];for(let i=0;i<=14;i++){const a=PI/2+PI*i/14;p.push([y*1.08*k*cos(a),y*1.08*k*sin(a)])}const w=max(y*.92,d.motorD*.5)*k;return p.concat(fillet([[x1*k*.75,-w],[x1*k,-w*.72],[x1*k,w*.72],[x1*k*.75,w]],.03,3))};
  this.rot(az,m=>{m.ext(out(1),hb-.06,.012,.06);m.ext(out(1.035),.034,.004,.06+(hb-.06)*.5);m.set(MAT.zinc);for(const p of out(1.0).filter((q,i)=>i%3===1))m.along([p[0]*1.012,p[1]*1.012,.094+(hb-.06)*.5],[0,0,1],q=>q.bolt(0,0,0,.009));
   m.set(MAT.paint);for(const s of[-1,1])for(const x of[0,.22,.44])m.box(x*r+.02,s*y*1.0,(hb+.06)/2,.012,y*.2,hb-.09,.003);
   m.cyl(r*.52,hb-.004,hb+.03,.006);m.set(MAT.zinc).boltc(r*.43,8,hb+.03,.01);m.set(MAT.paint).cyl(r*.24,hb+.02,hb+.05,.005);
   m.at(xm,0,0,q=>{q.set(MAT.paint).rev(fillet([[0,hb-.004],[d.motorD*.5,hb-.004],[d.motorD*.5,hb+.02],[d.motorD*.42,hb+.034],[d.motorD*.42,ht-.03],[d.motorD*.59,ht-.02],[d.motorD*.59,ht],[0,ht]],.005));q.set(MAT.zinc).boltc(d.motorD*.53,8,ht-.002,.012,.02)});
   m.set(MAT.black).along([-y*1.06,0,.06+(hb-.06)*.25],[-1,0,0],q=>q.hex(.026,.014));m.set(MAT.zinc).at(-r*.62,0,hb+.02,f=>f.torus(.022,.006,0,{k:8,seg:20}),[1,0,0],[0,0,1],[0,-1,0]);
   m.set(null,GRP.motor).at(xm,0,ht+.001,q=>q.rot(PI,w=>w.motor(d.motorD,d.motorH)))});return}
 if(fam==='bevel'){const w=r*2,b=H*.86,hz=.024+H*.42;this.cyl(r*.86,.02,.07,.006);
  this.rot(az,m=>{const s=(z,x0,x1,y,c)=>[[x0+c,-y,z],[x1-c,-y,z],[x1,-y+c,z],[x1,y-c,z],[x1-c,y,z],[x0+c,y,z],[x0,y-c,z],[x0,-y+c,z]],y=r*.82;
   m.loft([s(.05,-r*.8,r*.86,y*.86,.05),s(.085,-r*.94,r,y,.05),s(b*.62,-r*.94,r,y,.05),s(b-.02,-r*.8,r*.86,y,.05),s(b,-r*.74,r*.8,y*.92,.05)]);
   for(const q of[-1,1])m.along([-.0,q*y,hz],[0,q,0],w2=>{w2.set(MAT.paint).cyl(r*.62,-.01,.014,.004).cyl(r*.4,.01,.026,.004);w2.set(MAT.zinc).boltc(r*.52,8,.014,.01)});
   m.set(MAT.paint);for(const x of[-.55,-.2,.2,.55])m.box(x*r,0,b*.5+.03,.012,y*2+.022,b*.72,.003);
   m.cyl(r*.5,b-.01,b+.028,.006);m.set(MAT.zinc).boltc(r*.42,6,b+.028,.01);
   m.along([r*.9,0,hz],[1,0,0],q=>{q.set(MAT.paint).rev(fillet([[0,0],[r*.66,0],[r*.66,.03],[r*.5,.045],[r*.5,.085],[d.motorD*.59,.1],[d.motorD*.59,.12],[0,.12]],.004))});
   m.set(MAT.black).along([-r*.94,.05,hz*.55],[-1,0,0],q=>q.hex(.026,.014));m.set(MAT.zinc).along([-r*.6,-.05,b],[0,0,1],q=>{q.cyl(.014,0,.012,.002);q.at(0,0,.032,f=>f.torus(.02,.006,0,{k:8,seg:20}),[1,0,0],[0,0,1],[0,-1,0])});
   m.set(null,GRP.motor);m.along([r*.9+.121,0,hz],[1,0,0],q=>q.motor(d.motorD,d.motorH),[0,1,0])});return}
 if(fam==='planetary'){const st=[[1,.3],[.9,.27],[.76,.2]];let z=.024;for(const[k,h]of st){const R=r*k,hh=H*h;this.set(MAT.paint).rev(fillet([[0,z],[R*.88,z],[R*.88,z+hh-.03],[R,z+hh-.026],[R,z+hh],[0,z+hh]],.003));this.set(MAT.zinc).boltc(R*.94,16,z+hh,.01);this.set(MAT.paint);for(let i=0;i<16;i++)this.rot(i*TAU/16,q=>q.box(R*.9,0,z+hh/2-.012,R*.07,.008,hh-.036,.001));z+=hh}
  this.rev(fillet([[0,z],[r*.55,z],[r*.55,H-.022],[d.motorD*.59,H-.02],[d.motorD*.59,H],[0,H]],.004))}
 else{const z=[.024,H*.36,H*.74];this.rev(fillet([[0,.02],[r*.8,.02],[r*.96,.06],[r*.96,z[1]],[r*.99,z[1]+.004],[r*.99,z[1]+.03],[r*.9,z[1]+.034],[r*.84,z[2]],[r*.62,z[2]+.03],[r*.6,H-.024],[d.motorD*.59,H-.02],[d.motorD*.59,H],[0,H]],.008));this.set(MAT.zinc).boltc(r*.93,10,z[1]+.03,.01);this.set(MAT.paint);for(let i=0;i<8;i++)this.rot(i*PI/4,q=>q.box(r*.94,0,z[1]*.55+.02,r*.12,.01,z[1]*.72,.002));
  this.rot(az+PI/2,q=>{q.set(MAT.black).along([r*.94,.06,z[1]*.5],[1,0,0],w=>w.hex(.026,.014));q.set(MAT.zinc).at(r*.84,0,z[1]+.05,w=>w.torus(.02,.006,.012,{k:8,seg:20}),[1,0,0],[0,0,1],[0,-1,0])})}
 this.set(null,GRP.motor).at(0,0,H+.001,q=>q.rot(az,w=>w.motor(d.motorD,d.motorH)))};
/* cast lantern with windows */
P.lantern=function(r,h){const w=.026;this.set(MAT.paint).rev(fillet([[r*.62,0],[r,0],[r,.022],[r*.86,.026],[r*.86,h*.2],[r*.86-w,h*.2],[r*.62,.03]],.003));this.rev(fillet([[r*.62,h-.03],[r*.86-w,h*.82],[r*.86,h*.82],[r*.86,h-.026],[r,h-.022],[r,h],[r*.62,h]],.003));
 for(let i=0;i<4;i++){const a=i*PI/2+PI/4;this.rev([[r*.86-w,h*.18],[r*.86-.001,h*.18],[r*.86-.001,h*.84],[r*.86-w,h*.84]],{a0:a-.36,a1:a+.36});this.rot(a,q=>q.box(r*.87,0,h/2,r*.14,.014,h-.05,.003))}
 this.set(MAT.zinc).boltc(r*.93,8,.022,.016,0,PI/8)};
P.coupling=function(z,d){this.set(MAT.polish);const r=d*.78,f=d*1.35,t=d*.2,h=d*.85;for(const s of[1,-1]){const p=fillet([[0,.001],[f,.001],[f,t],[r+.01,t],[r,t+.01],[r,h],[0,h]],.003);this.rev(p.map(q=>[q[0],z+s*q[1]]));}this.set(MAT.zinc).boltc(f*.8,8,z+t,d*.14,t*2)};

/* ---------- impellers (local z=0 at impeller datum, rotation CCW, axial types pump down) ---------- */
P.hub=function(rs,rh,h,z=0){this.set(MAT.polish).rev(fillet([[rs*.9,z-h/2],[rh,z-h/2],[rh,z+h/2],[rs*.9,z+h/2]],.004));this.weldRing(rh,z);this.set(MAT.zinc);for(const a of[0,PI/2])this.rot(a+.4,q=>q.along([rh-.001,0,z+h*.3],[1,0,0],w=>w.hex(.016,.009)));return this.set(MAT.polish)};
P.weldRing=function(){return this};
/* pitched blade frame: chord from leading (up, +tangential) to trailing (down) */
const bladeP=(r,s,ang,c,lift=0)=>[r,s*c*cos(ang)-lift*sin(ang),s*c*sin(ang)+lift*cos(ang)];
P.impeller=function(I,x){const R=I.D/2,rs=x.rs,n=I.blades||3,W=I.W||I.D*.2,rh=rs*1.55,k=I.key,pd=(I.pitchDeg||45)*D2R;this.set(MAT.polish);
 const each=(m,f)=>{for(let i=0;i<m;i++)this.rot(i*TAU/m,f)};const tip=(u,f=.12,e=.3)=>u>1-f?max(e,sqrt(max(0,1-((u-1+f)/f)**2))):1;
 if(k==='hydrofoil'){this.hub(rs,rh,W*.95);each(n,m=>{m.surf((u,v)=>{const r=mix(rh*.9,R,u),c=W*mix(1.18,.62,u)*tip(u,.1,.35),a=mix(46,pd/D2R*.62,Math.pow(u,.7))*D2R,s=.5-v,cam=.085*c*(1-4*s*s);return bladeP(r,s,a,c,cam)},36,14,(u,v)=>mix(.016,.008,u)*(.45+.75*sin(PI*clamp(.06+v*.9,0,1))));})}
 else if(k==='pbt'){const h=W*sin(pd);this.hub(rs,rh,max(h*1.02,.09));each(n,m=>{m.surf((u,v)=>bladeP(mix(rh*.92,R,u),(.5-v)*tip(u,.05,.72),pd,W),16,6,.012);m.set(MAT.weld);m.tube([bladeP(rh+.003,.48,pd,W,.007),bladeP(rh+.003,-.48,pd,W,.007)],.006,{seg:8});m.tube([bladeP(rh+.003,.48,pd,W,-.007),bladeP(rh+.003,-.48,pd,W,-.007)],.006,{seg:8});m.set(MAT.polish)})}
 else if(k==='rushton'){const rd=R*.75;this.hub(rs,rh,W*.9);this.rev(fillet([[rh-.002,-.005],[rd,-.005],[rd,.005],[rh-.002,.005]],.002));this.weld(rh,.008,.006);this.weld(rh,-.008,.006);each(n,m=>{const L=R*.5;m.at(R-L/2,0,0,q=>q.ext(rrect(L,W,.006,2),.009,.0015,-.0045),[1,0,0],[0,0,1],[0,-1,0]);m.set(MAT.zinc);for(const e of[.12,.3])m.along([R-L+L*e,-.0045,W*.2],[0,-1,0],q=>q.bolt(0,0,0,.008))})}
 else if(k==='sawtooth'){const h=max(W,.04);this.hub(rs,rh,.09);const nt=n<8?18:n;this.rev(fillet([[rh-.002,-.004],[R*.86,-.004],[R*.86,.004],[rh-.002,.004]],.0015));this.weld(rh,.007,.005);
  for(let i=0;i<nt;i++){const s=i%2?-1:1,a0=i*TAU/nt,da=TAU/nt*.86;this.surf((u,v)=>{const a=a0+u*da,b=v*1,r=mix(R*.85,R*.985+R*.015*b,sstep(0,.45,v)),z=s*h*.75*Math.pow(clamp((v-.3)/.7,0,1),1.15)*(.25+.75*u);return[r*cos(a),r*sin(a),z]},8,10,.007)}
  this.set(MAT.zinc).boltc(rh+.03,6,.004,.01)}
 else if(k==='foam'){const rd=(I.discD||I.D*.53)/2;this.hub(rs,rh,W*.72);this.rev(fillet([[rh-.002,-.003],[rd,-.003],[rd,.003],[rh-.002,.003]],.001));this.weld(rh,.006,.005);each(n,m=>{const r0=R*.36,L=R-r0;m.at(r0+L/2,0,0,q=>q.ext(rrect(L,W,.014,3),.006,.001,-.003),[1,0,0],[0,0,1],[0,-1,0])})}
 else if(k==='curved2'){const Hh=W*1.05,Wc=W/max(.4,sin(pd))/1.18*.98;this.hub(rs,rh,Hh);each(n,m=>{
   /* wide paddle, straight leading edge, trailing edge kinked at mid span, second bend along the lower third */
   m.surf((u,v)=>{const r=mix(rh*.55,R,u),t=tip(u,.09,.42),tr=1-.5*sstep(.42,1,u),root=.8+.2*sstep(0,.16,u),c=Wc*1.18,a=mix(pd+.12,pd*.72,sstep(.05,.9,u));
    let s=(v<.5?mix(.5*t,0,v*2):mix(0,-.5-(tr*t*root-1)*.98,(v-.5)*2));s=.5*t-(v)*(.5*t+.5*tr*t*root+(tr*root-1)*.0);
    const q=clamp((-s+.02)/.5,0,1),fold=q*q*c*.16;const y0=rh*.5*(1-u);return add(bladeP(r,s,a,c,-fold),[0,-y0*.0,0])},32,16,.01);m.set(MAT.polish)});this.weld(rh,Hh/2-.003,.004)}
 else if(k==='anchor'){const H=I.height||I.D*.6,bw=W,t=.014,c=x.clear,zb=0;/* z=0 bottom tangent offset */
  const z0=x.z,hub=x.zb-z0+.12;this.hub(rs,rh,.16,hub);each(2,m=>{
   const rin=rh*.9,path=u=>{const r=mix(rin,R-bw*.0,u),zz=x.headZ(min(r,x.R0))+c-z0,hl=hub-bw*.5,k=.12,d=zz-hl;return[r,(zz+hl+sqrt(d*d+k*k*.25*(1-u)))/2]};
   /* bottom arc: plate standing on edge */
   m.surf((u,v)=>{const q=path(u*.985);return[q[0],0,q[1]+v*bw]},44,3,t);
   const zk=path(.985)[1];m.surf((u,v)=>[R-bw*(1-v),0,mix(zk,H,u)],24,3,t);
   m.surf((u,v)=>[R-bw*.55,(v-.5)*bw*.55,mix(zk+bw,H-.02,u)],8,2,.008);
   for(const f of H>1.6?[.5,.92]:[.88]){const z=H*f;m.tube([[rs*.5,0,z],[R-bw*.9,0,z]],rs*.42,{seg:20});m.at(0,0,0,()=>{});m.set(MAT.polish).box(R-bw*.8,0,z,.05,rs*1.1,rs*1.1,.004);m.set(MAT.zinc);for(const y of[-1,1])m.along([R-bw*.8,y*rs*.55,z],[0,y,0],q=>q.bolt(0,0,0,.012));m.set(MAT.polish)}});
  for(const f of H>1.6?[.5,.92]:[.88])this.hub(rs,rh,.13,H*f)}
 else if(k==='ribbon'){const H=I.height||I.D,p=clamp(PI*I.D*Math.tan(pd),I.D*.45,I.D*1.2),tn=H/p,na=max(2,Math.round(tn*2)),t=.012;for(let s=0;s<2;s++)this.rot(s*PI,m=>m.surf((u,v)=>{const a=u*tn*TAU,r=R-W+v*W;return[r*cos(a),r*sin(a),u*H]},Math.ceil(tn*56),4,t));
  for(let i=0;i<=na;i++){const f=i/na,z=clamp(f*H,.03,H-.03),a=z/H*tn*TAU;this.hub(rs,rh,.11,z);this.rot(a,m=>{m.set(MAT.polish).tube([[-R+W*.45,0,z-.012-rs*.32],[R-W*.45,0,z-.012-rs*.32]],rs*.34,{seg:18});for(const q of[-1,1]){m.set(MAT.polish).box(q*(R-W*.5),0,z-.014,W*.62,.05,.014,.002);m.set(MAT.zinc).bolt(q*(R-W*.62),0,z+.008,.012);m.bolt(q*(R-W*.36),0,z+.008,.012)}})}
  if(x.scraper)this.scraper(x,R)}
 else if(k==='spiral'){/* two-start interrupted helix: each flight spans one arm interval (a quarter turn) with overhangs, next pair half a pitch higher */
  const H=I.height||I.D*1.4,pit=I.pitchM||I.D*.532,sp=pit/2,lv=max(1,Math.floor((H-(I.armPitch||pit/4)*.5)/sp)),sw=PI/2,ov=.36,tt=sw+2*ov,t=.01,rb=rs*.42,z0=max(.03,(H-(lv-1)*sp-pit/4)/2);
  const strip=(u,v)=>{const a=-ov+u*tt,e=u<.07?.5+.5*sqrt(max(0,1-((.07-u)/.07)**2)):u>.8?mix(1,.3,((u-.8)/.2)**1.5):1,vv=u>.8?1-(1-v)*e:.5+(v-.5)*e,r=R-W+vv*W-(u>.8?((u-.8)/.2)**2*W*.3:0);return[r*cos(a),r*sin(a),a/TAU*pit+(v-.5)*W*.16]};
  for(let j=0;j<lv;j++){const z=z0+j*sp;for(let s=0;s<2;s++)this.rot(s*PI+j*PI,m=>m.at(0,0,z,q=>{q.set(MAT.polish).surf(strip,44,5,t);
    for(const a of[0,sw]){const za=a/TAU*pit;q.rot(a,w=>{w.set(MAT.polish).tube([[rs*.5,0,za-t*.5-rb-.008],[R-W*.35,0,za-t*.5-rb-.008]],rb,{seg:18});w.box(R-W*.5,0,za-t*.5-.007,W*.7,.06,.013,.002);w.set(MAT.zinc);for(const e of[.3,.7])w.bolt(R-W*e,0,za+t*.5+(.5-e)*W*.16,.012);w.set(MAT.polish)})}}));
   for(const f of[0,pit/4])this.hub(rs,rh*.95,rb*2+.05,z+f-rb-.01)}
  if(x.scraper)this.scraper(x,R)}
 else{this.hub(rs,rh,W);each(n,m=>m.surf((u,v)=>bladeP(mix(rh*.9,R,u),.5-v,pd,W),10,4,.012))}
 return this};
/* angled legs running just above the bottom head */
P.scraper=function(x,R){const z0=x.z,rh=x.rs*1.7,hz=x.zb+.2-z0;this.hub(x.rs,rh,.15,hz);for(let i=0;i<3;i++)this.rot(i*TAU/3+.5,m=>{const r1=min(R*.52,x.R0*.5),b=x.headZ(r1)+x.clear*.5+.02-z0,top=[rh*.8,0,hz-.02],bot=[r1,0,max(b,b)];const w=.07;m.set(MAT.polish).surf((u,v)=>{const p=add(top,mul(sub(bot,top),u));return add(p,[0,(v-.5)*w*.8,(v-.5)*w*.55])},14,4,.012);m.surf((u,v)=>{const r=mix(r1*.62,r1*1.12,u);return[r,(v-.5)*.02-.03,x.headZ(r)+x.clear*.3+.012+v*.06-z0]},10,2,.008);const q=.86;m.box(mix(top[0],bot[0],q),-.018,mix(top[2],bot[2],q)-.01,.05,.05,.03,.004)})};

/* ---------- full model ---------- */
function headFns(G){const T=G.T,R0=T/2,h=G.headDepth||0;let z;
 if(G.bottom==='cone')z=r=>-h*(1-r/R0);else if(G.bottom==='dished'&&h>0){const Rc=T,rk=.1*T,a=R0-rk,d=Rc-sqrt((Rc-rk)**2-a*a),rt=Rc*a/(Rc-rk),k=h/d;z=r=>k*(r<=rt?Rc-d-sqrt(Rc*Rc-r*r):-sqrt(max(0,rk*rk-(r-a)**2)))}else z=()=>0;
 const rAt=q=>{if(q>=0)return R0;if(q<=-h)return 0;let a=0,b=R0;for(let i=0;i<30;i++){const m=(a+b)/2;z(m)<q?a=m:b=m}return(a+b)/2};return{z,rAt}}
const mm=x=>Math.round(x*1000);
function build(G,tr_){
 const t_=typeof tr_==='function'?tr_:x=>x,ag=!!G.shaft,rs=ag?G.shaft.d/2:0,rc=ag?rs+.03:0,outer=G.outer||0;
 const M=new Mesh(),R0=G.T/2,T=G.T,Hs=G.Hs,tw=max(G.wall||.006,T*.0042),Ro=R0+tw,head=headFns(G),hd=G.headDepth||0,labels=[],holes=[],issues=[],bounds={r:Ro+.2,z0:0,z1:0};
 const L=(id,text,prio,pts,grp,clip=true)=>labels.push({id,text,prio,pts,grp,clip}),pol=(r,a,z)=>[r*cos(a),r*sin(a),z];
 const TALL=(G.impellers||[]).filter(I=>/anchor|ribbon|spiral/.test(I.key)),sweepAt=z=>Math.max(0,...TALL.filter(I=>z>I.z-.6&&z<I.z+I.height+.1).map(I=>I.D/2)),tallTop=Math.max(-9,...TALL.map(I=>I.z+I.height));
 const NZ=G.nozzles||[],MW=G.manways||[],SP=G.spray||[],bot=NZ.find(n=>n.at==='bottom'&&n.r<.05);
 const SK=G.skirt,pad=G.slab&&G.anchors?.15:0,hung=!(G.legs&&G.legs.n)&&!SK,ground=G.slab?-.012-pad:SK?-SK.h:hung?-(hd+.55):-max(G.legs.height||0,hd+.32,.3);
 /* ---- shell and bottom ---- */
 const rb=bot?fl(bot.dn).po/2-.004:0,inn=[],out=[],NB=G.bottom==='dished'?28:1;
 for(let i=0;i<=NB;i++){const s=i/NB,r=G.bottom==='dished'?R0-(R0-rb)*(1-cos(s*PI/2))**.8:mix(R0,rb,s);inn.push([r,head.z(r)])}
 if(hd===0)inn[0]=[R0,0];
 inn.forEach((p,i)=>{const a=inn[max(0,i-1)],b=inn[min(NB,i+1)];let nx=-(b[1]-a[1]),nz=b[0]-a[0];const l=hyp(nx,nz);nx/=-l;nz/=l;if(nz>0){nx=-nx;nz=-nz}out.push(i===0?[Ro,p[1]]:i===NB&&rb?[rb,p[1]-tw/max(.3,abs(nz))]:[p[0]+abs(nx)*tw,p[1]+nz*tw])});
 M.set(MAT.shell,GRP.shell,CUT|HOLE).rev([[Ro,Hs],...out,...inn.slice().reverse(),[R0,Hs]],{crease:.93});
 /* weld seams: courses, vertical seams, knuckle */
 M.set(MAT.weld,GRP.shell,CUT);const ZC=[0];(G.courses&&G.courses.length?G.courses:Array(max(1,Math.round(Hs/1.5))).fill(Hs/max(1,Math.round(Hs/1.5)))).forEach(h=>ZC.push(ZC[ZC.length-1]+h));ZC[ZC.length-1]=Hs;const nc=ZC.length-1,ww=.0065;const bead=(r,z)=>M.torus(r,ww,z,{k:8,sq:1.3,seg:176});for(let i=1;i<nc;i++)if(!(G.jacket&&ZC[i]>G.jacket.z0-.01&&ZC[i]<G.jacket.z1+.01))bead(Ro-ww*.35,ZC[i]);if(hd)bead(Ro-ww*.4,-.002);
 for(let i=0;i<nc;i++){if(G.jacket)break;const a=(200+i*47)*D2R;M.tube([pol(Ro-ww*.35,a,ZC[i]+.004),pol(Ro-ww*.35,a,ZC[i+1]-.004)],ww,{seg:8})}
 /* ---- top ---- */
 const tcT=Math.tan((G.topCone||0)*D2R),top=G.roof?G.roof:G.topCone?'cone':G.top||(G.beam===false&&G.bottom==='dished'?'dished':'flat'),hT=top==='dished'?.194*T:top==='cone'?R0*tcT:0,topZ=r=>Hs+(top==='cone'?(R0-min(r,R0))*tcT:top==='dished'?-headFns({T,bottom:'dished',headDepth:hT}).z(min(r,R0)):0);
 M.set(MAT.shell,GRP.roof,CUT|HOLE);const tr=top==='open'?0:max(.008,tw*.8);
 if(top==='dished'){const a=[],b=[];for(let i=0;i<=28;i++){const r=rc+(R0-rc)*(1-(1-i/28)**1.6);a.push([r,topZ(r)]);b.push([r+(r/R0)**6*tr,topZ(r)+tr*(1-(r/R0)**8)])}M.rev([...a,...b.reverse()],{crease:.9});M.set(MAT.weld,null,CUT);bead(Ro-ww*.4,Hs+.002)}
 else if(top==='cone'){const k=tr/cos(G.topCone*D2R);M.rev([[rc,topZ(rc)],[R0,Hs+.0005],[Ro+.004,Hs+.0005],[Ro+.004,Hs+k*.6],[R0,Hs+k],[rc,topZ(rc)+k]]);M.set(MAT.weld,null,CUT);bead(Ro-ww*.4,Hs+.002)}
 else if(top==='open'){/* rolled rim angle keeps the shell round */M.set(MAT.leg,null,CUT).rev(fillet([[Ro-.001,Hs-.06],[Ro+.007,Hs-.06],[Ro+.007,Hs-.007],[Ro+.06,Hs-.007],[Ro+.06,Hs+.001],[Ro-.001,Hs+.001]],.0015,1));L('rim',t_('Open top, rim angle'),7,[20,70,110,160,200,340].map(a=>pol(Ro+.05,a*D2R,Hs)),GRP.roof)}
 else{M.rev([[rc,Hs+.0005],[Ro+.004,Hs+.0005],[Ro+.004,Hs+tr],[rc,Hs+tr]],{planar:true})}
 if(top==='cone'||top==='dished')L('roof',top==='cone'?t_('Cone roof')+' '+(+(+G.topCone).toFixed(1))+'°':t_('Dished roof'),ag?4:8,[60,120,20,160].map(a=>pol(R0*.55,a*D2R,topZ(R0*.55)+tr)),GRP.roof);
 const bH=G.beam===false||(top!=='flat'&&top!=='open')?0:clamp(ag&&G.shaft.zSupport?G.shaft.zSupport-Hs-tr-.018:T*.05,.08,.2),bw=bH*.5;
 if(top==='flat'){M.set(MAT.leg,null,CUT).rev(fillet([[R0-.03,Hs+tr+.0005],[Ro+.004,Hs+tr+.0005],[Ro+.004,Hs+tr+max(bH*.86,.05)],[Ro-.004,Hs+tr+max(bH*.86,.05)],[Ro-.004,Hs+tr+.008],[R0-.03,Hs+tr+.008]],.0015,1));}
 const zr=Hs+tr+(top==='open'?.002:0);
 /* ---- beam grid orientation: best clearance to everything on the roof ---- */
 const items=[...NZ.filter(n=>n.at==='top').map(n=>[n.r,n.angleDeg,fl(n.dn).od/2]),...MW.filter(n=>n.at==='top').map(n=>[n.r,n.angleDeg,n.dn/2000+.05]),...SP.map(s=>[s.r,s.angleDeg,.03])];let best=null;
 const bmin=max(.2,(G.drive?G.drive.flangeOD:.4)/2+.05),bmax=max(bmin+.02,T*.215);if(bH)for(let th=0;th<90;th+=2.5){let sc=-min(th,90-th)*.0002;const of=[];for(let k=0;k<4;k++){let q=[-9,bmin];for(let b=bmin;b<=bmax;b+=.01){let s=9;for(const[r,a,w]of items){const d=(a-th-k*90)*D2R,p=r*sin(d+PI/2),l=abs(r*cos(d+PI/2));if(p<0)continue;s=min(s,abs(p-b)-w-bw/2)}s=min(s,.012)-(b-bmin)*.03;if(s>q[0])q=[s,b]}of.push(q[1]);sc+=min(q[0],.012)}if(!best||sc>best.s)best={s:sc,of,th}}
 best=best||{of:[.3,.3,.3,.3],th:0};
 const bz=zr+bH,bA=best.th*D2R,OF=best.of;/* OF[k]: distance of the beam whose outward normal is bA+k*90deg */
 if(bH){M.set(MAT.beam,GRP.roof,CUT);const tf=.009,ch=[[-bw/2,0],[bw/2,0],[bw/2,tf],[-bw/2+tf,tf],[-bw/2+tf,bH-tf],[bw/2,bH-tf],[bw/2,bH],[-bw/2,bH]],pt=[];
  /* k even: full length, k odd: butt between; local x runs along the beam */
  for(let k=0;k<4;k++){const b=OF[k],he=sqrt((top==='open'?Ro+.055:R0-.012)**2-(b+bw/2)**2),nxt=OF[(k+1)%4],prv=OF[(k+3)%4],A=bA+k*PI/2;let S=k%2?[[-he,-prv-bw/2-.001],[-prv+bw/2+.001,nxt-bw/2-.001],[nxt+bw/2+.001,he]]:[[-he,he]];if(top==='open'&&k%2)S=[S[1]];
   for(const[r,g,q]of items){const d=g*D2R-A,px=r*sin(d),py=r*cos(d),e=abs(py-b);if(e<q+bw/2-.004){const h=sqrt(max(0,(q+.02)**2-max(0,e-bw/2)**2));S=S.flatMap(([u,v])=>px-h>v||px+h<u?[[u,v]]:[[u,px-h],[px+h,v]].filter(w=>w[1]-w[0]>.05&&(k%2===0||1)&&(min(abs(w[0]),abs(w[1]))<.75*he)))}}
   M.rot(A,m=>{for(const[u,v]of S)m.at(b,u,zr,q=>q.ext(ch,v-u,.0012),[1,0,0],[0,0,1],[0,1,0])});pt.push(pol(hyp(b,he*.7),A+Math.atan2(he*.7,b),bz))}
  L('beam',t_(ag?'Bridge beams':'Roof stiffeners')+' '+mm(bH),4,pt,GRP.roof)}
 else if(ag&&top!=='flat'&&top!=='open'){M.set(MAT.leg,GRP.roof,CUT);for(let i=0;i<8;i++)M.rot(i*PI/4+PI/8,m=>{const r0=(G.drive?G.drive.flangeOD*.4:.2),r1=R0*.94,a=r0+.0,bad=items.some(q=>{const d=(q[1]*D2R-i*PI/4-PI/8);return cos(d)>0&&abs(q[0]*sin(d))<q[2]+.02});let e=r1;if(bad)for(const q of items){const d=q[1]*D2R-i*PI/4-PI/8;if(cos(d)>0&&abs(q[0]*sin(d))<q[2]+.02)e=min(e,q[0]*cos(d)-q[2]-.03)}if(e-a<.08)return;m.at(0,.004,0,q=>q.ext([[a,topZ(a)+tr*.5],[e,topZ(e)+tr*.5],[e,topZ(e)+tr+.02],[a,topZ(a)+tr+.05]],.008,.001),[1,0,0],[0,0,1],[0,-1,0])})}
 /* ---- drive ---- */
 const dv=G.drive||{family:'inline',motorH:.5,motorD:.26,gearH:.4,gearD:.35,lanternH:.3,flangeOD:.4},za=top==='flat'||top==='open'?bz:topZ(rc)+tr+.07,pr=(top==='flat'||top==='open')&&bH?1:0;
 const mAng=(()=>{let b=0,s=-1;for(let a=0;a<360;a+=5){let q=360;for(const n of [...MW.filter(m=>m.at==='top'),...NZ.filter(n=>n.at==='top')]){const w=n.dn>=400?1:1.35;q=min(q,abs((a-n.angleDeg+540)%360-180)*w)}if(top==='flat')q+=abs((a-90+540)%360-180)<20?1:0;if(q>s){s=q;b=a}}return b*D2R})();
 bounds.z1=Hs+hT+.6;const IM=G.impellers||[];let zB=0;if(ag){
 M.set(MAT.beam,GRP.drive,0);let zp=za;
 if(pr){const h=OF.map(o=>o+bw/2-.004),wx=h[0]+h[2],wy=h[1]+h[3];M.rot(bA,m=>{m.at((h[0]-h[2])/2,(h[1]-h[3])/2,za,q=>q.ext(rrect(wx,wy,.012,2),.018,.002));m.set(MAT.zinc);for(const e of[.05,.35,.65,.95])for(const s of[1,-1])m.bolt(s>0?h[0]-bw*.36:-h[2]+bw*.36,-h[3]+wy*e,za+.018,.016)});zp=za+.018}
 else{const zs=topZ(dv.flangeOD*.4);M.set(MAT.polish).rev(fillet([[rs+.03,zs-.004],[dv.flangeOD*.4,zs-.004],[dv.flangeOD*.4,za-.018],[dv.flangeOD/2,za-.018],[dv.flangeOD/2,za],[rs+.03,za]],.003))}
 M.at(0,0,zp,m=>{m.lantern(dv.flangeOD/2,dv.lanternH);m.at(0,0,dv.lanternH,q=>q.gearbox(dv,mAng))});
 /* mechanical seal / stuffing box and drive end coupling in the lantern */
 M.set(MAT.zinc,GRP.drive,0).rev(fillet([[rs+.002,min(zr,za)],[rs*1.9,min(zr,za)],[rs*1.9,zp+.03],[rs*1.5,zp+.034],[rs*1.5,zp+.06],[rs+.002,zp+.06]],.003));
 const zg=zp+dv.lanternH,zm=zg+(dv.family==='bevel'?dv.gearH*.45+dv.motorD/2:dv.gearH+dv.motorH);
 L('gear',t_(dv.layout==='parallel'&&dv.family==='inline'?'Parallel-shaft gearbox':({bevel:'Bevel gearbox',planetary:'Planetary gearbox',inline:'Inline gearbox'})[dv.family]||'Gearbox'),9,[pol(dv.gearD*.5,mAng+PI*.6,zg+dv.gearH*.5),pol(dv.gearD*.5,mAng-PI*.6,zg+dv.gearH*.5)],GRP.drive,false);
 const mc=dv.family==='bevel'?pol(dv.gearD*.45+.12+dv.motorH*.6,mAng,zg+dv.gearH*.42+.024+dv.motorD*.5):dv.layout==='parallel'&&dv.family==='inline'?pol(max(dv.gearD*.35,dv.motorD*.52)+dv.gearD*.21,mAng,zg+dv.gearH+dv.motorH*.6):[0,0,zg+dv.gearH+dv.motorH*.6];L('motor',t_('Motor'),10,[mc],GRP.motor,false);
 L('lantern',t_('Lantern and seal'),5,[0,1,2,3].map(i=>pol(dv.flangeOD*.43,i*PI/2+PI/4,zp+dv.lanternH*.5)),GRP.drive,false);
 bounds.z1=max(zm,zr+1.1,Hs+hT+.6);
 /* ---- shaft ---- */
 zB=max(G.shaft.zBottom,head.z(0)+.03);const sT=min(G.shaft.zTop,zg+.03);M.set(MAT.polish,GRP.rotor,0).rev(fillet([[0,zB],[rs,zB],[rs,max(sT,zg+.02)],[0,max(sT,zg+.02)]],.004));
 const busy=z=>IM.some(I=>{const v=/anchor|ribbon|spiral/.test(I.key);if(!v)return abs(z-I.z)<(I.W||.2)*.5+rs*3;if(I.key==='anchor')return[.5,.92,.88].some(f=>abs(z-I.z-I.height*f)<rs*3.2);if(I.key==='ribbon'){const p=clamp(PI*I.D*Math.tan((I.pitchDeg||20)*D2R),I.D*.45,I.D*1.2),na=max(2,Math.round(I.height/p*2));for(let i=0;i<=na;i++)if(abs(z-I.z-I.height*i/na)<rs*2.8)return true;return false}
  const pit=I.pitchM||I.D*.532,sp=pit/2,lv=max(1,Math.floor((I.height-(I.armPitch||pit/4)*.5)/sp)),z0=max(.03,(I.height-(lv-1)*sp-pit/4)/2);for(let j=0;j<lv;j++)for(const o of[0,pit/4])if(abs(z-I.z-z0-j*sp-o)<rs*2.3+.02)return true;return false});
 const cz=[];let q=Hs-rs*4-.04;for(let i=0;i<20&&busy(q);i++)q-=.03;if(!busy(q)&&q>Hs*.6)cz.push(q);if(Hs-zB>3.2){const m=(Hs+zB)/2;let g=null;for(let i=0;i<60&&g===null;i++)for(const s of[1,-1])if(g===null&&!busy(m+s*i*.025))g=m+s*i*.025;if(g!==null&&(!cz.length||abs(g-cz[0])>.5))cz.push(g)}
 for(const z of cz)M.set(null,GRP.rotor,0).coupling(z,G.shaft.d);if(cz.length)L('coup',t_('Rigid coupling'),4,cz.map(z=>[0,0,z]),GRP.rotor,false);
 L('shaft',t_('Shaft')+' Ø'+mm(G.shaft.d),7,[[0,0,mix(zB,Hs,.63)]],GRP.rotor,false);
 }
 /* ---- impellers ---- */
 const NM={hydrofoil:'Hydrofoil',pbt:'Pitched blade turbine',rushton:'Rushton turbine',sawtooth:'Sawtooth disc',anchor:'Anchor',ribbon:'Double helical ribbon',curved2:'Double-angle curved blade',spiral:'Interrupted spiral ribbon',foam:'Foam breaker'};
 let li=0;IM.forEach((I,i)=>{const tall=/anchor|ribbon|spiral/.test(I.key),clear=max(.02,R0-I.D/2);M.set(MAT.polish,GRP.rotor,0).at(0,0,I.z,m=>m.rot((I.phaseDeg||0)*D2R,q=>q.impeller(I,{rs,R0,z:I.z,zb:zB,headZ:head.z,clear,scraper:hd>0&&!G.bottomBearing})));
  if(I.D/2>R0-.005)issues.push(I.key+' diameter reaches the shell');
  const B=G.baffles;if(B&&I.D/2>R0-B.gap-B.W+1e-4&&(tall?I.z+I.height:I.z+I.W/2)>B.z0&&I.z<B.z1)issues.push(I.key+' sweep crosses the baffles');
  const f=I.role==='foam';if(f||!li++)L(f?'foam':'imp',t_(NM[I.key]||I.key)+' Ø'+mm(I.D),f?6:10,[{rot:1,p:[I.D*.36,0,tall?I.z+I.height*.55:I.z]}],GRP.rotor,false)});
 /* ---- bottom bearing ---- */
 if(G.bottomBearing){const tall=IM.some(I=>/anchor|ribbon|spiral/.test(I.key)),bh=min(.1,rs*1.7),zc=max(G.bearingZ!=null?G.bearingZ:zB+bh*.1,head.z(0)+bh*.5+.01),bt=zc+bh*.5;M.set(MAT.polish,GRP.foot,CUT).rev(fillet([[rs*1.12,zc-bh*.5],[rs*1.75,zc-bh*.5],[rs*1.75,bt],[rs*1.12,bt]],.004));M.set(MAT.seal).ring(rs+.0015,rs*1.12-.0005,zc-bh*.46,bt+.004,.001);
  const room=zc-bh*.4-head.z(0);if(room>.05){let rf=rs*2.2;const s0=[rs*1.6,zc-bh*.05],wl=tall?.075:.055;for(let i=0;i<60;i++){rf+=.008;if(head.z(rf)>s0[1]-(rf-s0[0])*(tall?1.35:.95)||rf>R0*.55)break}
   for(let i=0;i<3;i++)M.rot((30+i*120)*D2R,m=>{const ze=head.z(rf),w=wl;m.set(MAT.polish).surf((u,v)=>{const x=mix(s0[0],rf,u),k=sstep(0,.28,u)*.0;return[x,(v-.5)*w,mix(s0[1],ze+.012,Math.pow(u,tall?1.05:1.35))]},16,2,.014);const sl=(head.z(rf+.01)-head.z(rf-.01))/.02;m.along([rf,0,ze+.006],norm([-sl,0,1]),q=>{q.ext(rrect(.1,.1,.008,2),.01,.002,-.004);q.set(MAT.zinc);for(const y of[-.034,.034])q.bolt(.0,y,.006,.01)},[0,1,0])});
   L('trip',t_('Tripod bearing'),5,[30,150,270].map(a=>pol((rs*1.6+rf)/2,a*D2R,mix(zc,head.z(rf),.45))),GRP.foot)}}
 /* ---- baffles ---- */
 const B=G.baffles;if(B){const r1=R0-B.gap,r0=r1-B.W,h=B.z1-B.z0,nb=max(2,Math.round(h/.66));for(const a of B.anglesDeg)M.rot(a*D2R,m=>{m.set(MAT.inner,GRP.baffle,CUT);
   if(B.inclDeg){/* folded support per the detail: plate inclined to the radius, radial strut, 40 mm lip */const g=B.inclDeg*D2R,cg=cos(g),sg=sin(g),yt=(B.W+B.gap)*sg,xt=R0-(B.W+B.gap)*cg,yw=-.0,X=(q)=>[R0-q*cg,q*sg];
    const p0=X(B.gap),p1=X(B.W+B.gap),nx=sg,ny=cg,th=.006;m.ext([[p0[0],p0[1]],[p1[0],p1[1]],[p1[0]-nx*th,p1[1]-ny*th],[p0[0]-nx*th,p0[1]-ny*th]],h,.001,B.z0);
    for(let i=0;i<=nb;i++){const z=mix(B.z0+.035,B.z1-.05,i/nb),q=X(-.004),ys=yt+.04,xs=sqrt(R0*R0-ys*ys)+.004;m.ext([[q[0],q[1]+.0005],[p1[0],p1[1]+.0005],[p1[0],ys],[xs,ys],[xs,ys-.006],[p1[0]+.006,ys-.006],[p1[0]+.006,p1[1]+.0035],[q[0],q[1]+.0065]],.06,.001,z-.03);m.set(MAT.zinc);for(const e of[.2,.75]){const k=X(B.gap+B.W*e);m.along([k[0]-nx*th,k[1]-ny*th,z],[-nx,-ny,0],w=>w.bolt(0,0,0,.01))}m.set(MAT.inner)}return}
   m.at((r0+r1)/2,0,B.z0,q=>q.ext(rect(B.W,.008,.0015),h,.0015));
   m.at(r0,-.004,B.z0,q=>q.ext([[0,.001],[.008,.001],[.008,-.026],[0,-.026]],h,.0015));
   for(let i=0;i<=nb;i++){const z=mix(B.z0+.05,B.z1-.05,i/nb),x0=r1-B.W*.42,x1=R0+tw*.4;for(const s of[-1,1])m.box((x0+x1)/2,s*.0075,z,x1-x0,.0068,.06,.0012);m.set(MAT.zinc);for(const e of[.1,.3])m.along([r1-B.W*e,-.011,z],[0,-1,0],q=>q.bolt(0,0,0,.01,.022));m.set(MAT.inner)}});
  L('baf',t_('Baffles')+' '+B.n+' x '+mm(B.W),8,B.anglesDeg.map(a=>pol(r0+B.W*.3,a*D2R,mix(B.z0,B.z1,.72))),GRP.baffle)}
 /* ---- legs ---- */
 if(G.legs&&G.legs.n){const w0=G.legs.w,wt=w0*1.35,mz=MW.filter(m=>m.at==='shell').map(m=>m.angleDeg);for(const a of G.legs.anglesDeg)M.rot(a*D2R,m=>{m.set(MAT.leg,GRP.shell,CUT);const c=.012,s=(z,x0,x1,w)=>[[x0+c,-w/2,z],[x1-c,-w/2,z],[x1,-w/2+c,z],[x1,w/2-c,z],[x1-c,w/2,z],[x0+c,w/2,z],[x0,w/2-c,z],[x0,-w/2+c,z]];
   const ri=z=>max(Ro-w0*.72,head.rAt(z+tw*1.4)+tw*.6),k=-min(.2,abs(ground)*.2),xo=Ro+w0*.5;
   m.loft([s(.4,Ro-.003,Ro+.05,wt*.96),s(0,Ro-.003,xo,wt),s(k*.4,ri(k*.4),xo+.004,wt),s(k,ri(k),xo+.004,wt*.98),s(ground+.018,max(Ro-w0*.4,ri(ground)),Ro+w0*.36,w0*.78)]);
   m.set(MAT.leg).rev(fillet([[Ro-.001,-.02<0?.0:0],[Ro+.007,0],[Ro+.007,.46],[Ro-.001,.46]],.002),{a0:-wt*.72/Ro,a1:wt*.72/Ro,seg:176});
   m.at((Ro-w0*.02),0,ground,q=>{q.ext(rrect(w0*1.35,w0*1.35,.012,2),.018,.003);q.set(MAT.zinc);for(const x of[-1,1])for(const y of[-1,1])q.bolt(x*w0*.53,y*w0*.53,.018,.016)})});
  if(!hd){M.set(MAT.beam,GRP.shell,CUT);for(const y of[-.55,-.18,.18,.55]){const l=sqrt(R0*R0*.93-(y*R0)**2);M.box(0,y*R0,-tw-.062,l*2,.07,.12,.004)}}
  L('leg',t_('Legs')+' '+G.legs.n+' '+t_('off'),3,G.legs.anglesDeg.map(a=>pol(Ro+w0*.4,a*D2R,ground*.55)),GRP.shell)}
 if(G.lugs&&G.lugs.n){const l=G.lugs;for(const a of l.anglesDeg)M.rot(a*D2R,m=>{m.set(MAT.leg,GRP.shell,CUT).rev(fillet([[Ro-.001,l.z-.03],[Ro+.008,l.z-.03],[Ro+.008,l.z+l.h+.02],[Ro-.001,l.z+l.h+.02]],.002),{a0:-l.w*.62/Ro,a1:l.w*.62/Ro,seg:176});
   m.box(Ro+l.proj/2+.002,0,l.z+.008,l.proj,l.w,.016,.003);for(const s of[-1,1])m.at(0,s*(l.w/2-.012)+.005,0,q=>q.ext([[Ro+.004,l.z+.015],[Ro+l.proj-.01,l.z+.015],[Ro+l.proj-.01,l.z+.05],[Ro+.06,l.z+l.h],[Ro+.004,l.z+l.h]],.01,.0015),[1,0,0],[0,0,1],[0,-1,0]);
   m.set(MAT.zinc);for(const s of[-1,1])m.bolt(Ro+l.proj*.62,s*l.w*.22,l.z+.016,.02,.016)});/* simple support steel so a bracket-hung tank does not float; indicative only */for(const a of l.anglesDeg)M.rot(a*D2R,m=>{const x=Ro+l.proj*.62,zb=l.z-.05,b=.16,H=zb-ground;m.set(MAT.leg,GRP.shell,CUT);m.box(x,0,ground+.01,.34,.34,.02,.003);for(const s of[-1,1])m.box(x+s*(b/2-.006),0,ground+.02+(H-.02)/2,.012,b,H-.02,.002);m.box(x,0,ground+.02+(H-.02)/2,b-.02,.009,H-.02,.001);m.box(x,0,zb-.004,.26,.3,.016,.002)});bounds.r=max(bounds.r,Ro+l.proj);L('lug',t_('Support lugs')+' '+l.n+' '+t_('off'),5,l.anglesDeg.map(a=>pol(Ro+l.proj*.7,a*D2R,l.z+.03)),GRP.shell)}
 /* ---- jacket, insulation, skirt, slab, anchors, ladder and landing ---- */
 const JK=G.jacket,jD=JK?max(JK.depth,JK.type==='dimple'?T*.006:0):0;
 function vesselExtras(){const D8=x=>x*D2R;
  if(JK){const z0=JK.z0,z1=JK.z1;M.set(MAT.polish,GRP.shell,CUT);
   if(JK.type==='dimple'){const p=JK.pitch,nc2=max(12,Math.round(TAU*Ro/p)),da=TAU/nc2,nr=max(2,Math.round((z1-z0)/(p*.866))),pz=(z1-z0)/nr,K=nc2*nr>4200?4:5;
    const hgt=(a,z)=>{let m=9;const j=Math.round((z-z0)/pz-.5);for(let q=j-1;q<=j+1;q++){if(q<0||q>=nr)continue;const o=q&1?.5:0,i=Math.round(a/da-o);for(let w=i-1;w<=i+1;w++)m=min(m,hyp((a/da-o-w)*da*Ro,z-z0-(q+.5)*pz))}const q=clamp((m/p-.09)/.42,0,1);return Math.pow(sin(q*PI/2),1.25)*sstep(0,.03,z-z0)*sstep(0,.03,z1-z)};
    const sheet=(A0,A1,off,sg)=>{const na=Math.round((A1-A0)/da*K),nz=nr*K,row=na+1,id=[];const R=(a,z)=>Ro+jD*hgt(a,z)+off,e=p*.09;for(let j=0;j<=nz;j++)for(let i=0;i<=na;i++){const a=A0+(A1-A0)*i/na,z=mix(z0,z1,j/nz),r=max(Ro+off*.0+.0004,R(a,z)),dr=(R(a+e/Ro,z)-R(a-e/Ro,z))/2/e,dz=(R(a,z+e)-R(a,z-e))/2/e,c=cos(a),s=sin(a),n=norm([c+s*dr,s-c*dr,-dz]);id.push(M.v([r*c,r*s,z],[n[0]*sg,n[1]*sg,n[2]*sg],[-s,c,0],a*Ro,z))}for(let j=0;j<nz;j++)for(let i=0;i<na;i++)M.quad(id[j*row+i],id[j*row+i+1],id[(j+1)*row+i+1],id[(j+1)*row+i])};
    M.set(MAT.leg);sheet(0,TAU,.0008,1);const q=da*3;for(const a of[0,PI,PI*1.5])sheet(Math.round(a/da)*da-q,Math.round(a/da)*da+q,-.0025,-1);
    M.set(MAT.weld);M.torus(Ro+.002,.006,z0,{k:8,seg:176});M.torus(Ro+.002,.006,z1,{k:8,seg:176})}
   else if(JK.type==='halfpipe'){const r=JK.depth,n=max(1,Math.round((z1-z0-2*r)/JK.pitch-.5))+.5,h=(z1-z0-2*r)/n,ea=r/Ro,A0=PI-ea,A1=PI+n*TAU+ea,S=Math.ceil(n*110),K=12,zc=a=>z0+r+(clamp(a,PI,PI+n*TAU)-PI)/TAU*h;
    const tubeH=(rad,sg)=>{const id=[];for(let i=0;i<=S;i++){const a=mix(A0,A1,i/S),c=cos(a),s=sin(a);for(let k=0;k<=K;k++){const f=PI*k/K,q=sin(f),w=-cos(f),R=max(Ro+.0004,Ro+rad*q);id.push(M.v([R*c,R*s,zc(a)+rad*w],[c*q*sg,s*q*sg,w*sg],[-s,c,0],a*Ro,f*rad))}}for(let i=0;i<S;i++)for(let k=0;k<K;k++)M.quad(id[i*(K+1)+k],id[(i+1)*(K+1)+k],id[(i+1)*(K+1)+k+1],id[i*(K+1)+k+1])};
    tubeH(r,1);tubeH(r-.004,-1);for(const[a,g]of[[A0,-1],[A1,1]]){const c=cos(a),s=sin(a),nn=[-s*g,c*g,0],o=M.v([Ro*c,Ro*s,zc(a)],nn,[0,0,1],0,0);let pv=-1;for(let k=0;k<=K;k++){const f=PI*k/K,R=Ro+r*sin(f),v=M.v([R*c,R*s,zc(a)-r*cos(f)],nn,[0,0,1],k*.01,0);if(k)M.tri(o,pv,v);pv=v}}
    M.set(MAT.weld);for(const e of[-1,1]){const p=[];for(let i=0;i<=S;i++){const a=mix(A0,A1,i/S);p.push(pol(Ro+.001,a,zc(a)+e*(r+.001)))}M.tube(p,.005,{seg:6})}}
   else{const Rj=Ro+JK.depth,w=.005,c=min(.06,JK.depth);M.set(MAT.shell).rev([[Ro+.0005,z0],[Rj,z0+c],[Rj,z1-c],[Ro+.0005,z1],[Ro+.0005,z1-w*1.6],[Rj-w,z1-c-w*.6],[Rj-w,z0+c+w*.6],[Ro+.0005,z0+w*1.6]],{crease:.9});M.set(MAT.weld);for(const[R,z]of[[Ro+.002,z0],[Ro+.002,z1],[Rj-.001,z0+c],[Rj-.001,z1-c]])M.torus(R,.006,z,{k:8,seg:176})}
   const va=[...[-66,-90,-40,150,30,100].map(D8)];L('jacket',t_(JK.name),9,va.map(a=>pol(Ro+jD,a,mix(z0,z1,.55))),GRP.shell)}
  if(G.insulation>0){const t=G.insulation,Rq=Ro+outer+(jD-(JK?JK.depth:0)),g=.0015,off=q=>out.map((p,i)=>{const a=out[max(0,i-1)],b=out[min(out.length-1,i+1)];let nx=b[1]-a[1],nz=-(b[0]-a[0]);const l=hyp(nx,nz)||1;nx/=l;nz/=l;if(nz>0){nx=-nx;nz=-nz}return i===0?[Ro+q,0]:[max(p[0]+abs(nx)*q,.0),p[1]+nz*q]});
   const zt=Hs-.05,flat=hd<=0,rin=(bot?fl(bot.dn).po/2:0)+.012,prof=(q,r1)=>{if(flat)return[[Ro+q,.03]];const a=off(q),i=a.findIndex(p=>p[0]<=rin+.01);if(i<1)return a;const u=a[i-1],w=a[i],f=(u[0]-rin)/((u[0]-w[0])||1);return a.slice(0,i).concat([[rin,u[1]+(w[1]-u[1])*f]])};
   /* window in the cladding so that the jacket or shell behind can be seen */const w0=D8(JK?-22:-30),w1=D8(JK?250:262);
   const A=prof(g),Bq=prof(Rq-Ro-.002),C=prof(Rq-Ro);
   const jin=JK?[[Ro+g,JK.z0-.02],[Ro+jD+.004,JK.z0-.01],[Ro+jD+.004,JK.z1+.01],[Ro+g,JK.z1+.02]]:[];
   M.set(MAT.wool,GRP.shell,CUT).rev([...A.slice().reverse(),...jin,[Ro+g,zt-.02],[Rq-.002,zt-.05],...Bq],{a0:w0,a1:w1,crease:.9});
   M.set(MAT.clad).rev([...C.slice().reverse(),[Rq,zt-.05],[Ro+g,zt],[Ro+g,zt-.004],[Rq-.0018,zt-.0535],...Bq.map(p=>[p[0]+.0002,p[1]])],{a0:w0,a1:w1,crease:.93});
   for(const z of ZC.slice(1,-1).concat(flat?[.09]:[.02],[zt-.09]))M.ring(Rq-.001,Rq+.0035,z-.012,z+.012,.001,{a0:w0+.002,a1:w1-.002});for(let i=1;i<5;i++){const a=mix(w0,w1,i/5);M.tube([pol(Rq,a,flat?.05:.03),pol(Rq,a,zt-.08)],.0045,{seg:6})}
   L('ins',t_('Insulation')+' '+mm(t),7,[w1-.02,w0+.02,2.6,.5].map(a=>pol(Rq,a,Hs*.72)),GRP.shell);bounds.r=max(bounds.r,Rq+.1)}
  if(SK){M.set(MAT.leg,GRP.shell,CUT|HOLE).rev([[Ro-tw,-SK.h+.02],[Ro,-SK.h+.02],[Ro,-.004],[Ro-tw,-.004]]);for(const o of SK.openings){const a=D8(o.angleDeg),r=o.dn/2000;holes.push([0,0,o.z,cos(a),sin(a),0,r,GRP.shell]);M.set(MAT.leg,GRP.shell,CUT|OUTSIDE).along([0,0,o.z],[cos(a),sin(a),0],m=>{const sg=Ro-sqrt(max(0,Ro*Ro-r*r));m.ring(r-.001,r+.009,Ro-sg-.015,Ro+.045,.002)});M.set(MAT.weld,null,CUT);const p=[];for(let i=0;i<=48;i++){const t=i/48*TAU,y=(r+.012)*cos(t),z=(r+.012)*sin(t);p.push([sqrt(max(0,Ro*Ro-y*y)),y,o.z+z])}M.rot(a,m=>m.tube(p,.006,{seg:8}))}
   M.set(MAT.leg,null,CUT).ring(Ro-.07,Ro+.1,-SK.h,-SK.h+.02,.003);L('skirt',t_('Support skirt')+' '+mm(SK.h),6,[-120,-150,150,30,-20].map(a=>pol(Ro,D8(a),-SK.h*.45)),GRP.shell)}
  if(G.slab&&pad){M.set(MAT.concrete,GRP.shell,CUT).rev(fillet([[0,ground],[Ro+.55,ground],[Ro+.55,-.012-tw],[0,-.012-tw]],.015,2));M.set(MAT.shell).ring(R0-.05,Ro+.06,-.012-tw+.0005,-.0005,.002);M.set(MAT.weld);M.torus(Ro+.003,.007,.002,{k:8,seg:176});L('slab',t_('Concrete slab'),4,[-110,-140,-60,140,40].map(a=>pol(Ro+.5,D8(a),-.02)),GRP.shell);bounds.r=max(bounds.r,Ro+.6)}
  const AN=G.anchors,zb0=SK?-SK.h+.02:0;if(AN&&AN.anglesDeg){for(const a of AN.anglesDeg)M.rot(D8(a),m=>{m.set(MAT.leg,GRP.shell,CUT);const h=.16,rb=Ro+.055;for(const s of[-1,1])m.at(0,s*.045+.004,0,q=>q.ext([[Ro+.001,zb0],[Ro+.09,zb0],[Ro+.09,zb0+h*.62],[Ro+.05,zb0+h],[Ro+.001,zb0+h]],.008,.001),[1,0,0],[0,0,1],[0,-1,0]);m.box(Ro+.046,0,zb0+h+.006,.09,.13,.012,.002);m.set(MAT.zinc).bolt(rb,0,zb0+h+.012,AN.d);m.cyl(AN.d/2,zb0-.02,zb0+h,0,{seg:12})});
   L('anc',t_('Anchor bolts')+' '+AN.n+' x M'+mm(AN.d),4,AN.anglesDeg.map(a=>pol(Ro+.09,D8(a),zb0+.12)),GRP.shell)}
  if(G.ladder&&G.ladderDeg!=null)ladder(D8(G.ladderDeg))}
 function ladder(aL){const Rs=Ro+outer,Rl=Rs+.2,arc=G.platformArc,zP=top==='flat'?Hs+tr:Hs-.03,zF=(G.slab?-.012-tw:ground),zT=zP+1.1,w=.2,pt=(r,y,z)=>[r*cos(aL)-y*sin(aL),r*sin(aL)+y*cos(aL),z];
  M.set(MAT.yellow,GRP.shell,CUT);M.rot(aL,m=>{for(const s of[-1,1]){m.box(Rl,s*w,(zF+zT)/2,.05,.011,zT-zF,.002);m.box(Rl,s*w,zF+.006,.1,.07,.012,.002);for(let z=zF+.6;z<zP-.05;z+=Math.max(1.2,(zP-zF-.9)/Math.max(1,Math.round((zP-zF-.9)/1.6)))){if(z<.02&&!SK)continue;m.box((Ro+Rl)/2,s*w,z,Rl-Ro+.01,.009,.05,.001)}}const n=Math.round((zP-zF)/.28);for(let i=1;i<=n;i++){const z=zF+(zP-zF)*i/n-(i===n?.004:0);m.along([Rl,-w,z],[0,1,0],q=>q.cyl(.0115,0,2*w,0,{seg:12}))}
   /* through or side step at the top */
   for(const s of[-1,1])if(!arc){m.tube([[Rl,s*w,zT-.02],[Rl,s*w,zT],[Rl-.5,s*w,zT],[Rl-.5,s*w,zP+.02]].map(p=>p),.0165,{seg:12,bend:.08})}});
  /* safety cage */
  if(zP-zF>3){const r=.36,cx=Rl+r*.55,hoop=(z,k0,k1)=>{M.surf((u,v)=>{const f=mix(k0,k1,u),q=cg(f,z);return[q[0],q[1],z+(v-.5)*.05]},24,1,.006)},cg=(f,z)=>{/* f from -1 (one stile) to 1 (other stile) */const b=f*2.42,x=cx+r*cos(b),y=r*sin(b);return pt(abs(f)>.999?Rl:x,abs(f)>.999?Math.sign(f)*w:y,z)};
   const z0=zF+2.3,nh=max(1,Math.round((zP-z0)/.95)),sd=arc?Math.sign(((arc.a1-arc.a0+540)%360)-180):0;for(let i=0;i<=nh;i++)hoop(mix(z0,zP-.08,i/nh),-1,1);const kp=arc?[sd>0?-1:-.12,sd>0?.12:1]:[-1,1];hoop(zT-.03,...kp);hoop(zP+.55,...kp);
   for(const f of[-.8,-.42,0,.42,.8]){const up=f>=kp[0]&&f<=kp[1],q0=cg(f,z0-.02),q1=cg(f,up?zT:zP-.06);M.tube([q0,q1],.009,{seg:6})}bounds.r=max(bounds.r,cx+r+.05);bounds.z1=max(bounds.z1,zT)}
  L('lad',t_('Access ladder'),6,[pt(Rl,w,mix(zF,zP,.4)),pt(Rl,-w,mix(zF,zP,.55))],GRP.shell);bounds.r=max(bounds.r,Rl+.1);
  if(arc){const lo=min(arc.a0,arc.a1)*D2R,hi=max(arc.a0,arc.a1)*D2R,near=arc.a0*D2R,far=arc.a1*D2R,r0=Rs+.02,r1=Rs+arc.w,O={a0:lo,a1:hi},pa=(r,a,z)=>pol(r,a,z),gz=zP;
   M.set(MAT.leg);M.rev([[r0,gz-.07],[r0+.008,gz-.07],[r0+.008,gz],[r0,gz]],O);M.rev([[r1-.008,gz-.07],[r1,gz-.07],[r1,gz],[r1-.008,gz]],O);for(const a of[lo+.004/r1,hi-.004/r1])M.rot(a,m=>m.box((r0+r1)/2,0,gz-.035,r1-r0,.008,.07,.001));
   const nb=Math.round((hi-lo)*r1/.034);M.set(MAT.zinc);for(let i=1;i<nb;i++)M.rot(mix(lo,hi,i/nb),m=>m.box((r0+r1)/2,0,gz-.016,r1-r0-.016,.0035,.03,.0005));for(let r=r0+.06;r<r1-.02;r+=.1)M.rev([[r-.0025,gz-.006],[r+.0025,gz-.006],[r+.0025,gz],[r-.0025,gz]],O);
   M.set(MAT.leg);for(const f of[.1,.9])M.rot(mix(lo,hi,f),m=>{m.box((Ro+r1)/2,0,gz-.1,r1-Ro-.02,.06,.06,.003);m.along([Ro+.003,0,gz-.62],norm([r1-.08-Ro,0,.5]),q=>q.ext(rrect(.05,.05,.004,2),hyp(r1-.08-Ro,.5),.001,0));m.box(Ro+.006,0,gz-.62,.012,.14,.16,.002)});
   M.set(MAT.yellow);const rp=.0215,h=1.1,re=r1-.025,rail=(z,r)=>{const p=[pa(r0+.06,far,z)];const N=18;const s=Math.sign(far-near)||1,ia=far-s*.03/re;p.push(pa(re-.02,far-s*.022/re,z));for(let i=0;i<=N;i++)p.push(pa(re,mix(ia,near+s*.02/re,i/N),z));M.tube(p,r,{seg:12})};rail(gz+h,rp);rail(gz+h*.52,rp*.8);
   const s=Math.sign(far-near)||1;for(const[r,a]of[[r0+.06,far-s*.022/re],[re,far-s*.03/re],[re,(near+far)/2],[re,near+s*.03/re]]){M.tube([pa(r,a,gz-.06),pa(r,a,gz+h)],rp,{seg:12});M.at(...pa(r,a,gz+h),m=>m.sphere(rp*1.1,0,8))}
   M.rev([[re+.018,gz],[re+.022,gz],[re+.022,gz+.1],[re+.018,gz+.1]],O);M.rot(far-s*.006/re,m=>m.box((r0+r1)/2,0,gz+.05,r1-r0-.04,.005,.1,.001));
   L('plat',t_('Landing platform'),6,[pa(re,(lo+hi)/2,gz+.1),pa(re,far,gz+h*.6)],GRP.shell);bounds.r=max(bounds.r,r1+.05);bounds.z1=max(bounds.z1,gz+h+.05)}}
 /* ---- nozzles ---- */
 const roofWeld=(r0,a,r)=>{const cx=r0*cos(a),cy=r0*sin(a),p=[];for(let i=0;i<=36;i++){const q=i/36*TAU,x=cx+(r+.001)*cos(q),y=cy+(r+.001)*sin(q);p.push([x,y,topZ(hyp(x,y))+tr+.002])}M.set(MAT.weld,GRP.roof,CUT).tube(p,.006,{seg:8})};
 let outZ=-hd;const feet=G.legs&&G.legs.n?G.legs.anglesDeg.map(a=>pol(Ro-.02,a*D2R,0)):[];
 for(const n of NZ){const a=n.angleDeg*D2R,sv=n.service||'',f=fl(n.dn),nm=n.tag+' '+t_(sv)+' DN'+n.dn;
  if(n.at==='bottom'){const z=head.z(n.r);M.set(MAT.polish,GRP.shell,CUT).at(n.r*cos(a),n.r*sin(a),z,m=>{const h=m.nozzle(n.dn,.0,.16,{wz:tw+.004,mate:false})},[1,0,0],[0,-1,0],[0,0,-1]);outZ=min(outZ,z-.16);L(n.tag,nm,6,[[n.r*cos(a)+f.od*.46,n.r*sin(a),z-.15],[n.r*cos(a)-f.od*.46,n.r*sin(a),z-.15]],GRP.shell,false);if(SK)labels[labels.length-1].hid=true;continue}
  if(n.at==='top'){const zt=topZ(n.r)+tr;holes.push([n.r*cos(a),n.r*sin(a),zt,0,0,1,f.po/2-.002,GRP.roof]);if(top!=='flat')roofWeld(n.r,a,f.po/2);
   M.set(MAT.polish,GRP.roof,CUT).at(n.r*cos(a),n.r*sin(a),zt,m=>m.rot(a,q=>{const lo=top==='dished'?-.09:top==='cone'?-.03-f.po/2*tcT:-.03,sl=top==='flat';let zl=.16;
    if(/overflow/i.test(sv)){const h=q.nozzle(n.dn,lo,.12,{mate:true,weld:sl}),r=f.po/2,xo=Ro+outer+r+.06-n.r,ze=max(.25,ground+.45)-zt;const ob=[...MW.filter(m=>m.at==='shell').map(m=>[m.angleDeg,m.dn/2000+.14]),...(G.legs?G.legs.anglesDeg:[]).map(g=>[g,G.legs.w*.95]),...(G.lugs?G.lugs.anglesDeg:[]).map(g=>[g,G.lugs.w*.62]),...NZ.filter(m=>m.at==='shell').map(m=>[m.angleDeg,.09])],free=e=>min(...ob.map(([g,w])=>abs(((n.angleDeg+e-g+540)%360)-180)*D2R*Ro-w-r),.05);
     /* swing the drop pipe sideways when a manway, leg, bracket or nozzle is in its way */
     let dv2=n.dropDeg!=null?(n.dropDeg-n.angleDeg+540)%360-180:0;if(n.dropDeg==null&&ob.length&&free(0)<0)for(let e=2,b=free(0);e<=44;e+=2)for(const s of[1,-1]){const f=free(s*e);if(f>b+1e-6){b=f;dv2=s*e}}
     const Rp=Ro+outer+r+.06,e2=dv2*D2R,px=Rp*cos(e2)-n.r,py=Rp*sin(e2),ux=cos(e2),uy=sin(e2);q.tube([[0,0,h-.002],[0,0,h+.17],[px,py,h+.17],[px,py,ze],[px+.07*ux,py+.07*uy,ze-.1]],r,{ri:r-.004,bend:r*2.4});q.at(-n.r,0,0,j=>j.rot(e2,k=>{for(const z of[Hs*.75,Hs*.35])k.box((Rp-r+Ro)/2,0,z-zt,Rp-r-Ro+.012,.05,.012,.002).at(Rp,0,z-zt,w=>w.ring(r+.0005,r+.007,-.025,.025,.001))}));bounds.r=max(bounds.r,Ro+outer+r*2+.12);L(n.tag,nm,6,[pol(Rp+r,a+e2,Hs*.7)],GRP.roof);return}
    if(/vent/i.test(sv)){const h=q.nozzle(n.dn,lo,.13,{mate:true,weld:sl}),r=f.po/2,rb2=r*2.6,p=[[0,0,h-.002],[0,0,h+.09]];for(let i=1;i<=18;i++){const t=PI*i/18;p.push([rb2*(1-cos(t)),0,h+.09+rb2*sin(t)])}p.push([rb2*2,0,h+.03]);q.tube(p,r,{ri:r-.004});q.weld(r,h);q.set(MAT.zinc).at(rb2*2,0,h+.03,w=>w.ring(r-.004,r+.006,-.004,.012,.002));zl=h+.1+rb2}
    else if(/level|radar/i.test(sv)){const h=q.nozzle(n.dn,lo,.12,{weld:sl});q.set(MAT.polish).cyl(f.od/2,h+.002,h+f.t,.002);q.instrument(h+f.t);zl=h+.2}
    else if(/press|relief|temp|sample|switch|high/i.test(sv)&&n.dn<=50){const h=q.nozzle(n.dn,lo,.12,{weld:sl});q.instrument(h);zl=h+.15}
    else{q.nozzle(n.dn,lo,.16,{weld:sl});if(n.dip!=null){/* a dip pipe never enters the sweep of a wall-scraping impeller */const L1=max(.2,zt-max(n.dip,tallTop+.12)),r=f.po/2,x=min(.16,R0-n.r-.14);q.tube([[0,0,-.02],[0,0,-L1+.2],[x,0,-L1]],r-.0045,{ri:r-.0085,bend:.18})}}
    L(n.tag,nm,/vent|inlet/i.test(sv)?7:5,[[n.r*cos(a),n.r*sin(a),zt+zl]],GRP.roof)}));continue}
  /* shell nozzle, local z radial outward */
  const jk=n.jacket;if(!jk)holes.push([0,0,n.z,cos(a),sin(a),0,f.po/2-.002,GRP.shell]);const d=[cos(a),sin(a),0],p0=[0,0,n.z];
  M.set(MAT.polish,GRP.shell,CUT|OUTSIDE).along(p0,d,m=>{const h=m.nozzle(n.dn,jk?Ro+jD*.35:R0-.03,Ro+outer+.12,{wz:jk?Ro+jD:Ro+.001,mate:/overflow/i.test(sv),bolts:!/overflow/i.test(sv)});m.set(null,null,CUT);
   if(!jk&&/sample/i.test(sv)){/* small ball valve with lever and spout */const z=h+.002;m.set(MAT.polish).cyl(f.od/2,z,z+f.t,.002);m.cyl(.017,z+f.t,z+.05,.002);m.along([0,0,z+.07],[0,0,1],q=>{q.hex(.044,.044,-.022);q.cyl(.014,.02,.05,.002)});m.along([-0,0,z+.07],m.M?[1,0,0]:[1,0,0],q=>{q.set(MAT.zinc).cyl(.007,.018,.05,.001)});m.set(MAT.black).box(.053,.0,z+.105,.007,.02,.1,.002);m.set(MAT.polish).tube([[0,0,z+.115],[0,0,z+.15],[-.05,0,z+.165]],.0105,{ri:.008,bend:.03})}
   else if(!jk&&/temp|press|level|switch|ph|cond/i.test(sv)){m.set(MAT.polish).cyl(f.od/2,h+.002,h+f.t,.002);m.instrument(h+f.t);const sw=sweepAt(n.z);m.set(MAT.polish).cyl(.007,max(R0-.16,sw?sw+.03:0),h,.003,{seg:14})}});
  if(/overflow/i.test(sv)){const r=f.po/2,h=Ro+outer+.122+f.t,x=h+r*2.4+.02,zE=ground+.28;M.set(MAT.polish,GRP.shell,CUT).rot(a,m=>{m.tube([[h-.002,0,n.z],[x,0,n.z],[x,0,zE],[x+.07,0,zE-.1]],r,{ri:r-.004,bend:r*2.2});for(const z of[Hs*.62,Hs*.2])m.box((Ro+x-r)/2,0,z,x-r-Ro+.012,.05,.012,.002).at(x,0,z,q=>q.ring(r+.0005,r+.007,-.025,.025,.001))});L(n.tag,nm,6,[pol(x+r,a,Hs*.7)],GRP.shell);bounds.r=max(bounds.r,x+r+.03)}
  else L(n.tag,nm,jk?6:4,[pol(Ro+outer+(jk?.13:.24),a,n.z)],GRP.shell);bounds.r=max(bounds.r,Ro+outer+.2)}
 /* ---- manways ---- */
 const rBl=(G.impellers||[]).reduce((q,x)=>max(q,(x.D||0)/2),0); /* the neck of a side manway ends flush near a blade that runs close to the wall */
 for(const n of MW){const a=n.angleDeg*D2R,r=n.dn/2000,tx=n.tag+' '+t_('Manway')+' DN'+n.dn;
  if(n.at==='top'){const zt=topZ(n.r)+tr;holes.push([n.r*cos(a),n.r*sin(a),zt,0,0,1,r+.003,GRP.roof]);M.set(MAT.shell,GRP.roof,CUT).at(n.r*cos(a),n.r*sin(a),zt,m=>m.rot(a+PI,q=>{q.manway(n.dn,top==='dished'?-.12:-.012-r*tcT,.17,GRP.roof);if(top==='flat')q.weld(r+.006,0)}));if(top!=='flat')roofWeld(n.r,a,r+.006);L(n.tag,tx,8,[[n.r*cos(a),n.r*sin(a),zt+.24]],GRP.roof)}
  else{holes.push([0,0,n.z,cos(a),sin(a),0,r+.003,GRP.shell]);const sg=R0-sqrt(max(0,R0*R0-r*r));M.set(MAT.shell,GRP.shell,CUT|OUTSIDE).along([0,0,n.z],[cos(a),sin(a),0],m=>m.manway(n.dn,max(R0-sg-.02,min(R0-.005,rBl+.012)),Ro+outer+.1,GRP.door),[-sin(a),cos(a),0]);
   /* collar weld follows the shell */
   const p=[];for(let i=0;i<=60;i++){const t=i/60*TAU,y=(r+.008)*cos(t),z=(r+.008)*sin(t);p.push([sqrt(max(0,Ro*Ro-y*y)),y,n.z+z])}M.set(MAT.weld,GRP.shell,CUT).rot(a,m=>m.tube(p,.007,{seg:8}));
   L(n.tag,tx,8,[pol(Ro+outer+.2,a,n.z+r*.6)],GRP.door);bounds.r=max(bounds.r,Ro+outer+.28)}}
 /* ---- CIP ring, drops and spray balls ---- */
 if(SP.length){const rr=G.headerR||R0-.125,pr2=.0213,zc=top==='dished'?topZ(max(...SP.map(s=>s.r)))+.2:top==='cone'?topZ(rr)+tr+.11:zr+max(bH,.08)+.05;M.set(MAT.polish,GRP.roof,CUT).torus(rr,pr2,zc,{k:14,seg:150});
  for(const s of SP){const a=s.angleDeg*D2R;holes.push([s.r*cos(a),s.r*sin(a),topZ(s.r),0,0,1,.013,GRP.roof]);M.set(MAT.polish).rot(a,m=>{const inward=s.r<rr-.05;m.tube(inward?[[rr,0,zc],[s.r,0,zc],[s.r,0,s.z+.03]]:[[s.r,0,zc],[s.r,0,s.z+.03]],.0165,{ri:.0135,bend:.05});m.at(s.r,0,0,q=>{q.set(MAT.polish);q.ring(.0165,.03,topZ(s.r)+tr,topZ(s.r)+tr+.014,.002);q.cyl(.021,s.z+.02,s.z+.065,.003);q.set(MAT.zinc).along([-.028,0,s.z+.045],[1,0,0],w=>w.cyl(.0035,0,.056,.001,{seg:8}));q.set(MAT.spray).sphere(.037,s.z-.012,16)})})}
  /* supports and inlet flange */
  const ga=((MW.find(m=>m.at==='top')||{angleDeg:90}).angleDeg+180)*D2R;for(let i=0;i<6;i++){const a=ga+.35+i*PI/3,zz=top==='dished'||top==='cone'?topZ(rr)+tr:zr;M.set(MAT.leg).rot(a,m=>{m.box(rr,0,(zz+zc-pr2)/2,.03,.006,zc-pr2-zz+.004,.001);m.box(rr,0,zc-pr2-.002,.05,.03,.005,.001)})}
  M.set(MAT.polish).rot(ga+.75,m=>{m.tube([[rr,0,zc],[rr,0,zc+.16]],pr2,{ri:.018});m.at(rr,0,zc,q=>q.nozzle(40,.1,.18,{weld:false}))});
  L('spray',t_('Spray balls')+' '+SP.length+' '+t_('off'),6,SP.map(s=>pol(s.r,s.angleDeg*D2R,s.z)),GRP.roof)}
 /* ---- handrail with access gap opposite the drive motor side ---- */
 if(top==='flat'&&G.platform!==false){bounds.z1=max(bounds.z1,zr+1.1);const rr=R0-.035,h=1.05,rp=.0215,a0=((G.ladderDeg!=null?G.ladderDeg:93)+25)*D2R,span=TAU-50*D2R,np=max(5,Math.round(span*rr/1.05)),zz=zr;M.set(MAT.yellow,GRP.roof,CUT);const arc=(z,r)=>{const p=[];const N=Math.ceil(span/TAU*120);for(let i=0;i<=N;i++)p.push(pol(rr,a0+span*i/N,z));M.tube(p,r,{seg:14})};arc(zz+h,rp);arc(zz+h*.52,rp*.8);
  for(let i=0;i<=np;i++){const a=a0+span*i/np;M.tube([pol(rr,a,zz+.004),pol(rr,a,zz+h)],rp,{seg:14});M.rot(a,m=>m.at(rr,0,zz,q=>{q.set(MAT.yellow).ext(rrect(.055,.1,.006,2),.01,.001);q.set(MAT.zinc);for(const y of[-.036,.036])q.bolt(0,y,.01,.01)}));M.at(...pol(rr,a,zz+h),m=>m.sphere(rp*1.12,0,8))}}
 vesselExtras();
 bounds.z0=ground;
 /* drawn-but-clashing baffles: appended last, rendered only as an optional ghost */
 const no=M.ni,CB=G.clashBaffles;if(CB)for(const a of CB.anglesDeg)M.rot(a*D2R,m=>m.set(MAT.inner,GRP.baffle,0).box((CB.rIn+CB.rOut)/2,0,(CB.z0+CB.z1)/2,CB.rOut-CB.rIn,.01,CB.z1-CB.z0,.001));
 /* pack: pos f32x3, normal i16x4, tangent i16x4, uv f32x2, ids u8x4 = 40 bytes */
 const S=40,buf=new ArrayBuffer(M.nv*S),F=new Float32Array(buf),H=new Int16Array(buf),U=new Uint8Array(buf),V=M.V,A=M.A;
 for(let i=0;i<M.nv;i++){const k=i*11,f=i*10,s=i*20;F[f]=V[k];F[f+1]=V[k+1];F[f+2]=V[k+2];for(let j=0;j<3;j++){H[s+6+j]=clamp(V[k+3+j],-1,1)*32767;H[s+10+j]=clamp(V[k+6+j],-1,1)*32767}F[f+7]=V[k+9];F[f+8]=V[k+10];for(let j=0;j<4;j++)U[i*S+36+j]=A[i*4+j]}
 const ex=Hs*.34;return{vb:buf,ib:M.I.slice(0,M.ni),nv:M.nv,agit:ag,ni:no,nGhost:M.ni-no,stride:S,labels,holes,issues,bounds,ground,feet,R0,Ro,topDepth:hT,motorAng:mAng,
  explode:[[0,0,0],[0,0,ex],[0,0,ex*1.75],ag&&dv.family==='bevel'?[cos(mAng)*T*.2,sin(mAng)*T*.2,ex*1.75]:[0,0,ex*2.15],[0,0,ex*.5],[0,0,0],...[MW.find(m=>m.at==='shell')||{angleDeg:0}].map(m=>[cos(m.angleDeg*D2R)*T*.22,sin(m.angleDeg*D2R)*T*.22,0]),[0,0,0]]}}
APP.geom3d={Mesh,MAT,GRP,build,headFns,flange:fl,fillet,bend};
})(typeof window!=='undefined'?window:globalThis);
