// PDF → Word（.docx）：依座標還原段落、表格與圖片，輸出可以編輯的文件。
import { OPS, Util } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { Document, Packer, Paragraph, TextRun, ImageRun, Table, TableRow, TableCell, WidthType, Tab, AlignmentType, LineRuleType, HeightRule, TableLayoutType } from 'docx';
import { renderPage, toBlob, fixRadicals } from './convert';

const tw = pt => Math.round(pt * 20);
const CJK = /[⺀-鿿가-힯豈-﫿＀-￯　-〿]/;
const median = a => [...a].sort((x, y) => x - y)[a.length >> 1];

/** 掃過繪圖指令，取得圖片位置與框線。 */
function graphics(list, viewport) {
  const images = [], lines = [], stack = [];
  let m = viewport.transform, path = [];
  const at = (x, y) => Util.applyTransform([x, y], m);
  const line = ([x0, y0], [x1, y1]) => {
    if (Math.abs(y1 - y0) < 1 && Math.abs(x1 - x0) > 4) lines.push({ h: true, p: (y0 + y1) / 2, a: Math.min(x0, x1), b: Math.max(x0, x1) });
    else if (Math.abs(x1 - x0) < 1 && Math.abs(y1 - y0) > 4) lines.push({ h: false, p: (x0 + x1) / 2, a: Math.min(y0, y1), b: Math.max(y0, y1) });
  };
  const paint = stroke => {
    for (const pts of path) {
      const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
      const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
      if (x1 - x0 < 2.5 || y1 - y0 < 2.5) { // 細長條：線，或畫成長方形的線
        if (x1 - x0 > y1 - y0) line([x0, (y0 + y1) / 2], [x1, (y0 + y1) / 2]); else line([(x0 + x1) / 2, y0], [(x0 + x1) / 2, y1]);
      } else if (stroke) for (let i = 1; i < pts.length; i++) line(pts[i - 1], pts[i]);
    }
    path = [];
  };
  list.fnArray.forEach((fn, i) => {
    const a = list.argsArray[i];
    switch (fn) {
      case OPS.save: stack.push(m); break;
      case OPS.restore: case OPS.paintFormXObjectEnd: m = stack.pop() ?? m; break;
      case OPS.transform: m = Util.transform(m, a); break;
      case OPS.paintFormXObjectBegin: stack.push(m); if (a[0]) m = Util.transform(m, a[0]); break;
      case OPS.constructPath: {
        const [ops, c] = a; let j = 0;
        for (const op of ops) {
          if (op === OPS.rectangle) { const [x, y, w, h] = c.slice(j, j += 4); path.push([at(x, y), at(x + w, y), at(x + w, y + h), at(x, y + h), at(x, y)]); }
          else if (op === OPS.moveTo) path.push([at(c[j++], c[j++])]);
          else if (op === OPS.lineTo) (path.at(-1) ?? path[path.push([]) - 1]).push(at(c[j++], c[j++]));
          else if (op === OPS.closePath) { if (path.length) path.at(-1).push(path.at(-1)[0]); }
          else { j += op === OPS.curveTo ? 6 : 4; path.pop(); path.push([at(c[j - 2], c[j - 1])]); }
        }
        break;
      }
      case OPS.stroke: case OPS.closeStroke: case OPS.fillStroke: case OPS.eoFillStroke: case OPS.closeFillStroke: case OPS.closeEOFillStroke: paint(true); break;
      case OPS.fill: case OPS.eoFill: paint(false); break;
      case OPS.endPath: path = []; break;
      case OPS.paintImageXObject: case OPS.paintInlineImageXObject: case OPS.paintImageMaskXObject: {
        const p = [at(0, 0), at(1, 0), at(0, 1), at(1, 1)], xs = p.map(q => q[0]), ys = p.map(q => q[1]);
        const box = { x0: Math.max(0, Math.min(...xs)), y0: Math.max(0, Math.min(...ys)), x1: Math.min(viewport.width, Math.max(...xs)), y1: Math.min(viewport.height, Math.max(...ys)) };
        if (box.x1 - box.x0 > 8 && box.y1 - box.y0 > 8) images.push(box);
      }
    }
  });
  // 有些 PDF 把一張圖切成好幾條，接在一起的併回一張
  for (let i = 0; i < images.length; i++) for (let j = images.length - 1; j > i; j--) {
    const a = images[i], b = images[j];
    const strip = Math.abs(a.x0 - b.x0) < 1 && Math.abs(a.x1 - b.x1) < 1 && a.y0 < b.y1 + 1 && b.y0 < a.y1 + 1;
    const overlap = a.x0 < b.x1 - 1 && b.x0 < a.x1 - 1 && a.y0 < b.y1 - 1 && b.y0 < a.y1 - 1;
    if (strip || overlap) {
      images[i] = { x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) };
      images.splice(j, 1); j = images.length;
    }
  }
  return { images, lines };
}

