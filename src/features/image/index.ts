// 圖片工具：縮小、裁切／旋轉、轉格式（含 HEIC、AVIF）、去除照片資料、浮水印，與輕量的圖片編輯器。
import { IMAGE_ACTIONS, IMAGE_TIPS, imageKind, isRawImage, loadRawImage, measureImage, showImage, imagePreviewStale, imageJobs, imageNeeds, imageLabel, setupImageOptions } from './image-tools';
import { el } from '../../shared/dom';
import { clearPreview } from '../../shared/preview';
import type { Feature } from '../../app/types';
import { Options } from './Options';

export const image: Feature = {
  id: 'image',
  kind: f => imageKind(f) ? 'image' : null,
  actions: IMAGE_ACTIONS,
  tips: () => IMAGE_TIPS,
  needs: () => imageNeeds(),
  // 只有 HEIC、TIFF 這類瀏覽器打不開的圖片時，多半是要轉格式
  guess: ({ items, ok }) => ok.includes('iconv') && items.some(isRawImage) && items.every(it => it.error || isRawImage(it)) ? 'iconv' : null,
  jobs: imageJobs,
  outLabel: imageLabel,
  load: (it, { done, redraw }) => {
    if (isRawImage(it)) { loadRawImage(it, done); return true; }
    if (it.kind !== 'image') return false;
    it.url = URL.createObjectURL(it.file);
    const img = el('img', { src: it.url, alt: '' });
    img.onerror = () => { it.kind = 'other'; it.thumb = null; redraw(); };
    it.thumb = img;
    measureImage(it, redraw);
    return true;
  },
  preview: (it, { meta, action, hooks }) => {
    if (it.kind !== 'image') return false;
    if (it.error || it.loading) clearPreview(it.error ?? '讀取中…');
    else showImage(it, meta, action, hooks);
    return true;
  },
  // 裁切時預覽要有裁切框；換成別的動作就拿掉
  previewStale: ({ to, selected }) => selected?.kind === 'image' && imagePreviewStale(to),
  Options,
  setup: setupImageOptions,
};
