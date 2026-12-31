// הרצה: deno test -A --no-check --import-map supabase/tests/import_map.json supabase/tests/
import handler from '../functions/tlivrWebhook/entry.ts';
import { store, mails, speech } from './b44.stub.ts';
import { wantsWork } from '../functions/tlivrWebhook/gate.js';
import { findCity, isMatch, parseTime } from '../functions/_shared/workMatch.js';
import { ringAllowed, flushRings, proxyConfig, findNumber, MONTHLY_REQUESTS } from '../functions/_shared/workRing.js';

const eq = (a: unknown, b: unknown, m = '') => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${m} got ${JSON.stringify(a)} want ${JSON.stringify(b)}`); };
const has = (s: string, x: string) => { if (!s.includes(x)) throw new Error(`"${x}" missing in: ${s}`); };

const requests: any[] = [];
let ringReply: any = { status: 'OK', ringPaid: 0, ringFree: 1 };
let answer: ((b: any) => any) | null = null;
const realFetch = globalThis.fetch;
globalThis.fetch = (async (u: string, o: any) => {
  if (String(u).includes('DownloadFile')) return new Response(new Uint8Array(4000));
  requests.push({ url: String(u), body: JSON.parse(o.body) });
  return Response.json(answer ? answer(JSON.parse(o.body)) : ringReply);
}) as any;

const ALLOWED: Record<string, string[]> = { simpleMenu: ['files', 'name', 'enabledKeys', 'times', 'timeout', 'errorReturn', 'setMusic', 'type'] };

class Call {
  p: Record<string, string>;
  last: any; text = '';
  constructor(phone: string, id = crypto.randomUUID()) { this.p = { key: 'k', PBXphone: phone, PBXcallId: id }; }
  async go(extra: Record<string, string> = {}) {
    Object.assign(this.p, extra);
    const r = await (handler as any)(new Request('http://x/?' + new URLSearchParams(this.p)));
    const mods = [await r.json()].flat();
    this.last = mods.at(-1);
    this.text = mods.flatMap((m: any) => m.files || []).map((f: any) => f.text ?? (f.fileId ? `<${f.fileId}>` : f.digits)).join(' ');
    if (this.text.includes('שגיאה טכנית')) throw new Error('technical error');
    if (this.last.type === 'simpleMenu') for (const k of Object.keys(this.last)) if (!ALLOWED.simpleMenu.includes(k)) throw new Error('unknown field ' + k);
    return this;
  }
  async key(v: string) {
    if (this.last.type === 'simpleMenu' && v !== 'ERROR' && !this.last.enabledKeys.split(',').includes(v)) throw new Error(`key ${v} not enabled: ${this.text}`);
    return await this.go({ [this.last.name]: v });
  }
  async keys(...vs: string[]) { for (const v of vs) await this.key(v); return this; }
  async clip(id: string) { eq(this.last.type, 'record'); return await this.go({ [this.last.name]: 'f', ['FILEID_' + this.last.name]: id }); }
  async say(t: string) { eq(this.last.type, 'record'); speech.next = t; return await this.go({ [this.last.name]: 'ivr2:/1/a.wav' }); }
}

Deno.test('gate: first call offers both, direct choice is remembered per number', async () => {
  const c = await new Call('0501111111').go();
  has(c.text, 'הקישו 2'); eq(c.last.enabledKeys, '1,2');
  await c.key('1'); has(c.text, 'האם להציע');
  await c.key('2'); has(c.text, 'ברוכים הבאים לכספית');
  // בשיחה הבאה: ישר לכספית
  const d = await new Call('0501111111').go(); has(d.text, 'ברוכים הבאים לכספית');
  // ביטול מהגדרות
  await d.keys('0', '5'); has(d.text, 'בוטלה');
  has((await new Call('0501111111').go()).text, 'לקו מילויי מקום');
  eq((await new Call('0501111111').go()).last.enabledKeys, '1,2');
});

Deno.test('gate: keep option asks again next call; same call never shows gate twice', async () => {
  const c = await new Call('0502222222').go();
  await c.keys('1', '1'); has(c.text, 'ברוכים הבאים לכספית');
  await c.keys('6', '1'); has(c.text, 'משימות');
  await c.go(); has(c.text, 'ברוכים הבאים לכספית');
  eq((await new Call('0502222222').go()).last.enabledKeys, '1,2');
});

Deno.test('star: direct caller reaches the work line from any menu, and stays direct next time', async () => {
  const c = await new Call('0503333333').go(); await c.keys('1', '2');
  const root = await new Call('0503333333').go(); has(root.last.enabledKeys, ',*');
  await root.key('*'); has(root.text, 'למציאת עבודה'); eq(root.last.enabledKeys, '1,2,5,8');
  await root.go(); has(root.text, 'למילויי מקום');                       // נשארים בקו החדש באותה שיחה
  const deep = await new Call('0503333333').go(); has(deep.text, 'ברוכים הבאים לכספית');
  await deep.keys('4', '*'); has(deep.text, 'למציאת עבודה');              // מתוך תת-תפריט
  const amount = await new Call('0503333333').go(); await amount.keys('0', '1');
  eq(amount.last.type, 'getDTMF'); await amount.key('*'); has(amount.text, 'למציאת עבודה');
  has((await new Call('0503333333').go()).text, 'ברוכים הבאים לכספית');
});

Deno.test('star: still separates letters when typing text', () => {
  eq(wantsWork('emailKeys', '22*2'), false); eq(wantsWork('inputT9', '**'), true); eq(wantsWork('debtAmount', '12*'), true); eq(wantsWork('main', '1'), false);
});

Deno.test('ring goes out through the proxy, with credentials and an encrypted tunnel', async () => {
  eq(proxyConfig('http://fixie:p%40s@velodrome.usefixie.com:80'), { url: 'http://velodrome.usefixie.com', basicAuth: { username: 'fixie', password: 'p@s' } });
  eq(proxyConfig(''), null);
  eq(proxyConfig('1.2.3.4:6754:user:p@:s\n'), { url: 'http://1.2.3.4:6754', basicAuth: { username: 'user', password: 'p@:s' } });
  let head = '';
  const l = Deno.listen({ hostname: '127.0.0.1', port: 0 });
  const served = (async () => { const s = await l.accept(); const b = new Uint8Array(2000); const n = await s.read(b); head = new TextDecoder().decode(b.subarray(0, n!)); await s.write(new TextEncoder().encode('HTTP/1.1 502 No\r\n\r\n')); s.close(); l.close(); })();
  const client = Deno.createHttpClient({ proxy: proxyConfig(`http://fixie:pw@127.0.0.1:${(l.addr as Deno.NetAddr).port}`)! });
  await realFetch('https://api.tlivr.com/x', { client } as any).catch(() => {});
  await served; client.close();
  has(head, 'CONNECT api.tlivr.com:443'); has(head.toLowerCase(), 'proxy-authorization: basic ' + btoa('fixie:pw').toLowerCase());
});

