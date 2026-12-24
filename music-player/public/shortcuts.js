// 키보드 단축키 표. 화면의 단축키 안내도 이 표로 그린다.
// 글자 키는 e.code(자판 위치)로 비교한다. 한글 입력 상태에서 M을 누르면 e.key는 'ㅡ'이기 때문.
const withModifier = (e) => e.ctrlKey || e.metaKey || e.altKey;
const plainKey = (code) => (e) => !withModifier(e) && !e.shiftKey && e.code === code;

export const SHORTCUTS = [
  { action: 'togglePlay', keys: ['Space'], label: '재생 / 일시정지', match: (e) => !withModifier(e) && e.code === 'Space' },
  { action: 'seekBack', keys: ['←'], label: '5초 뒤로', match: (e) => !withModifier(e) && !e.shiftKey && e.key === 'ArrowLeft' },
  { action: 'seekForward', keys: ['→'], label: '5초 앞으로', match: (e) => !withModifier(e) && !e.shiftKey && e.key === 'ArrowRight' },
  { action: 'prev', keys: ['Shift', '←'], label: '이전 곡', match: (e) => !withModifier(e) && e.shiftKey && e.key === 'ArrowLeft' },
  { action: 'next', keys: ['Shift', '→'], label: '다음 곡', match: (e) => !withModifier(e) && e.shiftKey && e.key === 'ArrowRight' },
  { action: 'volumeUp', keys: ['Shift', '↑'], label: '볼륨 올리기 (5%)', match: (e) => !withModifier(e) && e.shiftKey && e.key === 'ArrowUp' },
  { action: 'volumeDown', keys: ['Shift', '↓'], label: '볼륨 내리기 (5%)', match: (e) => !withModifier(e) && e.shiftKey && e.key === 'ArrowDown' },
  { action: 'mute', keys: ['M'], label: '음소거 켜기/끄기', match: plainKey('KeyM') },
  { action: 'shuffle', keys: ['S'], label: '셔플 켜기/끄기', match: plainKey('KeyS') },
  { action: 'repeat', keys: ['R'], label: '반복 바꾸기 (안 함 → 전체 → 한 곡)', match: plainKey('KeyR') },
  { action: 'lyrics', keys: ['L'], label: '가사 패널 열기/닫기', match: plainKey('KeyL') },
  { action: 'queue', keys: ['Q'], label: '재생 대기열 열기/닫기', match: plainKey('KeyQ') },
  { action: 'search', keys: ['/'], label: '검색', match: (e) => !withModifier(e) && e.key === '/' },
  { action: 'help', keys: ['?'], label: '단축키 안내', match: (e) => !withModifier(e) && e.key === '?' },
];

// 다른 곳에서 처리하지만 안내에는 보여 줄 단축키
export const OTHER_SHORTCUTS = [
  { keys: ['Ctrl/⌘', 'A'], label: '곡 목록에서 모두 선택' },
  { keys: ['Esc'], label: '메뉴 · 검색어 · 선택 · 대기열/가사 패널 닫기 (한 번에 하나씩)' },
  { keys: ['↑', '↓'], label: '곡 목록·대기열에서 줄 옮기기 (검색 칸에서 ↓로 목록으로)' },
  { keys: ['Enter'], label: '곡 목록·대기열에서 고른 곡 재생 · 싱크 맞추기 창에서 지금 줄 찍기' },
  { keys: ['Shift', 'F10'], label: '곡 목록에서 고른 곡의 ⋯ 메뉴' },
  { keys: ['Alt', '↑/↓'], label: '플레이리스트·대기열에서 고른 곡 순서 옮기기' },
  { keys: ['←', '→', '↑', '↓'], label: '아티스트·앨범 카드 사이 옮기기' },
  { keys: ['Delete'], label: '대기열에서 고른 곡 빼기' },
];

export function findShortcut(event) {
  return SHORTCUTS.find((s) => s.match(event))?.action ?? null;
}

// 볼륨을 한 칸(기본 5%) 올리거나 내린다. 0~1 사이로 자르고, 0.05 단위로 맞춰 오차가 쌓이지 않게 한다.
export function stepVolume(volume, direction, step = 0.05) {
  const next = Math.round((volume + direction * step) / step) * step;
  return Math.min(1, Math.max(0, Math.round(next * 100) / 100));
}

// Esc 한 번에 하나만 닫는다. 가장 위에 떠 있는 것부터:
// 메뉴 → 검색어 → 곡 선택 → 대기열/가사 패널. 대화상자 안에서는 브라우저가 창을 닫으니 건드리지 않는다.
export function escapeAction({ menuOpen, inDialog, inSearch, hasSelection, panelOpen }) {
  if (menuOpen) return 'menu';
  if (inDialog) return null;
  if (inSearch) return 'search';
  if (hasSelection) return 'selection';
  if (panelOpen) return 'panel';
  return null;
}

// 곡 목록 안에서의 키보드 이동: 지금 줄 번호와 누른 키로 옮겨 갈 줄 번호를 준다 (옮길 키가 아니면 null).
// ↑/↓ 한 줄, Home/End 처음·끝, PageUp/PageDown 10줄. 목록 끝에서는 멈춘다.
export const ROW_PAGE = 10;
export function rowKeyTarget(key, index, count) {
  if (!count) return null;
  const clamp = (i) => Math.max(0, Math.min(count - 1, i));
  switch (key) {
    case 'ArrowDown': return clamp(index + 1);
    case 'ArrowUp': return clamp(index - 1);
    case 'Home': return 0;
    case 'End': return count - 1;
    case 'PageDown': return clamp(index + ROW_PAGE);
    case 'PageUp': return clamp(index - ROW_PAGE);
    default: return null;
  }
}

// 줄 하나를 뺀 뒤 초점을 둘 줄: 같은 자리(그 다음 곡이 올라옴), 마지막 줄이었으면 그 위 줄. 남은 줄이 없으면 null.
export function focusAfterRemove(index, remaining) {
  if (remaining <= 0) return null;
  return Math.max(0, Math.min(index, remaining - 1));
}

// 카드 격자 안에서의 키보드 이동. cols는 한 줄에 놓인 카드 수(화면 폭에 따라 달라짐).
// ←/→ 한 칸(줄 끝에서 다음 줄로 이어짐), ↑/↓ 한 줄, Home/End 처음·끝. 끝에서는 멈추고, 마지막 줄이 짧으면 ↓는 마지막 카드로.
export function gridKeyTarget(key, index, count, cols) {
  if (!count || cols < 1) return null;
  const clamp = (i) => Math.max(0, Math.min(count - 1, i));
  switch (key) {
    case 'ArrowRight': return clamp(index + 1);
    case 'ArrowLeft': return clamp(index - 1);
    case 'ArrowDown': return index + cols < count ? index + cols
      : Math.floor(index / cols) < Math.floor((count - 1) / cols) ? count - 1 : index;
    case 'ArrowUp': return index - cols >= 0 ? index - cols : index;
    case 'Home': return 0;
    case 'End': return count - 1;
    default: return null;
  }
}
