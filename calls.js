// Звонки один на один: WebRTC, сигналы идут через WebSocket сайта
const Call=(()=>{
 let pc,stream,box,id,peer,video,timer,queue=[],offer;
 const sig=d=>Call.send({type:'call',to:peer,data:{id,...d}});
 const $=s=>box.querySelector(s);
 function ui(text,incoming){
  if(!box){box=document.createElement('div');box.className='call';
   box.innerHTML='<video class="far" autoplay playsinline></video><video class="near" autoplay playsinline muted></video><div class="ci"><b></b><span></span></div><div class="cb"><button data-a="yes">Ответить</button><button data-a="mic">Микрофон</button><button data-a="cam">Камера</button><button data-a="end">Сбросить</button></div>';
   document.body.append(box);
   box.onclick=e=>{const a=e.target.dataset.a;
    if(a=='end')end(true);
    if(a=='yes')accept();
    if(a=='mic'||a=='cam'){const t=stream&&stream.getTracks().find(t=>t.kind==(a=='mic'?'audio':'video'));if(t){t.enabled=!t.enabled;e.target.classList.toggle('off',!t.enabled)}}}}
  $('b').textContent=peer;$('span').textContent=text;
  $('[data-a=yes]').hidden=!incoming;$('[data-a=mic]').hidden=$('[data-a=cam]').hidden=!!incoming;
  if(!video)$('[data-a=cam]').hidden=true;
 }
 async function setup(){
  const mine=id;
  const s=await navigator.mediaDevices.getUserMedia({audio:true,video:video?{facingMode:'user'}:false});
  if(mine!==id){s.getTracks().forEach(t=>t.stop());throw 0}
  stream=s;$('.near').srcObject=s;
  pc=new RTCPeerConnection({iceServers:[{urls:'stun:stun.l.google.com:19302'}]});
  s.getTracks().forEach(t=>pc.addTrack(t,s));
  pc.onicecandidate=e=>e.candidate&&sig({t:'ice',c:e.candidate});
  pc.ontrack=e=>{$('.far').srcObject=e.streams[0];$('.far').play().catch(()=>{})};
  pc.onconnectionstatechange=()=>{if(!pc)return;const c=pc.connectionState;
   if(c=='connected'){clearTimeout(timer);$('span').textContent='Идёт разговор'}
   if(c=='failed')fail('Не удалось соединиться через эту сеть')};
 }
 const flush=async()=>{for(const c of queue.splice(0))await pc.addIceCandidate(c).catch(()=>{})};
 function fail(text){sig({t:'end'});end(false,text)}
 const mediaError=e=>{if(e!==0)fail('Нет доступа к микрофону или камере')};
 async function start(to,v){
  if(id)return;peer=to;video=v;id=Math.random().toString(36).slice(2);ui('Вызов…');
  timer=setTimeout(()=>fail('Не отвечает'),40000);
  try{await setup();await pc.setLocalDescription(await pc.createOffer());sig({t:'offer',sdp:pc.localDescription,video:v})}catch(e){mediaError(e)}
 }
 async function accept(){
  ui('Соединяем…');clearTimeout(timer);timer=setTimeout(()=>fail('Не удалось соединиться'),30000);
  try{await setup();await pc.setRemoteDescription(offer);await flush();await pc.setLocalDescription(await pc.createAnswer());sig({t:'answer',sdp:pc.localDescription})}catch(e){mediaError(e)}
 }
 function end(tell,text){
  if(!id)return;if(tell)sig({t:'end'});
  clearTimeout(timer);if(pc)pc.close();if(stream)stream.getTracks().forEach(t=>t.stop());
  pc=stream=offer=id=null;queue=[];
  const old=box;box=null;if(!old)return;
  if(text){old.querySelector('span').textContent=text;old.querySelector('.cb').remove();setTimeout(()=>old.remove(),2500)}else old.remove();
 }
 async function on({from,data:d}){
  if(d.t=='offer'){
   if(id){Call.send({type:'call',to:from,data:{id:d.id,t:'busy'}});return}
   peer=from;id=d.id;video=!!d.video;offer=d.sdp;ui(video?'Видеозвонок':'Звонит',true);
   timer=setTimeout(()=>end(false),40000);navigator.vibrate&&navigator.vibrate([400,200,400]);return}
  if(d.id!==id)return;
  if(d.t=='answer'&&pc){await pc.setRemoteDescription(d.sdp);await flush()}
  else if(d.t=='ice'){queue.push(d.c);if(pc&&pc.remoteDescription)await flush()}
  else if(d.t=='end')end(false,'Звонок завершён');
  else if(d.t=='busy')end(false,'Занято');
  else if(d.t=='offline')end(false,'Сейчас не в сети');
  else if(d.t=='taken')end(false);
 }
 addEventListener('pagehide',()=>end(true));
 return{start,on,send:()=>{}};
})();
