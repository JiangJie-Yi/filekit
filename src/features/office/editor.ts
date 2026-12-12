// 編輯分頁：Word 改文字、Excel 改儲存格。只動改過的地方，其他格式原樣保留。
import JSZip from 'jszip';
import { renderAsync } from 'docx-preview';
import * as XLSX from 'xlsx/xlsx.mjs';
import { fixTextDirection } from '../../shared/docx-fix';
import { wordToolbar } from './word-tools';
import { el, sizeText } from '../../shared/dom';
import type { Item } from '../../app/types';

let $edit = null;
const $ = () => $edit;
const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const S = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const MAX_ROWS = 2000, MAX_COLS = 200;

const xml = async (zip, path) => new DOMParser().parseFromString(await zip.file(path).async('string'), 'application/xml');
const put = (zip, path, doc) => zip.file(path, new XMLSerializer().serializeToString(doc));

/* ---------- Word ---------- */

// 每個 w:t 前面先塞一段看不見的編號，排版後再換成可編輯的區塊，就知道哪段字對到哪個 w:t
const tag = (part, i) => '' + [...`${part}.${i}`].map(c => c === '.' ? '' : String.fromCharCode(0xe010 + +c)).join('') + '';
const TAG = /([-]+)([-]+)/g;
const num = s => +[...s].map(c => c.charCodeAt(0) - 0xe010).join('');

const XMLNS = 'http://www.w3.org/XML/1998/namespace';
const ZW = '\u200b'; // 空的文字區塊放一個零寬字元，游標才停得進去；存檔時去掉
const isW = (n, name) => n?.nodeType === 1 && n.namespaceURI === W && n.localName === name;
const child = (n, name) => n && [...n.childNodes].find(c => isW(c, name));
const up = (n, name) => { while (n && !isW(n, name)) n = n.parentNode; return n; };
const setT = (t, s) => { t.textContent = s; if (/^\s|\s$|\s\s/.test(s)) t.setAttributeNS(XMLNS, 'xml:space', 'preserve'); };

async function openWord(file) {
  const zip = await JSZip.loadAsync(file).catch(() => { throw new Error('檔案有密碼保護、已損壞，或不是 .docx'); });
  const parts = ['word/document.xml', ...Object.keys(zip.files).filter(p => /^word\/(header|footer)\d*\.xml$/.test(p))].filter(p => zip.file(p));
  const docs = [];
  for (const path of parts) {
    const doc = await xml(zip, path), created = new Set();
    // 沒有文字的段落（空行、只有圖片）補一個空的文字區塊，才有地方打字；存檔時仍是空的就拿掉
    for (const p of [...doc.getElementsByTagNameNS(W, 'p')]) {
      if (p.getElementsByTagNameNS(W, 't').length) continue;
      const r = doc.createElementNS(W, 'w:r'), mark = child(child(p, 'pPr'), 'rPr');
      if (mark) {
        const rPr = mark.cloneNode(true);
        for (const c of [...rPr.childNodes]) if (/^(ins|del|moveFrom|moveTo|rPrChange)$/.test(c.localName)) c.remove();
        r.append(rPr);
      }
      const t = doc.createElementNS(W, 'w:t');
      r.append(t); p.append(r); created.add(t);
    }
    docs.push({ path, doc, ts: [...doc.getElementsByTagNameNS(W, 't')], created });
  }
  // 工具列會改到的附屬部件：先讀進來，改了才寫回
  const partsMap = new Map(), partsOrig = new Map();
  for (const path of ['word/styles.xml', 'word/numbering.xml', 'word/_rels/document.xml.rels', '[Content_Types].xml']) {
    if (!zip.file(path)) continue;
    const text = await zip.file(path).async('string');
    partsOrig.set(path, text); partsMap.set(path, new DOMParser().parseFromString(text, 'application/xml'));
  }
  return { file, kind: 'word', zip, docs, edits: new Map(), parts: partsMap, partsOrig, dirtyParts: new Set(), lists: {}, history: { undo: [], redo: [] } };
}

/** 依目前的內容（含已做的修改）產生加了編號的 docx 給 docx-preview 排版。 */
async function markedBlob(it) {
  const z = await JSZip.loadAsync(it.file);
  for (const [k, d] of it.docs.entries()) {
    const idx = new Map(d.ts.map((t, i) => [t, i]));
    const copy = d.doc.cloneNode(true);
    fixTextDirection(copy); // 只影響畫面，存檔用的是原本的 doc
    const a = [...d.doc.getElementsByTagNameNS(W, 't')], b = [...copy.getElementsByTagNameNS(W, 't')];
    a.forEach((t, j) => { b[j].textContent = tag(k, idx.get(t)) + t.textContent; });
    put(z, d.path, copy);
  }
  for (const path of it.dirtyParts) put(z, path, it.parts.get(path));
  return z.generateAsync({ type: 'blob' });
}

