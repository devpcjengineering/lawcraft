// หน้า “บุคคลในคดี”: เพิ่มชื่อแล้วเลือกตำแหน่งครั้งเดียว — เวลาเลือกหรือพิมพ์ชื่อคนนั้นในเอกสาร ตำแหน่งตามไปด้วย
import { S, esc, actions, hooks } from './store.js';
import { field, idField, addressFields, group, pageHead, disclose } from './ui.js';
import { personFields, counselBioFields, counselContactFields } from './tabs.js';
import { caseRoster, rosterRoles, rosterPerson, placePerson, removePerson, moveRole, grantorKey, canGrant, setGrantor } from '/shared/roster.js';
import { sideOf, partyName } from '/shared/model.js';
import { confirmBox } from './modal.js';
import { icon } from './icons.js';

const blank = () => ({ caseId: S.c?.id, kind: 'person', prefix: 'นาย', first: '', last: '', name: '', role: sideOf(S.c), book: '' });
const draft = () => (S.ui.newPerson?.caseId === S.c.id ? S.ui.newPerson : (S.ui.newPerson = blank()));
const done = () => { hooks.rerender(); hooks.changed(); };
const options = (role) => rosterRoles(S.c).map(([k, t]) => `<option value="${esc(k)}" ${k === role ? 'selected' : ''}>${esc(t)}</option>`).join('');

function detailFields(e) {
  const b = e.base;
  if (e.key === 'counsel') {
    return `${group('ข้อมูลส่วนตัว', `${field('คำนำหน้า', 'counsel.prefix', { cls: 's3', list: 'dl-prefix' })}${field('ชื่อ', 'counsel.first', { cls: 's4' })}${field('นามสกุล', 'counsel.last', { cls: 's5' })}
      ${field('ใบอนุญาตทนายความเลขที่', 'counsel.license', { cls: 's6' })}${idField('เลขประจำตัวประชาชน', 'counsel.idCard', { cls: 's6' })}`)}${counselBioFields()}${counselContactFields(S.c.counsel)}`;
  }
  return `${personFields(b, e.p)}
    <section class="grp">${addressFields(b + '.address', { title: 'ที่อยู่', building: false })}</section>
    ${group('ติดต่อ', `${field('โทรศัพท์', b + '.phone', { cls: 's4' })}${field('โทรสาร', b + '.fax', { cls: 's4' })}${field('อีเมล', b + '.email', { cls: 's4' })}`)}
    ${e.p.kind === 'juristic' ? '' : group('ข้อมูลเพิ่มเติม', `${e.kind === 'counsel' ? field('ใบอนุญาตทนายความเลขที่', b + '.license', { cls: 's12' }) : ''}${field('วันเกิด', b + '.birth', { cls: 's6', type: 'date', attrs: 'data-age="1"' })}${field('อายุ (ปี)', b + '.age', { cls: 's6', type: 'number' })}${field('เชื้อชาติ', b + '.ethnicity', { cls: 's6' })}${field('สัญชาติ', b + '.nationality', { cls: 's6' })}`)}`;
}

function personRow(e) {
  const grant = canGrant(S.c, e.key) && caseRoster(S.c).some((x) => x.kind === 'proxy');
  const isGrantor = grant && grantorKey(S.c) === e.key;
  return `<div class="item cp-row">
    <div class="cp-top"><div class="cp-name"><b>${esc(e.name)}</b><small>ในเอกสาร: ${esc(e.label)}${isGrantor ? ' · ผู้มอบอำนาจ' : ''}</small></div>
      <label class="f cp-role"><span>ตำแหน่งในคดี</span><select data-onchange="casePersonRole" data-key="${esc(e.key)}" aria-label="ตำแหน่งในคดีของ ${esc(e.name)}">${options(e.role)}</select></label>
      <div class="cp-act">${grant && !isGrantor ? `<button type="button" class="btn sm outline" data-act="casePersonGrantor" data-key="${esc(e.key)}">ตั้งเป็นผู้มอบอำนาจ</button>` : ''}
        <button type="button" class="btn sm danger" data-act="casePersonDel" data-key="${esc(e.key)}" aria-label="เอา ${esc(e.name)} ออกจากคดี">${icon('trash', { size: 15 })}ลบ</button></div></div>
    ${disclose('cp:' + e.key, '<span class="more-t">รายละเอียด</span><span class="hint">เลขบัตร ที่อยู่ โทรศัพท์</span>', detailFields(e), { cls: 'more', open: false })}</div>`;
}

