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
