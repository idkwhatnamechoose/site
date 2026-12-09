'use strict';
/* ══════════════════════════════════════════════════════════════════
   САТСУМА ГАРАЖ · вся логика сайта
   Режимы:
     • demo     — ключи Supabase не заданы: аккаунты и посты живут в
                  localStorage браузера (честная подпись ДЕМО)
     • supabase — ключи заданы в config.js: настоящие аккаунты,
                  общая лента, скриншоты в Supabase Storage
   ══════════════════════════════════════════════════════════════════ */

/* ── утилиты ───────────────────────────────────────────────────── */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const escapeHtml = (str) =>
  String(str ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[ch]));
const plural = (n, one, few, many) => {
  const mod100 = Math.abs(n) % 100, mod10 = n % 10;
  if (mod100 > 10 && mod100 < 20) return many;
  if (mod10 > 1 && mod10 < 5) return few;
  if (mod10 === 1) return one;
  return many;
};
const timeAgo = (iso) => {
  const diff = Math.max(0, Date.now() - new Date(iso).getTime());
  const min = Math.floor(diff / 60000);
  if (min < 1) return 'только что';
  if (min < 60) return `${min} ${plural(min, 'минуту', 'минуты', 'минут')} назад`;
  const hrs = Math.floor(min / 60);
  if (hrs < 24) return `${hrs} ${plural(hrs, 'час', 'часа', 'часов')} назад`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days} ${plural(days, 'день', 'дня', 'дней')} назад`;
  return new Date(iso).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
};
const hashHue = (str) => {
  let h = 0;
  for (let i = 0; i < String(str).length; i++) h = (h * 31 + String(str).charCodeAt(i)) | 0;
  const palette = ['#b5442c', '#2f4f3e', '#5b7a8c', '#6e5570', '#8a6d2f'];
  return palette[Math.abs(h) % palette.length];
};
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `id-${Date.now()}-${Math.random().toString(36).slice(2)}`);

const toastEl = $('#toast');
let toastTimer = null;
const toast = (msg) => {
  toastEl.textContent = msg;
  toastEl.classList.add('is-visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('is-visible'), 3400);
};

/* ── конфигурация и режим ──────────────────────────────────────── */
const cfg = window.MSC_CONFIG || {};
const SUPABASE_ON = Boolean(cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY && window.supabase);
const supa = SUPABASE_ON ? window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY) : null;

const CATEGORIES = {
  screenshots: 'Скриншоты',
  funny: 'Смешные моменты',
  build: 'Сборка и ремонт',
  stories: 'Истории за рулём',
  memes: 'Мемы и оффтоп',
};

const state = {
  mode: SUPABASE_ON ? 'supabase' : 'demo',
  user: null, // { id, name }
  posts: [],
  filter: 'all',
  query: '',
  sort: 'new',
  commentsCache: new Map(),
  openComments: new Set(),
};

/* ══════════════════════════════════════════════════════════════════
   ХРАНИЛИЩА
   ══════════════════════════════════════════════════════════════════ */

/* --- DEMO: localStorage ------------------------------------------ */
const DEMO_KEYS = { posts: 'mscg.v1.posts', users: 'mscg.v1.users', session: 'mscg.v1.session' };
const demoRead = (key, fallback) => {
  try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : fallback; }
  catch { return fallback; }
};
const demoWrite = (key, value) => {
  try { localStorage.setItem(key, JSON.stringify(value)); return true; }
  catch { return false; }
};
const sha256 = async (text) => {
  if (window.crypto?.subtle) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  // крайний случай для совсем старых браузеров — честное предупреждение в UI
  return `plain:${text}`;
};
const seedDemo = () => {
  if (demoRead(DEMO_KEYS.posts, null)) return;
  const now = Date.now();
  const iso = (msAgo) => new Date(now - msAgo).toISOString();
  const seeds = [
    {
      id: uid(), author_id: 'seed-1', author_name: 'КупеУОзера',
      title: 'Сатсума в облаке пыли: грунт у воронки',
      body: 'Выехал на грунт без зеркала. Зеркало нашлось в канаве в трёх километрах дальше. Хорошего дня всем!',
      category: 'screenshots', image: 'assets/img/demo-drift.jpg', created_at: iso(3 * 3600e3),
      likes: ['seed-a', 'seed-b', 'seed-c', 'seed-d', 'seed-e', 'seed-f', 'seed-g', 'seed-h', 'seed-i', 'seed-j', 'seed-k'],
      comments: [
        { id: uid(), author_name: 'МеханикИзСарая', body: 'Главное — не в воронку. Воронка не прощает.', created_at: iso(2 * 3600e3) },
        { id: uid(), author_name: 'ТётяСирка', body: 'Осторожнее, милок. Машине столько же, сколько тебе осталось до пенсии.', created_at: iso(1 * 3600e3) },
      ],
    },
    {
      id: uid(), author_id: 'seed-2', author_name: 'МеханикИзСарая',
      title: 'Поршни: 8 штук, лежали в траве',
      body: 'Перекрутил на 7800. Разбор полётов провёл, поршни наклеивал на фанеру для наглядности. Никому не рекомендую. Выставка в сарае по субботам.',
      category: 'build', image: 'assets/img/demo-engine.jpg', created_at: iso(26 * 3600e3),
      likes: ['seed-a', 'seed-b', 'seed-c', 'seed-d', 'seed-e', 'seed-f', 'seed-g', 'seed-h', 'seed-i', 'seed-j', 'seed-k', 'seed-l', 'seed-m'],
      comments: [
        { id: uid(), author_name: 'Грунтовка95', body: 'Классика. У всех был такой движок. У меня до сих пор лежит.', created_at: iso(20 * 3600e3) },
      ],
    },
    {
      id: uid(), author_id: 'seed-3', author_name: 'ЗимнийТойво',
      title: 'Déjà vu под снегом',
      body: 'Снега по колено, фары есть, задней передачи — нет. Зима близко. Она вообще-то уже здесь, если честно.',
      category: 'funny', image: 'assets/img/demo-snow.jpg', created_at: iso(50 * 3600e3),
      likes: ['seed-a', 'seed-b', 'seed-c', 'seed-d', 'seed-e', 'seed-f', 'seed-g', 'seed-h'],
      comments: [
        { id: uid(), author_name: 'КупеУОзера', body: 'Грело бы летом — хоть так жаловаться не будешь.', created_at: iso(40 * 3600e3) },
      ],
    },
  ];
  demoWrite(DEMO_KEYS.posts, seeds);
};
const demoStore = {
  async getSession() { return demoRead(DEMO_KEYS.session, null); },
  async signUp(name, password) {
    const clean = String(name || '').trim();
    if (!/^[A-Za-zА-Яа-яЁё0-9_\-]{3,24}$/.test(clean)) throw new Error('Имя: 3–24 символа, буквы, цифры, _ и -');
    if (String(password).length < 6) throw new Error('Пароль: минимум 6 символов');
    const users = demoRead(DEMO_KEYS.users, []);
    if (users.some((u) => u.name.toLowerCase() === clean.toLowerCase())) throw new Error('Такое имя в гараже уже занято');
    const user = { id: uid(), name: clean, passHash: await sha256(password) };
    users.push(user);
    demoWrite(DEMO_KEYS.users, users);
    const session = { id: user.id, name: user.name };
    demoWrite(DEMO_KEYS.session, session);
    return session;
  },
  async signIn(name, password) {
    const users = demoRead(DEMO_KEYS.users, []);
    const found = users.find((u) => u.name.toLowerCase() === String(name || '').trim().toLowerCase());
    if (!found) throw new Error('Такого имени в гараже нет — зарегистрируйся');
    const hash = await sha256(password);
    if (hash !== found.passHash) throw new Error('Неверный пароль. Бывает даже у лучших механиков.');
    const session = { id: found.id, name: found.name };
    demoWrite(DEMO_KEYS.session, session);
    return session;
  },
  async signOut() { localStorage.removeItem(DEMO_KEYS.session); },
  async getPosts() {
    seedDemo();
    const posts = demoRead(DEMO_KEYS.posts, []);
    const session = demoRead(DEMO_KEYS.session, null);
    return posts
      .map((p) => ({
        ...p,
        likes: p.likes.length,
        comments: p.comments.length,
        liked: session ? p.likes.includes(session.id) : false,
      }))
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  },
  async addPost({ title, body, category, image }) {
    const session = demoRead(DEMO_KEYS.session, null);
    if (!session) throw new Error('Сначала войди в гараж');
    const posts = demoRead(DEMO_KEYS.posts, []);
    posts.push({
      id: uid(), author_id: session.id, author_name: session.name,
      title: title.trim(), body: body.trim(), category, image: image || null,
      created_at: new Date().toISOString(), likes: [], comments: [],
    });
    if (!demoWrite(DEMO_KEYS.posts, posts)) throw new Error('Не влезло в localStorage — картинка слишком тяжёлая. Убери фото или сделай меньше.');
  },
  async toggleLike(postId) {
    const session = demoRead(DEMO_KEYS.session, null);
    if (!session) throw new Error('Сначала войди — лайки только для своих');
    const posts = demoRead(DEMO_KEYS.posts, []);
    const post = posts.find((p) => p.id === postId);
    if (!post) return;
    post.likes = post.likes.includes(session.id) ? post.likes.filter((id) => id !== session.id) : [...post.likes, session.id];
    demoWrite(DEMO_KEYS.posts, posts);
  },
  async listComments(postId) {
    const posts = demoRead(DEMO_KEYS.posts, []);
    return posts.find((p) => p.id === postId)?.comments ?? [];
  },
  async addComment(postId, body) {
    const session = demoRead(DEMO_KEYS.session, null);
    if (!session) throw new Error('Сначала войди в гараж');
    const posts = demoRead(DEMO_KEYS.posts, []);
    const post = posts.find((p) => p.id === postId);
    if (!post) return;
    post.comments.push({ id: uid(), author_name: session.name, body: body.trim(), created_at: new Date().toISOString() });
    demoWrite(DEMO_KEYS.posts, posts);
  },
};

/* --- SUPABASE: облако --------------------------------------------- */
const supabaseStore = {
  async getSession() {
    const { data } = await supa.auth.getSession();
    const s = data?.session;
    if (!s) return null;
    const metaName = s.user.user_metadata?.username;
    return { id: s.user.id, name: metaName || (s.user.email || 'satsuma').split('@')[0] };
  },
  async signUp(name, password, email) {
    const clean = String(name || '').trim();
    if (!/^[A-Za-zА-Яа-яЁё0-9_\-]{3,24}$/.test(clean)) throw new Error('Имя: 3–24 символа, буквы, цифры, _ и -');
    const { data, error } = await supa.auth.signUp({ email, password, options: { data: { username: clean } } });
    if (error) throw new Error(translateAuthError(error));
    if (!data.session) throw new Error('Почти готово! Проверь почту и подтверди email — потом возвращайся входить.');
    return { id: data.user.id, name: clean };
  },
  async signIn(_name, password, email) {
    const { data, error } = await supa.auth.signInWithPassword({ email, password });
    if (error) throw new Error(translateAuthError(error));
    const metaName = data.user.user_metadata?.username;
    return { id: data.user.id, name: metaName || (email || 'satsuma').split('@')[0] };
  },
  async signOut() { await supa.auth.signOut(); },
  async signInWithProvider(provider) {
    const { error } = await supa.auth.signInWithOAuth({
      provider,
      options: { redirectTo: window.location.origin + window.location.pathname },
    });
    if (error) throw new Error(translateAuthError(error));
  },
  async getPosts() {
    const { data, error } = await supa
      .from('posts')
      .select('id, title, body, category, image_url, created_at, author:profiles!posts_author_fkey(username), likes(count), comments(count)')
      .order('created_at', { ascending: false })
      .limit(60);
    if (error) throw new Error('Гараж не открывается: ' + error.message);
    let likedSet = new Set();
    const session = await this.getSession();
    if (session) {
      const { data: likedRows } = await supa.from('likes').select('post_id').eq('user_id', session.id);
      likedSet = new Set((likedRows || []).map((r) => r.post_id));
    }
    return (data || []).map((p) => ({
      id: p.id,
      author_id: null,
      author_name: p.author?.username || 'аноним',
      title: p.title,
      body: p.body,
      category: p.category,
      image: p.image_url || null,
      created_at: p.created_at,
      likes: p.likes?.[0]?.count ?? 0,
      comments: p.comments?.[0]?.count ?? 0,
      liked: likedSet.has(p.id),
    }));
  },
  async addPost({ title, body, category, image }) {
    const session = await this.getSession();
    if (!session) throw new Error('Сначала войди в гараж');
    let imageUrl = null;
    if (image) {
      const blob = await (await fetch(image)).blob();
      const path = `${session.id}/${uid()}.jpg`;
      const { error: uploadError } = await supa.storage.from('screenshots').upload(path, blob, { contentType: 'image/jpeg', upsert: false });
      if (uploadError) throw new Error('Картинка не загрузилась: ' + uploadError.message);
      imageUrl = supa.storage.from('screenshots').getPublicUrl(path).data.publicUrl;
    }
    const { error } = await supa.from('posts').insert({ author: session.id, title: title.trim(), body: body.trim(), category, image_url: imageUrl });
    if (error) throw new Error('Пост не улетел: ' + error.message);
  },
  async toggleLike(postId) {
    const session = await this.getSession();
    if (!session) throw new Error('Сначала войди — лайки только для своих');
    const { data } = await supa.from('likes').select('post_id').eq('post_id', postId).eq('user_id', session.id).maybeSingle();
    if (data) {
      const { error } = await supa.from('likes').delete().eq('post_id', postId).eq('user_id', session.id);
      if (error) throw new Error(error.message);
    } else {
      const { error } = await supa.from('likes').insert({ post_id: postId, user_id: session.id });
      if (error) throw new Error(error.message);
    }
  },
  async listComments(postId) {
    const { data, error } = await supa
      .from('comments')
      .select('id, body, created_at, author:profiles!comments_author_fkey(username)')
      .eq('post_id', postId)
      .order('created_at', { ascending: true })
      .limit(100);
    if (error) return [];
    return (data || []).map((c) => ({ id: c.id, author_name: c.author?.username || 'аноним', body: c.body, created_at: c.created_at }));
  },
  async addComment(postId, body) {
    const session = await this.getSession();
    if (!session) throw new Error('Сначала войди в гараж');
    const { error } = await supa.from('comments').insert({ post_id: postId, author: session.id, body: body.trim() });
    if (error) throw new Error(error.message);
  },
};
const translateAuthError = (error) => {
  const msg = (error?.message || '').toLowerCase();
  if (msg.includes('invalid login credentials')) return 'Неверный email или пароль.';
  if (msg.includes('already registered') || msg.includes('already been registered')) return 'Такой email уже зарегистрирован — просто войди.';
  if (msg.includes('password')) return 'Пароль слабоват или слишком короткий (минимум 6 символов).';
  if (msg.includes('email')) return 'Похоже, с email что-то не так. Проверь опечатки.';
  return 'Что-то пошло не так: ' + (error?.message || 'неизвестная ошибка');
};
const store = SUPABASE_ON ? supabaseStore : demoStore;

/* ══════════════════════════════════════════════════════════════════
   ИНТЕРФЕЙС
   ══════════════════════════════════════════════════════════════════ */

/* --- статистика с анимацией -------------------------------------- */
const animateNumber = (el, target) => {
  const from = parseInt((el.textContent.match(/\d+/) || ['0'])[0], 10) || 0;
  if (from === target) { el.textContent = String(target); return; }
  const duration = 900, start = performance.now();
  const tick = (t) => {
    const p = Math.min(1, (t - start) / duration);
    const eased = 1 - Math.pow(2, -10 * p);
    el.textContent = String(Math.round(from + (target - from) * (p < 1 ? eased : 1)));
    if (p < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
};
const updateStats = () => {
  const posts = state.posts.length;
  const likes = state.posts.reduce((sum, p) => sum + (p.likes || 0), 0);
  const comments = state.posts.reduce((sum, p) => sum + (p.comments || 0), 0);
  animateNumber($('#statPosts'), posts);
  animateNumber($('#statLikes'), likes);
  animateNumber($('#statComments'), comments);
};

/* --- фильтры / чипы ----------------------------------------------- */
const renderChips = () => {
  const wrap = $('#categoryChips');
  const counts = state.posts.reduce((acc, p) => { acc[p.category] = (acc[p.category] || 0) + 1; return acc; }, {});
  const total = state.posts.length;
  const makeChip = (value, label, count) =>
    `<button class="chip${state.filter === value ? ' is-active' : ''}" data-filter="${value}" role="tab" aria-selected="${state.filter === value}">${escapeHtml(label)}<span class="chip__count">${count}</span></button>`;
  wrap.innerHTML = makeChip('all', 'Все', total) + Object.entries(CATEGORIES).map(([key, label]) => makeChip(key, label, counts[key] || 0)).join('');
};

/* --- видимый список постов ---------------------------------------- */
const visiblePosts = () => {
  let list = [...state.posts];
  if (state.filter !== 'all') list = list.filter((p) => p.category === state.filter);
  if (state.query) {
    const q = state.query.toLowerCase();
    list = list.filter((p) => [p.title, p.body, p.author_name, CATEGORIES[p.category] || ''].join(' ').toLowerCase().includes(q));
  }
  if (state.sort === 'top') list.sort((a, b) => (b.likes || 0) - (a.likes || 0));
  return list;
};

const heartSvg = '<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" d="M12 20.7C7 16.9 3 13.3 3 9.2 3 6.3 5.2 4 8 4c1.6 0 3 .7 4 1.9C13 4.7 14.4 4 16 4c2.8 0 5 2.3 5 5.2 0 4.1-4 7.7-9 11.5z"/></svg>';
const commentSvg = '<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" d="M4 4h16v12H8l-4 4V4z"/></svg>';
const shareSvg = '<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" d="M12 3v13M8 7l4-4 4 4M5 15v5h14v-5"/></svg>';
const sendSvg = '<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><path fill="currentColor" d="M3 11.5 21 2l-4.5 18-3.6-7.9L3 11.5z"/></svg>';

const postCardHtml = (p) => {
  const catLabel = CATEGORIES[p.category] || p.category;
  const safeImg = p.image && (String(p.image).startsWith('data:image/') || String(p.image).startsWith('https://') || String(p.image).startsWith('assets/'))
    ? `<div class="post__media"><span class="post__cat post__cat--${escapeHtml(p.category)}">${escapeHtml(catLabel)}</span><img src="${escapeHtml(p.image)}" alt="Скриншот к посту «${escapeHtml(p.title)}»" loading="lazy" onerror="this.closest('.post__media').style.display='none'"></div>`
    : `<div class="post__media post__media--noimg"><span class="post__cat post__cat--${escapeHtml(p.category)}">${escapeHtml(catLabel)}</span></div>`;
  const initial = escapeHtml((p.author_name || '?').trim().charAt(0).toUpperCase());
  return `
  <article class="post card" id="post-${escapeHtml(p.id)}" data-post-id="${escapeHtml(p.id)}">
    ${safeImg}
    <div class="post__body">
      <div class="post__meta">
        <span class="avatar" style="background:${hashHue(p.author_name || '?')}">${initial}</span>
        <span>
          <span class="post__author">${escapeHtml(p.author_name || 'аноним')}</span><br>
          <span class="post__time">${escapeHtml(timeAgo(p.created_at))}</span>
        </span>
      </div>
      <h3 class="post__title">${escapeHtml(p.title)}</h3>
      ${p.body ? `<p class="post__text">${escapeHtml(p.body)}</p>` : ''}
      <div class="post__footer">
        <button class="icon-btn like-btn${p.liked ? ' is-liked' : ''}" data-action="like" aria-pressed="${Boolean(p.liked)}" aria-label="Нравится">${heartSvg}<span class="like-count">${p.likes ?? 0}</span></button>
        <button class="icon-btn" data-action="comments" aria-expanded="${state.openComments.has(p.id)}" aria-label="Комментарии">${commentSvg}<span class="comment-count">${p.comments ?? 0}</span></button>
        <button class="icon-btn icon-btn--share" data-action="share" aria-label="Копировать ссылку на пост">${shareSvg}</button>
      </div>
    </div>
    <div class="comments" data-comments-panel ${state.openComments.has(p.id) ? '' : 'hidden'}>
      <div class="comments__list" data-comments-list><p class="fineprint">Открываю тетрадь…</p></div>
      <form class="comments__form" data-comments-form autocomplete="off">
        <input type="text" name="comment" maxlength="1000" placeholder="Напиши что-нибудь доброе про Сатсуму…" aria-label="Комментарий" required>
        <button type="submit" aria-label="Отправить комментарий">${sendSvg}</button>
      </form>
    </div>
  </article>`;
};

const renderPosts = () => {
  const grid = $('#postsGrid');
  const list = visiblePosts();
  $('#feedEmpty').hidden = list.length !== 0;
  grid.hidden = list.length === 0;
  grid.innerHTML = list.map(postCardHtml).join('');
  // дозагружаем открытые комментарии после перерисовки
  state.openComments.forEach((postId) => { loadComments(postId); });
};

const renderAll = () => { renderChips(); renderPosts(); updateStats(); };

/* --- комментарии ---------------------------------------------------- */
const commentsListHtml = (comments) =>
  comments.length
    ? comments.map((c) => `<p class="comment"><b>${escapeHtml(c.author_name)}</b>${escapeHtml(c.body)}</p>`).join('')
    : '<p class="fineprint">Комментариев нет. Только тишина и далёкий звук трахтора.</p>';

const loadComments = async (postId) => {
  const listEl = $(`[data-post-id="${CSS.escape(postId)}"] [data-comments-list]`);
  if (!listEl) return;
  try {
    const comments = await store.listComments(postId);
    state.commentsCache.set(postId, comments);
    listEl.innerHTML = commentsListHtml(comments);
  } catch {
    listEl.innerHTML = '<p class="fineprint">Комментарии не загрузились. Трактор завёлся и всё заглушил.</p>';
  }
};

const toggleComments = async (postId, btn) => {
  const panel = $(`[data-post-id="${CSS.escape(postId)}"] [data-comments-panel]`);
  if (!panel) return;
  const willOpen = panel.hidden;
  panel.hidden = !willOpen;
  btn.setAttribute('aria-expanded', String(willOpen));
  if (willOpen) {
    state.openComments.add(postId);
    await loadComments(postId);
  } else {
    state.openComments.delete(postId);
  }
};

/* --- действия с постами (делегирование) --------------------------- */
$('#postsGrid').addEventListener('click', async (event) => {
  const actionEl = event.target.closest('[data-action]');
  if (!actionEl) return;
  const card = actionEl.closest('[data-post-id]');
  const postId = card?.dataset.postId;
  if (!postId) return;
  const action = actionEl.dataset.action;

  if (action === 'like') {
    if (!state.user) { openAuthModal(); toast('Лайк — только своим: сначала войди'); return; }
    const post = state.posts.find((p) => p.id === postId);
    const delta = post?.liked ? -1 : 1;
    if (post) { post.liked = !post.liked; post.likes = Math.max(0, (post.likes || 0) + delta); }
    actionEl.classList.toggle('is-liked', Boolean(post?.liked));
    actionEl.setAttribute('aria-pressed', String(Boolean(post?.liked)));
    $('.like-count', actionEl).textContent = String(post?.likes ?? 0);
    updateStats();
    try { await store.toggleLike(postId); }
    catch (err) {
      if (post) { post.liked = !post.liked; post.likes = Math.max(0, (post.likes || 0) - delta); }
      actionEl.classList.toggle('is-liked', Boolean(post?.liked));
      $('.like-count', actionEl).textContent = String(post?.likes ?? 0);
      toast(err.message || 'Лайк улетел в кювет');
    }
    return;
  }

  if (action === 'comments') { await toggleComments(postId, actionEl); return; }

  if (action === 'share') {
    const link = `${window.location.origin}${window.location.pathname}#post-${postId}`;
    try { await navigator.clipboard.writeText(link); toast('Ссылка скопирована — друг тоже увидит'); }
    catch { toast('Ссылка: ' + link); }
  }
});

