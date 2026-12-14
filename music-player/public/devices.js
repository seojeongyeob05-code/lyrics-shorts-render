// 브라우저가 보내는 User-Agent 문자열을 "Chrome · Windows"처럼 사람이 읽을 이름으로 바꾼다.
// 정확할 필요는 없고, 내 기기 중 어느 것인지 알아볼 정도면 된다. 모르면 '알 수 없는 기기'.

const BROWSERS = [
  [/SamsungBrowser\//, '삼성 인터넷'],
  [/Whale\//, '웨일'],
  [/Edg(A|iOS)?\//, 'Edge'],
  [/OPR\/|Opera/, 'Opera'],
  [/Firefox\/|FxiOS\//, 'Firefox'],
  [/Chrome\/|CriOS\//, 'Chrome'],
  [/Safari\//, 'Safari'],
];

const SYSTEMS = [
  [/iPhone/, 'iPhone'],
  [/iPad/, 'iPad'],
  [/Android/, 'Android'],
  [/Windows/, 'Windows'],
  [/Mac OS X|Macintosh/, 'Mac'],
  [/CrOS/, 'ChromeOS'],
  [/Linux/, 'Linux'],
];

const pick = (list, text) => list.find(([re]) => re.test(text))?.[1] ?? null;

export function describeDevice(userAgent) {
  const ua = String(userAgent ?? '');
  const parts = [pick(BROWSERS, ua), pick(SYSTEMS, ua)].filter(Boolean);
  return parts.length ? parts.join(' · ') : '알 수 없는 기기';
}
