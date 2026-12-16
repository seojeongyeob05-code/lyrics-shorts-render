// 잠자기 타이머: 정한 시간이 지나거나 지금 곡이 끝나면 재생을 멈춘다.
// 시간은 벽시계 기준(until)으로 재므로, 백그라운드에서 타이머가 늦게 돌아도 멈출 시각은 그대로다.

export const SLEEP_MINUTES = [15, 30, 45, 60];
export const FADE_MS = 10_000; // 끝나기 전 이만큼 동안 소리를 천천히 줄인다

// 선택한 값('off' | 분(숫자) | 'track')으로 타이머 상태를 만든다. null이면 꺼짐.
export function startSleep(choice, now = Date.now()) {
  if (choice === 'track') return { endOfTrack: true };
  const min = Number(choice);
  return SLEEP_MINUTES.includes(min) ? { until: now + min * 60_000 } : null;
}

// 남은 시간에 따른 볼륨 비율 (1 = 그대로, 0 = 무음)
export function fadeFactor(remainingMs) {
  if (remainingMs >= FADE_MS) return 1;
  return Math.max(0, remainingMs / FADE_MS);
}

// 버튼·창에 보여 줄 남은 시간
export function sleepLabel(timer, now = Date.now()) {
  if (!timer) return '';
  if (timer.endOfTrack) return '이 곡이 끝나면 멈춤';
  const left = Math.max(0, timer.until - now);
  if (left < 60_000) return `${Math.ceil(left / 1000)}초 뒤 멈춤`;
  return `${Math.ceil(left / 60_000)}분 뒤 멈춤`;
}
