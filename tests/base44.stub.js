let get = () => [];
export const setExisting = (fn) => { get = fn; };
export const base44 = { entities: new Proxy({}, { get: (_t, name) => ({
  filter: async () => { const items = name === 'Transaction' ? [...get()] : []; items.items = items; return items; },
}) }) };
