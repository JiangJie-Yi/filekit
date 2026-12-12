// 影音在畫面上的部分：清單載入、右側播放與起訖時間、各動作的執行。
import { probe, convertVideo, convertAudio, cutClip, makeGif, grabFrame, clock, parseClock, Stopped, VIDEO_EXT, AUDIO_EXT } from './media.js';
import { framePreview } from './preview.js';

const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const sizeText = n => n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1048576).toFixed(1)} MB`;
const stem = name => name.replace(/\.[^.]+$/, '') || name;
const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { /* 無痕模式 */ } return null; };

/** 副檔名先猜是影片還是音檔，讀完再依實際內容修正。 */
export const mediaKind = f => VIDEO_EXT.test(f.name) || /^video\//.test(f.type) ? 'video' : AUDIO_EXT.test(f.name) || /^audio\//.test(f.type) ? 'audio' : null;
export const isMedia = it => /^(video|audio)$/.test(it.kind);

export const MEDIA_ACTIONS = {
  vconv: { title: '影片轉檔／壓縮', desc: 'MP4、WebM、MOV 互轉，也能縮小檔案', fits: it => it.kind === 'video', go: '開始轉換' },
  aconv: { title: '轉成音檔', desc: '取出影片的聲音，或音檔互轉', fits: it => isMedia(it) && it.media?.audio !== false, go: '開始轉換' },
  clip: { title: '剪一段', desc: '只保留起點到終點這一段，格式不變', fits: isMedia, go: '開始剪輯' },
  gif: { title: '轉成 GIF', desc: '把影片的一段做成會動的 GIF', fits: it => it.kind === 'video', go: '開始轉換' },
  frame: { title: '擷取畫面', desc: '把目前播放的畫面存成圖片', fits: it => it.kind === 'video', go: '擷取畫面' },
};
export const MEDIA_TIPS = {
  clip: '在預覽區設定起點與終點；沒設定就是從頭到尾。每個檔案可以各自設定。',
  gif: '在預覽區設定起點與終點；沒設定就取前 10 秒，最長 30 秒。',
  frame: '在預覽區把影片停在想要的畫面，再按「擷取畫面」。',
};

const VFORMATS = { mp4: 'MP4', webm: 'WebM', mov: 'MOV' };
const AFORMATS = { mp3: 'MP3', wav: 'WAV', m4a: 'M4A', ogg: 'OGG', flac: 'FLAC' };
const pick = { vformat: store('vformat') in VFORMATS ? store('vformat') : 'mp4', aformat: store('aformat') in AFORMATS ? store('aformat') : 'mp3' };

/** 影音動作的設定：格式按鈕與記住上次的選擇。redraw：設定改變後重畫。 */
export function setupMediaOptions(redraw) {
  for (const [box, key, options] of [['vformats', 'vformat', VFORMATS], ['aformats', 'aformat', AFORMATS]]) {
    $(box).replaceChildren(...Object.entries(options).map(([k, label]) => {
      const input = el('input', { type: 'radio', name: key, value: k, checked: k === pick[key] });
      input.onchange = () => { pick[key] = k; store(key, k); redraw(); };
      return el('label', {}, input, el('span', { textContent: label }));
    }));
  }
  for (const id of ['vres', 'vqual', 'abit', 'gwidth', 'gfps', 'fformat']) {
    const v = store('opt-' + id);
    if (v !== null && [...$(id).options].some(o => o.value === v)) $(id).value = v;
    $(id).addEventListener('change', () => { store('opt-' + id, $(id).value); redraw(); });
  }
}
export const mediaNeeds = () => ({ lossyAudio: /mp3|m4a|ogg/.test(pick.aformat) });
export const mediaLabel = action => ({ vconv: VFORMATS[pick.vformat], aconv: AFORMATS[pick.aformat], clip: '剪輯', gif: 'GIF', frame: '畫面' })[action];

/** 加進清單時：讀長度、尺寸、縮圖。 */
export async function loadMedia(it, done) {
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

export function showMedia(it, meta) {
  const { body, onLeave } = framePreview(it.name, meta);
  if (it.error) return body.append(el('p', { className: 'pv-empty', textContent: it.error }));
  const url = URL.createObjectURL(it.file);
  onLeave(() => URL.revokeObjectURL(url));
  const player = el(it.kind === 'video' ? 'video' : 'audio', { className: 'pv-media', src: url, controls: true, preload: 'metadata' });
  player.setAttribute('aria-label', `${it.name} 播放器`);
  body.append(player);
  if (it.at) player.addEventListener('loadedmetadata', () => { player.currentTime = it.at; }, { once: true });

  it.cutText ??= { start: '', end: '' };
  const now = el('span', { className: 'mnow', textContent: `目前位置 ${clock(it.at ?? 0)}` });
  const field = (key, label) => {
    const input = el('input', { type: 'text', className: 'mtime', value: it.cutText[key], placeholder: key === 'start' ? clock(0) : clock(it.media?.duration ?? NaN), autocomplete: 'off' });
    input.setAttribute('aria-label', `${it.name} 的${label}`);
    const check = () => {
      it.cutText[key] = input.value;
      const t = parseClock(input.value);
      input.classList.toggle('bad', Number.isNaN(t));
      return t;
    };
    input.oninput = check;
    input.onchange = () => { const t = check(); if (Number.isFinite(t)) player.currentTime = t; };
    const set = el('button', { type: 'button', className: 'small', textContent: '設為目前位置' });
    set.setAttribute('aria-label', `把${label}設為目前位置`);
    set.onclick = () => { input.value = clock(player.currentTime); check(); };
    return el('div', { className: 'mfield' }, el('label', {}, el('span', { textContent: label }), input), set);
  };
  const reset = el('button', { type: 'button', className: 'small', textContent: '清除起訖' });
  const bar = el('div', { className: 'mcut' }, field('start', '起點'), field('end', '終點'), reset, now);
  reset.onclick = () => { it.cutText = { start: '', end: '' }; for (const i of bar.querySelectorAll('.mtime')) { i.value = ''; i.classList.remove('bad'); } };
  const tick = () => { it.at = player.currentTime; now.textContent = `目前位置 ${clock(it.at)}`; };
  player.addEventListener('timeupdate', tick);
  player.addEventListener('seeked', tick);
  body.after(bar);
  onLeave(() => { player.pause(); player.removeAttribute('src'); player.load(); bar.remove(); });
}

/* ---------- 執行 ---------- */

/** 讀出這個檔案要用的時間段；max：最長幾秒（超過就截短並提醒）。 */
const oops = text => Object.assign(new Error(text), { quiet: true }); // 使用者填錯，不用記到主控台

function span(it, notes, { fallback, max } = {}) {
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
export function mediaJobs({ stopped, say }) {
  const each = fn => async (list, out, notes) => {
    const used = new Set();
    const name = (base, ext) => { let n = `${base}.${ext}`; for (let k = 2; used.has(n.toLowerCase()); k++) n = `${base} (${k}).${ext}`; used.add(n.toLowerCase()); return n; };
    for (const [i, it] of list.entries()) {
      if (stopped()) return;
      const progress = p => {
        $('bar').value = (i + Math.min(1, p)) / list.length;
        const pct = `${Math.floor(Math.min(1, p) * 100)}%`;
        say(list.length > 1 ? `轉換中 ${i + 1} / ${list.length}，${pct}` : `轉換中 ${pct}`);
      };
      progress(0);
      try { await fn(it, { out, notes, name, ctl: { progress, stopped } }); }
      catch (e) {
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
    frame: each(async (it, { out, name }) => {
      const ext = $('fformat').value, at = it.at ?? 0;
      const blob = await grabFrame(it.file, at, ext === 'jpg' ? 'image/jpeg' : 'image/png');
      out.push([name(`${stem(it.name)}_${clock(at).replace(/:/g, '-')}`, ext), blob]);
    }),
  };
}
