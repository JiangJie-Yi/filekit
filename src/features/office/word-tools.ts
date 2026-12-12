// Word「首頁」工具列：字型、文字樣式、段落、樣式、清單、復原、列印。
// 每個動作都直接改 docx 的 XML（run 的 w:rPr、段落的 w:pPr），畫面同步更新。
const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const REL = 'http://schemas.openxmlformats.org/package/2006/relationships';
const CT = 'http://schemas.openxmlformats.org/package/2006/content-types';
const isW = (n, name) => n?.nodeType === 1 && n.namespaceURI === W && n.localName === name;
const child = (n, name) => n && [...n.childNodes].find(c => isW(c, name));
const kids = (n, name) => n ? [...n.childNodes].filter(c => isW(c, name)) : [];
const el = (tag, props = {}, ...k) => { const n = Object.assign(document.createElement(tag), props); n.append(...k); return n; };
const wAttr = (n, name) => n?.getAttributeNS(W, name) ?? n?.getAttribute(`w:${name}`) ?? null;
const off = v => v === '0' || v === 'false' || v === 'off' || v === 'none';

// OOXML 規定的子元素順序，Word 讀檔時很在意
const RPR = 'rStyle rFonts b bCs i iCs caps smallCaps strike dstrike outline shadow emboss imprint noProof snapToGrid vanish webHidden color spacing w kern position sz szCs highlight u effect bdr shd fitText vertAlign rtl cs em lang eastAsianLayout specVanish oMath'.split(' ');
const PPR = 'pStyle keepNext keepLines pageBreakBefore framePr widowControl numPr suppressLineNumbers pBdr shd tabs suppressAutoHyphens kinsoku wordWrap overflowPunct topLinePunct autoSpaceDE autoSpaceDN bidi adjustRightInd snapToGrid spacing ind contextualSpacing mirrorIndents suppressOverlap jc textDirection textAlignment textboxTightWrap outlineLvl divId cnfStyle rPr sectPr pPrChange'.split(' ');

/** 設定（或移除）一個屬性元素；merge 時保留原有的其他屬性。 */
function prop(parent, name, order, attrs, merge = false) {
  let n = child(parent, name);
  if (attrs === null) { n?.remove(); return null; }
  if (!n) {
    n = parent.ownerDocument.createElementNS(W, `w:${name}`);
    const i = order.indexOf(name);
    const next = [...parent.childNodes].find(c => c.nodeType === 1 && order.indexOf(c.localName) > i);
    parent.insertBefore(n, next ?? null);
  }
  if (!merge) for (const a of [...n.attributes]) n.removeAttributeNode(a);
  for (const [k, v] of Object.entries(attrs)) v === null ? n.removeAttributeNS(W, k) : n.setAttributeNS(W, `w:${k}`, v);
  return n;
}
const holder = (n, name) => { // 確保 w:rPr／w:pPr 存在並且是第一個子元素
  let h = child(n, name);
  if (!h) { h = n.ownerDocument.createElementNS(W, `w:${name}`); n.prepend(h); }
  return h;
};

export const FONTS = ['新細明體', '標楷體', '微軟正黑體', 'Times New Roman', 'Arial', 'Calibri', 'Cambria', 'Courier New'];
const SIZES = [8, 9, 10, 10.5, 11, 12, 14, 16, 18, 20, 22, 24, 26, 28, 36, 48, 72];
const HIGHLIGHT = { yellow: '#ffff00', green: '#00ff00', cyan: '#00ffff', magenta: '#ff00ff', blue: '#0000ff', red: '#ff0000', darkBlue: '#000080', darkCyan: '#008080', darkGreen: '#008000', darkMagenta: '#800080', darkRed: '#800000', darkYellow: '#808000', darkGray: '#808080', lightGray: '#c0c0c0', black: '#000000' };
const SPACING = { 1: 240, 1.15: 276, 1.5: 360, 2: 480 };
const STYLES = {
  normal: { name: 'Normal', label: '一般' },
  nospace: { name: 'No Spacing', label: '無間距', id: 'NoSpacing', def: '<w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr>' },
  h1: { name: 'heading 1', label: '標題 1', id: 'Heading1', def: '<w:pPr><w:keepNext/><w:keepLines/><w:spacing w:before="240" w:after="120"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:bCs/><w:kern w:val="32"/><w:sz w:val="32"/><w:szCs w:val="32"/></w:rPr>' },
  h2: { name: 'heading 2', label: '標題 2', id: 'Heading2', def: '<w:pPr><w:keepNext/><w:keepLines/><w:spacing w:before="200" w:after="80"/><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/><w:bCs/><w:sz w:val="28"/><w:szCs w:val="28"/></w:rPr>' },
};

