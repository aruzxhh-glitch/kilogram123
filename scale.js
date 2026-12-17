(function(){var t=localStorage.getItem('kg_t')||(matchMedia('(prefers-color-scheme:dark)').matches?'dark':'light');document.documentElement.dataset.theme=t})();
// Сессия: имя, вес и права приходят с сервера после входа. Токен лежит только в этом браузере.
const KG={get w(){return +localStorage.getItem('kg_w')||0},get n(){return localStorage.getItem('kg_n')||''},
 get tok(){return localStorage.getItem('kg_tok')||''},get role(){return localStorage.getItem('kg_role')||'user'},
 get perms(){try{return JSON.parse(localStorage.getItem('kg_perms')||'[]')}catch{return[]}},
 can(p){return this.perms.includes(p)},get staff(){return this.perms.length>0},
 save(me,tok){localStorage.setItem('kg_n',me.name);localStorage.setItem('kg_w',me.kg||0);localStorage.setItem('kg_role',me.role||'user');
  localStorage.setItem('kg_perms',JSON.stringify(me.perms||[]));if(tok)localStorage.setItem('kg_tok',tok)},
 clear(){['kg_n','kg_w','kg_tok','kg_role','kg_perms'].forEach(k=>localStorage.removeItem(k))}};
const ROLE_NAME={user:'пользователь',moderator:'модератор',admin:'админ'};
// Роли всех пользователей (приходят с сервера) — чтобы рисовать значки рядом с именем
const Roles={};
function roleChip(name){const r=Roles[name];if(r!='admin'&&r!='moderator')return null;const e=document.createElement('i');e.className='rb '+r;e.textContent=r=='admin'?'админ':'модер';e.title=ROLE_NAME[r];return e}
// Единые аватары по весу. Сервер использует ту же таблицу, поэтому все видят одно и то же.
const TIERS=[[50,'🪶','Пушинка','Ветер в комнате — вы в опасности.','#dcebf7'],[65,'🐇','Заяц','Лёгкий, быстрый, вечно в бегах.','#dff1e4'],[80,'🐺','Волк','Поджарый и уверенный. Одобрено.','#e6e9ee'],
[95,'🐻','Медведь','Дверь вас запомнила.','#f3e4d2'],[120,'🦛','Бегемот','Табуретка просит пощады.','#f6dcd8'],[999,'🐘','Слон','Лифт просит записаться заранее.','#e1e3ea']];
const tier=w=>TIERS.find(t=>w<t[0])||TIERS[5];
function avEl(kg,name,size){const d=document.createElement('div'),t=kg>0?tier(kg):null;d.className='av'+(t?'':' i');
 if(t){d.textContent=t[1];d.style.background=t[4];d.title=t[2]}else d.textContent=(name||'?').trim().slice(0,1).toUpperCase();
 if(size)d.style.cssText+=`width:${size}px;height:${size}px;font-size:${size*.52}px`;return d}
