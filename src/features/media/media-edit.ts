// 影音編輯：把一或多段（同一檔或不同檔）依序接起來，邊解碼邊加工邊編碼。
// 畫面：裁切、旋轉、翻轉、亮度對比飽和度、文字；聲音：音量、自動平衡、淡入淡出、換配樂；時間：變速。
// 一張一張畫面、一小段一小段聲音處理，不會把整支影片讀進記憶體。
import {
  Output, CanvasSink, AudioSampleSink, VideoSample, AudioSample, VideoSampleSource, AudioSampleSource,
  getFirstEncodableVideoCodec, getFirstEncodableAudioCodec, QUALITY_HIGH,
} from 'mediabunny';
import { CONTAINERS, AUDIO_CODEC, ensureEncoders, open, blobTarget, Stopped } from './media';

const even = n => Math.max(2, Math.round(n / 2) * 2);
const PRESETS = { '1:1': 1, '16:9': 16 / 9, '9:16': 9 / 16, '4:3': 4 / 3, '3:4': 3 / 4 };

/** 裁切範圍換成像素：mode 是 none／custom／1:1 等，rect 是 0～1 的相對位置（custom 才用）。 */
export function cropPixels(w: number, h: number, { mode = 'none', rect }: { mode?: string; rect?: { x: number; y: number; w: number; h: number } } = {}) {
  if (mode === 'custom' && rect) {
    const left = Math.round(rect.x * w), top = Math.round(rect.y * h);
    return { left, top, width: Math.max(2, Math.min(w - left, Math.round(rect.w * w))), height: Math.max(2, Math.min(h - top, Math.round(rect.h * h))) };
  }
  const k = PRESETS[mode];
  if (!k) return null;
  const width = Math.min(w, Math.round(h * k)), height = Math.min(h, Math.round(w / k));
  return { left: Math.round((w - width) / 2), top: Math.round((h - height) / 2), width, height };
}

/** 一段聲音一段聲音改取樣率（也拿來變速），兩點之間線性內插。 */
class Resampler {
  step: number; pos: number; prev: number[] | null;
  constructor(step: number) { this.step = step; this.pos = 0; this.prev = null; }
  /** planes：各聲道的 Float32Array；emit(左, 右) 回傳 false 就停。 */
  push(planes, emit) {
    const n = planes[0].length, L = planes[0], R = planes[1] ?? planes[0];
    if (!n) return true;
    const p = this.prev ?? [L[0], R[0]];
    while (this.pos < n - 1) {
      const i = Math.floor(this.pos), f = this.pos - i;
      const l0 = i < 0 ? p[0] : L[i], r0 = i < 0 ? p[1] : R[i];
      if (emit(l0 + (L[i + 1] - l0) * f, r0 + (R[i + 1] - r0) * f) === false) return false;
      this.pos += this.step;
    }
    this.pos -= n; this.prev = [L[n - 1], R[n - 1]];
    return true;
  }
}

/** 讀出一段聲音的各聲道（取 [start, end) 秒，超出的部分切掉）。 */
async function* planesOf(track, start, end, stopped) {
  const rate = track.sampleRate;
  for await (const s of new AudioSampleSink(track).samples(start, end)) {
    try {
      if (stopped?.()) throw new Stopped();
      const from = Math.max(0, Math.round((start - s.timestamp) * rate)), to = Math.min(s.numberOfFrames, Math.round((end - s.timestamp) * rate));
      if (to <= from) continue;
      const planes = [];
      for (let c = 0; c < Math.min(2, s.numberOfChannels); c++) {
        const a = new Float32Array(s.numberOfFrames);
        s.copyTo(a, { planeIndex: c, format: 'f32-planar' });
        planes.push(a.subarray(from, to));
      }
      yield { planes, at: s.timestamp + from / rate };
    } finally { s.close(); }
  }
}

/**
 * plan = {
 *   ext: 輸出格式（mp4、webm、mp3…），speed: 速度倍數,
 *   segments: [{ file, start, end }] 依序接起來,
 *   video: { crop, rotate, flip: 'none'|'h'|'v', brightness, contrast, saturate, text, textPos, textSize } 或 null（只要聲音）,
 *   audio: { volume, normalize, fadeIn, fadeOut, music（File，取代原本的聲音） },
 * }
 */
