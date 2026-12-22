try { require('dotenv').config(); } catch (e) {}
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const express = require('express');
const { pool, init } = require('./db');

// ── Web Push (VAPID) ──
let webpush = null;
try { webpush = require('web-push'); } catch (e) {}
const VAPID_PUBLIC = process.env.VAPID_PUBLIC || '';
const VAPID_PRIVATE = process.env.VAPID_PRIVATE || '';
const PUSH_ON = !!(webpush && VAPID_PUBLIC && VAPID_PRIVATE);
if (PUSH_ON) {
  try { webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'mailto:admin@sponsormp.app', VAPID_PUBLIC, VAPID_PRIVATE); }
  catch (e) { console.error('VAPID setup failed:', e.message); }
}
// ── VIP (оплата криптой, ручное подтверждение) ──
const VIP_WALLET = (process.env.VIP_WALLET || 'TEeXUvg9ojaokf9PoQgmWSK16WwzZra1JY').trim();
const VIP_AMOUNT = process.env.VIP_AMOUNT || '3 USDT';
const VIP_NETWORK = process.env.VIP_NETWORK || 'USDT · TRON (TRC-20)';
const VIP_DAYS = parseInt(process.env.VIP_DAYS, 10) || 7;
let qrcode = null; try { qrcode = require('qrcode'); } catch (e) {}
let _vipQr = null;
async function vipQr() {
  if (_vipQr !== null) return _vipQr;
  if (!qrcode) { _vipQr = ''; return _vipQr; }
  try { _vipQr = await qrcode.toDataURL(VIP_WALLET, { width: 240, margin: 1, color: { dark: '#1a1611', light: '#ffffff' } }); }
  catch (e) { _vipQr = ''; }
  return _vipQr;
}

async function sendPush(userId, payload) {
  if (!PUSH_ON || !userId) return;
  let subs;
  try { subs = await pool.query("SELECT id, endpoint, p256dh, auth FROM push_subs WHERE user_id=$1", [userId]); }
  catch (e) { return; }
  const data = JSON.stringify(payload);
  for (const s of subs.rows) {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, data);
    } catch (err) {
      if (err && (err.statusCode === 404 || err.statusCode === 410)) {
        pool.query("DELETE FROM push_subs WHERE id=$1", [s.id]).catch(() => {});
      }
    }
  }
}

const app = express();
app.use(express.json({ limit: '8mb' }));

// Health-check для UptimeRobot (пинги держат Render проснутым)
app.get('/health', (req, res) => res.status(200).send('ok'));

// ── SEO: город-страницы, sitemap, robots ──
const BASE = (process.env.PUBLIC_URL || 'https://sponsor-ld48.onrender.com').replace(/\/+$/, '');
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
    .replace(/<link rel="canonical"[^>]*>/, `<link rel="canonical" href="${url}">`)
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

// Отдельная страница объявления — реальный URL с контентом и мета-тегами для индексации
app.get('/ad/:id', async (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (!id) return res.redirect('/');
  let ad;
  try {
    const q = await pool.query(
      "SELECT a.id, a.gender, a.name, a.age, a.city, a.description, a.budget, COALESCE(u.verified,false) AS verified " +
      "FROM ads a LEFT JOIN users u ON u.id=a.user_id WHERE a.id=$1 AND a.status='approved'", [id]);
    ad = q.rows[0];
  } catch (e) {}
  if (!ad) return res.redirect('/');
  let html = indexHtml(); if (!html) return res.redirect('/');
  const gl = ad.gender === 'm' ? 'Мужчина' : 'Девушка';
  const nm = ad.name || gl;
  const url = `${BASE}/ad/${id}`;
  const title = `${nm}, ${ad.age || ''} — ${ad.city || 'Россия'} · встречи за МП | SponsorMP`;
  const dshort = String(ad.description || '').replace(/\s+/g, ' ').trim().slice(0, 155);
  const desc = dshort || `${gl}, ${ad.city || ''}. Знакомства и встречи за материальную поддержку — SponsorMP.`;
  html = html
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${_esc(title)}</title>`)
    .replace(/(<meta name="description" content=")[^"]*(">)/, `$1${_esc(desc)}$2`)
    .replace(/(<meta property="og:url" content=")[^"]*(">)/, `$1${url}$2`)
    .replace(/(<meta property="og:title" content=")[^"]*(">)/, `$1${_esc(title)}$2`)
    .replace(/(<meta property="og:description" content=")[^"]*(">)/, `$1${_esc(desc)}$2`)
    .replace(/<link rel="canonical"[^>]*>/, `<link rel="canonical" href="${url}">`)
    .replace('</body>', `
<section style="max-width:720px;margin:40px auto;padding:0 20px;color:#cfcfcf;font-size:15px;line-height:1.7">
  <h1 style="color:#e9c06a;margin-bottom:6px">${_esc(nm)}, ${ad.age || ''} — ${_esc(ad.city || '')}</h1>
  <p style="color:#9a8d78;margin-bottom:14px">${gl} · встречи за материальную поддержку${ad.verified ? ' · ✅ Верифицированный пользователь' : ''}</p>
  ${ad.budget ? `<p><b>МП за встречу:</b> ${_esc(ad.budget)}</p>` : ''}
  <p>${_esc(ad.description || '')}</p>
  <p style="margin-top:18px"><a href="/" style="color:#e9c06a">← Все анкеты на SponsorMP</a></p>
</section>
<script>window.__PREAD__=${id};</script></body>`);
  res.set('Content-Type', 'text/html; charset=utf-8').send(html);
});

app.get('/robots.txt', (req, res) => {
  res.type('text/plain').send(`User-agent: *\nAllow: /\nDisallow: /admin.html\nDisallow: /cabinet.html\nDisallow: /auth.html\nDisallow: /api/\nDisallow: /go/\nSitemap: ${BASE}/sitemap.xml\n`);
});

// Digital Asset Links — чтобы Android-приложение (TWA/.apk) открывало сайт на весь экран без адресной строки.
// Заполни на Render переменные ANDROID_FINGERPRINT (SHA-256 из PWABuilder) и ANDROID_PACKAGE (имя пакета).
app.get('/.well-known/assetlinks.json', (req, res) => {
  const fp = (process.env.ANDROID_FINGERPRINT || '').trim();
  const pkg = (process.env.ANDROID_PACKAGE || 'com.sponsormp.twa').trim();
  if (!fp) return res.json([]);
  res.json([{
    relation: ['delegate_permission/common.handle_all_urls'],
    target: { namespace: 'android_app', package_name: pkg, sha256_cert_fingerprints: fp.split(',').map(s => s.trim()).filter(Boolean) }
  }]);
});

app.get('/sitemap.xml', async (req, res) => {
  const urls = [
    { loc: `${BASE}/`, freq: 'daily', pr: '1.0' },
    { loc: `${BASE}/submit.html`, freq: 'monthly', pr: '0.8' },
    { loc: `${BASE}/pravila.html`, freq: 'monthly', pr: '0.5' },
    ...Object.keys(CITY_PAGES).map(slug => ({ loc: `${BASE}/znakomstva/${slug}`, freq: 'daily', pr: '0.7' })),
  ];
  try {
    const q = await pool.query("SELECT id, created_at FROM ads WHERE status='approved' AND COALESCE(is_demo,false)=false ORDER BY created_at DESC LIMIT 2000");
    for (const r of q.rows) urls.push({ loc: `${BASE}/ad/${r.id}`, freq: 'weekly', pr: '0.6', lastmod: new Date(r.created_at).toISOString().slice(0, 10) });
  } catch (e) { console.error('sitemap ads failed:', e.message); }
  const body = urls.map(u =>
    `  <url>\n    <loc>${u.loc}</loc>\n${u.lastmod ? `    <lastmod>${u.lastmod}</lastmod>\n` : ''}    <changefreq>${u.freq}</changefreq>\n    <priority>${u.pr}</priority>\n  </url>`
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
    if (q.rows.length) pool.query("INSERT INTO tg_click_log(ad_id) VALUES ($1)", [parseInt(req.params.id, 10)]).catch(() => {});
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

  // верификация автора анкеты → отметка прямо в посте канала
  let verified = false;
  try {
    const vr = await pool.query('SELECT u.verified FROM ads a JOIN users u ON u.id=a.user_id WHERE a.id=$1', [ad.id]);
    verified = !!(vr.rows[0] && vr.rows[0].verified);
  } catch (e) {}

  const gl = ad.gender === 'm' ? 'Мужчина' : 'Девушка';
  const vline = verified ? '✅ Верифицированный пользователь\n\n' : '';
  let text = `${vline}${gl}, ${ad.age} · ${ad.city}\n\n${ad.description}`;
  if (ad.gender === 'm' && ad.budget) text += `\n\nМП за встречу: ${ad.budget}`;
  const link = `${BASE}/go/${ad.id}`;
  const kb = { inline_keyboard: [[{ text: '✍️ Написать автору', url: link }]] };
  const textBtn = text + `\n\n✍️ Связаться — кнопка ниже`;

  const api = `https://api.telegram.org/bot${token}/`;
  const photos = Array.isArray(ad.photos) ? ad.photos : [];

  try {
    if (photos.length === 0) {
      await fetch(api + 'sendMessage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: chat, text: textBtn, disable_web_page_preview: true, reply_markup: kb })
      });
    } else {
      // Одно или несколько фото: Telegram разрешает кнопку только на одиночном фото,
      // поэтому в канал шлём первое фото + кнопку (остальные фото остаются на сайте).
      const blob = dataUrlToBlob(photos[0]);
      const fd = new FormData();
      fd.append('chat_id', chat);
      fd.append('caption', textBtn);
      fd.append('reply_markup', JSON.stringify(kb));
      if (blob) fd.append('photo', blob, 'photo.jpg');
      await fetch(api + 'sendPhoto', { method: 'POST', body: fd });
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
    "SELECT a.id, a.gender, a.name, a.age, a.city, a.description, a.telegram, a.clicks, " +
    "COALESCE(jsonb_array_length(a.photos),0) AS nphotos, a.budget, a.is_demo, a.created_at, " +
    "COALESCE(u.verified,false) AS verified, (a.vip_until IS NOT NULL AND a.vip_until > now()) AS vip " +
    "FROM ads a LEFT JOIN users u ON u.id = a.user_id " +
    "WHERE a.status = 'approved' ORDER BY (a.vip_until IS NOT NULL AND a.vip_until > now()) DESC, COALESCE(a.bumped_at, a.created_at) DESC LIMIT 300"
  );
  res.json(q.rows);
});