const MIN=30,MAX=180,PULL=170,ang=k=>-120+(k-MIN)/(MAX-MIN)*240;
function mountScale(el,onChange){
  let t='';
  for(let k=MIN;k<=MAX;k+=5){const a=(ang(k)-90)*Math.PI/180,M=k%10==0,r1=M?92:100;
    t+=`<line x1="${150+r1*Math.cos(a)}" y1="${130+r1*Math.sin(a)}" x2="${150+108*Math.cos(a)}" y2="${130+108*Math.sin(a)}" stroke="var(--ink)" stroke-opacity="${M?.8:.3}" stroke-width="${M?2:1}"/>`;
    if(k%30==0)t+=`<text x="${150+76*Math.cos(a)}" y="${134+76*Math.sin(a)}" text-anchor="middle" font-family="Unbounded" font-size="11" fill="var(--mut)">${k}</text>`}
  el.innerHTML=`<svg viewBox="0 0 300 250" aria-hidden="true"><rect x="50" y="226" width="200" height="12" rx="6" fill="var(--line)"/>
  <circle cx="150" cy="130" r="124" fill="var(--bg)"/><circle cx="150" cy="130" r="114" fill="var(--sheet)"/>${t}
  <text x="150" y="176" text-anchor="middle" font-family="Unbounded" font-size="10" fill="var(--mut)">кг</text>
  <g id="nd" transform="rotate(${ang(MIN)} 150 130)"><path d="M148.5 130l1.5-98 1.5 98z" fill="#f04a24"/><circle cx="150" cy="130" r="8" fill="var(--ink)"/></g></svg>
  <input class="kgin" type="text" inputmode="numeric" maxlength="3" placeholder="Ваш вес, кг" aria-label="Ваш вес в килограммах от 31 до ${MAX}">`;
  const inp=el.querySelector('.kgin'),nd=el.querySelector('#nd');
  let kg=MIN;
  const set=v=>{kg=v>MIN&&v<=MAX?v:MIN;nd.setAttribute('transform',`rotate(${ang(kg)} 150 130)`);onChange&&onChange(kg)};
  inp.oninput=()=>{inp.value=inp.value.replace(/\D/g,'');set(+inp.value)};
  inp.onkeydown=e=>{if(e.key=='Enter'&&kg>MIN)document.getElementById('ok')?.click()};
  return{get kg(){return kg},lock(v){inp.disabled=v},reset(){inp.value='';set(0)}};
}
const ICO={'home.html':'<path d="M4 6h16M4 12h16M4 18h10"/>','chat.html':'<path d="M5 5h14a1 1 0 011 1v9a1 1 0 01-1 1h-8l-5 4v-4H5a1 1 0 01-1-1V6a1 1 0 011-1z"/>','rating.html':'<path d="M6 20V11M12 20V4M18 20v-6"/>','reels.html':'<rect x="6" y="2.5" width="12" height="19" rx="3"/><path d="M10.5 9.2v5.6l4.5-2.8z"/>','kilopoisk.html':'<rect x="3" y="9" width="18" height="11" rx="2"/><path d="M3 9l3-5h3L6 9M9 9l3-5h3l-3 5M15 9l3-5h3v5"/>','music.html':'<path d="M9 18V5l11-2v13"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>','admin.html':'<path d="M12 3l8 3v6c0 4.5-3.2 8-8 9-4.8-1-8-4.5-8-9V6z"/><path d="M9 12l2 2 4-4"/>','dm.html':'<path d="M4 6a1 1 0 011-1h14a1 1 0 011 1v12a1 1 0 01-1 1H5a1 1 0 01-1-1z"/><path d="M4 7l8 6 8-6"/>'};
const admItem=on=>`<a href="admin.html" ${on?'aria-current="page"':''}><svg viewBox="0 0 24 24">${ICO['admin.html']}</svg>Админка</a>`;
function updateNav(){const n=document.querySelector('.rail nav');if(!n)return;const a=n.querySelector('[href="admin.html"]');
 if(KG.staff&&!a)n.insertAdjacentHTML('beforeend',admItem(/admin\.html$/.test(location.pathname)));else if(!KG.staff&&a)a.remove()}
