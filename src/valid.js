/* APP.valid.rows(S,X): "Valid for" table of the report. For each main method: the range in which it was checked, the value of this project, and a mark when the project is outside.
   Every limit is one of: a limit in the code of this tool, a published source that is named in the row, a row of the validation. No other range may be added here.
   st: in = inside, out = outside, ask = cannot be decided by the tool */
(function(){
const APP=globalThis.APP=globalThis.APP||{};
const f=(v,d)=>{if(v==null||!isFinite(v))return '-';const a=Math.abs(v);return String(+v.toFixed(d!=null?d:a>=100?0:a>=10?1:2));};
function rows(S,X){
 const o=[],add=(what,range,now,st,src)=>o.push({what,range,now,st:st===true?'in':st===false?'out':st,src}),R=X&&X.R,i=S.input||{};
 const run=(name,x,n)=>{if(!x||!x.pick||!(x.pick.Re>0))return;const p=x.pick;
  add(name+': pressure loss, pipe size','15 to 300 mm inside',f(p.ID,0)+' mm',p.ID>=15&&p.ID<=300,'Worked examples of Embry-Riddle Aeronautical University, internal flows');
  if(n<1&&p.Re>2100)add(name+': pressure loss, liquid that gets thinner when it moves, turbulent','Flow index 0.4 to 0.9','n = '+f(n),n>=.4&&n<=.9,'Compared with the Dodge-Metzner fit in the notes of Wheeler, Brigham Young University, 2019');};
 const pump=P=>{if(!P||!P.ok||!P.pg||!P.pg.ok)return;const c=P.ctx||{},mu=c.mu!=null?c.mu:P.liq&&P.liq.mu!=null?P.liq.mu:i.mu,rho=c.rho||P.liq&&P.liq.rho||i.rho,nu=mu/rho*1000;
  if(P.pg.key==='centrifugal'&&nu>0){const N=P.pg.engine.speed,v=APP.plant.viscDuty(P.Q,P.H,nu,N);add('Pump: correction for thick liquid','Up to 3000 mm²/s and B below 40, centrifugal pumps, liquid of constant thickness',`${f(nu)} mm²/s, B = ${f(v.B)}${i.rheo==='shear'?', gets thinner when it moves':''}`,v.valid&&i.rheo!=='shear','HI 9.6.7 form, limit in the calculation');}};
 if(S.kind==='inst'){add('Choice of the instrument','No calculated range. The choice uses rules and the limits printed by makers','-','ask','Guides of ABB, Emerson, Endress+Hauser and Pepperl+Fuchs');return o;}
 if(S.kind==='pump'){pump(X.pump);const y=X.pump&&X.pump.sys;if(y&&y.ok){run('Suction pipe',y.suction,y.suction.n);run('Discharge pipe',y.discharge,y.discharge.n);}return o;}
 if(S.kind==='pipe'){run('Pipe',X.pipe,X.pipe&&X.pipe.n);return o;}
 if(!R)return o;
 const T=R.input.T,Hs=R.input.Hs;
 if(R.agit!==false&&R.imp){const cc=/^(anchor|ribbon|spiral)$/.test(R.key),b=R.mixInfo||{};
  if(R.imp.noData)add('Mixer power','No published data for this impeller shape',R.imp.name,false,'No publication was found');
  else add('Mixer power, flow state','Reynolds number below 10 or above 10 000. Between them the power can be 30 % off','Re = '+f(R.Re),R.Re<=10||R.Re>=1e4,'Thin: Grenville, IChemE slides. Thick: AIChE CEP, May 2018. The 30 % is a working value of this tool');
  if(R.key==='sawtooth')add('Blend time','No range: rough estimate for a disperser','-',false,'Limit in the calculation');
  else if(cc)add('Blend time, thickness of the liquid','Reynolds number below 100','Re = '+f(R.Re)+', '+f(R.muApp)+' cP at the impeller',R.Re<100,'Limit in the calculation');
  else{add('Blend time, impeller size','Impeller / tank diameter 0.30 to 0.58',f(R.DT),R.DT>=.3&&R.DT<=.58,'Limit in the calculation');add('Blend time, thickness of the liquid','Np^(1/3) x Re of 200 or more',f(b.x)+' at '+f(R.muApp)+' cP',b.x>=200,'Limit in the calculation');
   add('Blend time, tank size of the measurements','Tanks of 0.1 to 0.3 m diameter. Larger tanks are scaled up with the formula',f(T)+' m',T<=.3&&T>=.1,'Measurements of Miller et al. 2025 and Fort et al.');}
  if(R.Njs)add('Speed to lift solids','Turbulent flow, Reynolds number above 10 000','Re = '+f(R.Re),R.Re>=1e4,'Zwietering formula with values of Ayranci, University of Alberta. The limit 10 000 is a working value of this tool');
  const H=X.heat||{},N=APP.plant&&APP.plant._int.nusselt;for(const[k,n]of[['heat','Heating'],['cool','Cooling']]){const h=H[k];if(!h||!h.ok||!(h.Re>0))continue;const z=N(R.key,h.Re,100,1);if(z)add(n+' through the wall','Reynolds number '+f(z.lo)+' to '+f(z.hi)+' for this impeller','Re = '+f(h.Re),z.valid,z.src);}}
 if(X.plastic)add('Tank strength','Not calculated here for plastic','-',false,'The maker calculates it');
 else{const V=X.V||{},no=!X.V,m=APP.std.materials[X.mat]||{},q=V.input||X.ctx||{},u=V.support||{},s=V.shell||{};
  add('Tank strength, size','Diameter 0.4 to 12 m, shell height 0.3 to 20 m',f(T)+' x '+f(Hs)+' m',T>=.4&&T<=12&&Hs>=.3&&Hs<=20,'Limit in the calculation');
  if(m.tMax!=null&&q.tMax!=null&&!X.matNone)add('Tank strength, temperature',f(m.tMin)+' to '+f(m.tMax)+' °C for '+X.mat,(q.tMin!=null?f(q.tMin)+' to ':'')+f(q.tMax)+' °C',q.tMax<=m.tMax&&!(q.tMin<m.tMin),'Stress table in the tool');
  add('Tank strength, gas pressure','0 to 10 bar gauge',f(q.pDesign||0)+' bar',(q.pDesign||0)<=10,'Limit in the calculation');
  add('Allowed vacuum of the shell','Compared for 1 to 3 m diameter and 3 to 12 mm plate',f(T)+' m, '+(no?'not calculated':f(s.t)+' mm'),T>=1&&T<=3&&s.t>=3&&s.t<=12,'ASME VIII-1 UG-28 and II-D charts, steel 304L');
  if((V.junction||no)&&(q.bottom||R.input.bottom)==='cone')add('Joint of cone and shell','Compared for 2.6 to 4 m diameter, cone angle 90 to 150 degrees, 3 to 8 mm plate',`${f(T)} m, ${f(q.coneAngle||R.input.coneAngle)} degrees, ${no?'not calculated':f(s.t)+' mm'}`,T>=2.6&&T<=4&&q.coneAngle>=90&&q.coneAngle<=150&&s.t>=3&&s.t<=8,'Own second calculation with shell finite elements');
  if(no&&R.geom&&R.geom.legs)add('Shell above the legs','Pad not wider than 0.3 x tank radius','Not calculated',false,'Doerich, PhD thesis, University of Edinburgh, 2007');
  if(u.shell)add('Shell above the legs','Pad not wider than 0.3 x tank radius','Pad / radius = '+f(u.shell.padR),!u.shell.wide,'Doerich, PhD thesis, University of Edinburgh, 2007');}
 if(R.DNvent)add('Vent, weather','Place below 42 degrees latitude, liquid at 25 °C or more','Check the place','ask','DIERS report on API 2000');
 if(i.hyg&&R.cip)add('Spray cleaning flow','Published table up to 3 m diameter',f(T)+' m',T<=3,'ASME BPE-2009, Table SD-6');
 pump(X.pump);const y=X.pump&&X.pump.ok&&X.pump.sys;if(y&&y.ok){run('Suction pipe',y.suction,y.suction.n);run('Discharge pipe',y.discharge,y.discharge.n);}
 return o;}
APP.valid={rows,ST:{in:'Inside',out:'OUTSIDE',ask:'Confirm'}};
})();
