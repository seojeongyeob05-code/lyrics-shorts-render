// 좁은 화면(휴대폰)에서는 대기열·가사 패널이 곡 목록 위를 덮는다.
// 패널 바깥(곡 목록·위쪽 메뉴)을 누르면 패널만 닫고, 그 탭은 아래 곡을 재생하지 않게 삼킨다.
// 플레이어(아래 재생 바), 메뉴, 대화상자, 알림을 누를 때는 패널을 그대로 둔다.

export const NARROW_QUERY = '(max-width: 860px)';

// 탭한 곳이 어느 영역인지. target은 closest()가 있는 DOM 요소(또는 그 흉내).
export function tapZone(target) {
  if (!target || typeof target.closest !== 'function') return 'other';
  if (target.closest('.queue')) return 'panel';
  if (target.closest('.player')) return 'player';
  if (target.closest('#menu, dialog, .toast, #dropzone')) return 'overlay';
  if (target.closest('#main, .sidebar')) return 'content';
  return 'other';
}

export function shouldDismissPanel({ narrow, panelOpen, menuOpen, zone }) {
  return Boolean(narrow && panelOpen && !menuOpen && zone === 'content');
}
