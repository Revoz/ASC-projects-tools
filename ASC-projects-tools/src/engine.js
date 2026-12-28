/* APP.engine - agitated tank preliminary sizing. Pure, no DOM. SI inside; units in names or comments.
   Every correlation, its source, validity and the assumptions are listed in docs/engineering-basis.md. */
(function(root){
'use strict';
const APP=root.APP=root.APP||{};
const PI=Math.PI,G=9.81,MPA=1e6;
const sum=a=>a.reduce((x,y)=>x+y,0),clamp=(x,a,b)=>Math.min(b,Math.max(a,x)),lerp=(a,b,t)=>a+(b-a)*t;
const rd=(x,n=2)=>+(+x).toFixed(n);
const fm=(x,d)=>{if(!isFinite(x))return String(x);const a=Math.abs(x);if(a&&(a<.001||a>=1e6))return x.toExponential(2);
  return String(+x.toFixed(d!==undefined?d:a>=100?0:a>=10?1:a>=1?2:4));};
const interp=(t,x)=>{if(x<=t[0][0])return t[0][1];for(let i=1;i<t.length;i++)if(x<=t[i][0])return lerp(t[i-1][1],t[i][1],(x-t[i-1][0])/(t[i][0]-t[i-1][0]));return t[t.length-1][1];};

/* ---------- impeller data. np: turbulent power number, kp: laminar Np*Re, ks: Metzner-Otto, nqL: laminar flow number.
   vis: suitability window in apparent cP [0 at, 5 from, 5 to, 0 at]. goal: suitability 0-5 (engineering judgement). */
const I={
 hydrofoil:{name:'Hydrofoil, 3-blade',flow:'axial',Np:.30,kp:27.4,ks:11,nqL:.214,DT:.40,blades:3,pitch:30,WD:.16,vis:[0,.01,500,4000],
  goal:{blend:5,susp_l:4.5,susp_h:3.5,hx:4,disp:1,visc:1},src:'Np Grenville (IChemE slides), Kp and laminar Nq AIChE CEP May 2018'},
 pbt:{name:'Pitched-blade turbine 4x45',flow:'mixed',Np:1.27,kp:43.2,ks:11,nqL:.295,DT:.40,blades:4,pitch:45,WD:.2,vis:[0,.01,3000,20000],
  goal:{blend:4,susp_l:5,susp_h:4.5,hx:4,disp:2,visc:2.5},src:'Np Chapple et al. 2002 via Univ. Alberta thesis, Kp AIChE CEP May 2018'},
 rushton:{name:'Rushton turbine',flow:'radial',Np:5,kp:70,ks:11,nqL:.25,DT:.33,blades:6,pitch:90,WD:.2,vis:[0,.01,1500,10000],dip:.45,
  goal:{blend:2,susp_l:2.5,susp_h:3,hx:3,disp:4,visc:1},src:'Np Grenville (IChemE slides); Kp 70 textbook value, assumption'},
 sawtooth:{name:'Sawtooth disperser',flow:'radial',Np:.30,kp:30,ks:11,nqL:.04,DT:.30,blades:18,pitch:90,WD:.06,vis:[0,.01,20000,60000],
  goal:{blend:1,susp_l:1,susp_h:1.5,hx:1,disp:5,visc:1},src:'Np upper end of 0.1-0.3, Grenville (IChemE slides); Kp assumption'},
 anchor:{name:'Anchor',flow:'tangential',Np:.40,ks:23,nqL:.04,DT:.95,blades:2,pitch:90,WD:.1,cc:true,vis:[800,6000,100000,400000],
  goal:{blend:2,susp_l:1,susp_h:.5,hx:4,disp:.5,visc:3.5},src:'Kp thesis core.ac.uk/136734; turbulent Np assumption'},
 ribbon:{name:'Double helical ribbon',flow:'tangential',Np:.40,ks:19,nqL:.10,DT:.93,blades:2,pitch:20,WD:.1,cc:true,pitchD:1,vis:[1500,12000,3e6,1e8],
  goal:{blend:3.5,susp_l:1,susp_h:.5,hx:4.5,disp:.5,visc:5},src:'Kp Rieger et al. (via fluids library), cross-checked with Bortnikov 1973; turbulent Np assumption'},
 curved2:{noData:true,name:'Double-angle curved blade',flow:'mixed',Np:.75,kp:32,ks:11,nqL:.25,DT:.555,blades:2,pitch:40,WD:.131,vis:[0,.01,6000,30000],
  goal:{blend:4,susp_l:3.5,susp_h:3,hx:3.5,disp:1,visc:3},src:'No published data for this blade: scaled from PBT by blade count, +/-30%'},
 spiral:{noData:true,name:'Interrupted spiral ribbon on arms',flow:'tangential',Np:.40,ks:19,nqL:.10,DT:.936,blades:2,pitch:9.6,WD:.083,cc:true,pitchD:.532,vis:[1500,10000,1e6,3e7],
  goal:{blend:3.4,susp_l:1,susp_h:.5,hx:4,disp:.5,visc:4.6},src:'Treated as a continuous two-start ribbon (Rieger); turbulent Np assumption'},
 foam:{name:'Foam breaker, 6 flat paddles',flow:'radial',Np:2.6,kp:50,ks:11,nqL:.3,DT:.386,blades:6,pitch:90,WD:.173,aux:true,vis:[0,1,1e5,1e6],goal:{},src:'Np from flat-blade turbine about 3 scaled by width, assumption'}
};
const KEYS=['hydrofoil','pbt','rushton','sawtooth','anchor','ribbon','curved2','spiral'];
/* legacy indexable copy used by other modules (name, flow, Np...) stays on the objects themselves */
const PV={blend:{mild:150,med:300,vig:500},susp_l:{mild:400,med:600,vig:900},susp_h:{mild:800,med:1200,vig:1800},hx:{mild:200,med:350,vig:600},disp:{mild:1500,med:2500,vig:4000},visc:{mild:150,med:300,vig:600}};
/* kW -> [frame, 4-pole rated rpm at 50 Hz, kg]. ABB catalogue values to 55 kW; larger sizes typical. */
const MOTORS=[[.37,'71',1420,7],[.55,'80',1390,9],[.75,'80',1410,11],[1.1,'90S',1410,13],[1.5,'90L',1420,16],[2.2,'100L',1430,21],[3,'100L',1430,24],[4,'112M',1435,27],[5.5,'132S',1450,40],[7.5,'132M',1450,48],[11,'160M',1460,75],[15,'160L',1460,92],[18.5,'180M',1460,110],[22,'180L',1460,128],[30,'200L',1470,177],[37,'225S',1475,216],[45,'225M',1475,237],[55,'250M',1475,286],[75,'280S',1480,520],[90,'280M',1480,590],[110,'315S',1485,830],[132,'315M',1485,930],[160,'315L',1485,1100],[200,'315L',1485,1250],[250,'355M',1488,1700],[315,'355L',1488,2000]];
/* pipe outside diameters, mm */
const PIPE_OD={15:21.3,25:33.7,40:48.3,50:60.3,65:76.1,80:88.9,100:114.3,125:139.7,150:168.3,200:219.1};
const DN=[15,25,40,50,65,80,100,125,150,200,250,300,350,400,500,600,700,800,900,1000,1200];
const nextDN=mm=>DN.find(x=>x>=mm*.97)||DN[DN.length-1];
const SHAFTS=[20,25,30,35,40,45,50,55,60,65,70,75,80,90,100,110,115,125,140,160,180,200,220,250,280,320,360,400,450,500,600,700,800,1000];
const PLATES=[2,3,4,5,6,8,10,12,14,16,18,20,22,25,28,30,35,40,45,50,60,70,80,100,120,150,200];
/* preferred numbers (R40 steps) used as nominal gear ratios */
const RATIOS=[];for(let i=0;i<=104;i++)RATIOS.push(+(Math.pow(10,i/40)).toPrecision(3));
const MATS={'304L':{E:193e9,rho:7930,S:115},'316L':{E:193e9,rho:7980,S:115},'CS':{E:200e9,rho:7850,S:137}};
/* allowable stress MPa: stainless 115 to 149 C, then linear to 102 (304L) or 99 (316L) at 260 C; carbon steel 137 atmospheric (API 650 form), 103 for pressure (S235, ASME form). See docs/vessel-basis.md */
const matOf=p=>{const m=MATS[p.mat],t=+p.tMax||40,yt=p.mat==='CS'?interp([[150,205],[200,201]],t):interp(p.mat==='304L'?[[40,170],[90,148],[120,140],[150,132],[200,121],[260,113]]:[[40,170],[90,145],[120,138],[150,130],[200,119],[260,110]],t);return{...m,J:Math.round(103.4*Math.min(1,yt/205)*10)/10,S:p.mat==='CS'?(p.press==='pressure'?103:137):t<=149?115:115-(115-(p.mat==='304L'?102:99))*Math.min(1,(t-149)/111)};};
const TAU_A=41.4,SIG_A=68.9; // 6000 psi and 10000 psi, chemicalprocessing.com 2006/059, "carbon and stainless steels"

const base={T:2.7,Hs:4.6,fill:80,bottom:'cone',coneAngle:120,mat:'304L',press:'atm',pDesign:0,rho:1030,mu:1500,rheo:'shear',nIdx:.7,gammaRef:10,
 goal:'blend',duty:'med',hyg:true,foaming:true,tfill:30,tdrain:45,hz:50,tariff:2.5,hoursYear:4000,mode:'design',impeller:'auto',
 bearing:'auto',floorSupport:'slab',hotCIP:false,runWhileFilling:true,cp:3900,ov:{},kind:'mixer',roof:null,roofSlope:15,support:null,jacket:null,insulation:null,ladder:null,platform:null,outdoor:false,courses:null,anchors:null,nLegs:null,ringArea:null,padW:null,rinseSteps:null,heavy:null,flammable:null,instOff:null,instAdd:null};

/* fixed shapes of reference tanks. Empty here: the tests fill it, a user never needs it */
const AS={};
/* input: the design. facts: the answers that belong to it (product, place, route), used by APP.model.applyExample */
const FACTS={prod:{chem:'neutral',cl:40,tMin:15,tMax:45,flam:false,solids:false,cond:5000},ves:{zone:'10th-of-ramadan',Hmax:9,Tmax:3.5},lines:{sucL:3,disL:20,dz:5}};
const presets={
 ex_mix:{label:'Example: mixing tank, 10 m3',facts:FACTS,input:{preset:'ex_mix',T:2.2,Hs:3,fill:80,bottom:'cone',coneAngle:120,mat:'316L',mu:50,goal:'blend',impeller:'auto',nLegs:8,padW:340,ov:{tShell:5,tBottom:5}}},
 ex_thick:{label:'Example: mixing tank for a thick liquid, 5 m3',facts:FACTS,input:{preset:'ex_thick',T:1.8,Hs:2.4,fill:80,bottom:'cone',coneAngle:120,mat:'316L',mu:20000,goal:'visc',impeller:'auto',foaming:false,nLegs:8,padW:340,ov:{tShell:5,tBottom:5}}},
 ex_store:{label:'Example: storage tank, 30 m3',facts:FACTS,input:{preset:'ex_store',kind:'storage',impeller:'none',T:3,Hs:4.5,fill:85,bottom:'cone',coneAngle:120,roof:'cone',roofSlope:15,support:'legs',mat:'316L',mu:1000,duty:'mild',foaming:false,nLegs:8,padW:570,ov:{tShell:8,tBottom:8}}}
};

/* ---------- vessel kind, roof, support, jacket: defaults and helpers ---------- */
/* depth: channel depth seen from outside, m. Proportions are typical shapes, not a design. */
const JACKETS={dimple:{name:'Dimple jacket',pitch:.075,dn:50,depth:.012},halfpipe:{name:'Half-pipe coil',pitch:.15,dn:80,depth:.0445},conventional:{name:'Conventional jacket',pitch:null,dn:50,depth:.05}};
const jType=j=>j===false||j==='none'?null:typeof j==='string'?{type:j}:j;
const roofH=p=>p.roof==='cone'?p.T/2*Math.tan(p.roofSlope*PI/180):p.roof==='dished'?.194*p.T:0;
const headZ=(T,h,r)=>{const R=T/2,k=.1*T,a=R-k,L=T-k,d=T-Math.sqrt(L*L-a*a),rt=T*a/L;return h/d*(r<=rt?T-Math.sqrt(T*T-r*r):d-Math.sqrt(Math.max(0,k*k-(r-a)**2)));}; // depth below crown at radius r
const roofZ=(p,r)=>p.Hs+(p.roof==='cone'?(p.T/2-Math.min(r,p.T/2))*Math.tan(p.roofSlope*PI/180):p.roof==='dished'?roofH(p)-headZ(p.T,roofH(p),Math.min(r,p.T/2)):0);
/* fills defaults that depend on the vessel kind; a mixer without the new fields behaves exactly as before */
function resolveKind(p,inp,as){
 const has=k=>inp&&inp[k]!=null&&inp[k]!=='';for(const k of['roof','support','jacket','insulation','ladder','platform','courses','anchors'])if(p[k]===''||p[k]===undefined)p[k]=null;p.jacket=jType(p.jacket);
 if(p.kind==='storage')p.impeller='none';
 if(!has('bottom'))p.bottom=p.kind==='storage'?'flat':p.kind==='reactor'?'dished':p.bottom;
 if(!p.roof)p.roof=as&&as.topCone?'cone':p.kind==='storage'?'cone':p.kind==='reactor'?'dished':'flat';
 if(as&&as.topCone&&!has('roofSlope'))p.roofSlope=as.topCone;
 if(p.kind==='reactor'&&p.jacket===null&&inp&&inp.jacket!==false&&inp.jacket!=='none')p.jacket={type:'dimple'};
 if(p.insulation===null)p.insulation=p.kind==='reactor'?.08:0;
 return p;}
/* full plates from the bottom; a narrow closing strip is shared with the plate below it */
function courseList(p){if(p.courses)return p.courses.slice();const W=1.5;if(p.kind==='mixer'){const n=Math.max(1,Math.round(p.Hs/W));return Array(n).fill(rd(p.Hs/n,4));}
 const n=Math.max(1,Math.ceil(p.Hs/W-1e-6)),a=Array(n).fill(W);a[n-1]=rd(p.Hs-W*(n-1),4);if(n>1&&a[n-1]<.4)a[n-1]=a[n-2]=rd((a[n-1]+W)/2,4);return a;}

/* ---------- validation ---------- */
const NUM=[['T',.2,20,'Tank diameter','m'],['Hs',.2,30,'Tank straight height','m'],['fill',10,100,'Fill level','%'],['rho',300,3000,'Density','kg/m3'],['mu',.1,1e7,'Viscosity','cP'],
 ['tfill',1,5000,'Fill time','min'],['tdrain',1,5000,'Drain time','min'],['pDesign',0,10,'Design pressure','barg'],['tariff',0,1000,'Electricity tariff','EGP/kWh'],['hoursYear',0,8784,'Hours per year','h'],['cp',500,6000,'Specific heat','J/kgK'],['gammaRef',.01,1e4,'Viscometer shear rate','1/s']];
const ENUM={bottom:['dished','flat','cone'],mat:['304L','316L','CS'],press:['atm','closed','pressure'],rheo:['newton','shear'],goal:Object.keys(PV),duty:['mild','med','vig'],mode:['design','rate'],bearing:['auto','none','tripod'],floorSupport:['slab','legs'],hz:[50,60]};
function validate(p){
 const e=[],bad=(f,m)=>e.push({field:f,msg:m});
 for(const[k,a,b,n,u]of NUM){const v=p[k];if(typeof v!=='number'||!isFinite(v)||v<a||v>b)bad(k,`${n} must be between ${a} and ${b} ${u}.`);}
 for(const k in ENUM)if(!ENUM[k].includes(p[k]))bad(k,`${k} must be one of: ${ENUM[k].join(', ')}.`);
 if(p.tMax!=null&&p.tMax!==''&&!(+p.tMax>=-20&&+p.tMax<=260))bad('tMax','Temperature must be between -20 and 260 C. Outside this range the allowable stress is not known here.');
 if(p.bottom==='cone'&&!(p.coneAngle>=30&&p.coneAngle<=170))bad('coneAngle','Cone angle must be between 30 and 170 degrees (included angle).');
 if(p.rheo==='shear'&&!(p.nIdx>=.2&&p.nIdx<=1))bad('nIdx','Flow index n must be between 0.2 and 1.');
 for(const[k,l]of[['kind',['storage','mixer','reactor']],['roof',[null,'flat','cone','dished','open']],['support',[null,'slab','legs','lugs','skirt']]])if(!l.includes(p[k]))bad(k,`${k} must be one of: ${l.filter(Boolean).join(', ')}.`);
 if(p.roof==='cone'&&!(p.roofSlope>=5&&p.roofSlope<=45))bad('roofSlope','Roof slope must be between 5 and 45 degrees.');
 if(p.heavy!=null&&typeof p.heavy!=='boolean')bad('heavy','Heavy duty must be yes, no or automatic.');if(p.nLegs!=null&&!(p.nLegs>=3&&p.nLegs<=16))bad('nLegs','Number of legs must be 3 to 16.');if(p.ringArea!=null&&!(p.ringArea>=0&&p.ringArea<=20000))bad('ringArea','Ring area must be 0 to 20000 mm2.');
 if(p.insulation!=null&&!(p.insulation>=0&&p.insulation<=.3))bad('insulation','Insulation thickness must be 0 to 0.3 m.');
 if(p.courses!=null&&!(Array.isArray(p.courses)&&p.courses.length&&p.courses.every(h=>h>0)&&Math.abs(sum(p.courses)-p.Hs)<.006))bad('courses','Shell course heights must add up to the straight height.');
 if(p.jacket&&(!JACKETS[p.jacket.type]||(p.jacket.z0!=null&&!(p.jacket.z0>=0))||(p.jacket.z1!=null&&!(p.jacket.z1<=p.Hs))||(p.jacket.z0!=null&&p.jacket.z1!=null&&!(p.jacket.z1>p.jacket.z0+.1))||(p.jacket.pitch!=null&&!(p.jacket.pitch>=.03&&p.jacket.pitch<=1))||(p.jacket.dn!=null&&!(p.jacket.dn>=15&&p.jacket.dn<=200))))bad('jacket','Jacket needs a type (dimple, halfpipe or conventional), a height range inside the shell, a pitch of 0.03 to 1 m and DN 15 to 200.');
 if(p.impeller!=='auto'&&p.impeller!=='none'&&!KEYS.includes(p.impeller))bad('impeller','Unknown impeller type.');
 const o=p.ov,hd=headDepth(p),num=(k,a,b,m)=>{if(o[k]!=null&&!(typeof o[k]==='number'&&o[k]>=a&&o[k]<=b))bad('ov.'+k,m);};
 if(!e.length){num('D',.05*p.T,.99*p.T,'Impeller diameter must be 5 to 99 % of the tank diameter.');num('nImp',1,8,'Number of impellers must be 1 to 8.');num('rpm',.1,3500,'Speed must be 0.1 to 3500 rpm.');
  num('dShaft',10,1000,'Shaft diameter must be 10 to 1000 mm.');num('C',-hd,p.Hs,'Lowest impeller height must be inside the tank.');num('spacing',.05,p.Hs,'Impeller spacing must be 0.05 m up to the tank height.');num('tShell',1,200,'Shell thickness must be 1 to 200 mm.');num('tBottom',1,200,'Bottom thickness must be 1 to 200 mm.');if(p.padW!=null&&!(p.padW>=20&&p.padW<=3000))bad('padW','Leg or pad width must be 20 to 3000 mm.');}
 const sol=[p.solidsPct,p.dp,p.rhoS].filter(x=>x!=null&&x!==0&&x!=='');
 if(sol.length&&!(p.solidsPct>0&&p.solidsPct<=60&&p.dp>0&&p.dp<=20000&&p.rhoS>0))bad('solidsPct','For solids enter all three: solids 0-60 %, particle size in micron, solid density.');
 return e;}
const headDepth=p=>p.bottom==='cone'?p.T/2/Math.tan(p.coneAngle*PI/360):p.bottom==='dished'?.194*p.T:0; // 0.194 T: torispherical 10% knuckle (Klopper), typical
const headVol=p=>p.bottom==='cone'?PI*p.T*p.T/12*headDepth(p):p.bottom==='dished'?.0847*p.T**3:0;

/* ---------- hydraulics ---------- */
function kpCC(key,q,T,D,h){ // laminar Np*Re of close-clearance impellers for wetted height h
 const c=Math.max((T-D)/2,.002*D),hD=Math.max(h/D,.05);
 if(key==='anchor')return 85*Math.pow(c/T,-.314)*Math.pow(hD,.476);
 return 82.8*hD*Math.pow(c/D,-.38)*Math.pow(q.pitchD,-.35)*Math.pow(q.WD,.2)*Math.pow(2,.78);}
function npCurve(q,kp,npt,Re){ // smooth sum of laminar and turbulent parts, no switching
 const t=q.dip?npt*(1-q.dip*800/(Re+800)):npt;return kp/Re+t;}
function muApp(p,ks,N){const m=p.mu/1000;if(p.rheo!=='shear'||p.nIdx>=1)return m;
 return Math.max(m*clamp(Math.pow(ks*N/p.gammaRef,p.nIdx-1),.05,10),Math.min(m,.0008));} // not thinner than water
function model(p,key,g){ // g:{D,nWet,h,foam}. returns f(N)
 const q=I[key],T=p.T,D=g.D,cc=!!q.cc,kp=cc?kpCC(key,q,T,D,g.h):q.kp,npt=cc?q.Np*Math.max(g.h/D,.05):q.Np,n=cc?1:g.nWet;
 const f=I.foam;
 return N=>{const mu=muApp(p,q.ks,N),Re=p.rho*N*D*D/mu,Np=npCurve(q,kp,npt,Re);let P=Np*p.rho*N**3*D**5*n,Pf=0;
  if(g.foamWet){const d=g.foamD;Pf=npCurve(f,f.kp,f.Np,p.rho*N*d*d/mu)*p.rho*N**3*d**5;}
  return{N,mu,Re,Np,P:P+Pf,Pmain:P,Pf,kp,npt,n};};}
function solveN(fn,Pt){let a=1e-5,b=200;for(let i=0;i<48;i++){const m=Math.sqrt(a*b);fn(m).P<Pt?a=m:b=m;}return Math.sqrt(a*b);}
const XT=183*183/5.2; // Np^(1/3)Re where the two published forms meet (6440; the reference switches at 6370)
function blendTime(p,key,g,s,Heq){ // seconds to 95 %
 const q=I[key],T=p.T,D=g.D;
 if(q.cc){const hD=Math.max(g.h/D,.05),kp1=s.kp/(key==='anchor'?Math.pow(hD,.476):hD),rev=(key==='anchor'?3.5*896e3*Math.pow(313,-1.69):896e3*Math.pow(kp1,-1.69))*Math.max(1,Heq/D);
  return{t:rev/s.N,lo:key==='anchor'?null:.4*rev/s.N,hi:key==='anchor'?null:2.5*rev/s.N,x:null,rev,method:'laminar close-clearance, revolutions constant',valid:s.Re<100,note:s.Re<100?'':'Re is above the laminar range of the constant; result is indicative.'};}
 const x=Math.cbrt(s.Np)*s.Re,geo=p.rho*Math.pow(T,1.5)*Math.sqrt(Heq)/s.mu,Fo=(x>=XT?5.2/x:Math.pow(183/x,2))*(key==='rushton'&&g.nWet>1?Math.pow(Math.max(1,Heq/T),1.5):1); // stacked radial impellers make separate cells: fit to 10 measured tanks, H/T 2 to 4, TU Delft thesis tables 2 and 3
 if(key==='sawtooth'){const t=Math.max(Fo*geo,3*(PI*T*T/4*Heq)/(q.nqL*s.N*D**3));return{t,x,rev:t*s.N,method:'three tank turnovers at flow number 0.04',valid:false,note:'A disperser pumps little. Blend time is a rough estimate; add a second impeller for whole-tank mixing.'};}
 const inR=x>=200&&D/T>=.3&&D/T<=.58;
 const rg=x<XT?[.4,1.6]:g.nWet===1&&Heq/T>1.25?[.7,2.2]:[.7,1.3];
 return{t:Fo*geo,lo:rg[0]*Fo*geo,hi:rg[1]*Fo*geo,x,rev:Fo*geo*s.N,method:x>=XT?'turbulent (5.2)':'transitional (183)',valid:inR,note:x<200?'Below the transitional range: this impeller does not mix the whole tank at this viscosity.':!inR?'D/T is outside about 0.33-0.5 of the correlation.':''};}
const HEAT_RE={hydrofoil:1e4,pbt:1e4,rushton:40,curved2:300}; // lowest Re of the wall heat formulas in plant.js
const S_ZW={hydrofoil:[[.35,7.39],[.44,6.64],[.52,6.88]],pbt:[[.333,5.58],[.5,2.77],[.714,5.4]],rushton:[[.25,9.9],[.33,6.96],[.5,4.44]]};
/* same tables at C/T 1/3 (Ayranci thesis table 2-1). Last point pbt .714 and first point rushton .25: no data at C/T 1/3, scaled by 1.23 and 1.20 */
const S_ZW3={hydrofoil:[[.35,8.17],[.44,7.23],[.52,7.72]],pbt:[[.333,6.39],[.5,3.40],[.714,6.64]],rushton:[[.25,11.9],[.33,8.37],[.5,4.69]]};
function njs(p,key,D,CT=.25){if(!(p.solidsPct>0))return null;const w3=clamp((CT-.25)/(1/3-.25),0,1),S=S_ZW[key]?lerp(interp(S_ZW[key],D/p.T),interp(S_ZW3[key],D/p.T),w3):key==='curved2'?5.6*(1+.2*w3):8,nu=p.mu/1000/p.rho,X=100*p.solidsPct/(100-p.solidsPct),dr=Math.max(Math.abs(p.rhoS-p.rho),1)/p.rho;
 const N=S*Math.pow(nu,.1)*Math.pow(G*dr,.45)*Math.pow(X,.13)*Math.pow(p.dp*1e-6,.2)/Math.pow(D,.85);
 return{N,rpm:N*60,S,X,floating:p.rhoS<p.rho,assumedS:!S_ZW[key]};}

/* ---------- shaft: points {x: distance from upper bearing, m: kg, F: N}. Cantilever or simply supported (steady bearing at span) ---------- */
function flex(x,a,L,sup){ // deflection*EI at x for unit load at a
 if(sup){if(x>a){const t=x;x=a;a=t;}const b=L-a;return b*x*(L*L-b*b-x*x)/(6*L);}
 return x<=a?x*x*(3*a-x)/6:a*a*(3*x-a)/6;}
function shaftDyn(d,L,sup,pts,mt,rhoF){ // Rayleigh first lateral critical speed
 const dm=d/1000,EI=mt.E*PI*dm**4/64,ml=(mt.rho+rhoF)*PI*dm*dm/4,n=10,P=pts.map(q=>[q.x,q.m]);
 for(let i=0;i<n;i++)P.push([(i+.5)*L/n,ml*L/n]);
 let A=0,B=0;for(const[x,m]of P){let y=0;for(const[a,ma]of P)y+=ma*G*flex(x,a,L,sup);y/=EI;A+=m*y;B+=m*y*y;}
 return Math.sqrt(G*A/B)*60/(2*PI);}
function momentMax(L,sup,F){ // F:[{x,F}] all in the same plane (conservative)
 if(!sup)return sum(F.map(f=>f.F*f.x));
 const Rt=sum(F.map(f=>f.F*(L-f.x)/L));let m=0;for(const f of F){let M=Rt*f.x;for(const k of F)if(k.x<f.x)M-=k.F*(f.x-k.x);m=Math.max(m,M);}return m;}
function stress(d,M,Tq,Fa){const k=16/(PI*(d/1000)**3)/MPA,c=Math.sqrt(M*M+Tq*Tq),ax=(Fa||0)/(PI*(d/1000)**2/4)/MPA;return{tau:k*c,sigma:k*(M+c)+ax};}

function sizeShaft(p,key,g,Tq,rpm,sup,dFix,Fa){
 const mt=matOf(p),q=I[key],cc=!!q.cc,L=sup?g.zM-g.zBear:g.zM-g.zLow,pts=[],n=g.zs.length;
 const tq1=Tq/(cc?1:n),fHk=.3015,F0=fHk*tq1/g.D; // 19000/63025 = 0.3015
 if(cc){for(let i=0;i<3;i++)pts.push({x:g.zM-(g.zLow+g.hBand*(i+.5)/3),m:g.mImp/3,F:F0/3});}
 else g.zs.forEach(z=>pts.push({x:g.zM-z,m:g.mImp,F:F0}));
 const load=pts.map(o=>({x:o.x,F:o.F}));
 let M=momentMax(L,sup,load),gov='all impellers submerged',Fg=load;
 if(!cc&&p.runWhileFilling!==false)for(let k=0;k<n;k++){const c=load.map((o,i)=>({x:o.x,F:i<k?o.F:i===k?2*o.F:0})),m=momentMax(L,sup,c);if(m>M*1.0001){M=m;gov=`liquid level passing impeller ${k+1} (load factor 2)`;Fg=c;}}
 if(g.foamM)pts.push({x:g.zM-g.foamZ,m:g.foamM,F:0});
 const Llim=sup?.80:.65,gap=(p.T-g.D)/2,dl=cc?.25*gap*1000:5*L,xe=g.zM-g.zLow; // mm
 const calc=d=>{const s=stress(d,M,Tq,Fa),Nc=shaftDyn(d,L,sup,pts,mt,p.rho),EI=mt.E*PI*(d/1000)**4/64;
  let df=0;const xs=sup?[L*.3,L*.4,L*.5,L*.6,L*.7]:[Math.min(xe,L)];for(const x of xs)df=Math.max(df,sum(Fg.map(f=>f.F*flex(x,f.x,L,sup)))/EI*1000);
  return{d,...s,Nc,ratio:rpm/Nc,deflection:df,ok:s.tau<=TAU_A&&s.sigma<=SIG_A&&rpm/Nc<=Llim&&df<=dl};};
 const SZ=SHAFTS.filter(x=>x<=Math.max(25,.35*g.D*1000));let lo=0,hi=SZ.length-1;while(lo<hi){const m=lo+hi>>1;calc(SZ[m]).ok?hi=m:lo=m+1;}
 const dStress=Math.max(Math.cbrt(16*Math.hypot(M,Tq)/(PI*TAU_A*MPA)),Math.cbrt(16*(M+Math.hypot(M,Tq))/(PI*SIG_A*MPA)))*1000;
 const req=calc(SZ[lo]),r=dFix?calc(dFix):req;
 const checks=[{id:'tau',label:'Combined shear stress',value:r.tau,limit:TAU_A,unit:'MPa',ok:r.tau<=TAU_A},{id:'sigma',label:'Combined tensile stress',value:r.sigma,limit:SIG_A,unit:'MPa',ok:r.sigma<=SIG_A},
  {id:'nc',label:'Speed / first critical speed',value:r.ratio,limit:Llim,unit:'',ok:r.ratio<=Llim},{id:'defl',label:cc?'Deflection against wall gap (25 %)':'Side deflection (0.5 % of length, working limit)',value:r.deflection,limit:dl,unit:'mm',ok:r.deflection<=dl}];
 return{d:r.d,dReq:req.d,dStress,L,M,Fh:sum(Fg.map(f=>f.F)),FhEach:F0,Nc:r.Nc,ratio:r.ratio,tau:r.tau,tauAllow:TAU_A,sigma:r.sigma,sigmaAllow:SIG_A,deflection:r.deflection,checks,ok:r.ok,reqOk:req.ok,support:sup?'steady':'cantilever',case:gov,Fa,points:pts};}

/* ---------- drive ---------- */
function motorFor(kW,hz,poles){const m=MOTORS.find(r=>r[0]>=kW*.999),k=hz/50;const r=m||[Math.ceil(kW/50)*50,'special',1490,Math.ceil(kW*6)];return{kW:r[0],frame:r[1],rpm:Math.round((poles===2?2*r[2]*.995:r[2])*k),kg:r[3],special:!m};}
function drive(p,N,P,tipMaxN,fixed){
 const poles=N*60>1380*p.hz/50?2:4,etaS=p.hyg?.97:.98,etaG0=.94,margin=1.25;
 let kWreq=P/1000*margin/(etaG0*etaS),m=motorFor(kWreq,p.hz,poles),Nout=N,ratio=m.rpm/(N*60);
 if(!fixed){if(ratio<1.06)ratio=1;else{let best=RATIOS[0];for(const r of RATIOS)if(Math.abs(Math.log(r/ratio))<Math.abs(Math.log(best/ratio)))best=r;
   let i=RATIOS.indexOf(best);if(ratio>RATIOS[RATIOS.length-1]*1.06)best=ratio;else while(m.rpm/best/60>tipMaxN*1.0005&&i<RATIOS.length-1)best=RATIOS[++i];ratio=best;}
  Nout=m.rpm/ratio/60;}
 return{poles,m,ratio,Nout,etaS,margin};}

const ccH=(p,z,Z)=>Math.max(.15*p.T,Z-z-.03*p.T);
const TIP=(p,q,key)=>key==='sawtooth'?23:q.cc?2.5:p.hyg?5.5:7.5;
const MU_CC=5; // Pa.s

/* ---------- size one impeller type for the duty ---------- */
/* number of open impellers in thin (turbulent) liquid. [largest Z/T for one, for two, smallest liquid cover / D]. Hayward Gordon, Mastering Mixing Fundamentals, slide 26 (blending) and 44 (solids), read in the text layer of the slides.
   Agrees with the draft Indian agitator standard PDDMED 29822765, 7.4.4: about one impeller for each tank diameter of liquid depth.
   The table names no thickness. Below Re 10 000 the stream of an impeller reaches less far, so one more is used than in the table when the liquid is deeper than 0.7 tank diameters: our judgement. The number never falls when the liquid gets thicker */
const NIMP={hydrofoil:[1.3,2.1,.9],pbt:[1.2,1.9,.6],curved2:[1.2,1.9,.6],rushton:[1.0,1.5,.4]},NIMPS={hydrofoil:[1.2,1.9,.9],pbt:[1.1,1.7,.6],curved2:[1.1,1.7,.6],rushton:[.7,.9,.4]};
/* old: number by the 1.6 D spacing. Where the power decides (solids, gas, heat, high shear, or "vigorous") a second or third impeller is added while the tip speed limit keeps one from giving that power */
function impCount(p,key,D,Z){const q=I[key],A=PI*p.T*p.T/4,h=(Z+headVol(p)/A),r=h/p.T,[a,b,cover]=(/^susp/.test(p.goal)?NIMPS:NIMP)[key]||NIMP.pbt,n=r<=a+1e-9?1:Math.min(6,2+Math.ceil(Math.max(0,r-b)/(b-a)-1e-9)),Nn=k=>Math.cbrt(PV[p.goal][p.duty]*A*h/(k*(q.Np||1)*p.rho*D**5)),Re=p.rho*Math.min(Nn(1),TIP(p,q,key)/(PI*D))*D*D/(p.mu/1000);const thin=Re>=1e4;let m=!thin&&r>.7?Math.min(6,n+1):n;/* the power question uses the diameter for thin liquid, so a wider impeller in thicker liquid never takes one away */
 const m0=m,Dp=Math.min(D,q.DT*p.T),Np_=k=>Math.cbrt(PV[p.goal][p.duty]*A*h/(k*(q.Np||1)*p.rho*Dp**5)),cap=Math.min(6,Math.ceil(h/Dp));if(p.goal!=='blend'||p.duty==='vig')while(m<cap&&PI*Dp*Np_(m)>TIP(p,q,key))m++;return{n:m,byPower:m>m0,ratio:r,cover,thin};}
function layout(p,key,ov,Z,hd,as){
 const q=I[key],T=p.T,cc=!!q.cc,R=x=>Math.max(.01,Math.round(x*100)/100);
 let DT=q.DT;if(!cc&&key!=='sawtooth'&&key!=='curved2')DT+=.10*clamp(Math.log10(Math.max(p.mu,1)/100)/1.5,0,1); // bigger open impellers in thicker liquid
 const D=ov.D||(cc?rd(DT*T,3):R(DT*T)),coff=T/3,W=key==='curved2'&&as&&as.impH?as.impH:q.WD*D;
 let C,zs=[],spacing=0,hBand=0,nImp=1;
 if(cc){C=ov.C!=null?ov.C:.05*T;C=Math.min(C,Z*.6);hBand=as&&as.hBand&&ov.C===as.zBand?as.hBand:clamp(ccH(p,C,Z),.1*T,p.Hs-C-.02*T);zs=[C];}
 else{C=ov.C!=null?ov.C:Math.max(coff-hd,.05*T);
  if(p.bottom==='cone'&&C<0){const lim=-hd*(1-D/T-.06);if(ov.C==null)C=Math.max(C,lim);}
  C=ov.C!=null?C:Math.min(C,.4*Z);const avail=Z-C-.6*D;
  const old=avail>.8*D?Math.min(6,1+Math.ceil(avail/(1.6*D)-.02)):1,ic=key==='sawtooth'?null:impCount(p,key,D,Z);
  if(ic&&!ov.nImp&&(p.mode==='rate'||ov.rpm&&ov.D)&&old>ic.n){ic.n=old;ic.thin=false;} /* a real machine with an unknown number: more impellers is the careful side for motor and shaft */
  nImp=ov.nImp?Math.round(ov.nImp):!ic?1:ic.n;
  spacing=nImp>1?(ov.spacing||(ic&&!(p.mode==='rate'||ov.rpm&&ov.D)&&!ov.nImp?Math.max(.3*D,(Z-Math.max(ic.cover*D,Z/(nImp+1))-C)/(nImp-1)):clamp(avail/(nImp-1),.3*D,1.6*D))):0;for(let i=0;i<nImp;i++)zs.push(C+i*spacing);}
 const top=cc?C+hBand:zs[zs.length-1]+W/2;
 return{key,cc,D,C,W,zs,nImp,spacing,hBand,top,h:cc?clamp(Z-C,.05*D,hBand):0,nWet:cc?1:Math.max(1,zs.filter(z=>z+W/2<=Z+1e-6).length),wetReal:cc?1:zs.filter(z=>z+W/2<=Z+1e-6).length};}
function impMass(key,D,W,h,d,mt,as){const q=I[key],t=Math.max(.004,.007*D);
 if(key==='anchor')return mt.rho*t*W*(2*h+D)+mt.rho*PI*.05*.004*D*2;
 if(q.cc){const pt=as&&as.pitchM||q.pitchD*D,len=2*h/pt*Math.hypot(PI*D,pt),nArm=Math.max(2,Math.round(h/(pt/4)));return len*W*Math.min(t,.008)*mt.rho+nArm*D*.9*5;}
 const hub=mt.rho*PI/4*((1.7*d)**2-d*d)*Math.max(W,1.2*d);
 if(key==='sawtooth')return mt.rho*PI/4*D*D*Math.max(.003,.006*D)+hub;
 if(key==='rushton')return mt.rho*(PI/4*(.75*D)**2+6*.25*D*W)*t+hub;
 return q.blades*D/2*W/Math.max(Math.sin(q.pitch*PI/180),.5)*t*mt.rho+hub;}
function sizeOne(p,key,ov,cx){
 const{Z,V,hd,Heq,as}=cx,q=I[key],g=layout(p,key,ov,Z,hd,as),mt=matOf(p),rej=[];
 g.zM=p.Hs+(cx.hR||0)+(as&&as.mountH||.15);g.zLow=g.C;
 const foam=p.foaming&&!g.cc;g.foamD=as&&as.foamD||rd(.386*p.T,3);g.foamW=as&&as.foamW||rd(.173*g.foamD,3);
 g.foamZ=as&&as.foamZ||Math.min(Z+.12+g.foamW/2,p.Hs-.05);if(!as&&g.zs[g.zs.length-1]+g.W>=g.foamZ-g.foamW/2)g.foamZ=Math.min(p.Hs-.02,g.zs[g.zs.length-1]+g.W+g.foamW);
 g.foam=foam;g.foamWet=foam&&Z>g.foamZ;g.foamM=foam?6*g.foamW*g.foamD*.33*.006*mt.rho+12:0;
 const fn=model(p,key,g),tipMax=TIP(p,q,key),Ntip=tipMax/(PI*g.D),Ncap=Math.min(Ntip,2850*p.hz/50/60),js=njs(p,key,g.D,(g.C+hd)/p.T);
 let N,basis='specific power',Ptar=PV[p.goal][p.duty]*V;
 const fixed=ov.rpm>0;
 if(fixed){N=ov.rpm/60;basis='speed entered';}
 else{N=solveN(fn,Ptar);if(key==='sawtooth'&&p.goal==='disp'){N=18/(PI*g.D);basis='tip speed 18 m/s for dispersing';}
  if(js&&!g.cc&&js.N*1.05>N){N=js.N*1.05;basis='solids suspension (1.05 Njs)';}
  if(N>Ncap){N=Ncap;basis=`tip speed limit ${tipMax} m/s`;}}
 let s=fn(N),dr=drive(p,N,s.P,Ncap,fixed);
 for(let i=0;i<3&&!fixed;i++){N=dr.Nout;s=fn(N);const need=s.P/1000*dr.margin/(.94*dr.etaS);if(need<=dr.m.kW*1.0001)break;const m2=motorFor(need,p.hz,dr.poles);dr.m=m2;dr.Nout=m2.rpm/dr.ratio/60;}
 N=fixed?N:dr.Nout;s=fn(N);
 const Pkw=s.P/1000,rpm=N*60,torque=s.P/(2*PI*N),TqD=Math.max(9550*dr.m.kW/rpm,torque);
 const b=blendTime(p,key,g,s,Heq);
 // axial thrust: Bortnikov K2=46 (already consistent units, no extra 9.81) scaled by wetted height; open: momentum estimate
 const nqT=q.cc?q.nqL:key==='rushton'?.63:key==='sawtooth'?.04:.77*Math.pow(q.Np,.33),Nq=q.cc?q.nqL:q.nqL+(nqT-q.nqL)*s.Re/(s.Re+300),Qp=Nq*N*g.D**3;
 const Fa=q.cc?(key==='anchor'?0:46*s.mu*N*g.D**2*Math.max(1,g.h/g.D)):p.rho*Qp*Qp/(PI/4*g.D**2)*g.wetReal;
 g.mImp=impMass(key,g.D,g.W,g.hBand,.1*Math.min(1,p.T/2),mt,as);
 const lowPart=g.cc?g.C:g.C-g.W/2;
 g.zBear=as&&as.zBearing!=null&&(ov.C===undefined||g.C>as.zBearing+.05)?as.zBearing:Math.max(lowPart-Math.max(.12,.08*p.T),p.bottom==='flat'?.02:-hd*.6);
 if(g.zBear>lowPart-.02)g.zBear=lowPart-.02;
 let sh,bear=p.bearing;
 if(bear==='tripod')sh=sizeShaft(p,key,g,TqD,rpm,true,ov.dShaft,Fa);
 else{sh=sizeShaft(p,key,g,TqD,rpm,false,ov.dShaft,Fa);if(bear==='auto'&&p.mode!=='rate'&&(!sh.ok||sh.dReq>110&&sh.L>3)){const s2=sizeShaft(p,key,g,TqD,rpm,true,ov.dShaft,Fa);if(s2.dReq<sh.dReq*.85||s2.ok&&!sh.ok)sh=s2;}}
 g.bearing=sh.support==='steady';
 const mua=s.mu*1000,w=q.vis,vs=w[0]===0&&mua<=w[2]?5:mua<=w[0]||mua>=w[3]?0:mua<w[1]?5*Math.log(mua/Math.max(w[0],.01))/Math.log(w[1]/Math.max(w[0],.01)):mua<=w[2]?5:5*Math.log(w[3]/mua)/Math.log(w[3]/w[2]);
 if(vs<=.3)rej.push(`Viscosity at the impeller (${fm(mua)} cP) is outside its working range.`);
 if(!q.cc&&b.x<200)rej.push('Too viscous: flow would not reach the wall at this size and speed.');
 if(b.t>3600)rej.push('Blend time is longer than 60 minutes.');
 if(js&&!q.cc&&N<js.N*.97&&!js.floating)rej.push(`Cannot lift the solids: needs ${fm(js.rpm)} rpm, tip speed limit gives ${fm(rpm)} rpm.`);
 if(js&&q.cc)rej.push('Close-clearance impellers do not suspend settling solids.');
 if(!sh.ok&&!ov.dShaft)rej.push('No practical shaft passes the strength and critical speed checks.');
 if(key==='sawtooth'&&p.goal!=='disp')rej.push('A disperser disc breaks lumps. It does not move the whole tank.');
 if(p.jacket&&(p.kind==='reactor'||p.goal==='hx')&&HEAT_RE[key]&&s.Re<HEAT_RE[key]/10)rej.push('Too little flow at the wall to heat or cool this thick liquid through the jacket.');
 if(dr.m.special)rej.push('Motor above 315 kW: outside single-agitator range.');
 if(p.goal==='disp'&&PI*g.D*N<8&&key!=='rushton')rej.push('Tip speed is too low for dispersing.');
 return{key,q,g,s,N,rpm,Pkw,Ptar,basis,b,js,dr,torque,TqD,Nq,Qp,Fa,sh,tip:PI*g.D*N,tipMax,fn,vs,rej,fixed};}

/* ---------- flat plates and shallow cones ---------- */
/* Clamped circular plate, uniform load: s = 0.75 p (r/t)^2 (Roark, plate theory). Returns the load in Pa that gives stress S. */
const plateQ=(S,t,r)=>S/.75*(t/r)**2;
/* Shallow cone (slope 9.5 to 37 deg) under external load: API 650 self-supporting cone roof form, t = D/(4.8 sin a) sqrt(q/2.2), kPa, m, mm. */
const coneQ=(t,D,sl)=>2200*Math.pow(t*4.8*Math.sin(sl)/D,2);
const LIVE=1500; // Pa, maintenance load on the roof, working value
const UPN=[[140,86.4],[160,116],[180,150],[200,191],[220,245],[240,300],[260,371],[280,448],[300,535]]; // section modulus cm3, catalogue values
function ends(p,cx,mt,tT,tB,tol,mAg){
 const T=p.T,R=T/2,S=mt.S*MPA,tt=Math.max(tT-tol(tT),.3)/1000,tb=Math.max(tB-tol(tB),.3)/1000,wT=mt.rho*G*tT/1000,wB=mt.rho*G*tB/1000,tc=cx.topCone||0,beams=(p.roof||'flat')==='flat'&&!tc&&T>1.5;
 let roof;
 if(tc){const q=coneQ(tt*1000,T,tc*PI/180);roof={shape:'cone',load:q,plateOnly:q,vac:q-wT,up:q,by:'cone roof'};}
 else if(p.roof==='dished'){const q=.0625*mt.E*(tt/T)**2;roof={shape:'dished',load:q,plateOnly:q,vac:q-wT,up:1e9,by:'dished roof'};}
 else if(p.roof==='open')roof={shape:'open',load:0,plateOnly:0,vac:null,up:0,by:'open top'};
 else{const rp=beams?.198*T:R,q=plateQ(S,tt,rp),q1=plateQ(S,tt,R);
  const zReq=q=>((q+wT)*T**3/24+mAg*G*T/8)/S*1e6,bm=p.mode==='rate'?UPN[0]:UPN.find(u=>u[1]>=zReq(Math.max(LIVE,5000)))||UPN[UPN.length-1];
  const Mb=beams?Math.max(0,bm[1]*1e-6*S-mAg*G*T/8):0,qb=beams?24*Mb/T**3:1e9;
  roof={shape:'flat',load:Math.min(q,qb),plateOnly:q1,vac:Math.min(q,qb)-wT,up:Math.min(q,qb),by:beams&&qb<q?'roof beams':'roof plate',panel:2*rp,beam:beams?{size:bm[0],Z:bm[1],need:zReq(LIVE),name:`UPN ${bm[0]} channel, ${fm(bm[1])} cm3`}:null};}
 roof.need=LIVE+wT;roof.ok=roof.load>=roof.need;roof.stress=S/MPA*roof.need/Math.max(roof.load,1);roof.beams=beams;if(roof.shape==='open')Object.assign(roof,{need:0,ok:true,stress:0});
 let bot;const hd=cx.hd;
 if(p.bottom==='flat'){const r=R,q=plateQ(S,tb,r),slab=p.floorSupport!=='legs',ph=p.rho*G*p.Hs+wB;bot={shape:'flat',slab,vac:q+(slab?wB:-wB),load:slab?null:q,need:slab?null:ph,ok:slab||q>=ph,stress:slab?0:S/MPA*ph/q,by:'flat floor'};}
 else if(p.bottom==='cone'){const sl=PI/2-p.coneAngle*PI/360,al=p.coneAngle*PI/360;let q;if(sl<9.5*PI/180)q=plateQ(S,tb,R);else if(sl<=37*PI/180){const r=T/(4*Math.cos(al)),L=T/(2*Math.sin(al));q=Math.min(coneQ(tb*1000,T,sl),.69*mt.E*Math.pow(tb/r,2.5)*r/L/3);}else q=windenburg(mt.E,tb*Math.cos(al),T,hd/2)/3;bot={shape:'cone',vac:q-wB,ok:true,by:'cone bottom'};}
 else bot={shape:'dished',vac:.0625*mt.E*(tb/T)**2-wB,ok:true,by:'dished bottom'};
 if(roof.vac!==null)roof.vac=Math.max(0,roof.vac);bot.vac=Math.max(0,bot.vac);return{roof,bot};}

/* ---------- vessel ---------- */
function windenburg(E,t,Do,L){const r=t/Do,k=L/Do-.447*Math.sqrt(r);return 2.42*E/Math.pow(1-.09,.75)*Math.pow(r,2.5)/Math.max(k,.02);} // Pa, nu = 0.3
function vessel(p,cx,mAg,Hstat){
 const{Z,V,hd}=cx,T=p.T,mt=matOf(p),E=.7,ca=p.mat==='CS'?1.5:0,A=PI*T*T/4;
 const pd=p.pDesign*1e5,pH=p.rho*G*(p.Hs),pB=p.rho*G*(p.Hs+hd),S=mt.S*MPA,tol=x=>ca+(x>3.68&&x<4.76?.36:.3),kv=p.press==='pressure'?1:.8; // 0.36: coil sheet, ASTM A480. 0.8: shape errors, API 650 V.8.1
 const tP=(pH+pd)*T/(2*S*E-1.2*(pH+pd))*1000,tw=PLATES.find(x=>x-tol(x)>=tP-1e-9)||200;
 const prac=T<=1.6?3:T<=2.4?4:T<=3.2?5:T<=4?6:T<=6?8:PLATES.find(x=>x>=T*1.5);
 const Leff=p.Hs+(p.bottom==='flat'?0:p.bottom==='cone'?hd:hd/3)+(p.roof==='cone'?roofH(p):p.roof==='dished'?roofH(p)/3:0),pc=t=>windenburg(mt.E,Math.max(t-tol(t),.3)/1000,T,Leff);
 let tS=Math.max(tw,prac),gov=tw>prac?'pressure':'practical minimum';
 if(p.press!=='pressure')while(kv*pc(tS)/3<1000&&tS<200){tS=PLATES.find(x=>x>tS);gov='vacuum (10 mbar working minimum)';}
 if(p.ov.tShell){tS=p.ov.tShell;gov='entered';}
 const al=p.bottom==='cone'?p.coneAngle*PI/360:0,tBp=p.bottom==='cone'?(pB+pd)*T/(2*Math.cos(al)*(S*E-.6*(pB+pd)))*1000:p.bottom==='dished'?.885*(pB+pd)*T/(S*E-.1*(pB+pd))*1000:0;
 const built=p.mode==='rate'||!!p.preset,tB=p.ov.tBottom||(built?tS:Math.max(PLATES.find(x=>x-tol(x)>=tBp-1e-9)||200,tS+(p.bottom==='flat'?1:0))),tT=Math.max(tS,p.press==='pressure'?PLATES.find(x=>x-tol(x)>=.885*pd*T/(S*E)*1000)||200:4);
 const aB=p.bottom==='cone'?A/Math.sin(al):p.bottom==='dished'?1.10*A:A,mS=PI*T*p.Hs*tS/1000*mt.rho,mB=aB*tB/1000*mt.rho,mT=A*tT/1000*mt.rho*1.05*({cone:1/Math.cos((p.roofSlope||0)*PI/180),dished:1.1,open:.04}[p.roof]||1),mX=.15*(mS+mB+mT);
 const pCrit=pc(tS),pAll=kv*pCrit/3,en=ends(p,cx,mt,tT,tB,tol,mAg);
 const vs=[['shell',pAll],[en.roof.by,en.roof.vac],[en.bot.by,en.bot.vac]].filter(a=>a[1]!==null).sort((a,b)=>a[1]-b[1]),gv=vs[0][0],pV=vs[0][1];
 // cone-to-shell junction ring compression (API 620 5.12 form): Q = T2 wh + T2s wc - T1 Rc sin(alpha)
 let junction=null;
 if(p.bottom==='cone'){const Rc=T/2,pj=pH+pd,W=pj*A+p.rho*G*headVol(p)+mB*G,T1=W/(2*PI*Rc*Math.cos(al)),R2=Rc/Math.cos(al),wh=.6*Math.sqrt(R2*Math.max(tB-tol(tB),.3)/1000),wc=.6*Math.sqrt(Rc*Math.max(tS-tol(tS),.3)/1000);
  const T2=pj*R2,T2s=pj*Rc,Q=T2*wh+T2s*wc-T1*Rc*Math.sin(al),Aav=(wh*(tB-tol(tB))+wc*(tS-tol(tS)))*1000,Areq=Math.max(0,-Q)/mt.J,add=Math.max(0,Areq-Aav),advise=Math.ceil(add*1.1/50)*50,ring=p.ringArea>0?p.ringArea:p.mode!=='rate'&&!p.preset&&!p.ov.tShell&&add>0?advise:0;
  junction={Qk:Q/1000,Aavail:Aav,Areq,Aadd:add,advise,ring,sigma:Math.max(0,-Q)/(Aav+ring),limit:mt.J,ok:add<=ring,wh:wh*1000,wc:wc*1000};}
 const steel=mS+mB+mT+mX+(cx.mExtra||0),mL=p.rho*V,Vt=cx.Vtot,mOp=steel+mAg+mL,mTest=steel+mAg+Math.max(1000,p.rho)*Vt;
 return{tShell:tS,tBottom:tB,tTop:tT,tPressure:tP,tBottomCalc:tBp,governs:gov,jointEff:E,S:mt.S,corr:ca,mass:{shell:mS,bottom:mB,top:mT,fittings:mX,jacket:cx.mJacket||0,insulation:cx.mIns||0,agitator:mAg,total:steel,liquid:mL,operating:mOp,test:mTest,full:steel+mAg+p.rho*Vt},
  roof:en.roof,floor:en.bot,levelUsed:'full to the top of the shell',
  vacuum:{pCrit:pCrit/1000,allow:pV/1000,allowMbar:pV/100,sf:3,shellMbar:pAll/100,roofMbar:en.roof.vac===null?null:en.roof.vac/100,roofPlateOnlyMbar:en.roof.shape==='open'?null:Math.max(0,en.roof.plateOnly-mt.rho*G*tT/1000)/100,bottomMbar:en.bot.vac/100,govern:gv,L:Leff,tEff:tS-tol(tS),DtRatio:T*1000/tS},junction,hoop:(pH+pd)*T/2/(Math.max(tS-tol(tS),.3)/1000)/MPA};}

const ringBar=a=>{const t=[8,10,12,15,20,25,30].find(x=>Math.ceil(a/x/5)*5<=16*x)||30;return`${Math.ceil(a/t/5)*5} x ${t} mm`;}; // API 620 5.12.5.8
/* ---------- vent ---------- */
function ventCalc(p,cx,Qf,Qd,ves,asDN,dnMin){
 const Vt=cx.Vtot,C=6.5,Vth=C*Math.pow(Vt,.7),inb=Qd*3600+Vth,outb=Qf*3600+Vth*.6,K=3,rhoA=1.2;
 const t=60,y=(T,pv)=>(293/T)*(101.3-pv)/(101.3-2.3),lost=1-y(353,47.4),hot60=Vt*lost/t*3600,hot=p.rinseSteps===true?hot60:Math.max(hot60,Vt*51/800*3600); // stepped cooling: 80 C saturated to 20 C in 60 s or more. Otherwise the peak of the NY State milk equipment guideline (2000), App. 2 B.22: 51 of 800 cu ft in one second, scaled with volume
 const Q=Math.max(inb,outb,p.hotCIP?hot60:0),allow=Math.max(20,Math.min(ves.vacuum.allow*1000*.5,250)),area=q=>q/3600/Math.sqrt(2*allow/(K*rhoA));
 const upDN=mm=>DN.find(x=>x>=mm)||DN[DN.length-1],dn=Math.max(50,dnMin,upDN(Math.sqrt(4*area(Q)/PI)*1000));const use=asDN||dn,dp=(q,d)=>K*rhoA/2*(q/3600/(PI*(d/1000)**2/4))**2;
 return{Qliquid:Qd*3600,Qthermal:Vth,Qin:inb,Qout:outb,Qdesign:Q,QhotRinse:hot,dnReq:dn,dn:use,dp:dp(Q,use),dpHot:dp(hot,use),dnHot:Math.max(50,upDN(Math.sqrt(4*area(hot)/PI)*1000)),allow,vel:Q/3600/(PI*(use/1000)**2/4),K,C,ok:dp(Q,use)<=allow*1.001};}

/* ---------- main ---------- */
/* why a type was taken or not. Only sentences that the numbers prove. Adds c.why (list of sentences) to every candidate */
const WPART={viscosity:.32,goal:.25,power:.10,torque:.13,blend:.20},WLESS={viscosity:'it suits this thickness less.',goal:'it suits the mixing purpose less.',power:'it needs more energy for one mixing.',torque:'it needs more torque.',blend:'it mixes more slowly.'};
function reasons(l,key,auto){const c=l.find(x=>x.key===key),ok=l.filter(x=>x.feasible),lo=(x,f)=>ok.length>1&&x.feasible&&ok.every(y=>f(x)<=f(y)),s2=x=>x.score.toFixed(2);if(!c)return;
 const good=x=>[x.parts.viscosity>=4&&'It suits this thickness.',x.parts.goal>=4&&'It suits the mixing purpose.',lo(x,y=>y.mixT)&&'It mixes fastest of the usable types.',lo(x,y=>y.torque)&&'It needs the lowest torque of the usable types.',lo(x,y=>y.Pkw*y.mixT)&&'It needs the least energy for one mixing of the usable types.'].filter(Boolean);
 for(const x of l){if(x===c)continue;if(!x.feasible){x.why=[];continue;}const d=x.score-c.score;
  if(d>0)x.why=[x.noData&&!c.noData?`It scored ${s2(x)} against ${s2(c)} for the chosen type, but has no published power data.`:`It scored ${s2(x)} against ${s2(c)} for the chosen type.`];
  else{const w=Object.keys(WPART).map(k=>[k,WPART[k]*(c.parts[k]-x.parts[k])]).sort((a,b)=>b[1]-a[1])[0];x.why=[d===0?`It has the same score as the chosen type, ${s2(c)}.`:`It scored ${s2(x)} against ${s2(c)} for the chosen type.`,...(w[1]>.005&&d<0&&c.feasible?['Main reason: '+WLESS[w[0]]]:[])];}}
 const up=ok.filter(x=>x!==c&&x.score>c.score),g=good(c);
 if(!auto){const b=l.find(x=>x.feasible);c.why=['Chosen by you.',...(b&&b!==c?[`The calculation puts another type first: ${b.name}, score ${s2(b)} against ${s2(c)}.`,...(c.noData&&!b.noData&&c.score>=b.score?['The chosen type has no published power data.']:[])]:b===c?['It is also the first choice of the calculation.']:[]),...(c.feasible?g:[])];return;}
 if(!c.feasible){c.why=['No type passes all limits. This one has the best score of them.'];return;}
 c.why=[ok.length===1?'It is the only type that passes all limits.':up.length?`Best score of the types with published power data: ${s2(c)}.`:`Best score of the usable types: ${s2(c)}.`,...g];}
function design(inp){
 const p={...base,...(inp||{}),ov:{...((inp||{}).ov||{})}};for(const k in p.ov)if(p.ov[k]==null||p.ov[k]==='')delete p.ov[k];
 let as=p.preset&&AS[p.preset]||null;if(as&&(Math.abs(as.T-p.T)>.002||Math.abs(as.Hs-p.Hs)>.002||as.bottom!==p.bottom))as=null;
 resolveKind(p,inp,as);const errors=validate(p);
 if(errors.length)return{ok:false,errors,kind:p.kind,agit:p.impeller!=='none',warnings:[],input:p,candidates:[],steps:[],boq:[],instruments:[],curves:{power:[],np:[],visc:[]},geom:null};
 const W=[],warn=(level,area,msg)=>W.push({level,area,msg}),T=p.T,A=PI*T*T/4,hd=headDepth(p),hv=headVol(p),Z=p.Hs*p.fill/100,V=A*Z+hv,Vtot=A*p.Hs+hv,Heq=V/A,ag=p.impeller!=='none',open=p.roof==='open';
 /* support */
 const supAuto=as&&as.lugs?'lugs':p.bottom==='flat'&&p.floorSupport!=='legs'?'slab':'legs';let support=p.support||supAuto;
 if(support==='slab'&&p.bottom!=='flat'){support=supAuto==='slab'?'legs':supAuto;warn('warn','vessel','Only a flat bottom can stand directly on a slab. Legs are used for this '+(p.bottom==='cone'?'conical':'dished')+' bottom.');}
 if(p.bottom==='flat')p.floorSupport=support==='slab'?'slab':'legs';const asSup=as&&support===supAuto;
 /* jacket and insulation */
 let jacket=null;if(p.jacket){const j=p.jacket,q=JACKETS[j.type],zl=rd(Math.min(.2,.05*p.Hs),3),z0=j.z0!=null?j.z0:rd(zl+.14,3),z1=j.z1!=null?j.z1:rd(Math.max(z0+.2,Math.min(p.Hs-.15,Math.max(Z,.5*p.Hs))),3),dn=j.dn||q.dn;
  const od=PIPE_OD[DN.reduce((a,b)=>Math.abs(b-dn)<Math.abs(a-dn)?b:a)]||dn*1.1,depth=j.type==='halfpipe'?rd(od/2000,4):q.depth,pitch=j.type==='conventional'?null:Math.max(j.pitch||q.pitch,j.type==='halfpipe'?od/1000+.02:.03);
  jacket={type:j.type,name:q.name,z0,z1,pitch,dn,depth,nozDN:j.type==='halfpipe'?dn:j.dn||q.dn,area:PI*T*(z1-z0)*(j.type==='halfpipe'?Math.min(1,od/1000/pitch):1)};}
 const ins=p.insulation||0,outer=rd((jacket?jacket.depth:0)+ins,4),rhoM=matOf(p).rho;
 const mJacket=!jacket?0:jacket.type==='halfpipe'?PI*T*(jacket.z1-jacket.z0)/jacket.pitch*PI*jacket.depth*.003*rhoM:PI*(T+2*jacket.depth)*(jacket.z1-jacket.z0)*(jacket.type==='dimple'?.002:.004)*rhoM,mIns=ins?(PI*(T+2*outer)*p.Hs+A)*(.0008*rhoM+ins*100):0;
 const cx={Z,V,Vtot,hd,Heq,as:null,hR:as?0:roofH(p),mJacket,mIns,mExtra:mJacket+mIns},forKey=k=>({...cx,as:as&&(p.impeller===k)?as:null});
 const rateNoRpm=ag&&p.mode==='rate'&&!p.ov.rpm;
 /* candidates */
 const all={};if(ag)for(const k of KEYS)all[k]=sizeOne(p,k,p.impeller==='auto'||p.impeller===k?p.ov:(p.ov.rpm?{}:{}),forKey(k));
 const arr=ag?KEYS.map(k=>all[k]):[],live=arr.filter(c=>!c.rej.length),ref=live.length?live:arr,mn=f=>Math.min(...ref.map(f));
 const Emin=mn(c=>c.Pkw*c.b.t),Tmin=mn(c=>c.torque),Bmin=mn(c=>c.b.t);
 const candidates=arr.map(c=>{const g5=(a,b,e)=>5*Math.min(1,Math.pow(a/b,e)),js=c.js&&!c.g.cc?clamp(c.N/c.js.N,0,1):1;
  const parts={viscosity:rd(c.vs),goal:rd(I[c.key].goal[p.goal]*js),power:rd(g5(Emin,c.Pkw*c.b.t,.35)),torque:rd(g5(Tmin,c.torque,.35)),blend:rd(g5(Bmin,c.b.t,.45))};
  let score=.32*parts.viscosity+.25*parts.goal+.10*parts.power+.13*parts.torque+.20*parts.blend;if(c.rej.length)score*=.4;
  return{key:c.key,name:I[c.key].name,score:rd(score),parts,Pkw:c.Pkw,Nrpm:c.rpm,torque:c.torque,mixT:c.b.t,D:c.g.D,nImp:c.g.nImp,Pmot:c.dr.m.kW,dShaft:c.sh.dReq,Re:c.s.Re,tip:c.tip,mixLo:c.b.lo??null,mixHi:c.b.hi??null,noData:!!I[c.key].noData,blendValid:c.b.valid,basis:c.basis,feasible:!c.rej.length,reject:c.rej};
 }).sort((a,b)=>(b.feasible-a.feasible)||(a.noData-b.noData)||b.score-a.score);/* a shape without published test data is never the automatic choice while a proven shape works */
 const kSel=!ag?null:p.impeller==='auto'?candidates[0].key:p.impeller;if(ag)reasons(candidates,kSel,p.impeller==='auto');
 const NOAG={g:{cc:false,bearing:false,foam:false,foamWet:false,zs:[],nImp:0,wetReal:0,mImp:0,foamM:0},s:{mu:p.mu/1000,Re:0},sh:null,dr:null,b:null,js:null};
 const key=!ag?null:p.impeller==='auto'?candidates[0].key:p.impeller,c=ag?all[key]:NOAG,q=ag?I[key]:{},{g,s,N,sh,dr,b,js}=c,cc=g.cc,mt=matOf(p),rpm=c.rpm,Pkw=c.Pkw;
 const Re=s.Re,regime=!ag?null:Re<10?'Laminar':Re<1e4?'Transitional':'Turbulent',mua=s.mu*1000;
 /* gearbox */
 let m,TqDesign,fs,TqGear,gfamily,gtype,gstage,heavyD=false,par=false,etaG,etaM,Pmotreq,Pel=0,mShaft=0,mGear=0,mImps=0,mAg=0;if(ag){
  m=dr.m;TqDesign=9550*m.kW/rpm;heavyD=p.heavy===true||p.heavy!==false&&(p.mu>50000||p.hoursYear>=8000);fs=Math.max(heavyD?1.8:1.5,1.5+(p.duty==='vig'?.25:0)+(p.goal==='susp_h'?.25:0)); /* 1.5 normal; 1.8 heavy duty: 24 h running, above 50 000 cP or many starts. Working values, see docs */ TqGear=TqDesign*fs;
 par=!!(as&&as.par);
 if(dr.ratio<1.06){gfamily='inline';gtype='Direct drive (no gearbox)';gstage='none';}
 else if(TqGear>20000||dr.ratio>200){gfamily='planetary';gtype='Planetary';gstage=dr.ratio>60?'3-4 stage':'2-3 stage';}
 else if(par){gfamily='inline';gtype='Parallel-shaft helical (as drawn)';gstage=dr.ratio>35?'3 stage':'2 stage';}
 else if(dr.ratio>40||TqGear>3000&&dr.ratio>7){gfamily='bevel';gtype='Helical-bevel';gstage='3 stage';}
 else{gfamily='inline';gtype='Inline helical';gstage=dr.ratio<8?'1-2 stage':'2-3 stage';}
 etaG=gfamily==='inline'?(dr.ratio<1.06?1:.95):.94;etaM=clamp(.80+.045*Math.log(m.kW+1)/Math.log(4),.75,.955);Pmotreq=Pkw*dr.margin/(etaG*dr.etaS);Pel=Pkw/(etaG*dr.etaS*etaM);
 /* masses */
 mShaft=mt.rho*PI*(sh.d/1000)**2/4*(g.zM-(g.bearing?g.zBear:g.zLow)+.3);mGear=gfamily==='planetary'?TqGear*.02+60:Math.max(8,TqGear*.035+15)*(dr.ratio<1.06?0:1);mImps=g.mImp*g.nImp;mAg=mImps+mShaft+g.foamM+m.kg+mGear+60*Math.min(1,T/2);
 }
 const ves=vessel(p,{...cx,topCone:p.roof==='cone'?p.roofSlope:0},mAg);
 /* nozzles */
 const Qfill=V/(p.tfill*60),Qdrain=V/(p.tdrain*60),vIn=2,vOut=p.mu<500?1.5:p.mu<5000?1:.6,dA=as&&as.dn||{};
 const DNinR=nextDN(Math.sqrt(4*Qfill/(PI*vIn))*1000),DNoutR=nextDN(Math.sqrt(4*Qdrain/(PI*vOut))*1000),DNin=dA.in||Math.max(25,DNinR),DNout=dA.out||(p.ov.DNout>0?p.ov.DNout:Math.max(40,DNoutR)),vel=(Q,d)=>Q/(PI*(d/1000)**2/4);
 const vent=ventCalc(p,cx,Qfill,Qdrain,ves,dA.vent,Math.max(DNin,DNout)),DNvent=open?null:vent.dn;if(open)Object.assign(vent,{na:true,dn:null,dp:0,dpHot:0,ok:true,vel:0});
 const ventType=open?'Open top: no vent needed':p.press==='atm'?'Open goose-neck vent with insect mesh (no isolation valve)':p.press==='closed'?'Pressure / vacuum relief valve, sized by its maker':'Safety valve plus vacuum breaker, sized by their makers';
 /* vacuum summary with hot rinse and blocked vent */
 Object.assign(ves.vacuum,{ventDpMbar:vent.dp/100,ok:vent.ok&&ves.vacuum.allow*1000>=vent.dp,hotRinseFlow:vent.QhotRinse,hotRinseDpMbar:vent.dpHot/100,hotRinseOk:vent.dpHot<=vent.allow*1.001,hotRinseLimitMbar:vent.allow/100,blockedVentOk:ves.vacuum.allow>=80,
  hmaxBlocked:ves.vacuum.allow*1000/(p.rho*G),timeToCollapse:ves.vacuum.allow/101.3*Math.max(Vtot-V,.02*Vtot)/Math.max(Qdrain,1e-9)});if(open)Object.assign(ves.vacuum,{na:true,hotRinseOk:true,blockedVentOk:true,hmaxBlocked:null,timeToCollapse:null});
 /* CIP */
 const qC=31.05,Qcip=qC*PI*T,nb=as?as.spray.length:T<1?2:T<2.4?3:T<=4?4:Math.min(8,Math.ceil(PI*T/3)),cip={Q:Qcip,Qm3h:Qcip*.06,n:nb,type:T>4?'Rotary spray head':'Static spray ball',dn:dA.cip||nextDN(Math.sqrt(4*Qcip/nb/6e4/(PI*2))*1000),qEach:Qcip/nb,Qmax:Qcip*1.2,src:'ASME BPE-2009 Table SD-6, static ball, vertical vessel, up to 3 m'+(T>3?'. This tank is wider: ask the spray device maker':''),rule:'2.5 US gpm per ft of circumference (31 L/min per m)',pressure:'1.5 to 2.5 bar at the ball, typical',dnHeader:nextDN(Math.sqrt(4*Qcip/6e4/(PI*2))*1000)};if(open)Object.assign(cip,{n:0,type:'Hand hose or portable spray (open top)',qEach:0,rule:'No fixed spray balls: an open tank cannot contain the spray'});
 /* geometry */
 const legs=asSup&&as?(as.legs.n&&p.nLegs&&Math.round(p.nLegs)!==as.legs.n?{...as.legs,n:Math.round(p.nLegs),anglesDeg:Array.from({length:Math.round(p.nLegs)},(_,i)=>(i+.5)*360/Math.round(p.nLegs))}:as.legs):{n:support==='legs'?p.nLegs?Math.round(p.nLegs):(T>3.5?6:T<.8?3:4):0,height:rd(Math.max(hd+.7,1.0),2),w:rd(clamp(.08*T,.08,.35),2),anglesDeg:[]};
 const slab=support==='slab';
 if(!(asSup&&as))for(let i=0;i<legs.n;i++)legs.anglesDeg.push(45+i*360/legs.n);
 const lugs=support!=='lugs'?null:asSup&&as&&as.lugs||{n:T>4?8:4,z:rd(.55*p.Hs,3),h:rd(clamp(.12*T,.2,.45),2),w:rd(clamp(.12*T,.18,.45),2),proj:rd(clamp(.1*T,.18,.35)+outer,3),anglesDeg:Array.from({length:T>4?8:4},(_,i)=>45+i*(T>4?45:90))};
 const skirt=support!=='skirt'?null:{h:rd(Math.max(hd+.9,1.2),2),t:rd(Math.max(.006,ves.tShell/1000),4),openings:[]};if(skirt){skirt.openings=[{service:'Access opening',angleDeg:300,dn:500,z:-rd(skirt.h-.42,3)},{service:'Outlet pipe opening',angleDeg:0,dn:Math.max(200,DNout+100),z:-rd(skirt.h-.27,3)}];}
 const groundZ=slab?-ves.tBottom/1000:legs.n?-legs.height:skirt?-skirt.h:null;
 const nSup=legs.n||(lugs?lugs.n:slab||skirt?1:4),carry=Math.max(1,nSup-1);ves.legs={n:nSup,type:slab?'floor slab':skirt?'skirt':legs.n?'legs':'side brackets',each:ves.mass.operating*G/nSup/1000,eachTest:ves.mass.test*G/nSup/1000,design:ves.mass.test*G/carry/1000};
 const mixer=p.kind==='mixer',plain=mixer&&!jacket&&p.roof==='flat',topZ=p.Hs,rr=(p.roof==='dished'?.33:.37)*T,noz=[];const add=(tag,service,dn,at,angleDeg,r,z,x)=>{const o={tag,service,dn,at,angleDeg,r,z,...x},k=as&&as.noz&&as.noz[tag];if(k)Object.assign(o,k);if(o.at==='top'&&p.roof!=='flat')o.z=rd(roofZ(p,o.r),3);noz.push(o);};
 const zN6=rd(Math.min(.2,.05*p.Hs),3),dnIn=DNin,dnOv=dA.over||Math.max(DNin,50),tp=(a,b)=>mixer?a:b;
 open?add('N1','Product inlet',dnIn,'shell',40,T/2,rd(p.Hs-.09-dnIn*.0006,3)):add('N1','Product inlet',DNin,'top',40,rr,topZ,{dip:p.flammable?.25:p.foaming?rd(Math.max(.25,p.Hs*.24),2):null});slab?add('N2','Outlet',DNout,'shell',340,T/2,rd(DNout/2000+.08,3)):add('N2','Outlet',DNout,'bottom',0,0,-hd);if(!open)add('N3','Vent',DNvent,'top',tp(315,340),rr,topZ);
 open?add('N4','Overflow',dnOv,'shell',270,T/2,rd(p.Hs-.09-dnOv*.0006,3)):add('N4','Overflow',dnOv,'top',tp(270,303),rr,topZ);open||p.foaming?add('N5','Level (pressure cell)',50,'shell',165,T/2,zN6):add('N5','Level transmitter',dA.level||(T<1?25:50),'top',tp(215,225),rr,topZ);add('N6','Temperature',dA.temp||25,'shell',200,T/2,zN6);
 open?add('N7','High level switch',25,'shell',235,T/2,rd(Math.min(Z,p.Hs-.2),3)):add('N7','High level switch',dA.lsh||25,'top',tp(231,250),mixer?rr:rr*.8,topZ);add('N8','Sample',dA.sample||15,'shell',25,T/2,jacket?zN6:rd(.13*p.Hs,2));if(!open)add('N9','Dosing / spare',dA.level?50:T<1?25:50,'top',tp(130,100),rr,topZ);
 if(jacket)[['J1','Jacket lower connection',180,jacket.z0],['J2','Jacket upper connection',0,jacket.z1]].forEach(([t,v,a,z],i)=>add(t,v,jacket.nozDN,'shell',a,T/2,rd(z+(i?-1:1)*(jacket.type==='halfpipe'?jacket.depth:Math.max(.08,jacket.nozDN/1000)),3),{jacket:true}));
 const side={tag:'M2',at:'shell',dn:600,angleDeg:90,r:T/2,z:rd(clamp(.15*p.Hs,.4,.8),2)};
 const mw=as?as.manways.map(m=>m.at==='top'&&p.roof!=='flat'?{...m,z:rd(roofZ(p,m.r),3)}:m).filter(m=>!(open&&m.at==='top')&&!(jacket&&m.at==='shell')):T>=1.4?[...(open?[]:[{tag:'M1',at:'top',dn:600,angleDeg:180,r:rd((p.roof==='dished'?.26:.3)*T,3),z:rd(roofZ(p,(p.roof==='dished'?.26:.3)*T),3)}]),...(p.Hs>=1.8&&!jacket?[side]:[])]:open?[]:[{tag:'M1',at:'top',dn:T<.6?100:T<1?200:400,angleDeg:180,r:rd(.28*T,3),z:rd(roofZ(p,.28*T),3)}];
 const sprA=nb===2?[80,285]:nb===3?[85,290,355]:nb===4?[0,85,150,292]:Array.from({length:nb},(_,i)=>(i+.5)*360/nb),spray=open?[]:as?as.spray:sprA.map((a,i)=>({tag:'S'+(i+1),angleDeg:a,r:rd((p.roof==='dished'?.40:.44)*T,3),z:rd(p.Hs-Math.min(.2,.05*p.Hs),3)}));
 /* a nozzle of its own for every instrument that touches the product or the gas (API RP 551 3.6.2). The place with the most free space is chosen. Drawings of real tanks stay as drawn */
 if(!as){const off=new Set(p.instOff||[]),fr=dn=>(1.1*dn+90)/2000,want=[['N10','Low level switch',25,'shell','LSLL-03'],...(open?[]:[['N11','Pressure and vacuum',25,'top','PT-05']]),...(p.kind==='reactor'?[['N12','High temperature trip',25,'shell','TSHH-13']]:[]),...(p.kind!=='storage'?[['N13','pH sensor',25,'shell','AT-09']]:[]),...(p.flammable&&!open?[['N14','Gas sample, oxygen',15,'top','AT-14']]:[]),...(p.instAdd||[]).slice(0,6).map((q,i)=>['N'+(15+i),'Added instrument',25,q.top&&!open?'top':'shell',q.tag])].filter(q=>!off.has(q[4]));
  for(const[t,v,dn,at,it]of want){let b=[-9,0,0];if(at==='shell'){const ob=[...noz.filter(n=>n.at==='shell'&&Math.abs(n.z-zN6)<.6).map(n=>[n.angleDeg,fr(n.dn)]),...mw.filter(m=>m.at==='shell').map(m=>[m.angleDeg,m.dn/2000+.08]),...legs.anglesDeg.map(q=>[q,legs.w*.75]),...(p.kind==='storage'?[[90,.3]]:[])];
    for(let q=0;q<360;q+=5){const c=Math.min(.5,...ob.map(o=>Math.abs((q-o[0]+540)%360-180)*PI/180*T/2-o[1]-fr(dn)));if(c>b[0]+1e-6)b=[c,q,T/2];}add(t,v,dn,'shell',b[1],T/2,zN6,{inst:it});}
   else{const ob=[...noz.filter(n=>n.at==='top').map(n=>[n.angleDeg,n.r,fr(n.dn)]),...mw.filter(m=>m.at==='top').map(m=>[m.angleDeg,m.r,m.dn/2000+.1]),...(ag?[[0,0,Math.min(.3,.16*T)]]:[])];
    for(const q of[rr,.8*rr])for(let g_=0;g_<360;g_+=5){const c=Math.min(.35,...ob.map(o=>Math.hypot(q*Math.cos(g_*PI/180)-o[1]*Math.cos(o[0]*PI/180),q*Math.sin(g_*PI/180)-o[1]*Math.sin(o[0]*PI/180))-o[2]-fr(dn)));if(c>b[0]+1e-6)b=[c,g_,q];}
    if(b[0]<.01)warn('warn','nozzles',`There is no free place on this small roof for the nozzle of ${it}. Use a tee on the vent pipe or on the spare nozzle N9.`);else add(t,v,dn,'top',b[1],rd(b[2],3),topZ,{inst:it});}}
  const IM={N5:'LT-01',N6:'TT-04',N7:'LSHH-02'};for(const n of noz)if(IM[n.tag])n.inst=IM[n.tag];}
 /* overflow drop pipe, ladder and landing: angles with the best clearance to everything on the shell */
 const RoS=T/2+outer+.01,dA_=(a,b)=>Math.abs((a-b+540)%360-180)*PI/180*RoS,FO=dn=>(1.1*dn+90)/2000,onShell=[...noz.filter(n=>n.at==='shell').map(n=>[n.angleDeg,FO(n.dn)]),...mw.filter(m=>m.at==='shell').map(m=>[m.angleDeg,m.dn/2000+.08]),...legs.anglesDeg.map(a=>[a,legs.w*.75]),...(lugs?lugs.anglesDeg.map(a=>[a,lugs.w/2]):[])];
 const ov=noz.find(n=>n.tag==='N4');if(ov&&!open&&!plain&&!(as&&mixer)){const w=dnOv/2000+.05;let bst=[-9,ov.angleDeg];const obs=onShell.filter(o=>!(open&&o[0]===ov.angleDeg));for(let e=0;e<=60;e+=2)for(const k of e?[1,-1]:[1]){const v=Math.min(.03,...obs.map(o=>dA_(ov.angleDeg+k*e,o[0])-o[1]-w));if(v>bst[0]+1e-6)bst=[v,(ov.angleDeg+k*e+360)%360];}ov.dropDeg=bst[1];}
 const climb=p.Hs-(groundZ===null?-(hd+.55):groundZ),ladder=p.ladder!==null?!!p.ladder:p.kind==='storage'&&climb>2.5&&T>=1.2,platform=p.platform!==null?!!p.platform:ladder||mixer&&p.roof==='flat';
 let ladderDeg=null,platformArc=null;if(ladder){const Rl=RoS+.2,sp=Math.min(100,1.25/(RoS+.4)*180/PI),off=.36/Rl*180/PI,m1=mw.find(m=>m.at==='top'),rim=ov?[[ov.dropDeg!=null?ov.dropDeg:ov.angleDeg,dnOv/2000+.12]]:[];if(open)noz.filter(n=>n.at==='shell'&&n.z>p.Hs-1).forEach(n=>rim.push([n.angleDeg,FO(n.dn)+.05]));const arc=platform&&p.roof!=='flat';let bs=-1e9;
  for(let a=0;a<360;a+=5)for(const k of arc?[1,-1]:[1]){const c1=Math.min(...onShell.concat(rim).map(o=>dA_(a,o[0])-o[1]-.3),.1);let c2=.1;if(arc)for(const o of rim){const mid=a+k*(off+sp/2);c2=Math.min(c2,dA_(mid,o[0])-o[1]-sp/2*PI/180*RoS);}
   const sn=Math.sin(a*PI/180),sc=Math.min(c1,0)*40+Math.min(c2,0)*40+c1+c2-(sn<-.05?.25*-sn:0)-(m1&&arc?dA_(a+k*(off+sp/2),m1.angleDeg)*.12/Math.max(T/2,.5):0);if(sc>bs+1e-9){bs=sc;ladderDeg=a;platformArc=arc?{a0:rd(a+k*off,1),a1:rd(a+k*(off+sp),1),w:.7}:null;}}}
 const ancN=!plain&&(slab||skirt)?Math.max(4,4*Math.ceil(PI*T/1.8/4)):0,anchors=p.anchors&&p.anchors.n>0?{n:Math.round(p.anchors.n),d:p.anchors.d>1?p.anchors.d/1000:p.anchors.d||.024}:ancN?{n:ancN,d:T>2.5?.024:.020}:null;
 if(anchors&&(slab||skirt)){const low=[...noz.filter(n=>n.at==='shell'&&n.z<.45&&slab).map(n=>[n.angleDeg,FO(n.dn)]),...(slab?mw.filter(m=>m.at==='shell').map(m=>[m.angleDeg,.35]):[]),...(slab&&ov?[[ov.dropDeg!=null?ov.dropDeg:ov.angleDeg,dnOv/2000+.03]]:[]),...(ladderDeg!==null?[[ladderDeg-.24/RoS*180/PI,.05],[ladderDeg+.24/RoS*180/PI,.05]]:[])];let bs=[-9,0];for(let f=0;f<360/anchors.n;f+=1){let v=9;for(let i=0;i<anchors.n;i++)for(const o of low)v=Math.min(v,dA_(f+i*360/anchors.n,o[0])-o[1]-.09);if(v>bs[0])bs=[v,f];}anchors.anglesDeg=Array.from({length:anchors.n},(_,i)=>rd(bs[1]+i*360/anchors.n,1));}
 const imps=[],ph=as?30:0,asS=key==='spiral'?as:null;
 if(cc)imps.push({key,role:'main',z:g.C,D:g.D,blades:q.blades,pitchDeg:q.pitch,W:rd(q.WD*g.D,4),height:rd(g.hBand,4),phaseDeg:0,pitchM:key==='anchor'?null:asS&&asS.pitchM||q.pitchD*g.D,starts:2,armPitch:key==='spiral'?(asS&&asS.armPitch||q.pitchD*g.D/4):null,gap:(T-g.D)/2,interrupted:key==='spiral'});
 else g.zs.forEach((z,i)=>imps.push({key,role:'main',z,D:g.D,blades:q.blades,pitchDeg:q.pitch,W:rd(g.W,4),height:rd(q.pitch===90||key==='curved2'?g.W:g.W*Math.sin(q.pitch*PI/180),4),phaseDeg:ph+i*90}));
 if(g.foam)imps.push({key:'foam',role:'foam',z:g.foamZ,D:g.foamD,blades:6,pitchDeg:90,W:g.foamW,height:g.foamW,phaseDeg:0,discD:rd(g.foamD*.528,3)});
 const bafOn=ag&&!cc&&mua<8000,baffles=!bafOn?null:as&&as.baffles?as.baffles:{n:4,W:rd(T/12,3),gap:rd(T/60,3),z0:rd(p.bottom==='flat'?.05*T:0,3),z1:rd(Math.min(p.Hs*.95,Math.max(Z,.5*p.Hs)),3),anglesDeg:[28,118,208,298]};
 const lant=as&&as.lantern||rd(clamp(.2*T,.12,.55),2),mH=as&&as.mountH||.15,kd=ag?Math.cbrt(m.kW):0,gS=gfamily==='planetary'?1.3:1;
 const flangeN=!ag?200:sh.d<=50?200:sh.d<=70?250:sh.d<=90?300:sh.d<=110?350:sh.d<=140?400:500,FL={200:[340,8,'M20'],250:[395,12,'M20'],300:[445,12,'M20'],350:[505,16,'M20'],400:[565,16,'M24'],500:[670,20,'M24']}[flangeN],bolts=FL[1],boltSize=FL[2];
 const zEnd=!ag?null:as&&as.zShaftEnd!=null&&g.bearing?as.zShaftEnd:g.bearing?g.zBear-.06:cc?g.C:g.C-Math.max(.05,g.W/2);
 const geom={T,Hs:p.Hs,headDepth:hd,bottom:p.bottom,coneAngle:p.bottom==='cone'?p.coneAngle:180,wall:ves.tShell/1000,liquidZ:Z,shaft:ag?{d:sh.d/1000,zTop:p.Hs+cx.hR+mH+lant,zBottom:zEnd,zSupport:g.zM}:null,impellers:imps,baffles,
  bottomBearing:g.bearing,bearingZ:g.bearing?g.zBear:null,nozzles:noz,spray,manways:mw,legs:legs.n?legs:null,lugs,slab,clashBaffles:cc&&as&&as.asDrawnBaffles||null,topCone:p.roof==='cone'?p.roofSlope:0,
  kind:p.kind,roof:p.roof,roofSlope:p.roof==='cone'?p.roofSlope:0,roofHeight:rd(roofH(p),4),support,skirt,groundZ,jacket,insulation:ins,outer,ladder,ladderDeg,platform,platformArc,anchors,courses:courseList(p),headerR:as&&as.headerR||null,
  drive:!ag?null:{family:gfamily,layout:par?'parallel':gfamily==='bevel'?'bevel':'inline',motorH:rd(.18+.16*kd,3),motorD:rd(.12+.085*kd,3),gearH:rd(clamp(.10+.023*Math.cbrt(TqGear)*gS,.1,1.2),3),gearD:rd(clamp(.10+.019*Math.cbrt(TqGear)*gS,.1,1.0),3),lanternH:lant,flangeOD:FL[0]/1000},beam:ag?p.roof==='open'||p.roof==='flat'&&(T>1.5||m.kW>5.5):p.roof==='flat'&&T>1.5};
 const mount=!ag?null:{flangeDN:'DN'+flangeN,PN:'PN10',bolts,boltSize,beam:geom.beam,seal:p.press==='atm'?(p.hyg?'Hygienic lip seal':'Stuffing box or lip seal'):'Mechanical seal, make to confirm',moment:sh.M,sideLoad:sh.Fh,axial:sh.Fa,torque:TqDesign,mass:mAg};
 const turn=ag?c.Qp*(cc?1:g.wetReal||1):0,turnover=!ag?null:{Q:c.Qp,Qtotal:turn,Nq:c.Nq,perMin:turn*60/V,time:V/turn};
 const kWhYear=Pel*p.hoursYear,heatRate=ag?s.P*3600/(p.rho*V*p.cp):0,energy=!ag?null:{kWhYear,costYear:kWhYear*p.tariff,Pel,heatRate,hoursPer5C:5/Math.max(heatRate,1e-12),perBatchBlend:Pel*b.t/3600};
 /* cross-check blend by Fasano-Penney type correlation (99 % converted to 95 %) */
 const fp=key==='rushton'&&g.nImp>1?null:{pbt:[6.34,2.3,.7],curved2:[6.34,2.3,.7],rushton:[4.8,2.3,.6],hydrofoil:[16.4,1.7,.8]}[key],mixAlt=fp&&Re>1e4?fp[0]/N*Math.pow(g.D/T,-fp[1])*Math.sqrt(Heq/T)*Math.pow(g.nImp,-fp[2])*Math.log(.05)/Math.log(.01):null;

 /* ---------- warnings in plain language ---------- */
 const tTxt=p.ov.tShell?`This ${ves.tShell} mm shell`:`A ${ves.tShell} mm shell (assumed, not measured)`,va=ves.vacuum,mb=x=>fm(x/100)+' mbar';
 if(as){warn('info','drawing',as.notes[0]);}
 if(ag){const G_=flangeN/1000*1.12,pq=16*sh.M/(PI*G_**3)/1e5+(p.press==='atm'?0:Math.max(0,+p.pDesign||0));if(pq>10)warn(pq>22?'crit':'warn','drive',`The shaft bends the mounting flange DN${flangeN} PN10 with ${fm(sh.M/1000)} kN m. That is like ${fm(pq)} bar in the flange, more than its 10 bar rating. Use a larger or stronger flange, or carry the drive on beams or its own frame, with a calculation.`);}
 if(rateNoRpm)warn('info','drive','Existing speed is unknown. The speed shown is a design value. Read the gearbox nameplate and enter the real rpm to rate this agitator.');
 if(!open&&!va.ok)warn('crit','vent',`Vent DN${DNvent} is undersized: it pulls ${mb(vent.dp)} vacuum at ${fm(vent.Qdesign)} m3/h, limit used ${mb(vent.allow)}. Fit DN${vent.dnReq} or larger.`);
 if(!open)warn(va.allow<4?'crit':'warn','vacuum',`This tank can take only about ${fm(va.allowMbar)} mbar vacuum. Weakest part: ${va.govern}${p.ov.tShell?'':' ('+ves.tShell+' mm plate assumed, not measured)'}. With the vent blocked or closed, draining reaches that in about ${fm(va.timeToCollapse)} s. Never drain or rinse with the vent closed.`);
 const ass=p.ov.tShell?'':`With ${ves.tTop} mm plate assumed: `,rf=ves.roof,fl=ves.floor;
 ves.checks=[...(ves.junction?[{id:'joint',label:'Cone joint compression, tank full',value:ves.junction.sigma,limit:ves.junction.limit,unit:'MPa',ok:ves.junction.ok}]:[]),...(open?[]:[{id:'roof',label:'Roof under maintenance load',value:rf.need/1000,limit:rf.load/1000,unit:'kPa',ok:rf.ok}]),...(p.bottom==='flat'&&!fl.slab?[{id:'floor',label:'Flat floor under full liquid',value:fl.stress,limit:mt.S,unit:'MPa',ok:fl.ok}]:[])];
 if(!rf.ok)warn('crit','vessel',`${ass}the roof can carry only ${fm(rf.load/1000)} kPa, less than its own weight plus 1.5 kPa for maintenance. Add beams or use thicker plate. Nobody should walk on it.`);
 else if(rf.beams)warn('info','vessel',`The roof strength relies on four ${ag?'bridge beams':'roof stiffener channels'}, ${p.mode==='rate'?'taken as ':'sized as '}${rf.beam.name}. Without beams the ${ves.tTop} mm roof plate alone allows only about ${fm(va.roofPlateOnlyMbar)} mbar vacuum. Check the real beams.`);
 if(p.bottom==='flat'&&!fl.slab&&!fl.ok)warn('crit','vessel',`A flat ${ves.tBottom} mm floor standing on legs is overstressed (about ${fm(fl.stress,0)} MPa, limit ${mt.S}). Support it on a full slab or closely spaced joists, or use a dished or conical bottom.`);
 if(p.pDesign>0&&p.press!=='atm'){const pu=p.pDesign*1e5,flat=[];if(rf.shape==='flat'&&pu>rf.up)flat.push('roof');if(p.bottom==='flat'&&!fl.slab&&pu>plateQ(mt.S*MPA,Math.max(ves.tBottom-.3,.3)/1000,T/2))flat.push('floor');if(fl.slab&&pu>.18e5)flat.push('flat floor');if(rf.shape==='cone'&&pu>rf.up)flat.push('cone roof');
  if(flat.length){warn('crit','vessel',`The ${flat.join(' and ')} cannot hold ${fm(p.pDesign)} barg. Use dished ends designed to a pressure vessel code. The end thickness shown here is not valid for this pressure.`);ves.checks.push({id:'press',label:'Flat ends under design pressure',value:p.pDesign,limit:Math.min(rf.up,p.bottom==='flat'?plateQ(mt.S*MPA,Math.max(ves.tBottom-.3,.3)/1000,T/2):1e12)/1e5,unit:'barg',ok:false});}}
 if(ag&&p.mode==='rate'&&p.bearing==='auto')warn('warn','shaft','No bottom bearing is assumed when checking an existing agitator. Look inside the tank and select the tripod bearing only if there is one.');
 if(!va.hotRinseOk)warn(p.hotCIP?'crit':'info','vacuum',p.hotCIP?`A cold rinse after hot cleaning can pull about ${fm(vent.QhotRinse)} m3/h of air for a moment. The vent cannot pass this, and the tank can collapse. A larger vent alone is not the solution: cool the rinse in steps, with an interlock.`:'This tank is not checked for hot cleaning. Cold water after hot cleaning can collapse it.');
 if(ves.junction&&ves.junction.ring&&!p.ringArea)warn('warn','vessel',`The cone-to-shell joint needs a stiffening ring of ${ves.junction.ring} mm2, for example a flat bar ${ringBar(ves.junction.ring)}. It is counted in this design and in the bill of quantities: show it on the shop drawing.`);
 if(ves.junction&&!ves.junction.ok)warn('crit','vessel',`${p.ov.tShell?'':'With '+ves.tShell+' mm plate assumed: '}cone-to-shell joint is overstressed in compression (${fm(ves.junction.sigma)} MPa, limit ${fm(ves.junction.limit)}). Add a stiffening ring of ${ves.junction.advise} mm2 at the joint, for example a flat bar ${ringBar(ves.junction.advise)}, or thicker plate. This is a typical place for buckling.${p.mode==='rate'||p.preset?' Do not fill to the top until a vessel designer has checked it.':''}`);
 if(p.ov.tShell&&p.ov.tShell-(p.mat==='CS'?1.8:.3)<ves.tPressure)warn('crit','vessel',`Shell ${p.ov.tShell} mm is thinner than the ${fm(ves.tPressure)} mm needed for the liquid pressure plus allowance.`);
 if(open)warn('info','vessel','Open top: the shell has no roof to keep it round. A rim angle is included; an outdoor or tall open tank needs a wind girder check.'+(p.press!=='atm'?' An open tank cannot hold pressure: set the service to atmospheric.':''));
 if(jacket)warn('warn','vessel',`${jacket.name}: the jacket medium presses on the shell from outside. This external pressure is NOT included in the ${ves.tShell} mm shell shown. The vessel maker must design the jacketed shell${p.kind==='reactor'?', and the relief system,':''} to a pressure vessel code.`);
 if(ins&&p.mat!=='CS')warn('info','material','Use chloride-free insulation and a sealed cladding on stainless steel: wet chlorides under insulation can crack it.');
 warn('info','vessel','Shell thickness here is preliminary. Leg attachments, cone joint and nozzle loads need a vessel calculation. Measure the real plate thickness on existing tanks.');
 if(ag)if(regime==='Transitional'&&!cc)warn('info','mixing',`Flow is transitional (Re ${fm(Re)}). Power and blend time are less certain than in thin liquids: allow about +/-30 %.`);
 if(ag)if(regime==='Laminar'&&!cc)warn('warn','mixing',`Flow is laminar (Re ${fm(Re)}). An open impeller only stirs the liquid near itself. Use an anchor, ribbon or spiral.`);
 if(key==='sawtooth')warn('info','mixing',`Disperser power is sized with power number 0.30, the high end. Measured discs give 0.08 to 0.11, so the real load can be about ${fm(Pkw*.08/.3)} kW. Ask the supplier for the power number.`);
 const pubAlt=ag&&q.noData?candidates.find(x=>!x.noData&&x.feasible)||null:null;if(ag&&q.noData)warn('warn','mixing',`No published data for this shape (${q.name}). Confirm by motor current.${pubAlt?` Best type with published data: ${pubAlt.name}, ${fm(pubAlt.Nrpm,0)} rpm, ${fm(pubAlt.Pmot)} kW motor.`:''}`);
 if(ag&&p.goal==='susp_h')warn('warn','shaft','Gas, or solids that hit the blades, can load the shaft 2 to 7 times more. This is not in the shaft size.');
 if(ag)if(!b.valid)warn('warn','mixing','Blend time is outside the range of the formula. '+b.note);
 if(ag)if(cc&&Re>300)warn('info','mixing',`Re is ${fm(Re)}: for this liquid a close-clearance impeller works outside its laminar range, so an open impeller may mix as well with less torque.`);
 if(ag)if(p.rheo==='shear'&&!cc&&p.nIdx<.6&&Re<500)warn('warn','mixing','Strong shear-thinning gel: liquid may move near the blades and stand still at the wall. Check for a stagnant ring.');
 const coff=ag?(cc?g.C:g.C-g.W/2)+hd:0;
 if(ag)if(p.bottom==='cone'&&(coff>.35*T||hv/V>.12))warn(coff>.35*T?'warn':'info','mixing',`Resting zone in the cone: the bottom ${fm(hv*1000,0)} L lies below the shell and the lowest blade is ${fm(coff)} m above the outlet. Recirculate through the outlet or drain and return the first litres.`);
 if(ag)if(g.foamWet)warn('warn','foam',`The liquid level (${fm(Z)} m) covers the foam breaker (centre ${fm(g.foamZ)} m). It then adds ${fm(s.Pf/1000)} kW load and no longer breaks foam. Keep the level below ${fm(g.foamZ-g.foamW/2)} m.`);
 if(p.foaming&&!cc)warn('info','foam',ag?'Foaming product: fill through the dip pipe below the surface, keep top speed low and leave at least 15 % freeboard.':'Foaming product: fill through the dip pipe below the surface and leave at least 15 % freeboard.');
 if(p.foaming&&p.fill>88)warn('warn','foam','Fill above 88 % leaves little room for foam. Foam can reach the vent and block it.');
 if(p.hyg&&!open&&T>3)warn('info','process',`Spray flow ${fm(cip.Qm3h)} m3/h is the low end of the range for static balls. The published table stops at 3 m diameter. Allow up to ${fm(cip.Qm3h*1.2)} m3/h and ask the spray device maker for a coverage test.`);
 if(p.hyg&&slab)warn('warn','process',`Flat bottom with side outlet: about ${fm(.08*A*1000,0)} litres stay below the outlet. Slope the floor at least 1 % to a low outlet or sump if the tank must drain fully.`);
 if(p.fill>=98)warn('warn','process','Tank is filled to the top: there is no freeboard and the overflow will run.');
 if(ag)if(!cc&&g.wetReal<g.nImp)warn(g.wetReal?'warn':'crit','mixing',g.wetReal?`${g.nImp-g.wetReal} of ${g.nImp} impellers are not fully covered at this level. Power counts only the covered ones.`:'No impeller is covered by liquid at this level.');
 if(ag)if(!cc&&g.top>p.Hs)warn('crit','geometry','The top impeller is above the tank top. Reduce number or spacing.');
 if(ag)if(!cc&&g.nImp>1&&g.spacing<.6*g.D)warn('info','mixing','Impellers are closer than 0.6 D and will share their flow. Real power can be lower than the sum.');
 if(ag)if(!cc&&Z-g.zs[Math.max(0,g.wetReal-1)]<.4*g.D&&g.wetReal)warn('warn','foam','Top impeller is close to the surface: it can pull air and make foam.');
 if(ag)if(p.bottom==='cone'&&!cc&&g.C<0&&(T/2)*(1+(g.C-g.W/2)/hd)<g.D/2+.02)warn('crit','geometry','The lowest impeller touches the cone. Raise it or use a smaller diameter.');
 if(ag)if(cc&&g.top>Z+.02)warn('info','mixing',`Top ${fm(g.top-Z)} m of the ${key} stands above the liquid and can beat air in. Power uses the covered part only.`);
 if(ag)if(c.basis.startsWith('tip speed limit'))warn('info','mixing',`Speed is held by the tip speed limit (${c.tipMax} m/s), so specific power is ${fm(s.P/V)} W/m3 instead of ${fm(PV[p.goal][p.duty])}.`);
 if(ag)if(c.tip>c.tipMax*1.02)warn('warn','mixing',`Tip speed ${fm(c.tip)} m/s is above the ${c.tipMax} m/s limit used for this product: foam and shear damage are likely.`);
 if(ag)if(c.rej.length)warn(p.impeller==='auto'?'crit':'warn','selection',(p.impeller==='auto'?'No impeller fully suits this duty. Best available: ':'Selected impeller does not suit this duty: ')+q.name+'. '+c.rej.join(' '));
 if(ag)if(p.impeller!=='auto'&&candidates[0].key!==key)warn('info','selection',`For this duty the calculation ranks ${candidates[0].name} first.`);
 if(ag)sh.checks.filter(k=>!k.ok).forEach(k=>warn('crit','shaft',`${k.label} fails: ${fm(k.value)} ${k.unit} against limit ${fm(k.limit)} ${k.unit}. ${sh.reqOk?`Shaft needs ${sh.dReq} mm${g.bearing?'':' or a bottom steady bearing'}.`:`No sensible shaft passes at this length and speed. ${g.bearing?'Lower the speed or split the shaft with a middle bearing.':'Add a bottom steady bearing or lower the speed.'}`}`));
 if(ag)if(g.bearing)warn('info','shaft',`Bottom steady bearing (tripod) is used. It needs flushing during CIP and regular bush inspection${p.hyg?', and is a cleaning weak point for a hygienic product':''}.`);
 if(ag)if(!cc&&p.runWhileFilling!==false&&g.nImp>0)warn('info','shaft','Side load doubles when the liquid level passes an impeller. The shaft is checked for this; run slowly while filling.');
 if(ag)if(key==='curved2')warn('info','mixing','No published power data exists for this curved blade. Power is an estimate (+/-30 %). Confirm with a motor current reading.');
 if(ag)if(Pmotreq>m.kW*1.02&&!m.special)warn('info','drive',`Selected motor covers the load with less than 25 % margin.`);
 if(ag)if(energy.heatRate>.5)warn(energy.heatRate>2?'warn':'info','heat',`Stirring alone warms the batch about ${fm(energy.heatRate)} C per hour. Keep the batch below its temperature limit (35 C is typical before heat-sensitive additions).`);
 if(/HCl|hydrochloric/i.test(String(p.chem||'')))warn('crit','material',p.mat==='CS'?'Hydrochloric acid attacks carbon steel fast. Use a GRP or PE tank'+(ag?' and rubber or plastic coated agitator.':'.'):`Hydrochloric acid attacks ${p.mat} stainless steel at any strength. Use a GRP or PE tank${ag?' and a coated or plastic agitator':''}.`);
 else if(p.mat!=='CS')warn('info','material','Do not use this stainless tank for products containing hydrochloric acid (HCl).');
 if(/hypochlor|NaOCl|bleach/i.test(String(p.chem||'')))warn('crit','material','Hypochlorite pits stainless steel. Use PE or GRP.');
 if(js){if(js.floating)warn('warn','solids','Solids are lighter than the liquid: they float. The just-suspended formula does not apply; a vortex or top impeller is needed.');else if(N<js.N)warn('crit','solids',`Speed ${fm(rpm)} rpm is below the ${fm(js.rpm)} rpm needed to lift the solids.`);}
 else if(ag&&/^susp/.test(p.goal))warn('info','solids','Enter solids %, particle size and density to check the just-suspended speed.');
 if(vel(Qfill,DNin)>2.6)warn('warn','nozzles',`Inlet DN${DNin} runs at ${fm(vel(Qfill,DNin))} m/s. DN${DNinR} would keep it near 2 m/s.`);
 if(vel(Qdrain,DNout)>vOut*1.35)warn('warn','nozzles',`Outlet DN${DNout} runs at ${fm(vel(Qdrain,DNout))} m/s, high for this viscosity. DN${DNoutR} is advised.`);
 if(T>4.5&&V>150)warn('warn','selection','Tank is far larger than the 1-50 m3 range this tool was built for.');
 const lv={crit:0,warn:1,info:2};W.sort((a,b)=>lv[a.level]-lv[b.level]);

 /* ---------- curves ---------- */
 const curves=!ag?{power:[],np:[],visc:[]}:{power:Array.from({length:24},(_,i)=>{const n=N*(i+1)/18,r=c.fn(n);return{rpm:n*60,kW:r.P/1000,torque:r.P/(2*PI*n)};}),
  np:Array.from({length:49},(_,i)=>{const r=Math.pow(10,i/8);return{Re:r,Np:npCurve(q,s.kp,s.npt,r)};}),
  visc:Array.from({length:25},(_,i)=>{const mu=Math.pow(10,i/4),pp={...p,mu},r=model(pp,key,g)(N);return{mu,kW:r.P/1000,rpm,mixT:blendTime(pp,key,g,r,Heq).t};})};

 /* ---------- calculation trace ---------- */
 const steps=[],st=(group,label,formula,sub,value,unit,ref)=>steps.push({group,label,formula,sub,value:typeof value==='number'?+(+value).toPrecision(6):value,unit,ref});
 const DB='Help and limits page';
 st('Volume','Bottom depth',p.bottom==='cone'?'h = (T/2) / tan(angle/2)':p.bottom==='dished'?'h = 0.194 T':'h = 0',p.bottom==='cone'?`(${fm(T)}/2)/tan(${fm(p.coneAngle/2)})`:`T = ${fm(T)}`,hd,'m',p.bottom==='dished'?'Torispherical head, typical':'Geometry');
 st('Volume','Bottom volume',p.bottom==='cone'?'Vb = pi T^2 h / 12':p.bottom==='dished'?'Vb = 0.0847 T^3':'0',`T = ${fm(T)}, h = ${fm(hd)}`,hv,'m3','Geometry');
 st('Volume','Liquid height above bottom tangent','Z = Hs x fill',`${fm(p.Hs)} x ${fm(p.fill)}/100`,Z,'m','Input');
 st('Volume','Working volume','V = pi T^2/4 Z + Vb',`${fm(A)} x ${fm(Z)} + ${fm(hv)}`,V,'m3','Geometry');
 st('Volume','Total volume','Vt = pi T^2/4 Hs + Vb',`${fm(A)} x ${fm(p.Hs)} + ${fm(hv)}`,Vtot,'m3','Geometry');
 st('Volume','Batch mass','m = rho V',`${fm(p.rho)} x ${fm(V)}`,p.rho*V,'kg','');
 if(ag){st('Hydraulics','Target power','P = (P/V) V',`${PV[p.goal][p.duty]} x ${fm(V)}`,c.Ptar/1000,'kW','Typical specific power for the goal, assumption');
 st('Hydraulics','Impeller diameter',p.ov.D?'entered':'D = (D/T) T',`D/T = ${fm(g.D/T)}`,g.D,'m',p.ov.D?'Input':'Typical D/T, assumption');
 {const ic=cc||key==='sawtooth'?null:impCount(p,key,g.D,Z);if(ic&&(p.mode==='rate'||p.ov.rpm&&p.ov.D))ic.thin=false;st('Hydraulics','Number of impellers',cc?'1 (full height)':p.ov.nImp?'entered':ic&&ic.thin?'thin liquid: from liquid height / tank diameter'+(ic.byPower?', one or more added for the power':''):'thicker liquid: one more than the table for thin liquid'+(ic&&ic.byPower?', and more for the power':''),cc?'':`${ic?'height / diameter '+fm(ic.ratio)+', ':''}spacing ${fm(g.spacing)} m`,g.nImp,'',ic&&!p.ov.nImp?'Hayward Gordon mixing fundamentals, slides 26 and 44'+(ic.thin?'':'; the extra impeller is our judgement'):'Practice, assumption');}
 st('Hydraulics','Speed','from '+c.basis+', then nearest gear ratio',`${m.rpm} / ${fm(dr.ratio)}`,rpm,'rpm','');
 st('Hydraulics','Viscosity at impeller',p.rheo==='shear'?'mu_a = mu (ks N / g_ref)^(n-1)':'mu_a = mu',p.rheo==='shear'?`${fm(p.mu)} x (${q.ks} x ${fm(N)} / ${p.gammaRef})^(${fm(p.nIdx-1)})`:'',mua,'cP','Metzner-Otto; '+DB);
 st('Hydraulics','Reynolds number','Re = rho N D^2 / mu_a',`${fm(p.rho)} x ${fm(N)} x ${fm(g.D)}^2 / ${fm(s.mu)}`,Re,'','Definition');
 st('Hydraulics','Power number','Np = Kp/Re + Npt'+(q.dip?' (with transitional dip)':''),`${fm(s.kp)}/${fm(Re)} + ${fm(s.npt)}`,s.Np,'',q.src);
 if(key==='ribbon'||key==='spiral')st('Hydraulics','Laminar constant','Kp = 82.8 (h/D)(c/D)^-0.38 (p/D)^-0.35 (w/D)^0.2 nb^0.78',`h/D ${fm(g.h/g.D)}, c/D ${fm((T-g.D)/2/g.D)}, p/D ${q.pitchD}, w/D ${q.WD}`,s.kp,'','Rieger et al.; fluids library');
 if(key==='anchor')st('Hydraulics','Laminar constant','Kp = 85 (c/T)^-0.314 (h/D)^0.476',`c/T ${fm((T-g.D)/2/T)}, h/D ${fm(g.h/g.D)}`,s.kp,'','core.ac.uk/136734');
 st('Hydraulics','Shaft power','P = Np rho N^3 D^5 n',`${fm(s.Np)} x ${fm(p.rho)} x ${fm(N)}^3 x ${fm(g.D)}^5 x ${s.n}${s.Pf?' + foam breaker '+fm(s.Pf/1000)+' kW':''}`,Pkw,'kW','Definition');
 st('Hydraulics','Specific power','P/V',`${fm(s.P)} / ${fm(V)}`,s.P/V,'W/m3','');
 st('Hydraulics','Tip speed','v = pi D N',`pi x ${fm(g.D)} x ${fm(N)}`,c.tip,'m/s',`Limit ${c.tipMax} m/s, practice`);
 st('Hydraulics','Pumping flow','Q = Nq N D^3',`${fm(c.Nq)} x ${fm(N)} x ${fm(g.D)}^3`,c.Qp,'m3/s',cc?'Nq assumption':'Nq = 0.77 Np^0.33 (Grenville), laminar value AIChE CEP');
 if(js)st('Hydraulics','Just-suspended speed','Njs = S nu^0.1 (g dr/r)^0.45 X^0.13 dp^0.2 / D^0.85',`S = ${fm(js.S)}, X = ${fm(js.X)}, dp = ${p.dp} um`,js.rpm,'rpm','Zwietering; S from Ayranci & Kresta'+(js.assumedS?', S assumed for this impeller':''));
 if(cc)st('Blend time','Revolutions to blend',key==='anchor'?'3.5 x ribbon value x Z/D':'n = 896000 Kp1^-1.69 x Z/D','Kp1 = constant at h = D',b.rev,'rev',key==='anchor'?'Assumption':'Grenville 2001 via fluids library; height factor assumption');
 else{st('Blend time','Regime number','x = Np^(1/3) Re',`${fm(s.Np)}^(1/3) x ${fm(Re)}`,b.x,'','Turbulent above 6440');
  st('Blend time','Fourier number',b.x>=XT?'Fo = 5.2 / x':'Fo = (183 / x)^2',fm(b.x),b.x>=XT?5.2/b.x:(183/b.x)**2,'','Handbook of Industrial Mixing via fluids library');}
 st('Blend time','Blend time to 95 %',cc?'t = n / N':'t = Fo rho T^1.5 H^0.5 / mu_a',cc?`${fm(b.rev)} / ${fm(N)}`:`${p.rho} x ${fm(T)}^1.5 x ${fm(Heq)}^0.5 / ${fm(s.mu)}`,b.t,'s',b.valid?'Within range':'Outside range, indicative');
 if(mixAlt)st('Blend time','Cross-check with impeller count','t99 = A/N (D/T)^-a (Z/T)^0.5 n^-b x 0.65',`A = ${fp[0]}, a = ${fp[1]}, b = ${fp[2]}`,mixAlt,'s','Dickey, Chemical Processing 2009');
 st('Drive','Required motor power','Pm = 1.25 P / (eta_gear eta_seal)',`1.25 x ${fm(Pkw)} / (${etaG} x ${dr.etaS})`,Pmotreq,'kW','25 % margin and efficiencies typical');
 st('Drive','Motor','next standard size','',m.kW,'kW','IEC frame '+m.frame+', ABB catalogue');
 st('Drive','Gear ratio','i = Nmot / N',`${m.rpm} / ${fm(rpm)}`,dr.ratio,'','Nominal preferred number; use maker ratio');
 st('Drive','Process torque','Tq = P / (2 pi N)',`${fm(s.P)} / (2 pi ${fm(N)})`,c.torque,'N m','');
 st('Drive','Motor torque at output','Td = 9550 Pm / N',`9550 x ${m.kW} / ${fm(rpm)}`,TqDesign,'N m','');
 st('Drive','Gearbox torque rating','Tg = fs Td',`${fs} x ${fm(TqDesign)}`,TqGear,'N m',heavyD?'Heavy duty: factor 1.8, as API 677 (2006) Table 3 for an agitator with variable speed motor. The maker confirms it':'Normal duty: factor 1.5, working value. API 677, a refinery standard, asks 1.8. The maker confirms it');
 st('Shaft','Length from support','L',g.bearing?`mount face ${fm(g.zM)} to bottom bearing ${fm(g.zBear)}`:`mount face ${fm(g.zM)} to lowest impeller ${fm(g.zLow)}`,sh.L,'m','Geometry');
 st('Shaft','Side load per impeller','F = 0.3015 Tq_i / D',`0.3015 x ${fm(c.TqD/(cc?1:g.nImp))} / ${fm(g.D)}`,sh.FhEach,'N','19000/63025 from the US formula, Chemical Processing 2006');
 st('Shaft','Largest bending moment',g.bearing?'beam on two supports':'M = sum(F L)',sh.case,sh.M,'N m','Statics');
 st('Shaft','Shear stress','tau = 16 (M^2+T^2)^0.5 / (pi d^3)',`d = ${sh.d} mm`,sh.tau,'MPa','Limit 41.4 MPa (6000 psi)');
 st('Shaft','Tensile stress','sigma = 16 (M+(M^2+T^2)^0.5) / (pi d^3) + axial',`axial ${fm(sh.Fa)} N`,sh.sigma,'MPa','Limit 68.9 MPa (10000 psi)');
 st('Shaft','Diameter for strength','from both stress limits','',sh.dStress,'mm','');
 st('Shaft','First critical speed','Rayleigh: w^2 = g sum(m y)/sum(m y^2)',`${g.nImp} x ${fm(g.mImp)} kg impellers + shaft`,sh.Nc,'rpm','Energy method');
 st('Shaft','Speed ratio','N / Nc',`${fm(rpm)} / ${fm(sh.Nc)}`,sh.ratio,'',`Limit ${g.bearing?'0.80 with':'0.65 without'} steady bearing, vendor guidance`);
 st('Shaft','Side deflection',cc?'limit 25 % of wall gap':'limit 0.5 % of length','',sh.deflection,'mm','Working limit, assumption');}
 st('Vessel','Shell for pressure','t = p T / (2 S E - 1.2 p)',`p = ${fm((p.rho*G*p.Hs+p.pDesign*1e5)/1000)} kPa, S = ${mt.S} MPa, E = 0.7`,ves.tPressure,'mm','Thin-cylinder formula; S typical');
 st('Vessel','Shell thickness','maximum of pressure, practical, vacuum',ves.governs,ves.tShell,'mm','Practical minimum is an assumption');
 st('Vessel','Collapse pressure','pc = 2.42 E (t/D)^2.5 / ((1-v^2)^0.75 (L/D - 0.447 (t/D)^0.5))',`t = ${fm(va.tEff)} mm (less tolerance), D = ${fm(T)} m, L = ${fm(va.L)} m`,va.pCrit*10,'mbar','Windenburg & Trilling 1934 via OSTI 1897867');
 st('Vessel','Shell vacuum limit',p.press==='pressure'?'pc / 3':'0.8 pc / 3',`${fm(va.pCrit*10)} / 3`,va.shellMbar,'mbar','Safety factor 3; 0.8 for shape errors, API 650 V.8.1');
 if(!open)st('Vessel','Roof vacuum limit',rf.shape==='dished'?'q = 0.0625 E (t/R)^2 - weight':rf.shape==='cone'?'q = 2.2 (4.8 t sin(a) / D)^2 - weight':'s = 0.75 q (r/t)^2, and beams',rf.shape!=='flat'?`t = ${fm(ves.tTop)} mm`:`panel ${fm(rf.panel||T)} m, t = ${fm(ves.tTop)} mm, ${rf.beams?rf.beam.name:'no beams'}`,va.roofMbar,'mbar',rf.shape==='dished'?'Preliminary':rf.shape==='cone'?'API 650 self-supporting cone roof form':'Clamped plate theory; beam section assumed');
 st('Vessel','Bottom vacuum limit',{flat:'s = 0.75 q (r/t)^2',cone:'shallow cone form',dished:'q = 0.0625 E (t/R)^2'}[fl.shape],`t = ${fm(ves.tBottom)} mm, tank empty`,va.bottomMbar,'mbar','Preliminary');
 st('Vessel','Allowed vacuum','smallest of the three',va.govern,va.allowMbar,'mbar','');
 if(ves.junction){st('Vessel','Cone joint compression force','Q = T2 wh + T2s wc - T1 Rc sin(a)',`half angle ${fm(p.coneAngle/2)} deg, full to the shell top`,ves.junction.Qk,'kN','API 620 section 5.12 form');
  st('Vessel','Cone joint stress','s = |Q| / A',`A = ${fm(ves.junction.Aavail+ves.junction.ring)} mm2${ves.junction.ring?' with ring':''}`,ves.junction.sigma,'MPa','Limit 103 MPa (15000 psi)');}
 st('Vessel','Empty tank mass','shell + bottom + top + 15 % fittings'+(cx.mExtra?' + jacket and insulation':''),`${fm(ves.mass.shell)} + ${fm(ves.mass.bottom)} + ${fm(ves.mass.top)} + ${fm(ves.mass.fittings)}${cx.mExtra?' + '+fm(cx.mExtra):''}`,ves.mass.total,'kg','');
 st('Vessel','Operating mass',ag?'tank + agitator + liquid':'tank + liquid',`${fm(ves.mass.total)}${ag?' + '+fm(mAg):''} + ${fm(ves.mass.liquid)}`,ves.mass.operating,'kg','');
 st('Vessel','Design load per support',nSup>1?'full of water, one support not carrying':'full of water',`${fm(ves.mass.test)} kg on ${carry} of ${nSup}`,ves.legs.design,'kN','Assumption');
 st('Vent','Air in for draining','Q = drain flow',`${fm(Qdrain*3600)}`,vent.Qliquid,'m3/h','API 2000 main body, 1:1');
 st('Vent','Air in for cooling','Q = 6.5 Vt^0.7',`6.5 x ${fm(Vtot)}^0.7`,vent.Qthermal,'m3/h','API 2000 / ISO 28300, latitude below 42 deg');
 if(!open)st('Vent','Vacuum at vent flow','dp = K rho v^2 / 2',`K = 3, DN${DNvent}, v = ${fm(vent.vel)} m/s`,vent.dp/100,'mbar','K assumption; excludes any filter');
 st('Vent','Air for hot-to-cold rinse',p.rinseSteps===true?'V (1 - contraction) in 60 s':'V x 51/800 per second',p.rinseSteps===true?'80 C saturated to 20 C, cooled in steps':'Peak flow, rinse not cooled in steps',vent.QhotRinse,'m3/h',p.rinseSteps===true?'Gas law; 60 s is an assumption':'NY State milk equipment guideline 2000, scaled with volume');
 st('CIP','CIP flow','Q = 31 pi T',`31.05 x pi x ${fm(T)}`,Qcip,'L/min','2.5 gpm per ft, 3-A article');
 if(!open)st('CIP','Spray balls','count',ag?'agitator shadow':'tank diameter',nb,'','Practice, assumption');
 st('CIP','Inlet velocity','v = Q / A',`${fm(Qfill*3600)} m3/h in DN${DNin}`,vel(Qfill,DNin),'m/s','Target 2 m/s');
 st('CIP','Outlet velocity','v = Q / A',`${fm(Qdrain*3600)} m3/h in DN${DNout}`,vel(Qdrain,DNout),'m/s',`Target ${vOut} m/s at this viscosity`);
 if(jacket)st('Vessel','Jacketed wall area',jacket.type==='halfpipe'?'A = pi T h (pipe width / pitch)':'A = pi T h',`h = ${fm(jacket.z1-jacket.z0)} m`,jacket.area,'m2','Geometry, straight shell only');
 if(ag){st('Energy','Electric power','Pel = P / (eta_g eta_s eta_m)',`${fm(Pkw)} / (${etaG} x ${dr.etaS} x ${fm(etaM)})`,Pel,'kW','Efficiencies typical');
 st('Energy','Energy per year','Pel x h',`${fm(Pel)} x ${p.hoursYear}`,kWhYear,'kWh','');
 st('Energy','Cost per year','kWh x tariff',`${fm(kWhYear)} x ${p.tariff}`,energy.costYear,'EGP','');
 st('Energy','Warming by stirring','dT/dt = 3600 P / (rho V cp)',`3600 x ${fm(s.P)} / (${p.rho} x ${fm(V)} x ${p.cp})`,energy.heatRate,'C/h','No heat loss');}

 /* ---------- lists ---------- */
 const boq=[],bq=(desc,unit,qty,mass)=>boq.push({item:String(boq.length+1),desc,unit,qty,mass:Math.round(mass||0)}),M=p.mat==='CS'?'carbon steel':'SS '+p.mat;
 if(ag){bq(`Motor ${m.kW} kW, ${dr.poles}-pole, frame ${m.frame}, ${m.rpm} rpm, ${p.hz} Hz, IP55`,'ea',1,m.kg);
 if(dr.ratio>=1.06)bq(`Gearbox, ${gtype}, i about ${fm(dr.ratio)}, output rating at least ${fm(TqGear,0)} N m`,'ea',1,mGear);
 bq(`Frequency converter ${m.kW} kW`,'ea',1,0);
 bq(`Agitator shaft dia ${sh.d} mm x ${fm(geom.shaft.zTop-geom.shaft.zBottom)} m, ${M}`,'ea',1,mShaft);
 bq(`${q.name}, dia ${fm(g.D*1000,0)} mm${cc?', height '+fm(g.hBand*1000,0)+' mm':''}, ${M}`,'ea',g.nImp,g.mImp);
 if(g.foam)bq(`Foam breaker, 6 paddles, dia ${fm(g.foamD*1000,0)} mm`,'ea',1,g.foamM);
 if(g.bearing)bq('Bottom tripod with steady bearing bush','ea',1,12);
 bq(`Agitator mounting flange DN${flangeN}, ${bolts} x ${boltSize}, gasket`,'set',1,25);}
 if(geom.beam)bq(`${ag?'Top support beams for the drive':'Roof stiffening channels'}${ves.roof.beam?', UPN '+ves.roof.beam.size+(p.mode==='rate'?' (assumed)':''):''}`,'set',1,.05*ves.mass.total);
 if(ag)bq('Shaft seal: '+mount.seal,'ea',1,2);
 bq(`Tank shell ID ${fm(T*1000,0)} x ${fm(p.Hs*1000,0)} mm, ${ves.tShell} mm, ${M}`,'ea',1,ves.mass.shell);
 bq(`Tank bottom, ${p.bottom}${p.bottom==='cone'?' '+fm(p.coneAngle)+' deg':''}, ${ves.tBottom} mm, ${M}`,'ea',1,ves.mass.bottom);
 bq(open?`Rim angle for open top, ${M}`:`Tank top${p.roof==='flat'?'':p.roof==='cone'?', cone roof '+fm(p.roofSlope)+' deg slope':', dished'}, ${ves.tTop} mm, ${M}`,'ea',1,ves.mass.top);
 if(jacket)bq(`${jacket.name}${jacket.type==='halfpipe'?' DN'+jacket.dn:''}${jacket.pitch?', pitch '+fm(jacket.pitch*1000,0)+' mm':''}, ${fm((jacket.z1-jacket.z0)*1000,0)} mm high, ${fm(jacket.area)} m2`,'ea',1,mJacket);
 if(ins)bq(`Insulation ${fm(ins*1000,0)} mm with sealed sheet cladding`,'set',1,mIns);
 if(ladder)bq(`Access ladder${climb>3?' with safety cage':''}, ${fm(climb)} m climb`,'ea',1,climb*(climb>3?28:14));
 if(platformArc)bq('Landing platform 700 mm wide with handrail, at the top of the shell','ea',1,95);else if(platform&&!mixer)bq('Roof handrail with toe board','set',1,PI*T*9);
 if(anchors)bq(`Anchor bolt M${fm(anchors.d*1000,0)} with chair, number and size to be checked for wind and earthquake`,'ea',anchors.n,4);
 if(ves.junction&&!ves.junction.ok)bq(`Stiffening ring at cone joint, about ${ves.junction.advise} mm2`,'ea',1,ves.junction.advise*1e-6*PI*T*mt.rho);
 if(baffles)bq(`Baffle ${fm(baffles.W*1000,0)} mm wide, ${fm((baffles.z1-baffles.z0)*1000,0)} mm long, ${M}`,'ea',baffles.n,baffles.W*(baffles.z1-baffles.z0)*.006*mt.rho);
 if(skirt)bq(`Support skirt ID ${fm(T*1000,0)} x ${fm(skirt.h*1000,0)} mm, ${fm(skirt.t*1000)} mm, with base ring, access and pipe openings`,'ea',1,PI*T*skirt.h*skirt.t*mt.rho*1.25);else if(!slab||plain)bq(legs.n?`Leg, ${fm(legs.height*1000,0)} mm below tangent, design load ${fm(ves.legs.design)} kN`:`Side support bracket, design load ${fm(ves.legs.design)} kN`,'ea',nSup,Math.max(5,.15*ves.mass.total/nSup));
 if(!open)bq(`${cip.type} DN${cip.dn}, ${fm(cip.qEach)} L/min each`,'ea',nb,1);
 if(ves.junction&&ves.junction.ring)bq(`Stiffening ring at cone joint, ${ves.junction.ring} mm2 section`,'ea',1,ves.junction.ring/1e6*PI*T*mt.rho);
 mw.forEach(x=>bq(`Manhole DN${x.dn}, ${x.at}`,'ea',1,x.dn>=600?45:x.dn>=400?28:6));
 noz.forEach(x=>bq(`Nozzle ${x.tag} ${x.service} DN${x.dn}`,'ea',1,x.dn*.05));
 const main0=imps[0],foamLow=g.foam&&!g.foamWet?g.foamZ-g.foamW/2:1e9,levels={agitatorTrip:!ag?null:cc?main0.z+main0.height/3:main0.z+main0.height/2+.1,pumpTrip:slab?rd(DNout/1000+.15,3):-hd+Math.max(.15,2*DNout/1000),LAH:Z,overflow:p.Hs};
 levels.LAHH=Math.max(Z+.03,Math.min(Z+Math.max(.1,.25*(p.Hs-Z)),foamLow,.97*p.Hs));if(levels.LAHH>p.Hs)levels.LAHH=p.Hs;if(open){levels.overflow=rd(noz.find(n=>n.tag==='N4').z-dnOv/2000,3);levels.LAHH=Math.min(levels.LAHH,levels.overflow-.01);}
 levels.tOver=(levels.overflow-levels.LAHH)*A/Qfill; // seconds from the high-high switch to the overflow at full filling flow; form of API RP 2350 (2005) A.4.3
 if(levels.tOver<60)warn('warn','process',`At full filling flow the liquid needs only ${fm(levels.tOver,0)} s from the very high level switch to the overflow. The inlet valve must be closed in this time. Fill slower, lower the working level, or prove the closing time. 60 s is a working value.`);
 const instruments=[
  {tag:'LT-01',service:'Continuous level',type:open?'Pressure cell on the shell':p.foaming?'Hydrostatic pressure cell on the shell; radar 80 GHz as second reading, foam disturbs it':'Radar 80 GHz',conn:open?'DN50 shell':p.foaming?'DN50 shell, flush':'DN'+(dA.level||50)+' top',signal:'4-20 mA HART',note:open||p.foaming?'Reading depends on product density'+(!open&&p.press!=='atm'?'. Closed tank: a second pressure cell at the top is needed':''):ag?'Keep the beam clear of blades and inlet stream':'Keep the beam clear of the inlet stream'},
  {tag:'LSHH-02',service:'Very high level',type:'Vibrating fork',conn:open?'DN25 shell':'DN25 top',signal:'PNP / NAMUR',note:'Closes the inlet'},
  {tag:'LSL-03',service:'Low level',type:'Vibrating fork',conn:'DN25 shell',signal:'PNP / NAMUR',note:ag?'Limits agitator speed when blades are not covered':'Stops the outlet pump before it runs dry'},
  {tag:'TT-04',service:'Batch temperature',type:ag&&cc?'Flush Pt100, no rod: the blades pass close to the wall':'Pt100',conn:'DN25 shell',signal:'4-20 mA HART',note:'High-temperature interlock before heat-sensitive additions'},
  ...(open?[]:[{tag:'PT-05',service:'Tank vacuum / pressure',type:'Low range pressure transmitter',conn:'DN25 top',signal:'4-20 mA HART',note:`Stops the drain pump before ${fm(va.allowMbar*.5)} mbar vacuum`}]),
  slab||skirt?{tag:'FT-06',service:'Batch quantity',type:'Mass flowmeter on the inlet',conn:'Inlet line',signal:'4-20 mA HART',note:skirt?'A skirt supported tank is not practical to weigh':'A tank on a slab cannot stand on load cells'}:{tag:'WT-06',service:'Batch weight',type:nSup+' load cells',conn:'Supports',signal:'Weighing module',note:'Flexible pipe connections needed'},
  ...(p.kind==='storage'?[]:[{tag:'AT-07',service:'pH',type:'pH probe, retractable',conn:'DN50 or loop',signal:'4-20 mA',note:'All SOPs adjust pH'}]),
  ...(jacket?[{tag:'TT-09',service:'Jacket outlet temperature',type:'Pt100',conn:'Jacket line',signal:'4-20 mA HART',note:'Compare with batch temperature to follow the heat transfer'}]:[]),
  ...(!ag?[]:[{tag:'ST-08',service:'Agitator speed and load',type:'Converter feedback',conn:'-',signal:'Fieldbus',note:'Records speed and power per batch'}])];
 if(!ag)return{ok:true,errors:[],warnings:W,input:p,kind:p.kind,agit:false,V,Vtot,Vhead:hv,Z,Heq,DNin,DNout,DNvent,ventType,Qfill,Qdrain,vIn:vel(Qfill,DNin),vOut:vel(Qdrain,DNout),vent,cip,vessel:ves,levels,muApp:p.mu,nImp:0,candidates:[],curves,steps,geom,boq,instruments,lines:p.lines||null,notes:as?as.notes.slice():[],
  key:null,imp:null,laminarType:null,D:null,DT:null,C:null,Coff:null,nWet:null,spacing:null,N:null,Nrpm:null,P:null,Pkw:null,PV:null,Pfoam:null,Re:null,regime:null,tip:null,tipMax:null,Np:null,basis:null,mixT:null,mixInfo:null,turnover:null,torque:null,TqDesign:null,TqGear:null,Pmot:null,PmotReq:null,frame:null,Nmot:null,poles:null,ratio:null,gtype:null,gfamily:null,gstage:null,fs:null,etaGear:null,etaMotor:null,vfd:null,rpmKnown:null,Njs:null,axial:null,shaft:null,mount:null,energy:null,
  assumptions:['Plate thickness is preliminary and not a code calculation.','Ladder, platform, anchor and support sizes are typical shapes.']};
 return{ok:true,errors:[],warnings:W,input:p,kind:p.kind,agit:true,lines:p.lines||null,key,imp:{...q,name:q.name,flow:q.flow,Np:q.Np,Kp:s.kp,src:q.src},laminarType:cc,V,Vtot,Vhead:hv,Z,Heq,D:g.D,DT:g.D/T,C:g.C,Coff:g.C+hd,nImp:g.nImp,nWet:cc?1:g.wetReal,spacing:g.spacing,N,Nrpm:rpm,P:s.P,Pkw,PV:s.P/V,Pfoam:s.Pf/1000,Re,regime,muApp:mua,tip:c.tip,tipMax:c.tipMax,Np:s.Np,
  basis:c.basis,mixT:b.t,mixInfo:{lo:b.lo,hi:b.hi,method:b.method,valid:b.valid,note:b.note,x:b.x,revolutions:b.rev,alt:mixAlt},turnover,torque:c.torque,TqDesign,TqGear,Pmot:m.kW,PmotReq:Pmotreq,frame:m.frame,Nmot:m.rpm,poles:dr.poles,ratio:dr.ratio,gtype,gfamily,gstage,fs,heavyDuty:heavyD,etaGear:etaG,etaMotor:etaM,
  vfd:'Use a frequency converter: start slowly, run slow while filling, about 30 to 100 % speed. Cooling fan needed below about 40 % speed.',rpmKnown:c.fixed,Njs:js?js.rpm:null,pubAlt,axial:c.Fa,
  shaft:sh,mount,DNin,DNout,DNvent,ventType,Qfill,Qdrain,vIn:vel(Qfill,DNin),vOut:vel(Qdrain,DNout),vent,cip,vessel:ves,levels,energy,candidates,curves,steps,geom,boq,instruments,notes:as?as.notes.slice():[],
  assumptions:['Specific power, D/T and tip speed limits are working values.','Curved-blade and spiral power data are estimates.','Plate thickness is preliminary and not a code calculation.','Viscosity is taken as measured at '+p.gammaRef+' 1/s.']};
}

/* ---------- helpers ---------- */
/** Water vapour pressure kPa (Antoine), T in C */
const pvap=T=>.133322*Math.pow(10,8.07131-1730.63/(233.426+T));
/** NPSH available. z: liquid level above pump (m, + flooded), hf: suction loss m, pTank kPa abs */
function npsh({z=1,hf=.5,rho=1000,temp=25,pTank=101.3}={}){const pv=pvap(temp),v=(pTank-pv)*1000/(rho*G)+z-hf;return{npsha:v,pvap:pv,note:'Vapour pressure of water used. Keep at least 1 m, or 20 % if that is more, above the pump requirement.'};}

/** Viscosity correction in the style of HI 9.6.7 (Q m3/h, H m, nu cSt, N rpm). Coefficients from memory: estimate. */
function viscCorr(Q,H,nu,N){const B=16.5*Math.sqrt(nu)*Math.pow(H,.0625)/(Math.pow(Q,.375)*Math.pow(N,.25));if(B<=1)return{B,CQ:1,CH:1,Ce:1,valid:true}; // HI 9.6.7 factors, coefficients confirmed in docs/plant-basis.md; Q and H are WATER values
 return{B,CQ:Math.exp(-.165*Math.pow(Math.log10(B),3.15)),CH:Math.exp(-.165*Math.pow(Math.log10(B),3.15)),Ce:Math.pow(B,-.0547*Math.pow(B,.69)),valid:B<40&&nu<=3000};}
function pump(o={}){const Q=+o.Q,H=+o.H,mu=+(o.mu!=null?o.mu:1),rho=+(o.rho||1000),shear=!!o.shear&&o.shear!=='no',service=o.service||'transfer',errors=[];
 if(!(Q>0&&Q<5000))errors.push({field:'Q',msg:'Flow must be above 0 and below 5000 m3/h.'});if(!(H>0&&H<500))errors.push({field:'H',msg:'Head must be above 0 and below 500 m.'});if(!(mu>0))errors.push({field:'mu',msg:'Viscosity must be above 0 cP.'});
 if(!(rho>=300&&rho<=3000))errors.push({field:'rho',msg:'Density must be 300 to 3000 kg/m3.'});
 if(errors.length)return{ok:false,errors,type:'',family:'',eff:0,hyd:0,shaft:0,motor:0,speed:0,dnS:0,dnD:0,curve:[],npshr:0,notes:[]};
 const nu=mu/rho*1000,notes=[],hyd=rho*G*Q/3600*H/1000,N=H>25||Q<15?2900:1450;
 const ew=clamp(.42+.095*Math.log(Q/2),.30,.80)*(H>50?.94:1);let c,qw_=Q,hw_=H;for(let i=0;i<40;i++){c=viscCorr(qw_,hw_,nu,N);qw_=Q/Math.max(c.CQ,.05);hw_=H/Math.max(c.CH,.05);}if(c.B<=1&&nu>1)c={...c,Ce:clamp((1-(1-ew)*Math.pow(nu,.07))/ew,.5,1)};
 let family,type,eff,speed=N,curve=[],npshr,corr=null;
 if(!shear&&nu<=600&&c.Ce>.5){family='centrifugal';type='End-suction centrifugal';eff=ew*c.Ce;corr={...c,effWater:ew,Qwater:Q/c.CQ,Hwater:H/c.CH};
  const Q0=Q/c.CQ,H0=H/c.CH;for(let i=0;i<=14;i++){const r=i/10,qw=Q0*r,hw=H0*(1.2-.2*r*r),ew2=Math.max(ew*(1-Math.pow(Math.abs(1-r),2.2)),.02),qv=qw*c.CQ,ch=1-(1-c.CH)*Math.pow(r,.75),hv=hw*ch,e=ew2*c.Ce;curve.push({Q:qv,H:hv,eff:i?e:0,P:i?rho*G*qv/3600*hv/1000/e:hyd/eff*.45});}
  npshr=1.2+Math.pow(N*Math.sqrt(Q/3600)/ (N>2000?110:75),4/3)*.45;if(c.B>1.01)notes.push(`Buy the pump for ${fm(corr.Qwater)} m3/h at ${fm(corr.Hwater)} m on water. Efficiency drops from ${fm(ew*100)} to ${fm(eff*100)} % at this viscosity.`);
  if(!c.valid)notes.push('Viscosity is beyond the range of the correction method. Ask the maker.');}
 else{family=nu>1e5?'progressive':'lobe';type=family==='lobe'?'Rotary lobe':'Progressive cavity';speed=family==='lobe'?(shear||mu>5000?200:400):(mu>50000?120:200);eff=family==='lobe'?clamp(.50+.06*Math.log10(mu),.5,.72):.60;
  const slip=clamp(.12/Math.pow(mu/100,.4),.005,.15);for(let i=0;i<=14;i++){const h=H*i/10,q=Q*(1+slip*(1-i/10)),e=i?eff*(1-Math.pow(Math.abs(1-i/10),3)):0;curve.push({Q:q,H:h,eff:e,P:i?rho*G*q/3600*h/1000/Math.max(e,.05):hyd/eff*.25});}
  npshr=clamp(2+.6*Math.log10(Math.max(mu,1))*speed/400,2,6);notes.push('Positive displacement pump: fit a relief valve or pressure trip on the discharge.');
  if(shear)notes.push('Low speed is chosen to protect the product.');}
 if(service==='cip')notes.push('CIP supply: check the pressure at the spray balls, not only at the pump.');
 if(service==='drain'||service==='transfer')notes.push('The tank vent must be open before this pump starts: a closed vent can collapse the tank.');
 notes.push('Efficiency, curve and NPSH are typical estimates. Use the maker curve for purchase.');
 const shaft=hyd/eff,pB=rho*G*H/1e5,relief=family==='centrifugal'?null:Math.max(1.25*pB,pB+1.75),shaftRelief=relief?shaft*relief/pB:shaft,mg=shaft<7.5||family==='centrifugal'&&motorFor(shaft*1.15,50,4).kW<22?1.25:1.15,m=motorFor(Math.max(shaft*mg,relief?shaftRelief*1.1:0),50,N===2900&&family==='centrifugal'?2:4),vs=mu>5000?.5:mu>500?.9:1.4,vd=mu>5000?1:mu>500?1.5:2.2;
 return{ok:true,errors:[],type,family,eff,hyd,shaft,relief,shaftRelief,motor:m.kW,frame:m.frame,speed,dnS:nextDN(Math.sqrt(4*Q/3600/PI/vs)*1000),dnD:nextDN(Math.sqrt(4*Q/3600/PI/vd)*1000),curve,npshr,nu,correction:corr,notes};}

/** Stuffing box: d mm, P barg, sig wall MPa, nS studs, sigS stud MPa. Classical machine-design method. */
function stuffingBox({d=60,P=.5,sig=80,nS=4,sigS=100,rings=5}={}){
 if(!(d>5&&d<=500&&P>=0&&P<=40&&sig>0&&sigS>0&&nS>=2))return{ok:false,errors:[{field:'d',msg:'Check shaft diameter, pressure and stress values.'}]};
 const w=[6,8,10,12,14,16,18,20,22,25].find(x=>x>=Math.sqrt(d))||25,ID=d+2*w,p=Math.max(P/10,.1),t=Math.max(p*ID/(2*sig)+3,6),OD=ID+2*t,area=PI/4*(ID*ID-d*d),F=area*Math.max(2.2*p,1),dc=Math.sqrt(4*F/(PI*nS*sigS)),stud=[8,10,12,16,20,24,30].find(x=>x*.82>=dc)||30;
 return{ok:true,errors:[],packing:w,rings,ID,OD,wall:t,depth:rings*w+w,glandLoad:F/1000,studCore:dc,stud:'M'+stud,nStuds:nS,notes:['Packing width from sqrt(d), common shop rule.','Gland load uses at least 1 MPa seating on the packing (assumption).','For hygienic product use a lip or mechanical seal.']};}

/** Cooling or heating time. V m3, temps C, U W/m2K, A m2, Pw stirring power W */
function thermal({V=20,rho=1030,cp=3900,T0=45,T1=35,Tc=25,U=null,A=null,Pw=0,mu=1000,T=2.7,Z=3.5}={}){
 const u=U||(mu<200?350:mu<2000?200:mu<5000?100:45),a=A||PI*T*Z*.8,C=rho*V*cp,Tss=Tc+Pw/(u*a),r=(T0-Tss)/(T1-Tss),adi=Pw*3600/C;
 const ok=isFinite(r)&&r>=1;return{ok,U:u,A:a,hours:ok?C/(u*a)*Math.log(r)/3600:null,Tlimit:Tss,heatRate:adi,note:ok?'U is a typical value for a jacketed stainless wall, assumption.':`The jacket cannot reach ${T1} C: the batch would settle at about ${fm(Tss)} C.`};}

const path=(o,k)=>k.split('.').reduce((a,b)=>a==null?undefined:a[b],o);
/** sweep(input,'mu'|'ov.D',[..],['Pkw','shaft.d',..]) -> [{value,ok,Pkw,...}] */
function sweep(input,param,values,outputs=['Pkw','Nrpm','mixT']){return values.map(v=>{const i={...input,ov:{...(input.ov||{})}};if(param.startsWith('ov.'))i.ov[param.slice(3)]=v;else i[param]=v;const R=design(i),o={value:v,ok:R.ok};outputs.forEach(k=>o[k]=R.ok?path(R,k):null);return o;});}
/** Geometric scale-up. criterion: 'PV' | 'tip' | 'blend' (same speed) | 'Re' | 'TV' (torque per volume) */
function scaleUp(R,targetT,criterion='PV'){
 if(!R||!R.ok||R.agit===false||!(targetT>=.2&&targetT<=20))return{ok:false,errors:[{field:'targetT',msg:'Target diameter must be 0.2 to 20 m.'}]};
 const k=targetT/R.input.T,g={D:R.D*k,nWet:Math.max(1,R.nWet),h:R.laminarType?clamp(R.Z-R.C,.05*R.D,R.geom.impellers[0].height)*k:0},p={...R.input,T:targetT},fn=model(p,R.key,g),V=R.V*k**3,P0=R.P-R.Pfoam*1000,V0=R.V;let N;
 if(criterion==='tip')N=R.N/k;else if(criterion==='blend')N=R.N;else if(criterion==='Re')N=R.N/k/k;else if(criterion==='TV')N=(()=>{let a=1e-5,b=200;const t=P0/R.N/V0;for(let i=0;i<50;i++){const m=Math.sqrt(a*b);fn(m).P/m/V<t?a=m:b=m;}return Math.sqrt(a*b);})();else N=solveN(fn,P0/V0*V);
 const s=fn(N),b=blendTime(p,R.key,g,s,R.Heq*k);
 return{ok:true,errors:[],criterion,ratio:k,T:targetT,Hs:R.input.Hs*k,D:g.D,V,N,rpm:N*60,P:s.P,Pkw:s.P/1000,PV:s.P/V,tip:PI*g.D*N,Re:s.Re,torque:s.P/(2*PI*N),mixT:b.t,input:{...R.input,preset:undefined,T:targetT,Hs:R.input.Hs*k,mode:'rate',impeller:R.key,ov:{D:g.D,nImp:R.nImp,rpm:N*60,...(R.nImp>1?{spacing:R.spacing*k}:{}),C:R.C*k}}};}

APP.engine={version:'4.0',design,defaults:base,impellers:I,keys:KEYS,jackets:JACKETS,presets,shapes:AS,pump,stuffingBox,thermal,npsh,sweep,scaleUp,viscCorr,windenburg,
 zwietering:(p,key,D)=>njs({...base,...p},key,D),npOf:(key,Re,o={})=>{const q=I[key],D=(o.DT||q.DT),h=(o.hD||1)*D;return npCurve(q,q.cc?kpCC(key,q,1,D,h):q.kp,q.Np*(q.cc?(o.hD||1):1),Re);},_int:{flex,shaftDyn,momentMax,blendTime,model,kpCC,validate}};
if(typeof module!=='undefined'&&module.exports)module.exports=APP.engine;
})(typeof window!=='undefined'?window:globalThis);