Deno.test('gate: hidden number is not asked to remember', async () => {
  const c = await new Call('').go(); await c.key('1'); has(c.text, 'ברוכים הבאים לכספית');
});

async function join(phone: string, o: { prof?: string; region?: string; city?: string; other?: string; lang?: string; kind?: string; consent?: string } = {}) {
  const c = await new Call(phone).go();
  await c.keys('2', o.kind || '1', '2', o.prof || '15', o.region || '1', ...(o.region === '5' ? [] : [o.city || '1']));
  if (o.other) await c.say(o.other);
  await c.key('0' + phone.slice(1));
  await c.clip('name' + phone.slice(-2)); await c.clip('sector');
  await c.key(o.lang || '12');
  if (o.lang?.includes('4')) await c.clip('langclip');
  await c.keys('0', '1'); await c.clip('more');
  eq(c.last.type, 'rhConsent');
  const v = o.consent || 'approved';
  await c.go({ [c.last.name]: v, ['STATUS_' + c.last.name]: v === 'none' ? 'none' : 'approved' });
  return c;
}

Deno.test('seekers join, employer posts, results navigate, ring goes only to consenting matches', async () => {
  has((await join('0531000001')).text, 'נרשמת בהצלחה');
  await join('0531000002', { city: '3' });                 // ביתר בלבד
  await join('0531000003', { consent: 'none' });           // ללא צינתוק
  await join('0531000004', { region: '2' });               // בני ברק
  await join('0531000005', { kind: '2' });                 // עבודה קבועה
  await join('0531000006', { city: '8', other: 'גבעת זאב' });
  await join('0531000007', { region: '5' });
  eq(store.WorkSeeker.length, 7);

  const c = await new Call('0539999999').go();
  await c.keys('2', '1', '1', '1'); has(c.text, '10 שקלים בשלוחה 5');
  await c.say('ירושלים'); has(c.text, 'ירושלים');
  await c.keys('1', '1'); await c.clip('street');
  await c.key('2'); await c.key('0539999999');
  await c.key('9999'); has(c.text, 'לא זוהתה');           // שעה שגויה
  await c.keys('0800', '1330', '250');
  has(c.text, 'נמצאו 2 תוצאות'); has(c.text, '<name'); has(c.text, 'בכל אזור ירושלים');
  const rings = store.WorkRing; eq(rings.length, 1); eq(rings[0].phones, ['0531000001']);
  const first = c.text.match(/<name\d+>/)![0];
  await c.key('2'); has(c.text, 'האפשרות הראשונה');
  await c.key('8'); if (c.text.includes(first)) throw new Error('did not advance');
  await c.key('8'); has(c.text, 'אין אפשרויות נוספות');
  await c.key('2'); has(c.text, first);
  await c.key('1'); has(c.text, first);
  await c.key('4'); has(c.text, '05310000');
  requests.length = 0; await c.key('3'); has(c.text, '05310000'); eq(requests.length, 0); // צינתוק לצג כבוי
  await c.key('9'); has(c.text, 'ג׳ימייל'); await c.key('2*22'); await c.key('1');
  has(c.text, 'נשלחו למייל'); has(mails.at(-1).body, '05310000');
  await c.key('0'); has(c.text, 'למילויי מקום');

  // מועמדת חוזרת שומעת את ההצעה, ומסירה את עצמה
  const s = await new Call('0531000001').go(); await s.keys('2', '1', '2', '1');
  has(s.text, 'דרושה: גננות'); has(s.text, '<street>'); has(s.text, '250 שקלים'); has(s.text, '08:00');
  const r = await new Call('0531000001').go(); await r.keys('2', '1', '2', '3'); has(r.text, 'הוסרת');
});

