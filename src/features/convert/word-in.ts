// Word（.docx）→ PDF：用瀏覽器排版，自行分頁，每頁畫成圖再疊上可選取的文字。
import JSZip from 'jszip';
import { renderAsync } from 'docx-preview';
import { addTextLayer } from '../../shared/textlayer';
import { fixTextDirection } from '../../shared/docx-fix';
import { installFonts, embedFonts, localFonts } from '../../shared/fonts';

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const PAGE = '', PAGES = '';
const all = (node, name) => [...node.getElementsByTagNameNS(W, name)];
const attr = (node, name) => node?.getAttributeNS(W, name);
const make = (doc, name, attrs = {}) => {
  const n = doc.createElementNS(W, `w:${name}`);
  for (const [k, v] of Object.entries(attrs)) n.setAttributeNS(W, `w:${k}`, v);
  return n;
};

/** 頁碼欄位換成記號，分頁後再填入真正的頁碼。 */
function markPageFields(doc) {
  const token = instr => /^\s*PAGE\b/i.test(instr) ? PAGE : /^\s*(NUMPAGES|SECTIONPAGES)\b/i.test(instr) ? PAGES : null;
  const run = (text, like) => {
    const r = make(doc, 'r'), t = make(doc, 't');
    const style = like && [...like.children].find(c => c.localName === 'rPr');
    if (style) r.append(style.cloneNode(true));
    t.textContent = text; r.append(t);
    return r;
  };
  for (const f of all(doc, 'fldSimple')) {
    const t = token(attr(f, 'instr') ?? '');
    if (t) f.replaceChildren(run(t, all(f, 'r')[0]));
  }
  for (const p of all(doc, 'p')) {
    let instr = '', state = 0, first = null;
    for (const r of all(p, 'r')) {
      const kind = attr(all(r, 'fldChar')[0], 'fldCharType');
      if (kind === 'begin') { instr = ''; state = 1; first = r; }
      if (state === 1) instr += all(r, 'instrText').map(n => n.textContent).join('');
      if (kind === 'separate') { state = 2; continue; }
      if (kind === 'end') { if (token(instr)) r.before(run(token(instr), first)); state = 0; instr = ''; continue; }
      if (state === 2 && token(instr)) { first = r; for (const t of all(r, 't')) t.textContent = ''; }
    }
  }
}

async function prepare(file) {
  let zip;
  try { zip = await JSZip.loadAsync(await file.arrayBuffer()); } catch { throw new Error('檔案有密碼保護、已損壞，或不是 .docx'); }
  if (!zip.file('word/document.xml')) throw new Error('這不是 Word 文件');
  const edit = async (path, fn) => {
    const doc = new DOMParser().parseFromString(await zip.file(path).async('string'), 'application/xml');
    if (doc.querySelector('parsererror')) return;
    fn(doc);
    zip.file(path, new XMLSerializer().serializeToString(doc));
  };
  for (const path of Object.keys(zip.files).filter(p => /^word\/(header|footer)\d*\.xml$/.test(p))) await edit(path, doc => { markPageFields(doc); fixTextDirection(doc); });
  let title = false;
  await edit('word/document.xml', doc => {
    fixTextDirection(doc); // 表格的一般橫書不要被當成直書
    for (const n of all(doc, 'lastRenderedPageBreak')) n.remove();
    const sections = all(doc, 'sectPr').filter(s => s.parentNode.localName !== 'sectPrChange');
    sections.forEach((s, i) => {
      const next = sections[i + 1], p = s.parentNode.parentNode;
      if (!next || p.localName !== 'p' || attr(all(next, 'type')[0], 'val') === 'continuous') return;
      const r = make(doc, 'r'); r.append(make(doc, 'br', { type: 'page' })); p.append(r);
    });
    title = all(doc, 'titlePg').length > 0;
  });
  const first = await zip.generateAsync({ type: 'blob' });
  let rest = null;
  if (title) { // 「首頁不同」的文件：另外排一份取得後續頁的頁首頁尾
    await edit('word/document.xml', doc => all(doc, 'titlePg').forEach(n => n.remove()));
    rest = await zip.generateAsync({ type: 'blob' });
  }
  return { first, rest };
}