async function showWord(it, keep?) {
  const body = el('div', { className: 'ed-body ed-word' }), style = el('div'), pv = el('div', { className: 'pv-body' }, style, body);
  if (!keep) $edit.replaceChildren(header(it), pv);
  await renderAsync(await markedBlob(it), body, style, { className: 'eddocx', inWrapper: true, ignoreLastRenderedPageBreak: true, experimental: true });
  // 把編號換成文字區塊（span），整頁成為一個可以連續編輯的區域
  const walk = document.createTreeWalker(body, NodeFilter.SHOW_TEXT), nodes = [];
  for (let n; (n = walk.nextNode());) if (n.data.includes('\ue000')) nodes.push(n);
  for (const n of nodes) {
    const parts = n.data.split(TAG); // [前文, part, index, 文字, part, index, 文字…]
    const frag = document.createDocumentFragment();
    if (parts[0]) frag.append(parts[0]);
    for (let i = 1; i < parts.length; i += 3) {
      const span = el('span', { className: 'ed-run', textContent: parts[i + 2] || ZW });
      span.dataset.key = `${num(parts[i])}.${num(parts[i + 1])}`;
      frag.append(span);
    }
    n.replaceWith(frag);
  }
  body.contentEditable = 'plaintext-only';
  body.spellcheck = false;
  const tools = wordEditing(it, body);
  if (keep) { const old = $edit.querySelector('.pv-body'); $edit.replaceChildren(header(it), tools.bar, pv); pv.scrollTop = keep.scroll; old?.remove(); }
  else pv.before(tools.bar);
  // 每一頁各自縮到預覽寬（直式、橫式頁寬度不同）
  const fit = () => { const room = body.parentElement.clientWidth - 24; for (const s of body.querySelectorAll('section')) { s.style.zoom = ''; s.style.zoom = String(Math.min(1, room / s.offsetWidth)); } };
  fit(); new ResizeObserver(fit).observe(pv);
  if (keep) { pv.scrollTop = keep.scroll; tools.restore(keep.caret); }
  tools.update();
}

/* ----- 復原／重做：每個動作前存一份 XML 快照 ----- */

function snapshot(it, caret) {
  return {
    caret,
    docs: it.docs.map(d => {
      const idx = new Map(d.ts.map((t, i) => [t, i])), order = [...d.doc.getElementsByTagNameNS(W, 't')];
      return { doc: d.doc.cloneNode(true), keys: order.map(t => idx.get(t)), created: order.map(t => d.created.has(t)), len: d.ts.length };
    }),
    parts: new Map([...it.dirtyParts].map(p => [p, it.parts.get(p).cloneNode(true)])),
    lists: { ...it.lists },
  };
}
function restore(it, snap) {
  snap.docs.forEach((x, k) => {
    const d = it.docs[k], doc = x.doc.cloneNode(true), ts = new Array(x.len), created = new Set();
    [...doc.getElementsByTagNameNS(W, 't')].forEach((t, j) => { ts[x.keys[j]] = t; if (x.created[j]) created.add(t); });
    Object.assign(d, { doc, ts, created });
  });
  for (const path of [...it.parts.keys()]) {
    if (snap.parts.has(path)) continue;
    if (it.partsOrig.has(path)) it.parts.set(path, new DOMParser().parseFromString(it.partsOrig.get(path), 'application/xml'));
    else it.parts.delete(path); // 這一步之後才建立的部件
  }
  for (const [path, doc] of snap.parts) it.parts.set(path, doc.cloneNode(true));
  it.dirtyParts = new Set(snap.parts.keys());
  it.lists = { ...snap.lists };
}

/* ----- 整頁連續編輯：打字、刪除、換段、接段都自己處理，同步改到 XML ----- */

