import { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { X, Plus } from 'lucide-react';
import CategorySelect from '@/components/CategorySelect';
import { weeklySettings, WEEK_DAYS, MAX_WEEKLY_CATEGORIES } from '@shared/planning.js';

const HOURS = Array.from({ length: 16 }, (_, i) => i + 7); // 7:00 עד 22:00

// יום, שעה, עד שלוש קטגוריות, והפסקה או חידוש. ההגדרות משותפות לאתר ולשיחה הנכנסת
export default function WeeklySettingsDialog({ open, onOpenChange, settings, save }) {
  const w = weeklySettings(settings);
  const [day, setDay] = useState(String(w.day));
  const [hour, setHour] = useState(String(w.hour));
  const [cats, setCats] = useState(w.categories);
  const [saving, setSaving] = useState(false);

  const store = async (extra = {}) => {
    setSaving(true);
    try {
      await save((s) => ({
        weekly: { ...(s?.weekly || {}), day: Number(day), hour: Number(hour), categories: [...new Set(cats)].slice(0, MAX_WEEKLY_CATEGORIES), ...extra },
      }));
      onOpenChange(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm" dir="rtl">
        <DialogHeader><DialogTitle>הגדרות הסקירה השבועית</DialogTitle></DialogHeader>
        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1">
            <p className="text-xs text-muted-foreground">יום</p>
            <Select value={day} onValueChange={setDay}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{WEEK_DAYS.map((d, i) => <SelectItem key={i} value={String(i)}>{d}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <p className="text-xs text-muted-foreground">משעה</p>
            <Select value={hour} onValueChange={setHour}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{HOURS.map((h) => <SelectItem key={h} value={String(h)}>{`${h}:00`}</SelectItem>)}</SelectContent>
            </Select>
          </div>
        </div>
        <div className="space-y-2">
          <p className="text-xs text-muted-foreground">קטגוריות לסקירה (עד שלוש). בלי בחירה, נבחרות שלוש הקטגוריות שנרשמו הכי הרבה בחודשיים האחרונים.</p>
          {cats.map((c, i) => (
            <div key={i} className="flex gap-1 items-center">
              <CategorySelect type="expense" value={c} onChange={(v) => setCats(cats.map((x, j) => (j === i ? v : x)))} className="flex-1" />
              <Button size="icon" variant="ghost" onClick={() => setCats(cats.filter((_, j) => j !== i))} aria-label="הסרה"><X className="w-4 h-4" /></Button>
            </div>
          ))}
          {cats.length < MAX_WEEKLY_CATEGORIES && (
            <Button size="sm" variant="outline" onClick={() => setCats([...cats, 'food'])}><Plus className="w-4 h-4 ml-1" />הוספת קטגוריה</Button>
          )}
        </div>
        <Button onClick={() => store()} disabled={saving} className="w-full">שמירה</Button>
        {w.stopped ? (
          <Button variant="outline" onClick={() => store({ stopped: false })} disabled={saving} className="w-full">חידוש הסקירות</Button>
        ) : (
          <Button variant="ghost" onClick={() => store({ stopped: true, stopped_via: 'web' })} disabled={saving} className="w-full">הפסקת הסקירות (הנתונים נשמרים)</Button>
        )}
      </DialogContent>
    </Dialog>
  );
}
