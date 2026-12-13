// 拖放區：清單＋選檔按鈕。加入第一個檔案時，拖放區從畫面中間平滑往上移。
import { useLayoutEffect, useRef, useEffect } from 'react';
import { useStore, addEntries, clearAll } from './store';
import { FileList } from './FileList';
import { Art } from './Art';
import { T } from '../i18n/T';

// webkitdirectory 不在 React 的屬性清單裡，但瀏覽器認得：選資料夾
const FOLDER = { webkitdirectory: '' } as Record<string, string>;

export function DropZone() {
  const s = useStore();
  const empty = !s.items.length;
  const drop = useRef<HTMLElement>(null), file = useRef<HTMLInputElement>(null), dir = useRef<HTMLInputElement>(null);
  const top = useRef<number | null>(null), was = useRef(empty);

  // 空的時候記下位置（等字型、圖片排好後再量一次）；變成有檔案時從那裡滑上來（左右的移動由 CSS 的 work-in 負責）
  useEffect(() => {
    const measure = () => { if (drop.current?.classList.contains('empty')) top.current = drop.current.getBoundingClientRect().top; };
    const keep = () => { measure(); requestAnimationFrame(measure); };
    keep();
    addEventListener('load', keep); addEventListener('resize', keep); addEventListener('scroll', keep, { passive: true });
    return () => { removeEventListener('load', keep); removeEventListener('resize', keep); removeEventListener('scroll', keep); };
  }, []);
  useLayoutEffect(() => {
    if (empty === was.current) return;
    was.current = empty;
    const box = drop.current;
    if (empty) { top.current = box.getBoundingClientRect().top; return; }
    const dy = top.current == null ? 0 : top.current - box.getBoundingClientRect().top;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || Math.abs(dy) < 2) return;
    (box.closest('.work') ?? box).animate({ transform: [`translateY(${dy}px)`, 'none'] }, { duration: 380, easing: 'cubic-bezier(.3, .7, .2, 1)' });
  }, [empty]);

  const picked = (e: React.ChangeEvent<HTMLInputElement>) => {
    addEntries([...e.target.files].map(f => ({ file: f, path: f.webkitRelativePath || f.name })));
    e.target.value = '';
  };
  const off = s.running;
  return (
    <section id="drop" ref={drop} className={`drop${empty ? ' empty' : ''}${s.over && !s.running ? ' over' : ''}`} aria-label="檔案">
      <FileList />
      <div className="pickbar">
        {/* 插畫也是按鈕：點紙張＝選擇檔案，點寶箱＝選擇資料夾；滑過去有提示，下面對應的按鈕也一起亮（鍵盤與讀屏照樣用下面的按鈕） */}
        <div className="hero-pick">
          <Art name="hero" onClick={e => {
            if (off) return;
            const t = e.target as Element;
            if (t.closest('.h-files')) file.current.click();
            else if (t.closest('.h-box')) dir.current.click();
          }} />
          <span className="hero-tip tip-files" aria-hidden="true"><T>選擇檔案</T></span>
          <span className="hero-tip tip-box" aria-hidden="true"><T>選擇資料夾</T></span>
        </div>
        <button id="add" className="add" type="button" disabled={off} onClick={() => file.current.click()}><T>選擇檔案</T></button>
        <button id="addDir" className="add" type="button" disabled={off} onClick={() => dir.current.click()}><T>選擇資料夾</T></button>
        <span id="hint" className="hint"><T>{empty ? '或把任何檔案、資料夾拖到這裡' : '也可以把檔案拖進來'}</T></span>
        <button id="clear" type="button" className="plain clear" disabled={off} onClick={clearAll}><T>全部清除</T></button>
      </div>
      <input id="file" ref={file} type="file" multiple hidden onChange={picked} />
      <input id="dir" ref={dir} type="file" {...FOLDER} hidden onChange={picked} />
    </section>
  );
}
