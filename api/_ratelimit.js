// จำกัดอัตราการเรียกแบบง่ายต่อ instance (หน่วยความจำของฟังก์ชัน) — กันสคริปต์ยิงถี่จากที่อยู่เดียวกันให้ฐานข้อมูล/Chrome ทำงานหนัก
// ไม่ใช่การจำกัดทั่วทั้งระบบ (หลาย instance แยกกันนับ) แต่ช่วยลดภาระได้มาก ; คำขอที่ CDN ตอบจากแคชไม่ถึงฟังก์ชันจึงไม่ถูกนับ
// ไฟล์ขึ้นต้นด้วย _ ใน api/ ไม่ถูกนับเป็นฟังก์ชัน
const buckets = new Map(); // key → { n, reset }
const MAX_KEYS = 5000;

export function clientIp(req) {
  const h = req.headers || {};
  const v = h['cf-connecting-ip'] || h['x-real-ip'] || String(h['x-forwarded-for'] || '').split(',')[0];
  return String(v || 'unknown').trim().slice(0, 64);
}

/** true = เกินโควตา (ควรตอบ 429) ; ตั้ง header Retry-After ให้เมื่อเกิน */
export function limited(req, res, { scope, limit, windowMs, key }) {
  const now = Date.now();
  const k = `${scope}:${key || clientIp(req)}`;
  let b = buckets.get(k);
  if (!b || b.reset <= now) {
    if (buckets.size >= MAX_KEYS) for (const [kk, bb] of buckets) if (bb.reset <= now || buckets.size >= MAX_KEYS) buckets.delete(kk);
    b = { n: 0, reset: now + windowMs };
    buckets.set(k, b);
  }
  b.n++;
  if (b.n <= limit) return false;
  res.setHeader('Retry-After', String(Math.max(1, Math.ceil((b.reset - now) / 1000))));
  return true;
}
