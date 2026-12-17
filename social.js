// Истории, кружки и общие помощники для сообществ
const h=(t,c,x)=>{const e=document.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;return e};

// ───────── Кружки (видеосообщения) ─────────
function circleEl(c){
 if(c.gone)return h('div','circ gone','Кружок удалён (хранятся последние)');
 const d=h('button','circ');d.type='button';d.setAttribute('aria-label','Кружок: нажми, чтобы включить звук');
 const v=document.createElement('video');v.src=c.v;v.muted=true;v.loop=true;v.autoplay=true;v.playsInline=true;v.setAttribute('playsinline','');
 d.append(v,h('span','ct',fmtDur(c.d)));
 const mute=()=>{v.muted=true;v.loop=true;d.classList.remove('snd');v.play().catch(()=>{})};
 d.onclick=()=>{if(v.muted){document.querySelectorAll('.circ.snd').forEach(x=>x.click());v.muted=false;v.loop=false;v.currentTime=0;v.play();d.classList.add('snd')}else mute()};
 v.onended=mute;return d}
async function recordCircle(cb){
 if(!navigator.mediaDevices||!window.MediaRecorder)return alert('Этот браузер не умеет записывать видео');
 let st;try{st=await navigator.mediaDevices.getUserMedia({video:{facingMode:'user',width:{ideal:240},height:{ideal:240},aspectRatio:1},audio:true})}
 catch{return alert('Нужен доступ к камере и микрофону')}
 const MAXS=12,mime=['video/webm;codecs=vp8,opus','video/webm','video/mp4'].find(m=>MediaRecorder.isTypeSupported(m))||'';
 const ov=h('div','rec-ov');ov.innerHTML='<div class="rec"><div class="rv"><video muted playsinline></video><svg class="rr" viewBox="0 0 100 100"><circle cx="50" cy="50" r="48"/></svg></div><b class="rt">0:00</b><p>До '+MAXS+' секунд</p><div class="ra"><button type="button" class="btn ghost" data-a="c">Отмена</button><button type="button" class="btn" data-a="s">Отправить</button></div></div>';
 document.body.append(ov);const vid=ov.querySelector('video');vid.srcObject=st;vid.play();
 const rec=new MediaRecorder(st,{...(mime?{mimeType:mime}:{}),videoBitsPerSecond:280000,audioBitsPerSecond:32000}),chunks=[],t0=Date.now();let go=false;
 rec.ondataavailable=e=>e.data.size&&chunks.push(e.data);
 const done=()=>{clearInterval(tm);removeEventListener('keydown',esc);st.getTracks().forEach(t=>t.stop());ov.remove()};
 rec.onstop=()=>{done();if(!go)return;const fr=new FileReader();fr.onload=()=>{const v=String(fr.result);
  if(v.length>750000)return alert('Кружок вышел слишком тяжёлым, запиши покороче');cb({v,d:Math.max(1,Math.round((Date.now()-t0)/1000))})};
  fr.readAsDataURL(new Blob(chunks,{type:(rec.mimeType||'video/webm').split(';')[0]}))};
 const stop=ok=>{go=ok;if(rec.state!='inactive')rec.stop()};
 const esc=e=>{if(e.key=='Escape')stop(false)};addEventListener('keydown',esc);
 const tm=setInterval(()=>{const s=(Date.now()-t0)/1000;ov.querySelector('.rt').textContent=fmtDur(s);ov.querySelector('.rr circle').style.strokeDashoffset=302*(1-Math.min(1,s/MAXS));if(s>=MAXS)stop(true)},100);
 ov.querySelector('[data-a=c]').onclick=()=>stop(false);ov.querySelector('[data-a=s]').onclick=()=>{if(Date.now()-t0>800)stop(true)};
 rec.start(250)}
function addCircleBtn(form,cb){const b=h('button','cbtn');b.type='button';b.title='Записать кружок';b.setAttribute('aria-label','Записать кружок');
 b.innerHTML='<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3.2" fill="currentColor"/></svg>';
 b.onclick=()=>recordCircle(cb);form.insertBefore(b,form.querySelector('button.btn'))}


