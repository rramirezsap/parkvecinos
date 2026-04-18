require('dotenv').config();
const sqlite3 = require('sqlite3').verbose();
const path    = require('path');
const bcrypt  = require('bcrypt');

const DB_PATH = process.env.DB_PATH || path.join(__dirname, 'parkvecinos.db');

// Crear directorio si no existe
const fs = require('fs');
const dbDir = path.dirname(DB_PATH);
if (!fs.existsSync(dbDir)) fs.mkdirSync(dbDir, { recursive: true });

const db = new sqlite3.Database(DB_PATH);

// Helper: run query that returns rows
const all  = (sql, params = []) => new Promise((res, rej) => db.all(sql, params, (e, r) => e ? rej(e) : res(r)));
const get  = (sql, params = []) => new Promise((res, rej) => db.get(sql, params, (e, r) => e ? rej(e) : res(r)));
const run  = (sql, params = []) => new Promise((res, rej) => db.run(sql, params, function(e) { e ? rej(e) : res(this); }));
const exec = (sql)              => new Promise((res, rej) => db.exec(sql, e => e ? rej(e) : res()));

async function init() {
  await exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  await exec(`
    CREATE TABLE IF NOT EXISTS users (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      name          TEXT NOT NULL,
      email         TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      dept          TEXT NOT NULL,
      role          TEXT NOT NULL DEFAULT 'vecino',
      approved      INTEGER NOT NULL DEFAULT 0,
      created_at    TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS spots (
      id           TEXT PRIMARY KEY,
      tower        TEXT NOT NULL,
      floor        INTEGER NOT NULL,
      status       TEXT NOT NULL DEFAULT 'no_entregado',
      owner_id     INTEGER REFERENCES users(id),
      available    INTEGER NOT NULL DEFAULT 0,
      price_per_hr REAL,
      notes        TEXT
    );

    CREATE TABLE IF NOT EXISTS claim_requests (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id    INTEGER NOT NULL REFERENCES users(id),
      spot_id    TEXT NOT NULL REFERENCES spots(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS reservations (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      spot_id      TEXT NOT NULL REFERENCES spots(id),
      requester_id INTEGER NOT NULL REFERENCES users(id),
      owner_id     INTEGER NOT NULL REFERENCES users(id),
      date         TEXT NOT NULL,
      start_time   TEXT NOT NULL,
      end_time     TEXT NOT NULL,
      message      TEXT,
      status       TEXT NOT NULL DEFAULT 'pending',
      created_at   TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS push_subscriptions (
      id       INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id  INTEGER NOT NULL REFERENCES users(id),
      endpoint TEXT NOT NULL UNIQUE,
      auth     TEXT NOT NULL,
      p256dh   TEXT NOT NULL
    );
  `);

  // Migraciones
  try { await exec(`ALTER TABLE users ADD COLUMN phone TEXT`); } catch {}

  // Seed spots
  const { n } = await get('SELECT COUNT(*) as n FROM spots');
  if (n === 0) {
    for (const tower of ['N', 'S']) {
      for (let floor = 1; floor <= 8; floor++) {
        for (let unit = 1; unit <= 15; unit++) {
          const id = `${floor}${String(unit).padStart(2, '0')}${tower}`;
          await run('INSERT INTO spots (id, tower, floor) VALUES (?, ?, ?)', [id, tower, floor]);
        }
      }
      for (let unit = 1; unit <= 5; unit++) {
        const id = `9${String(unit).padStart(2, '0')}${tower}`;
        await run('INSERT INTO spots (id, tower, floor) VALUES (?, ?, ?)', [id, tower, 9]);
      }
    }
    console.log('250 cajones inicializados');
  }

  // Seed / actualizar superadmin
  const email = process.env.ADMIN_EMAIL || 'admin@parkvecinos.com';
  const pass  = process.env.ADMIN_PASSWORD || 'admin1234';
  const hash  = await bcrypt.hash(pass, 10);
  const admin = await get(`SELECT id FROM users WHERE role = 'superadmin'`);
  if (!admin) {
    await run(
      `INSERT INTO users (name, email, password_hash, dept, role, approved) VALUES ('Admin', ?, ?, 'ADMIN', 'superadmin', 1)`,
      [email, hash]
    );
  } else {
    await run(`UPDATE users SET password_hash = ?, email = ? WHERE role = 'superadmin'`, [hash, email]);
  }
  console.log(`Superadmin listo: dept=ADMIN`);
}

module.exports = { db, all, get, run, init };