/** 由互相連接的框線找出表格，含合併儲存格。 */
function findTables(lines) {
  const groups = [], T = 3;
  const touch = (a, b) => a.h === b.h ? Math.abs(a.p - b.p) < T && a.a < b.b + T && b.a < a.b + T
    : a.p > b.a - T && a.p < b.b + T && b.p > a.a - T && b.p < a.b + T;
  const left = lines.slice(0, 4000);
  while (left.length) {
    const g = [left.pop()];
    for (let i = 0; i < g.length; i++) for (let j = left.length - 1; j >= 0; j--) if (touch(g[i], left[j])) g.push(...left.splice(j, 1));
    groups.push(g);
  }
  const uniq = v => v.sort((a, b) => a - b).reduce((o, x) => { if (!o.length || x - o.at(-1) > T) o.push(x); return o; }, []);
  return groups.flatMap(g => {
    const ys = uniq(g.filter(l => l.h).map(l => l.p)), xs = uniq(g.filter(l => !l.h).map(l => l.p));
    const R = ys.length - 1, C = xs.length - 1;
    if (R < 1 || C < 1 || R * C < 2 || R > 200 || C > 40) return [];
    const wall = (h, p, a, b) => { // 這一格的這一邊有沒有線
      const mid = (a + b) / 2;
      return g.some(l => l.h === h && Math.abs(l.p - p) < T + 1 && l.a <= mid && l.b >= mid);
    };
    const taken = new Set(), cells = [];
    for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) {
      if (taken.has(r * 100 + c)) continue;
      let cs = 1, rs = 1;
      while (c + cs < C && !taken.has(r * 100 + c + cs) && !wall(false, xs[c + cs], ys[r], ys[r + 1])) cs++;
      while (r + rs < R && Array.from({ length: cs }, (_, k) => k).every(k => !wall(true, ys[r + rs], xs[c + k], xs[c + k + 1]))) rs++;
      for (let i = 0; i < rs; i++) for (let k = 0; k < cs; k++) taken.add((r + i) * 100 + c + k);
      cells.push({ r, c, rs, cs, x0: xs[c], x1: xs[c + cs], y0: ys[r], y1: ys[r + rs], items: [] });
    }
    return cells.length < 2 ? [] : [{ x0: xs[0], x1: xs[C], y0: ys[0], y1: ys[R], xs, ys, cells }];
  });
}

function fontOf(page, item, styles) {
  let name = '', bold = false, italic = false;
  try { const f = page.commonObjs.get(item.fontName); name = f.name ?? ''; bold = !!(f.bold || f.black); italic = !!f.italic; } catch { /* 字型未載入 */ }
  const n = `${name} ${styles[item.fontName]?.fontFamily ?? ''}`;
  bold ||= /bold|black|heavy|semibold|demi/i.test(name); italic ||= /italic|oblique/i.test(name);
  const asian = /kai|標楷/i.test(n) ? '標楷體' : /ming|song|sung|serif(?!.*sans)|times|mincho/i.test(n) && !/sans/i.test(n) ? '新細明體' : '微軟正黑體';
  const latin = /calibri/i.test(n) ? 'Calibri' : /cour|mono|consol/i.test(n) ? 'Courier New' : asian === '微軟正黑體' ? (/jhenghei/i.test(n) ? '微軟正黑體' : 'Arial') : 'Times New Roman';
  return { bold, italic, asian, latin };
}

