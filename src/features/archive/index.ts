// 壓縮與解壓縮：打包成 ZIP／7z（可加密碼）；解開 ZIP、RAR、7z、DMG 等。
import { ARCHIVE, ARCHIVE_LIMIT, pack, unpack } from './archive';
import { $, el, stem, store, sizeText } from '../../shared/dom';
import type { Feature, Item, JobContext } from '../../app/types';
import { Options } from './Options';

const ZFORMATS: Record<string, string> = { zip: 'ZIP', '7z': '7z' };
const pick = { zformat: 'zip' };

const zip = ({ say }: JobContext) => async (list: Item[], out: [string, Blob][], notes: string[]) => {
  say('壓縮中…');
  const entries = list.flatMap(it => it.kind === 'folder' ? it.files : [{ file: it.orig ?? it.file, path: it.name }]);
  const name = ($('zname').value.trim() || '壓縮檔').replace(/[\\/:*?"<>|]/g, '_');
  const blob = await pack(entries, { format: pick.zformat, level: +$('zlevel').value, password: $('zpass').value, name });
  out.push([`${name}.${pick.zformat}`, blob]);
  notes.push(`原本 ${sizeText(entries.reduce((n, e) => n + e.file.size, 0))}`);
};

const unzip = ({ progress, showResults }: JobContext) => async (list: Item[]) => {
  showResults(await unpack(list.map(it => ({ file: it.file, path: it.name })), $('zpass').value, (i, n) => progress(i, n, '解壓縮中')));
  return 'done' as const;
};

export const archive: Feature = {
  id: 'archive',
  kind: f => ARCHIVE.test(f.name) ? 'archive' : null,
  labels: { archive: '壓縮檔' },
  actions: {
    zip: { title: '壓縮', desc: '打包成 ZIP 或 7z，可加密碼', fits: () => true, go: '開始壓縮', unstoppable: true, limit: ARCHIVE_LIMIT },
    unzip: { title: '解壓縮', desc: '解開 ZIP、RAR、7z、Mac 的 DMG 等壓縮檔', fits: it => it.kind === 'archive', go: '開始解壓縮', unstoppable: true, limit: ARCHIVE_LIMIT },
  },
  tips: () => ({
    zip: pick.zformat === 'zip' && $('zpass')?.value ? 'ZIP 加密使用 AES-256。Windows 內建的解壓縮打不開加密 ZIP，對方需要 7-Zip 或 WinRAR。' : 'RAR 是商業格式，只能解開不能製作；要更小的檔案請選 7z。',
    unzip: '分割壓縮檔（例如 part1.rar、part2.rar）請一次全部放進來。',
  }),
  jobs: ctx => ({ zip: zip(ctx), unzip: unzip(ctx) }),
  Options,
  setup: redraw => {
    const v = store('opt-zlevel');
    if (v !== null && [...$('zlevel').options].some(o => o.value === v)) $('zlevel').value = v;
    $('zlevel').addEventListener('change', () => { store('opt-zlevel', $('zlevel').value); redraw(); });
    $('zformats').replaceChildren(...Object.entries(ZFORMATS).map(([k, label]) => {
      const input = el('input', { type: 'radio', name: 'zformat', value: k, checked: k === pick.zformat });
      input.onchange = () => { pick.zformat = k; redraw(); };
      return el('label', {}, input, el('span', { textContent: label }));
    }));
    $('zpass').addEventListener('input', redraw);
    $('zname').addEventListener('input', () => { delete $('zname').dataset.auto; });
  },
  // 壓縮檔名稱沒改過的話，跟著清單第一個檔案
  sync: ({ items }) => {
    const box = $('zname');
    if (!box.value || box.dataset.auto) { box.value = items[0] ? stem(items[0].name) : ''; box.dataset.auto = '1'; }
  },
};
