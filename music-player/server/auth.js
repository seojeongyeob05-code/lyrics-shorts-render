import crypto from 'node:crypto';
import { Router } from 'express';

const COOKIE = 'mp_session';
const DAY = 24 * 60 * 60 * 1000;

export function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, 64);
  return `${salt.toString('hex')}:${hash.toString('hex')}`;
}

export function verifyPassword(password, stored) {
  const [saltHex, hashHex] = stored.split(':');
  const expected = Buffer.from(hashHex, 'hex');
  const actual = crypto.scryptSync(password, Buffer.from(saltHex, 'hex'), expected.length);
  return crypto.timingSafeEqual(actual, expected);
}

const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

function readCookie(req, name) {
  for (const part of (req.headers.cookie || '').split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return decodeURIComponent(v.join('='));
  }
  return null;
}

// 로그인 실패를 IP별로 세어 무차별 대입을 늦춘다 (15분에 10회).
export function createLoginLimiter({ max = 10, windowMs = 15 * 60 * 1000 } = {}) {
  const hits = new Map();
  return {
    blocked(ip) {
      const h = hits.get(ip);
      if (!h || h.resetAt < Date.now()) return false;
      return h.count >= max;
    },
    // 실패 한 번을 센다. 이번 실패로 막히기 시작했으면 true (기록을 한 번만 남기려고).
    fail(ip) {
      const now = Date.now();
      // 여러 IP에서 공격받아도 메모리가 끝없이 늘지 않게, 커지면 만료된 기록을 정리한다
      if (hits.size > 1000) for (const [key, value] of hits) if (value.resetAt < now) hits.delete(key);
      const h = hits.get(ip);
      if (!h || h.resetAt < now) {
        hits.set(ip, { count: 1, resetAt: now + windowMs });
        return max === 1;
      }
      h.count++;
      return h.count === max;
    },
    size: () => hits.size,
    reset(ip) {
      hits.delete(ip);
    },
  };
}

