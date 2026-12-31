// שליחת מייל: תיבה נפרדת דרך SMTP (למשל Gmail ייעודי לכספית), או Resend.
// Supabase חוסם את הפורטים 25 ו-587, ולכן משתמשים ב-465.
import nodemailer from 'npm:nodemailer@7.0.11';

const NOT_SET = 'שירות המייל עדיין לא הוגדר במערכת, ולכן ההודעה לא נשלחה.';

export async function deliver({ to, subject, body, text, from_name }, env, { transport, fetchFn = fetch } = {}) {
  const name = from_name || 'כספית';
  const user = (env('SMTP_USER') || '').trim();
  const pass = (env('SMTP_PASS') || '').replace(/\s+/g, ''); // סיסמת אפליקציה מוצגת ברווחים

  if (user && pass) {
    const tx = transport || nodemailer.createTransport({
      host: env('SMTP_HOST') || 'smtp.gmail.com', port: 465, secure: true, auth: { user, pass },
      connectionTimeout: 15000, greetingTimeout: 15000, socketTimeout: 30000,
    });
    try {
      await tx.sendMail({ from: { name, address: user }, to, subject, html: body, text });
      return { ok: true };
    } catch (e) {
      console.error('SMTP failed:', e?.code, e?.responseCode, e?.message);
      if (e?.code === 'EAUTH') throw new Error('תיבת המייל של המערכת דחתה את ההתחברות. יש לבדוק את SMTP_USER ואת סיסמת האפליקציה.');
      throw new Error('שליחת המייל נכשלה. נסו שנית מאוחר יותר.');
    }
  }

  const key = env('RESEND_API_KEY');
  if (!key) {
    console.error('SendEmail failed: no SMTP_USER/SMTP_PASS and no RESEND_API_KEY');
    throw new Error(NOT_SET);
  }
  const r = await fetchFn('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: `${name} <${env('MAIL_FROM') || 'onboarding@resend.dev'}>`, to: Array.isArray(to) ? to : [to], subject, html: body }),
  });
  if (!r.ok) {
    console.error('Resend failed:', r.status, await r.text());
    // בלי דומיין מאומת Resend שולח רק לכתובת של בעל החשבון
    if (r.status === 403) throw new Error('שירות המייל דחה את השליחה: יש לאמת דומיין ב-Resend ולהגדיר את MAIL_FROM.');
    throw new Error(`שליחת המייל נכשלה (קוד ${r.status}).`);
  }
  return { ok: true };
}