export async function renderEdit(plan, { progress, stopped }) {
  await ensureEncoders();
  const { ext, speed = 1, segments, video: look, audio: sound } = plan;
  const inputs = new Map(), tracks = new Map();
  const use = async file => {
    if (!inputs.has(file)) {
      const input = open(file);
      inputs.set(file, input);
      tracks.set(file, { video: await input.getPrimaryVideoTrack(), audio: await input.getPrimaryAudioTrack() });
    }
    return tracks.get(file);
  };
  const { target, blob } = blobTarget();
  const output = new Output({ format: CONTAINERS[ext][0](), target });
  try {
    for (const s of segments) await use(s.file);
    if (sound.music) await use(sound.music);
    const lengths = segments.map(s => (s.end - s.start) / speed), total = lengths.reduce((a, b) => a + b, 0);
    if (!(total > 0)) throw new Error('沒有可以輸出的片段');

    /* ---------- 影像：大小以第一段為準，其他段等比縮放、補黑邊 ---------- */
    const firstVideo = look && segments.map(s => tracks.get(s.file).video).find(Boolean);
    let vsrc = null, W = 0, H = 0;
    if (firstVideo) {
      const c = cropPixels(firstVideo.displayWidth, firstVideo.displayHeight, look.crop) ?? { width: firstVideo.displayWidth, height: firstVideo.displayHeight };
      const turned = look.rotate % 180 !== 0;
      W = even(turned ? c.height : c.width); H = even(turned ? c.width : c.height);
      const codec = await getFirstEncodableVideoCodec(output.format.getSupportedVideoCodecs(), { width: W, height: H });
      if (!codec) throw new Error('瀏覽器無法編成這個格式');
      vsrc = new VideoSampleSource({ codec, bitrate: QUALITY_HIGH });
      output.addVideoTrack(vsrc);
    }
    /* ---------- 聲音：有配樂就用配樂，否則用各段原本的聲音 ---------- */
    const hasSound = !!sound.music || segments.some(s => tracks.get(s.file).audio);
    let asrc = null, RATE = 48000;
    if (hasSound && sound.volume > 0) {
      const firstAudio = sound.music ? tracks.get(sound.music).audio : segments.map(s => tracks.get(s.file).audio).find(Boolean);
      if (!firstAudio) throw new Error('配樂檔沒有聲音');
      if (!/ogg|webm|mkv/.test(ext) && [44100, 48000].includes(firstAudio.sampleRate)) RATE = firstAudio.sampleRate; // Opus 只收 48000
      const codec = AUDIO_CODEC[ext] ?? await getFirstEncodableAudioCodec(output.format.getSupportedAudioCodecs(), { numberOfChannels: 2, sampleRate: RATE });
      if (!codec) throw new Error('瀏覽器無法編成這個格式');
      asrc = new AudioSampleSource({ codec, ...(/^(pcm|flac)/.test(codec) ? {} : { bitrate: 192000 }) });
      output.addAudioTrack(asrc);
    }
    if (!vsrc && !asrc) throw new Error('沒有畫面也沒有聲音可以輸出');

    // 每一段聲音從哪裡來：[音軌, 開始, 結束, 速度, 要輸出幾格]
    const feeds = sound.music
      ? [[tracks.get(sound.music).audio, 0, total, 1, Math.round(total * RATE)]]
      : segments.map((s, i) => [tracks.get(s.file).audio, s.start, s.end, speed, Math.round(lengths[i] * RATE)]);

    // 自動音量平衡：先掃一遍找最大音量，調到 -1 dBFS
    let gain = sound.volume;
    if (asrc && sound.normalize) {
      let peak = 0;
      for (const [track, a, b] of feeds) {
        if (!track) continue;
        for await (const { planes } of planesOf(track, a, b, stopped)) for (const p of planes) for (let k = 0; k < p.length; k++) { const v = Math.abs(p[k]); if (v > peak) peak = v; }
      }
      gain = peak > 1e-4 ? Math.min(20, 0.891 / peak) : 1;
    }

    let vDone = 0, aDone = 0;
    const report = () => progress?.(vsrc && asrc ? (vDone + aDone) / 2 : vsrc ? vDone : aDone);
    await output.start();

    const pumpVideo = async () => {
      const canvas = new OffscreenCanvas(W, H), ctx = canvas.getContext('2d');
      const filter = `brightness(${look.brightness}) contrast(${look.contrast}) saturate(${look.saturate})`;
      const px = Math.round(H * ({ s: 0.05, m: 0.08, l: 0.12 }[look.textSize] ?? 0.08));
      let offset = 0;
      for (const [i, s] of segments.entries()) {
        const track = tracks.get(s.file).video, len = lengths[i];
        if (track) {
          const crop = cropPixels(track.displayWidth, track.displayHeight, look.crop);
          const sink = new CanvasSink(track, crop ? { crop } : {});
          let last = -1;
          for await (const shot of sink.canvases(s.start, s.end)) {
            if (stopped?.()) throw new Stopped();
            const t = Math.max(0, (shot.timestamp - s.start) / speed);
            if (t <= last) continue;
            if (t >= len) break;
            const src = shot.canvas, turned = look.rotate % 180 !== 0;
            const sw = turned ? src.height : src.width, sh = turned ? src.width : src.height, k = Math.min(W / sw, H / sh);
            ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.filter = 'none'; ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
            ctx.filter = filter;
            ctx.translate(W / 2, H / 2);
            ctx.scale(look.flip === 'h' ? -1 : 1, look.flip === 'v' ? -1 : 1); // 先轉再翻：翻轉以輸出的方向為準
            ctx.rotate(look.rotate * Math.PI / 180);
            ctx.drawImage(src, -src.width * k / 2, -src.height * k / 2, src.width * k, src.height * k);
            ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.filter = 'none';
            if (look.text) drawText(ctx, look.text, look.textPos, px, W, H);
            const sample = new VideoSample(canvas, { timestamp: offset + t, duration: Math.max(1e-3, Math.min(shot.duration / speed, len - t)) });
            try { await vsrc.add(sample); } finally { sample.close(); }
            last = t; vDone = (offset + t) / total; report();
          }
        }
        offset += len;
      }
      vDone = 1; report();
    };

    const pumpAudio = async () => {
      const CHUNK = Math.round(RATE / 10), L = new Float32Array(CHUNK), R = new Float32Array(CHUNK);
      let fill = 0, written = 0;
      const totalFrames = feeds.reduce((n, f) => n + f[4], 0);
      const flush = async () => {
        if (!fill) return;
        const data = new Float32Array(fill * 2); data.set(L.subarray(0, fill)); data.set(R.subarray(0, fill), fill);
        const sample = new AudioSample({ data, format: 'f32-planar', numberOfChannels: 2, sampleRate: RATE, timestamp: (written - fill) / RATE });
        try { await asrc.add(sample); } finally { sample.close(); }
        fill = 0; aDone = written / totalFrames; report();
      };
      const fadeIn = sound.fadeIn * RATE, fadeOut = sound.fadeOut * RATE;
      const put = (l, r) => {
        let g = gain;
        if (written < fadeIn) g *= written / fadeIn;
        if (totalFrames - written < fadeOut) g *= Math.max(0, totalFrames - written) / fadeOut;
        L[fill] = Math.max(-1, Math.min(1, l * g)); R[fill] = Math.max(-1, Math.min(1, r * g));
        fill++; written++;
      };
      for (const [track, a, b, rate, frames] of feeds) {
        let made = 0;
        if (track) {
          const rs = new Resampler(track.sampleRate * rate / RATE);
          let expect = a;
          for await (const { planes, at } of planesOf(track, a, b, stopped)) {
            // 原檔中間缺一段聲音：補上同樣長度的靜音
            const gap = Math.round((at - expect) * RATE / rate);
            for (let k = 0; k < gap && made < frames; k++) { put(0, 0); made++; if (fill === CHUNK) await flush(); }
            expect = at + planes[0].length / track.sampleRate;
            const pending = [];
            const ok = rs.push(planes, (l, r) => { if (made >= frames) return false; pending.push(l, r); made++; });
            for (let k = 0; k < pending.length; k += 2) { put(pending[k], pending[k + 1]); if (fill === CHUNK) await flush(); }
            if (!ok || made >= frames) break;
          }
        }
        while (made < frames) { // 這段沒有聲音或比較短：補靜音，後面的段落才對得上畫面
          if (stopped?.()) throw new Stopped();
          put(0, 0); made++; if (fill === CHUNK) await flush();
        }
      }
      await flush();
      aDone = 1; report();
    };

    await Promise.all([vsrc && pumpVideo(), asrc && pumpAudio()]);
    if (stopped?.()) throw new Stopped();
    await output.finalize();
    return { blob: blob(CONTAINERS[ext][1]), width: W, height: H, duration: total };
  } catch (e) {
    await output.cancel().catch(() => {});
    if (stopped?.()) throw new Stopped();
    throw e;
  } finally { for (const i of inputs.values()) i.dispose(); }
}

