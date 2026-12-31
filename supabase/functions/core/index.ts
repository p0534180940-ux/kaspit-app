// פונקציות AI/מייל לאתר (מחליף את base44.integrations.Core בצד הדפדפן)
import { createClientFromRequest, Core, serve } from '../_shared/b44.ts';

serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me().catch(() => null);
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const { op, params } = await req.json().catch(() => ({}));
  const fn = (Core as any)[op];
  if (!fn || !['InvokeLLM', 'TranscribeAudio', 'ExtractDataFromUploadedFile', 'SendEmail'].includes(op)) {
    return Response.json({ error: 'unknown op' }, { status: 400 });
  }
  if (op === 'SendEmail') {
    // כל רשום יכול לשלוח דוח, ולכן מגבלה יומית מגינה על תיבת השולח מניצול לספאם
    const day = new Date().toISOString().slice(0, 10);
    const logs = (base44.asServiceRole.entities as any).MailLog;
    if ((await logs.count({ user_id: user.id, day })) >= 10) {
      return Response.json({ error: 'הגעתם למגבלת 10 מיילים ליום. נסו שוב מחר.' }, { status: 429 });
    }
    await logs.create({ user_id: user.id, day });
  }
  const out = await fn(params || {});
  return Response.json(out ?? null);
});
