import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createDailyLog, teeConsole } from '../server/logger.js';

const dirs = [];
after(() => dirs.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));
const tempDir = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'music-player-log-')); dirs.push(d); return d; };
const at = (day, h = 12, m = 0, s = 0) => new Date(2026, 10, day, h, m, s).getTime(); // 2026-11-day (서버 시간)

test('날짜별 파일에 시각·수준과 함께 한 줄씩 남긴다', () => {
  const dir = path.join(tempDir(), 'logs'); // 폴더가 없어도 만든다
  let now = at(29, 9, 5, 7);
  const log = createDailyLog(dir, { now: () => now });
  log.write('INFO', '서버 실행 중');
  log.write('ERROR', '무언가 실패\n두 번째 줄');
  now = at(30, 0, 0, 1);
  log.write('INFO', '다음 날');
  assert.deepEqual(fs.readdirSync(dir).sort(), ['server-2026-11-29.log', 'server-2026-11-30.log']);
  assert.equal(fs.readFileSync(path.join(dir, 'server-2026-11-29.log'), 'utf8'),
    '2026-11-29 09:05:07 INFO 서버 실행 중\n2026-11-29 09:05:07 ERROR 무언가 실패\n두 번째 줄\n');
  assert.equal(fs.readFileSync(path.join(dir, 'server-2026-11-30.log'), 'utf8'), '2026-11-30 00:00:01 INFO 다음 날\n');
});

test('최근 keep일치만 남기고, 다른 파일은 건드리지 않는다', () => {
  const dir = tempDir();
  fs.writeFileSync(path.join(dir, 'my-notes.txt'), '직접 둔 파일');
  let now = 0;
  const log = createDailyLog(dir, { keep: 3, now: () => now });
  for (let day = 1; day <= 6; day++) {
    now = at(day);
    log.write('INFO', `day ${day}`);
  }
  assert.deepEqual(fs.readdirSync(dir).sort(), ['my-notes.txt', 'server-2026-11-04.log', 'server-2026-11-05.log', 'server-2026-11-06.log']);
});

test('console 출력은 그대로 하면서 파일에도 쓰고, 파일 쓰기가 실패해도 멈추지 않는다', () => {
  const saved = { log: console.log, warn: console.warn, error: console.error };
  const shown = [];
  console.log = (...a) => shown.push(['log', ...a]);
  console.warn = (...a) => shown.push(['warn', ...a]);
  console.error = (...a) => shown.push(['error', ...a]);
  const written = [];
  try {
    teeConsole({ write: (level, text) => written.push([level, text]) });
    console.log('곡 %d개', 3);
    console.error('실패:', new Error('펑'));
    teeConsole({ write: () => { throw new Error('디스크 가득 참'); } });
    assert.doesNotThrow(() => console.warn('그래도 계속'));
  } finally {
    Object.assign(console, saved);
  }
  assert.deepEqual(shown.map((s) => s[0]), ['log', 'error', 'warn']);
  assert.deepEqual(written[0], ['INFO', '곡 3개']);
  assert.equal(written[1][0], 'ERROR');
  assert.match(written[1][1], /실패: Error: 펑/); // 오류는 스택까지 남김
});
