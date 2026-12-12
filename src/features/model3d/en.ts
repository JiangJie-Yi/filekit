// 這個功能的介面文字：中文 → 英文（畫面上中英並列）
import type { Dictionary } from '../../i18n/i18n';

export const dictionary: Dictionary[] = [
  // 3D 模型
  {
    words: {
    '3D 格式互轉': 'Convert 3D', 'STL、OBJ、GLB／glTF、PLY、3MF 互轉；FBX 可讀入再轉出': 'STL, OBJ, GLB / glTF, PLY, 3MF; FBX can be read and converted',
    '3D 轉圖片': '3D to images', '正面、側面、上方、等角，存成 PNG 或放進 PDF': 'Front, side, top, isometric; save as PNG or PDF',
    '3D 縮放與單位換算': 'Scale 3D / units', '整體等比縮放，或 mm↔inch 換算，方便 3D 列印': 'Scale evenly or convert mm↔inch for 3D printing',
    'OBJ 的材質（MTL）與貼圖請跟模型一起放進來。FBX 只能讀入，不能輸出；尺寸照檔案記的單位換成 mm。': 'Add an OBJ’s materials (MTL) and textures together with the model. FBX can be read but not written; its sizes are converted to mm using the file’s units.',
    '尺寸以 mm 計算；STL、OBJ、PLY 本身沒有單位，換算只是把數字乘或除 25.4。': 'Sizes are in mm; STL, OBJ and PLY have no units, so converting just multiplies or divides by 25.4.',
    'STL 存成': 'STL type', '二進位（較小）': 'Binary (smaller)', '文字（ASCII）': 'Text (ASCII)',
    '縮放比例（%）': 'Scale (%)', '單位換算': 'Units', '不換算': 'No conversion',
    '角度': 'Views', '正面': 'Front', '側面': 'Side', '上方': 'Top', '等角': 'Isometric',
    '背景': 'Background', '白色': 'White', '透明': 'Transparent', '圖片大小': 'Image size',
    '檢視': 'View', '實體': 'Solid', '線框': 'Wireframe', '實體＋線框': 'Solid + wireframe', '淺色': 'Light', '深色': 'Dark',
    '背面標紅（檢查破面）': 'Back faces in red (find holes)',
    '模型的背面（內側或法線反了的面）畫成紅色，方便找破洞與翻面': 'Draw back faces (insides or flipped faces) in red to find holes and flipped faces',
    '線框照三角面畫：平面上的四邊形對角線已省略，曲面上的四邊形仍會多一條對角線。': 'The wireframe follows the triangles: diagonals of flat quads are hidden, but quads on curved surfaces still show one.',
    'PNG 圖片': 'PNG images', 'PDF（每個角度一頁）': 'PDF (one page per view)',
    '長 × 寬 × 高': 'L × W × H', '三角面': 'Triangles', '頂點': 'Vertices', '體積': 'Volume',
    '不是封閉模型，無法計算': 'Not a closed model; can’t compute', '重設視角': 'Reset view',
    '座標軸：X 紅、Y 綠、Z 藍（朝上）': 'Axes: X red, Y green, Z blue (up)',
    '不支援這種 3D 格式': 'Unsupported 3D format', '這個檔案裡沒有可以顯示的模型': 'No model to show in this file',
    '不支援輸出這種格式': 'Can’t write this format', '瀏覽器無法使用 3D 繪圖（WebGL）': 'The browser can’t draw 3D (WebGL)',
    '縮放比例要大於 0': 'The scale must be above 0', '請至少勾選一個角度': 'Pick at least one view',
    'PDF 的透明背景會以白色顯示': 'Transparent backgrounds show as white in PDF',
    },
    patterns: [
    [/^(\d+) 個三角面$/, m => `${m[1]} ${m[1] === '1' ? 'triangle' : 'triangles'}`],
    [/^缺少 (.+)$/, m => `missing ${m[1].replace(/、/g, ', ')}`],
    [/^格線每格 (.+) mm$/, m => `Grid: ${m[1]} mm per square`],
    [/^(\w+) 不存貼圖，只保留形狀$/, m => `${m[1]} has no textures; only the shape is kept`],
    ],
  },
];
