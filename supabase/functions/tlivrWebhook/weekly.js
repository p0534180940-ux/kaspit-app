// סקירה שבועית בשיחה נכנסת, ושני הנושאים החודשיים: "מה עוד צפוי?" וקופות (תוכנן מול הונח בצד).
// הכול מאחורי מתגים לכל משפחה (UserSettings.features), כבויים כברירת מחדל.
import { say, menu, askDigits } from '../_shared/ivrResponses.js';
import { labelOf } from '../_shared/categoryList.js';
import { fmt } from '../_shared/reportData.js';
import {
  FEATURES, featureOn, weekStart, monthOf, weeklySettings, reviewCategories, recordedThisWeek,
  weeklyTransactions, monthlyTopic, topicDone, UPCOMING_SECTIONS, hebrewMonthIn,
  suggestMonthly, envelopeMonth, planPatch, ENVELOPE_NOTE, hebrewMonthLabel,
} from '../_shared/planning.js';

const digits = (d) => parseFloat(String(d ?? '').replace(/\D/g, ''));
const BYE = 'תודה ולהתראות.';

async function ownerTxns(ctx) {
  const all = [];
  for (const id of ctx.ownerIds) all.push(...(await ctx.db.Transaction.filter({ owner_id: id })));
  return all;
}

async function saveSettings(ctx, patch) {
  ctx.settings = await ctx.db.UserSettings.update(ctx.settings.id, patch);
}

// האם להציע את הסקירה בכניסה לקו: המתג פעיל, לא הופסקה, וטרם נעשתה השבוע
export async function weeklyDue(ctx) {
  const w = weeklySettings(ctx.settings);
  if (!featureOn(ctx.settings, FEATURES.weekly) || w.stopped) return false;
  // ההצעה בשיחה נכנסת מהיום שהמשפחה בחרה ועד סוף השבוע
  if (new Date(`${ctx.today}T12:00:00Z`).getUTCDay() < w.day) return false;
  const done = await ctx.db.WeeklyCheckin.filter({ owner_id: ctx.ownerId, week: weekStart(ctx.today) }).catch(() => []);
  return !done.length;
}

export async function weeklyOffer(ctx) {
  return menu(ctx, 'wkOffer', '1,2', 'השבוע עוד לא עשיתם את הסקירה השבועית. להתחלה הקישו 1. לתפריט הראשי הקישו 2.', 2, 8);
}

export async function weeklyOfferHandle(ctx, choice) {
  if (String(choice) === '1') return weeklyStart(ctx);
  return ctx.flows.menuRoot(ctx);
}

// ---------- סקירה שבועית ----------
export async function weeklyStart(ctx) {
  if (!featureOn(ctx.settings, FEATURES.weekly)) return ctx.flows.menuRoot(ctx);
  if (weeklySettings(ctx.settings).stopped) {
    return menu(ctx, 'wkResume', '1,2', 'השיחות השבועיות מופסקות כרגע, והנתונים שלכם שמורים. לחידוש הסקירה השבועית הקישו 1. לתפריט הראשי הקישו 2.', 2, 8);
  }
  const txns = await ownerTxns(ctx);
  const cats = reviewCategories(ctx.settings, txns, ctx.today);
  if (!cats.length) {
    await ctx.clearSession();
    return say('עוד לא נבחרו קטגוריות לסקירה השבועית. אפשר לבחור עד שלוש קטגוריות באתר, בכרטיס הסקירה השבועית. ' + BYE);
  }
  ctx.data = {
    wk: {
      cats,
      recorded: cats.map((c) => recordedThisWeek(txns, c, ctx.today)),
      idx: 0,
      items: [],
    },
  };
  return weeklyCatPrompt(ctx, 'הסקירה השבועית. נעבור על הקטגוריות שבחרתם. ');
}

export async function weeklyResumeHandle(ctx, choice) {
  if (String(choice) !== '1') return ctx.flows.menuRoot(ctx);
  await saveSettings(ctx, { weekly: { ...(ctx.settings.weekly || {}), stopped: false } });
  return weeklyStart(ctx);
}

function weeklyCatPrompt(ctx, prefix = '') {
  const wk = ctx.data.wk;
  const cat = wk.cats[wk.idx];
  const rec = wk.recorded[wk.idx] || 0;
  const heard = rec > 0 ? `נרשמו מיום ראשון ${fmt(rec)} שקלים` : 'לא נרשם דבר מיום ראשון';
  return menu(
    ctx,
    'wkCat',
    '1,0,8,9',
    `${prefix}בקטגוריית ${labelOf(cat, 'expense')} ${heard}. ` +
      'אם יש סכום נוסף שלא נרשם, הקישו 1. אם אין מה להוסיף, הקישו אפס. לשמיעה חוזרת הקישו 8. להפסקת השיחות השבועיות הקישו 9.',
    2,
    10,
  );
}

