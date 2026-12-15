// การเชื่อมต่อ Aiven for PostgreSQL (ฐานข้อมูลฎีกา) ร่วมกันของ api/precedents.js และ api/precedent.js — ใช้บทบาท lawcraft_reader (SELECT อย่างเดียว)
// ตั้งค่า (Vercel → Environment Variables): AIVEN_READER_URL (จำเป็น) · AIVEN_CA (PEM ของ Aiven; ไม่ตั้ง = ใช้ตัวที่ฝังใน api/_aiven-ca.js)
// ไฟล์ขึ้นต้นด้วย _ ใน api/ ไม่ถูกนับเป็นฟังก์ชัน
import pg from 'pg';
import CA from './_aiven-ca.js';

let pool;
// 57P05 = idle_session_timeout (เซิร์ฟเวอร์ตัด session ว่าง — ตั้งไว้ที่บทบาท lawcraft_reader 20 วิ เพราะ instance ของ Vercel ถูกพักจึงไม่ปิด connection เอง)
const CONN_ERR = new Set(['57P01', '57P02', '57P03', '57P05', '08000', '08001', '08003', '08004', '08006', 'ECONNRESET', 'ETIMEDOUT', 'EPIPE']);
const isConnErr = (e) => CONN_ERR.has(e?.code) || /terminat|Connection (terminated|ended)|timeout exceeded when trying to connect/i.test(e?.message || '');
const TOO_MANY = '53300'; // too_many_connections — โควตาของบทบาทเต็ม (instance อื่นถือ connection อยู่) → รอให้เซิร์ฟเวอร์ตัด session ว่างแล้วลองใหม่
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// ฐานข้อมูลเข้าไม่ได้เลย (เช่น บริการ Aiven ถูกปิด → DNS ของโฮสต์หายไป = ENOTFOUND) — ใช้แยกข้อความ 503 ออกจากข้อผิดพลาดอื่น
const DOWN = new Set(['ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'EHOSTUNREACH', 'ENETUNREACH']);
export const isDbDown = (e) => DOWN.has(e?.code) || isConnErr(e);
// แคชสำรองตอนฐานล่ม: CDN ของ Vercel ส่งผลลัพธ์ที่เคยแคชไว้ต่อได้สูงสุด 30 วันเมื่อฟังก์ชันตอบผิดพลาด (5xx) — ใส่ต่อท้าย Cache-Control ของคำตอบที่สำเร็จเท่านั้น
// ข้อผิดพลาดต้องตอบ no-store เสมอ เพื่อไม่ให้ทับของดีในแคช ; แคชของ CDN เริ่มใหม่ทุกครั้งที่ deploy
export const STALE_IF_ERROR = 'stale-if-error=2592000';

/** บน Cloudflare Workers: ใช้ Hyperdrive (env.HYPERDRIVE) — เชื่อมต่อใหม่ต่อคำขอ ไม่แชร์ pool ข้ามคำขอ (workers/index.js ตั้ง globalThis.__HYPERDRIVE_URL__) */
function workersClient() {
  const cs = globalThis.__HYPERDRIVE_URL__;
  if (!cs) return null;
  return {
    // โควตา connection เต็ม (53300) / เชื่อมต่อหลุด ตอนบอทเข้าพร้อมกัน → รอสั้นๆ แบบสุ่มแล้วลองใหม่ (รวม 3 ครั้ง) แทนการตอบ 503 ให้ Googlebot
    async query(sql, params) {
      for (let attempt = 0; ; attempt++) {
        const c = new pg.Client({ connectionString: cs, statement_timeout: 8000, query_timeout: 9000, connectionTimeoutMillis: 6000 });
        try {
          await c.connect();
          return await c.query(sql, params);
        } catch (e) {
          if (attempt >= 2 || !(e?.code === TOO_MANY || isConnErr(e))) throw e;
          await sleep(400 * (attempt + 1) + Math.floor(Math.random() * 400));
        } finally { c.end().catch(() => {}); }
      }
    },
  };
}

function raw() {
  if (pool) return pool;
  const url = process.env.AIVEN_READER_URL;
  if (!url) return null;
  const u = new URL(url); u.searchParams.delete('sslmode');
  // max 2 ต่อ instance (บทบาทมีโควตา 12 connection ร่วมกันทุก instance) · ว่าง 1.5 วิ ปล่อยคืน (คืนโควตาเร็ว กันบอทเข้าพร้อมกันหลาย instance แล้วได้ 500) · allowExitOnIdle ไม่ค้าง event loop
  pool = new pg.Pool({ connectionString: u.toString(), ssl: { ca: process.env.AIVEN_CA || CA, rejectUnauthorized: true }, max: 2, idleTimeoutMillis: 1500, connectionTimeoutMillis: 6000, statement_timeout: 8000, allowExitOnIdle: true, application_name: 'law-craft-web' });
  pool.on('error', () => { /* client ว่างที่ถูกเซิร์ฟเวอร์ตัด — pg เอาออกจากพูลให้เอง พูลยังใช้ต่อได้ */ });
  return pool;
}

/** คืนตัวห่อ { query } (null = ยังไม่ได้ตั้งค่า) — การเชื่อมต่อถูกตัดกลางคัน → สร้างพูลใหม่แล้วลองซ้ำ ; โควตา connection เต็ม → รอ 1.5 วิ แล้วลองซ้ำ (รวมไม่เกิน 3 ครั้ง) */
export function getPool() {
  const w = workersClient();
  if (w) return w;
  if (!raw()) return null;
  return {
    async query(sql, params) {
      for (let attempt = 0; ; attempt++) {
        try { return await raw().query(sql, params); } catch (e) {
          if (attempt >= 2) throw e;
          if (e?.code === TOO_MANY) { await sleep(1500); continue; }
          if (!isConnErr(e)) throw e;
          try { await pool?.end(); } catch { /* ข้าม */ }
          pool = null;
        }
      }
    },
  };
}
export const NOTICE = 'ข้อมูลเป็นคำพิพากษาย่อ (ย่อสั้น/ย่อยาว) ตามที่ศาลเผยแพร่ ไม่ใช่ข้อความคำพิพากษาฉบับเต็ม — ตรวจกับต้นฉบับจากแหล่งทางการของศาลฎีกาก่อนอ้างอิง';

/** URL เฉพาะของแต่ละฎีกา: /precedents/<เลขฎีกา>-<ปี>-<docId ของศาล>/ — ระบบหาจาก docId ท้ายสุดเท่านั้น (ส่วนหน้าเปลี่ยนได้โดยเด้งมา URL หลัก) */
export function precedentSlug(caseNo, year, docId) {
  const no = String(caseNo ?? '').replace(/[^0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'x';
  return `${no}-${Number(year) || 0}-${String(docId).replace(/[^0-9a-z]/gi, '')}`;
}
export const precedentPath = (caseNo, year, docId) => `/precedents/${precedentSlug(caseNo, year, docId)}/`;
/** แยก docId จาก slug (ส่วนท้ายหลังขีดสุดท้าย) หรือ null */
export const docIdFromSlug = (slug) => { const m = /-([0-9a-z]{1,20})$/i.exec(String(slug || '')); return m ? m[1] : null; };
