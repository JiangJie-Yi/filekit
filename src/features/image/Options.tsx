// 這個功能在「設定」區的欄位。欄位的 id 也是程式讀值用的名字，改名要一起改。
import type { OptionProps } from '../../app/types';
import { Opt } from '../../app/Opt';
import { T, hint } from '../../i18n/T';

export function Options(p: OptionProps) {
  return <>
    <Opt as="label" for="resize" p={p}><T>縮放方式</T><select id="rmode" defaultValue="width"><option value="none">尺寸不變</option><option value="width">指定寬度</option><option value="long">指定長邊</option><option value="percent">百分比</option></select></Opt>
    <Opt as="label" for="resize" need="rpx" p={p}><T>像素（px）</T><input id="rpx" type="number" min="1" step="1" defaultValue="1920" autoComplete="off" /></Opt>
    <Opt as="label" for="resize" need="rpct" p={p}><T>百分比</T><select id="rpct" defaultValue="50"><option value="75">75%</option><option value="50">50%</option><option value="33">33%</option><option value="25">25%</option></select></Opt>
    <Opt as="label" for="resize" p={p}><T>存成</T><select id="rformat" defaultValue="same"><option value="same">同原檔</option><option value="jpg">JPG</option><option value="png">PNG</option><option value="webp">WebP</option></select></Opt>
    <Opt as="label" for="resize" need="rlossy" p={p}><T>畫質</T><select id="rqual" defaultValue="0.8"><option value="0.95">95%</option><option value="0.88">88%</option><option value="0.8">80%</option><option value="0.7">70%</option><option value="0.6">60%</option><option value="0.5">50%</option></select></Opt>
    <Opt as="label" for="resize" p={p}><T>目標大小（KB，可不填）</T><input id="rtarget" type="number" min="1" step="1" placeholder={hint('例如 500')} autoComplete="off" /></Opt>
    <Opt as="label" for="crop" p={p}><T>旋轉</T><select id="crot"><option value="0">不旋轉</option><option value="90">向右轉 90°</option><option value="180">轉 180°</option><option value="270">向左轉 90°</option></select></Opt>
    <Opt as="label" for="crop" p={p}><T>翻轉</T><select id="cflip"><option value="none">不翻轉</option><option value="h">水平翻轉</option><option value="v">垂直翻轉</option></select></Opt>
    <Opt as="div" for="iconv" p={p} className="wide"><span className="cap"><T>轉成</T></span><div id="iformats" className="formats"></div></Opt>
    <Opt as="label" for="iconv" need="ilossy" p={p}><T>畫質</T><select id="iqual" defaultValue="0.9"><option value="0.95">95%</option><option value="0.9">90%</option><option value="0.8">80%</option><option value="0.7">70%</option></select></Opt>
    <Opt as="label" for="wmark" p={p}><T>浮水印</T><select id="wtype" defaultValue="text"><option value="text">文字</option><option value="image">圖片</option></select></Opt>
    <Opt as="label" for="wmark" need="wtext" p={p}><T>文字</T><input id="wtext" type="text" autoComplete="off" placeholder={hint('例如 © 我的名字')} /></Opt>
    <Opt as="div" for="wmark" need="wimage" p={p} className="wpick"><span className="cap"><T>浮水印圖片</T></span><button id="wpick" type="button" className="small"><T>選擇圖片</T></button><span id="wname" className="wname"><T>還沒選擇</T></span><input id="wimg" type="file" accept="image/*" hidden /></Opt>
    <Opt as="label" for="wmark" p={p}><T>位置</T><select id="wpos" defaultValue="br"><option value="br">右下</option><option value="bl">左下</option><option value="tr">右上</option><option value="tl">左上</option><option value="mc">正中央</option><option value="tc">上方中間</option><option value="bc">下方中間</option><option value="tile">整面平鋪</option></select></Opt>
    <Opt as="label" for="wmark" p={p}><T>透明度</T><select id="wopac" defaultValue="0.5"><option value="1">不透明</option><option value="0.7">透明 30%</option><option value="0.5">透明 50%</option><option value="0.3">透明 70%</option><option value="0.15">透明 85%</option></select></Opt>
    <Opt as="label" for="wmark" p={p}><T>角度</T><select id="wangle" defaultValue="0"><option value="0">0°</option><option value="-30">-30°</option><option value="-45">-45°</option><option value="30">30°</option><option value="45">45°</option><option value="90">90°</option></select></Opt>
    <Opt as="label" for="wmark" p={p}><T>大小</T><select id="wsize" defaultValue="0.07"><option value="0.04">小</option><option value="0.07">中</option><option value="0.12">大</option></select></Opt>
    <Opt as="label" for="wmark" need="wtext" p={p}><T>顏色</T><select id="wcolor" defaultValue="#ffffff"><option value="#ffffff">白色</option><option value="#000000">黑色</option><option value="#808080">灰色</option><option value="#d0021b">紅色</option></select></Opt>
  </>;
}