// onUserCreated: 첫 계정을 만든 직후 부르는 함수 (첫 자동 백업 등). 실패해도 계정 만들기는 성공으로 둔다.
// 기록에 남길 때 줄바꿈·제어 문자를 없애 가짜 기록 줄을 끼워 넣지 못하게 하고 길이를 자른다.
export function forLog(value, max = 64) {
  const text = String(value ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, '?');
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

export const SEEN_EVERY = 60 * 60 * 1000; // 마지막 사용 시각을 적는 간격 (1시간)

export function createAuth(db, config, { onUserCreated } = {}) {
  const limiter = createLoginLimiter();

  const maxAge = config.sessionDays * DAY;

  // HTTPS로 들어온 요청(터널·리버스 프록시 포함)이면 설정과 상관없이 Secure 쿠키로 준다.
  function setCookie(req, res, token) {
    res.cookie(COOKIE, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: config.secureCookie || req.secure,
      maxAge,
      path: '/',
    });
  }

  function startSession(req, res, userId) {
    const token = crypto.randomBytes(32).toString('hex');
    const now = Date.now();
    db.prepare(`INSERT INTO sessions (token_hash, user_id, expires_at, created_at, ip, user_agent, last_seen_at, last_ip)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(sha256(token), userId, now + maxAge, now, req.ip ?? null, String(req.get('user-agent') ?? '').slice(0, 300) || null, now, req.ip ?? null);
    setCookie(req, res, token);
  }

  // 모든 요청에서 세션 쿠키를 확인해 req.user를 채운다.
  // 계속 쓰는 동안에는 로그아웃되지 않도록, 남은 기간이 절반 아래로 줄면 다시 꽉 채워 늘린다.
  function loadUser(req, res, next) {
    const token = readCookie(req, COOKIE);
    if (token) {
      const now = Date.now();
      const row = db.prepare(`
        SELECT u.id, u.username, s.token_hash, s.expires_at, s.last_seen_at FROM sessions s JOIN users u ON u.id = s.user_id
        WHERE s.token_hash = ? AND s.expires_at > ?
      `).get(sha256(token), now);
      if (row) {
        req.user = { id: row.id, username: row.username };
        if (row.expires_at - now < maxAge / 2) {
          db.prepare('UPDATE sessions SET expires_at = ? WHERE token_hash = ?').run(now + maxAge, row.token_hash);
          setCookie(req, res, token);
        }
        // 기기 목록의 "마지막 사용": 요청마다 쓰지 않고 한 시간에 한 번만 적는다.
        if (!row.last_seen_at || now - row.last_seen_at >= SEEN_EVERY) {
          db.prepare('UPDATE sessions SET last_seen_at = ?, last_ip = ? WHERE token_hash = ?').run(now, req.ip ?? null, row.token_hash);
        }
      }
    }
    next();
  }

  function requireAuth(req, res, next) {
    if (!req.user) return res.status(401).json({ error: '로그인이 필요합니다' });
    next();
  }

  function purgeExpired() {
    db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(Date.now());
  }

  function validate(body) {
    const username = typeof body?.username === 'string' ? body.username.trim() : '';
    const password = typeof body?.password === 'string' ? body.password : '';
    if (!/^[\w.\-가-힣]{2,32}$/.test(username)) return { error: '아이디는 2~32자의 한글, 영문, 숫자, _ . - 만 쓸 수 있습니다' };
    if (password.length < 8) return { error: '비밀번호는 8자 이상이어야 합니다' };
    return { username, password };
  }

  const router = Router();
  const userCount = () => db.prepare('SELECT COUNT(*) AS n FROM users').get().n;

  router.get('/status', (req, res) => {
    // maxUploadMb: 브라우저가 너무 큰 파일을 미리 걸러 다른 파일까지 실패하지 않게 한다.
    res.json({ setupRequired: userCount() === 0, user: req.user ?? null, maxUploadMb: config.maxUploadMb });
  });

  // 최초 1회만: 첫 계정을 만들고 이후 가입은 막는다.
  router.post('/setup', async (req, res) => {
    if (userCount() > 0) return res.status(403).json({ error: '이미 계정이 만들어져 있습니다' });
    const v = validate(req.body);
    if (v.error) return res.status(400).json({ error: v.error });
    const { lastInsertRowid } = db.prepare('INSERT INTO users (username, password_hash, created_at) VALUES (?, ?, ?)')
      .run(v.username, hashPassword(v.password), Date.now());
    startSession(req, res, Number(lastInsertRowid));
    try {
      await onUserCreated?.(Number(lastInsertRowid));
    } catch (err) {
      console.error('계정을 만든 뒤 처리 실패:', err);
    }
    res.status(201).json({ user: { id: Number(lastInsertRowid), username: v.username } });
  });

  router.post('/login', (req, res) => {
    if (limiter.blocked(req.ip)) return res.status(429).json({ error: '로그인 시도가 너무 많습니다. 잠시 후 다시 시도하세요' });
    const username = String(req.body?.username ?? '').trim();
    const password = String(req.body?.password ?? '');
    const user = db.prepare('SELECT id, username, password_hash FROM users WHERE username = ?').get(username);
    if (!user || !verifyPassword(password, user.password_hash)) {
      console.warn(`로그인 실패: 아이디 '${forLog(username)}' (IP ${forLog(req.ip)})`);
      if (limiter.fail(req.ip)) console.warn(`로그인 실패가 너무 많아 IP ${forLog(req.ip)}를 15분 동안 막습니다`);
      return res.status(401).json({ error: '아이디 또는 비밀번호가 올바르지 않습니다' });
    }
    limiter.reset(req.ip);
    console.log(`로그인: ${forLog(user.username)} (IP ${forLog(req.ip)})`);
    startSession(req, res, user.id);
    res.json({ user: { id: user.id, username: user.username } });
  });

  // 비밀번호 바꾸기: 지금 비밀번호를 확인하고, 바꾼 뒤에는 이 브라우저를 뺀 다른 로그인을 모두 끊는다.
  router.post('/password', (req, res) => {
    if (!req.user) return res.status(401).json({ error: '로그인이 필요합니다' });
    if (limiter.blocked(req.ip)) return res.status(429).json({ error: '시도가 너무 많습니다. 잠시 후 다시 시도하세요' });
    const current = String(req.body?.currentPassword ?? '');
    const next = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
    const { password_hash: stored } = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.user.id);
    if (!verifyPassword(current, stored)) {
      console.warn(`비밀번호 바꾸기 실패(지금 비밀번호 틀림): ${forLog(req.user.username)} (IP ${forLog(req.ip)})`);
      if (limiter.fail(req.ip)) console.warn(`실패가 너무 많아 IP ${forLog(req.ip)}를 15분 동안 막습니다`);
      return res.status(400).json({ error: '지금 비밀번호가 올바르지 않습니다' });
    }
    limiter.reset(req.ip);
    if (next.length < 8) return res.status(400).json({ error: '새 비밀번호는 8자 이상이어야 합니다' });
    if (next === current) return res.status(400).json({ error: '새 비밀번호가 지금 비밀번호와 같습니다' });
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(next), req.user.id);
    const { changes } = db.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?')
      .run(req.user.id, sha256(readCookie(req, COOKIE)));
    console.log(`비밀번호를 바꿨습니다: ${forLog(req.user.username)} (IP ${forLog(req.ip)}, 다른 로그인 ${changes}곳 끊음)`);
    res.json({ signedOutSessions: changes });
  });

  // 로그인된 기기: 목록 보기, 하나 끊기, 이 브라우저만 남기고 모두 끊기
  const currentHash = (req) => sha256(readCookie(req, COOKIE) ?? '');
  router.get('/sessions', requireAuth, (req, res) => {
    const rows = db.prepare(`
      SELECT rowid AS id, token_hash, created_at, ip, user_agent, last_seen_at, last_ip FROM sessions
      WHERE user_id = ? AND expires_at > ? ORDER BY COALESCE(last_seen_at, created_at) IS NULL, COALESCE(last_seen_at, created_at) DESC, created_at DESC, rowid DESC
    `).all(req.user.id, Date.now());
    const mine = currentHash(req);
    res.json(rows.map((r) => ({
      id: r.id, createdAt: r.created_at, ip: r.ip, userAgent: r.user_agent, current: r.token_hash === mine,
      lastSeenAt: r.last_seen_at, lastIp: r.last_ip,
    })));
  });

  router.delete('/sessions/:id', requireAuth, (req, res) => {
    const row = db.prepare('SELECT token_hash FROM sessions WHERE rowid = ? AND user_id = ?').get(Number(req.params.id), req.user.id);
    if (!row) return res.status(404).json({ error: '이미 로그아웃된 기기입니다' });
    if (row.token_hash === currentHash(req)) return res.status(400).json({ error: '지금 쓰는 기기는 로그아웃 버튼으로 나가세요' });
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(row.token_hash);
    console.log(`다른 기기 로그아웃: ${forLog(req.user.username)} (IP ${forLog(req.ip)})`);
    res.status(204).end();
  });

  router.post('/sessions/sign-out-others', requireAuth, (req, res) => {
    const { changes } = db.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?').run(req.user.id, currentHash(req));
    console.log(`다른 기기 모두 로그아웃: ${forLog(req.user.username)} (IP ${forLog(req.ip)}, ${changes}곳)`);
    res.json({ signedOutSessions: changes });
  });

  router.post('/logout', (req, res) => {
    const token = readCookie(req, COOKIE);
    if (token) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha256(token));
    res.clearCookie(COOKIE, { path: '/' });
    res.status(204).end();
  });

  return { router, loadUser, requireAuth, purgeExpired };
}
