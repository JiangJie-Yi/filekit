// 這個功能在「設定」區的欄位。欄位的 id 也是程式讀值用的名字，改名要一起改。
import type { OptionProps } from '../../app/types';
import { Opt } from '../../app/Opt';
import { T, hint } from '../../i18n/T';

export function Options(p: OptionProps) {
  return <>
    <Opt as="div" for="zip" p={p} className="wide"><span className="cap"><T>壓縮成</T></span><div id="zformats" className="formats"></div></Opt>
    <Opt as="label" for="zip" p={p}><T>壓縮檔名稱</T><input id="zname" type="text" autoComplete="off" placeholder={hint('壓縮檔')} /></Opt>
    <Opt as="label" for="zip" p={p}><T>壓縮程度</T><select id="zlevel" defaultValue="5"><option value="1">快速</option><option value="5">標準</option><option value="9">最小檔案</option></select></Opt>
    <Opt as="label" for="zip unzip" p={p}><T>密碼（可不填）</T><input id="zpass" type="password" autoComplete="new-password" /></Opt>
  </>;
}
