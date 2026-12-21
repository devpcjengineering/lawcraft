// ค้นหาวันนัดพิจารณาจากระบบติดตามสำนวนคดีศาลยุติธรรม (cios.coj.go.th/tracking) — ข้อมูลสาธารณะ ไม่ต้องล็อกอิน
// ขั้นตอนเหมือนเบราว์เซอร์:
//   1. GET  /tracking/                 → cookie ของ session + <meta name="csrf-token"> + รายชื่อศาล/อักษรย่อคดี
//   2. POST /tracking/searchcase.html  (JSON + X-CSRF-Token) → { status: 'success', r: '<token>' }
//   3. GET  /tracking/trkresdt.html?tk=<token>  (cookie เดิม) → หน้ารายละเอียด: ข้อมูลคดี + ตารางนัด
// เรียกจากฝั่งเซิร์ฟเวอร์เท่านั้น (api/court-track.js) — เบราว์เซอร์เรียกตรงไม่ได้เพราะ CORS และ cookie ข้ามโดเมน
const BASE = 'https://cios.coj.go.th/tracking/';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const TH_MONTHS = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];

const fail = (code, message) => Object.assign(new Error(message), { code });
const decode = (s) => String(s || '')
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'")
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n));
const text = (html) => decode(String(html || '').replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
const arabic = (s) => String(s || '').replace(/[๐-๙]/g, (d) => String('๐๑๒๓๔๕๖๗๘๙'.indexOf(d)));
const squash = (s) => String(s || '').replace(/\s+/g, '');

/** “คม90”, “คม.90”, “คม 90/2569”, “อ.123” → { type: 'คม', no: '90', year: '2569' | '' } */
export function splitBlackNo(raw, yearRaw = '') {
  const s = arabic(raw).trim();
  const m = /^([^\d\s./]*)[\s.]*(\d+)(?:\s*\/\s*(\d{4}))?/.exec(s);
  if (!m) return { type: '', no: '', year: arabic(yearRaw).replace(/\D/g, '') };
  return { type: m[1].replace(/\./g, '').trim(), no: m[2], year: m[3] || arabic(yearRaw).replace(/\D/g, '') };
}

/** “14 ธันวาคม 2569” → “2026-12-14” (ไม่รู้จักรูปแบบ = '') */
export function thaiDateToIso(s) {
  const m = /(\d{1,2})\s+(\S+)\s+(\d{4})/.exec(arabic(s));
  if (!m) return '';
  const mo = TH_MONTHS.indexOf(m[2]);
  if (mo < 0) return '';
  const y = +m[3] > 2400 ? +m[3] - 543 : +m[3];
  return `${y}-${String(mo + 1).padStart(2, '0')}-${String(+m[1]).padStart(2, '0')}`;
}

const options = (html, id) => {
  const sel = new RegExp(`<select[^>]*id=["']${id}["'][\\s\\S]*?</select>`, 'i').exec(html);
  if (!sel) return [];
  return [...sel[0].matchAll(/<option[^>]*value=["']([^"']*)["'][^>]*>([^<]*)/gi)].map((m) => [decode(m[1]).trim(), text(m[2])]).filter(([v]) => v);
};

/** หน้าแรก → { csrf, courts: [[รหัส, ชื่อศาล]], types: [อักษรย่อ] } */
export function parseHome(html) {
  const meta = /<meta[^>]*name=["']csrf-token["'][^>]*>/i.exec(html);
  const csrf = meta ? (/content=["']([^"']+)["']/i.exec(meta[0]) || [])[1] || '' : '';
  return { csrf, courts: options(html, 'CourtNameSel'), types: options(html, 'CaseTypeSel').map(([v]) => v) };
}

/** ชื่อศาลในสำนวน → รหัสศาลของระบบศาล (เทียบชื่อโดยไม่สนช่องว่าง) ; ส่งรหัสมาเองก็ได้ */
export function courtCode(courts, name) {
  const want = squash(name);
  if (!want) return '';
  const hit = courts.find(([code]) => code === name) || courts.find(([, n]) => squash(n) === want);
  return hit ? hit[0] : '';
}

/** หน้ารายละเอียด → { fields: {ป้าย: ค่า}, hearings: [{ date, iso, time, what, room, note }] } */
export function parseDetail(html) {
  const body = String(html || '').replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, '');
  const fields = {};
  for (const m of body.matchAll(/<p[^>]*>([^<]*:)\s*<\/p>[\s\S]{0,400}?<h6[^>]*>([\s\S]*?)<\/h6>/gi)) {
    const k = text(m[1]).replace(/:$/, '').trim();
    if (k) fields[k] = text(m[2]);
  }
  if (squash(fields['เลขคดีแดง']) === '/') fields['เลขคดีแดง'] = '';
  const hearings = [];
  for (const tb of body.matchAll(/<table[\s\S]*?<\/table>/gi)) {
    const rows = [...tb[0].matchAll(/<tr[\s\S]*?<\/tr>/gi)].map((tr) => [...tr[0].matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/gi)].map((c) => text(c[1]))).filter((r) => r.some(Boolean));
    const head = rows[0] || [], at = (k) => head.indexOf(k);
    if (at('วันที่นัด') < 0) continue;
    for (const r of rows.slice(1)) {
      const get = (k) => (at(k) >= 0 ? r[at(k)] || '' : '');
      const date = get('วันที่นัด');
      if (!date) continue;
      hearings.push({ date, iso: thaiDateToIso(date), time: arabic(get('เวลา')), what: get('ข้อมูลการนัด'), room: get('ห้องพิจารณาคดี'), note: get('หมายเหตุ') });
    }
  }
  hearings.sort((a, b) => (a.iso + a.time).localeCompare(b.iso + b.time));
  return { fields, hearings };
}