export async function weeklyCatHandle(ctx, choice) {
  const wk = ctx.data?.wk;
  if (!wk) return ctx.flows.menuRoot(ctx);
  const c = String(choice);
  if (c === '9') return weeklyStop(ctx);
  if (c === '8') return weeklyCatPrompt(ctx);
  if (c === '1') return askDigits(ctx, 'wkAmount', `הקישו את הסכום הנוסף בשקלים בקטגוריית ${labelOf(wk.cats[wk.idx], 'expense')}, ובסיום הקישו סולמית.`, 7, 1);
  if (c === '0') return weeklyNext(ctx, 0);
  await ctx.clearSession();
  return say('לא התקבלה הקשה, ולא נשמר דבר. אפשר לחזור לסקירה בשלוחת הסיכומים. ' + BYE);
}

export async function weeklyAmount(ctx, value) {
  const wk = ctx.data?.wk;
  if (!wk) return ctx.flows.menuRoot(ctx);
  const amount = digits(value);
  if (!(amount > 0)) return weeklyCatPrompt(ctx, 'הסכום לא זוהה. ');
  return weeklyNext(ctx, amount);
}

function weeklyNext(ctx, amount) {
  const wk = ctx.data.wk;
  wk.items = [...wk.items.slice(0, wk.idx), { category: wk.cats[wk.idx], amount }];
  wk.idx += 1;
  ctx.data = { ...ctx.data, wk };
  if (wk.idx < wk.cats.length) return weeklyCatPrompt(ctx);
  return weeklyReadback(ctx);
}

// הקראה ואישור לפני שמירה
function weeklyReadback(ctx) {
  const items = ctx.data.wk.items.filter((i) => i.amount > 0);
  const text = items.length
    ? 'לפני השמירה: ' + items.map((i) => `${fmt(i.amount)} שקלים בקטגוריית ${labelOf(i.category, 'expense')}`).join(', ') + '. '
    : 'אישרתם שאין מה להוסיף השבוע. ';
  return menu(ctx, 'wkConfirm', '1,2,8', text + 'לאישור ושמירה הקישו 1. לתיקון מההתחלה הקישו 2. לשמיעה חוזרת הקישו 8.', 2, 10);
}

export async function weeklyConfirm(ctx, choice) {
  const wk = ctx.data?.wk;
  if (!wk) return ctx.flows.menuRoot(ctx);
  const c = String(choice);
  if (c === '8') return weeklyReadback(ctx);
  if (c === '2') {
    ctx.data = { ...ctx.data, wk: { ...wk, idx: 0, items: [] } };
    return weeklyCatPrompt(ctx);
  }
  if (c !== '1') {
    await ctx.clearSession();
    return say('לא התקבל אישור, ולא נשמר דבר. ' + BYE);
  }
  const saved = await saveWeekly(ctx, wk.items, 'phone');
  const topic = monthlyTopic(ctx.settings, ctx.today);
  const head = saved > 0 ? `נשמרו ${fmt(saved)} שקלים. ` : 'נרשם שאין מה להוסיף השבוע. ';
  if (topic === 'upcoming') return upcomingStart(ctx, head, true);
  if (topic === 'envelopes') return envelopesStart(ctx, head, true);
  await ctx.clearSession();
  return say(head + BYE);
}

// שמירה חד-פעמית: מזהה השיחה הוא מזהה הסקירה, ותנועה שכבר נשמרה לא נשמרת שוב
async function saveWeekly(ctx, items, channel) {
  const reviewId = String(ctx.callId);
  const rows = weeklyTransactions(items, { reviewId, ownerId: ctx.ownerId, today: ctx.today, source: 'ivr', registered: ctx.registered });
  let total = 0;
  for (const row of rows) {
    const exists = await ctx.db.Transaction.filter({ owner_id: ctx.ownerId, reference: row.reference }).catch(() => []);
    if (!exists.length) await ctx.db.Transaction.create(row);
    total += row.amount;
  }
  const prev = await ctx.db.WeeklyCheckin.filter({ owner_id: ctx.ownerId, review_id: reviewId }).catch(() => []);
  if (!prev.length) {
    await ctx.db.WeeklyCheckin.create({
      owner_id: ctx.ownerId,
      week: weekStart(ctx.today),
      review_id: reviewId,
      channel,
      completed: true,
      nothing_to_add: total === 0,
      categories: items.map((i) => i.category),
      added_total: total,
    });
  }
  return total;
}

