// node tests/v6_tank.test.js   smallest plate for a new tank, release state and identity on drawings and DXF
require('./mk5.js');for(const f of['geom3d','drawings'])require('../src/'+f+'.js');
const A=globalThis.APP,D=A.drawings,fs=require('fs');let n=0,bad=0;const ok=(name,c,x)=>{n++;if(!c)bad++;console.log((c?'ok   ':'FAIL ')+name+(c||x===undefined?'':'  '+JSON.stringify(x)));};
const D3=t=>D.sheets(t.X.R)[0].svg.replace(/<[^>]+>/g,' ');const water={prod:{name:'Water',flam:false}},go=(k,i,o)=>{const r=mk(k,i,{...water,...o});if(r.err)throw Error(JSON.stringify(r.err));return{...r,rel:A.model.release(r.S,r.X),ids:r.X.checks.filter(c=>!c.ok).map(c=>c.id),w:(l,re)=>r.X.warnings.some(w=>w.level===l&&re.test(w.msg))};};
/* 1 smallest plate */
const slab={T:4,Hs:6,bottom:'flat'};let r=go('storage',{...slab,ov:{tShell:4}});
ok('4 m slab tank with 4 mm entered is blocked, minimum 6 mm',r.rel.level==='blocked'&&r.ids.includes('minShell')&&r.X.checks.find(c=>c.id==='minShell').limit===6&&r.w('crit',/entered shell plate of 4 mm/),r.rel);
r=go('storage',{...slab,ov:{tShell:6}});ok('same tank with 6 mm entered has no plate problem',!r.ids.includes('minShell')&&r.rel.level!=='blocked',r.rel);
r=go('storage',slab);ok('same tank, tool chooses: 6 mm, no plate problem',r.X.V.shell.t===6&&!r.ids.some(x=>/^min/.test(x))&&r.rel.level!=='blocked',r.rel);
r=go('storage',{...slab,mode:'rate',ov:{tShell:4}});ok('existing tank with 4 mm measured: note, no new-tank block',!r.ids.includes('minShell')&&r.w('info',/thinner plate than a new tank/),r.ids);
r=go('storage',{T:2.6,Hs:4.5,bottom:'cone',mode:'rate',ov:{tShell:3}});ok('existing 3 mm cone tank still stops at joint and legs',r.ids.includes('joint')&&r.ids.includes('legShell')&&!r.ids.includes('minShell'),r.ids);
r=go('storage',{T:3,Hs:3,bottom:'flat',ov:{tBottom:3}});ok('floor of 3 mm entered is blocked, API 650 S.3.1 asks 5 mm',r.X.checks.find(c=>c.id==='minBottom')?.limit===5,r.ids);
r=go('storage',{T:3,Hs:3,bottom:'cone',ov:{tBottom:4}});ok('cone of 4 mm entered on a 3 m tank is blocked',r.ids.includes('minBottom'),r.ids);
{const V=A.vessel.design({T:4,Hs:4,bottom:'flat',tRoof:3});ok('roof of 3 mm entered on a 4 m tank fails, 5 mm needed',V.checks.some(c=>c.id==='minRoof'&&!c.ok&&c.limit===5)&&!V.pass);}
{const V=A.vessel.design({T:3,Hs:3,bottom:'flat',tShell:4.8});ok('3/16 inch plate counts as 5 mm',!V.checks.some(c=>c.id==='minShell'));}
r=go('storage',{T:2,Hs:3,bottom:'flat'});ok('small tank thinner than API 650 says so, amber only',r.w('warn',/^This is not an API 650 tank: the shell is 4 mm/)&&r.rel.level!=='blocked',r.rel);
r=go('storage',{T:3,Hs:3,bottom:'flat',ov:{tShell:3}},{mat:'PE100'});ok('plastic tank gets no steel plate rule',!r.ids.some(x=>/^min/.test(x))&&!r.w('crit',/entered shell plate/),r.ids);
{let c=0;for(const T of[1,1.6,2,2.4,2.6,3,3.2,4,5])for(const bottom of['flat','cone','dished']){const q=go('storage',{T,Hs:Math.min(6,T*1.5),bottom});if(q.ids.some(x=>/^min/.test(x))||q.X.warnings.some(w=>/plate comes from vacuum margin/.test(w.msg)))c++;}ok('27 automatic tanks: never below the own minimum, no false reason',c===0,c);}
ok('reason of the plate is true',go('storage',{T:2.6,Hs:4.5,bottom:'cone'}).w('info',/comes from the load above the legs/)&&go('storage',{...slab,ov:{tShell:8}}).w('info',/value used here/));
/* side push at the legs: real offset, never lower than the old fixed 60 mm; named open point */
{const t=go('storage',{T:2.6,Hs:4.5,bottom:'cone'}),V=t.X.V,u=V.support,q=u.local,D=+/\(([\d.]+)/.exec(u.section)[1],e=Math.max(60,D/2+u.pad.t+V.shell.t/2);
 ok('offset = half pipe + pad + half shell',Math.abs(q.offset-e)<=.5,[q.offset,e]);ok('side push = load x offset / pad height',Math.abs(q.radialForce-u.load*e/1000/(u.pad.h/1000))<.15&&q.forceMax>q.radialForce,q);
 ok('step shows formula and value',V.steps.some(s=>/centre of the leg/.test(s.label)&&/^e = pipe \/ 2 \+ pad \+ shell \/ 2/.test(s.formula)&&s.value===q.offset));
 ok('named point in warning, open point and enquiry',t.w('warn',/^Local bending of the shell at the legs is not checked by this tool: the maker must send this calculation \(WRC 537 or FEA\)\.$/)&&u.openPoint.key==='localBend'&&JSON.stringify(A.vessel.enquiry(t.X.ctx,V).sections).includes('Local bending of the shell at the legs: not checked by this tool'));
 ok('named point on the drawing and in the DXF',/Local bending of the/.test(D3(t))&&/Local bending of the shell at the legs is not checked/.test(A.drawings.dxf(t.X.R)));}
ok('a tank on a slab has no leg point',!go('storage',slab).X.V.support.openPoint);
{let c=0,m=0;for(const T of[1,1.6,2,2.6,3.2,4])for(const bottom of['cone','dished'])for(const Hs of[2,4]){const u=go('storage',{T,Hs,bottom}).X.V.support;m++;if(!(u.local.offset>=60)||!(u.local.radialForce>=u.load*.06/(u.pad.h/1000)-.06))c++;}ok(m+' tanks: side push never below the old value',c===0,c);}
/* 2 drawings */
const txt=s=>[...s.matchAll(/<text[^>]*>([^<]*)</g)].map(m=>m[1]).join('\n'),day={project:'Tank A',version:'6.0',rev:'C',date:'2026-12-20'};
const b=go('storage',{T:2.6,Hs:4.5,bottom:'cone',ov:{tShell:3}}),g=go('storage',{T:2.6,Hs:4.5,bottom:'cone'}),S=(q,rel,o)=>D.sheets(q.X.R,{meta:{...day,release:rel},...o}).map(s=>s.svg);
const B=S(b,b.rel).map(txt);ok('blocked: mark, banner and problem list on every sheet',B.length===5&&B.every(t=>/NOT READY - DO NOT USE\n?/.test(t)&&/FOR ORDER OR FABRICATION/.test(t)&&/SOLVE BEFORE USE/.test(t)&&/3 mm is too thin|3 mm shell above/.test(t)));
ok('blocked sheet never carries the plain preliminary text',B.every(t=>!/PRELIMINARY/i.test(t)));
ok('estimate mark on every sheet',S(g,{level:'estimate',problems:[],keys:['x'],open:3}).map(txt).every(t=>/FIRST ESTIMATE/.test(t)&&/1 key fact is missing and 3 values are still assumed/.test(t)));
ok('confirm: preliminary note and number of specialist points',S(g,{level:'confirm',problems:[],specialist:2}).map(txt).every(t=>/PRELIMINARY - NOT FOR FABRICATION/.test(t)&&/2 red points must be closed by a specialist/.test(t)));
ok('no or unknown release state: safest text',[undefined,{level:'toString'},{level:'x'}].every(q=>S(g,q).map(txt).every(t=>/STATUS NOT KNOWN - PRELIMINARY - NOT FOR ORDER/.test(t)))&&D.sheets(g.X.R).every(s=>/STATUS NOT KNOWN/.test(s.svg)));
ok('project, version, revision, both dates and design ID in the title block',B.every(t=>/Tank A/.test(t)&&/v6\.0/.test(t)&&/\nC\n/.test(t)&&/20\/12\/2026/.test(t)&&/PRINTED \d\d\/\d\d\/\d{4}/.test(t)&&t.includes(D.docNo(b.X.R))));
/* wetted parts: never a silent stainless steel */
{const W=(k,prod,mat)=>{const q=mk(k,{T:2,Hs:3,bottom:'flat'},{prod,...(mat?{mat}:{})}),o={meta:{...day,release:A.model.release(q.S,q.X)}},t=D.sheets(q.X.R,o).map(s=>s.svg.replace(/<[^>]+>/g,' ').replace(/\s+/g,' '));return{t,x:D.dxf(q.X.R,o),m:q.X.R.input.matName};};
 const a=W('mixer',{chem:'hcl',conc:33,T:25,flam:false}),c=W('storage',{chem:'hcl',conc:33,T:25,flam:false}),e=W('storage',{chem:'ro',T:25,flam:false},'316L');
 ok('undecided material: plan, P&ID and DXF say NOT DECIDED for nozzles and pipes, no steel grade in the title block',a.t.filter(t=>/pump and gaskets: NOT DECIDED/.test(t)).length>=2&&/pump and gaskets: NOT DECIDED/.test(a.x)&&a.t.every(t=>/NOT DECIDED \(calc/.test(t)&&!/MATERIAL SS 3/.test(t)),a.m);
 ok('plastic tank for acid: pipes need proof, no stainless steel taken',c.m==='PE100'&&c.t.filter(t=>/Do not take stainless steel without written proof/.test(t)).length>=2,c.m);ok('decided steel: named for nozzles and pipes',e.t.filter(t=>/Nozzles and pipes: SS 316L, as the tank/.test(t)).length>=2);}
/* 3 identity */
const id=(i,o)=>D.docNo(go('storage',i,o).X.R),base={T:2.6,Hs:4.5,bottom:'cone'};ok('same design, same ID',id(base)===id(base));
{const ro={prod:{chem:'ro',flam:false}},steel=m=>id(base,{...ro,mat:m});const L=[base,{...base,ov:{tShell:3}},{...base,ov:{tShell:8}},{...base,Hs:4.6},{...base,rho:1200},{...base,roof:'flat'}].map(x=>id(x)).concat(steel('304L'),steel('316L'));/* a listed product: without one v6 calculates with 316L until a person decides, so 316L gives the same tank and the same ID */ok('another plate, size, material or density gives another ID',new Set(L).size===L.length,L);}
{const set=new Set();let c=0;for(let T=1;T<=4;T+=.1)for(let H=1.5;H<=6;H+=.5){const q=A.engine.design({...A.engine.defaults,kind:'storage',impeller:'none',T:+T.toFixed(1),Hs:H});if(q.ok){c++;set.add(D.docNo(q));}}ok(c+' sizes, '+set.size+' different IDs',c>200&&set.size===c);}
/* 4 company */
const own=/soap|ramadan,|sharika|technical office/i;ok('no company name in the drawing or vessel source',['drawings','vessel','geom3d','ar_tank'].every(f=>!own.test(fs.readFileSync(__dirname+'/../src/'+f+'.js','utf8'))));
A.brand={get:()=>({company:'Example & Co.',address:'Street 1',notice:'Do not copy <this>.',logo:''})};{const t=S(g,g.rel);ok('company data is shown and escaped',t.every(x=>x.includes('Example &amp; Co.')&&x.includes('Street 1')&&x.includes('&lt;this&gt;')));}
A.brand={get:()=>({company:'',address:'',notice:'',logo:''})};ok('without a company: neutral, no property notice, no picture',S(g,g.rel).every(x=>/COMPANY:/.test(x)&&!/property|<image/i.test(x)));
/* 5 DXF */
const X=(q,rel,m)=>D.dxf(q.X.R,{meta:{...day,...m,release:rel}}),st=s=>{const L=s.split('\r\n'),o=[];for(let i=0;i<L.length-3;i++)if(L[i]==='0'&&L[i+1]==='TEXT'&&L[i+3]==='STATUS')o.push(L[i+13]);return o.join('\n');};
{const s=X(b,b.rel);ok('DXF blocked: big mark and problems on layer STATUS',/NOT READY - DO NOT USE\n/.test(st(s))&&/too thin for a new tank/.test(st(s))&&/\r\n2\r\nSTATUS\r\n70\r\n64\r\n62\r\n1\r\n/.test(s),st(s));}
ok('DXF without release data uses the safest text',/STATUS NOT KNOWN/.test(st(D.dxf(g.X.R))));
{const s=X(g,g.rel,{project:'خزان'});ok('DXF stays plain ASCII, Arabic name as CAD codes',/^[\x00-\x7e]*$/.test(s)&&/PROJECT: \\U\+062E/.test(s)&&!/\?\?/.test(st(s)));}
console.log(`${n-bad} of ${n} passed`);process.exit(bad?1:0);
{/* the whole way: a new tank on legs always lists the missing pad calculation */
 const X=mk('storage',{T:2.7,Hs:4,fill:85,bottom:'cone',coneAngle:120,support:'legs',mat:'316L'},s=>{s.prod.chem='tap'}).X;if(!X.open.some(o=>o.key==='localBend')){console.log('FAIL open point localBend');process.exitCode=1;}}
