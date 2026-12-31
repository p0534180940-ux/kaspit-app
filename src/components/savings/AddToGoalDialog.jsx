import { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { toIso } from '@/lib/hebrewCalendar';
import { ENVELOPE_NOTE, setAsidePatch, monthOf } from '@shared/planning.js';

// הוספה לקופה נרשמת כתנועה מסוג "העברה לחיסכון" ולא כהוצאה רגילה
export default function AddToGoalDialog({ open, onOpenChange, ownerId, goal, suggested, envelopes = false, onSaved }) {
  const [amount, setAmount] = useState(suggested ? String(suggested) : '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const value = Number(amount);

  const save = async () => {
    setSaving(true);
    setError('');
    try {
      const today = toIso(new Date());
      await base44.entities.Transaction.create({
        type: 'expense',
        amount: value,
        category: 'savings_transfer',
        description: `העברה לחיסכון: ${goal.name}`,
        date: today,
        owner_id: ownerId,
        source: 'web',
        status: 'confirmed',
        reference: `goal:${goal.id}`,
      });
      // קוראים את הקופה מחדש לפני העדכון, כדי לא לדרוס הפקדה שנרשמה בינתיים (למשל בטלפון)
      const fresh = await base44.entities.SavingsGoal.get(goal.id);
      await base44.entities.SavingsGoal.update(goal.id, {
        saved_amount: (Number(fresh.saved_amount) || 0) + value,
        ...(envelopes ? setAsidePatch(fresh, monthOf(today), value) : {}),
      });
      onSaved();
      onOpenChange(false);
    } catch (e) {
      console.error(e);
      setError('השמירה לא הצליחה. כדאי לבדוק ברשימת התנועות לפני שמנסים שוב.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm" dir="rtl">
        <DialogHeader><DialogTitle>{envelopes ? `כסף שהנחתם בצד ל${goal.name}` : `הוספה ל${goal.name}`}</DialogTitle></DialogHeader>
        <Input type="number" autoFocus placeholder="סכום בשקלים" value={amount} onChange={(e) => setAmount(e.target.value)} />
        <p className="text-xs text-muted-foreground">הסכום יירשם כ"העברה לחיסכון" ולא יחושב כהוצאה.{envelopes ? ` ${ENVELOPE_NOTE}` : ''}</p>
        {error && <p className="text-xs text-destructive">{error}</p>}
        <Button onClick={save} disabled={!(value > 0) || saving} className="w-full">{envelopes ? 'רישום' : 'הוספה'}</Button>
      </DialogContent>
    </Dialog>
  );
}
