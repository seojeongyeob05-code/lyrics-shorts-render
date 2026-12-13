/* 발성 물리 스튜디오 화면: 입력 → 분석(Worker) → 계기판·보고서 · 실험실 */
{
const $ = id => document.getElementById(id);
const VS = window.VS, FS = VS.FS;
const S = { inv: null, res: null, orig: null, bufs: {}, t: 0, playing: null, node: null, ctx: null, startAt: 0, startOff: 0,
  phase: 0, rec: null, view: "studio", lab: { ct: 0.3, ta: 0.3, lca: 0.5, ps: 9, base: 1.3, vib: 0, vowel: "a" }, labRes: null, labOn: false, labNode: null, labBusy: false, labDirty: false };
const MUS = [
  { k: "ct", name: "윤상갑상근", role: "성대를 길게 · 음높이", short: "CT 성대 늘이기", max: 1, band: null },
  { k: "ta", name: "갑상피열근", role: "성대를 두껍게", short: "TA 성대 두께", max: 1, band: [0.15, 0.55] },
  { k: "lca", name: "외측윤상피열근", role: "성대를 붙임", short: "LCA 성대 붙이기", max: 1, band: [0.45, 0.7] },
  { k: "ps", name: "폐압", role: "숨이 미는 힘 (cmH₂O)", short: "폐압 cmH₂O", max: 25, band: [6, 15] },
];
const FLAG = { breathy: "바람", pressed: "눌림", pushing: "숨으로 밀기", heavy_high: "무거운 고음", unstable: "흔들림", fading: "힘 빠짐" };
const FLAG_LANE = { breathy: ["lca"], pressed: ["lca", "ta"], pushing: ["ps"], heavy_high: ["ta"], unstable: ["pitch"], fading: ["ps"] };
const C = { me: "#6e9cff", fix: "#3fd08f", bad: "#ff7b52", ink: "#e9ecef", mute: "#8b929b", grid: "#1f232a", band: "rgba(63,208,143,.10)",
  tissue: "#f2e4e1", tissueEdge: "#c99a9f", mucosa: "#b9455c", deep: "#2a0c13", aryt: "#cf6f81" };

// ---------- 상태 표시 ----------
function status(txt, p, err) {
  const s = $("status"); s.classList.toggle("err", !!err);
  s.querySelector(".txt").textContent = txt;
  s.querySelector(".bar").style.display = p == null ? "none" : "";
  s.querySelector(".bar i").style.width = Math.round((p || 0) * 100) + "%";
}
function busy(on) { $("pick").disabled = on; $("demo").disabled = on; $("rec").disabled = on && !S.rec; }

// ---------- Worker ----------
let worker = null, wid = 0; const pend = {};
async function setupWorker(table) {
  try {
    const src = await (await fetch("vs-core.js")).text();
    const w = new Worker(URL.createObjectURL(new Blob([src], { type: "text/javascript" })));
    w.onmessage = e => { const m = e.data, p = pend[m.id]; if (!p) return; if (m.progress) { p.prog && p.prog(m.progress); return; } delete pend[m.id]; m.error ? p.rej(new Error(m.error)) : p.res(m); };
    w.onerror = () => { worker = null; };
    worker = w;
    await Promise.race([call("table", { table }), new Promise((_, r) => setTimeout(() => r(new Error("timeout")), 8000))]);
  } catch (e) { worker = null; }
}
function call(cmd, data, prog, transfer) {
  if (!worker) return local(cmd, data, prog);
  return new Promise((res, rej) => { const id = ++wid; pend[id] = { res, rej, prog }; worker.postMessage(Object.assign({ id, cmd }, data), transfer || []); });
}
function local(cmd, data, prog) {
  return new Promise((res, rej) => setTimeout(() => {
    try {
      if (cmd === "table") res({ ok: true });
      else if (cmd === "demo") res({ audio: VS.demoVoice(data.style) });
      else if (cmd === "lab") res({ result: VS.labSynth(data.params, data.dur) });
      else if (cmd === "analyze") { const r = VS.analyze(data.audio, S.inv, { vowel: data.vowel, onProgress: (stage, p) => prog && prog({ stage, p }) }); r.spec = VS.spectrogram(data.audio, FS, 100, 160, 5000); res({ result: r }); }
    } catch (e) { rej(e); }
  }, 30));
}

// ---------- 입력 ----------
async function decode(buf) {
  const AC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  const ctx = new AC(1, FS, FS);
  const ab = await new Promise((res, rej) => { const p = ctx.decodeAudioData(buf, res, rej); if (p && p.then) p.then(res, rej); });
  let n = ab.length, x = new Float32Array(n);
  for (let c = 0; c < ab.numberOfChannels; c++) { const d = ab.getChannelData(c); for (let i = 0; i < n; i++) x[i] += d[i] / ab.numberOfChannels; }
  if (ab.sampleRate !== FS) { // 선형 리샘플
    const r = ab.sampleRate / FS, m = Math.floor(n / r), y = new Float32Array(m);
    for (let i = 0; i < m; i++) { const p = i * r, k = Math.floor(p), a = p - k; y[i] = x[k] * (1 - a) + (x[Math.min(n - 1, k + 1)] || 0) * a; }
    x = y;
  }
  return x;
}
async function handleBlob(blob, name) {
  status("파일 읽는 중…", 0.01);
  try {
    const x = await decode(await blob.arrayBuffer());
    const st = Math.max(0, +$("start").value || 0), ln = Math.min(30, Math.max(2, +$("len").value || 20));
    const a = x.subarray(Math.floor(st * FS), Math.floor((st + ln) * FS));
    if (a.length < FS * 0.5) throw new Error("선택한 구간이 너무 짧아요");
    await runAnalysis(a, { kind: "file", name, total: x.length / FS, st, ln: a.length / FS });
  } catch (e) { status("파일을 읽지 못했어요 (" + e.message + "). m4a · mp3 · wav 녹음 파일을 올려 주세요.", null, true); }
}
$("pick").onclick = () => $("file").click();
$("file").onchange = e => { const f = e.target.files[0]; if (f) handleBlob(f, f.name); e.target.value = ""; };
$("capture").onchange = e => { const f = e.target.files[0]; if (f) handleBlob(f, f.name || "녹음"); e.target.value = ""; };
$("demo").onchange = () => runDemo($("demo").value);
$("rec").onclick = toggleRec;
let recTimer = null;
async function toggleRec() {
  if (S.rec) { S.rec.stop(); return; }
  let stream;
  try {
    if (!navigator.mediaDevices || !window.MediaRecorder) throw new Error("no");
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
  } catch (e) {
    status("여기서는 마이크를 바로 쓸 수 없어요. 휴대폰 녹음 앱이 열리면 녹음 후 돌아오고, 안 열리면 녹음 파일을 ‘파일 올리기’로 올려 주세요.", null);
    $("capture").click(); return;
  }
  stopAudio(); stopLab();
  const chunks = [], mr = new MediaRecorder(stream), t0 = Date.now(); S.rec = mr;
  $("rec").classList.add("on"); $("rec").lastElementChild.textContent = "녹음 끝내기";
  recTimer = setInterval(() => { const s = (Date.now() - t0) / 1000; status(`녹음 중 ${s.toFixed(0)}초 · 편한 음계나 노래 한 소절을 불러 주세요 (최대 30초)`, s / 30); if (s >= 30) mr.stop(); }, 250);
  mr.ondataavailable = e => e.data.size && chunks.push(e.data);
  mr.onstop = () => {
    clearInterval(recTimer); stream.getTracks().forEach(t => t.stop()); S.rec = null;
    $("rec").classList.remove("on"); $("rec").lastElementChild.textContent = "녹음하기";
    $("start").value = 0;
    handleBlob(new Blob(chunks, { type: mr.mimeType }), "방금 녹음한 소리");
  };
  mr.start();
}

// ---------- 분석 ----------
const STAGE = { "특징 추출": [0, 0.55], "근육 역추정": [0.55, 0.6], "내 소리 재현 합성": [0.6, 0.8], "교정된 소리 합성": [0.8, 1] };
async function runDemo(style) {
  busy(true); status("예시 목소리를 물리엔진으로 합성하는 중…", 0.02);
  try {
    const { audio } = await call("demo", { style });
    await runAnalysis(audio, { kind: "demo", name: $("demo").selectedOptions[0].textContent });
  } catch (e) { status(e.message, null, true); busy(false); }
}
async function runAnalysis(audio, src) {
  stopAudio(); busy(true);
  const orig = VS.normalize(audio, 0.9);
  try {
    const m = await call("analyze", { audio: Float32Array.from(audio), vowel: "a" }, pr => {
      const r = STAGE[pr.stage] || [0, 1]; status(pr.stage + "…", r[0] + (r[1] - r[0]) * (pr.p || 0));
    });
    S.res = m.result; S.orig = orig; S.bufs = {}; S.src = src; S.t = S.res.notes.length ? S.res.notes[0].t0 + Math.min(0.3, S.res.notes[0].dur / 2) : 0;
    buildSpec(); renderSource(); renderReport(); tlDirty = true;
    status(`분석 끝 · ${S.res.notes.length}개 음을 찾았어요. 아래 버튼으로 원래 녹음과 교정된 소리를 번갈아 들어 보세요.`, null);
  } catch (e) { status(e.message, null, true); }
  busy(false);
}
function renderSource() {
  const s = S.src, el = $("source"); el.textContent = "";
  const b = document.createElement("b");
  if (s.kind === "demo") { b.textContent = "예시: " + s.name; el.append(b, " · 물리엔진으로 만든 합성 목소리라 정답을 알아요. 내 목소리는 ‘파일 올리기’나 ‘녹음하기’로 분석해요."); }
  else { b.textContent = s.name; el.append(b, ` · 전체 ${s.total.toFixed(1)}초 중 ${s.st.toFixed(0)}~${(s.st + s.ln).toFixed(1)}초 분석`); }
}

// ---------- 보고서 ----------
const f1 = v => v.toFixed(2), fp = v => v.toFixed(0);
function renderReport() {
  const r = S.res;
  $("score").textContent = r.score;
  $("score").style.color = r.score >= 90 ? "var(--ok)" : r.score >= 70 ? "var(--ink)" : "var(--warn)";
  $("headline").textContent = r.issues.length ? r.issues[0].title : "큰 문제 없이 균형 잡힌 발성이에요";
  $("meta").textContent = `음역 ${r.range[0]} ~ ${r.range[1]} · 중심 ${r.medianNote} · 음 ${r.notes.length}개`;
  const dur = r.feat.t.length ? r.feat.t[r.feat.t.length - 1] : 0;
  const hnr = VS.median(r.notes.map(n => n.hnr)), h12 = VS.median(r.notes.map(n => n.h1h2));
  const facts = [["분석 길이", dur.toFixed(1) + "초"], ["배음 대 잡음비", hnr.toFixed(1) + " dB"], ["1·2배음 차", h12.toFixed(1) + " dB"]];
  if (r.psSlope != null) facts.push(["반음당 폐압 변화", (r.psSlope >= 0 ? "+" : "") + r.psSlope.toFixed(2) + " cmH₂O"]);
  if (r.wobble != null) facts.push(["긴 음 흔들림", "±" + r.wobble.toFixed(0) + " cent"]);
  facts.push(["성대 기본 크기 지수", r.base.toFixed(2)]);
  $("facts").innerHTML = facts.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join("");
  $("muscles").innerHTML = MUS.map(m => {
    const a = r.avg[m.k], b = r.avgFix[m.k], pa = Math.min(100, a / m.max * 100), pb = Math.min(100, b / m.max * 100);
    const band = m.band ? `<span class="good" style="left:${m.band[0] / m.max * 100}%;width:${(m.band[1] - m.band[0]) / m.max * 100}%"></span>` : "";
    const fmt = m.k === "ps" ? fp : f1, same = Math.abs(a - b) < (m.k === "ps" ? 0.5 : 0.02);
    return `<div class="mrow"><div class="nm">${m.name}<small>${m.role}</small></div>
      <div class="track"><span class="rail"></span>${band}${same ? "" : `<span class="arrow" style="left:${Math.min(pa, pb)}%;width:${Math.abs(pb - pa)}%"></span>`}
      <span class="mk me" style="left:${pa}%"></span>${same ? "" : `<span class="mk fx" style="left:${pb}%"></span>`}</div>
      <div class="val"><span class="a">${fmt(a)}</span>${same ? "" : ` → <span class="b">${fmt(b)}</span>`}</div></div>`;
  }).join("") + `<p class="scale">왼쪽 약하게 · 오른쪽 강하게 · 초록 띠 = 권장 범위 · <span style="color:var(--me)">파랑</span> 추정 → <span style="color:var(--fix)">초록</span> 교정</p>`;
  const zn = ["낮은 음", "중간 음", "높은 음"];
  $("zones").innerHTML = (r.zones || []).map((z, i) => z ? `<div class="zone"><h3>${zn[i]}</h3><p class="rng">${z.lo} ~ ${z.hi} · ${z.count}개 음</p>
    <div class="kv"><span>성대 붙이기</span><span>${f1(z.lca)}</span><span>성대 두께</span><span>${f1(z.ta)}</span><span>폐압</span><span>${fp(z.ps)} cmH₂O</span></div>
    ${z.flags.length ? `<div class="warn">${z.flags.map(f => FLAG[f]).join(" · ")}</div>` : ""}</div>` : "").join("");
  $("issues").innerHTML = r.issues.length ? r.issues.map((it, i) => `<article class="issue"><h3>${i + 1}. ${it.title}</h3><p class="ev">${it.evidence}</p>
      <p><b>몸에서 일어나는 일</b> ${it.why}</p><p><b>고치는 방향</b> ${it.fix}</p><p><b>연습</b> ${it.drill}</p></article>`).join("")
    : `<article class="issue good"><h3>지금 균형을 유지하세요</h3><p>숨·성대·공명이 고르게 쓰이고 있어요. 음역 끝에서도 같은 균형을 유지하는 연습을 이어가 보세요. ‘교정된 소리’는 지금과 거의 같아요.</p></article>`;
  $("notes").innerHTML = `<thead><tr><th>시간</th><th>음</th><th>HNR</th><th>H1−H2</th><th>CPP</th><th>기울기</th><th>CT</th><th>TA</th><th>LCA</th><th>폐압</th><th>문제</th></tr></thead><tbody>` +
    r.notes.map(n => `<tr><td>${n.t0.toFixed(2)}</td><td>${n.note}</td><td>${n.hnr.toFixed(1)}</td><td>${n.h1h2.toFixed(1)}</td><td>${n.cpp.toFixed(1)}</td><td>${n.tilt.toFixed(1)}</td>
      <td>${f1(n.fit.ct)}</td><td>${f1(n.fit.ta)}</td><td>${f1(n.fit.lca)}</td><td>${fp(n.fit.ps)}</td><td class="fl">${n.flags.map(f => FLAG[f]).join(", ")}</td></tr>`).join("") + "</tbody>";
}

// ---------- 재생 ----------
function ensureCtx() {
  if (!S.ctx) S.ctx = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: FS });
  if (S.ctx.state === "suspended") S.ctx.resume();
  return S.ctx;
}
function bufOf(arr) { const c = ensureCtx(), b = c.createBuffer(1, arr.length, FS); b.getChannelData(0).set(arr); return b; }
function playKind(kind, from) {
  if (!S.res) return;
  stopAudio(); stopLab();
  const arr = kind === "orig" ? S.orig : kind === "fit" ? S.res.simFit.audio : S.res.simFix.audio;
  if (!S.bufs[kind]) S.bufs[kind] = bufOf(arr);
  const c = ensureCtx(), node = c.createBufferSource(); node.buffer = S.bufs[kind]; node.connect(c.destination);
  let off = from == null ? S.t : from; if (off >= arr.length / FS - 0.05) off = 0;
  node.start(0, off);
  Object.assign(S, { node, playing: kind, startAt: c.currentTime, startOff: off });
  node.onended = () => { if (S.node === node) { S.node = null; S.playing = null; updateTransport(); } };
  updateTransport();
}
function stopAudio() { if (S.node) { const n = S.node; S.node = null; try { n.stop(); } catch (e) {} } S.playing = null; updateTransport(); }
function updateTransport() {
  for (const k of ["orig", "fit", "fix"]) {
    const b = $("p-" + k), on = S.playing === k;
    b.setAttribute("aria-pressed", on); b.firstChild.nodeValue = (on ? "■ " : "▶ ") + { orig: "원래 녹음", fit: "모델이 재현한 내 소리", fix: "교정된 소리" }[k];
  }
}
for (const k of ["orig", "fit", "fix"]) $("p-" + k).onclick = () => S.playing === k ? stopAudio() : playKind(k);

