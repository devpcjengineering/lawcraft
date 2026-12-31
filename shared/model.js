// โมเดลข้อมูลคดี + ตัวช่วยที่ใช้ร่วมกันทั้งหน้าเว็บและเซิร์ฟเวอร์
import { todayParts, fullName, courtShort, sectionsJoin, validCitizenId, addressText, isBkk, toArabicDigits, toNum } from './thai.js';
import { resolveDistrictCourts } from './jurisdiction-match.js';

export function uid() {
  return Math.random().toString(36).slice(2, 10);
}

export function newParty(role = 'plaintiff') {
  return {
    id: uid(), role, kind: 'person',
    prefix: 'นาย', first: '', last: '', name: '', repName: '', repPosition: '', regNo: '',
    idCard: '', birth: '', age: '', ethnicity: 'ไทย', nationality: 'ไทย', occupation: '',
    address: { no: '', moo: '', building: '', soi: '', road: '', sub: '', district: '', province: '', zip: '' },
    phone: '', fax: '', email: '',
  };
}

/** ข้อมูลอุทธรณ์เริ่มต้น: partyIds = ผู้อุทธรณ์ที่เลือก (ว่าง = คู่ความฝั่งที่เปิดอยู่ทุกคน) · against = สิ่งที่คัดค้าน · decisionDate/readDate = ISO · toCourt = ศาลที่ยื่นต่อ (ว่างได้)
 *  ผู้เรียงและเขียนหรือพิมพ์ท้ายอุทธรณ์ = ทนายความ หรือ c.author (ช่องเดียว คนเดียวกัน — ไม่มีช่องผู้พิมพ์แยก) */
export const newAppeal = () => ({ partyIds: [], against: 'คำพิพากษา', decisionDate: '', readDate: '', toCourt: '', text: '', copies: '', templateId: '', chargeText: '', amount: { baht: '', satang: '' } });
/** เอกสารชั้นอุทธรณ์/ฎีกาทุกแบบเก็บข้อมูลรูปเดียวกันที่ c[key] — คำแก้: of = ชื่ออีกฝ่ายที่ยื่น · ฎีกา: toCourt = ศาลอุทธรณ์ที่พิพากษา, readNote = ช่อง “ที่ได้อ่าน …” */
export const APPEAL_KEYS = ['appeal', 'appealReply', 'supreme', 'supremeReply'];
const newAppeals = () => ({ appeal: newAppeal(), appealReply: { ...newAppeal(), of: '' }, supreme: { ...newAppeal(), readNote: '' }, supremeReply: { ...newAppeal(), of: '' } });
/** คดีเดิมที่ยังไม่มีช่องเหล่านี้ → เติมค่าเริ่มต้น */
export const fillAppeals = (c) => Object.fromEntries(Object.entries(newAppeals()).map(([k, base]) => [k, { ...base, ...c?.[k] }]));

/** หมายอายัดชั่วคราว (ถึงธนาคาร) หนึ่งฉบับ — ชื่อบัญชี/จำนวนเงินเติมจากจำเลยคนแรกและทุนทรัพย์ของคดีให้ก่อน (แก้ได้) */
export function newFreeze(c = null) {
  const d = c ? defendants(c)[0] : null, sat = String(c?.amount?.satang ?? '').trim(), baht = String(c?.amount?.baht ?? '').trim();
  return { id: uid(), bank: '', accNo: '', accName: d ? partyName(d) : '', amount: baht ? baht + (sat ? '.' + sat.padStart(2, '0') : '') : '', what: '', days: '15', date: { d: '', m: '', y: '' } };
}

export function newCase(type = 'criminal') {
  return {
    id: uid(), title: '', type, side: 'plaintiff', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
    civilKind: '',                                // คดีแพ่ง: “ความ” บนหัวเอกสาร — '' = แพ่ง · 'พินัย' = ความพินัย (พ.ร.บ.ว่าด้วยการปรับเป็นพินัย พ.ศ. 2565)
    court: '', caseNoBlack: '', caseYearBlack: '', caseNoRed: '', caseYearRed: '',
    date: todayParts(),                           // วันที่ยื่นเอกสาร (ค่าตั้งต้นของทุกฉบับ)
    fileDate: { d: '', m: '', y: '' },            // วันที่ยื่นฟ้อง — ว่าง = ใช้ date
    motionDate: { d: '', m: '', y: '' },          // วันที่คำร้องรวมของคดีเดิม (ไม่มีช่องกรอกแล้ว: กรอกในแต่ละคำร้อง) — ว่าง = ใช้ date
    witnessRequestDate: { d: '', m: '', y: '' },  // วันที่คำร้องขอหมายเรียกพยาน — ว่าง = ใช้ date
    docDates: {},                                 // วันที่ของเอกสารรายฉบับ { witness, witnessExtra, summons, witnessSummons, answer, appeal, settlement, proxy: {d,m,y} } — ไม่มี/ว่าง = ใช้ date
    amount: { baht: '', satang: '' },
    parties: [newParty('plaintiff'), newParty('defendant')],
    partyPreset: 'pd',                            // รูปแบบคำเรียกคู่ความ (PARTY_PRESETS): pd = โจทก์/จำเลย · estate = ผู้ร้อง/ผู้ตาย · objector · single · accused · contempt · rehab · custom
    partyWords: { first: '', second: '' },        // custom: คำเรียกฝ่ายแรก/ฝ่ายที่สอง (ฝ่ายที่สองว่าง = คดีฝ่ายเดียว)
    counsel: {
      enabled: false, prefix: 'นาย', first: '', last: '', license: '', idCard: '',
      practice: '', date: { d: '', m: '', y: '' },
      address: { no: '', moo: '', building: '', soi: '', road: '', sub: '', district: '', province: '', zip: '' },
      home: { no: '', moo: '', building: '', soi: '', road: '', sub: '', district: '', province: '', zip: '' },
      phone: '', fax: '', email: '', homePhone: '', homeFax: '', homeEmail: '', powers: '',
      officeSame: false, // ที่อยู่สำนักงาน = ที่อยู่ปัจจุบัน
    },
    incidentDate: '', knownDate: '',              // วันเกิดเหตุ / วันที่รู้เรื่องและรู้ตัวผู้กระทำผิด (ISO)
    charges: [],                                  // [{itemId, related:[ref], customName, customSection}]
    chargeText: '',                               // ข้อความ “ข้อหาหรือฐานความผิด” ในคำฟ้อง/อุทธรณ์ (ว่าง = ใช้ชื่อข้อหาที่เลือก หรือค่าของฉบับนั้นถ้ามี)
    summonKind: 'ออกหมายนัดไต่สวนมูลฟ้อง/หมายเรียก',  // ออกหมายนัดไต่สวนมูลฟ้อง/หมายเรียก | ออกหมายเรียก | ออกหมายจับ
    facts: [],                                    // [{id, text, src}]
    vars: {},                                     // ค่าตัวแปร {{ชื่อ}} ในเทมเพลต
    prayers: [{ id: uid(), text: 'ให้จำเลยชำระค่าฤชาธรรมเนียมศาลและค่าทนายความแทนโจทก์ด้วย', src: 'base-cost' }],   // [{id, text, src}]
    copies: '',                                   // จำนวนสำเนา
    civilCause: '',                               // คดีแพ่ง: เรื่อง/มูลคดี
    witnesses: [],                                // [newWitness()] — kind: person | object | document (ดู newWitness / witnessSummonsPlan)
    witnessStage: 'trial',                        // คำร้องขอให้ศาลออกหมายเรียกพยานใช้ในชั้นใด (คดีอาญาฝั่งโจทก์): trial = ชั้นพิจารณา | preliminary = ชั้นไต่สวนมูลฟ้อง
    amendments: [],                               // แก้ไขเพิ่มเติมฟ้อง: [{id, round, reason, before}] — before = คำฟ้องก่อนแก้ครั้งนั้น (ดู amend.js)
    motions: [],                                  // [{id, kind, title, text, date?: {d,m,y}, filerName?, filerRole?, filerRoleOther?, filerPrincipal?, filerPrefix?, filerFirst?, filerLast?, filerIdCard?, filerAge?, filerOccupation?, filerPhone?, filerEmail?, filerProfileId?, sigRole?, typistRole?}] — ไม่มี date = ใช้วันที่ของคดี · ไม่มีผู้ยื่น = ใช้คู่ความฝั่งสำนวน · sigRole/typistRole ว่าง = อัตโนมัติ (ผู้ยื่น / มีทนาย=ทนายความ)
    service: { auto: true, mode: 'post', custom: false, text: '', fee: '', deliver: 'ems', court: '' },   // mode: cross-post | post | cross | none
    powers: '',
    proxy: { holder: newParty('proxy'), purpose: '' },
    team: [],                                     // ทนายความ/ผู้รับมอบอำนาจคนที่สองขึ้นไป [{id, as:'counsel'|'proxy', …ข้อมูลบุคคล}] (ดู roster.js)
    mandate: newMandate(),                        // ใบมอบฉันทะ (ไปยื่น/รับเอกสารแทน) — ผู้มอบ: grantor '' = อัตโนมัติ (มีทนาย = ทนายความ ไม่มี = คู่ความคนแรกฝั่งที่ยื่น)
    hearing: { date: '', time: '' },
    freezes: [],                                  // หมายอายัดชั่วคราว (ถึงธนาคาร) คดีแพ่ง: [newFreeze()] — ฉบับละบัญชี
    answer: { defendantId: '', templateId: '', text: '', typistRole: '' }, // คำให้การจำเลย (แบบ ๑๑) — typistRole ว่าง = อัตโนมัติ (มีทนาย=ทนายความ)
    settlement: { templateId: '', subject: '', clauses: [] },            // สัญญาประนีประนอมยอมความ (แบบ ๒๙)
    ...newAppeals(),                                                     // คำแก้อุทธรณ์ ฎีกา คำแก้ฎีกา + อุทธรณ์ (แบบ ๓๒) + ท้ายอุทธรณ์ (แบบ ๓๓) — ผู้อุทธรณ์ = คู่ความฝั่งที่เปิดอยู่
    author: '',                                                          // ชื่อผู้เรียงและเขียนหรือพิมพ์ท้ายเอกสารเมื่อไม่มีทนายความ (ว่าง = โจทก์/จำเลยคนแรกของฝั่งที่ยื่น)
    docs: { complaint: true, prayer: true, attachment: true, complaintAmend: true, service: true, witness: true, witnessExtra: true, witnessRequest: true, witnessSummons: true, summons: true, freeze: true, attorney: true, proxy: false, mandate: false, motions: true, answer: false, settlement: false, appeal: false, appealReply: false, supreme: false, supremeReply: false },   // attorney: ออกใบแต่งทนายความเมื่อเปิด “มีทนายความ” (counsel.enabled) — ทั้งฝั่งโจทก์และฝั่งจำเลย
    docOrder: [],                                 // ลำดับชนิดเอกสารในชุดที่ผู้ใช้จัดเอง (คีย์ใน DOC_ORDER) — ว่าง = ลำดับมาตรฐานตามชั้น (ดู docs.js docOrderKeys)
    docItemOrder: [],                             // ลำดับฉบับในชุด (id จาก buildDocuments) — ว่าง = ตามชนิดใน docOrder
    options: { thaiDigits: true, autoFill: true, selfWitness: true, duplex: true },   // duplex: เติมแผ่นเปล่าท้ายเอกสารหน้าคี่เมื่อพิมพ์/ออก PDF ทั้งชุด (พิมพ์หน้า-หลังแล้วทุกฉบับเริ่มหน้าใหม่)
    closing: { mode: 'self' },                    // ข้อท้ายคำฟ้อง: self = ไม่ได้ร้องทุกข์ ประสงค์ดำเนินคดีเอง | police = ร้องทุกข์ต่อพนักงานสอบสวนแล้ว
    attachments: [],                              // [{id, type, parentLabel, num, headerText, filename, signer, date, driveUrl, pageCount}]
  };
}

