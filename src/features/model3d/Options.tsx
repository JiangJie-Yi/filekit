// 這個功能在「設定」區的欄位。欄位的 id 也是程式讀值用的名字，改名要一起改。
import type { OptionProps } from '../../app/types';
import { Opt } from '../../app/Opt';
import { T } from '../../i18n/T';

export function Options(p: OptionProps) {
  return <>
    <Opt as="div" for="m3conv m3size" p={p} className="wide"><span className="cap"><T>轉成</T></span><div id="m3formats" className="formats"></div></Opt>
    <Opt as="label" for="m3conv m3size" need="stlOut" p={p}><T>STL 存成</T><select id="m3stl" defaultValue="binary"><option value="binary">二進位（較小）</option><option value="ascii">文字（ASCII）</option></select></Opt>
    <Opt as="label" for="m3size" p={p}><T>縮放比例（%）</T><input id="m3scale" type="number" min="0.1" step="any" defaultValue="100" autoComplete="off" /></Opt>
    <Opt as="label" for="m3size" p={p}><T>單位換算</T><select id="m3unit" defaultValue="none"><option value="none">不換算</option><option value="mm2in">mm → inch</option><option value="in2mm">inch → mm</option></select></Opt>
    <Opt as="div" for="m3img" p={p} className="wide"><span className="cap"><T>角度</T></span><div id="m3views" className="formats m3views"></div></Opt>
    <Opt as="label" for="m3img" p={p}><T>背景</T><select id="m3bg" defaultValue="white"><option value="white">白色</option><option value="clear">透明</option></select></Opt>
    <Opt as="label" for="m3img" p={p}><T>圖片大小</T><select id="m3px" defaultValue="1024"><option value="512">512 px</option><option value="1024">1024 px</option><option value="2048">2048 px</option></select></Opt>
    <Opt as="label" for="m3img" p={p}><T>存成</T><select id="m3out" defaultValue="png"><option value="png">PNG 圖片</option><option value="pdf">PDF（每個角度一頁）</option></select></Opt>
  </>;
}
