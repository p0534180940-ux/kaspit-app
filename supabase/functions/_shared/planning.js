// לוגיקה משותפת לאתר ולקו הטלפון: סקירה שבועית, "מה עוד צפוי?" וקופות (תוכנן מול הונח בצד).
// קוד טהור בלי תלות במסד, כדי ששני הצדדים יחשבו בדיוק אותו דבר.

// ---------- מתגים לכל משפחה, כבויים כברירת מחדל ----------
export const FEATURES = {
  weekly: 'weekly_review',
  upcoming: 'upcoming',
  envelopes: 'envelopes',
};

export const FEATURE_LABELS = {
  weekly_review: 'סקירה שבועית (אתר ושיחה נכנסת)',
  upcoming: 'מה עוד צפוי?',
  envelopes: 'קופות: תוכנן מול הונח בצד',
};

export function featureOn(settings, key) {
  return !!settings?.features?.[key];
}

// ---------- תאריכים ----------
const pad = (n) => String(n).padStart(2, '0');
export const isoOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dateOf = (iso) => {
  const [y, m, d] = String(iso).split('-').map(Number);
  return new Date(y, m - 1, d || 1, 12);
};

// יום ראשון של השבוע שבו נמצא התאריך
export function weekStart(iso) {
  const d = dateOf(iso);
  d.setDate(d.getDate() - d.getDay());
  return isoOf(d);
}

export const monthOf = (iso) => String(iso).slice(0, 7);

// ---------- סקירה שבועית ----------
export const MAX_WEEKLY_CATEGORIES = 3;
export const WEEK_DAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי'];

export function weeklySettings(settings) {
  const w = settings?.weekly || {};
  return {
    day: Number.isInteger(w.day) ? w.day : 0,
    hour: Number.isInteger(w.hour) ? w.hour : 20,
    categories: (w.categories || []).slice(0, MAX_WEEKLY_CATEGORIES),
    stopped: !!w.stopped,
    topic_month: w.topic_month || '',
    last_topic: w.last_topic || '',
  };
}

const isConfirmed = (t) => (t?.status || 'confirmed') === 'confirmed';

// הקטגוריות לסקירה: מה שהמשפחה בחרה, ואם לא בחרה, שלוש הקטגוריות שנרשמו הכי הרבה פעמים בחודשיים האחרונים
export function reviewCategories(settings, txns, today) {
  const chosen = weeklySettings(settings).categories;
  if (chosen.length) return chosen;
  const from = isoOf(new Date(dateOf(today).getTime() - 60 * 86400000));
  const counts = {};
  for (const t of txns || []) {
    if (t.type !== 'expense' || !isConfirmed(t) || !t.date || t.date < from) continue;
    if (['cash', 'internal_transfer', 'savings_transfer'].includes(t.category)) continue;
    counts[t.category] = (counts[t.category] || 0) + 1;
  }
  return Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, MAX_WEEKLY_CATEGORIES).map(([c]) => c);
}

// כמה נרשם בקטגוריה מיום ראשון ועד היום
export function recordedThisWeek(txns, category, today) {
  const from = weekStart(today);
  return (txns || [])
    .filter((t) => t.type === 'expense' && isConfirmed(t) && t.category === category && t.date >= from && t.date <= today)
    .reduce((s, t) => s + (Number(t.amount) || 0), 0);
}

// מזהה התנועה שנוצרת מהסקירה. מזהה הסקירה קבוע לאורך סקירה אחת, ולכן שמירה חוזרת לא מכפילה
export const weeklyRef = (reviewId, category) => `weekly:${reviewId}:${category}`;

// התנועות שיש ליצור מסקירה (סכומים חיוביים בלבד; אפס פירושו "אין מה להוסיף")
export function weeklyTransactions(items, { reviewId, ownerId, today, source, registered = true }) {
  return (items || [])
    .filter((i) => Number(i.amount) > 0)
    .map((i) => ({
      type: 'expense',
      amount: Number(i.amount),
      category: i.category,
      description: 'נוסף בסקירה השבועית',
      date: today,
      owner_id: ownerId,
      source,
      status: registered ? 'confirmed' : 'pending',
      ...(registered ? {} : { pending_reason: 'unregistered' }),
      reference: weeklyRef(reviewId, i.category),
    }));
}

