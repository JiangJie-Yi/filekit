// 百寶箱的共用型別：清單裡的檔案（Item）、一個功能（Feature）要提供什麼。
import type { ReactNode } from 'react';

/** 檔案種類：決定能做哪些動作、清單上的縮圖文字 */
export type Kind =
  | 'pdf' | 'image' | 'word' | 'excel' | 'text' | 'archive' | 'folder' | 'other'
  | 'video' | 'audio' | 'model' | 'csv' | 'json' | 'markdown' | 'font';

/**
 * 清單上的一列：一個檔案或一個資料夾。
 * 各功能讀檔時會在上面記自己的東西（PDF 的 doc、影片的長度、3D 的網格……），
 * 所以除了共用欄位，其餘欄位由各功能自己管。
 */
export interface Item {
  /** 清單裡固定不變的編號，React 用來對應列 */
  id: number;
  name: string;
  kind: Kind;
  size: number;
  file?: File;
  /** 資料夾：裡面的檔案與相對路徑 */
  files?: { file: File; path: string }[];
  /** 舊版 .doc／.xls：原始檔（file 會換成轉好的新版） */
  orig?: File;
  legacy?: boolean;
  /** 清單上的縮圖：圖片、PDF 第一頁等（由各功能產生的節點） */
  thumb?: Node | null;
  /** 補充說明：尺寸、長度等 */
  info?: string;
  pages?: number;
  /** 頁碼範圍（使用者輸入） */
  range?: string;
  error?: string;
  loading?: boolean;
  /** 已修改還沒存 */
  dirty?: boolean;
  /** 已從清單移除；還在讀的工作看到就停 */
  gone?: boolean;
  /** 需要密碼時：送出密碼的函式；wrong 表示上次密碼不對 */
  unlock?: ((pw: string) => void) | null;
  wrong?: boolean;
  pw?: string;
  password?: string;
  url?: string;
  // 各功能自己的欄位（PDF 的 doc／task、影音的 media、3D 的 model……）
  [key: string]: any;
}

/** 一個動作：出現在「要做什麼」 */
export interface ActionDef {
  title: string;
  desc: string;
  /** 這個檔案適不適用 */
  fits: (it: Item) => boolean;
  /** 開始按鈕上的字 */
  go: string;
  /** 清單可以調整順序（合併、接起來） */
  ordered?: boolean;
  /** 每個 PDF 可以填要用的頁碼 */
  ranges?: boolean;
  /** 開始後不能中途停止（壓縮、解壓縮） */
  unstoppable?: boolean;
  /** 檔案合計大小上限（位元組） */
  limit?: number;
}

/** 動作執行時拿到的工具 */
export interface JobContext {
  stopped: () => boolean;
  say: (text: string, bad?: boolean) => void;
  /** 清單上所有檔案（有些動作要看其他檔案，例如配樂、貼圖） */
  all: () => Item[];
  /** 進度條與「轉換中 3 / 10」 */
  progress: (done: number, total: number, verb?: string) => void;
  /** 解壓縮的結果：列在下方讓使用者下載或預覽 */
  showResults: (outputs: Unpacked[]) => void;
}

/** 解壓縮一個壓縮檔的結果 */
export interface Unpacked {
  name: string;
  files?: { path: string; data: Uint8Array }[];
  locked?: boolean;
  wrong?: boolean;
  error?: string;
  partial?: boolean;
}

/** 一個動作的工作：把清單上適用的檔案做完，產出 [檔名, 內容] 放進 out，提醒放進 notes */
export type Job = (list: Item[], out: [string, Blob][], notes: string[]) => Promise<void | 'done'>;
// 回傳 'done'：工作自己處理了結果（例如解壓縮列出檔案），不用再下載或報告

/** 預覽時給功能用的工具 */
export interface PreviewHooks {
  save: (blob: Blob, name: string) => void;
  add: (file: File) => void;
  changed: () => void;
  leave: () => void;
}

/** 設定欄位要不要顯示：目前動作，與各功能算出的條件 */
export interface OptionProps {
  action: string | null;
  need: Record<string, boolean>;
}

/**
 * 一個功能（PDF 進階、圖片工具、影音……）。
 * 主頁依 FEATURES 的順序把每個功能的動作、設定、預覽接起來；新增功能只要在 features/ 下加一個資料夾並登記。
 */
export interface Feature {
  id: string;
  /** 認得的檔案種類（認不得回傳 null） */
  kind?: (f: File) => Kind | null;
  /** 種類在清單縮圖上的字 */
  labels?: Partial<Record<Kind, string>>;
  actions?: Record<string, ActionDef>;
  /** 動作的提示：固定字串，或依目前清單算 */
  tips?: (ctx: { action: string; fitting: Item[] }) => Record<string, string>;
  /** 設定欄位的顯示條件 */
  needs?: (ctx: { action: string | null; fitting: Item[] }) => Record<string, boolean>;
  /** 沒選過動作時，依檔案種類猜一個（回傳 null 表示不猜） */
  guess?: (ctx: { kinds: Set<Kind>; items: Item[]; ok: string[] }) => string | null;
  jobs?: (ctx: JobContext) => Record<string, Job>;
  /** 多個輸出打包成 ZIP 時，檔名後面接的字 */
  outLabel?: (action: string) => string | undefined;
  /** 讀檔：回傳 true 表示這個功能處理了 */
  load?: (it: Item, ctx: { items: Item[]; done: () => void; redraw: () => void }) => boolean;
  /** 預覽：回傳 true 表示這個功能畫好了預覽區（current() 變成 false 表示使用者已經點了別的檔案） */
  preview?: (it: Item, ctx: { meta: string; action: string | null; hooks: PreviewHooks; current: () => boolean }) => boolean;
  /** 換動作後要不要重畫預覽 */
  previewStale?: (ctx: { from: string | null; to: string | null; selected: Item | null }) => boolean;
  /** 設定欄位 */
  Options?: (p: OptionProps) => ReactNode;
  /** 頁面下方「小工具」的按鈕（不用先放檔案就能用的工具） */
  Tools?: () => ReactNode;
  /** 設定欄位畫好後要接的事件（格式按鈕、記住設定等） */
  setup?: (redraw: () => void) => void;
  /** 每次畫面更新後（例如壓縮檔名稱跟著第一個檔案） */
  sync?: (ctx: { items: Item[]; action: string | null }) => void;
}
