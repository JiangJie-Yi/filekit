// React 畫面上的中英並列：中文後面接一段小字英文（跟 bilingual() 補上的一模一樣，所以它看到就不會再補）。
import { en } from './i18n';

/** 中文＋英文小字。認不得的字串只顯示中文。 */
export function T({ children }: { children: string | null | undefined }) {
  if (!children) return null;
  const e = en(children);
  return <>{children}{e && <span className="i18n" lang="en">{e}</span>}</>;
}

export { tip, hint } from './i18n';
