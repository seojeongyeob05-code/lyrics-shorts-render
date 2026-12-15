import { DatabaseSync } from 'node:sqlite';

const SCHEMA = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY,
  username      TEXT    NOT NULL UNIQUE,
  password_hash TEXT    NOT NULL,
  created_at    INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT    PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS tracks (
  id         INTEGER PRIMARY KEY,
  title      TEXT    NOT NULL,
  artist     TEXT,
  album      TEXT,
  track_no   INTEGER,
  disc_no    INTEGER,
  duration   REAL,
  filename   TEXT    NOT NULL,
  mime       TEXT    NOT NULL,
  size       INTEGER NOT NULL,
  cover      TEXT,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS playlists (
  id         INTEGER PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name       TEXT    NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS playlist_tracks (
  id          INTEGER PRIMARY KEY,
  playlist_id INTEGER NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,
  track_id    INTEGER NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
  position    INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_playlist_tracks ON playlist_tracks(playlist_id, position);
`;

// 이미 만들어진 DB에 나중에 추가된 컬럼을 붙인다. 컬럼 추가만 하므로 기존 데이터는 그대로다.
function migrate(db) {
  const trackColumns = db.prepare('PRAGMA table_info(tracks)').all().map((c) => c.name);
  if (!trackColumns.includes('hash')) db.exec('ALTER TABLE tracks ADD COLUMN hash TEXT');
  if (!trackColumns.includes('lyrics')) db.exec('ALTER TABLE tracks ADD COLUMN lyrics TEXT');
  if (!trackColumns.includes('play_count')) db.exec('ALTER TABLE tracks ADD COLUMN play_count INTEGER NOT NULL DEFAULT 0');
  if (!trackColumns.includes('last_played_at')) db.exec('ALTER TABLE tracks ADD COLUMN last_played_at INTEGER');
  db.exec('CREATE INDEX IF NOT EXISTS idx_tracks_hash ON tracks(hash)');
  // 로그인된 기기 목록용: 언제·어디서·어떤 브라우저로 로그인했는지 (예전 세션은 비어 있음)
  const sessionColumns = db.prepare('PRAGMA table_info(sessions)').all().map((c) => c.name);
  if (!sessionColumns.includes('created_at')) db.exec('ALTER TABLE sessions ADD COLUMN created_at INTEGER');
  if (!sessionColumns.includes('ip')) db.exec('ALTER TABLE sessions ADD COLUMN ip TEXT');
  if (!sessionColumns.includes('user_agent')) db.exec('ALTER TABLE sessions ADD COLUMN user_agent TEXT');
  if (!sessionColumns.includes('last_seen_at')) db.exec('ALTER TABLE sessions ADD COLUMN last_seen_at INTEGER');
  if (!sessionColumns.includes('last_ip')) db.exec('ALTER TABLE sessions ADD COLUMN last_ip TEXT');
}

export function openDb(file) {
  const db = new DatabaseSync(file);
  db.exec(SCHEMA);
  migrate(db);
  return db;
}

export function transaction(db, fn) {
  db.exec('BEGIN');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}
