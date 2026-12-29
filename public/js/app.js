// หลังบ้าน: ระบบร่างคำฟ้อง — เมนูซ้ายเลือกเอกสาร ฟอร์มกลาง ตัวอย่างเอกสารขวา, บันทึกอัตโนมัติ, ออกเอกสาร
import { S, esc, actions, hooks, getPath, setPath } from './store.js';
import { NAV, TABS, postFilingState, syncTrackHearing } from './tabs.js';
import { copyUses, copyFlag, markCopyHtml, copyCount } from './copy-mark.js';
import { provinceList, refreshGeo, idStateHtml } from './ui.js';
import { syncWitnessSummons, fillAppeals, newCase, indexLaw, caseTitle, caseLabel, validateCase, newParty, uid, applyServiceAuto, isFiled, filedBadge, newWitness, splitCaseNo, migrateCaseYears, newCaseFor, sideOf, slimCase } from '/shared/model.js';
import { buildDocuments, movedDocItemOrder, alwaysDuplexDoc } from '/shared/docs.js';
import { lastAmendment } from '/shared/amend.js';
import { resolveLayout, layoutCssVars } from '/shared/layout.js';
import { docsHtml, docHtml } from './render-html.js';
import { ageFromBirth, validCitizenId, maskCitizenId, toThaiDigits } from '/shared/thai.js';
import { selectBackend } from './api.js';
import { wordFile } from './word-export.js';
import { showBook, leaveBook } from './book.js';
import { syncCounsel, markOwnCase, counselSettled } from './counsel-sync.js';
import { showLetterNew, showLetter, leaveLetter } from './letters-ui.js';
import { showSiteAdmin, leaveSiteAdmin } from './site-admin.js';
import { showContentAdmin, contentGoto, contentOpen, leaveContentAdmin } from './content-admin.js';
import { mergeLawEdits } from '/shared/content-merge.js';
import { mergeProcedureEdits } from '/shared/procedure-merge.js';
import { openViewer } from './viewer.js';
import { morphInto } from './morph.js';
import { paginateHtml, countSheets, joinSheets, documentFontsReady, guardSheets, sheetsDrift } from './paginate.js';
import { startConn, connHtml } from './conn.js';
import { firstBlocked, isLocked, wizardNav, refreshWizard, STEPS, DEF_HIDDEN_STEPS } from './wizard.js';
import { showInbox } from './inbox.js';
import { showLawyers, fillLawyerBadge } from './lawyers.js';
import { confirmBox, alertBox, issuesBox, modal } from './modal.js';
import { notify, banner, clearBanner, mountBanners, inferType } from './notify.js';
import * as authUi from './auth-ui.js';
import * as share from './share.js';
import { packPdf, attachOn, attachCount } from './pack-pdf.js';
import { hasMotionAttach } from './files-tab.js';
import { brandHtml, tbBtn } from './chrome.js';
import { syncNav, closeNav } from './navdrawer.js';
import { icon as ico2 } from './icons.js';
import { showLoading, hideLoading, withLoading } from './loading.js';
import './dropdown.js';
import { go, urls, parseRoute, routeLabel, setTitle, initRouter, replaceUrl, legacyHashTarget, TAB_NAMES } from './router.js';

const $ = (sel, root = document) => root.querySelector(sel);
const app = document.getElementById('app');
let backend;
let view = 'none';   // หน้าที่แสดงอยู่: home | case | book | site | content | inbox | auth — ใช้ตัดสินว่าต้องบันทึก/ปิดอะไรก่อนไปหน้าอื่น
let ready = false;   // ผ่านการเข้าสู่ระบบ + โหลดข้อมูลกฎหมายแล้ว (false = ต้อง startApp() ก่อนวาดหน้าใด ๆ)
let navSeq = 0;      // ลำดับการนำทาง: งานที่ await อยู่ของการนำทางเก่าจะเลิกวาดเมื่อมีการนำทางใหม่

// ข้อความสั้น ๆ จากทุกหน้า → toast (ชนิดเดาจากถ้อยคำ: ไม่สำเร็จ=แดง, แล้ว=เขียว, กรอก/เลือก=เหลือง)
hooks.toast = (msg, o = {}) => notify({ type: o.type || inferType(msg), message: msg, ...o });
const MODE_NAME = { 'cross-post': 'ส่งนอกเขต + ปิดหมาย', post: 'ปิดหมายอย่างเดียว', cross: 'ส่งนอกเขตอย่างเดียว', none: 'ไม่ต้องขอ' };

// ---------------- บันทึกอัตโนมัติ ----------------
let saveTimer, saveState = '', savePending = false, saveFailed = false;
function setSaveState(st, tone = '') {
  saveState = st;
  const el = $('#save-state');
  if (el) { el.textContent = st; el.dataset.tone = tone; }
  document.documentElement.dataset.save = tone; // มือถือ: แสดงสถานะบันทึกเป็นเส้นสีใต้แถบบน (ดู app.css)
}
async function doSave() {
  if (!S.c) return;
  setSaveState('กำลังบันทึก…', 'busy');
  try {
    await backend.saveCase(S.c);
    savePending = false;
    if (saveFailed) { saveFailed = false; clearBanner('save'); notify({ type: 'success', title: 'บันทึกสำเร็จแล้ว', message: 'ข้อมูลล่าสุดถูกเก็บเรียบร้อย', id: 'save-ok' }); }
    setSaveState('บันทึกแล้ว', 'ok');
  } catch (e) {
    saveFailed = true;
    setSaveState('บันทึกไม่สำเร็จ', 'err');
    if (e.status === 401) return showLogin();
    if (e.status === 409) return onSaveConflict();
    if (e.status === 404 || e.status === 403) return banner('save', { type: 'error', message: e.message || 'ไม่มีสิทธิ์บันทึกคดีนี้แล้ว', action: { label: 'กลับหน้าคดีทั้งหมด', onClick: () => go(urls.home()) } });
    banner('save', { type: 'error', message: 'บันทึกอัตโนมัติไม่สำเร็จ — ข้อมูลล่าสุดยังไม่ถูกเก็บ ตรวจการเชื่อมต่อแล้วลองอีกครั้ง', action: { label: 'ลองบันทึกใหม่', onClick: doSave } });
  }
}
/**
 * คดีที่แชร์ให้ผู้อื่นแก้ได้: ถ้ามีคนบันทึกไปก่อน (backend โยน 409 โดยไม่เขียนทับ) ให้ผู้ใช้เลือกว่าจะโหลดฉบับล่าสุด หรือบันทึกทับ
 * ระหว่างรอเลือก autosave หยุดไว้ (ไม่ยิงซ้ำ) ; “ตัดสินใจทีหลัง” = ค้างแบนเนอร์ไว้ให้กดลองใหม่
 */
let conflictOpen = false;
async function onSaveConflict() {
  if (conflictOpen || !S.c) return;
  conflictOpen = true;
  clearTimeout(saveTimer);
  const id = S.c.id;
  try {
    const r = await modal({
      title: 'มีผู้อื่นแก้ไขคดีนี้ไปก่อนแล้ว', tone: 'warn',
      message: '<p>มีผู้ร่วมแก้ไข (หรือหน้าต่างอื่นของคุณ) บันทึกคดีนี้ไปหลังจากที่คุณเปิดขึ้นมา ระบบจึงยังไม่บันทึกทับให้</p><p><b>โหลดฉบับล่าสุด</b> = เห็นงานของเขา แต่การแก้ไขของคุณที่ยังไม่ได้บันทึกจะหาย<br><b>บันทึกทับ</b> = ใช้ฉบับของคุณ งานของเขาที่บันทึกไปก่อนหน้าจะหาย</p>',
      buttons: [{ label: 'ตัดสินใจทีหลัง', value: null }, { label: 'บันทึกทับ', value: 'force', danger: true }, { label: 'โหลดฉบับล่าสุด', value: 'reload', primary: true }],
    });
    if (S.c?.id !== id) return;
    if (r === 'force') {
      await backend.saveCase(S.c, { force: true });
      savePending = false; saveFailed = false; clearBanner('save'); setSaveState('บันทึกแล้ว', 'ok');
      hooks.toast('บันทึกทับแล้ว', { type: 'success' });
    } else if (r === 'reload') {
      const c = await backend.getCase(id);
      savePending = false; saveFailed = false; clearBanner('save'); setSaveState('', '');
      openCase(c, S.tab);
      hooks.toast('โหลดฉบับล่าสุดแล้ว', { type: 'success' });
    } else {
      banner('save', { type: 'error', message: 'ยังไม่ได้บันทึก — มีผู้อื่นแก้ไขคดีนี้ไปก่อน', action: { label: 'เลือกวิธีแก้', onClick: onSaveConflict } });
    }
  } catch (e) {
    hooks.toast(e.message || 'ดำเนินการไม่สำเร็จ', { type: 'error' });
  } finally { conflictOpen = false; }
}
/** ก่อนออกจากคดี: บันทึกที่ค้างอยู่ให้เสร็จ (ไม่รอ debounce) แล้วเคลียร์สถานะบันทึกของคดีนี้ */
async function flushCase() {
  clearTimeout(saveTimer); clearTimeout(proTimer); clearTimeout(stepsTimer); clearTimeout(pvTimer);
  if (savePending && S.c) await doSave();
  savePending = false; saveFailed = false; clearBanner('save'); setSaveState('', '');
}
function serviceAutoNote() {
  const sv = S.c.service;
  notify({
    type: 'info', id: 'svc-auto', title: 'ปรับวิธีส่งหมายให้อัตโนมัติ',
    message: `${MODE_NAME[sv.mode] || sv.mode}${sv.court ? ` — ส่งผ่าน ${sv.court}` : ' (ฟ้องและส่งหมายที่ศาลเดียวกัน)'}`,
    action: { label: 'ดูคำร้อง', onClick: () => actions.goTab({ dataset: { tab: 'service' } }) },
  });
}
// เตือนเชิงรุก: กำหนด 3 เดือนความผิดต่อส่วนตัว (ป.อ. มาตรา 96) เหลือน้อย/เกินแล้ว — เตือนครั้งเดียวต่อข้อความ
const alerted = new Set(); let proTimer;
function proactive() {
  if (!S.c) return;
  for (const i of validateCase(S.c, S.idx)) {
    if (i.level === 'info' || !/เหลือเวลา|เกินกำหนด/.test(i.msg) || alerted.has(i.msg)) continue;
    alerted.add(i.msg);
    notify({
      type: i.level === 'error' ? 'error' : 'warn', id: 'deadline', duration: 0,
      title: i.level === 'error' ? 'เกินกำหนดร้องทุกข์/ฟ้อง' : 'ใกล้ครบกำหนดความผิดต่อส่วนตัว',
      message: i.msg, action: { label: 'ไปที่ข้อมูลคดี', onClick: () => actions.goTab({ dataset: { tab: 'case' } }) },
    });
  }
}
hooks.changed = () => {
  if (!S.c) return;
  if (S.bookMode) return hooks.bookChanged(); // กำลังแก้สมุดรายชื่อ ไม่ใช่คดี
  S.c.title = caseCardTitle(S.c);
  if (applyServiceAuto(S.c, S.data)) serviceAutoNote(); // ปิดหมาย / ส่งข้ามเขต ตามภูมิลำเนาจำเลยเทียบกับศาลที่ฟ้อง
  savePending = true;
  setSaveState('กำลังบันทึก…', 'busy');
  clearTimeout(saveTimer);
  saveTimer = setTimeout(doSave, 600);
  clearTimeout(proTimer); proTimer = setTimeout(proactive, 900);
  schedulePreview();
  renderStepsSoon();
  const nm = $('.case-name'); if (nm) nm.textContent = S.c.title;
  updateFiledUi();
};
/** ป้าย “ฟ้องแล้ว · ดำ …” บนแถบบน + สถานะบนการ์ดหน้า “ข้อมูลคดี” — อัปเดตสดตามที่พิมพ์เลขคดี */
function updateFiledUi() {
  if (!S.c) return;
  const b = filedBadge(S.c);
  const chip = $('#filed-chip');
  if (chip) { chip.textContent = b; chip.hidden = !b; }
  const pf = $('#pf-state');
  if (pf) { const st = postFilingState(S.c); pf.textContent = st.text; pf.className = 'pill ' + st.tone; }
  $('#post-filing')?.classList.toggle('is-filed', !!b);
}
window.addEventListener('beforeunload', (e) => { if (savePending || saveFailed) { e.preventDefault(); e.returnValue = ''; } });
window.addEventListener('offline', () => banner('net', { type: 'warn', message: 'ออฟไลน์ — ยังแก้ไขได้ ระบบจะบันทึกเมื่อกลับมาออนไลน์' }));
window.addEventListener('online', () => { clearBanner('net'); if (saveFailed || savePending) doSave(); });

