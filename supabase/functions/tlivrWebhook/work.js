// קו מילוי מקום ועבודה קבועה בתחום החינוך (לנשים).
// kind: 'sub' = מילוי מקום, 'permanent' = עבודה קבועה. שני המסלולים זהים, והמאגרים נפרדים.
import { askVoice } from '../_shared/ivrResponses.js';
import { decodeT9 } from '../_shared/t9Text.js';
import { isValidEmail, spellEmail } from '../_shared/emailParse.js';
import {
  PROFESSIONS, SPECIAL_ROLES, LANGUAGES, DAYS, REGIONS, cityLabel, cleanCity, findCity, pickMany, parseTime, isMatch,
} from '../_shared/workMatch.js';
import { queueRings, flushRings, numberRingOn, isVerified, sendVerification, confirmVerification, ringFrom } from '../_shared/workRing.js';

export const FEE = 10;
const MAX_RESULTS = 50;

// ---------- עזרים ----------
const t = (text) => ({ text });
const files = (x) => (Array.isArray(x) ? x : [x]).filter(Boolean).map((f) => (typeof f === 'string' ? t(f) : f));
const set = (ctx, patch) => { ctx.data = { ...ctx.data, ...patch }; };
const sub = (ctx) => ctx.data?.kind !== 'permanent';
const onlyDigits = (v) => String(v || '').replace(/\D/g, '');

function bye(text) {
  return Response.json([{ type: 'simpleMessage', files: [t(text)] }, { type: 'hangup' }]);
}

function choose(ctx, handler, keys, prompt, times = 3) {
  return ctx.ask(handler, (name) => ({
    type: 'simpleMenu', name, enabledKeys: keys, times, timeout: 8, errorReturn: 'ERROR', setMusic: 'no', files: files(prompt),
  }));
}

function digits(ctx, handler, prompt, max, min = 1, confirmType = 'no') {
  return ctx.ask(handler, (name) => ({
    type: 'getDTMF', name, max, min, timeout: 7, skipKey: '#', skipValue: 'SKIP', confirmType, setMusic: 'no', files: files(prompt),
  }));
}

// הקלטה שנשמרת במרכזיה ומושמעת כמו שהיא למאזין השני, בלי תמלול
function recordClip(ctx, handler, prompt, max = 20) {
  return ctx.ask(handler, (name) => ({
    type: 'record', name, max, min: 1, confirm: 'no', hangupSave: 'no', fileName: `work_${Date.now()}_${name}`, files: files(prompt),
  }), 'clip');
}
const clipId = (ctx) => String(ctx.reply('FILEID_') || '');
const clip = (id) => (id ? { fileId: String(id) } : null);

// קלט שגוי חוזר על עצמו עד 3 פעמים, ואז חוזרים לתפריט
function retry(ctx, step, again) {
  const n = ctx.data?.bad?.step === step ? ctx.data.bad.n + 1 : 1;
  if (n >= 3) return workMenu(ctx, 'הקלט לא זוהה. ');
  set(ctx, { bad: { step, n } });
  return again('הבחירה לא זוהתה. ');
}

const listKeys = (obj) => Object.keys(obj);

// ---------- תפריט ראשי ----------
const INTRO = 'ברוכים הבאים למערכת המשוכללת למציאת עבודה ומילויי מקום בתחום החינוך. ';

export async function workMenu(ctx, prefix = '') {
  ctx.data = {};
  // 8 פעיל בשקט: בדף המקורי מופיעים גם 5 וגם 8 כשלוחת התשלום
  return choose(ctx, 'wkMain', '1,2,5,8',
    `${prefix === 'intro' ? INTRO : prefix}למילויי מקום הקישי 1. לעבודה קבועה הקישי 2. לתשלום על תיאום עבודה דרך המערכת הקישי 5.`);
}

async function mainPick(ctx, v) {
  if (v === 'ERROR') return bye('לא זוהתה הקשה. להתראות.');
  if (v === '5' || v === '8') return pay(ctx);
  if (v !== '1' && v !== '2') return workMenu(ctx);
  set(ctx, { kind: v === '2' ? 'permanent' : 'sub' });
  return choose(ctx, 'wkSide', '1,2', sub(ctx)
    ? 'לחיפוש מילוי מקום הקישי 1. אם את מעוניינת לעבוד כממלאת מקום הקישי 2.'
    : 'לחיפוש עובדת לעבודה קבועה הקישי 1. אם את מעוניינת לעבוד בעבודה קבועה הקישי 2.');
}

