const prefix='url-crawler:'+self.registration.scope+':',key=prefix+'v8-sources'
const files=['style.css','./','index.html','manifest.webmanifest','192.png','512.png','app.js','worker.js','resolution.js','engine.js','config.js']
self.oninstall=e=>e.waitUntil(caches.open(key).then(c=>c.addAll(files)).then(()=>self.skipWaiting()))
self.onactivate=e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith(prefix)&&k!==key).map(k=>caches.delete(k)))).then(()=>clients.claim()))
const channel=new BroadcastChannel('transfer:'+self.registration.scope)
async function transfer(req,c){
 channel.postMessage(null)
 try{
  const r=await fetch(req)
  if(!r.ok||!r.body)return r
  const [a,b]=r.body.tee()
  const save=c.put(req,new Response(a,{headers:r.headers,status:r.status})).catch(()=>{})
  const reader=b.getReader()
  const total=r.headers.has('content-encoding')?0:Number(r.headers.get('content-length'))
  let count=0,last=0
  while(true){
   const {done,value}=await reader.read()
   if(done)break
   count+=value.length
   if(total&&performance.now()-last>60){last=performance.now();channel.postMessage(Math.min(count/total,1))}
  }
  await save
  return (await c.match(req))||fetch(req)
 }finally{channel.postMessage(-1)}
}
self.onfetch=e=>{
 const u=e.request.url
 if(e.request.method!=='GET')return
 if(u.startsWith('https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/esm/')||u.startsWith('https://cdn.jsdelivr.net/npm/unkernel@0.3.0-261211-8c60aa6/dist/')){
  e.respondWith((async()=>{const c=await caches.open(key),hit=await c.match(e.request);if(hit)return hit
  return transfer(e.request,c)})());return
 }
 if(!u.startsWith(self.registration.scope))return
 const path=u.slice(self.registration.scope.length)
 if(!files.includes(path)&&path!==''&&!/^(os|lib)-[0-9]{2}$/.test(path))return
 e.respondWith((async()=>{
  const cache=await caches.open(key),hit=await cache.match(e.request)
  if(hit&&path!=='config.js')return hit
  if(!files.includes(path)&&path!=='')return transfer(e.request,cache)
  try{const r=await fetch(e.request);if(r.status===200)await cache.put(e.request,r.clone()).catch(()=>{});return r}
  catch(err){if(hit)return hit;throw err}
 })())
}
