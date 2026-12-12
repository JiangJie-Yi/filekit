// 各功能的介面文字依序登記。順序有意義：同一個中文在兩個功能各有英文時，後登記的勝出。
import { addDictionary } from './i18n';
import { dictionary as media } from '../features/media/en';
import { dictionary as model3d } from '../features/model3d/en';
import { dictionary as pdf } from '../features/pdf/en';
import { dictionary as data } from '../features/data/en';
import { dictionary as image } from '../features/image/en';

for (const d of [media, model3d, pdf, data, image]) for (const part of d) addDictionary(part);