function nav(cur){return `<aside class="rail"><a class="logo" href="home.html"><svg viewBox="0 0 28 28"><circle cx="14" cy="14" r="12" fill="none" stroke="#15191d" stroke-width="2.5"/><path d="M14 14L19 7" stroke="#f04a24" stroke-width="2.5" stroke-linecap="round"/></svg>Kilogram</a><nav>
${[['home.html','Лента'],['groups.html','Сообщества'],['reels.html','Граммы'],['chat.html','Чат'],['dm.html','Личные'],['music.html','Музыка'],['rating.html','Рейтинг']].map(([h,t])=>`<a href="${h}" ${h==cur?'aria-current="page"':''}><svg viewBox="0 0 24 24">${ICO[h]}</svg>${t}</a>`).join('')}${KG.staff?admItem(cur=='admin.html'):''}</nav>
<button class="bell" id="bell" aria-label="Уведомления"><svg viewBox="0 0 24 24"><path d="M6 9a6 6 0 1112 0c0 5 2 6 2 6H4s2-1 2-6zM10 19a2 2 0 004 0"/></svg><span>Уведомления</span><b class="bdg" hidden></b></button>
<button class="theme" id="theme" aria-label="Сменить тему"><svg viewBox="0 0 24 24"><path class="moon" d="M20 14.5A8 8 0 019.5 4 8 8 0 1020 14.5z"/><g class="sun"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.4 1.4M17.6 17.6L19 19M5 19l1.4-1.4M17.6 6.4L19 5"/></g></svg><span>Тема</span></button>
<button class="me" id="me" title="Взвеситься заново"><span class="mt"><b></b><i class="chip"></i></span></button></aside>`}
function paintMe(){cracks();const m=document.getElementById('me');if(!m)return;m.querySelector('b').textContent=KG.n||'Гость';updateNav();m.querySelector('.chip').textContent=KG.w?KG.w+' кг':KG.tok?(ROLE_NAME[KG.role]||''):'не вошли';
  const o=m.querySelector('.av');if(o)o.remove();m.prepend(avEl(KG.w,KG.n))}
const onHome=()=>/(^|\/)(home\.html)?$/.test(location.pathname);
const toHome=msg=>{if(msg)sessionStorage.setItem('kg_msg',msg);if(!onHome())location.href='home.html'};
function connect(on){let ws;
 const core=o=>{
  if(o.users&&(o.type=='init'||o.type=='users')){Object.keys(Roles).forEach(k=>delete Roles[k]);for(const[n,v]of Object.entries(o.users))if(v&&v.role)Roles[n]=v.role}
  if(o.type=='init'&&o.me){KG.save(o.me);updateNav();paintMe()}
  else if(o.type=='authOk'){KG.save(o.me,o.token);updateNav();paintMe()}
  else if(o.type=='me'){KG.save(o.me);updateNav();paintMe()}
  else if(o.type=='authErr'&&o.code=='session'){KG.clear();toHome(o.error)}
  else if(o.type=='authErr'&&o.code=='banned'||o.type=='banned'){KG.clear();sessionStorage.setItem('kg_ban',JSON.stringify({reason:o.reason,until:o.until}));toHome();if(onHome())location.reload()}
  else if(o.type=='kicked'){KG.clear();toHome('Ваш аккаунт удалён администратором');if(onHome())location.reload()}
  else if(o.type=='call'){Call.send=x=>ws.send(JSON.stringify(x));Call.on(o)}
  else if(o.type=='notifs')Notif.set(o.list);
  else if(o.type=='notif')Notif.add(o.n,o.drop);
  else if(o.type=='notifDrop')Notif.drop(o.ids)};
 (function up(){ws=new WebSocket((location.protocol=='https:'?'wss://':'ws://')+(location.host||'localhost:8080'));
  ws.onopen=()=>{if(KG.tok)ws.send(JSON.stringify({type:'auth',token:KG.tok}));on({type:'open'})};
  ws.onclose=()=>{on({type:'close'});setTimeout(up,2000)};
  ws.onmessage=e=>{try{const o=JSON.parse(e.data);core(o);on(o)}catch{}}})();
 const api={send:o=>ws&&ws.readyState==1&&ws.send(JSON.stringify(o)),get ok(){return ws&&ws.readyState==1}};
 Notif.bind(api.send);return api}
const FONTS='<link href="https://fonts.googleapis.com/css2?family=Onest:wght@400;500;600&family=Unbounded:wght@500;600&display=swap" rel="stylesheet">';

function initTheme(){const b=document.getElementById('theme');if(!b)return;
 b.onclick=()=>{const t=document.documentElement.dataset.theme=='dark'?'light':'dark';document.documentElement.dataset.theme=t;localStorage.setItem('kg_t',t)}}
