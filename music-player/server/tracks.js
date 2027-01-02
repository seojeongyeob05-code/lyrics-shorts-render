import crypto from 'node:crypto';
import { createReadStream } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import { parseFile } from 'music-metadata';
import { transaction } from './db.js';
import { forLog } from './auth.js';

export const AUDIO_TYPES = new Map([
  ['.mp3', 'audio/mpeg'],
  ['.flac', 'audio/flac'],
  ['.m4a', 'audio/mp4'],
  ['.aac', 'audio/aac'],
  ['.ogg', 'audio/ogg'],
  ['.opus', 'audio/ogg'],
  ['.wav', 'audio/wav'],
  ['.webm', 'audio/webm'],
]);

const LYRICS_EXT = '.lrc';

const COVER_EXT = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif' };

export function toTrackJson(row) {
  return {
    id: row.id,
    title: row.title,
    artist: row.artist,
    album: row.album,
    trackNo: row.track_no,
    discNo: row.disc_no,
    duration: row.duration,
    hasCover: Boolean(row.cover),
    hasLyrics: Boolean(row.lyrics),
    createdAt: row.created_at,
    playCount: row.play_count ?? 0,
    lastPlayedAt: row.last_played_at ?? null,
  };
}

// 브라우저가 multipart 파일명을 UTF-8로 보내도 latin1로 해석되는 경우가 있어 되돌린다.
// macOS는 한글을 자모 분리(NFD) 형태로 보내므로 NFC로 합쳐 검색·정렬이 되게 한다.
function decodeName(name) {
  const fixed = Buffer.from(name, 'latin1').toString('utf8');
  return (fixed.includes('�') ? name : fixed).normalize('NFC');
}

const tagText = (value) => value?.trim().normalize('NFC') || null;

// 파일 내용의 SHA-256. 같은 파일을 다시 올렸는지 확인하는 데 쓴다.
export async function hashFile(filePath) {
  const hash = crypto.createHash('sha256');
  for await (const chunk of createReadStream(filePath)) hash.update(chunk);
  return hash.digest('hex');
}

// 중복 검사 기능 이전에 올라간 곡의 해시를 백그라운드에서 채운다.
export async function backfillHashes(db, musicDir) {
  const missing = db.prepare('SELECT id, filename FROM tracks WHERE hash IS NULL').all();
  const update = db.prepare('UPDATE tracks SET hash = ? WHERE id = ?');
  for (const { id, filename } of missing) {
    try {
      update.run(await hashFile(path.join(musicDir, filename)), id);
    } catch {
      // 파일이 없거나 읽을 수 없으면 건너뛴다.
    }
  }
  return missing.length;
}

export const MAX_LYRICS = 100_000;
export const MAX_BULK = 1000;

function lrcTimestamp(ms) {
  const cs = Math.round(ms / 10);
  const pad = (n) => String(n).padStart(2, '0');
  return `[${pad(Math.floor(cs / 6000))}:${pad(Math.floor(cs / 100) % 60)}.${pad(cs % 100)}]`;
}

// 파일 태그에 들어 있는 가사를 LRC 텍스트로 바꾼다. 싱크 가사가 있으면 그것을, 없으면 일반 가사를 쓴다.
export function lyricsFromTags(tags = []) {
  const synced = tags.find((t) => t.syncText?.length && t.timeStampFormat === 2); // 2 = 밀리초
  if (synced) return synced.syncText.map((l) => lrcTimestamp(l.timestamp ?? 0) + (l.text ?? '')).join('\n');
  const plain = tags.find((t) => t.text?.trim());
  return plain ? plain.text.trim().slice(0, MAX_LYRICS) : null;
}

// 가사 파일은 UTF-8이 아니면 한국어 환경에서 흔한 EUC-KR(CP949)로 읽는다.
export function decodeLyricsFile(buffer) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    return new TextDecoder('euc-kr').decode(buffer);
  }
}

// "봄날의 노래.mp3"와 "봄날의 노래.lrc"를 짝짓는 키 (확장자 제외, 대소문자·자모 분리 무시)
const pairKey = (name) => path.basename(name, path.extname(name)).normalize('NFC').trim().toLowerCase();

async function readMetadata(filePath) {
  try {
    const { common, format } = await parseFile(filePath);
    return { common, duration: format.duration ?? null };
  } catch {
    return { common: {}, duration: null };
  }
}

