// Markdown → HTML、Word、PDF。PDF 先做成 Word，再交給 Word → PDF 的排版（中文字型沿用 fonts.js 的開源字型）。
import { marked } from 'marked';
import type { Tokens } from 'marked';
import { Document, Packer, Paragraph, TextRun, ImageRun, ExternalHyperlink, Table, TableRow, TableCell, WidthType, HeadingLevel, AlignmentType, BorderStyle, ShadingType, LevelFormat, TableLayoutType } from 'docx';

const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const unesc = s => s.replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (_, e) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", nbsp: ' ' })[e]);

/* ---------- 圖片：data: 網址、或跟 .md 一起放進來的圖片檔 ---------- */

const MIME = { png: 'image/png', jpg: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp', webp: 'image/webp', svg: 'image/svg+xml' };
const sniff = (b: Uint8Array) => b[0] === 0x89 && b[1] === 0x50 ? 'png' : b[0] === 0xff && b[1] === 0xd8 ? 'jpg' : b[0] === 0x47 && b[1] === 0x49 ? 'gif'
  : b[0] === 0x42 && b[1] === 0x4d ? 'bmp' : b[0] === 0x52 && b[8] === 0x57 ? 'webp' : /<svg/i.test(new TextDecoder().decode(b.subarray(0, 512))) ? 'svg' : null;

/**
 * 找圖片的位元組。files：一起放進來的其他檔案（用檔名對應）。
 * 網路上的圖片不下載（離線工具，也避免偷偷連線）：HTML 照樣引用網址，Word／PDF 改成文字連結。
 */
/** 找到的圖片：位元組與格式（認不出來時 type 是 null） */
interface Img { data: Uint8Array<ArrayBuffer>; type: string | null }
export type ImageFn = (src: string) => Promise<Img | null>;
export function imageResolver(files: File[] = []): ImageFn {
  const byName = new Map(files.map(f => [f.name.toLowerCase(), f]));
  const cache = new Map<string, Promise<Img | null>>();
  return src => {
    if (!cache.has(src)) cache.set(src, (async () => {
      if (/^data:/i.test(src)) {
        const blob = await (await fetch(src)).blob();
        const data = new Uint8Array(await blob.arrayBuffer());
        return { data, type: sniff(data) };
      }
      if (/^[a-z][\w+.-]*:/i.test(src) || src.startsWith('//')) return null;
      let name = src.split(/[?#]/)[0];
      try { name = decodeURIComponent(name); } catch { /* 保留原樣 */ }
      const f = byName.get(name.split(/[\\/]/).pop().toLowerCase());
      if (!f) return null;
      const data = new Uint8Array(await f.arrayBuffer());
      return { data, type: sniff(data) };
    })().catch(() => null));
    return cache.get(src);
  };
}

/** 圖片原始尺寸（像素）。PNG／JPG／GIF 以外的格式先畫成 PNG，Word 才放得進去。 */
async function measure(img: Img) {
  const url = URL.createObjectURL(new Blob([img.data], { type: MIME[img.type] }));
  try {
    const i = new Image(); i.src = url; await i.decode();
    let { data, type } = img;
    const w = i.naturalWidth || 300, h = i.naturalHeight || 150;
    if (!/png|jpg|gif/.test(type)) {
      const c = Object.assign(document.createElement('canvas'), { width: w, height: h });
      c.getContext('2d').drawImage(i, 0, 0, w, h);
      data = new Uint8Array(await (await new Promise<Blob>(ok => c.toBlob(ok, 'image/png'))).arrayBuffer()); type = 'png';
    }
    return { data, type, w, h };
  } finally { URL.revokeObjectURL(url); }
}

/* ---------- HTML ---------- */

const CSS = `body{max-width:860px;margin:40px auto;padding:0 20px;font:16px/1.7 "Microsoft JhengHei","PingFang TC","Noto Sans TC",system-ui,sans-serif;color:#1f2925}
h1,h2,h3,h4,h5,h6{line-height:1.3;margin:1.4em 0 .6em}h1{font-size:2em;border-bottom:1px solid #ddd;padding-bottom:.3em}h2{font-size:1.5em;border-bottom:1px solid #eee;padding-bottom:.2em}
table{border-collapse:collapse;margin:1em 0}th,td{border:1px solid #ccc;padding:6px 12px}th{background:#f3f5f4}
pre{background:#f5f6f5;padding:12px 16px;border-radius:6px;overflow:auto}code{font-family:Consolas,"Courier New",monospace;font-size:.92em}:not(pre)>code{background:#f0f2f1;padding:.1em .35em;border-radius:4px}
blockquote{margin:1em 0;padding:.2em 1em;border-left:4px solid #9cc9b5;color:#555}img{max-width:100%}a{color:#1f6f52}hr{border:0;border-top:1px solid #ddd;margin:2em 0}`;

export async function markdownToHtml(md: string, { title = '文件', image }: { title?: string; image?: ImageFn } = {}) {
  const tokens = marked.lexer(md, { gfm: true });
  // 本機圖片改成內嵌，HTML 單檔就能看到
  const srcs = [];
  marked.walkTokens(tokens, t => { if (t.type === 'image') srcs.push(t); });
  for (const t of srcs) {
    const img = image && await image(t.href);
    if (img?.type) t.href = `data:${MIME[img.type]};base64,${b64(img.data)}`;
  }
  const body = marked.parser(tokens);
  const head = tokens.find(t => t.type === 'heading');
  return `<!DOCTYPE html>\n<html lang="zh-Hant">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>${esc(head ? unesc((head as Tokens.Heading).text) : title)}</title>\n<style>\n${CSS}\n</style>\n</head>\n<body>\n${body}</body>\n</html>\n`;
}

function b64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/* ---------- Word ---------- */

const FONT = '微軟正黑體', MONO = 'Courier New';
const PAGE_W = 9000; // A4 扣掉邊界的寬度（twip），約 15.9 cm
const plain = t => unesc((t.tokens ? t.tokens.map(plain).join('') : t.text ?? t.raw ?? '').replace(/<[^>]+>/g, ''));

/** 行內元素 → 文字片段（粗體、斜體、程式碼、連結、圖片）。 */
async function inline(tokens = [], ctx, style = {}) {
  const out = [];
  for (const t of tokens) {
    if (t.type === 'text' || t.type === 'escape') {
      if (t.tokens?.length) out.push(...await inline(t.tokens, ctx, style));
      else out.push(new TextRun({ text: unesc(t.text), ...style }));
    } else if (t.type === 'strong') out.push(...await inline(t.tokens, ctx, { ...style, bold: true }));
    else if (t.type === 'em') out.push(...await inline(t.tokens, ctx, { ...style, italics: true }));
    else if (t.type === 'del') out.push(...await inline(t.tokens, ctx, { ...style, strike: true }));
    else if (t.type === 'codespan') out.push(new TextRun({ text: unesc(t.text), ...style, font: MONO, shading: { type: ShadingType.CLEAR, fill: 'EEF0EF' } }));
    else if (t.type === 'br') out.push(new TextRun({ text: '', break: 1 }));
    else if (t.type === 'link') {
      const kids = await inline(t.tokens, ctx, { ...style, color: '1F6F52', underline: {} });
      out.push(/^(https?:|mailto:)/i.test(t.href) ? new ExternalHyperlink({ link: t.href, children: kids }) : kids);
    } else if (t.type === 'image') out.push(await picture(t, ctx));
    else if (t.type === 'html') { const s = t.text.replace(/<[^>]+>/g, ''); if (s) out.push(new TextRun({ text: unesc(s), ...style })); }
    else if (t.raw) out.push(new TextRun({ text: t.raw, ...style }));
  }
  return out.flat();
}

async function picture(t, ctx) {
  const got = await ctx.image?.(t.href);
  const img = got?.type && await measure(got).catch(() => null);
  if (!img) {
    ctx.missing.push(t.href);
    const label = `［圖片：${t.text || t.href}］`;
    return /^https?:/i.test(t.href) ? new ExternalHyperlink({ link: t.href, children: [new TextRun({ text: label, color: '1F6F52', underline: {} })] }) : new TextRun({ text: label, color: '777777' });
  }
  const maxW = 600, k = Math.min(1, maxW / img.w); // 最寬約版面寬度（像素）
  return new ImageRun({ type: img.type, data: img.data, transformation: { width: Math.round(img.w * k), height: Math.round(img.h * k) }, altText: { name: t.text || 'image', description: t.text || '', title: t.title || t.text || '' } });
}

async function blocks(tokens, ctx, depth = 0, quote = false) {
  const out = [];
  const indent = quote ? { left: 400 } : undefined;
  const border = quote ? { left: { style: BorderStyle.SINGLE, size: 18, color: '9CC9B5', space: 8 } } : undefined;
  for (const t of tokens) {
    if (t.type === 'heading') {
      out.push(new Paragraph({ heading: HeadingLevel[`HEADING_${t.depth}`], children: await inline(t.tokens, ctx), keepNext: true }));
    } else if (t.type === 'paragraph' || t.type === 'text') {
      out.push(new Paragraph({ children: await inline(t.tokens ?? [{ type: 'text', text: t.text }], ctx), indent, border, spacing: { after: 120 } }));
    } else if (t.type === 'code') {
      const lines = t.text.split('\n');
      out.push(new Paragraph({
        children: lines.map((l, i) => new TextRun({ text: l, font: MONO, size: 19, break: i ? 1 : 0 })),
        shading: { type: ShadingType.CLEAR, fill: 'F3F5F4' }, spacing: { before: 60, after: 160, line: 260 },
        border: { top: { style: BorderStyle.SINGLE, size: 4, color: 'DDDDDD', space: 4 }, bottom: { style: BorderStyle.SINGLE, size: 4, color: 'DDDDDD', space: 4 },
          left: { style: BorderStyle.SINGLE, size: 4, color: 'DDDDDD', space: 4 }, right: { style: BorderStyle.SINGLE, size: 4, color: 'DDDDDD', space: 4 } },
      }));
    } else if (t.type === 'list') {
      const instance = t.ordered ? ++ctx.lists : undefined;
      for (const item of t.items) {
        let first = true;
        for (const b of item.tokens) {
          if (b.type === 'list') { out.push(...await blocks([b], ctx, depth + 1)); continue; }
          if (b.type === 'space') continue;
          const kids = b.type === 'text' || b.type === 'paragraph' ? await inline(b.tokens ?? [{ type: 'text', text: b.text }], ctx) : null;
          if (!kids) { out.push(...await blocks([b], ctx, depth + 1)); continue; }
          if (item.task && first) kids.unshift(new TextRun({ text: item.checked ? '☑ ' : '☐ ' }));
          out.push(new Paragraph(first
            ? { children: kids, ...(t.ordered ? { numbering: { reference: 'ol', level: Math.min(depth, 8), instance } } : { bullet: { level: Math.min(depth, 8) } }), spacing: { after: 60 } }
            : { children: kids, indent: { left: 720 * (depth + 1) }, spacing: { after: 60 } }));
          first = false;
        }
      }
    } else if (t.type === 'table') {
      const cols = t.header.length;
      const width = Math.floor(PAGE_W / cols);
      const align = a => ({ center: AlignmentType.CENTER, right: AlignmentType.RIGHT })[a] ?? AlignmentType.LEFT;
      const cell = async (c, i, head) => new TableCell({
        width: { size: width, type: WidthType.DXA },
        shading: head ? { type: ShadingType.CLEAR, fill: 'E8F1EC' } : undefined,
        margins: { top: 60, bottom: 60, left: 100, right: 100 },
        children: [new Paragraph({ alignment: align(t.align[i]), children: await inline(c.tokens, ctx, head ? { bold: true } : {}) })],
      });
      const rows = [new TableRow({ tableHeader: true, children: await Promise.all(t.header.map((c, i) => cell(c, i, true))) })];
      for (const r of t.rows) rows.push(new TableRow({ children: await Promise.all(Array.from({ length: cols }, (_, i) => cell(r[i] ?? { tokens: [] }, i, false))) }));
      out.push(new Table({ rows, width: { size: width * cols, type: WidthType.DXA }, columnWidths: Array(cols).fill(width), layout: TableLayoutType.FIXED }));
      out.push(new Paragraph({ children: [], spacing: { after: 60 } }));
    } else if (t.type === 'blockquote') {
      out.push(...await blocks(t.tokens, ctx, depth, true));
    } else if (t.type === 'hr') {
      out.push(new Paragraph({ children: [], border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: 'CCCCCC', space: 1 } }, spacing: { after: 200 } }));
    } else if (t.type === 'html') {
      const s = plain(t).trim();
      if (s) out.push(new Paragraph({ children: [new TextRun({ text: s })] }));
    }
  }
  return out;
}

/** Markdown → .docx（Blob）。missing：找不到的圖片網址（提醒用）。 */
export async function markdownToDocx(md: string, { image }: { image?: ImageFn } = {}) {
  const tokens = marked.lexer(md, { gfm: true });
  const ctx = { image, missing: [], lists: 0 };
  const children = await blocks(tokens, ctx);
  if (!children.length) children.push(new Paragraph({ children: [] }));
  const heading = (size, color = '1F2925') => ({ run: { size, bold: true, color, font: FONT }, paragraph: { spacing: { before: 280, after: 120 } } });
  const doc = new Document({
    creator: 'FileKit',
    styles: {
      default: {
        document: { run: { font: FONT, size: 22 }, paragraph: { spacing: { line: 320 } } },
        heading1: heading(36), heading2: heading(30), heading3: heading(26), heading4: heading(24), heading5: heading(22), heading6: heading(22, '555555'),
        hyperlink: { run: { color: '1F6F52', underline: {} } },
      },
    },
    numbering: {
      config: [{
        reference: 'ol',
        levels: Array.from({ length: 9 }, (_, level) => ({
          level, format: [LevelFormat.DECIMAL, LevelFormat.LOWER_LETTER, LevelFormat.LOWER_ROMAN][level % 3], text: `%${level + 1}.`, alignment: AlignmentType.START,
          style: { paragraph: { indent: { left: 720 * (level + 1), hanging: 360 } } },
        })),
      }],
    },
    sections: [{ properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1440, bottom: 1440, left: 1440, right: 1440 } } }, children }],
  });
  const blob = await Packer.toBlob(doc);
  return { blob, missing: ctx.missing };
}
