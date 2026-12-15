// หน้าลงทะเบียนปรึกษากฎหมาย: ตรวจเบอร์มือถือไทย แล้วส่งเข้าตาราง inquiries ชุดเดียวกับหน้าติดต่อ
const RL_KEY = 'lc-inquiry-sent', RL_WIN = 3600_000;
export const RL_MAX = 5;

export const cleanPhone = (v) => String(v || '').replace(/[\s\-().]/g, '');

/** รับ 0xx / +66xx แล้วคืนเบอร์ในประเทศ 10 หลัก (ถ้าแปลงได้) */
export function nationalPhone(v) {
  let d = cleanPhone(v).replace(/^\+/, '');
  if (d.startsWith('66') && d.length >= 11) d = `0${d.slice(2)}`;
  return d.slice(0, 11);
}

/** จัดรูปแบบ 08x-xxx-xxxx */
export function formatPhone(v) {
  const d = nationalPhone(v).replace(/\D/g, '').slice(0, 10);
  if (d.length <= 3) return d;
  if (d.length <= 6) return `${d.slice(0, 3)}-${d.slice(3)}`;
  return `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}`;
}

/** เบอร์มือถือไทย 10 หลัก ขึ้นต้น 06 / 08 / 09 (หรือ +66 รูปแบบเดียวกัน) */
export function validMobile(v) {
  const d = nationalPhone(v).replace(/\D/g, '');
  return /^0[689]\d{8}$/.test(d);
}

export function consultPayload(phone) {
  const n = nationalPhone(phone).replace(/\D/g, '').slice(0, 10);
  return {
    name: 'ไม่ระบุชื่อ',
    contact: `โทร ${n}`,
    topic: 'ปรึกษากฎหมายเบื้องต้น',
    message: 'ลงทะเบียนจากหน้าปรึกษากฎหมาย (/consult/) โดยกรอกเบอร์โทรศัพท์ ให้ทีมงานติดต่อกลับเพื่อให้คำปรึกษาเบื้องต้น',
    consent: true,
  };
}

export const sentTimes = () => { try { return (JSON.parse(localStorage.getItem(RL_KEY)) || []).filter((t) => Date.now() - t < RL_WIN); } catch { return []; } };
export const markSent = () => { try { localStorage.setItem(RL_KEY, JSON.stringify([...sentTimes(), Date.now()])); } catch { /* ไม่มี localStorage ก็ข้าม */ } };

export async function sendInquiry(payload, honeypot) {
  const sb = await import('/js/config.js').then((m) => m.default?.supabase).catch(() => null);
  let res;
  try {
    if (sb?.url && sb?.anonKey) {
      res = await fetch(`${sb.url.replace(/\/$/, '')}/rest/v1/inquiries`, {
        method: 'POST',
        headers: { apikey: sb.anonKey, Authorization: `Bearer ${sb.anonKey}`, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
        body: JSON.stringify(payload),
      });
    } else {
      res = await fetch('/api/inquiry', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...payload, topic: payload.topic || '', website: honeypot }) });
    }
  } catch {
    throw new Error('ส่งไม่สำเร็จ — ตรวจสอบการเชื่อมต่ออินเทอร์เน็ตแล้วลองอีกครั้ง');
  }
  if (res.ok) return;
  let detail = '';
  try { const j = await res.json(); detail = j.error || j.message || ''; } catch { /* ไม่ใช่ JSON */ }
  if (res.status === 429) throw new Error('ส่งข้อความบ่อยเกินไป กรุณาลองใหม่ภายหลัง');
  if (res.status === 400 && detail && !/[a-z]{4}/i.test(detail)) throw new Error(detail);
  if (res.status === 400 || res.status === 422) throw new Error('ข้อมูลไม่ครบหรือไม่ถูกต้องตามที่ระบบกำหนด กรุณาตรวจสอบแล้วลองอีกครั้ง');
  throw new Error('ระบบขัดข้องชั่วคราว ลองอีกครั้งในอีกสักครู่');
}

function bind() {
  const form = document.getElementById('csForm');
  const phone = document.getElementById('csPhone');
  const err = document.getElementById('csErr');
  const hp = document.getElementById('csWebsite');
  const submit = document.getElementById('csSubmit');
  const done = document.getElementById('csDone');
  const bar = document.getElementById('csBar');
  if (!form || !phone || !submit) return;

  const showErr = (msg) => {
    err.textContent = msg || '';
    err.hidden = !msg;
    if (msg) phone.setAttribute('aria-invalid', 'true');
    else phone.removeAttribute('aria-invalid');
  };

  phone.addEventListener('input', () => {
    const start = phone.selectionStart;
    const before = phone.value;
    phone.value = formatPhone(phone.value);
    if (document.activeElement === phone && start != null) {
      const diff = phone.value.length - before.length;
      phone.setSelectionRange(start + diff, start + diff);
    }
    if (phone.hasAttribute('aria-invalid')) showErr('');
  });

  let sending = false;
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (sending) return;
    showErr('');
    if (!validMobile(phone.value)) {
      showErr('กรอกเบอร์มือถือ 10 หลัก เช่น 081-234-5678');
      phone.focus();
      return;
    }
    if (sentTimes().length >= RL_MAX) {
      showErr('ส่งข้อความบ่อยเกินไป กรุณาลองใหม่ภายหลัง');
      return;
    }
    sending = true;
    submit.disabled = true;
    submit.classList.add('busy');
    const btnLabel = submit.textContent.trim() || 'ลงทะเบียนปรึกษา';
    submit.textContent = 'กำลังส่ง…';
    form.setAttribute('aria-busy', 'true');
    try {
      if (hp?.value) { await new Promise((r) => setTimeout(r, 600)); } // บอทกรอกช่องล่อ: แกล้งสำเร็จโดยไม่ส่ง
      else { await sendInquiry(consultPayload(phone.value), hp?.value || ''); markSent(); }
      form.hidden = true;
      bar.hidden = true;
      document.body.classList.add('is-done');
      done.hidden = false;
      done.focus();
    } catch (ex) {
      showErr(ex.message || 'ส่งไม่สำเร็จ');
      submit.textContent = 'ลองส่งอีกครั้ง';
    } finally {
      sending = false;
      submit.disabled = false;
      submit.classList.remove('busy');
      form.removeAttribute('aria-busy');
      if (submit.textContent === 'กำลังส่ง…') submit.textContent = btnLabel;
    }
  });
}

if (typeof document !== 'undefined' && document.getElementById('csForm')) bind();
