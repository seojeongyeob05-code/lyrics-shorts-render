import './helpers/quiet-logs.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp, loadConfig } from '../server/index.js';
import { openDb } from '../server/db.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'music-player-devices-'));
const { app, db } = createApp(loadConfig({ DATA_DIR: dir, AUTO_BACKUP_KEEP: '0' }));
const server = await new Promise((resolve) => { const s = app.listen(0, () => resolve(s)); });
const base = `http://127.0.0.1:${server.address().port}`;
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const PHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const PC = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const json = { 'Content-Type': 'application/json' };
const account = JSON.stringify({ username: 'me', password: 'password123' });

const signIn = async (path, ua) => {
  const r = await fetch(`${base}/api/auth/${path}`, { method: 'POST', headers: { ...json, 'User-Agent': ua }, body: account });
  assert.ok(r.ok, await r.clone().text());
  return r.headers.get('set-cookie').split(';')[0];
};
const pc = await signIn('setup', PC);
const phone = await signIn('login', PHONE);
const phone2 = await signIn('login', PHONE);
const call = (cookie, method, url) => fetch(base + url, { method, headers: { cookie } });

test('로그인된 기기 목록: 언제·어디서·어떤 브라우저인지와 지금 기기 표시, 최신순', async () => {
  const list = await (await call(pc, 'GET', '/api/auth/sessions')).json();
  assert.equal(list.length, 3);
  assert.deepEqual(list.map((s) => s.current), [false, false, true], '가장 먼저 로그인한 PC가 맨 아래');
  assert.equal(list[2].userAgent, PC);
  assert.equal(list[0].userAgent, PHONE);
  for (const s of list) {
    assert.equal(typeof s.id, 'number');
    assert.ok(Math.abs(s.createdAt - Date.now()) < 60_000);
    assert.match(s.ip, /127\.0\.0\.1/);
    assert.equal(s.token_hash, undefined, '토큰 정보는 내보내지 않는다');
  }
});

test('같은 순간에 로그인한 기기들도 순서가 늘 같다 (나중에 로그인한 기기가 위)', async () => {
  // 빠른 컴퓨터에서는 여러 번의 로그인이 같은 1000분의 1초에 끝나 시각이 같아질 수 있다. 그 상황을 일부러 만든다.
  const saved = db.prepare('SELECT rowid AS id, created_at, last_seen_at FROM sessions').all();
  const t = Date.now();
  db.prepare('UPDATE sessions SET created_at = ?, last_seen_at = ?').run(t, t);
  try {
    for (let i = 0; i < 5; i++) {
      const list = await (await call(pc, 'GET', '/api/auth/sessions')).json();
      assert.deepEqual(list.map((s) => s.id), [...list.map((s) => s.id)].sort((a, b) => b - a), '나중에 로그인한 기기부터');
      assert.equal(list.at(-1).current, true, '가장 먼저 로그인한 PC가 맨 아래');
    }
  } finally {
    const restore = db.prepare('UPDATE sessions SET created_at = ?, last_seen_at = ? WHERE rowid = ?');
    for (const r of saved) restore.run(r.created_at, r.last_seen_at, r.id);
  }
});

test('마지막 사용: 한 시간에 한 번만 적고, 오래된 기록은 쓰는 순간 지금 시각·IP로 바꾼다', async () => {
  const seen = () => db.prepare('SELECT rowid AS id, last_seen_at, last_ip FROM sessions ORDER BY rowid').all();
  const before = seen();
  for (const r of before) assert.ok(Math.abs(r.last_seen_at - Date.now()) < 60_000, '로그인 때 적어 둔다');
  await call(phone, 'GET', '/api/auth/status');
  assert.deepEqual(seen(), before, '한 시간 안이면 다시 쓰지 않는다');
  const phoneId = (await (await call(phone, 'GET', '/api/auth/sessions')).json()).find((s) => s.current).id;
  db.prepare('UPDATE sessions SET last_seen_at = ?, last_ip = ? WHERE rowid = ?').run(Date.now() - 3 * 60 * 60 * 1000, '203.0.113.9', phoneId);
  await call(phone, 'GET', '/api/auth/status');
  const row = seen().find((r) => r.id === phoneId);
  assert.ok(Math.abs(row.last_seen_at - Date.now()) < 60_000);
  assert.match(row.last_ip, /127\.0\.0\.1/);
  const list = await (await call(pc, 'GET', '/api/auth/sessions')).json();
  assert.equal(list[0].id, phoneId, '가장 최근에 쓴 기기가 맨 위');
  assert.ok(list.every((s) => typeof s.lastSeenAt === 'number' && s.lastIp));
});

test('다른 기기 하나 로그아웃: 그 기기만 끊기고, 지금 기기는 이 방법으로 못 끊는다', async () => {
  const list = await (await call(pc, 'GET', '/api/auth/sessions')).json();
  const target = list.find((s) => !s.current);
  assert.equal((await call(pc, 'DELETE', `/api/auth/sessions/${target.id}`)).status, 204);
  assert.equal((await call(pc, 'DELETE', `/api/auth/sessions/${target.id}`)).status, 404);
  const mine = list.find((s) => s.current);
  assert.equal((await call(pc, 'DELETE', `/api/auth/sessions/${mine.id}`)).status, 400);
  const users = await Promise.all([phone, phone2].map(async (c) => (await (await call(c, 'GET', '/api/auth/status')).json()).user));
  assert.equal(users.filter(Boolean).length, 1, '휴대폰 두 곳 중 하나만 남음');
  assert.equal((await (await call(pc, 'GET', '/api/auth/sessions')).json()).length, 2);
});

test('다른 기기 모두 로그아웃: 지금 기기만 남는다', async () => {
  const r = await (await call(pc, 'POST', '/api/auth/sessions/sign-out-others')).json();
  assert.equal(r.signedOutSessions, 1);
  for (const c of [phone, phone2]) assert.equal((await (await call(c, 'GET', '/api/auth/status')).json()).user, null);
  const list = await (await call(pc, 'GET', '/api/auth/sessions')).json();
  assert.deepEqual(list.map((s) => s.current), [true]);
});

test('로그인하지 않았거나 남의 기기면 다룰 수 없다', async () => {
  assert.equal((await fetch(`${base}/api/auth/sessions`)).status, 401);
  assert.equal((await fetch(`${base}/api/auth/sessions/sign-out-others`, { method: 'POST' })).status, 401);
  assert.equal((await call(pc, 'DELETE', '/api/auth/sessions/999999')).status, 404);
});

test('예전 DB(기기 정보 칸 없음)를 열면 칸을 더하고, 예전 세션은 빈칸으로 보인다', () => {
  const file = path.join(dir, 'old.db');
  const { DatabaseSync } = process.getBuiltinModule('node:sqlite');
  const old = new DatabaseSync(file);
  old.exec(`CREATE TABLE sessions (token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL, expires_at INTEGER NOT NULL);
            INSERT INTO sessions VALUES ('h', 1, 9999999999999);`);
  old.close();
  const db = openDb(file);
  const row = db.prepare('SELECT created_at, ip, user_agent FROM sessions').get();
  assert.deepEqual({ ...row }, { created_at: null, ip: null, user_agent: null });
  db.close();
});
