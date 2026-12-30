// תחליף מקומי ל-b44.ts: מסד בזיכרון, בלי Supabase ובלי רשת
export const store: Record<string, any[]> = {};
export const mails: any[] = [];
let n = 0;
const match = (r: any, q: any) => Object.entries(q || {}).every(([k, v]) => r[k] === v);
const entity = (name: string) => {
  const rows = () => (store[name] ||= []);
  const find = (id: string) => rows().find((r) => r.id === id);
  return {
    filter: async (q: any) => structuredClone(rows().filter((r) => match(r, q))),
    list: async () => structuredClone(rows()),
    get: async (id: string) => { const r = find(id); if (!r) throw new Error('Not found'); return structuredClone(r); },
    create: async (o: any) => { const r = { ...structuredClone(o), id: String(++n), created_date: new Date().toISOString() }; rows().push(r); return structuredClone(r); },
    update: async (id: string, p: any) => { const r = find(id); if (!r) throw new Error('Not found'); Object.assign(r, structuredClone(p)); return structuredClone(r); },
    delete: async (id: string) => { store[name] = rows().filter((r) => r.id !== id); },
  };
};
const entities: any = new Proxy({}, { get: (_t, k: string) => entity(k) });
export const speech = { next: '' };
const Core = {
  SendEmail: async (m: any) => { mails.push(m); return { ok: true }; },
  UploadPublicFile: async () => ({ file_url: 'x' }),
  TranscribeAudio: async () => speech.next,
  InvokeLLM: async () => speech.next,
};
export const secrets = { get: (k: string) => (k === 'IVR_API_KEY' ? 'k' : '') };
export const createClientFromRequest = () => ({ asServiceRole: { entities, integrations: { Core } }, functions: { invoke: async () => ({}) } });
export const isCronCall = async () => false;