function foot(){const f=document.createElement('footer');f.className='foot';
 f.innerHTML='<div><b>Kilogram</b><span>Создатели: Jenbaev Eldar и Kulimbaev Kanagat</span></div><nav><a href="legal.html#privacy">Конфиденциальность</a><a href="legal.html#terms">Условия использования</a></nav>';
 document.body.append(f);initTheme()}
document.addEventListener('DOMContentLoaded',foot);

// Лайк зависит от веса того, кто его ставит: костяной, обычный, жирный
const TH='<path d="M7 10v12M15 5.88 14 10h5.83a2 2 0 011.92 2.56l-2.33 8A2 2 0 0117.5 22H4a2 2 0 01-2-2v-8a2 2 0 012-2h2.76a2 2 0 001.79-1.11L12 2a3.13 3.13 0 013 3.88z"/>';
const BONE='<path d="M12 5v8M5 17.5h14M5 21h14"/><circle cx="10.6" cy="4" r="1.5"/><circle cx="13.4" cy="4" r="1.5"/><circle cx="10.6" cy="14" r="1.5"/><circle cx="13.4" cy="14" r="1.5"/><circle cx="4.5" cy="17.5" r="1.2"/><circle cx="19.5" cy="17.5" r="1.2"/><circle cx="4.5" cy="21" r="1.2"/><circle cx="19.5" cy="21" r="1.2"/>';
const likeKind=w=>w&&w<55?'b':w>100?'f':'n';
const likeSvg=w=>{const k=likeKind(w);return `<svg class="li ${k}" viewBox="0 0 24 24" aria-hidden="true">${k=='b'?BONE:TH}</svg>`};
async function shrink(file){const url=URL.createObjectURL(file);
 const im=await new Promise((ok,no)=>{const i=new Image();i.onload=()=>ok(i);i.onerror=no;i.src=url});
 for(const [side,q] of [[960,.78],[720,.65],[520,.55]]){const r=Math.min(1,side/Math.max(im.width,im.height)),c=document.createElement('canvas');
  c.width=Math.round(im.width*r);c.height=Math.round(im.height*r);c.getContext('2d').drawImage(im,0,0,c.width,c.height);
  const d=c.toDataURL('image/jpeg',q);if(d.length<=400000){URL.revokeObjectURL(url);return d}}
 URL.revokeObjectURL(url);throw 0}
// Пасхалка: при 180 кг каждый клик по кнопке трескает «экран» (до закрытия вкладки)
function crackPath(x,y,s){let a=s;const R=()=>(a=(a*16807)%2147483647)/2147483647;let d='';const n=6+Math.floor(R()*3);
 for(let i=0;i<n;i++){let ang=i/n*6.283+R()*.6,px=x,py=y,len=0;const max=180+R()*320;d+=`M${x|0} ${y|0}`;
  while(len<max){const st=18+R()*26;ang+=(R()-.5)*.7;px+=Math.cos(ang)*st;py+=Math.sin(ang)*st;len+=st;d+=`L${px|0} ${py|0}`;
   if(R()<.18){const b=ang+(R()<.5?-1:1)*(.6+R()*.6);let bx=px,by=py;d+=`M${px|0} ${py|0}`;
    for(let k=0;k<3;k++){bx+=Math.cos(b)*(14+R()*18);by+=Math.sin(b)*(14+R()*18);d+=`L${bx|0} ${by|0}`}d+=`M${px|0} ${py|0}`}}}
 return d}
function cracks(){const old=document.getElementById('crk');
 if(KG.w<180){old&&old.remove();sessionStorage.removeItem('kg_c');return}
 const L=JSON.parse(sessionStorage.getItem('kg_c')||'[]');if(!L.length)return;
 const svg=old||document.createElementNS('http://www.w3.org/2000/svg','svg');svg.id='crk';svg.setAttribute('aria-hidden','true');
 svg.setAttribute('viewBox',`0 0 ${innerWidth} ${innerHeight}`);
 svg.innerHTML=L.map((c,i)=>{const x=c.x*innerWidth,y=c.y*innerHeight,d=crackPath(x,y,c.s);
  return `<path d="${d}" class="c1"/><path d="${d}" class="c2"/><circle cx="${x}" cy="${y}" r="5" class="c3"/>`+(i>=4&&i%3==1?`<rect x="${x|0}" y="0" width="3" height="100%" class="gl"/>`:'')}).join('');
 if(!old)document.body.append(svg)}
