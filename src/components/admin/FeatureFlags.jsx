import { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { ToggleLeft, Loader2 } from 'lucide-react';
import { FEATURE_LABELS } from '@shared/planning.js';

// הפעלת היכולות החדשות לכל משפחה בנפרד. כולן כבויות עד שמדליקים כאן
export default function FeatureFlags() {
  const [ownerId, setOwnerId] = useState('');
  const [row, setRow] = useState(undefined); // undefined = עוד לא חיפשו, null = אין הגדרות
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  const find = async () => {
    setBusy(true);
    setMsg('');
    try {
      const rows = await base44.entities.UserSettings.filter({ owner_id: ownerId.trim() });
      setRow(rows[0] || null);
    } catch {
      setMsg('החיפוש לא הצליח.');
    } finally {
      setBusy(false);
    }
  };

  const toggle = async (key, value) => {
    setBusy(true);
    setMsg('');
    try {
      const id = ownerId.trim();
      const rows = await base44.entities.UserSettings.filter({ owner_id: id });
      const cur = rows[0];
      const features = { ...(cur?.features || {}), [key]: value };
      const saved = cur
        ? await base44.entities.UserSettings.update(cur.id, { features })
        : await base44.entities.UserSettings.create({ owner_id: id, identify_mode: 'phone', features });
      setRow(saved);
    } catch {
      setMsg('השמירה לא הצליחה.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="bg-card rounded-2xl border border-border p-4 shadow-luxe space-y-3">
      <div className="flex items-center gap-2">
        <ToggleLeft className="w-4 h-4 text-primary" />
        <h2 className="font-heading font-bold text-base">יכולות חדשות למשפחה</h2>
      </div>
      <p className="text-xs text-muted-foreground">מזהה המשפחה (מספר הטלפון או המזהה שלה). כל היכולות כבויות עד שמדליקים אותן כאן.</p>
      <div className="flex gap-2">
        <Input dir="ltr" placeholder="מזהה משפחה" value={ownerId} onChange={(e) => { setOwnerId(e.target.value); setRow(undefined); }} />
        <Button onClick={find} disabled={!ownerId.trim() || busy}>{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : 'חיפוש'}</Button>
      </div>
      {row !== undefined && (
        <div className="space-y-2">
          {row === null && <p className="text-xs text-muted-foreground">למשפחה הזו עוד אין הגדרות. הדלקה תיצור אותן.</p>}
          {Object.entries(FEATURE_LABELS).map(([key, label]) => (
            <label key={key} className="flex items-center justify-between gap-2 text-sm">
              <span>{label}</span>
              <Switch checked={!!row?.features?.[key]} disabled={busy} onCheckedChange={(v) => toggle(key, v)} />
            </label>
          ))}
        </div>
      )}
      {msg && <p className="text-xs text-destructive">{msg}</p>}
    </div>
  );
}