// Фото анкеты отдаём отдельной картинкой (из JSON ленты base64 убран ради скорости).
app.get('/api/ads/:id/photo/:idx', async (req, res) => {
  const id = parseInt(req.params.id, 10), idx = parseInt(req.params.idx, 10);
  if (!id || !(idx >= 0 && idx <= 10)) return res.status(404).end();
  try {
    const q = await pool.query("SELECT photos FROM ads WHERE id=$1 AND status='approved'", [id]);
    const arr = q.rows[0] && q.rows[0].photos;
    const d = Array.isArray(arr) ? arr[idx] : null;
    const m = /^data:(image\/[\w.+-]+);base64,(.+)$/.exec(d || '');
    if (!m) return res.status(404).end();
    res.set('Content-Type', m[1]);
    res.set('Cache-Control', 'public, max-age=31536000, immutable');
    return res.send(Buffer.from(m[2], 'base64'));
  } catch (e) { return res.status(404).end(); }
});

/* ---------- public: подать анкету ---------- */
function cleanTags(x) {
  return Array.isArray(x) ? x.filter(s => typeof s === 'string').map(s => s.trim().slice(0, 40)).filter(Boolean).slice(0, 12) : [];
}
function buildAdText(gender, det) {
  const w = gender === 'w';
  const amt = (det.amount || '').trim();
  const per = (det.period || '').trim();
  const lines = ['💰 ' + (w ? 'Хочу МП' : 'Даю МП') + ': ' + (amt ? amt + (per ? ' ' + per : '') : 'договорная')];
  if (det.time.length) lines.push('🕒 Когда: ' + det.time.join(', ').toLowerCase());
  if (det.circle) lines.push('📹 Готов' + (w ? 'а' : '') + ' подтвердить по видео-кружку');
  const tags = [...det.format, ...det.type, ...det.fetish];
  let text = lines.join('\n');
  if (tags.length) {
    const hash = tags.map(t => '#' + t.replace(/[\s,./()]+/g, '_').replace(/[^0-9A-Za-zА-Яа-яЁё_]/g, '')).filter(h => h.length > 1);
    if (hash.length) text += '\n\n' + hash.join(' ');
  }
  return text;
}

app.post('/api/ads', async (req, res) => {
  const b = req.body || {};
  const { gender, name, age, city, telegram, captchaId, captcha, photos } = b;

  // проверка капчи (одноразовая)
  const c = await pool.query('SELECT code FROM captchas WHERE id = $1 AND expires_at > now()', [captchaId]);
  if (captchaId) await pool.query('DELETE FROM captchas WHERE id = $1', [captchaId]);
  if (!c.rows.length || (c.rows[0].code || '').toUpperCase() !== String(captcha || '').toUpperCase()) {
    return res.status(400).json({ error: 'captcha' });
  }

  // валидация
  const a = parseInt(age, 10);
  if (!['m', 'w'].includes(gender))           return res.status(400).json({ error: 'gender' });
  if (!name || name.length > 60)              return res.status(400).json({ error: 'name' });
  if (!(a >= 18 && a <= 99))                  return res.status(400).json({ error: 'age' });
  if (!city)                                  return res.status(400).json({ error: 'city' });
  if (!/^@[\w\d_]{3,}$/.test(telegram || '')) return res.status(400).json({ error: 'telegram' });

  // структурные поля
  const det = {
    amount: String(b.amount || '').slice(0, 40),
    period: String(b.period || '').slice(0, 20),
    format: cleanTags(b.format),
    time:   cleanTags(b.time),
    type:   cleanTags(b.type),
    fetish: cleanTags(b.fetish),
    circle: !!b.circle
  };
  if (!det.amount && det.format.length === 0) return res.status(400).json({ error: 'empty' });

  const description = buildAdText(gender, det).slice(0, 1000);
  const bud = det.amount ? (det.amount + (det.period ? ' ' + det.period : '')).slice(0, 40) : '';

  // фото: массив data:image base64, до 3 штук
  const pics = Array.isArray(photos) ? photos.slice(0, 3) : [];
  for (const p of pics) {
    if (typeof p !== 'string' || !p.startsWith('data:image/') || p.length > 3600000) {
      return res.status(400).json({ error: 'photo' });
    }
  }

  const me = await currentUser(req); // если залогинен — привяжем анкету к аккаунту
  await pool.query(
    'INSERT INTO ads(gender, name, age, city, description, telegram, photos, budget, user_id, details, wants_circle) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',
    [gender, name.trim(), a, city, description, telegram.trim(), JSON.stringify(pics), bud, me ? me.id : null, JSON.stringify(det), det.circle]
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
    'SELECT id, gender, name, age, city, description, telegram, status, clicks, tg_clicks, budget, is_demo, created_at ' +
    'FROM ads WHERE status = $1 ORDER BY created_at DESC LIMIT 300',
    [status]
  );
  let rows = q.rows;
  if (status === 'pending') {
    // Оценка времени автопубликации с учётом очереди:
    // анкета «созревает» через AUTO_APPROVE_MIN, затем постится по одной раз в POST_INTERVAL_MIN, старейшая первой.
    const lp = await pool.query("SELECT n FROM counters WHERE k='last_auto_post'");
    const lastPostS = lp.rows[0] ? Number(lp.rows[0].n) : 0;
    const nowS = Math.floor(Date.now() / 1000);
    const intervalS = POST_INTERVAL_MIN * 60, matureS = AUTO_APPROVE_MIN * 60;
    const ordered = [...rows].sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
    let nextSlot = Math.max(nowS, lastPostS + intervalS);
    const eta = {};
    for (const a of ordered) {
      const mature = Math.floor(new Date(a.created_at).getTime() / 1000) + matureS;
      const publishAt = Math.max(mature, nextSlot);
      eta[a.id] = Math.max(0, publishAt - nowS);
      nextSlot = publishAt + intervalS;
    }
    rows = rows.map(a => ({ ...a, eta: eta[a.id] }));
  }
  res.json(rows);
});

app.post('/api/admin/ads/:id/approve', adminOnly, async (req, res) => {
  const q = await pool.query(
    "UPDATE ads SET status = 'approved', approved_at = now() WHERE id = $1 RETURNING *",
    [req.params.id]
  );
  if (q.rows.length) {
    postToTelegram(q.rows[0]);
    sendPush(q.rows[0].user_id, { title: 'Анкета одобрена ✅', body: 'Ваша анкета опубликована на SponsorMP', url: '/cabinet.html', tag: 'ad-ok' }).catch(() => {});
  }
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
// Произвольный пост в канал из админки: текст + опциональная картинка + опциональная кнопка
app.post('/api/admin/channel-post', adminOnly, async (req, res) => {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return res.status(400).json({ error: 'bot_not_configured' });
  let chat = process.env.TELEGRAM_CHANNEL || '';
  if (!chat) {
    const r = await pool.query("SELECT v FROM settings WHERE k='channel_tg'");
    const u = r.rows[0] && r.rows[0].v;
    if (u) chat = '@' + u;
  }
  if (!chat) return res.status(400).json({ error: 'no_channel' });

  const { text, photo, buttonText, url } = req.body || {};
  const msg = String(text || '').trim();
  const hasPhoto = typeof photo === 'string' && photo.startsWith('data:image/') && photo.length < 6000000;
  if (!msg && !hasPhoto) return res.status(400).json({ error: 'empty' });

  let reply_markup;
  const link = String(url || '').trim();
  const btn = String(buttonText || '').trim();
  if (btn && /^https?:\/\//.test(link)) reply_markup = { inline_keyboard: [[{ text: btn.slice(0, 64), url: link }]] };

  const api = `https://api.telegram.org/bot${token}/`;
  try {
    let resp;
    if (hasPhoto) {
      const blob = dataUrlToBlob(photo);
      const fd = new FormData();
      fd.append('chat_id', chat);
      if (msg) fd.append('caption', msg.slice(0, 1024));
      if (reply_markup) fd.append('reply_markup', JSON.stringify(reply_markup));
      if (blob) fd.append('photo', blob, 'post.jpg');
      resp = await (await fetch(api + 'sendPhoto', { method: 'POST', body: fd })).json();
    } else {
      resp = await (await fetch(api + 'sendMessage', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: chat, text: msg.slice(0, 4000), reply_markup })
      })).json();
    }
    if (!resp.ok) return res.status(400).json({ error: 'send_failed', detail: resp.description });
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: 'exception', detail: e.message });
  }
});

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