// --- ระบบตรวจจับเวอร์ชัน ---
export const APP_VERSION = '__APP_VERSION__';
export const APP_DATE = '__APP_DATE__';
/** เซิร์ฟเวอร์ส่งโค้ดของเวอร์ชัน v จริงแล้วหรือยัง — ระหว่าง deploy กระจาย ลิงก์ ?v=ใหม่ อาจยังได้ไฟล์เก่า (ดึงใหม่และทับแคชเสมอ) */
async function versionReady(v) {
  const r = await fetch(`/js/app.js?v=${v}`, { cache: 'reload' });
  return r.ok && (await r.text()).includes(v);
}
/** ดึงไฟล์ ?v= ทุกไฟล์ที่หน้านี้ใช้ใหม่ในชื่อเวอร์ชัน v ทับแคชเดิม — แคชที่เก็บไฟล์เก่าไว้ใต้ชื่อเวอร์ชันใหม่จึงหาย รีเฟรชแล้วไม่วนกลับมาเตือนซ้ำ */
async function refreshAssets(v) {
  const urls = new Set(performance.getEntriesByType('resource').map((x) => x.name).filter((u) => u.startsWith(location.origin + '/') && /[?&]v=[0-9a-f]{10}\b/.test(u)).map((u) => u.replace(/([?&]v=)[0-9a-f]{10}/, `$1${v}`)));
  await Promise.race([Promise.allSettled([...urls].map((u) => fetch(u, { cache: 'reload' }).then((r) => r.arrayBuffer()))), new Promise((r) => setTimeout(r, 15000))]);
}
async function applyUpdate(btn, v) {
  btn.disabled = true; btn.style.opacity = '.7'; btn.lastChild.textContent = ' กำลังอัปเดต…';
  clearTimeout(saveTimer);
  if (savePending || saveFailed) {
    document.getElementById('version-update-modal')?.remove(); // ปิดกล่องก่อน: ถ้าบันทึกชนกัน หน้าต่างให้เลือกต้องกดได้
    await doSave();
  }
  if (savePending || saveFailed) { // บันทึกไม่สำเร็จ: ไม่รีเฟรชทิ้งงาน
    return hooks.toast('ยังบันทึกคดีไม่สำเร็จ จึงยังไม่รีเฟรช บันทึกให้ได้ก่อนแล้วรีเฟรชอีกครั้ง', { type: 'error', duration: 8000 });
  }
  try { await refreshAssets(v); } catch { /* รีเฟรชต่อได้ */ }
  location.reload();
}
async function checkUpdate() {
  if (location.hostname === 'localhost' || location.hostname === '127.0.0.1') return;
  try {
    const res = await fetch(`/version.json?_t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return;
    const data = await res.json();
    if (data.version && data.version !== APP_VERSION) {
      if (document.getElementById('version-update-modal') || !(await versionReady(data.version))) return; // ยังกระจายไม่ครบ: รอตรวจรอบหน้า
      if (document.getElementById('version-update-modal')) return;
      const vText = data.version + (data.date ? ` (${data.date})` : '');
      document.body.insertAdjacentHTML('beforeend', `
      <div id="version-update-modal" style="position:fixed;inset:0;background:rgba(15,23,42,0.75);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);color:#1e293b;display:flex;align-items:center;justify-content:center;z-index:999999;padding:20px;font-family:'Noto Sans Thai',-apple-system,BlinkMacSystemFont,sans-serif;animation:vFadeIn .25s ease;">
        <div style="background:#ffffff;border-radius:24px;padding:36px 28px;max-width:440px;width:100%;text-align:center;box-shadow:0 25px 60px -15px rgba(0,0,0,0.3);border:1px solid rgba(226,232,240,0.8);animation:vSlideUp .3s cubic-bezier(0.16,1,0.3,1);">
          <div style="width:64px;height:64px;margin:0 auto 20px;border-radius:20px;background:linear-gradient(135deg,#eff6ff,#dbeafe);display:flex;align-items:center;justify-content:center;color:#ea580c;box-shadow:0 8px 16px -4px rgba(37,99,235,0.2);">
            <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.19"/></svg>
          </div>
          <h2 style="font-size:22px;font-weight:700;color:#0f172a;margin:0 0 10px;line-height:1.3;letter-spacing:-.01em;">พบระบบเวอร์ชันใหม่</h2>
          <div style="display:inline-flex;align-items:center;gap:6px;background:#f1f5f9;border:1px solid #e2e8f0;padding:4px 12px;border-radius:99px;font-size:12.5px;color:#475569;margin-bottom:16px;font-weight:500;">
            <span style="width:6px;height:6px;border-radius:50%;background:#3b82f6;"></span>
            <span>v.${vText}</span>
          </div>
          <p style="font-size:15px;color:#475569;line-height:1.6;margin:0 0 24px;">กดปุ่มด้านล่างเพื่ออัปเดต ระบบจะบันทึกงานที่ค้างให้ก่อน<br><span style="color:#64748b;font-size:13.5px;">เพื่อป้องกันปัญหารระบบขัดข้อง</span></p>
          <button type="button" id="version-update-btn" style="width:100%;padding:14px 24px;font-size:16px;font-weight:600;font-family:inherit;color:#ffffff;background:linear-gradient(135deg,#ea580c,#c2410c);border:none;border-radius:14px;cursor:pointer;box-shadow:0 4px 14px rgba(37,99,235,0.35);transition:all .2s ease;display:flex;align-items:center;justify-content:center;gap:8px;">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 2v6h-6M3 12a9 9 0 0 1 15-6.7L21 8M3 22v-6h6M21 12a9 9 0 0 1-15 6.7L3 16"/></svg>
            รีเฟรชหน้าเว็บ
          </button>
        </div>
      </div>
      <style>
        @keyframes vFadeIn { from { opacity: 0; } to { opacity: 1; } }
        @keyframes vSlideUp { from { opacity: 0; transform: translateY(20px) scale(0.96); } to { opacity: 1; transform: translateY(0) scale(1); } }
      </style>
      `);
      const btn = document.getElementById('version-update-btn');
      btn.addEventListener('click', () => applyUpdate(btn, data.version));
    }
  } catch (e) { }
}
window.addEventListener('focus', checkUpdate);
setTimeout(checkUpdate, 2000);
// -----------------------
hooks.preview = () => schedulePreview();
/** ปรับตำแหน่ง/ขนาดแล้วเห็นเลื่อนตามทันที: อัปเดตตัวแปร CSS ของ .page ที่แสดงอยู่ ไม่สร้างเอกสารใหม่ */
hooks.layoutLive = () => {
  const inner = document.getElementById('pv-inner');
  if (inner && S.c) {
    inner.classList.toggle('pv-guides', !!S.ui.guides);
    inner.querySelectorAll('.page[data-doc]').forEach((pg) => {
      pg.style.cssText = layoutCssVars(resolveLayout(S.data.layout, pg.dataset.doc));
      pg.classList.add('lay-flash');
    });
    clearTimeout(hooks._flash);
    hooks._flash = setTimeout(() => inner.querySelectorAll('.lay-flash').forEach((p) => p.classList.remove('lay-flash')), 350);
  }
  applyBrand();
  const spec = document.getElementById('lay-spec');
  if (spec) {
    const f = S.ui.layoutForm || 'all';
    spec.style.cssText = layoutCssVars(resolveLayout(S.data.layout, f === 'all' ? '' : f));
  }
};

/** ขนาดโลโก้ครุฑบนหลังบ้านตามที่ตั้งไว้ในหน้า “ขนาดตัวหนังสือ & การจัดหน้า” */
function applyBrand() {
  const h = Number(S.data.layout?.all?.['brand.admin']);
  document.documentElement.style.setProperty('--brand-h', (h >= 12 && h <= 64 ? h : 28) + 'px');
}

// ---------------- เข้าสู่ระบบ (ใช้เมื่อเชื่อม Supabase) ----------------
// หน้าเข้าสู่ระบบ (Google / อีเมล / โหมดทดลอง) อยู่ใน auth-ui.js
function showLogin(msg = '') { ready = false; view = 'auth'; setTitle(routeLabel({ name: 'login' })); return authUi.showLogin(msg); }

/** หน้ายืนยันตั้งบัญชีที่ล็อกอินอยู่เป็นผู้ดูแลระบบคนแรก (URL = /workspace/setup) */
function showClaim(email) {
  ready = false; view = 'auth';
  replaceUrl(urls.setup()); setTitle(routeLabel({ name: 'setup' }));
  app.innerHTML = `<div class="login"><div class="login-card">
    <span class="login-badge">${ico2('shield')}</span>
    <h1>ตั้งผู้ดูแลระบบคนแรก</h1>
    <p class="hint">ระบบยังไม่มีผู้ดูแล คุณล็อกอินด้วยบัญชี Google:</p>
    <p class="login-email">${esc(email)}</p>
    <p class="hint">ต้องการตั้งบัญชีนี้เป็นผู้ดูแลระบบ (เข้าข้อมูลคดีและตั้งค่าได้ทั้งหมด) หรือไม่? หลังตั้งแล้ว คนอื่นจะเข้าไม่ได้จนกว่าจะถูกเพิ่ม ถ้าไม่ใช่บัญชีของคุณ ให้ออกจากระบบ</p>
    <div class="login-err" role="alert" id="claimErr"></div>
    <button class="btn primary block" data-act="claimAdmin">ยืนยัน ตั้งเป็นผู้ดูแลระบบ</button>
    <button class="btn block" data-act="signOut">ไม่ใช่บัญชีของฉัน — ออกจากระบบ</button>
  </div></div>`;
}
actions.claimAdmin = async () => {
  try {
    if (await backend.claimAdmin()) { notify({ type: 'success', title: 'ตั้งเป็นผู้ดูแลระบบแล้ว', message: 'ยินดีต้อนรับ — เริ่มสร้างคดีได้เลย' }); return startApp(); }
    $('#claimErr').textContent = 'ตั้งไม่สำเร็จ — อาจมีผู้ดูแลอยู่แล้ว หรือไม่ได้ล็อกอินด้วย Google';
  } catch (e) { $('#claimErr').textContent = e.message; }
};

// ---------------- หน้าแรก (รายการคดี) ----------------
// หน้าโหลด (กำลังโหลด…ชื่อหน้า) ครอบโดย dispatch() ตอนเปลี่ยนหน้า ; ตอนรีเฟรชรายการในหน้าเดิมใช้ reloadHome()
const reloadHome = () => withLoading('รายการคดี', showHome());
/** ป้ายสถานะบนการ์ดคดี: “ฟ้องแล้ว” (มีเลขคดีดำ/แดง) หรือ “ร่างคำฟ้อง” */
const caseStatusPill = (x) => ((x.filed ?? !!(String(x.caseNoBlack || '').trim() || String(x.caseNoRed || '').trim())) ? `<span class="pill ok">${x.side === 'defendant' ? 'มีเลขคดีแล้ว' : 'ฟ้องแล้ว'}</span>` : `<span class="pill">${x.side === 'defendant' ? 'ร่างเอกสาร' : 'ร่างคำฟ้อง'}</span>`);
/** ป้าย “ฝั่งจำเลย” บนการ์ดคดี (คดีฝั่งโจทก์ไม่ต้องมีป้าย) */
const sidePill = (x) => (x.side === 'defendant' ? '<span class="pill info side-def">ฝั่งจำเลย</span>' : '');
/** ชื่อการ์ด: คดีฝั่งจำเลยที่ยังไม่มีเลขคดี ไม่ควรขึ้นต้นว่า “คำฟ้อง …” (จำเลยไม่ได้ร่างคำฟ้อง) */
const caseCardTitle = (x) => { const t = caseLabel(x); return x.side === 'defendant' && t.startsWith('คำฟ้อง ') ? 'คดีฝั่งจำเลย ' + t.slice(7) : t; };
/** “โจทก์: ชื่อ และอีก N คน” — ชื่อยาวตัดบรรทัดเดียว (ดู .ci-line) */
const partyLine = (label, name, more) => {
  const txt = name ? `${name}${more ? ` และอีก ${more} คน` : ''}` : '';
  return `<div class="ci-line"><b>${label}:</b><span class="ci-name" ${txt ? `title="${esc(txt)}"` : ''}>${txt ? esc(txt) : '<em>ยังไม่ระบุ</em>'}</span></div>`;
};
const actCard = (cls, data, ico, title, hint, extra = '', href = '#') => `<a href="${href}" class="card newcase act-card ${cls}" ${data}><span class="ac-ico">${ico}</span><span class="ac-body"><span class="ac-t">${title}${extra}</span><span class="hint">${hint}</span></span><span class="ac-go" aria-hidden="true">${ico2('arrowRight')}</span></a>`;

/** /workspace/new/<type> ไม่ระบุฝั่ง → เลือกว่าเป็นผู้ฟ้อง (โจทก์) หรือผู้ถูกฟ้อง (จำเลย) ก่อนสร้างคดี — เลือกแล้วสลับภายหลังไม่ได้ */
function showPickSide(type) {
  view = 'pickSide'; S.c = null; S.bookMode = false;
  const civil = type === 'civil', kind = civil ? 'คดีแพ่ง' : 'คดีอาญา';
  setTitle(`${kind} — เลือกฝั่ง`);
  app.innerHTML = `
  <header class="topbar">${brandHtml('ระบบร่างคำฟ้อง')}<span class="grow"></span>${authUi.userBar()}</header>
  <main class="home">
    <section class="home-hero"><h1>${kind}</h1><p class="lead">คุณอยู่ฝั่งไหนในคดีนี้ — ระบบจัดชุดเอกสารให้ตามฝั่งที่เลือก (1 คดีเป็นฝั่งเดียว เปลี่ยนภายหลังไม่ได้ ถ้าต้องการอีกฝั่งให้สร้างคดีใหม่)</p></section>
    <section class="home-sec" aria-label="เลือกฝั่ง"><div class="cards">
      ${actCard('is-new', `data-act="newCase" data-type="${type}" data-side="plaintiff"`, ico2(civil ? 'scale' : 'gavel'), civil ? 'ฟ้องเขา — เป็นโจทก์' : 'ฟ้องเอง — เป็นโจทก์',
        civil ? 'คำฟ้องแพ่ง คำขอท้ายฟ้อง ทุนทรัพย์และค่าขึ้นศาล คำร้องส่งหมาย บัญชีพยาน หมายเรียกจำเลย' : 'ราษฎรเป็นโจทก์ (ป.วิ.อ. มาตรา 28(2)) — คำฟ้อง คำขอท้ายฟ้อง คำร้องส่งหมาย บัญชีพยาน หมายนัดไต่สวนมูลฟ้อง', '', urls.newCase(type, '', 'plaintiff'))}
      ${actCard('is-new', `data-act="newCase" data-type="${type}" data-side="defendant"`, ico2('shield'), 'ถูกฟ้อง — เป็นจำเลย',
        civil ? 'คำให้การ บัญชีพยานจำเลย คำร้อง/คำแถลง หมายเรียกพยาน อุทธรณ์' : 'คำให้การ คำแถลงต่อสู้คดี บัญชีพยานจำเลย คำร้อง หมายเรียกพยาน อุทธรณ์', '', urls.newCase(type, '', 'defendant'))}
    </div></section>
    <p><a href="${urls.home()}" class="btn outline" data-act="goHome">${ico2('arrowLeft')}กลับหน้าแรก</a></p>
  </main>`;
}

async function showHome() {
  view = 'home'; S.c = null; S.bookMode = false;
  let list = [];
  try { list = authUi.filterCases(await backend.listCases()).filter((x) => x.type !== 'letter'); } catch (e) { if (e.status === 401) return showLogin(); }
  const act = actCard;
  app.innerHTML = `
  <header class="topbar">${brandHtml('ระบบร่างคำฟ้อง')}<span class="grow"></span>
    ${authUi.userBar()}
    ${tbBtn({ ico: 'globe', text: 'เว็บไซต์', href: '/', label: 'กลับไปเว็บไซต์' })}</header>
  <main class="home">
    <section class="home-hero"><h1>My Indictment</h1>
    <p class="lead">กรอกข้อมูลคู่ความและข้อเท็จจริงครั้งเดียว ระบบสร้างคำฟ้อง คำขอท้ายฟ้อง คำร้อง บัญชีพยาน หมายนัดไต่สวนมูลฟ้อง ตามแบบพิมพ์ศาลยุติธรรมให้ครบชุด เปิดคดีเดิมแล้วทำสำเนาเพื่อใช้ข้อมูลซ้ำได้</p></section>
    <section class="home-sec" aria-labelledby="hs-work"><h2 class="section-title" id="hs-work">เริ่มงาน</h2>
    <div class="cards">
      ${act('is-new', 'data-act="newCase" data-type="criminal"', ico2('gavel'), 'คดีอาญา', 'ฟ้องเอง (ป.วิ.อ. มาตรา 28(2)) หรือถูกฟ้องเป็นจำเลย — เลือกฝั่งในขั้นถัดไป', '', '/workspace/new/criminal')}
      ${act('is-new', 'data-act="newCase" data-type="civil"', ico2('scale'), 'คดีแพ่ง', 'ฟ้องเรียกหนี้/ค่าเสียหาย หรือถูกฟ้องเป็นจำเลย — เลือกฝั่งในขั้นถัดไป', '', '/workspace/new/civil')}
      ${act('is-new', 'data-act="openLetters"', ico2('mail'), 'หนังสือบอกกล่าว (โนติส) · เอกสารกฎหมาย', 'ทวงหนี้ บอกกล่าวผู้ค้ำประกัน บังคับจำนอง ค่าเช่า เลิกสัญญา หมิ่นประมาท หนังสือเตือน/เลิกจ้าง รับสภาพหนี้ สัญญากู้ ประนีประนอม', '', '/workspace/letters')}
      ${act('is-new', 'data-act="openPoa"', ico2('userCheck'), 'หนังสือมอบอำนาจ', 'ไม่ต้องสร้างคดี — มอบอำนาจให้ฟ้องและดำเนินคดีแทน หรือมอบอำนาจทั่วไป เลือกอำนาจที่มอบเป็นข้อ ๆ แล้วพิมพ์หรือดาวน์โหลด Word', '', '/workspace/letters?group=poa')}
      ${act('is-new', 'data-act="openJustice"', ico2('shield'), 'เอกสารคดีอาญา ชั้นตำรวจ / อัยการ', 'ขอความเป็นธรรมชั้นพนักงานสอบสวน · ชั้นพนักงานอัยการ · ร้องทุกข์ · ส่งพยานหลักฐานเพิ่ม · ขอคัดสำเนา · ขอเลื่อนนัด · ถอนคำร้องทุกข์ · ร้องเรียนผู้บังคับบัญชา', '', '/workspace/letters?group=justice')}
      ${act('', 'data-act="openBook"', ico2('users'), 'สมุดรายชื่อ', 'เพิ่ม/แก้ไขบุคคล นิติบุคคล และทนายความไว้ล่วงหน้า แล้วกดเลือกเป็นโจทก์ จำเลย หรือทนายในคดีใดก็ได้', '', '/workspace/contacts')}
      ${act('', 'data-act="openLawyers"', ico2('userCheck'), 'แสดงชื่อทนายความบนเว็บ', 'สำหรับทนายความที่ใช้ระบบ — กรอกชื่อและเลขใบอนุญาตแล้วกดยินยอมให้แสดงบนหน้าแรกของเว็บ ถอนชื่อได้ทุกเมื่อ', ' <span class="ib-badge" data-lawyer-badge hidden></span>', '/workspace/lawyers')}
    </div></section>
    <section class="home-sec" data-admin-only aria-labelledby="hs-site"><h2 class="section-title" id="hs-site">จัดการเว็บไซต์ <span class="sec-note">เฉพาะผู้ดูแลระบบ</span></h2>
    <div class="cards">
      ${act('', 'data-act="openInbox"', ico2('inbox'), 'กล่องข้อความปรึกษา', 'ข้อความที่ผู้เยี่ยมชมส่งจากหน้า “ติดต่อปรึกษากฎหมาย” ของเว็บไซต์ — ตรวจสอบ ติดต่อกลับ และทำเครื่องหมายว่าจัดการแล้ว', ' <span class="ib-badge" data-inbox-badge hidden></span>', '/workspace/inbox')}
      ${act('', 'data-act="openContent"', ico2('newspaper'), 'จัดการเนื้อหา', 'เขียน/แก้บทความ ข้อกฎหมาย (มาตรา โทษ อายุความ) และข้อความบนเว็บไซต์ เช่น นโยบายความเป็นส่วนตัว', '', '/workspace/content/articles')}
      ${act('', 'data-act="openSite"', ico2('globe'), 'จัดการเว็บไซต์', 'แก้ช่องทางติดต่อ เวลาติดต่อ ประกาศบนหัวเว็บ ข้อมูลผู้ให้บริการ และข้อความท้ายเว็บ', '', '/workspace/site')}
    </div></section>
    <section class="home-sec" aria-labelledby="hs-cases"><div class="sec-bar"><h2 class="section-title" id="hs-cases">คดีที่บันทึกไว้ <span class="sec-count">${list.length}</span></h2><div class="sec-tools">${authUi.caseToolbar()}<label class="btn sm import-btn" title="เลือกไฟล์ที่ส่งออกจากระบบนี้ เพื่อเปิดต่อหรือย้ายข้อมูลคดีมาไว้ที่นี่">${ico2('upload')}นำเข้าข้อมูลคดี (.json)<input type="file" id="importFile" accept=".json,application/json" class="vh"></label></div></div>
    ${list.length ? `<div class="cards">${list.map((x) => `<div class="card case-item">
        <div class="ci-top"><span class="pill ${x.type === 'civil' ? 'civil' : 'crim'}">${x.type === 'civil' ? (x.civilKind === 'พินัย' ? 'พินัย' : 'แพ่ง') : 'อาญา'}</span>${sidePill(x)}${caseStatusPill(x)}${authUi.ownerLine(x)}</div>
        <h3>${esc(caseCardTitle(x))}</h3>
        <div class="ci-parties">${partyLine('โจทก์', x.plName, x.plMore)}${partyLine('จำเลย', x.dfName, x.dfMore)}</div>
        <div class="meta"><span class="m-court">${ico2('building')}<span>${esc(x.court || 'ยังไม่ได้เลือกศาล')}</span></span><span class="m-time">${ico2('clock')}<span>แก้ไขล่าสุด ${new Date(x.updatedAt).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' })}</span></span></div>
        <div class="row"><a class="btn primary sm" href="${urls.caseTab(x.id)}" data-act="openCase" data-id="${esc(x.id)}">เปิด</a>
          <button class="btn sm" data-act="dupCase" data-id="${esc(x.id)}" title="คัดลอกคู่ความ ทนาย และข้อมูลทั้งหมดไปเป็นคดีใหม่">ทำสำเนา</button>
          ${authUi.isSharedWithMe(x) ? `<button class="btn sm danger" data-act="leaveCase" data-id="${esc(x.id)}" title="เลิกร่วมแก้ไขคดีนี้ (ไม่ลบคดีของเจ้าของ)">ออกจากคดี</button>` : `<button class="btn sm danger" data-act="delCase" data-id="${esc(x.id)}">ลบ</button>`}</div></div>`).join('')}</div>`
      : `<div class="empty-state"><span class="es-ico">${ico2('folder')}</span><b>ยังไม่มีคดีที่บันทึกไว้</b><p>เริ่มจากกดปุ่ม “คดีอาญา” หรือ “คดีแพ่ง” ด้านบน ระบบจะบันทึกให้อัตโนมัติทุกครั้งที่แก้ไข</p></div>`}</section>
    <footer class="home-foot">
      <div class="home-foot-ver">
        <span class="hfv-dot"></span>
        <span>เวอร์ชัน <b>v.${APP_VERSION}</b></span>
        <span class="hfv-date">(${APP_DATE})</span>
      </div>
    </footer>
  </main>`;
  mountBanners($('.topbar'));
  authUi.afterHome(app);
  fillLawyerBadge();
  playEnter($('.home'));
  $('#importFile')?.addEventListener('change', async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const c = JSON.parse(await f.text());
      c.id = uid(); await backend.saveCase(c); openCase(c);
    } catch { alertBox('ไฟล์ไม่ถูกต้อง หรือไม่ใช่ไฟล์ข้อมูลคดีที่ส่งออกจากระบบนี้', { title: 'นำเข้าไม่สำเร็จ', tone: 'warn' }); }
  });
}

function normalizeCase(c) {
  const base = newCase(c.type);
  const merged = {
    ...base, ...c, options: { ...base.options, ...c.options }, counsel: { ...base.counsel, ...c.counsel, address: { ...base.counsel.address, ...c.counsel?.address } },
    service: { ...base.service, ...c.service }, docs: { ...base.docs, ...c.docs }, proxy: { ...base.proxy, ...c.proxy, holder: { ...base.proxy.holder, ...c.proxy?.holder } },
    hearing: { ...base.hearing, ...c.hearing }, answer: { ...base.answer, ...c.answer }, settlement: { ...base.settlement, ...c.settlement }, ...fillAppeals(c), date: { ...base.date, ...c.date }, fileDate: { ...base.fileDate, ...c.fileDate }, motionDate: { ...base.motionDate, ...c.motionDate }, witnessRequestDate: { ...base.witnessRequestDate, ...c.witnessRequestDate }, docDates: { ...(c.docDates && typeof c.docDates === 'object' ? c.docDates : {}) }
  };
  // ข้อมูลเก่า: crossDistrict/postNotice (boolean) → mode
  if (c.service && !c.service.mode) {
    merged.service.mode = c.service.crossDistrict && c.service.postNotice ? 'cross-post' : c.service.crossDistrict ? 'cross' : c.service.postNotice ? 'post' : 'post';
  }
  merged.parties = (c.parties || base.parties).map((p) => ({ ...newParty(p.role), ...p, address: { ...newParty().address, ...p.address } }));
  return migrateCaseYears(merged); // ข้อมูลเก่ามีปีช่องเดียว (caseYear) → แยกเป็นปีของเลขดำ/เลขแดง
}

const TAB_ALIAS = { charges: 'complaint', facts: 'complaint', attachments: 'files' };
const WIZ_NOTE = (blk) => notify({ type: 'warn', id: 'wiz-block', title: `กรอก “${blk.label}” ให้ครบก่อน`, message: `ยังขาด: ${blk.missing.slice(0, 4).join(', ')}${blk.missing.length > 4 ? ` และอีก ${blk.missing.length - 4} รายการ` : ''}` });
const ADMIN_ONLY_MSG = 'หน้านี้สำหรับผู้ดูแลระบบเท่านั้น';

/** หน้า (tab) ของคดีที่เปิดอยู่ที่จะแสดงจริง: ชื่อที่ไม่รู้จัก → ข้อมูลคดี · หน้าเฉพาะแอดมิน → ข้อมูลคดี · ขั้นก่อนหน้ายังไม่ครบ → พาไปขั้นนั้น */
function resolveTab(tab) {
  tab = TAB_ALIAS[tab] || tab;
  if (!TABS.some((t) => t.key === tab)) tab = 'case';
  if (sideOf(S.c) === 'defendant' && DEF_HIDDEN_STEPS.has(tab)) tab = 'case'; // คดีฝั่งจำเลยไม่มีหน้าคำฟ้อง/คำขอท้ายฟ้อง/ค่านำหมาย/หมายเรียกจำเลย — เปิดผ่าน URL ตรงให้กลับข้อมูลคดี
  if (authUi.tabBlocked(tab)) return { tab: 'case', adminOnly: true };
  const blk = firstBlocked(tab, S.c);
  return blk ? { tab: blk.key, blk } : { tab };
}

/** เปิดคดีที่โหลดมาแล้ว (view = case) ; tab ที่ขอถูกปรับตามสิทธิ์/ขั้นตอน และ URL แก้ให้ตรง */
function openCase(c, tab = 'case') {
  view = 'case';
  S.c = normalizeCase(c);
  alerted.clear();
  applyServiceAuto(S.c, S.data);
  if (syncTrackHearing(S.c)) setTimeout(() => { if (S.c?.id === c.id) hooks.changed(); }, 0); // วันนัดจากศาลที่เลยไปแล้ว → นัดถัดไป (บันทึกให้)
  const t = resolveTab(tab);
  if (t.adminOnly) hooks.toast(ADMIN_ONLY_MSG, { type: 'warn' });
  else if (t.blk) WIZ_NOTE(t.blk);
  S.tab = t.tab;
  if (S.tab === 'layout') S.ui.pvOn = true;
  S.ui.pvDoc = '';
  syncPreviewDoc();
  replaceUrl(urls.caseTab(S.c.id, S.tab)); setTitle(TAB_NAMES[S.tab]);
  showWorkspace();
}

/** /workspace/new/<criminal|civil>[?charge=<id>] → สร้างคดีใหม่ แล้วเปลี่ยน URL เป็น /case/<id>/case */
function createCase(type, charge = '', side = 'plaintiff') {
  view = 'case';
  const c = newCaseFor(type, side);
  if (type === 'civil') c.docs = { ...c.docs, summons: false };
  const hasCharge = charge && S.data.items.some((x) => x.id === charge);
  if (hasCharge) c.charges.push({ itemId: charge, related: [] });
  markOwnCase(c.id);
  S.c = c; S.tab = 'case'; S.ui.pvDoc = ''; alerted.clear(); hooks.changed();
  replaceUrl(urls.caseTab(c.id, 'case')); setTitle(TAB_NAMES.case);
  showWorkspace();
  notify({ type: 'success', title: 'สร้างคดีใหม่แล้ว', message: hasCharge ? 'เลือกข้อหาจากบทความให้แล้ว เริ่มจากกรอกศาลและคู่ความ' : 'ระบบบันทึกอัตโนมัติทุกครั้งที่แก้ไข เริ่มจากกรอกศาลและคู่ความ' });
}

/** เปลี่ยนหน้าภายในคดีเดิม (ไม่โหลดคดีใหม่) */
function switchTab(tab) {
  closeNav({ restore: false }); // เปลี่ยนหน้า (รวมย้อนกลับ/ลิงก์ตรง) → ปิดลิ้นชักเมนูบนมือถือ
  const t = resolveTab(tab);
  if (t.adminOnly) hooks.toast(ADMIN_ONLY_MSG, { type: 'warn' });
  else if (t.blk) WIZ_NOTE(t.blk);
  if (t.tab !== tab) replaceUrl(urls.caseTab(S.c.id, t.tab));
  S.tab = t.tab;
  if (S.tab === 'layout') S.ui.pvOn = true;
  syncPreviewDoc();
  setTitle(TAB_NAMES[S.tab]);
  smoothSwap(() => { renderShell(true); window.scrollTo({ top: 0 }); $('#main')?.scrollTo({ top: 0 }); });
}

// ---- การนำทาง: ทุกปุ่มเรียก go(url) → dispatch() ; ปุ่มย้อนกลับ/ไปข้างหน้าของเบราว์เซอร์ก็เข้า dispatch() ที่เดียวกัน ----
actions.goHome = () => { go(urls.home()); };
actions.openBook = () => { go(urls.contacts()); };
actions.openLetters = () => { go(urls.letters()); };
actions.openJustice = () => { go(urls.letterGroup('justice')); };
actions.openPoa = () => { go(urls.letterGroup('poa')); };
actions.openSite = () => { go(urls.site()); };
actions.openContent = () => { go(urls.content('articles')); };
actions.openInbox = () => { go(urls.inbox()); };
actions.openLawyers = () => { go(urls.lawyers()); };
actions.signOut = async () => { await leaveCurrent(); return authUi.signOut(); };
actions.googleLogin = async () => {
  try { await backend.signInWithGoogle(); } // เบราว์เซอร์จะถูกพาไปหน้า Google แล้วกลับมาที่ /admin/ (หน้าเด้งต่อไป /workspace/ พร้อม ?code=…)
  catch (e) { const el = $('.login-err'); if (el) el.textContent = e.message; else alertBox(e.message, { title: 'Login ด้วย Google ไม่สำเร็จ', tone: 'warn' }); }
};
actions.newCase = (el) => { go(urls.newCase(el.dataset.type, '', el.dataset.side)); };
actions.openCase = (el) => { go(urls.caseTab(el.dataset.id)); };
actions.dupCase = async (el) => {
  const c = await backend.getCase(el.dataset.id);
  c.id = uid(); c.caseNoBlack = ''; c.caseYearBlack = ''; c.caseNoRed = ''; c.caseYearRed = ''; delete c.caseYear; c.createdAt = new Date().toISOString();
  await backend.saveCase(c); hooks.toast('ทำสำเนาแล้ว'); reloadHome();
};
actions.delCase = async (el) => {
  if (!(await confirmBox('คดีนี้และเอกสารทั้งหมดจะถูกลบถาวร กู้คืนไม่ได้', { title: 'ลบคดี', okText: 'ลบคดี', danger: true }))) return;
  try { await backend.deleteCase(el.dataset.id); } catch (e) { return alertBox(e.message || 'ลบคดีไม่สำเร็จ', { title: 'ลบคดีไม่ได้', tone: 'warn' }); }
  reloadHome();
};
/** ผู้ที่ถูกเชิญให้ร่วมแก้ไข: เลิกร่วมคดีที่แชร์มา (ไม่ลบคดีของเจ้าของ) */
actions.leaveCase = async (el) => {
  if (!(await confirmBox('คุณจะไม่เห็นและแก้คดีนี้ได้อีก จนกว่าเจ้าของจะเชิญใหม่ (คดีของเจ้าของไม่ถูกลบ)', { title: 'ออกจากคดีที่แชร์มา', okText: 'ออกจากคดี', danger: true }))) return;
  try { await backend.removeMember(el.dataset.id, S.email); } catch (e) { return alertBox(e.message || 'ออกจากคดีไม่สำเร็จ', { title: 'ทำรายการไม่ได้', tone: 'warn' }); }
  reloadHome();
};

actions.wizGo = (el) => actions.goTab(el);
actions.wizNext = (el) => actions.goTab(el); // ถ้าหน้านี้ยังไม่ครบ goTab จะแจ้งสิ่งที่ขาดและไม่ไปต่อ
actions.goTab = (el) => {
  if (!S.c || view !== 'case') return;
  const want = TAB_ALIAS[el.dataset.tab] || el.dataset.tab;
  if (authUi.tabBlocked(want)) return hooks.toast(ADMIN_ONLY_MSG, { type: 'warn' });
  // ไปทีละหน้า: หน้าก่อนหน้ายังกรอกไม่ครบ → พาไปหน้านั้นพร้อมบอกว่าขาดอะไร
  const t = resolveTab(want);
  if (t.blk) { WIZ_NOTE(t.blk); if (t.blk.key === S.tab) return; }
  go(urls.caseTab(S.c.id, t.tab));
};
/** เปลี่ยนหน้าแบบจางข้ามกัน (View Transitions) ถ้าเบราว์เซอร์รองรับ ไม่งั้นสลับทันที */
/** การเปลี่ยนที่ถูกอันใหม่ข้าม (AbortError) ไม่ใช่ข้อผิดพลาด — กันขึ้น unhandled rejection ในคอนโซล */
const quietVT = (t) => { for (const k of ['ready', 'finished', 'updateCallbackDone']) t?.[k]?.catch?.(() => { }); return t; };
function smoothSwap(fn) {
  if (document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) { try { quietVT(document.startViewTransition(fn)); return; } catch { /* fallthrough */ } }
  fn();
}

/** เลือกเอกสารที่แสดงในตัวอย่างให้ตรงกับหน้าที่เปิดอยู่ */
function syncPreviewDoc() {
  const t = TABS.find((x) => x.key === S.tab);
  if (t?.doc) S.ui.pvDoc = t.doc;
  // แก้ไขเพิ่มเติมฟ้องอยู่: หน้าคำฟ้อง/คำขอท้ายฟ้องแก้ฉบับล่าสุด จึงแสดงฉบับแก้ไข ไม่ใช่ฉบับเดิมที่เก็บไว้
  const am = (t?.doc === 'complaint' || t?.doc === 'prayer') && lastAmendment(S.c);
  if (am) S.ui.pvDoc = `complaintAmend-${am.id}${t.doc === 'prayer' ? '-prayer' : ''}`;
}

// ---------------- พื้นที่ทำงาน ----------------
function showWorkspace() {
  app.innerHTML = `
  <header class="topbar"><button type="button" class="nav-toggle" id="nav-toggle" data-act="toggleNav" aria-label="เมนูคดี" title="เมนูคดี" aria-controls="steps" aria-expanded="false" aria-haspopup="dialog">${ico2('menu4', { size: 24 })}</button>${brandHtml('ระบบร่างคำฟ้อง')}
    <span class="case-name">${esc(caseCardTitle(S.c))}</span><span class="filed-chip" id="filed-chip" title="${sideOf(S.c) === 'defendant' ? 'คดีนี้มีเลขคดีที่ศาลให้แล้ว' : 'คดีนี้ยื่นฟ้องแล้ว — มีเลขคดีที่ศาลให้'}" ${isFiled(S.c) ? '' : 'hidden'}>${esc(filedBadge(S.c))}</span><span class="grow"></span>
    <button class="ready-chip" id="ready-chip" data-act="showReadiness" type="button"></button>
    <span class="save-state" id="save-state" data-tone="">${esc(saveState)}</span>
    ${tbBtn({ ico: 'eye', text: 'ตัวอย่างเอกสาร', act: 'togglePreview' })}
    ${tbBtn({ ico: 'folder', text: 'คดีทั้งหมด', act: 'goHome', href: urls.home() })}${authUi.userBar()}</header>
  <div class="work" id="work"><nav class="steps" id="steps" aria-label="เมนูเอกสารและขั้นตอน"></nav><div class="steps-backdrop" id="steps-backdrop" data-act="closeNav" aria-hidden="true"></div><main class="main" id="main"></main>
    <aside class="preview" id="preview"><div class="pv-bar" id="pv-bar"></div><div class="pv-scroll" id="pv-scroll"><div class="pv-inner" id="pv-inner"></div></div></aside></div>`;
  renderShell();
  syncNav();
  schedulePreview(true);
  mountBanners($('.topbar'));
  updateReady();
}

const STATUS_TXT = { ok: 'พร้อม', todo: 'ยังไม่ครบ', off: 'ไม่ใช้' };
function renderSteps() {
  const el = $('#steps');
  if (!el || !S.c) return;
  const errors = validateCase(S.c, S.idx).filter((i) => i.level === 'error').length;
  const crim = S.c.type === 'criminal';
  const filed = isFiled(S.c);
  // คดีที่ฟ้องแล้ว: กลุ่ม “เพิ่มเติม” (คำร้อง/คำแถลง) ขึ้นก่อนชุดคำฟ้อง + ป้ายสถานะบนสุดของเมนู
  const navGroups = NAV.filter(authUi.navGroupVisible);
  if (filed) { const i = navGroups.findIndex((g) => g.group === 'เพิ่มเติม'), j = navGroups.findIndex((g) => g.group === 'เอกสารในชุดฟ้อง'); if (i > j && j >= 0) navGroups.splice(j, 0, ...navGroups.splice(i, 1)); }
  const filedNav = filed ? `<div class="nav-filed" title="${sideOf(S.c) === 'defendant' ? 'คดีนี้มีเลขคดีแล้ว' : 'คดีนี้ยื่นฟ้องแล้ว'} — เลขคดีพิมพ์บนหัวเอกสารทุกฉบับ">${ico2('gavel', { size: 15 })}<span>${esc(filedBadge(S.c))}</span></div>` : '';
  // หัวลิ้นชักเมนูบนมือถือ (จอใหญ่ซ่อนด้วย CSS) — อยู่ในรายการที่ morph ได้ จึงคงอยู่ตอนวาดเมนูใหม่
  const drawerHead = `<div class="steps-head"><b id="steps-title">เมนูคดี</b><button type="button" class="steps-x" data-act="closeNav" aria-label="ปิดเมนูคดี">${ico2('x', { size: 22 })}</button></div>`;
  const side = sideOf(S.c), isDef = side === 'defendant';
  // 1 คดีเป็นโจทก์หรือจำเลยอย่างใดอย่างหนึ่งเท่านั้น (เลือกตอนสร้างคดี สลับไม่ได้) — แสดงเป็นป้ายบอกฝั่งเฉยๆ
  const sideNav = isDef ? '<div class="side-note"><b>คดีฝั่งจำเลย</b> · ชุดเอกสาร: บัญชีพยาน · คำร้อง/คำแถลง · คำให้การ · หมายเรียกพยาน</div>' : '';
  // มือถือ: หัวลิ้นชักอยู่นิ่ง ส่วนรายการเลื่อนในกล่อง .steps-scroll ของตัวเอง (ไม่ใช้ position:sticky — Safari บน iPhone วาดหัวที่ sticky ผิด/หายหลังปล่อยนิ้ว)
  const stepsHtml = drawerHead + '<div class="steps-scroll">' + filedNav + sideNav + navGroups.map((g) => {
    const items = g.items.filter((t) => authUi.navItemVisible(t) && !(isDef && DEF_HIDDEN_STEPS.has(t.key)) && (!t.only || t.only === S.c.type || (t.only === 'criminal' && crim)));
    const hint = filed && g.group === 'เพิ่มเติม' ? (sideOf(S.c) === 'defendant' ? 'หลังรับฟ้อง' : 'หลังยื่นฟ้อง') : g.hint;
    return `<div class="nav-group"><div class="nav-head">${esc(sideOf(S.c) === 'defendant' && g.group === 'เอกสารในชุดฟ้อง' ? 'เอกสารฝั่งจำเลย' : g.group)}${hint ? `<small>${esc(hint)}</small>` : ''}</div>${items.map((t) => {
      const st = t.status ? t.status() : null;
      const cnt = t.count ? t.count() : 0;
      const lock = isLocked(t.key, S.c);
      return `<a class="nav-item ${S.tab === t.key ? 'on' : ''} ${lock ? 'locked' : ''}" href="${urls.caseTab(S.c.id, t.key)}" data-act="goTab" data-tab="${t.key}" ${S.tab === t.key ? 'aria-current="page"' : ''} ${lock ? 'aria-disabled="true" title="กรอกหน้าก่อนหน้าให้ครบก่อน"' : ''}>
        <span class="nav-ico">${ico2(t.ico || 'file')}</span><span class="nav-label" title="${esc(t.label)}">${esc(t.label)}</span>
        ${cnt ? `<span class="nav-count">${cnt}</span>` : ''}
        ${t.key === 'export' && errors ? `<span class="badge">${errors}</span>` : ''}
        ${lock ? `<span class="lock" aria-hidden="true">${ico2('lock', { size: 14 })}</span>` : (st ? `<span class="dot ${st}" title="${STATUS_TXT[st]}" role="img" aria-label="${STATUS_TXT[st]}">${st === 'ok' ? ico2('check', { size: 11, stroke: 3 }) : ''}</span>` : '')}</a>`;
    }).join('')}</div>`;
  }).join('') + '</div>';
  morphInto(el, stepsHtml, { mark: false });
  updateReady();
  updateFiledUi();
  refreshWizard(S.tab, S.c);
  syncNav();
}
function updateReady() {
  const chip = $('#ready-chip');
  if (!chip || !S.c) return;
  const iss = validateCase(S.c, S.idx);
  const e = iss.filter((i) => i.level === 'error').length, w = iss.filter((i) => i.level === 'warn').length;
  chip.className = 'ready-chip ' + (e ? 'err' : w ? 'warn' : 'ok');
  const chipTxt = e ? `ต้องแก้ ${e} จุด` : w ? `ควรตรวจ ${w} ข้อ` : 'พร้อมยื่น';
  chip.innerHTML = '<i></i><span class="rc-t">' + chipTxt + '</span><span class="rc-n" aria-hidden="true">' + (e || w || ico2('check', { size: 14, stroke: 3 })) + '</span>';
  chip.setAttribute('aria-label', chipTxt); // มือถือ: แสดงเฉพาะจุดสีกับตัวเลข (หรือเครื่องหมายถูกเมื่อพร้อม)
  chip.title = 'คลิกเพื่อดูรายการตรวจสอบก่อนยื่น';
}
actions.showReadiness = async () => {
  const iss = validateCase(S.c, S.idx);
  const names = { case: 'ข้อมูลคดี', parties: 'คู่ความ', counsel: 'ทนายความ', charges: 'คำฟ้อง', facts: 'คำฟ้อง', complaint: 'คำฟ้อง', prayer: 'คำขอท้ายฟ้อง' };
  const mark = { error: 'xCircle', warn: 'alertCircle', info: 'info' };
  const body = iss.length
    ? `<ul class="issue-list">${iss.map((i) => `<li class="${esc(i.level)}"><span class="il-ico">${ico2(mark[i.level] || 'info')}</span><span class="il-msg">${esc(i.msg)}</span><button type="button" class="il-go" data-act="goTabClose" data-tab="${esc(i.tab)}">ไปแก้${names[i.tab] ? ' ' + esc(names[i.tab]) : ''}${ico2('chevronRight', { size: 14 })}</button></li>`).join('')}</ul>`
    : `<p class="ready-ok">${ico2('checkCircle')}<span>ตรวจแล้วไม่พบจุดที่ต้องแก้ พร้อมออกเอกสาร</span></p>`;
  const hasErr = iss.some((i) => i.level === 'error');
  const r = await modal({ title: iss.length ? 'รายการตรวจสอบก่อนยื่น' : 'พร้อมออกเอกสาร', tone: hasErr ? 'warn' : iss.length ? 'info' : 'ok', message: body, buttons: [{ label: 'ปิด', value: null }, { label: 'ไปหน้าออกเอกสาร', value: 'export', primary: true }] });
  if (r === 'export') actions.goTab({ dataset: { tab: 'export' } });
};
actions.goTabClose = (el) => { document.querySelector('dialog.modal')?.close(); actions.goTab(el); };
let stepsTimer;
function renderStepsSoon() { clearTimeout(stepsTimer); stepsTimer = setTimeout(renderSteps, 250); }

function renderMain(enter = false) {
  const tab = TABS.find((t) => t.key === S.tab) || TABS[0];
  // จอใหญ่: หน้าเว็บไม่เลื่อน เนื้อหาเลื่อนอยู่ใน #main เอง · มือถือ: เลื่อนทั้งหน้า — จำทั้งสองแบบ
  const scrollY = window.scrollY, mainTop = $('#main').scrollTop;
  const mainHtml = provinceList() + tab.render() + wizardNav(tab.key, S.c);
  if (enter || renderMain.last !== tab.key) $('#main').innerHTML = mainHtml; else morphInto($('#main'), mainHtml);
  renderMain.last = tab.key;
  if (tab.key === 'export') { renderDocList(); share.ensureLoaded(); }
  window.scrollTo(0, scrollY);
  if (mainTop) $('#main').scrollTop = mainTop;
  if (enter) playEnter($('#main'));
}

/** ทำให้เนื้อหาที่เพิ่งเปลี่ยนค่อย ๆ ปรากฏ (fade + เลื่อนขึ้นเล็กน้อย ทีละส่วน) */
function playEnter(el) {
  if (!el) return;
  el.classList.remove('enter'); void el.offsetWidth; el.classList.add('enter');
  clearTimeout(playEnter.t); playEnter.t = setTimeout(() => el.classList.remove('enter'), 900);
}

function renderShell(enter = false) {
  renderSteps();
  renderMain(enter);
  $('#work').classList.toggle('live', S.tab === 'layout');
  $('#work').classList.toggle('nopreview', !S.ui.pvOn);
  if ($('#pv-inner')?.dataset.doc) applyPvFit(); // แผงเพิ่งโผล่ (เช่นหน้าตั้งค่าบนจอแคบ) → ตั้งขนาดพอดีทันที ไม่ให้เฟรมแรกใช้ซูมค้างตอนซ่อน
  schedulePreview(enter);
}
hooks.rerender = () => { if (S.bookMode) return hooks.bookRender(); renderSteps(); renderMain(); schedulePreview(); };

actions.togglePreview = () => {
  const w = $('#work');
  if (matchMedia('(max-width: 1280px)').matches) {
    // จอแคบ: ตัวอย่างซ่อนอยู่เป็นปริยาย กดครั้งเดียวเปิด/ปิดเป็นแผงทับด้านขวา
    S.ui.pvOn = true;
    w.classList.remove('nopreview');
    w.classList.toggle('showpv');
  } else {
    S.ui.pvOn = !S.ui.pvOn;
    w.classList.toggle('nopreview', !S.ui.pvOn);
  }
  schedulePreview();
};

// ---------------- ตัวอย่างเอกสาร ----------------
let pvTimer;
function schedulePreview(now) {
  clearTimeout(pvTimer);
  pvTimer = setTimeout(renderPreview, now ? 0 : 220);
}

function currentDocs() { return buildDocuments(S.c, S.data); }
// คำร้อง/คำแถลงที่ติ๊กว่ายื่นแล้ว (m.filed): ยังแสดงในรายการและเปิดดูได้ — แค่ไม่ติ๊กรวมไฟล์ให้เอง (share.isPicked) และขึ้นป้าย “ยื่นแล้ว”
function packDocs() { return currentDocs(); }

// หน้า “ขนาดตัวหนังสือ & การจัดหน้า”: เลือกแบบใดต้องเห็นเอกสารแบบนั้นทันที แม้ยังไม่ได้เปิดใช้ในชุด (เช่น ใบแต่งทนาย)
const LAYOUT_DOCKEY = { complaint: 'complaint', prayer: 'prayer', attachment: 'attachment', service: 'service', motion: 'motions', witness: 'witness', witnessExtra: 'witnessExtra', summons: 'summons', freeze: 'freeze', witnessSummons: 'witnessSummons', witnessRequest: 'witnessRequest', attorney: 'attorney', proxy: 'proxy', mandate: 'mandate', answer: 'answer', settlement: 'settlement', appeal: 'appeal' };
const isDocOf = (d, key) => d.id === key || d.id.startsWith(key + '-') || (key === 'motions' && d.id.startsWith('motion-'));
function previewDocs() {
  const docs = currentDocs();
  const key = S.tab === 'layout' ? LAYOUT_DOCKEY[S.ui.layoutForm] : null;
  if (key && !docs.some((d) => isDocOf(d, key))) {
    // สร้างตัวอย่างเฉพาะแบบนี้จากสำเนาคดี (เติมข้อมูลตัวอย่างเท่าที่จำเป็น) — ไม่กระทบคดีจริงและชุดที่ออกเอกสาร
    const tmp = structuredClone(S.c);
    if (key === 'service' && tmp.service.mode === 'none') tmp.service.mode = 'cross-post';
    if (key === 'summons') tmp.type = 'criminal';
    if (key === 'freeze') { tmp.type = 'civil'; tmp.side = 'plaintiff'; }
    if (key === 'witnessExtra' && !(tmp.witnesses || []).some((w) => w.extra && (w.name || '').trim())) tmp.witnesses = [...(tmp.witnesses || []), { ...newWitness('person', true), name: 'นายตัวอย่าง พยานเพิ่มเติม' }];
    if (key === 'motions' && !tmp.motions.length) tmp.motions = [{ id: 'sample', title: 'ตัวอย่างคำร้อง', text: 'โจทก์ขอยื่นคำร้องนี้เพื่อประกอบการพิจารณาของศาล\n\nขอศาลได้โปรดพิจารณา' }];
    if (key === 'appeal' && !(tmp.appeal?.text || '').trim()) tmp.appeal = { ...tmp.appeal, text: 'ความเป็นมาแห่งคดี\nตัวอย่างข้อความอุทธรณ์ข้อแรก\n\nเหตุผลที่ไม่เห็นพ้องด้วยกับคำพิพากษาของศาลชั้นต้น\n2.1 ตัวอย่างข้อย่อย' };
    if (key === 'attachment') {
      for (const role of ['plaintiff', 'defendant']) {
        const list = tmp.parties.filter((p) => p.role === role);
        if (list.length < 2) tmp.parties.push({ ...structuredClone(list[0] || newParty(role)), id: uid(), first: (list[0]?.first || 'ตัวอย่าง') + ' (คนที่ 2)' });
      }
    }
    const extra = buildDocuments(tmp, S.data, [key]);
    if (extra.length) docs.push(...extra);
  }

  return docs;
}

function renderPreview() {
  const box = $('#preview');
  if (!box || !S.c) return;
  observePreview();
  box.style.display = S.ui.pvOn ? '' : 'none';
  if (!S.ui.pvOn) return;
  const docs = previewDocs();
  if (!docs.length) {
    $('#pv-bar').innerHTML = `<div class="pv-nav"><button type="button" class="pv-close" data-act="togglePreview" aria-label="ปิดตัวอย่างเอกสาร">${ico2('x')}</button></div>`;
    $('#pv-bar').dataset.sig = '';
    $('#pv-inner').dataset.doc = '';
    $('#pv-inner').innerHTML = `<div class="pv-empty">${ico2('file', { size: 28 })}<b>ยังไม่ได้เลือกเอกสาร</b><span>เลือกเอกสารในชุดที่หน้า “ออกเอกสาร” เพื่อดูตัวอย่าง</span></div>`;
    return;
  }
  if (S.tab === 'layout' && S.ui.lastLayoutForm !== S.ui.layoutForm) {
    S.ui.lastLayoutForm = S.ui.layoutForm;
    const k = LAYOUT_DOCKEY[S.ui.layoutForm];
    const hit = k && docs.find((d) => isDocOf(d, k));
    if (hit) S.ui.pvDoc = hit.id;
  }
  if (!docs.some((d) => d.id === S.ui.pvDoc)) {
    const t = TABS.find((x) => x.key === S.tab);
    S.ui.pvDoc = docs.find((d) => d.id === t?.doc || (t?.doc === 'motions' && d.id.startsWith('motion-')) || (['summons', 'freeze'].includes(t?.doc) && d.id.startsWith(t.doc + '-')))?.id || docs[0].id;
  }
  // ตัวเลือกเอกสารเดียว (แทนแท็บเรียงยาว): ลูกศรก่อนหน้า/ถัดไป + เมนูเลือก + ตัวนับ + ซูม
  const idx = Math.max(0, docs.findIndex((d) => d.id === S.ui.pvDoc));
  const bar = $('#pv-bar');
  const doc = docs.find((d) => d.id === S.ui.pvDoc);
  const inner = $('#pv-inner');
  const sc = $('#pv-scroll');
  const same = inner.dataset.doc === doc.id;
  const keepTop = sc.scrollTop, keepLeft = sc.scrollLeft;
  const oldZoom = parseFloat(inner.style.zoom) || 1;
  const srcHtml = docHtml(doc, S.data.layout);
  const sheetsHtml = paginateHtml(srcHtml);
  const sheets = countSheets(sheetsHtml);
  if (same) morphInto(inner, sheetsHtml, { mark: false }); else inner.innerHTML = sheetsHtml;
  // ตัดบรรทัดจริงไม่ตรงกับที่วัด (ฟอนต์/ซูม/Safari) → แบ่งหน้าใหม่ในหน้าที่แสดงจริง (ตรวจซ้ำเมื่อแผงเปลี่ยนขนาด)
  inner._pvCheck = guardSheets(inner, srcHtml);
  inner.classList.toggle('pv-guides', !!S.ui.guides);
  // แผงตัวอย่างถูกซ่อนอยู่ (จอแคบ) → ยังไม่คำนวณขนาดพอดี รอตอนเปิดแผง (ResizeObserver จะคำนวณให้เองเมื่อแผงมีขนาด)
  if (!sc.clientWidth || !sc.clientHeight) { inner.dataset.doc = doc.id; inner.style.zoom = 0.5; return; }
  inner.style.margin = '0 12px';
  const manual = typeof S.ui.pvZoom === 'number';
  const pct = Math.round((manual ? S.ui.pvZoom : 1) * 100);
  const barHtml = `<div class="pv-nav"><button type="button" class="pv-close" data-act="togglePreview" aria-label="ปิดตัวอย่างเอกสาร">${ico2('x')}</button>
    <div class="pv-pager"><button type="button" class="pv-arrow" data-act="pvPrev" aria-label="เอกสารก่อนหน้า" ${docs.length < 2 ? 'disabled' : ''}>${ico2('chevronLeft')}</button>
    <label class="pv-select"><select data-onchange="pvSelect" aria-label="เลือกเอกสารที่แสดงในตัวอย่าง">${docs.map((d) => `<option value="${esc(d.id)}" ${d.id === S.ui.pvDoc ? 'selected' : ''}>${esc(d.title)}</option>`).join('')}</select></label>
    <span class="pv-count" aria-hidden="true">${idx + 1}/${docs.length}</span>
    <button type="button" class="pv-arrow" data-act="pvNext" aria-label="เอกสารถัดไป" ${docs.length < 2 ? 'disabled' : ''}>${ico2('chevronRight')}</button></div>
    ${sheets > 1 ? `<span class="pv-pages" title="เอกสารฉบับนี้ยาว ${sheets} แผ่น A4 เลื่อนดูได้">${ico2('layers')}${sheets} แผ่น</span>` : ''}
    <span class="pv-zoom" role="group" aria-label="ขยายหรือย่อตัวอย่าง"><button type="button" class="pv-arrow" data-act="pvZoom" data-d="-1" aria-label="ย่อ">${ico2('minus')}</button>
      <button type="button" class="pv-pct" data-act="pvZoom" data-d="fit" title="พอดีหน้าจอ" aria-label="ขนาดพอดีหน้าจอ">${manual ? pct + '%' : 'พอดี'}</button>
      <button type="button" class="pv-arrow" data-act="pvZoom" data-d="1" aria-label="ขยาย">${ico2('plus')}</button></span></div>`;
  // สร้างแถบใหม่เฉพาะเมื่อเนื้อหาเปลี่ยน (ไม่ให้เมนูที่เปิดอยู่ปิด/เด้งทุกครั้งที่พิมพ์)
  if (bar.dataset.sig !== barHtml) { bar.innerHTML = barHtml; bar.dataset.sig = barHtml; }
  inner.dataset.doc = doc.id;
  // คำนวณขนาดหลังแถบด้านบนถูกวาดแล้วเสมอ (แถบเปลี่ยนความสูง → กรอบเลื่อนเปลี่ยนความสูงตาม) ไม่งั้นได้ขนาดค้างจากแถบเก่า
  const zoom = applyPvFit() ?? 1;
  if (same) { sc.scrollTop = keepTop * (zoom / oldZoom); sc.scrollLeft = keepLeft; } // กดปุ่ม/พิมพ์อะไรก็ตาม ตัวอย่างต้องอยู่ที่เดิม
  else { sc.scrollTop = 0; sc.scrollLeft = 0; }
  if (!same) { inner.classList.remove('pv-swap'); void inner.offsetWidth; inner.classList.add('pv-swap'); }
}

/**
 * ขนาด “พอดี” ของแผ่น A4 = ฟังก์ชันของขนาดกรอบเลื่อน #pv-scroll อย่างเดียว (ไม่ขึ้นกับแท็บ จำนวนแผ่น หรือแถบเลื่อนของหน้าเว็บ)
 *  - กว้าง: clientWidth (กรอบมีแถบเลื่อนแนวตั้งแสดงเสมอ overflow-y: scroll → หักความกว้างแถบไว้แล้วและคงที่ทุกกรณี) หักขอบซ้าย-ขวาของแผ่น 12+12
 *  - สูง: offsetHeight (ขอบนอก) ไม่ใช้ clientHeight เพื่อไม่ให้แถบเลื่อนแนวนอนที่โผล่ตอนซูมเองทำให้ “พอดี” เปลี่ยน
 */
const A4_W = 794, A4_H = 1123;
function pvFitScale(sc) {
  const availW = sc.clientWidth - 24, availH = sc.offsetHeight - sc.clientTop * 2 - 24;
  return Math.floor(Math.max(0.25, Math.min(1.1, availW / A4_W, availH / A4_H)) * 1000) / 1000;
}
/** ตั้งซูมของตัวอย่าง: โหมดพอดี = ตามขนาดกรอบ · โหมดซูมเอง = ค่าที่ผู้ใช้ตั้ง (ไม่ถูกแตะ) ; คืนค่าซูมที่ใช้ (null = แผงยังถูกซ่อน) */
function applyPvFit() {
  const sc = $('#pv-scroll'), inner = $('#pv-inner');
  if (!sc || !inner || !sc.clientWidth || !sc.clientHeight) return null;
  const fit = pvFitScale(sc);
  inner.dataset.fit = String(fit);
  const manual = typeof S.ui.pvZoom === 'number';
  const zoom = manual ? S.ui.pvZoom : fit;
  if (parseFloat(inner.style.zoom) !== zoom) inner.style.zoom = zoom;
  return zoom;
}
// กรอบเลื่อนเปลี่ยนขนาดด้วยเหตุใดก็ตาม (ย่อ/ขยายหน้าต่าง · เปิด/ปิดแผง · แถบด้านบนสูงขึ้น) → คำนวณพอดีใหม่ทันที และคงตำแหน่งที่อ่านอยู่
let pvObserved = null;
function observePreview() {
  const sc = $('#pv-scroll');
  if (!sc || sc === pvObserved || typeof ResizeObserver === 'undefined') return;
  pvObserved = sc;
  // ทำงานทันทีในรอบ layout เดียวกัน (ก่อนวาดภาพ) → ไม่มีเฟรมที่แผ่นขนาดผิดค้างให้เห็น ; ซูมไม่ได้เปลี่ยนขนาดของ sc เอง จึงไม่วนซ้ำ
  new ResizeObserver(() => {
    const inner = $('#pv-inner');
    if (!inner || !inner.dataset.doc) return;
    const old = parseFloat(inner.style.zoom) || 1, top = sc.scrollTop;
    const z = applyPvFit();
    if (z && Math.abs(z - old) > 1e-6) sc.scrollTop = top * (z / old);
    inner._pvCheck?.(); // แผงเพิ่งมีขนาด/ซูมเปลี่ยน → ตรวจว่าตัดบรรทัดตรงกับที่วัด
  }).observe(sc);
}
actions.pvZoom = (el) => {
  const fit = parseFloat($('#pv-inner')?.dataset.fit) || 1;
  const cur = typeof S.ui.pvZoom === 'number' ? S.ui.pvZoom : fit;
  const d = el.dataset.d;
  if (d === 'fit') S.ui.pvZoom = 'fit';
  else {
    const st = matchMedia('(max-width: 760px)').matches ? 0.2 : 0.1; // มือถือ: ขยับทีละมากขึ้น (จากพอดีจอ ~46% ไปอ่านจริงได้ในไม่กี่แตะ)
    const next = Math.round((cur + (d === '1' ? st : -st)) * 100) / 100;
    S.ui.pvZoom = Math.min(2.5, Math.max(0.25, next));
    if (Math.abs(S.ui.pvZoom - fit) < 0.03) S.ui.pvZoom = 'fit';
  }
  renderPreview();
};
actions.pvDoc = (el) => {
  S.ui.pvDoc = el.dataset.id; S.ui.pvOn = true;
  const w = $('#work'); w.classList.remove('nopreview');
  if (matchMedia('(max-width: 1280px)').matches) w.classList.add('showpv'); // จอแคบ: เปิดแผงตัวอย่างให้เห็นทันที
  renderPreview();
};
actions.pvSelect = (el) => { S.ui.pvDoc = el.value; renderPreview(); };
const pvStep = (d) => { const docs = previewDocs(); if (!docs.length) return; const i = docs.findIndex((x) => x.id === S.ui.pvDoc); S.ui.pvDoc = docs[(i + d + docs.length) % docs.length].id; renderPreview(); };
actions.pvPrev = () => pvStep(-1);
actions.pvNext = () => pvStep(1);
documentFontsReady().then(() => { if (S.c && S.ui.pvOn) schedulePreview(true); });

// ---------------- ออกเอกสาร ----------------
function renderDocList() {
  const box = $('#doclist');
  if (!box) return;
  const all = packDocs();
  const n = all.length;
  const anyFiled = all.some((d) => share.filedOf(d.id)); // ป้าย “ยื่นแล้ว” อยู่คอลัมน์ของตัวเอง ตรงกันทุกแถว
  const pickOn = !!S.c; // ติ๊กเลือกฉบับที่จะรวมเป็น PDF ต้นฉบับ + สำเนา และ PDF แชร์ — อยู่ในแถวจัดลำดับนี้เลย (แผงแชร์เหลือแค่ตัวนับ)
  box.innerHTML = n ? all.map((d, i) => `<div class="docrow" data-id="${esc(d.id)}">
      ${pickOn ? `<label class="docrow-pick" title="รวมฉบับนี้ในไฟล์ PDF ต้นฉบับ + สำเนา และไฟล์ที่อัปโหลด/แชร์"><input type="checkbox" data-act="shareDocToggle" data-id="${esc(d.id)}"${share.isPicked(d.id) ? ' checked' : ''} aria-label="รวมในไฟล์ PDF แชร์: ${esc(d.title)}"></label>` : `<span class="docrow-ico" aria-hidden="true">${ico2('file')}</span>`}
      <span class="grow"><span class="docrow-n">${i + 1}</span>${esc(d.title)}${attachCount(d.id) ? ` <span class="pill">+ แนบท้าย ${attachCount(d.id)}</span>` : ''}</span>${anyFiled ? `<span class="docrow-st">${share.filedOf(d.id) ? `<span class="pill ok docrow-filed">ยื่นแล้ว</span>` : ''}</span>` : ''}
      <span class="docrow-move">
        <button type="button" class="btn sm icon outline docrow-grip" data-grip="1" tabindex="-1" aria-label="ลากเพื่อย้าย ${esc(d.title)}">${ico2('grip', { size: 16 })}</button>
        <button type="button" class="btn sm icon outline" data-act="docItemMove" data-id="${esc(d.id)}" data-dir="-1" aria-label="เลื่อน ${esc(d.title)} ขึ้น"${i === 0 ? ' disabled' : ''}>${ico2('arrowUp', { size: 16 })}</button>
        <button type="button" class="btn sm icon outline" data-act="docItemMove" data-id="${esc(d.id)}" data-dir="1" aria-label="เลื่อน ${esc(d.title)} ลง"${i === n - 1 ? ' disabled' : ''}>${ico2('arrowDown', { size: 16 })}</button>
      </span>
      <span class="docrow-act"><button type="button" class="btn sm outline" data-act="printDoc" data-id="${esc(d.id)}">${ico2('print')}<span>ดู PDF</span></button><button type="button" class="btn sm outline" data-act="dlWord" data-id="${esc(d.id)}" aria-label="ดาวน์โหลด Word: ${esc(d.title)}">${ico2('fileText')}<span>Word</span></button></span></div>`).join('') : `<div class="empty">${ico2('file', { size: 22 })}<span>ยังไม่ได้เลือกเอกสาร</span></div>`;
  bindDocListDrag(box);
}

function applyDocItemOrder(ids) {
  if (!ids || !S.c) return;
  S.c.docItemOrder = ids;
  hooks.rerender(); hooks.changed();
}

actions.docItemMove = (el) => {
  const ids = movedDocItemOrder(packDocs(), el.dataset.id, el.dataset.dir);
  if (ids) applyDocItemOrder(ids);
};

function canDocListDrag() {
  return typeof matchMedia === 'function' && matchMedia('(hover: hover) and (pointer: fine)').matches;
}

function bindDocListDrag(box) {
  if (!canDocListDrag() || box.dataset.dragBound) return;
  box.dataset.dragBound = '1';
  let dragId = '';
  box.addEventListener('pointerdown', (e) => {
    const grip = e.target.closest('[data-grip]');
    if (!grip) return;
    const row = grip.closest('.docrow');
    if (row) row.setAttribute('draggable', 'true');
  });
  box.addEventListener('dragstart', (e) => {
    const row = e.target.closest?.('.docrow');
    if (!row || !box.contains(row)) return;
    dragId = row.dataset.id || '';
    row.classList.add('is-dragging');
    e.dataTransfer.effectAllowed = 'move';
    try { e.dataTransfer.setData('text/plain', dragId); } catch {}
  });
  box.addEventListener('dragover', (e) => {
    const row = e.target.closest?.('.docrow');
    if (!row || !dragId || row.dataset.id === dragId) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    const mid = row.getBoundingClientRect().top + row.offsetHeight / 2;
    row.classList.toggle('drop-after', e.clientY > mid);
    row.classList.toggle('drop-before', e.clientY <= mid);
  });
  box.addEventListener('dragleave', (e) => {
    const row = e.target.closest?.('.docrow');
    if (row) row.classList.remove('drop-before', 'drop-after');
  });
  box.addEventListener('drop', (e) => {
    const row = e.target.closest?.('.docrow');
    e.preventDefault();
    box.querySelectorAll('.docrow').forEach((r) => r.classList.remove('drop-before', 'drop-after', 'is-dragging'));
    if (!row || !dragId || row.dataset.id === dragId) return;
    const ids = packDocs().map((d) => d.id);
    const from = ids.indexOf(dragId);
    let to = ids.indexOf(row.dataset.id);
    if (from < 0 || to < 0) return;
    const after = e.clientY > row.getBoundingClientRect().top + row.offsetHeight / 2;
    ids.splice(from, 1);
    if (after) to = ids.indexOf(row.dataset.id) + 1;
    else to = ids.indexOf(row.dataset.id);
    ids.splice(to, 0, dragId);
    dragId = '';
    applyDocItemOrder(ids);
  });
  box.addEventListener('dragend', () => {
    dragId = '';
    box.querySelectorAll('.docrow').forEach((r) => {
      r.classList.remove('drop-before', 'drop-after', 'is-dragging');
      r.removeAttribute('draggable');
    });
  });
}

/** ตรวจก่อนออกเอกสาร: มีรายการผิดพลาด/เตือน → แสดง popup ให้เลือกกลับไปแก้หรือออกต่อ */
async function guardExport() {
  const issues = validateCase(S.c, S.idx).filter((i) => i.level !== 'info');
  if (!issues.length) return true;
  const r = await issuesBox(issues);
  if (r === 'fix') {
    go(urls.caseTab(S.c.id, 'export'));
    return false;
  }
  return true;
}

/** iPhone/iPad (รวม iPad ที่รายงานตัวเป็น Mac): การพิมพ์หน้าเว็บของ Safari ปิดขอบกระดาษ/ข้อความท้ายหน้าไม่ได้ */
const printsAsPdf = (nav = navigator) => /iPad|iPhone|iPod/.test(nav.userAgent || '') || (nav.platform === 'MacIntel' && nav.maxTouchPoints > 1);

/** ชุดที่มีเอกสารแนบท้ายคำร้อง: เปิดเป็นไฟล์ PDF จริง (พิมพ์หน้าเว็บรวมไฟล์แนบไม่ได้) */
async function viewPack(docs, title, copyFlags) {
  const win = window.open('', '_blank');
  if (!win) return alertBox('โปรดอนุญาต Pop-up ของเบราว์เซอร์ แล้วกดอีกครั้งเพื่อเปิดเอกสารในแท็บใหม่', { title: 'เปิดเอกสารไม่ได้', tone: 'warn' });
  win.document.write(`<!doctype html><html lang="th"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title></head><body style="font-family:system-ui,sans-serif;margin:30vh 24px;text-align:center;color:#444"><p id="m">กำลังสร้าง PDF…</p></body></html>`);
  win.document.close();
  try {
    const { blob, attached } = await packPdf(docs, { title, flags: copyFlags, onStatus: (m) => { try { win.document.getElementById('m').textContent = m; } catch { /* แท็บถูกปิด */ } } });
    if (win.closed) return;
    win.location.replace(URL.createObjectURL(blob));
    hooks.toast(`รวมเอกสารแนบท้ายคำร้อง ${attached} ไฟล์แล้ว`, { type: 'success' });
  } catch (e) { win.close(); await alertBox(e?.message || 'สร้าง PDF ไม่สำเร็จ', { title: 'รวมเอกสารไม่สำเร็จ', tone: 'warn' }); }
}
async function viewDocs(docs, title, copyFlags = null, { attach = false } = {}) {
  await documentFontsReady();
  if (attach && attachOn()) {
    let has = false;
    try { has = await hasMotionAttach(docs.map((d) => d.id)); } catch (e) { return alertBox(e.message, { title: 'เปิดเอกสารแนบท้ายไม่ได้', tone: 'warn' }); }
    if (has) return viewPack(docs, title, copyFlags);
  }
  // copyFlags (ชุดต้นฉบับ + สำเนา): ฉบับที่เป็นสำเนา พิมพ์ “สำเนาถูกต้อง” มุมซ้ายบนทุกแผ่น และทุกฉบับเริ่มแผ่นใหม่เสมอ (เติมแผ่นเปล่าท้ายฉบับหน้าคี่)
  // copyFlags[i] = { copy: เป็นสำเนา, use: ป้ายการใช้ (ยื่นศาล / สำเนาให้อีกฝ่าย / รับกลับ / กรอกเอง) } หรือ null = ไม่พิมพ์อะไร
  // แผ่นแรกของฉบับที่มีหัวแบบฟอร์ม + บล็อกศาล: ป้ายอยู่ใต้ชื่อเอกสาร (เช่น ใต้ “คำฟ้อง”) เรียง ป้ายการใช้ → สำเนาถูกต้อง → ลายเซ็น/เส้นลงชื่อ ; แผ่นอื่น (และฉบับที่ไม่มีที่ว่างใต้ชื่อ เช่น คำขอท้ายฟ้อง) = มุมซ้ายบน
  const sheetsOf = (doc) => joinSheets(docs.map((d, i) => markCopyHtml(paginateHtml(docHtml(d, S.data.layout), doc ? { doc } : {}), copyFlags?.[i])), copyFlags ? true : S.c?.options?.duplex !== false, docs.map(alwaysDuplexDoc));
  // พิมพ์หลายฉบับ: เอกสารหน้าคี่เติมแผ่นเปล่าปิดท้าย (ยกเว้นฉบับสุดท้าย) ให้พิมพ์หน้า-หลังแล้วทุกฉบับเริ่มหน้าใหม่ — ปิดได้ที่ตัวเลือกในหน้าออกเอกสาร
  const html = sheetsOf();
  const win = window.open('', '_blank');
  if (!win) return alertBox('โปรดอนุญาต Pop-up ของเบราว์เซอร์ แล้วกดอีกครั้งเพื่อเปิดเอกสารในแท็บใหม่', { title: 'เปิดเอกสารไม่ได้', tone: 'warn' });
  // iPhone/iPad: Safari สั่งพิมพ์หน้าเว็บแล้วใส่ขอบกระดาษกับข้อความท้ายหน้า (ที่อยู่เว็บ วันที่ เลขหน้า) เองเสมอ — @page margin:0 ไม่มีผล
  // แผ่น A4 จึงถูกย่อและล้นไปอีกหน้า (หน้าว่างคั่นทุกแผ่น) → เปิดเป็นไฟล์ PDF จริง (js/pdf-export.js) แทนการพิมพ์หน้าเว็บ
  if (printsAsPdf()) {
    win.document.write(`<!doctype html><html lang="th"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title></head><body style="font-family:system-ui,sans-serif;margin:30vh 24px;text-align:center;color:#444"><p id="m">กำลังสร้าง PDF…</p></body></html>`);
    win.document.close();
    try {
      const { buildPdf } = await import('./pdf-export.js');
      const repaginate = (doc) => sheetsOf(doc);
      const blob = await buildPdf(html, { title, repaginate, onProgress: (done, total) => { try { win.document.getElementById('m').textContent = `กำลังสร้าง PDF… ${done}/${total} แผ่น`; } catch { /* แท็บถูกปิด */ } } });
      win.location.replace(URL.createObjectURL(blob));
      return;
    } catch (e) {
      console.warn('viewDocs: สร้าง PDF ไม่สำเร็จ ใช้การพิมพ์หน้าเว็บแทน', e);
      if (win.closed) return;
      win.document.open();
    }
  }
  win.document.write(`<!doctype html><html lang="th"><head><meta charset="utf-8"><title>${esc(title)}</title><base href="${location.origin}/"><link rel="stylesheet" href="css/doc.css">
      <style>html{background:#d9d9de}body{margin:0;padding:14px 0 28px}@media print{html{background:#fff}body{padding:0;zoom:1!important}}</style></head><body>${html}</body></html>`);
  win.document.close();
  // ใช้ setTimeout เพื่อให้โหลดเสร็จก่อนค่อย focus
  setTimeout(() => {
    if (!win || win.closed) return;
    // หน้าต่างพิมพ์ตัดบรรทัดไม่ตรงกับที่วัด → แบ่งหน้าใหม่โดยวัดในหน้าต่างนี้เอง (กันบรรทัดทับกัน/หาย)
    try { if (sheetsDrift(win.document.body)) win.document.body.innerHTML = sheetsOf(win.document); } catch (e) { console.warn('viewDocs: แบ่งหน้าใหม่ไม่สำเร็จ', e); }
    win.focus(); win.print();
  }, 500);
}
share.bind({
  backend: () => backend,
  docs: packDocs,
  guard: guardExport,
  flush: async () => { clearTimeout(saveTimer); if (savePending && S.c) await doSave(); },
});
/**
 * ชุดต้นฉบับ + สำเนา (PDF เดียว): แต่ละฉบับ = ต้นฉบับ ตามด้วยสำเนาตามจำนวนที่ระบุ (c.copies)
 *  - หมายนัด/หมายเรียก (summons, witnessSummons-*) ไม่มีสำเนา — ออกฉบับเดียว
 *  - คำขอท้ายฟ้อง + เอกสารแนบท้ายคำฟ้อง ไม่ทำสำเนาแยก — ต่อท้ายคำฟ้องเสมอ ทั้งต้นฉบับและสำเนาทุกชุด
 */
const NO_COPY_DOC = (d) => d.id === 'summons' || /^(witnessSummons|freeze)-/.test(d.id);
const COMPLAINT_TAIL = (d) => d.id === 'prayer' || d.id === 'attachment';
actions.printCopies = async () => {
  if (!(await guardExport())) return;
  const n = copyCount(S.c); // ชุดทั้งหมด − ต้นฉบับ
  if (!n) return alertBox('ระบุจำนวนชุดทั้งหมดก่อน (ช่อง “ทั้งหมด … ชุด” รวมต้นฉบับ — อย่างน้อย ๒ ชุด)', { title: 'ยังไม่ระบุจำนวนชุด', tone: 'warn' });
  // เฉพาะฉบับที่ติ๊กไว้ในรายการจัดลำดับ (ชุดเดียวกับไฟล์ PDF แชร์) — คำขอท้ายฟ้อง/เอกสารแนบท้ายไปกับคำฟ้องเสมอเมื่อเลือกคำฟ้อง แม้ไม่ได้ติ๊กแยก
  const every = packDocs(), all = every.filter((d) => share.isPicked(d.id));
  if (!all.length) return alertBox('ยังไม่ได้เลือกเอกสาร — ติ๊กหน้าชื่อเอกสารในรายการจัดลำดับด้านล่างก่อน', { title: 'ยังไม่มีเอกสาร', tone: 'warn' });
  const hasComplaint = all.some((d) => d.id === 'complaint'), tail = hasComplaint ? every.filter(COMPLAINT_TAIL) : [];
  const docs = [], flags = [];
  const push = (d, f) => { docs.push(d); flags.push(f); };
  const use = copyUses(S.c, n); // [ต้นฉบับ, สำเนาชุดที่ 1, …]
  for (const d of all) {
    if (hasComplaint && COMPLAINT_TAIL(d)) continue; // ไปกับคำฟ้อง
    const unit = d.id === 'complaint' ? [d, ...tail] : [d];
    // คำขอท้ายฟ้องที่เลือกมาโดยไม่มีคำฟ้อง: ออกฉบับเดียว ไม่ทำสำเนา
    if (NO_COPY_DOC(d) || COMPLAINT_TAIL(d)) { unit.forEach((x) => push(x, null)); continue; }
    unit.forEach((x) => push(x, null)); // ต้นฉบับ = ฉบับยื่นศาล: ไม่มีคำว่าสำเนาหรือข้อความเพิ่มเติมใด ๆ
    for (let i = 1; i <= n; i++) unit.forEach((x) => push(x, COMPLAINT_TAIL(x) ? null : copyFlag(use, i))); // ชุดที่เลือก “ยื่นศาล” ก็ไม่พิมพ์อะไรเช่นกัน · คำขอท้ายฟ้อง/แนบท้ายที่ไปกับคำฟ้อง = ไม่พิมพ์ (มีเฉพาะหน้าคำฟ้อง)
  }
  viewDocs(docs, `ชุดเอกสาร ${n + 1} ชุด (ต้นฉบับ + สำเนา ${n})`, flags, { attach: true });
};
actions.printAll = async () => { if (await guardExport()) viewDocs(packDocs(), 'ชุดเอกสารทั้งหมด', null, { attach: true }); };
actions.printDoc = async (el) => { const d = currentDocs().filter((x) => x.id === el.dataset.id); if (d.length && await guardExport()) viewDocs(d, d[0].title); };
/** ดาวน์โหลด Word (.docx) — ทีละฉบับ หรือทั้งชุดในไฟล์เดียว */
async function dlWord(docId, btn) {
  if (btn) btn.disabled = true;
  try {
    const { blob, filename } = await wordFile(S.c, docId);
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename; a.style.display = 'none';
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  } catch (e) { hooks.toast?.(`สร้าง Word ไม่สำเร็จ — ${e?.message || 'ลองใหม่อีกครั้ง'}`, { type: 'error' }); }
  finally { if (btn) btn.disabled = false; }
}
actions.dlWord = (el) => dlWord(el.dataset.id, el);
actions.dlWordAll = (el) => dlWord(undefined, el);
actions.dlJson = () => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(slimCase(S.c), null, 2)], { type: 'application/json' }));
  a.download = `${S.c.title || 'คดี'}.json`; a.click(); URL.revokeObjectURL(a.href);
};

