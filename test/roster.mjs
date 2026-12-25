// บุคคลในคดี: เพิ่ม/เปลี่ยนตำแหน่ง/ลบ และตำแหน่งตามชื่อไปในเอกสาร
import assert from 'node:assert/strict';
import { newCaseFor, newCase, SIDE_KEYS } from '../shared/model.js';
import { caseRoster, rosterRoles, placePerson, removePerson, moveRole, rosterPerson, filerFromRoster, rosterByName, rosterOfFiler, grantorKey, setGrantor } from '../shared/roster.js';
import { filerToMotionFields } from '../shared/petition-filer.js';
import { buildDocuments } from '../shared/docs.js';
const data = { provisions: [], courts: [], courtPhones: {} };
const P = (first, x = {}) => ({ prefix: 'นาย', first, last: 'สมมติ', ...x });
const labels = (c) => caseRoster(c).map((e) => e.name + '|' + e.label);
const text = (d) => d.blocks.flatMap((b) => [...(b.runs || []).map((r) => r.text), ...(b.cells || []).map((x) => `${x.label} ${x.value}`)]).join(' ');

for (const side of ['plaintiff', 'defendant']) {
  const w = side === 'defendant' ? 'จำเลย' : 'โจทก์', c = newCaseFor('criminal', side);
  assert.deepEqual(caseRoster(c), []);
  placePerson(c, P('หนึ่ง'), 'plaintiff'); placePerson(c, P('สอง'), 'defendant');
  assert.equal(c.parties.length, 2, 'เติมการ์ดว่างก่อน');
  placePerson(c, P('ร่วม'), 'title:โจทก์ร่วม');
  assert.equal(placePerson(c, P('ทนาย', { homePhone: '0811111111', license: '1/2560' }), 'counsel'), 'counsel');
  const t2 = placePerson(c, P('ทนายสอง', { phone: '0822222222' }), 'counsel');
  placePerson(c, P('รับมอบ'), 'proxy');
  assert.deepEqual(labels(c), ['นายหนึ่ง สมมติ|โจทก์', 'นายสอง สมมติ|จำเลย', 'นายร่วม สมมติ|โจทก์ร่วม', `นายทนาย สมมติ|ทนายความ${w}`, `นายรับมอบ สมมติ|ผู้รับมอบอำนาจ${w}`, `นายทนายสอง สมมติ|ทนายความ${w}`]);
  // เลือกชื่อ → ตำแหน่ง เบอร์ และช่องลงชื่อทั้งสองลงเอกสาร
  for (const [e, phone] of [[rosterPerson(c, 'counsel'), '๐๘๑-๑๑๑-๑๑๑๑'], [rosterPerson(c, t2), '๐๘๒-๒๒๒-๒๒๒๒']]) {
    const r = filerFromRoster(c, e);
    assert.ok(r.ok, r.error);
    c.motions = [{ id: 'm', kind: 'คำร้อง', title: 'ทดสอบ', text: 'ข้อความ', ...filerToMotionFields(r.filer), filerRoleNo: r.filer.roleNo }];
    assert.equal(rosterOfFiler(c, c.motions[0]).key, e.key);
    const d = buildDocuments(c, data).find((x) => x.id === 'motion-m');
    assert.ok(text(d).includes(`ทนายความ${w}`)); assert.ok(text(d).includes(phone));
    assert.deepEqual(d.blocks.filter((b) => b.t === 'sig').map((b) => b.lines[0].name), [`(${e.name})`, `(${e.name})`]);
  }
  // เปลี่ยนตำแหน่ง → คำร้องที่ยังไม่ยื่นเปลี่ยนตาม ฉบับที่ยื่นแล้วคงเดิม
  c.motions.push({ ...c.motions[0], id: 'f', filed: true });
  const mv = moveRole(c, t2, 'proxy');
  assert.equal(mv.motions, 1);
  assert.equal(c.motions[0].filerRole, `ผู้รับมอบอำนาจ${w}`); assert.equal(c.motions[1].filerRole, `ทนาย${w}`);
  assert.equal(rosterPerson(c, mv.key).p.phone, '0822222222', 'ข้อมูลไปด้วย');
  // ลบคนหลัก → เลื่อนคนถัดไป ; ลบคู่ความคนสุดท้าย → เหลือการ์ดว่าง
  removePerson(c, 'proxy');
  assert.equal(rosterPerson(c, 'proxy').name, 'นายทนายสอง สมมติ'); assert.equal(c.team.length, 0);
  removePerson(c, 'counsel'); assert.equal(c.counsel.enabled, false);
  removePerson(c, caseRoster(c).find((e) => e.label === 'จำเลย').key);
  assert.equal(c.parties.filter((p) => p.role === 'defendant').length, 1);
  assert.equal(rosterByName(c, 'หนึ่ง', 'สมมติ').label, 'โจทก์'); assert.equal(rosterByName(c, 'หนึ่ง', ''), null);
  // ทนายความ → โจทก์: ใช้ที่อยู่/เบอร์สำนักงาน
  placePerson(c, P('ย้าย', { officeSame: true, home: { no: '9' }, homePhone: '0833333333' }), 'counsel');
  const moved = rosterPerson(c, moveRole(c, 'counsel', 'plaintiff').key);
  assert.equal(moved.p.address.no, '9'); assert.equal(moved.p.phone, '0833333333');
  assert.equal(moved.label, 'โจทก์ที่ 2'); assert.equal(moved.filer.roleNo, '2');
}
{
  const c = newCaseFor('civil', 'plaintiff');
  placePerson(c, P('ก'), 'plaintiff'); const k = placePerson(c, P('ข'), 'plaintiff'); placePerson(c, P('ค'), 'proxy');
  c.docs.proxy = true;
  assert.notEqual(grantorKey(c), k); setGrantor(c, k); assert.equal(grantorKey(c), k); assert.equal(c.proxy.grantorNo, '2');
  const d = buildDocuments(c, data).find((x) => x.id === 'proxy');
  assert.ok(d.blocks.some((b) => b.t === 'sig' && b.lines.some((l) => l.label === 'ผู้มอบอำนาจ' && l.name === '(นายข สมมติ)')));
  assert.ok(moveRole(c, placePerson(c, { kind: 'juristic', name: 'บริษัท ก จำกัด' }, 'defendant'), 'counsel').error);
  assert.ok(!rosterRoles({ ...newCase('civil'), partyPreset: 'single' }).some(([x]) => x === 'defendant'), 'คดีฝ่ายเดียวไม่มีฝ่ายที่สอง');
  assert.deepEqual(caseRoster({ parties: [], counsel: null }), [], 'คดีเก่าไม่มี team/proxy');
  assert.ok(SIDE_KEYS.includes('team'));
}
console.log('roster ok');
