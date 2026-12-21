/* Atomic application releases. Never cache document API responses. */
const PREFIX='asea-report-transfer-assets-', ROOT=new URL('./',self.location.href);
const current=PREFIX+'__REPORT_TRANSFER_RELEASE__';
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const response=await fetch(new URL('release.json',ROOT),{cache:'no-store'}),release=await response.json();
  if(current!==PREFIX+release.release)throw Error('Release changed; retry update');
  const cache=await caches.open(current);
  for(const file of Object.keys(release.files)) {
    const url=new URL(file,ROOT),asset=await fetch(url,{cache:'reload'});
    if(!asset.ok)throw Error('Missing release asset: '+file);
    const hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',await asset.clone().arrayBuffer()))].map(v=>v.toString(16).padStart(2,'0')).join('');
    if(hash!==release.files[file])throw Error('Release changed during update: '+file);
    await cache.put(url,asset);
  }
  await cache.put(new URL('release.json',ROOT),new Response(JSON.stringify(release),{headers:{'Content-Type':'application/json'}}));
})()));
self.addEventListener('message',event=>{if(event.data==='activate-release')self.skipWaiting();});
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for(const name of await caches.keys())if(name.startsWith(PREFIX)&&name!==current)await caches.delete(name);
  await self.clients.claim();
})()));
self.addEventListener('fetch',event=>{
  const url=new URL(event.request.url);
  if(event.request.method!=='GET')return;
  const own=url.origin===ROOT.origin&&url.pathname.startsWith(ROOT.pathname);
  const runtime=url.origin==='https://cdn.jsdelivr.net'&&(/^\/pyodide\/v0\.29\.0\/full\//.test(url.pathname)||/^\/npm\/pdfjs-dist@4\.10\.38\//.test(url.pathname));
  if(!own&&!runtime)return;
  event.respondWith((async()=>{
      const cache=current?await caches.open(current):null;
    const key=own&&url.pathname===ROOT.pathname?new URL('index.html',ROOT).href:event.request;
    const saved=cache&&await cache.match(key);if(saved)return saved;
    const response=await fetch(event.request);
    if(runtime&&response.ok&&cache)await cache.put(event.request,response.clone());
    return response;
  })());
});
