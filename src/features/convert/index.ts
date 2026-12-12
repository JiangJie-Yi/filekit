// 基本轉換：圖片、Word、TXT、PDF 合併或轉成 PDF；PDF 轉成圖片、Word、TXT。也負責讀 PDF（其他 PDF 功能都用得到）。
import { degrees } from 'pdf-lib';
import * as C from './convert';
import { addWord } from './word-in';
import { wordBuilder } from './word-out';
import { finishTextLayer } from '../../shared/textlayer';
import { $, el, stem, store, breathe, uniqueNamer } from '../../shared/dom';
import { pdfLoaded } from '../pdf/pdf-ui';
import type { Feature, Item, JobContext } from '../../app/types';
import { Options } from './Options';

export const FORMATS: Record<string, [string, string?]> = { jpg: ['JPG', 'image/jpeg'], png: ['PNG', 'image/png'], webp: ['WebP', 'image/webp'], docx: ['Word'], txt: ['TXT'] };
const pick = { format: FORMATS[store('format')] ? store('format') : 'jpg' };

const IMAGE = /\.(jpe?g|jfif|png|webp|gif|bmp|svg|avif)$/i;
const REMEMBER = ['dpi', 'quality', 'size', 'margin', 'split'];

/** 使用者填的頁碼 → 頁碼清單；填錯時說明 */
const rangeOf = (it: Item) => {
  const pages = C.parsePages(it.range ?? '', it.pages);
  if (!pages) throw new Error(`${it.name} 的頁碼格式不對，請寫成 1-3, 5 這樣`);
  if (!pages.length) throw new Error(`${it.name} 只有 ${it.pages} 頁，沒有符合的頁碼`);
  return pages;
};

/** PDF → 圖片、Word、TXT */
const fromPdf = ({ stopped, progress }: JobContext) => async (list: Item[], out: [string, Blob][], notes: string[]) => {
  const jobs = list.map(it => ({ it, pages: rangeOf(it) }));
  const total = jobs.reduce((n, j) => n + j.pages.length, 0);
  const name = uniqueNamer(), format = pick.format;
  const [, mime] = FORMATS[format], dpi = +$('dpi').value, quality = +$('quality').value;
  let done = 0;
  for (const { it, pages } of jobs) {
    const base = name(stem(it.name));
    const dir = pages.length > 1 && jobs.length > 1 ? `${base}/` : '';
    const texts: string[] = [], word = format === 'docx' ? wordBuilder() : null; let reduced = 0; const failed: number[] = [];
    for (const p of pages) {
      if (stopped()) return;
      progress(done, total);
      await breathe();
      try {
        if (format === 'txt') texts.push(await C.pageText(it.doc, p));
        else if (word) await word.addPage(it.doc, p);
        else {
          const r = await C.renderPage(it.doc, p, dpi);
          if (r.reduced) reduced++;
          const blob = await C.toBlob(r.canvas, mime, quality);
          r.canvas.width = r.canvas.height = 0;
          out.push([`${dir}${base}${it.pages > 1 ? `_${String(p).padStart(String(it.pages).length, '0')}` : ''}.${format}`, blob]);
        }
      } catch (e) { console.warn(e); failed.push(p); }
      done++;
    }
    if (failed.length) notes.push(`${it.name} 第 ${failed.join('、')} 頁轉換失敗`);
    if (reduced) notes.push(`${it.name} 有 ${reduced} 頁尺寸太大，已自動降低解析度`);
    if (word && failed.length < pages.length) {
      out.push([`${base}.docx`, await word.finish()]);
      if (word.scanned) notes.push(`${it.name} 有 ${word.scanned} 頁是掃描圖，以圖片放入，文字不能編輯`);
    }
    if (format === 'txt' && texts.length) {
      if (texts.some(t => t.trim())) out.push([`${base}.txt`, new Blob([texts.join('\n\n').replace(/\n/g, '\r\n')], { type: 'text/plain' })]);
      else notes.push(`${it.name} 沒有文字可取出，可能是掃描檔`);
    }
  }
};