Deno.test('unknown city asks region; recorded contact; special education role; permanent pool', async () => {
  await join('0532000001', { prof: '4', kind: '2', region: '4', city: '8', other: 'יבנאל', lang: '4' });
  const c = await new Call('0538888888').go();
  await c.keys('2', '2', '1', '4', '2'); await c.say('יבנאל'); await c.key('1'); has(c.text, 'באיזה אזור');
  await c.keys('4', '#', '4'); await c.clip('lc'); await c.key('SKIP'); await c.clip('contact');
  await c.keys('0730', '1200', 'SKIP'); has(c.text, 'נמצאה תוצאה אחת'); has(c.text, '<langclip>');
  const s = await new Call('0532000001').go(); await s.keys('2', '2', '2', '1');
  has(s.text, 'חינוך מיוחד, סייעות'); await s.key('4'); has(s.text, '<contact>');
});

Deno.test('payment via 5 and 8', async () => {
  for (const k of ['5', '8']) {
    const c = await new Call('0537777777').go(); await c.keys('2', k);
    eq(c.last.type, 'creditCard'); eq(c.last.sum, 10);
    await c.go({ [c.last.name]: 'OK', ['CONFIRM_' + c.last.name]: '77' }); has(c.text, 'התשלום התקבל');
  }
  const f = await new Call('0537777777').go(); await f.keys('2', '5', 'DECLINE'); has(f.text, 'לא הושלם');
  eq(store.WorkPayment.length, 2);
});

