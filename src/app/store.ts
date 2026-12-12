// 主頁的狀態：清單、目前動作、執行中與否、狀態列文字、解壓縮結果。
// 各功能讀檔、預覽時會直接改清單上的物件，所以狀態放在 React 外面，改完呼叫 draw() 讓畫面跟上。
import { useSyncExternalStore } from 'react';
import JSZip from 'jszip';
import type { Item, Kind, Unpacked, JobContext } from './types';
import { FEATURES, ACTIONS, OWNER } from './features';
import { FORMATS } from '../features/convert';
import { $, save, stem, sizeText } from '../shared/dom';
import { showPreview, clearPreview } from '../shared/preview';
import { installFonts } from '../shared/fonts';

export const state = {
  items: [] as Item[],
  /** 目前的動作；chosen：使用者自己點選過的動作 */
  action: null as string | null,
  chosen: null as string | null,
  /** 目前適用的動作（依清單算） */
  ok: [] as string[],
  running: false,
  stop: false,
  selected: null as Item | null,
  status: { text: '', bad: false },
  results: null as Unpacked[] | null,
  /** 解壓縮結果中正在預覽的檔案 */
  resultShown: null as string | null,
  /** 拖曳檔案經過頁面時 */
  over: false,
};

/* ---------- 讓 React 跟上 ---------- */

let version = 0;
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => { listeners.add(l); return () => listeners.delete(l); };
const bump = () => { version++; for (const l of listeners) l(); };
/** React 元件用：狀態一變就重畫 */
export const useStore = () => { useSyncExternalStore(subscribe, () => version, () => version); return state; };

/* ---------- 動作 ---------- */

let seq = 0;
const usable = (k: string, it: Item) => (k === 'zip' || !it.error) && ACTIONS[k].fits(it); // 讀不懂的檔案不能轉檔，但還是可以壓縮
export const fitting = () => state.action ? state.items.filter(it => usable(state.action, it)) : [];
export const usableFor = (k: string) => state.items.filter(it => usable(k, it)).length;
export const isUnused = (it: Item) => !!state.action && !usable(state.action, it);

/** 沒選過動作就猜：全是壓縮檔→解開；全是 PDF→轉其他格式；各功能自己的判斷；其他→轉成 PDF；轉不了的→壓縮 */
function guess(ok: string[]) {
  const kinds = new Set<Kind>(state.items.filter(it => !it.error).map(it => it.kind));
  const all = (k: Kind) => kinds.size > 0 && [...kinds].every(x => x === k);
  const ask = (id: string) => FEATURES.find(f => f.id === id)?.guess?.({ kinds, items: state.items, ok }) ?? null;
  return all('archive') ? 'unzip'
    : all('pdf') ? 'image'
    : ask('image') ?? ask('media') ?? ask('model3d')
    ?? (ok.includes('upgrade') && state.items.every(it => it.error || it.legacy && it.kind === 'excel') ? 'upgrade' : null)
    ?? ask('data')
    ?? ([...kinds].some(k => /image|word|text/.test(k)) ? 'pdf' : ok.includes('zip') ? 'zip' : null);
}

function pickAction() {
  const ok = Object.keys(ACTIONS).filter(k => state.items.some(it => usable(k, it)));
  state.ok = ok;
  state.action = state.chosen && ok.includes(state.chosen) ? state.chosen : guess(ok);
}

/** 狀態變了：重新決定動作、重畫畫面 */
export function draw() {
  const was = state.action;
  pickAction();
  for (const f of FEATURES) f.sync?.({ items: state.items, action: state.action });
  bump();
  if (state.selected && was !== state.action && FEATURES.some(f => f.previewStale?.({ from: was, to: state.action, selected: state.selected }))) select(state.selected);
}

export function choose(k: string) {
  state.chosen = k; say(''); draw();
}

/** 各功能要的顯示條件 */
export function needs() {
  const ctx = { action: state.action, fitting: fitting() };
  return Object.assign({}, ...FEATURES.map(f => f.needs?.(ctx) ?? {})) as Record<string, boolean>;
}