async function sidePick(ctx, v) {
  if (v === '1') return jobProfession(ctx);
  if (v !== '2') return workMenu(ctx);
  const mine = await mySeeker(ctx);
  if (!mine) return seekProfession(ctx);
  return choose(ctx, 'wkMine', '1,2,3', 'את כבר רשומה במערכת. לשמיעת ההצעות המתאימות לך הקישי 1. לעדכון הפרטים הקישי 2. להסרה מהמערכת הקישי 3.');
}

async function mySeeker(ctx) {
  if (!ctx.hasPhone) return null;
  return (await ctx.db.WorkSeeker.filter({ phone: ctx.phone, kind: ctx.data.kind, active: true }))[0] || null;
}

async function minePick(ctx, v) {
  const mine = await mySeeker(ctx);
  if (v === '1' && mine) return showJobs(ctx, mine);
  if (v === '2') return seekProfession(ctx);
  if (v === '3' && mine) {
    await ctx.db.WorkSeeker.update(mine.id, { active: false, ring: false });
    return workMenu(ctx, 'הוסרת מהמערכת, ולא יישלחו אלייך צינתוקים. ');
  }
  return workMenu(ctx);
}

// ---------- תשלום ----------
function pay(ctx) {
  return ctx.ask('wkPaid', (name) => ({
    type: 'creditCard', name, sum: FEE, payments: 1, category: 'תיאום עבודה', ...(ctx.workTerminal ? { terminal: ctx.workTerminal } : {}),
  }));
}

async function paid(ctx, v) {
  if (v !== 'OK') return workMenu(ctx, 'התשלום לא הושלם. ');
  await ctx.db.WorkPayment.create({ owner_id: ctx.ownerId, phone: ctx.phone, call_id: ctx.callId, amount: FEE, confirm: String(ctx.reply('CONFIRM_') || '') });
  return workMenu(ctx, 'התשלום התקבל, תודה רבה. ');
}

// ---------- הצטרפות כממלאת מקום / עובדת ----------
const PROF_KEYS = 'לגננות הקישי 1. לסייעות בגן הקישי 2. למטפלות במעון הקישי 3. לחינוך מיוחד הקישי 4. למורות הקישי 5.';

function seekProfession(ctx, prefix = '') {
  return digits(ctx, 'wsProf', `${prefix}הקישי את המקצוע שלך. ניתן לבחור בכמה אופציות, ובסיום הקישי סולמית. ${PROF_KEYS}`, 5);
}

async function seekProf(ctx, v) {
  const professions = pickMany(v, listKeys(PROFESSIONS));
  if (!professions.length) return retry(ctx, 'prof', (p) => seekProfession(ctx, p));
  set(ctx, { professions });
  return askRegion(ctx, 'wsRegion', `כל המוצא עבודה דרך הקו, יש לשלם ${FEE} שקלים בשלוחה 5 בתפריט הראשי. `);
}

function askRegion(ctx, handler, prefix = '') {
  return choose(ctx, handler, '1,2,3,4,5',
    `${prefix}לאזור ירושלים הקישי 1. לאזור בני ברק הקישי 2. לאזור דרום הקישי 3. לאזור צפון הקישי 4. להר יונה הקישי 5.`);
}

async function seekRegion(ctx, v) {
  const region = REGIONS[v];
  if (!region) return workMenu(ctx);
  set(ctx, { region: Number(v), scope: 'all', city: '', city_text: '' });
  const keys = listKeys(region.options);
  if (!keys.length) return seekPhone(ctx);
  const only = v === '3' ? '' : ' בלבד';
  return choose(ctx, 'wsCity', ['1', ...keys, '8'].join(','),
    `אם את רוצה לעבוד בכל האזור הקישי 1. ${keys.map((k) => {
      const [code, label] = region.options[k];
      return `ל${label.replace(/^ה(?=שכונות)/, '')}${code === 'south_towns' || code === 'tel_aviv' ? '' : only} הקישי ${k}.`;
    }).join(' ')} לעיר אחרת הקישי 8.`);
}