/* ==========================================================================
   АККАУНТЫ · КАБИНЕТ · ЧАТЫ · РАССЫЛКИ · ТРЕКИНГ · АДМИН-АНАЛИТИКА
   ========================================================================== */

const SESS_COOKIE = 'sid';
const SESS_DAYS = 30;

// Простой фильтр мата для подсветки в модерации
const BADWORDS = ['сука','блять','блядь','хуй','пизд','ебан','ебат','мудак','гандон','шлюх','нахуй','пидор','пидар','долбоеб','уебок','заебал','мраз','ебло','хуе','хуё'];
function scanBad(text) {
  const t = String(text || '').toLowerCase().replace(/ё/g, 'е');
  const found = [];
  for (const w of BADWORDS) { if (t.includes(w.replace(/ё/g, 'е'))) found.push(w); }
  return [...new Set(found)];
}

function parseCookies(req) {
  const h = req.headers.cookie || ''; const o = {};
  h.split(';').forEach(p => { const i = p.indexOf('='); if (i > 0) o[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim()); });
  return o;
}
function clientIp(req) {
  return String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim().slice(0, 45);
}
function cookieSecure(req) { return !/localhost|127\.0\.0\.1/.test(String(req.headers.host || '')); }
function setSessionCookie(req, res, token) {
  const parts = [`${SESS_COOKIE}=${token}`, 'HttpOnly', 'Path=/', 'SameSite=Lax', `Max-Age=${SESS_DAYS * 86400}`];
  if (cookieSecure(req)) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}
function clearSessionCookie(req, res) {
  const parts = [`${SESS_COOKIE}=`, 'HttpOnly', 'Path=/', 'SameSite=Lax', 'Max-Age=0'];
  if (cookieSecure(req)) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}
function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  return salt + ':' + crypto.scryptSync(String(pw), salt, 64).toString('hex');
}
function verifyPassword(pw, stored) {
  const [salt, hash] = String(stored || '').split(':');
  if (!salt || !hash) return false;
  const h = crypto.scryptSync(String(pw), salt, 64).toString('hex');
  try { return crypto.timingSafeEqual(Buffer.from(h, 'hex'), Buffer.from(hash, 'hex')); } catch (e) { return false; }
}

// ── Отправка писем через Resend ──
const RESEND_KEY = process.env.RESEND_API_KEY || '';
const MAIL_FROM  = process.env.MAIL_FROM || 'SponsorMP <onboarding@resend.dev>';
const EMAIL_RE   = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
async function sendEmail(to, subject, html) {
  if (!RESEND_KEY) { console.log('[mail] RESEND_API_KEY не задан — письмо не отправлено:', to, '|', subject); return false; }
  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { 'Authorization': 'Bearer ' + RESEND_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: MAIL_FROM, to: [to], subject, html })
    });
    if (!r.ok) { console.log('[mail] Resend error', r.status, await r.text().catch(() => '')); return false; }
    return true;
  } catch (e) { console.log('[mail] exception', e.message); return false; }
}
function pubUser(u) {
  if (!u) return null;
  return { id: u.id, login: u.login, gender: u.gender, name: u.name, age: u.age, city: u.city, about: u.about, photo: u.photo, created_at: u.created_at, verified: !!u.verified, verifStatus: u.verif_status || 'none', email: u.email || '' };
}
function isOnline(last) { return last ? (Date.now() - new Date(last).getTime() < 5 * 60000) : false; }

async function currentUser(req) {
  const sid = parseCookies(req)[SESS_COOKIE];
  if (!sid) return null;
  const q = await pool.query(
    "SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id " +
    "WHERE s.token = $1 AND s.ended_at IS NULL AND u.banned = false", [sid]);
  const u = q.rows[0];
  if (!u) return null;
  const last = u.last_seen ? new Date(u.last_seen).getTime() : 0;
  if (Date.now() - last > 60000) { // обновляем «онлайн» не чаще раза в минуту
    pool.query("UPDATE users SET last_seen = now() WHERE id = $1", [u.id]).catch(() => {});
    pool.query("UPDATE sessions SET last_seen = now() WHERE token = $1", [sid]).catch(() => {});
  }
  return u;
}
async function requireUser(req, res) {
  const u = await currentUser(req);
  if (!u) { res.status(401).json({ error: 'auth' }); return null; }
  return u;
}
async function logEvent(userId, kind, target, req) {
  try {
    await pool.query("INSERT INTO events(user_id, kind, target, ua) VALUES ($1,$2,$3,$4)",
      [userId || null, String(kind).slice(0, 40), String(target || '').slice(0, 200), String(req.get('user-agent') || '').slice(0, 200)]);
  } catch (e) {}
}

/* ---------- auth ---------- */
app.post('/api/auth/register', async (req, res) => {
  const { login, password, gender, name, age, city, email } = req.body || {};
  const lg = String(login || '').trim();
  const em = String(email || '').trim().toLowerCase();
  if (!/^[a-zA-Z0-9_]{3,20}$/.test(lg)) return res.status(400).json({ error: 'login' });
  if (String(password || '').length < 5) return res.status(400).json({ error: 'password' });
  if (!['m', 'w'].includes(gender))      return res.status(400).json({ error: 'gender' });
  if (!EMAIL_RE.test(em) || em.length > 120) return res.status(400).json({ error: 'email' });
  const a = parseInt(age, 10);
  const ex = await pool.query("SELECT 1 FROM users WHERE lower(login)=lower($1)", [lg]);
  if (ex.rows.length) return res.status(409).json({ error: 'exists' });
  const exE = await pool.query("SELECT 1 FROM users WHERE lower(email)=$1", [em]);
  if (exE.rows.length) return res.status(409).json({ error: 'email_taken' });
  let refBy = parseInt((req.body || {}).ref, 10);
  if (refBy > 0) { const rf = await pool.query("SELECT 1 FROM users WHERE id=$1", [refBy]); if (!rf.rows.length) refBy = null; } else refBy = null;
  const ins = await pool.query(
    "INSERT INTO users(login, pass_hash, gender, name, age, city, email, referred_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *",
    [lg, hashPassword(password), gender, String(name || '').slice(0, 60), (a >= 18 && a <= 99) ? a : null, String(city || '').slice(0, 60), em, refBy]);
  const u = ins.rows[0];
  const token = crypto.randomBytes(24).toString('hex');
  await pool.query("INSERT INTO sessions(token, user_id, ua, ip) VALUES ($1,$2,$3,$4)",
    [token, u.id, String(req.get('user-agent') || '').slice(0, 200), clientIp(req)]);
  setSessionCookie(req, res, token);
  logEvent(u.id, 'register', lg, req);
  res.json({ ok: true, user: pubUser(u) });
});

app.post('/api/auth/login', async (req, res) => {
  const { login, password } = req.body || {};
  const q = await pool.query("SELECT * FROM users WHERE lower(login)=lower($1)", [String(login || '').trim()]);
  const u = q.rows[0];
  if (!u || u.banned || !verifyPassword(password, u.pass_hash)) return res.status(401).json({ error: 'bad_credentials' });
  const token = crypto.randomBytes(24).toString('hex');
  await pool.query("INSERT INTO sessions(token, user_id, ua, ip) VALUES ($1,$2,$3,$4)",
    [token, u.id, String(req.get('user-agent') || '').slice(0, 200), clientIp(req)]);
  await pool.query("UPDATE users SET last_seen = now() WHERE id=$1", [u.id]);
  setSessionCookie(req, res, token);
  logEvent(u.id, 'login', u.login, req);
  res.json({ ok: true, user: pubUser(u) });
});

// запрос кода сброса на почту
app.post('/api/auth/forgot', async (req, res) => {
  const idf = String((req.body && req.body.login) || '').trim();
  if (!idf) return res.json({ ok: true });
  const q = await pool.query("SELECT id, email FROM users WHERE lower(login)=lower($1) OR lower(email)=lower($1)", [idf]);
  const u = q.rows[0];
  if (u && u.email) {
    const recent = await pool.query("SELECT 1 FROM pw_resets WHERE user_id=$1 AND created_at > now() - interval '1 minute' LIMIT 1", [u.id]);
    if (!recent.rows.length) {
      const code = '' + Math.floor(100000 + Math.random() * 900000);
      await pool.query("INSERT INTO pw_resets(user_id, code, expires_at) VALUES ($1,$2, now() + interval '15 minutes')", [u.id, code]);
      if (!RESEND_KEY) console.log('[dev] код сброса для', u.email, '=', code);
      await sendEmail(u.email, 'Код для сброса пароля — SponsorMP',
        `<div style="font-family:system-ui,Arial,sans-serif;font-size:15px;color:#222;max-width:420px">
          <p>Вы запросили сброс пароля на <b>SponsorMP</b>.</p>
          <p>Ваш код:</p>
          <p style="font-size:30px;font-weight:800;letter-spacing:4px;color:#9A7E3C;margin:6px 0">${code}</p>
          <p style="color:#666">Код действует 15 минут. Если это были не вы — просто игнорируйте письмо.</p>
        </div>`);
    }
  }
  res.json({ ok: true }); // не раскрываем, существует ли аккаунт
});