// ---------- ฝั่งโจทก์ / ฝั่งจำเลย ในคดีเดียวกัน ----------
// ช่องข้อมูลที่แยกตามฝั่ง: ฝั่งที่เปิดอยู่ (c.side) อยู่ในช่องปกติของคดี (c.court, c.parties, c.witnesses …) ทำให้แท็บ/เอกสารเดิมทำงานได้ทุกอย่างโดยไม่ต้องแก้
// ส่วนอีกฝั่งเก็บพักไว้ที่ c.stash แล้วสลับกันด้วย switchSide — ฝั่งจำเลยมีข้อมูลคดี คู่ความ ทนาย พยาน คำร้อง คำให้การ ชุดเอกสารของตัวเอง
/**
 * ข้อมูลคดีสำหรับส่งออกจากเบราว์เซอร์ (บันทึก / สร้าง PDF / Word / ไฟล์ .json):
 * ตัดภาพหน้าเอกสารแนบ (pageImages เป็นรูป JPEG ทุกหน้า) และลิงก์ blob: ที่ใช้ได้เฉพาะในหน้าต่างนั้นออก
 * — ไฟล์ของผู้ใช้ไม่ควรไปอยู่ในข้อมูลคดี (ทำให้คดีหนัก บันทึกช้า และเกินขนาดที่เซิร์ฟเวอร์รับ) ; ข้อมูลในหน่วยความจำไม่ถูกแก้
 */
export function slimCase(c) {
  const list = c?.attachments;
  if (!Array.isArray(list) || !list.some((a) => a && ('pageImages' in a || 'blobUrl' in a))) return c;
  return { ...c, attachments: list.map((a) => { if (!a || typeof a !== 'object') return a; const { pageImages, blobUrl, ...rest } = a; return rest; }) };
}

export const SIDE_KEYS = ['court', 'caseNoBlack', 'caseYearBlack', 'caseNoRed', 'caseYearRed', 'date', 'fileDate', 'motionDate', 'witnessRequestDate', 'docDates', 'receivedDate', 'parties', 'counsel', 'witnesses', 'witnessExtraRound', 'motions', 'answer', ...APPEAL_KEYS, 'author', 'docs', 'docOrder', 'docItemOrder', 'docPick', 'options', 'vars', 'copies', 'proxy', 'team', 'mandate', 'powers', 'attachments'];
export const SIDE_LABEL = { plaintiff: 'ฝั่งโจทก์', defendant: 'ฝั่งจำเลย' };
export const sideOf = (c) => (c?.side === 'defendant' ? 'defendant' : 'plaintiff');
/** ชุดเอกสารเริ่มต้นของฝั่งจำเลย: บัญชีพยานจำเลย · คำร้อง/คำแถลง · หมายเรียกพยาน · คำให้การ (ไม่มีคำฟ้อง/คำขอท้ายฟ้อง/หมายนัดไต่สวน) */
const DEF_DOCS = { complaint: false, prayer: false, attachment: false, complaintAmend: false, service: false, witness: true, witnessExtra: true, witnessRequest: true, witnessSummons: true, summons: false, freeze: false, attorney: true, proxy: false, mandate: false, motions: true, answer: true, settlement: false, appeal: false, appealReply: false, supreme: false, supremeReply: false };

/** ข้อมูลฝั่งจำเลยเริ่มต้น: คัดชื่อโจทก์/จำเลย ศาล เลขคดีดำ จากฝั่งโจทก์มาให้ก่อน (แก้ได้) ; วันที่รับฟ้องว่างไว้ให้กรอก */
export function defaultDefendantSlots(c) {
  const fresh = newCase(c.type);
  const copy = (v) => JSON.parse(JSON.stringify(v));
  return {
    court: c.court || '', caseNoBlack: c.caseNoBlack || '', caseYearBlack: c.caseYearBlack || '', caseNoRed: '', caseYearRed: '',
    date: fresh.date, fileDate: fresh.fileDate, motionDate: fresh.motionDate, witnessRequestDate: fresh.witnessRequestDate, docDates: {}, receivedDate: '',
    parties: copy(c.parties || fresh.parties).map((p) => ({ ...p, id: uid() })),
    counsel: fresh.counsel, witnesses: [], witnessExtraRound: '', motions: [], answer: { defendantId: '', templateId: '', text: '', typistRole: '' }, ...newAppeals(), author: '',
    docs: { ...fresh.docs, ...DEF_DOCS }, docOrder: [], docItemOrder: [], options: { ...fresh.options, ...(c.options || {}), selfWitness: true }, vars: {}, copies: '', proxy: fresh.proxy, team: [], mandate: fresh.mandate, powers: '',
    attachments: [],
  };
}

/** สร้างคดีใหม่ตามฝั่ง — 1 คดีเป็นโจทก์หรือจำเลยอย่างใดอย่างหนึ่งเท่านั้น เลือกตอนสร้างและสลับไม่ได้ (ฝั่งจำเลยเริ่มด้วยชุดเอกสารของจำเลย) */
export function newCaseFor(type = 'criminal', side = 'plaintiff') {
  const c = newCase(type);
  if (side !== 'defendant') return c;
  Object.assign(c, defaultDefendantSlots(c));
  c.side = 'defendant';
  return c;
}

/** (ใช้ในเทสต์/ย้ายข้อมูลเท่านั้น — หน้าจอไม่มีปุ่มสลับฝั่งแล้ว) สลับฝั่งที่เปิดอยู่ (เปลี่ยน c โดยตรง) — ครั้งแรกที่เปิดฝั่งจำเลยจะสร้างข้อมูลเริ่มต้นให้ */
export function switchSide(c, side) {
  const to = side === 'defendant' ? 'defendant' : 'plaintiff';
  if (sideOf(c) === to) return c;
  const cur = Object.fromEntries(SIDE_KEYS.map((k) => [k, c[k]]));
  const next = c.stash && typeof c.stash === 'object' && c.stash.parties ? c.stash : (to === 'defendant' ? defaultDefendantSlots(c) : null);
  if (!next) return c;
  const base = newCase(c.type);
  for (const k of SIDE_KEYS) if (k in next) c[k] = next[k];
  c.parties = (c.parties || base.parties).map((p) => ({ ...newParty(p.role), ...p, address: { ...newParty().address, ...p.address } }));
  c.counsel = { ...base.counsel, ...c.counsel, address: { ...base.counsel.address, ...c.counsel?.address }, home: { ...base.counsel.home, ...c.counsel?.home }, date: { ...base.counsel.date, ...c.counsel?.date } };
  c.docs = { ...base.docs, ...c.docs };
  c.options = { ...base.options, ...c.options };
  c.date = { ...base.date, ...c.date };
  for (const k of ['fileDate', 'motionDate', 'witnessRequestDate']) c[k] = { ...base[k], ...next[k] };
  c.docDates = { ...(next.docDates || {}) };
  c.docPick = { ...(next.docPick || {}) };
  c.answer = { ...base.answer, ...c.answer };
  Object.assign(c, fillAppeals(c));
  c.proxy = { ...base.proxy, ...c.proxy, holder: { ...base.proxy.holder, ...c.proxy?.holder } };
  c.mandate = normMandate(c.mandate);
  c.witnesses = c.witnesses || []; c.motions = c.motions || []; c.team = next.team || [];
  c.stash = cur;
  c.side = to;
  return c;
}

/** คำขอพื้นฐานท้ายคำฟ้อง: ให้จำเลยชำระค่าฤชาธรรมเนียมศาลและค่าทนายความแทนโจทก์ — อยู่เป็นข้อสุดท้ายเสมอ */
export const BASE_COST_PRAYER = 'ให้จำเลยชำระค่าฤชาธรรมเนียมศาลและค่าทนายความแทนโจทก์ด้วย';
export function ensureBasePrayer(c) {
  const rest = c.prayers.filter((x) => x.src !== 'base-cost');
  const base = c.prayers.find((x) => x.src === 'base-cost') || { id: uid(), text: BASE_COST_PRAYER, src: 'base-cost' };
  c.prayers = [...rest, base];
  return c;
}

