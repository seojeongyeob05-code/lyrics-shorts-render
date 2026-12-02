import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchesQuery, toChosung } from '../public/search.js';

const track = { title: '봄날의 노래', artist: 'City Lights', album: 'Neon' };

test('제목·아티스트·앨범에서 대소문자와 공백을 무시하고 찾는다', () => {
  assert.ok(matchesQuery(track, '봄날'));
  assert.ok(matchesQuery(track, '봄날의노래'));
  assert.ok(matchesQuery(track, 'city lights'));
  assert.ok(matchesQuery(track, 'NEON'));
  assert.ok(matchesQuery(track, '  '));
  assert.ok(!matchesQuery(track, '가을'));
});

test('초성만 입력하면 초성으로 찾는다', () => {
  assert.equal(toChosung('봄날의 노래'), 'ㅂㄴㅇ ㄴㄹ');
  assert.ok(matchesQuery(track, 'ㅂㄴ'));
  assert.ok(matchesQuery(track, 'ㄴㄹ'));
  assert.ok(!matchesQuery(track, 'ㄱㅇ'));
});

test('서로 다른 필드에 걸친 문자열은 일치로 보지 않는다', () => {
  assert.ok(!matchesQuery(track, 'lightsneon'));
});

test('자모가 분리된(NFD) 제목도 찾는다', () => {
  assert.ok(matchesQuery({ title: '봄날의 노래'.normalize('NFD') }, '봄날'));
});

test('아티스트나 앨범이 없어도 동작한다', () => {
  assert.ok(matchesQuery({ title: 'Night Drive', artist: null, album: undefined }, 'night'));
});

test('초성과 일반 글자를 섞어 찾는다', () => {
  const t = { title: '봄날 2', artist: '아이유', album: 'Palette' };
  assert.ok(matchesQuery(t, 'ㅂㄴ 2'));
  assert.ok(matchesQuery(t, '봄ㄴ'));
  assert.ok(matchesQuery(t, 'ㅇ이ㅇ'));
  assert.ok(!matchesQuery(t, 'ㅂㄴ 3'));
  assert.ok(!matchesQuery(t, 'ㄱㄴ'));
});

test('입력 중인 마지막 글자(받침 전)도 받침 있는 글자와 맞춘다', () => {
  const t = { title: '봄날의 노래', artist: null, album: null };
  assert.ok(matchesQuery(t, '봄나')); // "봄날"을 치는 도중
  assert.ok(matchesQuery(t, '노래'));
  assert.ok(!matchesQuery(t, '보날')); // 마지막 글자가 아니면 정확히 맞아야 함
  assert.ok(!matchesQuery(t, '봄너')); // 모음이 다르면 아님
  assert.ok(!matchesQuery({ title: '봄날' }, '봄낟')); // 받침까지 친 글자는 정확히 맞아야 함
});

test('섞어 찾을 때도 서로 다른 필드에 걸친 일치는 막는다', () => {
  assert.ok(!matchesQuery({ title: '봄날', artist: '아이유' }, 'ㄴㅇ'));
});

test('검색어와 맞은 부분을 원래 글자 그대로 나눈다 (강조 표시용)', async () => {
  const { splitHighlight } = await import('../public/search.js');
  assert.deepEqual(splitHighlight('노래 제목 42', 'ㅈㅁ 42'), ['노래 ', '제목 42', '']);
  assert.deepEqual(splitHighlight('Night Drive', 'tdr'), ['Nigh', 't Dr', 'ive']); // 띄어쓰기 무시, 대소문자 그대로
  assert.deepEqual(splitHighlight('봄날의 노래', '봄나'), ['', '봄날', '의 노래']);
  assert.deepEqual(splitHighlight('City Lights', 'city'), ['', 'City', ' Lights']);
  assert.equal(splitHighlight('봄날', '가을'), null);
  assert.equal(splitHighlight('봄날', ''), null);
  assert.equal(splitHighlight(null, '봄'), null);
  assert.deepEqual(splitHighlight('봄날'.normalize('NFD'), '봄'), ['', '봄', '날']);
});