$('#postsGrid').addEventListener('submit', async (event) => {
  const form = event.target.closest('[data-comments-form]');
  if (!form) return;
  event.preventDefault();
  const card = form.closest('[data-post-id]');
  const postId = card?.dataset.postId;
  const input = form.elements.comment;
  const body = input.value.trim();
  if (!postId || !body) return;
  if (!state.user) { openAuthModal(); toast('Комментировать — только своим'); return; }
  try { await store.addComment(postId, body); }
  catch (err) { toast(err.message || 'Комментарий не улетел'); return; }
  input.value = '';
  const post = state.posts.find((p) => p.id === postId);
  if (post) post.comments = (post.comments || 0) + 1;
  $('.comment-count', card).textContent = String(post?.comments ?? '');
  await loadComments(postId);
  updateStats();
});

/* --- чипы, поиск, сортировка -------------------------------------- */
$('#categoryChips').addEventListener('click', (event) => {
  const chip = event.target.closest('[data-filter]');
  if (!chip) return;
  state.filter = chip.dataset.filter;
  renderChips();
  renderPosts();
});
$('#feedSearch').addEventListener('input', (event) => { state.query = event.target.value.trim(); renderPosts(); });
$('#feedSort').addEventListener('change', (event) => { state.sort = event.target.value; renderPosts(); });

