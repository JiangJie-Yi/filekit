// 影音在畫面上的部分：清單載入、右側播放與起訖時間、各動作的執行。
import { probe, convertVideo, convertAudio, cutClip, makeGif, grabFrame, clock, parseClock, Stopped, VIDEO_EXT, AUDIO_EXT } from './media';
import { framePreview } from '../../shared/preview';
import { renderEdit, cropPixels, peaks } from './media-edit';
import { sameFormat } from './media';
import { $, el, sizeText, stem, store, oops } from '../../shared/dom';
import type { Field } from '../../shared/dom';
import type { Item } from '../../app/types';


/** 副檔名先猜是影片還是音檔，讀完再依實際內容修正。 */
export const mediaKind = (f: File) => VIDEO_EXT.test(f.name) || /^video\//.test(f.type) ? 'video' : AUDIO_EXT.test(f.name) || /^audio\//.test(f.type) ? 'audio' : null;
export const isMedia = (it: Item) => /^(video|audio)$/.test(it.kind);

export const MEDIA_ACTIONS = {
  vconv: { title: '影片轉檔／壓縮', desc: 'MP4、WebM、MOV 互轉，也能縮小檔案', fits: it => it.kind === 'video', go: '開始轉換' },
  aconv: { title: '轉成音檔', desc: '取出影片的聲音，或音檔互轉', fits: it => isMedia(it) && it.media?.audio !== false, go: '開始轉換' },
  clip: { title: '剪一段', desc: '只保留起點到終點這一段，格式不變', fits: isMedia, go: '開始剪輯' },
  gif: { title: '轉成 GIF', desc: '把影片的一段做成會動的 GIF', fits: it => it.kind === 'video', go: '開始轉換' },
  edit: { title: '影音編輯', desc: '裁切、旋轉、調色、加字幕；音量、淡入淡出、配樂；刪一段、接起來、變速', fits: isMedia, go: '開始編輯' },
  frame: { title: '擷取畫面', desc: '把目前播放的畫面存成圖片', fits: it => it.kind === 'video', go: '擷取畫面' },
};
export const MEDIA_TIPS = {
  clip: '在預覽區設定起點與終點；沒設定就是從頭到尾。每個檔案可以各自設定。',
  gif: '在預覽區設定起點與終點；沒設定就取前 10 秒，最長 30 秒。',
  frame: '在預覽區把影片停在想要的畫面，再按「擷取畫面」。',
  edit: '起點與終點在預覽區設定，也可以在波形上拖曳；多個檔案用 ↑↓ 排好順序就能接成一個。',
};

const VFORMATS = { mp4: 'MP4', webm: 'WebM', mov: 'MOV' };
const AFORMATS = { mp3: 'MP3', wav: 'WAV', m4a: 'M4A', ogg: 'OGG', flac: 'FLAC' };
const pick: Record<'vformat' | 'aformat', string> = { vformat: store('vformat') in VFORMATS ? store('vformat') : 'mp4', aformat: store('aformat') in AFORMATS ? store('aformat') : 'mp3' };

