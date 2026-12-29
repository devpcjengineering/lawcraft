// เก็บข้อมูลทนายความในคดีเข้าสมุดรายชื่อให้เอง และเติมช่องว่างในคดีจากสมุด (กติกาอยู่ที่ /shared/counsel-book.js)
import { S, hooks } from './store.js';
import { counselToSave, fillCounsel, matchCounsel, counselKey } from '/shared/counsel-book.js';

const DROP = 'lc-book-dropped'; // ทนายที่ผู้ใช้ลบออกจากสมุดเอง: ไม่เพิ่มกลับให้อัตโนมัติ (กดปุ่มบันทึกเองได้)
const dropped = () => { try { return JSON.parse(localStorage.getItem(DROP)) || []; } catch { return []; } };
const setDropped = (l) => { try { localStorage.setItem(DROP, JSON.stringify(l.slice(-100))); } catch { /* ใช้งานต่อได้ */ } };
/** สมุดของตัวเองเท่านั้น (แอดมินเห็นรายการของผู้อื่นด้วย — ห้ามแก้) */
const mine = () => S.people.filter((x) => !S.uid || !x.user_id || x.user_id === S.uid);

const owner = new Map(); // caseId → เป็นคดีของตัวเอง
export const markOwnCase = (id) => owner.set(id, true);
async function isOwn(id) {
  if (!owner.has(id)) {
    try { owner.set(id, hooks.api.caseIsMine ? await hooks.api.caseIsMine(id) : true); } catch { return false; }
  }
  return owner.get(id);
}

let queue = Promise.resolve(); // บันทึกทีละครั้ง: แก้สองช่องติดกันไม่สร้างรายการซ้ำ
const run = (fn) => (queue = queue.then(fn, fn));

async function store(r) {
  await hooks.api.savePerson(r.rec);
  const at = S.people.findIndex((x) => x.id === r.rec.id);
  if (at >= 0) S.people[at] = r.rec; else S.people.push(r.rec);
}

/** เรียกเมื่อเปิดคดีหรือแก้ช่องทนายเสร็จ (path = ช่องที่แก้) */
export async function syncCounsel(path = '') {
  const c = S.c;
  if (!c || S.bookMode || !c.counsel?.enabled) return;
  if (path.startsWith('counsel.date') || path === 'counsel.enabled') return;
  if (/^counsel\.(first|last|license|idCard)$/.test(path)) {
    const rec = matchCounsel(mine(), c.counsel, { strict: true });
    if (rec && fillCounsel(c.counsel, rec.data)) {
      hooks.changed(); hooks.rerender();
      hooks.toast(`เติมข้อมูล “${rec.label}” จากสมุดรายชื่อให้แล้ว`);
    }
  }
  const snap = JSON.parse(JSON.stringify(c.counsel));
  return run(async () => {
    if (!counselToSave(mine(), snap) || !(await isOwn(c.id))) return;
    const r = counselToSave(mine(), snap);
    if (!r || (r.isNew && dropped().includes(counselKey(snap)))) return;
    try { await store(r); } catch { return; } // ไม่รบกวนงานในคดี: แก้ช่องถัดไปแล้วลองใหม่เอง
    if (r.isNew) hooks.toast(`เก็บ “${r.rec.label}” ลงสมุดรายชื่อให้แล้ว`);
  });
}

/** ปุ่ม “บันทึกลงสมุดรายชื่อ” */
export function saveCounselNow() {
  const cn = S.c.counsel;
  if (!String(cn.first || '').trim() && !String(cn.last || '').trim()) return hooks.toast('กรอกชื่อทนายความก่อนบันทึกลงสมุดรายชื่อ');
  return run(async () => {
    const r = counselToSave(mine(), cn, { manual: true });
    try { await store(r); } catch (e) { return hooks.toast('บันทึกไม่สำเร็จ: ' + e.message); }
    setDropped(dropped().filter((k) => k !== counselKey(cn)));
    hooks.toast(r.isNew ? `บันทึก “${r.rec.label}” ลงสมุดรายชื่อแล้ว` : `อัปเดต “${r.rec.label}” ในสมุดรายชื่อแล้ว`);
    hooks.rerender();
  });
}
/** ผู้ใช้ลบทนายออกจากสมุดเอง */
export const noteDropped = (rec) => {
  const k = rec?.kind === 'counsel' && counselKey(rec.data);
  if (k) setDropped([...dropped().filter((x) => x !== k), k]);
};
/** รอการบันทึกที่ค้างก่อนเปิดหน้าสมุด */
export const counselSettled = () => queue;
