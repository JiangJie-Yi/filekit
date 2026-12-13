// 資料與小工具：表格互轉、Markdown、字型轉換、校驗碼、QR 碼（小工具在頁面下方）。
import { DATA_ACTIONS, DATA_TIPS, DATA_LABEL, dataKind, dataGuess, dataJobs, dataNeeds, dataLabel, setupDataOptions, showFont } from './data-ui';
import type { Feature } from '../../app/types';
import { Options } from './Options';
import { Tools } from './Tools';

export const data: Feature = {
  id: 'data',
  kind: dataKind,
  labels: DATA_LABEL,
  actions: DATA_ACTIONS,
  tips: () => DATA_TIPS,
  needs: () => dataNeeds(),
  guess: ({ kinds }) => dataGuess(kinds) || null,
  jobs: dataJobs,
  outLabel: dataLabel,
  preview: (it, { meta }) => { if (it.kind !== 'font') return false; showFont(it, meta); return true; },
  Options,
  Tools,
  setup: setupDataOptions,
};
