// Группы, паблики и истории. Подключается из server.js: require('./groups')(ctx)
module.exports = (c) => {
  const { db, all, toUser, notify, keyOf, rid, clean, can, snip, cleanCircle, keepCircles, authed } = c;
  db.groups = db.groups || {};
  db.stories = db.stories || [];
  const DAY = 864e5;
  const KINDS = ['group', 'public']; // group — пишут все участники, public — пишет только владелец
  const liveStories = () => (db.stories = db.stories.filter((s) => Date.now() - s.ts < DAY));
  const info = (g) => ({ id: g.id, name: g.name, about: g.about, kind: g.kind, emoji: g.emoji, owner: g.owner, ts: g.ts, members: Object.values(g.members) });
  const toMembers = (g, o) => { const s = JSON.stringify(o); authed().forEach((w) => g.members[w.key] && w.send(s)); };
  const okImg = (s) => typeof s === 'string' && s.startsWith('data:image/jpeg;base64,') && s.length <= 450000;
  const pubStory = (s, viewer) => ({ id: s.id, name: s.name, kg: s.kg, ts: s.ts, img: s.img, text: s.text, bg: s.bg, likes: s.likes, vc: Object.keys(s.views).length, views: viewer === s.name ? Object.keys(s.views) : undefined });

  return {
    init(ws, a) {
      ws.send(JSON.stringify({ type: 'social', groups: Object.values(db.groups).map(info), stories: liveStories().map((s) => pubStory(s, a.name)) }));
    },
    // true — сообщение обработано здесь
    handle(m, a, ws) {
      const name = a.name, kg = a.kg, av = a.av, key = keyOf(a.name), now = Date.now();
      const g = m.id && db.groups[m.id];
      const send = (o) => ws.send(JSON.stringify(o));
      switch (m.type) {
        case 'gCreate': {
          const nm = clean(m.name, 30).trim();
          if (nm.length < 2 || !KINDS.includes(m.kind)) return send({ type: 'gErr', text: 'Название от 2 символов' });
          if (Object.values(db.groups).filter((x) => x.owner === name).length >= 5) return send({ type: 'gErr', text: 'Можно создать не больше 5 сообществ' });
          if (Object.values(db.groups).some((x) => x.name.toLowerCase() === nm.toLowerCase())) return send({ type: 'gErr', text: 'Такое название уже занято' });
          const ng = { id: rid(), name: nm, about: clean(m.about, 200), kind: m.kind, emoji: clean(m.emoji, 4) || (m.kind === 'public' ? '📣' : '👥'), owner: name, ts: now, members: { [key]: name }, posts: [] };
          db.groups[ng.id] = ng;
          all({ type: 'gNew', g: info(ng), by: name });
          return true;
        }
        case 'gJoin': {
          if (!g || g.members[key]) return true;
          g.members[key] = name;
          all({ type: 'gInfo', g: info(g) });
          notify(keyOf(g.owner), { type: 'join', from: name, kg, ref: g.id, text: g.name });
          return true;
        }
        case 'gLeave': {
          if (!g || g.owner === name || !g.members[key]) return true;
          delete g.members[key];
          all({ type: 'gInfo', g: info(g) });
          return true;
        }
        case 'gDel': {
          if (!g || (g.owner !== name && !can(a, 'delete_content'))) return true;
          delete db.groups[g.id];
          all({ type: 'gGone', id: g.id });
          return true;
        }
        case 'gOpen': {
          if (g) send({ type: 'gPosts', id: g.id, posts: g.posts });
          return true;
        }
        case 'gPost': {
          if (!g || !g.members[key] || (g.kind === 'public' && g.owner !== name)) return true;
          const text = clean(m.text, 600), img = okImg(m.img) ? m.img : '', circle = cleanCircle(m.circle);
          if (!text.trim() && !img && !circle) return true;
          const post = { id: rid(), name, kg, av, text, img, likes: {}, comments: [], ts: now };
          if (circle) post.circle = circle;
          g.posts.unshift(post);
          g.posts = keepCircles(g.posts.slice(0, 100), 8);
          toMembers(g, { type: 'gPost', id: g.id, post });
          Object.keys(g.members).forEach((k) => notify(k, { type: 'gpost', from: name, kg, ref: g.id, text: g.name + ': ' + (snip(post) || '🔵 кружок') }));
          return true;
        }
        case 'gComment': {
          const p = g && g.posts.find((x) => x.id === m.postId), text = clean(m.text, 300);
          if (!p || !g.members[key] || !text.trim()) return true;
          const comment = { id: rid(), name, kg, av, text, ts: now };
          p.comments = [...p.comments, comment].slice(-200);
          toMembers(g, { type: 'gComment', id: g.id, postId: p.id, comment });
          notify(keyOf(p.name), { type: 'gcomment', from: name, kg, ref: g.id, text: clean(text, 100) });
          return true;
        }
        case 'gLike': {
          const p = g && g.posts.find((x) => x.id === m.postId);
          if (!p || !g.members[key]) return true;
          if (Object.hasOwn(p.likes, name)) delete p.likes[name]; else { p.likes[name] = kg; notify(keyOf(p.name), { type: 'glike', from: name, kg, ref: g.id, text: snip(p) || g.name }); }
          toMembers(g, { type: 'gLikes', id: g.id, postId: p.id, likes: p.likes });
          return true;
        }
        case 'gDelPost': {
          const p = g && g.posts.find((x) => x.id === m.postId);
          if (!p || (p.name !== name && g.owner !== name && !can(a, 'delete_content'))) return true;
          g.posts = g.posts.filter((x) => x !== p);
          toMembers(g, { type: 'gPostGone', id: g.id, postId: p.id });
          return true;
        }
        // ───── Истории (живут сутки) ─────
        case 'storyAdd': {
          const img = okImg(m.img) ? m.img : '', text = clean(m.text, 200).trim();
          if (!img && !text) return true;
          if (liveStories().filter((s) => s.name === name).length >= 10) return send({ type: 'gErr', text: 'Не больше 10 историй в сутки' });
          const s = { id: rid(), name, kg, ts: now, img, text, bg: Math.max(0, Math.min(5, +m.bg | 0)), views: {}, likes: {} };
          db.stories.push(s);
          all({ type: 'story', s: pubStory(s, null), by: name });
          return true;
        }
        case 'storyView': {
          const s = db.stories.find((x) => x.id === m.id);
          if (!s || s.name === name || s.views[name]) return true;
          s.views[name] = now;
          all({ type: 'storyViews', id: s.id, vc: Object.keys(s.views).length });
          toUser(keyOf(s.name), { type: 'storyViewers', id: s.id, views: Object.keys(s.views) });
          return true;
        }
        case 'storyLike': {
          const s = db.stories.find((x) => x.id === m.id);
          if (!s) return true;
          if (Object.hasOwn(s.likes, name)) delete s.likes[name]; else { s.likes[name] = kg; notify(keyOf(s.name), { type: 'storyLike', from: name, kg, ref: s.id, text: s.text || '📷 история' }); }
          all({ type: 'storyLikes', id: s.id, likes: s.likes });
          return true;
        }
        case 'storyDel': {
          const s = db.stories.find((x) => x.id === m.id);
          if (!s || (s.name !== name && !can(a, 'delete_content'))) return true;
          db.stories = db.stories.filter((x) => x !== s);
          all({ type: 'storyGone', id: s.id });
          return true;
        }
      }
      return false;
    },
  };
};