function wordEditing(it, host) {
  const sel = getSelection();
  const runs = () => [...host.querySelectorAll('.ed-run')];
  const tOf = span => { const [k, i] = span.dataset.key.split('.').map(Number); return it.docs[k].ts[i]; };
  const partOf = span => it.docs[+span.dataset.key.split('.')[0]];
  const textOf = span => span.textContent.replaceAll(ZW, '');
  const paraOf = span => { const p = span.closest('p'); return p && host.contains(p) ? p : null; };
  const shared = span => host.querySelectorAll(`.ed-run[data-key="${span.dataset.key}"]`).length > 1; // 頁首頁尾每頁都有一份
  let count = 0;
  const touched = key => { it.edits.set(key, true); dirty(it); };

  /** 改一個區塊的文字，同步到 XML 和其他頁的同一個頁首頁尾。 */
  const setText = (span, s) => {
    for (const x of host.querySelectorAll(`.ed-run[data-key="${span.dataset.key}"]`)) x.textContent = s || ZW;
    setT(tOf(span), s);
    touched(span.dataset.key);
  };
  const caretTo = (span, off) => {
    const node = span.firstChild ?? span.appendChild(document.createTextNode(ZW));
    sel.collapse(node, textOf(span) ? off : node.data.length);
  };

  /** DOM 上的位置 → { 區塊, 去掉零寬字元後的位移 } */
  const where = (node, offset) => {
    const span = (node.nodeType === 1 ? node : node.parentElement)?.closest('.ed-run');
    if (span && host.contains(span)) {
      const r = document.createRange(); r.setStart(span, 0); r.setEnd(node, offset);
      return { span, off: Math.min(r.toString().replaceAll(ZW, '').length, textOf(span).length) };
    }
    // 游標落在區塊之外：靠到同一段裡前一個（或後一個）區塊
    const p = (node.nodeType === 1 ? node : node.parentElement)?.closest('p');
    const pool = p && host.contains(p) && p.querySelector('.ed-run') ? [...p.querySelectorAll('.ed-run')] : runs();
    const r = document.createRange(); r.setStart(node, offset);
    let before = null;
    for (const s of pool) { if (r.comparePoint(s, s.childNodes.length) <= 0) before = s; else break; }
    if (before) return { span: before, off: textOf(before).length };
    return pool[0] ? { span: pool[0], off: 0 } : null;
  };
  const caret = () => sel.rangeCount && host.contains(sel.anchorNode) ? where(sel.anchorNode, sel.anchorOffset) : null;

  /** XML：把 t 之後（同一段內）的東西拆到新的一段。 */
  const splitXml = (t, t2) => {
    const xp = up(t, 'p');
    let cur = t, tail = t2;
    while (cur.parentNode !== xp) {
      const par = cur.parentNode, c = par.cloneNode(false);
      const rPr = isW(par, 'r') && child(par, 'rPr');
      if (rPr) c.append(rPr.cloneNode(true));
      c.append(tail);
      while (cur.nextSibling) c.append(cur.nextSibling);
      tail = c; cur = par;
    }
    const xp2 = xp.cloneNode(false);
    for (const a of [...xp2.attributes]) if (/^(paraId|textId)$/.test(a.localName)) xp2.removeAttributeNode(a);
    const pPr = child(xp, 'pPr');
    if (pPr) { xp2.append(pPr.cloneNode(true)); child(pPr, 'sectPr')?.remove(); } // 分節符號留在後一段
    xp2.append(tail);
    while (cur.nextSibling) xp2.append(cur.nextSibling);
    xp.after(xp2);
  };
  /** 畫面：同樣的拆法。 */
  const splitDom = (span, span2, p) => {
    let cur = span, tail = span2;
    while (cur.parentNode !== p) {
      const par = cur.parentNode, c = par.cloneNode(false);
      c.append(tail);
      while (cur.nextSibling) c.append(cur.nextSibling);
      tail = c; cur = par;
    }
    const p2 = p.cloneNode(false);
    p2.append(tail);
    while (cur.nextSibling) p2.append(cur.nextSibling);
    p.after(p2);
  };

  /** Enter：在游標處拆成兩段。 */
  const split = () => {
    const at = caret();
    if (!at) return;
    const { span, off } = at, p = paraOf(span);
    if (!p || shared(span)) return;
    const s = textOf(span), d = partOf(span), t = tOf(span);
    const t2 = d.doc.createElementNS(W, 'w:t');
    setT(t2, s.slice(off));
    d.ts.push(t2); d.created.add(t2);
    const span2 = span.cloneNode(false);
    span2.dataset.key = `${span.dataset.key.split('.')[0]}.${d.ts.length - 1}`;
    span2.textContent = s.slice(off) || ZW;
    setText(span, s.slice(0, off));
    splitXml(t, t2);
    splitDom(span, span2, p);
    touched('p' + ++count);
    caretTo(span2, 0);
  };

  /** 把段落 b 接到段落 a 後面（b 緊接在 a 之後的同一層）。 */
  const merge = (a, b) => {
    const ra = a.querySelector('.ed-run'), rb = b.querySelector('.ed-run');
    if (!ra || !rb || shared(ra) || shared(rb) || a.parentElement !== b.parentElement) return false;
    const xa = up(tOf(ra), 'p'), xb = up(tOf(rb), 'p');
    if (!xa || !xb || xa === xb || xa.parentNode !== xb.parentNode) return false;
    const sect = child(child(xb, 'pPr'), 'sectPr');
    if (sect) { // 後段帶著分節符號：移到前段
      let pPr = child(xa, 'pPr');
      if (!pPr) { pPr = xa.ownerDocument.createElementNS(W, 'w:pPr'); xa.prepend(pPr); }
      child(pPr, 'sectPr')?.remove(); pPr.append(sect);
    }
    for (const c of [...xb.childNodes]) if (!isW(c, 'pPr')) xa.append(c);
    xb.remove();
    a.append(...b.childNodes); b.remove();
    touched('p' + ++count);
    return true;
  };

  /** 刪掉選取的範圍；跨段時把頭尾兩段接起來，中間的段落刪掉。 */
  const removeSelection = () => {
    if (!sel.rangeCount || sel.isCollapsed) return;
    const range = sel.getRangeAt(0);
    const a = where(range.startContainer, range.startOffset), b = where(range.endContainer, range.endOffset);
    if (!a || !b) return;
    if (a.span === b.span) {
      const s = textOf(a.span);
      setText(a.span, s.slice(0, a.off) + s.slice(b.off));
      return caretTo(a.span, a.off);
    }
    const all = runs(), i = all.indexOf(a.span), j = all.indexOf(b.span);
    const sa = textOf(a.span), sb = textOf(b.span);
    setText(a.span, sa.slice(0, a.off));
    for (const s of all.slice(i + 1, j)) setText(s, '');
    setText(b.span, sb.slice(b.off));
    const pa = paraOf(a.span), pb = paraOf(b.span);
    if (pa && pb && pa !== pb && pa.parentElement === pb.parentElement) {
      const middle = [];
      for (let n = pa.nextElementSibling; n && n !== pb; n = n.nextElementSibling) middle.push(n);
      // 中間只有一般段落時才整段刪掉並接起來；夾著表格就只清掉文字
      if (middle.every(n => n.localName === 'p' && n.querySelector('.ed-run') && !shared(n.querySelector('.ed-run')))) {
        for (const n of middle) { up(tOf(n.querySelector('.ed-run')), 'p')?.remove(); n.remove(); }
        merge(pa, pb);
      }
    }
    caretTo(a.span, a.off);
  };

  const insert = text => {
    removeSelection();
    const at = caret();
    if (!at) return;
    const s = textOf(at.span);
    setText(at.span, s.slice(0, at.off) + text + s.slice(at.off));
    caretTo(at.span, at.off + text.length);
  };
  const insertLines = text => {
    const lines = text.replace(/\r\n?/g, '\n').split('\n');
    lines.forEach((line, i) => { if (i) split(); if (line) insert(line); });
  };

  const extend = { deleteContentBackward: ['backward', 'character'], deleteContentForward: ['forward', 'character'],
    deleteWordBackward: ['backward', 'word'], deleteWordForward: ['forward', 'word'],
    deleteSoftLineBackward: ['backward', 'lineboundary'], deleteSoftLineForward: ['forward', 'lineboundary'],
    deleteHardLineBackward: ['backward', 'paragraphboundary'], deleteHardLineForward: ['forward', 'paragraphboundary'] };

  const h = it.history;
  /** 動作前存快照；連續打字合併成一步。 */
  const checkpoint = kind => {
    const now = Date.now();
    if (kind === 'type' && h.lastKind === 'type' && now - h.lastTime < 1500) { h.lastTime = now; return; }
    h.undo.push(snapshot(it, mark()));
    if (h.undo.length > 100) h.undo.shift();
    h.redo.length = 0; h.lastKind = kind; h.lastTime = now;
    tools?.update();
  };
  /** 目前選取範圍，用編號記下來（重新排版後還找得回來）。 */
  const mark = () => {
    if (!sel.rangeCount || !host.contains(sel.anchorNode)) return null;
    const r = sel.getRangeAt(0), a = where(r.startContainer, r.startOffset), b = where(r.endContainer, r.endOffset);
    return a && b ? { a: { key: a.span.dataset.key, off: a.off }, b: { key: b.span.dataset.key, off: b.off } } : null;
  };
  const refresh = async (caret?) => {
    if (it.rendering) return;
    it.rendering = true;
    try { await showWord(it, { scroll: host.closest('.pv-body')?.scrollTop ?? 0, caret: caret === undefined ? mark() : caret }); }
    finally { it.rendering = false; }
  };
  const travel = (from, to) => {
    if (!from.length || it.rendering) return;
    to.push(snapshot(it, mark()));
    const snap = from.pop();
    restore(it, snap);
    h.lastKind = null;
    touched('h' + ++count);
    refresh(snap.caret);
  };
  const undo = () => travel(h.undo, h.redo), redo = () => travel(h.redo, h.undo);

  host.addEventListener('beforeinput', e => {
    const type = e.inputType;
    if (type === 'insertCompositionText') return; // 輸入法選字交給瀏覽器
    e.preventDefault();
    if (it.rendering) return;
    if (type === 'historyUndo') return undo();
    if (type === 'historyRedo') return redo();
    if (/^(insert|delete)/.test(type) && type !== 'deleteByDrag' && type !== 'insertFromDrop') checkpoint(type === 'insertText' ? 'type' : 'edit');
    if (type === 'insertText' || type === 'insertReplacementText') insert(e.data ?? e.dataTransfer?.getData('text/plain') ?? '');
    else if (type === 'insertFromPaste') insertLines(e.dataTransfer?.getData('text/plain') ?? '');
    else if (type === 'insertParagraph' || type === 'insertLineBreak') { removeSelection(); split(); }
    else if (type === 'deleteByCut' || type === 'deleteContent') removeSelection();
    else if (extend[type]) {
      if (sel.isCollapsed) {
        const start = caret();
        // 一次多選一個字；碰到只有零寬字元的空區塊就再多選，直到真的選到字或跨到別段
        for (let n = 0; n < 4; n++) {
          sel.modify('extend', ...extend[type]);
          if (sel.isCollapsed) return;
          const r = sel.getRangeAt(0);
          if (r.toString().replaceAll(ZW, '') || where(r.startContainer, r.startOffset)?.span !== start?.span && paraOf(where(r.startContainer, r.startOffset).span) !== paraOf(start.span)
            || where(r.endContainer, r.endOffset)?.span !== start?.span && paraOf(where(r.endContainer, r.endOffset).span) !== paraOf(start.span)) break;
        }
      }
      removeSelection();
    }
    // 其餘（復原、格式、拖放）不處理，避免弄壞文件結構
  });
  host.addEventListener('compositionstart', () => { checkpoint('type'); if (!sel.isCollapsed) removeSelection(); });
  host.addEventListener('input', e => {
    // 輸入法打進來的字：寫回 XML，順便把空區塊的零寬字元拿掉
    const at = caret();
    if (!at) return;
    const span = at.span, raw = span.textContent, clean = raw.replaceAll(ZW, '');
    for (const x of host.querySelectorAll(`.ed-run[data-key="${span.dataset.key}"]`)) if (x !== span) x.textContent = clean || ZW;
    setT(tOf(span), clean);
    touched(span.dataset.key);
    if (!e.isComposing && raw !== (clean || ZW)) { span.textContent = clean || ZW; caretTo(span, at.off); }
  });
  host.addEventListener('compositionend', () => {
    const at = caret();
    if (!at) return;
    const clean = at.span.textContent.replaceAll(ZW, '');
    at.span.textContent = clean || ZW; caretTo(at.span, at.off);
  });
  host.addEventListener('drop', e => e.preventDefault());
  // 游標落在文字區塊之外（段落空白處、圖片旁）時，移進最近的區塊，打字才會進到文件裡
  const snap = () => {
    if (!host.isConnected) return document.removeEventListener('selectionchange', snap);
    if (!sel.rangeCount || !sel.isCollapsed || !host.contains(sel.anchorNode)) return;
    const at = where(sel.anchorNode, sel.anchorOffset);
    if (!at) return;
    const node = at.span.firstChild, off = textOf(at.span) ? at.off : node?.data.length;
    if (node && (sel.anchorNode !== node || sel.anchorOffset !== off)) sel.collapse(node, off);
  };
  document.addEventListener('selectionchange', snap);

  const tools = wordToolbar({
    it, host, runs, tOf, partOf, textOf, paraOf, where, shared, setT, checkpoint, undo, redo,
    touched: key => touched(key), refresh: () => refresh(),
    save: () => document.getElementById('esave')?.click(),
    print: () => printWord(host),
  });
  host.addEventListener('keydown', tools.keys);
  tools.bar.addEventListener('keydown', tools.keys);
  return {
    bar: tools.bar, update: tools.update,
    restore: caret => {
      const find = x => x && host.querySelector(`.ed-run[data-key="${x.key}"]`);
      const a = find(caret?.a), b = find(caret?.b) ?? a;
      host.focus({ preventScroll: true });
      if (!a) return;
      const at = (span, o): [Node, number] => { const n = span.firstChild; return [n, textOf(span) ? Math.min(o, n.data.length) : n.data.length]; };
      sel.setBaseAndExtent(...at(a, caret.a.off), ...at(b, (caret.b ?? caret.a).off));
      tools.remember();
    },
  };
}

