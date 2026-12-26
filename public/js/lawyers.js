// รายชื่อทนายความบนเว็บ (/workspace/lawyers): ทนายกรอกชื่อ+เลขใบอนุญาตและกดยินยอมเอง → ผู้ดูแลอนุมัติ → แสดงบนหน้าแรก ; ถอนชื่อเองได้ทุกเมื่อ
// ไม่ดึงชื่อจากคดีหรือสมุดรายชื่อ — สิทธิ์จริงบังคับใน supabase/migrations/20261226000000_lawyer_profiles.sql
import { S, esc, actions, hooks } from './store.js';
import { confirmBox } from './modal.js';
import { brandHtml, tbBtn } from './chrome.js';
import { isAdmin } from './auth-ui.js';

const $ = (s) => document.querySelector(s);
let mine = null, rows = [], loadErr = '', busy = false;

const STATUS = { pending: ['warn', 'รอผู้ดูแลอนุมัติ'], approved: ['ok', 'แสดงบนเว็บแล้ว'], rejected: ['', 'ไม่อนุมัติ'] };
const pill = (s) => { const [c, t] = STATUS[s] || STATUS.pending; return `<span class="pill ${c}">${t}</span>`; };
const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

/** ตรวจก่อนส่ง (กติกาเดียวกับ check ในตาราง) — คืนข้อความผิดพลาด หรือ '' */
export function profileError({ name, license, consent }) {
  if (clean(name).length < 4 || clean(name).length > 120) return 'กรอกชื่อและนามสกุล';
  if (clean(license).length < 2 || clean(license).length > 30 || !/[0-9๐-๙]/.test(license)) return 'กรอกเลขใบอนุญาตทนายความ';
  if (consent !== true) return 'ติ๊กยินยอมก่อนส่ง';
  return '';
}
const errText = (e) => (e?.status === 401 ? 'หมดเวลาเข้าสู่ระบบ เข้าสู่ระบบใหม่แล้วลองอีกครั้ง'
  : /does not exist|schema cache|PGRST205|42P01/i.test(e?.message || '') ? 'ระบบรายชื่อทนายยังไม่เปิดใช้งาน ผู้ดูแลต้องรันไฟล์ 20261226000000_lawyer_profiles.sql ในฐานข้อมูลก่อน'
  : `ทำรายการไม่สำเร็จ: ${e?.message || e?.status || ''}`);

export async function showLawyers(root) {
  S.c = null; mine = null; rows = []; loadErr = ''; busy = false;
  root.innerHTML = `<header class="topbar">${brandHtml('รายชื่อทนายความบนเว็บ')}<span class="grow"></span>
    ${tbBtn({ ico: 'folder', text: 'คดีทั้งหมด', act: 'goHome', href: '/workspace/' })}</header>
    <main class="lw" id="lw"></main>`;
  await load();
}
async function load() {
  try {
    [mine, rows] = await Promise.all([hooks.api.myLawyerProfile(), isAdmin() ? hooks.api.listLawyerProfiles() : []]);
    loadErr = '';
  } catch (e) { loadErr = errText(e); }
  render();
}

