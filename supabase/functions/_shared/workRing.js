// צינתוקים דרך מרכזיית טכנוליין (TLivr).
// תנאי: בממשק הניהול של טכנוליין מבטלים את הגבלת ה-IP לגישת API (מפתח ה-API הוא הזיהוי).
// לחלופין אפשר לצאת מכתובת קבועה דרך פרוקסי, בסוד TLIVR_PROXY_URL.
import { isMatch } from './workMatch.js';

const env = (k) => (typeof Deno !== 'undefined' ? Deno.env.get(k) : process.env[k]) || '';
const BASE = 'https://api.tlivr.com';
const MAX_TRIES = 3;

// http://user:pass@host:port, או host:port:user:pass כמו ברשימה של Webshare -> הגדרת פרוקסי של Deno
export function proxyConfig(raw) {
  if (!raw) return null;
  const line = raw.trim().split(/\s+/)[0];
  const m = /^([^:/@]+):(\d+):([^:]+):(.+)$/.exec(line);
  if (m) return { url: `http://${m[1]}:${m[2]}`, basicAuth: { username: m[3], password: m[4] } };
  const u = new URL(line);
  return {
    url: `${u.protocol}//${u.host}`,
    ...(u.username ? { basicAuth: { username: decodeURIComponent(u.username), password: decodeURIComponent(u.password) } } : {}),
  };
}

// ---------- הגנת עלות ----------
// תקרת בטיחות חודשית לפקודות שנשלחות למרכזיה
export const MONTHLY_REQUESTS = 20000;

async function takeRequest(db, now = new Date()) {
  const month = now.toISOString().slice(0, 7);
  const row = (await db.WorkUsage.filter({ month }))[0];
  if ((row?.requests || 0) >= MONTHLY_REQUESTS) return false;
  if (row) await db.WorkUsage.update(row.id, { requests: row.requests + 1 });
  else await db.WorkUsage.create({ month, requests: 1 });
  return true;
}

// מחפש שדה מספרי בכל עומק בתשובה. null = לא נמצא, ואז לא מניחים שהשליחה חינם
export function findNumber(obj, key) {
  if (!obj || typeof obj !== 'object') return null;
  if (obj[key] !== undefined && obj[key] !== null && obj[key] !== '' && Number.isFinite(Number(obj[key]))) return Number(obj[key]);
  for (const v of Object.values(obj)) {
    const n = findNumber(v, key);
    if (n !== null) return n;
  }
  return null;
}

const local = (v) => String(v).replace(/\D/g, '').replace(/^972/, '0');
function allPhones(obj, out = new Set()) {
  if (obj && typeof obj === 'object') for (const v of Object.values(obj)) allPhones(v, out);
  else if (/^0\d{8,9}$/.test(local(obj))) out.add(local(obj));
  return out;
}

const LIMIT = { ok: false, limit: true, reason: 'monthly free limit reached' };

async function campaign(db, phones, extra = {}) {
  if (!(await takeRequest(db))) return LIMIT;
  return post('campaignApi.php', {
    action: 'campaignRun', messagesType: 'RH', phones, betweenRetries: 20, dialRetries: 1, title: 'הצעת עבודה חדשה', ...extra,
  });
}

// שולח רק אחרי שהרצת ניסיון (demo) הראתה אפס נמענים בתשלום
async function sendFree(db, phones, extra = {}) {
  let list = phones;
  let demo = await campaign(db, list, { ...extra, demo: 'yes' });
  if (!demo.ok) return demo;
  if (findNumber(demo.data, 'ringPaid') > 0) {
    // מישהי ביטלה את האישור: משאירים רק את מי שברשימת המאשרות של המרכזיה
    if (!(await takeRequest(db))) return LIMIT;
    const consent = await post('mailingListsApi.php', { action: 'rhConsentList' });
    if (!consent.ok) return consent;
    const approved = allPhones(consent.data);
    list = list.filter((p) => approved.has(p));
    if (!list.length) return { ok: false, paid: true, reason: 'no consented recipients' };
    demo = await campaign(db, list, { ...extra, demo: 'yes' });
    if (!demo.ok) return demo;
  }
  if (findNumber(demo.data, 'ringPaid') !== 0) return { ok: false, paid: true, reason: 'not sent: cost is not confirmed as zero' };
  return campaign(db, list, extra);
}

