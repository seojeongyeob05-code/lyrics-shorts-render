// 곡 검색: 제목·아티스트·앨범에서 찾는다. 공백과 대소문자는 무시한다.
// 초성은 그 초성으로 시작하는 글자와 맞는 것으로 보고(ㅂㄴ2 → 봄날 2), 일반 글자와 섞어 써도 된다.
// 입력 중인 마지막 글자가 받침 없이 끝나면 받침 있는 글자와도 맞춘다(봄나 → 봄날): 한글 자판은 "날"을 치는 도중 "나"를 거친다.
const CHOSUNG = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
const HANGUL_START = 0xac00;
const HANGUL_COUNT = 11172;

export function toChosung(text) {
  return [...text].map((ch) => {
    const code = ch.charCodeAt(0) - HANGUL_START;
    return code >= 0 && code < HANGUL_COUNT ? CHOSUNG[Math.floor(code / 588)] : ch;
  }).join('');
}

// macOS에서 온 파일명은 자모가 분리된(NFD) 상태일 수 있어 NFC로 합친다.
const normalize = (text) => (text || '').normalize('NFC').toLowerCase().replace(/\s+/g, '');

// 음절을 초성·중성·종성 번호로 나눈다 (한글 음절이 아니면 null)
function split(ch) {
  const code = ch.charCodeAt(0) - HANGUL_START;
  if (code < 0 || code >= HANGUL_COUNT) return null;
  return { cho: Math.floor(code / 588), jung: Math.floor((code % 588) / 28), jong: code % 28 };
}

function charMatches(q, h, isLast) {
  if (q === h) return true;
  const hs = split(h);
  if (!hs) return false;
  const choIndex = CHOSUNG.indexOf(q);
  if (choIndex !== -1) return hs.cho === choIndex;
  if (!isLast) return false;
  const qs = split(q);
  return Boolean(qs) && qs.jong === 0 && qs.cho === hs.cho && qs.jung === hs.jung;
}

function fuzzyIncludes(haystack, query) {
  const h = [...haystack];
  const q = [...query];
  for (let start = 0; start + q.length <= h.length; start++) {
    if (q.every((ch, i) => charMatches(ch, h[start + i], i === q.length - 1))) return true;
  }
  return false;
}

export function matchesQuery(track, query) {
  const q = normalize(query);
  if (!q) return true;
  // 필드 사이에 공백이 아닌 구분자를 둬 서로 다른 필드에 걸친 일치를 막는다.
  const haystack = [track.title, track.artist, track.album].map(normalize).join('\u0001');
  return haystack.includes(q) || fuzzyIncludes(haystack, q);
}

// 목록에서 강조할 부분: 원래 글자(띄어쓰기·대소문자 그대로)를 [앞, 맞은 부분, 뒤]로 나눈다. 안 맞으면 null.
// matchesQuery와 같은 규칙(공백 무시, 초성, 입력 중인 마지막 글자)으로 찾는다.
export function splitHighlight(text, query) {
  const q = [...normalize(query)];
  if (!q.length || !text) return null;
  const src = [...String(text).normalize('NFC')];
  const chars = [];
  src.forEach((ch, i) => { if (!/\s/.test(ch)) chars.push({ c: ch.toLowerCase(), i }); });
  for (let s = 0; s + q.length <= chars.length; s++) {
    if (q.every((qc, k) => charMatches(qc, chars[s + k].c, k === q.length - 1))) {
      const start = chars[s].i;
      const end = chars[s + q.length - 1].i + 1;
      return [src.slice(0, start).join(''), src.slice(start, end).join(''), src.slice(end).join('')];
    }
  }
  return null;
}