/* ══════════════════════════════════════════════════════════════════
   АВТОРИЗАЦИЯ
   ══════════════════════════════════════════════════════════════════ */
const authModal = $('#authModal');
const authForm = $('#authForm');
const authError = $('#authError');
const tabSignin = $('#tabSignin');
const tabRegister = $('#tabRegister');
const authSubmit = $('#authSubmit');
let authTab = 'signin';

const isDemo = () => state.mode === 'demo';

const applyModeToAuthUi = () => {
  $('#modePill').textContent = isDemo() ? 'ДЕМО' : 'ONLINE';
  $('#modePill').title = isDemo()
    ? 'Демо-режим: аккаунты и посты живут только в этом браузере. Как включить облако — в README на GitHub.'
    : 'Живой режим: аккаунты и лента — в облаке (Supabase).';
  $('#modePill').classList.toggle('mode-pill--live', !isDemo());
  // поля формы под режим
  $('#fieldEmail').hidden = isDemo();
  $('#fieldDemoLogin').hidden = !isDemo();
  $('#authEmail').required = !isDemo();
  // GitHub-кнопка — только в живом режиме
  $('#authDivider').hidden = isDemo();
  $('#githubSigninBtn').hidden = isDemo();
  $('#googleSigninBtn').hidden = isDemo();
  $('#authNote').textContent = isDemo()
    ? 'Демо: аккаунт живёт в этом браузере. Настоящую регистрацию включает Supabase — см. README на GitHub.'
    : 'Аккаунт хранится в вашем Supabase-проекте. Пароль никогда не знает даже браузер.';
};

