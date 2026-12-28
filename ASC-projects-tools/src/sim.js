/* SIM module - live axisymmetric (r-z) Navier-Stokes with swirl + dye transport.
   Method, sources and limits: docs/sim-notes.md. Screening estimate, not validated CFD. */
(function(root){
'use strict';
/* ===================================================================== SOLVER CORE (pure, runs in worker / node) */
function simCore(){
  const PI=Math.PI, clamp=(x,a,b)=>x<a?a:x>b?b:x;
  /* inner surface of the bottom head: z of the vessel bottom at radius r */
  function bottomZ(g,r){
    const R=g.T/2,h=g.headDepth||0; r=Math.min(Math.abs(r),R);
    if(g.bottom==='flat'||h<=0)return 0;
    if(g.bottom==='cone')return -h*(1-r/R);
    if(Math.abs(h/g.T-.1935)<.02){ // torispherical, crown = T, knuckle = 0.1T, scaled to the stated depth
      const T=g.T,rk=.1*T,rc=T,xk=R-rk,sinA=xk/(rc-rk),xj=rc*sinA,cosA=Math.sqrt(1-sinA*sinA),d0=rc-(rc-rk)*cosA; // crown depth, knuckle centre at z=0
      const d=r<=xj?d0-(rc-Math.sqrt(rc*rc-r*r)):Math.sqrt(Math.max(0,rk*rk-(r-xk)*(r-xk)));
      return -d*h/d0;
    }
    return -h*Math.sqrt(Math.max(0,1-r*r/(R*R)));
  }
  const CLOSE={anchor:1,ribbon:1,spiral:1},RADIAL={rushton:1,sawtooth:1};
  /* +1 = up, -1 = down, 0 = no axial pumping, always AT the impeller (for ribbons that is at the wall) */
  function pumpSign(R,im,override){
    const s=String((override&&override!=='spec'?override:'')||im.pump||im.pumping||im.dir||(R.imp&&(R.imp.pump||R.imp.pumping))||'').toLowerCase();
    if(RADIAL[im.key])return 0;
    const up=s.indexOf('up')===0||s==='1', dn=s.indexOf('down')===0||s==='-1';
    if(im.key==='anchor'&&!(up||dn)&&!(im.pitchDeg>0&&im.pitchDeg<80))return 0;
    return up?1:-1;
  }
  function create(R,opt){
    opt=opt||{};
    const g=R.geom,inp=R.input||{},rho=inp.rho||1000,N=Math.max(R.N||1,1e-3),Om=2*PI*N,Rad=g.T/2;
    const zMin=-(g.bottom==='flat'?0:(g.headDepth||0)),zMax=g.liquidZ,H=zMax-zMin;
    const nr=opt.nr||64,dr=Rad/nr,nz=opt.nz||clamp(Math.round(H/dr),nr,2*nr),dz=H/nz,n=nr*nz;
    const rc=new Float64Array(nr),rf=new Float64Array(nr+1);for(let i=0;i<nr;i++)rc[i]=(i+.5)*dr;for(let i=0;i<=nr;i++)rf[i]=i*dr;
    const zc=j=>zMin+(j+.5)*dz;
    /* mask: 0 fluid, 1 vessel, 2 shaft (rotates) */
    const S=new Uint8Array(n),rs=(g.shaft?g.shaft.d:0)/2,zsb=g.shaft?g.shaft.zBottom:1e9;
    const nsh=g.shaft?Math.max(1,Math.round(rs/dr)):0;
    for(let j=0;j<nz;j++)for(let i=0;i<nr;i++){const k=j*nr+i;if(zc(j)<bottomZ(g,rc[i]))S[k]=1;else if(i<nsh&&zc(j)>zsb)S[k]=2;}
    const vol=new Float64Array(n);let V=0;for(let j=0;j<nz;j++)for(let i=0;i<nr;i++){const k=j*nr+i;vol[k]=2*PI*rc[i]*dr*dz;if(!S[k])V+=vol[k];}
    /* distance to nearest wall (cheap two-pass chamfer) */
    const dist=new Float64Array(n);{
      const dd=Math.hypot(dr,dz),at=(i,j)=>i>=nr||j<0?0:i<0||j>=nz?1e9:dist[j*nr+i];
      for(let k=0;k<n;k++)dist[k]=S[k]?0:1e9;
      for(let p=0;p<2;p++){
        for(let j=0;j<nz;j++)for(let i=nr-1;i>=0;i--){const k=j*nr+i;if(!S[k])dist[k]=Math.min(dist[k],i===nr-1?dr/2:at(i+1,j)+dr,j===0?dz/2:at(i,j-1)+dz,at(i+1,j-1)+dd,at(i-1,j-1)+dd);}
        for(let j=nz-1;j>=0;j--)for(let i=0;i<nr;i++){const k=j*nr+i;if(!S[k])dist[k]=Math.min(dist[k],at(i-1,j)+dr,at(i,j+1)+dz,at(i-1,j+1)+dd,at(i+1,j+1)+dd);}
      }
    }
    /* open faces */
    const nr1=nr+1,oR=new Uint8Array(nr1*nz),oZ=new Uint8Array(nr*(nz+1));
    for(let j=0;j<nz;j++)for(let i=1;i<nr;i++)oR[j*nr1+i]=(!S[j*nr+i]&&!S[j*nr+i-1])?1:0;
    for(let j=1;j<nz;j++)for(let i=0;i<nr;i++)oZ[j*nr+i]=(!S[j*nr+i]&&!S[(j-1)*nr+i])?1:0;
    const ur=new Float64Array(nr1*nz),uz=new Float64Array(nr*(nz+1)),om=new Float64Array(n),c=new Float64Array(n);
    const nu=new Float64Array(n),nut=new Float64Array(n),gam=new Float64Array(n),Dc=new Float64Array(n);
    const t1=new Float64Array(nr1*nz),t2=new Float64Array(nr*(nz+1)),t3=new Float64Array(n),FR=new Float64Array(nr1*(nz+1)),FZ=new Float64Array(nr1*(nz+1));
    for(let k=0;k<n;k++)if(S[k]===2)om[k]=Om;

    /* ---- pressure: exact banded Cholesky, factored once (bandwidth nr) */
    const w=nr,w1=w+1,LB=new Float64Array(n*w1),idg=new Float64Array(n),rhs=new Float64Array(n);
    (function factor(){
      let pinned=false;const cz=i=>rc[i]*dr/dz;
      for(let k=0;k<n;k++){
        const j=(k/nr)|0,i=k-j*nr,b=k*w1;
        if(S[k]){LB[b+w]=1;idg[k]=1;continue;}
        let d=0;
        if(i>0&&oR[j*nr1+i]){const a=rf[i]*dz/dr;d+=a;LB[b+w-1]=-a;}
        if(i<nr-1&&oR[j*nr1+i+1])d+=rf[i+1]*dz/dr;
        if(j>0&&oZ[k]){d+=cz(i);LB[b]-=cz(i);}
        if(j<nz-1&&oZ[k+nr])d+=cz(i);
        if(d===0)d=1;
        if(!pinned){d*=1.0001;pinned=true;}
        LB[b+w]=d;
      }
      for(let k=0;k<n;k++){
        const b=k*w1,lo=Math.max(0,k-w);let first=-1;
        for(let q=lo;q<k;q++){
          const bq=q*w1;let s=LB[b+q-k+w];
          if(first<0){if(s===0)continue;first=q;}
          const m0=Math.max(first,q-w,0);
          for(let m=m0;m<q;m++)s-=LB[b+m-k+w]*LB[bq+m-q+w];
          LB[b+q-k+w]=s*idg[q];
        }
        let s=LB[b+w];for(let m=lo;m<k;m++){const v=LB[b+m-k+w];s-=v*v;}
        s=Math.sqrt(s);LB[b+w]=s;idg[k]=1/s;
      }
    })();
    function project(){
      for(let j=0;j<nz;j++)for(let i=0;i<nr;i++){const k=j*nr+i;
        rhs[k]=S[k]?0:-((rf[i+1]*ur[j*nr1+i+1]-rf[i]*ur[j*nr1+i])*dz+rc[i]*dr*(uz[k+nr]-uz[k]));}
      for(let k=0;k<n;k++){const b=k*w1+w-k;let s=rhs[k];for(let m=k>w?k-w:0;m<k;m++)s-=LB[b+m]*rhs[m];rhs[k]=s*idg[k];}
      for(let k=n-1;k>=0;k--){const b=k*w1+w-k,x=rhs[k]*=idg[k];if(x!==0)for(let m=k>w?k-w:0;m<k;m++)rhs[m]-=LB[b+m]*x;}
      for(let j=0;j<nz;j++)for(let i=1;i<nr;i++){const f=j*nr1+i;if(oR[f])ur[f]-=(rhs[j*nr+i]-rhs[j*nr+i-1])/dr;else ur[f]=0;}
      for(let j=1;j<nz;j++)for(let i=0;i<nr;i++){const k=j*nr+i;if(oZ[k])uz[k]-=(rhs[k]-rhs[k-nr])/dz;else uz[k]=0;}
    }
    function divergence(){let m=0,s=0,u=1e-12;
      for(let j=0;j<nz;j++)for(let i=0;i<nr;i++){const k=j*nr+i;if(S[k])continue;
        const d=Math.abs((rf[i+1]*ur[j*nr1+i+1]-rf[i]*ur[j*nr1+i])/(rc[i]*dr)+(uz[k+nr]-uz[k])/dz);if(d>m)m=d;s+=d*vol[k];
        u=Math.max(u,Math.abs(uz[k]),Math.abs(ur[j*nr1+i]));}
      return{max:m,mean:s/V,rel:m*Math.min(dr,dz)/u};}

    /* ---- impellers as momentum sources in their swept volumes */
    const mains=(g.impellers||[]).filter(m=>m.role!=='foam'&&m.key!=='foam'&&m.z<zMax);
    const Nq=(R.turnover&&R.turnover.Nq>0)?R.turnover.Nq:.5,tq=(R.torque||1)/Math.max(1,mains.length);
    const imps=mains.map(im=>{
      const Ri=Math.min(im.D/2,Rad-dr),close=!!CLOSE[im.key],W=im.W||.15*im.D,sg=pumpSign(R,im,opt.pump),cells=[],fr=[],fz=[];
      let z0,z1,r0;
      if(close){z0=im.z;z1=Math.min(zMax-.02*H,im.z+(im.height||H*.8));r0=Ri-W;}
      else{const h=Math.max(im.height||W,2*dz);z0=im.z-h/2;z1=im.z+h/2;r0=Math.max(rs,.1*im.D/2);}
      const cov=(a,b,lo,hi)=>clamp((Math.min(b,hi)-Math.max(a,lo))/(b-a),0,1);
      const armH=close?Math.max(1.5*dz,.6*W):0;
      for(let j=0;j<nz;j++)for(let i=0;i<nr;i++){const k=j*nr+i;if(S[k])continue;
        const cz=cov(zc(j)-dz/2,zc(j)+dz/2,z0,z1),cr=cov(rf[i],rf[i+1],r0,Ri);let wt=cz*cr;
        if(close){ // horizontal member that follows the head (anchor) or support arms: drag only
          const arm=im.key==='anchor'?cov(zc(j)-dz/2,zc(j)+dz/2,Math.max(bottomZ(g,rc[i])+Math.max(.02*g.T,dz),z0-1e9),Math.max(bottomZ(g,rc[i])+Math.max(.02*g.T,dz),z0-1e9)+armH)*(rc[i]<Ri?1:0):0;
          wt=Math.max(wt,arm);
        }
        if(wt>0)cells.push(k,wt);
      }
      /* force shapes on faces: [index, weight, shape] */
      const shape=s=>s<=0||s>=1?0:Math.pow(s,.8)*(1-Math.pow(s,8));
      const pr=im.key==='hydrofoil'?.08:.35; // radial/axial discharge ratio at the tip
      if(RADIAL[im.key]){
        for(let j=0;j<nz;j++)for(let i=1;i<nr;i++){const f=j*nr1+i;if(!oR[f])continue;const cz=cov(zc(j)-dz/2,zc(j)+dz/2,z0,z1);
          if(cz>0&&rf[i]>.45*Ri&&rf[i]<=Ri+.5*dr)fr.push(f,cz,(rf[i]/Ri)*(1-.7*Math.pow(clamp((zc(j)-im.z)/((z1-z0)/2),-1,1),2)));}
      }else if(sg){
        for(let j=1;j<nz;j++)for(let i=0;i<nr;i++){const k=j*nr+i;if(!oZ[k])continue;const z=zMin+j*dz,cz=cov(z-dz/2,z+dz/2,z0,z1),cr=cov(rf[i],rf[i+1],r0,Ri);
          if(cz*cr>0)fz.push(k,cz*cr,sg*(close?1:shape(rc[i]/(Ri+.25*dr))));}
        if(!close)for(let j=0;j<nz;j++)for(let i=1;i<nr;i++){const f=j*nr1+i;if(!oR[f])continue;const cz=cov(zc(j)-dz/2,zc(j)+dz/2,z0,z1);
          if(cz>0&&rf[i]>.5*Ri&&rf[i]<Ri)fr.push(f,cz,pr*shape(rf[i]/Ri));}
      }
      const area=RADIAL[im.key]?2*PI*Ri*(z1-z0):close?PI*(Ri*Ri-r0*r0):PI*Ri*Ri;
      const Qt=(RADIAL[im.key]||sg)?Nq*N*Math.pow(im.D,3):0;
      return{im,key:im.key,close,radial:!!RADIAL[im.key],sg,cells,fr,fz,Ri,r0,z0,z1,W,area,Qt,A:Qt/area,Q:0,Kt:N,tq:0,tqT:tq,jm:clamp(Math.round((im.z-zMin)/dz),1,nz-1)};
    });
    function impFlow(m){let q=0;
      if(m.radial){const i=clamp(Math.round(m.Ri/dr),1,nr-1);for(let j=0;j<nz;j++)if(zc(j)>m.z0-dz/2&&zc(j)<m.z1+dz/2)q+=ur[j*nr1+i]*2*PI*rf[i]*dz;return q;}
      if(!m.close){const i1=Math.round(m.Ri/dr);for(let i=0;i<i1&&i<nr;i++)q+=uz[m.jm*nr+i]*2*PI*rc[i]*dr;return q*(m.sg||1);}
      let cnt=0;const a=m.z0+.2*(m.z1-m.z0),b=m.z0+.8*(m.z1-m.z0);
      for(let j=1;j<nz;j++){const z=zMin+j*dz;if(z<a||z>b)continue;cnt++;for(let i=0;i<nr;i++)if(rf[i+1]>m.r0)q+=uz[j*nr+i]*2*PI*rc[i]*dr;}
      return cnt?q/cnt*(m.sg||1):0;}

    /* ---- baffles: plate drag on the swirl in the baffle annulus, Cd = 1.2 (flat-plate order of magnitude) */
    const baf=[];if(g.baffles&&g.baffles.n>0){const b=g.baffles,ro=Rad-(b.gap||0),ri=ro-b.W;
      for(let j=0;j<nz;j++)for(let i=0;i<nr;i++){const k=j*nr+i;if(S[k]||zc(j)<b.z0||zc(j)>b.z1)continue;const f=clamp((Math.min(rf[i+1],ro)-Math.max(rf[i],ri))/dr,0,1);if(f>0)baf.push(k,f*1.2*b.n/(4*PI*rc[i]));}}

    /* ---- viscosity */
    const mu0=(inp.mu||1)/1000,nI=inp.rheo==='shear'?clamp(inp.nIdx||1,.1,1):1,ks=(R.imp&&R.imp.ks)||11,gRef=inp.gammaRef>0?inp.gammaRef:ks*N; // mu is the viscosity measured at gammaRef
    const Re=R.Re>0?R.Re:rho*N*Math.pow(mains[0]?mains[0].D:Rad,2)/mu0;
    const turb=clamp((Math.log10(Math.max(Re,1))-2)/2,0,1); // 0 below Re 100, 1 above 1e4
    const eps=(R.P||1)/(rho*V),Dref=mains[0]?mains[0].D:Rad,lt=.15*Dref;
    const inImp=new Float64Array(n);imps.forEach(m=>{for(let q=0;q<m.cells.length;q+=2)inImp[m.cells[q]]=Math.max(inImp[m.cells[q]],m.cells[q+1]);});
    const Dbl=new Float64Array(n);imps.forEach(m=>{const nb=m.im.blades||2,D=.5*nb*N*Math.pow(.2*m.W,2);for(let q=0;q<m.cells.length;q+=2)Dbl[m.cells[q]]=D*m.cells[q+1];});
    const ucr=(i,j)=>.5*(ur[j*nr1+i]+ur[j*nr1+i+1]),ucz=(i,j)=>.5*(uz[j*nr+i]+uz[(j+1)*nr+i]);
    function viscosity(){
      for(let j=0;j<nz;j++)for(let i=0;i<nr;i++){const k=j*nr+i;if(S[k]){nu[k]=mu0/rho;continue;}
        const im=i>0&&!S[k-1],ip=i<nr-1&&!S[k+1],jm=j>0&&!S[k-nr],jp=j<nz-1&&!S[k+nr];
        const urr=(ur[j*nr1+i+1]-ur[j*nr1+i])/dr,uzz=(uz[k+nr]-uz[k])/dz,utt=ucr(i,j)/rc[i];
        const wz=ucz(i,j),wr=ucr(i,j),o=om[k];
        const dl=im?dr:dr/2,dR=ip?dr:dr/2; // wall value 0 at half a cell
        const uzr=i===0?((ip?ucz(i+1,j):0)-wz)/dR*.5:((ip?ucz(i+1,j):0)-(im?ucz(i-1,j):0))/(dl+dR);
        const omr=i===0?((ip?om[k+1]:0)-o)/dR*.5:((ip?om[k+1]:0)-(im?om[k-1]:S[k-1]===2?Om:0))/(dl+dR);
        const du=jp?dz:dz/2,dd=jm?dz:dz/2,top=j===nz-1;
        const urz=((jp?ucr(i,j+1):top?wr:0)-(jm?ucr(i,j-1):0))/(dd+du),omz=((jp?om[k+nr]:top?o:0)-(jm?om[k-nr]:j>0&&S[k-nr]===2?Om:0))/(dd+du);
        const s=Math.sqrt(2*(urr*urr+uzz*uzz+utt*utt)+(urz+uzr)*(urz+uzr)+rc[i]*rc[i]*(omr*omr+omz*omz));
        gam[k]=s;
        const lam=nI<1?mu0*Math.pow(clamp(s/gRef,1e-4,1e3),nI-1):mu0;
        let nt=0;if(turb>0){const l=Math.min(.41*dist[k],lt);nt=turb*(.25*l*l*s+.09*Math.cbrt(eps*(1+9*inImp[k]))*Math.pow(l,4/3));}
        nut[k]=nt;nu[k]=lam/rho+nt;Dc[k]=nt/.7+Dbl[k]+1e-9;}
    }

    /* ---- TVD (van Leer) conservative transport of a cell-centred scalar; exact for constants and mass */
    const vl=(a,b)=>{const p=a*b;return p>0?2*p/(a+b):0;}; // harmonic limited slope
    function advectScalar(q,out,dt,scale){
      for(let j=0;j<nz;j++)for(let i=1;i<nr;i++){const f=j*nr1+i;if(!oR[f]){FR[f]=0;continue;}
        const u=ur[f],k=j*nr+i;let v;
        if(u>=0){v=q[k-1];if(i>1&&!S[k-2])v+=.5*(1-u*dt/dr)*vl(q[k-1]-q[k-2],q[k]-q[k-1]);}
        else{v=q[k];if(i<nr-1&&!S[k+1])v-=.5*(1+u*dt/dr)*vl(q[k]-q[k-1],q[k+1]-q[k]);}
        FR[f]=rf[i]*u*v;}
      for(let j=1;j<nz;j++)for(let i=0;i<nr;i++){const k=j*nr+i;if(!oZ[k]){FZ[k]=0;continue;}
        const u=uz[k];let v;
        if(u>=0){v=q[k-nr];if(j>1&&!S[k-2*nr])v+=.5*(1-u*dt/dz)*vl(q[k-nr]-q[k-2*nr],q[k]-q[k-nr]);}
        else{v=q[k];if(j<nz-1&&!S[k+nr])v-=.5*(1+u*dt/dz)*vl(q[k]-q[k-nr],q[k+nr]-q[k]);}
        FZ[k]=u*v;}
      for(let j=0;j<nz;j++)for(let i=0;i<nr;i++){const k=j*nr+i;if(S[k]){out[k]=q[k];continue;}
        const f=j*nr1+i,a=(i<nr-1?FR[f+1]:0)-(i>0?FR[f]:0),b=(j<nz-1?FZ[k+nr]:0)-(j>0?FZ[k]:0);
        out[k]=q[k]-dt*(a/(rc[i]*dr)+b/dz);}
    }
    /* limited upwind convection of the face velocities (closed faces carry 0) */
    function lim1(qm,q0,qp,qpp,u,h,dt){ // value at the interface between q0 and qp
      return u>=0?q0+.5*(1-u*dt/h)*vl(q0-qm,qp-q0):qp-.5*(1+u*dt/h)*vl(qp-q0,qpp-qp);}
    function advectVel(dt){
      for(let j=0;j<nz;j++)for(let i=1;i<nr;i++){const f=j*nr1+i;if(!oR[f]){t1[f]=0;continue;}
        const q=ur[f],k=j*nr+i;
        const ue=.5*(ur[f]+ur[f+1]),uw=.5*(ur[f]+ur[f-1]),un=j<nz-1?.5*(uz[k+nr]+uz[k+nr-1]):0,us=.5*(uz[k]+uz[k-1]);
        const qE=i+2<=nr?ur[f+2]:0,qW=i-2>=0?ur[f-2]:0,N1=j<nz-1?ur[f+nr1]:q,N2=j<nz-2?ur[f+2*nr1]:N1,S1=j>0?ur[f-nr1]:0,S2=j>1?ur[f-2*nr1]:0;
        const fe=ue*(lim1(ur[f-1],q,ur[f+1],qE,ue,dr,dt)-q),fw=uw*(lim1(qW,ur[f-1],q,ur[f+1],uw,dr,dt)-q);
        const fn=un*(lim1(S1,q,N1,N2,un,dz,dt)-q),fs=us*(lim1(S2,S1,q,N1,us,dz,dt)-q);
        const oa=.5*(om[k]+om[k-1]);
        t1[f]=q-dt*((rc[i]*fe-rc[i-1]*fw)/(rf[i]*dr)+(fn-fs)/dz)+dt*oa*oa*rf[i];}
      for(let j=1;j<nz;j++)for(let i=0;i<nr;i++){const k=j*nr+i;if(!oZ[k]){t2[k]=0;continue;}
        const q=uz[k],f=j*nr1+i;
        const ue=.5*(ur[f+1]+ur[f+1-nr1]),uw=i>0?.5*(ur[f]+ur[f-nr1]):0,un=.5*(uz[k]+uz[k+nr]),us=.5*(uz[k]+uz[k-nr]);
        const E1=i<nr-1?uz[k+1]:0,E2=i<nr-2?uz[k+2]:0,W1=i>0?uz[k-1]:q,W2=i>1?uz[k-2]:W1,N2=j<nz-1?uz[k+2*nr]:0,S2=j>1?uz[k-2*nr]:0;
        const fe=ue*(lim1(W1,q,E1,E2,ue,dr,dt)-q),fw=uw*(lim1(W2,W1,q,E1,uw,dr,dt)-q);
        const fn=un*(lim1(uz[k-nr],q,uz[k+nr],N2,un,dz,dt)-q),fs=us*(lim1(S2,uz[k-nr],q,uz[k+nr],us,dz,dt)-q);
        t2[k]=q-dt*((rf[i+1]*fe-rf[i]*fw)/(rc[i]*dr)+(fn-fs)/dz);}
    }
    /* ---- implicit line solves */
    const M=Math.max(nr1,nz+1)+2,ta=new Float64Array(M),tb=new Float64Array(M),tc=new Float64Array(M),td=new Float64Array(M);
    function tri(m){for(let i=1;i<m;i++){const x=ta[i]/tb[i-1];tb[i]-=x*tc[i-1];td[i]-=x*td[i-1];}
      td[m-1]/=tb[m-1];for(let i=m-2;i>=0;i--)td[i]=(td[i]-tc[i]*td[i+1])/tb[i];}
    function diffuseScalar(q,D,dt,isOm){ // conservative; isOm: angular velocity with r^3 weighting and walls
      const e2=dt/(dr*dr),f2=dt/(dz*dz);
      for(let j=0;j<nz;j++){for(let i=0;i<nr;i++){const k=j*nr+i;ta[i]=tc[i]=0;tb[i]=1;td[i]=q[k];if(S[k])continue;
          const den=isOm?rc[i]*rc[i]*rc[i]:rc[i];
          if(i>0){const rr=rf[i],g0=(isOm?rr*rr*rr:rr)/den*e2;
            if(!S[k-1]){const a=g0*.5*(D[k]+D[k-1]);ta[i]=-a;tb[i]+=a;}else if(isOm){const a=2*g0*D[k];tb[i]+=a;if(S[k-1]===2)td[i]+=a*Om;}}
          {const rr=rf[i+1],g0=(isOm?rr*rr*rr:rr)/den*e2;
            if(i<nr-1&&!S[k+1]){const a=g0*.5*(D[k]+D[k+1]);tc[i]=-a;tb[i]+=a;}else if(isOm)tb[i]+=2*g0*D[k];}}
        tri(nr);for(let i=0;i<nr;i++)q[j*nr+i]=td[i];}
      for(let i=0;i<nr;i++){for(let j=0;j<nz;j++){const k=j*nr+i;ta[j]=tc[j]=0;tb[j]=1;td[j]=q[k];if(S[k])continue;
          if(j>0&&!S[k-nr]){const a=f2*.5*(D[k]+D[k-nr]);ta[j]=-a;tb[j]+=a;}else if(isOm){const a=2*f2*D[k];tb[j]+=a;if(j>0&&S[k-nr]===2)td[j]+=a*Om;}
          if(j<nz-1){if(!S[k+nr]){const a=f2*.5*(D[k]+D[k+nr]);tc[j]=-a;tb[j]+=a;}else if(isOm){const a=2*f2*D[k];tb[j]+=a;if(S[k+nr]===2)td[j]+=a*Om;}}}
        tri(nz);for(let j=0;j<nz;j++)q[j*nr+i]=td[j];}
    }
    function diffuseVel(dt){
      const e2=dt/(dr*dr),f2=dt/(dz*dz);
      for(let j=0;j<nz;j++){for(let i=0;i<=nr;i++){const f=j*nr1+i,k=j*nr+i;ta[i]=tc[i]=0;tb[i]=1;td[i]=0;if(!oR[f])continue;td[i]=ur[f];
          const a=e2*rc[i-1]*nu[k-1]/rf[i],b=e2*rc[i]*nu[k]/rf[i];ta[i]=-a;tc[i]=-b;tb[i]+=a+b+dt*.5*(nu[k]+nu[k-1])/(rf[i]*rf[i]);}
        tri(nr1);for(let i=0;i<=nr;i++)ur[j*nr1+i]=td[i];}
      for(let i=1;i<nr;i++){for(let j=0;j<nz;j++){const f=j*nr1+i,k=j*nr+i;ta[j]=tc[j]=0;tb[j]=1;td[j]=0;if(!oR[f])continue;td[j]=ur[f];const v=.5*(nu[k]+nu[k-1]);
          if(j>0&&oR[f-nr1]){const a=f2*.5*(v+.5*(nu[k-nr]+nu[k-nr-1]));ta[j]=-a;tb[j]+=a;}else tb[j]+=2*f2*v;
          if(j<nz-1){if(oR[f+nr1]){const a=f2*.5*(v+.5*(nu[k+nr]+nu[k+nr-1]));tc[j]=-a;tb[j]+=a;}else tb[j]+=2*f2*v;}}
        tri(nz);for(let j=0;j<nz;j++)ur[j*nr1+i]=td[j];}
      for(let j=1;j<nz;j++){for(let i=0;i<nr;i++){const k=j*nr+i;ta[i]=tc[i]=0;tb[i]=1;td[i]=0;if(!oZ[k])continue;td[i]=uz[k];const v=.5*(nu[k]+nu[k-nr]);
          if(i>0){const g0=e2*rf[i]/rc[i];if(oZ[k-1]){const a=g0*.5*(v+.5*(nu[k-1]+nu[k-1-nr]));ta[i]=-a;tb[i]+=a;}else tb[i]+=2*g0*v;}
          {const g0=e2*rf[i+1]/rc[i];if(i<nr-1&&oZ[k+1]){const a=g0*.5*(v+.5*(nu[k+1]+nu[k+1-nr]));tc[i]=-a;tb[i]+=a;}else tb[i]+=2*g0*v;}}
        tri(nr);for(let i=0;i<nr;i++)uz[j*nr+i]=td[i];}
      for(let i=0;i<nr;i++){for(let j=0;j<=nz;j++){const k=j*nr+i;ta[j]=tc[j]=0;tb[j]=1;td[j]=0;if(!oZ[k])continue;td[j]=uz[k];
          const a=f2*nu[k-nr],b=f2*nu[k];ta[j]=-a;tc[j]=-b;tb[j]+=a+b;}
        tri(nz+1);for(let j=0;j<=nz;j++)uz[j*nr+i]=td[j];}
    }
    function force(dt){
      let bafT=0;
      for(let q=0;q<baf.length;q+=2){const k=baf[q],r=rc[k%nr],o=om[k],K=baf[q+1]*Math.abs(o)*r;om[k]=o/(1+dt*K);bafT+=rho*(o-om[k])/dt*r*r*vol[k];}
      st.tBaffle=bafT;
      for(const m of imps){
        const K=10*N+20*nuRef/(m.W*m.W),a=dt*K,A=m.A;
        for(let q=0;q<m.fz.length;q+=3){const x=a*m.fz[q+1];uz[m.fz[q]]=(uz[m.fz[q]]+x*A*m.fz[q+2])/(1+x);}
        for(let q=0;q<m.fr.length;q+=3){const x=a*m.fr[q+1]*(m.radial?1:.5);ur[m.fr[q]]=(ur[m.fr[q]]+x*A*m.fr[q+2])/(1+x);}
        let T=0;for(let q=0;q<m.cells.length;q+=2){const k=m.cells[q],r=rc[k%nr],x=dt*m.Kt*m.cells[q+1],o=om[k];om[k]=(o+x*Om)/(1+x);T+=rho*(om[k]-o)/dt*r*r*vol[k];}
        m.tq=T;m.Kt=clamp(m.Kt*clamp(Math.pow(m.tqT/Math.max(T,1e-9),Math.min(1,dt*4*N)),.7,1.4),1e-6*N,2e3*N);
      }
    }
    const nuRef=mu0/rho;
    const st={t:0,steps:0,tBaffle:0,rate:1,frozen:false,tInj:-1,mass0:0,t95:null,hist:[]};
    const cfl=opt.cfl||.8;
    function maxDt(){let m=1e-9;
      for(let j=0;j<nz;j++)for(let i=0;i<nr;i++){const k=j*nr+i;if(S[k])continue;const f=j*nr1+i;
        const o=(Math.max(0,rf[i+1]*ur[f+1])+Math.max(0,-rf[i]*ur[f]))/(rc[i]*dr)+(Math.max(0,uz[k+nr])+Math.max(0,-uz[k]))/dz;if(o>m)m=o;}
      return Math.min(cfl/m,.04/N,.2);}
    let snapU=null,snapT=0,okN=0,dtF=0;
    function steady(){ // relative change of the whole field per second of simulated time
      if(!snapU){snapU={a:ur.slice(),b:uz.slice(),o:om.slice()};snapT=st.t;return;}
      const D=st.t-snapT;if(D<.5/N)return;let a=0,b=1e-20;
      for(let j=0;j<nz;j++)for(let i=0;i<nr;i++){const k=j*nr+i;if(S[k])continue;const x=ur[j*nr1+i]-snapU.a[j*nr1+i],y=uz[k]-snapU.b[k],o=.2*(om[k]-snapU.o[k])*rc[i];
        a+=(x*x+y*y+o*o)*rc[i];b+=(ur[j*nr1+i]**2+uz[k]**2+(.2*om[k]*rc[i])**2)*rc[i];}
      st.rate=Math.sqrt(a/b)/D;snapU.a.set(ur);snapU.b.set(uz);snapU.o.set(om);snapT=st.t;
      okN=st.rate*tTurn<.05?okN+1:0;
      st.developed=st.developed||st.rate*tTurn<.12||st.t>4*tTurn;
      if(okN>=4&&opt.freeze!==false)st.frozen=true;}
    const tTurn=clamp(V/Math.max(1e-9,imps.reduce((s,m)=>s+(m.Qt||.05*N*Math.pow(m.im.D,3)),0)),2/N,600);
    function step(){
      let dt;
      if(!st.frozen){
        viscosity();dt=maxDt();
        advectVel(dt);
        for(let j=0;j<nz;j++)for(let i=0;i<nr;i++){const k=j*nr+i;t3[k]=om[k]*rc[i]*rc[i];}
        advectScalar(t3,FA,dt);
        if(st.tInj>=0){advectScalar(c,t3,dt);c.set(t3);}
        for(let j=0;j<nz;j++)for(let i=0;i<nr;i++){const k=j*nr+i;if(!S[k])om[k]=FA[k]/(rc[i]*rc[i]);}
        ur.set(t1);uz.set(t2);
        diffuseVel(dt);diffuseScalar(om,nu,dt,true);force(dt);project();
        for(const m of imps){m.Q=impFlow(m);if(m.Qt)m.A=clamp(m.A+Math.min(.5,dt*2*N)*(m.Qt-m.Q)/m.area,m.radial?-6*m.Qt/m.area:0,8*m.Qt/m.area);}
        dtF=dt;if(st.steps%8===0)steady();
      }else{dt=Math.min(dtF||maxDt(),maxDt());if(st.tInj>=0){advectScalar(c,t3,dt);c.set(t3);}}
      if(st.tInj>=0){diffuseScalar(c,Dc,dt,false);}
      st.t+=dt;st.steps++;st.dt=dt;
      if(st.tInj>=0&&st.t>=nextH){pushCov();nextH=st.t+Math.max(.1,(st.t-st.tInj)*.01);}
      return dt;
    }
    const FA=new Float64Array(n);let nextH=0;
    function cov(){let s=0,a=0;for(let k=0;k<n;k++)if(!S[k]){s+=c[k]*vol[k];}
      const m=s/V;if(m<=0)return{cov:0,mass:0};for(let k=0;k<n;k++)if(!S[k]){const x=c[k]-m;a+=x*x*vol[k];}return{cov:Math.sqrt(a/V)/m,mass:s};}
    function pushCov(){const x=cov(),t=st.t-st.tInj;st.cov=x.cov;st.mass=x.mass;const h=st.hist,l=h[h.length-1];
      if(l&&st.t95==null&&x.cov<=.05)st.t95=l.cov>.05?l.t+(t-l.t)*Math.log(l.cov/.05)/Math.log(l.cov/Math.max(1e-9,x.cov)):t;
      h.push({t,cov:x.cov});if(h.length>900)st.hist=h.filter((_,i)=>i%2===0||i>700);}
    /* a new dye test: replaces the old dye, normalised so that the final uniform value is 1 */
    function inject(r,z){
      let ri=r,zi=z;if(ri==null){const nz1=(g.nozzles||[]).find(q=>/inlet|feed|fill|dos/i.test(q.service||'')&&q.at==='top')||{};ri=clamp(nz1.r||.7*Rad,.1*Rad,.9*Rad);}
      if(zi==null)zi=zMax-.02*H;const sg=Math.max(.045*g.T,1.5*Math.max(dr,dz));let s=0;
      for(let j=0;j<nz;j++)for(let i=0;i<nr;i++){const k=j*nr+i;c[k]=0;if(S[k])continue;const d=((rc[i]-ri)**2+(zc(j)-zi)**2)/(sg*sg);if(d<9){c[k]=Math.exp(-d);s+=c[k]*vol[k];}}
      if(!(s>0)){return false;}
      for(let k=0;k<n;k++)c[k]*=V/s;
      st.tInj=st.t;st.t95=null;st.hist=[];st.injR=ri;st.injZ=zi;st.mass0=V;nextH=0;pushCov();return true;}
    function field(){
      const a=new Float32Array(n),b=new Float32Array(n),d=new Float32Array(n),cc=new Float32Array(n),gg=new Float32Array(n),psi=new Float32Array(nr1*(nz+1));let m=0;
      for(let j=0;j<nz;j++)for(let i=0;i<nr;i++){const k=j*nr+i;b[k]=om[k]*rc[i];if(S[k])continue;a[k]=ucr(i,j);d[k]=ucz(i,j);cc[k]=c[k];gg[k]=gam[k];m=Math.max(m,Math.hypot(a[k],b[k],d[k]));}
      for(let j=0;j<=nz;j++){let s=0;for(let i=0;i<nr;i++){s+=uz[j*nr+i]*2*PI*rc[i]*dr;psi[j*nr1+i+1]=s;}}
      return{nr,nz,rMax:Rad,zMin,zMax,ur:a,ut:b,uz:d,solid:S.slice(),Vmax:m,c:cc,shear:gg,psi};}
    const tip=PI*Dref*N,deadAt=.02*tip;
    function stats(){let mu=0,mm=0,mx=0,dead=0,pmax=0;
      for(let j=0;j<nz;j++){let s=0;for(let i=0;i<nr;i++){const k=j*nr+i;s+=uz[k]*2*PI*rc[i]*dr;if(Math.abs(s)>pmax)pmax=Math.abs(s);if(S[k])continue;
        const x=ucr(i,j),z=ucz(i,j),h=Math.hypot(x,z),u=Math.hypot(h,om[k]*rc[i]);mu+=u*vol[k];mm+=h*vol[k];if(u>mx)mx=u;if(u<deadAt)dead+=vol[k];}}
      const h=st.hist;let proj=null; // log-linear extrapolation of the CoV decay when 5 % is not reached yet
      if(st.t95==null&&h.length>20){const B=h[h.length-1],A=h.find(q=>q.t>=B.t*.6);if(A&&B.t>A.t&&B.cov<A.cov*.97&&B.cov<1){const sl=Math.log(A.cov/B.cov)/(B.t-A.t);proj=B.t+Math.log(B.cov/.05)/sl;if(!(proj<50*B.t))proj=null;}}
      return{t:st.t,tInj:st.tInj,tDye:st.tInj>=0?st.t-st.tInj:0,cov:st.tInj>=0?st.cov:null,blendT95:st.t95,projT95:proj,deadPct:100*dead/V,deadAt,tip,meanU:mu/V,meanMeridional:mm/V,maxU:mx,
        turnoverMin:pmax/V*60,circ:pmax,V,Re,turb,frozen:st.frozen,developed:!!st.developed,rate:st.rate,dt:st.dt,steps:st.steps,mass:st.mass0?st.mass/st.mass0:1,
        torque:imps.reduce((s,m)=>s+m.tq,0),torqueTarget:imps.reduce((s,m)=>s+m.tqT,0),imps:imps.map(m=>({key:m.key,Q:m.Q,Qt:m.Qt,sg:m.sg,tq:m.tq}))};}
    return{step,inject,field,stats,divergence,cov,st,imps,nr,nz,dr,dz,V,arr:{ur,uz,om,c,nu,nut,S},tTurn,hist:()=>st.hist};
  }
  return{create,bottomZ,pumpSign,CLOSE,RADIAL};
}
const Core=simCore();
/* ===================================================================== RUNNER (same code in worker and main thread) */
function simRunner(Core,post,later){
  let S=null,run=false,speed=4,gen=0,last=0,debt=0,rate=0,rT=0,rS=0,early=false,ended=false,lim=3000,ticking=false,dirty=false;
  const now=()=>Date.now();
  function frame(){if(!S)return;const f=S.field(),s=S.stats();s.rate_x=rate;s.early=early;s.ended=ended;s.running=run;
    const h=S.hist(),k=Math.max(1,Math.ceil(h.length/260)),ht=[],hc=[];for(let i=0;i<h.length;i+=k){ht.push(h[i].t);hc.push(h[i].cov);}if(h.length&&(h.length-1)%k){ht.push(h[h.length-1].t);hc.push(h[h.length-1].cov);}
    post({type:'frame',gen,field:f,stats:s,ht,hc});last=now();dirty=false;}
  function tick(){ticking=false;if(!S||!run||ended)return;
    const a=now(),want=speed>=99?1e9:speed,el=Math.min(.25,(a-rT)/1000);rT=a;debt=Math.min(debt+el*want,want*.4);
    let adv=0;while(now()-a<34&&debt>0){const d=S.step();debt-=d;adv+=d;
      if(S.st.tInj<0&&S.st.developed){S.inject();early=false;}
      if(S.st.tInj>=0&&((S.st.cov<.012&&S.st.frozen)||S.st.t-S.st.tInj>lim)){ended=true;break;}}
    dirty=true;rS+=adv;const w=now();if(!tick.t0)tick.t0=a-el*1000;if(w-tick.t0>700){rate=rS/((w-tick.t0)/1000);rS=0;tick.t0=w;}
    if(now()-last>110||ended)frame();
    sched(debt>0?0:12);}
  function sched(ms){if(!ticking){ticking=true;later(tick,ms);}}
  return function(m){
    if(m.cmd==='init'){gen=m.gen;run=false;try{S=Core.create(m.R,m.opt);}catch(e){S=null;post({type:'error',gen,msg:String(e&&e.message||e)});return;}lim=Math.max(600,Math.min(6000,5*(m.R.mixT||300)));early=ended=false;debt=0;rate=0;frame();}
    else if(!S)return;
    else if(m.cmd==='run'){run=true;rT=now();tick.t0=0;rS=0;sched(0);frame();}
    else if(m.cmd==='pause'){run=false;rate=0;frame();}
    else if(m.cmd==='speed'){speed=m.v;debt=0;tick.t0=0;rS=0;}
    else if(m.cmd==='inject'){if(S.inject(m.r,m.z)){early=!S.st.developed;ended=false;if(run){rT=now();sched(0);}frame();}}
  };
}
if(typeof module!=='undefined'&&module.exports){module.exports=Core;if(typeof window==='undefined')return;}

/* ===================================================================== VIEW */
const APP=root.APP=root.APP||{};let inst=0;
const hex=h=>[1,3,5].map(i=>parseInt(h.substr(i,2),16));
function lut(stops){const c=stops.map(hex),o=new Uint8Array(256*3);for(let i=0;i<256;i++){const x=i/255*(c.length-1),a=Math.min(c.length-2,x|0),f=x-a;for(let q=0;q<3;q++)o[i*3+q]=c[a][q]+(c[a+1][q]-c[a][q])*f+.5;}return o;}
const VIRIDIS=lut(['#440154','#482475','#414487','#355F8D','#2A788E','#21918C','#22A884','#44BF70','#7AD151','#BDDF26','#FDE725']);
const FLOW=lut(['#3E5C9A','#2F7FA6','#21A08F','#44BF70','#7AD151','#BDDF26','#FDE725']);
const INFERNO=lut(['#000004','#160B39','#420A68','#6A176E','#932667','#BC3754','#DD513A','#F37819','#FCA50A','#F6D746','#FCFFA4']);
const DYE_L=lut(['#F1F6FA','#BFDDF2','#6FB1E0','#2A7BC0','#0B3F7A']),DYE_D=lut(['#0C1722','#123C5E','#1B6BA3','#56A8F0','#DDF0FF']);
const GREY_L=lut(['#DCE5EC','#B9C8D5','#8FA5B7']),GREY_D=lut(['#1B2B3A','#2C4358','#46627B']);
const LAYERS=[['speed','Speed'],['stream','Flow'],['tracer','Dye'],['shear','Shear'],['dead','Resting']];
const DESC={speed:'Liquid speed, including the rotating part',stream:'Axial and radial flow. Lines are stream lines; the rotating part is not drawn',tracer:'Dye concentration. 1 = fully mixed',shear:'Shear rate, logarithmic scale',dead:'Hatched = liquid slower than 2 % of the impeller tip speed'};
const IC={play:'<path d="M5 3.5v11l9-5.5z" fill="currentColor"/>',pause:'<path d="M5 3.5h3v11H5zM10 3.5h3v11h-3z" fill="currentColor"/>',reset:'<path d="M4 9a5 5 0 1 0 1.6-3.7M4 3v3.2h3.2" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>',drop:'<path d="M9 2.5c2.6 3.2 4.2 5.4 4.2 7.6a4.2 4.2 0 0 1-8.4 0C4.800 7.900 6.400 5.700 9 2.500z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>'};
const svg=n=>'<svg viewBox="0 0 18 18" width="18" height="18" aria-hidden="true">'+IC[n]+'</svg>';
const CSS=`.simx{font-family:var(--font);color:var(--ink);font-size:14px;line-height:1.4;display:grid;gap:12px;min-width:0;font-variant-numeric:tabular-nums}
.simx *{box-sizing:border-box}.simx-bar{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.simx-seg{display:flex;border:1px solid var(--line);border-radius:6px;overflow:hidden;background:var(--surface)}
.simx-seg button{font:inherit;color:var(--ink-2);background:none;border:0;border-left:1px solid var(--line);min-height:44px;padding:0 13px;cursor:pointer}.simx-seg button:first-child{border-left:0}
.simx-seg button[aria-checked=true]{background:var(--accent-soft);color:var(--ink);font-weight:600;box-shadow:inset 0 -2px 0 var(--accent)}
.simx-b{font:inherit;font-weight:550;color:var(--ink);background:var(--surface);border:1px solid var(--line);border-radius:6px;min-height:44px;min-width:44px;padding:0 13px;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:7px}
.simx-b:hover{border-color:var(--accent)}.simx-b.p{background:var(--brand);border-color:var(--brand);color:var(--brand-ink)}
.simx button:focus-visible,.simx select:focus-visible,.simx canvas:focus-visible{outline:2px solid var(--accent);outline-offset:2px}.simx-seg button:focus-visible{outline-offset:-3px}
.simx-b{white-space:nowrap}.stage:has(>.host>.simx){height:auto;overflow:visible;border:0;background:none}.stage>.host:has(>.simx){position:static}
.simx-f{display:inline-flex;align-items:center;gap:7px;color:var(--ink-2)}.simx-f select{font:inherit;color:var(--ink);background:var(--surface);border:1px solid var(--line);border-radius:6px;min-height:44px;padding:0 8px;max-width:100%}
.simx-body{display:grid;gap:12px;min-width:0}.simx.wide .simx-body{grid-template-columns:minmax(0,1fr) minmax(270px,330px);align-items:start}
.simx-stage{position:relative;min-width:0;background:var(--surface);border:1px solid var(--line);border-radius:var(--r);overflow:hidden}
.simx-stage canvas{display:block;width:100%;touch-action:pan-y;cursor:crosshair}
.simx-cap{padding:9px 12px;border-top:1px solid var(--line-2);color:var(--ink-2);font-size:13px;display:flex;flex-wrap:wrap;gap:2px 14px;justify-content:space-between}
.simx-tip{position:absolute;z-index:3;background:var(--surface);border:1px solid var(--line);box-shadow:var(--shadow);border-radius:6px;padding:8px 10px;font-size:12.5px;pointer-events:none;width:178px}
.simx-tip div{display:flex;justify-content:space-between;gap:10px}.simx-tip span{color:var(--ink-2)}.simx-tip button{pointer-events:auto;width:100%;margin-top:7px;font-size:13px}
.simx-side{display:grid;gap:12px;min-width:0}.simx-card{background:var(--surface);border:1px solid var(--line);border-radius:var(--r);padding:12px 14px;min-width:0}
.simx-card h4{margin:0 0 8px;font-size:14px;font-weight:600}.simx-t{display:grid;grid-template-columns:1fr auto;gap:5px 12px}.simx-t span{color:var(--ink-2)}.simx-t b{font-weight:600;text-align:right}
.simx-two{display:grid;grid-template-columns:1fr 1fr;gap:12px}.simx-two div{min-width:0}.simx-two b{display:block;font-size:23px;font-weight:600;line-height:1.2}.simx-two span{color:var(--ink-2);font-size:12.5px;display:block}
.simx-note{margin:9px 0 0;font-size:12.5px;color:var(--ink-2)}.simx-lim{font-size:12.5px;color:var(--ink-2);margin:0;max-width:95ch}
.simx-msg{padding:28px 16px;color:var(--ink-2)}.simx-na{margin:0;padding:12px 14px;background:var(--accent-soft);border:1px solid var(--line);border-radius:var(--r);color:var(--ink)}.simx-tank .simx-f{flex:1 1 200px}.simx-tank input[type=range]{flex:1;min-width:110px;min-height:44px;accent-color:var(--accent)}.simx-b[disabled]{opacity:.45;cursor:default}.simx-tank .simx-b[aria-pressed=true]{box-shadow:inset 0 0 0 2px var(--accent)}.simx-tank .simx-cap{min-height:40px}
.simx.nar .simx-seg{width:100%}.simx.nar .simx-seg button{flex:1;padding:0 2px;font-size:13px}.simx.nar .simx-bar>.simx-b{flex:1 1 auto;padding:0 8px}.simx.nar .simx-f{flex:1 1 100%;justify-content:space-between}.simx.nar .simx-f select{flex:0 1 210px}`;
function nice(x){if(!(x>0))return 1;const p=Math.pow(10,Math.floor(Math.log10(x))),m=x/p;return(m<=1?1:m<=1.5?1.5:m<=2?2:m<=3?3:m<=4?4:m<=5?5:m<=6?6:m<=8?8:10)*p;}
function ticksOf(max){const p=Math.pow(10,Math.floor(Math.log10(max))),m=Math.round(max/p*10)/10,n={1:5,1.5:3,2:4,3:3,4:4,5:5,6:3,8:4,10:5}[m]||4;return Array.from({length:n+1},(_,i)=>max*i/n);}
const sig=(x,n=3)=>x==null||!isFinite(x)?'-':x===0?'0':Math.abs(x)>=1000?Math.round(x).toLocaleString('en-US'):String(+x.toPrecision(n));
const spd=x=>Math.abs(x)<.0005?'0.000':x.toFixed(3);

/* translate every text node and accessible label of a fragment; t: string -> string */
const trFn=o=>s=>o&&typeof o.t==='function'?o.t(s)||s:s;
function trDom(box,t_){const w=document.createTreeWalker(box,NodeFilter.SHOW_TEXT);let n;while((n=w.nextNode())){const v=n.nodeValue.trim();if(v&&/[A-Za-z]/.test(v))n.nodeValue=n.nodeValue.replace(v,t_(v));}box.querySelectorAll('[aria-label]').forEach(e=>e.setAttribute('aria-label',t_(e.getAttribute('aria-label'))));}
function createFlow(el,opts){
  opts=opts||{};const t_=trFn(opts),id='sim'+(++inst),ctl=opts.controls!==false,panel=opts.panel!==false&&ctl,doc=document;
  if(!doc.getElementById('simx-css')){const s=doc.createElement('style');s.id='simx-css';s.textContent=CSS;doc.head.appendChild(s);}
  const box=doc.createElement('div');box.className='simx';
  box.innerHTML=(ctl?`<div class="simx-bar"><div class="simx-seg" role="radiogroup" aria-label="Simulation layer">${LAYERS.map(l=>`<button type="button" role="radio" data-l="${l[0]}">${l[1]}</button>`).join('')}</div>
<button type="button" class="simx-b p" data-a="play"></button><button type="button" class="simx-b" data-a="reset">${svg('reset')}Restart</button><button type="button" class="simx-b" data-a="inj">${svg('drop')}Inject dye</button>
<label class="simx-f">Playback <select data-a="speed"><option value="1">Real time</option><option value="4">Up to 4x</option><option value="20" selected>Up to 20x</option><option value="99">As fast as possible</option></select></label>
<label class="simx-f" data-w="pump">Pumping <select data-a="pump"><option value="spec">Default</option><option value="down">Down</option><option value="up">Up</option></select></label></div>`:'')+
`<div class="simx-body"><div class="simx-stage"><canvas tabindex="0" role="img" aria-label="Simulated tank cross-section"></canvas><div class="simx-tip" hidden></div><div class="simx-cap"><span data-o="desc"></span><span data-o="time"></span></div></div>
${panel?`<div class="simx-side"><div class="simx-card"><h4>Blend time to plan with</h4><div class="simx-two"><div><b data-o="tc">-</b><span>calculated, to 95 % mixed</span></div></div><p class="simx-note">Dye time in this model, only for comparing layouts: <span data-o="t95">-</span></p><p class="simx-note" data-o="cmp"></p></div>
<div class="simx-card"><h4>Dye non-uniformity (CoV)</h4><canvas data-o="chart" role="img" aria-label="Coefficient of variation of dye against time" style="display:block;width:100%;height:170px"></canvas></div>
<div class="simx-card"><h4>Flow</h4><div class="simx-t" data-o="tab"></div></div></div>`:''}</div>
${panel?`<p class="simx-lim"><b>Limits.</b> A screening tool, not validated CFD. The flow is averaged around the circumference, so single blades, baffle wakes and the off-centre inlet are not resolved, and dye enters as a ring. Impeller flow and torque are set to the calculated values, not predicted. Turbulence is a simple mixing-length model and the surface is flat. Simulated blend times for down-pumping impellers are usually shorter than the correlation. Use it to compare layouts; confirm a design by trial or full CFD.</p>`:''}`;
  trDom(box,t_);el.appendChild(box);
  const $=q=>box.querySelector(q),out=n=>$(`[data-o="${n}"]`),cv=$('.simx-stage canvas'),cx=cv.getContext('2d'),tip=$('.simx-tip'),ch=out('chart');
  const img=doc.createElement('canvas'),ix=img.getContext('2d');
  let R=null,layer='speed',playing=true,active=true,speed=20,pump='spec',W=0,Hc=0,dpr=1,L=null,F=null,Fx=null,St=null,ht=[],hc=[],gen=0,raf=0,lastT=0,ang=0,vScale=0,sScale=0,mScale=0,imgDirty=true,parts=[],pf=1,probe=null,contours=null,th={},dead=false,err='',lastField=0,frameN=0,reduce=false;
  try{reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;}catch(e){}
  const fcb=[],scb=[];

  /* ---- worker with fallback */
  let send=()=>{},worker=null,mode='';const queue=[];
  function local(){if(mode==='main')return;mode='main';if(worker){try{worker.terminate();}catch(e){}worker=null;}
    const r=simRunner(Core,m=>{if(!dead)onMsg(m);},(f,ms)=>setTimeout(f,Math.max(ms,14)));send=r;if(R&&R.ok!==false&&R.geom)init();}
  try{const src='var post=function(m){var t=[];if(m.field)["ur","ut","uz","solid","c","shear","psi"].forEach(function(k){t.push(m.field[k].buffer)});self.postMessage(m,t)};var h=('+simRunner.toString()+')(('+simCore.toString()+')(),post,function(f,ms){setTimeout(f,ms)});self.onmessage=function(e){h(e.data)};self.postMessage({type:"ready"});';
    const url=URL.createObjectURL(new Blob([src],{type:'text/javascript'}));worker=new Worker(url);mode='wait';
    send=m=>{if(mode==='worker')worker.postMessage(m);else queue.push(m);};
    worker.onmessage=e=>{if(e.data.type==='ready'){if(mode!=='wait')return;mode='worker';URL.revokeObjectURL(url);queue.splice(0).forEach(m=>worker.postMessage(m));}else onMsg(e.data);};
    worker.onerror=e=>{e.preventDefault&&e.preventDefault();local();};setTimeout(()=>{if(mode==='wait')local();},3000);
  }catch(e){local();}
  function init(){gen++;F=null;St=null;ht=[];hc=[];vScale=sScale=mScale=0;contours=null;parts=[];
    const small=(W&&W<520)||mode==='main'||(navigator.hardwareConcurrency||4)<=2&&innerWidth<700;
    const slim={geom:JSON.parse(JSON.stringify(R.geom)),input:{rho:R.input.rho,mu:R.input.mu,rheo:R.input.rheo,nIdx:R.input.nIdx,gammaRef:R.input.gammaRef},imp:{ks:R.imp&&R.imp.ks,pump:R.imp&&(R.imp.pump||R.imp.pumping)},N:R.N,P:R.P,Re:R.Re,torque:R.torque,mixT:R.mixT,turnover:{Nq:R.turnover&&R.turnover.Nq}};
    send({cmd:'init',gen,R:slim,opt:{nr:small?48:64,pump}});send({cmd:'speed',v:speed});if(playing&&active)send({cmd:'run'});}
  function onMsg(m){if(dead||m.gen!==gen)return;if(m.type==='error'){err=t_('The simulation could not start for this geometry.');draw();return;}
    err='';F=m.field;St=m.stats;ht=m.ht;hc=m.hc;prep();imgDirty=true;paint();
    const n=Date.now();if(n-lastField>290){lastField=n;fcb.forEach(f=>f(F));scb.forEach(f=>f(St));}
    if(!raf)draw();}

  /* ---- derived display data */
  function prep(){const{nr,nz,solid}=F,n=nr*nz,sp=new Float32Array(n),me=new Float32Array(n);
    for(let k=0;k<n;k++){me[k]=Math.hypot(F.ur[k],F.uz[k]);sp[k]=Math.hypot(me[k],F.ut[k]);}
    const ext=q=>{const a=Float32Array.from(q);let s=Uint8Array.from(solid);for(let p=0;p<4;p++){const t=s.slice();for(let j=0;j<nz;j++)for(let i=0;i<nr;i++){const k=j*nr+i;if(!s[k])continue;let v=0,c=0;if(i>0&&!s[k-1]){v+=a[k-1];c++;}if(i<nr-1&&!s[k+1]){v+=a[k+1];c++;}if(j>0&&!s[k-nr]){v+=a[k-nr];c++;}if(j<nz-1&&!s[k+nr]){v+=a[k+nr];c++;}if(c){a[k]=v/c;t[k]=0;}}s=t;}return a;};
    Fx={sp:ext(sp),me:ext(me),c:ext(F.c),sh:ext(F.shear)};
    const pct=(q,p)=>{const a=[];for(let k=0;k<n;k+=2)if(!solid[k])a.push(q[k]);a.sort((x,y)=>x-y);return a[Math.floor(a.length*p)]||0;};
    const hold=(old,x)=>{const v=nice(Math.max(x,1e-4));return v>old||x<old*.45?v:old;};
    vScale=hold(vScale,pct(sp,.997));mScale=hold(mScale,pct(me,.99));sScale=Math.max(1,Math.pow(10,Math.ceil(Math.log10(Math.max(pct(F.shear,.995),1e-2)))));
    const want=St.meanMeridional>1e-6?.09*(F.zMax-F.zMin)/St.meanMeridional:1;pf=[.25,.5,1,2,5,10,20,50,100,200].reduce((a,b)=>Math.abs(Math.log(b/want))<Math.abs(Math.log(a/want))?b:a);
    if((layer==='stream')&&(frameN++%3===0||!contours))contours=march();}
  function samp(a,r,z){const x=Math.min(Math.max(r/F.rMax*F.nr-.5,0),F.nr-1.001),y=Math.min(Math.max((z-F.zMin)/(F.zMax-F.zMin)*F.nz-.5,0),F.nz-1.001),i=x|0,j=y|0,u=x-i,v=y-j,k=j*F.nr+i;
    return(a[k]*(1-u)+a[k+1]*u)*(1-v)+(a[k+F.nr]*(1-u)+a[k+F.nr+1]*u)*v;}
  function march(){ // stream-function contours, marching squares on the cell corners
    const{nr,nz,psi}=F,w=nr+1;let m=0;for(let k=0;k<psi.length;k++)m=Math.max(m,Math.abs(psi[k]));const segs=[];if(m<1e-9)return segs;
    const dr=F.rMax/nr,dz=(F.zMax-F.zMin)/nz;
    for(let q=-9;q<=9;q++){const c=(q<0?-1:1)*(Math.abs(q)<1?0:Math.pow(Math.abs(q)/9.6,1.35))*m;if(q===0)continue;
      for(let j=0;j<nz;j++)for(let i=0;i<nr;i++){const k=j*w+i,a=psi[k]-c,b=psi[k+1]-c,d=psi[k+w]-c,e=psi[k+w+1]-c;if((a>0)===(b>0)&&(a>0)===(d>0)&&(a>0)===(e>0))continue;const p=[];
        if((a>0)!==(b>0))p.push(i+a/(a-b),j);if((b>0)!==(e>0))p.push(i+1,j+b/(b-e));if((d>0)!==(e>0))p.push(i+d/(d-e),j+1);if((a>0)!==(d>0))p.push(i,j+a/(a-d));
        for(let s=0;s+3<p.length;s+=4)segs.push(p[s]*dr,F.zMin+p[s+1]*dz,p[s+2]*dr,F.zMin+p[s+3]*dz);}}
    return segs;}

  /* ---- layout */
  function theme(){const c=getComputedStyle(box),g=n=>c.getPropertyValue(n).trim()||'#888';th={bg:g('--surface'),bg2:g('--surface-2'),ink:g('--ink'),ink2:g('--ink-2'),ink3:g('--ink-3'),line:g('--line'),accent:g('--accent'),warn:g('--warn'),c1:g('--c1'),c2:g('--c2'),font:c.fontFamily||'sans-serif',dark:/dark/.test(c.colorScheme)||doc.documentElement.getAttribute('data-theme')==='dark'};imgDirty=true;}
  function size(){const bw=box.clientWidth;if(!bw)return;box.classList.toggle('wide',panel&&bw>=760);box.classList.toggle('nar',bw<560);
    const w=cv.parentNode.clientWidth;if(!w)return;W=w;dpr=Math.min(2,window.devicePixelRatio||1);
    const g=R&&R.geom,ml=44,mr=W<440?56:74,mt=20,mb=30;let h=420;
    if(g){const tot=g.Hs+(g.headDepth||0)+HR(g),sW=(W-ml-mr)/(g.T+.06),maxH=opts.height||Math.min(700,Math.max(430,(window.innerHeight||800)*.86)),s=Math.min(sW,(maxH-mt-mb)/tot);h=Math.max(300,Math.round(s*tot+mt+mb));
      const cxm=ml+(W-ml-mr)/2;L={s,cx:cxm,y0:mt+(g.Hs+HR(g))*s,X:r=>cxm+r*s,Y:z=>mt+(g.Hs+HR(g)-z)*s,barX:Math.min(W-mr+14,cxm+(g.T/2+.03)*s+22),left:cxm-(g.T/2+.03)*s};}
    Hc=h;cv.style.height=h+'px';cv.width=Math.round(W*dpr);cv.height=Math.round(h*dpr);imgDirty=true;draw();chart();}

  /* ---- raster of the chosen layer, computed per device pixel */
  function raster(){if(!F||!L||!Fx)return;imgDirty=false;const g=R.geom,q=Math.min(dpr,1.5),w=Math.max(8,Math.round(F.rMax*L.s*q)),h=Math.max(8,Math.round((F.zMax-F.zMin)*L.s*q));
    if(img.width!==2*w||img.height!==h){img.width=2*w;img.height=h;}
    const id=ix.createImageData(2*w,h),d=id.data,nr=F.nr,nz=F.nz;
    const A=layer==='tracer'?Fx.c:layer==='shear'?Fx.sh:layer==='stream'?null:Fx.sp;
    const T=layer==='tracer'?(th.dark?DYE_D:DYE_L):layer==='shear'?INFERNO:layer==='dead'?(th.dark?GREY_D:GREY_L):VIRIDIS;
    const wn=hex(/^#/.test(th.warn)?th.warn:'#A65B00'),thr=St.deadAt,lp=Math.max(6,Math.round(8*q)),ls=Math.max(1.6,1.8*q);
    const xi=new Int32Array(w),xu=new Float32Array(w);for(let x=0;x<w;x++){const p=Math.min(Math.max((x+.5)/w*nr-.5,0),nr-1.001);xi[x]=p|0;xu[x]=p-(p|0);}
    for(let y=0;y<h;y++){const p=Math.min(Math.max((1-(y+.5)/h)*nz-.5,0),nz-1.001),j=p|0,v=p-j,k0=j*nr;
      for(let x=0;x<w;x++){let r,gg,b;
        if(!A){r=13;gg=27;b=42;}else{const k=k0+xi[x],u=xu[x],a=(A[k]*(1-u)+A[k+1]*u)*(1-v)+(A[k+nr]*(1-u)+A[k+nr+1]*u)*v;
          let t=layer==='tracer'?a/2:layer==='shear'?1+Math.log10(Math.max(a,1e-9)/sScale)/3:a/vScale;t=t<0?0:t>1?1:t;const m=((t*255+.5)|0)*3;r=T[m];gg=T[m+1];b=T[m+2];
          if(layer==='dead'&&a<thr){r=r*.72+wn[0]*.28;gg=gg*.72+wn[1]*.28;b=b*.72+wn[2]*.28;}}
        const o1=(y*2*w+w+x)*4,o2=(y*2*w+w-1-x)*4;d[o1]=d[o2]=r;d[o1+1]=d[o2+1]=gg;d[o1+2]=d[o2+2]=b;d[o1+3]=d[o2+3]=255;
        if(layer==='dead'){const k=k0+xi[x],u=xu[x],a=(A[k]*(1-u)+A[k+1]*u)*(1-v)+(A[k+nr]*(1-u)+A[k+nr+1]*u)*v;if(a<thr){if((w+x+y)%lp<ls){d[o1]=wn[0];d[o1+1]=wn[1];d[o1+2]=wn[2];}if((w-1-x+y)%lp<ls){d[o2]=wn[0];d[o2+1]=wn[1];d[o2+2]=wn[2];}}}}}
    ix.putImageData(id,0,0);}

  function liquidPath(c){const g=R.geom,Rr=g.T/2;c.beginPath();c.moveTo(L.X(-Rr),L.Y(g.liquidZ));c.lineTo(L.X(-Rr),L.Y(0));for(let i=-40;i<=40;i++)c.lineTo(L.X(Rr*i/40),L.Y(Core.bottomZ(g,Rr*i/40)));c.lineTo(L.X(Rr),L.Y(0));c.lineTo(L.X(Rr),L.Y(g.liquidZ));c.closePath();}

  /* ---- impellers as projected 3D polygons; x = across, dep > 0 = behind the shaft */
  function impPolys(){const g=R.geom,P=[],add=(pts,sh,rb)=>{let d=0;pts.forEach(p=>d+=p[2]);P.push({p:pts,d:d/pts.length,sh,rb});};
    const pt=(r,f,t,z)=>[r*Math.cos(f)-t*Math.sin(f),z,r*Math.sin(f)+t*Math.cos(f)];
    g.impellers.forEach(im=>{const Rr=im.D/2,n=im.blades||2,W0=im.W||.15*im.D,k=im.key,rs=g.shaft.d/2,a0=ang+(im.phaseDeg||0)*Math.PI/180,sg=Core.pumpSign(R,im,pump);
      if(k==='ribbon'||k==='spiral'){const pm=im.pitchM||(k==='ribbon'?im.D:Math.PI*im.D*Math.tan((im.pitchDeg||15)*Math.PI/180)),z0=im.z,H=im.height,st=im.starts||n,N=Math.ceil(H/pm*26),kap=-(sg||-1);
        for(let s=0;s<st;s++)for(let q=0;q<N;q++){const z=z0+H*q/N,z2=z0+H*(q+1)/N;if(im.interrupted&&im.armPitch){const u=((z-z0)/im.armPitch)%1;if(u>1-(im.gap||0)/im.armPitch*1.4)continue;}
          const f=a0+s*2*Math.PI/st+kap*2*Math.PI*(z-z0)/pm,f2=f+kap*2*Math.PI*(z2-z)/pm;add([pt(Rr-W0,f,0,z),pt(Rr,f,0,z),pt(Rr,f2,0,z2),pt(Rr-W0,f2,0,z2)],.55+.35*Math.cos(f+.6),1);}
        const na=im.armPitch?Math.max(2,Math.round(H/im.armPitch)):Math.max(3,Math.round(H/pm*2)+1);for(let q=0;q<na;q++){const z=z0+H*(q+(im.armPitch?.4:0))/(im.armPitch?na:Math.max(1,na-1)),f=a0+kap*2*Math.PI*(z-z0)/pm,t=.012*im.D;for(let s=0;s<st;s++){const ff=f+s*2*Math.PI/st;add([pt(rs,ff,0,z-t),pt(Rr-W0*.5,ff,0,z-t),pt(Rr-W0*.5,ff,0,z+t),pt(rs,ff,0,z+t)],.6);}}
      }else if(k==='anchor'){const top=im.z+im.height,cl=Math.max(.015*g.T,.012);
        for(let b=0;b<n;b++){const f=a0+b*2*Math.PI/n;const zb=r=>Math.max(Core.bottomZ(g,Math.min(g.T/2,r+(g.T/2-Rr)))+cl,-1e9),m=10,ab=[],at2=[];
          for(let q=0;q<m;q++){const r1=rs+(Rr-rs)*q/m,r2=rs+(Rr-rs)*(q+1)/m;ab.push(pt(r1,f,0,zb(r1)));at2.push(pt(r1,f,0,zb(r1)+W0*.9));if(q===m-1){ab.push(pt(r2,f,0,zb(r2)));at2.push(pt(r2,f,0,zb(r2)+W0*.9));add(ab.concat(at2.reverse()),.72);}}
          add([pt(Rr-W0,f,0,zb(Rr)),pt(Rr,f,0,zb(Rr)),pt(Rr,f,0,top),pt(Rr-W0,f,0,top)],.78);
          const zt=top-.18*im.height;add([pt(rs,f,0,zt-W0*.2),pt(Rr-W0,f,0,zt-W0*.2),pt(Rr-W0,f,0,zt+W0*.2),pt(rs,f,0,zt+W0*.2)],.66);}
      }else{
        if(k==='rushton'||k==='sawtooth'){const rd=k==='rushton'?.375*im.D:Rr*.97,t=Math.max(.006,.008*im.D),ps=[];for(const s of[-1,1])for(const e of[-1,1])ps.push([rd*s*e,im.z+s*t,0]);add([ps[0],ps[1],ps[2],ps[3]].sort((a,b)=>a[1]-b[1]||a[0]-b[0]).map((p,i,a)=>i<2?a[i]:a[5-i]),.7);}
        const m=k==='hydrofoil'||k==='curved2'?6:1;
        for(let b=0;b<n;b++){const f0=a0+b*2*Math.PI/n;const lo=[],hi=[],r0=k==='rushton'?.25*im.D:k==='sawtooth'?Rr*.9:rs;
          for(let q=0;q<m;q++){const e=u=>{const r=r0+(Rr-r0)*u;let w=W0,be=(im.pitchDeg||45)*Math.PI/180,f=f0;if(k==='hydrofoil'){w=W0*(1.15-.4*u);be*=1.35-.6*u;}if(k==='curved2'){f=f0-.42*u*u;be*=u>.5?.75:1.1;}
              if(sg>0)be=-be;return[pt(r,f,-w/2*Math.cos(be),im.z-w/2*Math.sin(be)),pt(r,f,w/2*Math.cos(be),im.z+w/2*Math.sin(be))];};
            const A=e(q/m),B=e((q+1)/m);if(k==='sawtooth'){const s=b%2?1:-1,h=W0/2;add([pt(r0,f0,0,im.z),pt(Rr,f0,0,im.z),pt(Rr,f0,.08*Rr,im.z+s*h),pt(r0,f0,.08*Rr,im.z+s*h)],.6+.3*Math.cos(f0));}
            else {lo.push(A[0]);hi.push(A[1]);if(q===m-1){lo.push(B[0]);hi.push(B[1]);add(lo.concat(hi.reverse()),.5+.4*Math.abs(Math.cos(f0+.5)));}}}}
      }
      const hb=Math.min(.6*W0,.12*im.D)/2;if(!Core.CLOSE[k])P.push({p:[[-rs*1.5,im.z-hb,-rs],[rs*1.5,im.z-hb,-rs],[rs*1.5,im.z+hb,-rs],[-rs*1.5,im.z+hb,-rs]],d:-1e-4,sh:.8});});
    return P.sort((a,b)=>b.d-a.d);}
  function metal(s){const v=Math.max(0,Math.min(1,s)),a=th.dark?[92,110,126]:[126,143,158],b=th.dark?[206,219,230]:[236,241,245];return'rgb('+a.map((x,i)=>Math.round(x+(b[i]-x)*v)).join(',')+')';}

  /* ---- particles */
  function seed(p){const g=R.geom;for(let q=0;q<30;q++){const r=F.rMax*Math.sqrt(Math.random()),z=F.zMin+(F.zMax-F.zMin)*Math.random();if(z>Core.bottomZ(g,r)+.01){p.x=r*(Math.random()<.5?-1:1);p.z=z;break;}}p.n=0;p.h.fill(0);p.life=2+Math.random()*4;}
  const HL=26;
  function moveParts(dt){const n=Math.round(Math.min(620,Math.max(230,L.s*R.geom.T*1.5)));while(parts.length<n){const p={h:new Float32Array(HL*2),n:0};seed(p);p.life*=Math.random();parts.push(p);}parts.length=n;
    const sdt=dt*pf;for(const p of parts){p.life-=dt;const a=Math.abs(p.x),sx=p.x<0?-1:1;let u=samp(F.ur,a,p.z),w=samp(F.uz,a,p.z);const a2=Math.abs(a+u*sdt/2),z2=p.z+w*sdt/2;u=samp(F.ur,a2,z2);w=samp(F.uz,a2,z2);
      const na=a+u*sdt;p.x=sx*na;p.z+=w*sdt;p.v=Math.hypot(u,w);if(p.life<0||na>F.rMax||p.z>F.zMax||p.z<Core.bottomZ(R.geom,na)){seed(p);continue;}
      p.h.copyWithin(2,0,HL*2-2);p.h[0]=p.x;p.h[1]=p.z;if(p.n<HL)p.n++;}}
  function drawParts(strong){const bins=strong?8:1;cx.lineCap='round';
    for(let b=0;b<bins;b++){const m=Math.round((b+.7)/bins*255)*3;const col=strong?`${FLOW[m]},${FLOW[m+1]},${FLOW[m+2]}`:'255,255,255';
      for(let s=0;s<3;s++){cx.beginPath();for(const p of parts){if(p.n<3)continue;if(strong){const q=Math.min(7,(p.v/mScale*8)|0);if(q!==b)continue;}
          const a=Math.floor(p.n*s/3),e=Math.min(p.n-1,Math.floor(p.n*(s+1)/3));if(e<=a)continue;cx.moveTo(L.X(p.h[a*2]),L.Y(p.h[a*2+1]));for(let q=a+1;q<=e;q++)cx.lineTo(L.X(p.h[q*2]),L.Y(p.h[q*2+1]));}
        cx.strokeStyle=`rgba(${col},${(strong?[1,.75,.4]:[.62,.34,.14])[s]})`;cx.lineWidth=(strong?[2.2,1.8,1.3]:[1.3,1.1,.9])[s];cx.stroke();}}}

  /* ---- main drawing */
  function text(t,x,y,al,col,sz,wt){cx.fillStyle=col||th.ink2;cx.font=`${wt||400} ${sz||12}px ${th.font}`;cx.textAlign=al||'left';cx.textBaseline='middle';cx.fillText(t,x,y);}
  function draw(){if(!W)return;cx.setTransform(dpr,0,0,dpr,0,0);cx.clearRect(0,0,W,Hc);cx.fillStyle=th.bg;cx.fillRect(0,0,W,Hc);
    if(!R||!R.geom||!L||err){text(err||t_('Correct the inputs to run the simulation.'),W/2,Hc/2,'center',th.ink2,14);return;}
    if(!F){text(t_('Preparing the flow grid'),W/2,Hc/2,'center',th.ink2,14);return;}
    if(imgDirty)raster();const g=R.geom,X=L.X,Y=L.Y,Rr=g.T/2,s=L.s;
    /* head space */
    cx.fillStyle=th.bg2;cx.fillRect(X(-Rr),Y(g.Hs),g.T*s,(g.Hs-g.liquidZ)*s);if(g.roofHeight>0){cx.beginPath();roofLine(g).forEach((p,i)=>i?cx.lineTo(X(p[0]),Y(p[1])):cx.moveTo(X(p[0]),Y(p[1])));cx.closePath();cx.fill();}
    cx.save();liquidPath(cx);cx.clip();cx.imageSmoothingEnabled=true;cx.imageSmoothingQuality='high';cx.drawImage(img,X(-Rr),Y(g.liquidZ),g.T*s,(F.zMax-F.zMin)*s);
    if(layer==='stream'&&contours){cx.beginPath();for(let i=0;i<contours.length;i+=4){for(const m of[1,-1]){cx.moveTo(X(m*contours[i]),Y(contours[i+1]));cx.lineTo(X(m*contours[i+2]),Y(contours[i+3]));}}cx.strokeStyle='rgba(150,185,215,.34)';cx.lineWidth=1;cx.stroke();}
    if(layer==='speed'||layer==='stream')drawParts(layer==='stream');cx.restore();
    /* baffles in the section plane */
    if(g.baffles){const b=g.baffles,o=Rr-(b.gap||0);for(const m of[-1,1]){const x=X(m*(o-b.W/2))-b.W*s/2,y=Y(Math.min(b.z1,g.Hs)),h=(Math.min(b.z1,g.Hs)-b.z0)*s;cx.fillStyle=layer==='tracer'&&!th.dark?'rgba(15,36,56,.10)':'rgba(225,235,243,.20)';cx.fillRect(x,y,b.W*s,h);cx.strokeStyle=layer==='tracer'&&!th.dark?'rgba(15,36,56,.5)':'rgba(235,242,248,.65)';cx.lineWidth=1;cx.strokeRect(x+.5,y+.5,b.W*s-1,h-1);}}
    /* liquid surface */
    cx.strokeStyle=th.accent;cx.lineWidth=1.5;cx.beginPath();cx.moveTo(X(-Rr),Y(g.liquidZ));cx.lineTo(X(Rr),Y(g.liquidZ));cx.stroke();
    /* shaft and impellers, back to front */
    const P=impPolys(),rs=Math.max(g.shaft.d/2*s,1.8),zt=Math.min(g.shaft.zTop,g.Hs+HR(g)-.02),poly=q=>{cx.beginPath();q.p.forEach((p,i)=>i?cx.lineTo(X(p[0]),Y(p[1])):cx.moveTo(X(p[0]),Y(p[1])));cx.closePath();cx.fillStyle=metal(q.d>0?q.sh*.65:q.sh);cx.fill();cx.lineWidth=.8;if(q.rb){cx.strokeStyle=cx.fillStyle;cx.stroke();cx.beginPath();for(const[a,b]of[[3,0],[1,2]]){cx.moveTo(X(q.p[a][0]),Y(q.p[a][1]));cx.lineTo(X(q.p[b][0]),Y(q.p[b][1]));}}cx.strokeStyle=th.dark?'rgba(8,16,24,.75)':'rgba(30,46,62,.7)';cx.stroke();};
    P.filter(q=>q.d>0).forEach(poly);
    const gr=cx.createLinearGradient(X(0)-rs,0,X(0)+rs,0);gr.addColorStop(0,metal(.2));gr.addColorStop(.4,metal(1));gr.addColorStop(1,metal(.1));cx.fillStyle=gr;cx.fillRect(X(0)-rs,Y(zt),2*rs,(zt-g.shaft.zBottom)*s);cx.strokeStyle=th.dark?'rgba(8,16,24,.75)':'rgba(30,46,62,.7)';cx.lineWidth=.8;cx.strokeRect(X(0)-rs,Y(zt),2*rs,(zt-g.shaft.zBottom)*s);
    P.filter(q=>q.d<=0).forEach(poly);
    /* vessel wall (drawn at least 3 px thick, not to scale) */
    const tw=Math.max(3,g.wall*s),e=tw/2/s;cx.lineJoin='round';cx.strokeStyle=th.dark?'#9FB2C3':'#3D5468';cx.lineWidth=tw;cx.beginPath();cx.moveTo(X(-Rr-e),Y(g.Hs));cx.lineTo(X(-Rr-e),Y(0));for(let i=-40;i<=40;i++)cx.lineTo(X((Rr+e)*i/40),Y(Core.bottomZ(g,Rr*i/40)-e));cx.lineTo(X(Rr+e),Y(0));cx.lineTo(X(Rr+e),Y(g.Hs));cx.stroke();
    if(g.roof==='open'){}else if(g.roofHeight>0){cx.lineWidth=Math.max(2,tw*.7);for(const m of[-1,1]){cx.beginPath();let on=0;roofLine(g).filter(p=>p[0]*m>=0&&Math.abs(p[0])*s>rs+3).forEach(p=>{on++?cx.lineTo(X(p[0]),Y(p[1])):cx.moveTo(X(p[0]),Y(p[1]))});cx.stroke();}}
    else{cx.lineWidth=Math.max(2,tw*.7);cx.beginPath();cx.moveTo(X(-Rr-e*2),Y(g.Hs));cx.lineTo(X(0)-rs-3,Y(g.Hs));cx.moveTo(X(0)+rs+3,Y(g.Hs));cx.lineTo(X(Rr+e*2),Y(g.Hs));cx.stroke();}
    jacketBars(cx,g,X,Y,s,tw,th);
    /* z scale */
    const lx=X(-Rr-2*e)-8,step=(g.Hs+(g.headDepth||0))*s/1<260?1:(g.Hs>8?2:1);cx.strokeStyle=th.ink3;cx.lineWidth=1;cx.beginPath();cx.moveTo(lx,Y(g.Hs));cx.lineTo(lx,Y(-(g.headDepth||0)));for(let z=Math.ceil(-(g.headDepth||0));z<=g.Hs+1e-6;z+=step){cx.moveTo(lx-4,Y(z));cx.lineTo(lx,Y(z));}cx.stroke();
    for(let z=Math.ceil(-(g.headDepth||0));z<=g.Hs+1e-6;z+=step)text(String(z),lx-7,Y(z),'right',th.ink2,11.5);text(t_('z, m'),g.roofHeight>0?lx-6:lx-2,Y(g.Hs)-(g.roofHeight>0?2:12),g.roofHeight>0?'right':'center',th.ink2,11.5);
    /* r scale */
    const by=Y(-(g.headDepth||0))+13;cx.beginPath();cx.moveTo(X(-Rr),by);cx.lineTo(X(Rr),by);for(const r of[-Rr,0,Rr]){cx.moveTo(X(r),by-3);cx.lineTo(X(r),by+3);}cx.strokeStyle=th.ink3;cx.stroke();text(t_('Tank diameter')+' '+sig(g.T,3)+' '+t_('m'),X(0),by+10,'center',th.ink2,11.5);
    bar();if(probe)drawProbe();}
  function bar(){const y0=L.Y(R.geom.Hs)+24,h=Math.min(330,Hc-y0-70),x=L.barX,w=13;let T,tk,un,lab;
    if(layer==='tracer'){T=th.dark?DYE_D:DYE_L;tk=[0,.5,1,1.5,2].map(v=>[v/2,v===2?'2+':String(v)]);un='c/mean';}
    else if(layer==='shear'){T=INFERNO;tk=[3,2,1,0].map(q=>[1-q/3,sig(sScale/Math.pow(10,q))]);un='1/s';}
    else{const m=layer==='stream'?mScale:vScale;T=layer==='dead'?(th.dark?GREY_D:GREY_L):layer==='stream'?FLOW:VIRIDIS;tk=ticksOf(m).map(v=>[v/m,sig(v,2)]);un='m/s';}
    const n=Math.ceil(h);for(let i=0;i<n;i++){const m=Math.round((1-i/(n-1))*255)*3;cx.fillStyle=`rgb(${T[m]},${T[m+1]},${T[m+2]})`;cx.fillRect(x,y0+i,w,1.6);}
    cx.strokeStyle=th.ink3;cx.lineWidth=1;cx.strokeRect(x+.5,y0+.5,w-1,h-1);
    tk.forEach(([f,t])=>{const y=y0+h*(1-f);cx.beginPath();cx.moveTo(x+w,y);cx.lineTo(x+w+4,y);cx.stroke();text(t,x+w+7,y,'left',th.ink2,11.5);});if(un.length>4&&W-x<70)text(un,W-4,y0-13,'right',th.ink,12,600);else text(un,x,y0-13,'left',th.ink,12,600);
    if(layer==='dead'){const y=y0+h+16;cx.fillStyle=th.warn;cx.globalAlpha=.3;cx.fillRect(x,y,w,w);cx.globalAlpha=1;cx.strokeStyle=th.warn;cx.lineWidth=1.8;cx.beginPath();cx.moveTo(x,y+w);cx.lineTo(x+w,y);cx.moveTo(x,y+w/2);cx.lineTo(x+w/2,y);cx.moveTo(x+w/2,y+w);cx.lineTo(x+w,y+w/2);cx.stroke();text(St.deadPct.toFixed(1)+'%',W-4<x+w+46?x-4:x+w+5,W-4<x+w+46?y+25:y+7,'left',th.ink,12,600);text('<'+sig(St.deadAt,2),W-4<x+w+46?x-4:x,W-4<x+w+46?y+42:y+26,'left',th.ink2,11.5);}}

  /* ---- probe */
  function inside(r,z){const g=R.geom;return Math.abs(r)<=g.T/2&&z<=g.liquidZ&&z>=Core.bottomZ(g,r);}
  function at(e){const b=cv.getBoundingClientRect(),x=(e.clientX-b.left)*W/b.width,y=(e.clientY-b.top)*W/b.width;return{r:(x-L.cx)/L.s,z:R.geom.Hs+HR(R.geom)-(y-20)/L.s};}
  function setProbe(p,touch){if(!p||!F||!inside(p.r,p.z)){probe=null;tip.hidden=true;if(!raf)draw();return;}probe=p;p.touch=touch;tipText();if(!raf)draw();}
  function tipText(){const p=probe;if(!p||!F)return;const a=Math.abs(p.r),ur=samp(F.ur,a,p.z),ut=samp(F.ut,a,p.z),uz=samp(F.uz,a,p.z),row=(k,v)=>`<div><span>${t_(k)}</span><b>${v}</b></div>`;
    const html=row('r, z',a.toFixed(2)+', '+p.z.toFixed(2)+' m')+row('Speed',spd(Math.hypot(ur,ut,uz))+' m/s')+row('Radial',spd(Math.abs(ur))+(ur>.0005?' '+t_('out'):ur<-.0005?' '+t_('in'):''))+row('Rotating',spd(ut))+row('Axial',spd(Math.abs(uz))+(uz>.0005?' '+t_('up'):uz<-.0005?' '+t_('down'):''))+row('Shear rate',sig(samp(F.shear,a,p.z),2)+' 1/s')+(St.tInj>=0?row('Dye, c / mean',samp(F.c,a,p.z).toFixed(2)):'');
    let d=tip.firstElementChild;if(!d||!d.dataset||!d.dataset.t){tip.innerHTML='<section data-t="1"></section><button type="button" class="simx-b" data-a="here">'+svg('drop')+t_('Inject dye here')+'</button>';d=tip.firstElementChild;}d.innerHTML=html;tip.lastElementChild.style.display=p.touch?'':'none';
    tip.hidden=false;const x=L.X(p.r),y=L.Y(p.z),h=tip.offsetHeight,w=tip.offsetWidth;tip.style.left=Math.max(4,Math.min(W-w-4,x+14+w>W?x-w-14:x+14))+'px';tip.style.top=Math.max(4,Math.min(Hc-h-4,y-h/2))+'px';}
  function drawProbe(){const x=L.X(probe.r),y=L.Y(probe.z);for(const[c,w]of[['rgba(0,0,0,.6)',3.4],['#fff',1.6]]){cx.strokeStyle=c;cx.lineWidth=w;cx.beginPath();cx.arc(x,y,5.5,0,7);cx.stroke();}}
  let lastTouch=0;
  cv.addEventListener('pointermove',e=>{if(e.pointerType==='mouse'&&L&&R&&R.geom)setProbe(at(e),false);});
  cv.addEventListener('pointerleave',e=>{if(e.pointerType==='mouse')setProbe(null);});
  cv.addEventListener('pointerup',e=>{if(e.pointerType!=='mouse')lastTouch=Date.now();});
  cv.addEventListener('click',e=>{if(!L||!R||!R.geom)return;const p=at(e);if(Date.now()-lastTouch<700)setProbe(p,true);else if(inside(p.r,p.z))injectAt(p.r,p.z);});
  cv.addEventListener('keydown',e=>{const d={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,1],ArrowDown:[0,-1]}[e.key];if(!R||!R.geom)return;if(d){e.preventDefault();const p=probe||{r:R.geom.T/4,z:R.geom.liquidZ/2},q={r:p.r+d[0]*.05,z:p.z+d[1]*.05};if(inside(q.r,q.z))setProbe(q,false);}else if(e.key==='Enter'&&probe)injectAt(probe.r,probe.z);else if(e.key==='Escape')setProbe(null);});
  function injectAt(r,z){send({cmd:'inject',r:r==null?undefined:Math.abs(r),z});if(layer!=='tracer')setLayer('tracer');if(!playing)run();}

  /* ---- text panel and chart */
  function set(n,t){const e=out(n);if(e&&e.textContent!==t)e.textContent=t;}
  const sec=t=>t>=3600?(t/3600).toFixed(1)+' h':t>=600?(t/60).toFixed(0)+' min':t.toFixed(0)+' s';
  function paint(){if(!St)return;const s=St;
    const time=t_('Simulated time')+' '+s.t.toFixed(1)+' s'+(s.ended?', '+t_('finished'):playing&&s.rate_x?', '+t_('running at')+' '+(s.rate_x>=10?s.rate_x.toFixed(0):s.rate_x.toFixed(1))+'x '+t_('real time'):playing?'':', '+t_('paused'))+(layer==='speed'||layer==='stream'?'. '+t_('Particle trails at')+' '+pf+'x':'');
    set('time',time);set('desc',t_(DESC[layer]));tipText();if(!panel)return;
    set('t95',s.blendT95?sec(s.blendT95):s.projT95?'~'+sec(s.projT95):'-');set('tc',R.mixT?sec(R.mixT):'-');
    let c;if(s.tInj<0)c=t_('The flow is starting up. Dye is added at the inlet radius when it has developed.');else if(s.blendT95||s.projT95&&s.cov<.5){const q=(s.blendT95||s.projT95)/R.mixT;c=(s.blendT95?'':t_('Projected from the decay so far.')+' ')+(q<.5||q>2?t_('The model time is')+' '+(q<1?(1/q).toFixed(1)+' '+t_('times shorter'):q.toFixed(1)+' '+t_('times longer'))+' '+t_('than the calculated time. Do not use it for batch planning.'):t_('The two agree within a factor of 2.'))+(s.early?' '+t_('Dye was added before the flow had developed.'):'');}
    else c=s.ended?t_('The dye did not reach 95 % in this run.'):s.projT95?t_('Projected from the decay so far.'):t_('Dye test running for')+' '+sec(s.tDye)+'.';
    if(R.mixInfo&&R.mixInfo.valid===false)c+=' '+t_('The correlation is outside its range here.');set('cmp',c);
    const row=(k,v)=>`<span>${t_(k)}</span><b>${v}</b>`,im=s.imps[0],dirn=im?(im.sg?t_((im.sg<0?'Down':'Up')+(Core.CLOSE[im.key]?' at the wall':' at the shaft')):t_(Core.RADIAL[im.key]?'Radial, two loops':'Rotating only')):'-';
    out('tab').innerHTML=row('Pumping',dirn)+row('Mean speed',sig(s.meanU,2)+' m/s')+row('Mean axial and radial',sig(s.meanMeridional,2)+' m/s')+row('Highest speed',sig(s.maxU,2)+' m/s')+row('Resting liquid',s.deadPct.toFixed(1)+' %')+row('Circulation loops per minute',sig(s.turnoverMin,2))+row('Flow state',t_(s.frozen?'Steady':s.developed?'Developed':'Starting up'));
    chart();}
  function chart(){if(!ch||!R)return;const w=ch.clientWidth,h=ch.clientHeight;if(!w)return;if(ch.width!==Math.round(w*dpr)||ch.height!==Math.round(h*dpr)){ch.width=Math.round(w*dpr);ch.height=Math.round(h*dpr);}
    const c=ch.getContext('2d');c.setTransform(dpr,0,0,dpr,0,0);c.clearRect(0,0,w,h);const l=38,r=10,t=8,b=32,lo=.01,hi=10,tm=ht.length?ht[ht.length-1]:0,xm=nice(Math.max(tm*1.04,Math.min((R.mixT||60),tm*2.5||60),10));
    const X=v=>l+(w-l-r)*v/xm,Y=v=>t+(h-t-b)*Math.log(hi/Math.min(hi,Math.max(lo,v)))/Math.log(hi/lo);c.font=`11.5px ${th.font}`;c.textBaseline='middle';
    [10,1,.1,.01].forEach(v=>{c.strokeStyle=th.line;c.lineWidth=1;c.beginPath();c.moveTo(l,Math.round(Y(v))+.5);c.lineTo(w-r,Math.round(Y(v))+.5);c.stroke();c.fillStyle=th.ink2;c.textAlign='right';c.fillText(String(v),l-6,Y(v));});
    const tk=ticksOf(xm);tk.forEach((v,i)=>{c.textAlign=i===tk.length-1?'right':'center';c.fillStyle=th.ink2;c.fillText(sig(v,3),X(v)+(i===tk.length-1?4:0),h-b+11);});c.textAlign='center';c.fillText(t_('Time since injection, s'),l+(w-l-r)/2,h-7);
    c.setLineDash([5,4]);c.strokeStyle=th.ink2;c.lineWidth=1.3;c.beginPath();c.moveTo(l,Y(.05));c.lineTo(w-r,Y(.05));c.stroke();c.setLineDash([]);c.fillStyle=th.ink;c.textAlign='right';c.fillText(t_('95 % mixed (CoV 0.05)'),w-r,Y(.05)-9);
    if(ht.length>1){c.strokeStyle=th.c1;c.lineWidth=2;c.lineJoin='round';c.beginPath();ht.forEach((v,i)=>i?c.lineTo(X(v),Y(hc[i])):c.moveTo(X(v),Y(hc[i])));c.stroke();const e=St.blendT95;if(e){c.fillStyle=th.c1;c.strokeStyle=th.bg;c.beginPath();c.arc(X(e),Y(.05),4.5,0,7);c.fill();c.stroke();}}
    else{c.fillStyle=th.ink2;c.textAlign='center';c.fillText(t_('Waiting for dye'),l+(w-l-r)/2,t+(h-t-b)*.3);}}

  /* ---- loop */
  function loop(ts){raf=0;if(dead||!active||!playing)return;const dt=Math.min(.05,(ts-lastT)/1000||.016);lastT=ts;if(F&&R&&R.geom){if(!reduce)ang+=2*Math.PI*(R.N||0)*dt;if(layer==='speed'||layer==='stream')moveParts(dt);draw();}raf=requestAnimationFrame(loop);}
  function kick(){if(!raf&&active&&playing&&!dead){lastT=performance.now();raf=requestAnimationFrame(loop);}}
  function ui(){if(!ctl)return;const b=$('[data-a=play]');b.innerHTML=svg(playing?'pause':'play')+t_(playing?'Pause':'Play');box.querySelectorAll('[data-l]').forEach(x=>{const on=x.dataset.l===layer;x.setAttribute('aria-checked',on);x.tabIndex=on?0:-1;});}
  function setLayer(l){if(!DESC[l])return;layer=l;imgDirty=true;contours=null;if(F&&l==='stream')contours=march();ui();paint();if(!raf)draw();}
  function run(){playing=true;ui();if(active)send({cmd:'run'});kick();}
  function pause(){playing=false;ui();send({cmd:'pause'});if(raf){cancelAnimationFrame(raf);raf=0;}draw();}
  function reset(){if(R&&R.geom){init();kick();if(!raf)draw();}}
  function setDesign(r){R=r;err='';setProbe(null);const im=r&&r.geom&&(r.geom.impellers||[]).find(q=>q.role!=='foam');const w=$('[data-w=pump]');
    if(w&&im){w.style.display=Core.RADIAL[im.key]?'none':'';const s=Core.pumpSign(r,im,'spec'),o=w.querySelectorAll('option'),pl=Core.CLOSE[im.key]?' at wall':' at shaft';o[0].textContent=t_(im.key==='anchor'&&!s?'None (flat blades)':(s<0?'Down':'Up')+pl+' (default)');o[1].textContent=t_('Down'+pl);o[2].textContent=t_('Up'+pl);}
    if(!r||r.ok===false||!r.geom){gen++;send({cmd:'pause'});F=null;St=null;ht=[];hc=[];size();draw();return;}
    size();init();kick();}
  box.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;if(b.dataset.l)setLayer(b.dataset.l);const a=b.dataset.a;if(a==='play')playing?pause():run();if(a==='reset'){playing=true;ui();reset();}if(a==='inj')injectAt();if(a==='here'&&probe){const p=probe;setProbe(null);injectAt(p.r,p.z);}});
  box.addEventListener('change',e=>{const a=e.target.dataset.a;if(a==='speed'){speed=+e.target.value;send({cmd:'speed',v:speed});}if(a==='pump'){pump=e.target.value;reset();}});
  const seg=$('.simx-seg');if(seg)seg.addEventListener('keydown',e=>{const d={ArrowRight:1,ArrowDown:1,ArrowLeft:-1,ArrowUp:-1}[e.key];if(!d)return;e.preventDefault();const i=LAYERS.findIndex(l=>l[0]===layer);setLayer(LAYERS[(i+d+LAYERS.length)%LAYERS.length][0]);$('[aria-checked=true]').focus();});
  const ro=typeof ResizeObserver!=='undefined'?new ResizeObserver(()=>{if(box.clientWidth&&(cv.parentNode.clientWidth!==W||!L))size();}):null;if(ro)ro.observe(box);else window.addEventListener('resize',size);
  const mo=new MutationObserver(()=>{theme();draw();chart();});mo.observe(doc.documentElement,{attributes:true,attributeFilter:['data-theme','class','style']});
  function applyActive(v){v=!!v;if(v===active)return;active=v;if(!v){send({cmd:'pause'});if(raf){cancelAnimationFrame(raf);raf=0;}}else{size();if(playing){send({cmd:'run'});kick();}}}
  let wantActive=true;const vis=()=>applyActive(wantActive&&!doc.hidden);doc.addEventListener('visibilitychange',vis);
  theme();ui();size();
  return{setDesign,setActive(v){wantActive=!!v;vis();},run,pause,reset,injectTracer:(r,z)=>injectAt(r,z),
    setOptions(o){o=o||{};if(o.layer)setLayer(o.layer);if(o.speed){speed=o.speed;send({cmd:'speed',v:speed});const q=$('[data-a=speed]');if(q&&[...q.options].some(x=>+x.value===speed))q.value=speed;}if(o.pump&&o.pump!==pump){pump=o.pump;const q=$('[data-a=pump]');if(q)q.value=pump;reset();}},
    getField:()=>F,getStats:()=>St,onField(f){fcb.push(f);return()=>fcb.splice(fcb.indexOf(f),1);},onStats(f){scb.push(f);return()=>scb.splice(scb.indexOf(f),1);},
    snapshot(){draw();return Promise.resolve(cv.toDataURL('image/png'));},mode:()=>mode,
    destroy(){dead=true;if(raf)cancelAnimationFrame(raf);if(worker)worker.terminate();if(ro)ro.disconnect();else window.removeEventListener('resize',size);mo.disconnect();doc.removeEventListener('visibilitychange',vis);box.remove();}};
}
/* head room above the shell in the drawing, roof outline [r, z], jacket shown as side bars */
function HR(g){return .32+(g.roofHeight||0);}
function roofLine(g){const R=g.T/2,h=g.roofHeight||0,o=[];if(g.roof==='cone')return[[-R,g.Hs],[0,g.Hs+h],[R,g.Hs]];for(let i=-24;i<=24;i++){const r=R*Math.sin(i/24*Math.PI/2);o.push([r,g.Hs-Core.bottomZ({T:g.T,bottom:'dished',headDepth:h},Math.abs(r))]);}return h?o:[[-R,g.Hs],[R,g.Hs]];}
function jacketBars(cx,g,X,Y,s,tw,th){const j=g.jacket;if(!j)return;const w=Math.max(4,j.depth*s);cx.save();cx.globalAlpha=.75;cx.strokeStyle=th.c2||th.warn;cx.lineWidth=1.4;for(const m of[-1,1]){const x=X(m*g.T/2)+m*(tw+1);cx.strokeRect(m>0?x:x-w,Y(j.z1),w,(j.z1-j.z0)*s);}cx.restore();}