// ---------- ฐานะคู่ความ ----------
// คู่ความไม่ได้มีแค่โจทก์/จำเลย — ภายในยังเก็บเป็น 2 ฝ่ายเหมือนเดิม (role: 'plaintiff' = ฝ่ายที่ยื่น/ฝ่ายแรก, 'defendant' = ฝ่ายที่สอง)
// แต่คำเรียกในเอกสารเปลี่ยนตามรูปแบบคดี (c.partyPreset) และแต่ละคนตั้งฐานะเฉพาะตัวได้ (p.title เช่น โจทก์ร่วม ผู้ร้องสอด)
// second: null = คดีฝ่ายเดียว (ไม่มีฝ่ายที่สอง — เช่น คดีไม่มีข้อพิพาท ป.วิ.พ. ม.188)
export const PARTY_PRESETS = [
  { key: 'pd', first: 'โจทก์', second: 'จำเลย', label: 'โจทก์ / จำเลย', hint: 'คดีแพ่งและคดีอาญาทั่วไป (คดีมีข้อพิพาท)' },
  { key: 'estate', first: 'ผู้ร้อง', second: 'ผู้ตาย', label: 'ผู้ร้อง / ผู้ตาย (จัดการมรดก)', hint: 'ร้องขอตั้งผู้จัดการมรดก (ป.พ.พ. ม.1713) — ฝ่ายที่สองคือเจ้ามรดกผู้ตาย ระบุชื่อพอ ; มีผู้คัดค้านให้เพิ่มคนแล้วตั้งฐานะเป็น “ผู้คัดค้าน”' },
  { key: 'objector', first: 'ผู้ร้อง', second: 'ผู้คัดค้าน', label: 'ผู้ร้อง / ผู้คัดค้าน', hint: 'คดีที่เริ่มด้วยคำร้องขอแล้วมีผู้คัดค้าน เช่น คัดค้านการตั้งผู้จัดการมรดก เพิกถอนคำชี้ขาดอนุญาโตตุลาการ ยึดทรัพย์ตามกฎหมายฟอกเงิน' },
  { key: 'single', first: 'ผู้ร้อง', second: null, label: 'ผู้ร้อง (ฝ่ายเดียว)', hint: 'คดีไม่มีข้อพิพาท (ป.วิ.พ. ม.188) เช่น ขอเป็นผู้ปกครอง ขอให้เป็นคนสาบสูญ ขอเปลี่ยนชื่อในทะเบียน — ไม่มีคู่ความอีกฝ่าย' },
  { key: 'accused', first: 'ผู้ร้อง', second: 'ผู้ต้องหา', label: 'ผู้ร้อง / ผู้ต้องหา', hint: 'คำร้องขอฝากขัง/ผัดฟ้อง (ป.วิ.อ. ม.87) — ผู้ร้องคือพนักงานสอบสวนหรือพนักงานอัยการ' },
  { key: 'contempt', first: 'ผู้กล่าวหา', second: 'ผู้ถูกกล่าวหา', label: 'ผู้กล่าวหา / ผู้ถูกกล่าวหา', hint: 'คดีละเมิดอำนาจศาล (ป.วิ.พ. ม.31–33)' },
  { key: 'rehab', first: 'ผู้ร้องขอ', second: 'ลูกหนี้', label: 'ผู้ร้องขอ / ลูกหนี้ (ฟื้นฟูกิจการ)', hint: 'คดีฟื้นฟูกิจการของลูกหนี้ (พ.ร.บ.ล้มละลาย หมวด 3/1)' },
  { key: 'custom', first: '', second: '', label: 'กำหนดเอง', hint: 'พิมพ์คำเรียกฝ่ายแรกและฝ่ายที่สองเอง (เว้นฝ่ายที่สองว่าง = คดีฝ่ายเดียว)' },
];
/** ฐานะเฉพาะตัวที่ตั้งให้คู่ความแต่ละคนได้ (นอกเหนือคำเรียกหลักของฝ่าย) — แสดงในหัวเอกสาร “ระหว่าง” และป้ายลงชื่อ */
export const PARTY_TITLES = [
  ['', 'ตามคำเรียกของฝ่าย'],
  ['โจทก์ร่วม', 'โจทก์ร่วม (ป.วิ.อ. ม.30)'],
  ['จำเลยร่วม', 'จำเลยร่วม (ป.วิ.พ. ม.57(3))'],
  ['ผู้ร้องสอด', 'ผู้ร้องสอด (ป.วิ.พ. ม.57)'],
  ['ผู้ร้อง', 'ผู้ร้อง (เช่น ร้องขอให้ปล่อยทรัพย์ ม.323 ขอคืนของกลาง ป.อ. ม.36)'],
  ['ผู้คัดค้าน', 'ผู้คัดค้าน'],
  ['ผู้ตาย', 'ผู้ตาย (เจ้ามรดก)'],
  ['ผู้ร้องขอ', 'ผู้ร้องขอ'],
  ['ผู้ถูกกล่าวหา', 'ผู้ถูกกล่าวหา'],
  ['ผู้ต้องหา', 'ผู้ต้องหา'],
];
export const partyPreset = (c) => PARTY_PRESETS.find((x) => x.key === c?.partyPreset) || PARTY_PRESETS[0];
/** คำเรียกของฝ่าย role ('plaintiff' | 'defendant') ในคดีนี้ ; ฝ่ายที่สองของคดีฝ่ายเดียว = '' */
export function roleWord(c, role) {
  const pr = partyPreset(c);
  if (pr.key === 'custom') {
    const w = String((role === 'defendant' ? c?.partyWords?.second : c?.partyWords?.first) || '').trim();
    return role === 'defendant' ? w : (w || 'โจทก์');
  }
  return (role === 'defendant' ? pr.second : pr.first) || '';
}
/** คดีฝ่ายเดียว (ไม่มีฝ่ายที่สอง) */
export const singleSided = (c) => !roleWord(c, 'defendant');

export function plaintiffs(c) { return c.parties.filter((p) => p.role === 'plaintiff'); }
export function defendants(c) { return c.parties.filter((p) => p.role === 'defendant'); }

/** ลำดับที่ผู้ใช้กรอกเองต่อท้ายฐานะ เช่น “โจทก์ที่ ๒” — รับเลขไทย/อารบิก เก็บเป็นข้อความ ; ว่าง = ไม่ระบุ */
export function cleanRoleNo(v) {
  const d = toArabicDigits(String(v ?? '')).replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, 3);
  return d && +d > 0 ? d : '';
}
/** ต่อ “ที่ N” ท้ายฐานะ ถ้ากรอกลำดับไว้ (ไม่ต่อซ้ำถ้ามี “ที่ N” อยู่แล้ว) */
export function withRoleNo(label, no) {
  const n = cleanRoleNo(no);
  const l = String(label || '');
  return n && l && !/ที่\s*\d+\s*$/.test(l) ? `${l}ที่ ${n}` : l;
}
/** ฐานะที่ใส่ลำดับได้ (โจทก์ จำเลย ผู้ร้อง โจทก์ร่วม …) — ไม่ใช่ทนายความ/ผู้รับมอบอำนาจ/ผู้แทนโดยชอบธรรม/อื่น ๆ */
export const roleTakesNo = (role) => /^(โจทก์|จำเลย|ผู้ร้อง|ผู้คัดค้าน|ผู้ต้องหา|ผู้กล่าวหา|ผู้ถูกกล่าวหา|ผู้ร้องขอ|ลูกหนี้)/.test(String(role || '').trim());

export function partyLabel(c, p) {
  const fixed = cleanRoleNo(p?.roleNo); // ลำดับที่กรอกเอง ใช้ก่อนลำดับอัตโนมัติ
  const own = String(p.title || '').trim();
  if (own) { // ฐานะเฉพาะตัว: นับลำดับเฉพาะคนที่มีฐานะเดียวกัน
    const same = c.parties.filter((x) => String(x.title || '').trim() === own);
    if (fixed) return `${own}ที่ ${fixed}`;
    return same.length > 1 ? `${own}ที่ ${same.indexOf(p) + 1}` : own;
  }
  const list = c.parties.filter((x) => x.role === p.role && !String(x.title || '').trim());
  const base = p.role === 'plaintiff' || p.role === 'defendant' ? roleWord(c, p.role) : p.role;
  if (fixed) return `${base}ที่ ${fixed}`;
  return list.length > 1 ? `${base}ที่ ${list.indexOf(p) + 1}` : base;
}

/** ชื่อฝั่งที่มีหลายคน: ใช้คนแรกเป็นหลัก เช่น "นายกันต์กร ตระกูลศรี ที่ 1 กับพวกรวม 3 คน" */
export function groupName(c, role) {
  const list = c.parties.filter((x) => x.role === role && !String(x.title || '').trim());
  if (!list.length) return '';
  const first = partyName(list[0]);
  // ชื่อคนแรกเขียนรวมเป็นกลุ่มไว้แล้ว (เช่น “บริษัท … ที่ ๑ กับพวกรวม ๓ คน”) → ไม่ต่อ “ที่ ๑ กับพวกรวม N คน” ซ้ำ
  if (/(กับพวก|และพวก)/.test(first)) return first;
  return list.length > 1 ? `${first} ที่ ${cleanRoleNo(list[0].roleNo) || 1} และพวกรวม ${list.length} คน` : first;
}

export function partyName(p) { return p.kind === 'juristic' ? (p.name || '').trim() : fullName(p); }

// ---------- ใบมอบฉันทะ ----------
/** สิ่งที่มอบให้ทำแทน (เลือกได้หลายข้อ) — key: ข้อความในเอกสาร */
/** ที่อยู่/ติดต่อสำนักงานทนายความ — เลือก “ที่อยู่เดียวกับที่อยู่ปัจจุบัน” = ใช้ที่อยู่และติดต่อของที่อยู่ปัจจุบันทั้งหมด (ช่องสำนักงานซ่อนอยู่) */
export function counselOffice(cn = {}) {
  if (!cn.officeSame) return { address: cn.address || {}, phone: cn.phone, fax: cn.fax, email: cn.email };
  // ช่องที่อยู่ปัจจุบันว่าง แต่เคยกรอกไว้ในช่องสำนักงาน (เช่น กรอกจากสมุดรายชื่อ) → ใช้ค่าที่กรอกไว้ ไม่ปล่อยให้หาย
  const has = (a) => Object.values(a || {}).some((v) => String(v || '').trim());
  return { address: (has(cn.home) ? cn.home : cn.address) || {}, phone: cn.homePhone || cn.phone, fax: cn.homeFax || cn.fax, email: cn.homeEmail || cn.email };
}

export const MANDATE_ACTS = [
  ['file', 'ยื่น{{doc}} ต่อศาล'],
  ['receive', 'รับหมาย คำสั่ง สำเนาคำคู่ความ และเอกสารต่าง ๆ ของศาล'],
  ['ack', 'ลงลายมือชื่อรับทราบคำสั่งและวันนัดของศาล'],
  ['copy', 'ขอคัดถ่ายและขอรับรองสำเนาเอกสารในสำนวน'],
  ['money', 'วางเงินค่าธรรมเนียมศาลและค่าใช้จ่ายต่าง ๆ'],
];
export const MANDATE_ACT_LABELS = { file: 'ยื่นเอกสารต่อศาล', receive: 'รับหมาย/คำสั่ง/เอกสาร', ack: 'ลงชื่อรับทราบคำสั่ง/วันนัด', copy: 'คัดถ่าย/รับรองสำเนาเอกสาร', money: 'วางเงินค่าธรรมเนียม/ค่าใช้จ่าย' };
export function newMandate() {
  return { grantor: '', holder: { ...newParty('proxy') }, acts: ['file', 'ack'], docText: '', extra: '', date: { d: '', m: '', y: '' } };
}
export function normMandate(m) {
  const base = newMandate();
  const src = m && typeof m === 'object' ? m : {};
  return {
    ...base, ...src,
    holder: { ...base.holder, ...(src.holder || {}), address: { ...base.holder.address, ...(src.holder?.address || {}) } },
    acts: Array.isArray(src.acts) ? src.acts.filter((k) => MANDATE_ACTS.some(([x]) => x === k)) : base.acts,
    date: { ...base.date, ...(src.date || {}) },
  };
}

export const CIVIL_KINDS = ['แพ่ง', 'พินัย'];
/** “ความ …” บนหัวเอกสาร: คดีอาญา = อาญา · คดีแพ่ง = แพ่ง หรือ พินัย ตามที่เลือก */
export function caseKindLabel(c) { return c.type === 'civil' ? (c.civilKind === 'พินัย' ? 'พินัย' : 'แพ่ง') : 'อาญา'; }

// ---------- พยาน (บัญชีพยาน แบบ ๑๕ + หมายเรียกพยาน แบบ ๑๖ / ๑๗ / ๑๘) ----------
export const WITNESS_KINDS = { person: 'พยานบุคคล', document: 'พยานเอกสาร', object: 'พยานวัตถุ' };
export const emptyAddress = () => ({ no: '', moo: '', building: '', soi: '', road: '', sub: '', district: '', province: '', zip: '' });

/**
 * พยานหนึ่งรายการ
 *  - person: name = ชื่อ-สกุลพยาน · position = ตำแหน่ง/ยศ (ไม่บังคับ) · addr/address = ที่อยู่พยาน · phone · purpose = ประเด็นที่จะให้เบิกความ (พิมพ์ลงช่องว่างหลังหมาย)
 *  - object/document: name = รายการเอกสาร/วัตถุ · holder = ผู้ครอบครอง · holderPos = ตำแหน่งผู้ครอบครอง · addr/address = ที่อยู่ผู้ครอบครอง/ที่เก็บ
 *  - summons: false = ไม่ขอให้ศาลออกหมายเรียกรายนี้ (เช่น โจทก์นำมาเอง)
 *  - extra: true = พยานที่เพิ่มภายหลังยื่นฟ้อง → ลงเฉพาะ “บัญชีพยาน (เพิ่มเติม) ครั้งที่ …” (แบบ ๑๕ เดียวกัน) ไม่อยู่ในบัญชีพยานเดิม
 *  address เป็นข้อความรวมช่องเดียว (ข้อมูลเดิม) ส่วน addr เป็นที่อยู่แยกช่องตามแบบพิมพ์ศาล — ถ้ามี addr จะใช้ addr ก่อน
 */
