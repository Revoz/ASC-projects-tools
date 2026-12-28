"""v6, role sw: the shared link carries every design field, for all six kinds. A new field without a test value fails here. python3 tests/v6_link.py"""
import functools,http.server,json,os,sys,threading
from playwright.sync_api import sync_playwright
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(s,*a): pass
sv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Q,directory=ROOT+'/dist')); threading.Thread(target=sv.serve_forever,daemon=True).start(); U=f'http://127.0.0.1:{sv.server_port}/index.html'
F=[];N=[0]
def ok(c,m):
    N[0]+=1
    if not c: F.append(m); print('FAIL',m[:900],flush=True)
R="window.APP&&APP.app&&APP.app.R"
V=dict(input=dict(T=2.4,Hs=4.1,fill=75,bottom='dished',coneAngle=110,mat='316L',press='closed',pDesign=.2,rho=1080,mu=1200,rheo='newton',nIdx=.6,gammaRef=20,goal='hx',duty='vig',hyg=False,foaming=False,tfill=40,tdrain=50,hz=60,tariff=3.1,hoursYear=5000,mode='rate',impeller='pbt',bearing='none',floorSupport='legs',hotCIP=True,runWhileFilling=False,cp=3700,roof='cone',roofSlope=18,support='legs',jacket='dimple',insulation=.05,ladder=1,platform=1,outdoor=True,anchors=6,nLegs=4,ringArea=900,padW=250,rinseSteps=True,heavy=True,solidsPct=4,dp=200,rhoS=2400,chem='HCl'),
 ov=dict(DNout=65,D=.9,nImp=2,rpm=60,dShaft=80,C=.6,spacing=1.1,tShell=6,tBottom=8),
 prod=dict(chem='',name='My own liquid',conc=20,cl=60,tMin=12,tMax=55,T=40,cond=700,flam=False,solids=True,zone=2),
 ves=dict(purpose='day',exist=True,vol=14,Hmax=7,Tmax=3.5,mat='316L',CA=1,E=.85,wind=900,seis=.15,zone='suez',pga=.2,soil='soft',tOrig=8,age=9,corr=.1,vac=15,pick='manual',matBy='supplier',matFor='my own liquid|316L'),
 heat=dict(need='both',T1=20,T2=70,hours=3,medium='steam',pSteam=3,Tm=130,pj=4,reaction='other',labsa=500,Q=300,doseH=2),
 lines=dict(sucL=4,sucE=3,disL=33,disE=7,dz=9,lev=1.2),pipe=dict(service='suction',Q=21,L=44,dz=3,DN=80,elb=6,valves=3,p=2.5),one=dict(measure='pressure',H=4,agit=True,closed=True),
 pump=dict(service='dosing',Q=17,H=28,shear='yes',dry=True,z=1.4,temp=45),sb=dict(P=2.5,sig=70,n=6,sigS=120),
 cip=dict(type='hygienic',hot=True,acid=False,sanitise='chem',flow=13,recover=True,minutes={'caustic':25,'final':7}))