/** 影音動作的設定：格式按鈕與記住上次的選擇。redraw：設定改變後重畫。 */
export function setupMediaOptions(redraw: () => void) {
  for (const [box, key, options] of [['vformats', 'vformat', VFORMATS], ['aformats', 'aformat', AFORMATS]] as [string, keyof typeof pick, Record<string, string>][]) {
    $(box).replaceChildren(...Object.entries(options).map(([k, label]) => {
      const input = el('input', { type: 'radio', name: key, value: k, checked: k === pick[key] });
      input.onchange = () => { pick[key] = k; store(key, k); redraw(); };
      return el('label', {}, input, el('span', { textContent: label }));
    }));
  }
  for (const id of ['vres', 'vqual', 'abit', 'gwidth', 'gfps', 'fformat', ...EDIT_IDS]) {
    const v = store('opt-' + id);
    if (v !== null && [...$(id).options].some(o => o.value === v)) $(id).value = v;
    $(id).addEventListener('change', () => { store('opt-' + id, $(id).value); redraw(); });
  }
  for (const id of ['ebright', 'econtrast', 'esat']) {
    const v = store('opt-' + id), show = () => { $(id + 'v').textContent = `${$(id).value}%`; applyLook(); };
    if (v !== null) $(id).value = v;
    $(id).addEventListener('input', show);
    $(id).addEventListener('change', () => store('opt-' + id, $(id).value));
    show();
  }
  $('enorm').checked = store('opt-enorm') === '1';
  $('enorm').addEventListener('change', () => { store('opt-enorm', $('enorm').checked ? '1' : '0'); redraw(); });
}
const EDIT_IDS = ['erotate', 'eflip', 'ecrop', 'etextpos', 'etextsize', 'evol', 'efadein', 'efadeout', 'erange', 'espeed', 'ejoin'];
let current: { action: string | null; list: Item[] } = { action: null, list: [] };
/** 配樂選單：上面掛著目前可選的音檔（選項的 value 是它們的索引） */
const musicBox = () => $<Field & { songs?: Item[] }>('emusic');
/** 每次重畫時呼叫：記下目前的動作與檔案、更新配樂選單與預覽效果，回傳哪些設定要顯示。 */
export function mediaNeeds(list: Item[] = [], action: string | null = null) {
  current = { action, list };
  const songs = list.filter(it => it.kind === 'audio' && !it.error), box = musicBox(), keep = musicItem();
  box.replaceChildren(el('option', { value: '', textContent: '不換' }), ...songs.map((it, i) => el('option', { value: String(i), textContent: it.name })));
  box.value = keep && songs.includes(keep) ? String(songs.indexOf(keep)) : '';
  box.songs = songs;
  const music = musicItem(), rest = list.filter(it => it !== music);
  applyLook();
  return {
    lossyAudio: /mp3|m4a|ogg/.test(pick.aformat),
    editVideo: rest.some(it => it.kind === 'video'),
    editMusic: songs.length > 0 && list.some(it => it.kind === 'video'),
    editMulti: rest.length > 1,
    editVolume: !$('enorm').checked,
  };
}
const musicItem = () => musicBox().songs?.[+$('emusic').value] && $('emusic').value !== '' ? musicBox().songs[+$('emusic').value] : null;
const editing = () => current.action === 'edit';

/** 編輯時，預覽的影片套上同樣的亮度、對比、飽和度，並標出裁切範圍。 */
function applyLook() {
  const v = document.querySelector<HTMLVideoElement>('#preview video.pv-media');
  if (!v) return;
  v.style.filter = editing() ? `brightness(${$('ebright').value}%) contrast(${$('econtrast').value}%) saturate(${$('esat').value}%)` : '';
  v.dispatchEvent(new Event('mlook'));
}
export const mediaLabel = action => ({ vconv: VFORMATS[pick.vformat], aconv: AFORMATS[pick.aformat], clip: '剪輯', gif: 'GIF', frame: '畫面', edit: '編輯' })[action];

/** 加進清單時：讀長度、尺寸、縮圖。 */
export async function loadMedia(it: Item, done: () => void) {
  it.loading = true;
  try {
    it.media = await probe(it.file);
    if (!it.media.video) it.kind = 'audio';
    it.thumb = it.media.thumb ?? null;
    it.info = [clock(it.media.duration), it.media.video && `${it.media.width}×${it.media.height}`].filter(Boolean).join('，');
  } catch (e) {
    console.warn(e);
    it.error = '無法讀取，檔案可能損壞或格式不支援';
  }
  it.loading = false;
  if (!it.gone) done();
}

/* ---------- 預覽：播放、設定起訖時間 ---------- */

