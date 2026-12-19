import {resolution} from './resolution.js'
const sizes=new Map()
const results=urls=>Array.from(urls,u=>({url:u,size:sizes.get(u)||''}))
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
 if(ok)await measure(url,res.stdout,async segment=>{
  const r=await vm.exec('sh',['-c','curl -fsSL --proto "=https" --proto-redir "=https" --max-time 18 --range 0-524287 -- "$1" | head -c 524288','sh',segment],{encoding:'buffer'})
  return r.stdout
 })
 return ok
}
async function direct(url){
 const queue=[url],visited=new Set(),rows=[]
 for(let i=0;i<queue.length&&i<48;i++){
  const u=queue[i];if(visited.has(u))continue
  visited.add(u)
  progress(Math.round(5+90*(i+1)/queue.length))
  try{
   const r=await fetch(u,{credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(15000)})
   if(!r.ok||Number(r.headers.get('content-length'))>4000000)continue
   const text=await r.text()
   if(text.trimStart().startsWith('#EXTM3U')&&/#EXT(INF:|-X-STREAM-INF:)/.test(text)){await measure(r.url,text,async seg=>{
     const resp=await fetch(seg,{headers:{Range:'bytes=0-524287'},credentials:'omit',signal:AbortSignal.timeout(18000)})
     if(!resp.ok)throw Error('HTTP')
     const reader=resp.body.getReader(),buf=new Uint8Array(524288)
     let pos=0
     try{while(pos<buf.length){const {done,value}=await reader.read();if(done)break
      const chunk=value.subarray(0,buf.length-pos);buf.set(chunk,pos);pos+=chunk.length}}
     finally{reader.cancel()}
     return buf.subarray(0,pos)
    })
    rows.push(r.url);continue}
   for(const m of text.matchAll(/<(iframe|source|video|a)\b[^>]*?\s(?:src|href)=["']([^"']+)["']/ig)){
    try{const x=new URL(m[2].replaceAll('&amp;','&'),r.url)
     if(x.protocol!=='https:'||x.username||x.password)continue
     if(m[1].toLowerCase()==='iframe'||candidate(x.href)||(x.origin===new URL(url).origin&&/\.php$/i.test(x.pathname)))queue.push(x.href)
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
 const pages=[url],rows=new Map(),seen=new Set()
 for(let i=0;i<pages.length;i++){
  const current=pages[i]
  const {links,html}=candidate(current)?{links:[current],html:''}:await inspect(vm,current)
  if(!i){
   for(const m of html.matchAll(/<a\b[^>]*?\shref=["']([^"']+)["']/ig)){
    try{const u=new URL(m[1],url);u.hash=''
     if(u.origin===new URL(url).origin&&!u.username&&!u.password&&/\.php$/i.test(u.pathname)&&!pages.includes(u.href)&&pages.length<33)pages.push(u.href)
    }catch{}
   }
  }
  for(const u of links){
   if(seen.has(u)||seen.size>=90||timing(u)<=Date.now())continue
   seen.add(u)
   if(await valid(vm,u)){
    let key=u
    try{const enc=new URL(u).searchParams.get('stream_tv')
     if(enc){const inner=new URL(atob(enc.replaceAll('-','+').replaceAll('_','/')));key=inner.origin+inner.pathname}
    }catch{}
    rows.set(key,u)
    if(pages.length>1)postMessage({partial:results(rows.values())})
   }
  }
  progress(60+Math.round(39*(i+1)/pages.length))
 }
 const list=[...rows.values()]
 const delay=Math.max(300000,Math.min(4*3600000,...list.map(u=>timing(u)-Date.now()-900000)))
 postMessage({rows:results(list),delay})
}
onmessage=e=>start(e.data).catch(err=>postMessage({error:String(err)}))
