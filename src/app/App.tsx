// 百寶箱主頁：檔案丟一次，再選要做什麼。
import { useEffect } from 'react';
import { Header } from './Header';
import { DropZone } from './DropZone';
import { ActionPicker, OptionsPanel, RunBar, Results, Tools, Preview } from './Panels';
import { FEATURES } from './features';
import { state, draw, addEntries } from './store';
import { bilingual } from '../i18n/i18n';

/** 拖進來的資料夾：展開成 [{ file, path }] */
async function readEntry(entry: FileSystemEntry, prefix = ''): Promise<{ file: File; path: string }[]> {
  if (entry.isFile) return [{ file: await new Promise<File>((ok, no) => (entry as FileSystemFileEntry).file(ok, no)), path: prefix + entry.name }];
  const reader = (entry as FileSystemDirectoryEntry).createReader(), out: { file: File; path: string }[] = [];
  for (let batch: FileSystemEntry[]; (batch = await new Promise<FileSystemEntry[]>((ok, no) => reader.readEntries(ok, no))).length;) {
    for (const e of batch) out.push(...await readEntry(e, `${prefix}${entry.name}/`));
  }
  return out;
}

/** 整頁都能拖檔案進來 */
function useDropAnywhere() {
  useEffect(() => {
    let depth = 0;
    const over = (on: boolean) => { if (state.over !== on) { state.over = on; draw(); } };
    const isFiles = (e: DragEvent) => [...e.dataTransfer.types].includes('Files');
    const enter = (e: DragEvent) => { if (!isFiles(e)) return; e.preventDefault(); depth++; over(true); };
    const leave = (e: DragEvent) => { if (!isFiles(e)) return; if (--depth <= 0) { depth = 0; over(false); } };
    const dragover = (e: DragEvent) => e.preventDefault();
    const drop = async (e: DragEvent) => {
      e.preventDefault(); depth = 0; over(false);
      if (!isFiles(e)) return;
      const entries = [...e.dataTransfer.items].map(i => i.webkitGetAsEntry?.()).filter(Boolean);
      addEntries(entries.length ? (await Promise.all(entries.map(x => readEntry(x)))).flat() : [...e.dataTransfer.files].map(file => ({ file, path: file.name })));
    };
    const unload = (e: BeforeUnloadEvent) => { if (state.running || state.items.some(it => it.dirty)) e.preventDefault(); };
    addEventListener('dragenter', enter); addEventListener('dragleave', leave); addEventListener('dragover', dragover); addEventListener('drop', drop);
    addEventListener('beforeunload', unload);
    return () => {
      removeEventListener('dragenter', enter); removeEventListener('dragleave', leave); removeEventListener('dragover', dragover); removeEventListener('drop', drop);
      removeEventListener('beforeunload', unload);
    };
  }, []);
}

export function App() {
  useDropAnywhere();
  useEffect(() => {
    // 各功能的設定欄位已畫好：接上事件、還原記住的設定；之後各功能用程式產生的畫面也補上英文
    for (const f of FEATURES) f.setup?.(draw);
    draw();
    bilingual(document.querySelector('main'));
  }, []);
  return (
    <div className="layout">
      <div className="work">
        <DropZone />
        <ActionPicker />
        <OptionsPanel />
        <RunBar />
        <Results />
        <Tools />
      </div>
      <Preview />
    </div>
  );
}

/** 整頁（預先畫好放進 HTML，載入後接手） */
export const Page = () => <><Header /><App /></>;