// ---------------- ผูกฟอร์ม ----------------
function handleBind(el) {
  const path = el.dataset.bind;
  let v;
  if (el.type === 'checkbox') v = el.checked;
  else if (el.type === 'radio') { if (!el.checked) return false; v = el.value; }
  else v = el.value;
  if (el.dataset.idcheck) {
    // เลขประจำตัวประชาชน: จัดรูปแบบ x-xxxx-xxxxx-xx-x ระหว่างพิมพ์ (เฉพาะเมื่อเคอร์เซอร์อยู่ท้ายช่อง ไม่รบกวนการแก้กลางเลข)
    const masked = maskCitizenId(v);
    if (masked !== v && (el.selectionStart ?? v.length) >= v.length) { el.value = masked; el.setSelectionRange?.(masked.length, masked.length); }
    v = masked;
  }
  // วันที่ยื่นฟ้อง/วันที่คำร้อง/ใบแต่ง/คำร้องรายฉบับ: ครั้งแรกที่แก้ ให้คัดลอกวันที่ที่แสดงอยู่ (ของชุดที่ใช้แทน) มาก่อน แล้วจึงทับค่าที่แก้
  const dateBind = /^(fileDate|witnessRequestDate|docDates\.\w+|counsel\.date|motions\.\d+\.date|freezes\.\d+\.date)\.(d|m|y)$/.exec(path || '');
  if (dateBind) {
    const any = (x) => ['d', 'm', 'y'].some((k) => String(x?.[k] ?? '').trim() !== '');
    if (!any(getPath(S.c, dateBind[1]))) {
      const base = (/^(motions\.|witnessRequestDate)/.test(dateBind[1]) && any(S.c.motionDate) ? S.c.motionDate : S.c.date) || {};
      setPath(S.c, dateBind[1], { d: String(base.d || ''), m: String(base.m || ''), y: String(base.y || '') });
    }
  }
  // อุทธรณ์: ครั้งแรกที่แก้ข้อหา/ทุนทรัพย์ของฉบับ ให้คัดลอกค่าของคดีมาก่อน แล้วจึงทับค่าที่แก้ (ช่องว่างยังใช้ค่าของคดี)
  const apKey = /^(appeal|supreme)\.(chargeText$|amount\.(baht|satang)$)/.exec(path || '');
  if (apKey && apKey[2] === 'chargeText') {
    const a = S.c[apKey[1]] || (S.c[apKey[1]] = {});
    if (a.chargeText == null || String(a.chargeText).trim() === '') a.chargeText = S.c.chargeText || '';
  }
  if (apKey && apKey[2] !== 'chargeText') {
    const a = S.c[apKey[1]] || (S.c[apKey[1]] = {});
    if (!a.amount || typeof a.amount !== 'object') a.amount = { baht: '', satang: '' };
    const hasOwn = String(a.amount.baht || '').trim() !== '' || String(a.amount.satang || '').trim() !== '';
    if (!hasOwn) a.amount = { baht: S.c.amount?.baht || '', satang: S.c.amount?.satang || '' };
  }
  setPath(S.c, path, v);
  // พยาน: หมายเหตุกับสวิตช์ “ขอให้ศาลออกหมายเรียก” ตรงกันเสมอ (หมายเหตุเป็นหลัก: นำ = ไม่ออกหมาย · หมายเรียก = ออกหมาย)
  const wm = /^witnesses\.(\d+)\.(note|summons)$/.exec(path || '');
  if (wm && S.c.witnesses[+wm[1]]) {
    const w = S.c.witnesses[+wm[1]];
    syncWitnessSummons(w, wm[2]);
    const sw = document.querySelector(`[data-bind="witnesses.${wm[1]}.summons"]`);
    if (sw && sw.type === 'checkbox') sw.checked = w.summons !== false;
    if (wm[2] === 'summons') { const nt = document.querySelector(`[data-bind="witnesses.${wm[1]}.note"]`); if (nt) nt.value = w.note || ''; }
  }
  if (el.dataset.idcheck) {
    const chk = el.closest('.f')?.querySelector('.idchk');
    if (chk) chk.innerHTML = idStateHtml(v);
  }
  return true;
}

