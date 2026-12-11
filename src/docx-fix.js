// docx-preview 的已知錯誤修正：在排版前先改 XML。
import JSZip from 'jszip';

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
// Word 儲存格的文字方向 → docx-preview 認得的值。
// docx-preview 把 lrTb（一般橫書）誤當成直書，表格裡的字會變成一字一行、英文側躺。
const DIRECTION = { lrTb: null, lr: null, lrTbV: null, lrV: null, tbRl: 'tbRl', tb: 'tbRl', tbRlV: 'tbRl', tbV: 'tbRl', btLr: 'btLr', rl: 'btLr', tbLrV: null };

/** 修正一份已解析的 Word XML（document、header、footer）。 */
export function fixTextDirection(doc) {
  for (const n of [...doc.getElementsByTagNameNS(W, 'textDirection')]) {
    if (n.parentNode?.localName !== 'tcPr') continue;
    const to = DIRECTION[n.getAttributeNS(W, 'val') ?? n.getAttribute('w:val')];
    if (to) n.setAttributeNS(W, 'w:val', to); else n.remove();
  }
}

export const WORD_PARTS = /^word\/(document|header\d*|footer\d*)\.xml$/;

/** 給預覽用：回傳修正後的 docx Blob；讀不了就原樣交回，讓 docx-preview 自己報錯。 */
export async function previewableDocx(file) {
  let zip;
  try { zip = await JSZip.loadAsync(file); } catch { return file; }
  for (const path of Object.keys(zip.files).filter(p => WORD_PARTS.test(p))) {
    const text = await zip.file(path).async('string');
    if (!text.includes('textDirection')) continue;
    const doc = new DOMParser().parseFromString(text, 'application/xml');
    if (doc.querySelector('parsererror')) continue;
    fixTextDirection(doc);
    zip.file(path, new XMLSerializer().serializeToString(doc));
  }
  return zip.generateAsync({ type: 'blob' });
}