/* ===================================================================== TANK WITHOUT AGITATOR: fill, drain and vent air */
/* Volume balance only: constant pump flow, flat surface. Air flow equals liquid flow (volume for volume); thermal breathing is not included.
   With the vent blocked the gas above the liquid expands at constant temperature: dp/dt = -p Q / Vgas. */
const TK={P0:1013.25};
function tankCore(R){const g=R.geom,Rr=g.T/2,hd=g.headDepth||0;
  const rAt=z=>{if(z>=0)return Rr;let a=0,b=Rr;for(let i=0;i<30;i++){const m=(a+b)/2;Core.bottomZ(g,m)<z?a=m:b=m;}return(a+b)/2;},N=400,T=[0];
  for(let i=1;i<=N;i++){const z=-hd+(i-.5)/N*hd,q=rAt(z);T.push(T[i-1]+Math.PI*q*q*hd/N);}const Vh=T[N],k=R.Vhead>0&&Vh?R.Vhead/Vh:1; // scaled so that the total agrees with the engine
  const vol=z=>z>=0?k*Vh+Math.PI*Rr*Rr*z:k*(x=>{const i=Math.min(N-1,x|0);return T[i]+(T[i+1]-T[i])*(x-i);})(Math.max(0,(z+hd)/hd*N));
  const lev=v=>{if(v>=k*Vh)return(v-k*Vh)/(Math.PI*Rr*Rr);let a=-hd,b=0;for(let i=0;i<40;i++){const m=(a+b)/2;vol(m)<v?a=m:b=m;}return(a+b)/2;};
  const l=R.levels,v0=vol(l.pumpTrip),v1=vol(l.LAHH),Vt=vol(g.Hs),allow=R.vessel.vacuum.allowMbar;
  const s={V:vol(Math.min(l.LAHH,g.liquidZ)),z:0,t:0,mode:'idle',p:0,air:0,why:''};s.z=lev(s.V);
  const start=m=>{s.mode=m;s.t=0;s.p=0;s.why='';if(m==='fill'&&s.V>v0+.7*(v1-v0))s.V=v0;if(m!=='fill'&&s.V<v0+.05*(v1-v0))s.V=v1;s.z=lev(s.V);};
  const step=dt=>{if(s.mode==='idle')return;let q=s.mode==='fill'?R.Qfill:-R.Qdrain,e=dt;const lim=q>0?(v1-s.V)/q:(v0-s.V)/q;if(e>=lim){e=Math.max(0,lim);s.why=q>0?'high':'low';}
    if(s.mode==='block'){const Vg=Vt-s.V;const full=x=>TK.P0*(Vg/(Vg+R.Qdrain*x)-1)+s.p*Vg/(Vg+R.Qdrain*x);if(-full(e)>=allow){let a=0,b=e;for(let i=0;i<40;i++){const m=(a+b)/2;-full(m)<allow?a=m:b=m;}e=b;s.why='vacuum';}s.p=full(e);s.air=0;}
    else{s.air=q>0?q:-q;const v=R.vent;s.p=v&&!v.na&&v.Qdesign>0?(q>0?1:-1)*v.dp/100*Math.pow(s.air*3600/v.Qdesign,2):0;}
    s.V+=q*e;s.t+=e;s.z=lev(s.V);if(s.why){const w=s.why;s.last=s.mode;s.mode='idle';if(w!=='vacuum')s.p=0;s.air=0;}};
  return{s,start,step,vol,lev,v0,v1,Vt,allow,rAt};}
