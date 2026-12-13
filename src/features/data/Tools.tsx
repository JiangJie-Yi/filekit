// 小工具的按鈕（校驗碼、QR Code）：按了在下方打開面板，再按一次收起。
import { useEffect, useState } from 'react';
import { TOOLS, openTool, openedTool, onToolChange } from './data-ui';
import { T } from '../../i18n/T';

export function Tools() {
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => { setOpen(openedTool()); return onToolChange(setOpen); }, []);
  return <>{Object.entries(TOOLS).map(([k, t]) => (
    <button key={k} type="button" className="toolbtn" data-tool={k} aria-expanded={open === k} aria-controls="toolpane" onClick={() => openTool(open === k ? null : k)}>
      <span className="t-title"><T>{t.title}</T></span>
      <span className="t-desc"><T>{t.desc}</T></span>
    </button>
  ))}</>;
}