export function showMedia(it: Item, meta: string) {
  const { body, onLeave, alive } = framePreview(it.name, meta);
  if (it.error) return body.append(el('p', { className: 'pv-empty', textContent: it.error }));
  const url = URL.createObjectURL(it.file);
  onLeave(() => URL.revokeObjectURL(url));
  const video = it.kind === 'video';
  const player = el(video ? 'video' : 'audio', { className: 'pv-media', src: url, controls: true, preload: 'metadata' });
  player.setAttribute('aria-label', `${it.name} 播放器`);
  const stage = el('div', { className: 'mstage' }, player);
  body.append(stage);
  if (it.at) player.addEventListener('loadedmetadata', () => { player.currentTime = it.at; }, { once: true });
  const duration = () => it.media?.duration || player.duration || 0;

  it.cutText ??= { start: '', end: '' };
  const now = el('span', { className: 'mnow', textContent: `目前位置 ${clock(it.at ?? 0)}` });
  const fields = {} as Record<'start' | 'end', (t: number | null) => void>;
  const field = (key: 'start' | 'end', label: string) => {
    const input = el('input', { type: 'text', className: 'mtime', value: it.cutText[key], placeholder: key === 'start' ? clock(0) : clock(it.media?.duration ?? NaN), autocomplete: 'off' });
    input.setAttribute('aria-label', `${it.name} 的${label}`);
    const check = () => {
      it.cutText[key] = input.value;
      const t = parseClock(input.value);
      input.classList.toggle('bad', Number.isNaN(t));
      wave?.draw();
      return t;
    };
    input.oninput = check;
    input.onchange = () => { const t = check(); if (Number.isFinite(t)) player.currentTime = t; };
    fields[key] = t => { input.value = t == null ? '' : clock(t); check(); };
    const set = el('button', { type: 'button', className: 'small', textContent: '設為目前位置' });
    set.setAttribute('aria-label', `把${label}設為目前位置`);
    set.onclick = () => fields[key](player.currentTime);
    return el('div', { className: 'mfield' }, el('label', {}, el('span', { textContent: label }), input), set);
  };
  const reset = el('button', { type: 'button', className: 'small', textContent: '清除起訖' });
  const bar = el('div', { className: 'mcut' }, field('start', '起點'), field('end', '終點'), reset);
  reset.onclick = () => { fields.start(null); fields.end(null); };

  /* ---------- 裁切框：編輯時標出範圍，按「框選裁切範圍」後可在畫面上拖曳 ---------- */
  if (video) {
    const box = el('div', { className: 'mcropbox', hidden: true }), layer = el('div', { className: 'mdrag', hidden: true });
    stage.append(box, layer);
    const pick = el('button', { type: 'button', className: 'small', textContent: '框選裁切範圍' });
    pick.setAttribute('aria-pressed', 'false');
    bar.append(pick);
    const content = () => { // 影片實際畫面在元素裡的位置（等比縮放、上下或左右留黑）
      const r = player.getBoundingClientRect(), s = stage.getBoundingClientRect(), vw = (player as HTMLVideoElement).videoWidth, vh = (player as HTMLVideoElement).videoHeight;
      if (!vw || !vh) return null;
      const k = Math.min(r.width / vw, r.height / vh), w = vw * k, h = vh * k;
      return { x: r.left - s.left + (r.width - w) / 2, y: r.top - s.top + (r.height - h) / 2, w, h, vw, vh };
    };
    const place = (node, c, rc) => Object.assign(node.style, { left: `${c.x + rc.x * c.w}px`, top: `${c.y + rc.y * c.h}px`, width: `${rc.w * c.w}px`, height: `${rc.h * c.h}px` });
    const show = () => {
      const c = content(), mode = $('ecrop').value;
      const px = c && editing() && cropPixels(c.vw, c.vh, { mode, rect: it.crop });
      box.hidden = !px;
      if (px) place(box, c, { x: px.left / c.vw, y: px.top / c.vh, w: px.width / c.vw, h: px.height / c.vh });
      layer.hidden = pick.getAttribute('aria-pressed') !== 'true' || !c;
      if (c) place(layer, c, { x: 0, y: 0, w: 1, h: 1 });
    };
    pick.onclick = () => { pick.setAttribute('aria-pressed', String(pick.getAttribute('aria-pressed') !== 'true')); pick.classList.toggle('strong'); show(); };
    let from: [number, number, ReturnType<typeof content>] = null;
    const at = (e: PointerEvent): [number, number, ReturnType<typeof content>] => { const c = content(), r = layer.getBoundingClientRect(); return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)), c]; };
    layer.onpointerdown = e => { e.preventDefault(); layer.setPointerCapture(e.pointerId); from = at(e); };
    layer.onpointermove = e => {
      if (!from) return;
      const [x, y] = at(e), rc = { x: Math.min(from[0], x), y: Math.min(from[1], y), w: Math.abs(x - from[0]), h: Math.abs(y - from[1]) };
      box.hidden = false; place(box, from[2], rc);
    };
    layer.onpointerup = e => {
      if (!from) return;
      const [x, y] = at(e), rc = { x: Math.min(from[0], x), y: Math.min(from[1], y), w: Math.abs(x - from[0]), h: Math.abs(y - from[1]) };
      from = null;
      if (rc.w > 0.02 && rc.h > 0.02) { it.crop = rc; $('ecrop').value = 'custom'; $('ecrop').dispatchEvent(new Event('change')); }
      pick.click();
    };
    player.addEventListener('loadedmetadata', show);
    player.addEventListener('mlook', show);
    $('ecrop').addEventListener('change', show);
    onLeave(() => $('ecrop').removeEventListener('change', show));
    const ro = new ResizeObserver(show); ro.observe(stage); onLeave(() => ro.disconnect());
  }
  bar.append(now);

  /* ---------- 波形：看得到聲音在哪，拖曳選起點終點，點一下跳到那裡 ---------- */
  let wave = null;
  if (it.media?.audio) {
    const canvas = el('canvas', { className: 'mwave', height: 72 });
    canvas.setAttribute('aria-label', `${it.name} 的波形`);
    body.append(canvas);
    let data = null;
    const draw = () => {
      const w = canvas.width = Math.max(100, Math.round(canvas.clientWidth * devicePixelRatio)), h = canvas.height = Math.round(72 * devicePixelRatio);
      const x = canvas.getContext('2d'), css = getComputedStyle(canvas), d = duration();
      x.clearRect(0, 0, w, h);
      const a = parseClock(it.cutText.start ?? ''), b = parseClock(it.cutText.end ?? '');
      if (d && (Number.isFinite(a) || Number.isFinite(b))) {
        const s0 = Number.isFinite(a) ? a : 0, s1 = Number.isFinite(b) ? b : d;
        x.fillStyle = css.getPropertyValue('--tint') || 'rgba(0,128,96,.15)'; x.fillRect(s0 / d * w, 0, (s1 - s0) / d * w, h);
      }
      if (data) {
        x.fillStyle = css.color;
        for (let i = 0; i < w; i++) { const v = data[Math.floor(i / w * data.length)] ?? 0, bh = Math.max(1, v * h * 0.95); x.fillRect(i, (h - bh) / 2, 1, bh); }
      }
      if (d) { x.fillStyle = css.getPropertyValue('--accent') || '#0b6b50'; x.fillRect(Math.round(player.currentTime / d * w), 0, Math.ceil(devicePixelRatio), h); }
    };
    wave = { draw };
    peaks(it.file, 1200, () => !alive()).then(p => { if (alive()) { data = p; it.peaks = p; draw(); } }).catch(e => { if (!(e instanceof Stopped)) console.warn(e); });
    if (it.peaks) data = it.peaks;
    const t = e => { const r = canvas.getBoundingClientRect(); return Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * duration(); };
    let from: number = null, moved = false;
    canvas.onpointerdown = e => { if (!duration()) return; canvas.setPointerCapture(e.pointerId); from = t(e); moved = false; };
    canvas.onpointermove = e => {
      if (from == null) return;
      const now = t(e);
      if (Math.abs(now - from) > duration() / 200) moved = true;
      if (moved) { fields.start(Math.min(from, now)); fields.end(Math.max(from, now)); }
    };
    canvas.onpointerup = e => { if (from == null) return; if (!moved) player.currentTime = t(e); from = null; };
    player.addEventListener('timeupdate', draw); player.addEventListener('seeked', draw); player.addEventListener('loadedmetadata', draw);
    const ro = new ResizeObserver(draw); ro.observe(canvas); onLeave(() => ro.disconnect());
  }

  const tick = () => { it.at = player.currentTime; now.textContent = `目前位置 ${clock(it.at)}`; };
  player.addEventListener('timeupdate', tick);
  player.addEventListener('seeked', tick);
  body.after(bar);
  applyLook();
  onLeave(() => { player.pause(); player.removeAttribute('src'); player.load(); bar.remove(); });
}