async function seekCity(ctx, v) {
  if (v === '8') return askVoice(ctx, 'wsOther', 'אנא הקליטי את שם העיר, ולאחר מכן הקישי סולמית.', 6);
  if (v !== '1') {
    const opt = REGIONS[ctx.data.region]?.options[v];
    if (!opt) return workMenu(ctx);
    set(ctx, { scope: 'city', city: opt[0], city_text: opt[1] });
  }
  return seekPhone(ctx);
}

async function seekOther(ctx, v) {
  const city = cleanCity(v);
  if (!city) return retry(ctx, 'other', (p) => askVoice(ctx, 'wsOther', `${p}אנא הקליטי את שם העיר, ולאחר מכן הקישי סולמית.`, 6));
  const found = findCity(city);
  if (found?.city) set(ctx, { region: found.region, scope: 'city', city: found.city, city_text: cityLabel(found.city) });
  else set(ctx, { region: found?.region || ctx.data.region, scope: 'other', city: '', city_text: found?.name || city });
  return seekPhone(ctx, `העיר שנקלטה: ${ctx.data.city_text}. `);
}

function seekPhone(ctx, prefix = '') {
  return digits(ctx, 'wsPhone', `${prefix}הקישו את מספר הפלאפון ליצירת קשר, ובסיום הקישו סולמית.`, 10, 9, 'digits');
}

async function seekPhoneSave(ctx, v) {
  const contact = onlyDigits(v);
  if (!/^0\d{8,9}$/.test(contact)) return retry(ctx, 'phone', (p) => seekPhone(ctx, p));
  set(ctx, { contact });
  return recordClip(ctx, 'wsName', 'אנא הקליטו שם ומשפחה, ובסיום הקישו סולמית.', 10);
}

async function seekName(ctx) {
  set(ctx, { name_clip: clipId(ctx) });
  return recordClip(ctx, 'wsSector', 'הקליטו את המגזר לו אתם שייכים, ובסיום הקישו סולמית.', 10);
}

async function seekSector(ctx) {
  set(ctx, { sector_clip: clipId(ctx) });
  return askLanguages(ctx, 'wsLang', 'באיזו שפה אתם שולטים? ');
}

function askLanguages(ctx, handler, prefix) {
  return digits(ctx, handler, `${prefix}אפשר לבחור בכמה אפשרויות, ובסיום הקישי סולמית. לאידיש 1. לעברית 2. לאנגלית 3. לשפה אחרת 4.`, 4);
}

async function seekLang(ctx, v) {
  const languages = pickMany(v, listKeys(LANGUAGES));
  if (!languages.length) return retry(ctx, 'lang', (p) => askLanguages(ctx, 'wsLang', p));
  set(ctx, { languages });
  if (languages.includes('4')) return recordClip(ctx, 'wsLangRec', 'הקליטו את השפה האחרת, ולאחר מכן הקישו סולמית.', 6);
  return seekDays(ctx);
}

async function seekLangRec(ctx) {
  set(ctx, { lang_clip: clipId(ctx) });
  return seekDays(ctx);
}

function seekDays(ctx, prefix = '') {
  return digits(ctx, 'wsDays', `${prefix}באילו ימים אתם מעוניינים לעבוד? לכל הימים הקישו אפס. ליום מסוים הקישו את היום, למשל לראשון 1, וכן הלאה. ניתן להקיש כמה ימים, ובסיום הקישו סולמית.`, 6);
}

async function seekDaysSave(ctx, v) {
  const all = String(v).includes('0');
  const days = all ? [] : pickMany(v, listKeys(DAYS));
  if (!all && !days.length) return retry(ctx, 'days', (p) => seekDays(ctx, p));
  set(ctx, { all_days: all, days });
  return choose(ctx, 'wsMore', '1,#', 'אם יש לכם פרטים נוספים שתרצו להקליט, הקישו 1. לדילוג הקישו סולמית.', 2);
}