/** 圖片、Word、TXT、PDF → PDF：合併、各自輸出或每頁拆開，可旋轉。 */
const toPdf = ({ stopped, progress }: JobContext) => async (list: Item[], out: [string, Blob][], notes: string[]) => {
  const opt = { size: $('size').value, margin: +$('margin').value, toBlob: C.toBlob, stopped };
  const mode = $('split').value, rotate = +$('rotate').value, name = uniqueNamer();
  const ranges = new Map(list.filter(it => it.kind === 'pdf').map(it => [it, rangeOf(it)]));
  const bytes = async pdf => { finishTextLayer(pdf); return pdf.save(); };
  const emit = async (pdf, base: string) => { out.push([name(base, '.pdf'), new Blob([await bytes(pdf)], { type: 'application/pdf' })]); };
  const merged = mode === 'merge' ? await C.newPdf() : null;
  for (const [i, it] of list.entries()) {
    if (stopped()) return;
    progress(i, list.length);
    await breathe();
    try {
      // 每個檔案先各自做成一份 PDF，再依輸出方式合併或拆開
      let one = await C.newPdf();
      if (it.kind === 'pdf') {
        const src = await C.loadSource(it.file);
        if (!src) notes.push(`${it.name} 有加密，頁面改以圖像放入（文字仍可搜尋）`);
        await C.appendPages(one, src, it.doc, ranges.get(it), 0);
      } else if (it.kind === 'text') await C.addText(one, it.file, opt);
      else if (it.kind === 'word') await addWord(one, it.file, opt);
      else await C.addImage(one, it.file, opt);
      if (stopped()) return;
      finishTextLayer(one);
      one = await C.uniformPages(one, opt.size); // 合併的頁面統一大小，不會忽大忽小
      if (rotate) for (const p of one.getPages()) p.setRotation(degrees((p.getRotation().angle + rotate) % 360));
      finishTextLayer(one);
      const base = it.kind === 'pdf' ? `${stem(it.name)}_整理` : stem(it.name);
      if (merged) for (const p of await merged.copyPages(one, one.getPageIndices())) merged.addPage(p);
      else if (mode === 'each') await emit(one, base);
      else {
        const n = one.getPageCount(), dir = list.length > 1 ? `${name(stem(it.name))}/` : '';
        const label = (k: number) => it.kind === 'pdf' ? ranges.get(it)[k] : k + 1;
        for (let k = 0; k < n; k++) {
          const single = await C.newPdf();
          single.addPage((await single.copyPages(one, [k]))[0]);
          await emit(single, `${dir}${stem(it.name)}${n > 1 || it.kind === 'pdf' ? `_${String(label(k)).padStart(String(it.pages ?? n).length, '0')}` : ''}`);
        }
      }
    } catch (e) { console.warn(e); notes.push(`${it.name} 轉換失敗：${(e as Error).message}`); }
  }
  if (merged?.getPageCount()) await emit(merged, stem(list[0].name) + (list.length > 1 ? '_合併' : list[0].kind === 'pdf' ? '_整理' : ''));
};

/** 讀 PDF：有密碼時在清單上問；讀好後畫第一頁當縮圖 */
async function loadPdf(it: Item, done: () => void, redraw: () => void) {
  it.loading = true;
  try {
    it.task = C.openPdf(new Uint8Array(await it.file.arrayBuffer()), (submit, wrong) => { it.unlock = submit; it.wrong = wrong; done(); });
    if (it.gone) return void it.task.destroy();
    it.doc = await it.task.promise;
    await pdfLoaded(it);
    it.pages = it.doc.numPages;
    it.thumb = (await C.renderPage(it.doc, 1, 14)).canvas;
  } catch (e) {
    if (it.gone) return;
    console.warn(e);
    if (!it.doc) it.error = '無法開啟，檔案可能損壞或不是 PDF';
  }
  it.loading = false;
  redraw();
  done();
}

export const convert: Feature = {
  id: 'convert',
  kind: f => /\.pdf$/i.test(f.name) || f.type === 'application/pdf' ? 'pdf'
    : IMAGE.test(f.name) ? 'image' : /\.docx?$/i.test(f.name) ? 'word' : /\.xlsx?$/i.test(f.name) ? 'excel'
    : /\.txt$/i.test(f.name) ? 'text' : null,
  labels: { pdf: 'PDF', word: 'Word', excel: 'Excel', text: 'TXT', other: '檔案', folder: '資料夾' },
  actions: {
    pdf: { title: '轉成 PDF', desc: '圖片、Word、TXT、PDF 合併或轉成 PDF，也能拆頁、旋轉', fits: it => /pdf|image|word|text/.test(it.kind), go: '開始轉換', ordered: true, ranges: true },
    image: { title: 'PDF 轉成其他格式', desc: '轉成 JPG、PNG、WebP、Word 或 TXT', fits: it => it.kind === 'pdf', go: '開始轉換', ranges: true },
  },
  needs: ({ fitting }) => {
    const has = (k: string) => fitting.some(it => it.kind === k);
    return { raster: /jpg|png|webp/.test(pick.format), lossy: /jpg|webp/.test(pick.format), pictures: has('image') || has('text'), sized: fitting.length > 0 };
  },
  tips: ({ fitting }) => ({
    pdf: fitting.length > 1 ? '用 ↑↓ 或拖曳調整順序；每個 PDF 可以各自填要用的頁碼。' : '',
    image: '每個 PDF 可以各自填要轉的頁碼，不填就是全部。',
  }),
  jobs: ctx => ({ image: fromPdf(ctx), pdf: toPdf(ctx) }),
  outLabel: action => action === 'pdf' ? 'PDF' : action === 'image' ? FORMATS[pick.format][0] : undefined,
  load: (it, { done, redraw }) => {
    if (it.kind !== 'pdf') return false;
    loadPdf(it, done, redraw);
    return true;
  },
  Options,
  setup: redraw => {
    // 記住上次用的設定
    for (const id of REMEMBER) {
      const v = store('opt-' + id);
      if (v !== null && [...$(id).options].some(o => o.value === v)) $(id).value = v;
      $(id).addEventListener('change', () => { store('opt-' + id, $(id).value); redraw(); });
    }
    $('rotate').addEventListener('change', redraw);
    $('formats').replaceChildren(...Object.entries(FORMATS).map(([k, [label]]) => {
      const input = el('input', { type: 'radio', name: 'format', value: k, checked: k === pick.format });
      input.onchange = () => { pick.format = k; store('format', k); redraw(); };
      return el('label', {}, input, el('span', { textContent: label }));
    }));
  },
};
