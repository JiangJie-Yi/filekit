// PDF 進階：壓縮、加密碼、移除密碼、浮水印、頁碼、簽名、取出圖片、填表單、文字辨識。
import { PDF_ACTIONS, PDF_TIPS, pdfPane, pdfPaneChanged, pdfJobs, pdfNeeds, pdfLabel, setupPdfOptions } from './pdf-ui';
import type { Feature } from '../../app/types';
import { Options } from './Options';

export const pdf: Feature = {
  id: 'pdf',
  actions: PDF_ACTIONS,
  tips: () => PDF_TIPS,
  needs: () => pdfNeeds(),
  jobs: pdfJobs,
  outLabel: pdfLabel,
  // 簽名、填表單：預覽區換成操作畫面
  preview: (it, { meta, action }) => it.kind === 'pdf' && pdfPane(it, action, meta),
  previewStale: ({ from, to }) => pdfPaneChanged(from, to),
  Options,
  setup: setupPdfOptions,
};