const switchAuthTab = (tab) => {
  authTab = tab;
  tabSignin.classList.toggle('is-active', tab === 'signin');
  tabRegister.classList.toggle('is-active', tab === 'register');
  tabSignin.setAttribute('aria-selected', String(tab === 'signin'));
  tabRegister.setAttribute('aria-selected', String(tab === 'register'));
  $('#fieldUsernameReg').hidden = !(tab === 'register' && !isDemo());
  $('#authUsername').required = tab === 'register' && !isDemo();
  authSubmit.textContent = tab === 'signin' ? 'Войти' : (isDemo() ? 'Создать демо-аккаунт' : 'Создать аккаунт');
  $('#authPassword').autocomplete = tab === 'signin' ? 'current-password' : 'new-password';
  authError.hidden = true;
};

const openAuthModal = () => {
  applyModeToAuthUi();
  switchAuthTab(authTab);
  authModal.classList.add('is-open');
  authModal.setAttribute('aria-hidden', 'false');
  document.body.style.overflow = 'hidden';
  setTimeout(() => $(isDemo() ? '#authDemoName' : '#authEmail')?.focus(), 60);
};
const closeAuthModal = () => {
  authModal.classList.remove('is-open');
  authModal.setAttribute('aria-hidden', 'true');
  document.body.style.overflow = '';
};

