import fs from 'node:fs';
import path from 'node:path';
import util from 'node:util';
import { localDate } from './backup.js';

// 서버 창에 찍는 기록을 날짜별 파일(logs/server-YYYY-MM-DD.log)에도 남긴다.
// 창을 닫은 뒤에도 "왜 안 됐는지"를 볼 수 있게 하기 위해서다. 최근 keep일치만 남긴다.
const LOG_FILE = /^server-(\d{4}-\d{2}-\d{2})\.log$/;

const timestamp = (t) => {
  const d = new Date(t);
  const pad = (n) => String(n).padStart(2, '0');
  return `${localDate(t)} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
};

export function createDailyLog(dir, { keep = 14, now = () => Date.now() } = {}) {
  fs.mkdirSync(dir, { recursive: true });
  let date = null;
  const prune = () => {
    const old = fs.readdirSync(dir).filter((f) => LOG_FILE.test(f)).sort().slice(0, -keep);
    for (const f of old) fs.rmSync(path.join(dir, f), { force: true });
  };
  return {
    write(level, text) {
      const t = now();
      const today = localDate(t);
      const file = path.join(dir, `server-${today}.log`);
      fs.appendFileSync(file, `${timestamp(t)} ${level} ${text}\n`);
      if (today !== date) { // 날짜가 바뀔 때만 오래된 파일 정리
        date = today;
        prune();
      }
    },
  };
}

// console.log/warn/error를 그대로 창에 찍으면서 파일에도 쓴다. 파일 쓰기가 실패해도 서버는 계속 돈다.
export function teeConsole(log) {
  for (const [method, level] of [['log', 'INFO'], ['warn', 'WARN'], ['error', 'ERROR']]) {
    const original = console[method].bind(console);
    console[method] = (...args) => {
      original(...args);
      try { log.write(level, util.format(...args)); } catch { /* 기록 실패는 무시 */ }
    };
  }
}
