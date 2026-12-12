// 百寶箱的所有功能。順序有意義：
// - 「要做什麼」的動作依這個順序排；
// - 認檔案種類、讀檔、預覽時，依這個順序問每個功能，第一個認得的負責。
// 新增功能：在 features/ 下開一個資料夾，匯出一個 Feature，再加進這裡。
import type { ActionDef, Feature } from './types';
import { convert } from '../features/convert';
import { pdf } from '../features/pdf';
import { image } from '../features/image';
import { media } from '../features/media';
import { model3d } from '../features/model3d';
import { data } from '../features/data';
import { archive } from '../features/archive';
import { office } from '../features/office';

export const FEATURES: Feature[] = [convert, pdf, image, media, model3d, data, archive, office];

/** 動作 → 定義（依功能順序） */
export const ACTIONS: Record<string, ActionDef> = Object.assign({}, ...FEATURES.map(f => f.actions ?? {}));
/** 動作 → 負責的功能 */
export const OWNER: Record<string, Feature> = Object.fromEntries(FEATURES.flatMap(f => Object.keys(f.actions ?? {}).map(a => [a, f])));
/** 檔案種類 → 清單上的縮圖文字 */
export const LABEL: Record<string, string> = Object.assign({}, ...FEATURES.map(f => f.labels ?? {}));
