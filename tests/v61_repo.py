"""v6.1, role repo: short link, old links, page footer, "Valid for" table, old phone address. python3 build.py first, then python3 tests/v61_repo.py"""
import functools,http.server,json,os,re,sys,threading
from playwright.sync_api import sync_playwright
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__))); D=ROOT+'/dist'
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(s,*a): pass
    def send_error(s,c,*a,**k):
        if c!=404: return super().send_error(c,*a,**k)
        b=open(D+'/404.html','rb').read(); s.send_response(404); s.send_header('Content-Type','text/html'); s.send_header('Content-Length',str(len(b))); s.end_headers(); s.wfile.write(b)
sv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Q,directory=D)); threading.Thread(target=sv.serve_forever,daemon=True).start(); B=f'http://127.0.0.1:{sv.server_port}/'; U=B+'index.html'
F=[];N=[0]
def ok(c,m):
    N[0]+=1
    if not c: F.append(m); print('FAIL',str(m)[:700],flush=True)
R="window.APP&&APP.app&&APP.app.R"
# the full test values of the link test, so that both tests speak about the same fields
src=open(ROOT+'/tests/v6_link.py',encoding='utf-8').read(); g={}; exec(re.search(r'^V=dict\(.*?^# courses',src,re.S|re.M).group(0),g); V=g['V']; FULL=re.search(r'FULL="""(.*?)"""',src,re.S).group(1)
ALL="(()=>{const S=APP.app.S,X=APP.app.X||{ok:false},o={};for(const k of['name','kind','input','prod','ves','heat','lines','pipe','one','inst','pump','sb','cip','seen','unk'])o[k]=S[k];return JSON.parse(JSON.stringify({S:o,rel:APP.model.release(S,X)}))})()"
with sync_playwright() as pw:
    b=pw.chromium.launch(args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    def page(url=U,init=None,**k):
        c=b.new_context(**k); p=c.new_page(); p.set_default_timeout(20000); p.errs=[]; p.on('pageerror',lambda e:p.errs.append(str(e)))
        if init: p.add_init_script(init)
        p.goto(url); p.wait_for_function(R); return c,p
    yes="document.querySelector('#dlg [data-act=shyes]').click()"
    c,p=page()
    for kind in('storage','mixer','reactor','pump','pipe','inst'):
        for full in(1,0):
            p.evaluate("k=>APP.app.newProject(k)",kind)
            if full: p.evaluate(FULL,V); p.evaluate("APP.app.S.name='خزان ١ & <b>'")
            else: p.evaluate("()=>{const S=APP.app.S;S.prod.name='Only a name';S.pump.Q=9;S.pump.H=14;S.pipe.Q=8}")
            p.evaluate('APP.app.recompute()'); a=p.evaluate(ALL); long=p.evaluate('APP.app.shareUrl()'); s=p.evaluate('APP.app.shortUrl()'); t=f'{kind} {"full" if full else "few"}'
            print(t,len(long),'->',len(s)); ok('#z=' in s and len(s)<(.45*len(long) if full else len(long)-40) and re.fullmatch(r'[\w-]+',s.split('#z=')[1]),t+' is short and safe in a message')
            for u in(s,long):
                d,q=page(u); q.wait_for_selector('#dlg[open]'); q.evaluate(yes); q.wait_for_timeout(200); z=q.evaluate(ALL); ok(a==z and not q.errs,f'{t} {u[len(U):len(U)+3]} same design {q.errs}'); ok(q.evaluate('APP.app.shareUrl()')==long,t+' same link again'); ok('=' not in q.evaluate('location.hash'),t+' link data leaves the address'); d.close()
    # cleaning choices (they come with the cleaning module)
    if p.evaluate('!!APP.app.S.cip'):
        for cip in(V['cip'],dict(type='none',minutes={}),dict(hot=False,acid=True,sanitise='hot',minutes={'pre':3})):
            p.evaluate("c=>{APP.app.newProject('mixer');Object.assign(APP.app.S.cip,c);APP.app.recompute()}",cip); a=p.evaluate('JSON.parse(JSON.stringify(APP.app.S.cip))')
            for u in(p.evaluate('APP.app.shortUrl()'),p.evaluate('APP.app.shareUrl()')): d,q=page(u); q.wait_for_selector('#dlg[open]'); q.evaluate(yes); q.wait_for_timeout(200); ok(q.evaluate('APP.app.S.cip')==a and all(a[k]==cip[k] for k in cip),f'cleaning choices arrive {cip}'); d.close()
        # the agreement of a specialist stays with the sender: LABSA stops the cleaning plan until a person agrees
        st="JSON.stringify([APP.cip.agreed(APP.app.S),!!APP.app.X.cipStop,!!APP.app.X.cip,APP.app.S.cip.agreed||null])"
        p.evaluate("()=>{APP.app.newProject('mixer');const S=APP.app.S;S.prod.chem='labsa';S.seen['prod.chem']=true;S.cip.sanitise='chem';APP.app.recompute()}"); s0=json.loads(p.evaluate(st)); ok(s0[:3]==[False,True,False],f'stop before the agreement {s0}')
        p.evaluate("()=>{const S=APP.app.S;APP.cip.agree(S,{by:'Dr Test'},APP.app.X);S.seen['cip.agreed']=true;APP.app.recompute()}"); s1=json.loads(p.evaluate(st)); ok(s1[:3]==[True,False,True],f'plan after the agreement {s1}')
        ld=p.evaluate('APP.app.shareUrl()'); txt=p.evaluate("u=>{const h=u.split('#d=')[1];return atob(h.replace(/-/g,'+').replace(/_/g,'/'))}",ld); ok('agreed' not in txt and '"sanitise":"chem"' in txt,'the agreement is not in the link, the other cleaning choices are')
        o=json.loads(txt.encode('latin1').decode()); o['e'].setdefault('cip',{})['agreed']=s1[3]; o['s'].append('cip.agreed'); import base64; forged=U+'#d='+base64.urlsafe_b64encode(json.dumps(o).encode()).decode().rstrip('=')
        for nm,u in(('short',p.evaluate('APP.app.shortUrl()')),('long',ld),('forged',forged)):
            d,q=page(u); q.wait_for_selector('#dlg[open]'); q.evaluate(yes); q.wait_for_timeout(300); z=json.loads(q.evaluate(st)); ok(z==[False,True,False,None] and not q.evaluate("APP.app.S.seen['cip.agreed']") and q.evaluate('APP.app.S.cip.sanitise')=='chem',f'{nm} link: the receiver must agree again {z}'); ok('agreement of a specialist' in q.inner_text('#dlg'),nm+': the receiver is told'); d.close()
        ok(json.loads(p.evaluate(st))==s1,'the sender keeps the agreement'); p.evaluate("APP.pwa.shareLink(APP.app.shareUrl())"); ok('agreement of a specialist' in p.inner_text('#dlg'),'the sender is told'); p.evaluate("document.querySelector('#dlg').close()")
    else: print('note: no S.cip in this branch, cleaning choices not tested')
    # damaged, too large, old browser
    for bad in('#z=AAAA','#z=%%%','#z='+s.split('#z=')[1][:80]):
        d,q=page(U+bad); q.wait_for_selector('#dlg[open]'); ok('damaged' in q.inner_text('#dlg') and not q.errs,'damaged link: '+bad[:12]); d.close()
    bomb=p.evaluate("(async()=>{const s=new Blob([new Uint8Array(3e7)]).stream().pipeThrough(new CompressionStream('deflate-raw'));const a=new Uint8Array(await new Response(s).arrayBuffer());let t='';a.forEach(x=>t+=String.fromCharCode(x));return btoa(t).replace(/\\+/g,'-').replace(/\\//g,'_').replace(/=+$/,'')})()")
    d,q=page(U+'#z='+bomb); q.wait_for_selector('#dlg[open]'); ok('damaged' in q.inner_text('#dlg'),'a link that unpacks to 30 MB is refused'); d.close()
    old='delete window.CompressionStream;delete window.DecompressionStream'
    d,q=page(s,old); q.wait_for_selector('#dlg[open]'); ok('too old' in q.inner_text('#dlg'),'old browser gets a clear message'); ok('#d=' in q.evaluate('APP.app.shortUrl()'),'old browser still makes the long link'); d.close()
    # windows
    d,q=page(viewport={'width':375,'height':812}); q.evaluate("APP.app.newProject('mixer')"); q.evaluate("APP.pwa.shareLink(APP.app.shareUrl())"); q.wait_for_timeout(200); ok('#z=' in q.input_value('#shu') and not q.query_selector('#shlong'),'window shows the short link, no warning'); q.evaluate("document.querySelector('#dlg').close()")
    noise="(()=>{let x=7,o='';for(let i=0;i<280;i++){x=x*16807%2147483647;o+=String.fromCharCode(0x4e00+x%20000)}return o})()"
    q.evaluate(FULL,V); q.evaluate(f"APP.app.S.prod.name={noise};APP.app.S.ves.matFor={noise};APP.app.S.name={noise}.slice(0,80);APP.app.S.prod.name;APP.app.recompute()"); q.evaluate("APP.pwa.shareLink(APP.app.shareUrl())"); q.wait_for_timeout(300); n=len(q.input_value('#shu')); ok(n>2000 and q.query_selector('#shlong') and 'Project file' in q.inner_text('#shlong') and str(n) in q.inner_text('#shlong'),f'above 2000 characters ({n}) the window warns')
    with q.expect_download() as x: q.click('#shlong [data-act=export]')
    ok(x.value.suggested_filename.endswith('.json'),'and gives the project file'); q.screenshot(path='/tmp/v61_long.png'); ok(q.evaluate('document.documentElement.scrollWidth')<=375,'no sideways scroll'); d.close()
    d,q=page(init="localStorage.setItem('asc_v4_ui',JSON.stringify({lang:'ar'}))",viewport={'width':375,'height':812}); q.evaluate("APP.app.newProject('mixer')"); q.evaluate(FULL,V); q.evaluate(f"APP.app.S.prod.name={noise};APP.app.S.ves.matFor={noise};APP.app.recompute();APP.pwa.LONG;APP.pwa.shareLink(APP.app.shareUrl())"); q.wait_for_timeout(300); e=q.query_selector('#shlong'); ok(e and 'ملف المشروع' in e.inner_text(),'Arabic warning'); q.screenshot(path='/tmp/v61_long_ar.png'); d.close()
    # papers
    PAP="""async kind=>{APP.app.newProject(kind);const S=APP.app.S;S.name='Test';S.prod.chem='neutral';S.seen['prod.chem']=true;S.pump.Q=9;S.pump.H=14;S.pipe.Q=8;APP.app.recompute();APP.app.setMode('advanced');APP.app.go('report');await new Promise(r=>setTimeout(r,2500));const X=APP.app.X,h=document.querySelector('#preview').innerHTML,e=APP.report.enquiry({S,X});const g=q=>{const w=document.createElement('div');w.innerHTML=q;return[...w.querySelectorAll('section.rp')].map(s=>[...s.querySelectorAll('.rft')].map(x=>x.textContent).join('|'))};const w=document.createElement('div');w.innerHTML=h;const v=[...w.querySelectorAll('.vfor tbody tr')].map(r=>[...r.cells].map(c=>c.textContent));return{rep:g(h),enq:g(e),id:APP.app.designId(),v,ver:APP.data.version,css:/@bottom-left\\{content:"Tool version/.test(h)&&/@bottom-left\\{content:"Tool version/.test(e),dwg:X.R&&X.R.geom?APP.drawings.ga(X.R,{meta:{}}).svg:null}}"""
    for kind in('storage','mixer','reactor','pump','pipe','inst'):
        r=p.evaluate(PAP,kind); want=re.compile(r'^Tool version '+re.escape(r['ver'])+r'\. Calculated \d{4}-\d\d-\d\d \d\d:\d\d\. Design ID '+re.escape(r['id'])+r'\. Preliminary')
        ok(r['rep'] and r['enq'] and all(want.match(x) and '|' not in x for x in r['rep']+r['enq']),f'{kind}: footer on every page {r["rep"][:2]}'); ok(r['css'],kind+': the same line in the page margin'); ok(r['v'] and all(len(x)==5 and x[4] and x[3] in('Inside','OUTSIDE','Confirm') for x in r['v']) and not re.search('NaN|undefined|Infinity',str(r['v'])),f'{kind}: Valid for table {r["v"][:2]}')
        if r['dwg']: ok(r['id'] in r['dwg'],kind+': same design ID as on the drawing')
    # the marks follow the limits
    st="""a=>{const S=JSON.parse(JSON.stringify(APP.app.S)),X=APP.app.X;const R={...X.R,...(a.R||{}),input:{...X.R.input,...(a.i||{})}};const l=APP.valid.rows(S,{...X,...(a.X||{}),R});return Object.fromEntries(l.map(r=>[r.what,r.st]))}"""
    p.evaluate("APP.app.newProject('mixer');Object.assign(APP.app.S.input,{mu:50,impeller:'hydrofoil'});APP.app.recompute()")
    k='Blend time, impeller size'; ok(p.evaluate(st,{'R':{'DT':.4}})[k]=='in' and p.evaluate(st,{'R':{'DT':.7}})[k]=='out','D/T 0.7 is marked outside'); k='Tank strength, size'; ok(p.evaluate(st,{'i':{'T':13}})[k]=='out','13 m tank is marked outside'); k='Spray cleaning flow'; ok(p.evaluate(st,{'i':{'T':2.5}}).get(k,'in')=='in' and p.evaluate(st,{'i':{'T':3.5}}).get(k,'out')=='out','spray flow above 3 m')
    p.evaluate("APP.app.setMode('advanced');APP.app.go('report')"); p.wait_for_timeout(2500); e=p.query_selector('.vfor'); e.scroll_into_view_if_needed(); e.screenshot(path='/tmp/v61_valid.png')
    k={'Tank strength, size','Tank strength, temperature','Tank strength, gas pressure','Allowed vacuum of the shell','Joint of cone and shell','Shell above the legs'}
    for T_,H_,g in((14,8,'out'),(3,22,'out'),(3,4,'in')):
        l=p.evaluate("([T,H])=>{APP.app.newProject('storage');const S=APP.app.S;S.ves.pick='manual';S.input.bottom='cone';S.input.support='legs';Object.assign(S.input,{T,Hs:H});S.seen['input.T']=S.seen['input.Hs']=true;const r=APP.engine.design(S.input),X=APP.model.derive(S,r,APP.engine.design);return APP.valid.rows(S,X)}",[T_,H_]); m={r['what']:r['st'] for r in l}; ok(k<=set(m) and m['Tank strength, size']==g and not re.search('NaN|undefined|Infinity',str(l)),f'{T_} x {H_} m: strength rows stay, size {g}: {m}')
        ok(not re.search(r'docs/|rows? [A-Z]\d',str(l)) and any('0 to 10 bar' in r['range'] for r in l),'sources by name, 10 bar as in the input')
    p.evaluate("APP.app.newProject('mixer');APP.app.recompute()")
    # the printed page: the line is on every sheet
    t1=p.evaluate("+APP.app.calcAt"); p.evaluate("APP.app.recompute()"); ok(p.evaluate("+APP.app.calcAt")==t1,'same answers keep the time of the calculation'); p.evaluate("APP.app.S.input.mu=77;APP.app.recompute()"); ok(p.evaluate("+APP.app.calcAt")>t1,'a new answer gives a new time')
    # old phone page
    ok(not os.path.exists(D+'/mobile.html'),'no mobile.html'); d=b.new_context(); q=d.new_page(); q.set_default_timeout(20000); q.goto(B+'mobile.html'+s[len(U):]); q.wait_for_url('**/index.html*'); q.wait_for_function(R); q.wait_for_selector('#dlg[open]'); ok('Open shared design' in q.inner_text('#dlg'),'old phone address opens the page and keeps the link')
    q.evaluate("navigator.serviceWorker.ready"); q.wait_for_function("navigator.serviceWorker.controller"); d.set_offline(True); q.goto(B+'mobile.html'); q.wait_for_function(R); ok(q.url.split('#')[0]==U,'also without internet'); d.close()
    ok(not p.errs,p.errs[:3]); c.close(); b.close()
sv.shutdown(); print(f'{N[0]} checks, {len(F)} failures'); sys.exit(bool(F))