function drawText(ctx, text, pos, px, W, H) {
  ctx.font = `700 ${px}px "Microsoft JhengHei", "PingFang TC", "Noto Sans TC", sans-serif`;
  const m = px * 0.6, [v, h] = { tl: 'tl', tc: 'tc', tr: 'tr', ml: 'ml', mc: 'mc', bl: 'bl', bc: 'bc', br: 'br' }[pos] ?? 'bc';
  ctx.textAlign = { l: 'left', c: 'center', r: 'right' }[h];
  ctx.textBaseline = { t: 'top', m: 'middle', b: 'bottom' }[v];
  const x = { l: m, c: W / 2, r: W - m }[h], y = { t: m, m: H / 2, b: H - m }[v];
  ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(2, px * 0.16); ctx.strokeStyle = 'rgba(0,0,0,.85)'; ctx.fillStyle = '#fff';
  ctx.strokeText(text, x, y); ctx.fillText(text, x, y);
}

/** 波形用：把整段聲音分成 n 格，每格取最大音量（0～1）。stopped() 為 true 就中止。 */
export async function peaks(file, n, stopped) {
  const input = open(file);
  try {
    const track = await input.getPrimaryAudioTrack();
    if (!track) return null;
    const d = await input.computeDuration(), out = new Float32Array(n), rate = track.sampleRate;
    for await (const { planes, at } of planesOf(track, 0, d, stopped)) {
      const p = planes[0], q = planes[1] ?? p;
      for (let k = 0; k < p.length; k++) {
        const i = Math.min(n - 1, Math.floor((at + k / rate) / d * n)), v = Math.max(Math.abs(p[k]), Math.abs(q[k]));
        if (v > out[i]) out[i] = v;
      }
    }
    return out;
  } finally { input.dispose(); }
}