// ---------- 캔버스 공통 ----------
function fit(cv) {
  const d = Math.min(2, window.devicePixelRatio || 1), w = cv.clientWidth, h = cv.clientHeight;
  if (cv.width !== Math.round(w * d) || cv.height !== Math.round(h * d)) { cv.width = Math.round(w * d); cv.height = Math.round(h * d); }
  const g = cv.getContext("2d"); g.setTransform(d, 0, 0, d, 0, 0); return [g, w, h];
}
const STOPS = [[0, [11, 13, 17]], [0.2, [30, 22, 70]], [0.4, [96, 30, 120]], [0.6, [190, 60, 110]], [0.8, [250, 140, 90]], [1, [255, 240, 200]]];
function cmap(v) { for (let i = 1; i < STOPS.length; i++) if (v <= STOPS[i][0]) { const [a, ca] = STOPS[i - 1], [b, cb] = STOPS[i], q = (v - a) / (b - a); return ca.map((x, j) => x + (cb[j] - x) * q); } return STOPS[STOPS.length - 1][1]; }
let specCanvas = null;
function buildSpec() {
  const sp = S.res.spec; specCanvas = document.createElement("canvas"); specCanvas.width = sp.cols; specCanvas.height = sp.rows;
  const g = specCanvas.getContext("2d"), im = g.createImageData(sp.cols, sp.rows);
  for (let c = 0; c < sp.cols; c++) for (let r = 0; r < sp.rows; r++) {
    const col = cmap(sp.data[c * sp.rows + r]), o = ((sp.rows - 1 - r) * sp.cols + c) * 4;
    im.data[o] = col[0]; im.data[o + 1] = col[1]; im.data[o + 2] = col[2]; im.data[o + 3] = 255;
  }
  g.putImageData(im, 0, 0);
}
const semi = f => 12 * Math.log2(f / 440) + 69;
const NN = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const nn = m => NN[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1);

