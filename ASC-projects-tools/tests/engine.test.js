// node tests/engine.test.js
const A=require('assert'),E=require('../src/engine.js'),{flex,shaftDyn,momentMax}=E._int;require('./fixtures.js')(E);
let n=0;const t=(name,f)=>{f();n++;console.log('ok  '+name);};
const near=(a,b,tol=.01,m='')=>A(Math.abs(a-b)<=tol*Math.abs(b)+1e-12,`${m} got ${a}, expected ${b}`);
const newt={T:2.7,Hs:4.6,fill:85,rho:1100,mu:50,rheo:'newton',foaming:false};

t('volumes by hand (120 deg cone)',()=>{const R=E.design(newt);
 near(R.geom.headDepth,1.35/Math.tan(Math.PI/3),1e-6);near(R.V,5.72555*3.91+5.72555*.779423/3,1e-4);});
t('cone depth by hand, 150 deg',()=>near(E.design(E.presets.demoB.input).geom.headDepth,1.25/Math.tan(75*Math.PI/180),.005));
t('turbulent power by hand: PBT 1.27 rho N3 D5',()=>{const R=E.design({T:2,Hs:2.4,fill:80,mu:1,rho:1000,rheo:'newton',foaming:false,impeller:'pbt',ov:{D:.8,nImp:1,rpm:60}});
 near(R.P,(1.27+43.2/640000)*1000*.32768,1e-4);near(R.torque,R.P/(2*Math.PI),1e-6);near(R.tip,2.51327,1e-4);});
t('blend time by hand (turbulent, Grenville form)',()=>{const R=E.design({T:2,Hs:2,fill:100,bottom:'flat',mu:1,rho:1000,rheo:'newton',foaming:false,impeller:'pbt',ov:{D:.8,nImp:1,rpm:60}});
 near(R.mixT,5.2*4/(Math.cbrt(1.27)*.64),.001);A(R.mixInfo.valid);});
t('old v3.7 blend time of 3.1 s is gone',()=>{const R=E.design({...newt,impeller:'hydrofoil',ov:{D:1.08,nImp:3,rpm:97.3}});A(R.mixT>30&&R.mixT<50,R.mixT);});
t('blend time is continuous between regimes',()=>{let p=null;for(let m=1;m<4000;m*=1.01){const R=E.design({...newt,mu:m,impeller:'hydrofoil',ov:{D:1.08,nImp:3,rpm:97.3}});if(p)A(R.mixT/p<1.03&&R.mixT>=p*.9999,m);p=R.mixT;}});
t('Np(Re) has no jumps for any impeller',()=>{for(const k of E.keys){let p=null;for(let r=.1;r<1e7;r*=1.02){const v=E.npOf(k,r);A(v>0);if(p)A(Math.abs(v/p-1)<.025,k+' '+r);p=v;}}});
t('laminar and turbulent limits',()=>{near(E.npOf('pbt',.01)*.01,43.2,.001);near(E.npOf('rushton',1e8),5,.001);near(E.npOf('hydrofoil',1e8),.3,.001);});
t('ribbon constant agrees with Bortnikov K=300 at D/d=1.07',()=>{const k=E.npOf('ribbon',.001,{DT:1/1.07})*.001;near(k,300,.10);});
t('shear thinning lowers viscosity and power',()=>{const b={...newt,mu:20000,impeller:'ribbon',ov:{rpm:20}},a=E.design(b),c=E.design({...b,rheo:'shear',nIdx:.5});near(c.muApp,20000*Math.pow(19/3/10,-.5),.001);
 const d=E.design({...b,ov:{rpm:60},rheo:'shear',nIdx:.5});A(d.muApp<c.muApp);A(d.Pkw<E.design({...b,ov:{rpm:60}}).Pkw);});