/** 同一條基線上的文字接成一行；中間空很大就分成不同段。 */
function toLines(items) {
  const lines = [];
  for (const it of [...items].sort((a, b) => a.y - b.y || a.x0 - b.x0)) {
    const l = lines.findLast(l => Math.abs(l.y - it.y) < Math.max(l.size, it.size) * 0.4);
    if (l) { l.items.push(it); l.size = Math.max(l.size, it.size); } else lines.push({ y: it.y, size: it.size, items: [it] });
  }
  for (const l of lines) {
    l.items.sort((a, b) => a.x0 - b.x0);
    l.runs = []; let prev = null;
    for (const it of l.items) {
      const gap = prev ? it.x0 - prev.x1 : 0;
      const tail = l.runs.at(-1)?.text.at(-1);
      const join = !prev ? '' : gap > it.size * 1.8 ? '\t' : gap > it.size * 0.18 && !/\s/.test(tail ?? '') && !/^\s/.test(it.text) && !(CJK.test(tail ?? '') && CJK.test(it.text[0])) ? ' ' : '';
      l.runs.push({ ...it, text: join + it.text, gap });
      prev = it;
    }
    l.x0 = l.items[0].x0; l.x1 = Math.max(...l.items.map(i => i.x1));
  }
  return lines.sort((a, b) => a.y - b.y);
}

/** 找兩欄排版的中縫；找不到回傳 null。 */
function gutter(items, x0, x1) {
  const w = x1 - x0, count = toLines(items).length;
  // 兩欄的基線不一定對齊，所以左右分開成行再判斷
  const full = (its, width) => { const l = toLines(its); return l.length >= 5 && median(l.map(q => q.x1 - q.x0)) > width * 0.6 && l; };
  let best = null;
  for (let x = x0 + w * 0.35; x < x0 + w * 0.65; x += 3) {
    const cross = items.filter(i => i.x0 < x + 4 && i.x1 > x - 4).length;
    if (cross > count * 0.3 || (best && cross >= best.cross)) continue;
    const L = full(items.filter(i => i.x1 <= x - 4), x - x0), R = full(items.filter(i => i.x0 >= x + 4), x1 - x);
    if (L && R && L[0].y < R.at(-1).y && R[0].y < L.at(-1).y) best = { x, cross };
  }
  return best?.x ?? null;
}

const BULLET = /^\s*([•●○■□◆◇▪‧·※★☆–—-]\s|[•●○■□◆◇▪※★☆]|\(?[0-9]{1,3}[.)、]|[（(][0-9一二三四五六七八九十]{1,3}[)）]|[一二三四五六七八九十]{1,3}、|第[0-9一二三四五六七八九十百]+[章節條])/;

