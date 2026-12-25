// หนังสือบอกกล่าว (โนติส) และเอกสารกฎหมายทั่วไป: เลือกแบบ → กรอก → ดูตัวอย่าง → พิมพ์/PDF/Word
// เก็บที่เดียวกับคดี (type: 'letter') และใช้กลไกฟอร์มเดิม (S.c + S.bookMode เหมือนสมุดรายชื่อ)
import { S, esc, actions, hooks } from './store.js';
import { field, select, addressFields, group, provinceList, idField, dateFields } from './ui.js';
import { LETTERS, LETTER_GROUPS, letterById } from '/shared/letters.js';
import { newLetter, normLetter, letterLabel, letterRoles, letterWarnings, LETTER_DELIVERY } from '/shared/letter-docs.js';
import { buildDocuments } from '/shared/docs.js';
import { docHtml } from './render-html.js';
import { paginateHtml, joinSheets, documentFontsReady, guardSheets } from './paginate.js';
import { newParty } from '/shared/model.js';
import { brandHtml, tbBtn } from './chrome.js';
import { icon } from './icons.js';
import { wordFile } from './word-export.js';
import { confirmBox, alertBox } from './modal.js';
import { go, urls } from './router.js';

const $ = (s, r = document) => r.querySelector(s);
/** หมวดที่มีหน้าของตัวเอง (การ์ดแยกในหน้าหลัก) */
const GROUP_PAGE = {
  justice: { brand: 'เอกสารชั้นตำรวจ / อัยการ', h1: 'เอกสารคดีอาญา ชั้นพนักงานสอบสวน / พนักงานอัยการ', lead: 'หนังสือขอความเป็นธรรม ร้องทุกข์ ส่งพยานหลักฐานเพิ่ม ขอคัดสำเนา ขอเลื่อนนัด ถอนคำร้องทุกข์ และร้องเรียน — กรอกข้อมูลคดี ระบบร่างพร้อมข้อกฎหมาย แล้วพิมพ์หรือดาวน์โหลด Word ได้ทันที' },
  poa: { brand: 'หนังสือมอบอำนาจ', h1: 'หนังสือมอบอำนาจ', lead: 'ทำได้ทันทีโดยไม่ต้องสร้างคดี — กรอกผู้มอบ ผู้รับมอบ และเลือกอำนาจที่มอบ ช่องที่เว้นว่างจะพิมพ์เป็นเส้นจุดให้เขียนเอง แล้วพิมพ์หรือดาวน์โหลด Word' },
};
const listUrl = () => { const g = letterById(S.c?.tpl)?.group; return GROUP_PAGE[g] ? urls.letterGroup(g) : urls.letters(); };
let listGroup = '';
let app, backend, timer = 0, pvTimer = 0, stateTxt = '', stateTone = '';