/** 目前動作的提示 */
export function tip() {
  if (!state.action) return '';
  const ctx = { action: state.action, fitting: fitting() };
  return Object.assign({}, ...FEATURES.map(f => f.tips?.(ctx) ?? {}))[state.action] ?? '';
}

export function say(text: string, bad = false) {
  state.status = { text, bad };
  bump();
}

/* ---------- 預覽 ---------- */

let viewToken = 0;
const meta = (it: Item) => [sizeText(it.size ?? it.file.size), it.info, it.pages && `${it.pages} 頁`, it.kind === 'folder' && `${it.files.length} 個檔案`].filter(Boolean).join('，');

/** 在預覽區顯示這個檔案（null：顯示提示） */
export function select(it: Item | null) {
  state.selected = it;
  state.resultShown = null;
  const my = ++viewToken;
  bump();
  if (it && /word|text|excel/.test(it.kind)) installFonts(); // 預覽文件時才登記開源字型
  if (!it) return clearPreview(state.items.length ? '點左邊清單中的檔案，就會在這裡預覽' : '把檔案拖進左邊，這裡就會顯示預覽');
  const m = meta(it);
  if (it.kind === 'folder') return clearPreview(`資料夾「${it.name}」，${m}，可以壓縮`);
  if (it.kind === 'archive') return clearPreview('壓縮檔要先解壓縮，解開後點檔名就能預覽');
  if (it.legacy && (it.loading || it.error)) return clearPreview(it.error ?? '讀取舊版檔案中…');
  if (it.kind === 'pdf' && !it.doc) return clearPreview(it.error ?? (it.unlock ? '有密碼保護，請先在左邊解鎖' : '讀取中…'));
  const hooks = { save, add: (file: File) => addEntries([{ file, path: file.name }]), changed: () => bump(), leave: () => select(it) };
  const ctx = { meta: m, action: state.action, hooks, current: () => my === viewToken };
  for (const f of FEATURES) if (f.preview?.(it, ctx)) return;
  showPreview({ file: it.file, name: it.name, doc: it.doc, meta: m });
}

/** 預覽解壓縮出來的檔案 */
export function previewResult(path: string, data: Uint8Array) {
  state.selected = null; state.resultShown = path; viewToken++;
  bump();
  showPreview({ file: new Blob([data as BlobPart]), name: path.split('/').pop(), meta: sizeText(data.length) });
}

/* ---------- 加入、移除、排序 ---------- */

const kindOf = (f: File): Kind => { for (const x of FEATURES) { const k = x.kind?.(f); if (k) return k; } return 'other'; };

/** entries：[{ file, path }]；同一個資料夾的檔案合成一列。 */
export function addEntries(entries: { file: File; path: string }[]) {
  if (state.running || !entries.length) return;
  const added: Item[] = [], folders = new Map<string, Item>();
  for (const { file, path } of entries) {
    if (path.includes('/')) {
      const top = path.split('/')[0];
      if (!folders.has(top)) folders.set(top, { id: ++seq, kind: 'folder', name: top, files: [], size: 0 });
      const f = folders.get(top); f.files.push({ file, path }); f.size += file.size;
      continue;
    }
    if (state.items.some(x => x.file && x.name === file.name && x.file.size === file.size && x.file.lastModified === file.lastModified)) continue;
    const it: Item = { id: ++seq, file, name: file.name, kind: kindOf(file), size: file.size };
    // 舊版 .doc、.xls：先轉成 .docx、.xlsx，之後就能預覽、編輯、轉 PDF
    if (/\.(doc|xls)$/i.test(file.name)) Object.assign(it, { legacy: true, orig: file });
    added.push(it);
  }
  added.push(...folders.values());
  for (const it of added) { state.items.push(it); load(it); }
  say(entries.some(e => /\.(ppt|pps)$/i.test(e.file.name)) ? 'PowerPoint 檔目前只能壓縮' : '');
  draw();
  if (!state.items.includes(state.selected) && added[0]) select(added[0]);
}

function load(it: Item) {
  const done = () => { draw(); if (state.selected === it) select(it); };
  for (const f of FEATURES) if (f.load?.(it, { items: state.items, done, redraw: draw })) return;
}

const drop = (it: Item) => { it.gone = true; it.task?.destroy(); if (it.url) URL.revokeObjectURL(it.url); };