async function seekMore(ctx, v) {
  if (v === '1') return recordClip(ctx, 'wsMoreRec', 'הקליטו כעת את הפרטים הנוספים, ולאחר מכן הקישו סולמית.', 60);
  return seekConsent(ctx);
}

async function seekMoreRec(ctx) {
  set(ctx, { more_clip: clipId(ctx) });
  return seekConsent(ctx);
}

// אישור הצינתוקים מתבצע במודול הרשמי של המרכזיה, וכך הצינתוק מותר וללא עלות
function seekConsent(ctx) {
  if (!ctx.hasPhone) return seekConsentSave(ctx, '');
  return ctx.ask('wsConsent', (name) => [
    { type: 'simpleMessage', files: [t('כדי לקבל צינתוק כשנכנסת הצעה מתאימה, יש לאשר קבלת צינתוקים.')] },
    { type: 'rhConsent', name, times: 2 },
  ]);
}

async function seekConsentSave(ctx, v) {
  const st = ctx.reply('STATUS_');
  set(ctx, { ring: ctx.hasPhone && st !== 'blocked' && (['approved', 'already'].includes(v) || st === 'approved') });
  return offerShow(ctx, 'seek');
}

// ---------- אימות חד פעמי, כדי שהמספר המלא יופיע בצג של מי שמבקשת אותו ----------
const afterShow = (ctx, prefix = '') => (ctx.data.next === 'job' ? jobHour(ctx, 'wjStart', prefix) : seekSave(ctx, prefix));

async function offerShow(ctx, next) {
  set(ctx, { next });
  if (!numberRingOn() || (await isVerified(ctx.db, ctx.data.contact))) return afterShow(ctx);
  return choose(ctx, 'wkShow', '1,#', 'כדי שהמספר שלך יופיע בצג של מי שמבקשת אותו, יש לאשר אותו פעם אחת. לאישור הקישי 1. לדילוג הקישי סולמית.', 2);
}

async function showPick(ctx, v) {
  if (v !== '1') return afterShow(ctx);
  const res = await sendVerification(ctx.db, ctx.data.contact);
  if (!res.ok) {
    console.error('addDid send failed:', res.reason);
    return afterShow(ctx, 'לא ניתן לאשר את המספר כעת. ');
  }
  return askShowCode(ctx, 'ברגעים אלו נכנסת שיחה למספר שהקשת. אין צורך לענות. ');
}

function askShowCode(ctx, prefix) {
  return digits(ctx, 'wkShowCode', `${prefix}הקישי את שש הספרות האחרונות של המספר שמופיע בצג. לדילוג הקישי סולמית.`, 6, 6);
}

async function showCode(ctx, v) {
  const code = onlyDigits(v);
  if (code.length !== 6) return afterShow(ctx);
  const res = await confirmVerification(ctx.db, ctx.data.contact, code);
  if (res.ok) return afterShow(ctx, 'המספר אושר. ');
  if (!ctx.data.codeRetry) {
    set(ctx, { codeRetry: true });
    return askShowCode(ctx, 'הקוד שגוי. ');
  }
  return afterShow(ctx, 'המספר לא אושר. ');
}

async function seekSave(ctx, prefix = '') {
  const d = ctx.data;
  const ring = !!d.ring;
  const row = {
    owner_id: ctx.ownerId, phone: ctx.hasPhone ? ctx.phone : '', kind: d.kind, active: true, ring,
    professions: d.professions, region: d.region, scope: d.scope, city: d.city || '', city_text: d.city_text || '',
    contact: d.contact, name_clip: d.name_clip || '', sector_clip: d.sector_clip || '', languages: d.languages,
    lang_clip: d.lang_clip || '', all_days: !!d.all_days, days: d.days || [], more_clip: d.more_clip || '',
  };
  const mine = await mySeeker(ctx);
  const saved = mine ? await ctx.db.WorkSeeker.update(mine.id, row) : await ctx.db.WorkSeeker.create(row);
  return showJobs(ctx, saved, `${prefix}נרשמת בהצלחה. ${ring ? 'כשתיכנס הצעה מתאימה תקבלי צינתוק. ' : ''}`);
}