// ---------- หน้าเลือกแบบ ----------
export async function showLetterNew(root, be, presetTpl, onlyGroup = '') {
  app = root; backend = be;
  S.bookMode = false; S.c = null;
  if (presetTpl && letterById(presetTpl)) return createLetter(presetTpl);
  const grp = LETTER_GROUPS.find(([g]) => g === onlyGroup && GROUP_PAGE[g]), page = grp && GROUP_PAGE[grp[0]];
  listGroup = grp ? grp[0] : '';
  let mine = [];
  try { mine = (await backend.listCases()).filter((x) => x.type === 'letter' && (!grp || !x.tpl || letterById(x.tpl)?.group === grp[0])); } catch { /* ไม่มีรายการก็ได้ */ }
  app.innerHTML = `
  <header class="topbar">${brandHtml(page ? page.brand : 'หนังสือบอกกล่าว')}<span class="grow"></span>
    ${tbBtn({ ico: 'folder', text: 'หน้าหลัก', act: 'goHome', href: '/workspace/' })}</header>
  <main class="home letters">
    ${grp ? `<section class="home-hero"><h1>${esc(page.h1)}</h1>
    <p class="lead">${esc(page.lead)}</p>
    <p class="hint"><a href="${urls.letters()}" data-act="letterList">ดูหนังสือบอกกล่าวและเอกสารกฎหมายทุกแบบ</a></p></section>` : `<section class="home-hero"><h1>หนังสือบอกกล่าว (โนติส) และเอกสารกฎหมาย</h1>
    <p class="lead">เลือกแบบหนังสือ กรอกข้อมูล ระบบร่างตามข้อกฎหมายที่เกี่ยวข้อง เตือนกำหนดเวลาที่กฎหมายบังคับ (เช่น ค้ำประกัน 60 วัน · บังคับจำนองไม่น้อยกว่า 60 วัน · ค่าเช่าไม่น้อยกว่า 15 วัน) แล้วพิมพ์หรือดาวน์โหลด Word ได้ทันที</p>
    <p class="hint">ทนายความออกหนังสือในนามลูกความได้ — เปิดสวิตช์ “ออกในนามทนายความ” ในหน้ากรอก</p></section>`}
    ${mine.length ? `<section class="home-sec" aria-labelledby="lt-mine"><h2 class="section-title" id="lt-mine">หนังสือที่บันทึกไว้ <span class="sec-count">${mine.length}</span></h2>
      <div class="cards">${mine.map((x) => `<div class="card case-item"><h3>${esc(x.title || 'หนังสือ')}</h3>
        <div class="meta"><span class="m-time">${icon('clock')}<span>แก้ไขล่าสุด ${x.updatedAt ? new Date(x.updatedAt).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' }) : '—'}</span></span></div>
        <div class="row"><a class="btn primary sm" href="${urls.letter(x.id)}" data-act="letterOpen" data-id="${esc(x.id)}">เปิด</a>
        <button class="btn sm danger" data-act="letterDel" data-id="${esc(x.id)}">ลบ</button></div></div>`).join('')}</div></section>` : ''}
    ${(grp ? [grp] : LETTER_GROUPS).map(([g, name]) => `<section class="home-sec" aria-labelledby="lg-${g}"><h2 class="section-title" id="lg-${g}">${esc(name)}</h2>
      <div class="cards">${LETTERS.filter((t) => t.group === g).map((t) => `<a href="${urls.letters(t.id)}" class="card newcase act-card" data-act="letterNew" data-tpl="${esc(t.id)}"><span class="ac-ico">${icon(t.kind === 'deed' ? 'fileText' : 'mail')}</span><span class="ac-body"><span class="ac-t">${esc(t.title)}</span><span class="hint">${esc(t.basis[0])}</span></span><span class="ac-go" aria-hidden="true">${icon('arrowRight')}</span></a>`).join('')}</div></section>`).join('')}
  </main>`;
}

async function createLetter(tplId) {
  const L = newLetter(tplId);
  L.title = letterLabel(L);
  try { await backend.saveCase(L); } catch (e) { hooks.toast('สร้างหนังสือไม่สำเร็จ: ' + e.message, { type: 'error' }); return; }
  go(urls.letter(L.id), { replace: true });
}

// ---------- หน้ากรอก ----------
export async function showLetter(root, be, id) {
  app = root; backend = be;
  const L = normLetter(await backend.getCase(id));
  hooks.bookChanged = changed; hooks.bookRender = render;
  S.bookMode = true; S.c = L;
  stateTxt = ''; stateTone = '';
  app.innerHTML = `${provinceList()}
  <header class="topbar">${brandHtml(GROUP_PAGE[letterById(L.tpl)?.group]?.brand || 'หนังสือบอกกล่าว')}<span class="grow"></span>
    <span class="save-state" id="lt-state"></span>
    ${tbBtn({ ico: 'file', text: 'แบบอื่น', act: 'letterList', href: listUrl() })}
    ${tbBtn({ ico: 'folder', text: 'หน้าหลัก', act: 'goHome', href: '/workspace/' })}</header>
  <main class="letterpage">
    <section class="lt-form" id="lt-form"></section>
    <aside class="lt-pv" aria-label="ตัวอย่างหนังสือ"><div class="lt-pv-bar">
      <button class="btn primary sm" data-act="letterPrint">${icon('fileText')}พิมพ์ / บันทึก PDF</button>
      <button class="btn sm" data-act="letterWord">${icon('download')}Word</button></div>
      <div class="lt-pv-scroll" id="lt-pv"></div></aside>
  </main>`;
  render();
}

const tplOf = () => letterById(S.c?.tpl);
const bookOpts = () => [['', '— เลือกจากสมุดรายชื่อ —'], ...S.people.filter((x) => x.kind === 'party').sort((a, b) => a.label.localeCompare(b.label, 'th')).map((x) => [x.id, x.label])];