t('tip clamp recomputes power with the same curve',()=>{const R=E.design({...newt,impeller:'hydrofoil',duty:'vig'});A(R.tip<=R.tipMax*1.02);near(R.P,R.Np*1100*R.N**3*R.D**5*R.nImp,1e-6);});
t('side load: US 19000 formula converted',()=>{// 15 hp, 97.3 rpm, D 42.52 in, L 168 in: M = 19000 P L /(N D) in-lbf
 const M_us=19000*15*168/(97.3*42.52)*.112985,Tq=63025*15/97.3*.112985,F=.3015*Tq/1.08;near(F*168*.0254,M_us,.002);
 const R=E.design({...newt,ov:{D:1.08,nImp:1,rpm:97.3},impeller:'hydrofoil'});near(R.shaft.FhEach,.3015*R.TqDesign/1.08,.002);});
t('stresses by hand',()=>{const R=E.design(newt),s=R.shaft,d=s.d/1000,c=Math.hypot(s.M,R.TqDesign);near(s.tau,16*c/(Math.PI*d**3)/1e6,1e-6);near(s.sigma,16*(s.M+c)/(Math.PI*d**3)/1e6+s.Fa/(Math.PI*d*d/4)/1e6,1e-6);});
t('beam functions against textbook',()=>{near(flex(2,2,2,false),8/3,1e-9);near(flex(1,1,2,true),8/48,1e-9);near(flex(.5,1.5,2,true),flex(1.5,.5,2,true),1e-9);near(momentMax(2,true,[{x:1,F:100}]),50,1e-9);near(momentMax(2,false,[{x:2,F:100},{x:1,F:50}]),250,1e-9);});
t('critical speed: bare shafts against exact solution',()=>{const m={E:193e9,rho:7930},d=.1,I=Math.PI*d**4/64,A_=Math.PI*d*d/4,w=(b,L)=>b*b*Math.sqrt(193e9*I/(7930*A_*L**4))*30/Math.PI;
 near(shaftDyn(100,4,false,[],m,0),w(1.8751,4),.03);near(shaftDyn(100,4,true,[],m,0),w(Math.PI,4),.02);
 const k=3*193e9*I/64;near(shaftDyn(100,4,false,[{x:4,m:5000}],m,0),Math.sqrt(k/(5000+.2357*7930*A_*4))*30/Math.PI,.01);});
t('shell collapse against hand value',()=>{const r=.0047/2.7,p=2.42*193e9/Math.pow(.91,.75)*Math.pow(r,2.5)/((4.6+.779423)/2.7-.447*Math.sqrt(r));near(E.design(newt).vessel.vacuum.pCrit*1000,p,.001);
 A(E.windenburg(193e9,.003,2.7,4.6)<E.windenburg(193e9,.005,2.7,4.6));});
t('cone joint: shallower cone needs more ring',()=>{const a=E.design({...newt,coneAngle:90}).vessel.junction,b=E.design({...newt,coneAngle:150}).vessel.junction;A(b.Areq>a.Areq);const c=E.design({...newt,coneAngle:150,bottom:'flat'});A(c.vessel.junction===null);});
t('CIP and thermal inbreathing',()=>{const R=E.design(newt);near(R.cip.Q,2.5*3.78541/.3048*Math.PI*2.7,.001);near(R.vent.Qthermal,6.5*Math.pow(R.Vtot,.7),1e-9);});
t('heat-up rate',()=>{const R=E.design(newt);near(R.energy.heatRate,R.P*3600/(1100*R.V*3900),1e-9);});
t('selection always equals the top candidate',()=>{for(const goal of ['blend','susp_l','susp_h','hx','disp','visc'])for(const mu of [1,300,3000,30000,3e5]){const R=E.design({goal,mu});A.equal(R.key,R.candidates[0].key);const c=R.candidates[0];near(c.Pkw,R.Pkw,1e-9);near(c.mixT,R.mixT,1e-9);near(c.torque,R.torque,1e-9);
  const s=R.candidates.filter(x=>x.feasible&&!x.noData).map(x=>x.score);for(let i=1;i<s.length;i++)A(s[i]<=s[i-1]);A.equal(R.candidates.length,8);}});
