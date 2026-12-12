// 這個功能在「設定」區的欄位。欄位的 id 也是程式讀值用的名字，改名要一起改。
import type { OptionProps } from '../../app/types';
import { Opt } from '../../app/Opt';
import { T } from '../../i18n/T';

export function Options(p: OptionProps) {
  return <>
    <Opt as="div" for="table" p={p} className="wide"><span className="cap"><T>轉成</T></span><div id="tformats" className="formats"></div></Opt>
    <Opt as="label" for="table" need="csvOut" p={p}><T>CSV 編碼</T><select id="tbom" defaultValue="1"><option value="1">UTF-8 加 BOM（Excel 開中文不亂碼）</option><option value="0">UTF-8 不加 BOM</option></select></Opt>
    <Opt as="div" for="md" p={p} className="wide"><span className="cap"><T>轉成</T></span><div id="mformats" className="formats"></div></Opt>
    <Opt as="div" for="font" p={p} className="wide"><span className="cap"><T>轉成</T></span><div id="ffmts" className="formats"></div></Opt>
  </>;
}
