// 這個功能在「設定」區的欄位。欄位的 id 也是程式讀值用的名字，改名要一起改。
import type { OptionProps } from '../../app/types';
import { Opt } from '../../app/Opt';
import { T, hint } from '../../i18n/T';

export function Options(p: OptionProps) {
  return <>
    <Opt as="label" for="compress" p={p}><T>壓縮程度</T><select id="cmplevel" defaultValue="medium"><option value="light">輕度（畫質優先）</option><option value="medium">標準</option><option value="strong">強力（檔案最小）</option></select></Opt>
    <Opt as="label" for="protect" p={p}><T>開啟密碼</T><input id="ppass" type="password" autoComplete="new-password" /></Opt>
    <Opt as="label" for="protect" p={p}><T>權限密碼（可不填）</T><input id="powner" type="password" autoComplete="new-password" /></Opt>
    <Opt as="div" for="protect" p={p} className="wide checks"><span className="cap"><T>允許</T></span><label><input id="pprint" type="checkbox" defaultChecked /><T>列印</T></label><label><input id="pcopy" type="checkbox" defaultChecked /><T>複製文字</T></label><label><input id="pedit" type="checkbox" defaultChecked /><T>修改與註解</T></label></Opt>
    <Opt as="label" for="unprotect" p={p}><T>目前的密碼</T><input id="upass" type="password" autoComplete="off" placeholder={hint('解鎖時輸入過就不用再填')} /></Opt>
    <Opt as="label" for="watermark" p={p}><T>浮水印</T><select id="wmkind" defaultValue="text"><option value="text">文字</option><option value="image">圖片</option></select></Opt>
    <Opt as="label" for="watermark" need="wmText" p={p}><T>文字</T><input id="wmtext" type="text" autoComplete="off" defaultValue="機密 CONFIDENTIAL" /></Opt>
    <Opt as="label" for="watermark" need="wmImage" p={p}><T>圖片</T><input id="wmimg" type="file" accept="image/*" /></Opt>
    <Opt as="label" for="watermark" p={p}><T>位置</T><select id="wmpos" defaultValue="center"><option value="center">正中央</option><option value="tile">滿版重複</option><option value="tl">左上</option><option value="tr">右上</option><option value="bl">左下</option><option value="br">右下</option></select></Opt>
    <Opt as="label" for="watermark" p={p}><T>大小</T><select id="wmsize" defaultValue="m"><option value="s">小</option><option value="m">中</option><option value="l">大</option></select></Opt>
    <Opt as="label" for="watermark" p={p}><T>不透明度</T><select id="wmop" defaultValue="0.3"><option value="0.15">15%</option><option value="0.3">30%</option><option value="0.5">50%</option><option value="0.8">80%</option><option value="1">100%</option></select></Opt>
    <Opt as="label" for="watermark" p={p}><T>角度</T><select id="wmangle" defaultValue="45"><option value="0">水平</option><option value="30">30°</option><option value="45">45°</option><option value="90">直立 90°</option><option value="-45">-45°</option></select></Opt>
    <Opt as="label" for="watermark" need="wmText" p={p}><T>顏色</T><select id="wmcolor" defaultValue="gray"><option value="gray">灰</option><option value="red">紅</option><option value="blue">藍</option><option value="black">黑</option></select></Opt>
    <Opt as="label" for="pagenum" p={p}><T>格式</T><select id="pnfmt" defaultValue="n"><option value="n">1</option><option value="dash">- 1 -</option><option value="slash">1 / N</option><option value="zh">第 1 頁／共 N 頁</option><option value="en">Page 1 of N</option></select></Opt>
    <Opt as="label" for="pagenum" p={p}><T>位置</T><select id="pnpos" defaultValue="bc"><option value="bc">下方置中</option><option value="br">右下</option><option value="bl">左下</option><option value="tc">上方置中</option><option value="tr">右上</option><option value="tl">左上</option></select></Opt>
    <Opt as="label" for="pagenum" p={p}><T>起始頁碼</T><input id="pnstart" type="number" min="0" step="1" defaultValue="1" /></Opt>
    <Opt as="label" for="pagenum" p={p}><T>字級</T><select id="pnsize" defaultValue="11"><option value="9">小</option><option value="11">中</option><option value="14">大</option></select></Opt>
    <Opt as="div" for="form" p={p} className="wide checks"><label><input id="fflat" type="checkbox" /><T>攤平表單（存檔後欄位變成一般內容，不能再修改）</T></label></Opt>
    <Opt as="label" for="ocr" p={p}><T>語言</T><select id="ocrlang" defaultValue="chi_tra+eng"><option value="chi_tra+eng">中文＋英文</option><option value="chi_tra">中文</option><option value="eng">英文</option></select></Opt>
    <Opt as="div" for="ocr" p={p} className="wide checks"><label><input id="ocrtxt" type="checkbox" defaultChecked /><T>另存 TXT 文字檔</T></label></Opt>
  </>;
}
