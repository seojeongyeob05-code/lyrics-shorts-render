// 스크롤되는 상자 안에서 항목 하나가 보이도록 할 때의 새 스크롤 위치.
// 이미 다 보이면 그대로 두고(눈앞의 메뉴가 갑자기 움직이지 않게), 가려져 있으면 margin만큼 여유를 두고 보이게 한다.
// 여유를 두는 까닭: 옆 항목이 살짝 보여야 더 밀 수 있다는 걸 알 수 있다.
// 모든 값은 같은 축(가로면 left/width, 세로면 top/height)의 픽셀이고, itemStart는 상자 내용의 시작 기준.
export function revealOffset({ scroll, view, itemStart, itemSize, margin = 24 }) {
  const itemEnd = itemStart + itemSize;
  if (itemStart >= scroll && itemEnd <= scroll + view) return scroll;
  if (itemSize + margin * 2 >= view) return Math.max(0, itemStart - margin); // 상자보다 크면 앞쪽을 맞춤
  if (itemStart < scroll) return Math.max(0, itemStart - margin);
  return itemEnd + margin - view;
}

// 스크롤 상자의 앞·뒤에 가려진 내용이 더 있는지. 1px 오차는 무시한다 (확대·축소 때 소수점 픽셀이 남음).
export function scrollEdges({ scroll, view, content }) {
  return { start: scroll > 1, end: scroll + view < content - 1 };
}
