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
function render(rows){
 const lines=['#EXTM3U'];$('main').replaceChildren()
 rows.forEach(({url:u,size},i)=>{
  lines.push('#EXTINF:-1,URL '+(i+1)+(size?' · '+size:''),u)
  const s=document.createElement('section')
  s.innerHTML='<input readonly aria-label="URL"><button aria-label="Copia">⧉</button>'
  s.firstChild.value=u
  const label=document.createElement('span')
  label.textContent=size||'—'
  s.insertBefore(label,s.lastChild)
  s.lastChild.onclick=async function(){s.firstChild.select();try{await navigator.clipboard.writeText(u);this.textContent='✓'}catch{}}
  $('main').append(s)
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
