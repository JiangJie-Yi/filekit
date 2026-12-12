// 右半邊的預覽：PDF 逐頁、圖片、Word、TXT。
import { renderAsync } from 'docx-preview';
import { openPdf, readText } from '../features/convert/convert';
import { previewableDocx } from './docx-fix';
import { $, el } from './dom';

const IMAGE = /\.(jpe?g|jfif|png|webp|gif|bmp|svg|avif|ico)$/i;
let token = 0, cleanup: (() => void)[] = [];

const reset = () => { for (const f of cleanup.splice(0)) f(); return ++token; };

function frame(name: string, meta?: string) {
  const body = el('div', { className: 'pv-body' });
  $('preview').replaceChildren(el('header', {}, el('div', { className: 'name', textContent: name, title: name }), el('div', { className: 'meta', textContent: meta ?? '' })), body);
  return body;
}

export function clearPreview(text = '點左邊清單中的檔案，就會在這裡預覽') {
  reset();
  $('preview').replaceChildren(el('p', { className: 'pv-empty', textContent: text }));
}

/** 在預覽區逐頁顯示 PDF：捲到才畫，省記憶體。 */
async function showPdf(doc, body: HTMLElement, my: number) {
  const width = () => Math.max(200, body.clientWidth - 2);
  const pages = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    if (my !== token) return;
    const vp = page.getViewport({ scale: 1 });
    const box = el('figure', { className: 'pv-page' }, el('canvas'), el('figcaption', { textContent: `${n} / ${doc.numPages}` }));
    box.style.aspectRatio = `${vp.width} / ${vp.height}`;
    box.dataset.n = String(n);
    pages.push({ box, page });
    body.append(box);
  }
  const drawn = new Set();
  const io = new IntersectionObserver(entries => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      const n = +(e.target as HTMLElement).dataset.n;
      if (drawn.has(n)) continue;
      drawn.add(n);
      const { box, page } = pages[n - 1], canvas = box.querySelector('canvas');
      const base = page.getViewport({ scale: 1 }), scale = width() / base.width * Math.min(2, devicePixelRatio || 1);
      const vp = page.getViewport({ scale });
      canvas.width = Math.round(vp.width); canvas.height = Math.round(vp.height);
      page.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise.catch(() => {});
    }
  }, { root: body, rootMargin: '600px 0px' });
  for (const p of pages) io.observe(p.box);
  cleanup.push(() => io.disconnect());
}

/**
 * 預覽一個檔案。
 * file：File 或 Blob；name：檔名；doc：已開好的 pdf.js 文件（可省略）。
 */
export async function showPreview({ file, name, doc, meta }: { file: Blob; name: string; doc?: any; meta?: string }) { // doc：pdf.js 文件，由 openPdf 開好
  const my = reset();
  const body = frame(name, meta);
  try {
    if (/\.pdf$/i.test(name)) {
      let own = null;
      if (!doc) {
        own = openPdf(new Uint8Array(await file.arrayBuffer()), () => { throw new Error('locked'); });
        cleanup.push(() => own.destroy());
        doc = await own.promise;
      }
      if (my === token) await showPdf(doc, body, my);
    } else if (IMAGE.test(name)) {
      const url = URL.createObjectURL(file);
      cleanup.push(() => URL.revokeObjectURL(url));
      body.append(el('img', { className: 'pv-img', src: url, alt: name }));
    } else if (/\.(mp4|m4v|mov|webm|mkv|mp3|wav|m4a|aac|ogg|oga|opus|flac)$/i.test(name)) {
      // 影音（例如解壓縮出來的檔案）：直接播放；要轉檔或剪輯請放回清單
      const url = URL.createObjectURL(file);
      const player = el(/\.(mp4|m4v|mov|webm|mkv)$/i.test(name) ? 'video' : 'audio', { className: 'pv-media', src: url, controls: true, preload: 'metadata' });
      player.setAttribute('aria-label', `${name} 播放器`);
      player.onerror = () => { if (my === token) body.replaceChildren(el('p', { className: 'pv-empty', textContent: '瀏覽器無法播放這個檔案' })); };
      cleanup.push(() => { player.pause(); player.removeAttribute('src'); player.load(); URL.revokeObjectURL(url); });
      body.append(player);
    } else if (/\.docx$/i.test(name)) {
      const box = el('div', { className: 'pv-docx' }), style = el('div');
      body.append(style, box);
      await renderAsync(await previewableDocx(file), box, style, { className: 'pvdocx', inWrapper: true, ignoreLastRenderedPageBreak: false, breakPages: true });
      if (my !== token) return;
      // 頁面縮到預覽區的寬度
      const fit = () => { const w = box.querySelector('section')?.offsetWidth; if (w) box.style.zoom = String(Math.min(1, (body.clientWidth - 24) / w)); };
      fit();
      const ro = new ResizeObserver(fit); ro.observe(body); cleanup.push(() => ro.disconnect());
    } else if (/\.(txt|md|csv|json|log|xml|html?|css|js|ts|py|ini|ya?ml)$/i.test(name)) {
      const text = await readText(file.size > 2e6 ? file.slice(0, 2e6) : file);
      if (my === token) body.append(el('pre', { className: 'pv-text', textContent: text + (file.size > 2e6 ? '\n\n…（只顯示前 2 MB）' : '') }));
    } else body.append(el('p', { className: 'pv-empty', textContent: '這種檔案無法預覽' }));
  } catch (e: any) {
    console.warn(e);
    if (my === token) body.replaceChildren(el('p', { className: 'pv-empty', textContent: e.message === 'locked' ? '有密碼保護，請先在左邊解鎖' : '無法預覽這個檔案' }));
  }
}

/** 給其他模組（例如影音）用的預覽框：換到別的檔案時，onLeave 登記的收尾會自動執行。 */
export function framePreview(name: string, meta?: string) {
  const my = reset();
  return { body: frame(name, meta), alive: () => my === token, onLeave: (f: () => void) => cleanup.push(f) };
}
