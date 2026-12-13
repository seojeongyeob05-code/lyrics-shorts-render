/* 발성 물리 스튜디오 코어 (브라우저 · Web Worker · Node 공용).
 * Python 쪽 vocalsim/ · voiceanalysis/ 를 그대로 옮긴 것:
 *   2질량 성대 + Kelly-Lochbaum 성도 합성, 프레임 특징(YIN·HNR·H1-H2·CPP·tilt),
 *   역추정 표 매칭, 습관 진단, 교정 궤적 재합성.
 */
(function (G) {
  "use strict";
  const FS = 44100, OS = 4, BLOCK = 32, WALL_LOSS_HZ = 1200;
  const CMH2O = 980.665;
  const M1 = 0.125, M2 = 0.025, K1 = 80000, K2 = 8000, KC = 25000, D1 = 0.25, D2 = 0.05, L0 = 1.4;
  const ZETA1 = 0.1, ZETA2 = 0.6;
  const NEUTRAL = { ct: 0.3, ta: 0.3, lca: 0.5, ps: 9 };

  // ---------- 난수 ----------
  function rng(seed) {
    let s = (seed >>> 0) || 1, spare = null;
    const u = () => { s += 0x6D2B79F5; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const n = () => {
      if (spare !== null) { const v = spare; spare = null; return v; }
      let a = 0, b = 0; while (a === 0) a = u(); b = u();
      const r = Math.sqrt(-2 * Math.log(a)); spare = r * Math.sin(2 * Math.PI * b); return r * Math.cos(2 * Math.PI * b);
    };
    return { u, n };
  }

  // ---------- 근육 -> 성대 파라미터 ----------
  function strain(ct, ta, lca) { return 0.2 * (3 * ct - ta) - 0.2 * lca; }
  function foldParams(ct, ta, lca, ps, base) {
    const e = strain(ct, ta, lca);
    let q = base * 0.85 * Math.exp(1.7 * e) * (1 + 0.45 * ta);
    q *= 1 + 0.01 * Math.max(Math.min(ps, 40) - 9, -9);
    const th = (1 + 2.5 * ta) / (1 + e), tm = (1 + 0.5 * ta) / (1 + e);
    const l = L0 * (1 + e);
    const m1 = M1 * tm / q, m2 = M2 * tm / q, k1 = K1 * tm * q, k2 = K2 * tm * q, kc = KC * tm * q;
    const r1 = 2 * ZETA1 * Math.sqrt(m1 * k1), r2 = 2 * ZETA2 * Math.sqrt(m2 * k2);
    const a0 = 2 * l * 0.04 * (0.85 - lca);
    const chink = 0.6 * Math.max(0, a0 - 0.03);
    return { m1, m2, k1, k2, kc, r1, r2, d1: D1 * th, d2: D2 * th, l, a0, ps: ps * CMH2O, strain: e, chink };
  }

  // ---------- 성도 ----------
  const NT = 44, BLADE = 10, TIP = 32, LIP = 39;
  const VOWELS = { a: [12.9, 2.43, 1.5], e: [19.4, 2.7, 1.3], i: [26.5, 2.3, 1.1], o: [14.5, 2.8, 0.55], u: [22.5, 2.1, 0.35] };
  function diameter(v) {
    const [ti, td, ld] = VOWELS[v] || VOWELS.a;
    const d = new Float64Array(NT);
    for (let i = 0; i < NT; i++) d[i] = i < 7 * NT / 44 - 0.5 ? 0.6 : i < 12 * NT / 44 ? 1.1 : 1.5;
    for (let i = BLADE; i < LIP; i++) {
      const t = 1.1 * Math.PI * (ti - i) / (TIP - BLADE);
      const fixed = 2 + (td - 2) / 1.5;
      let curve = (1.5 - fixed + 1.7) * Math.cos(t);
      if (i === BLADE - 2 || i === LIP - 1) curve *= 0.8;
      if (i === BLADE || i === LIP - 2) curve *= 0.94;
      d[i] = 1.5 - curve;
    }
    for (let i = LIP; i < NT; i++) d[i] = ld;
    for (let i = 0; i < NT; i++) d[i] = Math.max(d[i], 0.05);
    return d;
  }

  // ---------- 합성 ----------
  // ctrl: {ct,ta,lca,ps,vib: Float64Array(블록 수)}, diam: Float64Array(44)
  function synthesize(ctrl, base, seed, diam, wantStates) {
    const nb = ctrl.ct.length, R0 = rng(seed || 1), R = rng((seed || 1) * 7919 + 3);
    // 느린 미세 흔들림
    const slowRaw = new Float64Array(nb); for (let b = 0; b < nb; b++) slowRaw[b] = R0.n();
    const k = Math.max(1, Math.floor(0.08 * FS / BLOCK)), slow = new Float64Array(nb);
    const cs = new Float64Array(nb + 1); for (let b = 0; b < nb; b++) cs[b + 1] = cs[b] + slowRaw[b];
    const h = Math.floor(k / 2);
    for (let b = 0; b < nb; b++) { const a = Math.max(0, b - h), e = Math.min(nb, b - h + k); slow[b] = (cs[e] - cs[a]) / k * 0.02; }
    const P = new Float64Array(nb * 13);
    for (let b = 0; b < nb; b++) {
      const vib = (ctrl.vib ? ctrl.vib[b] : 0) * Math.sin(2 * Math.PI * 5.5 * b * BLOCK / FS);
      const f = foldParams(ctrl.ct[b], ctrl.ta[b], ctrl.lca[b], ctrl.ps[b], base);
      const q = Math.pow(2, (vib + slow[b]) / 12), o = b * 13;
      P[o] = f.m1 / q; P[o + 1] = f.m2 / q; P[o + 2] = f.k1 * q; P[o + 3] = f.k2 * q; P[o + 4] = f.kc * q;
      P[o + 5] = f.r1; P[o + 6] = f.r2; P[o + 7] = f.d1; P[o + 8] = f.d2; P[o + 9] = f.l; P[o + 10] = f.a0;
      P[o + 11] = f.ps; P[o + 12] = f.chink;
    }
    const total = nb * BLOCK;
    const audio = new Float32Array(total), x1o = new Float32Array(total), x2o = new Float32Array(total), uo = new Float32Array(total);
    const rho = 0.00114, mu = 1.86e-4, reCrit = 1200, noiseGain = 0.05, chinkGain = 0.15;
    const glotRefl = 0.75, lipRefl = -0.85, fade = 0.999, gin = 1 / 300;
    const dt = 1 / (FS * OS);
    let x1 = 0, v1 = 0, x2 = 0, v2 = 0;
    const Rw = new Float64Array(NT), Lw = new Float64Array(NT), jr = new Float64Array(NT + 1), jl = new Float64Array(NT + 1), refl = new Float64Array(NT);
    for (let i = 1; i < NT; i++) { const A0 = diam[i - 1] ** 2, A1 = diam[i] ** 2; refl[i] = (A0 - A1) / (A0 + A1); }
    let lipPrev = 0, nhPrev = 0, nh = 0, nl = 0;
    const hpA = Math.exp(-2 * Math.PI * 400 / FS), lpA = Math.exp(-2 * Math.PI * 4500 / FS);
    for (let b = 0; b < nb; b++) {
      const o = b * 13;
      const m1 = P[o], m2 = P[o + 1], k1 = P[o + 2], k2 = P[o + 3], kc = P[o + 4], r1 = P[o + 5], r2 = P[o + 6];
      const d1 = P[o + 7], l = P[o + 9], a0 = P[o + 10], ps = P[o + 11], chink = P[o + 12];
      const h1 = 3 * k1, h2 = 3 * k2, rc1 = 2 * Math.sqrt(m1 * k1), rc2 = 2 * Math.sqrt(m2 * k2);
      const vel = Math.sqrt(2 * Math.max(ps, 0) / rho);
      for (let j = 0; j < BLOCK; j++) {
        const n = b * BLOCK + j;
        let usum = 0;
        const kick = 0.01 * ps * l * d1 * R.n();
        for (let s = 0; s < OS; s++) {
          const a1 = a0 + 2 * l * x1, a2 = a0 + 2 * l * x2, amin = Math.min(a1, a2);
          let F1 = (a1 > 0 && amin > 0) ? ps * l * d1 * (1 - (amin / a1) ** 2) : ps * l * d1;
          F1 += kick;
          let f1 = F1 - r1 * v1 - k1 * x1 - kc * (x1 - x2);
          let f2 = -r2 * v2 - k2 * x2 - kc * (x2 - x1);
          if (a1 < 0) f1 -= h1 * a1 / (2 * l) + rc1 * v1;
          if (a2 < 0) f2 -= h2 * a2 / (2 * l) + rc2 * v2;
          v1 += dt * f1 / m1; v2 += dt * f2 / m2; x1 += dt * v1; x2 += dt * v2;
          usum += vel * Math.max(amin, 0);
        }
        const U = usum / OS + vel * chink;
        const re = rho * U / (mu * l);
        const w = R.n();
        nh = hpA * (nh + w - nhPrev); nhPrev = w;
        nl = lpA * nl + (1 - lpA) * nh;
        let noise = re > reCrit ? noiseGain * U * (1 - reCrit / re) * nl : 0;
        noise += chinkGain * vel * chink * nl;
        const g = (U + noise) * gin;
        let lip = 0;
        for (let r = 0; r < 2; r++) {
          jr[0] = Lw[0] * glotRefl + g;
          jl[NT] = Rw[NT - 1] * lipRefl;
          for (let i = 1; i < NT; i++) { const wv = refl[i] * (Rw[i - 1] + Lw[i]); jr[i] = Rw[i - 1] - wv; jl[i] = Lw[i] + wv; }
          for (let i = 0; i < NT; i++) { Rw[i] = jr[i] * fade; Lw[i] = jl[i + 1] * fade; }
          lip += Rw[NT - 1];
        }
        lip *= 0.5;
        audio[n] = lip - lipPrev; lipPrev = lip;
        x1o[n] = x1; x2o[n] = x2; uo[n] = U;
      }
    }
    // 성도 벽 손실 1차 저역 통과
    const kk = Math.exp(-2 * Math.PI * WALL_LOSS_HZ / FS);
    let y = 0;
    for (let n = 0; n < total; n++) { y = (1 - kk) * audio[n] + kk * y; audio[n] = y; }
    const a0b = new Float32Array(nb), lb = new Float32Array(nb);
    for (let b = 0; b < nb; b++) { a0b[b] = P[b * 13 + 10]; lb[b] = P[b * 13 + 9]; }
    return { audio, x1: x1o, x2: x2o, u: uo, a0: a0b, l: lb, fs: FS, block: BLOCK };
  }

  function normalize(a, peak) {
    let m = 0; for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i]));
    const out = new Float32Array(a.length); const g = m > 0 ? (peak || 0.9) / m : 1;
    // 앞뒤 5 ms 페이드
    const f = Math.floor(0.005 * FS);
    for (let i = 0; i < a.length; i++) { let w = g; if (i < f) w *= i / f; if (i > a.length - f) w *= (a.length - i) / f; out[i] = a[i] * w; }
    return out;
  }

  // ---------- FFT ----------
  const fftCache = {};
  function fftTables(N) {
    if (fftCache[N]) return fftCache[N];
    const rev = new Uint32Array(N), bits = Math.log2(N) | 0;
    for (let i = 0; i < N; i++) { let r = 0; for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b); rev[i] = r; }
    const cos = new Float64Array(N / 2), sin = new Float64Array(N / 2);
    for (let i = 0; i < N / 2; i++) { cos[i] = Math.cos(2 * Math.PI * i / N); sin[i] = Math.sin(2 * Math.PI * i / N); }
    return (fftCache[N] = { rev, cos, sin });
  }
  function fft(re, im, inverse) {
    const N = re.length, { rev, cos, sin } = fftTables(N);
    for (let i = 0; i < N; i++) { const j = rev[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    const sg = inverse ? 1 : -1;
    for (let size = 2; size <= N; size <<= 1) {
      const half = size >> 1, step = N / size;
      for (let i = 0; i < N; i += size) {
        for (let j = 0, k = 0; j < half; j++, k += step) {
          const wr = cos[k], wi = sg * sin[k];
          const a = i + j, b = a + half;
          const tr = re[b] * wr - im[b] * wi, ti = re[b] * wi + im[b] * wr;
          re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
        }
      }
    }
    if (inverse) for (let i = 0; i < N; i++) { re[i] /= N; im[i] /= N; }
  }
  // 실수 신호 파워 스펙트럼 (dB), 길이 N/2+1
  function specDb(frame, win, N) {
    const re = new Float64Array(N), im = new Float64Array(N);
    for (let i = 0; i < frame.length; i++) re[i] = frame[i] * win[i];
    fft(re, im, false);
    const out = new Float64Array(N / 2 + 1);
    for (let i = 0; i <= N / 2; i++) out[i] = 20 * Math.log10(Math.hypot(re[i], im[i]) + 1e-9);
    return out;
  }
  const hannCache = {};
  function hanning(n) {
    if (hannCache[n]) return hannCache[n];
    const w = new Float64Array(n); for (let i = 0; i < n; i++) w[i] = n === 1 ? 1 : 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (n - 1));
    return (hannCache[n] = w);
  }

  // ---------- 통계 ----------
  function median(a) { if (!a.length) return NaN; const s = Array.from(a).sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : 0.5 * (s[m - 1] + s[m]); }
  function percentile(a, p) { const s = Array.from(a).sort((x, y) => x - y); if (!s.length) return NaN; const r = (s.length - 1) * p / 100, lo = Math.floor(r), hi = Math.ceil(r); return s[lo] + (s[hi] - s[lo]) * (r - lo); }
  function mean(a) { let s = 0; for (const v of a) s += v; return s / a.length; }
  function std(a) { const m = mean(a); let s = 0; for (const v of a) s += (v - m) ** 2; return Math.sqrt(s / a.length); }
  function wavg(v, w) { let s = 0, t = 0; for (let i = 0; i < v.length; i++) { s += v[i] * w[i]; t += w[i]; } return s / t; }
  function polyfit1(x, y, w) { // 가중 최소제곱 (np.polyfit w 는 잔차에 곱함 -> 가중치 w^2)
    let sw = 0, sx = 0, sy = 0, sxx = 0, sxy = 0;
    for (let i = 0; i < x.length; i++) { const q = w ? w[i] * w[i] : 1; sw += q; sx += q * x[i]; sy += q * y[i]; sxx += q * x[i] * x[i]; sxy += q * x[i] * y[i]; }
    const d = sw * sxx - sx * sx; const a = d ? (sw * sxy - sx * sy) / d : 0; return [a, (sy - a * sx) / sw];
  }
  function interp(x, xp, fp) { // xp 오름차순
    if (x <= xp[0]) return fp[0]; const n = xp.length; if (x >= xp[n - 1]) return fp[n - 1];
    let lo = 0, hi = n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (xp[m] <= x) lo = m; else hi = m; }
    return fp[lo] + (fp[hi] - fp[lo]) * (x - xp[lo]) / (xp[hi] - xp[lo]);
  }
  function smooth(x, k) { // np.pad edge + 이동평균
    if (k <= 1) return Float64Array.from(x);
    const n = x.length, h = Math.floor(k / 2), out = new Float64Array(n);
    for (let i = 0; i < n; i++) { let s = 0; for (let j = i - h; j < i - h + k; j++) s += x[Math.min(n - 1, Math.max(0, j))]; out[i] = s / k; }
    return out;
  }

  // ---------- 특징 ----------
  const HOP = 0.010, WIN = 0.046, FMIN = 70, FMAX = 1100;

  function yin(fr, fs) {
    const n = fr.length, tauMax = Math.min(Math.floor(fs / FMIN), n >> 1), tauMin = Math.floor(fs / FMAX);
    let m = 0; for (let i = 0; i < n; i++) m += fr[i]; m /= n;
    const N = 1 << Math.ceil(Math.log2(2 * n));
    const re = new Float64Array(N), im = new Float64Array(N);
    for (let i = 0; i < n; i++) re[i] = fr[i] - m;
    const cs = new Float64Array(n + 1); for (let i = 0; i < n; i++) cs[i + 1] = cs[i] + re[i] * re[i];
    fft(re, im, false);
    for (let i = 0; i < N; i++) { re[i] = re[i] * re[i] + im[i] * im[i]; im[i] = 0; }
    fft(re, im, true);
    const cm = new Float64Array(tauMax + 1); cm[0] = 1;
    let run = 0;
    for (let t = 1; t <= tauMax; t++) {
      const d = (cs[n - t] - cs[0]) + (cs[n] - cs[t]) - 2 * re[t];
      run += d; cm[t] = d * t / Math.max(run, 1e-12);
    }
    let mn = Infinity; for (let t = tauMin; t < tauMax; t++) mn = Math.min(mn, cm[t]);
    const th = Math.max(0.15, mn + 0.08);
    let i = -1;
    for (let t = tauMin; t < tauMax; t++) if (cm[t] < th) { i = t; break; }
    if (i >= 0) { while (i + 1 < tauMax && cm[i + 1] < cm[i]) i++; }
    else { i = tauMin; for (let t = tauMin; t < tauMax; t++) if (cm[t] < cm[i]) i = t; }
    let tau = i; const ap = cm[tau];
    if (tau >= 1 && tau < tauMax - 1) { const a = cm[tau - 1], b = cm[tau], c = cm[tau + 1], den = a - 2 * b + c; if (Math.abs(den) > 1e-12) tau = tau + 0.5 * (a - c) / den; }
    return [fs / tau, ap];
  }

  function harmAmp(sp, df, f, w) {
    let mx = -120, lo = Math.floor((f - w) / df) + 1, hi = Math.ceil((f + w) / df) - 1;
    lo = Math.max(lo, 0); hi = Math.min(hi, sp.length - 1);
    for (let i = lo; i <= hi; i++) { const fr = i * df; if (fr > f - w && fr < f + w && sp[i] > mx) mx = sp[i]; }
    return mx;
  }

  function cpp(fr, fs) {
    const N = 4096, w = hanning(fr.length);
    const sp = specDb(fr, w, N);
    // irfft(sp): 대칭 실수 스펙트럼의 역변환
    const re = new Float64Array(N), im = new Float64Array(N);
    for (let i = 0; i <= N / 2; i++) { re[i] = sp[i]; if (i > 0 && i < N / 2) re[N - i] = sp[i]; }
    fft(re, im, true);
    const lo = 1 / FMAX, hi = 1 / FMIN, qq = [], cc = [];
    for (let k = 0; k < N; k++) { const q = k / fs; if (q >= lo && q <= hi) { qq.push(q); cc.push(re[k]); } }
    let kb = 0; for (let k = 1; k < cc.length; k++) if (cc[k] > cc[kb]) kb = k;
    const [a, b] = polyfit1(qq, cc);
    return (cc[kb] - (a * qq[kb] + b)) * 10;
  }

  function frameFeatures(x, fs, onProgress) {
    fs = fs || FS;
    const hop = Math.floor(HOP * fs), win = Math.floor(WIN * fs);
    const nfr = Math.max(0, Math.floor((x.length - win) / hop));
    const out = {}; for (const k of ["f0", "db", "hnr", "h1h2", "cpp", "tilt", "ap", "t"]) out[k] = new Float64Array(nfr);
    for (let i = 0; i < nfr; i++) out.t[i] = (i * hop + win / 2) / fs;
    if (!nfr) return out;
    for (let i = 0; i < nfr; i++) { let s = 0; const o = i * hop; for (let j = 0; j < win; j++) s += x[o + j] * x[o + j]; out.db[i] = 20 * Math.log10(Math.sqrt(s / win) + 1e-9); }
    const floor = percentile(out.db, 95) - 35;
    const hw = hanning(win), NF = 8192, df = fs / NF;
    const fr = new Float64Array(win);
    for (let i = 0; i < nfr; i++) {
      if (onProgress && i % 50 === 0) onProgress(i / nfr);
      if (out.db[i] < floor) continue;
      const o = i * hop; for (let j = 0; j < win; j++) fr[j] = x[o + j];
      const [f0, ap] = yin(fr, fs);
      out.ap[i] = ap;
      if (ap > 0.35) continue;
      out.f0[i] = f0;
      const r = Math.max(1e-4, Math.min(0.9999, 1 - ap));
      out.hnr[i] = 10 * Math.log10(r / (1 - r));
      const sp = specDb(fr, hw, NF);
      out.h1h2[i] = harmAmp(sp, df, f0, f0 * 0.2) - harmAmp(sp, df, 2 * f0, f0 * 0.2);
      let lo = 0, hi = 0;
      for (let k = 0; k < sp.length; k++) { const f = k * df, p = Math.pow(10, sp[k] / 10); if (f > 50 && f < 1000) lo += p; else if (f >= 1000 && f < 5000) hi += p; }
      out.tilt[i] = 10 * Math.log10(hi / lo + 1e-12);
      out.cpp[i] = cpp(fr, fs);
    }
    const f = out.f0;
    const v = Array.from(f, q => q > 0);
    for (let i = 1; i < nfr - 1; i++) if (v[i] && !v[i - 1] && !v[i + 1]) f[i] = 0;
    for (let i = 2; i < nfr; i++) if (f[i] > 0 && f[i - 1] > 0) { const r = f[i] / f[i - 1]; if (r > 1.8 && r < 2.2) f[i] /= 2; else if (r > 0.45 && r < 0.55) f[i] *= 2; }
    return out;
  }

  const FEATS = ["f0", "db", "hnr", "h1h2", "cpp", "tilt"];
  function summarize(feat, i0, i1) {
    i0 = i0 || 0; i1 = i1 == null ? feat.f0.length : i1;
    const o = {}; const idx = []; for (let i = i0; i < i1; i++) if (feat.f0[i] > 0) idx.push(i);
    if (!idx.length) return null;
    for (const k of FEATS) o[k] = median(idx.map(i => feat[k][i]));
    return o;
  }

  function notes(feat, minDur, jump) {
    minDur = minDur || 0.15; jump = jump || 1.2;
    const f = feat.f0, n = f.length, out = [], minLen = Math.floor(minDur / HOP);
    const medR = (a, b) => { const s = []; for (let i = a; i < b; i++) s.push(f[i]); return median(s); };
    let i = 0;
    while (i < n) {
      if (!(f[i] > 0)) { i++; continue; }
      let j = i; while (j + 1 < n && f[j + 1] > 0) j++;
      let seg = i, k = i + 1;
      while (k <= j) {
        const a = medR(Math.max(seg, k - 5), k), b = medR(k, Math.min(j + 1, k + 5));
        if (Math.abs(12 * Math.log2(b / a)) > jump && k - seg >= minLen) { out.push([seg, k]); seg = k; k += 5; } else k++;
      }
      if (j + 1 - seg >= minLen) out.push([seg, j + 1]);
      i = j + 1;
    }
    return out;
  }

  // 성대 변위 영점 교차로 음높이 (시뮬레이션용)
  function f0At(x1, fs, n, win) {
    const h = Math.floor((win || 0.045) * fs / 2), a = Math.max(0, n - h), b = Math.min(x1.length, n + h);
    if (b - a < 64) return 0;
    let m = 0; for (let i = a; i < b; i++) m += x1[i]; m /= (b - a);
    let s = 0; for (let i = a; i < b; i++) s += (x1[i] - m) ** 2; if (Math.sqrt(s / (b - a)) < 2e-3) return 0;
    const ts = [];
    for (let i = a; i < b - 1; i++) { const p = x1[i] - m, q = x1[i + 1] - m; if (p < 0 && q >= 0) ts.push(i + p / (p - q)); }
    if (ts.length < 3) return 0;
    const per = []; for (let i = 1; i < ts.length; i++) per.push(ts[i] - ts[i - 1]);
    const md = median(per), good = per.filter(p => Math.abs(p - md) < 0.3 * md);
    return good.length ? fs / mean(good) : 0;
  }

  // ---------- 역추정 ----------
  const SCALE = { hnr: 4, h1h2: 3, cpp: 3, tilt: 4, dbrel: 5 };
  const CT_MAX = 1.4;
  function qFactor(ct, ta, lca, ps, base) {
    const e = strain(ct, ta, lca);
    const q = (base == null ? 1 : base) * 0.85 * Math.exp(1.7 * e) * (1 + 0.45 * ta);
    return q * (1 + 0.01 * Math.max(Math.min(ps, 40) - 9, -9));
  }
  function f0Model(ct, ta, lca, ps, base, c) {
    const f = [1, ct, ta, lca, ps, ct * ct, ta * ct, Math.sqrt(Math.max(ps, 0))];
    let s = 0; for (let i = 0; i < 8; i++) s += f[i] * c[i];
    return qFactor(ct, ta, lca, ps, base) * Math.exp(s);
  }
  function ctForF0(f0, ta, lca, ps, base, c) {
    let lo = 0, hi = CT_MAX;
    const f0lo = f0Model(lo, ta, lca, ps, base, c);
    if (f0 <= f0lo) return [0, f0 >= f0lo * 0.97];
    if (f0 >= f0Model(hi, ta, lca, ps, base, c)) return [hi, false];
    for (let i = 0; i < 30; i++) { const mid = 0.5 * (lo + hi); if (f0Model(mid, ta, lca, ps, base, c) < f0) lo = mid; else hi = mid; }
    const ct = 0.5 * (lo + hi); return [ct, ct <= 1];
  }

  function Inverter(table) {
    const cols = table.cols, ci = {}; cols.forEach((c, i) => (ci[c] = i));
    const rows = table.rows, n = rows.length;
    const col = k => Float64Array.from(rows, r => r[ci[k]]);
    this.P = ["ct", "ta", "lca", "ps", "base"].map(col);
    this.X = {}; for (const k of FEATS) this.X[k] = col(k);
    this.dbrel = col("dbrel"); this.coef = table.coef; this.n = n;
  }
  Inverter.prototype.estimateBase = function (medF0, lowF0) {
    const c = this.coef;
    let b = medF0 / f0Model(NEUTRAL.ct, NEUTRAL.ta, NEUTRAL.lca, NEUTRAL.ps, 1, c);
    if (lowF0) {
      let top = 0;
      for (const ta of [0, 0.5, 1]) for (const lca of [0.4, 0.6, 0.8]) for (const ps of [5, 10, 15, 20]) top = Math.max(top, f0Model(0, ta, lca, ps, 1, c));
      b = Math.min(b, 0.97 * lowF0 / top);
    }
    return Math.min(2.6, Math.max(0.45, b));
  };
  Inverter.prototype.fitNote = function (s, base, dbRel) {
    const X = this.X, n = this.n, d2 = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      let d = (12 * Math.log2(X.f0[i] / s.f0)) ** 2;
      d += ((X.hnr[i] - s.hnr) / SCALE.hnr) ** 2 + ((X.h1h2[i] - s.h1h2) / SCALE.h1h2) ** 2 + ((X.cpp[i] - s.cpp) / SCALE.cpp) ** 2 + ((X.tilt[i] - s.tilt) / SCALE.tilt) ** 2;
      d += ((this.dbrel[i] - dbRel) / SCALE.dbrel) ** 2;
      d2[i] = d;
    }
    const idx = Array.from({ length: n }, (_, i) => i).sort((a, b) => d2[a] - d2[b]).slice(0, 10);
    let w = idx.map(i => Math.exp(-(d2[i] - d2[idx[0]]) / 2)); const ws = w.reduce((a, b) => a + b, 0); w = w.map(v => v / ws);
    let ta = 0, lca = 0, ps = 0;
    idx.forEach((i, k) => { ta += this.P[1][i] * w[k]; lca += this.P[2][i] * w[k]; ps += this.P[3][i] * w[k]; });
    const [ct, inRange] = ctForF0(s.f0, ta, lca, ps, base, this.coef);
    return { ct: Math.min(ct, 1), ta, lca, ps, fit_err: Math.sqrt(d2[idx[0]] / 6), in_range: inRange };
  };

  // ---------- 진단 ----------
  const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
  const semis = f => 12 * Math.log2(f / 440) + 69;
  function noteName(f) { const m = Math.round(semis(f)); return NOTE_NAMES[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1); }

  const ISSUES = {
    breathy: { title: "성대 사이로 바람이 새요", muscle: "lca",
      why: "성대를 가운데로 모으는 외측윤상피열근이 약하게 쓰여서, 진동하는 동안에도 성대 뒤쪽 틈으로 숨이 빠져나가요. 소리로 바뀌지 못한 숨이 쉰 듯한 바람 소리가 되고, 숨도 빨리 떨어져요.",
      fix: "성대를 조금 더 붙이기 (외측윤상피열근 ↑)",
      drill: "'음~' 허밍으로 시작해서 입만 열어 '아'로 바꾸기. 또는 아주 가볍게 '앗' 하고 짧게 끊어 내기를 10번. 성대가 붙는 감각을 먼저 찾아요." },
    pressed: { title: "성대를 너무 세게 눌러요", muscle: "lca",
      why: "성대를 모으는 힘(외측윤상피열근)과 두껍게 하는 힘(갑상피열근)이 과해서, 성대가 서로 꽉 눌린 채 떨려요. 소리가 딱딱하고 목이 쉽게 피곤해져요.",
      fix: "누르는 힘 풀기 (외측윤상피열근·갑상피열근 ↓, 폐압 조금 ↓)",
      drill: "한숨 쉬듯 'ha~' 로 부드럽게 시작하기. 빨대를 물고 '우~' 소리로 음계 오르내리기(빨대 발성)로 누르는 습관을 풀어요." },
    pushing: { title: "고음을 숨으로 밀어 올려요", muscle: "ps",
      why: "음이 올라갈수록 폐압(숨이 미는 힘)이 같이 크게 올라가요. 음높이는 윤상갑상근이 성대를 늘여서 만들어야 하는데, 숨으로 밀어 올리면 소리만 커지고 목에 힘이 들어가요.",
      fix: "숨 세기는 고정, 음높이는 성대 늘이기로 (폐압 ↓, 윤상갑상근 ↑)",
      drill: "작은 소리로 '우~' 사이렌을 낮은 음에서 높은 음까지. 소리 크기를 일정하게 둔 채 음만 올리는 연습을 해요." },
    heavy_high: { title: "고음에서도 성대를 두껍게 끌고 가요", muscle: "ta",
      why: "높은 음에서도 갑상피열근(성대를 두껍게)을 계속 강하게 써서, 늘이는 근육(윤상갑상근)과 서로 당기고 있어요. 고음이 무겁고, 음이 뒤집히거나 목이 조이기 쉬워요.",
      fix: "올라갈수록 성대를 얇고 가볍게 (갑상피열근 ↓)",
      drill: "'응(ng)' 소리로 사이렌을 하며 고음으로 갈수록 소리를 가볍게 줄여요. 큰 소리 대신 작은 소리로 고음을 먼저 익혀요." },
    unstable: { title: "음이 흔들려요", muscle: "ps",
      why: "한 음을 유지하는 동안 음높이가 불규칙하게 흔들려요. 숨이 일정하게 나가지 않거나 근육끼리 균형이 안 맞을 때 생겨요.",
      fix: "숨을 일정하게, 음은 고정 (폐압 안정)",
      drill: "튜너를 보면서 편한 음 하나를 5초간 일정하게 유지하기. 크기를 바꾸지 말고 바늘이 가운데 머물게 해요." },
    fading: { title: "프레이즈 끝에서 힘이 빠져요", muscle: "ps",
      why: "한 숨으로 부르는 구간의 끝에서 소리가 크게 작아져요. 폐압이 끝까지 유지되지 않고 먼저 무너져요.",
      fix: "프레이즈 끝까지 폐압 유지",
      drill: "'스~' 소리를 20초간 같은 세기로 내쉬기. 노래할 때도 마지막 음까지 같은 세기를 유지해 봐요." },
  };
  const ORDER = ["pushing", "heavy_high", "pressed", "breathy", "fading", "unstable"];

  function pitchStability(f0) {
    const md = median(f0), c = Array.from(f0, v => 1200 * Math.log2(v / md));
    const k = Math.max(3, Math.floor(0.12 / HOP) | 1), sm = smooth(c, k);
    const res = c.map((v, i) => v - sm[i]), n = res.length;
    const sd = std(res);
    if (n < 16) return [sd, false];
    const w = hanning(n), half = Math.floor(n / 2);
    let band = 0, all = 0;
    for (let q = 1; q <= half; q++) {
      let re = 0, im = 0; for (let i = 0; i < n; i++) { const a = -2 * Math.PI * q * i / n; re += res[i] * w[i] * Math.cos(a); im += res[i] * w[i] * Math.sin(a); }
      const p = re * re + im * im, fr = q / (n * HOP);
      all += p; if (fr >= 4 && fr <= 7.5) band += p;
    }
    const vib = band / (all + 1e-12) > 0.5 && sd * 1.41 > 15 && sd * 1.41 < 130;
    return [sd, vib];
  }

  function diagnose(nts, phrases, feat) {
    const dur = nts.map(n => n.dur), total = dur.reduce((a, b) => a + b, 0);
    const P = {}; for (const k of ["ct", "ta", "lca", "ps"]) P[k] = nts.map(n => n.fit[k]);
    const st = nts.map(n => semis(n.f0)), db = nts.map(n => n.db);
    const flags = nts.map(() => new Set()), found = {};
    const durOf = m => m.reduce((s, on, i) => s + (on ? dur[i] : 0), 0);
    const lcaAvg = wavg(P.lca, dur);

    let m = P.lca.map(v => v < 0.3);
    if (durOf(m) / total >= 0.25) {
      found.breathy = { severity: durOf(m) / total, evidence: `바람 섞인 음 ${Math.round(100 * durOf(m) / total)}% · 성대 모음 추정 ${lcaAvg.toFixed(2)} (권장 0.45~0.7)` };
      m.forEach((on, i) => on && flags[i].add("breathy"));
    }
    m = P.lca.map((v, i) => v > 0.75 || (P.ta[i] > 0.75 && P.ps[i] > 15));
    if (durOf(m) / total >= 0.25) {
      found.pressed = { severity: durOf(m) / total, evidence: `눌린 음 ${Math.round(100 * durOf(m) / total)}% · 성대 모음 추정 ${lcaAvg.toFixed(2)} (권장 0.45~0.7)` };
      m.forEach((on, i) => on && flags[i].add("pressed"));
    }
    let psSlope = null;
    if (nts.length >= 4 && Math.max(...st) - Math.min(...st) >= 4) {
      const w = dur.map(Math.sqrt);
      const aPs = polyfit1(st, P.ps, w)[0], aDb = polyfit1(st, db, w)[0];
      psSlope = aPs;
      const p75 = percentile(st, 75), hi = st.map(s => s >= p75);
      const hiPs = mean(P.ps.filter((_, i) => hi[i]));
      if (aPs > 0.85 && hiPs >= 15) {
        const sev = Math.min(1, Math.max(0.2, Math.max(aPs / 1.5, aDb / 2.5)));
        found.pushing = { severity: sev, evidence: `반음 올라갈 때마다 폐압 +${aPs.toFixed(1)} cmH₂O, 크기 +${aDb.toFixed(1)} dB · 고음 폐압 ${Math.round(hiPs)} cmH₂O` };
        const mps = median(P.ps);
        hi.forEach((on, i) => on && P.ps[i] > mps && flags[i].add("pushing"));
      }
      const thr = Math.max(p75, median(st) + 4), high = st.map(s => s >= thr);
      if (high.some(Boolean)) {
        const taHi = mean(P.ta.filter((_, i) => high[i]));
        if (taHi > 0.6) {
          const stHi = mean(st.filter((_, i) => high[i]));
          found.heavy_high = { severity: Math.min(1, Math.max(0.2, (taHi - 0.5) * 2)), evidence: `고음(${noteName(440 * 2 ** ((stHi - 69) / 12))} 근처)에서 갑상피열근 추정 ${taHi.toFixed(2)} (권장 0.5 이하)` };
          high.forEach((on, i) => on && P.ta[i] > 0.6 && flags[i].add("heavy_high"));
        }
      }
    }
    const devs = [];
    nts.forEach((n, i) => {
      if (n.dur >= 0.4) {
        const f = Array.from(feat.f0.subarray(n.i0, n.i1)).filter(v => v > 0);
        if (f.length > 10) { const [s, vib] = pitchStability(f); n.vibrato = vib; n.wobble = s; if (!vib) devs.push([i, s]); }
      }
    });
    let wobble = null;
    if (devs.length) {
      const md = median(devs.map(d => d[1])); wobble = md;
      if (md > 18) {
        found.unstable = { severity: Math.min(1, Math.max(0.2, (md - 12) / 30)), evidence: `긴 음 유지할 때 흔들림 ±${Math.round(md)} cent (좋음: ±12 이하)` };
        devs.forEach(([i, s]) => s > 18 && flags[i].add("unstable"));
      }
    }
    const drops = [];
    for (const p of phrases) {
      if (p.dur < 1) continue;
      const tail = Math.floor(0.25 / HOP), d = [], f = [];
      for (let i = p.i0; i < p.i1 - tail; i++) if (feat.f0[i] > 0) { d.push(feat.db[i]); f.push(feat.f0[i]); }
      if (d.length > 20) {
        const n = d.length;
        const stDrop = 12 * Math.log2(median(f.slice(0, n >> 1)) / median(f.slice(Math.floor(n * 0.75))));
        if (stDrop <= 3) drops.push([p, median(d.slice(Math.floor(n * 0.75))) - median(d.slice(0, n >> 1))]);
      }
    }
    if (drops.length) {
      const bad = drops.filter(([, x]) => x < -6);
      if (bad.length / drops.length >= 0.4) {
        found.fading = { severity: Math.min(1, Math.max(0.2, bad.length / drops.length)), evidence: `프레이즈 ${drops.length}개 중 ${bad.length}개가 끝에서 평균 ${Math.round(-median(bad.map(b => b[1])))} dB 작아짐` };
        for (const [p] of bad) nts.forEach((n, i) => { if (n.t0 >= p.t0 + 0.75 * p.dur && n.t1 <= p.t1 + 0.01) flags[i].add("fading"); });
      }
    }
    const issues = ORDER.filter(k => found[k]).map(k => Object.assign({ id: k }, ISSUES[k], found[k]));
    issues.sort((a, b) => b.severity - a.severity);
    return { issues, flags: flags.map(s => Array.from(s).sort()), psSlope, wobble };
  }

  function correct(fit, ids, psMed) {
    const c = Object.assign({}, fit);
    if (ids.has("breathy")) c.lca = Math.max(c.lca, 0.55);
    if (ids.has("pressed")) { c.lca = Math.min(c.lca, 0.7); c.ta = Math.min(c.ta, 0.55); c.ps = Math.min(c.ps, 13); }
    if (ids.has("pushing")) c.ps = Math.min(15, psMed + 0.3 * (c.ps - psMed));
    if (ids.has("heavy_high") && fit.ct > 0.45) c.ta = Math.min(c.ta, Math.max(0.15, 0.5 - 0.6 * (fit.ct - 0.45)));
    c.lca = Math.min(0.8, Math.max(0.4, c.lca));
    c.ps = Math.min(20, Math.max(5, c.ps));
    return c;
  }
  function overallScore(issues) {
    const w = { pushing: 22, heavy_high: 18, pressed: 20, breathy: 18, fading: 12, unstable: 12 };
    let s = 100; for (const it of issues) s -= w[it.id] * (0.5 + 0.5 * it.severity);
    return Math.round(Math.max(30, s));
  }

  // ---------- 분석 전체 ----------
  const BREATH_GAP = 0.12, PHRASE_GAP = 0.25;
  function phrasesOf(feat) {
    const f = feat.f0, n = f.length, out = [], gap = Math.floor(PHRASE_GAP / HOP);
    let i = 0;
    while (i < n) {
      if (!(f[i] > 0)) { i++; continue; }
      let j = i, last = i;
      while (j < n && (f[j] > 0 || j - last <= gap)) { if (f[j] > 0) last = j; j++; }
      out.push({ i0: i, i1: last + 1, t0: i * HOP, t1: (last + 1) * HOP, dur: (last + 1 - i) * HOP });
      i = last + 1;
    }
    return out;
  }

  function buildTracks(feat, nts, which, base, inv, f0Target) {
    const n = feat.f0.length, f0 = f0Target || feat.f0;
    const out = { ct: new Float64Array(n), ta: new Float64Array(n), lca: new Float64Array(n), ps: new Float64Array(n) };
    const owner = new Int32Array(n).fill(-1);
    nts.forEach((nt, i) => { for (let k = nt.i0; k < nt.i1; k++) owner[k] = i; });
    let last = -1;
    for (let k = 0; k < n; k++) { if (owner[k] >= 0) last = owner[k]; else if (last >= 0 && f0[k] > 0) owner[k] = last; }
    const idx = [];
    for (let k = 0; k < n; k++) if (owner[k] >= 0) { const p = nts[owner[k]][which]; out.ta[k] = p.ta; out.lca[k] = p.lca; out.ps[k] = p.ps; idx.push(k); }
    if (!idx.length) return out;
    const fill = arr => { const v = idx.map(k => arr[k]); const r = new Float64Array(n); for (let k = 0; k < n; k++) r[k] = interp(k, idx, v); return r; };
    out.ta = fill(out.ta); out.lca = fill(out.lca); const ps = fill(out.ps);
    let k = 0;
    while (k < n) {
      if (owner[k] >= 0) { k++; continue; }
      let j = k; while (j < n && owner[j] < 0) j++;
      if ((j - k) * HOP > BREATH_GAP || k === 0 || j === n) for (let q = k; q < j; q++) ps[q] = 0;
      k = j;
    }
    out.ps = smooth(ps, 5);
    const ct = new Float64Array(n), have = [];
    for (let q = 0; q < n; q++) if (f0[q] > 0 && owner[q] >= 0) { ct[q] = ctForF0(f0[q], out.ta[q], out.lca[q], Math.max(out.ps[q], 3), base, inv.coef)[0]; have.push(q); }
    if (have.length) { const v = have.map(q => ct[q]); for (let q = 0; q < n; q++) ct[q] = interp(q, have, v); }
    out.ct = smooth(ct, 3);
    return out;
  }

  function controlsFrom(t, tr) {
    const dur = t[t.length - 1], nb = Math.ceil(dur * FS / BLOCK), c = {};
    for (const p of ["ct", "ta", "lca", "ps"]) { c[p] = new Float64Array(nb); for (let b = 0; b < nb; b++) c[p][b] = interp(b * BLOCK / FS, t, tr[p]); }
    c.vib = new Float64Array(nb);
    return c;
  }

  function synthTracks(t, tr0, base, f0Target, inv, diam, iters, seed) {
    iters = iters == null ? 2 : iters;
    const tr = {}; for (const k in tr0) tr[k] = Float64Array.from(tr0[k]);
    for (let it = 0; ; it++) {
      const ctrl = controlsFrom(t, tr);
      const sim = synthesize(ctrl, base, seed || 5, diam);
      if (it === iters) return { sim, tracks: tr };
      const err = new Float64Array(t.length);
      for (let i = 0; i < t.length; i++) {
        const meas = f0At(sim.x1, FS, Math.min(Math.floor(t[i] * FS), sim.x1.length - 1));
        if (meas > 0 && f0Target[i] > 0) err[i] = Math.max(-0.5, Math.min(0.5, Math.log(f0Target[i] / meas)));
      }
      const es = smooth(err, 7), c = inv.coef;
      for (let i = 0; i < t.length; i++) {
        if (!(f0Target[i] > 0)) continue;
        const slope = 1.02 + c[1] + 2 * c[5] * tr.ct[i] + c[6] * tr.ta[i];
        tr.ct[i] = Math.min(CT_MAX, Math.max(0, tr.ct[i] + es[i] / Math.max(slope, 0.5)));
      }
    }
  }

  // 구간별(저음·중간·고음) 요약
  function zones(nts) {
    if (nts.length < 3) return null;
    const st = nts.map(n => semis(n.f0)), lo = percentile(st, 33.3), hi = percentile(st, 66.7);
    const groups = [[], [], []];
    nts.forEach((n, i) => groups[st[i] < lo ? 0 : st[i] < hi ? 1 : 2].push(n));
    return groups.map(g => {
      if (!g.length) return null;
      const w = g.map(n => n.dur), o = { count: g.length };
      for (const k of ["ct", "ta", "lca", "ps"]) o[k] = wavg(g.map(n => n.fit[k]), w);
      o.lo = noteName(Math.min(...g.map(n => n.f0))); o.hi = noteName(Math.max(...g.map(n => n.f0)));
      o.flags = Array.from(new Set([].concat(...g.map(n => n.flags))));
      return o;
    });
  }

  function analyze(x, inv, opts) {
    opts = opts || {};
    const prog = opts.onProgress || (() => {});
    const vowel = opts.vowel || "a", diam = diameter(vowel);
    prog("특징 추출", 0);
    const feat = frameFeatures(x, FS, p => prog("특징 추출", p));
    const voiced = []; for (let i = 0; i < feat.f0.length; i++) if (feat.f0[i] > 0) voiced.push(feat.f0[i]);
    if (voiced.length < 30) throw new Error("목소리(유성음)를 거의 찾지 못했어요. 조용한 곳에서 노래나 '아~' 소리를 녹음해 주세요.");
    prog("근육 역추정", 0);
    const base = inv.estimateBase(median(voiced), percentile(voiced, 2));
    const dbv = []; for (let i = 0; i < feat.f0.length; i++) if (feat.f0[i] > 0) dbv.push(feat.db[i]);
    const dbMed = median(dbv);
    const nts = [];
    for (const [i0, i1] of notes(feat)) {
      const s = summarize(feat, i0, i1); if (!s) continue;
      nts.push(Object.assign({ i0, i1, t0: i0 * HOP, t1: i1 * HOP, dur: (i1 - i0) * HOP }, s, { fit: inv.fitNote(s, base, s.db - dbMed) }));
    }
    if (!nts.length) throw new Error("또렷한 음을 찾지 못했어요. 한 음을 0.2초 이상 유지해 주세요.");
    const phrases = phrasesOf(feat);
    const dg = diagnose(nts, phrases, feat);
    const ids = new Set(dg.issues.map(i => i.id));
    const psMed = median(nts.map(n => n.fit.ps));
    nts.forEach((n, i) => {
      n.flags = dg.flags[i];
      const local = new Set(n.flags); if (ids.has("pushing")) local.add("pushing");
      if (ids.has("breathy") && n.fit.lca < 0.4) local.add("breathy");
      n.fixed = local.size ? correct(n.fit, local, psMed) : Object.assign({}, n.fit);
      n.note = noteName(n.f0);
    });
    if (ids.has("fading")) for (const p of phrases) {
      const inside = nts.filter(n => n.t0 >= p.t0 - 1e-6 && n.t1 <= p.t1 + 1e-6);
      if (inside.length >= 2) {
        const keep = median(inside.slice(0, Math.max(1, inside.length >> 1)).map(n => n.fixed.ps));
        for (const n of inside.slice(inside.length >> 1)) n.fixed.ps = Math.max(n.fixed.ps, keep * 0.95);
      }
    }
    const f0Fix = Float64Array.from(feat.f0);
    if (ids.has("unstable")) for (const n of nts) {
      if (n.vibrato) continue;
      const pos = []; for (let i = n.i0; i < n.i1; i++) if (f0Fix[i] > 0) pos.push(i);
      if (pos.length > 5) {
        const md = median(pos.map(i => f0Fix[i])), c = smooth(pos.map(i => 1200 * Math.log2(f0Fix[i] / md)), 15);
        pos.forEach((i, k) => (f0Fix[i] = md * 2 ** (c[k] / 1200)));
      }
    }
    const trFit = buildTracks(feat, nts, "fit", base, inv);
    const trFix = buildTracks(feat, nts, "fixed", base, inv, f0Fix);
    prog("내 소리 재현 합성", 0);
    const simFit = synthTracks(feat.t, trFit, base, feat.f0, inv, diam, opts.iters == null ? 1 : opts.iters, 5);
    prog("교정된 소리 합성", 0);
    const simFix = synthTracks(feat.t, trFix, base, f0Fix, inv, diam, opts.iters == null ? 1 : opts.iters, 5);
    const st = voiced.map(semis);
    const w = nts.map(n => n.dur), avg = {}, avgFix = {};
    for (const k of ["ct", "ta", "lca", "ps"]) { avg[k] = wavg(nts.map(n => n.fit[k]), w); avgFix[k] = wavg(nts.map(n => n.fixed[k]), w); }
    return {
      feat, notes: nts, phrases, issues: dg.issues, score: overallScore(dg.issues), base,
      psSlope: dg.psSlope, wobble: dg.wobble,
      range: [noteName(440 * 2 ** ((percentile(st, 5) - 69) / 12)), noteName(440 * 2 ** ((percentile(st, 95) - 69) / 12))],
      medianNote: noteName(median(voiced)), avg, avgFix, zones: zones(nts),
      tracksFit: simFit.tracks, tracksFix: simFix.tracks, f0Fix,
      simFit: Object.assign(simFit.sim, { audio: normalize(simFit.sim.audio, 0.8) }),
      simFix: Object.assign(simFix.sim, { audio: normalize(simFix.sim.audio, 0.8) }),
    };
  }

  // 예시 목소리 (정답을 아는 합성음): 음계를 오르내리며 고음에서 숨으로 미는 습관
  function demoVoice(style) {
    style = style || "pushing";
    const CT = [0.15, 0.3, 0.45, 0.6, 0.75, 0.85, 0.7, 0.5, 0.3, 0.15];
    const keys = [[0, { ct: CT[0], ta: 0.35, lca: 0.55, ps: 0 }]];
    let t = 0.3;
    CT.forEach((ct, i) => {
      const hi = (ct - 0.15) / 0.7, p = { ct, ta: 0.35, lca: 0.55, ps: 9 };
      if (style === "pushing") { p.ps = 8 + 16 * hi; p.ta = 0.35 + 0.6 * hi; }
      if (style === "breathy") p.lca = 0.12;
      if (style === "pressed") { p.lca = 0.95; p.ta = 0.85; p.ps = 17; }
      if (i === 5) { keys.push([t - 0.05, Object.assign({}, keys[keys.length - 1][1], { ps: 0 })]); t += 0.4; }
      keys.push([t, Object.assign({}, p, (i === 0 || i === 5) ? { ps: 0 } : {})]);
      keys.push([t + 0.12, p]); keys.push([t + 0.62, p]);
      t += 0.7;
    });
    keys.push([t, Object.assign({}, keys[keys.length - 1][1], { ps: 0 })]);
    const dur = t + 0.4, nb = Math.ceil(dur * FS / BLOCK), c = { vib: new Float64Array(nb) };
    const kt = keys.map(k => k[0]);
    for (const p of ["ct", "ta", "lca", "ps"]) { const kv = keys.map(k => k[1][p]); c[p] = new Float64Array(nb); for (let b = 0; b < nb; b++) c[p][b] = interp(b * BLOCK / FS, kt, kv); }
    const sim = synthesize(c, 1.3, 11, diameter("a"));
    return normalize(sim.audio, 0.8);
  }

  // 실험실: 근육 값 고정으로 짧게 합성 + 측정
  function labSynth(p, dur) {
    dur = dur || 1.2;
    const nb = Math.ceil(dur * FS / BLOCK), c = {};
    const att = Math.floor(0.04 * FS / BLOCK);
    for (const k of ["ct", "ta", "lca"]) c[k] = new Float64Array(nb).fill(p[k]);
    c.ps = new Float64Array(nb); for (let b = 0; b < nb; b++) c.ps[b] = p.ps * Math.min(1, b / att);
    c.vib = new Float64Array(nb).fill(p.vib || 0);
    const sim = synthesize(c, p.base || 1.3, 7, diameter(p.vowel || "a"));
    const skip = Math.floor(0.25 * FS);
    const feat = frameFeatures(sim.audio.subarray(skip), FS);
    const s = summarize(feat);
    const fp = foldParams(p.ct, p.ta, p.lca, p.ps, p.base || 1.3);
    return { sim, summary: s, fold: fp, rawPeak: Math.max(...sim.audio.subarray(skip).map(Math.abs)) };
  }

  // 스펙트로그램 (0~fmax, dB 정규화 0..1), cols 개 열
  function spectrogram(x, fs, colsPerSec, rows, fmax) {
    const N = 2048, hop = fs / colsPerSec, cols = Math.max(1, Math.floor(x.length / hop));
    const w = hanning(N), nbin = Math.floor(fmax / (fs / N));
    const out = new Float32Array(cols * rows), tmp = new Float64Array(N);
    let top = -Infinity; const all = new Float32Array(cols * nbin);
    for (let c = 0; c < cols; c++) {
      const o = Math.floor(c * hop) - N / 2;
      for (let i = 0; i < N; i++) { const j = o + i; tmp[i] = j >= 0 && j < x.length ? x[j] : 0; }
      const re = new Float64Array(N), im = new Float64Array(N);
      for (let i = 0; i < N; i++) re[i] = tmp[i] * w[i];
      fft(re, im, false);
      for (let b = 0; b < nbin; b++) { const v = 10 * Math.log10(re[b] * re[b] + im[b] * im[b] + 1e-12); all[c * nbin + b] = v; }
    }
    top = percentile(all.filter((_, i) => i % 7 === 0), 99.7);
    const dyn = 60;
    for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) {
      const fb = (r / (rows - 1)) * (nbin - 1), b0 = Math.floor(fb), b1 = Math.min(nbin - 1, b0 + 1), a = fb - b0;
      const v = all[c * nbin + b0] * (1 - a) + all[c * nbin + b1] * a;
      out[c * rows + r] = Math.min(1, Math.max(0, (v - (top - dyn)) / dyn));
    }
    return { data: out, cols, rows, fmax, colsPerSec };
  }

  const API = { FS, BLOCK, HOP, NEUTRAL, VOWELS, ISSUES, foldParams, diameter, synthesize, normalize, fft, specDb, hanning,
    frameFeatures, summarize, notes, f0At, Inverter, analyze, demoVoice, labSynth, spectrogram, noteName, median, percentile, interp };
  G.VS = API;
  if (typeof module !== "undefined" && module.exports) module.exports = API;

  // ---------- Worker ----------
  if (typeof WorkerGlobalScope !== "undefined" && G instanceof WorkerGlobalScope) {
    let inv = null;
    G.onmessage = e => {
      const m = e.data;
      try {
        if (m.cmd === "table") { inv = new Inverter(m.table); G.postMessage({ id: m.id, ok: true }); return; }
        if (m.cmd === "demo") { const a = demoVoice(m.style); G.postMessage({ id: m.id, audio: a }, [a.buffer]); return; }
        if (m.cmd === "lab") { const r = labSynth(m.params, m.dur); G.postMessage({ id: m.id, result: r }); return; }
        if (m.cmd === "analyze") {
          const r = analyze(m.audio, inv, { vowel: m.vowel, onProgress: (stage, p) => G.postMessage({ id: m.id, progress: { stage, p } }) });
          r.spec = spectrogram(m.audio, FS, 100, 160, 5000);
          G.postMessage({ id: m.id, result: r });
        }
      } catch (err) { G.postMessage({ id: m.id, error: String(err && err.message || err) }); }
    };
  }
})(typeof self !== "undefined" ? self : typeof globalThis !== "undefined" ? globalThis : this);