export function remove(it: Item) {
  if (it.dirty && !confirm(`「${it.name}」的修改還沒存，確定移除？`)) return;
  drop(it);
  state.items.splice(state.items.indexOf(it), 1);
  say('');
  if (state.selected === it) select(state.items[0] ?? null);
  draw();
}

export function clearAll() {
  if (state.items.some(it => it.dirty) && !confirm('有 Word／Excel 的修改還沒存，確定全部清除？')) return;
  for (const it of state.items.splice(0)) drop(it);
  state.chosen = null; state.results = null; say(''); select(null); draw();
}

/** 把 it 移到 to 的位置 */
export function move(it: Item, to: number) {
  const list = state.items;
  list.splice(list.indexOf(it), 1); list.splice(to, 0, it);
  bump();
}

/** 解鎖有密碼的 PDF */
export function unlock(it: Item, pw: string) {
  const u = it.unlock; it.unlock = null; it.pw = ''; it.password = pw; u(pw); bump();
}

/* ---------- 執行 ---------- */

const progress = (done: number, total: number, verb = '轉換中') => { $<HTMLProgressElement>('bar').value = total ? done / total : 0; say(`${verb} ${done} / ${total}`); };

function showResults(outputs: Unpacked[]) {
  const done = outputs.filter(o => o.files);
  const every = done.flatMap(o => o.files);
  state.results = outputs;
  const notes = [...outputs.filter(o => o.locked).map(o => o.wrong ? `${o.name} 密碼不對，請修改密碼欄後再按一次` : `${o.name} 有加密，請在「密碼」欄填入後再按一次`),
    ...outputs.filter(o => o.error).map(o => `${o.name}：${o.error}`),
    ...outputs.filter(o => o.partial).map(o => `${o.name} 有部分檔案損壞，只解出能讀的部分`),
    ...(every.length > 500 ? ['清單只列出前 500 個，請用「全部下載」取得全部'] : [])];
  say([every.length ? '完成，請在下方下載' : '沒有解出任何檔案', ...notes].join('\n'), !every.length);
  if (outputs.some(o => o.locked)) $('zpass').focus();
}

/** 解壓縮出來的所有檔案（多個壓縮檔時各放在自己的資料夾） */
export function resultFiles() {
  const done = (state.results ?? []).filter(o => o.files);
  return done.flatMap(o => o.files.map(f => ({ ...f, path: done.length > 1 ? `${stem(o.name)}/${f.path}` : f.path })));
}
export const resultZipName = () => { const done = (state.results ?? []).filter(o => o.files); return `${done.length === 1 ? stem(done[0].name) : '解壓縮'}.zip`; };

export function goOrStop() {
  if (!state.running) return void run();
  state.stop = true; say('停止中…');
}

async function run() {
  const list = fitting(), out: [string, Blob][] = [], notes: string[] = [], action = state.action;
  state.running = true; state.stop = false; state.results = null;
  const bar = $<HTMLProgressElement>('bar'); bar.value = 0;
  draw();
  const ctx: JobContext = { stopped: () => state.stop, say, all: () => state.items, progress, showResults };
  try {
    const job = OWNER[action].jobs(ctx)[action];
    if (await job(list, out, notes) !== 'done') {
      if (state.stop) say('已停止，沒有存檔');
      else if (!out.length) say(['沒有產生檔案', ...notes].join('\n'), true);
      else {
        let saved = out[0][0], blob = out[0][1];
        if (out.length > 1) {
          say('打包中…');
          const z = new JSZip();
          for (const [n, b] of out) z.file(n, b, { compression: /\.txt$/.test(n) ? 'DEFLATE' : 'STORE' });
          blob = await z.generateAsync({ type: 'blob' });
          saved = `${stem(list[0].name)}_${OWNER[action].outLabel?.(action) ?? FORMATS.jpg[0]}.zip`;
        }
        save(blob, saved);
        say([`完成，已下載 ${saved}（${out.length > 1 ? `${out.length} 個檔案，` : ''}${sizeText(blob.size)}）`, ...notes].join('\n'));
      }
    }
  } catch (e) { console.warn(e); say((e as Error).message, true); }
  state.running = false;
  draw();
}