/** 列印：只印文件頁面，原尺寸、一頁一張。 */
function printWord(host) {
  const root = el('div', { id: 'print-root' }), place = document.createComment('print');
  host.before(place); root.append(host); document.body.append(root);
  const zooms = [...host.querySelectorAll('section')].map(s => [s, s.style.zoom]);
  for (const [s] of zooms) s.style.zoom = '';
  document.documentElement.classList.add('print-word');
  addEventListener('afterprint', () => {
    place.replaceWith(host); root.remove();
    for (const [s, z] of zooms) s.style.zoom = z;
    document.documentElement.classList.remove('print-word');
  }, { once: true });
  print();
}

async function saveWord(it) {
  for (const d of it.docs) {
    // 存檔用複本：拿掉當初補上、最後仍是空的文字區塊
    const copy = d.doc.cloneNode(true);
    const a = [...d.doc.getElementsByTagNameNS(W, 't')], b = [...copy.getElementsByTagNameNS(W, 't')];
    a.forEach((t, j) => {
      if (!d.created.has(t) || t.textContent) return;
      const r = b[j].parentNode;
      b[j].remove();
      if (isW(r, 'r') && ![...r.childNodes].some(c => c.nodeType === 1 && !isW(c, 'rPr'))) r.remove();
    });
    put(it.zip, d.path, copy);
  }
  for (const path of it.dirtyParts) put(it.zip, path, it.parts.get(path));
  return it.zip.generateAsync({ type: 'blob', compression: 'DEFLATE', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
}

/* ---------- Excel ---------- */

async function openExcel(file) {
  const data = await file.arrayBuffer();
  let wb;
  try { wb = XLSX.read(data, { cellFormula: true, cellNF: true, cellDates: false, dense: false }); }
  catch (e) { throw new Error(/password|encrypt/i.test((e as Error).message) ? '檔案有密碼保護，請先在 Excel 取消密碼' : '無法開啟，檔案可能損壞'); }
  const zip = await JSZip.loadAsync(data).catch(() => null);
  if (!zip?.file('xl/workbook.xml')) throw new Error('只能編輯 .xlsx（舊版 .xls 請先另存成 .xlsx）');
  await addBareFormulas(wb, zip).catch(e => console.warn(e));
  return { file, kind: 'excel', wb, zip, sheet: wb.SheetNames[0], edits: new Map() };
}

const display = c => c == null ? '' : c.f && (c.v == null || c.v === '') ? '=' + c.f : c.w ?? (c.v == null ? '' : String(c.v));
const raw = c => c == null ? '' : c.f ? '=' + c.f : c.v == null ? '' : String(c.v);

function showExcel(it, focus?) {
  const ws = it.wb.Sheets[it.sheet];
  const range = XLSX.utils.decode_range(ws['!ref'] ?? 'A1:A1');
  const rows = Math.min(range.e.r + 6, MAX_ROWS), cols = Math.min(Math.max(range.e.c + 3, 8), MAX_COLS);
  const tabs = el('div', { className: 'ed-sheets', role: 'tablist' }, ...it.wb.SheetNames.map(n => {
    const b = el('button', { type: 'button', role: 'tab', textContent: n });
    b.setAttribute('aria-selected', String(n === it.sheet));
    b.onclick = () => { it.sheet = n; showExcel(it); };
    return b;
  }));
  const bar = el('input', { type: 'text', className: 'ed-formula', placeholder: '選一格後在這裡輸入；公式以 = 開頭', autocomplete: 'off' });
  bar.setAttribute('aria-label', '儲存格內容');
  const where = el('span', { className: 'ed-where', textContent: '' });
  // 復原／重做：改格、公式列、清除都算一步，最多 100 步（比照 Word）
  const h = it.xhist ??= { undo: [], redo: [] };
  const hbtn = (text, label, key, fn) => {
    const b = el('button', { type: 'button', className: 'tb-btn', textContent: text, title: `${label}（${key}）` });
    b.setAttribute('aria-label', label);
    b.onmousedown = e => { if (!sel?.querySelector('input')) e.preventDefault(); }; // 不搶走焦點；正在編輯的格子則先收下
    b.onclick = fn;
    return b;
  };
  const table = el('table', { className: 'ed-grid' });
  const head = el('tr', {}, el('th'), ...Array.from({ length: cols }, (_, c) => el('th', { textContent: XLSX.utils.encode_col(c) })));
  table.append(el('thead', {}, head));
  const tbody = el('tbody');
  for (let r = 0; r < rows; r++) {
    const tr = el('tr', {}, el('th', { textContent: String(r + 1) }));
    for (let c = 0; c < cols; c++) {
      const ref = XLSX.utils.encode_cell({ r, c }), key = `${it.sheet}!${ref}`;
      const td = el('td', { tabIndex: -1, textContent: it.edits.has(key) ? it.edits.get(key) : display(ws[ref]) });
      td.dataset.ref = ref;
      if (it.edits.has(key)) td.classList.add('ed-changed');
      if (typeof ws[ref]?.v === 'number' && !it.edits.has(key)) td.classList.add('ed-num');
      tr.append(td);
    }
    tbody.append(tr);
  }
  table.append(tbody);
  let sel = null, barDirty = false;
  // 選取的儲存格上蓋一個透明輸入框：直接打字（含中文輸入法）就開始編輯
  const catcher = el('input', { type: 'text', className: 'ed-catch', autocomplete: 'off' });
  catcher.setAttribute('aria-label', '輸入儲存格內容');
  const scroll = el('div', { className: 'pv-body ed-scroll' }, table, catcher);
  const place = td => {
    const box = scroll.getBoundingClientRect(), r = td.getBoundingClientRect();
    Object.assign(catcher.style, { left: `${r.left - box.left + scroll.scrollLeft}px`, top: `${r.top - box.top + scroll.scrollTop}px`, width: `${r.width}px`, height: `${r.height}px` });
  };
  const value = ref => { const key = `${it.sheet}!${ref}`; return it.edits.has(key) ? it.edits.get(key) : raw(ws[ref]); };
  const pick = td => {
    sel?.classList.remove('ed-sel');
    sel = td; td.classList.add('ed-sel'); td.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    where.textContent = td.dataset.ref; bar.value = value(td.dataset.ref); barDirty = false;
    place(td); catcher.value = ''; catcher.focus({ preventScroll: true });
  };
  const commit = (td, text) => {
    const key = `${it.sheet}!${td.dataset.ref}`, had = it.edits.has(key), old = it.edits.get(key);
    if (had ? old === text : text === raw(ws[td.dataset.ref])) return;
    h.undo.push({ key, had, old, now: text });
    if (h.undo.length > 100) h.undo.shift();
    h.redo.length = 0;
    it.edits.set(key, text);
    td.textContent = text; td.classList.add('ed-changed'); td.classList.remove('ed-num');
    dirty(it); sync();
  };
  /** 把一步套回去：back 為 true 是復原，否則重做。 */
  const travel = back => {
    const from = back ? h.undo : h.redo, to = back ? h.redo : h.undo;
    if (!from.length) return;
    const step = from.pop(); to.push(step);
    const i = step.key.lastIndexOf('!'), sheet = step.key.slice(0, i), ref = step.key.slice(i + 1), src = it.wb.Sheets[sheet];
    if (!back) it.edits.set(step.key, step.now);
    else if (step.had) it.edits.set(step.key, step.old);
    else if (it.xsaved) it.edits.set(step.key, raw(src[ref])); // 存過檔後，原始值要明確寫回去
    else it.edits.delete(step.key);
    excelState(it);
    if (sheet !== it.sheet) { it.sheet = sheet; showExcel(it, ref); return; }
    const td = tbody.querySelector(`td[data-ref="${ref}"]`);
    if (!td) return sync();
    const changedNow = it.edits.has(step.key);
    td.textContent = changedNow ? it.edits.get(step.key) : display(ws[ref]);
    td.classList.toggle('ed-changed', changedNow);
    td.classList.toggle('ed-num', !changedNow && typeof ws[ref]?.v === 'number');
    pick(td); sync();
  };
  const undo = () => travel(true), redo = () => travel(false);
  const undoB = hbtn('↶', '復原', 'Ctrl+Z', undo), redoB = hbtn('↷', '重做', 'Ctrl+Y', redo);
  const sync = () => { undoB.disabled = !h.undo.length; redoB.disabled = !h.redo.length; };
  /** Ctrl+Z／Ctrl+Y／Ctrl+Shift+Z；有處理就回傳 true。 */
  const shortcut = e => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return false;
    const k = e.key.toLowerCase();
    if (k === 'z' && !e.shiftKey) { e.preventDefault(); undo(); return true; }
    if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); redo(); return true; }
    return false;
  };
  const edit = (td, start?: string) => {
    pick(td);
    const input = el('input', { type: 'text', className: 'ed-cell', value: start ?? value(td.dataset.ref) });
    td.replaceChildren(input); input.focus(); input.setSelectionRange(input.value.length, input.value.length);
    let done = false;
    const finish = save => { if (done) return; done = true; const v = input.value; td.textContent = ''; if (save) commit(td, v); else td.textContent = it.edits.get(`${it.sheet}!${td.dataset.ref}`) ?? display(ws[td.dataset.ref]); bar.value = value(td.dataset.ref); };
    input.onkeydown = e => {
      if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); finish(true); move(td, e.key === 'Tab' ? 0 : 1, e.key === 'Tab' ? 1 : 0); }
      if (e.key === 'Escape') { finish(false); pick(td); }
    };
    input.onblur = () => finish(true);
  };
  const move = (td, dr, dc) => {
    const tr = td.parentElement, r = [...tbody.children].indexOf(tr) + dr, c = [...tr.children].indexOf(td) + dc;
    const next = tbody.children[r]?.children[c];
    if (next && next.localName === 'td') pick(next);
  };
  table.onclick = e => { const td = (e.target as Element).closest('td'); if (td && !td.querySelector('input')) pick(td); };
  table.ondblclick = e => { const td = (e.target as Element).closest('td'); if (td) edit(td); };
  catcher.oninput = e => { if (!(e as InputEvent).isComposing && sel && catcher.value) { const v = catcher.value; catcher.value = ''; edit(sel, v); } };
  catcher.addEventListener('compositionstart', () => catcher.classList.add('composing'));
  catcher.addEventListener('compositionend', () => {
    catcher.classList.remove('composing');
    if (sel && catcher.value) { const v = catcher.value; catcher.value = ''; edit(sel, v); }
  });
  catcher.onkeydown = e => {
    const td = sel;
    if (!td || e.isComposing || td.querySelector('input')) return;
    if (shortcut(e)) return;
    const arrows: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1], Enter: [1, 0], Tab: [0, 1] };
    if (arrows[e.key]) { e.preventDefault(); move(td, ...arrows[e.key]); }
    else if (e.key === 'F2') { e.preventDefault(); edit(td); }
    else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); commit(td, ''); bar.value = value(td.dataset.ref); }
  };
  bar.oninput = () => { barDirty = true; };
  bar.onkeydown = e => {
    if (!barDirty && !e.isComposing && shortcut(e)) return; // 公式列沒在打字時，Ctrl+Z 復原儲存格
    if (e.key === 'Enter' && sel) { e.preventDefault(); barDirty = false; commit(sel, bar.value); move(sel, 1, 0); } };
  bar.onchange = () => { if (sel && barDirty) { barDirty = false; commit(sel, bar.value); } };
  const note = range.e.r + 1 > MAX_ROWS || range.e.c + 1 > MAX_COLS ? el('p', { className: 'tip', textContent: `表格很大，只顯示前 ${MAX_ROWS} 列、${MAX_COLS} 欄；其餘內容存檔時會原樣保留。` }) : '';
  $edit.replaceChildren(header(it), tabs, el('div', { className: 'ed-bar' }, el('div', { className: 'tb-group ed-hist', role: 'group' }, undoB, redoB), where, bar), note, scroll);
  $edit.querySelector('.ed-hist').setAttribute('aria-label', '復原與重做');
  sync();
  pick((focus && tbody.querySelector(`td[data-ref="${focus}"]`)) || tbody.querySelector('td'));
}

