let get = () => [];
let llm = async () => { throw new Error('no ai'); };
export const setExisting = (fn) => { get = fn; };
export const setLLM = (fn) => { llm = fn; };
export const base44 = {
  integrations: { Core: { InvokeLLM: (p) => llm(p) } },
  entities: new Proxy({}, { get: (_t, name) => ({
    filter: async () => { const items = name === 'Transaction' ? [...get()] : []; items.items = items; return items; },
  }) }),
};