document.addEventListener('click',e=>{if(KG.w<180||!e.target.closest('button,a,.ring,label'))return;
 const L=JSON.parse(sessionStorage.getItem('kg_c')||'[]');if(L.length<30)L.push({x:(e.clientX||innerWidth/2)/innerWidth,y:(e.clientY||innerHeight/2)/innerHeight,s:1+Math.floor(Math.random()*1e6)});
 sessionStorage.setItem('kg_c',JSON.stringify(L));cracks();
 const r=document.documentElement;r.classList.remove('quake');void r.offsetWidth;r.classList.add('quake')});
document.addEventListener('DOMContentLoaded',cracks);


// ───────── Дата и время ─────────
const MON=['янв','фев','мар','апр','мая','июн','июл','авг','сен','окт','ноя','дек'],
 MONF=['января','февраля','марта','апреля','мая','июня','июля','августа','сентября','октября','ноября','декабря'];
const hmT=ts=>new Date(ts).toLocaleTimeString('ru',{hour:'2-digit',minute:'2-digit'});
const dayKey=ts=>new Date(ts).toDateString();
// «Сегодня», «Вчера», «19 ноября», «3 марта 2025»
function dayLabel(ts){const d=new Date(ts),n=new Date();
 if(d.toDateString()==n.toDateString())return'Сегодня';
 if(d.toDateString()==new Date(n-864e5).toDateString())return'Вчера';
 return d.getDate()+' '+MONF[d.getMonth()]+(d.getFullYear()!=n.getFullYear()?' '+d.getFullYear():'')}
// «20 ноя, 14:32» — дата и время рядом с сообщением
function stamp(ts){if(!ts)return'';const d=new Date(ts);return d.getDate()+' '+MON[d.getMonth()]+', '+hmT(ts)}
const fullDate=ts=>ts?new Date(ts).toLocaleString('ru',{day:'numeric',month:'long',year:'numeric',hour:'2-digit',minute:'2-digit'}):'';

// ───────── Музыка (Audius: бесплатный каталог, ключ не нужен) ─────────
const AUDIUS='https://api.audius.co/v1',APP='Kilogram';
const streamUrl=id=>`${AUDIUS}/tracks/${encodeURIComponent(id)}/stream?app_name=${APP}`;
const dlUrl=t=>`${location.protocol=='file:'?'http://localhost:8080':location.origin}/dl?id=${encodeURIComponent(t.id)}&name=${encodeURIComponent((t.artist?t.artist+' - ':'')+t.title)}`;
const IC={play:'<path d="M7 4.5l12 7.5-12 7.5z" fill="currentColor"/>',pause:'<path d="M7 4h3.5v16H7zM13.5 4H17v16h-3.5z" fill="currentColor" stroke="none"/>',
 dl:'<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>',share:'<path d="M5 12v7h14v-7M12 3v12M8 7l4-4 4 4"/>',
 heart:'<path d="M12 20s-7-4.4-7-10a4 4 0 017-2.6A4 4 0 0119 10c0 5.600-7 10-7 10z"/>',
 prev:'<path d="M6 5v14M19 5L9 12l10 7z" fill="currentColor"/>',next:'<path d="M18 5v14M5 5l10 7-10 7z" fill="currentColor"/>'};