/* ---------- 文件的附屬部件：styles.xml、numbering.xml ---------- */

/** 取得（必要時建立）部件，並登記在 rels 與 [Content_Types].xml。 */
function part(it, path, root, relType, contentType) {
  if (it.parts.has(path)) return it.parts.get(path);
  const doc = new DOMParser().parseFromString(`<w:${root} xmlns:w="${W}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"/>`, 'application/xml');
  it.parts.set(path, doc); it.dirtyParts.add(path);
  const rels = it.parts.get('word/_rels/document.xml.rels'), types = it.parts.get('[Content_Types].xml');
  if (rels) {
    const ids = new Set([...rels.documentElement.children].map(r => r.getAttribute('Id')));
    let n = 1; while (ids.has(`rIdFk${n}`)) n++;
    const r = rels.createElementNS(REL, 'Relationship');
    r.setAttribute('Id', `rIdFk${n}`); r.setAttribute('Type', `http://schemas.openxmlformats.org/officeDocument/2006/relationships/${relType}`); r.setAttribute('Target', path.replace('word/', ''));
    rels.documentElement.append(r); it.dirtyParts.add('word/_rels/document.xml.rels');
  }
  if (types) {
    const o = types.createElementNS(CT, 'Override');
    o.setAttribute('PartName', `/${path}`); o.setAttribute('ContentType', `application/vnd.openxmlformats-officedocument.wordprocessingml.${contentType}+xml`);
    types.documentElement.append(o); it.dirtyParts.add('[Content_Types].xml');
  }
  return doc;
}
const fragment = (doc, xmlText) => {
  const tmp = new DOMParser().parseFromString(`<x xmlns:w="${W}">${xmlText}</x>`, 'application/xml').documentElement;
  return [...tmp.childNodes].map(n => doc.importNode(n, true));
};

/** 依名稱找樣式（中文版 Word 的樣式 ID 常是數字），沒有就補上定義。 */
function styleId(it, key) {
  const def = STYLES[key];
  const doc = part(it, 'word/styles.xml', 'styles', 'styles', 'styles');
  const all = kids(doc.documentElement, 'style').filter(s => wAttr(s, 'type') === 'paragraph');
  const found = all.find(s => wAttr(child(s, 'name'), 'val')?.toLowerCase() === def.name.toLowerCase());
  if (found) return wAttr(found, 'styleId');
  if (key === 'normal') return null;
  const normal = all.find(s => wAttr(s, 'default') === '1' || wAttr(child(s, 'name'), 'val') === 'Normal');
  let id = def.id;
  while (all.some(s => wAttr(s, 'styleId') === id)) id += 'Fk';
  const s = doc.createElementNS(W, 'w:style');
  s.setAttributeNS(W, 'w:type', 'paragraph'); s.setAttributeNS(W, 'w:styleId', id);
  const base = normal ? `<w:basedOn w:val="${wAttr(normal, 'styleId')}"/><w:next w:val="${wAttr(normal, 'styleId')}"/>` : '';
  s.append(...fragment(doc, `<w:name w:val="${def.name}"/>${base}<w:qFormat/>${def.def}`));
  doc.documentElement.append(s);
  it.dirtyParts.add('word/styles.xml');
  return id;
}
const styleName = (it, id) => {
  const doc = it.parts.get('word/styles.xml');
  const s = doc && kids(doc.documentElement, 'style').find(x => wAttr(x, 'styleId') === id);
  return wAttr(child(s, 'name'), 'val') ?? id;
};

