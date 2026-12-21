// POST /api/court-track  body { court, caseNo, year }  header Authorization: Bearer <access_token ของผู้ใช้ Supabase>
// → { found, court, caseNo, fields, hearings: [{ date, iso, time, what, room, note }] }
// ค้นวันนัดพิจารณาจากระบบติดตามสำนวนคดีศาลยุติธรรม (ข้อมูลสาธารณะ) — ส่งออกไปเฉพาะ ศาล + เลขคดีดำ + ปี ไม่ส่งข้อมูลอื่นของสำนวน
import config from '../public/js/config.js';
import { limited } from './_ratelimit.js';
import { trackCase } from '../shared/court-track.js';

async function verifyUser(req) {
  const { url, anonKey } = config.supabase || {};
  if (!url || !anonKey) return null;
  const m = /^Bearer\s+(.+)$/i.exec(req.headers.authorization || '');
  if (!m) return null;
  const r = await fetch(`${url}/auth/v1/user`, { headers: { apikey: anonKey, Authorization: `Bearer ${m[1]}` } });
  if (!r.ok) return null;
  const u = await r.json().catch(() => null);
  return u?.id ? u : null;
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    if (req.body && typeof req.body === 'object') return resolve(req.body);
    let s = '', n = 0;
    req.on('data', (c) => { n += c.length; if (n > 4096) { reject(new Error('BAD')); req.destroy(); } else s += c; });
    req.on('end', () => { try { resolve(s ? JSON.parse(s) : {}); } catch { reject(new Error('BAD')); } });
    req.on('error', reject);
  });
}

const STATUS = { BAD_INPUT: 400, NO_COURT: 400, TIMEOUT: 504, UPSTREAM: 502 };

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST เท่านั้น' });
  try {
    const user = await verifyUser(req);
    if (!user) return res.status(401).json({ error: 'ต้องเข้าสู่ระบบ' });
    if (limited(req, res, { scope: 'court-track', key: user.id, limit: 20, windowMs: 10 * 60_000 })) {
      return res.status(429).json({ error: 'ค้นหาถี่เกินไป กรุณารอสักครู่แล้วลองใหม่' });
    }
    const b = await readBody(req);
    const str = (v, n) => String(v ?? '').trim().slice(0, n);
    const out = await trackCase({ court: str(b.court, 120), caseNo: str(b.caseNo, 40), year: str(b.year, 8) });
    return res.status(200).json(out);
  } catch (e) {
    const status = STATUS[e?.code] || (e?.message === 'BAD' ? 400 : 500);
    console.error('court-track', e?.code || e?.name || 'error');
    return res.status(status).json({ error: e?.code ? e.message : status === 400 ? 'คำขอไม่ถูกต้อง' : 'ค้นหาวันนัดไม่สำเร็จ', code: e?.code || '' });
  }
}
