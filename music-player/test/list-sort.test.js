import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sortRows, nextSort, parseSort } from '../public/list-sort.js';

const rows = [
  { id: 1, title: '봄날', album: 'You Never Walk Alone', duration: 274 },
  { id: 2, title: 'Dynamite', album: '', duration: 199 },
  { id: 3, title: '가을 아침', album: '꽃갈피 둘', duration: 213 },
  { id: 4, title: 'track 10', album: 'B', duration: null },
  { id: 5, title: 'Track 2', album: 'a', duration: 199 },
];
const ids = (list) => list.map((t) => t.id);

test('sortRows: 제목은 한글 → 영문(아티스트 화면과 같은 순서), 숫자는 크기대로, 대소문자 구분 없이', () => {
  assert.deepEqual(ids(sortRows(rows, { key: 'title', dir: 1 })), [3, 1, 2, 5, 4]); // 가을 아침, 봄날, Dynamite, Track 2, track 10
  assert.deepEqual(ids(sortRows(rows, { key: 'title', dir: -1 })), [4, 5, 2, 1, 3]);
});

test('sortRows: 앨범·길이가 없는 곡은 어느 방향이든 맨 뒤, 같은 값은 원래 순서', () => {
  assert.deepEqual(ids(sortRows(rows, { key: 'album', dir: 1 })), [3, 5, 4, 1, 2]); // 꽃갈피 둘, a, B, You…, (없음)
  assert.deepEqual(ids(sortRows(rows, { key: 'album', dir: -1 })), [1, 4, 5, 3, 2]);
  assert.deepEqual(ids(sortRows(rows, { key: 'duration', dir: 1 })), [2, 5, 3, 1, 4]);
  assert.deepEqual(ids(sortRows(rows, { key: 'duration', dir: -1 })), [1, 3, 2, 5, 4]);
});

test('sortRows: 기본 순서는 그대로 두고 원래 배열도 바꾸지 않는다', () => {
  const before = ids(rows);
  assert.deepEqual(ids(sortRows(rows, null)), before);
  sortRows(rows, { key: 'title', dir: 1 });
  assert.deepEqual(ids(rows), before);
  assert.deepEqual(ids(sortRows(rows, { key: 'nope', dir: 1 })), before);
});

test('nextSort: 오름차순 → 내림차순 → 기본, 다른 머리글은 오름차순부터', () => {
  let s = nextSort(null, 'title');
  assert.deepEqual(s, { key: 'title', dir: 1 });
  s = nextSort(s, 'title');
  assert.deepEqual(s, { key: 'title', dir: -1 });
  assert.equal(nextSort(s, 'title'), null);
  assert.deepEqual(nextSort(s, 'duration'), { key: 'duration', dir: 1 });
  assert.equal(nextSort(s, 'bogus'), null);
});

test('parseSort: 저장된 값 검사', () => {
  assert.deepEqual(parseSort({ key: 'album', dir: -1 }), { key: 'album', dir: -1 });
  for (const bad of [null, 'title', { key: 'x', dir: 1 }, { key: 'title', dir: 0 }, { key: 'title' }]) assert.equal(parseSort(bad), null);
});