// ---------- חיפוש ממלאת מקום / עובדת ----------
function jobProfession(ctx) {
  return choose(ctx, 'wjProf', '1,2,3,4,5', PROF_KEYS);
}

async function jobProf(ctx, v) {
  if (!PROFESSIONS[v]) return workMenu(ctx);
  set(ctx, { profession: v, role: '' });
  if (v === '4') return choose(ctx, 'wjRole', '1,2', 'לגננות הקישי 1. לסייעות הקישי 2.');
  return jobCity(ctx, true);
}

async function jobRole(ctx, v) {
  if (!SPECIAL_ROLES[v]) return workMenu(ctx);
  set(ctx, { role: v });
  return jobCity(ctx, true);
}

function jobCity(ctx, first = false, prefix = '') {
  const fee = first ? `כל המוצא ${sub(ctx) ? 'ממלאת מקום' : 'עובדת'} צריך לשלם ${FEE} שקלים בשלוחה 5 בתפריט הראשי. ` : '';
  return askVoice(ctx, 'wjCity', `${fee}${prefix}אנא הקליטי את שם העיר בה נמצאת העבודה, ולאחר מכן הקישי סולמית.`, 6);
}

async function jobCitySave(ctx, v) {
  const city = cleanCity(v);
  if (!city) return retry(ctx, 'city', (p) => jobCity(ctx, false, p));
  const found = findCity(city);
  set(ctx, { region: found?.region || 0, city: found?.city || '', city_text: found?.city ? cityLabel(found.city) : found?.name || city });
  return choose(ctx, 'wjCityOk', '1,2', `העיר שנקלטה: ${ctx.data.city_text}. לאישור הקישי 1. להקלטה מחדש הקישי 2.`);
}

async function jobCityOk(ctx, v) {
  if (v === '2') return jobCity(ctx);
  if (v !== '1') return workMenu(ctx);
  // עיר שאינה מוכרת: שואלים את האזור, אחרת אי אפשר להתאים מועמדות
  if (!ctx.data.region) return askRegion(ctx, 'wjRegion', 'באיזה אזור נמצאת העיר? ');
  return jobStreet(ctx);
}

async function jobRegion(ctx, v) {
  if (!REGIONS[v]) return workMenu(ctx);
  set(ctx, { region: Number(v) });
  return jobStreet(ctx);
}

function jobStreet(ctx) {
  return choose(ctx, 'wjStreet', '1,#', 'להקלטת שם הרחוב בו נמצאת העבודה הקישי 1. לדילוג הקישי סולמית.', 2);
}

async function jobStreetPick(ctx, v) {
  if (v === '1') return recordClip(ctx, 'wjStreetRec', 'אנא הקליטי את שם הרחוב, ולאחר מכן הקישי סולמית.', 10);
  return jobLanguages(ctx);
}

async function jobStreetRec(ctx) {
  set(ctx, { street_clip: clipId(ctx) });
  return jobLanguages(ctx);
}

const jobLanguages = (ctx, prefix = '') => askLanguages(ctx, 'wjLang', `${prefix}הקישי את השפה הדרושה לעבודה. `);

async function jobLang(ctx, v) {
  const languages = pickMany(v, listKeys(LANGUAGES));
  if (!languages.length) return retry(ctx, 'jlang', (p) => jobLanguages(ctx, p));
  set(ctx, { languages });
  if (languages.includes('4')) return recordClip(ctx, 'wjLangRec', 'הקליטי את השפה האחרת, ולאחר מכן הקישי סולמית.', 6);
  return jobPhone(ctx);
}

async function jobLangRec(ctx) {
  set(ctx, { lang_clip: clipId(ctx) });
  return jobPhone(ctx);
}

function jobPhone(ctx, prefix = '') {
  return digits(ctx, 'wjPhone', `${prefix}הקישי את מספר הפלאפון בו ניתן ליצור קשר, ובסיום סולמית. להקלטת דרך אחרת ליצירת קשר הקישי סולמית בלבד.`, 10, 9, 'digits');
}