function createTank(el,opts){
  opts=opts||{};const t_=trFn(opts),ctl=opts.controls!==false,doc=document;if(!doc.getElementById('simx-css')){const s=doc.createElement('style');s.id='simx-css';s.textContent=CSS;doc.head.appendChild(s);}
  const box=doc.createElement('div');box.className='simx simx-tank';box.innerHTML=`<p class="simx-na"><b>This tank has no agitator, so there is no mixing flow to simulate.</b> <span>This view shows filling, draining and the air that must pass through the vent.</span></p>
${ctl?`<div class="simx-bar"><button type="button" class="simx-b p" data-a="fill">Fill</button><button type="button" class="simx-b" data-a="drain">Drain</button><button type="button" class="simx-b" data-a="block">Drain with vent blocked</button><button type="button" class="simx-b" data-a="pause">Pause</button><label class="simx-f"><span>Level</span> <input type="range" data-a="lev" min="0" max="1000" aria-label="Liquid level"></label></div>`:''}
<div class="simx-body"><div class="simx-stage"><canvas role="img" aria-label="Tank cross-section with liquid level and vent air flow" style="cursor:default"></canvas><div class="simx-cap"><span data-o="msg" role="status"></span><span data-o="time"></span></div></div>
<div class="simx-side"><div class="simx-card"><h4>Liquid</h4><div class="simx-t" data-o="liq"></div></div><div class="simx-card"><h4>Vent</h4><div class="simx-t" data-o="air"></div><p class="simx-note" data-o="note"></p></div></div></div>
<p class="simx-lim"><b>Limits.</b> <span>Volume balance with constant pump flow. Air moved by temperature change and by steam or hot cleaning is not shown here, but is included in the vent size. Vacuum limit is preliminary.</span></p>`;
  trDom(box,t_);el.appendChild(box);const $=q=>box.querySelector(q),out=n=>$(`[data-o="${n}"]`),cv=$('canvas'),cx=cv.getContext('2d');
  let R=null,M=null,W=0,Hc=0,dpr=1,L=null,th={},raf=0,last=0,active=true,paused=false,dead=false,ph=0,rate=1,reduce=false;try{reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;}catch(e){}
  const theme=()=>{const c=getComputedStyle(box),g=n=>c.getPropertyValue(n).trim()||'#888';th={bg:g('--surface'),bg2:g('--surface-2'),ink:g('--ink'),ink2:g('--ink-2'),ink3:g('--ink-3'),line:g('--line'),accent:g('--accent'),warn:g('--warn'),crit:g('--crit'),c2:g('--c2'),font:c.fontFamily||'sans-serif',dark:doc.documentElement.getAttribute('data-theme')==='dark'};};
  function size(){const bw=box.clientWidth;if(!bw)return;box.classList.toggle('wide',bw>=760);box.classList.toggle('nar',bw<560);W=cv.parentNode.clientWidth;dpr=Math.min(2,window.devicePixelRatio||1);const g=R&&R.geom;let h=420;if(g){const leg=g.legs?g.legs.height:g.skirt?g.skirt.h:0,low=Math.max(g.headDepth||0,leg)+.3,top=(g.roofHeight||0)+1.0,tot=g.Hs+low+top,maxH=Math.min(700,Math.max(430,(window.innerHeight||800)*.86)),s=Math.min((W-(W<440?120:210))/(g.T+.9),(maxH-24)/tot);h=Math.max(300,Math.round(s*tot+24));const c=W*(W<440?.46:.47);L={s,low,X:r=>c+r*s,Y:z=>12+(g.Hs+top-z)*s};}
    Hc=h;cv.style.height=h+'px';cv.width=Math.round(W*dpr);cv.height=Math.round(h*dpr);draw();}
  const text=(t,x,y,al,col,wt,sz)=>{cx.font=`${wt||400} ${sz||12}px ${th.font}`;cx.textAlign=al||'left';cx.textBaseline='middle';cx.lineWidth=3;cx.strokeStyle=th.bg;cx.lineJoin='round';cx.strokeText(t,x,y);cx.fillStyle=col||th.ink2;cx.fillText(t,x,y);};
  function dots(P,n,col,sp,rad){/* moving dots along a polyline */const D=[0];for(let i=1;i<P.length;i++)D.push(D[i-1]+Math.hypot(P[i][0]-P[i-1][0],P[i][1]-P[i-1][1]));const T=D[D.length-1];cx.fillStyle=col;for(let k=0;k<n;k++){const d=((k/n+ph*sp/T)%1+1)%1*T;let i=1;while(D[i]<d&&i<D.length-1)i++;const f=(d-D[i-1])/(D[i]-D[i-1]||1),x=P[i-1][0]+(P[i][0]-P[i-1][0])*f,y=P[i-1][1]+(P[i][1]-P[i-1][1])*f;cx.globalAlpha=Math.min(1,Math.min(d,T-d)/8);cx.beginPath();cx.arc(x,y,rad,0,7);cx.fill();}cx.globalAlpha=1;}
  function arrow(x,y,dx,dy,col){const l=Math.hypot(dx,dy)||1;dx/=l;dy/=l;cx.fillStyle=col;cx.beginPath();cx.moveTo(x+dx*9,y+dy*9);cx.lineTo(x-dx*3-dy*5.5,y-dy*3+dx*5.5);cx.lineTo(x-dx*3+dy*5.5,y-dy*3-dx*5.5);cx.closePath();cx.fill();}
  function draw(){if(!W)return;cx.setTransform(dpr,0,0,dpr,0,0);cx.clearRect(0,0,W,Hc);cx.fillStyle=th.bg;cx.fillRect(0,0,W,Hc);if(!R||!M||!L)return;
    const g=R.geom,X=L.X,Y=L.Y,s=L.s,q=M.s,Rr=g.T/2,tw=Math.max(3,(g.wall||.005)*s),op=g.roof==='open',steel=th.dark?'#9FB2C3':'#3D5468',gz=g.legs?-g.legs.height:g.skirt?-g.skirt.h:g.slab?0:null,bad=q.why==='vacuum',wall=bad?th.crit:steel;
    /* supports */
    cx.fillStyle=th.dark?'#33485A':'#B9C6D1';if(g.legs)for(const m of[-1,1]){const x=X(m*(Rr-g.legs.w*.1)),w=g.legs.w*s;cx.beginPath();cx.moveTo(x-w/2,Y(.25));cx.lineTo(x+w/2,Y(.25));cx.lineTo(x+w*.3,Y(gz));cx.lineTo(x-w*.3,Y(gz));cx.closePath();cx.fill();}
    if(g.skirt)for(const m of[-1,1])cx.fillRect(X(m*Rr)-(m<0?tw:0),Y(0),tw,g.skirt.h*s);if(gz!==null){cx.strokeStyle=th.ink3;cx.lineWidth=1.2;const y=Y(gz)+(g.slab?tw:0);cx.beginPath();cx.moveTo(X(-Rr-.35),y);cx.lineTo(X(Rr+.35),y);for(let x=X(-Rr-.35)+8;x<X(Rr+.35);x+=9){cx.moveTo(x,y);cx.lineTo(x-6,y+6);}cx.stroke();}
    /* inside */
    const shape=()=>{cx.beginPath();if(op){cx.moveTo(X(-Rr),Y(g.Hs));cx.lineTo(X(Rr),Y(g.Hs));}else roofLine(g).forEach((p,i)=>i?cx.lineTo(X(p[0]),Y(p[1])):cx.moveTo(X(p[0]),Y(p[1])));cx.lineTo(X(Rr),Y(0));for(let i=40;i>=-40;i--)cx.lineTo(X(Rr*i/40),Y(Core.bottomZ(g,Math.abs(Rr*i/40))));cx.closePath();};
    shape();cx.fillStyle=th.bg2;cx.fill();cx.save();shape();cx.clip();cx.fillStyle=th.dark?'#1B4F78':'#BBDDF7';cx.fillRect(X(-Rr),Y(q.z),g.T*s,Hc);
    /* inlet jet falls to the surface or to the end of the dip pipe */
    const N=t=>g.nozzles.find(n=>n.tag===t),n1=N('N1'),xi=X(n1&&n1.at==='top'?(n1.r<.05?0:Math.min(n1.r,Rr*.6)):Rr*.72),run=q.mode!=='idle'&&!paused,liq=th.dark?'#56A8F0':'#2A7BC0';
    const yTop=op?Y(g.Hs-.05):Y(g.Hs+(g.roofHeight||0)*(1-Math.min(1,(xi-X(0))/s/Rr))),yd=n1&&n1.dip!=null?Y(n1.dip):null;if(q.mode==='fill'){const y1=yd===null?Y(q.z):yd,jw=Math.max(3,(R.DNin||80)/1000*s*.55);cx.fillStyle=liq;cx.globalAlpha=.75;cx.fillRect(xi-jw/2,yTop,jw,y1-yTop);cx.globalAlpha=1;dots([[xi,yTop],[xi,y1]],7,'#fff',90,1.6);if(yd===null){cx.strokeStyle='rgba(255,255,255,.65)';cx.lineWidth=1.2;for(let k=0;k<3;k++){const f=Math.max(0,(ph*.6+k/3)%1);cx.globalAlpha=1-f;cx.beginPath();cx.ellipse(xi,Y(q.z)+2,6+f*26,1.5+f*3,0,0,7);cx.stroke();}cx.globalAlpha=1;}}
    cx.restore();if(yd!==null){cx.strokeStyle=steel;cx.lineWidth=1.4;for(const d of[-1,1]){cx.beginPath();cx.moveTo(xi+d*Math.max(3,(R.DNin||80)/2000*s),yTop);cx.lineTo(xi+d*Math.max(3,(R.DNin||80)/2000*s),yd);cx.stroke();}}
    /* wall and roof */
    cx.strokeStyle=wall;cx.lineWidth=tw;cx.lineJoin='round';const e=tw/2/s;cx.beginPath();cx.moveTo(X(-Rr-e),Y(g.Hs));cx.lineTo(X(-Rr-e),Y(0));for(let i=-40;i<=40;i++)cx.lineTo(X((Rr+e)*i/40),Y(Core.bottomZ(g,Math.abs(Rr*i/40))-e));cx.lineTo(X(Rr+e),Y(0));cx.lineTo(X(Rr+e),Y(g.Hs));cx.stroke();if(!op){cx.beginPath();cx.moveTo(X(-Rr-e),Y(g.Hs)+1);roofLine(g).forEach(p=>cx.lineTo(X(p[0]*(1+e/Rr)),Y(p[1]+e*.5)));cx.lineTo(X(Rr+e),Y(g.Hs)+1);cx.stroke();}jacketBars(cx,g,X,Y,s,tw,th);
    /* surface */
    cx.strokeStyle=th.accent;cx.lineWidth=1.6;const rs=Math.min(Rr,M.rAt(Math.min(0,q.z)));cx.beginPath();for(let i=0;i<=60;i++){const x=X(-rs+2*rs*i/60),y=Y(q.z)+(q.mode==='fill'&&!reduce?Math.sin(i*.8+ph*7)*.9:0);i?cx.lineTo(x,y):cx.moveTo(x,y);}cx.stroke();
    /* level marks */
    const l=R.levels,nar=W<440;for(const[z,t]of[[l.LAHH,'High-high'],[l.pumpTrip,'Low']]){const x0=X(-Rr)+4,x1=X(Rr)-4;cx.setLineDash([5,4]);cx.strokeStyle=th.warn;cx.lineWidth=1.2;const rr=M.rAt(Math.min(0,z));cx.beginPath();cx.moveTo(X(-rr)+4,Y(z));cx.lineTo(X(rr)-4,Y(z));cx.stroke();cx.setLineDash([]);text(t_(t),X(Rr)+12,Y(z),'left',th.warn,600);}
    text((q.z>=0?'+':'')+q.z.toFixed(2)+' '+t_('m'),X(-Rr)-10,Math.min(Math.max(Y(q.z),Y(g.Hs)),Y(0)+30),'right',th.accent,600,13);
    /* outlet */
    const n2=N('N2'),side=n2&&n2.at==='shell',o0=side?[X(Rr),Y(n2.z)]:[X(0),Y(-(g.headDepth||0))+tw],o1=side?[o0[0]+Math.min(46,W-o0[0]-8),o0[1]]:[o0[0],o0[1]+Math.max(14,.16*s)];cx.strokeStyle=steel;cx.lineWidth=1.4;const pw=Math.max(3.5,(R.DNout||80)/2000*s);cx.fillStyle=q.mode==='drain'||q.mode==='block'?liq:th.bg2;if(side){cx.fillRect(o0[0],o0[1]-pw,o1[0]-o0[0],2*pw);cx.strokeRect(o0[0],o0[1]-pw,o1[0]-o0[0],2*pw);}else{cx.fillRect(o0[0]-pw,o0[1],2*pw,o1[1]-o0[1]);cx.strokeRect(o0[0]-pw,o0[1],2*pw,o1[1]-o0[1]);}
    if(q.mode==='drain'||q.mode==='block'){dots([o0,o1],3,'#fff',60,1.6);side?arrow(o1[0]-10,o1[1]+pw+10,1,0,liq):arrow(o1[0],o1[1]+5,0,1,liq);}
    /* inlet nozzle */
    cx.fillStyle=q.mode==='fill'?liq:th.bg2;const iw=Math.max(3.5,(R.DNin||80)/2000*s),ih=Math.max(16,.18*s);cx.fillRect(xi-iw,yTop-ih,2*iw,ih);cx.strokeStyle=steel;cx.strokeRect(xi-iw,yTop-ih,2*iw,ih);if(q.mode==='fill')arrow(xi,yTop-ih-13,0,1,liq);text(t_('Inlet'),xi+iw+6,yTop-ih+4,'left',th.ink2);
    /* vent and air */
    if(!op){const vx=X(-Rr*.55),vy=Y(g.Hs+(g.roofHeight||0)*(g.roof==='cone'?.45:.9)),vw=Math.max(4,(R.DNvent||80)/2000*s),h1=Math.max(20,.2*s),b=vw*1.9,air=th.c2,path=[[vx,vy+Math.max(18,.25*s)],[vx,vy-h1]];for(let i=1;i<=8;i++){const a=Math.PI*i/8;path.push([vx-b*(1-Math.cos(a)),vy-h1-b*Math.sin(a)]);}path.push([vx-2*b,vy-h1+b*.8]);
      const inP=path.slice(1);cx.lineCap='butt';cx.strokeStyle=steel;cx.lineWidth=2*vw+2.6;const tr=()=>{cx.beginPath();cx.moveTo(vx,vy);inP.forEach(p=>cx.lineTo(p[0],p[1]));cx.stroke();};tr();cx.strokeStyle=th.bg2;cx.lineWidth=2*vw;tr();
      if(q.mode==='block'||bad){cx.strokeStyle=th.crit;cx.lineWidth=3;const c=[vx,vy-h1*.55];cx.beginPath();cx.moveTo(c[0]-vw-3,c[1]-vw-3);cx.lineTo(c[0]+vw+3,c[1]+vw+3);cx.moveTo(c[0]+vw+3,c[1]-vw-3);cx.lineTo(c[0]-vw-3,c[1]+vw+3);cx.stroke();}
      else if(q.air>0){const out_=q.mode==='fill',P=(out_?path:path.slice().reverse());dots(P,9,air,70,Math.min(2.6,vw*.55));const E=path[path.length-1];out_?arrow(E[0],E[1]+6,0,1,air):arrow(E[0],E[1]+14,0,-1,air);}
      text(t_('Vent'),vx-2*b-vw-6,vy-h1-b*.4,'right',th.ink2);if(!nar&&q.air>0)text(t_(q.mode==='fill'?'air out':'air in'),vx-2*b-vw-6,vy-h1-b*.4+15,'right',air,600);}
    if(bad){/* arrows pushing on the shell */for(const m of[-1,1])for(const f of[.3,.5,.7])arrow(X(m*Rr)+m*26,Y(g.Hs*f),-m,0,th.crit);}}
  const n=(v,d)=>v==null||!isFinite(v)?'-':v.toFixed(d);
  function paint(){if(!R||!M)return;const q=M.s,row=(k,v,c)=>`<span>${t_(k)}</span><b${c?` style="color:var(--${c})"`:''}>${v}</b>`,va=R.vessel.vacuum,op=R.geom.roof==='open',busy=q.mode!=='idle';
    out('liq').innerHTML=row('Volume',n(q.V,1)+' m³')+row('Filled',n(q.V/M.Vt*100,0)+' %')+row('Mass',Math.round(q.V*R.input.rho).toLocaleString('en-US')+' kg')+row('Level above bottom line',n(q.z,2)+' m')+row('Fill flow',n(R.Qfill*3600,1)+' m³/h')+row('Drain flow',n(R.Qdrain*3600,1)+' m³/h');
    out('air').innerHTML=op?row('Vent',t_('not needed (open top)')):row('Vent size','DN'+R.DNvent)+row('Air through vent',n(q.air*3600,1)+' m³/h')+row('Pressure in tank',(q.p>0?'+':'')+n(q.p,Math.abs(q.p)<1?3:1)+' mbar',q.why==='vacuum'?'crit':'')+row('Allowed vacuum',n(M.allow,1)+' mbar');
    out('note').textContent=op?'':q.why==='vacuum'?t_('The allowed vacuum is reached. In reality the shell or roof can collapse. Never drain with the vent closed or blocked.'):t_('For every cubic metre drained, one cubic metre of air must enter.');
    out('msg').textContent=q.why==='high'?t_('Stopped: high-high level closes the inlet.'):q.why==='low'?t_('Stopped: low level stops the outlet pump.'):q.why==='vacuum'?t_('Vacuum limit reached after')+' '+n(q.t,0)+' s':q.mode==='fill'?t_('Filling: air leaves through the vent.'):q.mode==='drain'?t_('Draining: air enters through the vent.'):q.mode==='block'?t_('Draining with the vent blocked: vacuum builds up.'):t_('Press Fill or Drain.');
    out('time').textContent=busy||q.why?t_('Process time')+' '+(q.t>=120?n(q.t/60,1)+' min':n(q.t,0)+' s')+(busy?', '+t_('shown at')+' '+(rate>=10?Math.round(rate):n(rate,1))+'x':''):'';
    if(ctl){const p=$('[data-a=pause]');p.textContent=t_(paused?'Continue':'Pause');p.disabled=!busy;$('[data-a=block]').style.display=op?'none':'';for(const k of['fill','drain','block'])$(`[data-a=${k}]`).setAttribute('aria-pressed',q.mode===k);if(doc.activeElement!==$('[data-a=lev]')||busy)$('[data-a=lev]').value=Math.round((q.V-M.v0)/(M.v1-M.v0)*1000);}}
  function loop(ts){raf=0;if(dead||!active||paused||!M||M.s.mode==='idle')return;const dt=Math.min(.05,(ts-last)/1000||.016);last=ts;if(!reduce)ph+=dt;M.step(dt*rate);draw();paint();if(M.s.mode!=='idle')raf=requestAnimationFrame(loop);}
  function kick(){if(!raf&&active&&!paused&&M&&M.s.mode!=='idle'){last=performance.now();raf=requestAnimationFrame(loop);}}
  function go(m){if(!M)return;paused=false;M.start(m);const T=m==='block'?Math.max(1,R.vessel.vacuum.timeToCollapse||30):(M.v1-M.v0)/(m==='fill'?R.Qfill:R.Qdrain);rate=T/(m==='block'?8:18);if(m==='block')rate=Math.max(.5,rate);draw();paint();kick();}
  box.addEventListener('click',e=>{const a=e.target.closest('button')&&e.target.closest('button').dataset.a;if(a==='pause'){paused=!paused;paint();kick();}else if(a)go(a);});
  box.addEventListener('input',e=>{if(e.target.dataset.a==='lev'&&M){const q=M.s;q.mode='idle';q.why='';q.p=0;q.air=0;q.V=M.v0+(M.v1-M.v0)*e.target.value/1000;q.z=M.lev(q.V);draw();paint();}});
  const ro=typeof ResizeObserver!=='undefined'?new ResizeObserver(()=>{if(box.clientWidth&&cv.parentNode.clientWidth!==W)size();}):null;if(ro)ro.observe(box);const mo=new MutationObserver(()=>{theme();draw();});mo.observe(doc.documentElement,{attributes:true,attributeFilter:['data-theme','class','style']});
  theme();
  return{box,setDesign(r){R=r;M=r?tankCore(r):null;paused=false;if(raf){cancelAnimationFrame(raf);raf=0;}size();paint();},setActive(v){active=!!v;if(active){size();kick();}else if(raf){cancelAnimationFrame(raf);raf=0;}},run(){if(!M)return;if(paused){paused=false;kick();paint();}else if(M.s.mode==='idle')go('drain');},pause(){paused=true;if(raf){cancelAnimationFrame(raf);raf=0;}paint();},reset(){if(R){M=tankCore(R);draw();paint();}},go,state:()=>M?{...M.s}:null,snapshot(){draw();return Promise.resolve(cv.toDataURL('image/png'));},
    destroy(){dead=true;if(raf)cancelAnimationFrame(raf);if(ro)ro.disconnect();mo.disconnect();box.remove();}};}