const updateAuthUI = () => {
  const loggedIn = Boolean(state.user);
  const authBtn = $('#authOpenBtn');
  authBtn.textContent = loggedIn ? state.user.name : 'Войти';
  $('#logoutBtn').hidden = !loggedIn;
  $('#composerLocked').hidden = loggedIn;
  $('#composerFields').hidden = !loggedIn;
};

tabSignin.addEventListener('click', () => switchAuthTab('signin'));
tabRegister.addEventListener('click', () => switchAuthTab('register'));
$$('[data-close-auth]').forEach((el) => el.addEventListener('click', closeAuthModal));
document.addEventListener('keydown', (event) => { if (event.key === 'Escape') closeAuthModal(); });
$('#authOpenBtn').addEventListener('click', openAuthModal);
$('#composerLoginBtn').addEventListener('click', openAuthModal);

authForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  authError.hidden = true;
  const email = $('#authEmail').value.trim();
  const password = $('#authPassword').value;
  const demoName = $('#authDemoName').value.trim();
  const regName = $('#authUsername').value.trim();
  authSubmit.disabled = true;
  try {
    if (isDemo()) {
      state.user = authTab === 'register' ? await demoStore.signUp(demoName, password) : await demoStore.signIn(demoName, password);
    } else if (authTab === 'register') {
      state.user = await supabaseStore.signUp(regName, password, email);
    } else {
      state.user = await supabaseStore.signIn(null, password, email);
    }
    updateAuthUI();
    closeAuthModal();
    authForm.reset();
    toast(authTab === 'register' ? `Добро пожаловать в гараж, ${state.user.name}!` : `С возвращением, ${state.user.name}!`);
    renderPosts(); // обновить «лайкнуто мной»
  } catch (err) {
    authError.textContent = err.message || 'Не получилось войти. Попробуй ещё раз.';
    authError.hidden = false;
  } finally {
    authSubmit.disabled = false;
  }
});

