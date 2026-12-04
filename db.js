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

    ALTER TABLE ads ADD COLUMN IF NOT EXISTS photos JSONB NOT NULL DEFAULT '[]';
    ALTER TABLE ads ADD COLUMN IF NOT EXISTS budget TEXT NOT NULL DEFAULT '';

    CREATE TABLE IF NOT EXISTS settings (
      k TEXT PRIMARY KEY,
      v TEXT NOT NULL DEFAULT ''
    );
  `);
  await pool.query("INSERT INTO settings(k,v) VALUES ('support_tg',$1) ON CONFLICT (k) DO NOTHING", [process.env.SUPPORT_TG || '']);
  await pool.query("INSERT INTO settings(k,v) VALUES ('channel_tg',$1) ON CONFLICT (k) DO NOTHING", [process.env.CHANNEL_TG || '']);
  console.log('DB ready');
}

module.exports = { pool, init };
