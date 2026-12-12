// 線上版按需下載的 HEIC 解碼器（libheif-js，LGPL-3.0）。建置時打包成 codecs/heic.js，不放進 FileKit.html。
import factory from 'libheif-js/libheif-wasm/libheif-bundle.mjs';

let lib: any; // libheif-js 沒有型別
/** HEIC／HEIF 的第一張圖 → ImageData */
export async function decode(buf: ArrayBuffer): Promise<ImageData> {
  lib ??= await factory();
  const decoder = new lib.HeifDecoder();
  const images = decoder.decode(new Uint8Array(buf));
  if (!images?.length) throw new Error('HEIC 檔沒有圖片');
  const img = images[0], width = img.get_width(), height = img.get_height();
  const out = new ImageData(width, height);
  try {
    await new Promise((ok, no) => img.display({ data: out.data, width, height }, d => (d ? ok(d) : no(new Error('HEIC 解碼失敗')))));
  } finally { for (const i of images) i.free?.(); }
  return out;
}
export default { decode };
