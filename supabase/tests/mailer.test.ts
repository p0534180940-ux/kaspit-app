import { deliver } from '../functions/_shared/mailer.js';
import assert from 'node:assert/strict';

const env = (o: Record<string, string>) => (k: string) => o[k] || '';
const mail = { to: 'a@b.com', subject: 's', body: '<b>x</b>' };

Deno.test('separate mailbox is the sender', async () => {
  let sent: any;
  const r = await deliver(mail, env({ SMTP_USER: 'kaspit@x.com', SMTP_PASS: 'a b' , RESEND_API_KEY: 'k' }), { transport: { sendMail: async (m: any) => { sent = m; } } });
  assert.equal(r.ok, true);
  assert.deepEqual(sent.from, { name: 'כספית', address: 'kaspit@x.com' });
});
Deno.test('resend is used without a mailbox', async () => {
  let body: any;
  await deliver(mail, env({ RESEND_API_KEY: 'k', MAIL_FROM: 'no@d.co' }), { fetchFn: async (_u: any, o: any) => { body = JSON.parse(o.body); return new Response('{}'); } } as any);
  assert.equal(body.from, 'כספית <no@d.co>');
});
Deno.test('nothing configured is an error, not a silent success', async () => {
  await assert.rejects(() => deliver(mail, env({})), /לא הוגדר/);
});
