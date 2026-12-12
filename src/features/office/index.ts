// Word／Excel：預覽區直接編輯；舊版 .doc／.xls 先轉成新版，也能存成新版。
import { openEditor } from './editor';
import { docToDocx, xlsToXlsx } from './legacy';
import { $, el, stem, uniqueNamer } from '../../shared/dom';
import { clearPreview } from '../../shared/preview';
import type { Feature, Item } from '../../app/types';

/** 舊版檔案：先轉成 .docx／.xlsx，之後就能預覽、編輯、轉 PDF */
async function loadLegacy(it: Item, done: () => void, redraw: () => void) {
  it.loading = true;
  try { it.file = await (it.kind === 'word' ? docToDocx : xlsToXlsx)(it.orig); }
  catch (e) { console.warn(e); it.error = (e as Error).message; }
  it.loading = false;
  if (it.gone) return;
  redraw();
  done();
}

export const office: Feature = {
  id: 'office',
  actions: {
    upgrade: { title: '轉成新版 Word／Excel', desc: '把舊版 .doc、.xls 存成 .docx、.xlsx', fits: it => !!it.legacy, go: '開始轉換' },
  },
  jobs: () => ({
    upgrade: async (list, out, notes) => {
      const name = uniqueNamer();
      for (const it of list) out.push([name(stem(it.file.name), it.kind === 'word' ? '.docx' : '.xlsx'), it.file]);
      if (list.some(it => it.kind === 'word')) notes.push('舊版 Word 只保留文字、段落與表格，字型、圖片等格式不會帶過去');
    },
  }),
  outLabel: action => action === 'upgrade' ? '新版' : undefined,
  load: (it, { done, redraw }) => {
    if (!it.legacy) return false;
    loadLegacy(it, done, redraw);
    return true;
  },
  preview: (it, { hooks, current }) => {
    if (it.kind !== 'word' && it.kind !== 'excel') return false;
    clearPreview('開啟中…');
    const pane = el('div', { className: 'ed-pane' });
    $('preview').replaceChildren(pane);
    openEditor(it, pane, () => hooks.changed()).catch(e => {
      console.warn(e);
      if (current()) $('preview').replaceChildren(el('p', { className: 'pv-empty bad', textContent: e.message }));
    });
    return true;
  },
};
