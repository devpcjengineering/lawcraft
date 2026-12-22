// ชุดต้นฉบับ + สำเนา: ป้ายการใช้ของแต่ละชุด + การพิมพ์ “สำเนาถูกต้อง” ลงหน้าแรกของเอกสาร
// ใช้ร่วมกันโดยหน้าออกเอกสาร (app.js) และแฟ้มเอกสาร (files-tab.js — คำร้อง/คำฟ้อง + เอกสารแนบท้าย)

export const COPY_USE_CHOICES = ['ยื่นศาล', 'สำเนาให้คู่ความอีกฝ่าย', 'สำเนารับกลับ'];
/** ค่าที่บันทึกไว้ด้วยถ้อยคำเดิม → ถ้อยคำปัจจุบัน */
export const copyUseNorm = (v) => (v === 'สำเนาให้อีกฝ่าย' ? COPY_USE_CHOICES[1] : v === 'รับกลับ' ? COPY_USE_CHOICES[2] : v);
/** จำนวนชุดทั้งหมด (รวมต้นฉบับ) ที่ผู้ใช้กรอก — options.copySets ; ยังไม่เคยกรอก = ๓ ชุด (ยื่นศาล · คู่ความ · รับกลับ) */
export const DEFAULT_COPY_SETS = 3; // ยื่นศาล ๑ + สำเนา ๒ (คู่ความ · รับกลับ)
export const copySets = (c) => { const raw = c?.options?.copySets, v = raw === undefined || raw === null || String(raw).trim() === '' ? DEFAULT_COPY_SETS : raw; return Math.max(0, Math.min(21, parseInt(String(v ?? '').replace(/[^\d]/g, ''), 10) || 0)); };
/** จำนวนสำเนา (ไม่รวมต้นฉบับ) = ชุดทั้งหมด − ๑ — เช่น ๓ ชุด = ศาล · คู่ความ · รับกลับ */
export const copyCount = (c) => Math.max(0, copySets(c) - 1);
/** ป้ายการใช้ [ต้นฉบับ, สำเนาชุดที่ 1, …] — ค่าที่ผู้ใช้เลือก/กรอก (options.copyUse) ; ยังไม่เลือก = ต้นฉบับ “ยื่นศาล” · สำเนา “สำเนาให้อีกฝ่าย” · สำเนาชุดสุดท้าย (เมื่อมีตั้งแต่ ๒ ชุด) “รับกลับ” ; '-' = ไม่พิมพ์ */
export function copyUses(c, n = copyCount(c)) {
  const saved = Array.isArray(c?.options?.copyUse) ? c.options.copyUse : [];
  return Array.from({ length: n + 1 }, (_, i) => {
    const v0 = copyUseNorm(saved[i]), v = i > 0 && v0 === COPY_USE_CHOICES[0] ? '' : v0; // สำเนาไม่มีแบบ “ยื่นศาล” แล้ว (ต้นฉบับคือฉบับยื่นศาล) — ค่าเดิมใช้ค่าเริ่มต้นแทน
    if (v === '-') return '';
    if (v === '…') return ''; // เลือก “กรอกเอง” แต่ยังไม่พิมพ์ข้อความ
    if (typeof v === 'string' && v.trim()) return v.trim();
    return i === 0 ? COPY_USE_CHOICES[0] : (n >= 2 && i === n ? COPY_USE_CHOICES[2] : COPY_USE_CHOICES[1]);
  });
}
/** ธงของสำเนาชุดที่ i (1..n): “สำเนาถูกต้อง” + ป้ายการใช้ (ไม่พิมพ์ป้าย = '') */
export const copyFlag = (use, i) => ({ copy: true, use: use[i] });

const escH = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
/**
 * แผ่นเอกสาร (HTML หลังแบ่งหน้า) → พิมพ์ป้ายการใช้ + “สำเนาถูกต้อง” ที่หน้าแรกของฉบับ
 * f = { copy: เป็นสำเนา, use: ป้ายการใช้ } หรือ null = ไม่พิมพ์อะไร
 * แผ่นแรกที่มีหัวแบบฟอร์ม + บล็อกศาล: ใต้ชื่อเอกสาร (เช่น ใต้ “คำฟ้อง”) ; ฉบับที่ไม่มีที่ว่างใต้ชื่อ = มุมซ้ายบน
 */
export function markCopyHtml(h, f) {
  const copy = !!f?.copy, use = String(f?.use || '').trim();
  if (!copy && !use) return h;
  const tpl = document.createElement('template'); tpl.innerHTML = h;
  [...tpl.content.querySelectorAll('section.sheet:not(.blank)')].slice(0, 1).forEach((sec) => {
    const el = document.createElement('div'), tl = sec.querySelector('.court') ? sec.querySelector('.top-l') : null;
    if (tl) {
      el.className = 'cpy-mark in-top';
      el.innerHTML = `<div class="cpy-mark-in">${use ? `<span>${escH(use)}</span>` : ''}${copy ? '<b>สำเนาถูกต้อง</b>' : ''}</div>`; // ใต้ “สำเนาถูกต้อง” เว้นว่างไว้ให้เซ็นด้วยปากกา
      tl.appendChild(el);
    } else {
      el.className = 'cpy-mark';
      el.innerHTML = copy ? `สำเนาถูกต้อง${use ? `<span>${escH(use)}</span>` : ''}` : escH(use);
      sec.insertBefore(el, sec.firstChild);
    }
  });
  return tpl.innerHTML;
}