document.addEventListener('input', (e) => {
  const el = e.target;
  if (el.dataset?.oninput) { actions[el.dataset.oninput]?.(el); return; }
  if (!S.c) return;
  if (el.dataset.var !== undefined) { S.c.vars[el.dataset.var] = el.value; hooks.changed(); return; }
  if (el.dataset.bind && el.type !== 'radio' && el.type !== 'checkbox' && el.tagName !== 'SELECT') { if (handleBind(el)) hooks.changed(); }
});

document.addEventListener('change', (e) => {
  const el = e.target;
  if (el.dataset.onchange) { actions[el.dataset.onchange]?.(el); return; }
  if (!S.c || !el.dataset.bind) return;
  if (!handleBind(el)) return;
  if (el.dataset.caseno) { // พิมพ์ "อ.123/2569" ในช่องเลข → แยกปีไปช่องปีของเลขนั้น (ถ้าช่องปียังว่าง)
    const k = el.dataset.caseno, [n, y] = splitCaseNo(S.c['caseNo' + k]);
    if (y && !String(S.c['caseYear' + k] || '').trim()) {
      S.c['caseNo' + k] = n; S.c['caseYear' + k] = y; el.value = n;
      const ye = document.querySelector('[data-bind="caseYear' + k + '"]'); if (ye) ye.value = y;
    }
  }
  if (el.dataset.age && el.value) {
    const agePath = el.dataset.bind.replace(/birth$/, 'age').replace(/Birth$/, 'Age'); // …birth → …age · …filerBirth → …filerAge
    const age = ageFromBirth(el.value);
    setPath(S.c, agePath, age);
    const ageEl = document.querySelector(`[data-bind="${agePath}"]`); if (ageEl) ageEl.value = age;
  }
  if (el.dataset.geo) geoChanged(el);
  if (el.dataset.wwho !== undefined && actions.witAutofill) { actions.witAutofill(el); } // ชื่อผู้รับหมายซ้ำรายการอื่น → เติมที่อยู่
  hooks.changed();
  if (el.dataset.rerender) hooks.rerender();
  if (view === 'case' && el.dataset.bind.startsWith('counsel.')) syncCounsel(el.dataset.bind); // กรอกทนายในคดี → เก็บลงสมุดรายชื่อให้เอง
});