export function tabPeople() {
  const d = draft(), list = caseRoster(S.c), jur = d.kind === 'juristic';
  const book = (S.people || []).filter((x) => x.kind === 'party' || x.kind === 'counsel').sort((a, b) => String(a.label).localeCompare(String(b.label), 'th'));
  const inp = (k, label, cls, more = '') => `<label class="f ${cls}"><span>${label}</span><input data-oninput="casePersonDraft" data-k="${k}" value="${esc(d[k])}" autocomplete="off" ${more}></label>`;
  const sideName = rosterRoles(S.c).find(([k]) => k === sideOf(S.c))?.[1] || 'คู่ความ';
  return `${pageHead('บุคคลในคดี', 'เพิ่มชื่อและเลือกตำแหน่งครั้งเดียว — เวลาเลือกหรือพิมพ์ชื่อคนนั้นในเอกสาร ตำแหน่งจะตามไปด้วย')}
  <div class="panel"><h3>เพิ่มบุคคล</h3><div class="grid">
    ${book.length ? `<label class="f s12"><span>เลือกจากสมุดรายชื่อ (ไม่บังคับ)</span><select data-onchange="casePersonBook"><option value="">พิมพ์ชื่อใหม่</option>${book.map((x) => `<option value="${esc(x.id)}" ${x.id === d.book ? 'selected' : ''}>${esc(x.label)}</option>`).join('')}</select></label>` : ''}
    <label class="f s6"><span>ประเภท</span><select data-onchange="casePersonKind"><option value="person">บุคคลธรรมดา</option><option value="juristic" ${jur ? 'selected' : ''}>นิติบุคคล</option></select></label>
    <label class="f s6"><span>ตำแหน่งในคดี</span><select data-onchange="casePersonDraftRole">${options(d.role)}</select></label>
    ${jur ? inp('name', 'ชื่อนิติบุคคล', 's12', 'placeholder="บริษัท ... จำกัด"') : inp('prefix', 'คำนำหน้า', 's3', 'list="dl-prefix"') + inp('first', 'ชื่อ', 's4') + inp('last', 'นามสกุล', 's5')}
    </div><div class="toolbar foot"><button type="button" class="btn primary cp-add" data-act="casePersonAdd">${icon('plus', { size: 16 })}<span>เพิ่มในคดี</span></button></div></div>
  <div class="panel"><h3>รายชื่อในคดี (${list.length})</h3>
    ${list.length ? list.map(personRow).join('') : '<p class="hint">ยังไม่มีชื่อ เพิ่มคนแรกจากช่องด้านบน</p>'}
    <p class="hint">รายชื่อนี้เป็นข้อมูลเดียวกับหน้า “คู่ความ” และ “ทนายความ” · เมื่อเพิ่มผู้รับมอบอำนาจแล้ว เลือกได้ว่า${esc(sideName)}คนไหนเป็นผู้มอบอำนาจ</p></div>`;
}

actions.casePersonDraft = (el) => { draft()[el.dataset.k] = el.value; };
actions.casePersonDraftRole = (el) => { draft().role = el.value; };
actions.casePersonKind = (el) => { Object.assign(draft(), { kind: el.value, book: '' }); hooks.rerender(); };
actions.casePersonBook = (el) => {
  const rec = (S.people || []).find((x) => x.id === el.value), x = rec?.data || {};
  Object.assign(draft(), rec ? { book: rec.id, kind: x.kind === 'juristic' ? 'juristic' : 'person', prefix: x.prefix || '', first: x.first || '', last: x.last || '', name: x.name || '', ...(rec.kind === 'counsel' ? { role: 'counsel' } : {}) } : blank());
  hooks.rerender();
};
actions.casePersonAdd = () => {
  const d = draft(), jur = d.kind === 'juristic';
  const own = jur ? { kind: 'juristic', name: d.name.trim() } : { kind: 'person', prefix: d.prefix.trim(), first: d.first.trim(), last: d.last.trim() };
  if (jur ? !own.name : !own.first) return hooks.toast('กรอกชื่อก่อนเพิ่มในคดี');
  if (jur && d.role === 'counsel') return hooks.toast('นิติบุคคลเป็นทนายความไม่ได้');
  const key = (s) => String(s).replace(/\s+/g, ''), dup = caseRoster(S.c).find((e) => key(e.name) === key(partyName(own)));
  if (dup) return hooks.toast(`มี “${dup.name}” ในคดีแล้ว เป็น${dup.label} — เปลี่ยนตำแหน่งได้ในรายชื่อด้านล่าง`);
  const rec = d.book && (S.people || []).find((x) => x.id === d.book), role = d.role;
  const e = rosterPerson(S.c, placePerson(S.c, { ...(rec?.data || {}), ...own }, role));
  S.ui.newPerson = { ...blank(), role };
  hooks.toast(`เพิ่ม “${e.name}” เป็น${e.label}แล้ว`);
  done();
};
actions.casePersonRole = (el) => {
  const r = moveRole(S.c, el.dataset.key, el.value), e = rosterPerson(S.c, r.key);
  if (r.error) hooks.toast(r.error);
  else if (e) hooks.toast(`“${e.name}” เป็น${e.label}แล้ว${r.motions ? ` · แก้ตำแหน่งในคำร้องที่ยังไม่ยื่น ${r.motions} ฉบับ` : ''}`);
  done();
};
actions.casePersonGrantor = (el) => { setGrantor(S.c, el.dataset.key); done(); };
actions.casePersonDel = async (el) => {
  const e = rosterPerson(S.c, el.dataset.key);
  if (!e || !(await confirmBox(`เอา “${e.name}” (${e.label}) ออกจากคดีนี้? ข้อมูลที่กรอกของคนนี้ในคดีจะหายไป ส่วนสมุดรายชื่อและคำร้องที่กรอกชื่อไว้แล้วไม่เปลี่ยน`, { title: 'ลบออกจากคดี', okText: 'ลบ', danger: true }))) return;
  removePerson(S.c, e.key); done();
};