/** 一個區域內的文字 → 段落；回傳 [{ top, bottom, node }]。 */
function paragraphs(items, x0, x1, tight?: boolean) {
  const lines = toLines(items), groups = [];
  const edge = [...lines.map(l => l.x1)].sort((a, b) => a - b)[Math.floor(lines.length * 0.9)];
  const right = lines.length > 3 && edge - x0 > (x1 - x0) * 0.6 ? edge : x1;
  // 下一行的第一個字如果本來放得進上一行，代表作者是刻意換段
  const wrapped = (p, l) => {
    const it = l.items[0], word = CJK.test(it.text[0]) ? it.text[0] : it.text.split(/\s|(?=[⺀-鿿])/)[0];
    const need = CJK.test(word) ? it.size * 1.5 : (it.x1 - it.x0) * word.length / it.text.length + it.size * 0.5;
    return p.x1 + need > right - it.size * 0.5;
  };
  for (const l of lines) {
    const g = groups.at(-1), p = g?.lines.at(-1), gap = p ? l.y - p.y : 0;
    const text = l.runs.map(r => r.text).join('');
    const same = g && Math.abs(l.size - p.size) < 0.12 * l.size && gap < l.size * 2.6 && (!g.pitch || Math.abs(gap - g.pitch) < 0.2 * g.pitch)
      && wrapped(p, l) && !BULLET.test(text) && l.x0 < g.lines.at(-1).x0 + l.size * (g.lines.length === 1 && BULLET.test(g.text) ? 4 : 0.9)
      && !l.runs.some(r => r.text[0] === '\t') && !p.runs.some(r => r.text[0] === '\t') && l.runs[0].bold === p.runs.at(-1).bold;
    if (same) { g.lines.push(l); g.pitch ??= gap; } else groups.push({ lines: [l], text, pitch: null });
  }
  return groups.map(({ lines: ls, pitch }) => {
    const size = Math.max(...ls.map(l => l.size)), H = pitch ?? size * 1.3, first = ls[0], rest = ls.slice(1);
    const left = rest.length ? Math.min(...rest.map(l => l.x0)) : first.x0;
    const width = x1 - x0, lx = first.x0 - x0, rx = x1 - first.x1;
    let alignment: (typeof AlignmentType)[keyof typeof AlignmentType] = AlignmentType.LEFT;
    if (!rest.length && lx > width * 0.06 && Math.abs(lx - rx) < Math.max(4, width * 0.03)) alignment = AlignmentType.CENTER;
    else if (!rest.length && lx > width * 0.45 && rx < 4) alignment = AlignmentType.RIGHT;
    const runs = [];
    ls.forEach((l, i) => {
      l.runs.forEach((r, k) => {
        let text = r.text;
        const prev = runs.at(-1);
        if (i && !k && prev) {
          const tail = prev.text.trimEnd();
          if (/[a-z]-$/.test(tail) && /^[a-z]/.test(text)) prev.text = tail.slice(0, -1);
          else if (!(CJK.test(tail.at(-1) ?? '') || CJK.test(text[0])) && !/\s$/.test(prev.text)) text = ' ' + text;
        }
        if (prev && prev.bold === r.bold && prev.italic === r.italic && prev.asian === r.asian && prev.latin === r.latin && Math.abs(prev.size - r.size) < 0.4) prev.text += text;
        else runs.push({ ...r, text });
      });
    });
    const tabs = first.runs.filter(r => r.text[0] === '\t').map(r => ({ type: 'left', position: tw(r.x0 - x0) }));
    const indent = alignment === AlignmentType.LEFT ? { left: tw(Math.max(0, left - x0)), ...(first.x0 - left > 3 ? { firstLine: tw(first.x0 - left) } : left - first.x0 > 3 ? { hanging: tw(left - first.x0) } : {}) } : undefined;
    return {
      top: first.y - H * 0.8, bottom: ls.at(-1).y + H * 0.2,
      node: before => new Paragraph({
        alignment, indent, tabStops: tabs,
        spacing: { before: tight ? 0 : tw(before), after: 0, line: tw(H), lineRule: LineRuleType.EXACT },
        children: runs.map(r => new TextRun({ children: r.text.split(/(	)/).filter(Boolean).map(t => t === '	' ? new Tab() : t), bold: r.bold, italics: r.italic, size: Math.round(r.size * 2), font: { ascii: r.latin, hAnsi: r.latin, eastAsia: r.asian, cs: r.latin } })),
      }),
    };
  });
}

async function picture(canvas, k, box, maxW, maxH) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round((box.x1 - box.x0) * k)); c.height = Math.max(1, Math.round((box.y1 - box.y0) * k));
  c.getContext('2d').drawImage(canvas, -Math.round(box.x0 * k), -Math.round(box.y0 * k));
  let blob = await toBlob(c, 'image/png'), type: 'png' | 'jpg' = 'png';
  if (blob.size > 400e3) { const j = await toBlob(c, 'image/jpeg', 0.9); if (j.size < blob.size) { blob = j; type = 'jpg'; } }
  const w = box.x1 - box.x0, h = box.y1 - box.y0, s = Math.min(1, maxW / w, maxH / h);
  return new ImageRun({ type, data: await blob.arrayBuffer(), transformation: { width: w * s * 96 / 72, height: h * s * 96 / 72 } });
}