export function newWitness(kind = 'person', extra = false) {
  return { id: uid(), kind: kind === 'object' || kind === 'document' ? kind : 'person', name: '', position: '', holder: '', holderPos: '', address: '', addr: emptyAddress(), phone: '', purpose: '', cite: '', note: '', summons: true, extra: !!extra, deliver: 'ems', outside: false, destCourt: '' };
}
/** วิธีส่งหมายเรียกพยาน: 'officer' = เจ้าพนักงานศาล · อย่างอื่น/ว่าง (ข้อมูลเดิม) = 'ems' ไปรษณีย์ตอบรับด่วนพิเศษ */
export const witnessDeliver = (w) => (w?.deliver === 'officer' ? 'officer' : w?.deliver === 'self' ? 'self' : 'ems');   // ems | officer | self
/**
 * ผู้รับหมายเรียก แยกชื่อ / ตำแหน่ง (ยศ) ออกจากกัน — พยานบุคคล: name + position ; เอกสาร/วัตถุ: holder (ผู้ครอบครอง) + holderPos
 * ข้อมูลเดิมที่มีแต่ name ก็ใช้ได้ (position ว่าง) · คืน {name, pos} ที่ตัดช่องว่างแล้ว
 */
export function witnessWho(w) {
  const s = (v) => String(v ?? '').trim();
  return witnessKind(w) === 'person' ? { name: s(w?.name), pos: s(w?.position) } : { name: s(w?.holder), pos: s(w?.holderPos) };
}
export const witnessKind = (w) => (w?.kind === 'object' || w?.kind === 'document' ? w.kind : 'person');
export const isItemWitness = (w) => witnessKind(w) !== 'person';
const wFilled = (s) => String(s ?? '').trim().length > 0;
/** ที่อยู่แยกช่องของพยาน (ครบทุกคีย์) */
export const witnessAddr = (w) => ({ ...emptyAddress(), ...(w?.addr || {}) });
export const witnessHasAddr = (w) => Object.values(witnessAddr(w)).some(wFilled);
/** ที่อยู่เป็นข้อความ: แยกช่อง (addr) ก่อน ไม่มีใช้ข้อความรวมเดิม (address) */
export function witnessAddrText(w) {
  const a = witnessAddr(w);
  return witnessHasAddr(w) ? addressText(a, isBkk(a.province)) : String(w?.address || '').trim();
}
// ---------- เติมที่อยู่ผู้รับหมายจากรายการชื่อเดียวกัน ----------
/** คีย์เทียบชื่อผู้รับหมาย: ตัดช่องว่างซ้ำ/อักขระล่องหน และคำนำหน้าสามัญ (นาย นาง นางสาว น.ส. ด.ช. ด.ญ. คุณ) — ยศ/ตำแหน่งไม่ตัด */
export function whoKey(name) {
  return String(name ?? '').replace(/[\u200b-\u200d\ufeff]/g, '').replace(/\s+/g, ' ').trim()
    .replace(/^(นางสาว|น\.ส\.|น\.ส|นาง|นาย|ด\.ช\.|ด\.ญ\.|คุณ)\s*/, '').replace(/\s+/g, '');
}
const short = (v) => { const t = String(v ?? '').trim(); return t.length > 36 ? t.slice(0, 35) + '…' : t; };
const addrSig = (a) => Object.values(a).map((v) => String(v ?? '').trim()).join('|');
/** ผู้รับหมายของแถว i เทียบกับแถวอื่นของคดีเดียวกัน (พยานรายอื่นก่อน แล้วคู่ความ) → ข้อมูลที่เติมได้ หรือ null */
export function witnessAutofillFor(c, i) {
  const ws = c.witnesses || [], t = ws[i];
  if (!t) return null;
  const key = whoKey(witnessWho(t).name);
  if (!key) return null;
  const person = witnessKind(t) === 'person';
  const cands = [];
  ws.forEach((w, j) => {
    if (j === i || w.self || whoKey(witnessWho(w).name) !== key) return;
    const addr = witnessAddr(w), legacy = String(w.address || '').trim();
    cands.push({ j, label: `รายการ “${short(w.name || witnessWho(w).name)}”`, addr: witnessHasAddr(w) ? addr : null, legacy: witnessHasAddr(w) ? '' : legacy,
      phone: String(w.phone || '').trim(), pos: witnessWho(w).pos, order: [j < i ? 0 : 1, Math.abs(i - j)] });
  });
  (c.parties || []).forEach((p) => {
    if (whoKey(partyName(p)) !== key) return;
    const addr = { ...emptyAddress(), ...(p.address || {}) };
    cands.push({ j: -1, label: `คู่ความ ${partyName(p)}`, addr: Object.values(addr).some(wFilled) ? addr : null, legacy: '', phone: String(p.phone || '').trim(), pos: '', order: [2, 0] });
  });
  cands.sort((a, b) => a.order[0] - b.order[0] || a.order[1] - b.order[1]);
  const out = { from: '', addr: null, address: '', phone: '', pos: '', differs: false };
  const tAddr = witnessAddr(t);
  const needAddr = !Object.values(tAddr).some(wFilled) && !String(t.address || '').trim();
  const posOf = person ? t.position : t.holderPos;
  if (needAddr) {
    const src = cands.find((x) => x.addr || x.legacy);
    if (src) {
      out.from = src.label; if (src.addr) out.addr = { ...src.addr }; else out.address = src.legacy;
      const sig = (x) => (x.addr ? addrSig(x.addr) : x.legacy);
      out.differs = cands.some((x) => (x.addr || x.legacy) && sig(x) !== sig(src));
    }
  }
  if (!String(t.phone || '').trim()) { const src = cands.find((x) => x.phone); if (src) { out.phone = src.phone; out.from = out.from || src.label; } }
  if (!String(posOf || '').trim()) { const src = cands.find((x) => x.pos); if (src) { out.pos = src.pos; out.from = out.from || src.label; } }
  return (out.addr || out.address || out.phone || out.pos) ? out : null;
}
/** เติมเฉพาะช่องที่ยังว่าง (ที่อยู่เติมทั้งชุดเมื่อช่องที่อยู่ว่างทั้งหมดเท่านั้น — ไม่ผสมที่อยู่สองแหล่ง) ; คืนข้อมูลที่เติม หรือ null */
export function applyWitnessAutofill(c, i) {
  const f = witnessAutofillFor(c, i);
  if (!f) return null;
  const t = c.witnesses[i];
  if (f.addr) t.addr = { ...emptyAddress(), ...f.addr };
  else if (f.address) t.address = f.address;
  if (f.phone) t.phone = f.phone;
  if (f.pos) { if (witnessKind(t) === 'person') t.position = f.pos; else t.holderPos = f.pos; }
  return f;
}
/** แถวที่เติมได้ตอนนี้ (ใช้แสดงปุ่ม “เติมทั้งหมด”) */
export const witnessAutofillRows = (c) => (c.witnesses || []).map((_, i) => i).filter((i) => witnessAutofillFor(c, i));
/** ชื่อผู้รับหมายที่มีข้อมูลที่อยู่/โทรศัพท์/ตำแหน่งแล้ว (ใช้เป็นรายการแนะนำในช่องชื่อ/ผู้ครอบครอง) — ไม่ซ้ำกันตามคีย์เทียบชื่อ */
export function witnessWhoOptions(c) {
  const seen = new Set(), out = [];
  for (const w of c.witnesses || []) {
    const { name } = witnessWho(w), k = whoKey(name);
    if (!k || seen.has(k) || w.self || !(witnessHasAddr(w) || String(w.address || '').trim() || String(w.phone || '').trim())) continue;
    seen.add(k); out.push(name);
  }
  return out;
}
/** ระบบจะออกหมายเรียกให้พยานรายนี้หรือไม่ (ปิดรายตัวได้ หรือหมายเหตุขึ้นต้น “นำ” = โจทก์นำมาเอง) */
/**
 * คำสั่งในช่อง “หมายเหตุ” ของพยาน (หมายเหตุเป็นหลัก): ขึ้นต้น “นำ” = โจทก์นำพยานมาเอง (ไม่ออกหมาย) · ขึ้นต้น “หมายเรียก” = ขอให้ศาลออกหมาย · อย่างอื่น/ว่าง = ''
 */
export const witnessNoteKeyword = (w) => { const n = String(w?.note ?? '').trim(); return /^นำ/.test(n) ? 'นำ' : /^หมายเรียก/.test(n) ? 'หมายเรียก' : ''; };
/**
 * ระบบจะออกหมายเรียก/ใส่พยานรายนี้ในคำร้องขอหมายเรียกหรือไม่ — สวิตช์ “ขอให้ศาลออกหมายเรียกพยานรายนี้” (summons) เป็นตัวตัดสิน
 * ปิดสวิตช์ได้แม้หมายเหตุในบัญชีเป็น “หมายเรียก” (เช่น บัญชีที่ยื่นศาลแล้วระบุ หมายเรียก แต่ยังไม่ขอออกหมายตอนนี้) ;
 * ข้อมูลเดิมที่ไม่มีสวิตช์ = ตามหมายเหตุ (นำ = ไม่ออก) ไม่มีก็ออก ; โจทก์/จำเลยอ้างตนเอง (self) ไม่ออก
 */
export const witnessWantsSummons = (w) => {
  if (!w || w.self) return false;
  if (typeof w.summons === 'boolean') return w.summons;
  return witnessNoteKeyword(w) !== 'นำ';
};
/** ซิงก์หมายเหตุ → สวิตช์ (เรียกหลังผู้ใช้แก้ช่องใดช่องหนึ่ง): พิมพ์หมายเหตุขึ้นต้น นำ/หมายเรียก → ตั้งสวิตช์ตาม ; เปิดสวิตช์ขณะหมายเหตุขึ้นต้น “นำ” → เปลี่ยนเป็น “หมายเรียก” ; ปิดสวิตช์ไม่แก้หมายเหตุ (คงคำว่า หมายเรียก ในบัญชีไว้) */
export function syncWitnessSummons(w, changed) {
  const k = witnessNoteKeyword(w);
  if (changed === 'note') { if (k) w.summons = k === 'หมายเรียก'; }
  else if (changed === 'summons' && k === 'นำ' && w.summons !== false) w.note = String(w.note).trim().replace(/^นำ/, 'หมายเรียก');
  return w;
}

/**
 * บัญชีพยานตามลำดับที่ปรากฏในแบบ ๑๕: โจทก์อ้างตนเอง (ถ้าเปิด) ก่อน แล้วตามด้วยพยานที่เพิ่มเอง (เฉพาะที่ระบุชื่อ/รายการแล้ว)
 * พยานที่เพิ่มภายหลังยื่นฟ้อง (extra) เรียงต่อท้ายเสมอ — ลำดับ (no) จึงนับต่อจากบัญชีเดิม (เดิม 4 อันดับ → เพิ่มเติมเริ่มที่ ๕)
 * which: 'all' (ค่าเริ่มต้น, ลำดับ no นับรวม) | 'base' = เฉพาะบัญชีเดิม | 'extra' = เฉพาะบัญชีเพิ่มเติม (ยังคงเลข no ต่อเนื่อง)
 */