function personBlock(listKey, i, roleName) {
  const p = S.c[listKey][i];
  const b = `${listKey}.${i}`;
  const many = S.c[listKey].length > 1, poa = !!tplOf()?.poa;
  return `<div class="lt-person"><div class="item-toolbar">${many ? `<b>${esc(roleName)} คนที่ ${i + 1}</b>` : ''}<span class="grow"></span>
      ${S.people.some((x) => x.kind === 'party') ? select('', '', bookOpts(), { value: '', onchange: 'letterPickBook', aria: 'เลือกจากสมุดรายชื่อ', attrs: `data-list="${listKey}" data-i="${i}"` }) : ''}
      ${select('', b + '.kind', [['person', 'บุคคลธรรมดา'], ['juristic', 'นิติบุคคล']], { rerender: true, aria: 'ประเภท' })}
      ${many ? `<button class="btn sm danger" data-act="letterDelPerson" data-list="${listKey}" data-i="${i}">ลบ</button>` : ''}</div>
    ${p.kind === 'juristic'
      ? group('', `${field('ชื่อนิติบุคคล', b + '.name', { cls: 's8', ph: 'บริษัท ... จำกัด' })}${field('ผู้มีอำนาจลงนาม', b + '.repName', { cls: 's4' })}${poa ? field('ทะเบียนนิติบุคคลเลขที่', b + '.regNo', { cls: 's6', max: 17, inputmode: 'numeric' }) : ''}`)
      : group('', `${field('คำนำหน้า', b + '.prefix', { cls: 's3', list: 'dl-prefix' })}${field('ชื่อ', b + '.first', { cls: 's4' })}${field('นามสกุล', b + '.last', { cls: 's5' })}
        ${poa ? `${idField('เลขประจำตัวประชาชน', b + '.idCard', { cls: 's6' })}${field('อายุ (ปี)', b + '.age', { cls: 's3', type: 'number' })}${field('สัญชาติ', b + '.nationality', { cls: 's3' })}` : ''}${listKey === 'senders' && !poa ? field('โทรศัพท์', b + '.phone', { cls: 's6' }) : ''}`)}
    <section class="grp">${addressFields(b + '.address', { title: '', building: false })}</section></div>`;
}

function tplField(f) {
  const path = 'f.' + f.k;
  const hint = f.hint ? esc(f.hint) : '';
  switch (f.type) {
    case 'clause': return `<div class="s12 lt-clause">${checkSw(f.label, path + 'On')}${f.hint ? `<p class="hint">${hint}</p>` : ''}${S.c.f[f.k + 'On'] ? field('', path, { type: 'textarea', rows: 3, attrs: `aria-label="${esc(f.label)}"` }) : ''}</div>`;
    case 'textarea': return field(f.label, path, { cls: 's12', type: 'textarea', rows: 3, ph: f.ph, hint });
    case 'date': return `<div class="s6">${dateFields(path, f.label, { hint: f.hint })}</div>`;
    case 'money': return field(f.label, path, { cls: 's6', inputmode: 'decimal', ph: 'เช่น 150000', hint: hint || 'ระบบเขียนจำนวนเงินเป็นตัวอักษรให้' });
    case 'days': return field(f.label, path, { cls: 's6', type: 'number', hint });
    case 'select': return select(f.label, path, f.opts, { cls: 's6' });
    default: return field(f.label, path, { cls: f.wide === false ? 's6' : 's12', ph: f.ph, hint });
  }
}

