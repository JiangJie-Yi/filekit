// 線上版按需下載的 AVIF 編碼器（@jsquash/avif，Apache-2.0；單執行緒版，wasm 放在同一個資料夾）。
import factory from '@jsquash/avif/codec/enc/avif_enc.js';
import { defaultOptions } from '@jsquash/avif/meta.js';

let mod: Promise<any>; // emscripten 模組，沒有型別
/** ImageData → AVIF 位元組。quality：0～100 */
export async function encode(img: ImageData, { quality = 50 }: { quality?: number } = {}): Promise<ArrayBuffer> {
  mod ??= factory({ noInitialRun: true, locateFile: (f: string) => new URL(f, import.meta.url).href });
  const m = await mod;
  const out = m.encode(new Uint8Array(img.data.buffer), img.width, img.height, { ...defaultOptions, quality });
  if (!out) throw new Error('AVIF 編碼失敗');
  return out.buffer;
}
export default { encode };
