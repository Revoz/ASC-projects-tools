/* offline copy of the tool. One version is one cache, and the page inside it must carry the same build number as this file:
   the server can hand out the new sw.js some minutes before the new page. Without this check the old page would be stored under the new name and stay for ever */
const B='850f99d7476a',V='asc-tool-'+B,FILES=['index.html','manifest.webmanifest','icon-192.png','icon-512.png','icon-maskable-512.png','apple-touch-icon.png'];
async function fill(){const all=await Promise.all(FILES.map(f=>fetch(new Request(f,{cache:'reload'}))));if(all.some(r=>!r.ok))throw Error('file missing');
 const page=await all[0].clone().text();if(!page.includes('<meta name="build" content="'+B+'">'))throw Error('the page is not this build yet');
 const c=await caches.open(V);await Promise.all(FILES.map((f,i)=>c.put(f,all[i])));}
/* a failed install keeps the old worker and the old copy. pwa.js asks again later */
self.addEventListener('install',e=>e.waitUntil(fill()));
self.addEventListener('message',e=>{if(e.data==='skip')self.skipWaiting();});
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('asc-tool-')&&x!==V&&x!=='asc-tool-vault').map(x=>caches.delete(x)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{const q=e.request,u=new URL(q.url),root=new URL('./',self.location).pathname;
 if(q.method!=='GET'||u.origin!==location.origin||!u.pathname.startsWith(root))return;const f=u.pathname.slice(root.length);
 /* the encrypted recipe file: newest first, last copy without internet */
 if(f==='vault.json'){e.respondWith(caches.open('asc-tool-vault').then(c=>fetch(q).then(r=>{if(r.ok)c.put('vault.json',r.clone());else if(r.status===404)c.delete('vault.json');return r;}).catch(()=>c.match('vault.json').then(r=>r||Response.error()))));return;}
 /* old address of the phone page. The browser keeps the part after # */
 if(f==='mobile.html'){e.respondWith(Response.redirect(root+'index.html',302));return;}
 if(f===''||FILES.includes(f))e.respondWith(caches.open(V).then(c=>c.match(f||'index.html')).then(r=>r||fetch(q)));});
