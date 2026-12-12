// 影音轉換：用瀏覽器內建的 WebCodecs 編解碼，Mediabunny 負責拆封裝與封裝。
// 檔案一段一段讀（BlobSource），輸出也分段收集，大影片不會整支讀進記憶體。
// 瀏覽器沒有的編碼器（MP3、FLAC）用 Mediabunny 的 wasm 擴充補上；GIF 用 gifenc。
import {
  Input, Output, Conversion, BlobSource, StreamTarget, ALL_FORMATS, CanvasSink, canEncodeAudio,
  Mp4OutputFormat, MovOutputFormat, WebMOutputFormat, MkvOutputFormat, Mp3OutputFormat, WavOutputFormat,
  OggOutputFormat, FlacOutputFormat, QUALITY_LOW, QUALITY_MEDIUM, QUALITY_HIGH,
} from 'mediabunny';
import { registerMp3Encoder } from '@mediabunny/mp3-encoder';
import { registerFlacEncoder } from '@mediabunny/flac-encoder';
import { GIFEncoder, quantize, applyPalette } from 'gifenc';

export const VIDEO_EXT = /\.(mp4|m4v|mov|webm|mkv)$/i;
export const AUDIO_EXT = /\.(mp3|wav|m4a|aac|ogg|oga|opus|flac)$/i;

/** 輸出格式：副檔名 → [封裝, MIME] */
export const CONTAINERS = {
  mp4: [() => new Mp4OutputFormat({ fastStart: false }), 'video/mp4'],
  mov: [() => new MovOutputFormat({ fastStart: false }), 'video/quicktime'],
  webm: [() => new WebMOutputFormat(), 'video/webm'],
  mkv: [() => new MkvOutputFormat(), 'video/x-matroska'],
  mp3: [() => new Mp3OutputFormat(), 'audio/mpeg'],
  wav: [() => new WavOutputFormat(), 'audio/wav'],
  m4a: [() => new Mp4OutputFormat({ fastStart: false }), 'audio/mp4'],
  ogg: [() => new OggOutputFormat(), 'audio/ogg'],
  flac: [() => new FlacOutputFormat(), 'audio/flac'],
};
export const AUDIO_CODEC = { mp3: 'mp3', wav: 'pcm-s16', m4a: 'aac', ogg: 'opus', flac: 'flac' };
const QUALITY = { low: QUALITY_LOW, medium: QUALITY_MEDIUM, high: QUALITY_HIGH };

export class Stopped extends Error { constructor() { super('stopped'); } }

let extras = null;
/** 瀏覽器不會編 MP3、FLAC 時才登記 wasm 編碼器（第一次用到才做）。 */
export const ensureEncoders = () => extras ??= (async () => {
  if (!(await canEncodeAudio('mp3'))) registerMp3Encoder();
  if (!(await canEncodeAudio('flac'))) registerFlacEncoder();
})();

export const open = file => new Input({ source: new BlobSource(file), formats: ALL_FORMATS });

/**
 * 分段收集輸出：依位置寫入，回頭改檔頭也可以。
 * 累積到一定大小就收成 Blob（瀏覽器可放到磁碟），不會留一大塊在記憶體。
 */
export function blobTarget() {
  const segs = []; // { start, part: Uint8Array | Blob }，連續排好
  let end = 0, loose = 0;
  const size = s => s.part.size ?? s.part.length;
  const compact = () => {
    let i = segs.length;
    while (i > 0 && !(segs[i - 1].part instanceof Blob)) i--;
    const tail = segs.splice(i);
    if (tail.length) segs.push({ start: tail[0].start, part: new Blob(tail.map(s => s.part)) });
    loose = 0;
  };
  const append = data => { segs.push({ start: end, part: data }); end += data.length; loose += data.length; if (loose > 32 << 20) compact(); };
  const patch = (pos, data) => {
    // 找出被覆蓋的區段；陣列直接改，Blob 切開換掉中間那段
    let i = segs.length - 1;
    while (i > 0 && segs[i].start > pos) i--;
    for (let off = 0; off < data.length && i < segs.length; i++) {
      const s = segs[i], at = pos + off - s.start, n = Math.min(data.length - off, size(s) - at);
      if (n <= 0) continue;
      const piece = data.subarray(off, off + n);
      if (s.part instanceof Blob) {
        const parts = [{ start: s.start, part: s.part.slice(0, at) }, { start: s.start + at, part: piece.slice() }, { start: s.start + at + n, part: s.part.slice(at + n) }].filter(p => size(p));
        segs.splice(i, 1, ...parts); i += parts.length - 1;
      } else s.part.set(piece, at);
      off += n;
    }
  };
  const writable = new WritableStream({
    write({ data, position }) {
      data = data.slice();
      if (position > end) append(new Uint8Array(position - end));
      if (position === end) return append(data);
      const inside = Math.min(data.length, end - position);
      patch(position, data.subarray(0, inside));
      if (inside < data.length) append(data.slice(inside));
    },
  });
  return { target: new StreamTarget(writable, { chunked: true, chunkSize: 4 << 20 }), blob: type => new Blob(segs.map(s => s.part), { type }) };
}