t('sensible picks',()=>{A.equal(E.design(newt).key,'hydrofoil');A(['ribbon','spiral'].includes(E.design({mu:2e5,goal:'visc'}).key));A.equal(E.design({T:1.2,Hs:1.5,goal:'disp',mu:3000}).key,'sawtooth');});
t('gearbox: speed = motor speed / ratio, motor covers load',()=>{for(const mu of [1,1500,50000]){const R=E.design({mu});near(R.Nrpm,R.Nmot/R.ratio,1e-6);A(R.Pmot>=R.Pkw);}});
t('example shapes keep every given dimension',()=>{const a=E.design(E.presets.demoA.input).geom,m=a.impellers.filter(i=>i.role==='main'),f=a.impellers.find(i=>i.role==='foam');
 A.deepEqual(m.map(i=>+i.z.toFixed(2)),[.05,1.25,2.45]);near(m[1].z-m[0].z-m[0].height,1.02,.005);A.equal(m[0].D,1.3);A.equal(f.D,.9);A.equal(f.W,.16);A.equal(a.shaft.d,.11);A.equal(a.spray.length,4);A.equal(a.baffles.z1,3.3);A(a.bottomBearing);
 near(m[0].z-m[0].height/2-a.bearingZ,.3,.03);const b=E.design(E.presets.demoB.input);A.equal(b.key,'spiral');near((b.input.T-b.D)/2,.08,1e-6);A(b.warnings.some(w=>/Existing speed is unknown/.test(w.msg)));});
t('rate mode keeps the entered speed',()=>near(E.design({...E.presets.demoA.input,ov:{...E.presets.demoA.input.ov,rpm:40}}).Nrpm,40,1e-9));
t('warnings: HCl, foam breaker flooded, vent',()=>{A(E.design({chem:'HCl'}).warnings.some(w=>w.level==='crit'&&/ydrochloric/.test(w.msg)));A(E.design({...E.presets.demoA.input,fill:92}).warnings.some(w=>/covers the foam breaker/.test(w.msg)));A(E.design({}).warnings.some(w=>w.area==='vacuum'));});
t('Zwietering by hand',()=>{const j=E.zwietering({T:1.5,mu:1,rho:1000,solidsPct:100/11,dp:200,rhoS:2500},'pbt',.5);near(j.X,10,.001);near(j.N,5.58*Math.pow(1e-6,.1)*Math.pow(9.81*1.5,.45)*Math.pow(10,.13)*Math.pow(2e-4,.2)/Math.pow(.5,.85),.005);}); // S interpolated at D/T 0.3333 between 0.333 and 0.5
t('invalid input gives errors, never throws',()=>{for(const i of [{T:-1},{T:NaN},{T:'x'},{mu:0},{fill:200},{bottom:'round'},{coneAngle:10},{rheo:'shear',nIdx:3},{impeller:'zzz'},{impeller:'constructor'},{ov:{D:5}},{ov:{nImp:0}},{ov:{rpm:-5}},{solidsPct:5},{hz:55},{pDesign:-1}]){const R=E.design(i);A(!R.ok&&R.errors.length&&R.errors[0].field&&R.errors[0].msg,JSON.stringify(i));}A(E.design().ok);});
let seed=7;const rnd=()=>(seed=(seed*16807)%2147483647)/2147483647,pick=a=>a[Math.floor(rnd()*a.length)],lg=(a,b)=>a*Math.pow(b/a,rnd());
t('500 random inputs: finite, positive, complete',()=>{const walk=(o,p)=>{if(typeof o==='number')A(isFinite(o),p+' = '+o);else if(o&&typeof o==='object')for(const k in o)walk(o[k],p+'.'+k);};
 for(let i=0;i<500;i++){const inp={T:lg(.2,20),Hs:lg(.2,30),fill:10+90*rnd(),bottom:pick(['dished','flat','cone']),coneAngle:30+140*rnd(),mat:pick(['304L','316L','CS']),press:pick(['atm','closed','pressure']),pDesign:rnd()*3,rho:300+2700*rnd(),mu:lg(.1,1e7),rheo:pick(['newton','shear']),nIdx:.2+.8*rnd(),
  goal:pick(['blend','susp_l','susp_h','hx','disp','visc']),duty:pick(['mild','med','vig']),hyg:rnd()>.5,foaming:rnd()>.5,tfill:lg(1,5000),tdrain:lg(1,5000),hz:pick([50,60]),bearing:pick(['auto','none','tripod']),impeller:pick(['auto','auto',...E.keys])};
  if(rnd()>.7)Object.assign(inp,{solidsPct:5+30*rnd(),dp:lg(10,2000),rhoS:1200+2000*rnd()});
  const R=E.design(inp),j=JSON.stringify(inp);A(R.ok,j+JSON.stringify(R.errors));const {input,...rest}=R;try{walk(rest,'R');}catch(e){throw Error(e.message+' '+j);}
  for(const k of ['V','Vtot','Z','D','nImp','N','Nrpm','P','Pkw','PV','Re','tip','Np','mixT','torque','TqDesign','Pmot','ratio','DNin','DNout','DNvent'])A(R[k]>0,k+' '+j);
  for(const k of ['d','dReq','L','M','Fh','Nc','tau','sigma','deflection'])A(R.shaft[k]>0,'shaft.'+k+' '+j);A(R.vessel.vacuum.pCrit>0&&R.vessel.mass.total>0);A(R.steps.length>35&&R.boq.length>10);
  A(R.geom.impellers.every(m=>m.D<inp.T),j);const bad=[...R.steps.map(s=>[s.sub,s.label,s.value,s.formula,s.ref].join(' ')),...R.warnings.map(w=>w.msg),...R.boq.map(b=>b.desc+b.mass)].filter(s=>/NaN|undefined|Infinity|null/.test(s));A(!bad.length,bad[0]+j);}});
