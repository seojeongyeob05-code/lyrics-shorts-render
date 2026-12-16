import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startSleep, fadeFactor, sleepLabel, FADE_MS } from '../public/sleep-timer.js';

const now = 1_000_000;

test('startSleep: 분·곡 끝·끄기, 이상한 값은 끔', () => {
  assert.deepEqual(startSleep(30, now), { until: now + 30 * 60_000 });
  assert.deepEqual(startSleep('15', now), { until: now + 15 * 60_000 }, '창에서 오는 값은 글자');
  assert.deepEqual(startSleep('track', now), { endOfTrack: true });
  assert.equal(startSleep('off', now), null);
  assert.equal(startSleep(7, now), null);
  assert.equal(startSleep(undefined, now), null);
});

test('fadeFactor: 마지막 10초만 천천히 줄이고 그 전에는 그대로', () => {
  assert.equal(fadeFactor(60_000), 1);
  assert.equal(fadeFactor(FADE_MS), 1);
  assert.equal(fadeFactor(FADE_MS / 2), 0.5);
  assert.equal(fadeFactor(0), 0);
  assert.equal(fadeFactor(-500), 0, '늦게 돌아도 음수가 되지 않음');
});

test('sleepLabel: 남은 시간을 올림해서 보여 준다', () => {
  assert.equal(sleepLabel(null, now), '');
  assert.equal(sleepLabel({ endOfTrack: true }, now), '이 곡이 끝나면 멈춤');
  assert.equal(sleepLabel({ until: now + 30 * 60_000 }, now), '30분 뒤 멈춤');
  assert.equal(sleepLabel({ until: now + 29 * 60_000 + 1 }, now), '30분 뒤 멈춤');
  assert.equal(sleepLabel({ until: now + 61_000 }, now), '2분 뒤 멈춤');
  assert.equal(sleepLabel({ until: now + 59_000 }, now), '59초 뒤 멈춤');
  assert.equal(sleepLabel({ until: now - 5 }, now), '0초 뒤 멈춤');
});
