import { test } from 'node:test';
import assert from 'node:assert/strict';
import { playErrorInfo } from '../public/play-error.js';

test('playErrorInfo: 재생 실패 이유에 맞는 안내', () => {
  assert.equal(playErrorInfo(401).action, 'login', '로그인이 끝났으면 로그인 화면으로');
  assert.match(playErrorInfo(404).message, /음원 파일이 서버에 없습니다/);
  assert.match(playErrorInfo(0).message, /연결할 수 없어/);
  assert.match(playErrorInfo(500).message, /서버 오류/);
  assert.match(playErrorInfo(503).message, /서버 오류/);
  assert.match(playErrorInfo(206).message, /지원하지 않는 형식/, '파일은 잘 오는데 못 튼다면 형식 문제');
  assert.match(playErrorInfo(200).message, /지원하지 않는 형식/);
  for (const s of [0, 200, 404, 500]) assert.equal(playErrorInfo(s).action, null);
});
