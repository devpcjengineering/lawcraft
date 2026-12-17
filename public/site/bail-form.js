// ฟอร์ม “ให้ LawCraft จัดหานายประกัน” ท้ายบทความประกันตัว (มาร์กอัปอยู่ใน shared/post-seo.js → bailFormHtml)
// ส่งเข้าตาราง inquiries ชุดเดียวกับหน้าติดต่อ → ขึ้นในกล่องข้อความปรึกษาของหลังบ้าน
import { formatPhone, nationalPhone, validMobile, sendInquiry, sentTimes, markSent, RL_MAX } from '/consult/consult.js';
import { BAIL_DEF, BAIL_GUA, BAIL_GUA_N, BAIL_INS, bailQuote } from '/shared/post-seo.js';

const one = (s, max) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

const COURT = 'ชั้นศาล';
const wantsIns = (v) => (v.needs || []).includes(BAIL_INS); // คนค้ำนับเฉพาะคนที่จะซื้อประกันอิสรภาพ
const GUA = Array.from({ length: BAIL_GUA_N }, (_, i) => `g${i + 1}`);
/** บรรทัด “ป้าย: ค่า” ของช่องที่กรอก */
const block = (v, pre, list) => list.map(([k, label, max]) => [label, one(v[`${pre}_${k}`], max)]).filter(([, x]) => x).map(([l, x]) => `${l}: ${x}`);

/** v = ค่าตามชื่อช่องในฟอร์ม (needs = array) → แถวของตาราง inquiries (สน./ศาล ขึ้นบรรทัดแรก ให้เห็นตั้งแต่หน้ารายการ) */
export function bailPayload(v) {
  const court = v.stage === COURT;
  const rows = [
    court ? ['ชื่อศาล', one(v.court, 100)] : ['สน./สภ.', one(v.station, 100)],
    court ? ['เลขคดี', one(v.caseno, 60)] : ['ศาลที่จะถูกนำตัวไป', one(v.court, 100)],
    ['ข้อหา', one(v.charge, 160)],
    ['คดีอยู่ชั้น', one(v.stage, 20)],
    ['วันนัด/วันที่จะมอบตัว', one(v.date, 20)],
    ['ต้องการให้ช่วย', (v.needs || []).map((x) => one(x, 40)).filter(Boolean).join(', ')],
  ];
  const parts = [rows.filter(([, x]) => x).map(([k, x]) => `${k}: ${x}`)];
  const def = block(v, 'd', BAIL_DEF);
  if (def.length) parts.push(['ข้อมูลของจำเลย', ...def]);
  if (wantsIns(v)) GUA.forEach((g, i) => { const b = block(v, g, BAIL_GUA); if (b.length) parts.push([`คนค้ำคนที่ ${i + 1}`, ...b]); });
  const note = String(v.note || '').trim().slice(0, 400);
  if (note) parts.push(['รายละเอียดเพิ่มเติม', note]);
  return {
    name: one(v.name, 120),
    contact: `โทร ${nationalPhone(v.phone).replace(/\D/g, '').slice(0, 10)}`,
    topic: 'ขอให้จัดหานายประกัน',
    message: parts.map((p) => p.join('\n')).join('\n\n').slice(0, 4000),
    consent: true,
  };
}

const PHONE_MSG = 'กรอกเบอร์มือถือ 10 หลัก เช่น 081-234-5678';
/** ช่องที่ยังไม่ถูกต้อง → [[ชื่อช่อง, ข้อความ]] เรียงตามลำดับในฟอร์ม ; คนค้ำที่เริ่มกรอกแล้วต้องมีชื่อและเบอร์ */
export function bailErrors(v) {
  const e = [];
  const need = (n, min, msg) => { if (one(v[n], 200).length < min) e.push([n, msg]); };
  need('name', 2, 'กรอกชื่อผู้ติดต่อ');
  if (!validMobile(v.phone)) e.push(['phone', PHONE_MSG]);
  if (v.stage === COURT) {
    need('court', 3, 'กรอกชื่อศาล');
    need('caseno', 2, 'กรอกเลขคดี ถ้ายังไม่มีให้พิมพ์ “ยังไม่ทราบ”');
  } else need('station', 2, 'กรอกชื่อ สน. หรือ สภ.');
  need('charge', 2, 'กรอกข้อหา');
  if (one(v.d_phone, 20) && !validMobile(v.d_phone)) e.push(['d_phone', PHONE_MSG]);
  for (const g of wantsIns(v) ? GUA : []) {
    if (!block(v, g, BAIL_GUA).length) continue;
    need(`${g}_name`, 2, 'กรอกชื่อ-นามสกุลคนค้ำ');
    if (!validMobile(v[`${g}_phone`])) e.push([`${g}_phone`, PHONE_MSG]);
  }
  if (!v.consent) e.push(['consent', 'ต้องยินยอมก่อน ทีมงานจึงจะติดต่อกลับได้']);
  return e;
}

