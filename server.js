const { WebSocketServer } = require('ws');
const http = require('http');
const { Readable } = require('stream');
const fs = require('fs');
const crypto = require('crypto');
const { promisify } = require('util');
const scrypt = promisify(crypto.scrypt);
const FILE = './data.json';

// Состояние хранится в data.json и переживает перезапуск сервера
let db = { messages: [], posts: [], dms: {}, reels: [], accounts: {}, sessions: {}, notifs: {}, audit: [], retired: [] };
try { db = { ...db, ...JSON.parse(fs.readFileSync(FILE, 'utf8')) }; } catch {}
let t;
const save = () => { clearTimeout(t); t = setTimeout(() => fs.writeFile(FILE, JSON.stringify(db), () => {}), 200); };

// Скачивание музыки: сервер сам берёт mp3 с Audius и отдаёт его как файл.
// Принимается только id трека, поэтому через этот адрес нельзя скачать ничего постороннего.
const AUDIUS = 'https://api.audius.co/v1';

// ───────── Рилсы (YouTube Shorts) ─────────
// Плеер — обычный youtube.com/embed, ключ не нужен. Поиск работает так:
//  1) если задан ключ YouTube Data API (бесплатно, 10 000 единиц в день): set YT_KEY=...  — берём официальный поиск;
//  2) иначе пробуем открытые Piped-серверы (ключ не нужен, но они иногда падают).
const YT_KEY = process.env.YT_KEY || ''; // ключ YouTube Data API (используется только на сервере)
const PIPED = ['https://pipedapi.kavin.rocks', 'https://pipedapi.adminforge.de', 'https://api.piped.private.coffee'];
const YT_ID = /^[A-Za-z0-9_-]{11}$/;
const getJson = async (url, ms = 6000) => {
    const c = new AbortController(), t = setTimeout(() => c.abort(), ms);
    try { const r = await fetch(url, { signal: c.signal }); if (!r.ok) throw new Error('http ' + r.status); return await r.json(); }
    finally { clearTimeout(t); }
};
async function ytSearch(q) {
    if (YT_KEY) {
        const r = await fetch('https://www.googleapis.com/youtube/v3/search?' + new URLSearchParams({
            part: 'snippet', type: 'video', videoDuration: 'short', videoEmbeddable: 'true', maxResults: '20', q: q + ' #shorts', key: YT_KEY }));
        const d = await r.json().catch(() => ({}));
        if (!r.ok) { const e = new Error((d.error && d.error.message) || 'http ' + r.status); e.api = true; throw e; }
        return (d.items || []).map((i) => ({ id: i.id.videoId, title: i.snippet.title, author: i.snippet.channelTitle })).filter((v) => YT_ID.test(v.id || ''));
    }
    return pipedSearch(q);
}
async function pipedSearch(q) {
    for (const base of PIPED) {
        try {
            const d = await getJson(base + '/search?' + new URLSearchParams({ q: q + ' #shorts', filter: 'videos' }));
            const list = (d.items || [])
                .filter((v) => v.isShort || (v.duration > 0 && v.duration <= 60))
                .map((v) => ({ id: String(v.url || '').split('v=')[1]?.split('&')[0], title: v.title, author: v.uploaderName }))
                .filter((v) => YT_ID.test(v.id || ''));
            if (list.length) return list;
        } catch {}
    }
    throw new Error('Piped не ответил');
}
// Запасные видео на случай, если поиск совсем недоступен
const FALLBACK = ['bR9GOonHC50', 'cS4w7a3uvVo', 'Y10WzuaW-_Y', 'H05ZtF_aX98', '5NbPzVcmIck', 'gOWlMF0Z-8k', 'H1f0dI26k1Y'].map((id) => ({ id, title: '', author: '' }));
const TOPICS = ['приколы', 'юмор', 'животные', 'спорт', 'футбол', 'еда', 'лайфхаки', 'танцы', 'машины', 'игры', 'фокусы', 'путешествия'];
const pick = (a, n) => [...a].sort(() => Math.random() - .5).slice(0, n);
// Лента без выбора темы: берём несколько случайных тем и перемешиваем
async function ytFeed() {
    let items = [], error = '';
    for (const q of pick(TOPICS, 3)) {
        try {
            const hit = ytCache.get(q);
            let list = hit && Date.now() - hit.t < 30 * 60 * 1000 ? hit.list : null;
            if (!list) { list = await ytSearch(q); ytCache.set(q, { t: Date.now(), list }); }
            items.push(...list);
        } catch (e) { error = e.message; if (e.api) break; } // ключ не работает — остальные темы бессмысленны
    }
    if (YT_KEY && !items.length) { try { items = await pipedSearch(pick(TOPICS, 1)[0]); } catch {} }
    const seen = new Set();
    items = pick(items.filter((v) => !seen.has(v.id) && seen.add(v.id)), 30);
    if (!items.length) return { items: pick(FALLBACK, FALLBACK.length), error: error || 'поиск недоступен', fallback: true };
    return { items, error: '' };
}
const ytCache = new Map(); // запрос -> { t, list }, чтобы не жечь квоту
// Из ссылки (shorts/watch/youtu.be/embed) достаём 11-символьный id
function ytIdFrom(s) {
    s = String(s || '').trim();
    if (YT_ID.test(s)) return s;
    try {
        const u = new URL(s);
        if (u.hostname === 'youtu.be') return YT_ID.test(u.pathname.slice(1, 12)) ? u.pathname.slice(1, 12) : '';
        if (/(^|\.)youtube\.com$/.test(u.hostname)) {
            const m = u.pathname.match(/^\/(?:shorts|embed|live)\/([A-Za-z0-9_-]{11})/);
            if (m) return m[1];
            const v = u.searchParams.get('v');
            if (YT_ID.test(v || '')) return v;
        }
    } catch {}
    return '';
}
// Проверяем, что видео существует и его можно встроить (oEmbed без ключа)
async function ytInfo(id) {
    try {
        const r = await fetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + id));
        if (r.status === 401 || r.status === 404 || r.status === 403) return null; // нет такого или встраивание запрещено
        if (!r.ok) return { title: '', author: '' };
        const d = await r.json();
        return { title: clean(d.title, 120), author: clean(d.author_name, 60) };
    } catch { return { title: '', author: '' }; } // нет сети у сервера — не блокируем
}


