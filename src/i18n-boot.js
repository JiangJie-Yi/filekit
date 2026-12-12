// 介面中英並列：在頁面結構一出現就補上英文。
// 這支要比程式本體（連同幾 MB 的內嵌資料）先跑，否則畫面會先只有中文、再擠出英文而抖一下。
// 網路上頁面是分段送達的，所以 <head> 先把畫面藏起來（i18n-wait），補好英文再一次顯示。
import { bilingual } from './i18n.js';

try { bilingual(); }
finally { document.documentElement.classList.remove('i18n-wait'); }
