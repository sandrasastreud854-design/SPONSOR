try { require('dotenv').config(); } catch (e) {}
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const express = require('express');
const { pool, init } = require('./db');

const app = express();
app.use(express.json({ limit: '8mb' }));

// Health-check для UptimeRobot (пинги держат Render проснутым)
app.get('/health', (req, res) => res.status(200).send('ok'));

// ── SEO: город-страницы, sitemap, robots ──
const BASE = 'https://sponsor-ld48.onrender.com';
const CITY_PAGES = {
  'moskva':'Москва','sankt-peterburg':'Санкт-Петербург','novosibirsk':'Новосибирск',
  'ekaterinburg':'Екатеринбург','kazan':'Казань','nizhniy-novgorod':'Нижний Новгород',
  'rostov-na-donu':'Ростов-на-Дону','krasnodar':'Краснодар','sochi':'Сочи','samara':'Самара',
  'chelyabinsk':'Челябинск','ufa':'Уфа','perm':'Пермь','voronezh':'Воронеж','volgograd':'Волгоград',
  'krasnoyarsk':'Красноярск','tyumen':'Тюмень','minsk':'Минск'
};
let _indexHtml = '';
function indexHtml() {
  if (!_indexHtml) {
    try { _indexHtml = fs.readFileSync(path.join(__dirname, 'public', 'index.html'), 'utf8'); }
    catch (e) { _indexHtml = ''; }
  }
  return _indexHtml;
}
const _esc = s => String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');

app.get('/znakomstva/:slug', (req, res) => {
  const city = CITY_PAGES[req.params.slug];
  if (!city) return res.status(404).send('Not found');
  let html = indexHtml();
  if (!html) return res.redirect('/');
  const url   = `${BASE}/znakomstva/${req.params.slug}`;
  const title = `${city} — знакомства и встречи за МП · SponsorMP`;
  const desc  = `Объявления знакомств и встреч за МП (материальную поддержку) — ${city}. Подай анкету или напиши напрямую, без посредников. Модерация и публикация в Telegram.`;
  const lead  = `Анкеты для знакомств и встреч за материальную поддержку — ${city}. Размести объявление в один клик: после модерации оно появится в ленте и в нашем Telegram-канале.`;
  html = html
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${_esc(title)}</title>`)
    .replace(/(<meta name="description" content=")[^"]*(">)/, `$1${_esc(desc)}$2`)
    .replace(/(<meta property="og:url" content=")[^"]*(">)/, `$1${url}$2`)
    .replace('<link rel="icon"', `<link rel="canonical" href="${url}">\n<link rel="icon"`)
    .replace('Прямые знакомства <span>без посредников</span>', `${_esc(city)} — знакомства <span>за МП</span>`)
    .replace('Размещайте и смотрите анкеты в один клик. Каждое объявление проходит модерацию и дублируется в наш Telegram-канал.', _esc(lead))
    .replace('</body>', `
<section style="max-width:980px;margin:48px auto;padding:0 20px;color:#cfcfcf;font-size:15px;line-height:1.7">
  <h2 style="color:#e9c06a;margin-bottom:8px">Знакомства в ${_esc(city)} за материальную поддержку</h2>
  <p>Хотите познакомиться в ${_esc(city)}? На SponsorMP — свежие анкеты для знакомств и встреч за МП без посредников. Выберите анкету в ленте по городу ${_esc(city)} или напишите напрямую.</p>
  <p>Познакомиться в ${_esc(city)} просто: опубликуйте своё объявление — после модерации оно появится на сайте и в нашем Telegram-канале. Новые анкеты по городу ${_esc(city)} добавляются каждый день.</p>
  <h3 style="color:#e9c06a;margin:16px 0 6px">Частые вопросы — знакомства ${_esc(city)}</h3>
  <p><b>Как познакомиться в ${_esc(city)}?</b> Откройте ленту, выберите город ${_esc(city)} и напишите автору анкеты напрямую, либо подайте свою.</p>
  <p><b>Где найти спонсора в ${_esc(city)}?</b> В ленте — анкеты тех, кто ищет и предлагает материальную поддержку в ${_esc(city)}. Можно ответить на анкету или разместить свою.</p>
  <p><b>Встречи за МП в ${_esc(city)}</b> — объявления о встречах за материальную поддержку в ${_esc(city)}, регулярные и разовые. Выбирайте анкету или подавайте объявление.</p>
  <p><b>Нужна ли регистрация?</b> Нет. Нажмите «Разместить объявление», заполните короткую анкету, пройдите модерацию — и объявление появится в ленте и в Telegram-канале.</p>
  <p><b>Сколько стоит?</b> Размещение анкеты бесплатное, объявление проходит модерацию.</p>
</section>
<script>window.__PRECITY__=${JSON.stringify(city)};</script></body>`);
  res.set('Content-Type', 'text/html; charset=utf-8').send(html);
});

app.get('/robots.txt', (req, res) => {
  res.type('text/plain').send(`User-agent: *\nAllow: /\nDisallow: /admin.html\nSitemap: ${BASE}/sitemap.xml\n`);
});

app.get('/sitemap.xml', (req, res) => {
  const urls = [
    { loc: `${BASE}/`, freq: 'daily', pr: '1.0' },
    { loc: `${BASE}/submit.html`, freq: 'monthly', pr: '0.8' },
    ...Object.keys(CITY_PAGES).map(slug => ({ loc: `${BASE}/znakomstva/${slug}`, freq: 'daily', pr: '0.7' })),
  ];
  const body = urls.map(u =>
    `  <url>\n    <loc>${u.loc}</loc>\n    <changefreq>${u.freq}</changefreq>\n    <priority>${u.pr}</priority>\n  </url>`
  ).join('\n');
  res.type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`);
});

