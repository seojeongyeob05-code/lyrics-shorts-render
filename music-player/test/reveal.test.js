import { test } from 'node:test';
import assert from 'node:assert/strict';
import { revealOffset } from '../public/reveal.js';

const box = { view: 300, itemSize: 80 };

test('revealOffset: 이미 다 보이면 움직이지 않는다', () => {
  assert.equal(revealOffset({ ...box, scroll: 0, itemStart: 100 }), 0);
  assert.equal(revealOffset({ ...box, scroll: 50, itemStart: 50 }), 50, '딱 맞게 보이는 것도 그대로');
});

test('revealOffset: 오른쪽(아래)으로 가려졌으면 여유를 두고 끝이 보이게', () => {
  assert.equal(revealOffset({ ...box, scroll: 0, itemStart: 500 }), 500 + 80 + 24 - 300);
  assert.equal(revealOffset({ ...box, scroll: 0, itemStart: 250 }), 250 + 80 + 24 - 300, '반쯤 가려진 것도');
});

test('revealOffset: 왼쪽(위)으로 가려졌으면 여유를 두고 앞이 보이게, 0보다 작아지지 않음', () => {
  assert.equal(revealOffset({ ...box, scroll: 400, itemStart: 200 }), 176);
  assert.equal(revealOffset({ ...box, scroll: 100, itemStart: 10 }), 0);
});

test('revealOffset: 항목이 상자보다 크면 앞쪽을 맞춘다', () => {
  assert.equal(revealOffset({ view: 100, itemSize: 90, scroll: 0, itemStart: 300 }), 276);
});

test('scrollEdges: 앞·뒤에 더 있는지', async () => {
  const { scrollEdges } = await import('../public/reveal.js');
  assert.deepEqual(scrollEdges({ scroll: 0, view: 390, content: 1200 }), { start: false, end: true }, '처음');
  assert.deepEqual(scrollEdges({ scroll: 400, view: 390, content: 1200 }), { start: true, end: true }, '가운데');
  assert.deepEqual(scrollEdges({ scroll: 810, view: 390, content: 1200 }), { start: true, end: false }, '끝');
  assert.deepEqual(scrollEdges({ scroll: 809.5, view: 390, content: 1200 }), { start: true, end: false }, '소수점 오차는 끝으로 봄');
  assert.deepEqual(scrollEdges({ scroll: 0, view: 390, content: 390 }), { start: false, end: false }, '다 들어감');
});
