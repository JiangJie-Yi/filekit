// 「要做什麼」、設定、開始按鈕與狀態、解壓縮結果、小工具、預覽區。
import JSZip from 'jszip';
import { useLayoutEffect, useRef, useState } from 'react';
import { useStore, choose, needs, tip, fitting, usableFor, goOrStop, resultFiles, resultZipName, previewResult, addEntries } from './store';
import { FEATURES, ACTIONS } from './features';
import { save, sizeText } from '../shared/dom';
import { T, tip as tipText, en } from './i18n-react';

/**
 * 動作卡片一樣高：取每張卡片內容所需高度的平均值（多欄時至少 200 px），內容比較多的卡片在卡片裡上下捲動。
 * 寬度一變（換行數跟著變）或字型載好就重算。
 */
const CARD_MIN = 200;
function useEvenCards(deps: unknown[]) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const box = ref.current;
    if (!box) return;
    let width = -1;
    const fit = () => {
      const cards = [...box.querySelectorAll<HTMLElement>('.action')];
      if (!cards.length || !box.offsetWidth) return;
      width = box.offsetWidth;
      // 暫時取消固定高度、不跟同列拉齊，量每張卡片原本要多高（同一輪排版內量完，畫面不會閃）
      box.classList.add('measuring');
      const want = cards.map(c => c.offsetHeight);
      box.classList.remove('measuring');
      // 多欄時至少 200 px（字少的卡片內容上下置中）；手機單欄就用平均值，不讓卡片空太多
      const cols = getComputedStyle(box).gridTemplateColumns.split(' ').length;
      const avg = Math.ceil(want.reduce((a, b) => a + b, 0) / want.length);
      box.style.setProperty('--card-h', Math.max(avg, cols > 1 ? CARD_MIN : 0) + 'px');
      for (const b of box.querySelectorAll<HTMLElement>('.a-body')) more(b);
    };
    // 說明還沒捲到底時，下緣淡出，看得出下面還有字
    const more = (b: HTMLElement) => b.classList.toggle('more', b.scrollTop + b.clientHeight < b.scrollHeight - 1);
    const onScroll = (e: Event) => { const t = e.target as HTMLElement; if (t.classList?.contains('a-body')) more(t); };
    box.addEventListener('scroll', onScroll, true);
    fit();
    const ro = new ResizeObserver(() => { if (box.offsetWidth !== width) fit(); });
    ro.observe(box);
    document.fonts?.ready.then(fit);
    return () => { ro.disconnect(); box.removeEventListener('scroll', onScroll, true); };
  }, deps);
  return ref;
}

export function ActionPicker() {
  const s = useStore();
  const cards = useEvenCards([s.ok.join(), s.items.length]);
  return (
    <section id="todo" hidden={!s.items.length}>
      <h2 className="cap"><T>要做什麼</T></h2>
      <div id="actions" className="actions" role="radiogroup" aria-label="要做什麼" ref={cards}>
        {s.ok.map(k => {
          const n = usableFor(k), def = ACTIONS[k];
          return (
            <label key={k} className="action">
              <input type="radio" name="action" value={k} checked={k === s.action} disabled={s.running} onChange={() => choose(k)} />
              <span className="a-title"><T>{def.title}</T></span>
              <span className="a-body">
                <span className="a-desc"><T>{n < s.items.length ? `${def.desc}（${n} 個檔案適用）` : def.desc}</T></span>
              </span>
            </label>
          );
        })}
      </div>
    </section>
  );
}

export function OptionsPanel() {
  const s = useStore();
  // 條件與提示有些要看設定欄位目前的值；還沒有動作時（包括建置時預先畫頁面）不用算
  const p = { action: s.action, need: s.action ? needs() : {} };
  const text = s.action ? tip() : '';
  return <>
    <section id="options" className="options" aria-label="設定" hidden={!s.action}>
      {/* 執行中全部停用；display: contents 讓欄位照樣排在格線上 */}
      <fieldset disabled={s.running} style={{ display: 'contents' }}>
        {FEATURES.map(f => f.Options && <f.Options key={f.id} {...p} />)}
      </fieldset>
    </section>
    <p id="tip" className="tip" hidden={!text}><T>{text}</T></p>
  </>;
}

