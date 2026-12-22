let impl = null;

// Стабильная ссылка. .query делегирует реальной базе (pg) или встроенной PGlite.
// Мульти-запрос (DDL без параметров) уходит в exec — его понимает и PGlite.
const pool = {
  query(sql, params) {
    const multi = impl.exec && params === undefined
      && sql.trim().replace(/;\s*$/, '').includes(';');
    return multi ? impl.exec(sql) : impl.query(sql, params);
  }
};

async function connect() {
  if (process.env.DATABASE_URL) {
    const { Pool } = require('pg');
    const isLocal = process.env.DATABASE_URL.includes('localhost');
    impl = new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: isLocal ? false : { rejectUnauthorized: false }
    });
    console.log('База: Postgres по DATABASE_URL');
  } else {
    const { PGlite } = await import('@electric-sql/pglite');
    impl = new PGlite(); // в памяти, без установки; данные сбрасываются при перезапуске
    console.log('Без DATABASE_URL — база в памяти (PGlite). Данные не сохраняются между перезапусками.');
  }
}

async function init() {
  await connect();
  await pool.query(`
    CREATE TABLE IF NOT EXISTS ads (
      id          SERIAL PRIMARY KEY,
      gender      TEXT NOT NULL CHECK (gender IN ('m','w')),
      name        TEXT NOT NULL,
      age         INT  NOT NULL,
      city        TEXT NOT NULL,
      description TEXT NOT NULL,
      telegram    TEXT NOT NULL,
      status      TEXT NOT NULL DEFAULT 'pending',
      clicks      INT  NOT NULL DEFAULT 0,
      created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
      approved_at TIMESTAMPTZ
    );

    CREATE TABLE IF NOT EXISTS visits (
      id SERIAL PRIMARY KEY,
      ts TIMESTAMPTZ NOT NULL DEFAULT now(),
      ua TEXT
    );

    CREATE TABLE IF NOT EXISTS captchas (
      id         TEXT PRIMARY KEY,
      code       TEXT NOT NULL,
      expires_at TIMESTAMPTZ NOT NULL
    );

    ALTER TABLE ads ADD COLUMN IF NOT EXISTS photos    JSONB NOT NULL DEFAULT '[]';
    ALTER TABLE ads ADD COLUMN IF NOT EXISTS budget    TEXT  NOT NULL DEFAULT '';
    ALTER TABLE ads ADD COLUMN IF NOT EXISTS tg_clicks INT   NOT NULL DEFAULT 0;
    ALTER TABLE ads ADD COLUMN IF NOT EXISTS user_id   INT;
    ALTER TABLE ads ADD COLUMN IF NOT EXISTS is_demo   BOOLEAN NOT NULL DEFAULT false;
    ALTER TABLE ads ADD COLUMN IF NOT EXISTS bumped_at TIMESTAMPTZ;
    ALTER TABLE ads ADD COLUMN IF NOT EXISTS vip_until TIMESTAMPTZ;
    ALTER TABLE ads ADD COLUMN IF NOT EXISTS details   JSONB;
    ALTER TABLE ads ADD COLUMN IF NOT EXISTS wants_circle BOOLEAN NOT NULL DEFAULT false;

    CREATE TABLE IF NOT EXISTS settings (
      k TEXT PRIMARY KEY,
      v TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS counters (
      k TEXT PRIMARY KEY,
      n INT NOT NULL DEFAULT 0
    );

    -- ── Аккаунты ──
    CREATE TABLE IF NOT EXISTS users (
      id         SERIAL PRIMARY KEY,
      login      TEXT UNIQUE NOT NULL,
      pass_hash  TEXT NOT NULL,
      gender     TEXT,
      name       TEXT,
      age        INT,
      city       TEXT,
      about      TEXT DEFAULT '',
      photo      TEXT DEFAULT '',
      banned     BOOLEAN NOT NULL DEFAULT false,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      last_seen  TIMESTAMPTZ,
      views_seen_at TIMESTAMPTZ
    );
    ALTER TABLE users ADD COLUMN IF NOT EXISTS views_seen_at TIMESTAMPTZ;
    -- ── Верификация профиля ──
    ALTER TABLE users ADD COLUMN IF NOT EXISTS verified     BOOLEAN NOT NULL DEFAULT false;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS verif_status TEXT NOT NULL DEFAULT 'none'; -- none|pending|approved|rejected
    ALTER TABLE users ADD COLUMN IF NOT EXISTS verif_photo  TEXT;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS verif_at     TIMESTAMPTZ;
    -- ── E-mail (для сброса пароля) ──
    ALTER TABLE users ADD COLUMN IF NOT EXISTS email TEXT;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS referred_by INT;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS last_chat_bcast TIMESTAMPTZ;

    -- ── Коды сброса пароля ──
    CREATE TABLE IF NOT EXISTS pw_resets (
      id         SERIAL PRIMARY KEY,
      user_id    INT NOT NULL,
      code       TEXT NOT NULL,
      expires_at TIMESTAMPTZ NOT NULL,
      used       BOOLEAN NOT NULL DEFAULT false,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_pwresets_user ON pw_resets(user_id);

    -- ── Кто смотрел анкету ──
    CREATE TABLE IF NOT EXISTS profile_views (
      viewer_id  INT NOT NULL,
      target_id  INT NOT NULL,
      times      INT NOT NULL DEFAULT 1,
      last_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (viewer_id, target_id)
    );

    -- ── Сессии (вход/выход, онлайн-статус) ──
    CREATE TABLE IF NOT EXISTS sessions (
      token      TEXT PRIMARY KEY,
      user_id    INT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      last_seen  TIMESTAMPTZ NOT NULL DEFAULT now(),
      ended_at   TIMESTAMPTZ,
      ua         TEXT,
      ip         TEXT
    );

    -- ── Личные сообщения (чаты) ──
    CREATE TABLE IF NOT EXISTS messages (
      id         SERIAL PRIMARY KEY,
      from_id    INT NOT NULL,
      to_id      INT NOT NULL,
      body       TEXT NOT NULL,
      photo      TEXT DEFAULT '',
      flagged    BOOLEAN NOT NULL DEFAULT false,
      bad        TEXT DEFAULT '',
      read_at    TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    ALTER TABLE messages ADD COLUMN IF NOT EXISTS photo TEXT DEFAULT '';
    ALTER TABLE messages ADD COLUMN IF NOT EXISTS is_bcast BOOLEAN NOT NULL DEFAULT false;

    -- ── Рассылки ──
    CREATE TABLE IF NOT EXISTS broadcasts (
      id         SERIAL PRIMARY KEY,
      user_id    INT NOT NULL,
      body       TEXT NOT NULL,
      audience   TEXT NOT NULL DEFAULT 'all',
      sent_count INT NOT NULL DEFAULT 0,
      flagged    BOOLEAN NOT NULL DEFAULT false,
      bad        TEXT DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );

    -- ── События / клики (аналитика) ──
    CREATE TABLE IF NOT EXISTS events (
      id         SERIAL PRIMARY KEY,
      user_id    INT,
      kind       TEXT NOT NULL,
      target     TEXT DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      ua         TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_msg_pair    ON messages (from_id, to_id);
    CREATE INDEX IF NOT EXISTS idx_msg_to      ON messages (to_id);
    CREATE INDEX IF NOT EXISTS idx_sess_user   ON sessions (user_id);
    CREATE INDEX IF NOT EXISTS idx_events_user ON events (user_id);
    -- ── Лог кликов по кнопке в канале (для разбивки по дням) ──
    CREATE TABLE IF NOT EXISTS tg_click_log (
      id         SERIAL PRIMARY KEY,
      ad_id      INT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );

    CREATE INDEX IF NOT EXISTS idx_events_kind ON events (kind);
    CREATE INDEX IF NOT EXISTS idx_pv_target   ON profile_views (target_id);
    CREATE INDEX IF NOT EXISTS idx_tgclick_at  ON tg_click_log (created_at);

    -- ── Жалобы ──
    CREATE TABLE IF NOT EXISTS reports (
      id          SERIAL PRIMARY KEY,
      reporter_id INT,
      kind        TEXT NOT NULL,                -- 'ad' | 'user'
      target_id   INT NOT NULL,
      reason      TEXT DEFAULT '',
      status      TEXT NOT NULL DEFAULT 'open', -- open | done
      created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_reports_status ON reports (status);

    -- ── Блокировки пользователей ──
    CREATE TABLE IF NOT EXISTS blocks (
      blocker_id INT NOT NULL,
      blocked_id INT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (blocker_id, blocked_id)
    );
    CREATE INDEX IF NOT EXISTS idx_blocks_blocker ON blocks (blocker_id);
    CREATE TABLE IF NOT EXISTS push_subs (
      id         SERIAL PRIMARY KEY,
      user_id    INT NOT NULL,
      endpoint   TEXT NOT NULL UNIQUE,
      p256dh     TEXT NOT NULL,
      auth       TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_push_user ON push_subs (user_id);
    CREATE TABLE IF NOT EXISTS vip_requests (
      id         SERIAL PRIMARY KEY,
      ad_id      INT NOT NULL,
      user_id    INT NOT NULL,
      txid       TEXT NOT NULL,
      status     TEXT NOT NULL DEFAULT 'open',
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_vip_status ON vip_requests (status);
    CREATE INDEX IF NOT EXISTS idx_tgclick_ad  ON tg_click_log (ad_id);
  `);
  await pool.query("INSERT INTO settings(k,v) VALUES ('support_tg',$1) ON CONFLICT (k) DO NOTHING", [process.env.SUPPORT_TG || '']);
  await pool.query("INSERT INTO settings(k,v) VALUES ('channel_tg',$1) ON CONFLICT (k) DO NOTHING", [process.env.CHANNEL_TG || '']);
  console.log('DB ready');
}

module.exports = { pool, init };
