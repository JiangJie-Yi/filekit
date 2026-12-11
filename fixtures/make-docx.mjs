// 測試用 Word 文件：封面（首頁不同）、頁首頁尾頁碼、清單、長表格、圖片、橫式節。
import * as D from 'docx';
export async function sampleDocx(png) {
  const P = (text, o = {}) => new D.Paragraph({ text, ...o });
  const long = '這是一段用來測試自動換行與分頁的中文內文，裡面夾雜 English words 和數字 12345，確認排版正確。'.repeat(4);
  const pageNo = () => new D.Footer({ children: [new D.Paragraph({ alignment: 'center', children: [new D.TextRun({ children: ['第 ', D.PageNumber.CURRENT, ' 頁，共 ', D.PageNumber.TOTAL_PAGES, ' 頁'] })] })] });
  const header = () => new D.Header({ children: [P('內頁頁首')] });
  const cell = (t, o = {}) => new D.TableCell({ children: [P(t)], width: { size: 3000, type: 'dxa' }, ...o });
  const doc = new D.Document({
    styles: { default: { document: { run: { font: { ascii: 'Calibri', hAnsi: 'Calibri', eastAsia: '微軟正黑體' }, size: 24 }, paragraph: { spacing: { after: 160 } } } } },
    numbering: { config: [{ reference: 'n', levels: [{ level: 0, format: 'decimal', text: '%1.', alignment: 'left', style: { paragraph: { indent: { left: 720, hanging: 360 } } } }] }] },
    sections: [{
      properties: { titlePage: true, page: { size: { width: 11906, height: 16838 } } },
      headers: { first: new D.Header({ children: [P('封面頁首')] }), default: header() }, footers: { first: new D.Footer({ children: [P('')] }), default: pageNo() },
      children: [
        P('年度報告', { heading: 'Title', alignment: 'center' }), new D.Paragraph({ children: [new D.PageBreak()] }),
        P('第一章 緒論', { heading: 'Heading1' }), ...Array.from({ length: 9 }, () => P(long)),
        ...[1, 2, 3].map(i => P(`清單項目${i}`, { numbering: { reference: 'n', level: 0 } })),
        new D.Paragraph({ tabStops: [{ type: 'right', position: 9000 }], children: [new D.TextRun({ children: ['左邊', new D.Tab(), '右邊'] })] }),
        new D.Paragraph({ alignment: 'center', children: [new D.ImageRun({ type: 'png', data: png, transformation: { width: 300, height: 150 } })] }),
        new D.Table({ width: { size: 9000, type: 'dxa' }, columnWidths: [3000, 3000, 3000], rows: [
          new D.TableRow({ children: [cell('合併標題', { columnSpan: 2 }), cell('金額')] }),
          ...Array.from({ length: 30 }, (_, i) => new D.TableRow({ children: [cell(`項目${i + 1}`), cell('說明文字'), cell(`${(i + 1) * 100}`)] }))] }),
        P('表格後的文字'),
      ],
    }, {
      properties: { page: { size: { width: 11906, height: 16838, orientation: 'landscape' } } }, headers: { default: header() }, footers: { default: pageNo() },
      children: [P('橫式頁面'), P('清單接續4', { numbering: { reference: 'n', level: 0 } })],
    }],
  });
  return D.Packer.toBuffer(doc);
}