export function RunBar() {
  const s = useStore();
  const def = ACTIONS[s.action], list = fitting();
  const size = list.reduce((n, it) => n + (it.size ?? it.file.size), 0);
  const tooBig = !!def?.limit && size > def.limit;
  const status = tooBig ? { text: `檔案合計 ${sizeText(size)}，超過瀏覽器能壓縮的 1.5 GB`, bad: true } : s.status;
  const off = def?.unstoppable && s.running || !s.running && (!list.length || list.some(it => it.loading) || tooBig);
  return <>
    <div className="run" id="runbar" hidden={!s.action}>
      <button id="go" className="go" type="button" disabled={off} onClick={goOrStop}>
        <T>{s.running ? (def?.unstoppable ? '處理中…' : '停止') : def?.go ?? '開始'}</T>
      </button>
      <p id="status" className={`status${status.bad ? ' bad' : ''}`} role="status"><T>{status.text}</T></p>
    </div>
    {/* 進度由各功能直接設定 value */}
    <progress id="bar" max={1} hidden={!s.running} aria-label="處理進度" />
  </>;
}

export function Results() {
  const s = useStore();
  const [zipping, setZipping] = useState(false);
  const every = s.results ? resultFiles() : [];
  const all = async () => {
    setZipping(true);
    const z = new JSZip();
    for (const f of every) z.file(f.path, f.data, { compression: 'STORE' });
    save(await z.generateAsync({ type: 'blob' }), resultZipName());
    setZipping(false);
  };
  const back = () => addEntries(every.map(f => ({ file: new File([f.data as BlobPart], f.path.split('/').pop()), path: f.path.split('/').pop() })));
  return (
    <section id="results" className="results" hidden={!every.length} aria-label="解壓縮結果">
      {every.length > 0 && <>
        <header>
          <span><T>{`解出 ${every.length} 個檔案`}</T></span>
          <button type="button" className="small" title={tipText('把解出的檔案加入上面的清單，可以再轉檔或壓縮')} onClick={back}><T>放回清單繼續處理</T></button>
          <button type="button" className="small strong" disabled={zipping} onClick={all}><T>全部下載（ZIP）</T></button>
        </header>
        <ul>
          {every.slice(0, 500).map(f => (
            <li key={f.path} aria-current={s.resultShown === f.path}>
              <span className="name"><button type="button" title={tipText(`預覽 ${f.path}`)} onClick={() => previewResult(f.path, f.data)}>{f.path}</button></span>
              <span className="meta">{sizeText(f.data.length)}</span>
              <button type="button" className="small" aria-label={`下載 ${f.path}`} onClick={() => save(new Blob([f.data as BlobPart]), f.path.split('/').pop())}><T>下載</T></button>
            </li>
          ))}
        </ul>
      </>}
    </section>
  );
}

/** 小工具（校驗碼、QR 碼）：按鈕由各功能提供，打開後的面板由功能直接畫 */
export const Tools = () => (
  <section id="tools" className="tools" aria-label="小工具">
    <h2 className="cap"><T>小工具</T></h2>
    <div id="toolbtns" className="toolbtns">{FEATURES.map(f => f.Tools && <f.Tools key={f.id} />)}</div>
    <div id="toolpane" className="toolpane" hidden></div>
  </section>
);

// 預覽區由各功能直接畫（文件、影片、3D、編輯器），React 只畫一開始的提示，之後不再碰
const EMPTY = '把檔案拖進左邊，這裡就會顯示預覽';
const emptyHtml = `<p class="pv-empty">${EMPTY}<span class="i18n" lang="en">${en(EMPTY)}</span></p>`;
export const Preview = () => <aside id="preview" className="preview" aria-label="預覽" dangerouslySetInnerHTML={{ __html: emptyHtml }} />;
