// QR Code：產生用 qrcode-generator（MIT），讀取用 jsQR（Apache-2.0）。
import qrcode from 'qrcode-generator';
import jsQR from 'jsqr';

export const LEVELS = ['L', 'M', 'Q', 'H'];
const QUIET = 4; // 外圍留白（格數），規格建議 4 格

/** 文字 → 方格（true 是黑格）。中文等字元以 UTF-8 編碼。 */
export function qrMatrix(text: string, level = 'M') {
  if (!text) throw new Error('請輸入文字或網址');
  const qr = qrcode(0, level as 'L' | 'M' | 'Q' | 'H');
  // 函式庫預設逐字元取低 8 位元；先轉成 UTF-8 位元組，每個位元組一個字元交給它
  qr.addData(unescape(encodeURIComponent(text)), 'Byte');
  try { qr.make(); } catch { throw new Error('文字太長，放不進 QR Code；請縮短或降低容錯等級'); }
  const n = qr.getModuleCount();
  return Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, c) => qr.isDark(r, c)));
}

/** 方格 → SVG 文字。size：邊長（像素）。 */
export function qrSvg(m: boolean[][], size: number) {
  const n = m.length + QUIET * 2;
  let d = '';
  m.forEach((row, r) => {
    for (let c = 0; c < row.length; c++) {
      if (!row[c]) continue;
      let w = 1; while (row[c + w]) w++; // 同一列連續的黑格合成一段，檔案小很多
      d += `M${c + QUIET} ${r + QUIET}h${w}v1h-${w}z`;
      c += w - 1;
    }
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}" width="${size}" height="${size}" shape-rendering="crispEdges"><rect width="${n}" height="${n}" fill="#fff"/><path d="${d}" fill="#000"/></svg>\n`;
}

/** 方格 → PNG（Blob）。每格整數像素，邊緣清楚，再補到剛好 size。 */
export async function qrPng(m: boolean[][], size: number) {
  const n = m.length + QUIET * 2, cell = Math.max(1, Math.floor(size / n)), side = cell * n, off = Math.floor((size - side) / 2);
  const canvas = Object.assign(document.createElement('canvas'), { width: Math.max(size, side), height: Math.max(size, side) });
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#000';
  m.forEach((row, r) => row.forEach((on, c) => { if (on) ctx.fillRect(Math.max(0, off) + (c + QUIET) * cell, Math.max(0, off) + (r + QUIET) * cell, cell, cell); }));
  return new Promise<Blob>((ok, no) => canvas.toBlob(b => (b ? ok(b) : no(new Error('無法存成圖片'))), 'image/png'));
}

/** 從圖片讀出 QR Code 的內容；找不到回傳 null。 */
export async function readQr(file: Blob) {
  let bitmap;
  try { bitmap = await createImageBitmap(file); }
  catch {
    // SVG 等格式 createImageBitmap 讀不了，改用 <img>
    const url = URL.createObjectURL(file);
    try { const i = new Image(); i.src = url; await i.decode(); bitmap = i; }
    catch { throw new Error('這張圖片無法讀取，可能損壞或瀏覽器不支援'); }
    finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
  }
  const w0 = bitmap.width || 300, h0 = bitmap.height || 300;
  // 大照片先縮小再找，太小的圖放大一點；都找不到再試原尺寸
  const tries = [...new Set([Math.min(1, 1200 / Math.max(w0, h0)), Math.max(1, 400 / Math.max(w0, h0)), 1])];
  for (const k of tries) {
    const w = Math.max(1, Math.round(w0 * k)), h = Math.max(1, Math.round(h0 * k));
    const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h });
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); // 透明背景當成白色
    ctx.imageSmoothingEnabled = k < 1;
    ctx.drawImage(bitmap, 0, 0, w, h);
    const hit = jsQR(ctx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: 'attemptBoth' });
    if (hit) {
      bitmap.close?.();
      let text = hit.data;
      try { text = new TextDecoder('utf-8', { fatal: true }).decode(new Uint8Array(hit.binaryData)); } catch { /* 不是 UTF-8 就用函式庫解出的文字 */ }
      return text;
    }
  }
  bitmap.close?.();
  return null;
}