Deno.test('bad input three times returns to menu; no key hangs up', async () => {
  const c = await new Call('0536666666').go(); await c.keys('2', '1', '2', '9', '9', '9'); has(c.text, 'למילויי מקום');
  await c.key('ERROR'); eq(c.last.type, 'hangup');
});

Deno.test('pure rules', async () => {
  eq(findCity('ברמת בית שמש')!.city, 'beit_shemesh'); eq(findCity('תל אביב יפו')!.city, 'tel_aviv');
  eq(findCity('קריית גת')!.city, 'kiryat_gat'); eq(findCity('מודיעין עילית')!.city, 'modiin'); eq(findCity('בטבריה')!.city, 'tiberias');
  eq(findCity('פלוני'), null); eq(parseTime('2460'), null); eq(parseTime('0800'), '08:00');
  const s = { active: true, kind: 'sub', professions: ['1'], region: 3, scope: 'city', city: 'south_towns', languages: ['2'], phone: 'a' };
  const j = { active: true, kind: 'sub', profession: '1', region: 3, city: '', languages: ['2'], phone: 'b', created_date: new Date().toISOString() };
  eq(isMatch(s, j), true); eq(isMatch(s, { ...j, city: 'ashdod' }), false); eq(isMatch(s, { ...j, phone: 'a' }), false);
  eq(isMatch(s, { ...j, created_date: new Date(Date.now() - 8 * 864e5).toISOString() }), false);
  eq(ringAllowed(new Date('2026-12-30T10:00:00Z')), true); eq(ringAllowed(new Date('2026-12-30T21:50:00Z')), false);
  eq(ringAllowed(new Date('2027-01-01T13:00:00Z')), false); eq(ringAllowed(new Date('2027-01-02T10:00:00Z')), false);
});

Deno.test('rings: never sent unless cost is confirmed zero; monthly stop; waits for setup', async () => {
  const day = new Date('2026-12-30T10:00:00Z');
  const st: any = store;
  const table = (n: string) => ({
    filter: async (q: any) => (st[n] ||= []).filter((r: any) => Object.entries(q).every(([k, v]) => r[k] === v)),
    update: async (id: string, p: any) => Object.assign(st[n].find((r: any) => r.id === id), p),
    create: async (o: any) => { (st[n] ||= []).push({ id: 'u' + st[n]?.length, ...o }); },
  });
  const db: any = { WorkRing: table('WorkRing'), WorkUsage: table('WorkUsage') };
  const run = async (phones: string[], a: any, usage = 0) => {
    st.WorkRing = [{ id: 'q', phones, status: 'pending', tries: 0, created_date: day.toISOString() }];
    st.WorkUsage = [{ id: 'u', month: new Date().toISOString().slice(0, 7), requests: usage }];
    requests.length = 0; answer = a; await flushRings(db, day); answer = null;
    return { status: st.WorkRing[0].status, real: requests.filter((r) => r.body.action === 'campaignRun' && !r.body.demo).map((r) => r.body.phones) };
  };
  const A = '0531000001', B = '0531000002';
  eq(await run([A], () => ({ status: 'OK', ringPaid: 0 })), { status: 'sent', real: [[A]] }, 'free');
  eq(await run([A], () => ({ status: 'OK' })), { status: 'blocked_cost', real: [] }, 'unknown cost');
  eq(await run([A], (b) => (b.action === 'rhConsentList' ? { status: 'OK', list: [] } : { status: 'OK', ringPaid: 1 })), { status: 'blocked_cost', real: [] }, 'paid');
  // אחת ביטלה את האישור: רק השנייה מקבלת
  eq(await run([A, B], (b) => (b.action === 'rhConsentList' ? { status: 'OK', list: [{ phone: '+972531000002' }] } : { status: 'OK', summary: { ringPaid: b.phones.includes(A) ? 1 : 0 } })), { status: 'sent', real: [[B]] }, 'revoked');
  eq(await run([A], () => ({ status: 'OK', ringPaid: 0 }), MONTHLY_REQUESTS), { status: 'pending', real: [] }, 'limit');
  eq(await run([A], () => ({ status: 'OK', ringPaid: 0 }), MONTHLY_REQUESTS - 1), { status: 'pending', real: [] }, 'limit mid way');
  eq((await run([A], () => ({ status: 'ERROR', errorCode: -99 }))).status, 'pending'); has(st.WorkRing[0].note, '-99'); eq(st.WorkRing[0].tries, 0);
  for (let i = 0; i < 3; i++) { answer = () => ({ status: 'ERROR', errorCode: 7 }); await flushRings(db, day); } answer = null;
  eq(st.WorkRing[0].status, 'failed');
  await run([A], () => ({ status: 'OK', ringPaid: 0 })); st.WorkRing[0].status = 'pending'; await flushRings(db, new Date('2027-01-03T10:00:00Z')); eq(st.WorkRing[0].status, 'expired');
  eq(findNumber({ a: { ringPaid: '0' } }, 'ringPaid'), 0); eq(findNumber({}, 'ringPaid'), null);
});

