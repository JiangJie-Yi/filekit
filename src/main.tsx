// 進入點：接手建置時預先畫好的頁面。
import { hydrateRoot } from 'react-dom/client';
import './i18n/dictionaries';
import { Page } from './app/App';

hydrateRoot(document.querySelector('main'), <Page />);
