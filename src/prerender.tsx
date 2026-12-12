// 建置時在 Node 裡把主頁先畫成 HTML，放進 FileKit.html：網頁一開就有完整畫面（中英並列），不用等幾 MB 的程式載完。
import { renderToString } from 'react-dom/server';
import './i18n/dictionaries';
import { Page } from './app/App';

export const render = () => renderToString(<Page />);
