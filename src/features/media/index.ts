// 影音：轉檔、轉音檔、剪輯、GIF、擷取畫面、影音編輯。
import { MEDIA_ACTIONS, MEDIA_TIPS, mediaKind, isMedia, loadMedia, showMedia, mediaJobs, mediaNeeds, mediaLabel, setupMediaOptions } from './media-ui';
import type { Feature } from '../../app/types';
import { Options } from './Options';

export const media: Feature = {
  id: 'media',
  kind: mediaKind,
  labels: { video: '影片', audio: '音訊' },
  // 影音編輯：多個檔案照清單順序接起來，所以清單可以排序
  actions: { ...MEDIA_ACTIONS, edit: { ...MEDIA_ACTIONS.edit, ordered: true } },
  tips: () => MEDIA_TIPS,
  needs: ({ fitting, action }) => mediaNeeds(fitting, action),
  guess: ({ kinds }) => !kinds.size ? null
    : [...kinds].every(k => k === 'video') ? 'vconv'
    : [...kinds].every(k => k === 'video' || k === 'audio') ? 'aconv' : null,
  jobs: mediaJobs,
  outLabel: mediaLabel,
  load: (it, { done }) => { if (!isMedia(it)) return false; loadMedia(it, done); return true; },
  preview: (it, { meta }) => { if (!isMedia(it)) return false; showMedia(it, meta); return true; },
  Options,
  setup: setupMediaOptions,
};