function render() {
  const box = $('#lt-form');
  if (!box || !S.c) return;
  const y = window.scrollY;
  const L = S.c, tpl = tplOf();
  if (!tpl) { box.innerHTML = '<p>ไม่พบแบบหนังสือนี้</p>'; return; }
  const deed = tpl.kind === 'deed';
  const roles = letterRoles(tpl);
  const warns = letterWarnings(L);
  box.innerHTML = `
    <div class="lt-head"><h1>${esc(tpl.title)}</h1>
      <div class="lt-basis"><b>ข้อกฎหมาย</b><ul>${tpl.basis.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>
      ${tpl.minDays ? `<p class="lt-min">${icon('alert', { size: 15 })}กฎหมายกำหนดเวลาให้ไม่น้อยกว่า ${tpl.minDays} วัน</p>` : ''}
      <div id="lt-warn">${warnHtml(warns)}</div></div>
    ${group('ชื่อเรื่อง (สำหรับรายการ)', field('', 'customTitle', { cls: 's12', ph: letterLabel({ ...L, customTitle: '' }), hint: 'ว่างไว้ = ตั้งชื่อให้อัตโนมัติจากแบบและชื่อผู้รับ' }))}
    <h2 class="lt-h">${esc(roles[0])}</h2>
    ${L.senders.map((_, i) => personBlock('senders', i, roles[0])).join('')}
    ${deed ? '' : `<button class="btn sm" data-act="letterAddPerson" data-list="senders">${icon('plus')}เพิ่ม${esc(roles[0])}</button>`}
    <h2 class="lt-h">${esc(roles[1])}</h2>
    ${L.recipients.map((_, i) => personBlock('recipients', i, roles[1])).join('')}
    ${deed ? '' : `<button class="btn sm" data-act="letterAddPerson" data-list="recipients">${icon('plus')}เพิ่ม${esc(roles[1])}</button><p class="hint">ผู้รับหลายคน = ออกหนังสือแยกฉบับละคน (เช่น ลูกหนี้และผู้ค้ำประกันแต่ละคน)</p>`}
    <h2 class="lt-h">รายละเอียด</h2>
    ${group('', tpl.fields.map(tplField).join(''))}
    ${tpl.noLawyer || deed ? '' : `<h2 class="lt-h">ทนายความ</h2>${group('', `<div class="f s12">${checkSw('ออกหนังสือในนามทนายความ (ทนายความผู้รับมอบอำนาจจากผู้ส่ง)', 'lawyer.enabled')}</div>
      ${L.lawyer.enabled ? `${field('คำนำหน้า', 'lawyer.prefix', { cls: 's3', list: 'dl-prefix' })}${field('ชื่อ', 'lawyer.first', { cls: 's4' })}${field('นามสกุล', 'lawyer.last', { cls: 's5' })}
        ${field('ใบอนุญาตเลขที่', 'lawyer.license', { cls: 's6' })}${field('ชื่อสำนักงาน', 'lawyer.office', { cls: 's6', ph: 'เช่น สำนักงานกฎหมาย…' })}
        ${field('ที่อยู่สำนักงาน', 'lawyer.address', { cls: 's12' })}${field('โทรศัพท์', 'lawyer.phone', { cls: 's6' })}${field('อีเมล', 'lawyer.email', { cls: 's6' })}
        ${S.people.some((x) => x.kind === 'counsel') ? select('เลือกทนายจากสมุดรายชื่อ', '', [['', '—'], ...S.people.filter((x) => x.kind === 'counsel').map((x) => [x.id, x.label])], { value: '', cls: 's12', onchange: 'letterPickCounsel' }) : ''}` : ''}`)}`}
    <h2 class="lt-h">หัวและท้ายหนังสือ</h2>
    ${group('', `<div class="s12">${dateFields('date', deed ? 'วันที่ทำ' : 'วันที่ของหนังสือ', { hint: 'ว่างไว้ = เว้นวันที่ให้เขียนเอง' })}</div>
      ${deed ? field(tpl.poa ? 'เขียนที่' : 'ทำที่', 'place', { cls: 's12', ph: 'เช่น บ้านเลขที่ 12 ตำบลกุดป่อง อำเภอเมืองเลย จังหวัดเลย' }) : `
      ${field('เลขที่หนังสือ (ถ้ามี)', 'refNo', { cls: 's6' })}${field('เรื่อง (ว่าง = ตามแบบ)', 'subject', { cls: 's6', ph: tpl.subject ? tpl.subject(L.f) : '' })}
      ${field('อ้างถึง', 'refTo', { cls: 's12' })}
      ${field('สิ่งที่ส่งมาด้วย (บรรทัดละรายการ)', 'attach', { cls: 's12', type: 'textarea', rows: 2, ph: 'สำเนาสัญญากู้ยืมเงิน\nสำเนาหนังสือมอบอำนาจ' })}
      ${tpl.demand || /payTo/.test(tpl.body.toString()) ? field('ช่องทางชำระเงิน (ต่อจาก “โดย…”)', 'payTo', { cls: 's12', ph: 'เช่น โอนเข้าบัญชีธนาคารกสิกรไทย เลขที่ xxx-x-xxxxx-x ชื่อบัญชี …' }) : ''}
      ${L.lawyer.enabled && !tpl.noLawyer ? '' : `${field('ผู้ลงนาม (ว่าง = ชื่อผู้ส่ง)', 'signer', { cls: 's6' })}${tpl.sign ? '' : field('ตำแหน่งใต้ลายมือชื่อ', 'signerTitle', { cls: 's6', ph: 'ผู้ส่ง' })}`}
      ${field('สำเนาเรียน', 'cc', { cls: 's12' })}`}
      ${field('ข้อความเพิ่มเติม (ต่อท้ายเนื้อหา บรรทัดละย่อหน้า)', 'extra', { cls: 's12', type: 'textarea', rows: 2 })}`)}
    ${deed ? '' : group('การส่ง', `${select('วิธีส่ง', 'delivery', LETTER_DELIVERY, { cls: 's12' })}
      <ul class="lt-tips s12"><li>ส่งแบบมีหลักฐานการรับ (ไปรษณีย์ลงทะเบียนตอบรับ / EMS ตอบรับ) ไปยังที่อยู่ตามทะเบียนบ้านและที่อยู่ที่ติดต่อได้ เก็บใบตอบรับและสำเนาหนังสือไว้เป็นพยาน</li>
      <li>หนังสือทวงหนี้: ห้ามเขียนข้อความที่แสดงว่าเป็นการทวงหนี้บนซองจดหมาย ห้ามข่มขู่ ดูหมิ่น หรือเปิดเผยหนี้แก่บุคคลอื่น (พ.ร.บ.การทวงถามหนี้ พ.ศ. 2558)</li></ul>`)}
    ${tpl.tips?.length ? group('ข้อควรรู้', `<ul class="lt-tips s12">${tpl.tips.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`) : ''}
    <div class="lt-foot"><button class="btn sm danger" data-act="letterDel" data-id="${esc(L.id)}">ลบหนังสือนี้</button></div>`;
  setState(stateTxt, stateTone);
  window.scrollTo(0, y);
  preview();
}
const checkSw = (label, path) => `<label class="chk sw"><input type="checkbox" role="switch" data-bind="${esc(path)}" data-type="bool" data-rerender="1" ${S.c && path.split('.').reduce((o, k) => o?.[k], S.c) ? 'checked' : ''}><span>${esc(label)}</span></label>`;
const warnHtml = (ws) => (ws.length ? `<div class="lt-warn" role="alert">${ws.map((w) => `<p>${icon('alert', { size: 15 })}${esc(w)}</p>`).join('')}</div>` : '');

function docs() { return S.c ? buildDocuments(S.c, S.data) : []; }
function preview() {
  const box = $('#lt-pv');
  if (!box) return;
  const src = docs().map((d) => docHtml(d, S.data.layout));
  box.innerHTML = src.map((h) => paginateHtml(h)).join('') || '<p class="hint">ยังไม่มีเนื้อหา</p>';
  if (src.length) guardSheets(box, src.join('')); // ตัดบรรทัดจริงไม่ตรงกับที่วัด → แบ่งหน้าใหม่ในหน้าที่แสดงจริง
}

function setState(t, tone = '') {
  stateTxt = t; stateTone = tone;
  const el = $('#lt-state'); if (el) { el.textContent = t; el.dataset.tone = tone; }
}
async function persist() {
  if (!S.c) return;
  S.c.title = letterLabel(S.c);
  setState('กำลังบันทึก…', 'busy');
  try { await backend.saveCase(S.c); setState('บันทึกแล้ว', 'ok'); } catch (e) { setState('บันทึกไม่สำเร็จ: ' + e.message, 'err'); }
}
function changed() {
  setState('กำลังบันทึก…', 'busy');
  clearTimeout(timer); timer = setTimeout(() => { timer = 0; persist(); }, 600);
  clearTimeout(pvTimer); pvTimer = setTimeout(() => { preview(); const w = $('#lt-warn'); if (w) w.innerHTML = warnHtml(letterWarnings(S.c)); }, 250);
}
async function flush() { if (timer) { clearTimeout(timer); timer = 0; await persist(); } }
export const leaveLetter = async () => { await flush(); S.bookMode = false; S.c = null; };

// ---------- ปุ่ม ----------
actions.letterNew = (el) => go(urls.letters(el.dataset.tpl));
actions.letterOpen = (el) => go(urls.letter(el.dataset.id));
actions.letterList = () => go(listUrl());
actions.letterDel = async (el) => {
  const id = el.dataset.id;
  if (!(await confirmBox('ลบหนังสือนี้? ลบแล้วกู้คืนไม่ได้', { title: 'ลบหนังสือ', okText: 'ลบ', danger: true }))) return;
  if (S.c?.id === id) { clearTimeout(timer); timer = 0; }
  try { await backend.deleteCase(id); } catch (e) { return hooks.toast('ลบไม่สำเร็จ: ' + e.message, { type: 'error' }); }
  if (S.c?.id === id) { const back = listUrl(); S.c = null; S.bookMode = false; go(back); } else showLetterNew(app, backend, '', listGroup);
};
actions.letterAddPerson = (el) => {
  const k = el.dataset.list;
  S.c[k].push(newParty(k === 'senders' ? 'plaintiff' : 'defendant'));
  changed(); render();
};
actions.letterDelPerson = (el) => {
  const k = el.dataset.list, i = +el.dataset.i;
  if (S.c[k].length < 2) return;
  S.c[k].splice(i, 1);
  changed(); render();
};
actions.letterPickBook = (el) => {
  const rec = S.people.find((x) => x.id === el.value);
  if (!rec) return;
  const k = el.dataset.list, i = +el.dataset.i;
  const base = newParty(k === 'senders' ? 'plaintiff' : 'defendant');
  const d = structuredClone(rec.data || {});
  S.c[k][i] = { ...base, ...d, id: base.id, role: base.role, address: { ...base.address, ...(d.address || {}) } };
  changed(); render();
};
actions.letterPickCounsel = (el) => {
  const rec = S.people.find((x) => x.id === el.value);
  if (!rec) return;
  const d = rec.data || {};
  const a = d.officeSame ? d.home : d.address;
  const addr = a ? Object.entries({ no: 'เลขที่ ', moo: 'หมู่ที่ ', soi: 'ซอย ', road: 'ถนน ', sub: 'ตำบล', district: 'อำเภอ', province: 'จังหวัด', zip: '' }).map(([k, p]) => (a[k] ? p + a[k] : '')).filter(Boolean).join(' ') : '';
  Object.assign(S.c.lawyer, { prefix: d.prefix || '', first: d.first || '', last: d.last || '', license: d.license || '', address: addr, phone: (d.officeSame ? d.homePhone || d.phone : d.phone || d.homePhone) || '', email: (d.officeSame ? d.homeEmail || d.email : d.email || d.homeEmail) || '' });
  changed(); render();
};
actions.letterPrint = async () => {
  const list = docs();
  if (!list.length) return;
  await documentFontsReady();
  const html = joinSheets(list.map((d) => paginateHtml(docHtml(d, S.data.layout))), false);
  const win = window.open('', '_blank');
  if (!win) return alertBox('โปรดอนุญาต Pop-up ของเบราว์เซอร์ แล้วกดอีกครั้ง', { title: 'เปิดเอกสารไม่ได้', tone: 'warn' });
  win.document.write(`<!doctype html><html lang="th"><head><meta charset="utf-8"><title>${esc(S.c.title || 'หนังสือ')}</title><base href="${location.origin}/"><link rel="stylesheet" href="css/doc.css">
    <style>html{background:#d9d9de}body{margin:0;padding:14px 0 28px}@media print{html{background:#fff}body{padding:0}}</style></head><body>${html}</body></html>`);
  win.document.close();
  setTimeout(() => { win.focus(); win.print(); }, 500);
};
actions.letterWord = async (el) => {
  await flush();
  el.disabled = true;
  try {
    const { blob, filename } = await wordFile(S.c);
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename || 'หนังสือ.docx';
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  } catch (e) { hooks.toast(`สร้าง Word ไม่สำเร็จ — ${e?.message || 'ลองใหม่อีกครั้ง'}`, { type: 'error' }); }
  finally { el.disabled = false; }
};
