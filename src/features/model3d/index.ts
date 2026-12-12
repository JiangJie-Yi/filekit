// 3D 模型：預覽、格式互轉、轉圖片、縮放與單位換算。
import { MODEL_ACTIONS, MODEL_TIPS, modelKind, loadModel3d, showModel, modelJobs, modelNeeds, modelLabel, setupModelOptions } from './model3d-ui';
import type { Feature, Kind } from '../../app/types';
import { Options } from './Options';

export const model3d: Feature = {
  id: 'model3d',
  kind: f => modelKind(f) as Kind | null,
  labels: { model: '3D' },
  actions: MODEL_ACTIONS,
  tips: () => MODEL_TIPS,
  needs: () => modelNeeds(),
  // 模型連同貼圖一起放進來時，也是要處理模型
  guess: ({ kinds }) => kinds.has('model') ? 'm3conv' : null,
  jobs: modelJobs,
  outLabel: modelLabel,
  load: (it, { items, done }) => { if (it.kind !== 'model') return false; loadModel3d(it, items, done); return true; },
  preview: (it, { meta }) => { if (it.kind !== 'model') return false; showModel(it, meta); return true; },
  Options,
  setup: setupModelOptions,
};