// ───────── Съёмка истории с камеры ─────────
async function snapPhoto(cb){
 if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia)return alert('Этот браузер не умеет снимать с камеры (нужен https или localhost)');
 let st=null,front=true;
 const ov=h('div','rec-ov cam-ov');ov.innerHTML='<div class="cam"><video muted playsinline></video></div><div class="cam-c"><button type="button" class="cam-b" data-a="x" aria-label="Закрыть">✕</button><button type="button" class="cam-s" data-a="s" aria-label="Снять"></button><button type="button" class="cam-b" data-a="f" aria-label="Сменить камеру"><svg viewBox="0 0 24 24"><path d="M20 7h-3l-1.5-2h-7L7 7H4a1 1 0 00-1 1v10a1 1 0 001 1h16a1 1 0 001-1V8a1 1 0 00-1-1zM9 13a3 3 0 015-2M15 13a3 3 0 01-5 2"/></svg></button></div>';
 document.body.append(ov);const v=ov.querySelector('video'),q=a=>ov.querySelector('[data-a='+a+']');
 const stop=()=>st&&st.getTracks().forEach(t=>t.stop());
 const close=()=>{stop();removeEventListener('keydown',esc);ov.remove()},esc=e=>e.key=='Escape'&&close();addEventListener('keydown',esc);
 async function start(){stop();
  try{st=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:front?'user':'environment'},width:{ideal:1280},height:{ideal:1280}},audio:false})}
  catch{close();return alert('Нужен доступ к камере')}
  v.srcObject=st;v.style.transform=front?'scaleX(-1)':'';v.play()}
 q('x').onclick=close;q('f').onclick=()=>{front=!front;start()};
 q('s').onclick=()=>{const vw=v.videoWidth,vh=v.videoHeight;if(!vw)return;
  const R=9/16;let sw=vw,sh=vh;if(vw/vh>R)sw=vh*R;else sh=vw/R;const sx=(vw-sw)/2,sy=(vh-sh)/2;
  for(const[W,Q]of[[540,.82],[405,.7],[300,.6]]){const c=document.createElement('canvas');c.width=W;c.height=Math.round(W/R);const x=c.getContext('2d');
   if(front){x.translate(W,0);x.scale(-1,1)}x.drawImage(v,sx,sy,sw,sh,0,0,c.width,c.height);
   const d=c.toDataURL('image/jpeg',Q);if(d.length<=400000){close();return cb(d)}}
  close();alert('Снимок слишком тяжёлый')};
 start()}