/* ---------- 執行 ---------- */

/** 讀出這個檔案要用的時間段；max：最長幾秒（超過就截短並提醒）。 */

function span(it: Item, notes: string[], { fallback, max }: { fallback?: number; max?: number } = {}) {
  const duration = it.media?.duration ?? 0, t = it.cutText ?? {};
  const start = parseClock(t.start ?? ''), end = parseClock(t.end ?? '');
  if (Number.isNaN(start) || Number.isNaN(end)) throw oops(`${it.name} 的時間格式不對，請寫成 1:05.5 或 65.5 這樣`);
  const a = start ?? 0;
  let b = end ?? (fallback ? Math.min(duration, a + fallback) : duration);
  if (a >= duration) throw oops(`${it.name} 的起點超過影片長度 ${clock(duration)}`);
  b = Math.min(b, duration);
  if (b <= a) throw oops(`${it.name} 的終點要在起點之後`);
  if (end == null && fallback && duration - a > fallback) notes.push(`${it.name} 沒設終點，只取 ${fallback} 秒`);
  if (max && b - a > max) { b = a + max; notes.push(`${it.name} 超過 ${max} 秒，只取前 ${max} 秒`); }
  return { start: a, end: b, whole: start == null && end == null };
}

/**
 * 影音動作的執行函式，介面跟其他動作一樣：(list, out, notes)。
 * stopped()：使用者按了停止；say(text)：顯示進度文字。
 */
