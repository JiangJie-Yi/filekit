// 檔案清單：縮圖、檔名、說明，密碼與頁碼欄，排序與移除。
import { useEffect, useRef, useState } from 'react';
import type { Item } from './types';
import { useStore, select, remove, move, unlock, isUnused } from './store';
import { ACTIONS, LABEL } from './features';
import { sizeText } from '../shared/dom';
import { T, tip, hint } from '../i18n/T';

/** 各功能產生的縮圖節點（圖片、PDF 第一頁）直接放進來 */
function Thumb({ it }: { it: Item }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { box.current.replaceChildren(...(it.thumb ? [it.thumb] : [])); }, [it.thumb]);
  return <div className="thumb" ref={box}>{it.thumb ? null : LABEL[it.kind] ?? ''}</div>;
}

const metaOf = (it: Item) => [sizeText(it.size ?? it.file.size), it.info, it.pages && `${it.pages} 頁`, it.kind === 'folder' && `${it.files.length} 個檔案`,
  it.legacy && `舊版 ${it.kind === 'word' ? '.doc' : '.xls'}`, it.dirty && '已修改', it.loading && !it.unlock && '讀取中…'].filter(Boolean).join('，');

function Unlock({ it }: { it: Item }) {
  const [pw, setPw] = useState(it.pw ?? '');
  return (
    <form onSubmit={e => { e.preventDefault(); unlock(it, pw); }}>
      <input type="password" placeholder={hint(it.wrong ? '密碼不對，再試一次' : '需要密碼才能開啟')} autoComplete="off" aria-label={`${it.name} 的密碼`}
        value={pw} onChange={e => { setPw(e.target.value); it.pw = e.target.value; }} />
      <button><T>解鎖</T></button>
    </form>
  );
}

function Row({ it, i, dragged }: { it: Item; i: number; dragged: React.MutableRefObject<Item | null> }) {
  const s = useStore();
  const [target, setTarget] = useState(false), [dragging, setDragging] = useState(false);
  const def = ACTIONS[s.action];
  const ordered = !!def?.ordered && s.items.length > 1;
  const unused = isUnused(it);
  const meta = it.error ? it.error : metaOf(it) + (unused ? '　・這個動作用不到' : '');
  const act = (text: string, label: string, fn: () => void, disabled = false) =>
    <button type="button" className="plain" title={tip(label)} aria-label={`${label}：${it.name}`} disabled={s.running || disabled} onClick={fn}>{text}</button>;
  const draggable = ordered && !s.running;
  return (
    <li draggable={draggable} aria-current={it === s.selected}
      className={[unused && !it.error && 'unused', dragging && 'dragging', target && 'target'].filter(Boolean).join(' ') || undefined}
      onClick={e => { if (!(e.target as Element).closest('button, input, form')) select(it); }}
      {...draggable && {
        onDragStart: e => { dragged.current = it; setDragging(true); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/x-row', ''); },
        onDragEnd: () => { dragged.current = null; setDragging(false); setTarget(false); },
        onDragOver: e => { if (!dragged.current || dragged.current === it) return; e.preventDefault(); e.stopPropagation(); setTarget(true); },
        onDragLeave: () => setTarget(false),
        onDrop: e => {
          if (!dragged.current) return;
          e.preventDefault(); e.stopPropagation(); setTarget(false);
          const d = dragged.current; dragged.current = null;
          move(d, s.items.indexOf(it));
        },
      }}>
      <Thumb it={it} />
      <div className="info">
        <div className="name" title={it.name}>{it.name}</div>
        {it.unlock ? <Unlock key={String(it.wrong)} it={it} /> : <div className={`meta${it.error ? ' bad' : ''}`}><T>{meta}</T></div>}
        {it.kind === 'pdf' && it.pages && def?.ranges ? (
          <label className="pick"><T>頁碼</T>{' '}
            <input type="text" className="range" defaultValue={it.range ?? ''} placeholder={hint('全部頁')} autoComplete="off" disabled={s.running}
              aria-label={`${it.name} 要用的頁碼`} onInput={e => { it.range = (e.target as HTMLInputElement).value; }} />
          </label>
        ) : null}
      </div>
      <div className="acts">
        {ordered && <>{act('↑', '上移', () => move(it, i - 1), i === 0)}{act('↓', '下移', () => move(it, i + 1), i === s.items.length - 1)}</>}
        {act('✕', '移除', () => remove(it))}
      </div>
    </li>
  );
}

export function FileList() {
  const s = useStore();
  const dragged = useRef<Item | null>(null);
  return <ul id="list" className="list">{s.items.map((it, i) => <Row key={it.id} it={it} i={i} dragged={dragged} />)}</ul>;
}