const CSS = `
body { margin: 0; }
.docx-wrapper { display: block !important; padding: 0 !important; background: #fff !important; font-family: "Times New Roman", "PMingLiU", "Microsoft JhengHei", serif; text-rendering: geometricPrecision; -webkit-font-smoothing: antialiased; }
.docx-wrapper > section.docx { margin: 0 !important; box-shadow: none !important; overflow: visible !important; hyphens: manual; text-underline-position: auto; }
.docx-wrapper > section.docx > article { margin-bottom: auto; width: 100%; }
`;
const wait = ms => new Promise(r => setTimeout(r, ms));

function atoms(root, keep) {
  // 分頁時不能切開的東西：每一行字、圖片、不太高的表格列
  const doc = root.ownerDocument, out = [], range = doc.createRange();
  const walk = doc.createTreeWalker(root, 4);
  for (let n; (n = walk.nextNode());) {
    if (!n.data.trim()) continue;
    range.selectNodeContents(n);
    const p = n.parentElement.closest('p');
    for (const r of range.getClientRects()) if (r.height) out.push({ top: r.top, bottom: r.bottom, p });
  }
  for (const n of root.querySelectorAll('img, svg, math, tr')) {
    const r = n.getBoundingClientRect();
    if (r.height && (n.localName !== 'tr' || r.height < 400)) out.push({ top: r.top, bottom: r.bottom });
  }
  for (const p of root.querySelectorAll('p')) if (keep(p) && p.nextElementSibling) {
    // 標題要跟下一段的第一行待在同一頁
    const a = p.getBoundingClientRect(), b = p.nextElementSibling.getBoundingClientRect();
    if (a.height < 200) out.push({ top: a.top, bottom: Math.min(b.bottom, b.top + 24), soft: true });
  }
  return out;
}

function cutAt(list, start, limit) {
  for (const use of [list, list.filter(a => !a.soft)]) {
    let y = limit;
    for (let moved = true; moved;) {
      moved = false;
      for (const a of use) if (a.top < y - 0.5 && a.bottom > y + 0.5) { y = a.top; moved = true; }
    }
    if (y > start + 20) return y;
  }
  return limit;
}

function textSegments(root, origin, clip) {
  const doc = root.ownerDocument, range = doc.createRange(), out = [];
  const walk = doc.createTreeWalker(root, 4);
  for (let n; (n = walk.nextNode());) {
    if (!n.data.trim() || /^(style|script)$/i.test(n.parentElement.localName)) continue;
    const size = parseFloat(doc.defaultView.getComputedStyle(n.parentElement).fontSize);
    let cur = null, i = 0;
    for (const ch of n.data) {
      range.setStart(n, i); range.setEnd(n, i += ch.length);
      const r = range.getBoundingClientRect();
      const mid = (r.top + r.bottom) / 2;
      if (!r.width || mid < clip[0] || mid > clip[1]) { cur = null; continue; }
      const type = /\s/.test(ch) ? 0 : ch.charCodeAt(0) < 0x250 ? 1 : 2;
      if (cur && Math.abs(cur.top - r.top) < 1 && Math.abs(cur.right - r.left) < 1 && (type === 0 || (type === cur.type && !cur.space))) {
        cur.text += ch; cur.right = r.right; cur.space = type === 0;
      } else out.push(cur = { text: ch, top: r.top, left: r.left, right: r.right, bottom: r.bottom, size, type, space: type === 0 });
    }
  }
  return out.map(s => ({ text: s.text.replace(/\s/g, ' '), x: s.left - origin.left, w: s.right - s.left, size: s.size, base: (s.top + s.bottom) / 2 + s.size * 0.32 - origin.top }));
}

async function paint(wrapper, css, w, h, scale) {
  const body = new XMLSerializer().serializeToString(wrapper);
  const style = new XMLSerializer().serializeToString(new Text(css));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w * scale}" height="${h * scale}" viewBox="0 0 ${w} ${h}"><foreignObject x="0" y="0" width="${w}" height="${h}"><div xmlns="http://www.w3.org/1999/xhtml" lang="zh-Hant"><style>${style}</style>${body}</div></foreignObject></svg>`;
  const img = new Image();
  // XML 不允許的控制字元會讓整頁畫不出來
  // eslint-disable-next-line no-control-regex
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f￾￿]/g, ''));
  try { await img.decode(); } catch { throw new Error('有一頁無法繪製'); }
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * scale); canvas.height = Math.round(h * scale);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas;
}