async function post(file, body) {
  let client;
  try {
    const proxy = proxyConfig(env('TLIVR_PROXY_URL'));
    if (proxy) client = Deno.createHttpClient({ proxy });
    const r = await fetch(`${BASE}/${file}`, {
      ...(client ? { client } : {}),
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'User-Agent': 'kaspit-line/1.0' },
      body: JSON.stringify({ ...body, apiKey: env('IVR_API_KEY') }),
      signal: AbortSignal.timeout(6000),
    });
    const j = await r.json().catch(() => null);
    // הפעולה addDid מחזירה Status/ErrorCode באות גדולה
    if (String(j?.status ?? j?.Status).toUpperCase() === 'OK') return { ok: true, data: j };
    return { ok: false, reason: `HTTP ${r.status} code ${j?.errorCode ?? j?.ErrorCode ?? '-'} ${j?.note || j?.messige || j?.message || ''}`.trim(), denied: r.status === 403 || String(j?.errorCode) === '-99' };
  } catch (e) {
    return { ok: false, reason: e.message };
  } finally {
    client?.close();
  }
}

// לא מצנתקים בלילה, ולא מיום שישי 14:00 עד שבת 21:00. לוח החגים אינו נבדק.
export function ringAllowed(date = new Date()) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jerusalem', weekday: 'short', hour: '2-digit', hourCycle: 'h23' })
      .formatToParts(date).map((x) => [x.type, x.value]),
  );
  const h = Number(p.hour);
  if (p.weekday === 'Sat') return h === 21;
  if (p.weekday === 'Fri') return h >= 8 && h < 14;
  return h >= 8 && h < 22;
}

export async function queueRings(db, job) {
  const seekers = await db.WorkSeeker.filter({ kind: job.kind, active: true, ring: true });
  const phones = [...new Set(seekers.filter((s) => s.phone && isMatch(s, job)).map((s) => s.phone))];
  if (phones.length) await db.WorkRing.create({ job_id: job.id, phones, status: 'pending', tries: 0 });
  return phones.length;
}

// נקרא מיד אחרי פרסום הצעה, ושוב כל 10 דקות מהמשימה המתוזמנת syncPhoneCalls
export async function flushRings(db, now = new Date()) {
  if (!ringAllowed(now)) return 0;
  const rows = await db.WorkRing.filter({ status: 'pending' }, 'created_date', 20);
  let sent = 0;
  for (const row of rows) {
    // הצעה ישנה: לא מצנתקים באיחור של יותר מיומיים וחצי (די לסוף שבוע)
    if (now - new Date(row.created_date || now) > 60 * 36e5) {
      await db.WorkRing.update(row.id, { status: 'expired' });
      continue;
    }
    await db.WorkRing.update(row.id, { status: 'sending' });
    const res = await sendFree(db, row.phones);
    // תקרה או גישה חסומה: ההצעה ממתינה, ולא נשרפים ניסיונות
    if (res.limit || res.denied) {
      await db.WorkRing.update(row.id, { status: 'pending', note: res.reason });
      break;
    }
    const tries = (row.tries || 0) + 1;
    await db.WorkRing.update(row.id, {
      tries,
      status: res.ok ? 'sent' : res.paid ? 'blocked_cost' : tries >= MAX_TRIES ? 'failed' : 'pending',
      note: res.reason || '',
    });
    if (res.ok) sent += 1;
    else console.error('work ring failed:', res.reason);
  }
  return sent;
}

// ---------- הצגת המספר המלא בצינתוק ----------
// כבוי עד שמוודאים שהאימות (addDid) אינו עולה כסף. להפעלה: סוד WORK_NUMBER_RING=on
export const numberRingOn = () => env('WORK_NUMBER_RING') === 'on';

export async function isVerified(db, phone) {
  return !!phone && (await db.WorkDid.filter({ phone })).length > 0;
}

// שלב 1: המרכזיה מצלצלת בשקט לבעלת המספר. שלב 2: היא מקישה את 6 הספרות האחרונות שבצג
export async function sendVerification(db, phone) {
  if (!(await takeRequest(db))) return LIMIT;
  return post('campaignApi.php', { action: 'addDid', phone, PhoneVerificationSend: '1' });
}

export async function confirmVerification(db, phone, code) {
  if (!(await takeRequest(db))) return LIMIT;
  const res = await post('campaignApi.php', { action: 'addDid', phone, PhoneVerification: String(code) });
  if (res.ok) await db.WorkDid.create({ phone });
  return res;
}

// צינתוק למאזינה, מהמספר המאומת של הצד השני. paid = המאזינה עוד לא אישרה צינתוקים
export async function ringFrom(db, listener, number) {
  return sendFree(db, [listener], { callId: number, title: 'מספר ליצירת קשר' });
}