export function wordBuilder() {
  const sections = [];
  let scanned = 0;
  return {
    get scanned() { return scanned; },
    async addPage(doc, number) {
      const page = await doc.getPage(number), viewport = page.getViewport({ scale: 1 }), { width: PW, height: PH } = viewport;
      const ops = await page.getOperatorList(), content = await page.getTextContent();
      const items = content.items.filter(i => i.str?.trim()).map(i => {
        const t = Util.transform(viewport.transform, i.transform), size = Math.hypot(t[2], t[3]);
        const text = fixRadicals(i.str);
        return { text, x0: t[4], x1: t[4] + i.width, y: t[5], size, ...fontOf(page, i, content.styles) };
      }).filter(i => i.size > 1 && i.y > -5 && i.y < PH + 5);
      const g = graphics(ops, viewport), chars = items.reduce((n, i) => n + i.text.length, 0);
      const size = { width: tw(Math.min(PW, 1584)), height: tw(Math.min(PH, 1584)) };
      const big = b => (b.x1 - b.x0) * (b.y1 - b.y0) > PW * PH * 0.7;
      let canvas, k;
      const draw = async () => { if (!canvas) { canvas = (await renderPage(doc, number, 200)).canvas; k = canvas.width / PW; } };

      // 沒有文字的頁面（掃描檔、純圖）：整頁放成圖片
      if (!chars || (chars < 30 && g.images.some(big))) {
        const children = [];
        if (ops.fnArray.length) {
          scanned += g.images.some(big) ? 1 : 0;
          await draw();
          children.push(new Paragraph({ spacing: { before: 0, after: 0 }, children: [await picture(canvas, k, { x0: 0, y0: 0, x1: PW, y1: PH }, Math.min(PW, 1584), Math.min(PH, 1584) * 0.96)] }));
        }
        sections.push({ properties: { page: { size, margin: { top: 0, bottom: 0, left: 0, right: 0, header: 0, footer: 0 } } }, children: children.length ? children : [new Paragraph('')] });
        page.cleanup();
        return;
      }

      const inside = (i, b) => { const x = (i.x0 + i.x1) / 2, y = i.y - i.size * 0.35; return x > b.x0 && x < b.x1 && y > b.y0 && y < b.y1; };
      const images = g.images.filter(b => !big(b));
      const tables = findTables(g.lines).filter(t => {
        // 版面外框或圖表格線不算表格：至少兩格有字
        const own = items.filter(i => inside(i, t));
        return new Set(own.map(i => t.cells.findIndex(c => inside(i, c)))).size >= 2;
      }).sort((a, b) => (b.x1 - b.x0) * (b.y1 - b.y0) - (a.x1 - a.x0) * (a.y1 - a.y0))
        .filter((t, i, list) => !list.slice(0, i).some(o => t.x0 > o.x0 - 2 && t.x1 < o.x1 + 2 && t.y0 > o.y0 - 2 && t.y1 < o.y1 + 2));
      const free = [];
      for (const it of items) {
        const cell = tables.flatMap(t => t.cells).find(c => inside(it, c));
        if (cell) cell.items.push(it); else if (!images.some(b => inside(it, b))) free.push(it);
      }
      const boxes = [...free, ...images, ...tables];
      const L = Math.max(0, Math.min(...boxes.map(b => b.x0))), R = Math.min(PW, Math.max(...boxes.map(b => b.x1)));
      const right = Math.max(R, PW - Math.max(L, 36)); // 內容很窄時，右邊界比照左邊界

      const blocks = [];
      const flow = (its, x0, x1) => blocks.push(...paragraphs(its, x0, x1).map(p => ({ ...p, x0 })));
      const mid = gutter(free, L, R);
      const order = []; // 兩欄時：跨欄的內容把頁面分成上下幾段，每段先左後右
      if (mid) {
        const cross = toLines(free).filter(l => l.items.some(i => i.x0 < mid + 4 && i.x1 > mid - 4));
        const wide = new Set(cross.flatMap(l => l.items));
        flow([...wide], L, right);
        const stops = [...cross.map(l => l.y), ...images.concat(tables).filter(b => b.x0 < mid - 4 && b.x1 > mid + 4).map(b => b.y0)].sort((a, b) => a - b);
        order.push(b => stops.filter(s => s < b.top + (b.bottom - b.top) / 2 + 0.01).length, b => (b.x0 > mid - 4 ? 1 : 0));
        const rest = free.filter(i => !wide.has(i)), zone = y => stops.filter(s => s < y).length;
        for (let z = 0; z <= stops.length; z++) {
          const part = rest.filter(i => zone(i.y) === z), l = part.filter(i => i.x0 < mid), r = part.filter(i => i.x0 >= mid);
          if (l.length) flow(l, L, Math.max(...l.map(i => i.x1)));
          if (r.length) flow(r, Math.min(...r.map(i => i.x0)), R);
        }
      } else flow(free, L, right);

      const top = Math.max(0, Math.min(...blocks.map(b => b.top), ...images.map(b => b.y0), ...tables.map(b => b.y0)));
      const low = Math.max(...blocks.map(b => b.bottom), ...images.map(b => b.y1), ...tables.map(b => b.y1));
      for (const b of images) {
        await draw();
        const run = await picture(canvas, k, b, right - L, PH - top - 40), c = (b.x0 + b.x1) / 2 - (L + right) / 2;
        blocks.push({ top: b.y0, bottom: b.y1, x0: b.x0, node: before => new Paragraph({
          spacing: { before: tw(before), after: 0 }, children: [run],
          ...(Math.abs(c) < 12 ? { alignment: AlignmentType.CENTER } : { indent: { left: tw(Math.max(0, b.x0 - L)) } }) }) });
      }
      for (const t of tables) blocks.push({ top: t.y0, bottom: t.y1, x0: t.x0, table: true, node: () => new Table({
        layout: TableLayoutType.FIXED, width: { size: tw(t.x1 - t.x0), type: WidthType.DXA }, indent: { size: tw(Math.max(0, t.x0 - L)), type: WidthType.DXA },
        columnWidths: t.xs.slice(1).map((x, i) => tw(x - t.xs[i])),
        rows: t.ys.slice(1).map((y, r) => new TableRow({
          height: { value: tw(y - t.ys[r]), rule: HeightRule.ATLEAST }, cantSplit: true,
          children: t.cells.filter(c => c.r === r).map(c => {
            const pad = c.items.length ? Math.min(6, Math.max(1, Math.min(...c.items.map(i => i.x0)) - c.x0)) : 3;
            const ps = paragraphs(c.items, c.x0 + pad, c.x1 - pad, true);
            return new TableCell({ columnSpan: c.cs, rowSpan: c.rs, width: { size: tw(c.x1 - c.x0), type: WidthType.DXA }, margins: { left: tw(pad), right: tw(Math.min(pad, 2)), top: 0, bottom: 0 },
              verticalAlign: ps.length && ps[0].top - c.y0 > 3 && Math.abs((ps[0].top - c.y0) - (c.y1 - ps.at(-1).bottom)) < 5 ? 'center' : 'top',
              children: ps.length ? ps.map(p => p.node(0)) : [new Paragraph('')] });
          }),
        })) }) });

      const keys = [...order, b => b.top, b => b.x0];
      blocks.sort((a, b) => { for (const f of keys) { const d = f(a) - f(b); if (d) return d; } return 0; });
      const children = []; let y = top;
      const spacer = pt => new Paragraph({ spacing: { before: 0, after: 0, line: Math.max(20, tw(pt)), lineRule: LineRuleType.EXACT }, children: [] });
      for (const [i, b] of blocks.entries()) {
        const gap = b.top < y - 50 ? 8 : Math.max(0, Math.min(b.top - y, 400)); // 往上跳代表換到右欄
        if (b.table && (gap > 1 || blocks[i - 1]?.table)) children.push(spacer(gap));
        children.push(b.node(gap));
        y = b.bottom;
      }
      if (blocks.at(-1)?.table) children.push(spacer(1));
      sections.push({ properties: { page: { size, margin: { top: tw(top), left: tw(L), right: tw(Math.max(0, PW - right - 3)), bottom: tw(Math.max(0, Math.min((PH - low) * 0.5, 20))), header: 0, footer: 0 } } }, children });
      if (canvas) canvas.width = canvas.height = 0;
      page.cleanup();
    },
    finish: () => Packer.toBlob(new Document({ sections })),
  };
}