// מקש 9: עצירה מיידית, בלי קוד ובלי מחיקת נתונים
async function weeklyStop(ctx) {
  await saveSettings(ctx, { weekly: { ...(ctx.settings.weekly || {}), stopped: true, stopped_at: ctx.today, stopped_via: 'phone' } });
  await ctx.clearSession();
  return say('השיחות השבועיות הופסקו. הנתונים שלכם נשמרו ולא נמחקו. אפשר לחדש בכל עת באתר, או בשלוחת הסיכומים. ' + BYE);
}

// ---------- "מה עוד צפוי?" בטלפון: שני סעיפים לכל היותר ----------
export async function upcomingStart(ctx, prefix = '', fromWeekly = false) {
  if (!featureOn(ctx.settings, FEATURES.upcoming)) return ctx.flows.menuRoot(ctx);
  const start = Number(ctx.settings?.weekly?.upcoming_next || 0) % UPCOMING_SECTIONS.length;
  const sections = [0, 1].map((i) => UPCOMING_SECTIONS[(start + i) % UPCOMING_SECTIONS.length].id);
  await saveSettings(ctx, { weekly: { ...(ctx.settings.weekly || {}), upcoming_next: (start + 2) % UPCOMING_SECTIONS.length } });
  if (fromWeekly) await saveSettings(ctx, topicDone(ctx.settings, 'upcoming', ctx.today));
  ctx.data = { up: { sections, idx: 0 } };
  return upcomingAsk(ctx, prefix + 'שאלה קצרה על הוצאות גדולות שצפויות בחודשים הקרובים. ');
}

function sectionName(id) {
  return UPCOMING_SECTIONS.find((s) => s.id === id)?.label || 'אחר';
}

function upcomingAsk(ctx, prefix = '') {
  const up = ctx.data.up;
  return menu(ctx, 'upAsk', '1,2', `${prefix}האם צפויה בחודשים הקרובים הוצאה גדולה בנושא ${sectionName(up.sections[up.idx])}? לכן הקישו 1. ללא הקישו 2.`, 2, 8);
}

export async function upcomingAskHandle(ctx, choice) {
  const up = ctx.data?.up;
  if (!up) return ctx.flows.menuRoot(ctx);
  if (String(choice) === '1') return askDigits(ctx, 'upWhen', 'בעוד כמה חודשים בערך? הקישו מספר בין 1 ל-12, ובסיום הקישו סולמית.', 2, 1);
  return upcomingNext(ctx);
}

export async function upcomingWhen(ctx, value) {
  const up = ctx.data?.up;
  if (!up) return ctx.flows.menuRoot(ctx);
  const n = digits(value);
  if (!(n >= 1 && n <= 12)) return askDigits(ctx, 'upWhen', 'המספר לא זוהה. הקישו מספר בין 1 ל-12, ובסיום הקישו סולמית.', 2, 1);
  ctx.data = { ...ctx.data, up: { ...up, months: n } };
  return askDigits(ctx, 'upAmount', 'מה הסכום המשוער בשקלים? אם הסכום לא ידוע הקישו אפס. בסיום הקישו סולמית.', 7, 1);
}

export async function upcomingAmount(ctx, value) {
  const up = ctx.data?.up;
  if (!up) return ctx.flows.menuRoot(ctx);
  const amount = digits(value);
  const section = up.sections[up.idx];
  const when = hebrewMonthIn(up.months || 1, ctx.today);
  await ctx.db.UpcomingExpense.create({
    owner_id: ctx.ownerId,
    section,
    name: sectionName(section),
    amount: amount > 0 ? amount : null,
    amount_unknown: !(amount > 0),
    ...when,
    note: '',
    source: 'phone',
  });
  return upcomingNext(ctx, `נרשם לחודש ${hebrewMonthLabel(when.heb_month)}. `);
}

async function upcomingNext(ctx, prefix = '') {
  const up = ctx.data.up;
  if (up.idx + 1 < up.sections.length) {
    ctx.data = { ...ctx.data, up: { ...up, idx: up.idx + 1 } };
    return upcomingAsk(ctx, prefix);
  }
  await ctx.clearSession();
  return say(prefix + 'באתר אפשר לראות את כל ההוצאות הצפויות ולהוסיף פרטים. ' + BYE);
}

