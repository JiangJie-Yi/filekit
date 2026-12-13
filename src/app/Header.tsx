// 頂部列：LOGO 與深色／淺色切換。
import { useEffect, useState } from 'react';
import { Art } from './Art';
import { store } from '../shared/dom';

type Theme = 'light' | 'dark';
const system = () => matchMedia('(prefers-color-scheme: dark)');

/** 深色／淺色：沒選過就跟著系統，選過就記住（頁面一開始就由 <head> 裡的小程式套用，免得閃一下） */
function ThemeSwitch() {
  const [now, setNow] = useState<Theme | null>(null); // 伺服器端預先畫的頁面不知道使用者的設定，載入後才勾
  useEffect(() => {
    const sync = () => setNow((document.documentElement.dataset.theme as Theme) || (system().matches ? 'dark' : 'light'));
    sync();
    system().addEventListener('change', sync);
    return () => system().removeEventListener('change', sync);
  }, []);
  const pick = (t: Theme) => { document.documentElement.dataset.theme = t; store('theme', t); setNow(t); };
  return (
    <div className="formats theme" role="radiogroup" aria-label="配色">
      <label title="淺色 Light"><input type="radio" name="theme" value="light" aria-label="淺色" checked={now === 'light'} onChange={() => pick('light')} /><span aria-hidden="true">☀</span><span className="tl">淺色</span></label>
      <label title="深色 Dark"><input type="radio" name="theme" value="dark" aria-label="深色" checked={now === 'dark'} onChange={() => pick('dark')} /><span aria-hidden="true">☾</span><span className="tl">深色</span></label>
    </div>
  );
}

export const Header = () => (
  <header className="top">
    <h1><Art name="logo" /><span className="name">百寶箱 <span className="en">FileKit</span></span></h1>
    <ThemeSwitch />
  </header>
);
