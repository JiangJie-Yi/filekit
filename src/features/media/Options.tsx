// 這個功能在「設定」區的欄位。欄位的 id 也是程式讀值用的名字，改名要一起改。
import type { OptionProps } from '../../app/types';
import { Opt } from '../../app/Opt';
import { T, hint } from '../../i18n/T';

export function Options(p: OptionProps) {
  return <>
    <Opt as="div" for="vconv" p={p} className="wide"><span className="cap"><T>轉成</T></span><div id="vformats" className="formats"></div></Opt>
    <Opt as="label" for="vconv" p={p}><T>解析度</T><select id="vres" defaultValue="0"><option value="0">原尺寸</option><option value="1080">1080p</option><option value="720">720p</option><option value="480">480p</option><option value="360">360p</option></select></Opt>
    <Opt as="label" for="vconv" p={p}><T>畫質</T><select id="vqual" defaultValue="medium"><option value="low">較小檔案</option><option value="medium">標準</option><option value="high">高畫質</option></select></Opt>
    <Opt as="div" for="aconv" p={p} className="wide"><span className="cap"><T>轉成</T></span><div id="aformats" className="formats"></div></Opt>
    <Opt as="label" for="aconv" need="lossyAudio" p={p}><T>音質</T><select id="abit" defaultValue="192000"><option value="128000">128 kbps</option><option value="192000">192 kbps</option><option value="320000">320 kbps</option></select></Opt>
    <Opt as="label" for="gif" p={p}><T>寬度</T><select id="gwidth" defaultValue="480"><option value="320">320 px</option><option value="480">480 px</option><option value="640">640 px</option></select></Opt>
    <Opt as="label" for="gif" p={p}><T>每秒張數</T><select id="gfps" defaultValue="10"><option value="10">10</option><option value="15">15</option></select></Opt>
    <Opt as="label" for="frame" p={p}><T>存成</T><select id="fformat" defaultValue="png"><option value="png">PNG</option><option value="jpg">JPG</option></select></Opt>
    <Opt as="div" for="edit" need="editVideo" p={p} className="wide"><span className="cap"><T>畫面</T></span></Opt>
    <Opt as="label" for="edit" need="editVideo" p={p}><T>旋轉</T><select id="erotate"><option value="0">不旋轉</option><option value="90">向右轉 90°</option><option value="180">轉 180°</option><option value="270">向左轉 90°</option></select></Opt>
    <Opt as="label" for="edit" need="editVideo" p={p}><T>翻轉</T><select id="eflip"><option value="none">不翻轉</option><option value="h">左右翻轉</option><option value="v">上下翻轉</option></select></Opt>
    <Opt as="label" for="edit" need="editVideo" p={p}><T>裁切</T><select id="ecrop"><option value="none">不裁切</option><option value="custom">自訂（在預覽上框選）</option><option value="1:1">正方形 1:1</option><option value="16:9">橫式 16:9</option><option value="9:16">直式 9:16</option><option value="4:3">4:3</option></select></Opt>
    <Opt as="label" for="edit" need="editVideo" p={p} className="mrange"><T>亮度</T><output id="ebrightv">100%</output><input id="ebright" type="range" min="50" max="150" step="5" defaultValue="100" /></Opt>
    <Opt as="label" for="edit" need="editVideo" p={p} className="mrange"><T>對比</T><output id="econtrastv">100%</output><input id="econtrast" type="range" min="50" max="150" step="5" defaultValue="100" /></Opt>
    <Opt as="label" for="edit" need="editVideo" p={p} className="mrange"><T>飽和度</T><output id="esatv">100%</output><input id="esat" type="range" min="50" max="150" step="5" defaultValue="100" /></Opt>
    <Opt as="label" for="edit" need="editVideo" p={p}><T>文字</T><input id="etext" type="text" autoComplete="off" placeholder={hint('可不填')} /></Opt>
    <Opt as="label" for="edit" need="editVideo" p={p}><T>文字位置</T><select id="etextpos"><option value="bc">下方中間</option><option value="tc">上方中間</option><option value="mc">正中間</option><option value="tl">左上</option><option value="tr">右上</option><option value="bl">左下</option><option value="br">右下</option></select></Opt>
    <Opt as="label" for="edit" need="editVideo" p={p}><T>文字大小</T><select id="etextsize" defaultValue="m"><option value="s">小</option><option value="m">中</option><option value="l">大</option></select></Opt>
    <Opt as="div" for="edit" p={p} className="wide"><span className="cap"><T>聲音</T></span></Opt>
    <Opt as="label" for="edit" need="editVolume" p={p}><T>音量</T><select id="evol" defaultValue="1"><option value="0">靜音（去掉聲音）</option><option value="0.5">50%</option><option value="1">100%（原本）</option><option value="1.5">150%</option><option value="2">200%</option><option value="3">300%</option></select></Opt>
    <Opt as="label" for="edit" p={p} className="mcheck"><input id="enorm" type="checkbox" /><T>自動音量平衡</T></Opt>
    <Opt as="label" for="edit" p={p}><T>淡入</T><select id="efadein" defaultValue="0"><option value="0">無</option><option value="0.5">0.5 秒</option><option value="1">1 秒</option><option value="2">2 秒</option><option value="3">3 秒</option><option value="5">5 秒</option></select></Opt>
    <Opt as="label" for="edit" p={p}><T>淡出</T><select id="efadeout" defaultValue="0"><option value="0">無</option><option value="0.5">0.5 秒</option><option value="1">1 秒</option><option value="2">2 秒</option><option value="3">3 秒</option><option value="5">5 秒</option></select></Opt>
    <Opt as="label" for="edit" need="editMusic" p={p}><T>換配樂</T><select id="emusic"><option value="">不換</option></select></Opt>
    <Opt as="div" for="edit" p={p} className="wide"><span className="cap"><T>時間</T></span></Opt>
    <Opt as="label" for="edit" p={p}><T>範圍</T><select id="erange"><option value="whole">整段</option><option value="keep">只留起點到終點</option><option value="cut">刪掉起點到終點</option></select></Opt>
    <Opt as="label" for="edit" p={p}><T>速度</T><select id="espeed" defaultValue="1"><option value="0.5">0.5×</option><option value="0.75">0.75×</option><option value="1">1×（原速）</option><option value="1.25">1.25×</option><option value="1.5">1.5×</option><option value="2">2×</option></select></Opt>
    <Opt as="label" for="edit" need="editMulti" p={p}><T>多個檔案</T><select id="ejoin"><option value="join">依清單順序接成一個</option><option value="each">每個檔案各自輸出</option></select></Opt>
  </>;
}