async function jobPhoneSave(ctx, v) {
  if (v === 'SKIP') return recordClip(ctx, 'wjContactRec', 'הקליטי את הדרך ליצירת קשר, ולאחר מכן הקישי סולמית.', 30);
  const contact = onlyDigits(v);
  if (!/^0\d{8,9}$/.test(contact)) return retry(ctx, 'jphone', (p) => jobPhone(ctx, p));
  set(ctx, { contact, contact_clip: '' });
  return offerShow(ctx, 'job');
}

async function jobContactRec(ctx) {
  set(ctx, { contact: '', contact_clip: clipId(ctx) });
  return jobHour(ctx, 'wjStart');
}

function jobHour(ctx, handler, prefix = '') {
  const what = handler === 'wjStart' ? 'תחילת' : 'סיום';
  return digits(ctx, handler, `${prefix}הקישי את שעת ${what} העבודה בארבע ספרות, לדוגמה לשמונה בבוקר אפס שמונה אפס אפס.`, 4, 4);
}

async function jobStart(ctx, v) {
  const start = parseTime(v);
  if (!start) return retry(ctx, 'start', (p) => jobHour(ctx, 'wjStart', p));
  set(ctx, { start });
  return jobHour(ctx, 'wjEnd');
}

async function jobEnd(ctx, v) {
  const end = parseTime(v);
  if (!end) return retry(ctx, 'end', (p) => jobHour(ctx, 'wjEnd', p));
  set(ctx, { end });
  return digits(ctx, 'wjSum', `הקישי את סכום התשלום ${sub(ctx) ? 'על מילוי המקום' : 'על העבודה'} בשקלים, ובסיום סולמית. לדילוג הקישי סולמית.`, 6);
}

async function jobSave(ctx, v) {
  const d = ctx.data;
  const job = await ctx.db.WorkJob.create({
    owner_id: ctx.ownerId, phone: ctx.hasPhone ? ctx.phone : '', kind: d.kind, active: true,
    profession: d.profession, role: d.role || '', region: d.region, city: d.city || '', city_text: d.city_text,
    street_clip: d.street_clip || '', languages: d.languages, lang_clip: d.lang_clip || '',
    contact: d.contact || '', contact_clip: d.contact_clip || '', start: d.start, end: d.end, pay: Number(onlyDigits(v)) || 0,
  });
  // תקלה בצינתוק לא מפילה את השיחה; מה שלא נשלח יישלח במשימה המתוזמנת
  await queueRings(ctx.db, job).then((n) => (n ? flushRings(ctx.db) : 0)).catch((e) => console.error('queueRings', e.message));
  const seekers = (await ctx.db.WorkSeeker.filter({ kind: d.kind, active: true })).filter((s) => isMatch(s, job));
  return startResults(ctx, 'WorkSeeker', seekers, 'הפרטים נקלטו. ');
}

// ---------- תוצאות ----------
async function showJobs(ctx, seeker, prefix = '') {
  const jobs = (await ctx.db.WorkJob.filter({ kind: seeker.kind, active: true })).filter((j) => isMatch(seeker, j));
  return startResults(ctx, 'WorkJob', jobs, prefix);
}

async function startResults(ctx, entity, rows, prefix) {
  if (!rows.length) return workMenu(ctx, `${prefix}כרגע לא נמצאו תוצאות מתאימות. `);
  ctx.data = { kind: ctx.data.kind, entity, ids: rows.slice(0, MAX_RESULTS).map((r) => r.id), idx: 0 };
  return playResult(ctx, [`${prefix}${rows.length === 1 ? 'נמצאה תוצאה אחת' : `נמצאו ${ctx.data.ids.length} תוצאות`}. `]);
}

const names = (keys, map) => (keys || []).map((k) => map[k]).filter(Boolean).join(', ');
const profName = (r) => PROFESSIONS[r.profession] + (r.role ? `, ${SPECIAL_ROLES[r.role]}` : '');