t('continuity of design in viscosity (entered speed)',()=>{for(const k of E.keys){let p=0;for(let m=.1;m<1e7;m*=1.05){const R=E.design({mu:m,impeller:k,ov:{rpm:20,D:k==='anchor'||k==='ribbon'||k==='spiral'?2.5:1.1}});if(p)A(Math.abs(R.Pkw/p-1)<.09,k+' '+m);p=R.Pkw;}}});
t('sweep and scale-up',()=>{const s=E.sweep({},'mu',[100,1000,10000],['Pkw','shaft.d']);A(s.length===3&&s.every(x=>x.ok&&x.Pkw>0&&x['shaft.d']>0));const R=E.design(newt);
 const same=E.scaleUp(R,R.input.T,'tip');near(same.Pkw,R.Pkw,1e-6);near(same.mixT,R.mixT,1e-6);for(const c of ['PV','tip','blend','Re','TV']){const x=E.scaleUp(R,3.5,c);A(x.ok&&x.Pkw>0);if(c==='PV')near(x.PV,R.P/R.V,.001);if(c==='tip')near(x.tip,R.tip,1e-6);A(E.design(x.input).ok);}});
t('pump: water, viscous, shear, bad input; correction example',()=>{const c=E.viscCorr(100,91.4,120,3550);near(c.B,5.5,.01);near(c.CQ,.938,.005);near(c.Ce,.738,.005);
 const a=E.pump({Q:25,H:20,mu:1,rho:1000}),b=E.pump({Q:25,H:20,mu:300,rho:1030}),l=E.pump({Q:25,H:20,mu:8000,rho:1030}),s=E.pump({Q:25,H:20,mu:50,rho:1030,shear:true});
 A.equal(a.family,'centrifugal');near(a.hyd,1.3625,.001);A(b.eff<a.eff);A.equal(l.family,'lobe');A.equal(s.family,'lobe');A.equal(E.pump({Q:5,H:20,mu:3e5,rho:1050}).family,'progressive');A(!E.pump({Q:0,H:5}).ok);
 for(const x of [a,b,l]){A(x.curve.every(q=>[q.Q,q.H,q.eff,q.P].every(isFinite)));A(x.motor>=x.shaft);}near(a.curve[10].Q,25,.001);near(a.curve[10].H,20,.001);});
t('stuffing box, NPSH, thermal',()=>{const b=E.stuffingBox({d:100,P:1});A.equal(b.packing,10);A.equal(b.ID,120);near(E.npsh({z:2,hf:.5,rho:997,temp:25}).npsha,(101.3-3.17)/9.78+1.5,.01);
 const h=E.thermal({T0:45,T1:35,Tc:20,U:200,A:20,V:20,Pw:0});near(h.hours,1030*20*3900/4000*Math.log(25/15)/3600,.001);A(!E.thermal({T1:25,Tc:25}).ok);});