/** 項目符號／編號清單的定義（每份文件各建一次，之後沿用）。 */
function listNum(it, kind) {
  const doc = part(it, 'word/numbering.xml', 'numbering', 'numbering', 'numbering');
  const root = doc.documentElement;
  if (it.lists[kind] && kids(root, 'num').some(n => wAttr(n, 'numId') === it.lists[kind])) return it.lists[kind];
  const absId = Math.max(-1, ...kids(root, 'abstractNum').map(a => +wAttr(a, 'abstractNumId'))) + 1;
  const numId = String(Math.max(0, ...kids(root, 'num').map(n => +wAttr(n, 'numId'))) + 1);
  const fmts = ['decimal', 'lowerLetter', 'lowerRoman'], bullets = ['•', '◦', '▪'];
  const lvls = Array.from({ length: 9 }, (_, i) => `<w:lvl w:ilvl="${i}"><w:start w:val="1"/>`
    + (kind === 'bullet' ? `<w:numFmt w:val="bullet"/><w:lvlText w:val="${bullets[i % 3]}"/>` : `<w:numFmt w:val="${fmts[i % 3]}"/><w:lvlText w:val="%${i + 1}."/>`)
    + `<w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${480 * (i + 1)}" w:hanging="480"/></w:pPr></w:lvl>`).join('');
  const [abs] = fragment(doc, `<w:abstractNum w:abstractNumId="${absId}"><w:multiLevelType w:val="hybridMultilevel"/>${lvls}</w:abstractNum>`);
  root.insertBefore(abs, kids(root, 'num')[0] ?? null); // abstractNum 要排在所有 num 之前
  root.append(...fragment(doc, `<w:num w:numId="${numId}"><w:abstractNumId w:val="${absId}"/></w:num>`));
  it.dirtyParts.add('word/numbering.xml');
  return (it.lists[kind] = numId);
}
/** 某個 numId、層級的格式：bullet、decimal…；查不到回傳 null。 */
function numFmt(it, numId, ilvl = 0) {
  const doc = it.parts.get('word/numbering.xml');
  if (!doc || !numId) return null;
  const num = kids(doc.documentElement, 'num').find(n => wAttr(n, 'numId') === numId);
  const abs = num && kids(doc.documentElement, 'abstractNum').find(a => wAttr(a, 'abstractNumId') === wAttr(child(num, 'abstractNumId'), 'val'));
  const lvl = abs && kids(abs, 'lvl').find(l => +wAttr(l, 'ilvl') === +ilvl);
  return wAttr(child(lvl, 'numFmt'), 'val');
}

/* ---------- 工具列 ---------- */

/**
 * ctx 由 edit.js 的 wordEditing 提供：
 * it, host, runs(), tOf(span), partOf(span), textOf(span), paraOf(span), where(node, off), shared(span),
 * touched(key), checkpoint(kind), refresh(), undo(), redo(), save()
 */
