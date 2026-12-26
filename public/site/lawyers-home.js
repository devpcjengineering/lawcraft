// หน้าแรก: ส่วน "ทนายความที่ใช้ระบบ" (#lawyers) — เฉพาะคนที่ยินยอมและผู้ดูแลอนุมัติแล้ว (RPC list_lawyers คืนแค่ชื่อกับเลขใบอนุญาต)
// ไม่มีรายชื่อหรือโหลดไม่ได้ = ซ่อนทั้งส่วน
import app from '/js/config.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sec = document.getElementById('lawyers'), box = document.getElementById('lwHome');

async function load() {
  const { url, anonKey } = app?.supabase || {};
  const r = url && anonKey
    ? await fetch(`${url}/rest/v1/rpc/list_lawyers`, { method: 'POST', headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}`, 'Content-Type': 'application/json' }, body: '{}' })
    : await fetch('/api/lawyers-public');
  const list = r.ok ? await r.json() : [];
  return Array.isArray(list) ? list : [];
}
if (sec && box) {
  load().then((list) => {
    if (!list.length) return;
    box.innerHTML = list.map((x) => `<li><b>${esc(x.name)}</b><span>ใบอนุญาตเลขที่ ${esc(x.license)}</span></li>`).join('');
    sec.hidden = false;
    sec.querySelectorAll('.reveal').forEach((el) => el.classList.add('in')); // ซ่อนอยู่ตอน site.js ตั้ง observer
  }).catch(() => { /* ซ่อนไว้ตามเดิม */ });
}
