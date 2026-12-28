import base64,filecmp,hashlib,os,re,shutil,subprocess,sys,tempfile
b=os.path.dirname(os.path.abspath(__file__)); s=b+'/src/'; d=b+'/dist/'
rd=lambda f:open(s+f,encoding='utf-8').read() if os.path.exists(s+f) else ''
css=rd('tokens.css')+''.join(rd(f) for f in sorted(os.listdir(s)) if f.endswith('.css') and f!='tokens.css')
JS=['engine.js','data.js','standards.js','vessel.js','plant.js','cip.js','valid.js','model.js','geom3d.js','view3d.js','sim.js','cipsim.js','drawings.js','charts.js','report.js','ar5.js','ar6.js','ar_mix.js','ar_tank.js','ar_sup.js','ar_ux.js','ar_sw.js','ar_cip.js','ar_cipsim.js','guide.js','adv.js','pwa.js','app.js']
# a broken module must never become a page: missing files, marks of an unsolved merge, JavaScript errors
def check():
    bad=[]; node=shutil.which('node')
    for f in JS+['sw.js','shell.html','404.html','app.css','tokens.css','manifest.webmanifest']:
        if not os.path.exists(s+f): bad.append(f+': file is missing'); continue
        m=re.search(r'^(<{7}|={7}|>{7}|\|{7})( .*)?$',rd(f),re.M)
        if m: bad.append(f'{f}: unsolved merge mark in line {rd(f).count(chr(10),0,m.start())+1}')
        elif node and f.endswith('.js'):
            r=subprocess.run([node,'--check',s+f],capture_output=True,text=True)
            if r.returncode: bad.append(f+': '+' '.join(r.stderr.split('\n')[:5]))
    if node and not bad:   # all modules together, as in the page
        with tempfile.TemporaryDirectory() as t:
            open(t+'/all.js','w',encoding='utf-8').write('\n'.join(rd(f) for f in JS)); r=subprocess.run([node,'--check',t+'/all.js'],capture_output=True,text=True)
            if r.returncode: bad.append('modules together: '+' '.join(r.stderr.split('\n')[1:5]))
    if bad: raise SystemExit('STOP, nothing was built:\n'+'\n'.join(bad))
    if not node: print('note: node is missing, only merge marks and missing files were checked')
check()
js='\n'.join('/* ==== %s ==== */\n'%f+rd(f) for f in JS).replace('</script','<\\/script')
h=rd('shell.html')
logo='data:image/svg+xml;base64,'+base64.b64encode(rd('icons/logo.svg').encode()).decode()
for k,v in (('{{CSS}}',css),('{{JS}}',js),('{{LOGO}}',logo)): h=h.replace(k,v)
# the published page holds no recipe file, also not an encrypted one
if '"ct":"' in h: raise SystemExit('STOP: an encrypted recipe file is inside the page')
icons=sorted(f for f in os.listdir(s+'icons') if f.endswith('.png'))
hs=hashlib.sha256(h.encode()+rd('manifest.webmanifest').encode()+rd('sw.js').encode()+b''.join(open(s+'icons/'+f,'rb').read() for f in icons)).hexdigest()[:12]
# sw.js accepts only a page with the same build number
assert h.count('{{HASH}}')==1 and rd('sw.js').count('{{HASH}}')==1
os.makedirs(d,exist_ok=True)
def out(f,t): open(d+f,'w',encoding='utf-8').write(t)
out('index.html',h.replace('{{HASH}}',hs)); out('sw.js',rd('sw.js').replace('{{HASH}}',hs)); out('manifest.webmanifest',rd('manifest.webmanifest'))
for f in icons: shutil.copy(s+'icons/'+f,d+f)
# 404.html sends old addresses (also mobile.html, which is gone) to the page and keeps the link data after #
out('404.html',rd('404.html'))
if os.path.exists(d+'mobile.html'): os.remove(d+'mobile.html')
print('built',len(h),hs)
# python3 build.py --check: the published files next to this script must be exactly what src/ gives
if '--check' in sys.argv:
    bad=[f for f in sorted(os.listdir(d)) if not os.path.exists(b+'/'+f) or not filecmp.cmp(d+f,b+'/'+f,shallow=False)]
    print('NOT the same as the build: '+', '.join(bad) if bad else 'the published files are the same as the build'); sys.exit(bool(bad))