function render() {
  const box = $('#lw');
  if (!box) return;
  if (loadErr) { box.innerHTML = `<section class="panel"><p role="alert">${esc(loadErr)}</p></section>`; return; }
  box.innerHTML = `<section class="panel" aria-labelledby="lw-h"><h3 id="lw-h">ชื่อของฉันบนเว็บ<span class="grow"></span>${mine ? pill(mine.status) : ''}</h3>
    <p class="hint panel-note">สำหรับทนายความที่ใช้ระบบนี้และต้องการแสดงชื่อบนหน้าแรกของ law-craft.co ระบบใช้เฉพาะข้อมูลที่กรอกในหน้านี้ ไม่ดึงจากคดีหรือสมุดรายชื่อ</p>
    <div class="grid">
      <label class="f s6"><span>ชื่อและนามสกุล</span><input id="lw-name" type="text" maxlength="120" autocomplete="name" value="${esc(mine?.name || '')}" placeholder="เช่น นายสมชาย ใจดี"></label>
      <label class="f s6"><span>เลขใบอนุญาตทนายความ</span><input id="lw-license" type="text" maxlength="30" autocomplete="off" value="${esc(mine?.license || '')}" placeholder="เช่น 1234/2560"></label>
    </div>
    <label class="chk lw-consent"><input type="checkbox" id="lw-consent"><span>ฉันเป็นเจ้าของชื่อและเลขใบอนุญาตนี้ และยินยอมให้ LawCraft แสดงทั้งสองอย่างต่อสาธารณะบนเว็บไซต์ ฉันถอนชื่อได้ทุกเมื่อจากหน้านี้</span></label>
    <p class="lw-err" id="lw-err" role="alert"></p>
    <div class="toolbar foot"><button type="button" class="btn primary" data-act="lwSave">${mine ? 'บันทึกและส่งอนุมัติใหม่' : 'ยินยอมและส่งให้อนุมัติ'}</button>
      ${mine ? '<button type="button" class="btn danger" data-act="lwRemove" data-id="' + esc(mine.id) + '">ถอนชื่อออกจากเว็บ</button>' : ''}</div>
  </section>
  ${isAdmin() ? adminHtml() : ''}`;
}
function adminHtml() {
  const order = { pending: 0, approved: 1, rejected: 2 };
  const list = [...rows].sort((a, b) => order[a.status] - order[b.status] || a.name.localeCompare(b.name, 'th'));
  const n = rows.filter((r) => r.status === 'pending').length;
  return `<section class="panel" aria-labelledby="lw-ah"><h3 id="lw-ah">อนุมัติรายชื่อ<span class="grow"></span>${n ? `<span class="pill warn">รออนุมัติ ${n}</span>` : ''}</h3>
    <p class="hint panel-note">เฉพาะผู้ดูแลระบบ · ตรวจชื่อกับเลขใบอนุญาตกับสภาทนายความก่อนอนุมัติ</p>
    ${list.length ? `<ul class="lw-list">${list.map((r) => `<li><div class="lw-who"><b>${esc(r.name)}</b><span>ใบอนุญาตเลขที่ ${esc(r.license)}</span>${r.email ? `<small>${esc(r.email)}</small>` : ''}</div>${pill(r.status)}
      <div class="lw-act">${r.status !== 'approved' ? `<button type="button" class="btn sm primary" data-act="lwStatus" data-id="${esc(r.id)}" data-to="approved">อนุมัติ</button>` : ''}${r.status !== 'rejected' ? `<button type="button" class="btn sm" data-act="lwStatus" data-id="${esc(r.id)}" data-to="rejected">${r.status === 'approved' ? 'เลิกแสดง' : 'ไม่อนุมัติ'}</button>` : ''}<button type="button" class="btn sm danger" data-act="lwRemove" data-id="${esc(r.id)}">ลบ</button></div></li>`).join('')}</ul>` : '<div class="empty">ยังไม่มีทนายความส่งชื่อเข้ามา</div>'}
  </section>`;
}

async function run(el, fn, done) {
  if (busy) return;
  busy = true; el.disabled = true;
  try { await fn(); hooks.toast(done); await load(); } catch (e) { el.disabled = false; hooks.toast(errText(e), { type: 'error' }); } finally { busy = false; }
}
actions.lwSave = (el) => {
  const v = { name: $('#lw-name').value, license: $('#lw-license').value, consent: $('#lw-consent').checked };
  const err = profileError(v);
  $('#lw-err').textContent = err;
  if (err) return undefined;
  return run(el, () => hooks.api.saveLawyerProfile({ name: clean(v.name), license: clean(v.license), consent: true }), 'บันทึกแล้ว');
};
actions.lwRemove = async (el) => {
  const id = el.dataset.id, own = id === mine?.id, r = own ? mine : rows.find((x) => x.id === id);
  if (!r) return;
  if (!(await confirmBox(`${own ? 'ถอนชื่อ' : 'ลบชื่อ'} “${r.name}” ออกจากเว็บและลบข้อมูลนี้ออกจากระบบ? ถ้าต้องการแสดงอีกครั้งต้องส่งและอนุมัติใหม่`, { title: own ? 'ถอนชื่อออกจากเว็บ' : 'ลบรายชื่อ', okText: own ? 'ถอนชื่อ' : 'ลบ', danger: true }))) return;
  await run(el, () => hooks.api.deleteLawyerProfile(id), own ? 'ถอนชื่อแล้ว' : 'ลบแล้ว');
};
actions.lwStatus = (el) => run(el, () => hooks.api.setLawyerStatus(el.dataset.id, el.dataset.to), el.dataset.to === 'approved' ? 'อนุมัติแล้ว ชื่อขึ้นหน้าแรกของเว็บ' : 'ไม่แสดงชื่อนี้บนเว็บ');

/** หน้าแรกหลังบ้าน: จำนวนที่รออนุมัติบนการ์ด (เฉพาะผู้ดูแล) — โหลดทีหลัง ผิดพลาด = ไม่แสดง */
export async function fillLawyerBadge() {
  const el = document.querySelector('[data-lawyer-badge]');
  if (!el || !isAdmin()) return;
  try {
    const n = (await hooks.api.listLawyerProfiles()).filter((r) => r.status === 'pending').length;
    el.textContent = String(n); el.hidden = !n; el.setAttribute('aria-label', `รออนุมัติ ${n} รายชื่อ`);
  } catch { /* ยังไม่มีตาราง */ }
}
