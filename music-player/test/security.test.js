import './helpers/quiet-logs.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp, loadConfig } from '../server/index.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'music-player-security-'));
const { app } = createApp(loadConfig({ DATA_DIR: dir, AUTO_BACKUP_KEEP: '0' }));
const server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
const base = `http://127.0.0.1:${server.address().port}`;
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const post = (url, body, headers = {}) => fetch(base + url, {
  method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body),
});
await post('/api/auth/setup', { username: 'me', password: 'password123' });

test('페이지와 API 모두 보안 헤더를 붙인다', async () => {
  for (const url of ['/', '/app.js', '/api/auth/status']) {
    const res = await fetch(base + url);
    const csp = res.headers.get('content-security-policy');
    assert.match(csp, /default-src 'self'/, url);
    assert.match(csp, /script-src 'self'/, url);
    assert.match(csp, /frame-ancestors 'none'/, url);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff', url);
    assert.equal(res.headers.get('x-frame-options'), 'DENY', url);
    assert.equal(res.headers.get('referrer-policy'), 'same-origin', url);
  }
});

test('같은 PC의 터널이 HTTPS라고 알려 주면 로그인 쿠키에 Secure가 붙는다', async () => {
  const viaTunnel = await post('/api/auth/login', { username: 'me', password: 'password123' }, { 'X-Forwarded-Proto': 'https' });
  assert.match(viaTunnel.headers.get('set-cookie'), /; Secure/);
  const direct = await post('/api/auth/login', { username: 'me', password: 'password123' });
  assert.doesNotMatch(direct.headers.get('set-cookie'), /Secure/); // 집 와이파이(http)에서는 그대로 동작해야 함
});

test('터널 뒤에서도 접속한 사람마다 따로 로그인 실패를 센다', async () => {
  const attacker = { 'X-Forwarded-For': '203.0.113.7' };
  let last;
  for (let i = 0; i < 11; i++) last = await post('/api/auth/login', { username: 'me', password: `wrong-${i}` }, attacker);
  assert.equal(last.status, 429); // 공격하는 쪽은 막히고
  const owner = await post('/api/auth/login', { username: 'me', password: 'password123' }, { 'X-Forwarded-For': '198.51.100.20' });
  assert.equal(owner.status, 200); // 주인은 계속 로그인할 수 있다
});

// console.log/warn으로 남는 기록을 잠깐 모은다
async function captureLogs(fn) {
  const saved = { log: console.log, warn: console.warn };
  const lines = [];
  console.log = (...a) => lines.push(['INFO', a.join(' ')]);
  console.warn = (...a) => lines.push(['WARN', a.join(' ')]);
  try { await fn(); } finally { Object.assign(console, saved); }
  return lines;
}

test('로그인 성공·실패와 차단을 기록하고, 차단 기록은 한 번만 남긴다', async () => {
  const ip = { 'X-Forwarded-For': '192.0.2.44' };
  const lines = await captureLogs(async () => {
    await post('/api/auth/login', { username: 'me', password: 'password123' }, ip);
    for (let i = 0; i < 12; i++) await post('/api/auth/login', { username: 'admin', password: `x${i}` }, ip);
  });
  assert.deepEqual(lines[0], ['INFO', '로그인: me (IP 192.0.2.44)']);
  assert.equal(lines.filter(([, t]) => t === "로그인 실패: 아이디 'admin' (IP 192.0.2.44)").length, 10); // 막힌 뒤 2번은 기록 없이 거절
  assert.equal(lines.filter(([, t]) => t.includes('15분 동안 막습니다')).length, 1);
  assert.ok(!lines.some(([, t]) => /x\d/.test(t))); // 비밀번호는 남기지 않음
});

test('기록에 가짜 줄을 끼워 넣지 못하고, 아주 긴 아이디는 자른다', async () => {
  const lines = await captureLogs(async () => {
    await post('/api/auth/login', { username: 'a\n2026-12-08 05:00:00 INFO 로그인: me', password: 'x' }, { 'X-Forwarded-For': '192.0.2.45' });
    await post('/api/auth/login', { username: 'b'.repeat(500), password: 'x' }, { 'X-Forwarded-For': '192.0.2.45' });
  });
  assert.equal(lines.length, 2);
  assert.ok(lines.every(([, t]) => !/[\n\r]/.test(t)));
  assert.match(lines[0][1], /'a\?2026-12-08 05:00:00 INFO 로그인: me'/);
  assert.ok(lines[1][1].length < 120 && lines[1][1].includes('…'));
});

test('로그인 제한 표는 여러 IP에서 공격받아도 만료된 기록을 치워 끝없이 커지지 않는다', async () => {
  const { createLoginLimiter } = await import('../server/auth.js');
  const limiter = createLoginLimiter({ windowMs: -1 }); // 기록이 바로 만료되도록
  for (let i = 0; i < 1500; i++) limiter.fail(`10.0.${i >> 8}.${i & 255}`);
  assert.ok(limiter.size() <= 1001, `size ${limiter.size()}`);
});
