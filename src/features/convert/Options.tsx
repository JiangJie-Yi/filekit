// 這個功能在「設定」區的欄位。欄位的 id 也是程式讀值用的名字，改名要一起改。
import type { OptionProps } from '../../app/types';
import { Opt } from '../../app/Opt';
import { T } from '../../i18n/T';

export function Options(p: OptionProps) {
  return <>
    <Opt as="div" for="image" p={p} className="wide"><span className="cap"><T>轉成</T></span><div id="formats" className="formats"></div></Opt>
    <Opt as="label" for="image" need="raster" p={p}><T>解析度</T><select id="dpi" defaultValue="150"><option value="96">96 DPI（螢幕）</option><option value="150">150 DPI（一般）</option><option value="200">200 DPI（清晰）</option><option value="300">300 DPI（列印）</option></select></Opt>
    <Opt as="label" for="image" need="lossy" p={p}><T>畫質</T><select id="quality" defaultValue="0.88"><option value="0.7">較小檔案</option><option value="0.88">標準</option><option value="0.96">高畫質</option></select></Opt>
    <Opt as="label" for="pdf" p={p}><T>輸出</T><select id="split"><option value="merge">合併成一個 PDF</option><option value="each">每個檔案各一個</option><option value="page">每頁拆成一個檔案</option></select></Opt>
    <Opt as="label" for="pdf" p={p}><T>旋轉</T><select id="rotate"><option value="0">不旋轉</option><option value="90">向右轉 90°</option><option value="180">轉 180°</option><option value="270">向左轉 90°</option></select></Opt>
    <Opt as="label" for="pdf" need="sized" p={p}><T>頁面大小</T><select id="size"><option value="a4">統一 A4（自動直橫）</option><option value="width">統一寬度（保留比例）</option><option value="orig">保持原尺寸</option></select></Opt>
    <Opt as="label" for="pdf" need="pictures" p={p}><T>邊界</T><select id="margin" defaultValue="10"><option value="0">無</option><option value="10">10 mm</option><option value="20">20 mm</option></select></Opt>
  </>;
}
