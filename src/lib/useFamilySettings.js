import { useState, useEffect, useCallback } from 'react';
import { base44 } from '@/api/base44Client';
import { useUserIdentity } from '@/lib/userIdentity';

// הגדרות המשפחה (UserSettings) במקום אחד, כדי שהתפריט והדפים יראו אותו מצב
const cache = new Map();
const listeners = new Set();
const notify = () => listeners.forEach((fn) => fn());

async function fetchSettings(ownerId) {
  const rows = await base44.entities.UserSettings.filter({ owner_id: ownerId });
  cache.set(ownerId, rows[0] || null);
  notify();
  return rows[0] || null;
}

export default function useFamilySettings() {
  const { identity: ownerId } = useUserIdentity();
  const [, force] = useState(0);

  useEffect(() => {
    const fn = () => force((n) => n + 1);
    listeners.add(fn);
    return () => listeners.delete(fn);
  }, []);

  useEffect(() => {
    if (ownerId && !cache.has(ownerId)) fetchSettings(ownerId).catch(() => {});
  }, [ownerId]);

  const reload = useCallback(() => (ownerId ? fetchSettings(ownerId) : null), [ownerId]);

  // שמירה חלקית: קוראים מחדש לפני העדכון כדי לא לדרוס שינוי שנעשה בטלפון בינתיים
  const save = useCallback(async (patchOrFn) => {
    if (!ownerId) return null;
    const cur = await fetchSettings(ownerId);
    const patch = typeof patchOrFn === 'function' ? patchOrFn(cur) : patchOrFn;
    if (cur?.id) await base44.entities.UserSettings.update(cur.id, patch);
    else await base44.entities.UserSettings.create({ owner_id: ownerId, identify_mode: 'phone', ...patch });
    return fetchSettings(ownerId);
  }, [ownerId]);

  return { ownerId, settings: cache.get(ownerId) ?? null, loaded: cache.has(ownerId), reload, save };
}