# courses: a table for the calculation tests, no field of the tool sets it; flammable, instOff, instAdd are made from prod and inst
with sync_playwright() as pw:
    b=pw.chromium.launch(args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    c=b.new_context(); p=c.new_page(); p.set_default_timeout(20000); p.goto(U); p.wait_for_function(R)
    miss=p.evaluate("""V=>{const S=APP.app.S,o=[],d=APP.engine.defaults;for(const k in d)if(!['ov','kind','flammable','instOff','instAdd','courses'].includes(k)&&!(k in V.input))o.push('input.'+k);for(const k in S.input.ov)if(!(k in V.ov))o.push('ov.'+k);for(const g in S){if(['input','kind','name','v','id','base','from','mode','guide','seen','unk','inst'].includes(g)||['prices','cont','vat','scen','life','bids','enq'].includes(g))continue;if(!V[g]){o.push(g);continue;}for(const k in S[g])if(!(k in V[g])&&g+k!=='cipagreed')o.push(g+'.'+k);}
      const same=[];for(const g of['prod','ves','heat','lines','pipe','one','pump','sb','cip'])if(S[g])for(const k in V[g])if(JSON.stringify(V[g][k])===JSON.stringify(S[g][k])&&k!=='chem')same.push(g+'.'+k);for(const k in V.input)if(V.input[k]===d[k])same.push('input.'+k);return[o,same]}""",V)
    ok(miss==[[],[]],f'every design field has a test value that is not the default: {miss}')
    ALL="(()=>{const S=APP.app.S,X=APP.app.X||{ok:false},o={};for(const k of['name','kind','input','prod','ves','heat','lines','pipe','one','inst','pump','sb','cip','seen','unk'])o[k]=S[k];return JSON.parse(JSON.stringify({S:o,rel:APP.model.release(S,X),open:(X.open||[]).map(q=>q.label+q.value),checks:(X.checks||[]).map(q=>[q.label,q.ok])}))})()"
    def trip(kind,setup,tag):
        p.evaluate("k=>APP.app.newProject(k)",kind); p.evaluate(setup[0],setup[1]); p.evaluate('APP.app.recompute()'); a=p.evaluate(ALL); u=p.evaluate('APP.app.shareUrl()')
        d=b.new_context(); q=d.new_page(); q.set_default_timeout(20000); e=[]; q.on('pageerror',lambda x:e.append(str(x))); q.goto(u); q.wait_for_function(R); q.wait_for_selector('#dlg[open]'); q.evaluate("document.querySelector('#dlg [data-act=shyes]').click()"); q.wait_for_timeout(300); z=q.evaluate(ALL)
        diff=[f'{g}.{k}: {a["S"][g].get(k)!r} -> {z["S"][g].get(k)!r}' for g in a['S'] if isinstance(a['S'][g],dict) for k in set(a['S'][g])|set(z['S'][g]) if a['S'][g].get(k)!=z['S'][g].get(k)]
        ok(not diff and a['S']['name']==z['S']['name'],f'{tag}: inputs {diff}'); E=tag.endswith('empty size'); ok(E and z['rel']['level']=='blocked' or a['rel']==z['rel'] and a['open']==z['open'] and a['checks']==z['checks'],f'{tag}: status {a["rel"]} {z["rel"]}'); ok(q.evaluate('APP.app.shareUrl()')[len(U):].split('#d=')[1]==u.split('#d=')[1] and (E or a==z),f'{tag}: key results and link are the same')
        x=q.inner_text('#dlg') if q.evaluate("document.querySelector('#dlg').open") else ''; ok('Opened from a link' in x and (E or a['rel']['stamp'] in x or 'NOT READY' in x) and (E or f"({len(a['open'])})" in x) and 'Not in the link: prices' in x,f'{tag}: receiver sees status and open points {x[:300]}'); ok(not e,f'{tag} errors {e}')
        if tag=='mixer full': q.set_viewport_size({'width':375,'height':812}); q.screenshot(path='/tmp/link_open.png')
        d.close(); return len(u)
    FULL="""V=>{const S=APP.app.S,k=S.kind;for(const g of['prod','ves','heat','lines','pipe','one','pump','sb','cip'])if(S[g])for(const q in V[g]){S[g][q]=V[g][q];S.seen[g+'.'+q]=true;}Object.assign(S.input,V.input);Object.assign(S.input.ov,V.ov);if(k==='storage'){S.input.impeller='none';S.input.jacket=null;}for(const q in V.input)S.seen['input.'+q]=true;S.unk={'input.mu':true,'prod.tMax':true};S.inst.off=['LT-01','TT-01'];S.inst.add=['pH','flow'];S.guide.vis={need:1,measure:1}}"""
    L=[]
    for k in('storage','mixer','reactor','pump','pipe','inst'):
        L.append(trip(k,(FULL,V),k+' full')); L.append(trip(k,("()=>{const S=APP.app.S;S.prod.name='Only a name';S.pump.Q=9;S.pump.H=14;S.pipe.Q=8;S.inst.add=['pH'];S.unk['ves.vol']=true}",None),k+' few'))
        L.append(trip(k,("()=>{APP.app.setMode('advanced');APP.app.S.input.T=null}",None),k+' empty size'))
    print('longest link',max(L))
    # what stays out
    p.evaluate("APP.app.newProject('mixer');const S=APP.app.S;S.prices={'Secret item':98765};S.bids.v=[{name:'SecretBidder',price:5,s:{}}];S.enq={'a|b':'SecretText'};S.cont=7"); u=p.evaluate("(()=>{const h=APP.app.shareUrl().split('#d=')[1];return atob(h.replace(/-/g,'+').replace(/_/g,'/'))})()"); ok('Secret' not in u and '98765' not in u,'prices, offers and notes stay out')
    p.evaluate("APP.pwa.shareLink('https://x')"); x=p.inner_text('#dlg'); ok(all(w in x for w in('Left out on purpose','prices of the bill','offers of suppliers','texts that you changed','lifecycle plan','saved versions','recipes and company','agreement of a specialist')),'the share window names them'); p.set_viewport_size({'width':375,'height':812}); p.screenshot(path='/tmp/link_share.png')
    # a link of v5.4
    import base64; o=base64.urlsafe_b64encode(json.dumps({'n':'Old','i':{'T':2.5,'mu':900},'k':'mixer','e':{},'s':[],'u':[]}).encode()).decode().rstrip('='); d=b.new_context(); q=d.new_page(); q.goto(U+'#d='+o); q.wait_for_selector('#dlg[open]'); q.evaluate("document.querySelector('#dlg [data-act=shyes]').click()"); q.wait_for_timeout(2500); x=q.inner_text('#dlg'); ok('older version' in x and 'version is unknown' in x and q.evaluate('APP.app.S.input.T')==2.5,'old link still opens and warns'); d.close(); b.close()
sv.shutdown(); print(f'{N[0]} checks, {len(F)} failures'); sys.exit(bool(F))