// установка нового пароля по коду
app.post('/api/auth/reset', async (req, res) => {
  const idf = String((req.body && req.body.login) || '').trim();
  const code = String((req.body && req.body.code) || '').trim();
  const password = String((req.body && req.body.password) || '');
  if (password.length < 5) return res.status(400).json({ error: 'password' });
  const q = await pool.query("SELECT id FROM users WHERE lower(login)=lower($1) OR lower(email)=lower($1)", [idf]);
  const u = q.rows[0];
  if (!u) return res.status(400).json({ error: 'code' });
  const pr = await pool.query("SELECT id FROM pw_resets WHERE user_id=$1 AND code=$2 AND used=false AND expires_at>now() ORDER BY id DESC LIMIT 1", [u.id, code]);
  if (!pr.rows.length) return res.status(400).json({ error: 'code' });
  await pool.query("UPDATE pw_resets SET used=true WHERE id=$1", [pr.rows[0].id]);
  await pool.query("UPDATE users SET pass_hash=$1 WHERE id=$2", [hashPassword(password), u.id]);
  logEvent(u.id, 'pw_reset', '', req);
  res.json({ ok: true });
});

app.post('/api/auth/logout', async (req, res) => {
  const sid = parseCookies(req)[SESS_COOKIE];
  if (sid) {
    const u = await currentUser(req);
    await pool.query("UPDATE sessions SET ended_at = now() WHERE token=$1 AND ended_at IS NULL", [sid]);
    if (u) logEvent(u.id, 'logout', u.login, req);
  }
  clearSessionCookie(req, res);
  res.json({ ok: true });
});

app.get('/api/auth/me', async (req, res) => {
  const u = await currentUser(req);
  res.json({ user: pubUser(u) });
});

/* ---------- профиль / кабинет ---------- */
app.put('/api/me', async (req, res) => {
  const u = await requireUser(req, res); if (!u) return;
  const { name, age, city, about, gender, photo, email } = req.body || {};
  const a = parseInt(age, 10);
  let ph = u.photo;
  if (typeof photo === 'string' && photo.startsWith('data:image/') && photo.length < 1500000) ph = photo;
  else if (photo === '') ph = '';
  // email (необязательно менять): валидация + уникальность
  if (email !== undefined) {
    const em = String(email || '').trim().toLowerCase();
    if (em) {
      if (!EMAIL_RE.test(em) || em.length > 120) return res.status(400).json({ error: 'email' });
      const dup = await pool.query("SELECT 1 FROM users WHERE lower(email)=$1 AND id<>$2", [em, u.id]);
      if (dup.rows.length) return res.status(409).json({ error: 'email_taken' });
    }
    await pool.query("UPDATE users SET email=$1 WHERE id=$2", [em || null, u.id]);
  }
  await pool.query(
    "UPDATE users SET name=$1, age=$2, city=$3, about=$4, gender=$5, photo=$6 WHERE id=$7",
    [String(name || '').slice(0, 60), (a >= 18 && a <= 99) ? a : null, String(city || '').slice(0, 60),
     String(about || '').slice(0, 600), ['m', 'w'].includes(gender) ? gender : u.gender, ph, u.id]);
  const q = await pool.query("SELECT * FROM users WHERE id=$1", [u.id]);
  res.json({ ok: true, user: pubUser(q.rows[0]) });
});

app.get('/api/me/ads', async (req, res) => {
  const u = await requireUser(req, res); if (!u) return;
  const q = await pool.query(
    "SELECT id, gender, name, age, city, description, status, clicks, tg_clicks, " +
    "COALESCE(jsonb_array_length(photos),0) AS nphotos, budget, created_at, bumped_at, vip_until " +
    "FROM ads WHERE user_id=$1 ORDER BY created_at DESC LIMIT 100", [u.id]);
  res.json(q.rows);
});

app.post('/api/ads/:id/bump', async (req, res) => {
  const u = await requireUser(req, res); if (!u) return;
  const id = parseInt(req.params.id, 10); if (!id) return res.status(400).json({ error: 'id' });
  const q = await pool.query("SELECT id, bumped_at, status FROM ads WHERE id=$1 AND user_id=$2", [id, u.id]);
  if (!q.rows.length) return res.status(404).json({ error: 'not_found' });
  const ad = q.rows[0];
  if (ad.status !== 'approved') return res.status(400).json({ error: 'not_approved' });
  const COOL = 4 * 3600 * 1000;
  if (ad.bumped_at) {
    const left = COOL - (Date.now() - new Date(ad.bumped_at).getTime());
    if (left > 0) return res.status(429).json({ error: 'cooldown', wait: Math.ceil(left / 1000) });
  }
  await pool.query("UPDATE ads SET bumped_at = now() WHERE id=$1", [id]);
  res.json({ ok: true });
});

app.get('/api/me/referrals', async (req, res) => {
  const u = await requireUser(req, res); if (!u) return;
  const c = await pool.query("SELECT count(*)::int n FROM users WHERE referred_by=$1", [u.id]);
  const list = await pool.query("SELECT name, login, created_at FROM users WHERE referred_by=$1 ORDER BY created_at DESC LIMIT 50", [u.id]);
  res.json({ count: c.rows[0].n, users: list.rows.map(r => ({ name: r.name || r.login, at: r.created_at })) });
});

app.get('/api/me/broadcasts', async (req, res) => {
  const u = await requireUser(req, res); if (!u) return;
  const q = await pool.query("SELECT id, body, audience, sent_count, flagged, created_at FROM broadcasts WHERE user_id=$1 ORDER BY id DESC LIMIT 100", [u.id]);
  res.json(q.rows);
});

/* ---------- каталог пользователей ---------- */
app.get('/api/users', async (req, res) => {
  const u = await requireUser(req, res); if (!u) return;
  const g = ['m', 'w'].includes(req.query.gender) ? req.query.gender : null;
  const city = req.query.city ? String(req.query.city).slice(0, 60) : null;
  const params = [u.id]; let where = "id <> $1 AND banned=false";
  if (g)    { params.push(g);    where += ` AND gender=$${params.length}`; }
  if (city) { params.push(city); where += ` AND city=$${params.length}`; }
  const q = await pool.query(
    `SELECT id, login, gender, name, age, city, photo, last_seen, verified FROM users WHERE ${where} ORDER BY last_seen DESC NULLS LAST LIMIT 100`, params);
  res.json(q.rows.map(r => ({ id: r.id, login: r.login, gender: r.gender, name: r.name, age: r.age, city: r.city, photo: r.photo, online: isOnline(r.last_seen), verified: !!r.verified })));
});

/* ---------- профиль пользователя + «кто смотрел» ---------- */
app.get('/api/users/:id', async (req, res) => {
  const u = await requireUser(req, res); if (!u) return;
  const id = parseInt(req.params.id, 10); if (!id) return res.status(400).json({ error: 'id' });
  const q = await pool.query("SELECT id, login, gender, name, age, city, about, photo, last_seen, verified FROM users WHERE id=$1 AND banned=false", [id]);
  const o = q.rows[0]; if (!o) return res.status(404).json({ error: 'not_found' });
  res.json({ id: o.id, login: o.login, gender: o.gender, name: o.name, age: o.age, city: o.city, about: o.about, photo: o.photo, online: isOnline(o.last_seen), verified: !!o.verified, me: o.id === u.id });
});

app.post('/api/users/:id/view', async (req, res) => {
  const u = await requireUser(req, res); if (!u) return;
  const id = parseInt(req.params.id, 10);
  if (!id || id === u.id) return res.json({ ok: true });
  const t = await pool.query("SELECT 1 FROM users WHERE id=$1 AND banned=false", [id]);
  if (!t.rows.length) return res.json({ ok: true });
  await pool.query(
    "INSERT INTO profile_views(viewer_id, target_id, times, last_at) VALUES ($1,$2,1,now()) " +
    "ON CONFLICT (viewer_id, target_id) DO UPDATE SET times = profile_views.times + 1, last_at = now()",
    [u.id, id]);
  logEvent(u.id, 'view_profile', 'u:' + id, req);
  res.json({ ok: true });
});

app.get('/api/me/viewers/count', async (req, res) => {
  const u = await requireUser(req, res); if (!u) return;
  const q = await pool.query(
    "SELECT count(*)::int n FROM profile_views WHERE target_id=$1 AND ($2::timestamptz IS NULL OR last_at > $2)",
    [u.id, u.views_seen_at || null]);
  res.json({ newCount: q.rows[0].n });
});

app.get('/api/me/viewers', async (req, res) => {
  const u = await requireUser(req, res); if (!u) return;
  const q = await pool.query(
    "SELECT v.times, v.last_at, u.id, u.login, u.name, u.gender, u.age, u.city, u.photo, u.last_seen, u.verified " +
    "FROM profile_views v JOIN users u ON u.id=v.viewer_id WHERE v.target_id=$1 ORDER BY v.last_at DESC LIMIT 200",
    [u.id]);
  const seen = u.views_seen_at ? new Date(u.views_seen_at).getTime() : 0;
  res.json(q.rows.map(r => ({
    id: r.id, login: r.login, name: r.name, gender: r.gender, age: r.age, city: r.city, photo: r.photo, verified: !!r.verified,
    online: isOnline(r.last_seen), times: r.times, last_at: r.last_at,
    isNew: new Date(r.last_at).getTime() > seen
  })));
});

app.post('/api/me/viewers/seen', async (req, res) => {
  const u = await requireUser(req, res); if (!u) return;
  await pool.query("UPDATE users SET views_seen_at=now() WHERE id=$1", [u.id]);
  res.json({ ok: true });
});