export function wordToolbar(ctx) {
  const { it, host } = ctx, sel = getSelection();
  let saved = null; // 最後一次在文件裡的選取範圍；點下拉選單時選取會跑掉
  const remember = () => { if (sel.rangeCount && host.contains(sel.anchorNode)) saved = sel.getRangeAt(0).cloneRange(); };
  const range = () => sel.rangeCount && host.contains(sel.anchorNode) ? sel.getRangeAt(0) : saved && host.contains(saved.startContainer) ? saved : null;
  const back = () => { const r = range()?.cloneRange(); host.focus({ preventScroll: true }); if (r) { sel.removeAllRanges(); sel.addRange(r); remember(); } };

  const runElOf = span => {
    let n = span.parentElement;
    if (/^(SUP|SUB)$/.test(n?.tagName)) n = n.parentElement;
    return n && n.tagName === 'SPAN' && !n.classList.contains('ed-run') && host.contains(n) && n !== host ? n : span;
  };
  const caretAt = (span, o) => { const node = span.firstChild; return [node, ctx.textOf(span) ? o : node.data.length]; };

  /** 把一個文字區塊在 off 處拆成兩個 run（XML 與畫面），回傳右半邊。 */
  const cut = (span, o) => {
    const s = ctx.textOf(span);
    if (o <= 0) return span;
    if (o >= s.length) return null;
    const t = ctx.tOf(span), r = t.parentNode, d = ctx.partOf(span);
    if (!isW(r, 'r') || ctx.shared(span)) return null;
    const t2 = d.doc.createElementNS(W, 'w:t');
    ctx.setT(t2, s.slice(o)); d.ts.push(t2);
    const r2 = r.cloneNode(false), rPr = child(r, 'rPr');
    if (rPr) r2.append(rPr.cloneNode(true));
    r2.append(t2);
    while (t.nextSibling) r2.append(t.nextSibling);
    r.after(r2);
    ctx.setT(t, s.slice(0, o));
    const span2 = span.cloneNode(false);
    span2.dataset.key = `${span.dataset.key.split('.')[0]}.${d.ts.length - 1}`;
    span2.textContent = s.slice(o); span.textContent = s.slice(0, o);
    const runEl = runElOf(span);
    if (runEl === span) { span.after(span2); return span2; }
    let cur = span, tail = span2;
    while (cur !== runEl) {
      const par = cur.parentNode, c = par.cloneNode(false);
      c.append(tail);
      while (cur.nextSibling) c.append(cur.nextSibling);
      tail = c; cur = par;
    }
    runEl.after(tail);
    return span2;
  };

  /** 選取範圍拆成獨立的 run 後回傳；沒選取時取游標所在的詞。 */
  const pick = () => {
    const r = range();
    if (!r) return [];
    let a = ctx.where(r.startContainer, r.startOffset), b = ctx.where(r.endContainer, r.endOffset);
    if (!a || !b) return [];
    if (r.collapsed) {
      const s = ctx.textOf(a.span);
      const seg = [...new Intl.Segmenter('zh-Hant', { granularity: 'word' }).segment(s)].find(g => g.isWordLike && g.index <= a.off && a.off <= g.index + g.segment.length);
      if (!seg) return ctx.shared(a.span) ? [] : [a.span]; // 空白處：改這個 run，之後打的字跟著用
      b = { span: a.span, off: seg.index + seg.segment.length }; a = { span: a.span, off: seg.index };
    }
    cut(b.span, b.off);
    let first = cut(a.span, a.off);
    const all = ctx.runs();
    if (!first) first = all[all.indexOf(a.span) + 1];
    let last = b.span === a.span ? first : b.span; // 同一個 run 切兩刀：選到的是中間那段
    if (b.span !== a.span && b.off === 0 && last !== first) last = all[all.indexOf(last) - 1];
    const i = all.indexOf(first), j = all.indexOf(last);
    if (i < 0 || j < i) return [];
    const list = all.slice(i, j + 1).filter(s => !ctx.shared(s));
    if (list.length) {
      const [n1, o1] = caretAt(list[0], 0), [n2, o2] = caretAt(list.at(-1), ctx.textOf(list.at(-1)).length);
      sel.setBaseAndExtent(n1, ctx.textOf(list[0]) ? o1 : 0, n2, o2);
      remember();
    }
    return list;
  };

  /** 依 w:rPr 重畫一個 run 的樣式（以 docx-preview 原本的樣式為底）。 */
  const paint = span => {
    const runEl = runElOf(span), r = ctx.tOf(span).parentNode, rPr = child(r, 'rPr');
    runEl.dataset.orig ??= runEl.getAttribute('style') ?? '';
    for (const w of [...runEl.querySelectorAll('sup, sub')]) w.replaceWith(...w.childNodes); // 上下標改用 CSS
    const base = el('span'); base.setAttribute('style', runEl.dataset.orig);
    const st = base.style, has = n => child(rPr, n), val = n => wAttr(has(n), 'val');
    const flag = n => has(n) ? !off(val(n)) : null;
    if (flag('b') !== null) st.fontWeight = flag('b') ? 'bold' : 'normal';
    if (flag('i') !== null) st.fontStyle = flag('i') ? 'italic' : 'normal';
    const deco = st.textDecorationLine || st.textDecoration || '';
    const u = has('u') ? !off(val('u')) : deco.includes('underline'), s = flag('strike') ?? deco.includes('line-through');
    if (has('u') || has('strike')) st.textDecoration = [u && 'underline', s && 'line-through'].filter(Boolean).join(' ') || 'none';
    if (has('color')) st.color = val('color') === 'auto' ? '' : `#${val('color')}`;
    if (has('highlight')) st.backgroundColor = HIGHLIGHT[val('highlight')] ?? 'transparent';
    const pt = has('sz') ? +val('sz') / 2 : null;
    if (pt) st.fontSize = `${pt}pt`;
    const f = has('rFonts');
    if (f) st.fontFamily = `"${wAttr(f, 'eastAsia') ?? wAttr(f, 'ascii')}", "${wAttr(f, 'ascii') ?? wAttr(f, 'eastAsia')}"`;
    const v = val('vertAlign');
    if (v === 'superscript' || v === 'subscript') { st.verticalAlign = v === 'superscript' ? 'super' : 'sub'; st.fontSize = pt ? `${pt * 0.65}pt` : '0.65em'; }
    else if (has('vertAlign')) st.verticalAlign = 'baseline';
    runEl.setAttribute('style', st.cssText);
  };

  /** 對選取的每個 run 改 w:rPr。 */
  const runs = (fn, kind = 'format') => {
    const r = range();
    if (!r) return;
    ctx.checkpoint(kind);
    for (const span of pick()) {
      const run = ctx.tOf(span).parentNode;
      if (!isW(run, 'r')) continue;
      fn(holder(run, 'rPr'), span);
      if (!child(run, 'rPr').childNodes.length) child(run, 'rPr').remove();
      paint(span);
      ctx.touched(`f:${span.dataset.key}`);
    }
    back(); update();
  };

  /** 選取範圍涵蓋的段落：[{ p: 畫面上的段落, x: XML 的 w:p }] */
  const paras = () => {
    const r = range();
    if (!r) return [];
    const a = ctx.where(r.startContainer, r.startOffset), b = ctx.where(r.endContainer, r.endOffset);
    if (!a || !b) return [];
    const all = ctx.runs(), list = all.slice(all.indexOf(a.span), all.indexOf(b.span) + 1), seen = new Set(), out = [];
    for (const s of list) {
      const p = ctx.paraOf(s);
      if (!p || seen.has(p) || ctx.shared(s)) continue;
      seen.add(p);
      let x = ctx.tOf(s); while (x && !isW(x, 'p')) x = x.parentNode;
      if (x) out.push({ p, x });
    }
    return out;
  };
  const block = (fn, look, kind = 'format') => {
    const list = paras();
    if (!list.length) return;
    ctx.checkpoint(kind);
    for (const { p, x } of list) {
      const pPr = holder(x, 'pPr');
      fn(pPr, x);
      if (!pPr.childNodes.length) pPr.remove();
      look?.(p, child(x, 'pPr'));
      ctx.touched(`p:${ctx.runs().indexOf(p.querySelector('.ed-run'))}`);
    }
    if (!look) return ctx.refresh();
    back(); update();
  };

  /* ----- 目前狀態 ----- */
  const caretSpan = () => { const r = range(); return r ? ctx.where(r.startContainer, r.startOffset)?.span : null; };
  const look = span => getComputedStyle(runElOf(span));
  const xmlPara = span => { let x = ctx.tOf(span); while (x && !isW(x, 'p')) x = x.parentNode; return x; };
  const pPrOf = span => child(xmlPara(span), 'pPr');
  const listOf = span => { const n = child(pPrOf(span), 'numPr'); return n ? { id: wAttr(child(n, 'numId'), 'val'), lvl: wAttr(child(n, 'ilvl'), 'val') ?? '0' } : null; };
  const kindOf = span => { const l = listOf(span); const f = l && numFmt(it, l.id, l.lvl); return f ? (f === 'bullet' ? 'bullet' : 'number') : null; };
  const isBold = s => +look(s).fontWeight >= 600 || look(s).fontWeight === 'bold';
  const isItalic = s => look(s).fontStyle === 'italic';
  const decoOf = s => { let d = ''; for (let n = runElOf(s); n && n !== host; n = n.parentElement) d += ' ' + getComputedStyle(n).textDecorationLine; return d; };
  const vert = s => { const n = runElOf(s); return n.querySelector('sup') || n.style.verticalAlign === 'super' ? 'superscript' : n.querySelector('sub') || n.style.verticalAlign === 'sub' ? 'subscript' : null; };
  const ptOf = s => { // 先看 XML 的 w:sz；沒有才用畫面字級（上下標畫面上縮小過）
    const sz = wAttr(child(child(ctx.tOf(s).parentNode, 'rPr'), 'sz'), 'val');
    if (sz) return +sz / 2;
    return Math.round(parseFloat(look(s).fontSize) * 0.75 / (vert(s) ? 0.65 : 1) * 2) / 2;
  };
  const familyOf = s => look(s).fontFamily.split(',')[0].replace(/["']/g, '').trim();

  /* ----- 動作 ----- */
  const toggle = (name, test) => {
    const list = pickPreview();
    const on = !list.length || !list.every(test);
    runs(rPr => {
      if (name === 'u') prop(rPr, 'u', RPR, { val: on ? 'single' : 'none' });
      else prop(rPr, name, RPR, on ? {} : { val: '0' });
      if (name === 'b' || name === 'i') prop(rPr, `${name}Cs`, RPR, on ? {} : { val: '0' });
    });
  };
  // 只看狀態、不拆 run：游標處或選取範圍內的文字區塊
  const pickPreview = () => {
    const r = range();
    if (!r) return [];
    const a = ctx.where(r.startContainer, r.startOffset), b = ctx.where(r.endContainer, r.endOffset);
    const all = ctx.runs();
    return a && b ? all.slice(all.indexOf(a.span), all.indexOf(b.span) + 1).filter(s => ctx.textOf(s) || s === a.span) : [];
  };
  const act = {
    bold: () => toggle('b', isBold),
    italic: () => toggle('i', isItalic),
    underline: () => toggle('u', s => decoOf(s).includes('underline')),
    strike: () => toggle('strike', s => decoOf(s).includes('line-through')),
    sup: () => { const on = !pickPreview().every(s => vert(s) === 'superscript'); runs(rPr => prop(rPr, 'vertAlign', RPR, on ? { val: 'superscript' } : null)); },
    sub: () => { const on = !pickPreview().every(s => vert(s) === 'subscript'); runs(rPr => prop(rPr, 'vertAlign', RPR, on ? { val: 'subscript' } : null)); },
    font: name => runs(rPr => {
      prop(rPr, 'rFonts', RPR, { ascii: name, hAnsi: name, eastAsia: name, cs: name });
    }),
    size: pt => runs(rPr => { const v = String(Math.round(pt * 2)); prop(rPr, 'sz', RPR, { val: v }); prop(rPr, 'szCs', RPR, { val: v }); }),
    grow: d => {
      const s = caretSpan(); if (!s) return;
      const now = ptOf(s), next = d > 0 ? SIZES.find(x => x > now) ?? now + 10 : [...SIZES].reverse().find(x => x < now) ?? Math.max(1, now - 1);
      act.size(next);
    },
    highlight: v => runs(rPr => prop(rPr, 'highlight', RPR, v === 'none' ? null : { val: v })),
    color: hex => runs(rPr => prop(rPr, 'color', RPR, { val: hex ? hex.replace('#', '').toUpperCase() : 'auto' })),
    clear: () => runs((rPr, span) => {
      for (const c of [...rPr.childNodes]) if (!isW(c, 'rPrChange')) c.remove();
      const runEl = runElOf(span); runEl.dataset.orig = '';
    }),
    align: v => block(pPr => prop(pPr, 'jc', PPR, v === 'left' ? null : { val: v }), (p, pPr) => { p.style.textAlign = { center: 'center', right: 'right', both: 'justify' }[wAttr(child(pPr, 'jc'), 'val')] ?? 'left'; }),
    spacing: m => block(pPr => prop(pPr, 'spacing', PPR, { line: String(SPACING[m]), lineRule: 'auto' }, true), p => { p.style.lineHeight = (SPACING[m] / 240).toFixed(2); }),
    shade: hex => block(pPr => prop(pPr, 'shd', PPR, hex ? { val: 'clear', color: 'auto', fill: hex } : null), p => { p.style.backgroundColor = hex ? `#${hex}` : ''; }),
    border: () => {
      const s = caretSpan(); if (!s) return;
      const on = !child(pPrOf(s), 'pBdr');
      block(pPr => {
        const b = prop(pPr, 'pBdr', PPR, on ? {} : null);
        if (b) for (const side of ['top', 'left', 'bottom', 'right']) { const e = pPr.ownerDocument.createElementNS(W, `w:${side}`); for (const [k, v] of Object.entries({ val: 'single', sz: '4', space: '1', color: 'auto' })) e.setAttributeNS(W, `w:${k}`, v); b.append(e); }
      }, p => { p.style.border = on ? '0.75pt solid currentColor' : ''; p.style.padding = on ? '1pt 4pt' : ''; });
    },
    style: key => block(pPr => { const id = styleId(it, key); prop(pPr, 'pStyle', PPR, id && key !== 'normal' ? { val: id } : null); }, null, 'style'),
    list: kind => {
      const s = caretSpan(); if (!s) return;
      const on = !paras().every(({ p }) => kindOf(p.querySelector('.ed-run')) === kind);
      block(pPr => {
        if (!on) return prop(pPr, 'numPr', PPR, null);
        const id = listNum(it, kind === 'bullet' ? 'bullet' : 'number');
        const lvl = wAttr(child(child(pPr, 'numPr'), 'ilvl'), 'val') ?? '0';
        const n = prop(pPr, 'numPr', PPR, {});
        n.replaceChildren(...fragment(pPr.ownerDocument, `<w:ilvl w:val="${lvl}"/><w:numId w:val="${id}"/>`));
        prop(pPr, 'ind', PPR, null); // 用清單本身的縮排
      }, null, 'list');
    },
    indent: d => block(pPr => {
      const n = child(pPr, 'numPr');
      if (n) { const l = child(n, 'ilvl') ?? n.insertBefore(pPr.ownerDocument.createElementNS(W, 'w:ilvl'), n.firstChild); l.setAttributeNS(W, 'w:val', String(Math.min(8, Math.max(0, +(wAttr(l, 'val') ?? 0) + d)))); return; }
      const ind = child(pPr, 'ind'), left = Math.max(0, +(wAttr(ind, 'left') ?? wAttr(ind, 'start') ?? 0) + d * 480);
      prop(pPr, 'ind', PPR, { left: left ? String(left) : null, start: null }, true);
      if (!child(pPr, 'ind').attributes.length) prop(pPr, 'ind', PPR, null);
    }, null, 'indent'),
  };

  /* ----- 畫面 ----- */
  const btn = (text, label, fn, key?: string) => {
    const b = el('button', { type: 'button', className: 'tb-btn', innerHTML: text, title: key ? `${label}（${key}）` : label });
    b.setAttribute('aria-label', label);
    b.onmousedown = e => e.preventDefault(); // 不要搶走文件裡的選取
    b.onclick = () => { if (!it.rendering) fn(); };
    return b;
  };
  const select = (label, options, fn, cls = '') => {
    const s = el('select', { className: `tb-select ${cls}`, title: label });
    s.setAttribute('aria-label', label);
    s.append(...options.map(([v, t]) => el('option', { value: v, textContent: t })));
    s.onchange = () => { if (s.value !== '') fn(s.value); };
    return s;
  };
  const group = (name, ...k) => { const g = el('div', { className: 'tb-group', role: 'group' }, ...k); g.setAttribute('aria-label', name); return g; };

  const used = new Set();
  for (const d of [...it.docs.map(x => x.doc), it.parts.get('word/styles.xml')].filter(Boolean)) {
    for (const f of d.getElementsByTagNameNS(W, 'rFonts')) for (const a of ['ascii', 'eastAsia', 'hAnsi']) { const v = wAttr(f, a); if (v) used.add(v); }
  }
  const fonts = [...new Set([...FONTS, ...used])];
  const fontSel = select('字型', fonts.map(f => [f, f]), v => act.font(v), 'tb-font');
  for (const o of fontSel.options) o.style.fontFamily = `"${o.value}"`;
  const sizeSel = select('字型大小', SIZES.map(s => [s, s]), v => act.size(+v), 'tb-size');
  const styleSel = select('樣式', Object.entries(STYLES).map(([k, s]) => [k, s.label]), v => act.style(v), 'tb-style');
  const hlSel = select('文字醒目提示色彩', [['', '醒目提示'], ['yellow', '黃色'], ['green', '亮綠'], ['cyan', '青綠'], ['magenta', '桃紅'], ['lightGray', '淺灰'], ['none', '無色彩']], v => { act.highlight(v); hlSel.value = ''; });
  const color = el('input', { type: 'color', className: 'tb-color', value: '#c00000', title: '字型色彩' });
  color.setAttribute('aria-label', '字型色彩');
  color.onchange = () => act.color(color.value);
  const colorBtn = btn('<span class="tb-a" style="border-bottom:3px solid var(--tb-color,#c00000)">A</span>', '套用字型色彩', () => act.color(color.value));
  color.oninput = () => colorBtn.style.setProperty('--tb-color', color.value);
  const autoColor = btn('A<small>自動</small>', '字型色彩：自動', () => act.color(null));
  const spaceSel = select('行距', [['', '行距'], ['1', '單行'], ['1.15', '1.15'], ['1.5', '1.5 倍'], ['2', '2 倍']], v => { act.spacing(v); spaceSel.value = ''; });
  const shadeSel = select('段落網底', [['', '網底'], ['FFFF00', '黃色'], ['D9D9D9', '淺灰'], ['DEEAF6', '淺藍'], ['E2EFD9', '淺綠'], ['none', '無網底']], v => { act.shade(v === 'none' ? null : v); shadeSel.value = ''; });

  const b = {
    undo: btn('↶', '復原', ctx.undo, 'Ctrl+Z'), redo: btn('↷', '重做', ctx.redo, 'Ctrl+Y'),
    print: btn('🖶', '列印', ctx.print, 'Ctrl+P'), save: btn('💾', '儲存', ctx.save, 'Ctrl+S'),
    grow: btn('A<sup>+</sup>', '放大字型', () => act.grow(1), 'Ctrl+Shift+>'), shrink: btn('A<sup>−</sup>', '縮小字型', () => act.grow(-1), 'Ctrl+Shift+<'),
    bold: btn('<b>B</b>', '粗體', act.bold, 'Ctrl+B'), italic: btn('<i>I</i>', '斜體', act.italic, 'Ctrl+I'),
    underline: btn('<u>U</u>', '底線', act.underline, 'Ctrl+U'), strike: btn('<s>abc</s>', '刪除線', act.strike),
    sub: btn('x<sub>2</sub>', '下標', act.sub, 'Ctrl+='), sup: btn('x<sup>2</sup>', '上標', act.sup, 'Ctrl+Shift++'),
    clear: btn('A<small>✕</small>', '清除所有格式', act.clear),
    bullet: btn('•≡', '項目符號', () => act.list('bullet')), number: btn('1≡', '編號', () => act.list('number')),
    outdent: btn('⇤', '減少縮排', () => act.indent(-1)), indent: btn('⇥', '增加縮排', () => act.indent(1)),
    left: btn('⫷', '靠左對齊', () => act.align('left'), 'Ctrl+L'), center: btn('≡', '置中', () => act.align('center'), 'Ctrl+E'),
    right: btn('⫸', '靠右對齊', () => act.align('right'), 'Ctrl+R'), both: btn('☰', '左右對齊', () => act.align('both'), 'Ctrl+J'),
    border: btn('▢', '外框／無框線', act.border),
  };
  const bar = el('div', { className: 'tb' },
    group('快速存取', b.save, b.undo, b.redo, b.print),
    group('樣式', styleSel),
    group('字型', fontSel, sizeSel, b.grow, b.shrink),
    group('文字樣式', b.bold, b.italic, b.underline, b.strike, b.sub, b.sup),
    group('色彩', hlSel, colorBtn, color, autoColor, b.clear),
    group('清單', b.bullet, b.number, b.outdent, b.indent),
    group('對齊', b.left, b.center, b.right, b.both),
    group('段落', spaceSel, shadeSel, b.border));
  bar.setAttribute('role', 'toolbar'); bar.setAttribute('aria-label', '常用');

  /** 依游標處更新按鈕狀態。 */
  function update() {
    const s = caretSpan();
    const press = (k, on) => b[k].setAttribute('aria-pressed', on ? 'true' : 'false');
    b.undo.disabled = !it.history.undo.length; b.redo.disabled = !it.history.redo.length;
    if (!s) return;
    press('bold', isBold(s)); press('italic', isItalic(s));
    const d = decoOf(s); press('underline', d.includes('underline')); press('strike', d.includes('line-through'));
    press('sup', vert(s) === 'superscript'); press('sub', vert(s) === 'subscript');
    const fam = familyOf(s);
    if (![...fontSel.options].some(o => o.value === fam)) fontSel.append(el('option', { value: fam, textContent: fam }));
    fontSel.value = fam;
    const pt = String(ptOf(s));
    if (![...sizeSel.options].some(o => o.value === pt)) sizeSel.append(el('option', { value: pt, textContent: pt }));
    sizeSel.value = pt;
    const p = ctx.paraOf(s), al = p ? getComputedStyle(p).textAlign : 'left';
    const a = { center: 'center', right: 'right', end: 'right', justify: 'both' }[al] ?? 'left';
    for (const k of ['left', 'center', 'right', 'both']) press(k, a === k);
    const id = wAttr(child(pPrOf(s), 'pStyle'), 'val'), name = id ? styleName(it, id).toLowerCase() : 'normal';
    const key = Object.entries(STYLES).find(([, v]) => v.name.toLowerCase() === name)?.[0];
    if (!key && id && ![...styleSel.options].some(o => o.value === `x:${id}`)) styleSel.append(el('option', { value: `x:${id}`, textContent: styleName(it, id), disabled: true }));
    styleSel.value = key ?? `x:${id}`;
    const k = kindOf(s); press('bullet', k === 'bullet'); press('number', k === 'number');
    press('border', !!child(pPrOf(s), 'pBdr'));
  }
  const onSel = () => {
    if (!host.isConnected) return document.removeEventListener('selectionchange', onSel);
    if (sel.rangeCount && host.contains(sel.anchorNode)) { remember(); update(); }
  };
  document.addEventListener('selectionchange', onSel);

  /** 鍵盤快捷鍵（Word 的習慣）。 */
  const keys = e => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || it.rendering && !/^[sS]$/.test(e.key)) return;
    const k = e.key.toLowerCase(), shift = e.shiftKey;
    const map = {
      b: act.bold, i: act.italic, u: act.underline, z: shift ? ctx.redo : ctx.undo, y: ctx.redo, s: ctx.save, p: ctx.print,
      e: () => act.align('center'), l: () => act.align('left'), r: () => act.align('right'), j: () => act.align('both'),
      '>': () => act.grow(1), '.': shift ? () => act.grow(1) : null, '<': () => act.grow(-1), ',': shift ? () => act.grow(-1) : null,
      '=': shift ? act.sup : act.sub, '+': act.sup,
    };
    const fn = map[k];
    if (!fn) return;
    e.preventDefault(); e.stopPropagation();
    if (host.contains(document.activeElement) || document.activeElement === host) remember();
    fn();
  };

  return { bar, update, keys, remember };
}
