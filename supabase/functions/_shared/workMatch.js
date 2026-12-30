// קו מילוי מקום: רשימות הבחירה, זיהוי עיר והתאמה בין הצעות למועמדות.
// קובץ ללא תלות במרכזיה או במסד, כדי שיהיה קל לבדוק ולעדכן.

export const PROFESSIONS = {
  1: 'גננות',
  2: 'סייעות בגן',
  3: 'מטפלות במעון',
  4: 'חינוך מיוחד',
  5: 'מורות',
};
export const SPECIAL_ROLES = { 1: 'גננות', 2: 'סייעות' };
export const LANGUAGES = { 1: 'אידיש', 2: 'עברית', 3: 'אנגלית', 4: 'שפה אחרת' };
export const DAYS = { 1: 'ראשון', 2: 'שני', 3: 'שלישי', 4: 'רביעי', 5: 'חמישי', 6: 'שישי' };

// options: מקש -> [קוד עיר, נוסח]. מקש 1 הוא תמיד "כל האזור", ומקש 8 "עיר אחרת".
export const REGIONS = {
  1: { label: 'אזור ירושלים', options: { 2: ['jerusalem', 'ירושלים'], 3: ['beitar', 'ביתר'], 4: ['kiryat_yearim', 'קריית יערים'], 5: ['beit_shemesh', 'בית שמש'] } },
  2: { label: 'אזור בני ברק', options: { 2: ['bnei_brak', 'בני ברק'], 3: ['modiin', 'מודיעין'], 4: ['elad', 'אלעד'], 5: ['tel_aviv', 'השכונות החרדיות בתל אביב'] } },
  3: { label: 'אזור דרום', options: { 2: ['kiryat_gat', 'קריית גת'], 3: ['south_towns', 'יישובי האזור'], 4: ['ashdod', 'אשדוד'] } },
  4: { label: 'אזור צפון', options: { 2: ['tzfat', 'צפת'], 3: ['tiberias', 'טבריה'], 4: ['hatzor', 'חצור'] } },
  5: { label: 'הר יונה', options: {} },
};

export function cityLabel(code) {
  for (const r of Object.values(REGIONS)) for (const [c, l] of Object.values(r.options)) if (c === code) return l;
  return '';
}

// שם שנאמר בקול -> [אזור, קוד עיר או null כשהעיר אינה בתפריט]
const CITIES = [
  ['ירושלים', 1, 'jerusalem'], ['ביתר', 1, 'beitar'], ['ביתר עילית', 1, 'beitar'], ['קרית יערים', 1, 'kiryat_yearim'],
  ['טלזסטון', 1, 'kiryat_yearim'], ['בית שמש', 1, 'beit_shemesh'], ['גבעת זאב', 1, null], ['מבשרת ציון', 1, null],
  ['מעלה אדומים', 1, null], ['בני ברק', 2, 'bnei_brak'], ['מודיעין', 2, 'modiin'], ['קרית ספר', 2, 'modiin'],
  ['אלעד', 2, 'elad'], ['תל אביב', 2, 'tel_aviv'], ['פתח תקווה', 2, null], ['רמת גן', 2, null], ['חולון', 2, null],
  ['בת ים', 2, null], ['נתניה', 2, null], ['רחובות', 2, null], ['ראשון לציון', 2, null],
  ['קרית גת', 3, 'kiryat_gat'], ['אשדוד', 3, 'ashdod'], ['אשקלון', 3, null], ['נתיבות', 3, null], ['אופקים', 3, null],
  ['באר שבע', 3, null], ['שדרות', 3, null], ['קרית מלאכי', 3, null], ['ערד', 3, null], ['דימונה', 3, null], ['ירוחם', 3, null],
  ['צפת', 4, 'tzfat'], ['טבריה', 4, 'tiberias'], ['חצור', 4, 'hatzor'], ['חיפה', 4, null], ['רכסים', 4, null],
  ['כרמיאל', 4, null], ['עפולה', 4, null], ['מגדל העמק', 4, null], ['מירון', 4, null], ['נהריה', 4, null], ['עכו', 4, null],
  ['הר יונה', 5, null], ['נוף הגליל', 5, null], ['נצרת עילית', 5, null],
];

const letters = (s) => String(s || '').replace(/[^א-ת]/g, '').replace(/יי/g, 'י').replace(/וו/g, 'ו');

export function cleanCity(s) {
  return String(s || '').replace(/[^א-תa-zA-Z\s]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40);
}

export function findCity(spoken) {
  const t = letters(spoken);
  if (!t) return null;
  let best = null;
  let bestLen = 0;
  for (const [name, region, city] of CITIES) {
    const k = letters(name);
    if (k.length <= bestLen) continue;
    // שם קצר חייב להתאים בדיוק, כדי ש"ערד" לא יימצא בתוך מילה אחרת
    if (k.length <= 4 ? t === k || t === 'ב' + k : t.includes(k)) {
      best = { region, city, name };
      bestLen = k.length;
    }
  }
  return best;
}

function sameText(a, b) {
  const x = letters(a);
  const y = letters(b);
  return x.length > 2 && y.length > 2 && (x.includes(y) || y.includes(x));
}

// פיענוח בחירה מרובה: "125" -> ['1','2','5']
export function pickMany(digits, allowed) {
  return [...new Set(String(digits || '').split(''))].filter((d) => allowed.includes(d)).sort();
}

export function parseTime(digits) {
  const m = /^(\d{2})(\d{2})$/.exec(String(digits || ''));
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) return null;
  return `${m[1]}:${m[2]}`;
}

function placeMatches(seeker, job) {
  if (Number(seeker.region) !== Number(job.region)) return false;
  if (seeker.scope === 'all') return true;
  if (seeker.scope === 'other') return sameText(seeker.city_text, job.city_text);
  if (seeker.city === 'south_towns') return !job.city;
  return !!job.city && seeker.city === job.city;
}

export const EXPIRE_DAYS = { sub: 7, permanent: 30 };

export function isMatch(seeker, job, now = Date.now()) {
  if (!seeker.active || !job.active || seeker.kind !== job.kind) return false;
  if (seeker.phone && seeker.phone === job.phone) return false;
  if (now - new Date(job.created_date || now).getTime() > EXPIRE_DAYS[job.kind] * 864e5) return false;
  if (!(seeker.professions || []).includes(String(job.profession))) return false;
  if (!placeMatches(seeker, job)) return false;
  // כמה שפות = די באחת מהן
  return !job.languages?.length || job.languages.some((l) => (seeker.languages || []).includes(l));
}