/** 復原後可能回到沒修改的狀態：沒改過也沒存過檔，就不算已修改。 */
function excelState(it) {
  if (it.edits.size || it.xsaved) return dirty(it);
  it.dirty = false;
  const b = document.getElementById('esave') as HTMLButtonElement, s = document.getElementById('estatus');
  if (b) b.disabled = true;
  if (s) s.textContent = '雙擊儲存格或直接打字修改，Enter 確認；公式以 = 開頭';
  changed(it);
}

/** 工作表名稱 → 壓縮檔裡的 XML 路徑 */
async function sheetTargets(zip, book?: Document) {
  book ??= await xml(zip, 'xl/workbook.xml');
  const rels = await xml(zip, 'xl/_rels/workbook.xml.rels');
  return name => {
    const sheet = [...book.getElementsByTagNameNS(S, 'sheet')].find(s => s.getAttribute('name') === name);
    const id = sheet.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
    const t = [...rels.getElementsByTagName('Relationship')].find(r => r.getAttribute('Id') === id).getAttribute('Target');
    return t.startsWith('/') ? t.slice(1) : 'xl/' + t.replace(/^\.\//, '');
  };
}

/** 沒有計算結果的公式格（例如程式產生的檔案），SheetJS 會整格略過，這裡補回來。 */
async function addBareFormulas(wb, zip) {
  const target = await sheetTargets(zip);
  for (const name of wb.SheetNames) {
    const ws = wb.Sheets[name], file = zip.file(target(name));
    if (!file) continue;
    const text = await file.async('string');
    for (const m of text.matchAll(/<c\b[^>]*\br="([A-Z]+\d+)"[^>]*>\s*<f(?:\s[^>]*)?>([^<]+)<\/f>/g)) {
      if (ws[m[1]]) continue;
      ws[m[1]] = { t: 'n', f: m[2].replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&') };
      const range = XLSX.utils.decode_range(ws['!ref'] ?? 'A1:A1'), at = XLSX.utils.decode_cell(m[1]);
      range.e.r = Math.max(range.e.r, at.r); range.e.c = Math.max(range.e.c, at.c);
      ws['!ref'] = XLSX.utils.encode_range(range);
    }
  }
}

async function saveExcel(it) {
  const zip = it.zip;
  const book = await xml(zip, 'xl/workbook.xml');
  const target = await sheetTargets(zip, book);
  const bySheet = new Map();
  for (const [key, text] of it.edits) { const i = key.lastIndexOf('!'); const s = key.slice(0, i); if (!bySheet.has(s)) bySheet.set(s, []); bySheet.get(s).push([key.slice(i + 1), text]); }
  for (const [name, list] of bySheet) {
    const path = target(name), doc = await xml(zip, path);
    const data = doc.getElementsByTagNameNS(S, 'sheetData')[0];
    const make = (tag, attrs = {}) => { const n = doc.createElementNS(S, tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v)); return n; };
    const ws = it.wb.Sheets[name], cells = [...data.getElementsByTagNameNS(S, 'c')];
    for (const [ref] of list) {
      // 改到共用公式的格子：同一組的格子先各自寫成完整公式，才不會連帶壞掉
      const f = cells.find(x => x.getAttribute('r') === ref)?.getElementsByTagNameNS(S, 'f')[0];
      if (f?.getAttribute('t') !== 'shared') continue;
      const si = f.getAttribute('si');
      for (const x of cells) {
        const g = x.getElementsByTagNameNS(S, 'f')[0];
        if (g?.getAttribute('t') !== 'shared' || g.getAttribute('si') !== si) continue;
        const full = ws[x.getAttribute('r')]?.f;
        if (!full) continue;
        g.textContent = full; g.removeAttribute('t'); g.removeAttribute('si'); g.removeAttribute('ref');
      }
    }
    for (const [ref, text] of list) {
      const { r, c } = XLSX.utils.decode_cell(ref);
      let row = [...data.children].find(x => +x.getAttribute('r') === r + 1);
      if (!row) {
        row = make('row', { r: r + 1 });
        const after = [...data.children].find(x => +x.getAttribute('r') > r + 1);
        data.insertBefore(row, after ?? null);
      }
      let cell = [...row.children].find(x => x.getAttribute('r') === ref);
      if (!cell) {
        cell = make('c', { r: ref });
        const after = [...row.children].find(x => XLSX.utils.decode_cell(x.getAttribute('r')).c > c);
        row.insertBefore(cell, after ?? null);
      }
      const style = cell.getAttribute('s');
      for (const a of [...cell.attributes]) if (a.name !== 'r') cell.removeAttribute(a.name);
      if (style) cell.setAttribute('s', style);
      cell.replaceChildren();
      const t = text.trim();
      if (t.startsWith('=') && t.length > 1) cell.append(Object.assign(make('f'), { textContent: t.slice(1) }));
      else if (t !== '' && /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(t)) cell.append(Object.assign(make('v'), { textContent: String(+t) }));
      else if (t !== '') { cell.setAttribute('t', 'inlineStr'); const is = make('is'), tt = make('t'); tt.textContent = text; tt.setAttributeNS('http://www.w3.org/XML/1998/namespace', 'xml:space', 'preserve'); is.append(tt); cell.append(is); }
    }
    put(zip, path, doc);
  }
  // 改過數值後讓 Excel 開檔時重算公式；舊的計算順序表刪掉，Excel 會自己重建
  if (it.edits.size) {
    let calc = book.getElementsByTagNameNS(S, 'calcPr')[0];
    if (!calc) { calc = book.createElementNS(S, 'calcPr'); book.documentElement.append(calc); }
    calc.setAttribute('fullCalcOnLoad', '1');
    put(zip, 'xl/workbook.xml', book);
    if (zip.file('xl/calcChain.xml')) {
      zip.remove('xl/calcChain.xml');
      const rels = await xml(zip, 'xl/_rels/workbook.xml.rels');
      for (const r of [...rels.getElementsByTagName('Relationship')]) if (/calcChain/.test(r.getAttribute('Target'))) r.remove();
      put(zip, 'xl/_rels/workbook.xml.rels', rels);
      const types = await xml(zip, '[Content_Types].xml');
      for (const o of [...types.getElementsByTagName('Override')]) if (/calcChain/.test(o.getAttribute('PartName'))) o.remove();
      put(zip, '[Content_Types].xml', types);
    }
  }
  it.xsaved = true;
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

/* ---------- 給主程式用 ---------- */

let changed: (it: Item) => void = () => {};

function header(it) {
  const save = el('button', { type: 'button', className: 'small strong', textContent: '儲存並下載', disabled: !it.dirty });
  save.id = 'esave';
  save.onclick = () => saveItem(it);
  const status = el('span', { className: 'meta', id: 'estatus', textContent: it.dirty ? `已修改 ${it.edits.size} 處` : it.legacy ? `舊版 ${it.kind === 'word' ? '.doc 只讀出文字與表格' : '.xls 部分格式可能遺失'}，可直接修改，存檔會存成 ${it.kind === 'word' ? '.docx' : '.xlsx'}` : it.kind === 'word' ? '點文字直接修改；格式、圖片、表格會原樣保留' : '雙擊儲存格或直接打字修改，Enter 確認；公式以 = 開頭' });
  return el('header', { className: 'ed-head' }, el('div', { className: 'info' }, el('div', { className: 'name', textContent: it.file.name }), status), save);
}

function dirty(it) {
  it.dirty = true;
  const b = document.getElementById('esave') as HTMLButtonElement, s = document.getElementById('estatus');
  if (b) b.disabled = false;
  if (s) s.textContent = `已修改 ${it.edits.size} 處，記得按「儲存並下載」`;
  changed(it);
}

async function saveItem(it) {
  const b = document.getElementById('esave') as HTMLButtonElement, s = document.getElementById('estatus');
  b.disabled = true; s.textContent = '儲存中…';
  try {
    (document.activeElement as HTMLElement)?.blur?.(); // 先收下正在輸入的儲存格
    const blob = await (it.kind === 'word' ? saveWord : saveExcel)(it);
    const name = it.file.name.replace(/(\.[^.]+)$/, '_已編輯$1');
    const url = URL.createObjectURL(blob);
    el('a', { href: url, download: name }).click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    it.dirty = false; it.zip = await JSZip.loadAsync(blob);
    s.textContent = `已下載 ${name}`;
    changed(it);
  } catch (e) { console.warn(e); s.textContent = '儲存失敗：' + (e as Error).message; b.disabled = false; }
}

/** 在 pane 裡開啟可編輯的 Word／Excel；回傳 false 代表打不開。 */
export async function openEditor(it: Item, pane: HTMLElement, onChange: (it: Item) => void) {
  changed = onChange;
  it.edits ??= new Map();
  if (!it.ready) Object.assign(it, await (it.kind === 'word' ? openWord : openExcel)(it.file), { ready: true, edits: it.edits });
  $edit = pane;
  await (it.kind === 'word' ? showWord : showExcel)(it);
}
