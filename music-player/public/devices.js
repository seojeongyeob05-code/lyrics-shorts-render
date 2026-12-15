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

// 기기 한 줄 설명: "마지막 사용 3시간 전 · IP 1.2.3.4 · 12. 1. 로그인"
// 서버는 마지막 사용 시각을 한 시간에 한 번만 적으므로, 한 시간 안쪽은 "최근 1시간 안"으로 뭉뚱그린다.
export const SEEN_EVERY = 60 * 60 * 1000;

export function deviceDetail(s, timeAgo, now = Date.now()) {
  const used = s.current ? '지금 사용 중'
    : s.lastSeenAt ? `마지막 사용 ${now - s.lastSeenAt < SEEN_EVERY ? '최근 1시간 안' : timeAgo(s.lastSeenAt, now)}`
      : null;
  const ip = s.lastIp ?? s.ip;
  const signedIn = s.createdAt ? `${timeAgo(s.createdAt, now)} 로그인` : '예전 로그인 (기록 없음)';
  return [used, ip ? `IP ${ip}` : null, signedIn].filter(Boolean).join(' · ');
}
