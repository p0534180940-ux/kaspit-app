// ייבוא קבצים גדולים בעזרת AI, רק כשהקריאה הישירה בדפדפן לא זיהתה את המבנה.
// גיליון: ה-AI מזהה רק את העמודות, והשורות עצמן נקראות בדפדפן.
// PDF: מחולק לקבוצות עמודים שנקראות במקביל, כדי לא לעבור את מגבלת הזמן של השרת.
import { base44 } from '@/api/base44Client';
import { parseAmount } from '@/lib/importRules';
import { parseSheetRows } from '@/lib/sheetStatement';

const PARALLEL = 4;

const ROWS_SCHEMA = {
  type: 'object',
  properties: {
    transactions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          date: { type: 'string', description: 'תאריך התנועה בפורמט YYYY-MM-DD' },
          description: { type: 'string', description: 'שם בית העסק או תיאור התנועה המלא' },
          amount: { type: 'string', description: 'הסכום בשקלים. זיכוי או ביטול בכרטיס אשראי: עם מינוס' },
          type: { type: 'string', enum: ['income', 'expense'], description: 'income לזכות או הפקדה בחשבון בנק, אחרת expense' },
          reference: { type: 'string', description: 'אסמכתא או מספר שובר, אם קיים' },
        },
        required: ['date', 'description', 'amount', 'type'],
      },
    },
  },
  required: ['transactions'],
};

const COL_KEYS = ['date', 'desc', 'amount', 'debit', 'credit', 'balance', 'ref'];
const COLS_SCHEMA = {
  type: 'object',
  properties: {
    first_row: { type: 'integer', description: 'מספר שורת התנועה הראשונה' },
    ...Object.fromEntries(COL_KEYS.map((k) => [k, { type: 'integer', description: 'מספר העמודה, או -1 אם אינה קיימת' }])),
  },
  required: ['first_row', ...COL_KEYS],
};

const PROMPT = 'חלץ את כל תנועות הבנק או האשראי מהעמודים המצורפים. אל תדלג על תנועות, אל תמציא נתונים, ואל תכלול שורות סיכום ויתרה.';

const ask = (prompt, schema, file_urls) =>
  base44.integrations.Core.InvokeLLM({ prompt, response_json_schema: schema, file_urls, fast: true });

export async function mapSheetColumns(sheets) {
  const rows = sheets.reduce((a, b) => (b.length > a.length ? b : a), []);
  if (rows.length < 2) return null;
  const sample = rows.slice(0, 40).map((r, i) => `${i}: ${r.map((v, c) => `[${c}] ${String(v).slice(0, 40)}`).join(' ')}`).join('\n');
  const m = await ask(
    `לפניך תחילת גיליון של תנועות בנק או אשראי. מספור השורות והעמודות מתחיל מ-0. זהה את העמודות: date תאריך התנועה, desc תיאור או בית עסק, amount סכום (אם יש עמודת סכום אחת), debit חובה, credit זכות, balance יתרה, ref אסמכתא.\n\n${sample}`,
    COLS_SCHEMA,
  );
  const cols = {};
  for (const k of COL_KEYS) if (Number.isInteger(m?.[k]) && m[k] >= 0) cols[k] = m[k];
  if (cols.date === undefined || cols.desc === undefined || !['amount', 'debit', 'credit'].some((k) => cols[k] !== undefined)) return null;
  return parseSheetRows([rows.slice(Math.max(0, m.first_row || 0))], cols);
}

async function pool(tasks, onDone) {
  const out = new Array(tasks.length);
  let next = 0;
  let done = 0;
  const worker = async () => {
    while (next < tasks.length) {
      const i = next++;
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          out[i] = { ok: true, value: await tasks[i].run() };
          break;
        } catch (e) {
          out[i] = { ok: false, error: e };
        }
      }
      onDone?.(++done, tasks.length);
    }
  };
  await Promise.all(Array.from({ length: Math.min(PARALLEL, tasks.length) }, worker));
  return out;
}

// אותה מוסכמה כמו בקריאה הישירה: הכנסה מועברת כסכום שלילי עם סוג income
const toRaw = (t) => {
  const n = parseAmount(t.amount);
  return n && t.type === 'income' ? { ...t, amount: -Math.abs(n) } : { ...t, amount: n };
};

// chunks: [{ from, to, text } | { from, to, images: () => Promise<url[]> }]
export async function extractChunks(chunks, onProgress) {
  const tasks = chunks.map((c) => ({
    run: async () => {
      const urls = c.images ? await c.images() : undefined;
      const r = await ask(c.text ? `${PROMPT}\n\n${c.text}` : PROMPT, ROWS_SCHEMA, urls);
      if (!Array.isArray(r?.transactions)) throw new Error('תשובה לא תקינה מהניתוח');
      return r.transactions.map(toRaw);
    },
  }));
  const res = await pool(tasks, onProgress);
  const failed = chunks.filter((_, i) => !res[i].ok);
  if (failed.length === chunks.length) throw res[0].error;
  return {
    raw: res.flatMap((r) => (r.ok ? r.value : [])),
    // עמודים שלא נקראו מוצגים למשתמש, כדי שלא ייחסרו תנועות בלי ידיעתו
    failedPages: failed.map((c) => (c.from === c.to ? `${c.from}` : `${c.from}-${c.to}`)),
  };
}