/** ชื่อศาลที่พิจารณาคดีอาญาได้ สำหรับรายการแนะนำในช่องชื่อศาล */
export const criminalCourts = (data) => [...new Set((data?.groups || []).flatMap((g) => g.courts || [])
  .filter((c) => c.scope !== 'civil' && !/แพ่ง|แรงงาน|ภาษี|ล้มละลาย|ทรัพย์สินทางปัญญา/.test(c.name)).map((c) => c.name))];

function bind(form) {
  const el = (n) => form.elements.namedItem(n);
  const status = form.querySelector('.bf-status'), btn = form.querySelector('button[type=submit]');
  const done = document.getElementById('bailDone');
  const err = (n, msg) => {
    const box = document.getElementById(`bf-e-${n}`);
    if (box) { box.textContent = msg || ''; box.hidden = !msg; }
    if (msg) el(n).setAttribute('aria-invalid', 'true'); else el(n).removeAttribute('aria-invalid');
  };
  fetch('/jurisdiction-data/courts.json').then((r) => (r.ok ? r.json() : null)).then((d) => {
    const list = document.getElementById('bf-courts');
    for (const name of criminalCourts(d)) { const o = document.createElement('option'); o.value = name; list.append(o); }
  }).catch(() => { /* ไม่มีรายการแนะนำ = พิมพ์เองได้ */ });

  form.addEventListener('focusout', (e) => { if (e.target.type === 'tel' && validMobile(e.target.value)) e.target.value = formatPhone(e.target.value); });
  form.addEventListener('input', (e) => {
    if (e.target.hasAttribute('aria-invalid')) err(e.target.name, '');
    const g = /^g(\d)_name$/.exec(e.target.name || ''); // ชื่อคนค้ำขึ้นที่หัวกล่อง เห็นได้แม้พับอยู่
    if (g) form.querySelector(`[data-gua="${g[1]}"]`).textContent = e.target.value.trim() ? ` · ${e.target.value.trim()}` : '';
  });
  // ชั้นสอบสวน = สน./สภ. ; ชั้นศาล = ชื่อศาล + เลขคดี
  const syncStage = () => {
    const now = form.querySelector('input[name=stage]:checked').value;
    form.querySelectorAll('[data-stage]').forEach((x) => { x.hidden = x.dataset.stage !== now; });
    ['station', 'court', 'caseno'].forEach((n) => err(n, ''));
  };
  form.querySelectorAll('input[name=stage]').forEach((x) => x.addEventListener('change', syncStage));
  syncStage();

  // ช่องคนค้ำขึ้นเฉพาะเมื่อติ๊กว่าจะซื้อประกันอิสรภาพ
  const insBox = form.querySelector('[data-ins]');
  const syncIns = () => { insBox.hidden = ![...form.querySelectorAll('input[name=needs]:checked')].some((x) => x.value === BAIL_INS); };
  form.querySelectorAll('input[name=needs]').forEach((x) => x.addEventListener('change', syncIns));
  syncIns();

  let sending = false;
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (sending) return;
    const v = Object.fromEntries(new FormData(form));
    v.needs = [...form.querySelectorAll('input[name=needs]:checked')].map((x) => x.value);
    v.consent = el('consent').checked;
    form.querySelectorAll('[aria-invalid]').forEach((x) => err(x.name, ''));
    status.textContent = '';
    const bad = bailErrors(v);
    if (bad.length) { bad.forEach(([n, m]) => { err(n, m); const g = el(n).closest('details'); if (g) g.open = true; }); el(bad[0][0]).focus(); return; }
    if (sentTimes().length >= RL_MAX) { status.textContent = 'ส่งข้อความบ่อยเกินไป กรุณาลองใหม่ภายหลัง หรือโทรหาเรา'; return; }
    sending = true; btn.disabled = true; btn.textContent = 'กำลังส่ง…'; form.setAttribute('aria-busy', 'true');
    let label = 'ส่งให้ทีมงานติดต่อกลับ';
    try {
      const hp = el('website').value;
      if (hp) await new Promise((r) => setTimeout(r, 600)); // บอทกรอกช่องล่อ: แกล้งสำเร็จโดยไม่ส่ง
      else { await sendInquiry(bailPayload(v), ''); markSent(); }
      form.hidden = true; done.hidden = false; done.focus();
    } catch (ex) {
      status.textContent = ex.message || 'ส่งไม่สำเร็จ'; label = 'ลองส่งอีกครั้ง';
    } finally {
      sending = false; btn.disabled = false; btn.textContent = label; form.removeAttribute('aria-busy');
    }
  });
}

function bindCalc(box) {
  const input = box.querySelector('input');
  const show = () => {
    const q = bailQuote(input.value);
    box.querySelectorAll('[data-out]').forEach((x) => { x.textContent = q ? q[x.dataset.out] : '—'; });
  };
  input.addEventListener('input', show);
  input.addEventListener('change', () => { const q = bailQuote(input.value); if (q) input.value = q.amount.replace(' บาท', ''); });
  box.querySelectorAll('[data-amount]').forEach((b) => b.addEventListener('click', () => { input.value = Number(b.dataset.amount).toLocaleString('en-US'); show(); }));
  show();
}

if (typeof document !== 'undefined') {
  const f = document.getElementById('bailForm'); if (f) bind(f);
  const c = document.querySelector('.bf-calc'); if (c) bindCalc(c);
}