function geoChanged(el) {
  const scope = el.dataset.scope, kind = el.dataset.geo;
  const a = scope.split('.').reduce((o, k) => o[k], S.c);
  const prov = S.geo.provinces.find((p) => p.name === a.province);
  if (kind === 'province') {
    if (prov && a.district && !prov.districts.some((d) => d.name === a.district)) { a.district = ''; a.sub = ''; a.zip = ''; }
    hooks.rerender();
  } else if (kind === 'district') {
    const d = prov?.districts.find((x) => x.name === a.district);
    if (d && a.sub && !d.subs.some((s) => s.name === a.sub)) { a.sub = ''; a.zip = ''; }
    refreshGeo(scope);
    hooks.rerender();
  } else if (kind === 'sub') {
    const sub = prov?.districts.find((x) => x.name === a.district)?.subs.find((s) => s.name === a.sub);
    if (sub) { a.zip = sub.zip; const z = document.querySelector(`[data-bind="${scope}.zip"]`); if (z) z.value = sub.zip; }
  }
}

const NAV_ACTS = new Set(['goHome', 'openBook', 'openLetters', 'openJustice', 'openPoa', 'letterNew', 'letterOpen', 'letterList', 'openSite', 'openContent', 'openInbox', 'openLawyers', 'newCase', 'openCase', 'goTab', 'goTabClose', 'wizGo', 'wizNext']);
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  if (el.tagName === 'A' && (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button)) return; // Ctrl/⌘-คลิก = เปิดลิงก์ในแท็บใหม่ตามปกติ
  const fn = actions[el.dataset.act];
  if (fn) {
    e.preventDefault();
    // ปุ่มนำทางไม่ครอบด้วย View Transition: router วาดหน้าแบบ async เอง (ครอบหน้าโหลดไว้แล้ว) และการสลับ tab มี smoothSwap ของตัวเอง
    if (!NAV_ACTS.has(el.dataset.act) && document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      quietVT(document.startViewTransition(() => Promise.resolve(fn(el, e))));
    } else {
      fn(el, e);
    }
  }
});

