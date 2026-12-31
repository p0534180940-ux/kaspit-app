import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import useFamilySettings from '@/lib/useFamilySettings';
import { toIso } from '@/lib/hebrewCalendar';
import { formatCurrency } from '@/lib/format';
import { getCategory } from '@/lib/categories';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { CalendarCheck, Settings } from 'lucide-react';
import WeeklySettingsDialog from '@/components/weekly/WeeklySettingsDialog';
import {
  FEATURES, featureOn, weeklySettings, weekStart, reviewCategories, recordedThisWeek,
  weeklyTransactions, monthlyTopic, topicDone, WEEK_DAYS,
} from '@shared/planning.js';

const newReviewId = () => (globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`);

// האם הגיע מועד הסקירה השבוע: מהיום והשעה שהמשפחה בחרה, ועד סוף השבוע
function isDue(w, now) {
  const day = now.getDay();
  if (day > w.day) return true;
  return day === w.day && now.getHours() >= w.hour;
}

// הסקירה השבועית באתר: אותו תסריט כמו בשיחה הנכנסת
export default function WeeklyReviewCard() {
  const { ownerId, settings, loaded, save } = useFamilySettings();
  const [state, setState] = useState(null); // null = בטעינה
  const [step, setStep] = useState('intro'); // intro | cat | readback | done
  const [review, setReview] = useState(null);
  const [amount, setAmount] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [topic, setTopic] = useState('');

  const on = featureOn(settings, FEATURES.weekly);
  const w = weeklySettings(settings);
  const today = toIso(new Date());

  const load = useCallback(async () => {
    if (!ownerId || !on) return;
    const from = toIso(new Date(Date.now() - 62 * 86400000));
    const [done, txns] = await Promise.all([
      base44.entities.WeeklyCheckin.filter({ owner_id: ownerId, week: weekStart(today) }).catch(() => []),
      base44.entities.Transaction.filter({ owner_id: ownerId, date: { $gte: from } }, '-date', 5000).catch(() => []),
    ]);
    setState({ doneThisWeek: done.length > 0, txns: txns.items || txns });
  }, [ownerId, on, today]);

  useEffect(() => { load(); }, [load]);

  if (!loaded || !on || !state) return null;

  const header = (
    <div className="flex items-center gap-3">
      <div className="w-9 h-9 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
        <CalendarCheck className="w-4 h-4 text-primary" />
      </div>
      <p className="font-bold text-sm flex-1">הסקירה השבועית</p>
      <Button size="icon" variant="ghost" onClick={() => setSettingsOpen(true)} aria-label="הגדרות הסקירה"><Settings className="w-4 h-4" /></Button>
    </div>
  );
  const dialog = settingsOpen && (
    <WeeklySettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} settings={settings} save={save} />
  );
  const wrap = (body) => (
    <div className="bg-card rounded-2xl border border-border shadow-luxe p-4 space-y-3">{header}{body}{dialog}</div>
  );

  if (w.stopped && step !== 'done') {
    return wrap(
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">הסקירה השבועית מושבתת. הנתונים שלכם נשמרו.</p>
        <Button size="sm" variant="outline" onClick={() => save((s) => ({ weekly: { ...(s?.weekly || {}), stopped: false } }))}>חידוש</Button>
      </div>
    );
  }

  if (step === 'done') {
    return wrap(
      <div className="space-y-2">
        <p className="text-sm">{review?.total > 0 ? `נשמרו ${formatCurrency(review.total)}. תודה.` : 'נרשם שאין מה להוסיף השבוע. תודה.'}</p>
        {topic === 'upcoming' && <Link to="/upcoming" className="text-sm text-primary underline">נושא החודש: מה עוד צפוי בחודשים הקרובים?</Link>}
        {topic === 'envelopes' && <Link to="/savings" className="text-sm text-primary underline">נושא החודש: כמה לתכנן החודש לכל קופה</Link>}
      </div>
    );
  }

  if (state.doneThisWeek) return null;
  if (!isDue(w, new Date())) return null;

  const start = () => {
    const cats = reviewCategories(settings, state.txns, today);
    setReview({ id: newReviewId(), cats, idx: 0, items: [], total: 0 });
    setAmount('');
    setError('');
    setStep(cats.length ? 'cat' : 'readback');
  };

  const next = () => {
    const value = Number(amount) || 0;
    const items = [...review.items.filter((i) => i.category !== review.cats[review.idx]), { category: review.cats[review.idx], amount: value }];
    const idx = review.idx + 1;
    setReview({ ...review, items, idx });
    setAmount('');
    if (idx >= review.cats.length) setStep('readback');
  };

  const confirm = async () => {
    setSaving(true);
    setError('');
    try {
      const rows = weeklyTransactions(review.items, { reviewId: review.id, ownerId, today, source: 'web' });
      let total = 0;
      for (const row of rows) {
        const exists = await base44.entities.Transaction.filter({ owner_id: ownerId, reference: row.reference });
        if (!exists.length) await base44.entities.Transaction.create(row);
        total += row.amount;
      }
      const prev = await base44.entities.WeeklyCheckin.filter({ owner_id: ownerId, review_id: review.id });
      if (!prev.length) {
        await base44.entities.WeeklyCheckin.create({
          owner_id: ownerId, week: weekStart(today), review_id: review.id, channel: 'web', completed: true,
          nothing_to_add: total === 0, categories: review.cats, added_total: total,
        });
      }
      const t = monthlyTopic(settings, today);
      if (t) await save((s) => topicDone(s, t, today));
      setTopic(t);
      setReview({ ...review, total });
      setStep('done');
    } catch (e) {
      console.error(e);
      setError('השמירה לא הצליחה. אפשר לנסות שוב, ושום דבר לא יירשם פעמיים.');
    } finally {
      setSaving(false);
    }
  };

  const stop = () => save((s) => ({ weekly: { ...(s?.weekly || {}), stopped: true, stopped_at: today, stopped_via: 'web' } }));

  if (step === 'intro') {
    return wrap(
      <div className="space-y-2">
        <p className="text-xs text-muted-foreground">בודקים יחד אם שכחנו לרשום משהו מיום ראשון. זה לוקח פחות מדקה.</p>
        <div className="flex gap-2">
          <Button size="sm" onClick={start}>להתחיל</Button>
          <Button size="sm" variant="ghost" onClick={stop}>להפסיק את הסקירות</Button>
        </div>
      </div>
    );
  }

  if (step === 'cat') {
    const cat = review.cats[review.idx];
    const recorded = recordedThisWeek(state.txns, cat, today);
    return wrap(
      <div className="space-y-2">
        <p className="text-sm font-semibold">{getCategory(cat).label}</p>
        <p className="text-xs text-muted-foreground">נרשמו מיום ראשון {formatCurrency(recorded)}. היה עוד משהו שלא נרשם?</p>
        <Input type="number" inputMode="numeric" min="0" placeholder="סכום להוספה, או להשאיר ריק" value={amount} onChange={(e) => setAmount(e.target.value)} />
        <div className="flex gap-2">
          <Button size="sm" onClick={next}>{Number(amount) > 0 ? 'הבא' : 'אין מה להוסיף'}</Button>
          <Button size="sm" variant="ghost" onClick={stop}>להפסיק את הסקירות</Button>
        </div>
        <p className="text-[11px] text-muted-foreground">{review.idx + 1} מתוך {review.cats.length}</p>
      </div>
    );
  }

  // readback: מה יישמר, ורק אחרי אישור
  const toAdd = review.items.filter((i) => i.amount > 0);
  return wrap(
    <div className="space-y-2">
      {toAdd.length ? (
        <ul className="text-sm space-y-1">
          {toAdd.map((i) => <li key={i.category}>{getCategory(i.category).label}: {formatCurrency(i.amount)}</li>)}
        </ul>
      ) : (
        <p className="text-sm">{review.cats.length ? 'אישרתם שאין מה להוסיף השבוע.' : 'עוד אין מספיק תנועות כדי לבחור קטגוריות. אפשר לבחור אותן בהגדרות.'}</p>
      )}
      {error && <p className="text-xs text-destructive">{error}</p>}
      <div className="flex gap-2">
        <Button size="sm" onClick={confirm} disabled={saving}>{toAdd.length ? 'לשמור' : 'לאשר'}</Button>
        <Button size="sm" variant="ghost" onClick={start} disabled={saving}>לתקן</Button>
      </div>
      <p className="text-[11px] text-muted-foreground">הסקירה הבאה תופיע ביום {WEEK_DAYS[w.day]}.</p>
    </div>
  );
}
