import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import useFamilySettings from '@/lib/useFamilySettings';
import { toIso } from '@/lib/hebrewCalendar';
import { formatCurrency } from '@/lib/format';
import { Button } from '@/components/ui/button';
import { Plus, Pencil, Trash2, PiggyBank } from 'lucide-react';
import UpcomingForm from '@/components/upcoming/UpcomingForm';
import LinkGoalDialog from '@/components/upcoming/LinkGoalDialog';
import { FEATURES, featureOn, sortUpcoming, sectionLabel, upcomingLabel } from '@shared/planning.js';

// "מה עוד צפוי?": הוצאות גדולות שהמשפחה יודעת שיגיעו. הקרוב ראשון
export default function Upcoming() {
  const { ownerId, settings, loaded } = useFamilySettings();
  const [items, setItems] = useState([]);
  const [goals, setGoals] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(null);
  const [formOpen, setFormOpen] = useState(false);
  const [linking, setLinking] = useState(null);
  const today = toIso(new Date());

  const load = useCallback(async () => {
    if (!ownerId) return;
    const [rows, g] = await Promise.all([
      base44.entities.UpcomingExpense.filter({ owner_id: ownerId }, 'due_date', 500).catch(() => []),
      base44.entities.SavingsGoal.filter({ owner_id: ownerId }, 'target_date', 200).catch(() => []),
    ]);
    setItems(rows.items || rows);
    setGoals(g.items || g);
    setLoading(false);
  }, [ownerId]);

  useEffect(() => { load(); }, [load]);

  if (!loaded) return null;
  if (!featureOn(settings, FEATURES.upcoming)) {
    return <p className="text-sm text-muted-foreground">היכולת הזו עוד לא פעילה בחשבון שלכם.</p>;
  }

  const open = (item) => { setEditing(item); setFormOpen(true); };
  const remove = async (item) => {
    if (!window.confirm(`למחוק את "${item.name}"?`)) return;
    await base44.entities.UpcomingExpense.delete(item.id);
    load();
  };
  const list = sortUpcoming(items, today);
  const goalOf = (id) => goals.find((g) => g.id === id);

  return (
    <div className="space-y-4 pb-8">
      <div className="flex items-center justify-between">
        <h1>מה עוד צפוי?</h1>
        <Button size="sm" onClick={() => open(null)}><Plus className="w-4 h-4 ml-1" />הוצאה צפויה</Button>
      </div>
      <p className="text-sm text-muted-foreground">הוצאות גדולות שאתם יודעים שיגיעו בחודשים הקרובים, כדי שלא יפתיעו.</p>
      {loading ? (
        <div className="h-24 bg-muted animate-pulse rounded-2xl" />
      ) : list.length === 0 ? (
        <p className="text-sm text-muted-foreground">עוד לא נרשמו הוצאות צפויות.</p>
      ) : (
        list.map((e) => {
          const goal = goalOf(e.goal_id);
          const past = e.due_date && e.due_date.slice(0, 7) < today.slice(0, 7);
          return (
            <div key={e.id} className="bg-card rounded-2xl border border-border shadow-luxe p-4 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-bold text-sm">{e.name}</p>
                  <p className="text-[11px] text-muted-foreground">{sectionLabel(e.section)} · {upcomingLabel(e)}{past ? ' · המועד עבר' : ''}</p>
                </div>
                <div className="flex">
                  <Button size="icon" variant="ghost" onClick={() => open(e)} aria-label="עריכה"><Pencil className="w-4 h-4" /></Button>
                  <Button size="icon" variant="ghost" onClick={() => remove(e)} aria-label="מחיקה"><Trash2 className="w-4 h-4" /></Button>
                </div>
              </div>
              <p className="text-sm font-semibold">{e.amount > 0 ? formatCurrency(e.amount) : 'סכום לא ידוע'}</p>
              {e.note && <p className="text-xs text-muted-foreground">{e.note}</p>}
              {goal ? (
                <Link to="/savings" className="text-xs text-primary underline">מקושר לקופה: {goal.name}</Link>
              ) : (
                <Button size="sm" variant="outline" className="w-full" onClick={() => setLinking(e)}>
                  <PiggyBank className="w-4 h-4 ml-2" />לפתוח קופה או לקשר לקופה קיימת
                </Button>
              )}
            </div>
          );
        })
      )}
      {formOpen && (
        <UpcomingForm key={editing?.id || 'new'} open={formOpen} onOpenChange={setFormOpen} ownerId={ownerId} item={editing} today={today} onSaved={load} />
      )}
      {linking && (
        <LinkGoalDialog open={!!linking} onOpenChange={(v) => !v && setLinking(null)} ownerId={ownerId} item={linking} goals={goals} onSaved={load} />
      )}
    </div>
  );
}
