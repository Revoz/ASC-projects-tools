/* install, offline use, updates and sharing. On file:// nothing here runs except sharing */
(function(){
const A=()=>APP.app,U=()=>APP.ui,T=s=>A().T(s),WEB=/^https?:$/.test(location.protocol),nav=navigator;
const standalone=()=>matchMedia('(display-mode:standalone)').matches||nav.standalone===true;
const IOS=/iPhone|iPad|iPod/.test(nav.userAgent)||nav.platform==='MacIntel'&&nav.maxTouchPoints>1,AND=/Android/.test(nav.userAgent);
let held=null,ask=null,wait=null,reg=null,ready=false,going=false,again=0;
const st={get installed(){return standalone();},get offlineReady(){return ready;},get canInstall(){return WEB&&!standalone();},get update(){return !!wait;}};
/* a bar at the bottom, never over a field without a way to close it */
function bar(id,text,acts){let e=document.getElementById('appbar');if(!e){e=document.createElement('div');e.id='appbar';e.setAttribute('role','status');document.body.append(e);}e.dataset.k=id;e.innerHTML=`<span>${T(text)}</span><div>${acts.map(a=>`<button type="button" class="btn ${a[2]||''}" data-act="${a[0]}">${T(a[1])}</button>`).join('')}</div>`;e.hidden=false;}
const hide=id=>{const e=document.getElementById('appbar');if(e&&(!id||e.dataset.k===id))e.hidden=true;};
/* after Later a small sign stays in the header, because this page still calculates with the old version */
function offer(w){wait=w;if(U().tools)U().tools();bar('upd','A new version of the tool is ready. Your project is saved first.',[['updlater','Later'],['updnow','Update now','pri']]);}
if(WEB&&'serviceWorker'in nav&&(location.protocol==='https:'||/^(localhost|127\.0\.0\.1)$/.test(location.hostname)))addEventListener('load',()=>{
 nav.serviceWorker.register('sw.js',{updateViaCache:'none'}).then(r=>{const had=!!nav.serviceWorker.controller;reg=r;
  if(r.waiting&&had)offer(r.waiting);
  r.addEventListener('updatefound',()=>{const w=r.installing;if(w)w.addEventListener('statechange',()=>{if(w.state==='installed'&&nav.serviceWorker.controller)offer(w);if(w.state==='redundant'&&w!==wait&&!going&&again<12){again++;clearTimeout(r._t);r._t=setTimeout(()=>r.update().catch(()=>{}),6e5);}if(w.state==='activated'&&!had&&!going){ready=true;const say=()=>document.getElementById('toast').textContent||document.querySelector('#appbar:not([hidden])')?setTimeout(say,1500):U().toast(T('Ready. The tool now also works without internet.'));say();}});});
  let last=Date.now();document.addEventListener('visibilitychange',()=>{if(!document.hidden&&Date.now()-last>36e5){last=Date.now();r.update().catch(()=>{});}});}).catch(()=>{});
 nav.serviceWorker.ready.then(()=>{ready=true;}).catch(()=>{});
 nav.serviceWorker.addEventListener('controllerchange',()=>{if(going)location.reload();});});
addEventListener('offline',()=>{if(U())bar('off',ready?'No internet. The tool and your projects still work.':'No internet. Keep this page open: the tool is not stored on this device yet.',[['offok','OK']]);});
addEventListener('online',()=>hide('off'));
addEventListener('beforeinstallprompt',e=>{e.preventDefault();ask=e;});
addEventListener('appinstalled',()=>{ask=null;if(U())U().toast(T('Installed. Open it from your home screen.'));});
function install(){if(ask){const e=ask;ask=null;e.prompt();return;}
 const s=IOS?['Open this page in Safari.','Press the Share button.','Choose "Add to Home Screen".','If you see "Open as Web App", keep it on. Then press Add.']:AND?['Open this page in Chrome.','Press the menu with three dots.','Choose "Install app" or "Add to Home screen".']:['Open this page in Chrome or Edge.','Press the install button at the right end of the address bar.','Press Install.'];
 U().dlg('Install the app',`<ol style="margin:0 0 12px;padding-inline-start:20px">${s.map(x=>`<li style="margin-bottom:6px">${T(x)}</li>`).join('')}</ol>${U().note('info',T('Projects saved in the browser may not appear in the installed app. Make a backup file first, then open it in the app.'))}<div class="bar-row">${U().btn('backup','Back up all projects',{i:'dl'})}</div>`);}
/* ---- sharing ---- */
const canFile=f=>{try{return !!(nav.canShare&&nav.canShare({files:[f]}));}catch(e){return false;}};
/* in the installed iPhone app a normal download can open a dead page, so the share sheet is used */
function save(name,blob){if(!(IOS&&standalone()))return false;const f=new File([blob],name,{type:blob.type||'application/octet-stream'});if(!canFile(f))return false;nav.share({files:[f]}).catch(()=>{});return true;}
function shareFile(name,blob,dl){const f=new File([blob],name,{type:blob.type.split(';')[0]});if((IOS||AND)&&canFile(f))nav.share({files:[f],title:name}).catch(e=>{if(e&&e.name==='NotAllowedError'){held=f;U().dlg('Your file is ready',`<p>${T('Press Send and choose WhatsApp, email or Files.')}</p>`,`${U().btn('close','Cancel')}${U().btn('shheld','Send',{i:'share',c:'pri'})}`);}else if(e&&e.name!=='AbortError')dl(name,blob);});else dl(name,blob);}
function shareLink(url){U().dlg('Share this design by link',`<p>${T('The link contains the design. Anyone who has the link can read it:')}</p><ul class="pl"><li>${T('the project name')}</li><li>${T('all design inputs: liquid, sizes, temperatures, place, pump, pipes, instruments')}</li><li>${T('the main results')}</li></ul><p>${T('Left out on purpose:')}</p><ul class="pl">${U().linkOut.map(x=>`<li>${T(x)}</li>`).join('')}</ul><p>${T('To send everything, export the project file. Do not post the link in public.')}</p><div class="f"><label for="shu">${T('Link')}</label><input id="shu" dir="ltr" readonly value="${U().esc(url)}"></div>`,`${U().btn('close','Cancel')}${nav.share?U().btn('shsend','Send',{i:'share'}):''}${U().btn('shcopy','Copy link',{c:'pri'})}`);return shorten();}
/* the window opens at once with the long link; the short one takes its place a moment later. LONG: some mail and chat programs cut a longer link */
const LONG=2000;
function shorten(){const e=document.getElementById('shu');if(!e||!A().shortUrl)return Promise.resolve();const u=e.value;return A().shortUrl(u).then(s=>{if(document.getElementById('shu')!==e)return;if(s!==u){e.value=s;const a=encodeURIComponent(u),b=encodeURIComponent(s);document.querySelectorAll('#dlg a[href]').forEach(x=>{const h=x.getAttribute('href');if(h.includes(a))x.setAttribute('href',h.replace(a,b));});}
 if(s.length>LONG){const d=document.createElement('div');d.id='shlong';d.innerHTML=U().note('warn',`${T('This link is long. Some mail and chat programs cut a long link, and then it does not open. Send the project file instead.')} (${s.length})`)+`<div class="bar-row">${U().btn('export','Project file',{i:'dl'})}</div>`;const p=e.closest('.f')||e;p.after(d);}});}
APP.pwa={shorten,LONG,status:st,install,bar,hide,save,shareFile,shareLink,offer,WEB,A:{
 install,updnow(){if(U().save()===false)return U().toast(T('This browser cannot store your project. Export it as a file first, then update.'));going=true;const w=reg&&reg.waiting||wait;if(w&&w.state==='installed')w.postMessage('skip');else location.reload();},updlater(){hide('upd');},offok(){hide('off');},
 shheld(){document.getElementById('dlg').close();if(held)nav.share({files:[held]}).catch(()=>{});held=null;},
 shsend(){const u=document.getElementById('shu').value;nav.share({title:A().S.name,url:u}).then(()=>document.getElementById('dlg').close()).catch(()=>{});}}};
})();