/** 讀出長度、尺寸，並做一張小縮圖。 */
export async function probe(file) {
  const input = open(file);
  try {
    const video = await input.getPrimaryVideoTrack(), audio = await input.getPrimaryAudioTrack();
    if (!video && !audio) throw new Error('no tracks');
    const duration = await input.computeDuration();
    const info: { duration: number; video: boolean; audio: boolean; width?: number; height?: number; thumb?: HTMLCanvasElement } = { duration, video: !!video, audio: !!audio };
    if (video) {
      Object.assign(info, { width: video.displayWidth, height: video.displayHeight });
      try {
        const sink = new CanvasSink(video, { width: 96, height: 96, fit: 'contain' });
        const shot = await sink.getCanvas(await video.getFirstTimestamp());
        if (shot) info.thumb = toCanvas(shot.canvas);
      } catch (e) { console.warn(e); }
    }
    return info;
  } finally { input.dispose(); }
}

const toCanvas = c => {
  if (c instanceof HTMLCanvasElement) return c;
  const out = Object.assign(document.createElement('canvas'), { width: c.width, height: c.height });
  out.getContext('2d').drawImage(c, 0, 0);
  return out;
};

/** 依輸入檔判斷「格式不變」時要用的輸出格式。 */
export async function sameFormat(file) {
  const ext = file.name.match(/\.(\w+)$/)?.[1].toLowerCase();
  if (CONTAINERS[ext]) return ext;
  if (ext === 'm4v') return 'mp4';
  if (/^(oga|opus)$/.test(ext)) return 'ogg';
  if (ext === 'aac') return 'm4a';
  const input = open(file);
  try { const f = (await input.getFormat()).name.toLowerCase(); return f.includes('webm') ? 'webm' : f.includes('matroska') ? 'mkv' : f.includes('quicktime') ? 'mov' : 'mp4'; }
  finally { input.dispose(); }
}

/** 跑一次轉換，stopped() 變成 true 就中止。 */
async function run(file, ext, opts, { progress, stopped }) {
  await ensureEncoders();
  const input = open(file), { target, blob } = blobTarget();
  const output = new Output({ format: CONTAINERS[ext][0](), target });
  let timer;
  try {
    const conv = await Conversion.init({ input, output, showWarnings: false, ...opts });
    const lost = conv.discardedTracks.filter(d => d.reason !== 'discarded_by_user');
    if (!conv.isValid) {
      const why = lost.map(d => d.reason);
      throw new Error(why.includes('no_encodable_target_codec') ? '瀏覽器無法編成這個格式' : why.some(r => /source_codec/.test(r)) ? '瀏覽器無法解開這個檔案的編碼' : '這個檔案無法轉成這個格式');
    }
    conv.onProgress = p => progress?.(p);
    timer = setInterval(() => { if (stopped?.()) { clearInterval(timer); conv.cancel(); } }, 100);
    await conv.execute();
    if (stopped?.()) throw new Stopped();
    return { blob: blob(CONTAINERS[ext][1]), lost: lost.map(d => d.track.type) };
  } catch (e) {
    if (stopped?.()) throw new Stopped();
    throw e;
  } finally { clearInterval(timer); input.dispose(); }
}

const evenScale = (track, short) => {
  const w = track.displayWidth, h = track.displayHeight, s = Math.min(w, h);
  if (!short || s <= short) return {};
  const k = short / s, even = n => Math.max(2, Math.round(n * k / 2) * 2);
  return { width: even(w), height: even(h), fit: 'fill' };
};

