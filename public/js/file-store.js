// คลังไฟล์ของแฟ้มเอกสาร — เก็บในเบราว์เซอร์ของเครื่องนี้เท่านั้น (IndexedDB) ไม่ส่งขึ้นเซิร์ฟเวอร์ ไม่อยู่ในข้อมูลคดี
// files:   { id, caseId, slot, name, type, size, blob, order, addedAt }   slot = 'w:<พยาน>' | 'a:<แนบท้ายอะไร>' | 'c:court' | ''
// stamped: { key, caseId, sig, blob, pages, size, small }               key = caseId + '|' + ชื่อชิ้นงาน
// meta:    { caseId, prefix, opts, split: {witnessId: true}, stampName: {witnessId: 'ชื่อย่อ'}, court: {fileId: {date, title}} }
const DB = 'lawcraft-files', VER = 1;
let dbP = null;
function open() {
  return dbP ||= new Promise((res, rej) => {
    if (!('indexedDB' in window)) return rej(new Error('เบราว์เซอร์นี้เก็บไฟล์ในเครื่องไม่ได้'));
    const r = indexedDB.open(DB, VER);
    r.onupgradeneeded = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains('files')) db.createObjectStore('files', { keyPath: 'id' }).createIndex('caseId', 'caseId');
      if (!db.objectStoreNames.contains('stamped')) db.createObjectStore('stamped', { keyPath: 'key' }).createIndex('caseId', 'caseId');
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'caseId' });
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => { dbP = null; rej(r.error || new Error('เปิดคลังไฟล์ในเครื่องไม่ได้')); };
  });
}
const req = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
async function tx(store, mode, fn) {
  const db = await open();
  const t = db.transaction(store, mode), s = t.objectStore(store);
  const out = await fn(s);
  await new Promise((res, rej) => { t.oncomplete = res; t.onerror = () => rej(t.error); t.onabort = () => rej(t.error || new Error('ยกเลิก')); });
  return out;
}
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

export const listFiles = (caseId) => tx('files', 'readonly', (s) => req(s.index('caseId').getAll(caseId))).then((l) => l.sort((a, b) => a.order - b.order || a.addedAt - b.addedAt));
export async function addFiles(caseId, list) { // list: [{ file, slot }]
  const now = Date.now();
  const recs = list.map(({ file, slot }, i) => ({ id: uid(), caseId, slot: slot || '', name: file.name, type: file.type, size: file.size, blob: file, order: now + i, addedAt: now + i }));
  await tx('files', 'readwrite', (s) => { recs.forEach((r) => s.put(r)); });
  return recs;
}
export const updateFile = (id, patch) => tx('files', 'readwrite', async (s) => { const r = await req(s.get(id)); if (r) s.put({ ...r, ...patch }); });
export const deleteFile = (id) => tx('files', 'readwrite', (s) => { s.delete(id); });
export const getStamped = (key) => tx('stamped', 'readonly', (s) => req(s.get(key)));
export const putStamped = (rec) => tx('stamped', 'readwrite', (s) => { s.put(rec); });
export const deleteStamped = (key) => tx('stamped', 'readwrite', (s) => { s.delete(key); });
export const listStamped = (caseId) => tx('stamped', 'readonly', (s) => req(s.index('caseId').getAll(caseId)));
export const getMeta = (caseId) => tx('meta', 'readonly', (s) => req(s.get(caseId))).then((m) => ({ caseId, prefix: '', opts: {}, split: {}, stampName: {}, court: {}, ...(m || {}) }));
export const putMeta = (m) => tx('meta', 'readwrite', (s) => { s.put(m); });