export async function addWord(pdf, file, { toBlob, stopped }) {
  const { first, rest } = await prepare(file);
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true'); frame.tabIndex = -1;
  frame.style.cssText = 'position:fixed;left:-6000px;top:0;width:5000px;height:3000px;border:0;visibility:hidden';
  frame.srcdoc = '<!DOCTYPE html><html lang="zh-Hant"><head></head><body></body></html>';
  await new Promise(ok => { frame.onload = ok; document.body.append(frame); });
  try {
    const doc = frame.contentDocument, view = frame.contentWindow;
    const have = await localFonts(doc); // 電腦本來就有的字型不必嵌入
    await installFonts(doc); // 文件用到、電腦卻沒有的字型，改用開源字型排版
    const styles = doc.createElement('div'), extra = doc.createElement('style');
    extra.textContent = CSS;
    doc.head.append(extra);
    const layout = async blob => {
      const box = doc.createElement('div'), st = doc.createElement('div');
      doc.body.append(st, box);
      const parsed = await renderAsync(blob, box, st, { className: 'docx', inWrapper: true, ignoreLastRenderedPageBreak: false, useBase64URL: true, experimental: true });
      return { box, st, parsed, sections: [...box.querySelectorAll('.docx-wrapper > section.docx')] };
    };
    const main = await layout(first), other = rest && await layout(rest);
    doc.body.append(styles, extra); // 自己的樣式要排在最後
    await wait(650); // docx-preview 在 500 毫秒後才計算定位點
    await doc.fonts.ready;
    await Promise.all([...doc.images].map(i => i.decode().catch(() => {})));
    const css = [...main.st.querySelectorAll('style')].map(s => s.textContent).join('\n') + CSS;

    const keepStyles = new Set((main.parsed.stylesPart?.styles ?? []).filter(s => s.paragraphProps?.keepNext || /^(heading|標題)/i.test(s.name ?? '')).map(s => s.cssName).filter(Boolean));
    const keep = p => [...p.classList].some(c => keepStyles.has(c) || /^docx_heading/i.test(c));

    // 編號清單靠 CSS 計數器；分頁後只複製部分段落，所以先算好每個區塊之前累計到幾號
    const counters = new Map(), before = new Map();
    const apply = text => { if (!text || text === 'none') return []; const t = text.split(/\s+/), r = []; for (let i = 0; i + 1 < t.length; i += 2) r.push([t[i], +t[i + 1]]); return r; };
    const wrapperStyle = view.getComputedStyle(main.box.querySelector('.docx-wrapper'));
    for (const [k, v] of apply(wrapperStyle.counterReset)) counters.set(k, v);
    const flows = s => [...s.children].filter(c => !/^(header|footer)$/i.test(c.localName));
    for (const s of main.sections) for (const f of flows(s)) for (const b of f.children) {
      before.set(b, [...counters].map(([k, v]) => `${k} ${v}`).join(' '));
      for (const p of [...(b.matches('p') ? [b] : []), ...b.querySelectorAll('p')]) {
        for (const [k, v] of apply(view.getComputedStyle(p).counterSet)) counters.set(k, v);
        for (const [k, v] of apply(view.getComputedStyle(p, '::before').counterIncrement)) counters.set(k, (counters.get(k) ?? 0) + v);
      }
    }

    // 先決定每一頁的範圍
    const plan = [];
    main.sections.forEach((section, index) => {
      const parts = flows(section);
      if (!parts.some(f => f.children.length)) return;
      const sheet = s => {
        const style = view.getComputedStyle(s), box = s.getBoundingClientRect();
        const footer = s.querySelector(':scope > footer')?.getBoundingClientRect();
        const body = flows(s)[0]?.getBoundingClientRect();
        return { section: s, width: box.width, height: parseFloat(style.minHeight) || box.height, top: body ? body.top - box.top : parseFloat(style.paddingTop),
          reserve: footer ? box.bottom - footer.top : parseFloat(style.paddingBottom) };
      };
      const a = sheet(section), b = other?.sections[index] ? sheet(other.sections[index]) : a;
      const room = s => Math.max(60, s.height - s.top - s.reserve);
      // 多欄文字若超過一頁，無法跨頁接欄，改成單欄以保持閱讀順序
      for (const f of parts) if (+view.getComputedStyle(f).columnCount > 1 && f.getBoundingClientRect().height > room(a)) f.style.columnCount = 'auto';
      const list = parts.flatMap(f => atoms(f, keep));
      const end = Math.max(...list.filter(x => !x.soft).map(x => x.bottom), -Infinity);
      let start = parts[0].getBoundingClientRect().top, look = a;
      for (;;) {
        const limit = start + room(look);
        const stop = end <= limit + 1 ? limit : cutAt(list, start, limit);
        plan.push({ look, parts, start, stop });
        if (stop === limit && end <= limit + 1) break;
        start = stop; look = b;
      }
    });

    const stage = doc.createElement('div');
    stage.style.cssText = 'position:absolute;left:0;top:0';
    doc.body.append(stage);
    for (const [i, { look, parts, start, stop }] of plan.entries()) {
      if (stopped()) return;
      const wrapper = main.box.querySelector('.docx-wrapper').cloneNode(false) as HTMLElement;
      const page = look.section.cloneNode(false), origin = look.section.getBoundingClientRect();
      page.style.cssText += `;display:block;position:relative;width:${look.width}px;height:${look.height}px;min-height:0;padding:0;overflow:hidden!important`;
      const place = (node, box, top) => {
        const holder = doc.createElement('div');
        holder.style.cssText = `position:absolute;display:flow-root;left:${box.left - origin.left}px;top:${top}px;width:${box.width + 0.02}px`;
        holder.append(node);
        return holder;
      };
      for (const tag of ['header', 'footer']) {
        const n = look.section.querySelector(`:scope > ${tag}`);
        if (!n) continue;
        const box = n.getBoundingClientRect(), copy = n.cloneNode(true);
        copy.style.margin = '0';
        page.append(place(copy, box, tag === 'header' ? box.top - origin.top : look.height - (origin.bottom - box.top)));
      }
      const win = doc.createElement('div');
      win.style.cssText = `position:absolute;left:0;top:${look.top}px;width:${look.width}px;height:${stop - start}px;clip-path:inset(0 -3000px)`;
      let count = null;
      for (const f of parts) {
        const blocks = [...f.children], whole = +view.getComputedStyle(f).columnCount > 1;
        const seen = blocks.filter(b => { const r = b.getBoundingClientRect(); return r.bottom > start - 0.5 && r.top < stop + 0.5; });
        if (!seen.length) continue;
        const use = whole ? blocks : seen, copy = f.cloneNode(false), box = f.getBoundingClientRect();
        count ??= before.get(use[0]);
        copy.style.margin = '0';
        copy.append(...use.map(b => b.cloneNode(true)));
        if (!whole) copy.firstElementChild.style.marginTop = '0';
        win.append(place(copy, box, (whole ? box.top : use[0].getBoundingClientRect().top) - start));
      }
      page.append(win);
      wrapper.append(page);
      if (count) wrapper.style.counterReset = count;
      const walk = doc.createTreeWalker(page, 4);
      for (let n; (n = walk.nextNode());) if (/[]/.test(n.data)) n.data = n.data.replaceAll(PAGE, i + 1).replaceAll(PAGES, plan.length);
      stage.replaceChildren(wrapper);

      const at = page.getBoundingClientRect(), w = win.getBoundingClientRect();
      const segments = [...textSegments(win, at, [w.top, w.bottom]),
        ...[...page.querySelectorAll(':scope > div')].filter(d => d !== win).flatMap(d => textSegments(d, at, [-1e9, 1e9]))];
      // SVG 圖片讀不到網頁字型，把這一頁用到的字型分塊直接嵌進去
      const fonts = await embedFonts(css + new XMLSerializer().serializeToString(wrapper), wrapper.textContent, have);
      const canvas = await paint(wrapper, fonts + css, look.width, look.height, Math.min(200 / 96, 8000 / Math.max(look.width, look.height)));
      let blob = await toBlob(canvas, 'image/png'), jpeg = false;
      if (blob.size > 1.2e6) { // 照片多的頁面改用 JPEG，檔案小很多
        const j = await toBlob(canvas, 'image/jpeg', 0.92);
        if (j.size < blob.size * 0.7) { blob = j; jpeg = true; }
      }
      const img = await pdf[jpeg ? 'embedJpg' : 'embedPng'](await blob.arrayBuffer());
      const width = look.width * 0.75, height = look.height * 0.75, sheet = pdf.addPage([width, height]);
      sheet.drawImage(img, { x: 0, y: 0, width, height });
      addTextLayer(pdf, sheet, segments.map(s => ({ text: s.text, x: s.x * 0.75, y: height - s.base * 0.75, w: s.w * 0.75, size: s.size * 0.75 })));
      canvas.width = canvas.height = 0;
    }
    if (!plan.length) throw new Error('文件沒有內容');
  } finally { frame.remove(); }
}