/** 影片轉格式、壓縮：res 是短邊像素（0 = 原尺寸），quality 是 low／medium／high。 */
export const convertVideo = (file, { format, res, quality, trim }: { format: string; res: number; quality: string; trim?: { start: number; end: number } }, ctl) =>
  run(file, format, {
    video: track => ({ ...evenScale(track, res), quality: QUALITY[quality], forceTranscode: true }),
    audio: { quality: QUALITY[quality] },
    trim,
  }, ctl);

/** 取出聲音或音檔互轉。bitrate 只用在 MP3、M4A、OGG。 */
export const convertAudio = (file, { format, bitrate, trim }: { format: string; bitrate: number; trim?: { start: number; end: number } }, ctl) =>
  run(file, format, {
    video: { discard: true },
    audio: { codec: AUDIO_CODEC[format], ...(format === 'wav' || format === 'flac' ? {} : { bitrate }), forceTranscode: true },
    trim,
  }, ctl);

/** 剪一段，格式不變；能直接複製就不重新編碼。 */
export const cutClip = async (file, trim, ctl) => {
  const ext = await sameFormat(file);
  return { ext, ...await run(file, ext, { trim }, ctl) };
};

/** 影片的一段轉成 GIF。 */
export async function makeGif(file, { start, end, width, fps }, { progress, stopped }) {
  const input = open(file);
  try {
    const video = await input.getPrimaryVideoTrack();
    if (!video) throw new Error('這個檔案沒有影像');
    const w = Math.min(width, video.displayWidth);
    const sink = new CanvasSink(video, { width: w, height: Math.max(2, Math.round(video.displayHeight * w / video.displayWidth)), fit: 'fill' });
    const first = await video.getFirstTimestamp();
    const times = [];
    for (let t = Math.max(start, first); t < end - 1e-6; t += 1 / fps) times.push(t);
    if (!times.length) times.push(Math.max(start, first));
    const gif = GIFEncoder(), delay = Math.round(1000 / fps);
    let n = 0, work = null;
    for await (const shot of sink.canvasesAtTimestamps(times)) {
      if (stopped?.()) throw new Stopped();
      if (shot) {
        const c = shot.canvas;
        work ??= new OffscreenCanvas(c.width, c.height).getContext('2d', { willReadFrequently: true }); // 每張都要讀像素
        work.drawImage(c, 0, 0);
        const { data, width: cw, height: ch } = work.getImageData(0, 0, c.width, c.height);
        const palette = quantize(data, 256);
        gif.writeFrame(applyPalette(data, palette), cw, ch, { palette, delay, repeat: 0 });
      }
      progress?.(++n / times.length);
    }
    gif.finish();
    return { blob: new Blob([gif.bytes()], { type: 'image/gif' }), frames: n };
  } finally { input.dispose(); }
}

/** 擷取某個時間點的畫面。 */
export async function grabFrame(file, at, type = 'image/png') {
  const input = open(file);
  try {
    const video = await input.getPrimaryVideoTrack();
    if (!video) throw new Error('這個檔案沒有影像');
    const sink = new CanvasSink(video);
    const shot = await sink.getCanvas(Math.max(at, await video.getFirstTimestamp()));
    if (!shot) throw new Error('這個時間點沒有畫面');
    const c = shot.canvas as OffscreenCanvas & HTMLCanvasElement; // 可能是 OffscreenCanvas 或 <canvas>，下面依有沒有 convertToBlob 分開處理
    return c.convertToBlob ? c.convertToBlob({ type, quality: 0.92 }) : new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error('無法存成圖片')), type, 0.92));
  } finally { input.dispose(); }
}

/** 秒數 → 「1:02.5」；有小時就是「1:02:03.0」 */
export const clock = (s, digits = 1) => {
  if (!Number.isFinite(s)) return '';
  const sign = s < 0 ? '-' : ''; s = Math.abs(s);
  const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, sec = (s % 60).toFixed(digits).padStart(digits ? 3 + digits : 2, '0');
  return sign + (h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`);
};
/** 「1:02.5」、「62.5」、「1:02:03」 → 秒數；看不懂就是 NaN，空白是 null */
export const parseClock = text => {
  const s = text.trim().replace(/：/g, ':').replace(/[０-９．]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0));
  if (!s) return null;
  if (!/^\d+(:\d+){0,2}(\.\d+)?$/.test(s)) return NaN;
  return s.split(':').reduce((t, p) => t * 60 + parseFloat(p), 0);
};