/* ---------- верификация профиля (жест три пальца) ---------- */
app.get('/api/me/verify', async (req, res) => {
  const u = await requireUser(req, res); if (!u) return;
  res.json({ verified: !!u.verified, status: u.verif_status || 'none', at: u.verif_at || null });
});

app.post('/api/me/verify', async (req, res) => {
  const u = await requireUser(req, res); if (!u) return;
  if (u.verified) return res.status(400).json({ error: 'already_verified' });
  const { photo } = req.body || {};
  if (typeof photo !== 'string' || !photo.startsWith('data:image/') || photo.length > 3600000) {
    return res.status(400).json({ error: 'photo' });
  }
  await pool.query(
    "UPDATE users SET verif_photo=$1, verif_status='pending', verif_at=now() WHERE id=$2",
    [photo, u.id]);
  logEvent(u.id, 'verify_submit', '', req);
  res.json({ ok: true, status: 'pending' });
});

/* ---------- чаты ---------- */
app.get('/api/chats', async (req, res) => {
  const u = await requireUser(req, res); if (!u) return;
  const q = await pool.query(
    `SELECT CASE WHEN from_id=$1 THEN to_id ELSE from_id END AS uid,
            max(id) AS last_id,
            count(*) FILTER (WHERE to_id=$1 AND read_at IS NULL) AS unread
     FROM messages WHERE from_id=$1 OR to_id=$1
     GROUP BY uid
     HAVING bool_or(from_id <> $1 OR NOT COALESCE(is_bcast,false))
     ORDER BY last_id DESC LIMIT 100`, [u.id]);
  const out = [];
  for (const r of q.rows) {
    const uq = await pool.query("SELECT id, login, name, gender, photo, last_seen FROM users WHERE id=$1", [r.uid]);
    const o = uq.rows[0] || { id: r.uid, name: '—' };
    const lm = await pool.query("SELECT body, photo, from_id FROM messages WHERE id=$1", [r.last_id]);
    const lmr = lm.rows[0];
    out.push({
      user: { id: o.id, login: o.login, name: o.name, gender: o.gender, photo: o.photo, online: isOnline(o.last_seen) },
      unread: Number(r.unread) || 0,
      last: lmr ? { body: (lmr.body || (lmr.photo ? '📷 Фото' : '')), mine: lmr.from_id === u.id } : null
    });
  }
  res.json(out);
});

// статус «печатает» — в памяти (ключ "fromId:toId" → время мс)
const typingMap = new Map();

app.post('/api/chats/:uid/typing', async (req, res) => {
  const u = await requireUser(req, res); if (!u) return;
  const other = parseInt(req.params.uid, 10);
  if (!other) return res.status(400).json({ error: 'uid' });
  typingMap.set(u.id + ':' + other, Date.now());
  res.json({ ok: true });
});

app.get('/api/chats/:uid', async (req, res) => {
  const u = await requireUser(req, res); if (!u) return;
  const other = parseInt(req.params.uid, 10);
  if (!other) return res.status(400).json({ error: 'uid' });
  const after = parseInt(req.query.after, 10) || 0;
  const q = await pool.query(
    "SELECT id, from_id, body, photo, created_at FROM messages " +
    "WHERE ((from_id=$1 AND to_id=$2) OR (from_id=$2 AND to_id=$1)) AND id > $3 ORDER BY id ASC LIMIT 300",
    [u.id, other, after]);
  await pool.query("UPDATE messages SET read_at=now() WHERE to_id=$1 AND from_id=$2 AND read_at IS NULL", [u.id, other]);
  const rr = await pool.query("SELECT COALESCE(MAX(id),0) m FROM messages WHERE from_id=$1 AND to_id=$2 AND read_at IS NOT NULL", [u.id, other]);
  const typing = (typingMap.get(other + ':' + u.id) || 0) > Date.now() - 6000;
  const ou = await pool.query("SELECT last_seen, gender FROM users WHERE id=$1", [other]);
  const ols = ou.rows[0] ? ou.rows[0].last_seen : null;
  res.json({
    messages: q.rows.map(m => ({ id: m.id, body: m.body, photo: m.photo || '', mine: m.from_id === u.id, at: m.created_at })),
    readUpTo: rr.rows[0].m, typing,
    online: isOnline(ols), lastSeen: ols, gender: ou.rows[0] ? ou.rows[0].gender : 'w'
  });
});

app.post('/api/chats/:uid', async (req, res) => {
  const u = await requireUser(req, res); if (!u) return;
  const other = parseInt(req.params.uid, 10);
  if (!other || other === u.id) return res.status(400).json({ error: 'uid' });
  const bl = await pool.query("SELECT 1 FROM blocks WHERE (blocker_id=$1 AND blocked_id=$2) OR (blocker_id=$2 AND blocked_id=$1) LIMIT 1", [u.id, other]);
  if (bl.rows.length) return res.status(403).json({ error: 'blocked' });
  const body = String((req.body || {}).body || '').trim().slice(0, 2000);
  let photo = (req.body || {}).photo;
  photo = (typeof photo === 'string' && photo.startsWith('data:image/') && photo.length < 1500000) ? photo : '';
  if (!body && !photo) return res.status(400).json({ error: 'empty' });
  const t = await pool.query("SELECT 1 FROM users WHERE id=$1 AND banned=false", [other]);
  if (!t.rows.length) return res.status(404).json({ error: 'no_user' });
  const bad = scanBad(body);
  const ins = await pool.query(
    "INSERT INTO messages(from_id, to_id, body, photo, flagged, bad) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id, created_at",
    [u.id, other, body, photo, bad.length > 0, bad.join(',')]);
  logEvent(u.id, 'message', 'to:' + other, req);
  sendPush(other, {
    title: 'Сообщение от ' + (u.name || u.login),
    body: body ? body.slice(0, 80) : '📷 Фото',
    url: '/cabinet.html', tag: 'msg-' + u.id
  }).catch(() => {});
  res.json({ ok: true, id: ins.rows[0].id, at: ins.rows[0].created_at });
});

/* ---------- рассылка по личным чатам (раз в 12ч, противоположный пол) ---------- */
const CHAT_BCAST_MS = 12 * 3600 * 1000;
function bcastTargetGender(g) { return g === 'w' ? 'm' : 'w'; }
const BCAST_CHATS_SQL = " AND us.id IN (SELECT to_id FROM messages WHERE from_id=$1 UNION SELECT from_id FROM messages WHERE to_id=$1)";
const BCAST_BLOCK_SQL = " AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id=us.id AND b.blocked_id=$1) OR (b.blocker_id=$1 AND b.blocked_id=us.id))";
// COUNT: $1=id, $2=gender, $3=city(только для режима «все в городе»)
async function bcastCount(u, onlyChats) {
  let where = "us.gender=$2 AND us.banned=false AND us.id<>$1" + BCAST_BLOCK_SQL;
  const params = [u.id, bcastTargetGender(u.gender)];
  if (onlyChats) where += BCAST_CHATS_SQL;
  else { where += " AND ($3='' OR us.city=$3)"; params.push(u.city || ''); }
  const q = await pool.query("SELECT count(*)::int n FROM users us WHERE " + where, params);
  return q.rows[0].n;
}
app.get('/api/me/chat-broadcast', async (req, res) => {
  const u = await requireUser(req, res); if (!u) return;
  const r = await pool.query("SELECT last_chat_bcast FROM users WHERE id=$1", [u.id]);
  const last = r.rows[0] && r.rows[0].last_chat_bcast;
  let wait = 0;
  if (last) { const left = CHAT_BCAST_MS - (Date.now() - new Date(last).getTime()); if (left > 0) wait = Math.ceil(left / 1000); }
  const recipientsAll = await bcastCount(u, false);
  const recipientsChats = await bcastCount(u, true);
  res.json({ available: wait === 0, wait, recipientsAll, recipientsChats, target: bcastTargetGender(u.gender), city: u.city || '' });
});
app.post('/api/me/chat-broadcast', async (req, res) => {
  const u = await requireUser(req, res); if (!u) return;
  const text = String((req.body || {}).text || '').trim().slice(0, 1000);
  if (text.length < 2) return res.status(400).json({ error: 'empty' });
  const onlyChats = !!(req.body || {}).onlyChats;
  const r = await pool.query("SELECT last_chat_bcast FROM users WHERE id=$1", [u.id]);
  const last = r.rows[0] && r.rows[0].last_chat_bcast;
  if (last) { const left = CHAT_BCAST_MS - (Date.now() - new Date(last).getTime()); if (left > 0) return res.status(429).json({ error: 'cooldown', wait: Math.ceil(left / 1000) }); }
  const bad = scanBad(text);
  // INSERT: $1=id, $2=text, $3=gender, затем city(если по городу), flagged, bad
  let where = "us.gender=$3 AND us.banned=false AND us.id<>$1" + BCAST_BLOCK_SQL;
  const params = [u.id, text, bcastTargetGender(u.gender)];
  if (onlyChats) where += BCAST_CHATS_SQL;
  else { where += " AND ($4='' OR us.city=$4)"; params.push(u.city || ''); }
  params.push(bad.length > 0, bad.join(','));
  const fl = '$' + (params.length - 1), bd = '$' + params.length;
  const ins = await pool.query(
    "INSERT INTO messages(from_id, to_id, body, photo, flagged, bad, is_bcast) " +
    "SELECT $1, us.id, $2, '', " + fl + ", " + bd + ", true FROM users us WHERE " + where + " RETURNING to_id",
    params);
  await pool.query("UPDATE users SET last_chat_bcast=now() WHERE id=$1", [u.id]);
  logEvent(u.id, 'chat_broadcast', (onlyChats ? 'chats' : 'city') + ':' + ins.rows.length, req);
  for (const row of ins.rows.slice(0, 300)) {
    sendPush(row.to_id, { title: 'Сообщение от ' + (u.name || u.login), body: text.slice(0, 80), url: '/cabinet.html', tag: 'msg-' + u.id }).catch(() => {});
  }
  res.json({ ok: true, sent: ins.rows.length });
});