t('design() under 15 ms',()=>{for(let i=0;i<30;i++)E.design({mu:100+i});const a=process.hrtime.bigint();for(let i=0;i<100;i++)E.design({mu:100+i*20});const ms=Number(process.hrtime.bigint()-a)/1e8;console.log('    '+ms.toFixed(2)+' ms');A(ms<15);});
/* ---- v5: vessel kinds ---- */
const C5=require('./cases.js')&&0||globalThis.CASES;
t('storage tank: no agitator, everything else complete',()=>{for(const i of [E.presets.demoC.input,C5.slab,C5.stoleg,C5.stoflat,C5.stodish,C5.stoopen,{kind:'storage'},{impeller:'none'}]){const R=E.design(i);A(R.ok&&R.agit===false);for(const k of ['shaft','imp','mount','Pkw','Nrpm','torque','mixT','Pmot','key','energy','turnover'])A.equal(R[k],null,k);
 A.equal(R.geom.shaft,null);A.equal(R.geom.drive,null);A.equal(R.geom.baffles,null);A.equal(R.geom.impellers.length,0);A(R.V>0&&R.vessel.mass.total>0&&R.vessel.mass.agitator===0&&R.levels.pumpTrip<R.levels.LAHH&&R.geom.nozzles.length>=6);
 const tx=JSON.stringify([R.warnings.filter(w=>w.area!=='drawing'),R.boq,R.instruments,R.steps]);A(!/agitator|impeller|shaft|blade|motor |stirr|baffle/i.test(tx),(tx.match(/.{40}(agitator|impeller|shaft|blade|motor |stirr|baffle).{30}/i)||[])[0]);A(!/NaN|undefined|Infinity/.test(tx));}});
t('storage tank keeps every given dimension',()=>{const R=E.design(E.presets.demoC.input),g=R.geom;near(g.roofHeight,1.5*Math.tan(15*Math.PI/180),1e-4);near(g.headDepth,1.5/Math.tan(Math.PI/3),.001);A.deepEqual(g.courses,[1.4,1.4,1.4]);A.equal(g.legs.n,4);A.equal(g.nozzles.find(n=>n.tag==='N1').r,0);A.deepEqual(g.nozzles.filter(n=>/Vent|Overflow/.test(n.service)).map(n=>n.angleDeg),[300,60]);A(!g.ladder);near(R.V,Math.PI*1.5**2*(4.2*.88+1.5/Math.tan(Math.PI/3)/3),.001);});
t('cone roof mass and capacity by hand',()=>{const R=E.design(E.presets.demoC.input),v=R.vessel;near(v.mass.top,Math.PI*1.5**2/Math.cos(Math.PI/12)*.005*7930*1.05,1e-6);near(v.roof.load,2200*(4.7*4.8*Math.sin(Math.PI/12)/3)**2,1e-6);});
t('reactor: jacket, insulation, dished ends, raised drive',()=>{const R=E.design(C5.reac),g=R.geom,j=g.jacket;A(R.agit&&R.kind==='reactor'&&g.roof==='dished'&&g.bottom==='dished');near(j.area,Math.PI*2.2*(j.z1-j.z0),1e-9);near(g.outer,.08+.012,1e-9);A.deepEqual(g.nozzles.filter(n=>n.jacket).map(n=>n.tag),['J1','J2']);A(!g.manways.some(m=>m.at==='shell'));near(g.shaft.zSupport,2.9+.194*2.2+.15,1e-6);A(g.nozzles.filter(n=>n.at==='shell'&&!n.jacket).every(n=>n.z<j.z0));A(R.warnings.some(w=>/external pressure is NOT included/.test(w.msg)));
 const h=E.design(C5.reachp).geom;A(h.skirt&&h.skirt.openings.length===2&&!h.legs&&h.ladderDeg!==null&&h.platformArc);near(h.jacket.depth,.04445,2e-3);});