/* one host element, two views: flow simulation for agitated tanks, fill and vent view for tanks without agitator */
function create(el,opts){let F=null,T=null,still=false,want=true;const flow=()=>F||(F=createFlow(el,opts)),box=q=>el.querySelector(q);flow();const fbox=el.lastElementChild;
  const sync=()=>{fbox.style.display=still?'none':'';if(T)T.box.style.display=still?'':'none';F.setActive(want&&!still);if(T)T.setActive(want&&still&&!document.hidden);};const vis=()=>{if(T)sync();};document.addEventListener('visibilitychange',vis);
  const api={setDesign(r){const s=!!(r&&r.ok!==false&&r.geom&&r.agit===false);if(s){still=true;if(!T)T=createTank(el,opts);F.setDesign(null);sync();T.setDesign(r);}else{still=false;sync();F.setDesign(r);}},
    setActive(v){want=!!v;sync();},run(){still?T.run():F.run();},pause(){still?T.pause():F.pause();},reset(){still?T.reset():F.reset();},injectTracer(r,z){if(!still)F.injectTracer(r,z);},setOptions(o){F.setOptions(o);},getField:()=>still?null:F.getField(),getStats:()=>still?null:F.getStats(),onField:f=>F.onField(f),onStats:f=>F.onStats(f),snapshot:()=>still?T.snapshot():F.snapshot(),mode:()=>still?'tank':F.mode(),
    tank:{go(m){if(still)T.go(m);},state:()=>still?T.state():null},destroy(){document.removeEventListener('visibilitychange',vis);F.destroy();if(T)T.destroy();}};return api;}
APP.sim={create,Core,tankCore};
})(typeof window!=='undefined'?window:globalThis);
