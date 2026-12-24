import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findShortcut, SHORTCUTS } from '../public/shortcuts.js';

const key = (key, code, mods = {}) => ({ key, code, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, ...mods });

test('기본 단축키를 찾는다', () => {
  assert.equal(findShortcut(key(' ', 'Space')), 'togglePlay');
  assert.equal(findShortcut(key('ArrowLeft', 'ArrowLeft')), 'seekBack');
  assert.equal(findShortcut(key('ArrowRight', 'ArrowRight')), 'seekForward');
  assert.equal(findShortcut(key('ArrowLeft', 'ArrowLeft', { shiftKey: true })), 'prev');
  assert.equal(findShortcut(key('ArrowRight', 'ArrowRight', { shiftKey: true })), 'next');
  assert.equal(findShortcut(key('/', 'Slash')), 'search');
  assert.equal(findShortcut(key('?', 'Slash', { shiftKey: true })), 'help');
});

test('한글 입력 상태에서도 글자 단축키가 된다', () => {
  assert.equal(findShortcut(key('m', 'KeyM')), 'mute');
  assert.equal(findShortcut(key('ㅡ', 'KeyM')), 'mute');
  assert.equal(findShortcut(key('ㄴ', 'KeyS')), 'shuffle');
  assert.equal(findShortcut(key('ㄱ', 'KeyR')), 'repeat');
  assert.equal(findShortcut(key('ㅣ', 'KeyL')), 'lyrics');
  assert.equal(findShortcut(key('ㅂ', 'KeyQ')), 'queue');
});

test('Ctrl·⌘·Alt와 함께 누르면 브라우저 단축키를 가로채지 않는다', () => {
  assert.equal(findShortcut(key('r', 'KeyR', { ctrlKey: true })), null); // 새로고침
  assert.equal(findShortcut(key('l', 'KeyL', { metaKey: true })), null); // 주소창
  assert.equal(findShortcut(key('ArrowLeft', 'ArrowLeft', { altKey: true })), null); // 뒤로 가기
  assert.equal(findShortcut(key('M', 'KeyM', { shiftKey: true })), null);
  assert.equal(findShortcut(key('x', 'KeyX')), null);
});

test('안내에 쓸 이름과 키가 모두 있고, 동작 이름이 겹치지 않는다', () => {
  for (const s of SHORTCUTS) assert.ok(s.label && s.keys.length, s.action);
  assert.equal(new Set(SHORTCUTS.map((s) => s.action)).size, SHORTCUTS.length);
});

test('Shift+↑/↓는 볼륨, 그냥 ↑/↓는 목록 스크롤을 위해 비워 둔다', () => {
  assert.equal(findShortcut(key('ArrowUp', 'ArrowUp', { shiftKey: true })), 'volumeUp');
  assert.equal(findShortcut(key('ArrowDown', 'ArrowDown', { shiftKey: true })), 'volumeDown');
  assert.equal(findShortcut(key('ArrowUp', 'ArrowUp')), null);
  assert.equal(findShortcut(key('ArrowDown', 'ArrowDown')), null);
});

test('볼륨 한 칸 조절: 0~100% 안에서, 5% 단위로 맞춘다', async () => {
  const { stepVolume } = await import('../public/shortcuts.js');
  assert.equal(stepVolume(0.5, 1), 0.55);
  assert.equal(stepVolume(0.5, -1), 0.45);
  assert.equal(stepVolume(0.98, 1), 1);
  assert.equal(stepVolume(0.02, -1), 0);
  assert.equal(stepVolume(0.63, 1), 0.7); // 어중간한 값은 다음 칸으로 맞춤 (0.63+0.05=0.68 → 0.70)
  let v = 0;
  for (let i = 0; i < 20; i++) v = stepVolume(v, 1);
  assert.equal(v, 1); // 0.05씩 20번 = 정확히 100%
});