const cookieOf = (res) => {
  const list = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : String(res.headers.get('set-cookie') || '').split(/,(?=\s*[^;,=\s]+=)/);
  return list.map((c) => String(c).split(';')[0].trim()).filter(Boolean);
};

/**
 * ค้นคดีจากระบบศาล
 * @param {{court: string, caseNo: string, year?: string}} q  ชื่อศาลตามสำนวน (หรือรหัสศาล), เลขคดีดำ “คม90”, ปี พ.ศ.
 * @returns {Promise<{found: boolean, court: string, caseNo: string, fields: object, hearings: object[]}>}
 */
export async function trackCase(q, { fetchImpl = fetch, timeoutMs = 20000 } = {}) {
  const { type, no, year } = splitBlackNo(q?.caseNo, q?.year);
  if (!no || !year) throw fail('BAD_INPUT', 'ระบุเลขคดีดำและปี พ.ศ. ก่อน เช่น คม90/2569');
  if (!type) throw fail('BAD_INPUT', 'เลขคดีดำต้องมีอักษรย่อนำหน้า เช่น อ123 หรือ คม90');
  if (!String(q?.court || '').trim()) throw fail('BAD_INPUT', 'ระบุศาลก่อน');
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), timeoutMs);
  const jar = new Map();
  const keep = (res) => { for (const c of cookieOf(res)) { const i = c.indexOf('='); if (i > 0) jar.set(c.slice(0, i), c); } return res; };
  const call = async (path, init = {}) => {
    const headers = { 'User-Agent': UA, 'Accept-Language': 'th,en;q=0.8', ...(jar.size ? { Cookie: [...jar.values()].join('; ') } : {}), ...init.headers };
    const res = keep(await fetchImpl(BASE + path, { ...init, headers, signal: ctl.signal, redirect: 'follow' }));
    return res;
  };
  try {
    const loadHome = async () => {
      const r = await call('');
      if (!r.ok) throw fail('UPSTREAM', `ระบบศาลไม่ตอบ (${r.status})`);
      const home = parseHome(await r.text());
      if (!home.csrf) throw fail('UPSTREAM', 'อ่านหน้าระบบศาลไม่ได้ (ไม่พบ CSRF token)');
      return home;
    };
    let home = await loadHome();
    const code = courtCode(home.courts, String(q.court).trim());
    if (!code) throw fail('NO_COURT', `ไม่พบ “${String(q.court).trim()}” ในรายชื่อศาลของระบบติดตามสำนวนคดี — ตรวจชื่อศาลในสำนวนให้ตรงกับชื่อเต็มของศาล`);
    if (home.types.length && !home.types.includes(type)) throw fail('BAD_INPUT', `ระบบศาลไม่มีอักษรย่อคดี “${type}”`);
    const search = () => call('searchcase.html', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-CSRF-Token': home.csrf, Referer: BASE, Origin: 'https://cios.coj.go.th', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({ CaseTypeSel: type, CaseNo: no, CaseYear: year, CourtNameSel: code }),
    });
    let r = await search(), data = r.ok ? await r.json().catch(() => null) : null;
    if (r.status === 403 || r.status === 419 || data?.status === 'csrf_error') { // token หมดอายุ → โหลดหน้าแรกใหม่แล้วลองอีกครั้งเดียว
      home = await loadHome();
      r = await search(); data = r.ok ? await r.json().catch(() => null) : null;
    }
    if (!r.ok) throw fail('UPSTREAM', `ระบบศาลไม่ตอบ (${r.status})`);
    const courtName = (home.courts.find(([c]) => c === code) || [])[1] || String(q.court).trim();
    const caseNo = `${type}${no}/${year}`;
    if (data?.status !== 'success' || !data.r) return { found: false, court: courtName, caseNo, fields: {}, hearings: [] };
    const d = await call(`trkresdt.html?tk=${encodeURIComponent(data.r)}`, { headers: { Referer: BASE } });
    if (!d.ok) throw fail('UPSTREAM', `ระบบศาลไม่ตอบ (${d.status})`);
    return { found: true, court: courtName, caseNo, ...parseDetail(await d.text()) };
  } catch (e) {
    if (e?.name === 'AbortError') throw fail('TIMEOUT', 'ระบบศาลตอบช้าเกินไป กรุณาลองใหม่');
    if (e?.code) throw e;
    throw fail('UPSTREAM', 'เชื่อมต่อระบบศาลไม่สำเร็จ กรุณาลองใหม่');
  } finally { clearTimeout(timer); }
}