// ---------------- การนำทาง (router) ----------------
/** ก่อนออกจากหน้าปัจจุบัน: บันทึกงานที่ค้างอยู่ (debounce) ให้เสร็จ แล้วปิดโหมดของหน้านั้น */
async function leaveCurrent() {
  const was = view;
  view = 'none';
  if (was === 'case') await flushCase();
  else if (was === 'book') await leaveBook();
  else if (was === 'letter') await leaveLetter();
  else if (was === 'site') await leaveSiteAdmin();
  else if (was === 'content') await leaveContentAdmin();
}

const adminOnlyRoute = new Set(['inbox', 'site', 'content']);
const stale = (seq) => seq !== navSeq;

/** ทุกการเปลี่ยน URL (กดลิงก์ · ปุ่มย้อนกลับ · รีโหลด · ลิงก์ตรง) มาจบที่นี่ : ครอบหน้าโหลด “กำลังโหลด…ชื่อหน้า” แล้ววาดหน้า */
async function dispatch(r, source = 'nav') {
  if (!ready) { if (source !== 'init') startApp(); return; } // ยังไม่ได้เข้าสู่ระบบ: ให้ startApp ตัดสิน (แสดงหน้าล็อกอินซ้ำได้)
  const seq = ++navSeq;
  showLoading(routeLabel(r), source === 'init' ? 0 : 150);
  try { await runRoute(r, seq); }
  catch (e) {
    console.error(e);
    if (e?.status === 401) await showLogin();
    else if (!stale(seq)) { hooks.toast('เปิดหน้านี้ไม่สำเร็จ ลองใหม่อีกครั้ง', { type: 'error' }); if (view === 'none') { replaceUrl(urls.home()); await showHome(); } }
  } finally { if (!stale(seq)) hideLoading(); }
}

