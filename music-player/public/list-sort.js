// 라이브러리 곡 목록 정렬: 머리글(제목·앨범·길이)을 누르면 오름차순 → 내림차순 → 기본 순서로 돈다.
// 기본 순서는 서버가 주는 아티스트·앨범·트랙 번호 순이다.

export const SORT_KEYS = ['title', 'album', 'duration'];
const collator = new Intl.Collator('ko', { numeric: true, sensitivity: 'base' });

const value = {
  title: (t) => t.title ?? '',
  album: (t) => t.album ?? '',
  duration: (t) => t.duration,
};
const isEmpty = (v) => v == null || v === '' || (typeof v === 'number' && !Number.isFinite(v));

// sort: null(기본 순서) | { key, dir: 1 | -1 }. 원래 배열은 건드리지 않는다.
// 앨범 이름·길이가 없는 곡은 방향과 관계없이 맨 뒤, 값이 같으면 원래 순서를 지킨다.
export function sortRows(rows, sort) {
  if (!sort || !SORT_KEYS.includes(sort.key)) return rows.slice();
  const get = value[sort.key];
  const cmp = sort.key === 'duration' ? (a, b) => a - b : (a, b) => collator.compare(a, b);
  return rows
    .map((row, i) => ({ row, i, v: get(row) }))
    .sort((a, b) => {
      const ea = isEmpty(a.v), eb = isEmpty(b.v);
      if (ea || eb) return ea === eb ? a.i - b.i : ea ? 1 : -1;
      return cmp(a.v, b.v) * sort.dir || a.i - b.i;
    })
    .map((x) => x.row);
}

// 같은 머리글을 다시 누르면 방향을 바꾸고, 세 번째에는 기본 순서로 돌아간다.
export function nextSort(current, key) {
  if (!SORT_KEYS.includes(key)) return null;
  if (current?.key !== key) return { key, dir: 1 };
  return current.dir === 1 ? { key, dir: -1 } : null;
}

// 저장해 둔 값이 이상하면 기본 순서
export function parseSort(saved) {
  return saved && SORT_KEYS.includes(saved.key) && (saved.dir === 1 || saved.dir === -1) ? { key: saved.key, dir: saved.dir } : null;
}