// פעם בחודש נוסף לסקירה נושא אחד: "מה עוד צפוי?" או הקופות, לסירוגין.
// מחזיר את הנושא, או ריק אם כבר היה החודש או שאף אחת מהיכולות לא פעילה.
export function monthlyTopic(settings, today) {
  const w = weeklySettings(settings);
  if (w.topic_month === monthOf(today)) return '';
  const up = featureOn(settings, FEATURES.upcoming);
  const env = featureOn(settings, FEATURES.envelopes);
  if (up && env) return w.last_topic === 'upcoming' ? 'envelopes' : 'upcoming';
  if (up) return 'upcoming';
  if (env) return 'envelopes';
  return '';
}

export function topicDone(settings, topic, today) {
  return { weekly: { ...(settings?.weekly || {}), topic_month: monthOf(today), last_topic: topic } };
}

// ---------- "מה עוד צפוי?" ----------
export const UPCOMING_SECTIONS = [
  { id: 'holidays', label: 'חגים' },
  { id: 'clothing', label: 'ביגוד ונעליים' },
  { id: 'education', label: 'לימודים וקייטנות' },
  { id: 'celebrations', label: 'שמחות ומתנות' },
  { id: 'health', label: 'בריאות ושיניים' },
  { id: 'home', label: 'בית ותיקונים' },
  { id: 'travel', label: 'נסיעות' },
  { id: 'other', label: 'אחר' },
];
export const sectionLabel = (id) => UPCOMING_SECTIONS.find((s) => s.id === id)?.label || 'אחר';

export const HEBREW_MONTH_KEYS = [
  { key: 'Tishri', label: 'תשרי' }, { key: 'Heshvan', label: 'חשוון' }, { key: 'Kislev', label: 'כסלו' },
  { key: 'Tevet', label: 'טבת' }, { key: 'Shevat', label: 'שבט' }, { key: 'Adar', label: 'אדר' },
  { key: 'Nisan', label: 'ניסן' }, { key: 'Iyar', label: 'אייר' }, { key: 'Sivan', label: 'סיוון' },
  { key: 'Tamuz', label: 'תמוז' }, { key: 'Av', label: 'אב' }, { key: 'Elul', label: 'אלול' },
];
export const hebrewMonthLabel = (key) => HEBREW_MONTH_KEYS.find((m) => m.key === key)?.label || '';

const hebParts = new Intl.DateTimeFormat('en-u-ca-hebrew-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' });
function hebrewOf(d) {
  const p = hebParts.formatToParts(d);
  const get = (t) => p.find((x) => x.type === t)?.value;
  let month = get('month');
  if (month === 'Adar I' || month === 'Adar II') month = 'Adar';
  return { day: Number(get('day')), month, year: Number(get('year')) };
}

export function hebrewYearOf(iso) {
  return hebrewOf(dateOf(iso)).year;
}

// התאריך הלועזי של ראש החודש העברי (yyyy-mm-dd), או ריק אם לא נמצא בטווח של ארבע שנים
export function hebrewMonthStart(monthKey, year, fromIso) {
  const start = dateOf(fromIso || isoOf(new Date()));
  start.setDate(start.getDate() - 400);
  for (let i = 0; i < 1900; i++) {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i, 12);
    const h = hebrewOf(d);
    if (h.year === Number(year) && h.month === monthKey && h.day === 1) return isoOf(d);
  }
  return '';
}

// החודש העברי שיחול בעוד n חודשים לועזיים (לטלפון: "בעוד כמה חודשים")
export function hebrewMonthIn(n, today) {
  const d = dateOf(today);
  d.setMonth(d.getMonth() + Number(n || 0));
  const h = hebrewOf(d);
  return { heb_month: h.month, heb_year: h.year, due_date: hebrewMonthStart(h.month, h.year, isoOf(d)) || isoOf(d) };
}