/**
 * เปิดลิงก์คดีไม่ได้ (ไม่พบ/ไม่มีสิทธิ์): สาเหตุที่พบบ่อยคือล็อกอินด้วยบัญชี Google คนละอีเมลกับที่เจ้าของคดีเชิญไว้
 * → บอกอีเมลที่ล็อกอินอยู่ + ปุ่ม “สลับบัญชี” (ออกจากระบบ แล้วกลับมาเปิดคดีนี้หลังเข้าด้วยอีเมลที่ได้รับเชิญ)
 */
async function caseNotAccessible(returnUrl) {
  const who = S.email ? `<p>บัญชีที่เข้าสู่ระบบอยู่: <b>${esc(S.email)}</b></p>` : '';
  const r = await modal({
    title: 'เปิดคดีนี้ไม่ได้', tone: 'warn',
    message: `${who}<p>ไม่พบคดีนี้ในบัญชีนี้ — คดีอาจถูกลบแล้ว หรือเจ้าของคดียังไม่ได้เชิญอีเมลนี้ให้ร่วมแก้ไข</p>
      <p>ถ้าคุณได้รับอีเมลเชิญ ให้ <b>สลับไปเข้าสู่ระบบด้วยอีเมลที่ได้รับเชิญ</b> (อาจเป็นคนละบัญชี Google กับที่ล็อกอินอยู่) ระบบจะพากลับมาเปิดคดีนี้ให้</p>`,
    buttons: [{ label: 'ปิด', value: null }, { label: 'สลับบัญชี Google', value: 'switch', primary: true }],
  });
  if (r === 'switch') { await leaveCurrent(); await authUi.switchAccount(returnUrl); }
}