[['#githubSigninBtn', 'github'], ['#googleSigninBtn', 'google']].forEach(([selector, provider]) => {
  $(selector).addEventListener('click', async () => {
    authError.hidden = true;
    try { await supabaseStore.signInWithProvider(provider); }
    catch (err) { authError.textContent = err.message; authError.hidden = false; }
  });
});

$('#logoutBtn').addEventListener('click', async () => {
  try { await store.signOut(); } catch { /* выйти и так выйдем */ }
  state.user = null;
  updateAuthUI();
  renderPosts();
  toast('Вышел из гаража. Трактор заведётся и без тебя.');
});

/* ══════════════════════════════════════════════════════════════════
   КОМПОЗИТОР ПОСТА
   ══════════════════════════════════════════════════════════════════ */
const resizedImageDataUrl = (file) => new Promise((resolve, reject) => {
  if (!file.type.startsWith('image/')) return reject(new Error('Это не картинка. Только JPG/PNG/WebP.'));
  if (file.size > 8 * 1024 * 1024) return reject(new Error('Больше 8 МБ — Сатсума столько не везёт.'));
  const reader = new FileReader();
  reader.onerror = () => reject(new Error('Файл не прочитался. Попробуй другой.'));
  reader.onload = () => {
    const img = new Image();
    img.onerror = () => reject(new Error('Похоже, файл битый.'));
    img.onload = () => {
      const MAX = 1280;
      const scale = Math.min(1, MAX / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL('image/jpeg', 0.82));
    };
    img.src = reader.result;
  };
  reader.readAsDataURL(file);
});

let pendingImage = null;
const postImage = $('#postImage');
const imagePreview = $('#imagePreview');
const dropzoneHint = $('#dropzoneHint');

const showImagePreview = (dataUrl) => {
  pendingImage = dataUrl;
  $('#imagePreviewImg').src = dataUrl;
  imagePreview.hidden = false;
  dropzoneHint.hidden = true;
};
const clearImagePreview = () => {
  pendingImage = null;
  postImage.value = '';
  imagePreview.hidden = true;
  dropzoneHint.hidden = false;
};

