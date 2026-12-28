/* APP.charts - SVG charts with crosshair, legend toggles, keyboard reading and a table view. */
(function(){
'use strict';
const APP=window.APP=window.APP||{};let uid=0;
const NS='http://www.w3.org/2000/svg';
const t=s=>APP.t?APP.t(s):s;
const S=(n,a,txt)=>{const e=document.createElementNS(NS,n);for(const k in a)if(a[k]!=null)e.setAttribute(k,a[k]);if(txt!=null)e.textContent=txt;return e;};
const H=(n,c,txt)=>{const e=document.createElement(n);if(c)e.className=c;if(txt!=null)e.textContent=txt;return e;};
function num(v){if(v==null||!isFinite(v))return '-';const a=Math.abs(v);if(a>=1e5)return (v/1e3).toLocaleString('en-US',{maximumFractionDigits:0})+'k';
  return v.toLocaleString('en-US',{maximumFractionDigits:a>=100?0:a>=10?1:a>=1?2:a>=.01?3:5});}
function tick(v){const a=Math.abs(v);if(a>=1e6)return +(v/1e6).toPrecision(3)+'M';if(a>=1e4)return +(v/1e3).toPrecision(3)+'k';return (+v.toPrecision(6)).toLocaleString('en-US',{maximumFractionDigits:6});}
function nice(lo,hi,n){if(!(hi>lo))hi=lo+1;const raw=(hi-lo)/n,p=10**Math.floor(Math.log10(raw)),m=raw/p,st=(m<1.5?1:m<3.2?2:m<7?5:10)*p,o=[];
  for(let v=Math.ceil(lo/st-1e-9)*st;v<=hi+st*1e-6;v+=st)o.push(+v.toPrecision(10));return{st,o};}
function decades(lo,hi,few){const o=[];for(let e=Math.ceil(Math.log10(lo)-1e-9);e<=Math.log10(hi)+1e-9;e++)o.push(10**e);
  if(o.length<2&&!few){const b=Math.floor(Math.log10(lo));for(let e=b;e<=b+2;e++)for(const m of[2,5])if(m*10**e>=lo&&m*10**e<=hi)o.push(m*10**e);o.sort((a,b)=>a-b);}
  const sk=Math.ceil(o.length/7);return o.filter((_,i)=>i%sk===0);}
const clean=p=>p.filter(q=>q&&isFinite(q[0])&&isFinite(q[1]));

/* One or more panels sharing the same x axis (never two y scales in one panel).
 spec={title,note,x:{label,unit,log,min,max},panels:[{label,unit,log,min,max,height,series:[{name,color,dash,pts}],marks,hlines}],vlines,bands} */
function plot(el,spec,opt={}){
  if(!el)return;const id='ch'+(++uid),hidden=el._hid||(el._hid=new Set());el._spec=spec;
  const W=opt.width||Math.max(270,Math.floor(el.clientWidth||560)),stat=!!opt.static;
  el.textContent='';el.classList.add('chart');el.dir='ltr';
  const panels=spec.panels.map(p=>({...p,series:p.series.map(s=>({...s,pts:clean(s.pts)}))}));
  const all=panels.flatMap(p=>p.series),names=[...new Set(all.map(s=>s.name))];
  if(!all.some(s=>s.pts.length)){el.append(H('p','muted',t('No data for this chart yet.')));return;}
  if(spec.title){const c=H('div','ch-title',spec.title);el.append(c);}
  if(names.length>1){const lg=H('div','ch-legend');names.forEach(n=>{const s=all.find(q=>q.name===n),b=H(stat?'span':'button','ch-key');if(!stat){b.type='button';b.setAttribute('aria-pressed',!hidden.has(n));}
     const k=S('svg',{width:22,height:10,'aria-hidden':'true'});k.append(S('line',{x1:1,x2:21,y1:5,y2:5,stroke:s.color,'stroke-width':2.5,'stroke-dasharray':s.dash||null}));b.append(k,H('span','',n));
     if(!stat)b.onclick=()=>{hidden.has(n)?hidden.delete(n):hidden.size<names.length-1&&hidden.add(n);plot(el,el._spec,opt);};lg.append(b);});el.append(lg);}
  const mL=52,mR=14,xs=spec.x,pw=W-mL-mR;
  const xv=all.flatMap(s=>s.pts.map(p=>p[0]));let x0=xs.min??Math.min(...xv),x1=xs.max??Math.max(...xv);if(xs.log)x0=Math.max(x0,1e-9);if(!(x1>x0))x1=x0*1.1+1;
  const X=v=>mL+(xs.log?Math.log(v/x0)/Math.log(x1/x0):(v-x0)/(x1-x0))*pw;
  const xT=xs.log?decades(x0,x1):nice(x0,x1,W<420?4:7).o;
  let y=8;const geo=panels.map(p=>{const h=p.height||(panels.length>1?128:W<420?200:232);const g={y0:y+22,h};y+=22+h+(panels.length>1?12:0);return g;});
  const Ht=y+36,wrap=H('div','ch-wrap'),svg=S('svg',{viewBox:`0 0 ${W} ${Ht}`,width:W,height:Ht,role:'img',tabindex:stat?null:0,'aria-label':(spec.title||'')+'. '+t('Use the left and right arrow keys to read values.')});
  panels.forEach((p,pi)=>{const g=geo[pi],vis=p.series.filter(s=>!hidden.has(s.name)),yv=vis.flatMap(s=>s.pts.map(q=>q[1])).concat((p.marks||[]).map(m=>m.y),(p.hlines||[]).map(m=>m.y)).filter(isFinite);
    let lo=p.min??(p.log?Math.min(...yv.filter(v=>v>0)):Math.min(0,...yv)),hi=p.max??Math.max(...yv);let tk;
    if(p.log){lo=10**Math.floor(Math.log10(lo)+1e-9);hi=10**Math.ceil(Math.log10(hi)-1e-9);if(hi<=lo)hi=lo*10;tk=decades(lo,hi);}else{const n=nice(lo,hi*(p.max!=null?1:1.06)||1,p.height&&p.height<110?3:panels.length>1?4:5);tk=n.o;hi=Math.max(hi,p.max??(tk[tk.length-1]<hi?tk[tk.length-1]+n.st:tk[tk.length-1]));if(tk[tk.length-1]<hi-1e-9&&p.max==null)tk.push(hi);}
    const Y=v=>g.y0+g.h-(p.log?Math.log(Math.max(v,lo)/lo)/Math.log(hi/lo):(v-lo)/(hi-lo))*g.h;g.Y=Y;g.p=p;g.vis=vis;
    const cp=id+'c'+pi,def=S('defs',{}),c=S('clipPath',{id:cp});c.append(S('rect',{x:mL,y:g.y0-3,width:pw+1,height:g.h+6}));def.append(c);svg.append(def);
    (spec.bands||[]).forEach(b=>{const a=X(Math.max(b.x0,x0)),z=X(Math.min(b.x1,x1));if(z>a){svg.append(S('rect',{x:a,y:g.y0,width:z-a,height:g.h,class:'ch-band'}));if(pi===0&&b.label&&z-a>b.label.length*5.6)svg.append(S('text',{x:(a+z)/2,y:g.y0+g.h-6,class:'ch-t','text-anchor':'middle'},b.label));}});
    tk.forEach(v=>{const yy=Y(v);if(yy<g.y0-1)return;svg.append(S('line',{x1:mL,x2:W-mR,y1:yy,y2:yy,class:v===lo?'ch-axis':'ch-grid'}),S('text',{x:mL-7,y:yy+3.5,class:'ch-t','text-anchor':'end'},tick(v)));});
    svg.append(S('text',{x:2,y:g.y0-12,class:'ch-l'},p.label+(p.unit?' ('+p.unit+')':'')));
    (p.hlines||[]).forEach(m=>{if(m.y>hi)return;const yy=Y(m.y);svg.append(S('line',{x1:mL,x2:W-mR,y1:yy,y2:yy,class:'ch-ref'}),S('text',{x:mL+4,y:yy-5,class:'ch-t ch-halo'},m.label));});
    (spec.vlines||[]).forEach((m,i)=>{if(m.x<x0||m.x>x1)return;const xx=X(m.x);svg.append(S('line',{x1:xx,x2:xx,y1:g.y0,y2:g.y0+g.h,class:'ch-ref'}));if(pi===0)svg.append(S('text',{x:xx+(xx>W*.6?-5:5),y:g.y0+11+i*13,class:'ch-t ch-halo','text-anchor':xx>W*.6?'end':'start'},m.label));});
    vis.forEach(s=>{svg.append(S('path',{d:s.pts.map((q,i)=>(i?'L':'M')+X(q[0]).toFixed(1)+','+Y(q[1]).toFixed(1)).join(''),fill:'none',stroke:s.color,'stroke-width':2,'stroke-linejoin':'round','stroke-linecap':'round','stroke-dasharray':s.dash||null,'clip-path':`url(#${cp})`}));});
    (p.marks||[]).forEach(m=>{if(m.x<x0||m.x>x1||!isFinite(m.y))return;const xx=X(m.x),yy=Y(m.y),e=xx>W*.55;svg.append(S('circle',{cx:xx,cy:yy,r:5.5,fill:m.color||'var(--ink)',class:'ch-dot'}));if(m.label)svg.append(S('text',{x:xx+(e?-10:10),y:yy+(yy<g.y0+22||m.below?20:-9),class:'ch-m ch-halo','text-anchor':e?'end':'start'},m.label));});});
  const last=geo[geo.length-1],yb=last.y0+last.h;xT.forEach((v,i)=>{const xx=X(v);if(xx<mL-1||xx>W-mR+1)return;svg.append(S('line',{x1:xx,x2:xx,y1:yb,y2:yb+4,class:'ch-axis'}),S('text',{x:Math.min(xx,W-mR-4),y:yb+16,class:'ch-t','text-anchor':'middle'},tick(v)));});
  svg.append(S('text',{x:mL+pw/2,y:yb+31,class:'ch-l','text-anchor':'middle'},xs.label+(xs.unit?' ('+xs.unit+')':'')));
  wrap.append(svg);el.append(wrap);if(spec.note)el.append(H('p','ch-note',spec.note));
  if(stat)return;
  const base=all.filter(s=>!hidden.has(s.name)).reduce((a,s)=>s.pts.length>a.length?s.pts:a,[]).map(p=>p[0]);
  const cross=S('line',{class:'ch-cross',y1:geo[0].y0,y2:yb,visibility:'hidden'}),dots=S('g',{});svg.append(cross,dots);const tip=H('div','ch-tip');tip.hidden=true;tip.setAttribute('role','status');wrap.append(tip);let ix=-1;
  const at=(s,x)=>{const p=s.pts;if(!p.length||x<p[0][0]-1e-9||x>p[p.length-1][0]+1e-9)return null;let i=p.findIndex(q=>q[0]>=x);if(i<=0)return p[0][1];const a=p[i-1],b=p[i],f=(x-a[0])/(b[0]-a[0]||1);return a[1]+f*(b[1]-a[1]);};
  function go(i){ix=Math.max(0,Math.min(base.length-1,i));const x=base[ix],xx=X(x);cross.setAttribute('x1',xx);cross.setAttribute('x2',xx);cross.setAttribute('visibility','visible');dots.textContent='';tip.textContent='';
    tip.append(H('div','ch-tx',xs.label+' '+num(x)+(xs.unit?' '+xs.unit:'')));
    geo.forEach(g=>g.vis.forEach(s=>{const v=at(s,x);if(v==null)return;dots.append(S('circle',{cx:xx,cy:g.Y(v),r:4,fill:s.color,class:'ch-dot'}));const r=H('div','ch-tr'),k=H('i');k.style.background=s.color;r.append(k,H('b','',num(v)+(g.p.unit?' '+g.p.unit:'')),H('span','',s.name));tip.append(r);}));
    tip.hidden=false;const w=tip.offsetWidth,sc=svg.getBoundingClientRect().width/W;tip.style.left=Math.max(0,Math.min(xx*sc+12,xx*sc>W*sc*.55?xx*sc-w-12:W*sc-w))+'px';tip.style.top=(geo[0].y0+4)+'px';}
  const off=()=>{tip.hidden=true;cross.setAttribute('visibility','hidden');dots.textContent='';};
  const mv=e=>{const r=svg.getBoundingClientRect(),px=(e.clientX-r.left)/r.width*W;let b=0,bd=1e9;base.forEach((v,i)=>{const d=Math.abs(X(v)-px);if(d<bd){bd=d;b=i;}});go(b);};
  svg.addEventListener('pointermove',mv);svg.addEventListener('pointerdown',mv);svg.addEventListener('pointerleave',off);svg.addEventListener('blur',off);
  svg.addEventListener('keydown',e=>{const d={ArrowRight:1,ArrowLeft:-1,PageUp:10,PageDown:-10}[e.key];if(d){e.preventDefault();go(ix<0?0:ix+d);}else if(e.key==='Home'){e.preventDefault();go(0);}else if(e.key==='End'){e.preventDefault();go(base.length-1);}else if(e.key==='Escape')off();});
  const dt=H('details','ch-table'),sm=H('summary','',t('Show values as a table'));dt.append(sm);dt.addEventListener('toggle',()=>{el._open=dt.open;if(!dt.open||dt.querySelector('table'))return;const w=H('div','tw'),tb=H('table','tbl num'),th=H('thead'),tr=H('tr');tr.append(H('th','',xs.label+(xs.unit?' ('+xs.unit+')':'')));geo.forEach(g=>g.vis.forEach(s=>tr.append(H('th','',s.name+(g.p.unit?' ('+g.p.unit+')':'')))));th.append(tr);const bd=H('tbody'),st=Math.max(1,Math.ceil(base.length/16));
    base.forEach((x,i)=>{if(i%st&&i!==base.length-1)return;const r=H('tr');r.append(H('td','',num(x)));geo.forEach(g=>g.vis.forEach(s=>{const v=at(s,x);r.append(H('td','',v==null?'-':num(v)));}));bd.append(r);});tb.append(th,bd);w.append(tb);dt.append(w);});el.append(dt);if(el._open)dt.open=true;
  watch(el,opt);
}
const RO=window.ResizeObserver?new ResizeObserver(es=>es.forEach(e=>{const el=e.target,w=Math.floor(e.contentRect.width);if(w>50&&el._w&&Math.abs(w-el._w)>6){el._w=w;clearTimeout(el._to);el._to=setTimeout(()=>el.isConnected&&el._re&&el._re(),80);}else if(!el._w)el._w=w;})):null;
function watch(el,opt){el._re=()=>plot(el,el._spec,opt);if(RO&&!el._obs){el._obs=1;RO.observe(el);}}

/* Horizontal bars: one hue, selected one stronger */
function bars(el,items,opt={}){if(!el)return;el.textContent='';el.classList.add('chart','bars');el.dir='ltr';const max=opt.max||Math.max(...items.map(i=>i.v))||1;if(opt.title)el.append(H('div','ch-title',opt.title));
  items.forEach(i=>{const r=H('div','bar'+(i.sel?' sel':'')+(i.bad?' bad':''));if(!opt.static)r.tabIndex=0;r.append(H('span','bar-n',i.name),H('span','bar-t'),H('b','bar-v',i.v.toFixed(2)));const b=H('i');b.style.width=Math.max(1,i.v/max*100)+'%';r.children[1].append(b);if(i.tip)r.title=i.tip;el.append(r);});if(opt.note)el.append(H('p','ch-note',opt.note));}

const C={a:'var(--ch1)',b:'var(--ch2)',c:'var(--ch3)'},u=(k,v)=>APP.units?APP.units.val(k,v):v,un=(k)=>APP.units?APP.units.unit(k):'';
const map=(p,x,y,k)=>(p||[]).map(q=>[q[x],k?u(k,q[y]):q[y]]);
/* tanks without an agitator have no curves: say so instead of drawing empty axes */
function noAg(el,R){if(!el||!R||R.agit!==false)return false;el.textContent='';el.classList.add('chart');el.append(H('p','muted',t('This tank has no agitator, so there is no curve to show.')));return true;}
function power(el,R,o){if(noAg(el,R))return;const p=R.curves.power;plot(el,{title:t('Power and torque against speed'),x:{label:t('Shaft speed'),unit:'rpm',min:0},vlines:R.shaft&&R.shaft.Nc?[{x:R.shaft.Nc*.65,label:'0.65 Nc'}]:[],
  panels:[{label:t('Shaft power'),unit:un('power'),height:170,series:[{name:t('Power'),color:C.a,pts:map(p,'rpm','kW','power')}],marks:[{x:R.Nrpm,y:u('power',R.Pkw),label:num(u('power',R.Pkw))+' '+un('power')}],hlines:[{y:u('power',R.Pmot),label:t('Motor rating')+' '+num(u('power',R.Pmot))+' '+un('power')}]},
  {label:t('Torque'),unit:un('torque'),height:120,series:[{name:t('Torque'),color:C.b,pts:map(p,'rpm','torque','torque')}],marks:[{x:R.Nrpm,y:u('torque',R.torque)}]}]},o);}
function npre(el,R,o){if(noAg(el,R))return;plot(el,{title:t('Power number against Reynolds number'),x:{label:t('Reynolds number'),log:true},panels:[{label:t('Power number Np'),log:true,series:[{name:'Np',color:C.a,pts:map(R.curves.np,'Re','Np')}],marks:[{x:R.Re,y:R.Np,label:'Np '+num(R.Np),below:true}]}],vlines:[{x:10,label:t('Laminar limit')},{x:1e4,label:t('Turbulent limit')}]},o);}
function visc(el,R,o){if(noAg(el,R))return;const p=R.curves.visc,mk=(k,v)=>[{x:R.input.mu,y:v}];plot(el,{title:t('Effect of product viscosity'),x:{label:t('Viscosity'),unit:'cP',log:true},vlines:[{x:R.input.mu,label:t('Your product')+' '+num(R.input.mu)+' cP'}],
  panels:[{label:t('Blend time'),unit:'s',log:true,height:150,series:[{name:t('Blend time'),color:C.a,pts:map(p,'mu','mixT')}],marks:mk(0,R.mixT)},{label:t('Shaft power'),unit:un('power'),height:120,series:[{name:t('Power'),color:C.b,pts:map(p,'mu','kW','power')}],marks:mk(0,u('power',R.Pkw))}]},o);}
function candidates(el,R,o){if(noAg(el,R))return;bars(el,(R.candidates||[]).map(c=>({name:t(c.name),v:c.score,sel:c.key===R.key,bad:(c.reject||[]).length>0,tip:(c.reject||[]).join('; ')})),{max:5,title:t('Suitability score out of 5'),...o});}
function pump(el,P,o){const pts=P.curve||[];if(P.centrifugal)plot(el,{title:t('Pump performance'),x:{label:t('Flow rate'),unit:un('flow'),min:0},bands:P.por?[{x0:u('flow',P.por[0]),x1:u('flow',P.por[1]),label:t('Preferred range')}]:[],vlines:[],panels:[
   {label:t('Head'),unit:un('head'),height:150,series:[{name:t('Head on water'),color:C.a,dash:'5 4',pts:pts.map(p=>[u('flow',p.qw),u('head',p.hw)])},{name:t('Head on product'),color:C.a,pts:pts.map(p=>[u('flow',p.q),u('head',p.h)])}],marks:[{x:u('flow',P.Q),y:u('head',P.H),label:t('Duty')}]},
   {label:t('Efficiency'),unit:'%',height:100,series:[{name:t('Efficiency'),color:C.b,pts:pts.map(p=>[u('flow',p.q),p.eta*100])}]},
   {label:t('Shaft power'),unit:un('power'),height:100,series:[{name:t('Power'),color:C.c,pts:pts.map(p=>[u('flow',p.q),u('power',p.P)])}]}]},o);
  else plot(el,{title:t('Pump performance'),x:{label:t('Differential head'),unit:un('head'),min:0},panels:[{label:t('Flow rate'),unit:un('flow'),height:200,series:(P.speeds||[]).map((s,i)=>({name:s.name,color:[C.a,C.b,C.c][i],pts:s.pts.map(p=>[u('head',p.h),u('flow',p.q)])})),marks:[{x:u('head',P.H),y:u('flow',P.Q),label:t('Duty')}]}]},o);}
function pumpEff(el,P,o){plot(el,{title:t('Pump efficiency against viscosity'),x:{label:t('Viscosity'),unit:'cP',log:true},vlines:[{x:Math.max(1,P.mu),label:t('Your product')+' '+num(P.mu)+' cP'}],panels:[{label:t('Efficiency'),unit:'%',min:0,max:80,series:P.effVisc.map((s,i)=>({name:t(s.name),color:[C.a,C.b,C.c][i],dash:[null,'7 4','2 4'][i],pts:s.pts.map(p=>[p.mu,p.eta*100])}))}]},o);}
function sweep(el,Q,o){const col=[C.a,C.b,C.c,C.a],m=[['Pkw','Shaft power','power'],['Nrpm','Shaft speed',''],['mixT','Blend time','']];plot(el,{title:Q.title,x:{label:Q.label,unit:Q.unit,log:Q.log},vlines:[{x:Q.now,label:t('Current')}],panels:m.map((a,i)=>({label:t(a[1]),unit:a[2]?un(a[2]):['','rpm','s'][i],height:105,series:[{name:t(a[1]),color:col[i],pts:Q.rows.map(r=>[r.x,a[2]?u(a[2],r[a[0]]):r[a[0]]])}]}))},o);}
function energy(el,E,o){plot(el,{title:t('Yearly energy cost against speed'),x:{label:t('Shaft speed'),unit:'rpm',min:0},panels:[{label:t('Cost per year'),unit:'EGP',height:180,series:[{name:t('Energy cost'),color:C.a,pts:E.pts}],marks:[{x:E.rpm,y:E.cost,label:num(E.cost)+' EGP'}]}]},o);}
function thermal(el,Q,o){plot(el,{title:t('Batch temperature'),x:{label:t('Time'),unit:'h',min:0},panels:[{label:t('Temperature'),unit:'°C',min:Math.floor(Math.min(...Q.pts.map(p=>p[1]),Q.target)/5)*5,height:190,series:[{name:t('Temperature'),color:C.a,pts:Q.pts}],hlines:[{y:Q.target,label:t('Target')+' '+num(Q.target)+' °C'}]}]},o);}
APP.charts={plot,bars,power,npre,visc,candidates,pump,pumpEff,sweep,energy,thermal,num};
})();
