import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import * as XLSX from 'xlsx';

let vite, S, P, existing = [];
before(async () => {
  vite = await createServer({
    configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error',
    resolve: { alias: [
      { find: '@/api/base44Client', replacement: '/tests/base44.stub.js' },
      { find: '@', replacement: new URL('../src', import.meta.url).pathname },
    ] },
  });
  S = await vite.ssrLoadModule('/src/lib/sheetStatement.js');
  P = await vite.ssrLoadModule('/src/lib/importPipeline.js');
  (await vite.ssrLoadModule('/tests/base44.stub.js')).setExisting(() => existing);
});
after(() => vite.close());

const xlsx = (rows, type = 'xlsx') => {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), 'א');
  return new Uint8Array(XLSX.write(wb, { type: 'array', bookType: type }));
};
const opts = { identity: '1', fileName: 'f', hash: 'h2' };
const run = async (bytes) => P.buildRows(await S.readSheetBytes(bytes), opts);

test('חשבון בנק עם חובה וזכות, xlsx ו-xls', async () => {
  for (const t of ['xlsx', 'biff8']) {
    existing = [];
    const { rows } = await run(xlsx([['תנועות בחשבון'], [],
      ['תאריך', 'תאריך ערך', 'תיאור', 'אסמכתא', 'בחובה', 'בזכות', 'היתרה בש"ח'],
      ['05/12/2026', '05/12/2026', 'שופרסל', 111, 250.5, 0, 1000],
      [46365, 46365, 'משכורת', 222, '', 8000, 9000]], t));
    assert.deepEqual(rows.map((r) => [r.date, r.type, r.amount]), [['2026-12-05', 'expense', 250.5], ['2026-12-09', 'income', 8000]]);
  }
});
test('פירוט אשראי: חיוב, זיכוי, ודולרים בלי סכום חיוב', async () => {
  existing = [];
  const { rows, summaryDropped } = await run(xlsx([
    ['תאריך עסקה', 'שם בית העסק', 'סכום עסקה', 'מטבע עסקה', 'סכום חיוב', "מס' שובר"],
    ['01.12.26', 'רמי לוי', 100, '₪', 100, 1], ['02.12.26', 'רמי לוי', -30, '₪', -30, 2],
    ['03.12.26', 'SHOP', 20, '$', '', 3], ['', 'סה"כ', '', '', 70, '']]));
  assert.deepEqual(rows.map((r) => r.amount), [100, -30]);
  assert.equal(summaryDropped, 2);
});
test('עמודת זכות/חובה עם יתרה', async () => {
  existing = [];
  const { rows } = await run(xlsx([['תאריך', 'תיאור התנועה', '₪ זכות/חובה', '₪ יתרה'], ['1/12/2026', 'שופרסל', -40, 5], ['2/12/2026', 'משכורת', 900, 905]]));
  assert.deepEqual(rows.map((r) => [r.type, r.amount]), [['expense', 40], ['income', 900]]);
});
test('CSV בקידוד Windows-1255, ויום לפני חודש', async () => {
  existing = [];
  const enc = (s) => Uint8Array.from([...s].map((c) => { const n = c.charCodeAt(0); return n >= 0x5d0 && n <= 0x5ea ? n - 0x5d0 + 0xe0 : n; }));
  const { rows } = await run(enc('תאריך,תיאור,סכום,אסמכתא\r\n03/12/2026,שופרסל,"1,150.00",7\r\n'));
  assert.deepEqual([rows[0].date, rows[0].description, rows[0].amount], ['2026-12-03', 'שופרסל', 1150]);
});
test('קובץ xls שהוא בעצם טבלת HTML', async () => {
  existing = [];
  const { rows } = await run(new TextEncoder().encode('<html><table><tr><td>תאריך</td><td>תיאור</td><td>סכום</td></tr><tr><td>03/12/2026</td><td>שופרסל</td><td>55.20</td></tr></table></html>'));
  assert.deepEqual([rows[0].date, rows[0].amount], ['2026-12-03', 55.2]);
});
test('תבנית כספית שלהורדה', async () => {
  existing = [];
  const { rows } = await run(new TextEncoder().encode('\ufeffתאריך,תיאור,סכום,אסמכתא\n2026-07-12,קניות ברמי לוי,150,\n2026-07-11,העברת משכורת,8000,\n'));
  assert.deepEqual(rows.map((r) => [r.date, r.type, r.amount]), [['2026-07-12', 'expense', 150], ['2026-07-11', 'income', 8000]]);
});
test('אסמכתא חוזרת אינה כפילות, אותה עסקה כן', async () => {
  existing = [{ reference: '99', date: '2026-12-01', amount: 50, description: 'אחר' }];
  const { rows } = await run(xlsx([['תאריך', 'תיאור', 'סכום', 'אסמכתא'], ['1/12/2026', 'א', 50, 99], ['5/12/2026', 'ב', 70, 99]]));
  assert.deepEqual(rows.map((r) => !!r.skip), [true, false]);
});
test('מבנה לא מוכר עובר ל-AI', async () => {
  assert.equal(await S.readSheetBytes(xlsx([['שלום', 'עולם'], [1, 2]])), null);
});
