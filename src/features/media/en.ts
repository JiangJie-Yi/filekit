// 這個功能的介面文字：中文 → 英文（畫面上中英並列）
import type { Dictionary } from '../../i18n/i18n';

export const dictionary: Dictionary[] = [
  // 影音轉換
  {
    words: {
    '影片轉檔／壓縮': 'Convert video', 'MP4、WebM、MOV 互轉，也能縮小檔案': 'MP4, WebM, MOV; make files smaller',
    '轉成音檔': 'To audio', '取出影片的聲音，或音檔互轉': 'Extract sound from video, or convert audio',
    '剪一段': 'Trim', '只保留起點到終點這一段，格式不變': 'Keep only the part between start and end, same format',
    '轉成 GIF': 'To GIF', '把影片的一段做成會動的 GIF': 'Turn part of a video into an animated GIF',
    '擷取畫面': 'Grab frame', '把目前播放的畫面存成圖片': 'Save the current frame as an image',
    '開始剪輯': 'Trim',
    '原尺寸': 'Original size', '音質': 'Audio quality', '寬度': 'Width', '每秒張數': 'Frames per second', '存成': 'Save as',
    '在預覽區設定起點與終點；沒設定就是從頭到尾。每個檔案可以各自設定。': 'Set start and end in the preview; without them the whole file is kept. Each file has its own.',
    '在預覽區設定起點與終點；沒設定就取前 10 秒，最長 30 秒。': 'Set start and end in the preview; without them the first 10 seconds are used, 30 at most.',
    '在預覽區把影片停在想要的畫面，再按「擷取畫面」。': 'Pause the video on the frame you want in the preview, then click “Grab frame”.',
    '起點': 'Start', '終點': 'End', '設為目前位置': 'Set to current', '清除起訖': 'Clear start / end',
    '無法讀取，檔案可能損壞或格式不支援': 'Can’t read: the file may be damaged or in an unsupported format',
    '瀏覽器無法編成這個格式': 'The browser can’t encode this format', '瀏覽器無法解開這個檔案的編碼': 'The browser can’t decode this file',
    '這個檔案無法轉成這個格式': 'This file can’t be converted to this format', '這個檔案沒有影像': 'This file has no video',
    '這個時間點沒有畫面': 'No frame at this time', '無法存成圖片': 'Can’t save as an image',
    '瀏覽器無法播放這個檔案': 'The browser can’t play this file',
    },
    patterns: [
    [/^轉換中 (\d+)%$/, m => `Converting ${m[1]}%`],
    [/^目前位置 (.+)$/, m => `Current position ${m[1]}`],
    [/^(.+) 的時間格式不對，請寫成 1:05\.5 或 65\.5 這樣$/, m => `${m[1]}: invalid time, write it like 1:05.5 or 65.5`],
    [/^(.+) 的起點超過影片長度 (.+)$/, m => `${m[1]}: the start is past the end (${m[2]})`],
    [/^(.+) 的終點要在起點之後$/, m => `${m[1]}: the end must be after the start`],
    [/^(.+) 沒設終點，只取 (\d+) 秒$/, m => `${m[1]}: no end set, using ${m[2]} seconds`],
    [/^(.+) 超過 (\d+) 秒，只取前 (\d+) 秒$/, m => `${m[1]} is longer than ${m[2]} seconds; only the first ${m[3]} are used`],
    [/^(.+) 沒有設定起點與終點，保留整段$/, m => `${m[1]}: no start or end set, kept the whole file`],
    [/^(.+) 的聲音無法轉成這個格式，輸出沒有聲音$/, m => `${m[1]}: the sound can’t be converted to this format; the output is silent`],
    ],
  },
  // 影音編輯
  {
    words: {
    '影音編輯': 'Edit video / audio', '開始編輯': 'Edit',
    '裁切、旋轉、調色、加字幕；音量、淡入淡出、配樂；刪一段、接起來、變速': 'Crop, rotate, color, captions; volume, fades, music; cut, join, speed',
    '起點與終點在預覽區設定，也可以在波形上拖曳；多個檔案用 ↑↓ 排好順序就能接成一個。': 'Set start and end in the preview, or drag on the waveform; order several files with ↑↓ to join them into one.',
    '畫面': 'Picture', '聲音': 'Sound', '時間': 'Time',
    '翻轉': 'Flip', '不翻轉': 'No flip', '左右翻轉': 'Flip horizontally', '上下翻轉': 'Flip vertically',
    '裁切': 'Crop', '不裁切': 'No crop', '自訂（在預覽上框選）': 'Custom (draw on the preview)', '正方形 1:1': 'Square 1:1', '橫式 16:9': 'Landscape 16:9', '直式 9:16': 'Portrait 9:16',
    '亮度': 'Brightness', '對比': 'Contrast', '飽和度': 'Saturation',
    '文字': 'Text', '可不填': 'optional', '文字位置': 'Text position', '文字大小': 'Text size',
    '下方中間': 'Bottom center', '上方中間': 'Top center', '正中間': 'Center', '左上': 'Top left', '右上': 'Top right', '左下': 'Bottom left', '右下': 'Bottom right',
    '小': 'Small', '中': 'Medium', '大': 'Large',
    '音量': 'Volume', '靜音（去掉聲音）': 'Mute (remove sound)', '100%（原本）': '100% (original)', '自動音量平衡': 'Auto level',
    '淡入': 'Fade in', '淡出': 'Fade out', '換配樂': 'Replace music', '不換': 'Keep original',
    '範圍': 'Range', '整段': 'Whole file', '只留起點到終點': 'Keep start to end', '刪掉起點到終點': 'Delete start to end',
    '速度': 'Speed', '1×（原速）': '1× (normal)', '多個檔案': 'Several files', '依清單順序接成一個': 'Join in list order', '每個檔案各自輸出': 'One output per file',
    '框選裁切範圍': 'Draw crop area',
    '還沒在預覽上框選裁切範圍，畫面不裁切': 'No crop area drawn on the preview yet; the picture is not cropped',
    '影片和音檔不能接在一起：要接的檔案請都用影片，或都用音檔（音檔可以選成配樂）': 'Videos and audio files can’t be joined: use only videos or only audio files (audio can be used as music)',
    '除了配樂，還要有影片或音檔': 'Add a video or audio file besides the music',
    '沒有可以輸出的片段': 'Nothing left to output', '沒有畫面也沒有聲音可以輸出': 'No picture or sound to output', '配樂檔沒有聲音': 'The music file has no sound',
    },
    patterns: [
    [/^(\d+(?:\.\d+)?) 秒$/, m => `${m[1]} s`],
    [/^(.+) 還沒設定起點與終點$/, m => `${m[1]}: start and end aren’t set yet`],
    [/^(.+) 刪掉這段之後就沒有內容了$/, m => `${m[1]}: nothing is left after deleting this part`],
    ],
  },
];
