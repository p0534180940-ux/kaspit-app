import { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  UPCOMING_SECTIONS, HEBREW_MONTH_KEYS, hebrewYearOf, hebrewYearLabel, hebrewMonthStart, hebrewMonthIn, sectionLabel,
} from '@shared/planning.js';

const sel = 'h-9 rounded-lg border border-input bg-background px-2 text-sm w-full';

export default function UpcomingForm({ open, onOpenChange, ownerId, item, today, onSaved }) {
  const def = hebrewMonthIn(1, today);
  const thisYear = hebrewYearOf(today);
  const [section, setSection] = useState(item?.section || 'holidays');
  const [name, setName] = useState(item?.name || '');
  const [unknown, setUnknown] = useState(item ? !(item.amount > 0) : false);
  const [amount, setAmount] = useState(item?.amount > 0 ? String(item.amount) : '');
  const [month, setMonth] = useState(item?.heb_month || def.heb_month);
  const [year, setYear] = useState(String(item?.heb_year || def.heb_year));
  const [note, setNote] = useState(item?.note || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const valid = (name.trim() || section) && (unknown || Number(amount) > 0);

  const save = async () => {
    setSaving(true);
    setError('');
    try {
      const data = {
        section,
        name: name.trim() || sectionLabel(section),
        amount: unknown ? null : Number(amount),
        amount_unknown: unknown,
        heb_month: month,
        heb_year: Number(year),
        due_date: hebrewMonthStart(month, Number(year), today) || null,
        note: note.trim(),
      };
      if (item?.id) await base44.entities.UpcomingExpense.update(item.id, data);
      else await base44.entities.UpcomingExpense.create({ owner_id: ownerId, source: 'web', ...data });
      onSaved();
      onOpenChange(false);
    } catch (e) {
      console.error(e);
      setError('השמירה לא הצליחה. אפשר לנסות שוב.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto" dir="rtl">
        <DialogHeader><DialogTitle>{item ? 'עריכת הוצאה צפויה' : 'הוצאה צפויה'}</DialogTitle></DialogHeader>
        <div className="space-y-3 text-sm">
          <label className="block space-y-1">
            <span className="text-xs text-muted-foreground">סעיף</span>
            <select className={sel} value={section} onChange={(e) => setSection(e.target.value)}>
              {UPCOMING_SECTIONS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
            </select>
          </label>
          <label className="block space-y-1">
            <span className="text-xs text-muted-foreground">שם</span>
            <Input placeholder={sectionLabel(section)} value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <div className="space-y-1">
            <span className="text-xs text-muted-foreground">סכום משוער</span>
            <Input type="number" min="0" disabled={unknown} placeholder="בשקלים" value={unknown ? '' : amount} onChange={(e) => setAmount(e.target.value)} />
            <label className="flex items-center gap-2 text-xs">
              <Checkbox checked={unknown} onCheckedChange={(v) => setUnknown(!!v)} />
              עוד לא ידוע
            </label>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="block space-y-1">
              <span className="text-xs text-muted-foreground">חודש</span>
              <select className={sel} value={month} onChange={(e) => setMonth(e.target.value)}>
                {HEBREW_MONTH_KEYS.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-xs text-muted-foreground">שנה</span>
              <select className={sel} value={year} onChange={(e) => setYear(e.target.value)}>
                {[thisYear, thisYear + 1, thisYear + 2].map((y) => <option key={y} value={y}>{hebrewYearLabel(y)}</option>)}
              </select>
            </label>
          </div>
          <label className="block space-y-1">
            <span className="text-xs text-muted-foreground">הערה</span>
            <Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
          {error && <p className="text-xs text-destructive">{error}</p>}
          <Button onClick={save} disabled={!valid || saving} className="w-full">שמירה</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