// הוצאה קרובה ראשונה. הוצאות שמועדן עבר מוצגות בסוף, ולא נעלמות.
export function sortUpcoming(list, today) {
  const month = monthOf(today);
  const rank = (e) => (!e.due_date ? 2 : monthOf(e.due_date) < month ? 3 : 1);
  return [...(list || [])].filter((e) => !e.archived).sort((a, b) => rank(a) - rank(b) || String(a.due_date).localeCompare(String(b.due_date)));
}

export function upcomingLabel(e) {
  const when = e.heb_month ? `${hebrewMonthLabel(e.heb_month)} ${hebrewYearLabel(e.heb_year)}` : 'מועד לא ידוע';
  return when;
}

// שנה עברית כאותיות, למשל 5787 → תשפ״ז
export function hebrewYearLabel(year) {
  let n = Number(year) % 1000;
  if (!n) return '';
  const ones = ['', 'א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ז', 'ח', 'ט'];
  const tens = ['', 'י', 'כ', 'ל', 'מ', 'נ', 'ס', 'ע', 'פ', 'צ'];
  const hundreds = ['', 'ק', 'ר', 'ש', 'ת', 'תק', 'תר', 'תש', 'תת', 'תתק'];
  let s = hundreds[Math.floor(n / 100)];
  n %= 100;
  if (n === 15) s += 'טו';
  else if (n === 16) s += 'טז';
  else s += tens[Math.floor(n / 10)] + ones[n % 10];
  return s.length > 1 ? `${s.slice(0, -1)}״${s.slice(-1)}` : `${s}׳`;
}

// ---------- קופות: תוכנן מול הונח בצד ----------
export const ENVELOPE_NOTE = 'כספית רק רושמת, והכסף נשאר אצלכם.';

// מספר החודשים שנותרו עד חודש היעד, כולל החודש הנוכחי
export function monthsLeft(targetIso, today) {
  if (!targetIso) return 0;
  const [ty, tm] = String(targetIso).split('-').map(Number);
  const [y, m] = String(today).split('-').map(Number);
  return (ty - y) * 12 + (tm - m) + 1;
}

// הצעת סכום חודשי: היתרה ליעד חלקי החודשים שנותרו
export function suggestMonthly(goal, today) {
  const target = Number(goal?.target_amount) || 0;
  const saved = Number(goal?.saved_amount) || 0;
  const remaining = Math.max(0, target - saved);
  if (target > 0 && remaining === 0) return { kind: 'done', amount: 0, remaining: 0, months: 0 };
  if (!goal?.target_date) return { kind: 'nodate', amount: 0, remaining, months: 0 };
  const months = monthsLeft(goal.target_date, today);
  if (months < 1 || goal.target_date < today) return { kind: 'overdue', amount: remaining, remaining, months: 0 };
  return { kind: 'plan', amount: Math.ceil(remaining / months), remaining, months };
}

// מצב החודש בקופה. "הונח בצד" שלא נרשם נשאר "לא ידוע" (null) ולא אפס
export function envelopeMonth(goal, ym) {
  const m = goal?.months?.[ym] || {};
  const planned = m.planned ?? goal?.monthly_plan ?? null;
  return { planned: planned === null || planned === undefined ? null : Number(planned), set_aside: m.set_aside === undefined || m.set_aside === null ? null : Number(m.set_aside) };
}

// עדכון "תוכנן" לחודש, וגם כברירת מחדל לחודשים הבאים. אפס מותר, בלי נעילה ובלי כישלון
export function planPatch(goal, ym, amount) {
  const value = Math.max(0, Number(amount) || 0);
  const months = { ...(goal?.months || {}) };
  months[ym] = { ...(months[ym] || {}), planned: value };
  return { months, monthly_plan: value };
}

// הוספה ל"הונח בצד" של החודש (כשהמשפחה מדווחת שהניחה כסף בצד)
export function setAsidePatch(goal, ym, add) {
  const months = { ...(goal?.months || {}) };
  const cur = months[ym] || {};
  months[ym] = { ...cur, set_aside: (Number(cur.set_aside) || 0) + (Number(add) || 0) };
  return { months };
}