const ico=(k,c)=>`<svg class="ic ${c||''}" viewBox="0 0 24 24" aria-hidden="true">${IC[k]}</svg>`;
const fmtDur=s=>{s=Math.round(s||0);return Math.floor(s/60)+':'+String(s%60).padStart(2,'0')};
// Один плеер на всю страницу: включаешь новый трек — старый замолкает
const Player=(()=>{const a=new Audio();a.preload='none';let q=[],i=-1,subs=[];
 const emit=()=>{subs=subs.filter(f=>f()!==false)};
 const load=()=>{a.src=streamUrl(q[i].id);a.play().catch(()=>{});emit()};
 const api={audio:a,err:false,get cur(){return q[i]||null},get paused(){return a.paused},get queue(){return q},
  on(f){subs.push(f)},
  play(t,list){q=list&&list.some(x=>x.id==t.id)?list:[t];i=q.findIndex(x=>x.id==t.id);api.err=false;load()},
  toggle(t,list){if(t&&!(api.cur&&api.cur.id==t.id))return api.play(t,list);if(!api.cur)return;a.paused?a.play().catch(()=>{}):a.pause()},
  next(){if(i<q.length-1){i++;api.err=false;load()}},
  prev(){if(a.currentTime>3||i<=0){a.currentTime=0}else{i--;api.err=false;load()}}};
 ['play','pause','loadstart'].forEach(e=>a.addEventListener(e,emit));
 a.addEventListener('error',()=>{api.err=true;emit()});
 a.addEventListener('ended',()=>{i<q.length-1?api.next():emit()});
 return api})();
// Карточка трека для чатов: обложка-кнопка, название, скачать
function trackEl(t){const d=document.createElement('div');d.className='trk';
 d.innerHTML='<button class="tp" type="button" aria-label="Играть"></button><div class="ti"><b></b><span></span></div><a class="td" title="Скачать" aria-label="Скачать">'+ico('dl')+'</a>';
 const b=d.querySelector('.tp');if(t.cover)b.style.backgroundImage=`url("${t.cover.replace(/"/g,'%22')}")`;
 d.querySelector('b').textContent=t.title;d.querySelector('span').textContent=(t.artist||'')+(t.dur?' · '+fmtDur(t.dur):'');
 const a=d.querySelector('.td');a.href=dlUrl(t);a.setAttribute('download','');
 const upd=()=>{if(!d.isConnected&&d._seen)return false;d._seen=d.isConnected||d._seen;const on=Player.cur&&Player.cur.id==t.id&&!Player.paused;
  b.innerHTML=ico(on?'pause':'play');d.classList.toggle('on',!!(Player.cur&&Player.cur.id==t.id))};
 b.onclick=()=>Player.toggle(t);Player.on(upd);upd();return d}
// Общий список сообщений (общий чат и личка): дата-разделители, время, треки
function msgList(log){let last='';
 const L={onDel:null,clear(){log.replaceChildren();last=''},
  remove(id){const e=[...log.querySelectorAll('.msg')].find(x=>x.dataset.id==id);if(e)e.remove()},
  sys(t){const d=document.createElement('div');d.className='sys';d.textContent=t;log.append(d);log.scrollTop=log.scrollHeight},
  add(o,mine,label){
   if(o.ts&&dayKey(o.ts)!=last){last=dayKey(o.ts);const s=document.createElement('div');s.className='day';s.textContent=dayLabel(o.ts);log.append(s)}
   const d=document.createElement('div');d.className='msg'+(mine?' mine':'');if(o.id)d.dataset.id=o.id;const b=document.createElement('div');b.className='bub';
   b.innerHTML='<div class="meta"><span class="n"></span><i class="chip"></i><time></time></div><span class="t"></span>';
   b.querySelector('.n').textContent=mine?'Вы':(label||o.name);b.querySelector('.chip').textContent=o.kg?o.kg+' кг':'';
   const rb=roleChip(label||o.name);if(rb)b.querySelector('.chip').after(rb);
   const tm=b.querySelector('time');tm.textContent=stamp(o.ts);tm.title=fullDate(o.ts);
   // Удалить можно своё сообщение; чужое — с правом модератора
   if(o.id&&L.onDel&&(mine||KG.can('delete_content'))){const x=document.createElement('button');x.type='button';x.className='xdel';x.title='Удалить';x.setAttribute('aria-label','Удалить сообщение');x.textContent='✕';x.onclick=()=>confirm('Удалить сообщение?')&&L.onDel(o);b.querySelector('.meta').append(x)}
   const t=b.querySelector('.t');t.textContent=o.text;t.hidden=!o.text;
   if(o.track)b.append(trackEl(o.track));
   if(o.circle)b.append(circleEl(o.circle));
   d.append(avEl(o.kg,label||o.name),b);log.append(d);log.scrollTop=log.scrollHeight}};
 return L}