export function mediaJobs({ stopped, say }: { stopped: () => boolean; say: (text: string) => void }) {
  const each = fn => async (list, out, notes) => {
    const used = new Set();
    const name = (base, ext) => { let n = `${base}.${ext}`; for (let k = 2; used.has(n.toLowerCase()); k++) n = `${base} (${k}).${ext}`; used.add(n.toLowerCase()); return n; };
    for (const [i, it] of list.entries()) {
      if (stopped()) return;
      const progress = p => {
        $<HTMLProgressElement>('bar').value = (i + Math.min(1, p)) / list.length;
        const pct = `${Math.floor(Math.min(1, p) * 100)}%`;
        say(list.length > 1 ? `轉換中 ${i + 1} / ${list.length}，${pct}` : `轉換中 ${pct}`);
      };
      progress(0);
      try { await fn(it, { out, notes, name, ctl: { progress, stopped } }); }
      catch (e: any) { // 錯誤可能是 oops() 帶 quiet 的
        if (e instanceof Stopped || stopped()) return;
        if (!e.quiet) console.warn(e);
        notes.push(`${it.name} 轉換失敗：${e.message}`);
      }
    }
  };
  const lostNote = (it, lost, notes) => { if (lost.includes('audio')) notes.push(`${it.name} 的聲音無法轉成這個格式，輸出沒有聲音`); };
  return {
    vconv: each(async (it, { out, notes, name, ctl }) => {
      const format = pick.vformat;
      const { blob, lost } = await convertVideo(it.file, { format, res: +$('vres').value, quality: $('vqual').value }, ctl);
      lostNote(it, lost, notes);
      out.push([name(stem(it.name) + (it.name.toLowerCase().endsWith('.' + format) ? '_壓縮' : ''), format), blob]);
      notes.push(`${it.name}：${sizeText(it.file.size)} → ${sizeText(blob.size)}`);
    }),
    aconv: each(async (it, { out, name, ctl }) => {
      const format = pick.aformat;
      const { blob } = await convertAudio(it.file, { format, bitrate: +$('abit').value }, ctl);
      out.push([name(stem(it.name) + (it.name.toLowerCase().endsWith('.' + format) ? '_轉檔' : ''), format), blob]);
    }),
    clip: each(async (it, { out, notes, name, ctl }) => {
      const { start, end, whole } = span(it, notes);
      if (whole) notes.push(`${it.name} 沒有設定起點與終點，保留整段`);
      const { blob, ext } = await cutClip(it.file, { start, end }, ctl);
      out.push([name(`${stem(it.name)}_剪輯`, ext), blob]);
    }),
    gif: each(async (it, { out, notes, name, ctl }) => {
      const { start, end } = span(it, notes, { fallback: 10, max: 30 });
      const { blob } = await makeGif(it.file, { start, end, width: +$('gwidth').value, fps: +$('gfps').value }, ctl);
      out.push([name(stem(it.name), 'gif'), blob]);
    }),
    edit: async (list, out, notes) => {
      const music = musicItem(), rest = list.filter(it => it !== music);
      if (!rest.length) throw new Error('除了配樂，還要有影片或音檔');
      const ctl = { stopped, progress: p => { $<HTMLProgressElement>('bar').value = Math.min(1, p); say(`轉換中 ${Math.floor(Math.min(1, p) * 100)}%`); } };
      const look = it => ({
        crop: { mode: $('ecrop').value, rect: it.crop }, rotate: +$('erotate').value, flip: $('eflip').value,
        brightness: +$('ebright').value / 100, contrast: +$('econtrast').value / 100, saturate: +$('esat').value / 100,
        text: $('etext').value.trim(), textPos: $('etextpos').value, textSize: $('etextsize').value,
      });
      const sound = { volume: +$('evol').value, normalize: $('enorm').checked, fadeIn: +$('efadein').value, fadeOut: +$('efadeout').value, music: music?.file ?? null };
      if (sound.normalize && sound.volume === 0) sound.normalize = false;
      const speed = +$('espeed').value, mode = $('erange').value;
      if ($('ecrop').value === 'custom' && !rest.some(it => it.kind === 'video' && it.crop)) notes.push('還沒在預覽上框選裁切範圍，畫面不裁切');
      const pieces = it => {
        const d = it.media?.duration ?? 0;
        if (mode === 'whole') return [{ file: it.file, start: 0, end: d }];
        const { start, end, whole } = span(it, notes);
        if (whole) throw oops(`${it.name} 還沒設定起點與終點`);
        return mode === 'keep' ? [{ file: it.file, start, end }]
          : [{ file: it.file, start: 0, end: start }, { file: it.file, start: end, end: d }].filter(p => p.end - p.start > 1e-3);
      };
      const used = new Set();
      const name = (base, ext) => { let n = `${base}.${ext}`; for (let k = 2; used.has(n.toLowerCase()); k++) n = `${base} (${k}).${ext}`; used.add(n.toLowerCase()); return n; };
      const one = async (group, base) => {
        const ext = await sameFormat(group[0].file);
        const segments = group.flatMap(pieces);
        if (!segments.length) throw oops(`${group[0].name} 刪掉這段之後就沒有內容了`);
        const { blob } = await renderEdit({ ext, speed, segments, video: look(group.find(it => it.kind === 'video') ?? group[0]), audio: sound }, ctl);
        out.push([name(base, ext), blob]);
      };
      const attempt = async (who, job) => {
        try { await job(); return true; } catch (e: any) { // 錯誤可能是 oops() 帶 quiet 的
          if (e instanceof Stopped || stopped()) return false;
          if (!e.quiet) console.warn(e);
          notes.push(e.quiet ? e.message : `${who} 轉換失敗：${e.message}`);
          return true;
        }
      };
      if (rest.length > 1 && $('ejoin').value === 'join') {
        if (rest.some(it => it.kind === 'video') && rest.some(it => it.kind === 'audio')) return void notes.push('影片和音檔不能接在一起：要接的檔案請都用影片，或都用音檔（音檔可以選成配樂）');
        await attempt(rest[0].name, () => one(rest, `${stem(rest[0].name)}_合併`));
        return;
      }
      const report = ctl.progress;
      for (const [i, it] of rest.entries()) {
        ctl.progress = p => report((i + p) / rest.length);
        if (stopped() || !await attempt(it.name, () => one([it], `${stem(it.name)}_編輯`))) return;
      }
    },
    frame: each(async (it, { out, name }) => {
      const ext = $('fformat').value, at = it.at ?? 0;
      const blob = await grabFrame(it.file, at, ext === 'jpg' ? 'image/jpeg' : 'image/png');
      out.push([name(`${stem(it.name)}_${clock(at).replace(/:/g, '-')}`, ext), blob]);
    }),
  };
}
