// tools/project-editor.html을 브라우저로 열어 칸을 채우고 결과 JSON을 출력한다(tests/test_project_editor.py가 씀)
const { chromium } = require("playwright");
const path = require("path");

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  page.on("pageerror", e => errors.push(String(e)));
  await page.goto("file://" + path.resolve(process.argv[2]));
  const out = {};
  out.presets = await page.evaluate(() => PRESETS);
  out.emptyDownloadDisabled = await page.isDisabled("#download");  // 가사 파일 없으면 저장 못 함

  await page.fill("#lyrics", "노래.lrc");
  await page.fill("#audio", "노래.mp3");
  await page.fill("#bg", "배경.mp4");
  await page.fill("#start", "0:45, 1:30");
  await page.fill("#duration", "20");
  await page.selectOption("#preset", "modern");
  await page.fill("#font_size", "70");
  await page.selectOption("#transition", "slide");
  await page.check("#visualizer");
  await page.check("#hide_next");
  await page.check("#thumb");
  out.full = JSON.parse(await page.inputValue("#out"));
  out.fullDownloadEnabled = !(await page.isDisabled("#download"));

  await page.fill("#start", "1:75");
  out.badTimeError = await page.textContent("#timeErr");
  out.badTimeDisabled = await page.isDisabled("#download");

  // 프리셋만 고르면 style은 이름 그대로
  out.presetOnly = await page.evaluate(() => Project.fromForm({ lyrics: "a.lrc", preset: "neon" }));
  // auto: 그대로 이름, 다른 값과 같이면 extends: auto, 불러와도 auto
  out.auto = await page.evaluate(() => [
    Project.fromForm({ lyrics: "a.lrc", preset: "auto" }),
    Project.fromForm({ lyrics: "a.lrc", preset: "auto", font_size: "90" }),
    Project.toForm({ lyrics: "a.lrc", style: { extends: "auto", font_size: 90 } }).preset,
    [...document.querySelectorAll("#preset option")].some(o => o.value === "auto")]);
  out.thumb = await page.evaluate(() => [
    Project.fromForm({ lyrics: "a.lrc", thumb: true }),
    Project.fromForm({ lyrics: "a.lrc", thumb: false }),
    Project.toForm({ lyrics: "a.lrc", thumb: true }).thumb,
    Project.toForm({ lyrics: "a.lrc" }).thumb]);
  // 불러오기 → 같은 결과
  out.roundTrip = await page.evaluate(p => JSON.stringify(Project.fromForm(Project.toForm(p))) === JSON.stringify(p),
                                      out.full);
  const tmp = path.join(path.dirname(process.argv[3]), "load.json");
  require("fs").writeFileSync(tmp, JSON.stringify({ lyrics: "x.lrc", start: "0:10",
    style: { extends: "warm", text_color: "#FFE066", reveal: "typewriter" } }));
  await page.setInputFiles("#load", tmp);
  // 파일 읽기는 비동기라 결과 칸이 바뀔 때까지 기다린다(바로 읽으면 가끔 이전 값)
  await page.waitForFunction(() => document.getElementById("out").value.includes("x.lrc"));
  out.loaded = JSON.parse(await page.inputValue("#out"));
  out.loadedName = await page.inputValue("#filename");
  // 긴 가사 줄 수 제한: 폼 → json → 폼이 그대로
  out.maxRows = await page.evaluate(() => {
    const p = Project.fromForm({ lyrics: "a.lrc", preset: "modern", max_rows: "2" });
    const off = Project.fromForm({ lyrics: "a.lrc", max_rows: "0" });
    return { p, off, back: Project.toForm(p).max_rows, ignored: Project.toForm({ style: { max_rows: 9 } }).max_rows };
  });
  out.fade = await page.evaluate(() => {
    const p = Project.fromForm({ lyrics: "a.lrc", audio_fade: "0" });
    return { p, big: Project.fromForm({ lyrics: "a.lrc", audio_fade: "99" }).audio_fade,
             back: Project.toForm({ lyrics: "a.lrc", audio_fade: 2.5 }).audio_fade,
             none: "audio_fade" in Project.fromForm({ lyrics: "a.lrc", audio_fade: "" }) };
  });
  out.maxMb = await page.evaluate(() => ({
    p: Project.fromForm({ lyrics: "a.lrc", max_mb: "2.9" }).max_mb,
    zero: "max_mb" in Project.fromForm({ lyrics: "a.lrc", max_mb: "0" }),
    back: Project.toForm({ lyrics: "a.lrc", max_mb: 2.9 }).max_mb,
  }));
  out.overflowX = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  out.errors = errors;
  require("fs").writeFileSync(process.argv[3], JSON.stringify(out));
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