// Кто поставил лайк: «Анна, Борис и ещё 3»
function likeNames(likes,max=3,me){let n=Object.keys(likes||{});if(!n.length)return'';
 if(me&&n.includes(me))n=[me,...n.filter(x=>x!=me)];const s=n.map(x=>x==me?'Вы':x);return s.slice(0,max).join(', ')+(s.length>max?' и ещё '+(s.length-max):'')}

// ───────── Уведомления ─────────
// Приходят с сервера: лайк поста или грамма, комментарий, личное сообщение, действия модерации
const Notif=(()=>{
 let list=[],panel=null,hl=new Set(),send=()=>{};
 const GL={join:'👥',gpost:'📣',gcomment:'💬',glike:'♥',storyLike:'♥',like:'♥',reelLike:'♥',comment:'💬',dm:'✉',mod:'🛡',sys:'ⓘ'};
 const E=(t,c,x)=>{const e=document.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;return e};
 const url=n=>/^(join|gpost|gcomment|glike)$/.test(n.type)?'groups.html#g-'+n.ref:n.type=='storyLike'?'home.html':n.type=='like'||n.type=='comment'?'home.html#p-'+n.ref:n.type=='reelLike'?'reels.html':n.type=='dm'?'dm.html#'+encodeURIComponent(n.from):'';
 function line(n){const d=E('div','nt-tx'),who=()=>d.append(E('b','',n.from),' ');
  if(n.type=='like'){who();d.append('поставил(а) лайк вашему посту')}
  else if(n.type=='comment'){who();d.append('прокомментировал(а) ваш пост')}
  else if(n.type=='reelLike'){who();d.append('лайкнул(а) ваш грамм')}
  else if(n.type=='dm'){who();d.append(n.count>1?'прислал(а) '+n.count+' сообщ.':'написал(а) вам')}
  else if(n.type=='join'){who();d.append('вступил(а) в «'+n.text+'»')}
  else if(n.type=='gpost'){who();d.append(n.count>1?'опубликовал(а) '+n.count+' поста в сообществе':'опубликовал(а) в сообществе')}
  else if(n.type=='gcomment'){who();d.append('прокомментировал(а) ваш пост в сообществе')}
  else if(n.type=='glike'){who();d.append('поставил(а) лайк вашему посту в сообществе')}
  else if(n.type=='storyLike'){who();d.append('лайкнул(а) вашу историю')}
  else d.append(n.text);
  if(n.text&&n.type!='mod'&&n.type!='sys'&&n.type!='join')d.append(E('div','nt-sn',n.type=='comment'?'«'+n.text+'»':n.text));
  return d}
 function go(n){const u=url(n);if(!u)return;if(panel)panel.hidden=true;
  location.href=u}
 function item(n){const d=E('button','nt'+(hl.has(n.id)?' new':''));d.type='button';
  d.append(E('span','nt-ic '+n.type,GL[n.type]||'•'),line(n),E('time','',stamp(n.ts)));
  d.onclick=()=>go(n);return d}
 function render(){
  const un=list.filter(n=>!n.read).length,b=document.querySelector('#bell .bdg');
  if(b){b.hidden=!un;b.textContent=un>9?'9+':un}
  const base=document.documentElement.dataset.t0||(document.documentElement.dataset.t0=document.title);document.title=(un?'('+un+') ':'')+base;
  if(!panel||panel.hidden)return;
  const box=panel.querySelector('.nl');box.replaceChildren();
  if(!list.length)box.append(E('p','nt-empty','Пока тихо. Здесь появятся лайки, комментарии и сообщения.'));
  [...list].reverse().forEach(n=>box.append(item(n)))}
 function toast(n){let box=document.getElementById('ntoasts');if(!box){box=E('div');box.id='ntoasts';document.body.append(box)}
  const t=E('button','ntoast');t.type='button';t.append(E('span','nt-ic '+n.type,GL[n.type]||'•'),line(n));
  t.onclick=()=>{t.remove();send({type:'readNotifs',ids:[n.id]});go(n)};box.append(t);setTimeout(()=>t.remove(),6000)}
 const desk=n=>{try{if(document.hidden&&window.Notification&&Notification.permission=='granted'){const x=new Notification('Kilogram',{body:line(n).textContent,tag:n.id});x.onclick=()=>{focus();go(n)}}}catch{}};
 function mount(){const bell=document.getElementById('bell');if(!bell)return;
  panel=E('div');panel.id='np';panel.hidden=true;
  panel.innerHTML='<div class="nh"><b>Уведомления</b><button type="button" class="nc">Очистить</button></div><div class="nl"></div>';
  document.body.append(panel);
  panel.querySelector('.nc').onclick=()=>{list=[];hl.clear();send({type:'clearNotifs'});render()};
  bell.onclick=e=>{e.stopPropagation();if(window.Notification&&Notification.permission=='default')Notification.requestPermission();panel.hidden=!panel.hidden;
   if(!panel.hidden){const ids=list.filter(n=>!n.read).map(n=>n.id);hl=new Set(ids);if(ids.length){list.forEach(n=>n.read=true);send({type:'readNotifs',ids})}}
   render()};
  document.addEventListener('click',e=>{if(!panel.hidden&&!panel.contains(e.target))panel.hidden=true});
  document.addEventListener('keydown',e=>{if(e.key=='Escape')panel.hidden=true});render()}
 document.addEventListener('DOMContentLoaded',mount);
 return{bind(f){send=f},set(l){list=l||[];render()},
  add(n,drop){if(!n.read)desk(n);if(drop)list=list.filter(x=>x.id!=drop);list.push(n);render();if(!n.read&&(!panel||panel.hidden))toast(n);else if(panel&&!panel.hidden){n.read=true;hl.add(n.id);send({type:'readNotifs',ids:[n.id]});render()}},
  drop(ids){list=list.filter(n=>!ids.includes(n.id));render()}}})();

