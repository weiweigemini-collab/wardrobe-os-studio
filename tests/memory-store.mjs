// 測試用：模擬 Netlify Blobs 的記憶體版本
export function memoryStore() {
  const m = new Map();
  return {
    m,
    async get(k, o) { if (!m.has(k)) return null; const v = m.get(k); return o?.type === 'json' ? JSON.parse(v) : v; },
    async set(k, v) { m.set(k, String(v)); },
    async setJSON(k, v) { m.set(k, JSON.stringify(v)); },
    async getMetadata(k) { return m.has(k) ? { metadata: {} } : null; },
  };
}