// ---------- 타임라인 ----------
let tlDirty = true, tlLayout = null;
function drawTimeline() {
  const [g, W, H] = fit($("tlc"));
  g.clearRect(0, 0, W, H);
  const r = S.res;
  const L = 8, R = 8, axis = 20, top = 6;
  const avail = H - top - axis;
  const hSpec = Math.max(70, avail * 0.26), hPitch = Math.max(60, avail * 0.22), hM = (avail - hSpec - hPitch) / 4;
  const lanes = [{ id: "spec", y: top, h: hSpec }, { id: "pitch", y: top + hSpec, h: hPitch }];
  MUS.forEach((m, i) => lanes.push({ id: m.k, y: top + hSpec + hPitch + i * hM, h: hM, m }));
  g.font = "12px 'IBM Plex Sans KR',sans-serif"; g.textBaseline = "top";
  if (!r) { g.fillStyle = C.mute; g.fillText("분석 결과가 여기에 그려져요", L + 6, top + 6); return; }
  const t = r.feat.t, dur = t[t.length - 1] || 1, X = s => L + (W - L - R) * s / dur;
  tlLayout = { L, R, W, dur, X };
  // 스펙트로그램
  const sl = lanes[0];
  g.imageSmoothingEnabled = true; g.drawImage(specCanvas, L, sl.y, W - L - R, sl.h - 4);
  g.fillStyle = C.mute; g.fillText("스펙트로그램 0–5 kHz", L + 6, sl.y + 4);
  // 음높이
  const pl = lanes[1], nts = r.notes;
  let lo = Math.min(...nts.map(n => semi(n.f0))) - 2, hi = Math.max(...nts.map(n => semi(n.f0))) + 2;
  if (hi - lo < 8) { const c = (hi + lo) / 2; lo = c - 4; hi = c + 4; }
  const PY = s => pl.y + pl.h - 6 - (pl.h - 12) * (s - lo) / (hi - lo);
  g.strokeStyle = C.grid; g.lineWidth = 1;
  for (let m = Math.ceil(lo); m <= hi; m++) if (m % 12 === 0 || m % 12 === 7) { g.beginPath(); g.moveTo(L, PY(m)); g.lineTo(W - R, PY(m)); g.stroke(); g.fillStyle = C.mute; g.fillText(nn(m), W - R - 30, PY(m) - 14); }
  for (const n of nts) {
    const bad = n.flags.length > 0; g.fillStyle = bad ? "rgba(255,123,82,.35)" : "rgba(110,156,255,.20)";
    g.fillRect(X(n.t0), PY(semi(n.f0)) - 4, Math.max(2, X(n.t1) - X(n.t0)), 8);
  }
  const line = (arr, col, Y, mask) => {
    g.strokeStyle = col; g.lineWidth = 1.6; g.beginPath(); let on = false;
    for (let i = 0; i < t.length; i++) { if (!mask(i)) { on = false; continue; } const x = X(t[i]), y = Y(arr[i]); on ? g.lineTo(x, y) : g.moveTo(x, y); on = true; }
    g.stroke();
  };
  line(r.feat.f0, C.ink, v => PY(semi(v)), i => r.feat.f0[i] > 0);
  g.fillStyle = C.mute; g.fillText("음높이", L + 6, pl.y + 4);
  // 근육 레인
  const voiced = i => r.feat.f0[i] > 0 || r.f0Fix[i] > 0;
  for (const ln of lanes.slice(2)) {
    const m = ln.m, Y = v => ln.y + ln.h - 4 - (ln.h - 10) * Math.min(1, v / m.max);
    g.strokeStyle = C.grid; g.beginPath(); g.moveTo(L, ln.y + 0.5); g.lineTo(W - R, ln.y + 0.5); g.stroke();
    if (m.band) { g.fillStyle = C.band; g.fillRect(L, Y(m.band[1]), W - L - R, Y(m.band[0]) - Y(m.band[1])); }
    for (const n of nts) for (const f of n.flags) if ((FLAG_LANE[f] || []).includes(m.k)) { g.fillStyle = "rgba(255,123,82,.16)"; g.fillRect(X(n.t0), ln.y + 1, X(n.t1) - X(n.t0), ln.h - 1); }
    line(r.tracksFix[m.k], C.fix, Y, voiced);
    line(r.tracksFit[m.k], C.me, Y, voiced);
    g.fillStyle = C.mute; g.fillText(m.short, L + 6, ln.y + 4);
  }
  for (const n of nts) if (n.flags.includes("unstable")) { g.fillStyle = "rgba(255,123,82,.14)"; g.fillRect(X(n.t0), pl.y, X(n.t1) - X(n.t0), pl.h); }
  // 시간 축
  g.fillStyle = C.mute; g.textBaseline = "alphabetic";
  const step = dur > 20 ? 5 : dur > 8 ? 2 : 1;
  for (let s = 0; s <= dur; s += step) { const x = X(s); g.fillText(s + "초", Math.min(x + 2, W - 30), H - 5); g.fillStyle = C.grid; g.fillRect(x, top, 1, H - axis - top); g.fillStyle = C.mute; }
  // 재생 위치
  const x = X(S.t); g.fillStyle = "#fff"; g.fillRect(x - 0.75, top, 1.5, H - axis - top);
  tlDirty = false;
}
function seekFromEvent(e) {
  if (!tlLayout) return;
  const rc = $("tl").getBoundingClientRect(), { L, R, W, dur } = tlLayout;
  S.t = Math.max(0, Math.min(dur, (e.clientX - rc.left - L) / (W - L - R) * dur)); tlDirty = true;
}
let dragging = false;
$("tl").addEventListener("pointerdown", e => { dragging = true; $("tl").setPointerCapture(e.pointerId); seekFromEvent(e); });
$("tl").addEventListener("pointermove", e => { if (dragging) seekFromEvent(e); });
$("tl").addEventListener("pointerup", () => { dragging = false; if (S.playing) playKind(S.playing, S.t); });