// ───────── KiloPoisk: торрент-стриминг (см. torrent.js) ─────────

const server = http.createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x');
    if (u.pathname === '/feed') {
        const h = { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' };
        res.writeHead(200, h); return res.end(JSON.stringify(await ytFeed()));
    }
    if (u.pathname === '/yt') {
        const h = { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' };
        const q = clean(u.searchParams.get('q'), 80).trim();
        if (!q) { res.writeHead(400, h); return res.end('{"error":"empty"}'); }
        try {
            const hit = ytCache.get(q.toLowerCase());
            let list = hit && Date.now() - hit.t < 10 * 60 * 1000 ? hit.list : null;
            if (!list) { list = await ytSearch(q); ytCache.set(q.toLowerCase(), { t: Date.now(), list }); if (ytCache.size > 100) ytCache.delete(ytCache.keys().next().value); }
            res.writeHead(200, h); return res.end(JSON.stringify({ items: list, official: !!YT_KEY }));
        } catch { res.writeHead(502, h); return res.end('{"error":"search failed"}'); }
    }
    if (u.pathname !== '/dl') {
        // Сайт отдаёт сам сервер: http://localhost:8080 (YouTube не работает со страниц file://, ошибка 153)
        const f = u.pathname === '/' ? 'home.html' : decodeURIComponent(u.pathname.slice(1));
        if (!/^[\w-]+\.(html|css|js)$/.test(f) || f === 'server.js' || f === 'torrent.js') { res.writeHead(404); return res.end('Not found'); }
        const types = { html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8' };
        return fs.readFile(require('path').join(__dirname, f), (err, buf) => {
            if (err) { res.writeHead(404); return res.end('Not found'); }
            res.writeHead(200, { 'Content-Type': types[f.split('.').pop()], 'Cache-Control': 'no-cache' }); res.end(buf);
        });
    }
    const id = u.searchParams.get('id') || '';
    if (!/^[A-Za-z0-9]{1,40}$/.test(id)) { res.writeHead(400); return res.end('bad id'); }
    try {
        const r = await fetch(`${AUDIUS}/tracks/${id}/stream?app_name=Kilogram`, { redirect: 'follow' });
        if (!r.ok || !r.body) throw new Error('upstream ' + r.status);
        const name = String(u.searchParams.get('name') || id).slice(0, 120).replace(/[\\/:*?"<>|\r\n]+/g, '_').trim() || id;
        const h = {
            'Content-Type': 'audio/mpeg',
            'Content-Disposition': `attachment; filename="track.mp3"; filename*=UTF-8''${encodeURIComponent(name)}.mp3`,
            'Access-Control-Allow-Origin': '*',
        };
        const len = r.headers.get('content-length');
        if (len) h['Content-Length'] = len;
        res.writeHead(200, h);
        const src = Readable.fromWeb(r.body);
        src.on('error', () => res.destroy());
        res.on('close', () => src.destroy());
        src.pipe(res);
    } catch (e) {
        if (!res.headersSent) res.writeHead(502);
        res.end('Не удалось скачать трек');
    }
});
const wss = new WebSocketServer({ server, maxPayload: 1 << 21 });
server.listen(process.env.PORT || 8080, () => console.log('Открой сайт: http://localhost:8080  |  ws://localhost:8080 (WebSocket), /dl (музыка), /yt (поиск рилсов' + (YT_KEY ? ', YouTube API' : ', Piped; для надёжности задай YT_KEY') + ')'));

const clean = (s, n) => String(s || '').slice(0, n);
const cname = (s) => clean(s, 20).replace(/[\r\n]+/g, ' ');
// Трек, которым делятся в чате: оставляем только известные поля
const cleanTrack = (t) => {
    if (!t || typeof t !== 'object' || !/^[A-Za-z0-9]{1,40}$/.test(String(t.id))) return null;
    return {
        id: String(t.id),
        title: clean(t.title, 120),
        artist: clean(t.artist, 80),
        cover: /^https:\/\//.test(t.cover) ? clean(t.cover, 300) : '',
        dur: Math.max(0, Math.min(36000, +t.dur || 0)),
    };
};
// Личные сообщения хранятся по паре имён
const pairKey = (a, b) => [a, b].sort().join('\n');
const convsOf = (name) => {
    const out = {};
    for (const [k, list] of Object.entries(db.dms)) {
        const [a, b] = k.split('\n');
        if (a === name) out[b] = list.slice(-200);
        else if (b === name) out[a] = list.slice(-200);
    }
    return out;
};
// Аватар определяется сервером по весу: подделать нельзя, у всех одинаковый
const AV = [[50,'🪶'],[65,'🐇'],[80,'🐺'],[95,'🐻'],[120,'🦛'],[999,'🐘']];
const avatar = (kg) => (AV.find(a => kg < a[0]) || AV[5])[1];


// ───────── Граммбот: под каждым новым постом оставляет дерзкий коммент ─────────
// Шутки про сам пост и поведение автора. Вес, внешность, национальность, здоровье и семья в шутках не используются.
const BOT_ON = true;
const BOT = { name: 'Граммбот', kg: 0, av: '🤖' };
const R = {
  photo: [
    '{n}, ты это фото с какого дна достал, бля? Удали пока не поздно',
    'Фотка, конечно, пиздец. Я думал, у меня глюк, а это просто ты постишь',
    '{n}, камера что, тоже плакала, пока снимала это?',
    'Ну охуеть, {n} опять выложил фотку. Лайков не жди, но мы все видели, увы',
    'Красота страшная сила, а у тебя, {n}, страшная без красоты. Шутка. Почти',
    'Это арт или телефон в кармане случайно нажался? Хуй поймёшь, {n}',
  ],
  text: [
    '{n}, ты это серьёзно написал? Ебать у тебя полёт мысли, как у табуретки',
    'Прочитал и захотел вернуть себе эти три секунды жизни, {n}',
    '{n}, пост уровня «я вообще-то существую». Мы заметили, хватит',
    'Вот это хуйню ты завернул, {n}. Автор, пиши ещё, у нас тут цирка не хватало',
    'Гениально, {n}. Нобелевку не дадут, но в рейтинг кринжа ты уже попал',
    '{n}, у тебя было время подумать и ты всё равно это отправил. Уважаю тупую смелость',
    'Бля, {n}, зачем? Просто скажи зачем',
    'Пост как твоя жизнь: много слов, смысла ноль',
  ],
  short: [
    '{n}, и это всё? Ты старался или кот по клавиатуре прошёлся?',
    'Лаконично. Как будто вдохновение у тебя закончилось ещё в прошлом году, {n}',
    'Три слова и столько кринжа, {n}. Эффективно, ничего не скажешь',
  ],
  long: [
    '{n}, это пост или диплом? Нахуй такие простыни, никто не дочитал',
    'Я бот и то устал это читать, {n}. Пожалей людей, сократи',
    'Тебе, {n}, надо блог в Word вести, а не нас мучить',
  ],
  caps: [
    '{n}, чё орёшь? Тебя и так слышно, угомонись нахуй',
    'КАПС ВКЛЮЧИЛ? Тише, {n}, соседи сверху уже вызвали скорую для твоей клавы',
  ],
  ask: [
    '{n}, гугл не пробовал? Там вопросы тупее твоего уже все решили',
    'Хороший вопрос, {n}. Жаль, ответ тебе не понравится: нет',
  ],
  wow: [
    'Столько восклицательных знаков, {n}, а эмоций как у кирпича!!!',
    '{n}, не ори в посте, бля, не на митинге',
  ],
};
let lastBot = '';
function botLine(p) {
  const t = String(p.text || '').trim();
  const pool = [];
  if (p.img) pool.push(...R.photo);
  if (t) {
    pool.push(...R.text);
    if (t.length < 25) pool.push(...R.short);
    if (t.length > 300) pool.push(...R.long);
    if (/\?/.test(t)) pool.push(...R.ask);
    if (/!{2,}/.test(t)) pool.push(...R.wow);
    const letters = t.replace(/[^A-Za-zА-Яа-яЁё]/g, '');
    if (letters.length > 8 && letters === letters.toUpperCase()) pool.push(...R.caps);
  }
  const opts = pool.filter((x) => x !== lastBot);
  const line = (opts.length ? opts : pool)[Math.floor(Math.random() * (opts.length || pool.length))];
  lastBot = line;
  return line.replace(/\{n\}/g, p.name);
}
function botComment(post) {
  if (!BOT_ON || post.name === BOT.name) return;
  setTimeout(() => {
    const p = db.posts.find((x) => x.id === post.id);
    if (!p) return;
    const comment = { id: rid(), name: BOT.name, kg: BOT.kg, av: BOT.av, text: clean(botLine(p), 300), ts: Date.now() };
    p.comments = [...(p.comments || []), comment].slice(-200);
    all({ type: 'comment', postId: p.id, comment });
    notify(keyOf(p.name), { type: 'comment', from: BOT.name, kg: 0, ref: p.id, text: comment.text });
    save();
  }, 2000 + Math.random() * 3000);
}

// ═════════════════ Аккаунты, роли и права ═════════════════
// Раньше сервер верил имени, которое присылал браузер, поэтому под чужим именем можно было
// снять чужой лайк. Теперь личность определяет только сессия: имя и вес берутся из аккаунта.
const rid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const SESSION_MS = 30 * 864e5;
const keyOf = (n) => 'u:' + String(n).toLowerCase(); // префикс защищает от имён вроде __proto__
const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');

// Что можно выдавать по отдельности. Назначать роли и права может только админ.
const PERMS = {
  delete_content: 'Удалять чужие посты, комментарии, сообщения чата и граммы',
  ban_users: 'Банить и разбанивать пользователей',
  edit_users: 'Редактировать аккаунты (имя, вес, пароль)',
  delete_users: 'Удалять аккаунты',
};
const ROLES = { user: [], moderator: ['delete_content', 'ban_users'], admin: Object.keys(PERMS) };
const RANK = { user: 0, moderator: 1, admin: 2 };
const rankOf = (a) => RANK[a.role] || 0;
const permsOf = (a) => (a.role === 'admin' ? Object.keys(PERMS) : [...new Set([...(ROLES[a.role] || []), ...(a.perms || [])])]);
const can = (a, p) => !!a && permsOf(a).includes(p);
// Трогать можно только аккаунт ниже по рангу; админ может менять любые, кроме своего
const canTouch = (actor, t) => !!t && t !== actor && (actor.role === 'admin' || rankOf(actor) > rankOf(t));
const isBanned = (a) => {
  if (!a.banned) return false;
  if (a.banned.until && a.banned.until < Date.now()) { a.banned = null; save(); return false; }
  return true;
};

const RESERVED = new Set(['граммбот', 'admin', 'administrator', 'админ', 'администратор', 'moderator', 'модератор', 'system', 'система']);
const NAME_RE = /^[\p{L}\p{N}][\p{L}\p{N} _.\-]{1,19}$/u;
function nameErr(n, selfKey) {
  if (!NAME_RE.test(n) || n !== n.trim()) return 'Имя: 2–20 символов, буквы, цифры, пробел, _ . -';
  const k = keyOf(n);
  if (RESERVED.has(n.toLowerCase()) || db.retired.some((r) => keyOf(r) === k)) return 'Это имя занято';
  if (db.accounts[k] && k !== selfKey) return 'Это имя занято';
  return '';
}
const kgOk = (v) => Number.isFinite(+v) && +v >= 30 && +v <= 180;

async function hashPass(pass) {
  const salt = crypto.randomBytes(16).toString('hex');
  return { salt, hash: (await scrypt(String(pass), salt, 64)).toString('hex') };
}
async function checkPass(a, pass) {
  const h = await scrypt(String(pass), a.salt, 64), want = Buffer.from(a.hash, 'hex');
  return h.length === want.length && crypto.timingSafeEqual(h, want);
}
function newSession(key) {
  const tok = crypto.randomBytes(24).toString('hex');
  db.sessions[sha(tok)] = { key, ts: Date.now() }; // в базе только хэш токена
  return tok;
}
function sessionKey(tok) {
  const h = sha(tok), s = db.sessions[h];
  if (!s) return null;
  if (Date.now() - s.ts > SESSION_MS) { delete db.sessions[h]; return null; }
  return s.key;
}
// Защита от перебора паролей и массовой регистрации
const fails = new Map(), regs = new Map();
const throttled = (id) => { const f = fails.get(id); return !!f && f.n >= 5 && Date.now() - f.t < 10 * 60 * 1000; };
const failed = (id) => { const f = fails.get(id); if (!f || Date.now() - f.t > 10 * 60 * 1000) fails.set(id, { n: 1, t: Date.now() }); else { f.n++; f.t = Date.now(); } };

const meOf = (a) => ({ name: a.name, kg: a.kg, av: a.av, role: a.role, perms: permsOf(a) });
const publicUsers = () => { const o = {}; for (const a of Object.values(db.accounts)) if (!isBanned(a)) o[a.name] = { kg: a.kg, av: a.av, role: a.role }; return o; };
const send = (ws, o) => ws.readyState === 1 && ws.send(JSON.stringify(o));
const authed = () => [...wss.clients].filter((c) => c.readyState === 1 && c.key);
const all = (o) => { const s = JSON.stringify(o); authed().forEach((c) => c.send(s)); };
const toUser = (key, o) => { const s = JSON.stringify(o); authed().forEach((c) => c.key === key && c.send(s)); };
const log = (by, op, target, info = '') => { db.audit.unshift({ ts: Date.now(), by, op, target, info: clean(info, 200) }); db.audit = db.audit.slice(0, 300); };

// ───────── Уведомления ─────────
// type: like | comment | reelLike | dm | mod | sys; ref — id поста/граммы, from — кто сделал
function notify(key, n) {
  if (!db.accounts[key] || (n.from && keyOf(n.from) === key)) return;
  const list = (db.notifs[key] = db.notifs[key] || []);
  let drop = null;
  const dedupe = ['like', 'reelLike', 'dm', 'gpost', 'glike'].includes(n.type); // повторный лайк / серия сообщений не плодят дубли
  const i = dedupe ? list.findIndex((x) => x.type === n.type && x.from === n.from && (n.type === 'dm' ? !x.read : x.ref === n.ref)) : -1;
  if (i >= 0) { if (n.type === 'dm' || n.type === 'gpost') n.count = (list[i].count || 1) + 1; drop = list[i].id; list.splice(i, 1); }
  const full = { id: rid(), ts: Date.now(), read: false, ...n };
  list.push(full);
  if (list.length > 100) list.splice(0, list.length - 100);
  toUser(key, { type: 'notif', n: full, drop });
}
function unnotify(key, pred) {
  const list = db.notifs[key]; if (!list) return;
  const gone = list.filter(pred).map((x) => x.id); if (!gone.length) return;
  db.notifs[key] = list.filter((x) => !gone.includes(x.id));
  toUser(key, { type: 'notifDrop', ids: gone });
}
const snip = (p) => clean(p.text, 80) || (p.img ? '📷 фото' : '');

// Кружки: короткое видео (до 12 с) прямо в сообщении. Хранятся только последние, чтобы data.json не пух
const cleanCircle = (c) => (c && typeof c.v === 'string' && /^data:video\/(webm|mp4)[;,]/.test(c.v) && c.v.length <= 750000 ? { v: c.v, d: Math.min(12, Math.max(1, +c.d || 1)) } : null);
const keepCircles = (arr, n) => { let k = 0; arr.slice().reverse().forEach((x) => { if (x.circle && !x.circle.gone && ++k > n) x.circle = { gone: true }; }); return arr; };
const social = require('./groups')({ db, all, toUser, notify, keyOf, rid, clean, can, snip, cleanCircle, keepCircles, authed });
function sendInit(ws) {
  const a = db.accounts[ws.key]; if (!a) return;
  send(ws, { type: 'init', me: meOf(a), messages: db.messages, users: publicUsers(), posts: db.posts, reels: db.reels });
  send(ws, { type: 'dms', convs: convsOf(a.name) });
  social.init(ws, a);
  send(ws, { type: 'notifs', list: (db.notifs[ws.key] || []).slice(-50) });
}
const resyncAll = () => authed().forEach(sendInit);

function kick(ws, code, extra = {}) { send(ws, { type: code, ...extra }); ws.key = null; setTimeout(() => ws.close(), 50); }
const kickUser = (key, code, extra) => authed().forEach((c) => c.key === key && kick(c, code, extra));
const banInfo = (a) => ({ reason: a.banned.reason, until: a.banned.until || 0 });

// ───────── Вход, регистрация, сессии ─────────
async function handleAuth(ws, m) {
  const aerr = (error, code) => send(ws, { type: 'authErr', code, error });
  if (m.type === 'nameFree') {
    const e = nameErr(cname(m.name).trim());
    return send(ws, { type: 'nameFree', ok: !e, error: e });
  }
  if (m.type === 'auth') {
    const k = sessionKey(m.token), a = k && db.accounts[k];
    if (!a) return aerr('Сессия устарела, войдите заново', 'session');
    if (isBanned(a)) return send(ws, { type: 'authErr', code: 'banned', ...banInfo(a) });
    ws.key = k; ws.th = sha(m.token); a.lastSeen = Date.now();
    return sendInit(ws);
  }
  const name = cname(m.name).trim(), pass = typeof m.pass === 'string' ? m.pass : '';
  if (m.type === 'login') {
    const k = keyOf(name), id = ws.ip + '|' + k;
    if (throttled(id)) return aerr('Слишком много попыток. Подождите 10 минут', 'login');
    const a = db.accounts[k];
    if (!a || pass.length > 100 || !(await checkPass(a, pass))) { failed(id); return aerr('Неверное имя или пароль', 'login'); }
    fails.delete(id);
    if (isBanned(a)) return send(ws, { type: 'authErr', code: 'banned', ...banInfo(a) });
    const token = newSession(k);
    ws.key = k; ws.th = sha(token); a.lastSeen = Date.now();
    send(ws, { type: 'authOk', token, me: meOf(a) });
    sendInit(ws); save();
  } else if (m.type === 'register') {
    const e = nameErr(name);
    if (e) return aerr(e, 'register');
    if (pass.length < 6 || pass.length > 100) return aerr('Пароль: от 6 до 100 символов', 'register');
    if (!kgOk(m.kg)) return aerr('Вес должен быть от 30 до 180 кг', 'register');
    const recent = (regs.get(ws.ip) || []).filter((t) => Date.now() - t < 36e5);
    if (recent.length >= 5) return aerr('Слишком много регистраций с вашего адреса. Попробуйте позже', 'register');
    const h = await hashPass(pass);
    if (nameErr(name)) return aerr('Это имя занято', 'register'); // пока считался хэш, имя могли занять
    const kg = Math.round(+m.kg), k = keyOf(name);
    const a = (db.accounts[k] = { name, ...h, kg, av: avatar(kg), role: 'user', perms: [], banned: null, created: Date.now(), lastSeen: Date.now() });
    regs.set(ws.ip, [...recent, Date.now()]);
    const token = newSession(k);
    ws.key = k; ws.th = sha(token);
    send(ws, { type: 'authOk', token, me: meOf(a) });
    sendInit(ws);
    all({ type: 'users', users: publicUsers() });
    save();
  }
}

// ───────── Панель администратора ─────────
function admData() {
  const online = new Set(authed().map((c) => c.key)), pc = new Map();
  db.posts.forEach((p) => pc.set(p.name, (pc.get(p.name) || 0) + 1));
  const users = Object.entries(db.accounts).map(([k, a]) => ({
    name: a.name, kg: a.kg, role: a.role, perms: a.perms || [], eff: permsOf(a), banned: isBanned(a) ? a.banned : null,
    created: a.created, lastSeen: a.lastSeen || 0, online: online.has(k), posts: pc.get(a.name) || 0 }));
  return { type: 'admData', users, log: db.audit.slice(0, 100), perms: PERMS, roles: ROLES };
}
const pushAdmin = () => wss.clients.forEach((c) => { const x = c.adm && db.accounts[c.key]; if (x && permsOf(x).length) send(c, admData()); });

function renameAccount(a, nn) {
  const old = a.name, ok = keyOf(old), nk = keyOf(nn);
  a.name = nn;
  if (ok !== nk) {
    delete db.accounts[ok]; db.accounts[nk] = a;
    for (const s of Object.values(db.sessions)) if (s.key === ok) s.key = nk;
    if (db.notifs[ok]) { db.notifs[nk] = db.notifs[ok]; delete db.notifs[ok]; }
    wss.clients.forEach((c) => { if (c.key === ok) c.key = nk; });
  }
  const moveLike = (o) => { if (o && Object.hasOwn(o, old)) { o[nn] = o[old]; delete o[old]; } };
  for (const p of db.posts) {
    if (p.name === old) p.name = nn;
    moveLike(p.likes);
    (p.comments || []).forEach((c) => { if (c.name === old) c.name = nn; });
  }
  db.messages.forEach((x) => { if (x.name === old) x.name = nn; });
  db.reels.forEach((r) => { if (r.by === old) r.by = nn; moveLike(r.likes); });
  const nd = {};
  for (const [k, list] of Object.entries(db.dms)) {
    const [x, y] = k.split('\n');
    if (x === old || y === old) {
      list.forEach((msg) => { if (msg.from === old) msg.from = nn; if (msg.to === old) msg.to = nn; });
      nd[pairKey(x === old ? nn : x, y === old ? nn : y)] = list;
    } else nd[k] = list;
  }
  db.dms = nd;
  Object.values(db.notifs).forEach((l) => l.forEach((n) => { if (n.from === old) n.from = nn; }));
}
function purgeContent(n) {
  db.posts = db.posts.filter((p) => p.name !== n);
  db.posts.forEach((p) => { p.comments = (p.comments || []).filter((c) => c.name !== n); });
  db.messages = db.messages.filter((x) => x.name !== n);
  db.reels = db.reels.filter((r) => r.by !== n);
}

async function admin(ws, a, m) {
  const done = (ok, error) => send(ws, { type: 'admRes', rid: m.rid, ok, error });
  if (!permsOf(a).length) return done(false, 'Нет доступа');
  if (m.op === 'list') { ws.adm = true; return send(ws, admData()); }
  const t = db.accounts[keyOf(cname(m.name))];
  if (!t) return done(false, 'Пользователь не найден');
  if (!canTouch(a, t)) return done(false, 'Этот аккаунт вам менять нельзя');
  const me = a.name, tk = keyOf(t.name);

  if (m.op === 'ban') {
    if (!can(a, 'ban_users')) return done(false, 'Нет права банить');
    const hours = Math.max(0, Math.min(24 * 365, +m.hours || 0)), reason = clean(m.reason, 200).trim() || 'Нарушение правил';
    t.banned = { reason, until: hours ? Date.now() + hours * 36e5 : 0, by: me, ts: Date.now() };
    kickUser(tk, 'banned', banInfo(t));
    log(me, 'ban', t.name, reason + (hours ? ` (${hours} ч)` : ' (навсегда)'));
    all({ type: 'users', users: publicUsers() });
  } else if (m.op === 'unban') {
    if (!can(a, 'ban_users')) return done(false, 'Нет права банить');
    t.banned = null; log(me, 'unban', t.name);
    all({ type: 'users', users: publicUsers() });
  } else if (m.op === 'edit') {
    if (!can(a, 'edit_users')) return done(false, 'Нет права редактировать');
    const nn = cname(m.newName).trim(), hasKg = m.kg !== undefined && m.kg !== '', pw = m.pass ? String(m.pass) : '';
    if (nn && nn !== t.name) { const e = nameErr(nn, tk); if (e) return done(false, e); }
    if (hasKg && !kgOk(m.kg)) return done(false, 'Вес от 30 до 180 кг');
    if (pw && (pw.length < 6 || pw.length > 100)) return done(false, 'Пароль: от 6 до 100 символов');
    const parts = [];
    if (hasKg && Math.round(+m.kg) !== t.kg) { parts.push(`вес ${t.kg}→${Math.round(+m.kg)}`); t.kg = Math.round(+m.kg); t.av = avatar(t.kg); }
    if (pw) {
      Object.assign(t, await hashPass(pw)); parts.push('новый пароль');
      for (const [h, s] of Object.entries(db.sessions)) if (s.key === tk) delete db.sessions[h]; // выкидываем со всех устройств
      kickUser(tk, 'authErr', { code: 'session', error: 'Пароль изменён администратором, войдите заново' });
    }
    const renamed = nn && nn !== t.name;
    if (renamed) { parts.push(`имя ${t.name}→${nn}`); renameAccount(t, nn); }
    if (!parts.length) return done(true);
    log(me, 'edit', t.name, parts.join(', '));
    toUser(keyOf(t.name), { type: 'me', me: meOf(t) });
    all({ type: 'users', users: publicUsers() });
    if (renamed) resyncAll();
  } else if (m.op === 'role') {
    if (a.role !== 'admin') return done(false, 'Роли назначает только админ');
    if (!Object.hasOwn(ROLES, m.role)) return done(false, 'Неизвестная роль');
    t.role = m.role;
    t.perms = m.role === 'admin' ? [] : (Array.isArray(m.perms) ? m.perms : []).filter((p) => Object.hasOwn(PERMS, p));
    log(me, 'role', t.name, t.role + (t.perms.length ? ' + ' + t.perms.join(', ') : ''));
    toUser(keyOf(t.name), { type: 'me', me: meOf(t) });
    notify(keyOf(t.name), { type: 'sys', from: '', text: 'Ваша роль изменена: ' + ({ user: 'пользователь', moderator: 'модератор', admin: 'администратор' }[t.role]) });
    all({ type: 'users', users: publicUsers() });
  } else if (m.op === 'delete') {
    if (!can(a, 'delete_users')) return done(false, 'Нет права удалять аккаунты');
    const n = t.name;
    kickUser(tk, 'kicked');
    delete db.accounts[tk]; delete db.notifs[tk];
    for (const [h, s] of Object.entries(db.sessions)) if (s.key === tk) delete db.sessions[h];
    for (const k2 of Object.keys(db.dms)) if (k2.split('\n').includes(n)) delete db.dms[k2];
    db.posts.forEach((p) => { if (p.likes) delete p.likes[n]; });
    db.reels.forEach((r) => { if (r.likes) delete r.likes[n]; });
    for (const k2 of Object.keys(db.notifs)) db.notifs[k2] = db.notifs[k2].filter((x) => x.from !== n);
    if (m.purge) purgeContent(n); else db.retired.push(n); // имя не отдаём другим, чтобы не выдавали себя за автора
    log(me, 'delete', n, m.purge ? 'вместе с контентом' : 'контент оставлен');
    all({ type: 'users', users: publicUsers() });
    resyncAll();
  } else return done(false, 'Неизвестное действие');
  save(); pushAdmin(); done(true);
}

// ───────── Соединения ─────────
wss.on('connection', (ws, req) => {
    ws.ip = (req && req.socket && req.socket.remoteAddress) || '';
    ws.hits = [];
    // Данные приходят только после входа: сначала auth / login / register

    ws.on('close', () => { const a = db.accounts[ws.key]; if (a) { a.lastSeen = Date.now(); save(); } });

    ws.on('message', async (data) => {
        let m;
        try { m = JSON.parse(data.toString()); } catch { return; }
        if (!m || typeof m !== 'object') return;
        try {
            if (['login', 'register', 'auth', 'nameFree'].includes(m.type)) return await handleAuth(ws, m);
            const a = db.accounts[ws.key];
            if (!a) return send(ws, { type: 'authErr', code: 'session', error: 'Войдите в аккаунт' });
            if (isBanned(a)) return kick(ws, 'banned', banInfo(a));
            if (m.type === 'call') {
                const d = m.data, to = keyOf(cname(m.to));
                if (!d || typeof d !== 'object' || JSON.stringify(d).length > 20000 || to === ws.key || !db.accounts[to]) return;
                if (d.t === 'offer' && !authed().some((c) => c.key === to)) return send(ws, { type: 'call', from: db.accounts[to].name, data: { id: d.id, t: 'offline' } });
                if (d.t === 'answer' || d.t === 'end') authed().forEach((c) => c !== ws && c.key === ws.key && send(c, { type: 'call', from: a.name, data: { id: d.id, t: 'taken' } }));
                return toUser(to, { type: 'call', from: a.name, data: d });
            }
            const now = Date.now();
            ws.hits = ws.hits.filter((t) => now - t < 10000); ws.hits.push(now);
            if (ws.hits.length > 40) return; // не больше 40 действий за 10 секунд

            // Имя, вес и аватар берём только из аккаунта: то, что прислал клиент, игнорируется
            const name = a.name, kg = a.kg, av = a.av, key = ws.key;

            if (social.handle(m, a, ws)) return;
            const circ = (m.type === 'chat' || m.type === 'dm') ? cleanCircle(m.circle) : null;
            if (m.type === 'chat' && (clean(m.text, 500).trim() || cleanTrack(m.track) || circ)) {
                const msg = { type: 'chat', id: rid(), name, kg, av, text: clean(m.text, 500), ts: now };
                const track = cleanTrack(m.track);
                if (track) msg.track = track;
                if (circ) msg.circle = circ;
                db.messages.push(msg);
                db.messages = keepCircles(db.messages.slice(-300), 10);
                all(msg);
            } else if (m.type === 'dm') {
                const to = db.accounts[keyOf(cname(m.to))], track = cleanTrack(m.track);
                if (!to || to === a || isBanned(to) || (!clean(m.text, 500).trim() && !track && !circ)) return;
                const msg = { type: 'dm', from: name, to: to.name, kg, av, text: clean(m.text, 500), ts: now };
                if (track) msg.track = track;
                if (circ) msg.circle = circ;
                const k = pairKey(name, to.name);
                db.dms[k] = keepCircles([...(db.dms[k] || []), msg].slice(-500), 10);
                const tk = keyOf(to.name);
                authed().forEach((c) => (c.key === key || c.key === tk) && c.send(JSON.stringify(msg)));
                notify(tk, { type: 'dm', from: name, kg, text: track ? '🎵 ' + track.title : circ && !m.text ? '🔵 кружок' : clean(m.text, 80) });
            } else if (m.type === 'post') {
                const text = clean(m.text, 600);
                const img = typeof m.img === 'string' && m.img.startsWith('data:image/jpeg;base64,') && m.img.length <= 450000 ? m.img : '';
                if (!text.trim() && !img) return;
                const post = { type: 'post', id: Date.now() + Math.random().toString(36).slice(2, 6), name, kg, av, text, img, likes: {}, comments: [] };
                db.posts.unshift(post);
                db.posts = db.posts.slice(0, 100);
                all(post);
                botComment(post);
            } else if (m.type === 'comment') {
                const p = db.posts.find((x) => x.id === m.postId), text = clean(m.text, 300);
                if (!p || !text.trim()) return;
                const comment = { id: rid(), name, kg, av, text, ts: now };
                p.comments = [...(p.comments || []), comment].slice(-200);
                all({ type: 'comment', postId: p.id, comment });
                notify(keyOf(p.name), { type: 'comment', from: name, kg, ref: p.id, text: clean(text, 100) });
            } else if (m.type === 'like') {
                // Лайк привязан к аккаунту: переключается только своя запись
                const p = db.posts.find((x) => x.id === m.postId);
                if (!p) return;
                p.likes = p.likes || {};
                if (Object.hasOwn(p.likes, name)) { delete p.likes[name]; unnotify(keyOf(p.name), (x) => x.type === 'like' && x.from === name && x.ref === p.id); }
                else { p.likes[name] = kg; notify(keyOf(p.name), { type: 'like', from: name, kg, ref: p.id, text: snip(p) }); }
                all({ type: 'likes', postId: p.id, likes: p.likes });
            } else if (m.type === 'reel') {
                const id = ytIdFrom(m.url || m.id);
                if (!id) return send(ws, { type: 'reelErr', text: 'Не похоже на ссылку YouTube' });
                if (db.reels.some((r) => r.id === id)) return send(ws, { type: 'reelErr', text: 'Это видео уже в ленте' });
                const info = await ytInfo(id);
                if (!info) return send(ws, { type: 'reelErr', text: 'Видео не найдено или его нельзя встроить' });
                const reel = { id, title: clean(m.title, 120) || info.title, author: clean(m.author, 60) || info.author, by: name, kg, av, ts: Date.now(), likes: {} };
                db.reels.unshift(reel);
                db.reels = db.reels.slice(0, 200);
                all({ type: 'reel', reel });
            } else if (m.type === 'reelLike') {
                const r = db.reels.find((x) => x.id === m.id);
                if (!r) return;
                r.likes = r.likes || {};
                if (Object.hasOwn(r.likes, name)) { delete r.likes[name]; if (r.by) unnotify(keyOf(r.by), (x) => x.type === 'reelLike' && x.from === name && x.ref === r.id); }
                else { r.likes[name] = kg; if (r.by) notify(keyOf(r.by), { type: 'reelLike', from: name, kg, ref: r.id, text: r.title }); }
                all({ type: 'reelLikes', id: r.id, likes: r.likes });
            } else if (m.type === 'delPost' || m.type === 'delComment' || m.type === 'delMsg' || m.type === 'delReel') {
                // Своё удалять можно всем, чужое — с правом delete_content
                const mod = can(a, 'delete_content');
                if (m.type === 'delPost') {
                    const p = db.posts.find((x) => x.id === m.postId);
                    if (!p || (p.name !== name && !mod)) return;
                    db.posts = db.posts.filter((x) => x !== p);
                    all({ type: 'del', kind: 'post', id: p.id });
                    const ak = keyOf(p.name);
                    unnotify(ak, (x) => x.ref === p.id);
                    if (p.name !== name) { log(name, 'delPost', p.name, snip(p)); notify(ak, { type: 'mod', from: '', text: 'Ваш пост удалён модератором: ' + snip(p) }); }
                } else if (m.type === 'delComment') {
                    const p = db.posts.find((x) => x.id === m.postId), c = p && (p.comments || []).find((x) => x.id === m.cid);
                    if (!c || (c.name !== name && !mod)) return;
                    p.comments = p.comments.filter((x) => x !== c);
                    all({ type: 'del', kind: 'comment', id: c.id, postId: p.id });
                    if (c.name !== name) { log(name, 'delComment', c.name, c.text); notify(keyOf(c.name), { type: 'mod', from: '', text: 'Ваш комментарий удалён модератором: ' + clean(c.text, 60) }); }
                } else if (m.type === 'delMsg') {
                    const x = db.messages.find((y) => y.id === m.id);
                    if (!x || (x.name !== name && !mod)) return;
                    db.messages = db.messages.filter((y) => y !== x);
                    all({ type: 'del', kind: 'msg', id: x.id });
                    if (x.name !== name) { log(name, 'delMsg', x.name, x.text); notify(keyOf(x.name), { type: 'mod', from: '', text: 'Ваше сообщение в чате удалено модератором' }); }
                } else {
                    const r = db.reels.find((x) => x.id === m.id);
                    if (!r || (r.by !== name && !mod)) return;
                    db.reels = db.reels.filter((x) => x !== r);
                    all({ type: 'del', kind: 'reel', id: r.id });
                    if (r.by !== name) { log(name, 'delReel', r.by, r.title); notify(keyOf(r.by), { type: 'mod', from: '', text: 'Ваш грамм удалён модератором: ' + clean(r.title, 60) }); }
                }
                pushAdmin();
            } else if (m.type === 'reweigh') {
                if (!kgOk(m.kg)) return;
                a.kg = Math.round(+m.kg); a.av = avatar(a.kg);
                toUser(key, { type: 'me', me: meOf(a) });
                all({ type: 'users', users: publicUsers() });
            } else if (m.type === 'passwd') {
                const np = typeof m.pass === 'string' ? m.pass : '';
                const id = ws.ip + '|pw|' + key;
                if (throttled(id)) return send(ws, { type: 'passwdRes', ok: false, error: 'Слишком много попыток. Подождите 10 минут' });
                if (np.length < 6 || np.length > 100) return send(ws, { type: 'passwdRes', ok: false, error: 'Пароль: от 6 до 100 символов' });
                if (typeof m.old !== 'string' || m.old.length > 100 || !(await checkPass(a, m.old))) { failed(id); return send(ws, { type: 'passwdRes', ok: false, error: 'Текущий пароль неверный' }); }
                Object.assign(a, await hashPass(np));
                for (const [h, s] of Object.entries(db.sessions)) if (s.key === key && h !== ws.th) delete db.sessions[h]; // остальные устройства выходят
                send(ws, { type: 'passwdRes', ok: true });
            } else if (m.type === 'logout') {
                delete db.sessions[ws.th]; ws.key = null; ws.th = null;
                send(ws, { type: 'bye' });
            } else if (m.type === 'readNotifs') {
                const ids = Array.isArray(m.ids) ? m.ids : null;
                (db.notifs[key] || []).forEach((n) => { if (!ids || ids.includes(n.id)) n.read = true; });
            } else if (m.type === 'clearNotifs') {
                db.notifs[key] = [];
            } else if (m.type === 'adm') {
                return await admin(ws, a, m);
            } else return;
            save();
        } catch (e) { console.error('ws error:', e && e.message); }
    });
});

// ───────── Запуск: миграция старых данных и аккаунт админа ─────────
delete db.users; // в старой версии пользователи были гостями без паролей
db.messages.forEach((x) => { if (!x.id) x.id = rid(); });
db.posts.forEach((p) => (p.comments || []).forEach((c) => { if (!c.id) c.id = rid(); }));
for (const [h, s] of Object.entries(db.sessions)) if (Date.now() - s.ts > SESSION_MS) delete db.sessions[h];
(async () => {
  const name = cname(process.env.ADMIN_NAME || 'admin').trim() || 'admin', envPass = process.env.ADMIN_PASS;
  const hasAdmin = Object.values(db.accounts).some((x) => x.role === 'admin');
  if (!envPass && hasAdmin) return;
  const pass = envPass || crypto.randomBytes(6).toString('base64url'), k = keyOf(name);
  const h = await hashPass(pass);
  let a = db.accounts[k];
  if (a) { Object.assign(a, h, { role: 'admin', banned: null }); }
  else a = db.accounts[k] = { name, ...h, kg: 0, av: '🛡️', role: 'admin', perms: [], banned: null, created: Date.now(), lastSeen: 0 };
  for (const [sh, s] of Object.entries(db.sessions)) if (s.key === k) delete db.sessions[sh];
  save();
  if (envPass) console.log(`Админ: «${name}», пароль берётся из ADMIN_PASS`);
  else console.log(`\n=== Создан аккаунт администратора ===\n  имя:    ${name}\n  пароль: ${pass}\n  Пароль показан один раз. Сменить: кнопка «Сменить пароль» на главной,\n  либо запустить с ADMIN_PASS=новый_пароль (Windows: set ADMIN_PASS=... && node server.js)\n=====================================\n`);
})();