/* ---------- жалобы и блокировки ---------- */
app.post('/api/ads/:id/report', async (req, res) => {
  const id = parseInt(req.params.id, 10); if (!id) return res.status(400).json({ error: 'id' });
  const u = await currentUser(req);
  const reason = String((req.body || {}).reason || '').slice(0, 300);
  if (u) { const r = await pool.query("SELECT 1 FROM reports WHERE reporter_id=$1 AND created_at > now() - interval '8 seconds' LIMIT 1", [u.id]); if (r.rows.length) return res.json({ ok: true }); }
  await pool.query("INSERT INTO reports(reporter_id, kind, target_id, reason) VALUES ($1,'ad',$2,$3)", [u ? u.id : null, id, reason]);
  res.json({ ok: true });
});

app.post('/api/chats/:uid/report', async (req, res) => {
  const u = await requireUser(req, res); if (!u) return;
  const other = parseInt(req.params.uid, 10); if (!other) return res.status(400).json({ error: 'uid' });
  const reason = String((req.body || {}).reason || '').slice(0, 300);
  await pool.query("INSERT INTO reports(reporter_id, kind, target_id, reason) VALUES ($1,'user',$2,$3)", [u.id, other, reason]);
  res.json({ ok: true });
});

app.post('/api/block/:uid', async (req, res) => {
  const u = await requireUser(req, res); if (!u) return;
  const other = parseInt(req.params.uid, 10); if (!other || other === u.id) return res.status(400).json({ error: 'uid' });
  await pool.query("INSERT INTO blocks(blocker_id, blocked_id) SELECT $1,$2 WHERE NOT EXISTS (SELECT 1 FROM blocks WHERE blocker_id=$1 AND blocked_id=$2)", [u.id, other]);
  res.json({ ok: true });
});

app.post('/api/block/:uid/remove', async (req, res) => {
  const u = await requireUser(req, res); if (!u) return;
  const other = parseInt(req.params.uid, 10); if (!other) return res.status(400).json({ error: 'uid' });
  await pool.query("DELETE FROM blocks WHERE blocker_id=$1 AND blocked_id=$2", [u.id, other]);
  res.json({ ok: true });
});

app.get('/api/me/blocks', async (req, res) => {
  const u = await requireUser(req, res); if (!u) return;
  const q = await pool.query("SELECT blocked_id FROM blocks WHERE blocker_id=$1", [u.id]);
  res.json(q.rows.map(r => r.blocked_id));
});

/* ---------- push-уведомления ---------- */
app.get('/api/push/key', (req, res) => res.json({ enabled: PUSH_ON, key: VAPID_PUBLIC }));

app.post('/api/push/subscribe', async (req, res) => {
  const u = await requireUser(req, res); if (!u) return;
  const sub = ((req.body || {}).sub) || req.body || {};
  const endpoint = sub && sub.endpoint;
  const keys = sub && sub.keys;
  if (!endpoint || !keys || !keys.p256dh || !keys.auth) return res.status(400).json({ error: 'sub' });
  await pool.query("DELETE FROM push_subs WHERE endpoint=$1", [endpoint]);
  await pool.query("INSERT INTO push_subs(user_id, endpoint, p256dh, auth) VALUES ($1,$2,$3,$4)", [u.id, endpoint, keys.p256dh, keys.auth]);
  res.json({ ok: true });
});

app.post('/api/push/unsubscribe', async (req, res) => {
  const u = await requireUser(req, res); if (!u) return;
  const endpoint = (req.body || {}).endpoint || '';
  if (endpoint) await pool.query("DELETE FROM push_subs WHERE endpoint=$1 AND user_id=$2", [endpoint, u.id]);
  res.json({ ok: true });
});

/* ---------- VIP ---------- */
app.get('/api/vip/info', async (req, res) => {
  res.json({ wallet: VIP_WALLET, amount: VIP_AMOUNT, network: VIP_NETWORK, days: VIP_DAYS, qr: await vipQr() });
});

app.post('/api/ads/:id/vip-request', async (req, res) => {
  const u = await requireUser(req, res); if (!u) return;
  const id = parseInt(req.params.id, 10); if (!id) return res.status(400).json({ error: 'id' });
  const txid = String((req.body || {}).txid || '').trim().slice(0, 120);
  if (txid.length < 10) return res.status(400).json({ error: 'txid' });
  const q = await pool.query("SELECT status FROM ads WHERE id=$1 AND user_id=$2", [id, u.id]);
  if (!q.rows.length) return res.status(404).json({ error: 'not_found' });
  if (q.rows[0].status !== 'approved') return res.status(400).json({ error: 'not_approved' });
  const dup = await pool.query("SELECT 1 FROM vip_requests WHERE ad_id=$1 AND status='open' LIMIT 1", [id]);
  if (dup.rows.length) return res.status(409).json({ error: 'pending' });
  await pool.query("INSERT INTO vip_requests(ad_id, user_id, txid) VALUES ($1,$2,$3)", [id, u.id, txid]);
  res.json({ ok: true });
});

/* ---------- рассылки ---------- */
app.post('/api/broadcasts', async (req, res) => {
  const u = await requireUser(req, res); if (!u) return;
  const body = String((req.body || {}).body || '').trim().slice(0, 1000);
  const audience = 'all'; // рассылка всегда всем пользователям
  if (body.length < 3) return res.status(400).json({ error: 'empty' });
  const recent = await pool.query("SELECT 1 FROM broadcasts WHERE user_id=$1 AND created_at > now() - interval '60 minutes' LIMIT 1", [u.id]);
  if (recent.rows.length) return res.status(429).json({ error: 'rate', msg: 'Рассылку можно отправлять раз в час' });
  const cntQ = await pool.query(
    audience === 'all' ? "SELECT count(*)::int n FROM users WHERE id<>$1 AND banned=false"
                       : "SELECT count(*)::int n FROM users WHERE id<>$1 AND banned=false AND gender=$2",
    audience === 'all' ? [u.id] : [u.id, audience]);
  const bad = scanBad(body);
  const ins = await pool.query(
    "INSERT INTO broadcasts(user_id, body, audience, sent_count, flagged, bad) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id, created_at",
    [u.id, body, audience, cntQ.rows[0].n, bad.length > 0, bad.join(',')]);
  logEvent(u.id, 'broadcast', audience, req);
  res.json({ ok: true, id: ins.rows[0].id, reach: cntQ.rows[0].n });
});

app.get('/api/broadcasts/feed', async (req, res) => {
  const u = await requireUser(req, res); if (!u) return;
  const q = await pool.query(
    "SELECT b.id, b.body, b.audience, b.created_at, u.login AS from_login, u.name AS from_name, u.id AS from_id, u.verified AS from_verified " +
    "FROM broadcasts b JOIN users u ON u.id=b.user_id " +
    "ORDER BY b.id DESC LIMIT 100");
  res.json(q.rows);
});

/* ---------- трекинг событий ---------- */
app.post('/api/track', async (req, res) => {
  const u = await currentUser(req);
  const { kind, target } = req.body || {};
  const allowed = ['page_view', 'open_ad', 'click_submit', 'click_write', 'open_auth', 'click_cta', 'search', 'filter', 'open_chat', 'send_message', 'open_channel', 'install_click', 'app_installed', 'app_open'];
  if (!allowed.includes(kind)) return res.json({ ok: false });
  await logEvent(u ? u.id : null, kind, target, req);
  res.json({ ok: true });
});

/* ---------- админ: аналитика ---------- */
app.get('/api/admin/overview', adminOnly, async (req, res) => {
  const [usr, online, newToday, sessToday, msgToday, bcToday, flagged, pendVerif, verifTotal, openRep, openVipR] = await Promise.all([
    pool.query("SELECT count(*)::int n FROM users"),
    pool.query("SELECT count(*)::int n FROM users WHERE last_seen > now() - interval '5 minutes'"),
    pool.query("SELECT count(*)::int n FROM users WHERE created_at >= date_trunc('day', now())"),
    pool.query("SELECT count(*)::int n FROM sessions WHERE created_at >= date_trunc('day', now())"),
    pool.query("SELECT count(*)::int n FROM messages WHERE created_at >= date_trunc('day', now())"),
    pool.query("SELECT count(*)::int n FROM broadcasts WHERE created_at >= date_trunc('day', now())"),
    pool.query("SELECT count(*)::int n FROM messages WHERE flagged=true"),
    pool.query("SELECT count(*)::int n FROM users WHERE verif_status='pending'"),
    pool.query("SELECT count(*)::int n FROM users WHERE verified=true"),
    pool.query("SELECT count(*)::int n FROM reports WHERE status='open'"),
    pool.query("SELECT count(*)::int n FROM vip_requests WHERE status='open'")
  ]);
  res.json({
    users: usr.rows[0].n, online: online.rows[0].n, newToday: newToday.rows[0].n,
    sessionsToday: sessToday.rows[0].n, messagesToday: msgToday.rows[0].n,
    broadcastsToday: bcToday.rows[0].n, flaggedMessages: flagged.rows[0].n,
    pendingVerif: pendVerif.rows[0].n, verifiedTotal: verifTotal.rows[0].n,
    openReports: openRep.rows[0].n, openVip: openVipR.rows[0].n
  });
});