// ---------- 성대 계기판 (스트로보 보기) ----------
function closedQuotient(x1, x2, a0, l, a, b) {
  let c = 0, n = 0; for (let i = Math.max(0, a); i < Math.min(x1.length, b); i++, n++) if (a0 + 2 * l * Math.min(x1[i], x2[i]) <= 0) c++;
  return n ? c / n : 0;
}
// st: {x1,x2,n0,f0, p:{ct,ta,lca,ps}, base, label}
function drawScope(cv, st) {
  const [g, W, H] = fit(cv);
  g.fillStyle = "#0b0d11"; g.fillRect(0, 0, W, H);
  g.font = "12px 'IBM Plex Sans KR',sans-serif"; g.textBaseline = "top";
  const p = st.p, fpar = VS.foldParams(p.ct, p.ta, p.lca, Math.max(p.ps, 0.01), st.base);
  const P = st.f0 > 0 ? FS / st.f0 : 0;
  let idx = st.n0;
  if (P && st.x1) idx = Math.min(st.x1.length - 1, st.n0 + Math.floor((S.phase % 1) * P));
  const x1 = st.x1 && p.ps > 0.5 ? st.x1[idx] : 0, x2 = st.x2 && p.ps > 0.5 ? st.x2[idx] : 0;
  const l = fpar.l, a0 = fpar.a0;
  const half1 = a0 / (2 * l) + x1, half2 = a0 / (2 * l) + x2;
  const top = H * 0.6;
  // 위에서 본 성대
  const R = Math.max(30, Math.min(W * 0.25, (top - 30) / 2)), cx = R + 12, cy = 24 + R;
  const grad = g.createRadialGradient(cx, cy, R * 0.1, cx, cy, R);
  grad.addColorStop(0, "#1a0509"); grad.addColorStop(1, C.deep);
  g.save(); g.beginPath(); g.arc(cx, cy, R, 0, 7); g.fillStyle = grad; g.fill(); g.clip();
  const Lp = R * 1.15 * Math.min(1.25, Math.max(0.75, l / 1.4)), ay = cy - Lp * 0.55, py = ay + Lp, K = R * 3.6;
  const openHalf = Math.max(0, Math.min(half1, half2)), chinkHalf = fpar.chink / (0.3 * l) * K * 0.5;
  const gap = s => openHalf * K * Math.pow(Math.sin(Math.PI * Math.min(1, s / 0.85)), 0.8) + (s > 0.7 ? chinkHalf * (s - 0.7) / 0.3 : 0);
  for (const side of [-1, 1]) {
    // 가성대(점막) 띠
    g.fillStyle = C.mucosa; g.beginPath(); g.moveTo(cx + side * R * 0.08, ay - R * 0.1);
    g.quadraticCurveTo(cx + side * R * 0.75, cy, cx + side * R * 0.5, py + R * 0.2); g.lineTo(cx + side * R, py + R * 0.2); g.lineTo(cx + side * R, ay - R * 0.3); g.closePath(); g.fill();
    // 성대
    g.fillStyle = C.tissue; g.strokeStyle = C.tissueEdge; g.lineWidth = 1; g.beginPath();
    for (let i = 0; i <= 20; i++) { const s = i / 20, y = ay + Lp * s; g.lineTo(cx + side * gap(s), y); }
    for (let i = 20; i >= 0; i--) { const s = i / 20, y = ay + Lp * s; g.lineTo(cx + side * (R * 0.06 + R * 0.34 * Math.sin(Math.PI * (0.15 + 0.85 * s))), y); }
    g.closePath(); g.fill(); g.stroke();
    // 피열연골
    g.fillStyle = C.aryt; g.beginPath(); g.ellipse(cx + side * (R * 0.16 + chinkHalf * 1.2), py + R * 0.12, R * 0.16, R * 0.2, 0, 0, 7); g.fill();
  }
  if (openHalf <= 0.0005 && p.ps > 0.5) { g.strokeStyle = "rgba(255,240,200,.85)"; g.lineWidth = 2; g.beginPath(); g.moveTo(cx, ay + 2); g.lineTo(cx, ay + Lp * 0.75); g.stroke(); }
  g.restore();
  g.strokeStyle = "#2b3038"; g.lineWidth = 1; g.beginPath(); g.arc(cx, cy, R, 0, 7); g.stroke();
  g.fillStyle = C.ink; g.fillText("위에서 본 성대", 10, 4);
  g.fillStyle = "rgba(255,255,255,.6)"; g.fillText("앞", cx - 6, cy - R + 4); g.fillText("뒤", cx - 6, cy + R - 17);
  // 단면 (앞에서 본 2질량)
  const bx = cx + R + 18, bw = W - bx - 10, bcx = bx + bw / 2, by = 24, bh = top - by - 8;
  if (bw > 80) {
    const Kx = Math.min(bw, bh * 1.6) * 0.9, Kv = Math.min(bh, bw * 1.2) * 0.42 / 0.9;
    const d1 = fpar.d1 * Kv, d2 = fpar.d2 * Kv * 1.6, base = by + bh * 0.72;
    g.fillStyle = "#151a22"; g.fillRect(bx, by, bw, bh);
    const pr = Math.min(1, p.ps / 25);
    g.fillStyle = `rgba(110,156,255,${0.08 + 0.3 * pr})`; g.fillRect(bx, base, bw, by + bh - base);
    for (const side of [-1, 1]) {
      const e1 = bcx + side * Math.max(0, half1) * Kx, e2 = bcx + side * Math.max(0, half2) * Kx, wall = side < 0 ? bx : bx + bw;
      g.fillStyle = C.tissue; g.strokeStyle = C.tissueEdge; g.beginPath();
      g.moveTo(wall, base + 8); g.lineTo(e1, base); g.lineTo(e1, base - d1); g.lineTo(e2, base - d1); g.lineTo(e2, base - d1 - d2); g.lineTo(wall, base - d1 - d2 - 16); g.closePath(); g.fill(); g.stroke();
      g.strokeStyle = "rgba(185,69,92,.55)"; g.beginPath(); g.moveTo(e1, base - d1); g.lineTo(e2, base - d1); g.stroke();
    }
    if (openHalf > 0.002 && p.ps > 0.5) {
      g.strokeStyle = "rgba(110,156,255,.9)"; g.lineWidth = Math.min(6, 1 + openHalf * 60); g.beginPath(); g.moveTo(bcx, base + 18); g.lineTo(bcx, base - d1 - d2 - 20); g.stroke();
      g.beginPath(); g.moveTo(bcx - 5, base - d1 - d2 - 12); g.lineTo(bcx, base - d1 - d2 - 20); g.lineTo(bcx + 5, base - d1 - d2 - 12); g.stroke(); g.lineWidth = 1;
    }
    g.fillStyle = C.ink; g.fillText("앞에서 자른 단면", bx, 4);
    g.fillStyle = C.mute; g.fillText(`폐압 ${p.ps.toFixed(0)} cmH₂O`, bx + 6, by + bh - 18);
  }
  // 진동 파형 + 근육 막대
  g.fillStyle = "#1f232a"; g.fillRect(0, top + 2, W, 1);
  const gy = top + 10, gh = H - gy - 10, gw = W * 0.46;
  g.fillStyle = C.ink; g.fillText("성대 진동 파형", 10, gy);
  if (st.x1 && P && p.ps > 0.5) {
    const span = Math.floor(P * 3), a = Math.max(0, idx - span), ys = gy + 20, hh = gh - 44;
    let mn = Infinity, mx = -Infinity; for (let i = a; i <= idx; i++) { mn = Math.min(mn, st.x1[i]); mx = Math.max(mx, st.x1[i]); }
    const cl = -a0 / (2 * l); mn = Math.min(mn, cl); mx = Math.max(mx, cl); const rg = mx - mn || 1e-4;
    const Y = v => ys + hh - (v - mn) / rg * hh;
    g.strokeStyle = "rgba(255,240,200,.35)"; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(10, Y(cl)); g.lineTo(10 + gw, Y(cl)); g.stroke(); g.setLineDash([]);
    g.strokeStyle = "#ef7d93"; g.lineWidth = 1.5; g.beginPath();
    for (let i = a; i <= idx; i++) { const xx = 10 + (i - a) / Math.max(1, span) * gw; i === a ? g.moveTo(xx, Y(st.x1[i])) : g.lineTo(xx, Y(st.x1[i])); }
    g.stroke(); g.lineWidth = 1;
    const cq = closedQuotient(st.x1, st.x2, a0, l, st.n0 - span, st.n0 + span);
    g.fillStyle = C.mute; g.fillText(`점선 아래 = 성대 닿음 · 닫힘 비율 ${Math.round(cq * 100)}%`, 10, ys + hh + 6);
    g.fillStyle = C.ink; g.textAlign = "right"; g.fillText(`${st.f0.toFixed(0)} Hz · ${nn(Math.round(semi(st.f0)))}`, 10 + gw, gy); g.textAlign = "left";
  } else { g.fillStyle = C.mute; g.fillText(p.ps > 0.5 ? "진동 없음" : "숨 쉬는 중", 10, gy + 24); }
  const mx0 = 10 + gw + 18, mw = W - mx0 - 12;
  if (mw > 70) MUS.forEach((m, i) => {
    const y = gy + 4 + i * Math.min(34, (gh - 8) / 4), v = p[m.k], frac = Math.min(1, v / m.max);
    g.fillStyle = C.mute; g.fillText(m.short.split(" ")[0] === "폐압" ? "폐압" : m.short, mx0, y);
    g.fillStyle = "#1f232a"; g.fillRect(mx0, y + 16, mw, 6);
    if (m.band) { g.fillStyle = "rgba(63,208,143,.25)"; g.fillRect(mx0 + mw * m.band[0] / m.max, y + 16, mw * (m.band[1] - m.band[0]) / m.max, 6); }
    g.fillStyle = st.color || C.me; g.fillRect(mx0, y + 16, mw * frac, 6);
    g.fillStyle = C.ink; g.textAlign = "right"; g.fillText(m.k === "ps" ? v.toFixed(0) : v.toFixed(2), mx0 + mw, y); g.textAlign = "left";
  });
  if (st.label) { g.fillStyle = st.color || C.me; g.textAlign = "right"; g.fillText(st.label, W - 10, H - 18); g.textAlign = "left"; }
}
function studioScopeState() {
  const r = S.res; if (!r) return null;
  const t = r.feat.t, useFix = S.playing === "fix", tr = useFix ? r.tracksFix : r.tracksFit, sim = useFix ? r.simFix : r.simFit;
  const p = {}; for (const m of MUS) p[m.k] = VS.interp(S.t, t, tr[m.k]);
  const i = Math.max(0, Math.min(t.length - 1, Math.round((S.t - t[0]) / VS.HOP)));
  const f0 = (useFix ? r.f0Fix : r.feat.f0)[i] || 0;
  return { x1: sim.x1, x2: sim.x2, n0: Math.min(sim.x1.length - 1, Math.floor(S.t * FS)), f0, p, base: r.base,
    color: useFix ? C.fix : C.me, label: useFix ? "교정된 발성" : S.playing === "orig" ? "원래 녹음에서 추정한 발성" : "추정한 내 발성" };
}

