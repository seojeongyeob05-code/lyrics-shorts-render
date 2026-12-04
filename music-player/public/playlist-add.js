// 플레이리스트에 곡을 넣기 전에 이미 들어 있는 곡을 가려낸다.
// 한 번에 고른 곡 안에서 같은 곡이 여러 번 나오면(플레이리스트 화면에서 고른 경우 등) 한 번만 센다.
export function planPlaylistAdd(existingIds, trackIds) {
  const existing = new Set(existingIds);
  const unique = [...new Set(trackIds)];
  const fresh = unique.filter((id) => !existing.has(id));
  return { all: unique, fresh, duplicates: unique.length - fresh.length };
}

// 플레이리스트에서 한 곡을 옮길 자리 (끌어다 놓기가 안 되는 휴대폰을 위한 메뉴용).
// where: 'top' | 'up' | 'down' | 'bottom'. 더 갈 곳이 없으면 null.
export function moveTarget(index, length, where) {
  const to = { top: 0, up: index - 1, down: index + 1, bottom: length - 1 }[where];
  if (to === undefined || to < 0 || to >= length || to === index) return null;
  return to;
}