function normalizeUrl(r) {
  const [p, q] = r.canonical.split('?');
  if (location.pathname !== p) replaceUrl(p + (q ? '?' + q : location.search) + location.hash);
}

async function runRoute(r, seq) {
  normalizeUrl(r);
  setTitle(routeLabel(r));
  if (adminOnlyRoute.has(r.name) && !authUi.isAdmin()) {
    hooks.toast(ADMIN_ONLY_MSG, { type: 'warn' });
    replaceUrl(urls.home());
    return runRoute(parseRoute(), seq);
  }
  switch (r.name) {
    case 'case': {
      if (view === 'case' && S.c?.id === r.id) { switchTab(r.tab); return; }
      await leaveCurrent(); if (stale(seq)) return;
      let c;
      try { c = await backend.getCase(r.id); } catch (e) {
        if (e.status === 401) throw e;
        if (stale(seq)) return;
        const gone = e.status === 404 || e.status === 403;
        if (!gone) hooks.toast('เปิดคดีไม่สำเร็จ — ตรวจการเชื่อมต่อแล้วลองอีกครั้ง', { type: 'error' });
        replaceUrl(urls.home()); await runRoute(parseRoute(), seq);
        if (gone && !stale(seq)) caseNotAccessible(r.canonical); // หน้าแรกขึ้นก่อน แล้วกล่องอธิบายเด้งทับ
        return;
      }
      if (stale(seq)) return;
      openCase(c, r.tab); syncCounsel(); return; // คดีเดิมที่กรอกทนายไว้แล้ว → มีในสมุดด้วย
    }
    case 'new':
      await leaveCurrent(); if (stale(seq)) return;
      createCase(r.type, r.charge, r.side); return;
    case 'pickSide':
      await leaveCurrent(); if (stale(seq)) return;
      showPickSide(r.type); return;
    case 'contacts':
      await leaveCurrent(); if (stale(seq)) return;
      await counselSettled(); if (stale(seq)) return;
      view = 'book'; showBook(app); return;
    case 'letterNew':
      await leaveCurrent(); if (stale(seq)) return;
      view = 'letters'; await showLetterNew(app, backend, r.tpl, r.group); return;
    case 'letter':
      if (view === 'letter' && S.c?.id === r.id) return;
      await leaveCurrent(); if (stale(seq)) return;
      view = 'letter';
      try { await showLetter(app, backend, r.id); } catch (e) {
        if (e.status === 401) throw e;
        hooks.toast('เปิดหนังสือไม่สำเร็จ', { type: 'error' }); replaceUrl(urls.letters()); view = 'none'; return runRoute(parseRoute(), seq);
      }
      return;
    case 'lawyers':
      await leaveCurrent(); if (stale(seq)) return;
      view = 'lawyers'; await showLawyers(app); return;
    case 'inbox':
      await leaveCurrent(); if (stale(seq)) return;
      view = 'inbox'; await showInbox(app); return;
    case 'site':
      await leaveCurrent(); if (stale(seq)) return;
      view = 'site'; await showSiteAdmin(app); return;
    case 'content':
      if (view === 'content' && contentOpen()) { await contentGoto(r.tab, r.slug); return; }
      await leaveCurrent(); if (stale(seq)) return;
      view = 'content'; await showContentAdmin(app, { tab: r.tab, slug: r.slug }); return;
    case 'login': case 'setup': {
      // ผ่านเข้าสู่ระบบแล้ว: กลับไปหน้าที่ขอไว้ก่อนถูกพามาล็อกอิน (หรือหน้าแรก)
      const back = authUi.takeReturn();
      replaceUrl(back || urls.home()); return runRoute(parseRoute(), seq);
    }
    default:
      await leaveCurrent(); if (stale(seq)) return;
      await showHome();
  }
}

// ---------------- เริ่มต้น ----------------
async function startApp() {
  ready = false;
  const want = parseRoute();
  const [rp, rq] = (authUi.peekReturn() || urls.home()).split('?');
  const pending = want.name === 'login' || want.name === 'setup' ? parseRoute(rp, rq ? '?' + rq : '') : want;
  showLoading(routeLabel(pending), 0);
  try {
    if (!(await authUi.gate())) return; // ตั้ง S.role (admin | user) หรือแสดงหน้าเข้าสู่ระบบ/ตั้งแอดมินคนแรก
    try {
      const { data, geo, people } = await backend.loadAll();
      S.data = await mergeProcedureEdits(await mergeLawEdits(data, backend.loadContent), backend.loadContent); S.idx = indexLaw(S.data); S.geo = geo; S.people = people; // รวมข้อกฎหมายที่แอดมินแก้ (content-laws)
      applyBrand();
      hooks.api = backend;
    } catch (e) {
      if (e.status === 401) return showLogin();
      view = 'auth';
      app.innerHTML = '<div class="conn-fail"><p>เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ — รัน <code>npm start</code> ก่อน หรือตรวจการตั้งค่าใน <code>js/config.js</code></p></div>';
      console.error(e);
      return;
    }
    ready = true;
    // OAuth/ตั้งแอดมินส่งกลับมาที่หน้าแรก: ไปต่อที่หน้าที่ขอไว้ก่อนถูกพามาล็อกอิน
    if (parseRoute().name === 'home') { const back = authUi.takeReturn(); if (back) replaceUrl(back); }
    await dispatch(parseRoute(), 'init');
  } finally { hideLoading(); }
}

(async function boot() {
  const legacy = legacyHashTarget(); // #setup · #newcase=… · #case=… (ลิงก์รุ่นเก่าที่พิมพ์ตรงที่ /workspace/) — ไม่แตะ #access_token ของ OAuth
  if (legacy) replaceUrl(legacy);
  initRouter(dispatch);
  backend = await selectBackend();
  startConn(() => backend);
  authUi.bind({ app, getBackend: () => backend, setBackend: (b) => { backend = b; }, startApp, showHome: reloadHome, showClaim });
  startApp(); // authUi.gate() ใน startApp ตัดสินบทบาท: แอดมิน | ผู้ใช้ทั่วไป | ต้องเข้าสู่ระบบ
})();