// Телефоны: кнопка «Ещё» и скрытие нижней панели при наборе текста
addEventListener('DOMContentLoaded',()=>{
 const rail=document.querySelector('.rail');if(!rail)return;
 const btn=document.createElement('button'),box=document.createElement('div');
 btn.type='button';btn.className='mbtn';btn.innerHTML='<b>☰</b>Ещё';box.id='more';
 rail.querySelector('nav').append(btn);document.body.append(box);
 btn.onclick=e=>{e.stopPropagation();if(box.classList.toggle('on')){
  const list=[['groups.html','Сообщества'],['music.html','Музыка'],['rating.html','Рейтинг']];
  if(KG.staff)list.push(['admin.html','Админка']);
  box.innerHTML=list.map(([h,t])=>`<a href="${h}">${t}</a>`).join('')+'<button type="button">Сменить тему</button>';
  box.querySelector('button').onclick=()=>document.getElementById('theme').click();
 }};
 document.addEventListener('click',e=>{if(!box.contains(e.target))box.classList.remove('on')});
 const typing=e=>e.target.matches&&e.target.matches('.chatp .sendf input');
 addEventListener('focusin',e=>{if(typing(e))document.body.classList.add('typing')});
 addEventListener('focusout',e=>{if(typing(e))setTimeout(()=>document.body.classList.remove('typing'),150)});
});