// ---------- 실험실 ----------
const PRESETS = [
  ["말하는 소리", { ct: 0.25, ta: 0.5, lca: 0.55, ps: 7 }], ["바람 섞인 소리", { ct: 0.3, ta: 0.2, lca: 0.08, ps: 8 }],
  ["꽉 누른 소리", { ct: 0.35, ta: 0.85, lca: 0.95, ps: 17 }], ["가성", { ct: 0.85, ta: 0, lca: 0.35, ps: 9 }],
  ["힘찬 고음", { ct: 0.7, ta: 0.65, lca: 0.72, ps: 20 }],
];
$("presets").innerHTML = PRESETS.map((p, i) => `<button data-i="${i}">${p[0]}</button>`).join("");
$("presets").onclick = e => { const b = e.target.closest("button"); if (!b) return; Object.assign(S.lab, PRESETS[+b.dataset.i][1]); syncSliders(); labChanged(); };
$("vowels").innerHTML = [["a", "아"], ["e", "에"], ["i", "이"], ["o", "오"], ["u", "우"]].map(([k, v]) => `<button data-v="${k}" aria-pressed="${k === "a"}">${v}</button>`).join("");
$("vowels").onclick = e => { const b = e.target.closest("button"); if (!b) return; S.lab.vowel = b.dataset.v; syncSliders(); labChanged(); };
const SL = ["ct", "ta", "lca", "ps", "base", "vib"];
function syncSliders() {
  for (const k of SL) { $("s-" + k).value = S.lab[k]; $("o-" + k).textContent = k === "ps" ? S.lab[k].toFixed(1) : S.lab[k].toFixed(2); }
  for (const b of $("vowels").children) b.setAttribute("aria-pressed", b.dataset.v === S.lab.vowel);
}
for (const k of SL) $("s-" + k).addEventListener("input", e => { S.lab[k] = +e.target.value; syncSliders(); labChanged(); });
let labTimer = null;
function labChanged() { clearTimeout(labTimer); labTimer = setTimeout(runLab, 90); }
async function runLab() {
  if (S.labBusy) { S.labDirty = true; return; }
  S.labBusy = true;
  try {
    const m = await call("lab", { params: Object.assign({}, S.lab), dur: 1.2 });
    S.labRes = m.result; renderReadout(); drawLabSpec(); if (S.labOn) startLabLoop();
  } catch (e) { status(e.message, null, true); }
  S.labBusy = false;
  if (S.labDirty) { S.labDirty = false; runLab(); }
}
function startLabLoop() {
  const r = S.labRes; if (!r) return;
  stopAudio();
  const a = r.sim.audio, out = new Float32Array(a.length);
  for (let i = 0; i < a.length; i++) out[i] = Math.tanh(a[i] * 3.2) * 0.9;
  const c = ensureCtx(), n = c.createBufferSource(); n.buffer = bufOf(out); n.loop = true; n.loopStart = 0.3; n.loopEnd = a.length / FS - 0.02;
  const gn = c.createGain(); gn.gain.setValueAtTime(0, c.currentTime); gn.gain.linearRampToValueAtTime(1, c.currentTime + 0.03);
  n.connect(gn).connect(c.destination); n.start(0, S.labNode ? 0.3 : 0);
  if (S.labNode) { const old = S.labNode; try { old.g.gain.linearRampToValueAtTime(0, c.currentTime + 0.03); old.n.stop(c.currentTime + 0.04); } catch (e) {} }
  S.labNode = { n, g: gn };
}
function stopLab() { if (S.labNode) { try { S.labNode.n.stop(); } catch (e) {} S.labNode = null; } S.labOn = false; $("labplay").textContent = "▶ 소리 켜기"; }
$("labplay").onclick = () => { if (S.labOn) { stopLab(); return; } S.labOn = true; $("labplay").textContent = "■ 소리 끄기"; ensureCtx(); startLabLoop(); };
function renderReadout() {
  const r = S.labRes, s = r.summary, f = r.fold, x1 = r.sim.x1, n = x1.length;
  const cq = closedQuotient(x1, r.sim.x2, f.a0, f.l, Math.floor(n * 0.5), n);
  const items = s ? [["음높이", `${s.f0.toFixed(0)} Hz ${nn(Math.round(semi(s.f0)))}`], ["배음 대 잡음비", s.hnr.toFixed(1) + " dB"], ["1·2배음 차", s.h1h2.toFixed(1) + " dB"],
    ["고음역 기울기", s.tilt.toFixed(1) + " dB"], ["성대 닫힘 비율", Math.round(cq * 100) + "%"], ["성대 늘어남", (f.strain * 100).toFixed(0) + "%"]]
    : [["음높이", "진동 없음"], ["성대 틈", (f.a0 * 100).toFixed(1) + " mm²"], ["성대 늘어남", (f.strain * 100).toFixed(0) + "%"]];
  $("readout").innerHTML = items.map(([a, b]) => `<div><span>${a}</span><b>${b}</b></div>`).join("");
}
function drawLabSpec() {
  const [g, W, H] = fit($("labspec")); g.fillStyle = "#0b0d11"; g.fillRect(0, 0, W, H);
  const r = S.labRes; if (!r) return;
  const a = r.sim.audio, N = 4096, off = Math.max(0, a.length - N - 2000), fr = a.subarray(off, off + N);
  const sp = VS.specDb(fr, VS.hanning(N), N), df = FS / N, fmax = 5000, nb = Math.floor(fmax / df);
  let mx = -Infinity; for (let i = 1; i < nb; i++) mx = Math.max(mx, sp[i]);
  const L = 10, Rr = 10, T = 22, B = 20, X = f => L + (W - L - Rr) * f / fmax, Y = v => T + (H - T - B) * Math.min(1, Math.max(0, (mx - v) / 70));
  g.fillStyle = "rgba(255,123,82,.07)"; g.fillRect(X(1000), T, X(5000) - X(1000), H - T - B);
  g.font = "12px 'IBM Plex Sans KR',sans-serif"; g.textBaseline = "top";
  g.fillStyle = C.ink; g.fillText("소리 스펙트럼 (배음)", L, 4); g.fillStyle = C.mute; g.fillText("1–5 kHz: 밝기·세기 구간", X(1000) + 6, T + 2);
  g.strokeStyle = "#ef7d93"; g.lineWidth = 1.3; g.beginPath();
  for (let i = 1; i < nb; i++) { const x = X(i * df), y = Y(sp[i]); i === 1 ? g.moveTo(x, y) : g.lineTo(x, y); } g.stroke();
  g.fillStyle = C.mute; g.textBaseline = "alphabetic";
  for (let f = 0; f <= 5000; f += 1000) g.fillText(f ? f / 1000 + "k" : "0", Math.min(X(f) + 2, W - 20), H - 5);
  if (r.summary) { const f0 = r.summary.f0; g.fillStyle = C.ink; for (const [k, nm] of [[1, "H1"], [2, "H2"]]) { const x = X(f0 * k); g.fillText(nm, x - 7, T + 12 + (k - 1) * 14); } }
}