postImage.addEventListener('change', async () => {
  const file = postImage.files?.[0];
  if (!file) return;
  try { showImagePreview(await resizedImageDataUrl(file)); }
  catch (err) { clearImagePreview(); toast(err.message); }
});
$('#imageRemove').addEventListener('click', (event) => { event.preventDefault(); event.stopPropagation(); clearImagePreview(); });
$('#dropzone').addEventListener('keydown', (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); postImage.click(); } });

const titleInput = $('#postTitle'), bodyInput = $('#postBody');
const syncCounters = () => { $('#titleCount').textContent = `${titleInput.value.length}/140`; $('#bodyCount').textContent = `${bodyInput.value.length}/1000`; };
titleInput.addEventListener('input', syncCounters);
bodyInput.addEventListener('input', syncCounters);

$('#composer').addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!state.user) { openAuthModal(); return; }
  const title = titleInput.value.trim(), body = bodyInput.value.trim();
  const category = $('#postCategory').value;
  if (title.length < 3) { toast('Заголовок — минимум 3 символа, Сатсума любит конкретику'); return; }
  const submitBtn = $('#postSubmit');
  submitBtn.disabled = true;
  submitBtn.textContent = 'Выкладываю…';
  try {
    await store.addPost({ title, body, category, image: pendingImage });
    state.posts = await store.getPosts();
    state.filter = 'all'; state.query = ''; $('#feedSearch').value = ''; $('#feedSort').value = 'new'; state.sort = 'new';
    renderAll();
    $('#composer').reset();
    syncCounters();
    clearImagePreview();
    toast('Выложено! Дядя Тойво одобряет.');
  } catch (err) {
    toast(err.message || 'Пост не улетел. Проверь соединение.');
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = 'Выложить в гараж';
  }
});

/* ══════════════════════════════════════════════════════════════════
   ЭНЦИКЛОПЕДИЯ: факты · FAQ · цитаты
   ══════════════════════════════════════════════════════════════════ */
const FACTS = [
  '<b>«AMP» — это не аббревиатура, а «сто ампер».</b> По-фински Satsuma AMP — сокращение от Sata-Amppeeri, прозвища Datsun 100A. Да, Сатсума названа в честь электрического тока.',
  '<b>Машине было 21 год на лето 1995-го.</b> 1974 год выпуска, номер VBX-403, и родители искренне считают, что это «полезный жизненный урок».',
  '<b>Зона силы — 4500–8000 об/мин.</b> Переключаешься выше 5700 — движок превращается в салют, а детали разлетаются по лесу. Потом собирай с кустов.',
  '<b>Главную пару можно заказать в мастерской.</b> С передаточным 3.700 верхняя передача увозит за 200 км/ч — в теории. На практике сначала найди прямую дорогу длиннее, чем 200 метров.',
  '<b>Satsuma GT — красный или зелёный с двумя карбюраторами</b> и примерно 70 л.с. Собирается из разбросанных по Перярви деталей. Достижение прилагается.',
  '<b>Кузов GT скупает Fleetari за 1200 mk.</b> Сумма смешная, но если Сатсума снова взорвалась — варианты есть. Не говори, что мы тебя не предупреждали.',
];
const factsGrid = $('#factsGrid');
factsGrid.innerHTML = FACTS.map((html, i) => `<div class="fact"><span class="fact__num">${i + 1}</span><p>${html}</p></div>`).join('');

const FAQ = [
  {
    q: 'Как сделать настоящую регистрацию на этом сайте?',
    a: 'Сайт статический (GitHub Pages), поэтому облако мы подключаем через <a href="https://supabase.com" target="_blank" rel="noopener noreferrer">Supabase</a> — бесплатно. Создай проект, выполни <code>supabase/schema.sql</code> в SQL Editor, впиши URL и anon key в <code>assets/js/config.js</code> — и всё: аккаунты, общая лента и хранение скриншотов. Пошагово — в <a href="https://github.com/idkwhatnamechoose/site#readme" target="_blank" rel="noopener noreferrer">README на GitHub</a>.',
  },
  {
    q: 'Куда уходят мои скриншоты и кто их видит?',
    a: 'В демо-режиме — никуда: только в localStorage твоего браузера. После подключения Supabase скриншоты загружаются в публичный бакет <code>screenshots</code>: их видит любой посетитель сайта (это и есть лента сообщества), но удалять и менять их может только автор. Без регистрации постить нельзя — RLS не пропустит.',
  },
  {
    q: 'С чего начать в самой игре?',
    a: 'С терпения и чистой ветоши. Осмотрись в сарае, найди блок двигателя и сиденье — тогда дядя Тойво «заметит», что ты живой, и одолжит синий фургон. Дальше по списку: собрать, завести, пройти инспекцию, ни разу не взорвать движок выше 5700 об/мин. Полное прохождение — это отдельный жанр.',
  },
  {
    q: 'Почему Сатсума не заводится после сборки?',
    a: 'Обычно виноват один из трёх: не подключён карбюратор/топливная магистраль, не хватает топлива в баке (само не нальётся), либо аккумулятор сел — зарядка на заряднике у дома. Расход бензина там не хилый: 28 л на 100 км, так что канистра — твой лучший друг.',
  },
  {
    q: 'А My Winter Car? Куда смотреть?',
    a: 'Релиз — 29 декабря 2025, события зимой 1998/99, около 200 деталей и перманентная смерть. Все советы из этого гаража применимы, только снег добавляет свои нюансы: и сломанная машина, и сломанный хозяин — это уже геймдизайн.',
  },
];
const faqList = $('#faqList');
faqList.innerHTML = FAQ.map((item, i) => `
  <div class="faq-item${i === 0 ? ' is-open' : ''}">
    <button class="faq-item__q" type="button" aria-expanded="${i === 0}">
      <span class="faq-item__icon" aria-hidden="true">+</span><span>${escapeHtml(item.q)}</span>
    </button>
    <div class="faq-item__a"><div class="faq-item__a-inner">${item.a}</div></div>
  </div>`).join('');