// Трекинг кликов по кнопке из Telegram-канала → редирект в личку автора
app.get('/go/:id', async (req, res) => {
  try {
    const q = await pool.query(
      'UPDATE ads SET tg_clicks = tg_clicks + 1 WHERE id = $1 RETURNING telegram',
      [req.params.id]
    );
    const tg = q.rows[0] && q.rows[0].telegram;
    if (tg) return res.redirect(302, 'https://t.me/' + String(tg).replace(/^@/, ''));
  } catch (e) { console.error('go redirect failed:', e.message); }
  return res.redirect(302, BASE + '/');
});


// Счётчик переходов с канала на сайт (кнопка ведёт на главную с ?from=channel)
app.get('/', async (req, res) => {
  if (req.query.from === 'channel') {
    try {
      await pool.query("INSERT INTO counters(k,n) VALUES ('pin_clicks',1) ON CONFLICT (k) DO UPDATE SET n = counters.n + 1");
    } catch (e) { console.error('channel click failed:', e.message); }
  }
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.use(express.static(path.join(__dirname, 'public')));

const ADMIN = process.env.ADMIN_PASSWORD || 'change-me';

/* ---------- helpers ---------- */
function captchaSvg(code) {
  const parts = code.split('').map((c, i) => {
    const rot = (Math.random() * 24 - 12).toFixed(1);
    const y   = (26 + (Math.random() * 8 - 4)).toFixed(0);
    const x   = 16 + i * 28;
    return `<text x="${x}" y="${y}" font-family="Georgia,serif" font-size="26" font-weight="600" fill="#C9A24B" transform="rotate(${rot} ${x} 24)">${c}</text>`;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="130" height="48" viewBox="0 0 130 48"><rect width="130" height="48" fill="#2A2119"/>${parts}</svg>`;
}

function adminOnly(req, res, next) {
  if ((req.get('x-admin-key') || '') !== ADMIN) {
    return res.status(401).json({ error: 'unauthorized' });
  }
  next();
}

// base64 data URL -> Blob для отправки файлом в Telegram
function dataUrlToBlob(d) {
  const m = /^data:(image\/[\w.+-]+);base64,(.+)$/.exec(d || '');
  if (!m) return null;
  return new Blob([Buffer.from(m[2], 'base64')], { type: m[1] });
}

// Публикация одобренной анкеты в Telegram-канал (Bot API).
async function postToTelegram(ad) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return; // бот не настроен — тихо выходим

  // Куда постить: TELEGRAM_CHANNEL (напр. -100123... для приватного) или @username из настроек
  let chat = process.env.TELEGRAM_CHANNEL || '';
  if (!chat) {
    const r = await pool.query("SELECT v FROM settings WHERE k='channel_tg'");
    const u = r.rows[0] && r.rows[0].v;
    if (u) chat = '@' + u;
  }
  if (!chat) return;

  const gl = ad.gender === 'm' ? 'Мужчина' : 'Девушка';
  let text = `${gl}, ${ad.age} · ${ad.city}\n\n${ad.description}`;
  if (ad.gender === 'm' && ad.budget) text += `\n\nМП за встречу: ${ad.budget}`;
  const link = `${BASE}/go/${ad.id}`;
  const kb = { inline_keyboard: [[{ text: '✍️ Написать автору', url: link }]] };
  const textBtn  = text + `\n\n✍️ Связаться — кнопка ниже`;      // ветки с кнопкой (0 или 1 фото)
  const textLink = text + `\n\n✍️ Написать автору: ${link}`;    // медиагруппа (кнопку Telegram не разрешает)

  const api = `https://api.telegram.org/bot${token}/`;
  const photos = Array.isArray(ad.photos) ? ad.photos : [];

  try {
    if (photos.length === 0) {
      await fetch(api + 'sendMessage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: chat, text: textBtn, disable_web_page_preview: true, reply_markup: kb })
      });
    } else if (photos.length === 1) {
      const blob = dataUrlToBlob(photos[0]);
      const fd = new FormData();
      fd.append('chat_id', chat);
      fd.append('caption', textBtn);
      fd.append('reply_markup', JSON.stringify(kb));
      if (blob) fd.append('photo', blob, 'photo.jpg');
      await fetch(api + 'sendPhoto', { method: 'POST', body: fd });
    } else {
      const fd = new FormData();
      fd.append('chat_id', chat);
      const media = [];
      photos.slice(0, 10).forEach((p, i) => {
        const blob = dataUrlToBlob(p);
        if (!blob) return;
        const name = 'photo' + i;
        fd.append(name, blob, name + '.jpg');
        media.push({ type: 'photo', media: 'attach://' + name, ...(media.length === 0 ? { caption: textLink } : {}) });
      });
      fd.append('media', JSON.stringify(media));
      await fetch(api + 'sendMediaGroup', { method: 'POST', body: fd });
    }
  } catch (e) {
    console.error('Telegram post failed:', e.message);
  }
}

/* ---------- captcha ---------- */
app.get('/api/captcha', async (req, res) => {
  const id = crypto.randomBytes(9).toString('hex');
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const code = Array.from({ length: 4 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
  await pool.query(
    "INSERT INTO captchas(id, code, expires_at) VALUES ($1, $2, now() + interval '10 minutes')",
    [id, code]
  );
  res.json({ id, svg: captchaSvg(code) });
});

/* ---------- public: список одобренных ---------- */
app.get('/api/ads', async (req, res) => {
  const q = await pool.query(
    "SELECT id, gender, name, age, city, description, telegram, clicks, photos, budget, created_at " +
    "FROM ads WHERE status = 'approved' ORDER BY created_at DESC LIMIT 200"
  );
  res.json(q.rows);
});

/* ---------- public: подать анкету ---------- */
app.post('/api/ads', async (req, res) => {
  const { gender, name, age, city, description, telegram, captchaId, captcha, photos, budget } = req.body || {};

  // проверка капчи (одноразовая)
  const c = await pool.query('SELECT code FROM captchas WHERE id = $1 AND expires_at > now()', [captchaId]);
  if (captchaId) await pool.query('DELETE FROM captchas WHERE id = $1', [captchaId]);
  if (!c.rows.length || (c.rows[0].code || '').toUpperCase() !== String(captcha || '').toUpperCase()) {
    return res.status(400).json({ error: 'captcha' });
  }

  // валидация
  const a = parseInt(age, 10);
  if (!['m', 'w'].includes(gender))                                return res.status(400).json({ error: 'gender' });
  if (!name || name.length > 60)                                   return res.status(400).json({ error: 'name' });
  if (!(a >= 18 && a <= 99))                                       return res.status(400).json({ error: 'age' });
  if (!city)                                                       return res.status(400).json({ error: 'city' });
  if (!description || description.length < 15 || description.length > 1000) return res.status(400).json({ error: 'description' });
  if (!/^@[\w\d_]{3,}$/.test(telegram || ''))                      return res.status(400).json({ error: 'telegram' });

  // фото: массив data:image base64, до 3 штук
  const pics = Array.isArray(photos) ? photos.slice(0, 3) : [];
  for (const p of pics) {
    if (typeof p !== 'string' || !p.startsWith('data:image/') || p.length > 3600000) {
      return res.status(400).json({ error: 'photo' });
    }
  }

  // МП за встречу — только для мужчин
  const bud = gender === 'm' ? String(budget || '').slice(0, 40) : '';

  await pool.query(
    'INSERT INTO ads(gender, name, age, city, description, telegram, photos, budget) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)',
    [gender, name.trim(), a, city, description.trim(), telegram.trim(), JSON.stringify(pics), bud]
  );
  res.json({ ok: true });
});

/* ---------- public: клик по объявлению ---------- */
app.post('/api/ads/:id/click', async (req, res) => {
  await pool.query("UPDATE ads SET clicks = clicks + 1 WHERE id = $1 AND status = 'approved'", [req.params.id]);
  res.json({ ok: true });
});

/* ---------- public: учёт посещения ---------- */
app.post('/api/visit', async (req, res) => {
  await pool.query('INSERT INTO visits(ua) VALUES ($1)', [String(req.get('user-agent') || '').slice(0, 300)]);
  res.json({ ok: true });
});

/* ---------- public: настройки (контакты) ---------- */
app.get('/api/settings', async (req, res) => {
  const q = await pool.query("SELECT k, v FROM settings WHERE k IN ('support_tg','channel_tg')");
  const m = Object.fromEntries(q.rows.map(r => [r.k, r.v]));
  res.json({ supportTg: m.support_tg || '', channelTg: m.channel_tg || '' });
});

/* ---------- admin ---------- */
app.get('/api/admin/ads', adminOnly, async (req, res) => {
  const status = req.query.status || 'pending';
  const q = await pool.query(
    'SELECT id, gender, name, age, city, description, telegram, status, clicks, tg_clicks, budget, created_at ' +
    'FROM ads WHERE status = $1 ORDER BY created_at DESC LIMIT 300',
    [status]
  );
  res.json(q.rows);
});

app.post('/api/admin/ads/:id/approve', adminOnly, async (req, res) => {
  const q = await pool.query(
    "UPDATE ads SET status = 'approved', approved_at = now() WHERE id = $1 RETURNING *",
    [req.params.id]
  );
  if (q.rows.length) postToTelegram(q.rows[0]);
  res.json({ ok: true });
});

app.post('/api/admin/ads/:id/reject', adminOnly, async (req, res) => {
  await pool.query("UPDATE ads SET status = 'rejected' WHERE id = $1", [req.params.id]);
  res.json({ ok: true });
});

app.delete('/api/admin/ads/:id', adminOnly, async (req, res) => {
  await pool.query('DELETE FROM ads WHERE id = $1', [req.params.id]);
  res.json({ ok: true });
});

app.get('/api/admin/stats', adminOnly, async (req, res) => {
  const [v, vt, cl, tgcl, pin, pend, appr, top] = await Promise.all([
    pool.query('SELECT count(*)::int n FROM visits'),
    pool.query("SELECT count(*)::int n FROM visits WHERE ts >= date_trunc('day', now())"),
    pool.query('SELECT coalesce(sum(clicks),0)::int n FROM ads'),
    pool.query('SELECT coalesce(sum(tg_clicks),0)::int n FROM ads'),
    pool.query("SELECT coalesce(max(n),0)::int n FROM counters WHERE k='pin_clicks'"),
    pool.query("SELECT count(*)::int n FROM ads WHERE status = 'pending'"),
    pool.query("SELECT count(*)::int n FROM ads WHERE status = 'approved'"),
    pool.query("SELECT id, name, city, gender, clicks, tg_clicks, telegram FROM ads WHERE status = 'approved' ORDER BY tg_clicks DESC, clicks DESC LIMIT 8")
  ]);
  res.json({
    visitsTotal: v.rows[0].n,
    visitsToday: vt.rows[0].n,
    clicksTotal: cl.rows[0].n,
    tgClicksTotal: tgcl.rows[0].n,
    pinClicks: pin.rows[0].n,
    pending: pend.rows[0].n,
    approved: appr.rows[0].n,
    topAds: top.rows
  });
});

app.post('/api/admin/settings', adminOnly, async (req, res) => {
  const { supportTg, channelTg } = req.body || {};
  const clean = s => String(s || '').trim().replace(/^@/, '').slice(0, 40);
  await pool.query("INSERT INTO settings(k,v) VALUES ('support_tg',$1) ON CONFLICT (k) DO UPDATE SET v=$1", [clean(supportTg)]);
  await pool.query("INSERT INTO settings(k,v) VALUES ('channel_tg',$1) ON CONFLICT (k) DO UPDATE SET v=$1", [clean(channelTg)]);
  res.json({ ok: true });
});

// Отправить в канал пост с кнопкой-ссылкой и закрепить его
app.post('/api/admin/pin', adminOnly, async (req, res) => {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return res.status(400).json({ error: 'bot_not_configured' });

  let chat = process.env.TELEGRAM_CHANNEL || '';
  if (!chat) {
    const r = await pool.query("SELECT v FROM settings WHERE k='channel_tg'");
    const u = r.rows[0] && r.rows[0].v;
    if (u) chat = '@' + u;
  }
  if (!chat) return res.status(400).json({ error: 'no_channel' });

  const { text, buttonText, url } = req.body || {};
  const link = String(url || '').trim();
  if (!/^https?:\/\//.test(link)) return res.status(400).json({ error: 'bad_url' });
  const btnText = String(buttonText || 'Разместить объявление').slice(0, 64);
  const msg = String(text || '').slice(0, 3000);
  const api = `https://api.telegram.org/bot${token}/`;

  try {
    const r1 = await fetch(api + 'sendMessage', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chat, text: msg,
        reply_markup: { inline_keyboard: [[{ text: btnText, url: link }]] }
      })
    });
    const d1 = await r1.json();
    if (!d1.ok) return res.status(400).json({ error: 'send_failed', detail: d1.description });

    const mid = d1.result.message_id;
    const r2 = await fetch(api + 'pinChatMessage', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chat, message_id: mid, disable_notification: true })
    });
    const d2 = await r2.json();
    res.json({ ok: true, pinned: !!d2.ok, pinError: d2.ok ? null : d2.description });
  } catch (e) {
    res.status(500).json({ error: 'exception', detail: e.message });
  }
});

// ── Автомодерация: анкета, провисевшая на модерации дольше AUTO_APPROVE_MIN минут,
//    сама одобряется и уходит на фронт + в Telegram-канал ──
const AUTO_APPROVE_MIN = parseInt(process.env.AUTO_APPROVE_MIN, 10) || 30; // можно менять через env на Render
async function autoModerate() {
  try {
    const q = await pool.query(
      "UPDATE ads SET status='approved', approved_at=now() " +
      "WHERE status='pending' AND created_at <= now() - make_interval(mins => $1) " +
      "RETURNING *",
      [AUTO_APPROVE_MIN]
    );
    for (const ad of q.rows) await postToTelegram(ad);
    if (q.rows.length) console.log('auto-approved', q.rows.length, 'ads');
  } catch (e) { console.error('autoModerate failed:', e.message); }
}

const PORT = process.env.PORT || 3000;
init()
  .then(() => app.listen(PORT, () => {
    console.log('SponsorMP on :' + PORT);
    autoModerate();                                    // прогон сразу при старте
    setInterval(autoModerate, 10 * 60 * 1000);         // и дальше каждые 10 минут
  }))
  .catch(e => { console.error('DB init failed', e); process.exit(1); });