app.get('/api/admin/users', adminOnly, async (req, res) => {
  const q = await pool.query(
    "SELECT u.id, u.login, u.name, u.gender, u.age, u.city, u.banned, u.verified, u.verif_status, u.email, u.created_at, u.last_seen, " +
    "(SELECT count(*) FROM ads a WHERE a.user_id=u.id)::int AS ads, " +
    "(SELECT count(*) FROM messages m WHERE m.from_id=u.id)::int AS msgs, " +
    "(SELECT count(*) FROM broadcasts b WHERE b.user_id=u.id)::int AS bcasts " +
    "FROM users u ORDER BY u.created_at DESC LIMIT 500");
  res.json(q.rows.map(r => ({ ...r, online: isOnline(r.last_seen) })));
});

app.post('/api/admin/users/:id/ban', adminOnly, async (req, res) => {
  const ban = !(req.body && req.body.ban === false);
  await pool.query("UPDATE users SET banned=$1 WHERE id=$2", [ban, req.params.id]);
  if (ban) await pool.query("UPDATE sessions SET ended_at=now() WHERE user_id=$1 AND ended_at IS NULL", [req.params.id]);
  res.json({ ok: true, banned: ban });
});

// админ: задать пользователю новый пароль
app.post('/api/admin/users/:id/reset-password', adminOnly, async (req, res) => {
  const pw = String((req.body && req.body.password) || '');
  if (pw.length < 5) return res.status(400).json({ error: 'password' });
  const r = await pool.query("UPDATE users SET pass_hash=$1 WHERE id=$2 RETURNING login", [hashPassword(pw), req.params.id]);
  if (!r.rows.length) return res.status(404).json({ error: 'not_found' });
  res.json({ ok: true });
});

/* ---------- админ: модерация верификаций ---------- */
app.get('/api/admin/verifications', adminOnly, async (req, res) => {
  const q = await pool.query(
    "SELECT id, login, name, gender, age, city, photo, verif_photo, verif_status, verif_at " +
    "FROM users WHERE verif_status='pending' ORDER BY verif_at ASC LIMIT 200");
  res.json(q.rows);
});

app.post('/api/admin/verifications/:id/approve', adminOnly, async (req, res) => {
  await pool.query(
    "UPDATE users SET verified=true, verif_status='approved', verif_photo=NULL WHERE id=$1", [req.params.id]);
  res.json({ ok: true });
});

app.post('/api/admin/verifications/:id/reject', adminOnly, async (req, res) => {
  await pool.query(
    "UPDATE users SET verified=false, verif_status='rejected', verif_photo=NULL WHERE id=$1", [req.params.id]);
  res.json({ ok: true });
});

/* ---------- админ: жалобы ---------- */
app.get('/api/admin/reports', adminOnly, async (req, res) => {
  const q = await pool.query(
    "SELECT r.id, r.kind, r.target_id, r.reason, r.created_at, rep.login AS reporter_login, " +
    "CASE WHEN r.kind='user' THEN (SELECT login FROM users WHERE id=r.target_id) ELSE NULL END AS target_login, " +
    "CASE WHEN r.kind='ad'   THEN (SELECT substr(description,1,140) FROM ads WHERE id=r.target_id) ELSE NULL END AS ad_text, " +
    "CASE WHEN r.kind='ad'   THEN (SELECT user_id FROM ads WHERE id=r.target_id) ELSE r.target_id END AS author_id " +
    "FROM reports r LEFT JOIN users rep ON rep.id=r.reporter_id WHERE r.status='open' ORDER BY r.id DESC LIMIT 200");
  res.json(q.rows);
});

app.post('/api/admin/reports/:id/done', adminOnly, async (req, res) => {
  await pool.query("UPDATE reports SET status='done' WHERE id=$1", [req.params.id]);
  res.json({ ok: true });
});

app.get('/api/admin/vip', adminOnly, async (req, res) => {
  const q = await pool.query(
    "SELECT v.id, v.ad_id, v.txid, v.created_at, u.login, u.name, a.name AS ad_name, a.city, a.vip_until " +
    "FROM vip_requests v JOIN users u ON u.id=v.user_id JOIN ads a ON a.id=v.ad_id " +
    "WHERE v.status='open' ORDER BY v.id DESC LIMIT 200");
  res.json(q.rows);
});

app.post('/api/admin/vip/:id/approve', adminOnly, async (req, res) => {
  const id = parseInt(req.params.id, 10); if (!id) return res.status(400).json({ error: 'id' });
  const v = await pool.query("SELECT ad_id FROM vip_requests WHERE id=$1 AND status='open'", [id]);
  if (!v.rows.length) return res.status(404).json({ error: 'not_found' });
  const adId = v.rows[0].ad_id;
  await pool.query(
    "UPDATE ads SET vip_until = GREATEST(COALESCE(vip_until, now()), now()) + ($2 || ' days')::interval, bumped_at = now() WHERE id=$1",
    [adId, String(VIP_DAYS)]);
  await pool.query("UPDATE vip_requests SET status='done' WHERE id=$1", [id]);
  const owner = await pool.query("SELECT user_id FROM ads WHERE id=$1", [adId]);
  if (owner.rows.length) sendPush(owner.rows[0].user_id, { title: 'VIP активирован ⭐', body: 'Ваша анкета выделена и поднята в топ', url: '/cabinet.html', tag: 'vip-ok' }).catch(() => {});
  res.json({ ok: true });
});

app.post('/api/admin/vip/:id/reject', adminOnly, async (req, res) => {
  const id = parseInt(req.params.id, 10); if (!id) return res.status(400).json({ error: 'id' });
  await pool.query("UPDATE vip_requests SET status='rejected' WHERE id=$1 AND status='open'", [id]);
  res.json({ ok: true });
});

app.get('/api/admin/sessions', adminOnly, async (req, res) => {
  const q = await pool.query(
    "SELECT s.created_at, s.last_seen, s.ended_at, s.ua, s.ip, u.login " +
    "FROM sessions s JOIN users u ON u.id=s.user_id ORDER BY s.created_at DESC LIMIT 300");
  res.json(q.rows.map(r => ({ login: r.login, created_at: r.created_at, last_seen: r.last_seen, ended_at: r.ended_at, active: !r.ended_at, ua: r.ua, ip: r.ip })));
});

app.get('/api/admin/messages', adminOnly, async (req, res) => {
  const onlyFlagged = req.query.flagged === '1';
  const q = await pool.query(
    "SELECT m.id, m.body, m.photo, m.flagged, m.bad, m.created_at, f.login AS from_login, t.login AS to_login " +
    "FROM messages m JOIN users f ON f.id=m.from_id JOIN users t ON t.id=m.to_id " +
    (onlyFlagged ? "WHERE m.flagged=true " : "") + "ORDER BY m.id DESC LIMIT 300");
  res.json(q.rows);
});

app.delete('/api/admin/messages/:id', adminOnly, async (req, res) => {
  await pool.query("DELETE FROM messages WHERE id=$1", [req.params.id]);
  res.json({ ok: true });
});

app.get('/api/admin/broadcasts', adminOnly, async (req, res) => {
  const q = await pool.query(
    "SELECT b.id, b.body, b.audience, b.sent_count, b.flagged, b.bad, b.created_at, u.login " +
    "FROM broadcasts b JOIN users u ON u.id=b.user_id ORDER BY b.id DESC LIMIT 200");
  res.json(q.rows);
});

app.get('/api/admin/events', adminOnly, async (req, res) => {
  const kind = req.query.kind ? String(req.query.kind).slice(0, 40) : null;
  const params = []; let where = '';
  if (kind) { params.push(kind); where = "WHERE e.kind=$1 "; }
  const q = await pool.query(
    "SELECT e.id, e.kind, e.target, e.created_at, u.login FROM events e LEFT JOIN users u ON u.id=e.user_id " +
    where + "ORDER BY e.id DESC LIMIT 300", params);
  res.json(q.rows);
});

app.get('/api/admin/events/summary', adminOnly, async (req, res) => {
  const q = await pool.query("SELECT kind, count(*)::int n FROM events GROUP BY kind ORDER BY n DESC");
  res.json(q.rows);
});