// ---------- 탭 ----------
function setView(v) {
  S.view = v; $("studio").hidden = v !== "studio"; $("labview").hidden = v !== "lab";
  $("tab-studio").setAttribute("aria-selected", v === "studio"); $("tab-lab").setAttribute("aria-selected", v === "lab");
  if (v === "lab") { stopAudio(); if (!S.labRes) runLab(); else drawLabSpec(); } else { stopLab(); tlDirty = true; }
}
$("tab-studio").onclick = () => setView("studio"); $("tab-lab").onclick = () => setView("lab");
syncSliders();

// ---------- 그리기 루프 ----------
const RM = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
let lastT = -1;
function tick() {
  S.phase += RM ? 0 : 0.03;
  if (S.view === "studio") {
    if (S.playing && S.ctx) { S.t = S.startOff + (S.ctx.currentTime - S.startAt); }
    if (S.res) { const d = S.res.feat.t[S.res.feat.t.length - 1]; if (S.t > d) S.t = d; $("time").textContent = `${S.t.toFixed(1)} / ${d.toFixed(1)}초`; }
    if (S.t !== lastT) { tlDirty = true; lastT = S.t; }
    if (tlDirty) drawTimeline();
    const st = studioScopeState();
    drawScope($("scope"), st || { p: { ct: 0.3, ta: 0.3, lca: 0.5, ps: 0 }, base: 1.3, n0: 0, f0: 0 });
  } else if (S.labRes) {
    const r = S.labRes, n = r.sim.x1.length;
    drawScope($("labscope"), { x1: r.sim.x1, x2: r.sim.x2, n0: Math.floor(n * 0.6), f0: r.summary ? r.summary.f0 : 0, p: S.lab, base: S.lab.base, color: "#ef7d93" });
  }
  requestAnimationFrame(tick);
}
const ro = new ResizeObserver(() => { tlDirty = true; if (S.view === "lab") drawLabSpec(); });
ro.observe($("tl")); ro.observe($("labspec"));

// ---------- 시작 ----------
(async () => {
  requestAnimationFrame(tick);
  status("엔진 준비 중…", 0.03);
  try {
    const res = await fetch("inverse.json"); if (!res.ok) throw new Error(res.status);
    const table = await res.json(); S.inv = new VS.Inverter(table); await setupWorker(table);
  } catch (e) { status("역추정 표를 불러오지 못했어요 (" + e.message + ")", null, true); return; }
  await runDemo($("demo").value);
})();
}
