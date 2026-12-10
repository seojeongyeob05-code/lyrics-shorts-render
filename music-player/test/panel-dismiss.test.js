import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tapZone, shouldDismissPanel } from '../public/panel-dismiss.js';

// closest()만 흉내 낸 가짜 요소: 조상 선택자 목록 중 하나라도 맞으면 그 조상을 돌려준다.
const el = (...ancestors) => ({
  closest: (sel) => (sel.split(',').map((s) => s.trim()).some((s) => ancestors.includes(s)) ? {} : null),
});

test('tapZone: 패널·플레이어·겹친 창·본문을 구분한다', () => {
  assert.equal(tapZone(el('.queue', '#main')), 'panel');
  assert.equal(tapZone(el('.player')), 'player');
  assert.equal(tapZone(el('#menu')), 'overlay');
  assert.equal(tapZone(el('dialog')), 'overlay');
  assert.equal(tapZone(el('.toast')), 'overlay');
  assert.equal(tapZone(el('#main')), 'content');
  assert.equal(tapZone(el('.sidebar')), 'content');
  assert.equal(tapZone(el()), 'other');
  assert.equal(tapZone(null), 'other');
  assert.equal(tapZone({}), 'other');
});

test('shouldDismissPanel: 좁은 화면에서 패널이 열려 있고 본문을 눌렀을 때만 닫는다', () => {
  const base = { narrow: true, panelOpen: true, menuOpen: false, zone: 'content' };
  assert.equal(shouldDismissPanel(base), true);
  assert.equal(shouldDismissPanel({ ...base, narrow: false }), false, '넓은 화면은 패널이 옆에 있으니 그대로');
  assert.equal(shouldDismissPanel({ ...base, panelOpen: false }), false);
  assert.equal(shouldDismissPanel({ ...base, menuOpen: true }), false, '열린 메뉴가 있으면 메뉴만 닫는다');
  for (const zone of ['panel', 'player', 'overlay', 'other']) {
    assert.equal(shouldDismissPanel({ ...base, zone }), false, zone);
  }
});

test('tapOnlyClosesMenu: 메뉴가 열려 있을 때 메뉴 바깥 탭은 메뉴만 닫는다', async () => {
  const { tapOnlyClosesMenu } = await import('../public/panel-dismiss.js');
  assert.equal(tapOnlyClosesMenu({ menuOpen: true, target: el('#main') }), true);
  assert.equal(tapOnlyClosesMenu({ menuOpen: true, target: el('.player') }), true);
  assert.equal(tapOnlyClosesMenu({ menuOpen: true, target: el('#menu') }), false, '메뉴 항목은 그대로 동작');
  assert.equal(tapOnlyClosesMenu({ menuOpen: false, target: el('#main') }), false, '메뉴가 없으면 평소대로');
  assert.equal(tapOnlyClosesMenu({ menuOpen: true, target: null }), true);
});
