// קריאת אקסל / CSV ישירות בדפדפן - בלי AI ובלי שרת.
// מזהה את שורת הכותרות של הבנקים וחברות האשראי. אם לא הצליח - מחזיר null, והמערכת עוברת לניתוח ה-AI.
import { parseAmount, parseDate } from './importRules';

const cell = (v) => String(v ?? '').replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim();
const head = (v) => cell(v).replace(/["'״׳₪]/g, '').replace(/\s*\/\s*/g, '/').replace(/\s+/g, ' ').trim().toLowerCase();

const HEAD = {
  date: (t) => /^(תאריך( ה?עסקה| ביצוע| ה?רכישה| ה?פעולה)?|date)$/.test(t),
  desc: (t) => /^(ה?תיאור.*|שם בית ה?עסק|בית ה?עסק|שם ה?עסק|אופי ה?תנועה|ה?פעולה|פרטים|description)$/.test(t),
  signed: (t) => /^(זכות\/חובה|חובה\/זכות)( ב?שח)?$/.test(t),
  amount: (t) => /^(ה?סכום( ה?חיוב)?( ב-?\s?(שח)?)?|סכום בשח|amount)$/.test(t),
  amountTx: (t) => /^(סכום ה?עסקה.*|סכום מקורי.*|סכום ה?רכישה)$/.test(t),
  currencyTx: (t) => /^(מטבע ה?עסקה.*|מטבע מקור.*|מטבע)$/.test(t),
  debit: (t) => /^(ב?חובה|משיכה|משיכות)( ב?שח)?$/.test(t),
  credit: (t) => /^(ב?זכות|הפקדה|הפקדות)( ב?שח)?$/.test(t),
  balance: (t) => /^ה?יתרה/.test(t),
  ref: (t) => /^(ה?אסמכתא.*|מס(פר)? ?שובר|שובר|מס(פר)? אישור|reference)$/.test(t),
  type: (t) => /^(סוג|סוג תנועה|type)$/.test(t),
};

function findHeader(row) {
  const cols = {};
  row.forEach((v, i) => {
    const t = head(v);
    if (!t) return;
    for (const [k, test] of Object.entries(HEAD)) {
      if (cols[k] === undefined && test(t)) { cols[k] = i; break; }
    }
  });
  const hasAmount = ['amount', 'signed', 'amountTx', 'debit', 'credit'].some((k) => cols[k] !== undefined);
  return cols.date !== undefined && cols.desc !== undefined && hasAmount ? cols : null;
}

const isShekel = (t) => !t || /₪|ש"?״?ח|שקל|ils|nis/i.test(t);

function readRow(row, cols) {
  const at = (k) => (cols[k] === undefined ? '' : row[cols[k]] ?? '');
  const num = (k) => parseAmount(at(k)) || 0;
  const base = { date: cell(at('date')), description: cell(at('desc')), reference: cell(at('ref')), type: cell(at('type')) || undefined };
  // אותה מוסכמה כמו בקריאת PDF: הוצאה בסכום חיובי, הכנסה כסכום שלילי עם סוג income
  const signed = (v) => (v < 0 ? { ...base, amount: -v, type: 'expense' } : { ...base, amount: -v, type: 'income' });

  const debit = num('debit');
  const credit = num('credit');
  if (debit) return debit < 0 ? { ...base, amount: debit, type: 'income' } : { ...base, amount: debit, type: 'expense' };
  if (credit) return { ...base, amount: -Math.abs(credit), type: 'income' };
  if (num('signed')) return signed(num('signed'));
  if (num('amount')) return cols.balance !== undefined && !base.type ? signed(num('amount')) : { ...base, amount: num('amount') };
  // אין סכום חיוב: משתמשים בסכום העסקה רק אם הוא בשקלים, כדי שדולרים לא ייקלטו כשקלים
  const raw = cell(at('amountTx'));
  if (num('amountTx') && isShekel(cell(at('currencyTx'))) && !/[$€£]/.test(raw)) return { ...base, amount: num('amountTx') };
  return { ...base, amount: '' };
}

export function parseSheetRows(sheets) {
  const out = [];
  let candidates = 0;
  let good = 0;
  for (const rows of sheets) {
    let cols = null;
    for (const row of rows) {
      const h = findHeader(row);
      if (h) { cols = h; continue; }
      if (!cols) continue;
      const r = readRow(row, cols);
      const hasDate = !!parseDate(r.date);
      if (!hasDate && !r.amount) continue; // שורה ריקה, כותרת ביניים או הערה
      if (hasDate) {
        candidates++;
        if (r.description) good++;
      }
      out.push(r);
    }
  }
  if (!good || good < candidates * 0.8) return null;
  return out;
}

// קובצי בנק בעברית מגיעים לעתים בקידוד Windows-1255 או UTF-16, ולא ב-UTF-8
export function decodeText(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1255').decode(bytes);
  }
}

export async function readSheetBytes(bytes) {
  const XLSX = await import('xlsx');
  // אקסל אמיתי מתחיל ב-PK (xlsx) או D0CF (xls). כל השאר הוא טקסט: CSV, או טבלת HTML עם סיומת xls
  const binary = (bytes[0] === 0x50 && bytes[1] === 0x4b) || (bytes[0] === 0xd0 && bytes[1] === 0xcf);
  const wb = binary
    ? XLSX.read(bytes, { type: 'array' })
    : XLSX.read(decodeText(bytes), { type: 'string', raw: true });
  const sheets = wb.SheetNames.map((n) => XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: '' }));
  return parseSheetRows(sheets);
}

export async function readSheetStatement(file) {
  try {
    return await readSheetBytes(new Uint8Array(await file.arrayBuffer()));
  } catch (e) {
    console.warn('קריאת הגיליון בדפדפן נכשלה, עוברים ל-AI', e);
    return null;
  }
}