// ---------- קופות בטלפון: הצעת סכום חודשי, אישור, שינוי או אפס ----------
export async function envelopesStart(ctx, prefix = '', fromWeekly = false) {
  if (!featureOn(ctx.settings, FEATURES.envelopes)) return ctx.flows.menuRoot(ctx);
  if (fromWeekly) await saveSettings(ctx, topicDone(ctx.settings, 'envelopes', ctx.today));
  const goals = (await ctx.db.SavingsGoal.filter({ owner_id: ctx.ownerId }, 'target_date', 50))
    .filter((g) => suggestMonthly(g, ctx.today).kind !== 'done')
    .slice(0, 2);
  if (!goals.length) {
    await ctx.clearSession();
    return say(prefix + 'אין קופות פעילות. אפשר לפתוח קופה באתר. ' + BYE);
  }
  ctx.data = { env: { ids: goals.map((g) => g.id), idx: 0 } };
  return envelopeAsk(ctx, prefix + ENVELOPE_NOTE + ' ');
}

async function envelopeAsk(ctx, prefix = '') {
  const env = ctx.data.env;
  const goal = await ctx.db.SavingsGoal.get(env.ids[env.idx]).catch(() => null);
  if (!goal) return envelopeNext(ctx);
  const ym = monthOf(ctx.today);
  const m = envelopeMonth(goal, ym);
  const s = suggestMonthly(goal, ctx.today);
  const planned = m.planned === null ? 'עוד לא נקבע סכום מתוכנן' : `תוכננו ${fmt(m.planned)} שקלים`;
  const aside = m.set_aside === null ? 'לא ידוע כמה הונח בצד' : `הונחו בצד ${fmt(m.set_aside)} שקלים`;
  const offer = s.kind === 'overdue'
    ? `מועד היעד עבר, וחסרים ${fmt(s.remaining)} שקלים. אפשר לקבוע מועד חדש באתר.`
    : s.kind === 'nodate'
      ? 'לא נקבע מועד ליעד.'
      : `ההצעה: ${fmt(s.amount)} שקלים בחודש, למשך ${s.months} חודשים.`;
  ctx.data = { ...ctx.data, env: { ...env, suggested: s.amount } };
  const keys = s.amount > 0 ? '1,2,0' : '2,0';
  const approve = s.amount > 0 ? 'לאישור ההצעה הקישו 1. ' : '';
  return menu(
    ctx,
    'envAsk',
    keys,
    `${prefix}קופה ${goal.name}. החודש ${planned}, ו${aside}. ${offer} ${approve}לסכום אחר הקישו 2. להשאיר החודש אפס הקישו אפס.`,
    2,
    10,
  );
}

export async function envelopeAskHandle(ctx, choice) {
  const env = ctx.data?.env;
  if (!env) return ctx.flows.menuRoot(ctx);
  const c = String(choice);
  if (c === '2') return askDigits(ctx, 'envAmount', 'הקישו את הסכום החודשי בשקלים, ובסיום הקישו סולמית.', 7, 1);
  if (c === '1') return envelopeSet(ctx, Number(env.suggested) || 0);
  if (c === '0') return envelopeSet(ctx, 0);
  await ctx.clearSession();
  return say(BYE);
}

export async function envelopeAmount(ctx, value) {
  if (!ctx.data?.env) return ctx.flows.menuRoot(ctx);
  const amount = digits(value);
  return envelopeSet(ctx, amount > 0 ? amount : 0);
}

async function envelopeSet(ctx, amount) {
  const env = ctx.data.env;
  const goal = await ctx.db.SavingsGoal.get(env.ids[env.idx]).catch(() => null);
  if (goal) await ctx.db.SavingsGoal.update(goal.id, planPatch(goal, monthOf(ctx.today), amount));
  return envelopeNext(ctx, amount > 0 ? `נרשם: ${fmt(amount)} שקלים בחודש. ` : 'נרשם אפס לחודש הזה. ');
}

async function envelopeNext(ctx, prefix = '') {
  const env = ctx.data.env;
  if (env.idx + 1 < env.ids.length) {
    ctx.data = { ...ctx.data, env: { ...env, idx: env.idx + 1 } };
    return envelopeAsk(ctx, prefix);
  }
  await ctx.clearSession();
  return say(prefix + BYE);
}

export const WEEKLY_HANDLERS = {
  wkOffer: weeklyOfferHandle,
  wkResume: weeklyResumeHandle,
  wkCat: weeklyCatHandle,
  wkAmount: weeklyAmount,
  wkConfirm: weeklyConfirm,
  upAsk: upcomingAskHandle,
  upWhen: upcomingWhen,
  upAmount: upcomingAmount,
  envAsk: envelopeAskHandle,
  envAmount: envelopeAmount,
};