Deno.test('full number on display: one-time verification, then ring from that number, free only', async () => {
  Deno.env.set('WORK_NUMBER_RING', 'on');
  const sent: any[] = []; let consented = false;
  answer = (b) => {
    sent.push(b);
    if (b.action === 'addDid') return b.PhoneVerificationSend || b.PhoneVerification === '123456' ? { Status: 'Ok', ErrorCode: '0' } : { Status: 'Error', ErrorCode: '3' };
    if (b.action === 'rhConsentList') return { status: 'OK', list: [] };
    return { status: 'OK', ringPaid: consented ? 0 : 1 };
  };
  const c = await new Call('0541000001').go();
  await c.keys('2', '1', '2', '3', '5', '0541000001'); await c.clip('n'); await c.clip('s'); await c.keys('2', '0', '#');
  await c.go({ [c.last.name]: 'approved', ['STATUS_' + c.last.name]: 'approved' });
  has(c.text, 'לאישור הקישי 1'); await c.key('1'); has(c.text, 'שש הספרות');
  await c.key('999999'); has(c.text, 'הקוד שגוי'); await c.key('123456'); has(c.text, 'המספר אושר'); has(c.text, 'נרשמת בהצלחה');
  // מעסיקה: מדלגת על אישור המספר שלה, ומבקשת את המספר של העובדת לצג
  const j = await new Call('0541000009').go();
  await j.keys('2', '1', '1', '3'); await j.say('הר יונה'); await j.keys('1', '#', '2', '0541000009', '#', '0800', '1200', 'SKIP');
  has(j.text, 'לצג הפלאפון'); sent.length = 0;
  await j.key('3'); eq(j.last.type, 'rhConsent'); eq(sent.filter((b) => b.action === 'campaignRun' && !b.demo).length, 0);
  consented = true; await j.go({ [j.last.name]: 'approved' }); has(j.text, 'נשלח אלייך צינתוק');
  const real = sent.find((b) => b.action === 'campaignRun' && !b.demo); eq([real.phones, real.callId, real.messagesType], [['0541000009'], '0541000001', 'RH']);
  // מספר שלא אושר: רק מושמע
  const s = await new Call('0541000001').go(); await s.keys('2', '1', '2', '1', '3'); has(s.text, 'לא אושר להצגה'); has(s.text, '0541000009');
  answer = null; Deno.env.delete('WORK_NUMBER_RING');
});