// Клики из канала по дням (разбивка сегодня/вчера/…), часовой пояс Киева
// Динамика по дням: клики по авторам из канала, переходы в канал, новые юзеры/анкеты, визиты
app.get('/api/admin/trends', adminOnly, async (req, res) => {
  try {
    let days = parseInt(req.query.days, 10); if (![7, 14, 30].includes(days)) days = 14;
    const since = `now() - interval '${days} days'`;
    async function daily(table, tcol, cond) {
      const dcol = `((${tcol} AT TIME ZONE 'Europe/Kiev')::date)::text`;
      const q = await pool.query(`SELECT ${dcol} d, count(*)::int n FROM ${table} WHERE ${tcol} >= ${since}${cond ? ' AND ' + cond : ''} GROUP BY 1`);
      const m = {}; for (const r of q.rows) m[r.d] = r.n; return m;
    }
    const authorClicks = await daily('tg_click_log', 'created_at');
    const toChannel    = await daily('events', 'created_at', "kind='open_channel'");
    const newUsers     = await daily('users', 'created_at');
    const newAds       = await daily('ads', 'created_at');
    const visits       = await daily('visits', 'ts');
    const installClicks= await daily('events', 'created_at', "kind='install_click'");
    const appOpens     = await daily('events', 'created_at', "kind='app_open'");
    const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Kiev' });
    const labels = [];
    for (let i = days - 1; i >= 0; i--) labels.push(fmt.format(new Date(Date.now() - i * 86400000)));
    const pick = m => labels.map(k => m[k] || 0);
    res.json({ days, labels, series: {
      authorClicks: pick(authorClicks), toChannel: pick(toChannel),
      newUsers: pick(newUsers), newAds: pick(newAds), visits: pick(visits),
      installClicks: pick(installClicks), appOpens: pick(appOpens)
    }});
  } catch (e) { console.error('trends failed:', e.message); res.status(500).json({ error: 'trends' }); }
});

app.get('/api/admin/tg-clicks-daily', adminOnly, async (req, res) => {
  const q = await pool.query(
    "SELECT to_char((created_at AT TIME ZONE 'Europe/Kiev')::date,'YYYY-MM-DD') AS d, count(*)::int n " +
    "FROM tg_click_log WHERE created_at >= now() - interval '13 days' GROUP BY d ORDER BY d DESC");
  res.json(q.rows);
});

// Клики по анкетам из канала: сортировка (desc/asc) + период (all/today/yesterday/7d)
app.get('/api/admin/top-clicks', adminOnly, async (req, res) => {
  const asc = req.query.order === 'asc';
  const period = ['today', 'yesterday', '7d'].includes(req.query.period) ? req.query.period : 'all';
  if (period === 'all') {
    const q = await pool.query(
      "SELECT id, name, city, gender, telegram, clicks, tg_clicks AS cnt, created_at FROM ads " +
      "WHERE status='approved' AND is_demo=false ORDER BY tg_clicks " + (asc ? "ASC" : "DESC") + ", id DESC LIMIT 25");
    return res.json(q.rows);
  }
  let cond;
  if (period === 'today')     cond = "(l.created_at AT TIME ZONE 'Europe/Kiev')::date = (now() AT TIME ZONE 'Europe/Kiev')::date";
  else if (period === 'yesterday') cond = "(l.created_at AT TIME ZONE 'Europe/Kiev')::date = (now() AT TIME ZONE 'Europe/Kiev')::date - 1";
  else cond = "l.created_at >= now() - interval '7 days'";
  const q = await pool.query(
    "SELECT a.id, a.name, a.city, a.gender, a.telegram, a.clicks, count(l.id)::int AS cnt, a.created_at " +
    "FROM ads a LEFT JOIN tg_click_log l ON l.ad_id = a.id AND " + cond + " " +
    "WHERE a.status='approved' AND a.is_demo=false GROUP BY a.id ORDER BY cnt " + (asc ? "ASC" : "DESC") + ", a.id DESC LIMIT 25");
  res.json(q.rows);
});

/* ---------- демо-анкеты (примеры для наполнения витрины) ---------- */
function genDemoAds() {
  const F = ['Алина','Вика','Настя','Кристина','Лера','Марина','Юля','Оля','Катя','Света','Диана','Карина','Полина','Ника','Соня','Арина','Даша','Женя','Ира','Таня','Вероника','Милана','Эвелина','Злата','Яна','Аня','Лиза','Кира','Рита','Виолетта'];
  const M = ['Артём','Максим','Дмитрий','Сергей','Андрей','Алексей','Иван','Роман','Павел','Никита','Егор','Денис','Кирилл','Виктор','Олег','Станислав','Владислав','Антон','Глеб','Марк','Тимур','Георгий','Руслан','Вадим','Игорь','Константин','Арсений','Богдан','Леонид','Фёдор'];
  const CITY = ['Москва','Санкт-Петербург','Новосибирск','Екатеринбург','Казань','Нижний Новгород','Ростов-на-Дону','Краснодар','Сочи','Самара','Челябинск','Уфа','Пермь','Воронеж','Красноярск','Тюмень'];
  const FD = [
    'Милая и лёгкая на общение, ценю внимание и заботу. Открыта к знакомству для приятных встреч.',
    'Нежная, ухоженная, с хорошим чувством юмора. Ищу щедрого мужчину для тёплого общения и встреч.',
    'Люблю уютные вечера, хорошие рестораны и внимание. Рассмотрю предложения о регулярных встречах.',
    'Спокойная и добрая, ценю честность. Хочу познакомиться с состоявшимся мужчиной.',
    'Весёлая и общительная, легко нахожу общий язык. Открыта к приятным отношениям и поддержке.',
    'Домашняя, но люблю выходить в свет. Ищу внимательного и щедрого спутника.'
  ];
  const MD = [
    'Состоявшийся, спокойный, ценю женскую красоту и лёгкость. Готов на внимание и поддержку.',
    'Занятой мужчина, ищу приятное общение без лишних обязательств и регулярные встречи.',
    'Люблю красивых и ухоженных девушек. Предложу комфорт, заботу и достойную поддержку.',
    'Уверенный и щедрый, ценю искренность. Ищу приятную спутницу для встреч.',
    'Деловой, без драм. Готов радовать внимательную и весёлую девушку.',
    'Спокойный и надёжный, ценю уют и тепло. Открыт к общению и поддержке.'
  ];
  const BUD = ['15 000 ₽','20 000 ₽','25 000 ₽','30 000 ₽','40 000 ₽','50 000 ₽','от 30 000 ₽','50 000+ ₽'];
  const pick = a => a[Math.floor(Math.random() * a.length)];
  const rnd = (lo, hi) => lo + Math.floor(Math.random() * (hi - lo + 1));
  const out = [];
  F.forEach(n => out.push({ gender: 'w', name: n, age: rnd(19, 29), city: pick(CITY), description: pick(FD), budget: '' }));
  M.forEach(n => out.push({ gender: 'm', name: n, age: rnd(28, 50), city: pick(CITY), description: pick(MD), budget: pick(BUD) }));
  return out;
}

app.post('/api/admin/seed-demo', adminOnly, async (req, res) => {
  const ex = await pool.query("SELECT count(*)::int n FROM ads WHERE is_demo = true");
  if (ex.rows[0].n > 0) return res.json({ ok: true, already: true, count: ex.rows[0].n });
  const rows = genDemoAds();
  for (const a of rows) {
    await pool.query(
      "INSERT INTO ads(gender, name, age, city, description, telegram, budget, photos, status, approved_at, is_demo) " +
      "VALUES ($1,$2,$3,$4,$5,'',$6,'[]','approved',now(),true)",
      [a.gender, a.name, a.age, a.city, a.description, a.budget]);
  }
  res.json({ ok: true, inserted: rows.length });
});

app.delete('/api/admin/demo', adminOnly, async (req, res) => {
  await pool.query("DELETE FROM ads WHERE is_demo = true");
  res.json({ ok: true });
});

// ── Автомодерация: анкета, провисевшая на модерации дольше AUTO_APPROVE_MIN минут,
//    сама одобряется и уходит на фронт + в Telegram-канал ──
const AUTO_APPROVE_MIN  = parseInt(process.env.AUTO_APPROVE_MIN, 10)  || 30; // через сколько минут анкета «созревает» и становится в очередь на постинг
const POST_INTERVAL_MIN = parseInt(process.env.POST_INTERVAL_MIN, 10) || 10; // интервал между автопостами (очередь: по одной анкете за раз)

// Очередь автопостинга: не чаще одного автопоста раз в POST_INTERVAL_MIN минут.
// За один раз одобряем и постим РОВНО ОДНУ самую старую анкету, провисевшую дольше AUTO_APPROVE_MIN минут.
async function autoModerate() {
  try {
    const nowS = Math.floor(Date.now() / 1000);
    const lp = await pool.query("SELECT n FROM counters WHERE k='last_auto_post'");
    const last = lp.rows[0] ? Number(lp.rows[0].n) : 0;
    if (nowS - last < POST_INTERVAL_MIN * 60) return;           // интервал ещё не прошёл — ждём
    const q = await pool.query(
      "UPDATE ads SET status='approved', approved_at=now() WHERE id = (" +
      "  SELECT id FROM ads WHERE status='pending' AND created_at <= now() - make_interval(mins => $1) " +
      "  ORDER BY created_at ASC LIMIT 1" +
      ") RETURNING *", [AUTO_APPROVE_MIN]);
    if (!q.rows.length) return;                                 // очередь пуста
    await postToTelegram(q.rows[0]);
    await pool.query("INSERT INTO counters(k,n) VALUES ('last_auto_post',$1) ON CONFLICT (k) DO UPDATE SET n=$1", [nowS]);
    console.log('auto-approved 1 ad from queue, id', q.rows[0].id);
  } catch (e) { console.error('autoModerate failed:', e.message); }
}

const PORT = process.env.PORT || 3000;
init()
  .then(() => app.listen(PORT, () => {
    console.log('SponsorMP on :' + PORT);
    autoModerate();                              // прогон сразу при старте
    setInterval(autoModerate, 2 * 60 * 1000);    // проверка каждые 2 минуты; постинг по одной с интервалом
  }))
  .catch(e => { console.error('DB init failed', e); process.exit(1); });
