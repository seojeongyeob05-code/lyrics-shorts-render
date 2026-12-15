import { test } from 'node:test';
import assert from 'node:assert/strict';
import { describeDevice } from '../public/devices.js';

test('describeDevice: 흔한 브라우저·기기를 알아본다', () => {
  const cases = [
    ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36', 'Chrome · Windows'],
    ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0', 'Edge · Windows'],
    ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1', 'Safari · iPhone'],
    ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0 Mobile/15E148 Safari/604.1', 'Chrome · iPhone'],
    ['Mozilla/5.0 (Linux; Android 14; SM-S921N) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36', '삼성 인터넷 · Android'],
    ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Whale/4.29.282.14 Safari/537.36', '웨일 · Windows'],
    ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:133.0) Gecko/20100101 Firefox/133.0', 'Firefox · Mac'],
    ['Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/131.0.0.0 Safari/537.36', 'Chrome · Linux'],
  ];
  for (const [ua, expected] of cases) assert.equal(describeDevice(ua), expected, ua);
});

test('describeDevice: 비었거나 모르는 값', () => {
  assert.equal(describeDevice(null), '알 수 없는 기기');
  assert.equal(describeDevice(''), '알 수 없는 기기');
  assert.equal(describeDevice('curl/8.5.0'), '알 수 없는 기기');
});

test('deviceDetail: 지금 기기·최근 1시간 안·오래전 사용·예전 기록을 알맞게 적는다', async () => {
  const { deviceDetail } = await import('../public/devices.js');
  const now = Date.UTC(2026, 11, 15, 12);
  const ago = (t) => `${Math.round((now - t) / 3_600_000)}시간 전`;
  const H = 3_600_000;
  assert.equal(deviceDetail({ current: true, lastSeenAt: now, lastIp: '1.1.1.1', ip: '9.9.9.9', createdAt: now - 5 * H }, ago, now),
    '지금 사용 중 · IP 1.1.1.1 · 5시간 전 로그인');
  assert.equal(deviceDetail({ current: false, lastSeenAt: now - 20 * 60_000, lastIp: '2.2.2.2', createdAt: now - 5 * H }, ago, now),
    '마지막 사용 최근 1시간 안 · IP 2.2.2.2 · 5시간 전 로그인');
  assert.equal(deviceDetail({ current: false, lastSeenAt: now - 3 * H, lastIp: null, ip: '3.3.3.3', createdAt: now - 5 * H }, ago, now),
    '마지막 사용 3시간 전 · IP 3.3.3.3 · 5시간 전 로그인', '마지막 IP가 없으면 로그인 IP');
  assert.equal(deviceDetail({ current: false }, ago, now), '예전 로그인 (기록 없음)');
});
