// שער הכניסה לקו: בחירה בין כספית (1) לקו מילוי המקום (2).
// מי שבחר כניסה ישירה, המספר שלו נשמר ב-direct_phones ושוב לא יוצג לו השער.
import { menu } from '../_shared/ivrResponses.js';
import { mainMenu } from './flows.js';
import { workMenu } from './work.js';

const isDirect = (ctx) => (ctx.settings?.direct_phones || []).includes(ctx.phone);

async function setLine(ctx, line) {
  // נשמר לכל השיחה, כי הזרימות של כספית מוחקות את הסשן בסיום כל פעולה
  ctx.settings = await ctx.db.UserSettings.update(ctx.settings.id, { line_call: ctx.callId, line });
}

export async function enter(ctx) {
  if (ctx.settings?.line_call === ctx.callId) {
    return ctx.settings.line === 'work' ? workMenu(ctx) : mainMenu(ctx);
  }
  if (ctx.hasPhone && isDirect(ctx)) return mainMenu(ctx);
  ctx.data = {};
  return menu(ctx, 'gate', '1,2', 'שלום וברכה. לכספית, המאמן הכלכלי, הקישו 1. לקו מילויי מקום ועבודה בתחום החינוך הקישו 2.');
}

// כוכבית בכל תפריט של כספית מעבירה לקו מילוי המקום, גם למי שבחר כניסה ישירה. הבחירה הקבועה אינה משתנה.
const TEXT_STEPS = ['inputT9', 'emailKeys']; // כאן כוכבית מפרידה בין אותיות
export function wantsWork(handler, value) {
  const v = String(value ?? '');
  return TEXT_STEPS.includes(handler) ? /^\*+$/.test(v) : v.includes('*');
}

export async function enterWork(ctx) {
  await setLine(ctx, 'work');
  return workMenu(ctx, 'intro');
}

export async function gateHandle(ctx, choice) {
  const c = String(choice);
  if (c === '2') {
    return enterWork(ctx);
  }
  if (c !== '1') return Response.json([{ type: 'simpleMessage', files: [{ text: 'לא זוהתה הקשה. להתראות.' }] }, { type: 'hangup' }]);
  await setLine(ctx, 'kaspit');
  // מספר חסוי: אין לפי מה לזכור את הבחירה
  if (!ctx.hasPhone) return mainMenu(ctx);
  return menu(
    ctx,
    'gateKeep',
    '1,2',
    'האם להציע לכם גם בשיחה הבאה את הגישה לקו מילויי המקום בשלוחה 2? להמשך קבלת האפשרות הקישו 1. לכניסה ישירה לכספית תמיד ממספר זה הקישו 2. בכל מקרה תוכלו לעבור לקו מילויי המקום מכל תפריט בכספית, בהקשה על כוכבית.',
    2,
  );
}

export async function gateKeepHandle(ctx, choice) {
  if (String(choice) === '2') await setDirect(ctx, true);
  return mainMenu(ctx);
}

async function setDirect(ctx, on) {
  const rest = (ctx.settings?.direct_phones || []).filter((p) => p !== ctx.phone);
  ctx.settings = await ctx.db.UserSettings.update(ctx.settings.id, { direct_phones: on ? [...rest, ctx.phone] : rest });
}