t('courses, support and field checks',()=>{A.deepEqual(E.design({kind:'storage',Hs:4.8}).geom.courses,[1.5,1.5,.9,.9]);for(const h of [.5,1.5,1.6,3,3.3,4.6,7.77]){const c=E.design({kind:'storage',T:2,Hs:h}).geom.courses;near(c.reduce((a,b)=>a+b),h,1e-3);A(c.every(x=>x<=1.5+1e-9));}
 for(const i of [{kind:'x'},{roof:'dome'},{support:'x'},{roof:'cone',roofSlope:80},{insulation:80},{courses:[1,1]},{jacket:{type:'x'}},{jacket:{type:'dimple',z0:3,z1:1}}])A(!E.design(i).ok,JSON.stringify(i));A(E.design({kind:'storage',bottom:'cone',support:'slab'}).warnings.some(w=>/Only a flat bottom/.test(w.msg)));});
t('300 random vessels of all kinds: finite and complete',()=>{const walk=(o,p)=>{if(typeof o==='number')A(isFinite(o),p);else if(o&&typeof o==='object')for(const k in o)walk(o[k],p+'.'+k);};for(let i=0;i<300;i++){const inp={kind:pick(['storage','mixer','reactor']),T:lg(.5,8),Hs:lg(.6,12),fill:20+80*rnd(),bottom:pick(['dished','flat','cone']),coneAngle:60+100*rnd(),roof:pick([null,'flat','cone','dished','open']),roofSlope:5+40*rnd(),support:pick([null,'slab','legs','lugs','skirt']),jacket:pick([null,false,'dimple','halfpipe','conventional']),insulation:pick([null,0,.05,.1]),ladder:pick([null,true,false]),mu:lg(1,1e5),press:pick(['atm','closed']),mat:pick(['304L','CS'])};const R=E.design(inp),j=JSON.stringify(inp);A(R.ok,j+JSON.stringify(R.errors));const {input,...rest}=R;try{walk(rest,'R');}catch(e){throw Error(e.message+' '+j);}const b=JSON.stringify([R.steps,R.warnings,R.boq,R.instruments]).match(/.{30}(NaN|undefined|Infinity|null).{20}/);A(!b,b&&b[0]+j);}});
console.log(n+' tests passed');
/* ---- independent review regressions ---- */
{const as=require('assert'),D=i=>E.design(i),crit=(r,x)=>r.warnings.some(w=>w.level==='crit'&&x.test(w.msg));let r;
r=D({T:2.7,bottom:'flat',press:'pressure',pDesign:3});as(crit(r,/cannot hold 3 barg/)&&r.vessel.checks.some(c=>!c.ok));
r=D({T:2.7,bottom:'flat',floorSupport:'legs'});as(crit(r,/standing on legs/));
r=D({T:2.7,bottom:'flat'});as(r.geom.legs===null&&r.geom.nozzles.find(n=>n.tag==='N2').at==='shell');
for(const k in E.presets){r=D(E.presets[k].input);const v=r.vessel.vacuum;as(Math.abs(v.allowMbar-Math.min(v.shellMbar,v.roofMbar,v.bottomMbar))<1e-6);as(v.hotRinseOk===(v.hotRinseDpMbar<=v.hotRinseLimitMbar*1.001));const l=r.levels;as(l.pumpTrip<l.agitatorTrip&&l.LAH<l.LAHH&&l.LAHH<l.overflow);}
const q={T:2.4,Hs:3.2,bottom:'dished',mode:'rate',impeller:'pbt',mu:50,rheo:'newton',ov:{D:.9,nImp:2,rpm:260,dShaft:60}};
r=D(q);as(r.shaft.support!=='steady'&&!r.shaft.ok&&crit(r,/critical/i));as(D({...q,bearing:'tripod'}).shaft.support==='steady');
// hand check: 2.4 m clamped 3.64 mm plate (4 mm less tolerance), S=115 -> q = 115e6/.75*(3.64/1200)^2
r=D(E.presets.demoA.input);as(Math.abs(r.vessel.roof.plateOnly-115e6/.75*(3.64/1200)**2)<1);as(r.vessel.junction.sigma>115);
console.log('ok  independent review regressions');}