faqList.addEventListener('click', (event) => {
  const btn = event.target.closest('.faq-item__q');
  if (!btn) return;
  const item = btn.closest('.faq-item');
  item.classList.toggle('is-open');
  btn.setAttribute('aria-expanded', String(item.classList.contains('is-open')));
});

const QUOTES = [
  { text: 'Машина есть — уже хорошо. Документы, конечно, тоже желательны.', context: 'за кухонным столом' },
  { text: 'Сатсума не ржавая. Она… патинированная временем и дорогой.', context: 'у сарая, с пивом' },
  { text: 'Если не заводится — попробуй ещё раз. Опыт — великая штука.', context: 'на грунтовке' },
  { text: 'Налог? Я про никакого налога не слышал.', context: 'про уклонение, гордо' },
  { text: 'Это не поломка. Это характер.', context: 'глядя на дым из-под капота' },
  { text: 'Гараж сам себя не уберёт. А Сатсума — тем более.', context: 'на субботнике' },
  { text: 'Дорога в Перярви сама себя не проедет. И машина сама себя не починит.', context: 'на крыльце' },
  { text: 'Быстро ехать приятно. Медленно — тоже возможно. Если очень постараться.', context: 'в вираже у озера' },
  { text: 'Не переживай из-за ржавчины. Переживай из-за поршней.', context: 'с видом знатока' },
  { text: 'Телевизор не работает. Иди чини Сатсуму — там хотя бы свечи новые.', context: 'по хозяйству' },
  { text: 'В нашей деревне все всё друг про друга знают. Поэтому — хороший мальчик.', context: 'сверившись с мнением соседей' },
  { text: 'Лето короткое. Сатсума вечна. Ну… почти.', context: 'в закат' },
  { text: 'Кто с утра на механике — тот до вечера не унывает.', context: 'с утра, у станков' },
  { text: 'Бензин не пахнет. Бензин звучит. Особенно когда льёшь мимо воронки.', context: 'у канистры' },
];
let quoteIndex = -1;
let quoteCount = 0;
const quoteText = $('#quoteText'), quoteContext = $('#quoteContext'), quoteCounter = $('#quoteCounter');
const nextQuote = () => {
  let next;
  do { next = Math.floor(Math.random() * QUOTES.length); } while (QUOTES.length > 1 && next === quoteIndex);
  quoteIndex = next;
  quoteCount += 1;
  quoteText.textContent = QUOTES[quoteIndex].text;
  quoteContext.textContent = QUOTES[quoteIndex].context;
  quoteText.classList.remove('is-swapping');
  void quoteText.offsetWidth; // перезапуск анимации
  quoteText.classList.add('is-swapping');
  quoteCounter.textContent = `Мудростей за визит: ${quoteCount}`;
};
$('#quoteNext').addEventListener('click', nextQuote);
nextQuote();

/* ══════════════════════════════════════════════════════════════════
   МЕЛочи: тикер, бургер, скролл-спай, якоря постов
   ══════════════════════════════════════════════════════════════════ */
const tickerTrack = $('#tickerTrack');
const prefersReducedMotion = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
if (tickerTrack && !prefersReducedMotion) {
  tickerTrack.innerHTML += tickerTrack.innerHTML;
}

const burger = $('#burger'), navMobile = $('#navMobile');
burger.addEventListener('click', () => {
  const open = burger.getAttribute('aria-expanded') === 'true';
  burger.setAttribute('aria-expanded', String(!open));
  navMobile.classList.toggle('is-open', !open);
  navMobile.hidden = open;
});
$$('#navMobile a').forEach((a) => a.addEventListener('click', () => {
  burger.setAttribute('aria-expanded', 'false');
  navMobile.classList.remove('is-open');
  navMobile.hidden = true;
}));

const spyLinks = $$('.nav__links a[href^="#"]');
const spySections = spyLinks.map((a) => $(a.getAttribute('href'))).filter(Boolean);
if (spySections.length && 'IntersectionObserver' in window) {
  const spy = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        spyLinks.forEach((a) => a.classList.toggle('is-active', a.getAttribute('href') === `#${entry.target.id}`));
      }
    });
  }, { rootMargin: '-35% 0px -55% 0px' });
  spySections.forEach((s) => spy.observe(s));
}

/* ══════════════════════════════════════════════════════════════════
   СТАРТ
   ══════════════════════════════════════════════════════════════════ */
(async () => {
  applyModeToAuthUi();
  try {
    state.user = await store.getSession();
  } catch { state.user = null; }
  updateAuthUI();
  $('#feedLoading').hidden = false;
  try {
    state.posts = await store.getPosts();
    renderAll();
    $('#feedLoading').hidden = true;
  } catch (err) {
    $('#feedLoading').hidden = true;
    $('#feedEmpty').hidden = false;
    toast(err.message || 'Лента не загрузилась');
  }
  // deep-link на конкретный пост
  if (location.hash.startsWith('#post-')) {
    const target = document.getElementById(location.hash.slice(1));
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      target.style.outline = '3px dashed var(--rust)';
      target.style.outlineOffset = '4px';
      setTimeout(() => { target.style.outline = ''; }, 2200);
    }
  }
})();
