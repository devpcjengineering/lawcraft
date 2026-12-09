// POST /api/draft-petition  body { case, type, note?, texts? }  header Authorization: Bearer <access_token ของผู้ใช้ Supabase>
// → { title, kind, text, checklist, header, sources }  คีย์ OpenTyphoon อยู่บนเซิร์ฟเวอร์เท่านั้น
// GET /api/draft-petition?health=1 → { ok, configured } (ต้องล็อกอิน, ไม่เปิดเผยคีย์)
import config from '../public/js/config.js';
import { limited } from './_ratelimit.js';
import { slimCase } from '../shared/model.js';
import { draftPetition, extractFilerFromCase } from '../shared/petition-ai.js';
import { resolveDraftFiler } from '../shared/petition-filer.js';
import { draftComplaint } from '../shared/complaint-ai.js';

const MAX_BODY = 2 * 1024 * 1024;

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
    req.on('data', (c) => { n += c.length; if (n > MAX_BODY) { reject(new Error('ข้อมูลคดีใหญ่เกินไป')); req.destroy(); } else s += c; });
    req.on('end', () => { try { resolve(s ? JSON.parse(s) : {}); } catch { reject(new Error('JSON ไม่ถูกต้อง')); } });
    req.on('error', reject);
  });
}

function safeError(e) {
  const msg = String(e?.message || '');
  const code = e?.code || '';
  if (code === 'NO_KEY') return { status: 503, error: 'ยังไม่ได้ตั้งค่า TYPHOON_API_KEY' };
  if (code === 'BAD_KEY') return { status: 503, error: 'คีย์ Typhoon บนเซิร์ฟเวอร์ใช้ไม่ได้ กรุณาติดต่อผู้ดูแลระบบ' };
  if (e?.code === 'BAD_FILER' || e?.code === 'BAD_EXTRACT') return { status: 400, error: msg || 'ข้อมูลผู้ยื่นไม่ถูกต้อง' };
  if (e?.code === 'BAD_INPUT' || e?.code === 'BAD_OUTPUT') return { status: 400, error: msg || 'ร่างคำฟ้องไม่สำเร็จ' };
  if (msg.includes('ข้อมูลคดีใหญ่เกินไป') || msg.includes('JSON ไม่ถูกต้อง')) return { status: 400, error: msg };
  if (e?.name === 'AbortError') return { status: 504, error: 'ร่างคำร้องใช้เวลานานเกินไป กรุณาลองใหม่' };
  return { status: 500, error: 'ร่างคำร้องไม่สำเร็จ' };
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'GET') {
    if (!/(^|[?&])health=1/.test(req.url || '')) return res.status(405).json({ error: 'POST เท่านั้น' });
    if (!(await verifyUser(req).catch(() => null))) return res.status(401).json({ ok: false, error: 'ต้องเข้าสู่ระบบ' });
    return res.status(200).json({ ok: true, configured: !!(process.env.TYPHOON_API_KEY || '').trim() });
  }
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST เท่านั้น' });
  try {
    const user = await verifyUser(req);
    if (!user) return res.status(401).json({ error: 'ต้องเข้าสู่ระบบ' });
    // โมเดลใช้เวลาหลายสิบวินาที — จำกัด 8 ครั้ง/10 นาที/บัญชี (ต่อ instance)
    if (limited(req, res, { scope: 'draft-petition', key: user.id, limit: 8, windowMs: 10 * 60_000 })) {
      return res.status(429).json({ error: 'ร่างคำร้องถี่เกินไป กรุณารอสักครู่แล้วลองใหม่' });
    }
    const body = await readBody(req);
    const raw = body?.case;
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.parties)) return res.status(400).json({ error: 'ไม่มีข้อมูลคดี' });
    const c = slimCase(raw);
    const texts = Array.isArray(body?.texts)
      ? body.texts.slice(0, 40).map((x) => ({ name: String(x?.name || 'เอกสารแนบ').slice(0, 200), text: String(x?.text || '').slice(0, 80_000) })).filter((x) => x.text.trim())
      : [];
    if (body?.action === 'draft-complaint') {
      // บรรยายฟ้องคดีอาญาให้ครบองค์ประกอบ: charges = มาตราที่เลือก (กฎหมาย มาตรา องค์ประกอบ แนวบรรยาย) จากหน้าเว็บ
      const pl = (c.parties || []).filter((p) => p.role === 'plaintiff'), df = (c.parties || []).filter((p) => p.role === 'defendant');
      const nameOf = (p) => (p.kind === 'juristic' ? p.name : [p.prefix, p.first].filter(Boolean).join('') + (p.last ? ' ' + p.last : '')) || '';
      const out = await draftComplaint({
        story: String(body?.story || '').slice(0, 12000),
        charges: body?.charges,
        acts: String(body?.acts || 'auto'),
        when: body?.when && typeof body.when === 'object' ? body.when : {},
        parties: { plaintiff: pl.map(nameOf).filter(Boolean).join(' และ '), defendant: df.map(nameOf).filter(Boolean).join(' และ ') },
      });
      return res.status(200).json(out);
    }
    if (body?.action === 'extract-filer') {
      const role = String(body?.role || body?.filer?.role || 'จำเลย').trim().slice(0, 80);
      const out = await extractFilerFromCase({ case: c, role, texts });
      return res.status(200).json({ filer: out.filer });
    }
    const type = String(body?.type || '').trim().slice(0, 200);
    if (!type) return res.status(400).json({ error: 'กรอกประเภทหรือเรื่องคำร้องก่อน' });
    const note = String(body?.note || '').slice(0, 8000);
    const filerCheck = resolveDraftFiler(body?.filer, c);
    if (!filerCheck.ok) return res.status(400).json({ error: filerCheck.error });
    const out = await draftPetition({ case: c, type, note, texts, filer: filerCheck.filer });
    return res.status(200).json({
      title: out.title,
      kind: out.kind,
      text: out.text,
      checklist: out.checklist,
      header: out.header,
      filer: out.filer,
      sources: out.sources,
    });
  } catch (e) {
    console.error('api/draft-petition', e?.code || e?.name || 'error');
    const { status, error } = safeError(e);
    return res.status(status).json({ error });
  }
}
