// סקירה שבועית, "מה עוד צפוי?" וקופות — בשיחה נכנסת ובחישובים המשותפים. משפחה בדויה בלבד.
import handler from '../functions/tlivrWebhook/entry.ts';
import { store } from './b44.stub.ts';
import {
  weekStart, suggestMonthly, envelopeMonth, planPatch, setAsidePatch, monthsLeft, hebrewYearLabel,
  hebrewMonthStart, sortUpcoming, monthlyTopic, reviewCategories, weeklyTransactions,
} from '../functions/_shared/planning.js';

const eq = (a: unknown, b: unknown, m = '') => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${m} got ${JSON.stringify(a)} want ${JSON.stringify(b)}`); };
const has = (s: string, x: string) => { if (!s.includes(x)) throw new Error(`"${x}" missing in: ${s}`); };
const lacks = (s: string, x: string) => { if (s.includes(x)) throw new Error(`"${x}" should not be in: ${s}`); };

class Call {
  p: Record<string, string>;
  last: any; text = '';
  constructor(phone: string, id = crypto.randomUUID()) { this.p = { key: 'k', PBXphone: phone, PBXcallId: id }; }
  async go(extra: Record<string, string> = {}) {
    Object.assign(this.p, extra);
    const r = await (handler as any)(new Request('http://x/?' + new URLSearchParams(this.p)));
    const mods = [await r.json()].flat();
    this.last = mods.at(-1);
    this.text = mods.flatMap((m: any) => m.files || []).map((f: any) => f.text ?? '').join(' ');
    if (this.text.includes('שגיאה טכנית')) throw new Error('technical error');
    return this;
  }
  async key(v: string) {
    if (this.last.type === 'simpleMenu' && v !== 'ERROR' && !this.last.enabledKeys.split(',').includes(v)) throw new Error(`key ${v} not enabled: ${this.text}`);
    return await this.go({ [this.last.name]: v });
  }
  async keys(...vs: string[]) { for (const v of vs) await this.key(v); return this; }
}

const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
const settingsOf = (phone: string) => (store.UserSettings || []).find((s) => s.owner_id === phone);

// משפחה בדויה: כניסה ישירה לכספית ומתגים לפי הצורך
async function family(phone: string, features: Record<string, boolean> = {}, weekly: any = {}) {
  await new Call(phone).go();
  const s = settingsOf(phone)!;
  Object.assign(s, { direct_phones: [phone], features, weekly });
  return s;
}

Deno.test('flags off: the line behaves exactly as before', async () => {
  await family('0541000001');
  const c = await new Call('0541000001').go();
  has(c.text, 'ברוכים הבאים לכספית');
  await c.key('5');
  eq(c.last.enabledKeys, '1,2,3,4,5,6,7,*');
  lacks(c.text, 'הסקירה השבועית');
});

Deno.test('weekly review: offered once a week, plays what was recorded, saves only after readback', async () => {
  const phone = '0541000002';
  await family(phone, { weekly_review: true }, { categories: ['food', 'fuel'] });
  (store.Transaction ||= []).push({ id: 'f1', owner_id: phone, type: 'expense', category: 'food', amount: 100, date: today, status: 'confirmed' });

  const id = crypto.randomUUID();
  const c = await new Call(phone, id).go();
  has(c.text, 'הסקירה השבועית');
  await c.key('1');
  has(c.text, 'נרשמו מיום ראשון 100 שקלים');
  await c.key('8'); has(c.text, 'בקטגוריית מזון');           // שמיעה חוזרת
  await c.key('1'); eq(c.last.type, 'getDTMF');
  await c.key('50');
  has(c.text, 'דלק');
  await c.key('0');
  has(c.text, '50 שקלים בקטגוריית מזון'); lacks(c.text, 'בקטגוריית דלק,');
  eq((store.Transaction || []).filter((t) => String(t.reference || '').startsWith('weekly:')).length, 0, 'nothing saved before confirm');
  await c.key('1');
  has(c.text, 'נשמרו 50 שקלים');
  const added = store.Transaction.filter((t) => t.reference === `weekly:${id}:food`);
  eq(added.length, 1); eq(added[0].amount, 50); eq(added[0].category, 'food');
  eq(store.WeeklyCheckin.filter((w) => w.owner_id === phone).length, 1);

  // אותה סקירה שנשלחת שוב (למשל אחרי ניתוק) לא נשמרת פעמיים
  const again = await new Call(phone, id).go();
  lacks(again.text, 'הסקירה השבועית שלכם');                    // כבר נעשתה השבוע
  await again.keys('5', '8', '1', '50', '0', '1');
  eq(store.Transaction.filter((t) => t.reference === `weekly:${id}:food`).length, 1);
});

Deno.test('weekly review: nothing to add is a valid answer, with no failure message', async () => {
  const phone = '0541000003';
  await family(phone, { weekly_review: true }, { categories: ['food'] });
  const c = await new Call(phone).go();
  await c.keys('1', '0');
  has(c.text, 'אישרתם שאין מה להוסיף');
  await c.key('1');
  has(c.text, 'נרשם שאין מה להוסיף');
  lacks(c.text, 'נכשל');
  eq(store.WeeklyCheckin.find((w) => w.owner_id === phone)?.nothing_to_add, true);
});

Deno.test('weekly review: key 9 stops right away without deleting data, and can be resumed', async () => {
  const phone = '0541000004';
  await family(phone, { weekly_review: true }, { categories: ['food'] });
  (store.Transaction ||= []).push({ id: 'f4', owner_id: phone, type: 'expense', category: 'food', amount: 30, date: today, status: 'confirmed' });
  const c = await new Call(phone).go();
  await c.keys('1', '9');
  has(c.text, 'הופסקו'); has(c.text, 'לא נמחקו');
  eq(settingsOf(phone)!.weekly.stopped, true);
  eq(store.Transaction.filter((t) => t.owner_id === phone).length, 1);
  const d = await new Call(phone).go();
  lacks(d.text, 'עוד לא עשיתם את הסקירה');
  await d.keys('5', '8'); has(d.text, 'לחידוש');
  await d.key('1'); has(d.text, 'בקטגוריית מזון');
  eq(settingsOf(phone)!.weekly.stopped, false);
});

Deno.test('monthly topic: upcoming expenses asked once a month, two sections at most', async () => {
  const phone = '0541000005';
  await family(phone, { weekly_review: true, upcoming: true }, { categories: ['food'] });
  const c = await new Call(phone).go();
  await c.keys('1', '0', '1');
  has(c.text, 'בנושא חגים');
  await c.keys('1', '3', '0');
  has(c.text, 'בנושא ביגוד ונעליים');
  await c.key('2');
  has(c.text, 'תודה ולהתראות');
  const rows = store.UpcomingExpense.filter((u) => u.owner_id === phone);
  eq(rows.length, 1); eq(rows[0].section, 'holidays'); eq(rows[0].amount, null); eq(rows[0].amount_unknown, true);
  if (!rows[0].heb_month || !rows[0].due_date) throw new Error('missing hebrew month');
  eq(monthlyTopic(settingsOf(phone), today), '', 'topic used for this month');
});

Deno.test('envelopes on the phone: suggestion, change, zero, and money set aside', async () => {
  const phone = '0541000006';
  await family(phone, { envelopes: true });
  const t = new Date(); const target = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 11, 1));
  (store.SavingsGoal ||= []).push({ id: 'g6', owner_id: phone, name: 'פסח', target_amount: 1200, saved_amount: 0, target_date: target.toISOString().slice(0, 10) });
  const c = await new Call(phone).go();
  await c.key('5'); await c.key('5');
  has(c.text, 'הונח בצד לא ידוע');
  await c.key('9');
  has(c.text, 'כספית רק רושמת, והכסף נשאר אצלכם'); has(c.text, 'ההצעה: 100 שקלים בחודש');
  await c.key('1');
  const ym = today.slice(0, 7);
  eq(store.SavingsGoal.find((g) => g.id === 'g6').months[ym].planned, 100);
  const d = await new Call(phone).go();
  await d.keys('5', '5', '1', '80');
  eq(store.SavingsGoal.find((g) => g.id === 'g6').months[ym].set_aside, 80);
  const e = await new Call(phone).go();
  await e.keys('5', '5', '9', '0');
  has(e.text, 'נרשם אפס');
  eq(store.SavingsGoal.find((g) => g.id === 'g6').months[ym].planned, 0);
});

Deno.test('planning helpers', () => {
  eq(weekStart('2026-12-31'), '2026-12-27');                 // חמישי → ראשון
  eq(weekStart('2026-12-27'), '2026-12-27');
  eq(monthsLeft('2027-03-15', '2026-12-31'), 4);
  eq(suggestMonthly({ target_amount: 1000, saved_amount: 1000, target_date: '2027-03-01' }, '2026-12-31').kind, 'done');
  eq(suggestMonthly({ target_amount: 1000, saved_amount: 200, target_date: '2026-11-01' }, '2026-12-31'), { kind: 'overdue', amount: 800, remaining: 800, months: 0 });
  eq(suggestMonthly({ target_amount: 1000, saved_amount: 200, target_date: '2027-03-01' }, '2026-12-31'), { kind: 'plan', amount: 200, remaining: 800, months: 4 });
  eq(envelopeMonth({}, '2026-12'), { planned: null, set_aside: null });
  const g = { ...planPatch({}, '2026-12', 150) };
  eq(envelopeMonth(g, '2026-12'), { planned: 150, set_aside: null });
  eq(envelopeMonth(g, '2027-01').planned, 150, 'plan carries to next month');
  eq(envelopeMonth({ ...g, ...setAsidePatch(g, '2026-12', 40) }, '2026-12').set_aside, 40);
  eq(hebrewYearLabel(5787), 'תשפ״ז');
  eq(hebrewYearLabel(5775), 'תשע״ה');
  eq(hebrewMonthStart('Nisan', 5787, '2026-12-31'), '2027-04-08');      // שנה מעוברת
  eq(sortUpcoming([{ id: 'b', due_date: '2027-05-01' }, { id: 'c' }, { id: 'a', due_date: '2027-02-01' }, { id: 'old', due_date: '2026-10-01' }], '2026-12-31').map((e) => e.id), ['a', 'b', 'c', 'old']);
  eq(reviewCategories({}, [
    { type: 'expense', category: 'fuel', date: '2026-12-20' }, { type: 'expense', category: 'fuel', date: '2026-12-21' },
    { type: 'expense', category: 'food', date: '2026-12-22' }, { type: 'expense', category: 'savings_transfer', date: '2026-12-22' },
  ], '2026-12-31'), ['fuel', 'food']);
  eq(weeklyTransactions([{ category: 'food', amount: 0 }, { category: 'fuel', amount: 20 }], { reviewId: 'r', ownerId: 'o', today: '2026-12-31', source: 'web' }).map((t) => t.reference), ['weekly:r:fuel']);
});

Deno.test('maaser counts every income from the beginning, also before the day it was turned on', async () => {
  const { computeTitheBalance } = await import('../functions/_shared/titheCalc.js');
  const s = { tithe_enabled: true, tithe_percent: 10, tithe_mode: 'all', tithe_since: '2026-12-01' };
  const txns = [
    { type: 'income', category: 'salary', amount: 5000, date: '2025-03-10' },
    { type: 'income', category: 'gift', amount: 1000, date: '2026-12-15' },
    { type: 'expense', category: 'maaser', amount: 200, date: '2025-04-01' },
  ];
  eq(computeTitheBalance(txns, s), { owed: 600, given: 200, balance: 400 });
});
