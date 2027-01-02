import './helpers/quiet-logs.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp, loadConfig } from '../server/index.js';

// 1초짜리 무음 WAV (8kHz, 16bit, mono)
function makeWav(seconds = 1, rate = 8000) {
  const data = rate * seconds * 2;
  const buf = Buffer.alloc(44 + data);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + data, 4);
  buf.write('WAVEfmt ', 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(rate, 24);
  buf.writeUInt32LE(rate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(data, 40);
  return buf;
}

let server;
let base;
let dataDir;
let db;
let cookie = '';

async function call(method, url, { body, form, headers = {} } = {}) {
  const res = await fetch(base + url, {
    method,
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), cookie, ...headers },
    body: form ?? (body ? JSON.stringify(body) : undefined),
  });
  const setCookie = res.headers.get('set-cookie');
  if (setCookie) cookie = setCookie.split(';')[0];
  return res;
}

before(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'music-player-test-'));
  const created = createApp(loadConfig({ DATA_DIR: dataDir }));
  const { app } = created;
  db = created.db;
  await new Promise((resolve) => { server = app.listen(0, resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => {
  server?.close();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

test('계정 설정 전에는 API가 막혀 있고 최초 계정만 만들 수 있다', async () => {
  assert.equal((await call('GET', '/api/tracks')).status, 401);
  const status = await (await call('GET', '/api/auth/status')).json();
  assert.equal(status.setupRequired, true);

  assert.equal((await call('POST', '/api/auth/setup', { body: { username: 'me', password: 'short' } })).status, 400);
  const res = await call('POST', '/api/auth/setup', { body: { username: 'me', password: 'password123' } });
  assert.equal(res.status, 201);
  assert.ok(cookie.startsWith('mp_session='));

  const saved = cookie;
  cookie = '';
  assert.equal((await call('POST', '/api/auth/setup', { body: { username: 'other', password: 'password123' } })).status, 403);
  cookie = saved;
});

test('로그아웃 후 잘못된 비밀번호는 거부되고 올바르면 로그인된다', async () => {
  assert.equal((await call('POST', '/api/auth/logout')).status, 204);
  cookie = '';
  assert.equal((await call('POST', '/api/auth/login', { body: { username: 'me', password: 'wrong-password' } })).status, 401);
  assert.equal((await call('POST', '/api/auth/login', { body: { username: 'me', password: 'password123' } })).status, 200);
  const status = await (await call('GET', '/api/auth/status')).json();
  assert.equal(status.user.username, 'me');
});

let trackId;

test('업로드: 오디오만 받고 한글 파일명을 제목으로 쓴다', async () => {
  const form = new FormData();
  form.append('files', new Blob([makeWav()], { type: 'audio/wav' }), '봄날의 노래.wav');
  form.append('files', new Blob(['not audio'], { type: 'text/plain' }), 'memo.txt');
  const res = await call('POST', '/api/tracks', { form });
  assert.equal(res.status, 201);
  const { added, rejected } = await res.json();
  assert.equal(added.length, 1);
  assert.deepEqual(rejected, ['memo.txt']);
  assert.equal(added[0].title, '봄날의 노래');
  assert.ok(Math.abs(added[0].duration - 1) < 0.01);
  trackId = added[0].id;

  const list = await (await call('GET', '/api/tracks')).json();
  assert.equal(list.length, 1);
});

test('업로드: 내용이 같은 파일은 이름이 달라도 건너뛴다', async () => {
  const form = new FormData();
  form.append('files', new Blob([makeWav()], { type: 'audio/wav' }), '복사본.wav');
  form.append('files', new Blob([makeWav(2)], { type: 'audio/wav' }), '새 곡.wav');
  form.append('files', new Blob([makeWav(2)], { type: 'audio/wav' }), '새 곡 (1).wav');
  const res = await call('POST', '/api/tracks', { form });
  assert.equal(res.status, 201);
  const { added, duplicates } = await res.json();
  assert.deepEqual(added.map((t) => t.title), ['새 곡']);
  assert.deepEqual(duplicates, [
    { name: '복사본.wav', existing: { id: trackId, title: '봄날의 노래' } },
    { name: '새 곡 (1).wav', existing: { id: added[0].id, title: '새 곡' } },
  ]);
  // 건너뛴 파일은 디스크에 남지 않는다.
  assert.equal(fs.readdirSync(path.join(dataDir, 'music')).length, 2);
  assert.equal((await call('DELETE', `/api/tracks/${added[0].id}`)).status, 204);
});

test('업로드: 자모가 분리된(NFD) 파일명은 NFC 제목으로 저장한다', async () => {
  const form = new FormData();
  form.append('files', new Blob([makeWav(3)], { type: 'audio/wav' }), '비 오는 날.wav'.normalize('NFD'));
  const { added } = await (await call('POST', '/api/tracks', { form })).json();
  assert.equal(added[0].title, '비 오는 날');
  assert.equal(added[0].title.normalize('NFC'), added[0].title);
  assert.equal((await call('DELETE', `/api/tracks/${added[0].id}`)).status, 204);
});

test('곡 정보 수정: 제목·아티스트·앨범을 바꾸고 잘못된 값은 거부한다', async () => {
  const patch = (body) => call('PATCH', `/api/tracks/${trackId}`, { body });

  let res = await patch({ title: '  봄날 (Remastered) ', artist: '정엽', album: 'Spring'.normalize('NFD') });
  assert.equal(res.status, 200);
  assert.deepEqual(
    (({ title, artist, album }) => ({ title, artist, album }))(await res.json()),
    { title: '봄날 (Remastered)', artist: '정엽', album: 'Spring' },
  );

  // 보낸 필드만 바뀌고, 빈 문자열은 '없음'(null)이 된다.
  res = await patch({ album: '' });
  const updated = await res.json();
  assert.equal(updated.title, '봄날 (Remastered)');
  assert.equal(updated.album, null);

  assert.equal((await patch({ title: '   ' })).status, 400);
  assert.equal((await patch({ artist: 123 })).status, 400);
  assert.equal((await patch({ title: 'x'.repeat(201) })).status, 400);
  assert.equal((await patch({})).status, 400);
  assert.equal((await call('PATCH', '/api/tracks/9999', { body: { title: 'a' } })).status, 404);

  const list = await (await call('GET', '/api/tracks')).json();
  assert.equal(list.find((t) => t.id === trackId).artist, '정엽');
});

test('가사: 저장, 조회, 삭제와 잘못된 값 거부', async () => {
  const url = `/api/tracks/${trackId}/lyrics`;
  assert.deepEqual(await (await call('GET', url)).json(), { lyrics: null });

  let res = await call('PUT', url, { body: { lyrics: '  [00:01.00]첫 줄\r\n[00:02.00]둘째 줄\n' } });
  assert.equal(res.status, 200);
  assert.equal((await res.json()).hasLyrics, true);
  assert.deepEqual(await (await call('GET', url)).json(), { lyrics: '[00:01.00]첫 줄\n[00:02.00]둘째 줄' });
  const list = await (await call('GET', '/api/tracks')).json();
  assert.equal(list.find((t) => t.id === trackId).hasLyrics, true);

  assert.equal((await call('PUT', url, { body: { lyrics: 42 } })).status, 400);
  assert.equal((await call('PUT', url, { body: { lyrics: 'x'.repeat(100_001) } })).status, 400);
  assert.equal((await call('PUT', '/api/tracks/9999/lyrics', { body: { lyrics: 'a' } })).status, 404);

  res = await call('PUT', url, { body: { lyrics: '   ' } });
  assert.equal((await res.json()).hasLyrics, false);
  assert.deepEqual(await (await call('GET', url)).json(), { lyrics: null });
});

test('업로드: 파일에 들어 있는 싱크 가사를 LRC로 가져온다', async () => {
  const form = new FormData();
  const flac = fs.readFileSync(new URL('./fixtures/with-lyrics.flac', import.meta.url));
  form.append('files', new Blob([flac], { type: 'audio/flac' }), 'with-lyrics.flac');
  const { added } = await (await call('POST', '/api/tracks', { form })).json();
  assert.equal(added[0].title, '가사 있는 곡');
  assert.equal(added[0].hasLyrics, true);
  const { lyrics } = await (await call('GET', `/api/tracks/${added[0].id}/lyrics`)).json();
  assert.equal(lyrics, '[00:00.50]첫 줄\n[00:01.20]둘째 줄');
  assert.equal((await call('DELETE', `/api/tracks/${added[0].id}`)).status, 204);
});

test('표지: 파일에 들어 있는 표지를 꺼내 주고, 곡을 지우면 표지 파일도 지운다', async () => {
  const coverDir = path.join(dataDir, 'covers');
  const before = fs.readdirSync(coverDir).length;
  const form = new FormData();
  const mp3 = fs.readFileSync(new URL('./fixtures/with-cover.mp3', import.meta.url));
  form.append('files', new Blob([mp3], { type: 'audio/mpeg' }), 'with-cover.mp3');
  const { added } = await (await call('POST', '/api/tracks', { form })).json();
  const track = added[0];
  assert.equal(track.title, '표지 있는 곡');
  assert.equal(track.hasCover, true);
  assert.equal(fs.readdirSync(coverDir).length, before + 1, '표지 파일 하나가 생김');

  const res = await call('GET', `/api/tracks/${track.id}/cover`);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-type'), 'image/png');
  assert.match(res.headers.get('cache-control'), /max-age=604800/, '표지는 7일 동안 다시 받지 않음');
  const png = Buffer.from(await res.arrayBuffer());
  assert.deepEqual([...png.subarray(1, 4)], [...Buffer.from('PNG')], '진짜 PNG 그림');

  assert.equal((await call('DELETE', `/api/tracks/${track.id}`)).status, 204);
  assert.equal(fs.readdirSync(coverDir).length, before, '곡을 지우면 표지 파일도 지워짐');
  assert.equal((await call('GET', `/api/tracks/${track.id}/cover`)).status, 404);
});

test('표지: 표지 없는 곡·없는 곡은 404, 로그인 없이는 401', async () => {
  const form = new FormData();
  form.append('files', new Blob([makeWav(7)], { type: 'audio/wav' }), '표지 없는 곡.wav');
  const { added } = await (await call('POST', '/api/tracks', { form })).json();
  assert.equal(added[0].hasCover, false);
  assert.equal((await call('GET', `/api/tracks/${added[0].id}/cover`)).status, 404);
  assert.equal((await call('GET', '/api/tracks/999999/cover')).status, 404);
  const anon = await fetch(`${base}/api/tracks/${added[0].id}/cover`);
  assert.equal(anon.status, 401, '표지도 로그인한 사람만');
  assert.equal((await call('DELETE', `/api/tracks/${added[0].id}`)).status, 204);
});

test('음원·표지 파일이 디스크에서 사라지면 서버 오류(500)가 아니라 404와 안내', async () => {
  const form = new FormData();
  const mp3 = fs.readFileSync(new URL('./fixtures/with-cover.mp3', import.meta.url));
  form.append('files', new Blob([mp3], { type: 'audio/mpeg' }), 'with-cover.mp3');
  const { added } = await (await call('POST', '/api/tracks', { form })).json();
  const id = added[0].id;
  // 표지 파일 이름은 음원 파일 이름과 같다(확장자만 다름). 방금 올린 곡의 두 파일을 사용자가 지운 상황을 만든다.
  const covers = fs.readdirSync(path.join(dataDir, 'covers'));
  assert.equal(covers.length, 1, '표지 있는 곡은 이 곡 하나');
  const base = path.parse(covers[0]).name;
  fs.rmSync(path.join(dataDir, 'covers', covers[0]));
  const music = fs.readdirSync(path.join(dataDir, 'music')).filter((f) => path.parse(f).name === base);
  assert.equal(music.length, 1);
  fs.rmSync(path.join(dataDir, 'music', music[0]));
  const stream = await call('GET', `/api/tracks/${id}/stream`);
  assert.equal(stream.status, 404);
  const body = await stream.json();
  assert.equal(body.missingFile, true);
  assert.match(body.error, /음원 파일/);
  assert.equal((await call('GET', `/api/tracks/${id}/cover`)).status, 404);
  assert.equal((await call('DELETE', `/api/tracks/${id}`)).status, 204, '파일이 없어도 목록에서는 지울 수 있음');
});

test('라이브러리 점검: 음원 파일이 사라진 곡만 찾아 준다', async () => {
  const before = await (await call('GET', '/api/tracks/check')).json();
  assert.deepEqual(before.missing, [], '처음에는 모두 제자리');
  const form = new FormData();
  form.append('files', new Blob([makeWav(9)], { type: 'audio/wav' }), '사라질 곡.wav');
  form.append('files', new Blob([makeWav(11)], { type: 'audio/wav' }), '남을 곡.wav');
  const { added } = await (await call('POST', '/api/tracks', { form })).json();
  const gone = added.find((t) => t.title === '사라질 곡');
  // 9초짜리 파일 크기로 그 곡의 파일을 찾아 지운다
  const dir = path.join(dataDir, 'music');
  const size = makeWav(9).length;
  const file = fs.readdirSync(dir).find((f) => fs.statSync(path.join(dir, f)).size === size);
  fs.rmSync(path.join(dir, file));

  const res = await call('GET', '/api/tracks/check');
  assert.equal(res.status, 200);
  const { total, missing } = await res.json();
  assert.equal(total, before.total + 2);
  assert.deepEqual(missing, [{ id: gone.id, title: '사라질 곡', artist: null }]);
  assert.equal((await fetch(`${base}/api/tracks/check`)).status, 401, '로그인한 사람만');

  const del = await (await call('POST', '/api/tracks/bulk-delete', { body: { trackIds: added.map((t) => t.id) } })).json();
  assert.equal(del.deleted.length, 2);
});

test('업로드 중간에 오류가 나면 저장되지 못한 곡의 음원·표지 파일을 남기지 않는다', async () => {
  const files = () => ['music', 'covers'].map((d) => fs.readdirSync(path.join(dataDir, d)).length);
  const before = files();
  // 두 번째 곡을 DB에 넣는 순간 실패하게 만든다 (디스크가 가득 찼거나 DB가 잠긴 상황 흉내)
  db.exec(`CREATE TRIGGER fail_upload BEFORE INSERT ON tracks WHEN NEW.title = '표지 있는 곡'
           BEGIN SELECT RAISE(ABORT, '테스트용 저장 실패'); END`);
  try {
    const form = new FormData();
    form.append('files', new Blob([makeWav(13)], { type: 'audio/wav' }), '먼저 저장될 곡.wav');
    form.append('files', new Blob([fs.readFileSync(new URL('./fixtures/with-cover.mp3', import.meta.url))], { type: 'audio/mpeg' }), 'with-cover.mp3');
    form.append('files', new Blob([makeWav(14)], { type: 'audio/wav' }), '뒤에 있던 곡.wav');
    const realError = console.error;
    console.error = () => {}; // 일부러 낸 오류라 긴 기록은 숨긴다
    let res;
    try { res = await call('POST', '/api/tracks', { form }); } finally { console.error = realError; }
    assert.equal(res.status, 500);
  } finally {
    db.exec('DROP TRIGGER fail_upload');
  }
  const saved = db.prepare("SELECT id FROM tracks WHERE title = '먼저 저장될 곡'").all();
  assert.equal(saved.length, 1, '오류 전에 저장된 곡은 그대로 (파일도 있음)');
  assert.deepEqual(files(), [before[0] + 1, before[1]], '저장 못 한 두 곡의 음원, 표지 파일은 지워짐');
  const known = new Set(db.prepare('SELECT filename FROM tracks').all().map((r) => r.filename));
  assert.ok(fs.readdirSync(path.join(dataDir, 'music')).every((f) => known.has(f)), 'music 폴더에 주인 없는 파일이 없음');
  assert.equal((await call('DELETE', `/api/tracks/${saved[0].id}`)).status, 204);
});

test('업로드: 같은 이름의 .lrc 파일을 함께 올리면 가사로 붙인다', async () => {
  const form = new FormData();
  form.append('files', new Blob([makeWav(4)], { type: 'audio/wav' }), '출근길 노래.wav');
  form.append('files', new Blob(['﻿[00:01.00]아침\r\n[00:02.00]출근'], { type: 'text/plain' }), '출근길 노래.LRC');
  const res = await call('POST', '/api/tracks', { form });
  assert.equal(res.status, 201);
  const { added, lyrics } = await res.json();
  assert.equal(added[0].hasLyrics, true);
  assert.deepEqual(lyrics, { attached: [{ name: '출근길 노래.LRC', trackId: added[0].id, title: '출근길 노래' }], unmatched: [] });
  const saved = await (await call('GET', `/api/tracks/${added[0].id}/lyrics`)).json();
  assert.equal(saved.lyrics, '[00:01.00]아침\n[00:02.00]출근');
  assert.equal((await call('DELETE', `/api/tracks/${added[0].id}`)).status, 204);
});

test('업로드: .lrc만 올리면 제목이 같은 기존 곡에 붙이고, EUC-KR 파일도 읽는다', async () => {
  // 이 시점의 trackId 제목은 '봄날 (Remastered)' (곡 정보 수정 테스트에서 바뀜)
  const eucKr = Buffer.concat([Buffer.from('[00:01.00]'), Buffer.from([0xb0, 0xa1, 0xbb, 0xe7])]); // "가사"
  const form = new FormData();
  form.append('files', new Blob([eucKr], { type: 'text/plain' }), '봄날 (remastered).lrc');
  form.append('files', new Blob(['[00:01.00]아무 곡'], { type: 'text/plain' }), '없는 곡.lrc');
  form.append('files', new Blob(['   '], { type: 'text/plain' }), '빈 가사.lrc');
  const { added, lyrics } = await (await call('POST', '/api/tracks', { form })).json();
  assert.equal(added.length, 0);
  assert.deepEqual(lyrics.attached, [{ name: '봄날 (remastered).lrc', trackId, title: '봄날 (Remastered)' }]);
  assert.deepEqual(lyrics.unmatched, ['없는 곡.lrc', '빈 가사.lrc']);
  assert.deepEqual(await (await call('GET', `/api/tracks/${trackId}/lyrics`)).json(), { lyrics: '[00:01.00]가사' });
  // 가사 파일은 디스크에 남지 않는다.
  assert.deepEqual(fs.readdirSync(path.join(dataDir, 'music')).filter((f) => f.endsWith('.lrc')), []);
});

test('업로드 한도: 상태 API가 파일 크기 한도를 알려 주고, 파일 수 초과는 한국어로 안내한다', async () => {
  const status = await (await call('GET', '/api/auth/status')).json();
  assert.equal(status.maxUploadMb, 200);

  const form = new FormData();
  for (let i = 0; i <= 100; i++) form.append('files', new Blob(['x'], { type: 'text/plain' }), `${i}.lrc`);
  const res = await call('POST', '/api/tracks', { form });
  assert.equal(res.status, 400);
  assert.equal((await res.json()).error, '한 번에 올릴 수 있는 파일 수(100개)를 넘었습니다');
  assert.deepEqual(fs.readdirSync(path.join(dataDir, 'music')).filter((f) => f.endsWith('.lrc')), []);
});

test('재생 기록: 들은 횟수와 마지막으로 들은 때를 저장한다', async () => {
  let list = await (await call('GET', '/api/tracks')).json();
  assert.equal(list.find((t) => t.id === trackId).playCount, 0);
  assert.equal(list.find((t) => t.id === trackId).lastPlayedAt, null);

  const before = Date.now();
  await call('POST', `/api/tracks/${trackId}/plays`);
  const res = await call('POST', `/api/tracks/${trackId}/plays`);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.playCount, 2);
  assert.ok(body.lastPlayedAt >= before);

  list = await (await call('GET', '/api/tracks')).json();
  assert.equal(list.find((t) => t.id === trackId).playCount, 2);
  assert.equal((await call('POST', '/api/tracks/9999/plays')).status, 404);
});

test('스트리밍은 Range 요청을 지원한다', async () => {
  const full = await call('GET', `/api/tracks/${trackId}/stream`);
  assert.equal(full.status, 200);
  assert.equal(full.headers.get('content-type'), 'audio/wav');
  assert.equal((await full.arrayBuffer()).byteLength, 44 + 16000);

  const part = await call('GET', `/api/tracks/${trackId}/stream`, { headers: { Range: 'bytes=0-99' } });
  assert.equal(part.status, 206);
  assert.equal((await part.arrayBuffer()).byteLength, 100);
});

test('플레이리스트: 추가, 순서 변경, 제거', async () => {
  const pl = await (await call('POST', '/api/playlists', { body: { name: '출근길' } })).json();
  assert.equal((await call('POST', `/api/playlists/${pl.id}/tracks`, { body: { trackIds: [trackId, trackId] } })).status, 201);
  assert.equal((await call('POST', `/api/playlists/${pl.id}/tracks`, { body: { trackIds: [9999] } })).status, 400);

  let detail = await (await call('GET', `/api/playlists/${pl.id}`)).json();
  assert.equal(detail.tracks.length, 2);
  const [a, b] = detail.tracks.map((t) => t.entryId);

  assert.equal((await call('PUT', `/api/playlists/${pl.id}/order`, { body: { entryIds: [b, a] } })).status, 204);
  assert.equal((await call('PUT', `/api/playlists/${pl.id}/order`, { body: { entryIds: [b] } })).status, 400);
  detail = await (await call('GET', `/api/playlists/${pl.id}`)).json();
  assert.deepEqual(detail.tracks.map((t) => t.entryId), [b, a]);

  assert.equal((await call('DELETE', `/api/playlists/${pl.id}/tracks/${b}`)).status, 204);
  const lists = await (await call('GET', '/api/playlists')).json();
  assert.equal(lists[0].trackCount, 1);
});

test('플레이리스트 내보내기: m3u8 본문과 한글 파일 이름', async () => {
  const pl = await (await call('POST', '/api/playlists', { body: { name: '출근길: 아침/저녁' } })).json();
  await call('POST', `/api/playlists/${pl.id}/tracks`, { body: { trackIds: [trackId, trackId] } });
  const res = await call('GET', `/api/playlists/${pl.id}/export.m3u8`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /^audio\/x-mpegurl/);
  const disposition = res.headers.get('content-disposition');
  assert.match(disposition, /filename="____ _____\.m3u8"/);
  assert.ok(disposition.includes(`filename*=UTF-8''${encodeURIComponent('출근길_ 아침_저녁.m3u8')}`));
  const t = (await (await call('GET', '/api/tracks')).json()).find((x) => x.id === trackId);
  const name = t.artist ? `${t.artist} - ${t.title}` : t.title;
  assert.equal(await res.text(), `#EXTM3U\n#EXTINF:1,${name}\n${name}\n#EXTINF:1,${name}\n${name}\n`);
  assert.equal((await call('GET', '/api/playlists/9999/export.m3u8')).status, 404);
  assert.equal((await call('DELETE', `/api/playlists/${pl.id}`)).status, 204);
});

test('여러 곡 삭제: 한 번에 지우고, 없는 곡은 따로 알려 주며, 잘못된 요청은 거부한다', async () => {
  const form = new FormData();
  form.append('files', new Blob([makeWav(5)], { type: 'audio/wav' }), '지울 곡 1.wav');
  form.append('files', new Blob([makeWav(6)], { type: 'audio/wav' }), '지울 곡 2.wav');
  const { added } = await (await call('POST', '/api/tracks', { form })).json();
  const [a, b] = added.map((t) => t.id);
  const pl = await (await call('POST', '/api/playlists', { body: { name: '지울 목록' } })).json();
  await call('POST', `/api/playlists/${pl.id}/tracks`, { body: { trackIds: [a, b, trackId] } });
  const filesBefore = fs.readdirSync(path.join(dataDir, 'music')).length;

  for (const body of [{}, { trackIds: [] }, { trackIds: 'a' }, { trackIds: [1.5] }, { trackIds: Array(1001).fill(1) }]) {
    assert.equal((await call('POST', '/api/tracks/bulk-delete', { body })).status, 400, JSON.stringify(body).slice(0, 40));
  }

  const res = await call('POST', '/api/tracks/bulk-delete', { body: { trackIds: [a, b, 9999, a] } });
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { deleted: [a, b], missing: [9999] });
  assert.equal(fs.readdirSync(path.join(dataDir, 'music')).length, filesBefore - 2);
  const list = await (await call('GET', '/api/tracks')).json();
  assert.ok(!list.some((t) => t.id === a || t.id === b));
  const detail = await (await call('GET', `/api/playlists/${pl.id}`)).json();
  assert.deepEqual(detail.tracks.map((t) => t.id), [trackId]);
  assert.equal((await call('DELETE', `/api/playlists/${pl.id}`)).status, 204);
});

test('곡을 삭제하면 파일과 플레이리스트 항목도 사라진다', async () => {
  assert.equal((await call('DELETE', `/api/tracks/${trackId}`)).status, 204);
  assert.equal((await call('GET', `/api/tracks/${trackId}/stream`)).status, 404);
  assert.deepEqual(fs.readdirSync(path.join(dataDir, 'music')), []);
  const lists = await (await call('GET', '/api/playlists')).json();
  assert.equal(lists[0].trackCount, 0);
});

test('업로드가 중간에 끊기면: 받다 만 파일을 남기지 않고, 기록은 긴 오류 대신 한 줄', async () => {
  const net = await import('node:net');
  const musicDir = path.join(dataDir, 'music');
  const filesBefore = fs.readdirSync(musicDir).sort();
  const logs = [];
  const orig = { log: console.log, error: console.error };
  console.log = (...a) => logs.push(['log', a.join(' ')]);
  console.error = (...a) => logs.push(['error', a.map(String).join(' ')]);
  try {
    const { port } = new URL(base);
    await new Promise((resolve) => {
      const sock = net.connect(Number(port), '127.0.0.1', () => {
        const b = 'XB';
        sock.write(`POST /api/tracks HTTP/1.1\r\nHost: localhost\r\nCookie: ${cookie}\r\n`
          + `Content-Type: multipart/form-data; boundary=${b}\r\nContent-Length: 10000000\r\n\r\n`
          + `--${b}\r\nContent-Disposition: form-data; name="files"; filename="cut.wav"\r\nContent-Type: audio/wav\r\n\r\n`);
        sock.write(Buffer.alloc(500_000, 1));
        setTimeout(() => { sock.destroy(); resolve(); }, 150);
      });
    });
    // 서버가 끊김을 알아채고 정리할 때까지 잠깐 기다린다.
    for (let i = 0; i < 50 && !logs.some(([, m]) => m.includes('끊김')); i++) await new Promise((r) => setTimeout(r, 20));
  } finally {
    Object.assign(console, orig);
  }
  assert.deepEqual(logs.filter(([kind]) => kind === 'error'), [], '긴 오류(console.error)를 남기지 않는다');
  assert.ok(logs.some(([, m]) => /요청이 중간에 끊김: POST \/api\/tracks \(IP \S+\)/.test(m)), JSON.stringify(logs));
  // 받다 만 파일은 남지 않는다.
  assert.deepEqual(fs.readdirSync(musicDir).sort(), filesBefore);
});

test('isClientAbort: 끊긴 요청만 골라낸다', async () => {
  const { isClientAbort } = await import('../server/index.js');
  assert.equal(isClientAbort({ type: 'request.aborted' }, {}), true);
  assert.equal(isClientAbort(new Error('Request aborted'), { destroyed: true }), true);
  assert.equal(isClientAbort(new Error('Request aborted'), { destroyed: false }), false);
  assert.equal(isClientAbort(new Error('boom'), { destroyed: true }), false);
  assert.equal(isClientAbort(undefined, undefined), false);
});