// ───────── Истории (живут 24 часа) ─────────
const SBG=['#15191d','#f04a24','#2f6fed','#1f9d6b','#b8791a','#8a4b2f'];
function mountStories(box,getNet){
 let list=[],V=null,seen;try{seen=new Set(JSON.parse(localStorage.getItem('kg_sseen')||'[]'))}catch{seen=new Set()}
 const saveSeen=()=>{try{localStorage.setItem('kg_sseen',JSON.stringify([...seen].slice(-300)))}catch{}};
 const send=o=>getNet().send(o);
 const authors=()=>{const m={};list.forEach(s=>(m[s.name]=m[s.name]||[]).push(s));
  return Object.entries(m).map(([n,l])=>{l.sort((a,b)=>a.ts-b.ts);return{n,l,kg:l[0].kg,un:l.some(s=>!seen.has(s.id)),ts:l[l.length-1].ts}})};
 function item(n,kg,label,ring,fn,plus){const b=h('button','st');b.type='button';const w=h('div','st-r '+ring);w.append(avEl(kg,n,56));
  if(plus){const p=h('i','st-p','+');p.onclick=e=>{e.stopPropagation();create()};w.append(p)}b.append(w,h('span','st-n',label));b.onclick=fn;return b}
 function render(){box.replaceChildren();const A=authors(),me=A.find(a=>a.n==KG.n),rest=A.filter(a=>a.n!=KG.n).sort((a,b)=>b.un-a.un||b.ts-a.ts);
  box.append(item(KG.n,KG.w,'Вы',me?'own':'',()=>me?open(KG.n):create(),true));
  rest.forEach(a=>box.append(item(a.n,a.kg,a.n,a.un?'unseen':'',()=>open(a.n))))}
 const order=()=>{const A=authors();return[...A.filter(a=>a.n==KG.n),...A.filter(a=>a.n!=KG.n).sort((a,b)=>b.un-a.un||b.ts-a.ts)].map(a=>a.n)};
 const open=n=>viewer(order(),n);
 function viewer(names,start){
  let ai=Math.max(0,names.indexOf(start)),si=0,el=0,last=0,raf=0,paused=false,vlOpen=false,hs=0;const DUR=5000,bars=[];
  const items=()=>list.filter(s=>s.name==names[ai]).sort((a,b)=>a.ts-b.ts);
  const ov=h('div','sv-ov');ov.innerHTML='<div class="sv"><div class="sv-bars"></div><div class="sv-h"><span class="sv-a"></span><div class="sv-n"><b></b><br><small></small></div><button type="button" class="sv-x" aria-label="Закрыть">✕</button></div><div class="sv-body"></div><div class="sv-f"></div><button type="button" class="sv-z l" aria-label="Назад"></button><button type="button" class="sv-z r" aria-label="Дальше"></button></div>';
  document.body.append(ov);document.body.style.overflow='hidden';const $=s=>ov.querySelector(s);
  const fu=items().findIndex(s=>!seen.has(s.id));si=names[ai]==KG.n||fu<0?0:fu;
  function close(){cancelAnimationFrame(raf);removeEventListener('keydown',key);ov.remove();document.body.style.overflow='';V=null;render()}
  const next=()=>{si++;if(si>=items().length){ai++;si=0;if(ai>=names.length)return close()}show()};
  const prev=()=>{if(si>0)si--;else if(ai>0){ai--;si=0}show()};
  function key(e){if(e.key=='Escape')close();else if(e.key=='ArrowRight')next();else if(e.key=='ArrowLeft')prev()}
  function foot(s){const f=$('.sv-f');f.replaceChildren();const nl=Object.keys(s.likes||{}).length;
   if(s.name==KG.n){const vl=h('div','sv-vl',s.views&&s.views.length?'Смотрели: '+s.views.join(', '):'Пока никто не смотрел');vl.hidden=!vlOpen;
    const v=h('button','sv-b','👁 '+(s.vc||0));v.type='button';v.onclick=()=>{vlOpen=!vlOpen;vl.hidden=!vlOpen;paused=vlOpen};
    const d=h('button','sv-b','Удалить');d.type='button';d.onclick=()=>confirm('Удалить историю?')&&send({type:'storyDel',id:s.id});
    f.append(vl,v,h('span','sv-lc','♥ '+nl),d)}
   else{const on=Object.hasOwn(s.likes||{},KG.n),l=h('button','sv-b'+(on?' on':''),(on?'♥ ':'♡ ')+nl);l.type='button';l.onclick=()=>send({type:'storyLike',id:s.id});f.append(l)}}
  function loop(ts){raf=requestAnimationFrame(loop);const dt=last?ts-last:0;last=ts;if(!paused)el+=dt;if(bars[si])bars[si].style.width=Math.min(100,el/DUR*100)+'%';if(el>=DUR){cancelAnimationFrame(raf);next()}}
  function show(){cancelAnimationFrame(raf);const its=items(),s=its[si];if(!s)return close();el=0;last=0;paused=false;vlOpen=false;bars.length=0;
   $('.sv-bars').replaceChildren(...its.map((_,i)=>{const b=h('div','sv-s'),f=h('i');f.style.width=i<si?'100%':'0';bars[i]=f;b.append(f);return b}));
   $('.sv-a').replaceChildren(avEl(s.kg,s.name));$('.sv-n b').textContent=s.name+(s.kg?' · '+s.kg+' кг':'');$('.sv-n small').textContent=stamp(s.ts);
   const body=$('.sv-body');body.replaceChildren();
   if(s.img){const i=document.createElement('img');i.src=s.img;i.alt='История';body.append(i);if(s.text)body.append(h('div','sv-cap',s.text))}
   else{const t=h('div','sv-txt',s.text);t.style.background=SBG[s.bg]||SBG[0];body.append(t)}
   foot(s);if(!seen.has(s.id)){seen.add(s.id);saveSeen();if(s.name!=KG.n)send({type:'storyView',id:s.id})}
   raf=requestAnimationFrame(loop)}
  $('.sv-x').onclick=close;
  [['.sv-z.l',prev],['.sv-z.r',next]].forEach(([q,fn])=>{const z=$(q);
   z.onpointerdown=()=>{hs=Date.now();paused=true};z.onpointerup=z.onpointerleave=()=>{if(!vlOpen)paused=false};
   z.onclick=()=>{if(Date.now()-hs<250)fn()}});
  addEventListener('keydown',key);
  V={refresh:id=>{const s=items()[si];if(s&&s.id==id)foot(s)},gone:()=>show()};show()}
 function create(){let img='',bg=0;const m=h('div','sm-ov');
  m.innerHTML='<div class="smd"><h2>Новая история</h2><div class="sc-prev"><img alt="" hidden><div class="sc-t"></div></div><textarea maxlength="200" rows="2" placeholder="Текст истории" aria-label="Текст истории"></textarea><div class="sc-sw"></div><div class="sc-a"><button type="button" class="btn sm" data-a="cam">Камера</button><button type="button" class="btn ghost sm" data-a="ph">Фото</button><button type="button" class="btn ghost sm" data-a="rm" hidden>Убрать</button><span></span><button type="button" class="btn ghost sm" data-a="x">Отмена</button><button type="button" class="btn sm" data-a="ok">Опубликовать</button></div><input type="file" accept="image/*" hidden></div>';
  document.body.append(m);const $=s=>m.querySelector(s),ta=$('textarea'),pv=$('.sc-prev'),pi=$('.sc-prev img'),sw=$('.sc-sw');
  const paint=()=>{pv.style.background=img?'#000':SBG[bg];pi.hidden=!img;if(img)pi.src=img;$('.sc-t').textContent=img?'':ta.value;$('[data-a=rm]').hidden=!img;sw.hidden=!!img;
   sw.querySelectorAll('button').forEach((b,i)=>b.classList.toggle('on',i==bg))};
  SBG.forEach((c,i)=>{const b=h('button');b.type='button';b.style.background=c;b.setAttribute('aria-label','Цвет '+(i+1));b.onclick=()=>{bg=i;paint()};sw.append(b)});
  const close=()=>{removeEventListener('keydown',esc);m.remove()},esc=e=>e.key=='Escape'&&close();addEventListener('keydown',esc);
  ta.oninput=paint;$('[data-a=x]').onclick=close;$('[data-a=cam]').onclick=()=>snapPhoto(d=>{img=d;paint()});$('[data-a=ph]').onclick=()=>$('input[type=file]').click();$('[data-a=rm]').onclick=()=>{img='';paint()};
  $('input[type=file]').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;try{img=await shrink(f);paint()}catch{alert('Не удалось открыть фото')}};
  $('[data-a=ok]').onclick=()=>{const t=ta.value.trim();if(!img&&!t)return;send({type:'storyAdd',img,text:t,bg});close()};paint();ta.focus()}
 return{handle(o){
  if(o.type=='social'){list=o.stories||[];render()}
  else if(o.type=='story'){list.push(o.s);render()}
  else if(o.type=='storyGone'){list=list.filter(s=>s.id!=o.id);render();V&&V.gone(o.id)}
  else if(o.type=='storyViews'||o.type=='storyViewers'||o.type=='storyLikes'){const s=list.find(x=>x.id==o.id);if(!s)return;
   if(o.vc!=null)s.vc=o.vc;if(o.views){s.views=o.views;s.vc=o.views.length}if(o.likes)s.likes=o.likes;V&&V.refresh(s.id)}},render}}

// ───────── Уведомления: новые типы, системные уведомления браузера ─────────
ICO['groups.html']='<circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.5 2.7-6 6-6s6 2.5 6 6M16 5.3a3 3 0 010 5.4M18 14.4c1.8.8 3 2.6 3 5.6"/>';