test('escapeAction: Esc 한 번에 가장 위에 있는 것 하나만 닫는다', async () => {
  const { escapeAction } = await import('../public/shortcuts.js');
  const none = { menuOpen: false, inDialog: false, inSearch: false, hasSelection: false, panelOpen: false };
  const all = { menuOpen: true, inDialog: false, inSearch: true, hasSelection: true, panelOpen: true };
  assert.equal(escapeAction(none), null);
  assert.equal(escapeAction(all), 'menu');
  assert.equal(escapeAction({ ...all, menuOpen: false }), 'search');
  assert.equal(escapeAction({ ...all, menuOpen: false, inSearch: false }), 'selection');
  assert.equal(escapeAction({ ...none, panelOpen: true }), 'panel');
  assert.equal(escapeAction({ ...none, inDialog: true, hasSelection: true, panelOpen: true }), null, '대화상자는 브라우저가 닫는다');
});

test('rowKeyTarget: 곡 목록 키보드 이동은 끝에서 멈추고, 다른 키는 무시한다', async () => {
  const { rowKeyTarget } = await import('../public/shortcuts.js');
  assert.equal(rowKeyTarget('ArrowDown', 0, 5), 1);
  assert.equal(rowKeyTarget('ArrowDown', 4, 5), 4, '마지막 줄에서 더 내려가지 않음');
  assert.equal(rowKeyTarget('ArrowUp', 0, 5), 0);
  assert.equal(rowKeyTarget('Home', 3, 5), 0);
  assert.equal(rowKeyTarget('End', 0, 5), 4);
  assert.equal(rowKeyTarget('PageDown', 2, 30), 12);
  assert.equal(rowKeyTarget('PageDown', 25, 30), 29);
  assert.equal(rowKeyTarget('PageUp', 5, 30), 0);
  assert.equal(rowKeyTarget('Enter', 2, 5), null);
  assert.equal(rowKeyTarget('ArrowDown', 0, 0), null, '빈 목록');
});

test('focusAfterRemove: 대기열에서 곡을 빼면 같은 자리, 마지막이었으면 그 위 줄에 초점', async () => {
  const { focusAfterRemove } = await import('../public/shortcuts.js');
  assert.equal(focusAfterRemove(1, 4), 1, '가운데를 빼면 다음 곡이 그 자리로 올라옴');
  assert.equal(focusAfterRemove(3, 3), 2, '마지막 줄을 빼면 그 위 줄');
  assert.equal(focusAfterRemove(0, 1), 0);
  assert.equal(focusAfterRemove(0, 0), null, '남은 곡이 없음');
});

test('gridKeyTarget: 카드 격자 이동 (한 줄 4장, 카드 10장)', async () => {
  const { gridKeyTarget } = await import('../public/shortcuts.js');
  // 0 1 2 3 / 4 5 6 7 / 8 9
  assert.equal(gridKeyTarget('ArrowRight', 3, 10, 4), 4, '줄 끝에서 → 는 다음 줄 첫 카드');
  assert.equal(gridKeyTarget('ArrowLeft', 0, 10, 4), 0);
  assert.equal(gridKeyTarget('ArrowDown', 1, 10, 4), 5);
  assert.equal(gridKeyTarget('ArrowDown', 6, 10, 4), 9, '아래 줄이 짧으면 마지막 카드로');
  assert.equal(gridKeyTarget('ArrowDown', 9, 10, 4), 9, '마지막 줄에서는 그대로');
  assert.equal(gridKeyTarget('ArrowUp', 9, 10, 4), 5);
  assert.equal(gridKeyTarget('ArrowUp', 2, 10, 4), 2, '첫 줄에서는 그대로');
  assert.equal(gridKeyTarget('End', 0, 10, 4), 9);
  assert.equal(gridKeyTarget('Home', 7, 10, 4), 0);
  assert.equal(gridKeyTarget('Enter', 0, 10, 4), null);
  assert.equal(gridKeyTarget('ArrowDown', 0, 0, 4), null, '빈 격자');
  assert.equal(gridKeyTarget('ArrowDown', 0, 3, 1), 1, '한 줄에 한 장(좁은 화면)');
});
