import { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';

// קופה להוצאה צפויה: רק כשהמשפחה מאשרת. פתיחת קופה חדשה או קישור לקופה קיימת
export default function LinkGoalDialog({ open, onOpenChange, ownerId, item, goals, onSaved }) {
  const [goalId, setGoalId] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const canCreate = item.amount > 0 && item.due_date;

  const run = async (fn) => {
    setSaving(true);
    setError('');
    try {
      await fn();
      onSaved();
      onOpenChange(false);
    } catch (e) {
      console.error(e);
      setError('הפעולה לא הצליחה. אפשר לנסות שוב.');
    } finally {
      setSaving(false);
    }
  };

  const createGoal = () => run(async () => {
    const g = await base44.entities.SavingsGoal.create({
      owner_id: ownerId, name: item.name, target_amount: Number(item.amount), target_date: item.due_date, saved_amount: 0, template: '', upcoming_id: item.id,
    });
    await base44.entities.UpcomingExpense.update(item.id, { goal_id: g.id });
  });
  const linkGoal = () => run(() => base44.entities.UpcomingExpense.update(item.id, { goal_id: goalId }));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm" dir="rtl">
        <DialogHeader><DialogTitle>קופה ל{item.name}</DialogTitle></DialogHeader>
        <div className="space-y-3 text-sm">
          {canCreate ? (
            <Button onClick={createGoal} disabled={saving} className="w-full">לפתוח קופה חדשה בשם "{item.name}"</Button>
          ) : (
            <p className="text-xs text-muted-foreground">כדי לפתוח קופה חדשה צריך סכום ומועד. אפשר להשלים אותם בעריכה.</p>
          )}
          {goals.length > 0 && (
            <div className="space-y-2">
              <select className="h-9 rounded-lg border border-input bg-background px-2 text-sm w-full" value={goalId} onChange={(e) => setGoalId(e.target.value)}>
                <option value="">בחירת קופה קיימת</option>
                {goals.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
              </select>
              <Button variant="outline" onClick={linkGoal} disabled={!goalId || saving} className="w-full">לקשר לקופה הזו</Button>
            </div>
          )}
          {error && <p className="text-xs text-destructive">{error}</p>}
        </div>
      </DialogContent>
    </Dialog>
  );
}