function describe(entity, r) {
  const langs = [names((r.languages || []).filter((l) => l !== '4'), LANGUAGES), r.languages?.includes('4') && !r.lang_clip ? LANGUAGES[4] : ''].filter(Boolean).join(', ');
  const place = REGIONS[r.region]?.label || '';
  if (entity === 'WorkJob') {
    return [
      `דרושה: ${profName(r)}. בעיר ${r.city_text}.`,
      r.street_clip && 'רחוב:', clip(r.street_clip),
      langs && `שפה: ${langs}.`, clip(r.lang_clip),
      `משעה ${r.start} עד ${r.end}.`,
      r.pay ? `התשלום: ${r.pay} שקלים.` : '',
      r.contact_clip && 'ליצירת קשר:', clip(r.contact_clip),
    ];
  }
  return [
    clip(r.name_clip), `מקצוע: ${names(r.professions, PROFESSIONS)}.`,
    r.scope === 'all' ? `בכל ${place}.` : `ב${r.city_text}.`,
    r.sector_clip && 'מגזר:', clip(r.sector_clip),
    langs && `שפות: ${langs}.`, clip(r.lang_clip),
    r.all_days ? 'בכל הימים.' : `בימים: ${names(r.days, DAYS)}.`,
    r.more_clip && 'פרטים נוספים:', clip(r.more_clip),
  ];
}

const resultMenuText = () => 'לשמיעה חוזרת הקישי 1. לאפשרות הקודמת 2. לאפשרות הבאה 8. ' +
  (numberRingOn() ? 'לקבלת מספר הפלאפון בצינתוק לצג הפלאפון שלך 3. ' : '') +
  'לשמיעת מספר הפלאפון 4. לקבלת כל התוצאות למייל 9. לתפריט הראשי אפס.';

const resultMenu = (ctx, before = []) => choose(ctx, 'wkResult', '1,2,3,4,8,9,0', [...before, resultMenuText()]);

async function currentRow(ctx) {
  const { entity, ids = [], idx = 0 } = ctx.data || {};
  const row = ids[idx] ? await ctx.db[entity].get(ids[idx]).catch(() => null) : null;
  return row?.active ? row : null;
}

async function playResult(ctx, before = []) {
  const row = await currentRow(ctx);
  return resultMenu(ctx, [...before, ...(row ? describe(ctx.data.entity, row) : ['אפשרות זו כבר אינה זמינה.'])]);
}

async function resultPick(ctx, v) {
  const { ids = [], idx = 0 } = ctx.data;
  if (v === 'ERROR') return bye('להתראות.');
  if (v === '1') return playResult(ctx);
  if (v === '2') {
    if (idx <= 0) return resultMenu(ctx, ['זו האפשרות הראשונה.']);
    set(ctx, { idx: idx - 1 });
    return playResult(ctx);
  }
  if (v === '8') {
    if (idx + 1 >= ids.length) return resultMenu(ctx, ['אין אפשרויות נוספות.']);
    set(ctx, { idx: idx + 1 });
    return playResult(ctx);
  }
  if (v === '3' || v === '4') return tellNumber(ctx, v === '3' && numberRingOn());
  if (v === '9') return mailStart(ctx);
  return workMenu(ctx);
}

async function tellNumber(ctx, byRing) {
  const row = await currentRow(ctx);
  if (!row) return resultMenu(ctx, ['אפשרות זו כבר אינה זמינה.']);
  if (!row.contact) return resultMenu(ctx, ['לא הוקש מספר פלאפון. ליצירת קשר:', clip(row.contact_clip)]);
  const full = ['מספר הפלאפון הוא:', { digits: row.contact }];
  if (!byRing) return resultMenu(ctx, [...full, 'שוב:', { digits: row.contact }]);
  if (!ctx.hasPhone || !(await isVerified(ctx.db, row.contact))) {
    return resultMenu(ctx, ['מספר זה לא אושר להצגה בצג.', ...full]);
  }
  const res = await ringFrom(ctx.db, ctx.phone, row.contact);
  if (res.ok) return resultMenu(ctx, ['נשלח אלייך צינתוק מהמספר המבוקש. הוא יישמר בשיחות שלא נענו.']);
  // צינתוק חינם רק למי שאישרה: מאשרים בהקשה אחת וממשיכים
  if (res.paid && !ctx.data.askedConsent) {
    set(ctx, { askedConsent: true });
    return ctx.ask('wkConsent', (name) => [
      { type: 'simpleMessage', files: [t('כדי לקבל את המספר לצג, יש לאשר פעם אחת קבלת צינתוקים.')] },
      { type: 'rhConsent', name, times: 2 },
    ]);
  }
  if (res.reason) console.error('number ring failed:', res.reason);
  return resultMenu(ctx, ['לא ניתן לשלוח צינתוק כעת.', ...full]);
}