export function createTracksRouter(db, config) {
  const { musicDir, coverDir } = config;
  const router = Router();

  const upload = multer({
    storage: multer.diskStorage({
      destination: musicDir,
      filename: (_req, file, cb) => cb(null, crypto.randomUUID() + path.extname(file.originalname).toLowerCase()),
    }),
    limits: { fileSize: config.maxUploadMb * 1024 * 1024, files: config.maxUploadFiles },
    fileFilter: (req, file, cb) => {
      file.originalname = decodeName(file.originalname);
      const ext = path.extname(file.originalname).toLowerCase();
      const ok = AUDIO_TYPES.has(ext) || ext === LYRICS_EXT;
      if (!ok) (req.rejected ??= []).push(file.originalname);
      cb(null, ok);
    },
  });

  const getTrack = (id) => db.prepare('SELECT * FROM tracks WHERE id = ?').get(Number(id));

  router.get('/', (_req, res) => {
    const rows = db.prepare(`
      SELECT * FROM tracks
      ORDER BY COALESCE(artist, '') COLLATE NOCASE, COALESCE(album, '') COLLATE NOCASE,
               COALESCE(disc_no, 0), COALESCE(track_no, 0), title COLLATE NOCASE
    `).all();
    res.json(rows.map(toTrackJson));
  });

  router.post('/', upload.array('files'), async (req, res) => {
    const files = req.files ?? [];
    const isLyrics = (f) => path.extname(f.filename) === LYRICS_EXT;
    let result;
    try {
      result = await saveUploads(files.filter((f) => !isLyrics(f)), files.filter(isLyrics), req.rejected ?? []);
    } finally {
      // 가사 파일은 읽어서 DB에 넣었으니 디스크에 남기지 않는다.
      // 응답보다 먼저 지운다 (응답 뒤에 지우면 응답을 받은 직후엔 파일이 아직 남아 있을 수 있었음).
      await Promise.all(files.filter(isLyrics).map((f) => fs.rm(f.path, { force: true })));
      // 중간에 오류가 나서 DB에 들어가지 못한 곡의 음원·표지는 주인 없는 파일로 남으므로 지운다.
      // (정상일 때는 모두 DB에 있거나 중복이라 이미 지워졌으므로 아무 일도 하지 않는다)
      const known = db.prepare('SELECT 1 FROM tracks WHERE filename = ?');
      const orphans = files.filter((f) => !isLyrics(f) && !known.get(f.filename));
      await Promise.all(orphans.flatMap((f) => [
        fs.rm(f.path, { force: true }),
        ...Object.values(COVER_EXT).map((ext) => fs.rm(path.join(coverDir, path.basename(f.filename, path.extname(f.filename)) + ext), { force: true })),
      ]));
    }
    res.status(201).json(result);
  });

  async function saveUploads(audioFiles, lyricFiles, rejected) {
    const insert = db.prepare(`
      INSERT INTO tracks (title, artist, album, track_no, disc_no, duration, filename, mime, size, cover, created_at, hash, lyrics)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const findByHash = db.prepare('SELECT id, title FROM tracks WHERE hash = ?');
    const added = [];
    const duplicates = [];
    const batch = new Map(); // 이번에 올린 음원 파일 이름 → 곡 id (중복이면 기존 곡)
    for (const file of audioFiles) {
      const ext = path.extname(file.filename);
      // 내용이 같은 파일이 이미 있으면 새로 받은 파일은 지우고 건너뛴다 (같은 요청 안의 중복도 포함).
      const hash = await hashFile(file.path);
      const existing = findByHash.get(hash);
      if (existing) {
        await fs.rm(file.path, { force: true });
        duplicates.push({ name: file.originalname, existing: { id: existing.id, title: existing.title } });
        batch.set(pairKey(file.originalname), existing.id);
        continue;
      }
      const { common, duration } = await readMetadata(file.path);

      let cover = null;
      const pic = common.picture?.[0];
      if (pic && COVER_EXT[pic.format]) {
        cover = path.basename(file.filename, ext) + COVER_EXT[pic.format];
        await fs.writeFile(path.join(coverDir, cover), pic.data);
      }

      const title = tagText(common.title) || path.basename(file.originalname, path.extname(file.originalname));
      const { lastInsertRowid } = insert.run(
        title,
        tagText(common.artist),
        tagText(common.album),
        common.track?.no ?? null,
        common.disk?.no ?? null,
        duration,
        file.filename,
        AUDIO_TYPES.get(ext),
        file.size,
        cover,
        Date.now(),
        hash,
        lyricsFromTags(common.lyrics),
      );
      added.push(toTrackJson(getTrack(lastInsertRowid)));
      batch.set(pairKey(file.originalname), Number(lastInsertRowid));
    }

    const lyrics = await attachLyricsFiles(lyricFiles, batch);
    const refreshed = added.map((t) => toTrackJson(getTrack(t.id))); // 가사가 붙었으면 hasLyrics 반영
    return { added: refreshed, duplicates, rejected, lyrics };
  }

  // .lrc 파일을 같은 이름의 음원(이번 업로드) 또는 제목이 같은 기존 곡 하나에 붙인다.
  async function attachLyricsFiles(lyricFiles, batch) {
    const attached = [];
    const unmatched = [];
    if (!lyricFiles.length) return { attached, unmatched };
    const byTitle = new Map();
    for (const { id, title } of db.prepare('SELECT id, title FROM tracks').all()) {
      const key = pairKey(title + LYRICS_EXT);
      byTitle.set(key, byTitle.has(key) ? null : id); // 같은 제목이 여럿이면 어느 곡인지 알 수 없음
    }
    const setLyrics = db.prepare('UPDATE tracks SET lyrics = ? WHERE id = ?');
    for (const file of lyricFiles) {
      const key = pairKey(file.originalname);
      const id = batch.get(key) ?? byTitle.get(key);
      const text = decodeLyricsFile(await fs.readFile(file.path)).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim().normalize('NFC');
      if (!id || !text || text.length > MAX_LYRICS) {
        unmatched.push(file.originalname);
        continue;
      }
      setLyrics.run(text, id);
      attached.push({ name: file.originalname, trackId: id, title: getTrack(id).title });
    }
    return { attached, unmatched };
  }

  // 곡 정보 수정. 제목은 필수, 아티스트·앨범은 비우면 '알 수 없음'으로 돌아간다. 파일 태그는 건드리지 않는다.
  router.patch('/:id', (req, res) => {
    const track = getTrack(req.params.id);
    if (!track) return res.status(404).json({ error: '곡을 찾을 수 없습니다' });
    const fields = {};
    for (const key of ['title', 'artist', 'album']) {
      if (!(key in (req.body ?? {}))) continue;
      const value = req.body[key];
      if (value !== null && typeof value !== 'string') return res.status(400).json({ error: '값이 올바르지 않습니다' });
      const text = tagText(value ?? '');
      if (text && text.length > 200) return res.status(400).json({ error: '200자를 넘을 수 없습니다' });
      fields[key] = text;
    }
    if ('title' in fields && !fields.title) return res.status(400).json({ error: '제목은 비울 수 없습니다' });
    if (!Object.keys(fields).length) return res.status(400).json({ error: '바꿀 내용이 없습니다' });
    const sets = Object.keys(fields).map((k) => `${k} = ?`).join(', ');
    db.prepare(`UPDATE tracks SET ${sets} WHERE id = ?`).run(...Object.values(fields), track.id);
    res.json(toTrackJson(getTrack(track.id)));
  });

  // 한 번 들었음을 기록한다. 언제 셀지(절반 이상 들었을 때)는 브라우저가 정한다.
  router.post('/:id/plays', (req, res) => {
    const track = getTrack(req.params.id);
    if (!track) return res.status(404).json({ error: '곡을 찾을 수 없습니다' });
    db.prepare('UPDATE tracks SET play_count = play_count + 1, last_played_at = ? WHERE id = ?').run(Date.now(), track.id);
    const updated = getTrack(track.id);
    res.json({ playCount: updated.play_count, lastPlayedAt: updated.last_played_at });
  });

  router.get('/:id/lyrics', (req, res) => {
    const track = getTrack(req.params.id);
    if (!track) return res.status(404).json({ error: '곡을 찾을 수 없습니다' });
    res.json({ lyrics: track.lyrics ?? null });
  });

  // 가사 저장. 빈 값이나 null이면 가사를 지운다.
  router.put('/:id/lyrics', (req, res) => {
    const track = getTrack(req.params.id);
    if (!track) return res.status(404).json({ error: '곡을 찾을 수 없습니다' });
    const value = req.body?.lyrics;
    if (value != null && typeof value !== 'string') return res.status(400).json({ error: '가사는 문자열이어야 합니다' });
    const lyrics = value?.replace(/\r\n?/g, '\n').trim().normalize('NFC') || null;
    if (lyrics && lyrics.length > MAX_LYRICS) return res.status(400).json({ error: '가사가 너무 깁니다' });
    db.prepare('UPDATE tracks SET lyrics = ? WHERE id = ?').run(lyrics, track.id);
    res.json(toTrackJson(getTrack(track.id)));
  });

  // DB에서 먼저 한꺼번에 지우고(하나라도 실패하면 모두 취소), 그다음 파일을 지운다.
  async function removeTracks(tracks) {
    const del = db.prepare('DELETE FROM tracks WHERE id = ?');
    transaction(db, () => tracks.forEach((t) => del.run(t.id)));
    for (const t of tracks) {
      await fs.rm(path.join(musicDir, t.filename), { force: true });
      if (t.cover) await fs.rm(path.join(coverDir, t.cover), { force: true });
    }
  }

  router.delete('/:id', async (req, res) => {
    const track = getTrack(req.params.id);
    if (!track) return res.status(404).json({ error: '곡을 찾을 수 없습니다' });
    await removeTracks([track]);
    res.status(204).end();
  });

  // 라이브러리 점검: 데이터 폴더의 music 폴더에서 음원 파일이 사라진 곡을 찾는다 (손으로 정리하다 지운 경우 등).
  router.get('/check', async (_req, res) => {
    const rows = db.prepare('SELECT id, title, artist, filename FROM tracks ORDER BY title COLLATE NOCASE').all();
    const exists = await Promise.all(rows.map((t) => fs.access(path.join(musicDir, t.filename)).then(() => true, () => false)));
    const missing = rows.filter((_, i) => !exists[i]).map(({ id, title, artist }) => ({ id, title, artist }));
    if (missing.length) console.log(`라이브러리 점검: ${rows.length}곡 중 음원 파일이 없는 곡 ${missing.length}개`);
    res.json({ total: rows.length, missing });
  });

  // 여러 곡 삭제. 이미 없는 곡은 missing으로 알려 주고 나머지는 지운다.
  router.post('/bulk-delete', async (req, res) => {
    const ids = req.body?.trackIds;
    if (!Array.isArray(ids) || !ids.length || ids.length > MAX_BULK || !ids.every(Number.isInteger)) {
      return res.status(400).json({ error: `삭제할 곡 번호를 1~${MAX_BULK}개 보내 주세요` });
    }
    const unique = [...new Set(ids)];
    const found = unique.map((id) => getTrack(id)).filter(Boolean);
    await removeTracks(found);
    const deleted = found.map((t) => t.id);
    res.json({ deleted, missing: unique.filter((id) => !deleted.includes(id)) });
  });

  // sendFile이 Range 요청을 처리하므로 탐색바로 구간 이동이 된다.
  router.get('/:id/stream', (req, res, next) => {
    const track = getTrack(req.params.id);
    if (!track) return res.status(404).json({ error: '곡을 찾을 수 없습니다' });
    res.sendFile(track.filename, {
      root: musicDir,
      headers: { 'Content-Type': track.mime, 'Cache-Control': 'private, max-age=86400' },
    }, (err) => {
      if (!err || res.headersSent) return;
      // 누군가 데이터 폴더의 music 폴더에서 파일을 지우거나 옮긴 경우: 서버 고장이 아니니 긴 오류 대신 한 줄과 안내만
      if (err.code === 'ENOENT') {
        console.log(`음원 파일이 없음: 곡 ${track.id} '${forLog(track.title, 80)}' (${forLog(track.filename, 80)})`);
        return res.status(404).json({ error: '음원 파일이 서버에 없습니다', missingFile: true });
      }
      next(err);
    });
  });

  router.get('/:id/cover', (req, res, next) => {
    const track = getTrack(req.params.id);
    if (!track?.cover) return res.status(404).end();
    res.sendFile(track.cover, {
      root: coverDir,
      headers: { 'Cache-Control': 'private, max-age=604800' },
    }, (err) => {
      if (!err || res.headersSent) return;
      if (err.code === 'ENOENT') return res.status(404).end(); // 표지 파일만 사라짐: 화면은 기본 그림을 보여 줌
      next(err);
    });
  });

  return router;
}
