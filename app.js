const $=s=>document.querySelector(s),bar=$('progress'),entry=$('#url'),link=$('a')
const endpoint=''
const net=document.querySelector('#network')
if('BroadcastChannel' in window){
 const channel=new BroadcastChannel('transfer:'+new URL('./',location.href).href)
 channel.onmessage=({data:v})=>{
  net.hidden=v===-1
  if(v===null)net.removeAttribute('value')
  else if(v>=0)net.value=v
 }
}
let worker,runId=0,timer,source,installEvent
if('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(console.warn)
addEventListener('beforeinstallprompt',e=>{e.preventDefault();installEvent=e;$('#install').hidden=false})
$('#install').onclick=async()=>{await installEvent.prompt();$('#install').hidden=true}
addEventListener('pageshow',()=>entry.value='')
function sourceLabel(href){
 const u=new URL(href)
 const path=u.pathname.split('/').pop().replace(/\.(php|html)$/i,'').replaceAll('-',' ')
 const name=u.searchParams.get('event')||(u.searchParams.get('id')?'ID '+u.searchParams.get('id'):path)
 const server=u.searchParams.get('server')
 return [u.hostname,name&&name[0].toUpperCase()+name.slice(1),server&&'S'+server].filter(Boolean).join(' · ').replace(/[\u0000-\u001f\u007f]/g,' ').slice(0,200)
}
function render(rows){
 const lines=['#EXTM3U'];$('main').replaceChildren()
 const num=n=>n.toLocaleString('ca-ES',{maximumFractionDigits:2,useGrouping:false})
 rows.forEach(({url:u,sources=[],w,h,fps,bitrate,master,peak,estimated},i)=>{
  const rate=bitrate>=1000000?num(bitrate/1000000)+' Mb/s':Math.round(bitrate/1000)+' kb/s'
  const size=(master?'màx. ':'')+[w&&h?w+'×'+h:'—',fps?num(fps)+' FPS':'— FPS',
   bitrate?(estimated?'≈':peak?'pic ':'')+rate:'— kb/s'].join(' · ')
  const refs=document.createElement('nav')
  const names=[]
  for(const href of sources){
   if(!/^https:\/\//i.test(href))continue
   const a=document.createElement('a')
   a.href=href;a.target='_blank';a.rel='noopener noreferrer'
   a.textContent=sourceLabel(href);a.title=href
   names.push(a.textContent);refs.append(a)
  }
  lines.push('#EXTINF:-1,'+(names.join(' / ')||'URL '+(i+1))+' · '+size,u)
  const s=document.createElement('section')
  s.innerHTML='<input readonly aria-label="URL"><button aria-label="Copia">⧉</button>'
  s.firstChild.value=u
  const label=document.createElement('span')
  label.textContent=size||'—'
  s.insertBefore(label,s.lastChild)
  s.lastChild.onclick=async function(){s.firstChild.select();try{await navigator.clipboard.writeText(u);this.textContent='✓'}catch{}}
  const item=document.createElement('div');item.append(refs,s);$('main').append(item)
 })
 if(link.hasAttribute('href')) URL.revokeObjectURL(link.href)
 link.hidden=!rows.length
 if(rows.length)link.href=URL.createObjectURL(new Blob([lines.join('\n')+'\n'],{type:'audio/x-mpegurl'}))
}
function run(url,auto=false){
 clearTimeout(timer);worker?.terminate()
 const id=++runId
 if(!auto)render([])
 $('p').textContent='';bar.hidden=false;bar.value=2
 worker=new Worker('./worker.js',{type:'module'})
 const end=(msg='')=>{
  if(id!==runId)return
  worker.terminate();bar.hidden=true;net.hidden=true;$('p').textContent=msg
  if(msg&&auto)timer=setTimeout(()=>run(url,true),300000)
 }
 worker.onerror=e=>{console.error(e);end('Error local.')}
 worker.onmessage=({data:m})=>{
  if(id!==runId)return
  if(m.partial){render(m.partial);return}
  if(m.progress){bar.value=m.progress;return}
  if(m.error){console.error(m.error);end(m.note||'No disponible.');return}
  if(!m.rows.length){end('Sense resultats.');return}
  render(m.rows);end()
  timer=setTimeout(()=>run(url,true),m.delay)
 }
 worker.postMessage({url,endpoint})
}
$('form').onsubmit=e=>{
 e.preventDefault();const u=new URL(entry.value)
 if(u.protocol!=='https:'||u.username||u.password)return
 source=u.href;entry.value='';run(source)
}