const consentThenRing = (ctx, v) => tellNumber(ctx, ['approved', 'already'].includes(v));

// ---------- מייל ----------
function mailStart(ctx) {
  if (ctx.settings?.email) return mailSend(ctx, ctx.settings.email);
  return askMail(ctx);
}

function askMail(ctx, prefix = '') {
  return ctx.ask('wkMail', (name) => ({
    type: 'getDTMF', name, max: 60, min: 2, timeout: 8, skipKey: 'no', confirmType: 'no', setMusic: 'no',
    files: [t(`${prefix}הקלידי באותיות אנגליות במקשי הטלפון את כתובת הג׳ימייל שלך, רק את השם שלפני השטרודל. להפרדה בין שתי אותיות שעל אותו מקש הקישי כוכבית. למספרים הקישי סולמית, והקשה נוספת מחזירה לאנגלית. בסיום המתיני רגע.`)],
  }));
}

async function mailKeys(ctx, v) {
  const typed = decodeT9(v, 'en').replace(/\s+/g, '');
  const email = typed.includes('@') ? typed : `${typed}@gmail.com`;
  if (!typed || !isValidEmail(email)) return retry(ctx, 'mail', (p) => askMail(ctx, p));
  set(ctx, { email });
  return choose(ctx, 'wkMailOk', '1,2', `הכתובת היא: ${spellEmail(email)}. לאישור הקישי 1. להקלדה מחדש הקישי 2.`);
}

async function mailOk(ctx, v) {
  if (v === '2') return askMail(ctx);
  if (v !== '1' || !ctx.data.email) return resultMenu(ctx);
  return mailSend(ctx, ctx.data.email);
}

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

async function mailSend(ctx, to) {
  const { entity, ids = [] } = ctx.data;
  const rows = (await Promise.all(ids.map((id) => ctx.db[entity].get(id).catch(() => null)))).filter((r) => r?.active);
  const items = rows.map((r) => {
    const text = describe(entity, r).filter((x) => typeof x === 'string' && x && !x.endsWith(':')).join(' ');
    return `<li style="margin-bottom:12px">${esc(text)}<br><b>טלפון: ${esc(r.contact || 'הוקלט בקו, יש להאזין בטלפון')}</b></li>`;
  });
  const res = await ctx.sendEmail({
    to, from_name: 'קו מילויי מקום', subject: 'תוצאות מקו מילויי המקום',
    body: `<div dir="rtl" style="font-family:Arial"><h2>התוצאות המתאימות</h2><ol>${items.join('')}</ol><p>שמות ופרטים שהוקלטו בקול זמינים להאזנה בקו.</p></div>`,
  }).catch((e) => ({ ok: false, reason: e.message }));
  return resultMenu(ctx, [res?.ok ? 'התוצאות נשלחו למייל.' : 'שליחת המייל נכשלה.']);
}

export const WORK_HANDLERS = {
  wkMain: mainPick, wkSide: sidePick, wkMine: minePick, wkPaid: paid, wkResult: resultPick, wkMail: mailKeys, wkMailOk: mailOk,
  wsProf: seekProf, wsRegion: seekRegion, wsCity: seekCity, wsOther: seekOther, wsPhone: seekPhoneSave, wsName: seekName,
  wsSector: seekSector, wsLang: seekLang, wsLangRec: seekLangRec, wsDays: seekDaysSave, wsMore: seekMore, wsMoreRec: seekMoreRec, wsConsent: seekConsentSave, wkShow: showPick, wkShowCode: showCode, wkConsent: consentThenRing,
  wjProf: jobProf, wjRole: jobRole, wjCity: jobCitySave, wjCityOk: jobCityOk, wjRegion: jobRegion, wjStreet: jobStreetPick,
  wjStreetRec: jobStreetRec, wjLang: jobLang, wjLangRec: jobLangRec, wjPhone: jobPhoneSave, wjContactRec: jobContactRec,
  wjStart: jobStart, wjEnd: jobEnd, wjSum: jobSave,
};
