import {resolution,qualityOrder} from './resolution.js'
const origins=new Map()
function stationKey(value){
 try{
  const token=new URL(value).searchParams.get('stream_tv')
  if(token){
   const inner=new URL(atob(token.replaceAll('-','+').replaceAll('_','/')))
   return inner.origin+inner.pathname
  }
 }catch{}
 return value
}
function remember(value,page){
 const key=stationKey(value)
 if(!origins.has(key))origins.set(key,new Set())
 origins.get(key).add(page)
}
async function destination(vm,url){
 if(candidate(url))return url
 try{
  const res=await vm.exec('curl',['-sSIL','--max-time','12','--max-redirs','6','--proto','=https','--proto-redir','=https','-o','/dev/null','-w','%{url_effective}','--',url])
  const final=new URL(res.stdout)
  if(res.exitCode===0&&final.protocol==='https:'&&!final.username&&!final.password)return final.href
 }catch{}
 return url
}
function discover(html,url){
 const root=new URL(url),found=new Map()
 for(const m of html.matchAll(/<a\b[^>]*?\shref=["']([^"']+)["']/ig)){
  try{
   const u=new URL(m[1].replace(/&(?:amp|#38|#x26);/gi,'&'),root)
   if(u.username||u.password||u.port!==root.port||!['http:','https:'].includes(u.protocol))continue
   if(u.hostname.replace(/^www\./,'')!==root.hostname.replace(/^www\./,''))continue
   u.host=root.host;u.protocol=root.protocol;u.hash=''
   const stream=/\/stream(?:\.html)?\/?$/i.test(u.pathname)&&(u.searchParams.has('event')||u.searchParams.has('id'))
   if(!stream&&!/\.php$/i.test(u.pathname))continue
   const key=new URL(u)
   if(stream){if(key.searchParams.get('server')==='1')key.searchParams.delete('server');key.searchParams.sort()}
   if(key.href!==root.href&&!found.has(key.href))found.set(key.href,u.href)
  }catch{}
 }
 return [...found.values()]
}
const sizes=new Map()
const results=urls=>Array.from(urls,u=>({url:u,sources:[...(origins.get(stationKey(u))||[])],...sizes.get(u)})).sort(qualityOrder)
async function measure(u,text,read){
 try{sizes.set(u,await resolution(text,u,read))}catch(e){console.warn('FFprobe',e.message)}
}
import {boot,command} from './engine.js'
import {gateway} from './config.js'
const progress=progress=>postMessage({progress})
function candidate(value){
 try{
  const u=new URL(value)
  return u.protocol==='https:'&&!u.username&&!u.password&&(/\.m3u8(?:$|[?#])/i.test(value)||u.searchParams.has('stream_tv'))
 }catch{return false}
}
function timing(u){
 try{
 const raw=new URL(u).searchParams.get('stream_tv')
 const decoded=raw?atob(raw.replaceAll('-','+').replaceAll('_','/')):u
 const q=new URL(decoded).searchParams
 return Number(q.get('e')||q.get('expires'))*1000||Infinity
 }catch{return Infinity}
}
async function inspect(vm,url){
 const r=await vm.exec('sh',['-c','rm -f /tmp/net.json; '+command,'sh',url])
 const log=await vm.exec('sh',['-c',String.raw`grep -Ei 'm3u8|stream_tv=' /tmp/net.json | head -c 4000000`])
 const links=new Set()
 for(const line of log.stdout.split('\n')){
  try{const u=JSON.parse(line.trim().replace(/,$/,'')).params?.url;if(candidate(u))links.add(u)}catch{}
 }
 for(const match of r.stdout.matchAll(/https:\/\/[^\s"'<>]+/g)){
  const u=match[0].replaceAll('&amp;','&');if(candidate(u))links.add(u)
 }
 return {links,html:r.stdout}
}
async function valid(vm,url){
 const res=await vm.exec('sh',['-c','curl -fsSL --proto "=https" --proto-redir "=https" --max-time 15 --max-filesize 3000000 "$1" | head -c 65536','sh',url])
 const ok=res.stdout.trimStart().startsWith('#EXTM3U')&&/#EXT(INF:|-X-STREAM-INF:)/.test(res.stdout)
 if(ok)await measure(url,res.stdout,async (segment,limit=524288)=>{
  const r=await vm.exec('sh',['-c','curl -fsSL --proto "=https" --proto-redir "=https" --max-time 18 --range "0-$2" -- "$1" | head -c "$3"','sh',segment,String(limit-1),String(limit)],{encoding:'buffer'})
  return r.stdout
 })
 return ok
}
async function direct(url){
 const parents=new Map([[url,url]])
 const queue=[url],visited=new Set(),rows=[]
 for(let i=0;i<queue.length&&i<48;i++){
  const u=queue[i];if(visited.has(u))continue
  visited.add(u)
  progress(Math.round(5+90*(i+1)/queue.length))
  try{
   const r=await fetch(u,{credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(15000)})
   if(!r.ok||Number(r.headers.get('content-length'))>4000000)continue
   const text=await r.text()
   if(text.trimStart().startsWith('#EXTM3U')&&/#EXT(INF:|-X-STREAM-INF:)/.test(text)){await measure(r.url,text,async (seg,limit=524288)=>{
     const resp=await fetch(seg,{headers:{Range:'bytes=0-'+(limit-1)},credentials:'omit',signal:AbortSignal.timeout(18000)})
     if(!resp.ok)throw Error('HTTP')
     const reader=resp.body.getReader(),buf=new Uint8Array(limit)
     let pos=0
     try{while(pos<buf.length){const {done,value}=await reader.read();if(done)break
      const chunk=value.subarray(0,buf.length-pos);buf.set(chunk,pos);pos+=chunk.length}}
     finally{reader.cancel()}
     return buf.subarray(0,pos)
    })
    remember(r.url,parents.get(u)||url);rows.push(r.url);continue}
   for(const m of text.matchAll(/<(iframe|source|video|a)\b[^>]*?\s(?:src|href)=["']([^"']+)["']/ig)){
    try{const x=new URL(m[2].replaceAll('&amp;','&'),r.url)
     if(x.protocol!=='https:'||x.username||x.password)continue
     if(m[1].toLowerCase()==='iframe'||candidate(x.href)||(x.origin===new URL(url).origin&&/\.php$/i.test(x.pathname))){
      if(!parents.has(x.href))parents.set(x.href,candidate(x.href)?u:x.href)
      queue.push(x.href)
     }
    }catch{}
   }
  }catch{}
 }
 if(!rows.length)postMessage({error:'No accessible resources',note:'Sense resultats.'})
 else postMessage({rows:results(new Set(rows)),delay:Math.max(300000,Math.min(4*3600000,...rows.map(u=>timing(u)-Date.now()-900000)))})
}
async function start({url,endpoint}){
 const relay=endpoint||gateway
 if(!relay)return direct(url)
 if(!relay.startsWith('wss://'))throw Error('WSS')
 const vm=await boot(relay,progress)
 url=await destination(vm,url)
 const pages=[url],rows=new Map(),seen=new Set()
 for(let i=0;i<pages.length;i++){
  const current=pages[i]
  const {links,html}=candidate(current)?{links:[current],html:''}:await inspect(vm,current)
  if(!i&&!candidate(current)&&!(/\/stream(?:\.html)?\/?$/i.test(new URL(url).pathname))){
   pages.push(...discover(html,url))
  }
  for(const u of links){
   if(timing(u)<=Date.now())continue
   const key=stationKey(u)
   if(rows.has(key)){
    remember(u,current)
   }else{
    if(seen.has(u))continue
    seen.add(u)
    if(!await valid(vm,u))continue
    remember(u,current)
    rows.set(key,u)
   }
   if(pages.length>1)postMessage({partial:results(rows.values())})
  }
  progress(60+Math.round(39*(i+1)/pages.length))
 }
 const list=[...rows.values()]
 const delay=Math.max(300000,Math.min(4*3600000,...list.map(u=>timing(u)-Date.now()-900000)))
 postMessage({rows:results(list),delay})
}
onmessage=e=>start(e.data).catch(err=>postMessage({error:String(err)}))