export function witnessList(c, which = 'all') {
  const own = (c.witnesses || []).filter((w) => wFilled(w.name));
  const selfW = c.options?.selfWitness === false ? [] : (sideOf(c) === 'defendant' ? defendants(c) : plaintiffs(c))  // ฝ่ายผู้ยื่น: ฝั่งโจทก์ = โจทก์อ้างตนเอง · ฝั่งจำเลย = จำเลยอ้างตนเอง
    .filter((x) => partyName(x) && !own.some((w) => w.name === partyName(x)))
    .map((x) => ({ id: `self-${x.id}`, kind: 'person', name: partyName(x), addr: x.address, address: '', phone: x.phone || '', note: 'นำ', self: true }));
  // พยานเพิ่มเติมเรียงตามครั้งที่ (ว่าง = ครั้งเริ่มต้น มาก่อน · เลขน้อยไปมาก) แล้วตามลำดับที่เพิ่ม — เลข no ต่อเนื่องข้ามทุกครั้ง
  const extras = own.filter((w) => w.extra).map((w, i) => ({ w, i, label: witnessRoundLabel(c, w) }))
    .sort((a, b) => cmpRound(a.label, b.label) || a.i - b.i).map((x) => x.w);
  const all = [...selfW, ...own.filter((w) => !w.extra), ...extras].map((w, i) => ({ no: i + 1, w, self: !!w.self, ...(w.extra ? { round: witnessRoundLabel(c, w) } : {}) }));
  return which === 'base' ? all.filter((r) => !r.w.extra) : which === 'extra' ? all.filter((r) => r.w.extra) : all;
}

/** พยานที่สลับอันดับกันได้กับรายการ w: บัญชีเดียวกัน (บัญชีเดิม หรือบัญชีเพิ่มเติมครั้งเดียวกัน) เรียงตามอันดับ — ไม่รวมคู่ความที่อ้างตนเอง (อยู่ต้นบัญชีเสมอ) */
export function witnessPeers(c, w) {
  const all = witnessList(c), me = all.find((r) => r.w === w);
  return me && !me.self ? all.filter((r) => !r.self && !!r.w.extra === !!w.extra && r.round === me.round) : [];
}
/** ย้ายพยานไปอันดับที่ no (เลขอันดับในบัญชีพยาน) รายการอื่นขยับตาม ; เกินช่วง = ต้น/ท้ายบัญชีของตัวเอง ; คืน true เมื่อมีการย้าย */
export function moveWitness(c, w, no) {
  const peers = witnessPeers(c, w), from = peers.findIndex((r) => r.w === w);
  if (from < 0 || !Number.isFinite(no)) return false;
  const to = Math.max(0, Math.min(peers.length - 1, Math.trunc(no) - peers[0].no));
  if (to === from) return false;
  const list = c.witnesses;
  list.splice(list.indexOf(w), 1);
  list.splice(list.indexOf(peers[to].w) + (to > from ? 1 : 0), 0, w);
  return true;
}

/** ป้ายครั้งที่ของพยานเพิ่มเติม: w.round (ถ้ากรอก) ไม่เช่นนั้น c.witnessExtraRound (ครั้งเริ่มต้น) ; ว่าง = จุดไข่ปลาในเอกสาร */
export const witnessRoundLabel = (c, w) => String(w.round ?? '').trim() || String(c.witnessExtraRound ?? '').trim();
function cmpRound(a, b) {
  if (a === b) return 0;
  if (!a) return -1;
  if (!b) return 1;
  const na = Number(a), nb = Number(b), fa = Number.isFinite(na), fb = Number.isFinite(nb);
  if (fa && fb) return na - nb;
  if (fa) return -1;
  if (fb) return 1;
  return a < b ? -1 : 1;
}
/**
 * บัญชีพยานเพิ่มเติมแยกตามครั้ง: [{label, id, rows:[{no,w,round}]}] — ครั้งแรกใช้ id 'witnessExtra' (เข้ากับข้อมูลเดิม) ครั้งถัดไป 'witnessExtra-<ครั้งที่>'
 */
export function witnessRounds(c) {
  const groups = [];
  for (const r of witnessList(c, 'extra')) {
    let g = groups.find((x) => x.label === r.round);
    if (!g) groups.push(g = { label: r.round, id: '', rows: [] });
    g.rows.push(r);
  }
  groups.forEach((g, i) => { g.id = i === 0 ? 'witnessExtra' : `witnessExtra-${g.label.replace(/[^0-9A-Za-z฀-๿]/g, '_') || i + 1}`; });
  return groups;
}

/**
 * หมายเรียกพยานที่ระบบสร้างให้อัตโนมัติจากบัญชีพยาน
 *  - พยานบุคคล 1 คน = 1 ฉบับ (แบบ ๑๖)
 *  - พยานเอกสาร/วัตถุ: รายการที่อยู่กับผู้ครอบครองรายเดียวกัน (ชื่อ+ที่อยู่เดียวกัน) รวมเป็น 1 ฉบับ (แบบ ๑๗ คดีอาญา · แบบ ๑๘ คดีแพ่ง)
 * คืน [{id, kind:'person'|'item', form:'16'|'17'|'18', rows:[{no,w}], nos:[ลำดับ], name, title}] เรียงตามลำดับในบัญชีพยาน
 */
