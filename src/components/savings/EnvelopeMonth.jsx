import { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { formatCurrency } from '@/lib/format';
import { toIso } from '@/lib/hebrewCalendar';
import { ENVELOPE_NOTE, envelopeMonth, suggestMonthly, planPatch, monthOf } from '@shared/planning.js';

// קופה בחודש הנוכחי: כמה תוכנן מול כמה הונח בצד. בלי נעילה ובלי הודעת כישלון
export default function EnvelopeMonth({ goal, onChanged }) {
  const today = toIso(new Date());
  const ym = monthOf(today);
  const m = envelopeMonth(goal, ym);
  const sug = suggestMonthly(goal, today);
  const [other, setOther] = useState(null);
  const [saving, setSaving] = useState(false);

  const plan = async (amount) => {
    setSaving(true);
    try {
      const fresh = await base44.entities.SavingsGoal.get(goal.id);
      await base44.entities.SavingsGoal.update(goal.id, planPatch(fresh, ym, amount));
      setOther(null);
      onChanged();
    } finally {
      setSaving(false);
    }
  };

  const show = (v) => (v === null ? 'לא ידוע' : formatCurrency(v));
  const sugText = {
    plan: `ההצעה: ${formatCurrency(sug.amount)} בחודש, למשך ${sug.months} חודשים`,
    overdue: `המועד עבר. חסרים ${formatCurrency(sug.remaining)}`,
    done: 'הקופה הגיעה ליעד',
    nodate: 'אין מועד לקופה, אז אין הצעה חודשית',
  }[sug.kind];

  return (
    <div className="rounded-xl bg-muted/50 p-3 space-y-2 text-xs">
      <div className="flex justify-between">
        <span>החודש תוכנן: <b>{show(m.planned)}</b></span>
        <span>הונח בצד: <b>{show(m.set_aside)}</b></span>
      </div>
      <p className="text-muted-foreground">{sugText}</p>
      {other !== null ? (
        <div className="flex gap-2">
          <Input type="number" min="0" autoFocus className="h-8" placeholder="סכום לחודש" value={other} onChange={(e) => setOther(e.target.value)} />
          <Button size="sm" disabled={saving || other === ''} onClick={() => plan(Number(other))}>שמירה</Button>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          {sug.kind === 'plan' && <Button size="sm" variant="outline" disabled={saving} onClick={() => plan(sug.amount)}>לאשר את ההצעה</Button>}
          <Button size="sm" variant="outline" disabled={saving} onClick={() => setOther('')}>סכום אחר</Button>
          <Button size="sm" variant="ghost" disabled={saving} onClick={() => plan(0)}>אפס החודש</Button>
        </div>
      )}
      <p className="text-[11px] text-muted-foreground">{ENVELOPE_NOTE}</p>
    </div>
  );
}
