// 各功能共用的小工具：找元素、建元素、檔案大小、檔名、記住設定、下載。

/** 表單欄位：大多是 <input> 或 <select>，兩種常用的屬性都能直接用 */
export type Field = HTMLInputElement & HTMLSelectElement;

/** 用 id 找畫面上的元素（設定欄位、預覽區等由 React 先畫好的節點） */
export const $ = <T extends HTMLElement = Field>(id: string) => document.getElementById(id) as T;

type Props<K extends keyof HTMLElementTagNameMap> = Partial<Omit<HTMLElementTagNameMap[K], 'style'>> & Record<string, unknown>;
/** 建一個元素：屬性直接指定，後面接子節點或文字 */
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props<K> = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...kids);
  return n;
}

export const sizeText = (n: number) => n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1048576).toFixed(1)} MB`;
/** 檔名去掉副檔名 */
export const stem = (name: string) => name.replace(/\.[^.]+$/, '') || name;
/** 副檔名（小寫、不含點） */
export const ext = (name: string) => (name.match(/\.([^.]+)$/)?.[1] ?? '').toLowerCase();
export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** 讀寫 localStorage；無痕模式等不能存時當作沒有 */
export function store(k: string): string | null;
export function store(k: string, v: string): null;
export function store(k: string, v?: string): string | null {
  try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { /* 無痕模式 */ }
  return null;
}

/** 讓瀏覽器下載一個檔案 */
export function save(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  el('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

/** 讓出一下，讓畫面有機會更新（比 setTimeout 快，背景分頁也不會被延遲） */
export const breathe = () => new Promise<void>(r => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); r(); }; c.port2.postMessage(0); });

/** 給使用者看的錯誤（設定或檔案內容的問題），不用記到主控台 */
export const oops = (text: string) => Object.assign(new Error(text), { quiet: true });

/** 同一批輸出不重複的檔名：重複時加 (2)、(3) */
export const uniqueNamer = () => {
  const used = new Set<string>();
  return (base: string, ext = '') => {
    let name = base + ext;
    for (let n = 2; used.has(name.toLowerCase()); n++) name = `${base} (${n})${ext}`;
    used.add(name.toLowerCase());
    return name;
  };
};