export function witnessSummonsPlan(c, force = false) {
  if (!force && c.docs?.witnessSummons === false) return [];
  const civil = c.type === 'civil';
  const rows = witnessList(c).filter((r) => !r.self && witnessWantsSummons(r.w));
  const plan = [];
  for (const r of rows.filter((x) => !isItemWitness(x.w))) {
    const name = r.w.name.trim();
    plan.push({ id: `witnessSummons-p-${r.w.id || r.no}`, kind: 'person', form: '16', rows: [r], nos: [r.no], name, title: `หมายเรียกพยานบุคคล – ${name} (ลำดับที่ ${r.no})` });
  }
  const groups = new Map();
  for (const r of rows.filter((x) => isItemWitness(x.w))) {
    const holder = String(r.w.holder || '').trim(), holderPos = String(r.w.holderPos || '').trim(), addr = witnessAddrText(r.w);
    const key = holder || addr ? `${holder}|${holderPos}|${addr}|${String(r.w.phone || '').trim()}` : `solo:${r.w.id || r.no}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(r);
  }
  for (const list of groups.values()) {
    const kinds = new Set(list.map((r) => witnessKind(r.w)));
    const noun = kinds.size > 1 ? 'พยานเอกสาร/วัตถุ' : kinds.has('document') ? 'พยานเอกสาร' : 'พยานวัตถุ';
    const holder = String(list[0].w.holder || '').trim(), holderPos = String(list[0].w.holderPos || '').trim();
    const name = holder || list[0].w.name.trim();
    const nos = list.map((r) => r.no);
    plan.push({
      id: `witnessSummons-i-${list[0].w.id || list[0].no}`, kind: 'item', form: civil ? '18' : '17', rows: list, nos, name, holder, holderPos,
      title: `${civil ? 'คำสั่งเรียก' : 'หมายเรียก'}${noun} – ${name} (ลำดับที่ ${nos.join(', ')})`,
    });
  }
  return plan.sort((a, b) => a.nos[0] - b.nos[0]);
}

/** สร้างดัชนีค้นหาข้อหาจากข้อมูลกฎหมายทั้งหมด */
export function indexLaw(data) {
  const items = new Map();
  for (const it of data.items || []) items.set(it.id, it);
  const laws = new Map();
  for (const l of data.laws || []) laws.set(l.id, l);
  return { items, laws };
}

export function chargeItem(idx, ch) { return ch.itemId ? idx.items.get(ch.itemId) : null; }

/** ข้อความ "บทมาตรา" เช่น "ประมวลกฎหมายอาญา มาตรา 137, 172 และ 173 ประกอบ ... " */
export function chargeSectionsText(c, idx) {
  const byLaw = new Map();
  const extra = [];
  for (const ch of c.charges) {
    const it = chargeItem(idx, ch);
    if (it) {
      const law = idx.laws.get(it.lawId);
      const key = law?.name || it.lawId;
      if (!byLaw.has(key)) byLaw.set(key, []);
      byLaw.get(key).push(it.section);
    } else if (ch.customName || ch.customSection) {
      extra.push(ch.customSection || ch.customName);
    }
    for (const r of ch.related || []) extra.push(r);
  }
  const parts = [];
  for (const [law, secs] of byLaw) parts.push(`${law} มาตรา ${[...new Set(secs)].join(', ')}`);
  for (const e of [...new Set(extra)]) parts.push(e);
  return parts.join(' ประกอบ ');
}

/** ข้อหา/ฐานความผิดอย่างย่อ: คั่นแต่ละข้อหาด้วยเว้นวรรค และใส่ “และ” ปิดท้ายหน้าข้อหาสุดท้ายเท่านั้น เช่น "แจ้งความเท็จ ฟ้องเท็จ และเบิกความเท็จ" */
export function chargeNamesText(c, idx) {
  const names = [...new Set(c.charges.map((ch) => (chargeItem(idx, ch)?.name || ch.customName || '').trim()).filter(Boolean))];
  if (names.length < 2) return names[0] || '';
  return `${names.slice(0, -1).join(' ')} และ${names[names.length - 1]}`;
}

const RESERVED = new Set(['โจทก์', 'จำเลย', 'ศาล', 'มาตรา']);

/** ค่าของตัวแปรสงวน */
export function reservedValue(name, c, idx) {
  switch (name) {
    case 'โจทก์': return plaintiffs(c).length > 1 ? 'โจทก์ทั้งหมด' : 'โจทก์';
    case 'จำเลย': {
      const n = defendants(c).length;
      // จำเลยทั้งสอง/ทั้งสาม … ทั้งสิบ ตามสำนวนเอกสารศาล ; เกินสิบใช้ตัวเลข
      const W = ['', '', 'สอง', 'สาม', 'สี่', 'ห้า', 'หก', 'เจ็ด', 'แปด', 'เก้า', 'สิบ'];
      return n <= 1 ? 'จำเลย' : n <= 10 ? `จำเลยทั้ง${W[n]}` : `จำเลยทั้ง ${n}`;
    }
    case 'ศาล': return courtShort(c.court) ? `ศาล${courtShort(c.court)}` : '';
    case 'มาตรา': return chargeSectionsText(c, idx);
    default: return null;
  }
}

export function isReserved(name) { return RESERVED.has(name); }

/** แยก template ที่มี {{ตัวแปร}} ออกเป็นส่วน ๆ */
export function tokenize(text) {
  const out = [];
  const re = /\{\{\s*([^}|]+?)\s*\}\}/g;
  let last = 0, m;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push({ text: text.slice(last, m.index) });
    out.push({ v: m[1] });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ text: text.slice(last) });
  return out;
}

/** แทนตัวแปร → runs [{text, kind:'val'|'ph'|undefined}] */
export function resolveRuns(text, c, idx) {
  const runs = [];
  for (const t of tokenize(text || '')) {
    if (t.v === undefined) { runs.push({ text: t.text }); continue; }
    const rv = reservedValue(t.v, c, idx);
    if (rv !== null) { runs.push({ text: rv || `[${t.v}]`, kind: rv ? undefined : 'ph' }); continue; }
    const val = (c.vars?.[t.v] ?? '').trim();
    runs.push(val ? { text: val, kind: 'val' } : { text: `[${t.v}]`, kind: 'ph' });
  }
  return runs;
}

export function runsToText(runs) { return runs.map((r) => r.text).join(''); }

/** ตัวแปรที่ผู้ใช้ต้องกรอก (ไม่รวมตัวแปรสงวน) ตามลำดับที่ปรากฏ */
/** ข้อท้ายคำฟ้อง (ระบบต่อท้ายข้อเท็จจริงให้อัตโนมัติ ปิดได้ที่ closing.auto = false) */
export function tailFacts(c) {
  if (c.closing?.auto === false) return [];
  const pl = plaintiffs(c)[0] || {};
  const out = [];
  if (c.type !== 'civil') {
    out.push('เหตุคดีนี้เกิดที่ {{สถานที่เกิดเหตุ}} ซึ่งอยู่ในเขตอำนาจของศาลนี้');
    out.push(pl.kind === 'juristic'
      ? `โจทก์เป็นนิติบุคคล โดย ${pl.repName || 'ผู้แทนโจทก์'}${pl.repPosition ? ' ตำแหน่ง' + pl.repPosition : ''} ผู้มีอำนาจกระทำการแทน เป็นผู้เสียหายโดยตรงจากการกระทำของจำเลยดังกล่าว จึงมีอำนาจฟ้องคดีนี้ตามประมวลกฎหมายวิธีพิจารณาความอาญา มาตรา 28 (2)`
      : 'โจทก์เป็นผู้เสียหายโดยตรงจากการกระทำของจำเลยดังกล่าว จึงมีอำนาจฟ้องคดีนี้ตามประมวลกฎหมายวิธีพิจารณาความอาญา มาตรา 28 (2)');
    out.push((c.closing?.mode || 'self') === 'police'
      ? 'โจทก์ได้ร้องทุกข์ต่อพนักงานสอบสวน {{สถานีตำรวจที่ร้องทุกข์}} ไว้แล้ว แต่โจทก์ประสงค์ดำเนินคดีนี้ด้วยตนเอง จึงนำคดีมาฟ้องต่อศาลโดยตรง'
      : 'โจทก์มิได้ร้องทุกข์ต่อพนักงานสอบสวนในความผิดคดีนี้ แต่ประสงค์ดำเนินคดีด้วยตนเอง จึงนำคดีมาฟ้องต่อศาลโดยตรง');
  } else {
    out.push('มูลคดีนี้เกิดที่ {{สถานที่เกิดเหตุ}} และจำเลยมีภูมิลำเนาอยู่ในเขตอำนาจของศาลนี้ ศาลนี้จึงมีอำนาจพิจารณาพิพากษาคดี');
  }
  return out;
}

export const ITEM_LINE_RE = /^\s*ข้อ\s*[0-9๐-๙]+\s*[.)]?\s*/;          // “ข้อ ๒.” ที่ผู้ใช้พิมพ์ขึ้นต้นบรรทัดเอง
/** ข้อความ → รายการข้อ: แบ่งด้วยบรรทัดว่าง และบรรทัดที่ขึ้นต้นด้วย “ข้อ N.” (ผู้ใช้พิมพ์เลขข้อเองโดยไม่เว้นบรรทัด) — ระบบใส่เลขข้อใหม่ให้เรียงต่อเนื่อง */
export function textToItems(txt) {
  const out = [];
  for (const chunk of String(txt || '').split(/\n\s*\n/)) {
    for (const ln of chunk.split('\n')) {
      if (ITEM_LINE_RE.test(ln) || !out.length || out[out.length - 1] === null) out.push(ln);
      else out[out.length - 1] += '\n' + ln;
    }
    out.push(null); // คั่นก้อน (บรรทัดว่าง) → ก้อนถัดไปเป็นข้อใหม่
  }
  return out.filter((s) => s !== null).map((s) => s.trim()).filter(Boolean);
}

export function collectVars(c) {
  const seen = [];
  const add = (s) => {
    for (const t of tokenize(s || '')) if (t.v !== undefined && !isReserved(t.v) && !seen.includes(t.v)) seen.push(t.v);
  };
  c.facts.forEach((f) => add(f.text));
  tailFacts(c).forEach(add);
  c.prayers.forEach((f) => add(f.text));
  c.motions.forEach((m) => add(m.text));
  add(c.powers);
  add(c.answer?.text);
  APPEAL_KEYS.forEach((k) => add(c[k]?.text));
  (c.settlement?.clauses || []).forEach((f) => add(f.text));
  return seen;
}

/** วันครบกำหนดยื่นอุทธรณ์ (ISO) = หนึ่งเดือนนับแต่วันอ่านคำพิพากษา (ป.วิ.พ. มาตรา 229) — null เมื่อยังไม่ระบุวันอ่าน */
export function appealDue(readDate) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(readDate || '');
  if (!m) return null;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  const day = d.getUTCDate();
  d.setUTCMonth(d.getUTCMonth() + 1);
  if (d.getUTCDate() !== day) d.setUTCDate(0); // เดือนถัดไปสั้นกว่า (เช่น 31 ม.ค. → 28/29 ก.พ.) = วันสุดท้ายของเดือน
  return d.toISOString().slice(0, 10);
}

/** ข้อตรวจของคำแก้อุทธรณ์ ฎีกา คำแก้ฎีกา (เฉพาะฉบับที่เปิดออกในชุด): ข้อความ · ช่องที่ยังไม่กรอก · กำหนดฎีกา */
function validateAppealOthers(c, add) {
  for (const [k, n] of [['appealReply', 'คำแก้อุทธรณ์'], ['supreme', 'ฎีกา'], ['supremeReply', 'คำแก้ฎีกา']]) {
    if (!c.docs?.[k]) continue;
    const a = c[k] || {};
    if (!String(a.text || '').trim()) add('warn', `${n}: ยังไม่มีข้อความ`, 'extras');
    const miss = [...new Set(tokenize(a.text || '').filter((x) => x.v !== undefined && !isReserved(x.v) && !(c.vars?.[x.v] ?? '').trim()).map((x) => x.v))];
    if (miss.length) add('warn', `${n}: ยังมีช่องที่ยังไม่ได้กรอก ${miss.length} ช่อง: ${miss.slice(0, 6).join(', ')}${miss.length > 6 ? ' ...' : ''}`, 'extras');
    if (k === 'supreme') {
      const due = appealDue(a.readDate);
      if (!due) add('warn', 'ฎีกา: ยังไม่ระบุวันที่อ่านคำพิพากษาศาลอุทธรณ์ — ใช้นับกำหนดยื่นหนึ่งเดือน', 'extras');
      else if (due < new Date().toISOString().slice(0, 10)) add('error', `ฎีกา: พ้นกำหนดหนึ่งเดือนนับแต่วันอ่าน (ครบ ${new Date(due + 'T00:00:00').toLocaleDateString('th-TH')}) — ต้องขอขยายระยะเวลาหรือตรวจวันอ่านอีกครั้ง`, 'extras');
    }
    if (!filledStr(a.copies)) add('info', `${n}: ยังไม่ระบุจำนวนสำเนาในท้าย${n}`, 'extras');
  }
}

/** ข้อตรวจของอุทธรณ์ (เฉพาะเมื่อเปิดออกในชุดเอกสาร): ข้อความ · วันที่ · กำหนดหนึ่งเดือน */
function validateAppeal(c, add) {
  if (!c.docs?.appeal) return;
  const a = c.appeal || {};
  if (!String(a.text || '').trim()) add('warn', 'อุทธรณ์: ยังไม่มีข้อความอุทธรณ์ — เลือกแม่แบบหรือพิมพ์เอง', 'extras');
  else {
    // ช่อง {{…}} ในข้อความอุทธรณ์ที่ยังไม่กรอก (ฝั่งโจทก์นับรวมอยู่ใน collectVars แล้ว แต่ชี้ไปหน้าคำฟ้อง — แจ้งซ้ำเฉพาะของอุทธรณ์ให้ไปที่หน้านี้)
    const miss = [];
    for (const tk of tokenize(a.text)) if (tk.v !== undefined && !isReserved(tk.v) && !(c.vars?.[tk.v] ?? '').trim() && !miss.includes(tk.v)) miss.push(tk.v);
    if (miss.length) add('warn', `อุทธรณ์: ยังมีช่องที่ยังไม่ได้กรอก ${miss.length} ช่อง: ${miss.slice(0, 6).join(', ')}${miss.length > 6 ? ' ...' : ''}`, 'extras');
  }
  if (!filledStr(a.readDate)) add('warn', 'อุทธรณ์: ยังไม่ระบุวันที่อ่านคำพิพากษา/คำสั่ง — ใช้นับกำหนดยื่นหนึ่งเดือน (ป.วิ.พ. มาตรา 229)', 'extras');
  else {
    const due = appealDue(a.readDate);
    const days = Math.ceil((new Date(due + 'T00:00:00') - new Date(new Date().toISOString().slice(0, 10) + 'T00:00:00')) / 86400000);
    const dueTh = new Date(due + 'T00:00:00').toLocaleDateString('th-TH');
    if (days < 0) add('error', `อุทธรณ์: พ้นกำหนดยื่นหนึ่งเดือนนับแต่วันอ่าน (ครบ ${dueTh}) มาแล้ว ${-days} วัน — ต้องขอขยายระยะเวลาหรือตรวจวันอ่านอีกครั้ง`, 'extras');
    else if (days <= 7) add('warn', `อุทธรณ์: เหลือเวลายื่นอีก ${days} วัน (ครบ ${dueTh}) ตาม ป.วิ.พ. มาตรา 229`, 'extras');
    else add('info', `อุทธรณ์: ต้องยื่นภายใน ${dueTh} (เหลือ ${days} วัน) ตาม ป.วิ.พ. มาตรา 229`, 'extras');
  }
  if (!filledStr(a.copies)) add('info', 'อุทธรณ์: ยังไม่ระบุจำนวนสำเนาอุทธรณ์ในท้ายอุทธรณ์ (แบบ ๓๓)', 'extras');
}

/** รายการตรวจความครบถ้วนก่อนออกเอกสาร: [{level:'error'|'warn'|'info', msg, tab}] */
export function validateCase(c, idx) {
  const out = [];
  const add = (level, msg, tab) => out.push({ level, msg, tab });
  const pl = plaintiffs(c), df = defendants(c);
  if (sideOf(c) === 'defendant') {
    // ฝั่งจำเลย: ตรวจเฉพาะข้อมูลที่ใช้ในเอกสารของจำเลย (ไม่มีข้อหา/ข้อเท็จจริง/คำขอ/เลขประชาชนโจทก์/การส่งหมาย)
    if (!c.court) add('error', 'ยังไม่ได้ระบุศาล', 'case');
    if (!pl.length || !df.length || ![...pl, ...df].every((p) => partyName(p))) add('error', `ยังไม่ได้ระบุชื่อ${roleWord(c, 'plaintiff')}/${roleWord(c, 'defendant') || 'คู่ความ'}`, 'parties');
    if (!filledStr(c.caseNoBlack)) add('warn', 'ยังไม่ได้ระบุเลขคดีดำ — เอกสารจะเว้นจุดไข่ปลาให้เขียนเติม', 'case');
    if (!filledStr(c.receivedDate)) add('warn', 'ยังไม่ได้ระบุวันที่รับฟ้อง', 'case');
    const unnamed = (c.witnesses || []).filter((w) => !wFilled(w.name));
    if (unnamed.length) add('warn', `มีพยาน ${unnamed.length} รายการที่ยังไม่ระบุชื่อ/รายการ — ยังไม่อยู่ในบัญชีพยานและไม่มีหมายเรียก`, 'witness');
    for (const g of witnessSummonsPlan(c)) {
      for (const r of g.rows) {
        const lbl = `${WITNESS_KINDS[witnessKind(r.w)]}ลำดับที่ ${r.no} (${r.w.name.trim()})`;
        if (g.kind === 'person' && !witnessAddrText(r.w)) add('warn', `${lbl}: ยังไม่ระบุที่อยู่ — หมายเรียกจะเว้นที่อยู่ไว้ให้เขียนเติมเอง`, 'witness');
        if (g.kind === 'item' && !wFilled(r.w.holder) && !witnessAddrText(r.w)) add('warn', `${lbl}: ยังไม่ระบุผู้ครอบครอง/ที่อยู่ — หมายเรียกจะเว้นไว้ให้เขียนเติมเอง`, 'witness');
      }
    }
    validateAppeal(c, add); validateAppealOthers(c, add);
    return out;
  }
  if (!c.court) add('error', 'ยังไม่ได้เลือกศาล', 'case');
  if (!pl.length) add('error', `ยังไม่มี${roleWord(c, 'plaintiff')}`, 'parties');
  if (!df.length && !singleSided(c)) add('error', `ยังไม่มี${roleWord(c, 'defendant')}`, 'parties');
  for (const p of c.parties) {
    if (p.role === 'defendant' && singleSided(c) && !String(p.title || '').trim() && !partyName(p)) continue; // คดีฝ่ายเดียว: การ์ดฝ่ายที่สองที่ว่างไว้ไม่ใช้
    const lbl = partyLabel(c, p);
    if (!partyName(p)) add('error', `${lbl}: ยังไม่ได้กรอกชื่อ`, 'parties');
    if (p.role === 'plaintiff' && p.kind === 'person' && !p.idCard) add('warn', `${lbl}: ไม่ได้ระบุเลขประจำตัวประชาชน`, 'parties');
    if (lbl === 'ผู้ตาย' || String(p.title || '').trim() === 'ผู้ตาย') continue; // ผู้ตาย (เจ้ามรดก) ระบุชื่อพอ
    if (!p.address.province && !p.address.no) add('warn', `${lbl}: ยังไม่ได้ระบุที่อยู่/ภูมิลำเนา`, 'parties');
  }
  if (c.type === 'criminal' && !c.charges.length) add('error', 'ยังไม่ได้เลือกข้อหา/ฐานความผิด', 'charges');
  if (c.type === 'civil' && !c.civilCause && !c.charges.length) add('warn', 'ยังไม่ได้ระบุมูลคดีแพ่ง', 'charges');
  if (!c.facts.some((f) => (f.text || '').trim())) add('error', 'ยังไม่มีข้อเท็จจริงในคำฟ้อง', 'facts');
  if (!c.prayers.some((f) => (f.text || '').trim())) add('warn', 'ยังไม่มีคำขอท้ายฟ้อง', 'prayer');
  if (c.type === 'civil' && !(toNum(c.amount.baht) > 0)) add('warn', 'คดีแพ่ง: ยังไม่ได้ระบุทุนทรัพย์ (ใช้คำนวณค่าขึ้นศาล)', 'case');
  const missing = collectVars(c).filter((v) => !(c.vars?.[v] ?? '').trim());
  if (missing.length) add('warn', `ยังมีช่องข้อมูลที่ยังไม่ได้กรอก ${missing.length} ช่อง: ${missing.slice(0, 6).join(', ')}${missing.length > 6 ? ' ...' : ''}`, 'facts');
  // ความผิดต่อส่วนตัว: ร้องทุกข์/ฟ้องภายใน 3 เดือน (ป.อ. ม.96)
  if (c.type === 'criminal') {
    const priv = c.charges.map((ch) => chargeItem(idx, ch)).filter((it) => it?.privateOffence);
    if (priv.length) {
      if (!c.knownDate) add('warn', `มีความผิดต่อส่วนตัว (${priv.map((i) => i.name).join(', ')}) — ควรระบุ "วันที่รู้เรื่องความผิดและรู้ตัวผู้กระทำ" เพื่อตรวจกำหนด 3 เดือนตาม ป.อ. มาตรา 96`, 'case');
      else {
        const known = new Date(c.knownDate + 'T00:00:00');
        const due = new Date(known); due.setMonth(due.getMonth() + 3);
        const days = Math.ceil((due - new Date()) / 86400000);
        if (days < 0) add('error', `ความผิดต่อส่วนตัว: เกินกำหนด 3 เดือนตาม ป.อ. มาตรา 96 มาแล้ว ${-days} วัน (ครบ ${due.toLocaleDateString('th-TH')}) — คดีขาดอายุความร้องทุกข์`, 'case');
        else if (days <= 14) add('warn', `ความผิดต่อส่วนตัว: เหลือเวลาอีก ${days} วัน (ครบ ${due.toLocaleDateString('th-TH')}) ตาม ป.อ. มาตรา 96`, 'case');
        else add('info', `ความผิดต่อส่วนตัว: ต้องฟ้องภายใน 3 เดือน (ครบ ${due.toLocaleDateString('th-TH')}, เหลือ ${days} วัน)`, 'case');
      }
    }
    const unverified = c.charges.map((ch) => chargeItem(idx, ch)).filter((it) => it && it.verified === false);
    if (unverified.length) add('info', `ข้อมูลมาตราที่ยังไม่ผ่านการตรวจกับแหล่งทางการ: ${unverified.map((i) => i.name).join(', ')} — ตรวจสอบก่อนยื่น`, 'charges');
  }
  for (const p of c.parties) {
    if (p.kind !== 'juristic' && String(p.idCard || '').trim() && !validCitizenId(p.idCard)) add('error', `เลขประจำตัวประชาชนของ${partyLabel(c, p)} (${partyName(p) || 'ยังไม่ระบุชื่อ'}) ไม่ถูกต้อง`, 'parties');
  }
  if (c.counsel?.enabled && String(c.counsel.idCard || '').trim() && !validCitizenId(c.counsel.idCard)) add('error', 'เลขประจำตัวประชาชนของทนายความไม่ถูกต้อง', 'counsel');
  if (c.docs.attorney && !c.counsel.enabled) add('warn', 'เลือกออกใบแต่งทนายความ แต่ยังไม่ได้กรอกข้อมูลทนายความ', 'counsel');
  validateAppeal(c, add); validateAppealOthers(c, add);
  // พยาน: หมายเรียกที่ระบบสร้างให้ต้องมีชื่อ/ที่อยู่ — เป็นข้อควรตรวจ ไม่ขวางการออกเอกสาร
  const unnamedW = (c.witnesses || []).filter((w) => !wFilled(w.name));
  if (unnamedW.length) add('warn', `มีพยาน ${unnamedW.length} รายการที่ยังไม่ระบุชื่อ/รายการ — ยังไม่อยู่ในบัญชีพยานและไม่มีหมายเรียก`, 'witness');
  for (const g of witnessSummonsPlan(c)) {
    for (const r of g.rows) {
      const lbl = `${WITNESS_KINDS[witnessKind(r.w)]}ลำดับที่ ${r.no} (${r.w.name.trim()})`;
      if (g.kind === 'person' && !witnessAddrText(r.w)) add('warn', `${lbl}: ยังไม่ระบุที่อยู่ — หมายเรียกจะเว้นที่อยู่ไว้ให้เขียนเติมเอง`, 'witness');
      if (g.kind === 'item' && !wFilled(r.w.holder) && !witnessAddrText(r.w)) add('warn', `${lbl}: ยังไม่ระบุผู้ครอบครอง/ที่อยู่ — หมายเรียกจะเว้นไว้ให้เขียนเติมเอง`, 'witness');
    }
  }
  // เลขคดีไม่บังคับและไม่เตือน: ใส่เมื่อไรก็แค่เติมลงช่องหัวเอกสาร ไม่ใส่ก็เว้นจุดไข่ปลาไว้ให้เขียนเติม
  const nW = witnessSummonsPlan(c).length;
  if (nW && !c.hearing?.date) add('info', `หมายเรียกพยาน ${nW} ฉบับจะเว้นวัน-เวลานัดไว้ให้เขียนเติม (ยังไม่ระบุวันนัด)`, 'case');
  return out;
}

/** ชื่อคดีที่แสดงในรายการ/หัวหน้า: ใช้ "หมายเลขคำฟ้อง" แทนชื่อคู่ความ (ไม่เปิดเผยชื่อบุคคลบนหน้ารวม)
 *  = เลขคดีดำ/แดงที่ศาลให้ (ถ้ามี) ไม่เช่นนั้นเลขอ้างอิงของระบบ (อักษร 8 ตัวแรกของรหัสคดี) */
export function caseLabel(c) {
  const p = caseNoParts(c);
  const withYr = (n, yr) => (yr && !n.includes('/') ? `${n}/${yr}` : n);
  if (p.black) return `คดีหมายเลขดำที่ ${withYr(p.black, p.yearBlack)}`;
  if (p.red) return `คดีหมายเลขแดงที่ ${withYr(p.red, p.yearRed)}`;
  return `คำฟ้อง ${String(c?.id || '').slice(0, 8).toUpperCase() || '—'}`;
}

const filledStr = (v) => String(v ?? '').trim();

/** คดีที่ศาลให้เลขคดีดำหรือแดงแล้ว (ใส่ในหน้า “ข้อมูลคดี”) — ใช้เป็นป้ายสถานะ/ลำดับเอกสารเท่านั้น ไม่ใช้บล็อกหรือเตือนการออกเอกสาร */
export function isFiled(c) { return !!(filledStr(c?.caseNoBlack) || filledStr(c?.caseNoRed)); }

/**
 * เลขคดีสำหรับพิมพ์บนหัวเอกสาร: { black, yearBlack, red, yearRed } — เลขดำและเลขแดงมี “ปี” ของตัวเองแยกกัน
 * รับทั้งแบบแยกช่อง (เลข + ปี) และแบบพิมพ์รวมในช่องเลข เช่น “อ.123/2569” → black “อ.123”, yearBlack “2569” (ถ้าช่องปีของเลขนั้นว่าง)
 * ข้อมูลเก่าที่มีปีช่องเดียว (caseYear) ใช้เป็นปีของเลขที่มีอยู่ (เลขที่ไม่มีค่า = ไม่มีปี)
 */
export function splitCaseNo(v) {
  const s = filledStr(v), m = /^(.*?)\s*\/\s*([0-9๐-๙]{2,4})$/.exec(s);
  return m ? [m[1].trim(), m[2]] : [s, ''];
}
export function caseNoParts(c) {
  const legacy = filledStr(c?.caseYear);
  const one = (no, yr) => {
    const [n, typed] = splitCaseNo(no);
    return [n, n ? (filledStr(yr) || typed || legacy) : filledStr(yr)];
  };
  const [black, yearBlack] = one(c?.caseNoBlack, c?.caseYearBlack), [red, yearRed] = one(c?.caseNoRed, c?.caseYearRed);
  return { black, yearBlack, red, yearRed };
}

/** โหลดคดีเก่า: ปีช่องเดียว (caseYear) → แยกเป็น caseYearBlack / caseYearRed ตามเลขที่มีอยู่ แล้วเลิกเขียน caseYear ; คืนคดีเดิม (แก้ในที่) */
export function migrateCaseYears(c) {
  if (!c || typeof c !== 'object') return c;
  const legacy = filledStr(c.caseYear);
  c.caseYearBlack = filledStr(c.caseYearBlack);
  c.caseYearRed = filledStr(c.caseYearRed);
  if (legacy) {
    if (!c.caseYearBlack && filledStr(c.caseNoBlack)) c.caseYearBlack = legacy;
    if (!c.caseYearRed && filledStr(c.caseNoRed)) c.caseYearRed = legacy;
  }
  delete c.caseYear;
  return c;
}

/** ป้ายสั้น “ดำ ๑๒๓/๖๙” สำหรับป้ายสถานะ (ดำก่อน ถ้าไม่มีใช้แดง) — ว่าง = ยังไม่ได้ใส่เลขคดี */
export function filedNoText(c) {
  const { black, yearBlack, red, yearRed } = caseNoParts(c);
  const n = black || red, year = black ? yearBlack : yearRed;
  return n ? `${black ? 'ดำ' : 'แดง'} ${n}${year ? '/' + year : ''}` : '';
}

/** ป้ายสถานะ “ฟ้องแล้ว” (ฝั่งจำเลย “มีเลขคดี”) — ป้ายสั้น ไม่พ่วงเลขคดี (เลขคดีมีบนแถบบน/การ์ดเลขคดีอยู่แล้ว) ; ว่าง = ยังไม่ได้ใส่เลขคดี */
export function filedBadge(c) {
  if (!filedNoText(c)) return '';
  return sideOf(c) === 'defendant' ? 'มีเลขคดี' : 'ฟ้องแล้ว'; // ฝั่งจำเลยไม่ได้เป็นผู้ฟ้อง
}

/**
 * ข้อมูลย่อของคดีสำหรับการ์ดในหน้ารายการ (ทั้งโหมดไฟล์ในเครื่องและ Supabase ใช้ฟังก์ชันเดียวกัน)
 * ชื่อโจทก์/จำเลย = คนแรกที่ระบุชื่อ + จำนวนคนที่เหลือ
 */
export function caseListInfo(c) {
  const side = (role) => {
    const list = (c?.parties || []).filter((p) => p.role === role);
    // ต้องมีชื่อจริง (ไม่นับคำนำหน้าอย่างเดียว เช่น “นาย”)
    const named = (p) => (p.kind === 'juristic' ? !!(p.name || '').trim() : !!((p.first || '').trim() || (p.last || '').trim()));
    return { name: list.filter(named).map(partyName).find(Boolean) || '', more: Math.max(0, list.length - 1) };
  };
  const pl = side('plaintiff'), df = side('defendant');
  const no = caseNoParts(c);
  return {
    caseNoBlack: filledStr(c?.caseNoBlack), caseYearBlack: no.yearBlack, caseNoRed: filledStr(c?.caseNoRed), caseYearRed: no.yearRed, filed: isFiled(c),
    plName: pl.name, plMore: pl.more, dfName: df.name, dfMore: df.more,
  };
}
/** ค่านำหมาย/ปิดหมาย: จำเลยหลายคน = บวกค่านำหมายของจำเลยแต่ละคน (ไม่ให้แก้ยอดรวมเอง) — unit = อัตราต่อจำเลย 1 คน */
// วิธีส่งหมาย (service.deliver): ems = ไปรษณีย์ตอบรับด่วนพิเศษ คิดตายตัว 80 บาท/จำเลย 1 คน · officer = ส่งโดยเจ้าพนักงานตามอัตราของศาลปลายทาง (ไม่ระบุตัวเลข) · self = โจทก์/อัยการจัดการส่งเอง ไม่มีค่านำหมายในส่วนนี้
export const SERVICE_DELIVER = { ems: 'ไปรษณีย์ตอบรับด่วนพิเศษ', officer: 'ส่งโดยเจ้าพนักงาน', self: 'โจทก์/อัยการจัดการส่งเอง', email: 'ไปรษณีย์อิเล็กทรอนิกส์' };
export const EMS_FEE = 80;
export const DELIVER_LABEL = { ems: 'ไปรษณีย์ตอบรับด่วนพิเศษ', officer: 'เจ้าพนักงานศาล', self: 'ส่งเอง', email: 'ไปรษณีย์อิเล็กทรอนิกส์' };
// email = ส่งหมายเรียกและสำเนาคำฟ้องทางไปรษณีย์อิเล็กทรอนิกส์ (อีเมลของจำเลย party.email) ไม่มีค่านำหมาย
const validDeliver = (v) => (v === 'officer' || v === 'self' || v === 'email' ? v : v === 'ems' ? 'ems' : '');
/** วิธีส่งหมายของจำเลยแต่ละคน (party.deliver) — ไม่ได้เลือกเฉพาะคนให้ใช้ค่ารวมเดิม service.deliver (ไม่มี = ไปรษณีย์) ; ไปรษณีย์/ส่งเอง = ต้องมีผู้ลงชื่อรับ ปิดหมายไม่ได้ (ส่งเองต้องนำหางหมายคืนศาล) · เจ้าพนักงานศาล = ถ้าไม่มีผู้รับโดยชอบขอปิดหมายได้ */
export const partyDeliver = (c, d) => validDeliver(d?.deliver) || validDeliver(c?.service?.deliver) || 'ems';
/** ค่านำหมายเจ้าพนักงาน (อัตราศาลปลายทาง) ที่บันทึกไว้ในคู่ความ/พยาน (officerFee) — ตัวเลขจำกัดและไม่ติดลบ = ทราบอัตรา · ว่าง/ไม่ใช่ตัวเลข = null */
export const officerFeeOf = (x) => {
  const v = x?.officerFee;
  if (v === '' || v == null || typeof v === 'boolean') return null;
  const n = Number(String(v).replace(/,/g, ''));
  return Number.isFinite(n) && n >= 0 ? n : null;
};
export function serviceFeeInfo(c) {
  const df = defendants(c), n = Math.max(1, df.length);
  const per = (df.length ? df : [null]).map((d) => {
    const method = partyDeliver(c, d);
    const of = method === 'officer' ? officerFeeOf(d) : null;
    return { party: d, method, fee: method === 'ems' ? EMS_FEE : of ?? 0, known: method !== 'officer' || of !== null, unknown: method === 'officer' && of === null, court: method === 'officer' ? String(d?.officerCourt || '') : '' };
  });
  const total = per.reduce((a, r) => a + r.fee, 0);
  const kinds = [...new Set(per.map((r) => r.method))];
  const offs = per.filter((r) => r.method === 'officer');
  return { n, unit: EMS_FEE, total, multi: n > 1, deliver: kinds.length === 1 ? kinds[0] : 'mixed', per, nEmail: per.filter((r) => r.method === 'email').length, nEms: per.filter((r) => r.method === 'ems').length, nOfficer: offs.length, officerTotal: offs.reduce((a, r) => a + r.fee, 0), emsTotal: per.filter((r) => r.method === 'ems').length * EMS_FEE, unknownOfficer: offs.some((r) => r.unknown) };
}
/** วิธีส่งหมายที่แนะนำของจำเลย — ส่งข้ามเขต (service.mode มี 'cross') และจำเลยอยู่นอกเขตศาล (จาก serviceAdvice) = 'officer' (อัตราศาลปลายทาง) ไม่งั้น 'ems' ; ใช้แนะนำเท่านั้น ไม่เขียนทับค่าที่ผู้ใช้เลือก */
export function suggestDeliver(c, d, adv) {
  const mode = c?.service?.mode || '';
  if (!mode.includes('cross')) return 'ems';
  const row = (adv?.rows || []).find((r) => r.party === d);
  return row && row.known && !row.inside ? 'officer' : 'ems';
}

export function caseTitle(c) {
  return caseLabel(c);
}

/**
 * วิเคราะห์การส่งหมายจากภูมิลำเนาจำเลยเทียบกับศาลที่ฟ้อง (ใช้ข้อมูลเขตอำนาจทางการรายอำเภอ/เขต)
 *  - จำเลยอยู่ในเขตศาลที่ฟ้อง → status 'same'  → ปิดหมายอย่างเดียว (mode 'post')
 *  - จำเลยอยู่เขตศาลอื่น       → status 'outside' → ฟ้องศาลหนึ่ง ส่งหมายผ่านอีกศาล (mode 'cross-post') court = ศาลปลายทาง
 *  - ไม่มีข้อมูลพอ             → status 'unknown'
 */
/** ชื่อศาลตามเว็บ coj ที่ในระบบแยกเป็นศาลแพ่ง/ศาลอาญาประจำเขต (กรุงเทพ: ตลิ่งชัน พระโขนง มีนบุรี) */
export const courtAlias = (name, crim) => String(name || '').replace(/^ศาลจังหวัด(ตลิ่งชัน|พระโขนง|มีนบุรี)$/, (_, x) => (crim ? 'ศาลอาญา' : 'ศาลแพ่ง') + x);

export function serviceAdvice(c, data) {
  const J = data?.jurisdiction?.provinces;
  const df = defendants(c);
  if (!J || !c.court || !df.length) return { status: 'unknown', rows: [] };
  const crim = c.type !== 'civil';
  const rows = df.map((d) => {
    const a = d.address || {};
    const jp = J[a.province];
    const resolved = resolveDistrictCourts(jp, a.district, a.sub);
    if (resolved.split) return { party: d, known: false, split: true };
    const list = resolved.courts;
    if (!list) return { party: d, known: false };
    const firsts = list.filter((x) => x.type === 'first');
    const inside = firsts.some((x) => courtAlias(x.name, crim) === c.court);
    const prefer = firsts.find((x) => !x.magistrate && (x.scope === 'both' || x.scope === (crim ? 'criminal' : 'civil'))) || firsts[0];
    return { party: d, known: true, inside, dest: inside ? c.court : courtAlias(prefer?.name, crim) || '', courts: firsts.map((x) => courtAlias(x.name, crim)) };
  });
  const known = rows.filter((r) => r.known);
  if (!known.length) return { status: 'unknown', rows };
  const out = known.filter((r) => !r.inside);
  if (!out.length) return { status: 'same', rows, mode: 'post', court: '' };
  const dests = [...new Set(out.map((r) => r.dest).filter(Boolean))];
  return { status: 'outside', rows, mode: 'cross-post', court: dests.length === 1 ? dests[0] : dests.join(' และ ') };
}

/** ตั้ง service.mode/court อัตโนมัติ (เมื่อเปิด auto) — คืน true ถ้ามีการเปลี่ยนค่า */
export function applyServiceAuto(c, data) {
  const sv = c.service;
  if (!sv || sv.auto === false) return false;
  const a = serviceAdvice(c, data);
  if (a.status === 'unknown') return false;
  let changed = false;
  if (sv.mode !== a.mode) { sv.mode = a.mode; changed = true; }
  const court = a.status === 'outside' ? a.court : '';
  if ((sv.court || '') !== court) { sv.court = court; changed = true; }
  return changed;
}
