// ตัวสร้างเอกสารยื่นศาลจากข้อมูลคดี → "blocks" กลาง
// แล้วให้ render-html (พรีวิว/พิมพ์ PDF) และ render-docx (ไฟล์ Word) แปลงต่อ จึงแก้เนื้อหาที่เดียวได้ผลทั้งสองแบบ
import { ft, defaultFormText, setFormTextOverrides } from './formtext.js';
import { buildLetterDocs } from './letter-docs.js';
import {
  thaiDigitsDoc, toNum, longDate, isoToThaiLong, formatCitizenId, toArabicDigits, addressText, isBkk, courtShort, THAI_MONTHS,
} from './thai.js';
import {
  indexLaw, plaintiffs, defendants, partyLabel, partyName, groupName, cleanRoleNo, withRoleNo, roleTakesNo, roleWord, singleSided, chargeSectionsText, chargeNamesText,
  resolveRuns, runsToText, chargeItem, reservedValue, tailFacts, serviceFeeInfo, officerFeeOf, partyDeliver,
  witnessList, witnessRounds, witnessSummonsPlan, witnessAddr, witnessHasAddr, witnessAddrText, witnessWantsSummons, witnessKind, isItemWitness, witnessWho, witnessDeliver,
  caseNoParts, caseKindLabel, MANDATE_ACTS, normMandate, counselOffice, ITEM_LINE_RE, textToItems,
} from './model.js';
import { textEm, splitYear25, formRowLayout, LAYOUT_DEFAULTS } from './layout.js';
import { amendmentsOf, amendedView, originalView, amendMotionOf, amendTitle, fillAmendMotion } from './amend.js';
import { parseFiler, filerStatusLabel, filerMatchesPartySide, filerOpeningParts, filerFullName, formatFilerPhone, emptyFilerAddress, DEFENDANT_SELF_COMPOSER, TYPIST_TITLE_ROLES, matchFilerPerson, fillFilerFrom } from './petition-filer.js';

// ---------- runs ----------
const t = (text, extra = {}) => ({ text, ...extra });
const val = (text) => (text ? { text, kind: 'val' } : null);
const dots = (len = 24) => ({ text: '', kind: 'dots', len });
const bold = (text) => ({ text, b: true });
/** ป้ายเลขข้อ “ข้อ N.” — ตัวหนา ไม่ขีดเส้นใต้ทุกข้อ (ทั้งคำฟ้อง/คำร้อง/คำให้การ) ; ตัวเนื้อความไม่ขีดเส้นใต้เช่นกัน */
const itemLabel = (no) => ({ text: `ข้อ ${no}.`, b: true });

/** ความยาวเส้นจุดของช่องที่ไม่ได้กรอก (ช่องอื่น = 12) */
const BLANK_LEN = { 'หมู่ที่': 5, 'อายุ': 5, 'อยู่บ้านเลขที่': 8, 'สำนักงานตั้งอยู่เลขที่': 8, 'รหัสไปรษณีย์': 7, 'เชื้อชาติ': 7, 'สัญชาติ': 7, 'ไปรษณีย์อิเล็กทรอนิกส์': 18 };
/** [label, value, optional] ... → runs; dash=true: ช่องที่ว่างแสดงเป็น "-" (ที่อยู่ในหมาย) ; dash='blank': เว้นเส้นจุดให้เขียนเอง (ช่อง optional ถ้าว่างข้ามไป) */
function fields(pairs, sep = ' ', dash = false) {
  const runs = [];
  for (const [label, value, optional] of pairs) {
    const has = !(value === undefined || value === null || String(value).trim() === '');
    if (!has && (!dash || optional)) continue;
    if (runs.length) runs.push(t(sep));
    if (label) runs.push(t(label + ' '));
    if (!has && dash === 'blank') runs.push(dots(BLANK_LEN[label] || 12), ...(label === 'อายุ' ? [t(' ปี')] : []));
    else runs.push(val(has ? String(value) : '-'));
  }
  return runs;
}

/** ลำดับช่องที่อยู่ตามแบบพิมพ์ศาล: บ้านเลขที่ หมู่ที่ ถนน ตรอก/ซอย ตำบล/แขวง อำเภอ/เขต จังหวัด รหัสไปรษณีย์ */
function addrPairs(a = {}) {
  const bkk = isBkk(a.province);
  return [
    ['อยู่บ้านเลขที่', a.no], ['หมู่ที่', a.moo], ['อาคาร', a.building, true],
    ['ถนน', a.road], ['ตรอก/ซอย', a.soi],
    [bkk ? 'แขวง' : 'ตำบล', a.sub], [bkk ? 'เขต' : 'อำเภอ', a.district],
    ['จังหวัด', a.province], ['รหัสไปรษณีย์', a.zip],
  ];
}

/**
 * ข้อความบรรยายตัวบุคคลตามแบบพิมพ์ศาล (ช่องที่ไม่ได้กรอกเว้นเส้นจุดให้เขียน ไม่มีข้อมูล = กรอก "-" เอง)
 * ใช้กับเอกสารที่บรรยายเป็นย่อหน้า (เอกสารแนบท้าย ใบมอบอำนาจ คำให้การ) — คำฟ้อง/คำร้องใช้ personRows
 */
/** ชื่อแบบย่อในคำขึ้นต้น/บรรทัดผู้เรียงพิมพ์: “นาย ก โดย นาง ข ผู้แทนโดยชอบธรรม” → “นาย กฯ” */
const shortName = (s) => (typeof s === 'string' ? s.replace(/\s+โดย\s*\S.*$/, 'ฯ') : s);

function personRuns(p, label) {
  const nameRuns = [val(shortName(partyName(p)))];
  const lbl = label ? [t(' ' + label)] : [];
  if (p.kind === 'juristic') {
    return [
      ...nameRuns,
      ...(p.repName ? [t(' โดย '), val(p.repName), t(' ' + (p.repPosition || 'ผู้มีอำนาจกระทำการแทน'))] : []),
      ...lbl, t(' '),
      ...fields([['เลขทะเบียนนิติบุคคล', p.regNo], ...addrPairs(p.address).map(([l, v, op]) => [l === 'อยู่บ้านเลขที่' ? 'สำนักงานตั้งอยู่เลขที่' : l, v, op]),
        ['โทรศัพท์', p.phone], ['โทรสาร', p.fax], ['ไปรษณีย์อิเล็กทรอนิกส์', p.email]], ' ', 'blank'),
    ];
  }
  return [
    ...nameRuns, ...lbl, t(' เลขประจำตัวประชาชน '), p.idCard ? val(formatCitizenId(p.idCard)) : dots(20), t(' '),
    ...fields([
      ['เชื้อชาติ', p.ethnicity], ['สัญชาติ', p.nationality], ['อาชีพ', p.occupation],
      ['อายุ', p.age ? p.age + ' ปี' : ''],
      ...addrPairs(p.address),
      ['โทรศัพท์', p.phone], ['โทรสาร', p.fax], ['ไปรษณีย์อิเล็กทรอนิกส์', p.email],
    ], ' ', 'blank'),
  ];
}

/** รายละเอียดคู่ความแบบช่องตำแหน่งคงที่ตามแบบพิมพ์ศาล (คำฟ้อง/คำร้อง): แถวละบล็อก formrow — w = ความกว้างช่อง (มม. บนเนื้อที่ 167 มม.) 0 = ที่เหลือ ; ทุกแถวตำแหน่งเดิมเสมอไม่ว่าข้อมูลสั้นหรือยาว
 *  o.complaint = แบบ ๔ คำฟ้อง (ป้ายโจทก์/จำเลยหลังช่องเลขบัตร) ; ไม่ตั้ง = แบบ ๗ คำร้อง/คำแถลง/คำขอ (ฐานะต่อท้ายชื่อ เลขบัตรแถวเดี่ยว)
 *  o.answer = แบบ ๑๑ คำให้การจำเลย (ฐานะชิดขอบขวาท้ายเส้นจุดของชื่อ และเรียงช่องตามแบบ ๑๑)
 *  ทุกช่องที่ไม่ได้กรอกเว้นเป็นเส้นให้เขียน (ไม่มีข้อมูล = กรอก "-" เอง) */
function personRows(p, role, o = {}) {
  const a = p.address || {};
  const name = o.name ?? shortName(partyName(p));
  const named = !!String(name || '').trim() && String(name).trim() !== String(p.prefix || '').trim(); // มีแต่คำนำหน้า = ยังไม่ได้กรอกชื่อ
  const v = (x) => String(x ?? '').trim();
  const row = (cells, x = {}) => ({ t: 'formrow', cells, ...x });
  const afterName = role && (!o.complaint || String(role).length > 8); // ฐานะยาวไม่แทรกหลังช่องเลขบัตร
  const road = { label: 'ถนน', value: v(a.road), w: 0 };
  const born = /^\d{4}-\d{2}-\d{2}/.test(p.birth || '') ? { y: +p.birth.slice(0, 4), m: +p.birth.slice(5, 7), d: +p.birth.slice(8, 10) } : null;
  const roleCell = role && !afterName ? [{ label: role, w: 15, plain: true }] : [];
  const rows = [row([{ label: o.lead || 'ข้าพเจ้า', value: [named ? name : '', o.suffix].filter(Boolean).join(' '), w: 0, left: true, ...(afterName ? (named && !o.answer ? { tail: role } : { after: role }) : {}) }], o.indent ? { indent: o.indent } : {})];
  if (p.kind === 'juristic') {
    if (p.repName) rows.push(row([{ label: 'โดย', value: `${p.repName} ${p.repPosition || 'ผู้มีอำนาจกระทำการแทน'}`, w: 0, left: true }]));
    rows.push(row([{ label: 'เลขทะเบียนนิติบุคคล', value: v(p.regNo), w: 0 }, ...roleCell]));
    rows.push(row([{ label: 'สำนักงานตั้งอยู่เลขที่', value: v(a.no), w: 0 }, { label: 'หมู่ที่', value: v(a.moo), w: 45 }]));
  } else if (o.answer) {
    rows.push(
      row([{ label: 'เลขประจำตัวประชาชน', id: String(p.idCard || ''), w: 112 }, { label: 'เชื้อชาติ', value: v(p.ethnicity), w: 0 }]),
      row([{ label: 'สัญชาติ', value: v(p.nationality), w: 31 }, { label: 'อาชีพ', value: v(p.occupation), w: 39 }, { label: 'เกิดวันที่', value: v(born?.d), w: 23 }, { label: 'เดือน', value: v(born && THAI_MONTHS[born.m - 1]), w: 29 }, { label: 'พ.ศ.', value: v(born && String(born.y + 543)), w: 23 }, { label: 'อายุ', value: v(p.age), after: 'ปี', w: 0 }]),
      row([{ label: 'อยู่บ้านเลขที่', value: v(a.no), w: 48 }, { label: 'หมู่ที่', value: v(a.moo), w: 23 }, { ...road, w: 48 }, { label: 'ตรอก/ซอย', value: v(a.soi), w: 0 }]),
    );
    if (String(a.building || '').trim()) rows.push(row([{ label: 'อาคาร', value: a.building, w: 0 }]));
    rows.push(
      row([{ label: 'ตำบล/แขวง', value: v(a.sub), w: 59 }, { label: 'อำเภอ/เขต', value: v(a.district), w: 57 }, { label: 'จังหวัด', value: v(a.province), w: 0 }]),
      row([{ label: 'รหัสไปรษณีย์', value: v(a.zip), w: 45 }, { label: 'โทรศัพท์', value: v(p.phone), w: 60 }, { label: 'โทรสาร', value: v(p.fax), w: 0 }]),
      row([{ label: 'ไปรษณีย์อิเล็กทรอนิกส์', value: v(p.email), w: 112 }, { label: '', w: 0, plain: true }]),
    );
    return rows;
  } else if (!o.complaint) {
    rows.push(
      row([{ label: 'เลขประจำตัวประชาชน', id: String(p.idCard || ''), w: 0 }]),
      row([{ label: 'เชื้อชาติ', value: v(p.ethnicity), w: 45 }, { label: 'สัญชาติ', value: v(p.nationality), w: 45 }, { label: 'อาชีพ', value: v(p.occupation), w: 0 }]), // เชื้อชาติขึ้นบรรทัดใหม่ ใต้ช่องเลขบัตร (ตามที่ผู้ใช้กำหนด)
      row([{ label: 'เกิดวันที่', value: v(born?.d), w: 24 }, { label: 'เดือน', value: v(born && THAI_MONTHS[born.m - 1]), w: 36 }, { label: 'พ.ศ.', value: v(born && String(born.y + 543)), w: 25 }, { label: 'อายุ', value: v(p.age), after: 'ปี', w: 25 }, { label: 'อยู่บ้านเลขที่', value: v(a.no), w: 0 }]),
      row([{ label: 'หมู่ที่', value: v(a.moo), w: 28 }, road, { label: 'ตรอก/ซอย', value: v(a.soi), w: 65 }]),
    );
  } else {
    rows.push(row([{ label: 'เลขประจำตัวประชาชน', id: String(p.idCard || ''), w: 109 }, ...roleCell, { label: 'เชื้อชาติ', value: v(p.ethnicity), w: 0 }]));
    rows.push(row([{ label: 'สัญชาติ', value: v(p.nationality), w: 32 }, { label: 'อาชีพ', value: v(p.occupation), w: 46 }, { label: 'อายุ', value: v(p.age), after: 'ปี', w: 23 }, { label: 'อยู่บ้านเลขที่', value: v(a.no), w: 45 }, { label: 'หมู่ที่', value: v(a.moo), w: 0 }]));
  }
  const roadDone = !o.complaint && p.kind !== 'juristic';
  if (String(a.building || '').trim()) rows.push(row([{ label: 'อาคาร', value: a.building, w: 0 }]));
  rows.push(
    row([...(roadDone ? [] : [{ ...road, w: 40 }, { label: 'ตรอก/ซอย', value: v(a.soi), w: 43 }]), { label: 'ตำบล/แขวง', value: v(a.sub), w: roadDone ? 82 : 42 }, { label: 'อำเภอ/เขต', value: v(a.district), w: 0 }]),
    row([{ label: 'จังหวัด', value: v(a.province), w: 61 }, { label: 'รหัสไปรษณีย์', value: v(a.zip), w: roadDone ? 47 : 50 }, { label: 'โทรศัพท์', value: v(p.phone), w: 0 }]),
    row([{ label: 'โทรสาร', value: v(p.fax), w: roadDone ? 67 : 55 }, { label: 'ไปรษณีย์อิเล็กทรอนิกส์', value: v(p.email), w: 0 }]),
  );
  return rows;
}

function counselName(cn) {
  return [cn.prefix, cn.first].filter(Boolean).join('') + (cn.last ? ' ' + cn.last : '');
}

// ---------- blocks ----------
const p = (runs, o = {}) => ({ t: 'p', runs: runs.filter(Boolean), ...o });

function top(c, formNo, title, o = {}) {
  // เลขคดีดำ/แดง + ปี ที่ศาลให้ — พิมพ์บนหัวเอกสารทุกฉบับ (เอกสารหลังยื่นฟ้องทั้งหมดผ่านฟังก์ชันนี้)
  // เลขดำและเลขแดงมีปีของตัวเองแยกกัน ; ไม่มีเลขคดี = ช่องจุดไข่ปลาให้เขียนเติม (ไม่บล็อกการออกเอกสาร)
  const no = caseNoParts(c);
  return { t: 'top', formNo: formNo ? `(${formNo})` : '', title, black: no.black, yearBlack: no.yearBlack, red: no.red, yearRed: no.yearRed, showRed: o.showRed !== false, courtUse: !!o.courtUse, noEmblem: !!o.noEmblem, ...(o.noCase ? { noCase: true } : {}), kinds: o.kinds || null };
}

/** วันที่บนหัวเอกสาร: ใช้วันที่ของฉบับนั้นถ้ามีครบวัน/เดือน/ปี ไม่เช่นนั้นใช้วันที่ของคดี (c.date) — คดีเดิมที่ยังไม่มีวันที่รายฉบับจึงหน้าตาเหมือนเดิม */
export function docDate(c, own) {
  const d = own && typeof own === 'object' ? own : null;
  const part = (o, k) => String(o?.[k] ?? '').trim();
  const hasAny = d && (part(d, 'd') || part(d, 'm') || part(d, 'y'));
  if (!hasAny) return c.date || {};
  const base = c.date || {};
  // ฉบับนี้กรอกวันที่เองแล้ว: ช่อง “วัน” ว่าง = เว้นจุดไว้ให้เขียนเอง (ไม่เติมวันของคดี) · เดือน/ปีว่างยังใช้ของคดี
  return { d: part(d, 'd'), m: part(d, 'm') || part(base, 'm'), y: part(d, 'y') || part(base, 'y') };
}

// วันที่ 3 ชุดแยกกัน: วันที่ยื่นเอกสาร (c.date) · วันที่ยื่นฟ้อง (c.fileDate: คำฟ้อง เอกสารแนบท้ายคำฟ้อง คำร้องส่งหมายที่ยื่นพร้อมฟ้อง) · วันที่คำร้อง (ของแต่ละฉบับ m.date / c.witnessRequestDate ; c.motionDate = ค่ารวมของคดีเดิม)
// fileDate / motionDate ว่าง = ใช้วันที่ยื่นเอกสาร — คดีเดิมจึงพิมพ์วันที่เหมือนเดิม
export const filingDate = (c) => docDate(c, c?.fileDate);
/** วันที่ของเอกสารรายฉบับ (c.docDates[key]: บัญชีพยาน หมายนัด หมายเรียก คำให้การ อุทธรณ์ ฯลฯ) — ว่าง = ใช้วันที่ยื่นเอกสาร */
export const DOC_DATE_KEYS = ['witness', 'witnessExtra', 'summons', 'witnessSummons', 'answer', 'appeal', 'appealReply', 'supreme', 'supremeReply', 'settlement', 'proxy'];
const ownDate = (c, key) => c?.docDates?.[key];
const filled = (o) => (o && ['d', 'm', 'y'].some((k) => String(o[k] ?? '').trim() !== '') ? o : null);
/** วันที่ของหมายเรียกพยานฉบับหนึ่ง (c.wsDates[id].date / .due) — ว่าง = ค่ารวมเดิมของคดี (docDates.witnessSummons / witnessSummonsDue) */
export const wsDateOf = (c, id, k) => filled(c?.wsDates?.[id]?.[k]) || (k === 'due' ? c?.docDates?.witnessSummonsDue : ownDate(c, 'witnessSummons'));
/** วันที่ของคำร้องฉบับหนึ่ง: ของฉบับนั้น → วันที่คำร้องของคดี → วันที่ยื่นเอกสาร */
export const motionDateOf = (c, m) => docDate({ date: docDate(c, c?.motionDate) }, m?.date);

/** ข้อความ “ข้อหาหรือฐานความผิด”: ของฉบับนั้นถ้ามี ไม่เช่นนั้นใช้ของคดี (chargeText / ชื่อข้อหาที่เลือก / มูลคดีแพ่ง) — ว่าง = ขีดจุดตามแบบพิมพ์ */
export function docChargeText(c, idx, own) {
  const local = own && typeof own.chargeText === 'string' ? own.chargeText.trim() : '';
  if (local) return local;
  return (c.chargeText || '').trim() || chargeNamesText(c, idx) || (c.civilCause || '').trim() || '';
}

/** ทุนทรัพย์ของฉบับนั้นถ้ากรอกบาทหรือสตางค์แล้ว ไม่เช่นนั้นใช้ของคดี */
export function docAmount(c, own) {
  const o = own && own.amount && typeof own.amount === 'object' ? own.amount : null;
  const hasOwn = o && (String(o.baht ?? '').trim() !== '' || String(o.satang ?? '').trim() !== '');
  return hasOwn ? o : (c.amount || { baht: '', satang: '' });
}

/** จัดรูปแบบทุนทรัพย์สำหรับพิมพ์: คั่นหลักพัน · สตางค์สองหลัก · ว่างทั้งคู่ = เส้นจุด */
export function formatAmountParts(amount) {
  const bahtRaw = amount && String(amount.baht ?? '').trim();
  const sRaw = amount && String(amount.satang ?? '').trim();
  if (!bahtRaw && !sRaw) return { baht: '', satang: '' };
  const n = toNum(bahtRaw);
  const baht = (bahtRaw === '' ? 0 : (Number.isFinite(n) ? n : 0)).toLocaleString('en-US');
  const sn = toNum(sRaw);
  const satang = sRaw === '' || !Number.isFinite(sn) ? '00' : String(Math.max(0, Math.min(99, Math.round(sn)))).padStart(2, '0');
  return { baht, satang };
}

function chargeAmountBlocks(c, idx, own) {
  const charges = docChargeText(c, idx, own);
  const amt = formatAmountParts(docAmount(c, own));
  return [
    charges ? p([t('ข้อหาหรือฐานความผิด '), val(charges)], { gap: false, tailFill: true, justify: true, fit2: true }) : { t: 'leader', label: 'ข้อหาหรือฐานความผิด' }, // ขอบขวาเท่ากันทุกบรรทัด · ยาวสุด ๒ บรรทัด เกินนั้นย่อตัวอักษร (paginate.js fitTwo)
    { t: 'amount', baht: amt.baht, satang: amt.satang },
  ];
}

function courtBlock(c, kindOverride, dateParts) {
  const d = docDate(c, dateParts);
  return {
    t: 'court',
    court: courtShort(c.court),
    day: d.d, month: THAI_MONTHS[toNum(d.m) - 1] || '', year: d.y,
    kind: kindOverride || caseKindLabel(c),
  };
}

function betweenBlock(c) {
  // หลายคน: แสดงคนแรกเป็นหลัก "นาย… ที่ 1 กับพวกรวม N คน" แถวเดียวต่อฝ่าย (รายละเอียดทั้งหมดอยู่ในเอกสารแนบท้ายคำฟ้อง)
  // คนที่ตั้งฐานะเฉพาะตัว (โจทก์ร่วม ผู้ร้องสอด ผู้คัดค้าน …) แยกแถวของตัวเองต่อท้ายฝ่ายนั้น
  // คดีฝ่ายเดียว (ผู้ร้องอย่างเดียว): ไม่มีแถวฝ่ายที่สอง เว้นแต่มีคนที่ตั้งฐานะไว้
  const titled = (x) => !!String(x.title || '').trim();
  const side = (all, role) => {
    const list = all.filter((x) => !titled(x)), extra = all.filter(titled);
    const main = list.length > 1
      ? [{ name: groupName(c, role), label: roleWord(c, role), role }]
      : list.map((x) => ({ name: partyName(x), label: partyLabel(c, x), role }));
    return [...main, ...extra.map((x) => ({ name: partyName(x), label: partyLabel(c, x), role }))];
  };
  const single = singleSided(c);
  const df = single ? defendants(c).filter(titled) : defendants(c);
  return { t: 'between', pl: side(plaintiffs(c), 'plaintiff'), df: side(df, 'defendant'), plLabel: roleWord(c, 'plaintiff'), dfLabel: roleWord(c, 'defendant'), single };
}

// ฝ่ายผู้ยื่นเอกสาร: ฝั่งโจทก์ (ค่าเริ่มต้น) หรือฝั่งจำเลย (c.side === 'defendant') — เอกสารที่ยื่นโดยคู่ความ (คำร้อง บัญชีพยาน ใบแต่งทนาย หมายเรียกพยาน) ใช้ฝ่ายนี้เป็นผู้ยื่น
export const filerRole = (c) => (c.side === 'defendant' ? 'defendant' : 'plaintiff');
const filerWord = (c) => roleWord(c, filerRole(c)) || (filerRole(c) === 'defendant' ? 'จำเลย' : 'โจทก์');
const filers = (c) => (filerRole(c) === 'defendant' ? defendants(c) : plaintiffs(c));
const filerAll = (c) => `${filerWord(c)}${filers(c).length > 1 ? 'ทั้งหมด' : ''}`;

/** ชื่อใต้ช่องลงชื่อ: ถ้ามี “… โดย {ผู้แทน/ผู้รับมอบอำนาจ}” ต่อท้าย ให้เหลือชื่อเจ้าตัวแล้วต่อ “ฯ” เช่น “(นายณัฐวัฒน์ จันทร์สว่างฯ)” */
const sigName = (s) => (typeof s === 'string' ? s.replace(/^\((.+?)\s+โดย\s*\S.*\)$/, '($1ฯ)') : s);
function sigBlock(lines, compact = false) { return { t: 'sig', lines: lines.map((l) => (l && l.name ? { ...l, name: sigName(l.name) } : l)), compact }; }

function plaintiffSigs(c, role = roleWord(c, 'plaintiff')) {
  return plaintiffs(c).map((x) => ({ label: plaintiffs(c).length > 1 || cleanRoleNo(x.roleNo) ? partyLabel(c, x) : role, name: `(${partyName(x)})` }));
}

function typistRoleOf(src) {
  const raw = src && typeof src === 'object' ? src.typistRole : src;
  const r = String(raw || '').trim();
  return (r === 'จำเลย' || r === 'โจทก์' || r === 'ทนายความ' || r === 'ผู้รับมอบอำนาจ' || r === 'ผู้ร้อง' || r === 'ผู้แทนโดยชอบธรรม' || TYPIST_TITLE_ROLES.includes(r) || r === DEFENDANT_SELF_COMPOSER) ? r : '';
}

function hasCounselTypist(c) {
  const cn = c?.counsel;
  return !!(cn && cn.enabled && (cn.first || cn.last));
}

/** ทนายความที่เป็นผู้ยื่นคำร้องฉบับนี้ (สถานะ ทนายจำเลย/ทนายโจทก์ และมีชื่อ) — ใช้เป็นผู้เรียงและเขียนหรือพิมพ์ด้วย */
export function motionFilerCounsel(c, m) {
  if (!m || typeof m !== 'object' || !/^ทนาย/.test(String(m.filerRole || ''))) return null;
  const f = motionFilerOf(c, m);
  if (!f || !filerFullName(f)) return null;
  return { prefix: f.first || f.last ? f.prefix : '', first: f.first || (f.last ? '' : filerFullName(f)), last: f.last, idCard: f.idCard };
}
function counselTypistBlocks(c, noun, cn = c.counsel) {
  // บรรทัดผู้เรียง: ชื่อ + ฐานะทนายความ ไม่ใส่เลขประจำตัวประชาชน/ที่อยู่/โทรศัพท์ (อยู่ในใบแต่งทนายความแล้ว)
  return [
    p([t(`${noun}ฉบับนี้ ข้าพเจ้า `), val(counselName(cn)),
      t(' ทนายความ'),
      t(' เป็นผู้เรียงและเขียนหรือพิมพ์')], { align: 'center', keep: true }),
    sigBlock([{ label: 'ผู้เรียงและเขียนหรือพิมพ์', name: `(${counselName(cn)})` }]),
  ];
}

function partyTypistBlocks(noun, name0, roleWord = '', sigLabel = 'ผู้เรียงและเขียนหรือพิมพ์') {
  const name = shortName(name0);
  const roleHasComposer = roleWord.includes('ผู้เรียง');
  return [
    p([t(`${noun}ฉบับนี้ ข้าพเจ้า `), name ? val(name) : dots(24), ...(roleWord ? [t(` ${roleWord}`)] : []), ...(roleHasComposer ? [] : [t(' เป็นผู้เรียงและเขียนหรือพิมพ์')])], { align: 'center', keep: true }),
    sigBlock([{ label: sigLabel, name: name ? `(${name})` : '' }]),
  ];
}

function typistPartyName(c, role, selfParty = null) {
  if (role === 'จำเลย') {
    if (selfParty) return partyName(selfParty);
    const x = defendants(c)[0];
    return x ? partyName(x) : '';
  }
  if (role === 'โจทก์') {
    const x = plaintiffs(c)[0];
    return x ? partyName(x) : '';
  }
  const pl = selfParty || filers(c)[0];
  return String(c.author || '').trim() || (pl ? partyName(pl) : '');
}

function typistProxyName(c, typistSrc) {
  const m = typistSrc && typeof typistSrc === 'object' ? typistSrc : null;
  const f = m ? motionFilerOf(c, m) : null;
  if (f) {
    const role = String(f.role || '');
    const name = filerFullName(f);
    if (name && (role === 'ผู้รับมอบอำนาจ' || role === 'ผู้รับมอบอำนาจจำเลย' || role === 'ผู้รับมอบอำนาจโจทก์')) return name;
  }
  const h = c.proxy?.holder;
  if (h && (h.first || h.last || h.name)) return partyName(h);
  return '';
}

const typistNoOf = (src) => (src && typeof src === 'object' ? src.typistRoleNo : '');
/** บรรทัดผู้เรียงและเขียนหรือพิมพ์ + ช่องลงชื่อผู้เรียง: ติดกลุ่ม 'sign' ให้อยู่แผ่นเดียวกัน (ไม่แยกลงชื่อไปคนละหน้า) */
function authorLine(...args) {
  const out = authorLineRaw(...args);
  return Array.isArray(out) ? out.map((b) => ({ ...b, grp: 'sign' })) : out;
}
function authorLineRaw(c, noun = 'คำฟ้อง', selfParty = null, typistSrc = null) {
  // ผู้เรียงและพิมพ์: เลือกได้เป็นทนายความหรือคู่ความ (จำเลย/โจทก์) — ว่าง = ทนายความถ้ามี ไม่งั้นฝั่งยื่น
  const choice = typistRoleOf(typistSrc);
  // ทนายความเป็นผู้ยื่น: ผู้เรียงพิมพ์ = ทนายความคนเดียวกันโดยอัตโนมัติ (แม้คดียังไม่ได้กรอกหน้าทนายความ) — เลือกสถานะอื่นเองยังได้
  const byCounsel = !choice || choice === 'ทนายความ' ? motionFilerCounsel(c, typistSrc) : null;
  if (byCounsel) return counselTypistBlocks(c, noun, byCounsel);
  if (choice === 'ทนายความ') {
    return hasCounselTypist(c) ? counselTypistBlocks(c, noun) : partyTypistBlocks(noun, '', 'ทนายความ');
  }
  if (choice === DEFENDANT_SELF_COMPOSER) {
    return partyTypistBlocks(noun, typistPartyName(c, 'จำเลย', selfParty), 'จำเลยผู้เรียงและเขียนหรือพิมพ์', 'จำเลยผู้เรียงและเขียนหรือพิมพ์'); // ค่าที่เก็บ (DEFENDANT_SELF_COMPOSER) คงเดิม เปลี่ยนเฉพาะถ้อยคำที่พิมพ์
  }
  if (choice === 'จำเลย' || choice === 'โจทก์') {
    const tNo = typistNoOf(typistSrc);
    const nth = specificPartyByRoleNo(c, choice, tNo);
    // ไม่มีการ์ดคู่ความลำดับนั้น (เช่น มีการ์ดจำเลยใบเดียวเขียนรวม “ที่ ๑ กับพวกรวม ๓ คน”) → ใช้ชื่อผู้ยื่นของคำร้อง/คำแถลงฉบับนี้ ถ้าผู้ยื่นเป็นลำดับเดียวกัน
    const fromFiler = !nth && cleanRoleNo(tNo) && typistSrc && typeof typistSrc === 'object' && Array.isArray(c.motions) && c.motions.some((x) => x === typistSrc || (x && typistSrc.id && x.id === typistSrc.id))
      ? filerAsNumberedParty(c, typistSrc, choice, tNo) : null;
    const name = nth ? partyName(nth) : fromFiler ? filerFullName(fromFiler) : typistPartyName(c, choice, selfParty);
    return partyTypistBlocks(noun, name, withRoleNo(choice, tNo));
  }
  if (choice === 'ผู้รับมอบอำนาจ') {
    return partyTypistBlocks(noun, typistProxyName(c, typistSrc), 'ผู้รับมอบอำนาจ', 'ผู้รับมอบอำนาจ');
  }
  if (TYPIST_TITLE_ROLES.includes(choice) || choice === 'ผู้แทนโดยชอบธรรม') {
    // สถานะเฉพาะ (โจทก์ร่วม จำเลยร่วม ผู้ร้องสอด ผู้คัดค้าน ผู้แทนโดยชอบธรรม): ชื่อผู้ยื่นฉบับนี้ถ้าสถานะตรงกัน → คู่ความที่ตั้งฐานะนี้ → ชื่อผู้ยื่น → คู่ความคนแรก
    const m = typistSrc && typeof typistSrc === 'object' ? typistSrc : null;
    const f = m ? motionFilerOf(c, m) : null;
    const fName = f ? filerFullName(f) : '';
    const fMatches = f && String(f.role || '').startsWith(choice);
    const titled = (c.parties || []).find((x) => String(x.title || '').trim() === choice);
    const nth = roleTakesNo(choice) ? partyByRoleNo(c, choice, typistNoOf(typistSrc)) : null;
    const name = (nth && partyName(nth)) || (fMatches && fName) || (titled && partyName(titled)) || fName || typistPartyName(c, '', selfParty);
    return partyTypistBlocks(noun, name, roleTakesNo(choice) ? withRoleNo(choice, typistNoOf(typistSrc)) : choice);
  }
  if (choice === 'ผู้ร้อง') {
    // ผู้ร้องเรียงเอง: ชื่อผู้ยื่นคำร้องฉบับนี้ (ถ้าระบุ) ไม่งั้นคู่ความฝ่ายแรกคนแรก
    const m = typistSrc && typeof typistSrc === 'object' ? typistSrc : null;
    const f = m ? motionFilerOf(c, m) : null;
    const nth = partyByRoleNo(c, 'ผู้ร้อง', typistNoOf(typistSrc));
    const name = (nth && partyName(nth)) || (f && filerFullName(f)) || (plaintiffs(c)[0] ? partyName(plaintiffs(c)[0]) : '');
    return partyTypistBlocks(noun, name, withRoleNo('ผู้ร้อง', typistNoOf(typistSrc)));
  }
  if (hasCounselTypist(c)) return counselTypistBlocks(c, noun);
  // ไม่มีทนาย: ชื่อที่ระบุไว้ (c.author) หรือคู่ความคนแรกของฝั่งที่ยื่น — พิมพ์ชื่อใต้ช่องลงชื่อด้วย (เดิมเว้นว่าง)
  return partyTypistBlocks(noun, typistPartyName(c, '', selfParty));
}

function numbered(runsList, prefix = 'ข้อ', gap = true) {
  return runsList.map((runs, i) => p([prefix === 'ข้อ' ? itemLabel(i + 1) : bold(`${prefix} ${i + 1}.`), t(' '), ...runs], { indent: 1.5, justify: true, gap }));
}

/**
 * ย่อหน้าของเนื้อหาที่เป็นข้อ (คำฟ้อง/คำร้อง/คำให้การ/สัญญา) — ระดับย่อหน้าเข้า (ซม.) ของบรรทัดแรก ส่วนบรรทัดที่ตัดขึ้นใหม่ชิดซ้ายเสมอ :
 *   ข้อ ๑.            1.5      (ป้ายเลขข้อ ระบบใส่ให้)
 *     ๑.๑ / ๒.๓        3.25     (ข้อย่อยตัวเลขสองระดับ)
 *     ๑.๑.๑            4.75
 *     (๑) (ก) ก.       ลึกกว่าข้อย่อยตัวเลขที่อยู่ก่อนหน้าหนึ่งขั้น — อยู่ใต้ ๒.๑ = 4.75 · อยู่ใต้ “ข้อ” โดยตรง = 3.25
 *   บรรทัดอื่น ๆ      1.5      (ย่อหน้าใหม่ของข้อเดียวกัน — ย่อหน้าเท่าบรรทัด “ข้อ” ตามแบบเอกสารศาล ; บรรทัดที่ตัดขึ้นเองเพราะเต็มบรรทัดยังชิดซ้าย)
 */
const SUB_NUM_RE = /^\s*[0-9๐-๙]+(?:\.[0-9๐-๙]+)+\.?(?=\s)/;   // ๓.๑  ๓.๑.๒
const SUB_MARK_RE = /^\s*(?:\([0-9๐-๙ก-ฮ]+\)|[ก-ฮ]\.)(?=\s)/;   // (๑) (ก) ก.
const LEVEL_CM = [0, 1.5, 3.25, 4.75, 6.25];
/** ย่อหน้าของบรรทัด “ข้อ ๑.” — บรรทัด “ข้าพเจ้า …” ใช้ค่าเดียวกัน จึงตรงแนวกันเสมอ (ตามที่ผู้ใช้กำหนด) */
const ITEM_INDENT = LEVEL_CM[1];
/** บรรทัดที่เหลือของข้อ (หลังบรรทัดแรก) → ย่อหน้า ระดับของ (๑) ขึ้นกับข้อย่อยตัวเลขที่มาก่อน */
function bodyLineBlocks(lines, c, idx) {
  let numLevel = 1; // ระดับของข้อย่อยตัวเลขล่าสุด (1 = ยังอยู่ใต้ “ข้อ” โดยตรง)
  return lines.map((ln) => {
    let level = 1; // ย่อหน้าธรรมดาของข้อ = ย่อหน้าเข้า 1.5 ซม. เท่าบรรทัด “ข้อ”
    const m = SUB_NUM_RE.exec(ln);
    if (m) { numLevel = Math.min(1 + (m[0].match(/\./g) || []).length - (/\.\s*$/.test(m[0]) ? 1 : 0), 3); level = numLevel; }
    else if (SUB_MARK_RE.test(ln)) level = Math.min(numLevel + 1, 4);
    return p(resolveRuns(ln.trim(), c, idx), { indent: LEVEL_CM[level], justify: true });
  });
}
/** “ข้อ N.” + ข้อความหลายบรรทัด: บรรทัดแรกต่อท้ายเลขข้อ บรรทัดถัดไปเป็นย่อหน้าแยกตามระดับข้อย่อย */
function itemParas(no, raw, c, idx) {
  const lines = multiline(String(raw || '').replace(ITEM_LINE_RE, ''));
  const first = lines.shift() || '';
  return [p([itemLabel(no), t(' '), ...resolveRuns(first, c, idx)], { indent: 1.5, justify: true }), ...bodyLineBlocks(lines, c, idx)];
}

function multiline(text) {
  return String(text || '').split(/\n+/).map((s) => s.trim()).filter(Boolean);
}

// ---------- ตัวช่วยข้อความตายตัว ----------
/** ข้อความจากแม่แบบ ที่มี {n} → แทนด้วยค่า (ขีดจุดถ้าว่าง) */
function nRuns(key, n) {
  const parts = ft(key, { n: '\u0000' }).split('\u0000');
  const runs = [];
  parts.forEach((x, i) => { if (i) runs.push(n ? val(String(n)) : dots(10)); runs.push(t(x)); });
  return runs;
}

/** คำขอให้ศาลออกหมาย…ตามที่เลือกใน summonKind */
function summonRuns(c, dfWord, dfNames) {
  const k = c.summonKind || '';
  const key = /ไต่สวน/.test(k) ? 'prayer.criminal.summon.preliminary' : /จับ/.test(k) ? 'prayer.criminal.summon.arrest' : 'prayer.criminal.summon.summon';
  const parts = ft(key, { def: dfWord, names: '\u0000' }).split('\u0000');
  const runs = [];
  parts.forEach((x, i) => { if (i) runs.push(dfNames ? val(dfNames) : dots(20)); runs.push(t(x)); });
  return runs;
}

// ---------- แต่ละเอกสาร ----------
/**
 * ย่อหน้าแนะนำคู่ความของฝ่ายหนึ่ง: ถ้ามีหลายคนใช้คนแรกเป็นหลัก "ข้าพเจ้า นาย… ที่ 1 กับพวกรวม N คน โจทก์ …"
 * และอ้างถึงเอกสารแนบท้ายคำฟ้อง
 */
/** คู่ความลำดับที่ N ของฐานะ (โจทก์/จำเลย/ผู้ร้อง/โจทก์ร่วม …): ใช้ roleNo ที่กรอกไว้ในการ์ดคู่ความก่อน ไม่งั้นลำดับในฝ่ายนั้น */
function partyByRoleNo(c, word, no) {
  const n = cleanRoleNo(no);
  const w = String(word || '').trim();
  if (!n || !roleTakesNo(w)) return null;
  const all = c.parties || [];
  const titled = (x) => String(x.title || '').trim();
  let list;
  if (w === 'โจทก์' || w === 'จำเลย') list = all.filter((x) => x.role === (w === 'โจทก์' ? 'plaintiff' : 'defendant') && !titled(x));
  else {
    list = all.filter((x) => titled(x) === w);
    if (!list.length && w === roleWord(c, 'plaintiff')) list = plaintiffs(c).filter((x) => !titled(x));
    if (!list.length && w === roleWord(c, 'defendant')) list = defendants(c).filter((x) => !titled(x));
  }
  return list.find((x) => cleanRoleNo(x.roleNo) === n) || list[Number(n) - 1] || null;
}
const nthLabel = (word, no) => `${word}ที่ ${cleanRoleNo(no)}`;

/**
 * คู่ความลำดับที่ N แบบ “เฉพาะคนนั้นจริง”: ต้องมีการ์ดของลำดับนั้นแยกอยู่ และชื่อไม่ใช่ชื่อกลุ่ม “… ที่ ๑ กับพวกรวม N คน”
 * ถ้าในสำนวนมีการ์ดจำเลยใบเดียวที่เขียนรวมเป็นกลุ่ม คืน null เพื่อให้ไปใช้ชื่อผู้ยื่นคำร้อง/คำแถลงแทน
 */
function specificPartyByRoleNo(c, word, no) {
  const nth = partyByRoleNo(c, word, no);
  if (!nth) return null;
  if (/(กับพวก|และพวก)/.test(partyName(nth))) return null;
  return nth;
}

/** ผู้ยื่นของคำร้อง/คำแถลงที่เป็นคู่ความฐานะ word ลำดับ no (หรือไม่ได้ระบุลำดับ) และมีชื่อเฉพาะบุคคล */
function filerAsNumberedParty(c, m, word, no) {
  const want = cleanRoleNo(no);
  if (!m || !want) return null;
  const f = motionFilerOf(c, m);
  if (!f) return null;
  const role = String(f.role || '').trim();
  if (role && role !== word) return null;
  const fNo = cleanRoleNo(f.roleNo) || cleanRoleNo(m.sigRoleNo);
  if (fNo && fNo !== want) return null;
  const name = filerFullName(f);
  if (!name || /(กับพวก|และพวก)/.test(name)) return null;
  return {
    kind: 'person', prefix: f.prefix || '', first: f.first || (f.prefix ? '' : name), last: f.last || '', name,
    idCard: f.idCard || '', age: f.age || '', occupation: f.occupation || '', ethnicity: f.ethnicity || '', nationality: f.nationality || '',
    address: { ...(f.address || {}) }, phone: f.phone || '', fax: f.fax || '', email: f.email || '',
  };
}

/** หาผู้ยื่นจากคำร้อง/คำแถลงทุกฉบับในคดี ที่เป็นคู่ความลำดับ no (ใช้กับใบมอบฉันทะ/ใบมอบอำนาจซึ่งไม่ผูกกับคำร้องฉบับใด) */
function caseFilerAsNumberedParty(c, word, no) {
  const want = cleanRoleNo(no);
  const ms = c.motions || [];
  const numbered = (m) => cleanRoleNo(motionFilerOf(c, m)?.roleNo) || cleanRoleNo(m.sigRoleNo);
  // ก่อนอื่นใช้ฉบับที่ระบุลำดับผู้ยื่นตรงกับที่ขอ
  for (const m of ms) {
    if (numbered(m) !== want) continue;
    const f = filerAsNumberedParty(c, m, word, no);
    if (f) return f;
  }
  // ไม่มีฉบับไหนระบุลำดับ: ใช้ผู้ยื่นที่ระบุชื่อไว้ (ไม่ใช่ชื่อกลุ่ม)
  if (ms.some(numbered)) return null;
  for (const m of ms) {
    const f = filerAsNumberedParty(c, m, word, no);
    if (f) return f;
  }
  return null;
}

function sideIntro(c, role, o = {}) {
  const list = role === 'plaintiff' ? plaintiffs(c) : defendants(c);
  if (!list.length) return [];
  const word = role === 'plaintiff' ? 'โจทก์' : 'จำเลย';
  const self = o.asFiler || role === filerRole(c);
  const ownNo = list.length === 1 ? cleanRoleNo(list[0].roleNo) : '';
  const filerNo = self && o.filerNo && roleTakesNo(o.filerNo.role) && o.filerNo.role === word ? cleanRoleNo(o.filerNo.no) : '';
  const nth = filerNo && list.length > 1 ? partyByRoleNo(c, word, filerNo) : null;
  if (nth) {
    // ผู้ยื่นระบุ “จำเลยที่ ๒” → บรรยายเฉพาะจำเลยคนนั้น ไม่ใช้ “ที่ ๑ กับพวกรวม N คน”
    return personRows(nth, nthLabel(word, filerNo), { lead: 'ข้าพเจ้า', complaint: !!o.complaint, indent: ITEM_INDENT });
  }
  const roleText = ownNo ? partyLabel(c, list[0]) : (filerNo && list.length === 1 ? `${word}ที่ ${filerNo}` : word);
  const suffix = list.length > 1 && !/(กับพวก|และพวก)/.test(partyName(list[0])) ? `ที่ ${cleanRoleNo(list[0].roleNo) || 1} และพวกรวม ${list.length} คน` : '';
  const out = personRows(list[0], roleText, { lead: self ? 'ข้าพเจ้า' : 'ขอยื่นฟ้อง', suffix, complaint: !!o.complaint, indent: self ? ITEM_INDENT : 0 });
  // อ้างเอกสารแนบท้ายคำฟ้องได้ก็ต่อเมื่อชุดเอกสารมีเอกสารนั้น (ฝั่งจำเลยไม่มีคำฟ้อง/เอกสารแนบ → ไม่ต้องอ้างถึง)
  if (list.length > 1 && c.docs?.attachment !== false) out.push(p([t(`(รายละเอียดของ${word}ทั้งหมดปรากฏตามเอกสารแนบท้ายคำฟ้อง)`)], { indent: 1.5, small: true }));
  return out;
}

/** เอกสารแนบท้ายคำฟ้อง: รายละเอียดคู่ความทุกคนของฝ่ายที่มีมากกว่าหนึ่งคน */
function attachmentDoc(c) {
  const pl = plaintiffs(c), df = defendants(c);
  if (pl.length < 2 && df.length < 2) return null;
  const blocks = [top(c, '', 'เอกสารแนบท้ายคำฟ้อง', { showRed: false }), courtBlock(c, undefined, filingDate(c)), betweenBlock(c)];
  const section = (list, word) => {
    blocks.push(p([bold(`รายละเอียดของ${word}ทั้งหมด (รวม ${list.length} คน)`)], { indent: 0, gap: true }));
    list.forEach((x, i) => blocks.push(p([bold(`${i + 1}.`), t(' '), ...personRuns(x, cleanRoleNo(x.roleNo) ? partyLabel(c, x) : `${word}ที่ ${i + 1}`)], { indent: 1.5, justify: true, gap: true })));
  };
  if (pl.length > 1) section(pl, 'โจทก์');
  if (df.length > 1) section(df, 'จำเลย');
  blocks.push(
    p([t('เอกสารนี้เป็นส่วนหนึ่งของคำฟ้อง')], { indent: 1.5, gap: true }),
    sigBlock(pl.length > 1 || (pl[0] && cleanRoleNo(pl[0].roleNo)) ? plaintiffSigs(c) : [{ label: 'โจทก์', name: pl[0] ? `(${partyName(pl[0])})` : '' }]),
  );
  return { id: 'attachment', title: 'เอกสารแนบท้ายคำฟ้อง', blocks };
}

function complaintDoc(c, idx) {
  const civil = c.type === 'civil';
  const pl = plaintiffs(c), df = defendants(c);
  // แบบ ๔: มีเฉพาะคดีหมายเลขดำ · ข้อความอยู่บนเส้นจุดเต็มหน้า เลขหน้าตั้งแต่หน้าสอง ไม่มีหมายเหตุท้ายหน้า
  const blocks = [
    top(c, '๔', 'คำฟ้อง', { showRed: false }),
    courtBlock(c, undefined, filingDate(c)),
    betweenBlock(c),
    ...chargeAmountBlocks(c, idx),
  ];
  blocks.push(...sideIntro(c, 'plaintiff', { complaint: true }), ...sideIntro(c, 'defendant', { complaint: true }));
  blocks.push(p([t('มีข้อความตามที่จะกล่าวต่อไปนี้')], { indent: 0 }));
  // ข้อเท็จจริงแต่ละช่อง = หนึ่งข้อ ; ถ้าในช่องเดียวพิมพ์ “ข้อ ๒.” ขึ้นบรรทัดใหม่เอง ก็แยกเป็นข้อถัดไป เลขข้อเรียงต่อเนื่องทั้งคำฟ้อง
  const facts = [...c.facts.filter((f) => (f.text || '').trim()).flatMap((f) => textToItems(f.text)), ...tailFacts(c)];
  return ruledDoc({ id: 'complaint', title: civil ? 'คำฟ้อง (แพ่ง)' : 'คำฟ้อง (อาญา)' }, '', blocks,
    [...(facts.length ? facts.flatMap((text, i) => itemParas(i + 1, text, c, idx)) : blankRuled()), p([t(ft('motion.closing.2'))], { align: 'right' })], [], { noFoot: true });
}

function prayerDoc(c, idx) {
  const civil = c.type === 'civil';
  const df = defendants(c);
  const dfNames = df.length ? groupName(c, 'defendant') : '';
  const dfWord = df.length > 1 ? 'จำเลยทั้งหมด' : 'จำเลย';
  const prayers = c.prayers.filter((x) => (x.text || '').trim());
  const blocks = [top(c, civil ? '๕' : '๖', civil ? 'คำขอท้ายคำฟ้องแพ่ง' : 'คำขอท้ายคำฟ้องอาญา', { showRed: false, noEmblem: true, noCase: true })];
  if (civil) {
    blocks.push(p([t(ft('prayer.civil.intro', { def: dfWord }))], { indent: 1.5, justify: true }));
  } else {
    const secs = chargeSectionsText(c, idx);
    blocks.push(
      p([t(ft('prayer.criminal.intro', { def: dfWord })), ...(secs ? [val(secs)] : [])], { indent: 1.5, justify: true, tailFill: true }),
      ...(secs ? [] : [dotLine(), dotLine(), dotLine()]),
      p(summonRuns(c, dfWord, dfNames), { indent: 1.5, justify: true }),
    );
  }
  if (prayers.length) {
    prayers.forEach((x, i) => blocks.push(p([t(`${i + 1}. `), ...asFilled(resolveRuns(x.text, c, idx))], { indent: 1.5, justify: true, tailFill: true })));
  } else {
    for (let i = 1; i <= 4; i++) blocks.push(p([t(`${i}. `)], { indent: 1.5, tailFill: true }), dotLine(), ...(i === 4 ? [dotLine()] : []));
  }
  blocks.push(p([...nRuns('prayer.copies', c.copies)], { indent: 1.5, justify: true }));
  blocks.push({ ...sigBlock(plaintiffSigs(c)), grp: 'sign' }); // กลุ่มเดียวกับช่องผู้เรียง → เส้นลงชื่อ 2 จุดเริ่มตรงกัน
  // คำขอท้ายคำฟ้อง (แพ่ง/อาญา) ไม่พิมพ์ “(พลิก)” — ช่องผู้เรียงอยู่แผ่นเดียวกัน ไม่ได้พลิกไปด้านหลัง
  blocks.push(...composerBlocks(c, 'คำฟ้อง'));
  return { id: 'prayer', title: civil ? 'คำขอท้ายคำฟ้อง (แพ่ง)' : 'คำขอท้ายคำฟ้อง (อาญา)', blocks };
}

/** เส้นจุดเปล่าเต็มบรรทัดให้เขียนเติม */
const dotLine = () => p([t('\u200b')], { tailFill: true });
/** ข้อความที่ผู้ใช้กรอก → พิมพ์บนเส้นจุดตามแบบ (ช่องที่ยังไม่กรอกคงแถบเหลืองไว้) */
const asFilled = (runs) => runs.map((r) => (r.kind ? r : { ...r, kind: 'val' }));
/** แถวช่องกรอกที่ข้อความพอดีช่อง (ย่อไม่เกินร้อยละ 10) — ยาวกว่านั้นคืน null ให้ใช้แบบหลายบรรทัดแทน */
function fitRow(cells, o = {}) {
  const b = { t: 'formrow', cells, ...o };
  return formRowLayout(b, LAYOUT_DEFAULTS).cells.every((x) => x.plain || x.scale >= 0.9) ? b : null;
}

/**
 * ท้ายคำฟ้อง / ท้ายอุทธรณ์ / ท้ายฎีกา: “…ฉบับนี้ข้าพเจ้า …” ใบอนุญาต ที่อยู่ โทรศัพท์ ตามช่องของแบบศาล แล้วลงชื่อ
 * ผู้เรียงและผู้เขียนหรือพิมพ์เป็นคนเดียวกัน จึงรวมเป็นช่องเดียว · มีทนาย = ทนายความ · ไม่มี = ชื่อที่ระบุไว้หรือคู่ความผู้ยื่นคนแรก
 */
function composerBlocks(c, noun, self = null) {
  const cn = c.counsel, by = hasCounselTypist(c), name = by ? counselName(cn) : shortName(typistPartyName(c, '', self));
  const who = by ? counselOffice(cn) : [self, ...filers(c)].find((x) => x && name && shortName(partyName(x)) === name) || {};
  const a = who.address || {}, v = (s) => String(s ?? '').trim();
  const road = [v(a.building), v(a.road)].filter(Boolean).join(' ');
  const row = (cells, o) => ({ t: 'formrow', cells, ...o });
  return [
    row([{ label: `${noun}ฉบับนี้ข้าพเจ้า`, value: name, w: 0, left: true }], { indent: ITEM_INDENT }),
    row([...(by ? [{ label: 'ทนายความใบอนุญาตที่', value: v(cn.license), w: 67 }] : []), { label: 'อยู่บ้านเลขที่', value: v(a.no), w: by ? 39 : 60 }, { label: 'หมู่ที่', value: v(a.moo), w: by ? 19 : 30 }, { label: 'ถนน', value: road, w: 0 }]),
    row([{ label: 'ตรอก/ซอย', value: v(a.soi), w: 78 }, { label: 'ตำบล/แขวง', value: v(a.sub), w: 0 }]),
    row([{ label: 'อำเภอ/เขต', value: v(a.district), w: 59 }, { label: 'จังหวัด', value: v(a.province), w: 60 }, { label: 'รหัสไปรษณีย์', value: v(a.zip), w: 0 }]),
    row([{ label: 'โทรศัพท์', value: v(who.phone), w: 84 }, { label: 'โทรสาร', value: v(who.fax), w: 0 }]),
    row([{ label: 'ไปรษณีย์อิเล็กทรอนิกส์', value: v(who.email), after: 'เป็นผู้เรียงและเขียนหรือพิมพ์', w: 0 }]),
    sigBlock([{ label: 'ผู้เรียงและเขียนหรือพิมพ์', name: name ? `(${name})` : '' }]),
  ].map((b) => ({ ...b, grp: 'sign' }));
}

/** คำฟ้อง (แก้ไขเพิ่มเติม) ครั้งที่ … พร้อมคำขอท้ายคำฟ้องและเอกสารแนบท้าย — วันที่ตามคำร้องขอแก้ไขของครั้งนั้น */
function amendedDocs(c, idx) {
  return amendmentsOf(c).flatMap((a) => {
    const v = { ...amendedView(c, a), fileDate: motionDateOf(c, amendMotionOf(c, a)) };
    const title = amendTitle(a), tag = title.replace(/^คำฟ้อง\s*/, '');
    const as = (doc, suffix, head) => doc && { ...doc, id: `complaintAmend-${a.id}${suffix}`, title: head, blocks: doc.blocks.map((b) => (b.t === 'top' ? { ...b, title: suffix ? `${b.title} ${tag}` : head } : b)) };
    return [as(complaintDoc(v, idx), '', title), as(prayerDoc(v, idx), '-prayer', `คำขอท้ายคำฟ้อง ${tag}`), as(attachmentDoc(v), '-attachment', `เอกสารแนบท้ายคำฟ้อง ${tag}`)].filter(Boolean);
  });
}

function firstPlaintiffIntro(c) {
  const pl = plaintiffs(c);
  return pl.map((x, i) => p([t(i === 0 ? 'ข้าพเจ้า ' : 'และ '), ...personRuns(x, plaintiffs(c).length > 1 || cleanRoleNo(x.roleNo) ? partyLabel(c, x) : 'โจทก์')], { indent: 1.5, justify: true }));
}

export const MOTION_KINDS = ['คำร้อง', 'คำแถลง', 'คำขอ'];
export const MOTION_KINDS_ALL = [...MOTION_KINDS, 'คำบอกกล่าว'];

function motionFilerOf(c, m) {
  const r = parseFiler(m, c);
  if (!r.ok || !r.filer) return null;
  // ช่องที่ยังว่าง (เช่น ที่อยู่ โทรศัพท์) เติมจากคู่ความหรือทนายความคนเดียวกันในสำนวน
  const f = fillFilerFrom(r.filer, matchFilerPerson(r.filer, c.parties));
  return fillFilerFrom(f, matchFilerPerson(f, [...(c.counsel?.enabled ? [c.counsel] : []), ...(c.team || [])]));
}

/**
 * คำขึ้นต้นของผู้ยื่นแบบเต็มตามแบบพิมพ์ศาล (เหมือนคู่ความในสำนวน):
 * “ข้าพเจ้า {ชื่อ} {สถานะ} เลขประจำตัวประชาชน … เชื้อชาติ … สัญชาติ … อาชีพ … อายุ … ปี อยู่บ้านเลขที่ … หมู่ที่ … ถนน … ตรอก/ซอย …
 *  ตำบล … อำเภอ … จังหวัด … รหัสไปรษณีย์ … โทรศัพท์ … โทรสาร … ไปรษณีย์อิเล็กทรอนิกส์ …” — ช่องที่ไม่ได้กรอกเว้นเส้นให้เขียน (ไม่มีข้อมูล = กรอก “-” เอง)
 */
function filerOpeningRows(f) {
  const o = filerOpeningParts(f, { secrets: true });
  const nm = filerFullName(f);
  const named = !!(f.first || f.last);
  const asParty = {
    kind: 'person', prefix: named ? f.prefix || '' : '', first: named ? f.first || '' : nm, last: named ? f.last || '' : '',
    idCard: f.idCard || '', ethnicity: f.ethnicity || '', nationality: f.nationality || '', occupation: f.occupation || '', age: f.age || '',
    address: { ...emptyFilerAddress(), ...(f.address || {}) }, phone: f.phone ? formatFilerPhone(f.phone) : '', fax: f.fax || '', email: f.email || '', birth: f.birth || '',
  };
  const label = `${o.status || ''}${o.ofPrincipal ? `ของ ${o.ofPrincipal}` : ''}`;
  return personRows(asParty, label, { name: nm ? shortName(nm) : '', indent: ITEM_INDENT });
}

function motionIntro(c, m) {
  const f = motionFilerOf(c, m);
  if (!f) return sideIntro(c, filerRole(c));
  // จำเลย/โจทก์ (รวมค่าเริ่มต้นเมื่อไม่เลือกโปรไฟล์) ใช้บรรทัดเต็มตามแบบพิมพ์คู่ความจากสำนวน
  if ((f.role === 'จำเลย' || f.role === 'โจทก์') && !f.roleOther) {
    const role = f.role === 'จำเลย' ? 'defendant' : 'plaintiff';
    if (filerMatchesPartySide(f, c, role) || (m?.filerAutoFrom === 'จำเลย' && role === 'defendant')) {
      return sideIntro(c, role, { asFiler: true, filerNo: { role: f.role, no: f.roleNo } });
    }
  }
  return filerOpeningRows(f);
}

/** ประเภทเอกสารของคำร้อง (คำร้อง/คำแถลง/คำขอ/คำบอกกล่าว) — ค่าอื่นหรือว่าง = คำร้อง */
const motionKind = (m) => (MOTION_KINDS_ALL.includes(String(m?.kind || '').trim()) ? String(m.kind).trim() : 'คำร้อง');
/** ป้ายลงชื่อตามประเภทเอกสาร: คำร้อง → ผู้ร้อง · คำแถลง → ผู้แถลง · คำขอ → ผู้ขอ · คำบอกกล่าว → ผู้บอกกล่าว */
const KIND_SIGNER = { 'คำร้อง': 'ผู้ร้อง', 'คำแถลง': 'ผู้แถลง', 'คำขอ': 'ผู้ขอ', 'คำบอกกล่าว': 'ผู้บอกกล่าว' };
const kindSigner = (m) => KIND_SIGNER[motionKind(m)];
/**
 * ประโยคนำตามแบบพิมพ์: “ขอยื่นคำร้อง / คำแถลง / คำขอ มีข้อความ…” — ขีดฆ่าคำที่ไม่ใช้ (เหมือนหัวเอกสาร)
 * คำบอกกล่าวไม่มีในแบบสามคำ → ใช้คำเดียวไม่ขีด ; แอดมินแก้ข้อความจนไม่มีคำว่า “คำร้อง” → ใช้ข้อความนั้นตามเดิม
 */
function motionIntroRuns(kind) {
  const s = ft('motion.intro');
  const at = s.indexOf('คำร้อง');
  if (kind === 'คำบอกกล่าว' || at < 0) return [t(kind === 'คำบอกกล่าว' && at >= 0 ? s.replace('คำร้อง', kind) : s)];
  const on = MOTION_KINDS.includes(kind) ? kind : 'คำร้อง';
  return [t(s.slice(0, at)), ...MOTION_KINDS.flatMap((k, i) => [...(i ? [t(' / ')] : []), { text: k, ...(k === on ? {} : { s: true }) }]), t(s.slice(at + 'คำร้อง'.length))];
}

function motionSigLabel(m, filer) {
  const override = String(m?.sigRole || '').trim();
  if (override === 'ผู้ร้อง' || ((override === 'จำเลย' || override === 'โจทก์') && !cleanRoleNo(m?.sigRoleNo))) return kindSigner(m); // เลือก จำเลย/โจทก์ (ไม่ระบุลำดับ) = ผู้ร้อง/ผู้แถลง/ผู้ขอ ตามประเภทเอกสาร // ตัวเลือก “ผู้ร้อง / ผู้แถลง / ผู้ขอ” ตามประเภทเอกสาร
  if (override && override !== 'auto') return roleTakesNo(override) ? withRoleNo(override, m?.sigRoleNo) : override;
  // โจทก์ร่วม/จำเลยร่วมเป็นผู้ยื่น: คำขึ้นต้น “ข้าพเจ้า … โจทก์ร่วม …” แต่ลงชื่อเป็น ผู้ร้อง/ผู้แถลง/ผู้ขอ ตามประเภทเอกสาร
  if (filer && (filer.role === 'โจทก์ร่วม' || filer.role === 'จำเลยร่วม' || filer.role === 'โจทก์' || filer.role === 'จำเลย')) return kindSigner(m); // โจทก์/จำเลย/โจทก์ร่วม/จำเลยร่วมที่ยื่นเอง ลงชื่อตามประเภทเอกสาร: ผู้ร้อง/ผู้แถลง/ผู้ขอ
  const base = filer ? (filerStatusLabel(filer) || kindSigner(m)) : kindSigner(m);
  return (!filer || filerStatusLabel(filer)) && roleTakesNo(base) ? withRoleNo(base, m?.sigRoleNo) : base;
}

/** ช่องลงชื่อผู้ยื่นท้ายคำร้อง/คำแถลง/คำขอ: ป้ายเป็น ผู้ร้อง / ผู้แถลง / ผู้ขอ ตามประเภทเอกสารเท่านั้น (ไม่ใช้ โจทก์/จำเลยที่ …/ผู้ร้องสอด ฯลฯ) — ฐานะที่เลือกไว้ใช้หาชื่อในวงเล็บอย่างเดียว */
const PLAIN_FILER_ROLES = ['โจทก์', 'จำเลย', 'โจทก์ร่วม', 'จำเลยร่วม', 'ผู้ร้อง'];
/** ป้ายลงชื่อผู้ยื่น: “ผู้ร้อง” (คู่ความยื่นเอง) หรือ “ทนายความจำเลย/ผู้ร้อง”, “ผู้รับมอบอำนาจจำเลย/ผู้ร้อง” — ส่วนหน้ามาจากช่อง “สถานะ” ของผู้ยื่นด้านบนเท่านั้น (ไม่มีช่องเลือกป้ายแยก) */
export function motionSignerLabel(c, m) {
  const lab = kindSigner(m), f = motionFilerOf(c, m);
  const status = f && !PLAIN_FILER_ROLES.includes(String(f.role || '').trim()) ? String(filerStatusLabel(f) || '').trim() : '';
  return status && status !== lab ? `${status}/${lab}` : lab;
}
function motionSigLines(c, m) {
  const lab = motionSignerLabel(c, m);
  return motionSigLinesByRole(c, m).map((l) => ({ ...l, label: lab }));
}
/** ท้ายคำร้อง/คำแถลง/คำขอ: “… ทนายความจำเลย เป็นผู้เรียงและเขียนหรือพิมพ์” และป้ายช่องลงชื่อ “ผู้เรียงและเขียนหรือพิมพ์” (ถ้อยคำที่ผู้ใช้เลือก) */
function motionTypistBlocks(c, m, blocks) {
  const side = m.filerRole === 'ทนายจำเลย' ? 'จำเลย' : m.filerRole === 'ทนายโจทก์' ? 'โจทก์' : filerRole(c) === 'defendant' ? 'จำเลย' : 'โจทก์';
  // ผู้รับมอบอำนาจ → “ผู้รับมอบอำนาจจำเลย/โจทก์”: ใช้สถานะผู้ยื่นถ้าเป็นผู้รับมอบอำนาจอยู่แล้ว ไม่งั้นต่อท้ายด้วยฝั่งของสำนวน
  const f = motionFilerOf(c, m), fs = f ? String(filerStatusLabel(f) || '').trim() : '';
  const proxy = fs.startsWith('ผู้รับมอบอำนาจ') && fs !== 'ผู้รับมอบอำนาจ' ? fs : `ผู้รับมอบอำนาจ${side}`;
  return blocks.map((b) => {
    if (b.t === 'p') return { ...b, runs: b.runs.map((r) => (r.text === ' ทนายความ' ? { ...r, text: ` ทนายความ${side}` } : r.text === ' ผู้รับมอบอำนาจ' ? { ...r, text: ` ${proxy}` } : r)) };
    if (b.t === 'sig') return { ...b, lines: b.lines.map((l) => ({ ...l, label: 'ผู้เรียงและเขียนหรือพิมพ์' })) };
    return b;
  });
}
function motionSigLinesByRole(c, m) {
  const f = motionFilerOf(c, m);
  const label = motionSigLabel(m, f);
  const override = String(m?.sigRole || '').trim();
  // ป้าย “จำเลยที่ ๒” / “โจทก์ที่ ๒”: ลงชื่อด้วยชื่อคู่ความลำดับนั้น (ถ้ามีในสำนวน)
  const auto = !override || override === 'auto';
  const sigNo = cleanRoleNo(m?.sigRoleNo) || (auto && f ? cleanRoleNo(f.roleNo) : ''); // อัตโนมัติ: ใช้ลำดับของสถานะผู้ยื่น
  const baseRole = override && override !== 'auto' && override !== 'ผู้ร้อง' ? override : (f ? String(f.role || '').trim() : '');
  if (sigNo && roleTakesNo(baseRole) && label === nthLabel(baseRole, sigNo)) {
    const nth = partyByRoleNo(c, baseRole, sigNo);
    if (nth) return [{ label, name: `(${partyName(nth)})` }];
  }
  if (!f) return filers(c).map((x) => ({ label, name: `(${partyName(x)})` }));
  const name = filerFullName(f);
  if (name) return [{ label, name: `(${name})` }];
  if (f.role === 'จำเลย' || f.role === 'โจทก์') {
    const list = f.role === 'จำเลย' ? defendants(c) : plaintiffs(c);
    if (list.length) return list.map((x) => ({ label: list.length > 1 || cleanRoleNo(x.roleNo) ? partyLabel(c, x) : label, name: `(${partyName(x)})` }));
  }
  return [{ label, name: '' }];
}

/**
 * แบบ ๗: เนื้อหา ปิดท้าย ลงชื่อ และผู้เรียง อยู่บนเส้นจุดทุกบรรทัด (rl) เติมเส้นจนเต็มหน้า · ท้ายหน้าแรก = เส้นคั่น หมายเหตุ และช่องลงชื่อ “…… ผู้ร้อง / ผู้แถลง / ผู้ขอ”
 * (foot + first) · เลขหน้า -๒- ตั้งแต่หน้าสอง — วาดโดย js/paginate.js (PDF) และ shared/render-docx.js (Word)
 */
function ruledDoc(doc, kind, head, body, sign, o = {}) {
  const rows = [...body, ...sign].map((b) => (b.t === 'p' && b.align === 'right' ? { ...b, align: 'center' } : b.t === 'p' && b.grp === 'sign' ? { ...b, align: undefined, fit: true } : b));
  const foot = o.noFoot ? [] : [ // noFoot = แบบ ๔ ๓๒ ๓๔ ๓๖ ๓๘: ไม่มีหมายเหตุและช่องลงชื่อท้ายหน้าแรก
    { t: 'rule', tight: true },
    p([{ text: 'หมายเหตุ', b: true, u: true }, t('   ' + ft('note.waiting'))], { indent: 0 }),
    o.signer ? { t: 'kindsig', all: [o.signer], on: o.signer } : kind === 'คำบอกกล่าว' ? { t: 'kindsig', all: [KIND_SIGNER[kind]], on: KIND_SIGNER[kind] } : { t: 'kindsig', all: MOTION_KINDS.map((k) => KIND_SIGNER[k]), on: KIND_SIGNER[kind] },
    ...(o.note ? [p([t(o.note)], { indent: 0, footNote: true })] : []),
  ].map((b) => ({ ...b, foot: true, first: true }));
  // คำฟ้อง คำให้การ อุทธรณ์ ฎีกา: เลขคดี ศาล วันที่ ความ พิมพ์บนเส้นจุดความยาวคงที่ตามแบบพิมพ์ (dh)
  const top18 = o.noFoot || o.signer ? head.map((b) => (b.t === 'top' || b.t === 'court' ? { ...b, dh: true } : b)) : head;
  return { ...doc, ruled: true, blocks: [...top18, ...rows.map((b) => ({ ...b, rl: true })), ...foot] };
}
/** ยังไม่พิมพ์ข้อความ: บรรทัดว่างบนเส้นจุดให้เขียนด้วยมือ */
const blankRuled = () => [p([itemLabel(1)], { indent: 1.5 }), ...Array.from({ length: 18 }, () => p([t('\u00a0')]))];

function motionDoc(c, idx, m, n) {
  const items = textToItems(m.text);
  const head = [
    top(c, '๗', m.title || '', { courtUse: false, kinds: m.kind === 'คำบอกกล่าว' ? { all: ['คำบอกกล่าว'], on: 'คำบอกกล่าว' } : { all: MOTION_KINDS, on: MOTION_KINDS.includes(m.kind) ? m.kind : 'คำร้อง' } }),
    courtBlock(c, undefined, m.id === 'service' ? filingDate(c) : motionDateOf(c, m)),
    betweenBlock(c),
    ...motionIntro(c, m),
    p(motionIntroRuns(motionKind(m)), { indent: 0 }),
  ];
  return ruledDoc({ id: `motion-${m.id || n}`, title: `คำร้อง${m.title ? ' – ' + m.title : ' ' + (n + 1)}` }, motionKind(m), head,
    [...(items.length ? items.flatMap((it, i) => itemParas(i + 1, it, c, idx)) : blankRuled()), ...motionClosingBlocks(m)],
    [{ ...sigBlock(motionSigLines(c, m)), grp: 'sign' }, ...motionTypistBlocks(c, m, authorLine(c, motionKind(m), null, m))]); // ลงชื่อผู้ยื่น + ผู้เรียงพิมพ์ = ก้อนเดียว ไม่แยกหน้า
}

/**
 * คำร้องขอให้ศาลออกหมายเรียกพยาน — ฉบับเดียวต่อคดี (ไม่ใช่ต่อพยาน) ใช้เค้าโครงคำร้อง (แบบ ๗) ;
 * ข้อละพยานที่ขอให้ศาลออกหมาย (witnessWantsSummons, มีชื่อ, ไม่ใช่ self, รวมพยานเพิ่มเติม) เรียง บุคคล → เอกสาร → วัตถุ ; null เมื่อไม่มี
 */
/** คำร้องขอหมายเรียกพยานใช้ในชั้นไต่สวนมูลฟ้องหรือไม่ — เฉพาะคดีอาญาฝั่งโจทก์ที่เลือก c.witnessStage = 'preliminary' (ค่าเริ่มต้น = ชั้นพิจารณา) */
const witnessPrelim = (c) => c.type === 'criminal' && filerRole(c) !== 'defendant' && c.witnessStage === 'preliminary';
/** วันที่พยานต้องมา/ส่งของต่อศาล ตามชั้นที่เลือก */
const witnessDayWord = (c) => (witnessPrelim(c) ? 'วันนัดไต่สวนมูลฟ้อง' : 'วันสืบพยาน');

function witnessRequestItemRuns(c, w) {
  const f = filerWord(c), kind = witnessKind(w), who = witnessWho(w), day = witnessDayWord(c);
  const nameOf = (x) => (x.name ? val(x.name) : dots(24));
  const runs = [];
  if (kind === 'person') {
    const full = [who.name, who.pos].filter(Boolean).join(' ');
    runs.push(t(`${f}มีความจำเป็นต้องอ้าง `), val(full), t(` เป็นพยานบุคคล ซึ่ง${f}ไม่อาจนำมาเบิกความเองได้ ${f}จึงขอให้ศาลออกหมายเรียก `), val(who.name), t(` มาเบิกความเป็นพยานต่อศาลใน${witnessPrelim(c) ? day : 'วันนัดพิจารณา'}`), ...(() => { const h = hearingParts(c); return whenRuns(h.hd, h.time, 8); })()); // พยานบุคคล: ระบุวันนัดพิจารณา (วันนัดของคดี c.hearing) — ยังไม่กรอก = เว้นช่องให้เขียนเติม
  } else {
    const noun = kind === 'object' ? 'พยานวัตถุ' : 'พยานเอกสาร', thing = kind === 'object' ? 'วัตถุ' : 'เอกสาร';
    const holder = [nameOf(who)];
    if (who.pos) holder.push(t(' '), val(who.pos));
    runs.push(t(`${f}มีความจำเป็นต้องใช้ `), val(w.name), t(` (${noun}) เป็นพยานหลักฐาน ${thing}ดังกล่าวอยู่ในความครอบครองของ `), ...holder,
      t(` ซึ่ง${f}ไม่อาจนำมาเองได้ ${f}จึงขอให้ศาลออกหมายเรียกให้ `), ...holder, t(` ส่ง${thing}ดังกล่าวต่อศาลก่อน${day}`));
  }
  const recv = kind === 'person' ? 'พยาน' : 'ผู้ครอบครอง';
  if (witnessDeliver(w) === 'officer') {
    const wf = officerFeeOf(w), wc = String(w.officerCourt || '').trim();
    runs.push(t(` โดยขอให้เจ้าพนักงานศาลเป็นผู้นำหมายไปส่ง${wf !== null ? ` ตามอัตราของศาลปลายทาง${wc ? ` (${wc.startsWith('ศาล') ? wc : 'ศาล' + wc})` : ''} อัตราค่านำหมาย ${wf.toLocaleString('en-US')} บาท` : ''} หากไม่มีผู้รับหมายโดยชอบ ขอให้ศาลมีคำสั่งให้ส่งโดยวิธีปิดหมาย ณ ภูมิลำเนาหรือสถานที่ทำการของ${recv}ดังกล่าว`));
  } else if (witnessDeliver(w) === 'self') {
    runs.push(t(` โดย${filerWord(c)}ขอรับหมายไปส่งให้${recv}เอง ซึ่งต้องมีผู้ลงลายมือชื่อรับหมายไว้ และ${filerWord(c)}จะนำหางหมายที่มีผู้รับลงชื่อแล้วส่งคืนต่อศาล`));
  } else runs.push(t(' โดยขอให้ส่งหมายทางไปรษณีย์ตอบรับด่วนพิเศษ ซึ่งต้องมีผู้ลงลายมือชื่อรับหมายไว้เป็นหลักฐาน'));
  if (w.outside) {
    const a = witnessAddrText(w), d = String(w.destCourt || '').trim();
    runs.push(t(' เนื่องจาก'), a ? val(a) : dots(30), t('อยู่นอกเขตอำนาจของศาลนี้ จึงขอให้ศาลส่งหมายไปยัง'), d ? val(d) : dots(24), t('เพื่อจัดการส่งให้ต่อไป'));
  }
  return runs;
}

function witnessRequestDoc(c, idx) {
  const rows = witnessList(c).filter((r) => !r.self && witnessWantsSummons(r.w));
  const order = { person: 0, document: 1, object: 2 };
  const list = rows.map((r) => r.w).sort((a, b) => order[witnessKind(a)] - order[witnessKind(b)]);
  if (!list.length) return null;
  const pl = filers(c), prelim = witnessPrelim(c);
  // คดีอาญาฝั่งโจทก์ระบุชั้นที่ใช้ในชื่อเรื่อง (ชั้นไต่สวนมูลฟ้อง / ชั้นพิจารณา) ; คดีแพ่งและฝั่งจำเลยไม่มีชั้นไต่สวนมูลฟ้อง
  const stageTag = c.type === 'criminal' && filerRole(c) !== 'defendant' ? (prelim ? ' (ชั้นไต่สวนมูลฟ้อง)' : ' (ชั้นพิจารณา)') : '';
  const title = 'คำร้องขอให้ศาลออกหมายเรียกพยาน' + stageTag;
  const head = [
    top(c, '๗', title, { courtUse: false, kinds: { all: MOTION_KINDS, on: 'คำร้อง' } }),
    courtBlock(c, undefined, motionDateOf(c, { date: c.witnessRequestDate })),
    betweenBlock(c),
    ...sideIntro(c, filerRole(c)),
    p(motionIntroRuns('คำร้อง'), { indent: 0 }),
  ];
  // ชั้นไต่สวนมูลฟ้อง = เอกสารชุดก่อนฟ้อง (เรียงไว้กับคำฟ้อง/หมายนัดไต่สวน) ; ชั้นพิจารณา = ตาม DOC_STAGE ('trial')
  return ruledDoc({ id: 'witnessRequest', title, ...(prelim ? { stage: 'pre' } : {}) }, 'คำร้อง', head,
    [...list.map((w, i) => p([itemLabel(i + 1), t(' '), ...witnessRequestItemRuns(c, w)], { indent: 1.5, justify: true, gap: true })), ...motionClosingBlocks(c, 'witnessRequest')],
    [{ ...sigBlock(pl.map((x) => ({ label: 'ผู้ร้อง', name: `(${partyName(x)})` }))), grp: 'sign' }, ...motionTypistBlocks(c, {}, authorLine(c, 'คำร้อง'))]);
}

/** แถวของตารางบัญชีพยาน (ใช้ร่วมกันทั้งบัญชีเดิมและบัญชีพยานเพิ่มเติม — แบบ ๑๕ เดียวกัน) — ลำดับ = เลข no จากบัญชีรวม จึงต่อเนื่องกัน */
function witnessTableRows(c, list) {
  // พยานเอกสาร/วัตถุ: คอลัมน์ที่อยู่ = ผู้ครอบครอง + ที่อยู่/ที่เก็บ · หมายเหตุว่าง = “หมายเรียก” (ระบบออกหมายให้) หรือ “นำ” (ปิดหมายรายนี้)
  return list.map(({ no, w }) => {
    const item = isItemWitness(w), who = witnessWho(w), kind = witnessKind(w);
    // ชื่อพยานบุคคล = ชื่อ + ตำแหน่ง/ยศ (ถ้ามี) ; เอกสาร/วัตถุ: ผู้ครอบครอง + ตำแหน่ง ขึ้นก่อนที่อยู่ — ส่วนที่ว่างข้ามไป ไม่เหลือช่องว่าง/จุลภาคลอย
    const address = item ? [who.name, who.pos, witnessAddrText(w)].filter(Boolean).join(' ') : witnessAddrText(w);
    const auto = c.docs?.witnessSummons === false || w.self ? '' : witnessWantsSummons(w) ? 'หมายเรียก' : 'นำ';
    const nameCol = item ? w.name + (kind === 'object' ? ' (พยานวัตถุ)' : ' (พยานเอกสาร)') : [w.name, who.pos].filter((x) => String(x ?? '').trim()).join(' ');
    return [
      String(no),
      nameCol.length > 45 ? { text: nameCol, small: true } : nameCol,
      address && address.length > 45 ? { text: address, small: true } : (address || ''),
      String(w.note || '').trim() || auto
    ];
  });
}
/**
 * ผู้ยื่น/ผู้ระบุบัญชีพยาน (c.witnessSubmitter: { role, roleNo, roleOther, name } ไม่บังคับ)
 * role ว่าง = ตามเดิม (ฝั่งผู้ยื่นของสำนวนทั้งฝ่าย) ; ระบุสถานะแล้วใช้ชื่อที่กรอกเองก่อน
 * ไม่งั้นหาจากคู่ความลำดับนั้น (การ์ดแยก) / ผู้ยื่นคำร้อง·คำแถลงลำดับนั้น / ทนายความ / ผู้รับมอบอำนาจ / ผู้รับมอบฉันทะ / ผู้ยื่นคำร้องที่สถานะตรงกัน
 */
function witnessSubmitter(c) {
  const s = c.witnessSubmitter && typeof c.witnessSubmitter === 'object' ? c.witnessSubmitter : {};
  const role = String(s.role || '').trim();
  if (!role) return null;
  const word = role === 'อื่น ๆ' ? (String(s.roleOther || '').trim() || 'อื่น ๆ') : role;
  const no = roleTakesNo(role) ? cleanRoleNo(s.roleNo) : '';
  const label = no ? nthLabel(role, no) : word.replace(/^ทนาย(?=จำเลย|โจทก์)/, 'ทนายความ'); // ในเอกสารพิมพ์คำเต็ม “ทนายความจำเลย”
  const custom = String(s.name || '').trim();
  let name = custom;
  const sideRole = role === 'โจทก์' || role === 'จำเลย' ? (role === 'โจทก์' ? 'plaintiff' : 'defendant') : '';
  const list = sideRole ? c.parties.filter((x) => x.role === sideRole && !String(x.title || '').trim()) : [];
  let specific = false;
  if (!name && sideRole) {
    if (no) {
      const nth = specificPartyByRoleNo(c, role, no) || caseFilerAsNumberedParty(c, role, no);
      if (nth) { name = partyName(nth); specific = true; }
    } else if (list.length === 1 && !/(กับพวก|และพวก)/.test(partyName(list[0]))) {
      name = partyName(list[0]); specific = true;
    } else if (list.length) {
      name = groupName(c, sideRole);
    }
  }
  if (!name && !sideRole) {
    const titled = (c.parties || []).filter((x) => String(x.title || '').trim() === role);
    if (titled.length) {
      const nth = no ? (titled.find((x) => cleanRoleNo(x.roleNo) === no) || titled[Number(no) - 1]) : (titled.length === 1 ? titled[0] : null);
      if (nth) { name = partyName(nth); specific = true; }
    }
  }
  if (!name && /^ทนาย/.test(role) && c.counsel?.enabled) { name = counselName(c.counsel); specific = !!name; }
  if (!name && /^ผู้รับมอบอำนาจ/.test(role) && c.proxy?.holder) { const h = c.proxy.holder; name = (h.first || h.last || h.name) ? partyName(h) : ''; specific = !!name; }
  if (!name && role === 'ผู้รับมอบฉันทะ' && c.mandate?.holder) { const h = c.mandate.holder; name = (h.first || h.last || h.name) ? partyName(h) : ''; specific = !!name; }
  if (!name) {
    for (const m of c.motions || []) {
      const f = motionFilerOf(c, m);
      if (!f || String(f.role || '').trim() !== role) continue;
      const fNo = cleanRoleNo(f.roleNo) || cleanRoleNo(m.sigRoleNo);
      if (no && fNo && fNo !== no) continue;
      const n = filerFullName(f);
      if (n && !/(กับพวก|และพวก)/.test(n)) { name = n; specific = true; break; }
    }
  }
  // ทั้งฝ่าย (โจทก์/จำเลยหลายคน ไม่ระบุลำดับ): ต่อท้าย “ทั้งหมด” เหมือนเดิม
  const all = sideRole && !no && !custom && list.length > 1;
  return { role, label, name, status: `${label}${all ? 'ทั้งหมด' : ''}`, specific: specific || !!custom, sideRole };
}
function witnessTitleFor(c, sub, extra = '') {
  // ชื่อบัญชี = บัญชีพยานของคู่ความ: ผู้รับมอบอำนาจจำเลย/ผู้แทนโดยชอบธรรมจำเลย/ทนายจำเลย ยื่นแทน → “บัญชีพยานจำเลย” (ไม่ใส่ฐานะผู้ยื่นแทนในชื่อ)
  const forParty = (s) => { const x = String(s || '').replace(/^(ผู้รับมอบอำนาจ|ผู้แทนโดยชอบธรรม|ทนายความ|ทนาย)(?=จำเลย|โจทก์)/, ''); return /^(ผู้รับมอบอำนาจ|ผู้แทนโดยชอบธรรม|ทนายความ|ทนาย)$/.test(x) ? (filerRole(c) === 'defendant' ? 'จำเลย' : 'โจทก์') : x; };
  if (sub) return `บัญชีพยาน${sub.role === 'อื่น ๆ' ? (sub.label === 'อื่น ๆ' ? '' : sub.label) : forParty(sub.label.replace(/ที่ \d+$/, ''))}${extra}`;
  return `${filerRole(c) === 'defendant' ? 'บัญชีพยานจำเลย' : 'บัญชีพยาน'}${extra}`;
}
function witnessIntroLine(c, sub) {
  const name = String((sub ? sub.name : groupName(c, filerRole(c))) || '').trim(), status = sub ? sub.status : filerAll(c);
  // ชื่อหลายคนยาวเกินบรรทัดเดียว: ไหลขึ้นบรรทัดใหม่ เส้นจุดต่อท้ายถึงขอบขวา (ไม่ย่อตัวอักษรจนเล็ก)
  if (textEm(`${name} ${status}`) > 22) return p([t('ข้าพเจ้า '), val(`${name} ${status}`)], { indent: 1.5, tailFill: true });
  // เส้นจุดยาวจากหลัง “ข้าพเจ้า” ถึงขอบขวา ชื่อ + ฐานะอยู่บนเส้นเดียวกัน (เหมือนคำร้องแบบ ๗)
  return { t: 'formrow', indent: ITEM_INDENT, cells: [{ label: 'ข้าพเจ้า', value: name, w: 0, left: true, ...(name ? { tail: status } : { after: status }) }] };
}
function witnessSigName(c, sub, pl) {
  if (sub) return sub.name && (sub.specific || !sub.sideRole) ? `(${sub.name})` : '';
  return pl.length === 1 ? `(${partyName(pl[0])})` : '';
}
/** แถวว่างเติมตารางบัญชีพยาน: พยานน้อย (ไม่เกิน ๓ แถว) เติมให้ครบ ๓ แถวพอให้ดูเป็นแบบฟอร์ม แต่ไม่ดันช่องลงชื่อ/หมายเหตุไปแผ่นสอง ; มากกว่านั้นเติมครบ ๖ แถวตามเดิม */
const witnessMinRows = (rows) => (rows.length <= 5 ? 3 : 6);
const WITNESS_TABLE_HEAD = ['อันดับ', 'ชื่อและสกุลพยาน', 'บ้านเลขที่ หมู่ที่ ถนน ซอย ตำบล/แขวง อำเภอ/เขต จังหวัด', 'หมายเหตุ'];

/** หัวแบบ ๑๕ ทวิ (ใบต่อ): หน้าคี่ตั้งแต่หน้า ๓ — เลขแบบ ชื่อแบบ เลขคดีดำ/แดง ไม่มีตราครุฑ (PDF: js/paginate.js · Word: หัวกระดาษหน้าคี่) */
const witnessOddTop = (c, title) => ({ ...top(c, '๑๕ ทวิ', title, { noEmblem: true }), dh: true });

/** ท้ายหน้าของบัญชีพยาน (แบบ ๑๕): ผู้ระบุ · (พลิก) · หมายเหตุพยานเด็ก — foot = ท้ายหน้า: ผู้ระบุมีทุกแผ่น หมายเหตุมีเฉพาะหน้าแรก (พลิก) มีทุกหน้าคี่ (PDF: js/paginate.js · Word: ท้ายกระดาษ) */
function witnessFoot(c, sub, pl) {
  return [
    { ...sigBlock([{ label: 'ผู้ระบุ', name: witnessSigName(c, sub, pl) }]), tight: true },
    { t: 'flip', odd: true },
    { t: 'rule', tight: true },
    p([{ text: 'หมายเหตุ', u: true }, t(' ' + ft('witness.child'))], { indent: 0, small: true }),
  ].map((b, i) => ({ ...b, foot: true, ...(i ? { first: true } : {}) })); // first = เฉพาะหน้าแรก (odd = และหน้าคี่ถัดไป)
}

function witnessDoc(c, idx) {
  // ตามตัวอย่างบัญชีพยานของศาล: ตารางเดียว รวมพยานบุคคล/เอกสาร/วัตถุเรียงตามอันดับ หมายเหตุ = "นำ" หรือ "หมายเรียก"
  // พยานที่เพิ่มภายหลังยื่นฟ้อง (extra) ไม่อยู่ในบัญชีนี้ — ไปอยู่ในบัญชีพยานเพิ่มเติม (witnessExtraDoc)
  const pl = filers(c);
  const rows = witnessTableRows(c, witnessList(c, 'base'));
  const sub = witnessSubmitter(c);
  const wtitle = witnessTitleFor(c, sub);
  const blocks = [
    top(c, '๑๕', wtitle, { courtUse: true }),
    courtBlock(c, undefined, ownDate(c, 'witness')),
    betweenBlock(c),
    witnessIntroLine(c, sub),
    p(nRuns('witness.intro', rows.length ? String(rows.length) : ''), { indent: 0 }),
    { t: 'table', head: WITNESS_TABLE_HEAD, widths: [9, 34, 39, 18], rows, minRows: witnessMinRows(rows), tightAfter: rows.length <= 5 },
    ...witnessFoot(c, sub, pl),
  ];
  return { id: 'witness', title: wtitle, oddTop: witnessOddTop(c, wtitle), blocks };
}

/**
 * บัญชีพยาน (เพิ่มเติม) ครั้งที่ … — ใช้แบบฟอร์มบัญชีพยาน (แบบ ๑๕) เดียวกับบัญชีเดิม ; ยื่นหลังฟ้องแล้ว มีเลขคดีดำ/แดงที่หัวเอกสาร
 * ลำดับอันดับนับต่อจากบัญชีเดิม (บัญชีเดิม 4 อันดับ → เพิ่มเติมเริ่มที่ ๕) ; null เมื่อไม่มีพยานที่ติดธง extra
 */
function witnessExtraDocs(c, idx) {
  return witnessRounds(c).map((g) => witnessExtraDoc(c, idx, g));
}
function witnessExtraDoc(c, idx, g) {
  const list = g.rows;
  const pl = filers(c);
  const rows = witnessTableRows(c, list);
  const sub = witnessSubmitter(c);
  const first = list[0].no, last = list[list.length - 1].no;
  const round = g.label; // เลขครั้งที่ยื่นเพิ่มเติม (ว่าง = จุดไข่ปลาให้เขียนเติม)
  const title = ft('witnessExtra.title', { round: round || '......' });
  const blocks = [
    top(c, '๑๕', title, { courtUse: true }), // ใช้แบบฟอร์มบัญชีพยาน (แบบ ๑๕) เดียวกับบัญชีเดิม
    courtBlock(c, undefined, ownDate(c, 'witnessExtra')),
    betweenBlock(c),
    witnessIntroLine(c, sub),
    p(tplRuns(ft('witnessExtra.intro'), { n: String(list.length), from: String(first), to: String(last), range: first === last ? String(first) : `${first} ถึง ${last}` }), { indent: 0 }),
    { t: 'table', head: WITNESS_TABLE_HEAD, widths: [9, 34, 39, 18], rows, minRows: witnessMinRows(rows), tightAfter: rows.length <= 5 },
    ...witnessFoot(c, sub, pl),
  ];
  return { id: g.id, title, oddTop: witnessOddTop(c, title), blocks };
}

/** ค่าว่าง / เครื่องหมายขีดหรือจุดอย่างเดียว = ยังไม่กรอก (ไม่พิมพ์เป็นค่า) */
function slotValue(value) {
  const s = String(value ?? '').trim();
  if (!s || /^[-–—._…]+$/.test(s)) return '';
  return s;
}
/** ช่องกรอกตามแบบพิมพ์: มีค่าขีดเส้นใต้จุด, ว่างเป็นจุดไข่ปลาให้เขียนเติม */
function formSlot(label, value, emptyLen) {
  const v = slotValue(value);
  return [t(label + ' '), v ? val(v) : dots(emptyLen)];
}
function slotRow(items, o = {}) {
  // fit: ช่องกว้างเท่าค่าที่กรอก + จุดหน้า/หลัง pad em (ไม่ยืดเต็มแถว) — ช่องถัดไปในแถวได้ที่ว่างที่เหลือ
  return { t: 'slotrow', slots: items.map(([label, value, emptyLen, so = {}]) => ({ label, value: slotValue(value), emptyLen: emptyLen || 16, ...(so.fit ? { fit: true, pad: so.pad ?? 1 } : {}) })), ...o };
}
function formSlots(items, sep = ' ') {
  const runs = [];
  for (const it of items) {
    if (runs.length) runs.push(t(sep));
    runs.push(...it);
  }
  return runs;
}
/** ที่อยู่ด้านหลังใบแต่งทนายความ (ที่อยู่ปัจจุบัน / สำนักงาน) ตามช่องในแบบ ๙ — ป้ายตำบล/แขวง และอำเภอ/เขตรวมตามต้นฉบับ */
function attorneyAddrBlocks(addr = {}, contact = {}, firstLabel, firstEmpty = 12) {
  const a = addr || {};
  const phone = contact.phone, fax = contact.fax, email = contact.email;
  return [
    slotRow([[firstLabel, a.no, firstEmpty], ['หมู่ที่', a.moo, 8], ['ถนน', a.road, 26]], { indent: 1.5 }),
    slotRow([['ตรอก/ซอย', a.soi, 30], ['ตำบล/แขวง', a.sub, 30]]),
    slotRow([['อำเภอ/เขต', a.district, 20], ['จังหวัด', a.province, 20], ['รหัสไปรษณีย์', a.zip, 12]]),
    slotRow([['โทรศัพท์', phone, 30], ['โทรสาร', fax, 32]]),
    slotRow([['ไปรษณีย์อิเล็กทรอนิกส์', email, 62]]),
  ];
}

function attorneyAcceptBlocks(c) {
  const cn = c.counsel || {};
  // ชื่อทนาย: มีแค่คำนำหน้า (ค่าเริ่มต้น "นาย") ถือว่ายังไม่กรอก → จุดไข่ปลาให้เขียนเอง
  const name = String(cn.first || '').trim() || String(cn.last || '').trim() ? counselName(cn) : '';
  const ofWhom = groupName(c, filerRole(c));
  return [
    { t: 'center', text: 'คำรับเป็นทนายความ', b: true, u: true, mid: true },
    slotRow([['ข้าพเจ้า', name, 72]], { indent: 1.5 }),
    { t: 'idrow', value: toArabicDigits(cn.idCard || '').replace(/\D/g, '').slice(0, 13) },
    // บรรทัดเดียวกันตามแบบ ๙ — ช่องเลขใบอนุญาตกว้างพอดีเลข ช่อง “ได้รับอนุญาตให้ว่าความ” ได้ที่ที่เหลือทั้งหมด
    slotRow([['ใบอนุญาตให้เป็นทนายความเลขที่', cn.license, 16, { fit: true, pad: 0.6 }], ['ได้รับอนุญาตให้ว่าความ', cn.practice, 30]],
      // บรรทัดเดียวเมื่อค่าสั้นพอ (เช่น ๔๐๕๕/๒๕๖๕ + ทั่วราชอาณาจักร) — ยาวเกินจะตัดหาย จึงยอมขึ้นบรรทัดใหม่
      { nowrap: String(cn.license || '').trim().length + String(cn.practice || '').trim().length <= 26 }),
    ...attorneyAddrBlocks(cn.home, { phone: cn.homePhone, fax: cn.homeFax, email: cn.homeEmail }, 'ที่อยู่ปัจจุบันเลขที่', 18),
    ...attorneyAddrBlocks(counselOffice(cn).address, counselOffice(cn), 'สำนักงานอยู่ที่', 22),
    slotRow([['ขอรับเป็นทนายความของ', ofWhom, 56]], { indent: 1.5 }),
    p([t('เพื่อดำเนินกระบวนพิจารณาต่อไปตามหน้าที่ในกฎหมาย')], { indent: 0 }),
    sigBlock([{ label: 'ทนายความ', name: name ? `(${name})` : '' }]),
    // คำสั่งกึ่งกลาง + เส้นว่างกึ่งกลาง ; ลงชื่อผู้พิพากษาชิดขวาเหมือนลงชื่อทนายความ
    { t: 'center', text: 'คำสั่ง', b: true, u: true },
    { t: 'lines', n: 2, center: true },
    sigBlock([{ label: 'ผู้พิพากษา', name: '' }], true),
  ];
}

function attorneyDoc(c, idx) {
  const cn = c.counsel || {};
  const pl = filers(c);
  const blocks = [
    top(c, '๙', 'ใบแต่งทนายความ'),
    courtBlock(c, undefined, cn.date),
    betweenBlock(c),
    // ตามแบบ ๙: “ข้าพเจ้า …ชื่อ…” / “ขอแต่งให้ …ชื่อทนาย… ทนายความใบอนุญาตที่ …” — จุดใต้เฉพาะช่องที่กรอก (ไม่พิมพ์รายละเอียดบุคคล/ที่อยู่สำนักงานในหน้านี้)
    ...pl.map((x, i) => slotRow([[i === 0 ? 'ข้าพเจ้า' : 'และ', partyName(x), 48]], { indent: 1.5 })),
    slotRow([['ขอแต่งให้', counselName(cn), 30], ['ทนายความใบอนุญาตที่', cn.license, 14]]),
    p([t('เป็นทนายความของข้าพเจ้าในคดีนี้ และให้มีอำนาจ '), ...(cn.powers || c.powers ? [val('* ' + (cn.powers || c.powers))] : [t('* '), dots(40)])], { indent: 0, justify: true, tailFill: true }), // เส้นจุดต่อท้ายถึงขอบขวาบรรทัดสุดท้าย
    p([t('ข้าพเจ้ายอมรับผิดชอบตามที่ '), ...(counselName(cn) ? [val(counselName(cn))] : [dots(30)]), t(' ทนายความจะได้ดำเนินกระบวน⁠พิจารณาต่อไปตามกฎหมาย')], { indent: 1.5, justify: true }), // ⁠ = ไม่ตัดบรรทัดกลาง “กระบวนพิจารณา”
    sigBlock(pl.map((x) => ({ label: 'ผู้แต่งทนายความ', name: `(${partyName(x)})` }))),
    // หมายเหตุมาตรา ๖๒ อยู่หน้าแรกครั้งเดียว (ผู้ใช้วางข้อความซ้ำสองครั้ง — ใช้ครั้งเดียวตามแบบ) แล้วค่อยพลิกไปด้านหลัง
    p([{ text: 'หมายเหตุ', b: true, u: true }, t(' ' + ft('attorney.note'))], { indent: 0, small: true, justify: true }),
    { t: 'flip' },
    { t: 'pagebreak' },
    ...attorneyAcceptBlocks(c),
  ];
  return { id: 'attorney', title: 'ใบแต่งทนายความ', fitFront: true, blocks };
}

function proxyDoc(c, idx) {
  const pl = filers(c);
  const h = c.proxy?.holder || {};
  return {
    id: 'proxy', title: 'ใบมอบอำนาจ',
    blocks: [
      top(c, '๑๐', 'ใบมอบอำนาจ'),
      courtBlock(c, undefined, ownDate(c, 'proxy')),
      betweenBlock(c),
      ...(() => {
        // ลำดับผู้มอบอำนาจ เช่น จำเลยที่ ๒ (proxy.grantorNo ไม่บังคับ): ใช้คู่ความลำดับนั้น
        const gNo = cleanRoleNo(c.proxy?.grantorNo);
        const nth = gNo ? (specificPartyByRoleNo(c, filerWord(c), gNo) || caseFilerAsNumberedParty(c, filerWord(c), gNo)) : null;
        if (nth) return [p([t('ข้าพเจ้า '), ...personRuns(nth, nthLabel(filerWord(c), gNo))], { indent: 1.5, justify: true })];
        return pl.slice(0, 1).map((x) => p([t('ข้าพเจ้า '), ...personRuns(x, pl.length > 1 || cleanRoleNo(x.roleNo) ? partyLabel(c, x) : filerWord(c))], { indent: 1.5, justify: true }));
      })(),
      p([t('ขอมอบอำนาจให้ '), ...personRuns(h, '')], { indent: 0, justify: true }),
      p([t('ทำการแทน โดยข้าพเจ้ายอมรับผิดชอบในการที่ผู้รับมอบอำนาจของข้าพเจ้าได้ทำการไปนั้นทุกประการ ในกิจการดังที่จะกล่าวต่อไปนี้ '), ...(c.proxy?.purpose ? [val(c.proxy.purpose)] : [dots(50)])], { indent: 0, justify: true }),
      sigBlock([
        { label: 'ผู้มอบอำนาจ', name: (() => { const gNo = cleanRoleNo(c.proxy?.grantorNo); const nth = gNo ? (specificPartyByRoleNo(c, filerWord(c), gNo) || caseFilerAsNumberedParty(c, filerWord(c), gNo)) : null; const x = nth || pl[0]; return x ? `(${partyName(x)})` : ''; })() },
        { label: 'ผู้รับมอบอำนาจ', name: h.first || h.last ? `(${partyName(h)})` : '' },
        { label: 'พยาน', name: '' }, { label: 'พยาน', name: '' },
      ]),
    ],
  };
}

/** ผู้มอบฉันทะ: grantor '' = มีทนาย → ทนายความ ไม่มี → คู่ความคนแรกฝั่งที่ยื่น ; 'counsel' | 'party' บังคับเอง */
export function mandateGrantor(c) {
  const m = c.mandate || {};
  const cn = c.counsel || {};
  const who = m.grantor === 'counsel' || m.grantor === 'party' ? m.grantor : (cn.enabled ? 'counsel' : 'party');
  const gNo = cleanRoleNo(m.grantorNo); // ลำดับคู่ความที่มอบฉันทะ เช่น จำเลยที่ ๒ (ไม่บังคับ)
  const nth = gNo ? (specificPartyByRoleNo(c, filerWord(c), gNo) || caseFilerAsNumberedParty(c, filerWord(c), gNo)) : null;
  if (who === 'counsel') {
    return { kind: 'counsel', name: counselName(cn), status: gNo ? `ทนายความ${nthLabel(filerWord(c), gNo)}` : `ทนายความ${filerWord(c)}`, license: String(cn.license || '').trim(), idCard: cn.idCard || '' };
  }
  const pl = filers(c);
  const x = nth || pl[0];
  const status = nth ? nthLabel(filerWord(c), gNo) : (x && (pl.length > 1 || cleanRoleNo(x.roleNo)) ? partyLabel(c, x) : filerWord(c));
  return { kind: 'party', name: x ? shortName(partyName(x)) : '', status, license: '', idCard: x?.idCard || '' };
}
/** ข้อความสิ่งที่มอบให้ทำแทน: “ยื่น… ต่อศาล รับ… และลงลายมือชื่อ…” */
export function mandateActsText(m = {}) {
  const doc = String(m.docText || '').trim() || 'คำร้อง คำแถลง และเอกสารต่าง ๆ';
  const parts = MANDATE_ACTS.filter(([k]) => (m.acts || []).includes(k)).map(([, s]) => s.replace('{{doc}}', doc));
  if (parts.length > 1) parts[parts.length - 1] = 'และ' + parts[parts.length - 1];
  return parts.join(' ');
}

const idDigits = (v) => toArabicDigits(v || '').replace(/\D/g, '').slice(0, 13);
/** ที่อยู่ผู้รับมอบฉันทะตามแบบ: บ้านเลขที่/หมู่/ถนน · ซอย/ตำบล · อำเภอ/จังหวัด/รหัส · โทรศัพท์/โทรสาร/อีเมล */
function mandateAddrBlocks(h = {}) {
  const a = h.address || {};
  return [
    slotRow([['อยู่บ้านเลขที่', a.no, 18], ['หมู่ที่', a.moo, 8], ['ถนน', a.road, 34]], { loose: true }),
    slotRow([['ตรอก/ซอย', a.soi, 28], ['ตำบล/แขวง', a.sub, 32]], { loose: true }),
    slotRow([['อำเภอ/เขต', a.district, 22], ['จังหวัด', a.province, 22], ['รหัสไปรษณีย์', a.zip, 12]], { loose: true }),
    slotRow([['โทรศัพท์', h.phone, 18], ['โทรสาร', h.fax, 16], ['ไปรษณีย์อิเล็กทรอนิกส์', h.email, 20]], { loose: true }),
  ];
}

/** ใบมอบฉันทะ — มอบให้ผู้ถือไปยื่น/รับเอกสารแทนในคดีนี้ */
function mandateDoc(c) {
  const m = normMandate(c.mandate);
  const g = mandateGrantor(c);
  const h = m.holder || {};
  const hName = partyName(h);
  const acts = mandateActsText(m);
  const extra = String(m.extra || '').trim();
  return {
    id: 'mandate', title: 'ใบมอบฉันทะ',
    fitFront: true, // ใบมอบฉันทะต้องอยู่แผ่นเดียว: ถ้าล้น (เช่น ข้อความกิจการยาว) ย่อทั้งแผ่น ไม่ให้ลายมือชื่อหลุดไปแผ่นสอง
    blocks: [
      top(c, '', 'ใบมอบฉันทะ'),
      // ใบมอบฉันทะไม่ต้องลงวันที่: ไม่กรอกวันที่ของใบนี้ = เว้นจุดทั้งวัน เดือน ปี (ไม่ใช้วันที่ของคดี)
      courtBlock({ ...c, date: {} }, undefined, m.date),
      betweenBlock(c),
      // ตามแบบ: ข้าพเจ้า …… / เลขประจำตัวประชาชน ⬜-⬜⬜⬜⬜-… / ขอมอบฉันทะให้ …… / เลขบัตร / ที่อยู่ ๔ บรรทัด
      slotRow([['ข้าพเจ้า', g.name ? `${g.name} ${g.status}` : '', 72]], { indent: 1.5, loose: true }),
      { t: 'idrow', value: idDigits(g.idCard), loose: true },
      slotRow([['ขอมอบฉันทะให้', hName, 70]], { loose: true }),
      { t: 'idrow', value: idDigits(h.idCard), loose: true },
      ...mandateAddrBlocks(h),
      p([t('ทำการแทน โดยข้าพเจ้ายอมรับผิดชอบในการที่ผู้รับมอบฉันทะของข้าพเจ้าได้ทำการไปนั้นทุกประการ ในกิจการดังที่จะกล่าวต่อไปนี้')], { indent: 0, justify: true }),
      // กิจการที่มอบ: ติ๊กไว้ = พิมพ์บนเส้นจุด ; ไม่ติ๊ก = เส้นจุดว่าง ๓ บรรทัดให้เขียนเอง
      ...(acts || extra
        ? [p([val([acts, extra].filter(Boolean).join(' ') + ' ในคดีนี้')], { indent: 0, justify: true })]
        : [{ t: 'lines', n: 3, loose: true }]),
      sigBlock([
        { label: 'ผู้มอบฉันทะ', name: g.name ? `(${g.name})` : '' },
        { label: 'ผู้รับมอบฉันทะ', name: hName ? `(${hName})` : '' },
        { label: 'พยาน', name: '' },
        { label: 'พยาน', name: '' },
      ]),
    ],
  };
}

/** “วันที่ … เวลา … นาฬิกา” — ไม่ระบุวันนัด ให้เว้นเป็น วันที่ ........ เดือน ................ พ.ศ. .................. */
function whenRuns(hd, time, tw = 10) {
  return [hd ? t(' วันที่ ') : t(' วันที่ ........ เดือน ................ พ.ศ. ..................'), ...(hd ? [val(hd)] : []), t(' เวลา '), time ? val(time) : dots(tw), t(' นาฬิกา')];
}

/**
 * ป้ายกำกับหมาย (ไม่บังคับ): บรรทัด ๑ “หมายศาล” / “หมายนำ” · บรรทัด ๒ “ไม่มีผู้รับโดยชอบให้ปิดหมาย” / “ไปรษณีย์”
 * พิมพ์ตัวหนาชิดซ้ายใต้ชื่อแบบ (ระดับบรรทัดในพระปรมาภิไธย/ศาล) และซ้ำข้างช่องลงชื่อผู้รับหมายท้ายใบรับ ; ไม่ติ๊กเลย = null
 */
export const WRIT_KINDS = ['หมายศาล', 'หมายนำ'];
export const WRIT_SERVES = ['ไม่มีผู้รับโดยชอบให้ปิดหมาย', 'ไปรษณีย์'];
function writMarks(src, at = '') {
  const kind = WRIT_KINDS.includes(src?.writKind) ? src.writKind : '', serve = WRIT_SERVES.includes(src?.writServe) ? src.writServe : '';
  return kind || serve ? [{ t: 'marks', kind, serve, at }] : [];
}

/** หมายนัดไต่สวนมูลฟ้อง (อาญา) / หมายเรียกและสำเนาคำฟ้อง (แพ่ง) — จำเลยหลายคนออกแยกเป็นฉบับต่อคน (target = จำเลยที่รับหมาย) */
function summonsDoc(c, idx, data = {}, target = null) {
  if (c.type === 'civil') return civilSummonsDoc(c, data, target);
  const df = defendants(c);
  const multi = df.length > 1 && !!target;
  const h = c.hearing || {};
  const hd = h.date ? longDate({ d: +h.date.slice(8), m: +h.date.slice(5, 7), y: +h.date.slice(0, 4) + 543 }) : '';
  const d0 = target || df[0];
  const phone = (data.courtPhones || {})[c.court] || '';
  const dName = multi ? partyName(d0) : groupName(c, 'defendant'), allD = groupName(c, 'defendant'), pName = groupName(c, 'plaintiff');
  const dWord = multi ? partyLabel(c, d0) : (df.length > 1 ? 'จำเลยทั้งหมด' : 'จำเลย');
  return {
    id: multi ? `summons-${d0.id}` : 'summons',
    fitFront: true, // แผ่นเดียวเท่านั้น: ข้อมูลยาวให้ย่อทั้งแผ่น ห้ามล้นไปแผ่นที่สอง (paginate.js)
    title: multi ? `หมายนัดไต่สวนมูลฟ้อง – ${partyLabel(c, d0)} ${partyName(d0)}` : 'หมายนัดไต่สวนมูลฟ้อง (ร่าง)',
    blocks: [
      top(c, '๑๙ ตรี', 'หมายนัด\nไต่สวนมูลฟ้อง', { courtUse: true }),
      ...writMarks(h),
      { t: 'center', text: 'ในพระปรมาภิไธยพระมหากษัตริย์', b: true, big: true, royal: true },
      courtBlock(c, 'อาญา', ownDate(c, 'summons')),
      betweenBlock(c),
      p([t('หมายถึง '), val(dName), t(' ' + dWord)], { indent: 0 }),
      p([t(ft('summons.body')), ...whenRuns(hd, h.time, 10)], { indent: 1.5, justify: true }),
      p([t('เพราะฉะนั้น จึงแจ้งมาเพื่อทราบ')], { indent: 1.5 }),
      sigBlock([{ label: 'ผู้พิพากษา', name: '' }], true),
      p([t('ศาล '), val(courtShort(c.court))], { indent: 0 }),
      p([t('โทรศัพท์ '), phone ? val(phone) : dots(14)], { indent: 0 }),
      { t: 'rule' },
      p([t('ผู้รับหมาย '), ...(d0 ? fields([...addrPairs(d0.address), ['โทรศัพท์', d0.phone]], ' ', true) : [dots(40)])], { indent: 0, fit: true }),
      { t: 'center', text: 'ใบรับหมายนัดไต่สวนมูลฟ้อง', u: true, b: false },
      p([t('วันที่ ........ เดือน ................ พ.ศ. .................. ข้าพเจ้า '), val(dName), t(' ได้รับหมายนัดไต่สวนมูลฟ้องของศาล'), val(courtShort(c.court)), t(' ในคดีระหว่าง '), val(pName), t(' โจทก์ '), val(allD), t(' จำเลย ซึ่งนัดไต่สวนมูลฟ้อง'), ...whenRuns(hd, h.time, 8), t(' ไว้แล้ว')], { indent: 1.5, justify: true }),
      ...writMarks(h, 'sig'),
      sigBlock([{ label: 'ผู้รับหมาย', name: '' }, { label: 'ผู้ส่งหมาย', name: '' }], true),
      p([{ text: 'หมายเหตุ', u: true }, t(' ' + ft('summons.note'))], { indent: 0, small: true, fit: true }),
    ],
  };
}

/** หมายเรียกและสำเนาคำฟ้อง (คดีแพ่ง แบบ ๑๙) — ให้จำเลยยื่นคำให้การภายใน ๑๕ วัน ; ระบุวิธีส่ง (ไปรษณีย์อิเล็กทรอนิกส์ = พิมพ์อีเมลผู้รับหมาย) */
function civilSummonsDoc(c, data = {}, target = null) {
  const df = defendants(c);
  const multi = df.length > 1 && !!target;
  const h = hearingParts(c);
  const d0 = target || df[0];
  const phone = (data.courtPhones || {})[c.court] || '';
  const dName = multi ? partyName(d0) : groupName(c, 'defendant'), allD = groupName(c, 'defendant'), pName = groupName(c, 'plaintiff');
  const dWord = multi ? partyLabel(c, d0) : (df.length > 1 ? 'จำเลยทั้งหมด' : 'จำเลย');
  const byEmail = d0 && partyDeliver(c, d0) === 'email', mail = String(d0?.email || '').trim();
  return {
    id: multi ? `summons-${d0.id}` : 'summons',
    fitFront: true,
    title: multi ? `หมายเรียกและสำเนาคำฟ้อง – ${partyLabel(c, d0)} ${partyName(d0)}` : 'หมายเรียกและสำเนาคำฟ้อง (ร่าง)',
    blocks: [
      top(c, '๑๙', 'หมายเรียก\nและสำเนาคำฟ้อง', { courtUse: true }),
      ...writMarks(c.hearing || {}),
      { t: 'center', text: 'ในพระปรมาภิไธยพระมหากษัตริย์', b: true, big: true, royal: true },
      courtBlock(c, undefined, ownDate(c, 'summons')),
      betweenBlock(c),
      p([t('หมายถึง '), val(dName), t(' ' + dWord)], { indent: 0 }),
      p(d0 ? fields([...addrPairs(d0.address), ['โทรศัพท์', d0.phone]], ' ', true) : [dots(40)], { indent: 0, fit: true }),
      ...(byEmail ? [p([t('ส่งทางไปรษณีย์อิเล็กทรอนิกส์ '), mail ? val(mail) : dots(30)], { indent: 0 })] : []),
      p([t(ft('summons.civil.body')), ...(h.hd ? [t(' และศาลนัดพิจารณา'), ...whenRuns(h.hd, h.time, 10)] : [])], { indent: 1.5, justify: true }),
      p([t('เพราะฉะนั้น จึงแจ้งมาเพื่อทราบ')], { indent: 1.5 }),
      sigBlock([{ label: 'ผู้พิพากษา', name: '' }], true),
      p([t('ศาล '), val(courtShort(c.court))], { indent: 0 }),
      p([t('โทรศัพท์ '), phone ? val(phone) : dots(14)], { indent: 0 }),
      { t: 'rule' },
      { t: 'center', text: 'ใบรับหมายเรียกและสำเนาคำฟ้อง', u: true, b: false },
      p([t(BLANK_DATE + ' ข้าพเจ้า '), val(dName), t(' ได้รับหมายเรียกและสำเนาคำฟ้องของศาล'), val(courtShort(c.court)), t(' ในคดีระหว่าง '), val(pName), t(' โจทก์ '), val(allD), t(' จำเลย ไว้แล้ว')], { indent: 1.5, justify: true }),
      ...writMarks(c.hearing || {}, 'sig'),
      sigBlock([{ label: 'ผู้รับหมาย', name: '' }, { label: 'ผู้ส่งหมาย', name: '' }], true),
      p([{ text: 'หมายเหตุ', u: true }, t(' ' + ft('summons.civil.note'))], { indent: 0, small: true, fit: true }),
    ],
  };
}

// ---------- หมายเรียกพยาน: แบบ ๑๖ (พยานบุคคล) · แบบ ๑๗ (เอกสาร/วัตถุ คดีอาญา) · แบบ ๑๘ (คำสั่งเรียก เอกสาร/วัตถุ คดีแพ่ง) ----------
function hearingParts(c) {
  const h = c.hearing || {};
  const hd = h.date ? longDate({ d: +h.date.slice(8), m: +h.date.slice(5, 7), y: +h.date.slice(0, 4) + 543 }) : '';
  return { hd, time: h.time || '' };
}
/** แบบ ๑๗/๑๘ ด้านหน้าไม่ลงรายการ — ชี้ไปที่รายละเอียดท้ายหมาย/คำสั่ง (ด้านหลัง) เสมอ ไม่ว่ารายการยาวแค่ไหนด้านหน้าจึงไม่ล้น */
const ITEMS_REF = 'รายละเอียดปรากฏตามท้ายคำสั่งนี้';
const BLANK_DATE = 'วันที่ ........ เดือน ................ พ.ศ. ..................';
const dateRuns = (hd) => (hd ? [t('วันที่ '), val(hd)] : [t(BLANK_DATE)]);

/** ข้อความแม่แบบ {ตัวแปร} → runs (ค่าเป็นข้อความ = ค่าที่กรอก, เป็นอาร์เรย์ = runs สำเร็จรูป, ว่าง = ขีดจุด) */
function tplRuns(raw, vars) {
  const out = [];
  String(raw).split(/(\{\w+\})/).forEach((part) => {
    const m = /^\{(\w+)\}$/.exec(part);
    if (!m) { if (part) out.push(t(part)); return; }
    const v = vars[m[1]];
    if (Array.isArray(v)) out.push(...v); else out.push(v ? val(String(v)) : dots(14));
  });
  return out;
}

/** แม่แบบหลายบรรทัด → ย่อหน้า (บรรทัดแรกย่อหน้า 1.5 ซม. บรรทัดถัดไปชิดซ้ายตามแบบพิมพ์ศาล); lead = runs นำหน้าย่อหน้าแรก */
function tplParas(raw, vars, lead = [], first = 1.5) {
  return String(raw).split(/\n+/).map((s) => s.trim()).filter(Boolean)
    .map((s, i) => p([...(i ? [] : lead), ...tplRuns(s, vars)], { indent: i ? 0 : first, justify: true }));
}

/** ที่อยู่ผู้รับหมายตามช่องของแบบพิมพ์ศาล — ไม่มีข้อมูลเลยให้เว้นเป็นจุดไข่ปลาให้เขียนเติม */
function witnessAddrRuns(w, useLegacy = true) {
  const phone = String(w.phone || '').trim(), legacy = useLegacy ? String(w.address || '').trim() : '';
  if (witnessHasAddr(w)) return fields([...addrPairs(witnessAddr(w)), ['โทรศัพท์', phone]], ' ', true);
  if (legacy) return [t('อยู่ '), val(legacy), ...(phone ? [t(' โทรศัพท์ '), val(phone)] : [])];
  if (phone) return fields([...addrPairs(witnessAddr(w)), ['โทรศัพท์', phone]], ' ', true);
  return [t('อยู่บ้านเลขที่ '), dots(8), t(' หมู่ที่ '), dots(5), t(' ถนน '), dots(12), t(' ตรอก/ซอย '), dots(12), t(' ตำบล/แขวง '), dots(12),
    t(' อำเภอ/เขต '), dots(12), t(' จังหวัด '), dots(12), t(' รหัสไปรษณีย์ '), dots(7), t(' โทรศัพท์ '), dots(12)];
}

/** “ด้วย โจทก์ โดย … ทนายความ …” — ไม่มีทนายความ = “ด้วย โจทก์” (โจทก์อ้างพยานเอง) */
function citeByRuns(c) {
  const cn = c.counsel, side = filerAll(c);
  return [t('ด้วย '), val(side), ...(cn?.enabled && (cn.first || cn.last) && !c.options?.wsumNoCounsel ? [t(' โดย '), val(counselName(cn)), t(' ทนายความ '), val(side)] : [])];
}

/** แบบ ๑๗/๑๘: “ด้วย โจทก์ โดย ชื่อทนาย ทนายความ โจทก์” — ไม่มีทนายความ = เว้นช่องไว้ (จุดไข่ปลา) ให้เขียนเติมเอง */
function citeByRunsItem(c) {
  const cn = c.counsel, side = filerAll(c);
  const has = cn?.enabled && (cn.first || cn.last) && !c.options?.wsumNoCounsel; // options.wsumNoCounsel = ไม่ใส่ชื่อทนายความในหมายเรียกพยาน (เว้นช่องว่าง)
  return [t('ด้วย '), val(side), t(' โดย '), has ? val(counselName(cn)) : dots(18), t(' ทนายความ '), has ? val(side) : dots(8)];
}

function witnessSummonsDoc(c, data, g) {
  const crim = c.type !== 'civil', person = g.kind === 'person';
  const h = hearingParts(c);
  const phone = (data.courtPhones || {})[c.court] || '', court = courtShort(c.court);
  const pName = groupName(c, 'plaintiff'), allD = groupName(c, 'defendant');
  const w0 = g.rows[0].w;
  const courtVal = court ? val(court) : dots(18);
  const blocks = [
    top(c, person ? '๑๖' : crim ? '๑๗' : '๑๘', person ? 'หมายเรียก\nพยานบุคคล' : crim ? 'หมายเรียกพยานเอกสาร\nหรือพยานวัตถุ (คดีอาญา)' : 'คำสั่งเรียกพยานเอกสาร\nหรือพยานวัตถุ (คดีแพ่ง)', { courtUse: true }),
    ...writMarks(w0),
    { t: 'center', text: 'ในพระปรมาภิไธยพระมหากษัตริย์', b: true, big: true, royal: true },
    courtBlock(c, undefined, wsDateOf(c, g.id, 'date')),
    betweenBlock(c),
  ];
  if (person) {
    const name = w0.name.trim(), pos = witnessWho(w0).pos;
    blocks.push(
      p([t('หมายถึง '), val(name), ...(pos ? [t(' '), val(pos)] : [])], { indent: 0 }), // ชื่อ + ตำแหน่ง/ยศ ต่อกันบรรทัดเดียว (ไม่มีตำแหน่ง = ชื่ออย่างเดียว)
      p(witnessAddrRuns(w0), { indent: 0, justify: true }),
      ...tplParas(ft('wsum.person.cite'), { when: whenRuns(h.hd, h.time, 10) }, [...citeByRuns(c), t(' ')]),
      sigBlock([{ label: 'ผู้พิพากษา', name: '' }], true),
      p([t('ศาล '), courtVal], { indent: 0 }),
      p([t('โทรศัพท์ '), phone ? val(phone) : dots(14)], { indent: 0 }),
      { t: 'flip' },
      { t: 'rule' },
      { t: 'center', text: 'ใบรับหมายเรียกพยานบุคคล', u: true },
      p([t(BLANK_DATE + ' ข้าพเจ้า '), val(name), ...(pos ? [t(' '), val(pos)] : []), t(' ได้รับหมายเรียกพยานของศาล'), courtVal, t(' ซึ่งได้กำหนดให้ข้าพเจ้าไปเบิกความเป็นพยาน ในคดีระหว่าง '), val(pName), t(' โจทก์ '), val(allD), t(' จำเลย'), ...whenRuns(h.hd, h.time, 8), t(' ไว้แล้ว')], { indent: 1.5, justify: true }),
      ...writMarks(w0, 'sig'),
      sigBlock([{ label: 'ผู้รับหมาย', name: '' }, { label: 'ผู้ส่งหมาย', name: '' }], true),
      { t: 'pagebreak' },
      { t: 'center', text: 'คำเตือนพยาน', u: true, b: true },
      p([t(ft('wsum.person.warn.1'))], { indent: 1.5, justify: true }),
      p([t(ft('wsum.person.warn.2'))], { indent: 1.5, justify: true, gap: true }),
    );
    const purpose = String(w0.purpose || '').trim();
    if (purpose) blocks.push(p([t('ข้อเท็จจริงที่พยานอาจถูกซักถาม  '), val(purpose)], { indent: 0, justify: true }));
    blocks.push(
      { t: 'lines', n: purpose ? 15 : 17 },
      { t: 'rule' },
      p([{ text: 'หมายเหตุ', b: true, u: true }, t('  ' + ft('wsum.person.note'))], { indent: 0, small: true, justify: true }),
    );
    return { id: g.id, title: g.title, fitFront: true, blocks };
  }
  // เอกสาร/วัตถุ — ผู้ครอบครองรายเดียวกันรวมเป็นฉบับเดียว
  const legacyOnly = !g.holder && !witnessHasAddr(w0) && String(w0.address || '').trim();
  const holderName = g.holder || legacyOnly || '';
  const holderPos = (g.holder && g.holderPos) || ''; // ตำแหน่งมีความหมายเมื่อมีชื่อผู้ครอบครองเท่านั้น
  const items = g.rows.map((r) => r.w.name.trim());
  const itemsText = items.length > 1 ? items.map((x, i) => `(${i + 1}) ${x}`).join(' ') : items[0];
  const mark = crim ? 'หมาย' : 'คำสั่ง'; // คดีแพ่ง = “คำสั่งเรียก” · คดีอาญา = “หมายเรียก” (ตามแบบพิมพ์ศาล)
  const kindLabel = 'พยานเอกสาร/วัตถุ'; // ใช้คำเดียวกันทุกฉบับ ไม่แยกตามชนิดของรายการ (ตามที่ผู้ใช้กำหนด)
  // ตามแบบพิมพ์ศาล: เส้นจุดตำแหน่งคงที่ทุกช่อง (formrow) ข้อมูลที่กรอกพิมพ์ทับบนเส้น — ช่องว่าง = เส้นจุดเปล่าให้เขียนเติม ; ค่ายาวเกินช่องย่อตัวอักษรเอง
  const row = (cells, x = {}) => ({ t: 'formrow', cells, snug: true, ...x });
  const s = (x) => String(x ?? '').trim();
  const a = witnessAddr(w0), cn = c.counsel, side = filerAll(c), hasCn = cn?.enabled && (cn.first || cn.last) && !c.options?.wsumNoCounsel;
  const who = [holderName, holderPos].filter(Boolean).join(' ');
  const due = wsDateOf(c, g.id, 'due') || {}; // วันที่ให้ส่งหลักฐานของหมายฉบับนี้ (ว่าง = ใช้วันนัดพิจารณา)
  const hasDue = ['d', 'm', 'y'].some((k) => String(due[k] ?? '').trim() !== '');
  const hp = hasDue ? { d: String(due.d ?? '').trim(), m: THAI_MONTHS[+due.m - 1] || '', y: String(due.y ?? '').trim() } : /^\d{4}-\d{2}-\d{2}/.test(c.hearing?.date || '') ? { d: String(+c.hearing.date.slice(8, 10)), m: THAI_MONTHS[+c.hearing.date.slice(5, 7) - 1] || '', y: String(+c.hearing.date.slice(0, 4) + 543) } : { d: '', m: '', y: '' };
  const addrRows = legacyOnly
    ? [row([{ label: 'อยู่', value: '', w: 0, left: true }, { label: 'โทรศัพท์', value: s(w0.phone), w: 55 }])]
    : !witnessHasAddr(w0) && s(w0.address)
      ? [row([{ label: 'อยู่', value: s(w0.address), w: 0, left: true }, { label: 'โทรศัพท์', value: s(w0.phone), w: 55 }])]
      : [
        row([{ label: 'อยู่บ้านเลขที่', value: [s(a.no), s(a.building)].filter(Boolean).join(' '), w: 40 }, { label: 'หมู่ที่', value: s(a.moo), w: 20 }, { label: 'ถนน', value: s(a.road), w: 35 }, { label: 'ตรอก/ซอย', value: s(a.soi), w: 36 }, { label: 'ตำบล/แขวง', value: s(a.sub), w: 0 }]),
        row([{ label: 'อำเภอ/เขต', value: s(a.district), w: 46 }, { label: 'จังหวัด', value: s(a.province), w: 42 }, { label: 'รหัสไปรษณีย์', value: s(a.zip), w: 36 }, { label: 'โทรศัพท์', value: s(w0.phone), w: 0 }]),
      ];
  const recv = `${mark}เรียก`;
  const back = [
    { t: 'pagebreak' },
    { t: 'center', text: 'คำเตือน', u: true, b: true },
    p([t(ft(crim ? 'wsum.item.warn.criminal' : 'wsum.item.warn.civil'))], { indent: 1.5, justify: true, gap: true }),
    { t: 'rule' },
    { t: 'center', text: `รายละเอียดที่ต้องจัดส่งพยานหลักฐานตาม${recv}ฉบับนี้`, b: true }, // ไม่ขีดเส้นใต้ (ตามที่ผู้ใช้กำหนด)
    ...items.map((x, i) => p([t(items.length > 1 ? `(${i + 1}) ` : ''), val(x)], { indent: 0, align: 'center' })), // ด้านหลัง: ชื่อรายการพยานหลักฐานที่ต้องจัดส่ง
  ];
  // ใบรับหมาย: ลงเฉพาะชื่อผู้ครอบครอง — ไม่ต่อด้วยตำแหน่ง/ที่อยู่ ; ชื่อนิติบุคคลที่พิมพ์ที่อยู่ต่อท้ายไว้ ตัดหลัง “จำกัด” / “จำกัด (มหาชน)”
  const recvName = holderName.replace(/^(.*?จำกัด(?:\s*\(มหาชน\))?)(?=\s).*$/, '$1');
  // แบบ ๑๘ คดีแพ่ง: ลำดับบรรทัด ถ้อยคำ และตำแหน่งช่องตรงตามแบบพิมพ์ศาลทุกบรรทัด (w = มม. วัดจากแบบพิมพ์) ; แบบ ๑๗ คดีอาญาใช้โครงเดียวกัน (ตามที่ผู้ใช้กำหนด) ต่างกันที่เลขแบบ ชื่อคดี คำว่า หมายเรียก/คำสั่งเรียก และคำเตือน
  const [pre, yr] = splitYear25(hp.y), year = { label: `พ.ศ. ${pre}`, value: yr, join: !!pre };
  const addr18 = addrRows.length === 1 ? addrRows : [
    row([{ label: 'อยู่บ้านเลขที่', value: [s(a.no), s(a.building)].filter(Boolean).join(' '), w: 37.6 }, { label: 'หมู่ที่', value: s(a.moo), w: 15.7 }, { label: 'ถนน', value: s(a.road), w: 36.1 }, { label: 'ตรอก/ซอย', value: s(a.soi), w: 38.1 }, { label: 'ตำบล/แขวง', value: s(a.sub), w: 0 }]),
    row([{ label: 'อำเภอ/เขต', value: s(a.district), w: 48.4 }, { label: 'จังหวัด', value: s(a.province), w: 40.5 }, { label: 'รหัสไปรษณีย์', value: s(a.zip), w: 39.7 }, { label: 'โทรศัพท์', value: s(w0.phone), w: 0 }]),
  ];
  const front = blocks.map((b) => (b.royal ? { ...b, royal: false, f18: true } : ['top', 'court', 'between'].includes(b.t) ? { ...b, f18: true } : b));
  return { id: g.id, title: g.title, fitFront: true, f18: true, blocks: [
    ...front,
    row([{ label: crim ? 'หมายถึง' : 'ถึง', value: who, w: 0, left: true }]),
    ...addr18,
    ...(crim ? [ // แบบ ๑๗: “อ้าง” ขึ้นบรรทัดใหม่
      row([{ label: 'ด้วย', value: side, w: 33 }, { label: 'โดย', value: hasCn ? counselName(cn) : '', w: 90 }, { label: 'ทนายความ', value: hasCn ? side : '', w: 0 }]),
      row([{ label: 'อ้าง', value: `${kindLabel} รายละเอียดปรากฏตามท้าย${mark}นี้`, w: 0, after: 'ซึ่งมีอยู่ที่ท่านเป็นพยาน' }]),
    ] : [ // แบบ ๑๘: “อ้าง” อยู่บรรทัดเดียวกับ “ด้วย”
      row([{ label: 'ด้วย', value: side, w: 27 }, { label: 'โดย', value: hasCn ? counselName(cn) : '', w: 56.6 }, { label: 'ทนายความ', value: hasCn ? side : '', w: 38.6 }, { label: 'อ้าง', value: kindLabel, w: 0 }]),
      row([{ label: '', value: `รายละเอียดปรากฏตามท้าย${mark}นี้`, w: 0, after: 'ซึ่งมีอยู่ที่ท่านเป็นพยาน' }]),
    ]),
    row([{ label: 'เพราะฉะนั้น ให้ท่านจัดการส่ง', value: `${kindLabel}ตามรายละเอียดท้าย${mark}นี้`, w: 0 }], { indent: 1.97 }),
    row([{ label: 'ดังกล่าวแล้วไปยังศาล', value: court, w: 83.7 }, { label: '\u00a0ก่อนวันที่', value: hp.d, w: 23.4 }, { label: 'เดือน', value: hp.m, w: 37.9 }, { ...year, w: 0 }]),
    p([t(`เพื่อประกอบการพิจารณาต่อไป (ให้ดูคำเตือนหลัง${mark}นี้)`)], { indent: 0 }),
    { ...sigBlock([{ label: 'ผู้พิพากษา', name: '' }], true), bare: true },
    row([{ label: 'ศาล', value: court, w: textEm(court) > 7 ? 110 : 53.7 }, { label: '(พลิก)', w: 0, plain: true, right: true }]),
    row([{ label: 'โทรศัพท์', value: phone, w: 53.7 }, { label: '', w: 0, plain: true }]),
    ...(crim ? [{ t: 'rule' }] : [row([{ label: '', value: '', w: 0 }])]), // คั่นใบรับ: อาญา = เส้นทึบ · แพ่ง = เส้นจุดเต็มบรรทัด
    { t: 'center', text: `ใบรับ${recv}พยานเอกสารหรือพยานวัตถุ`, u: true },
    ...(crim ? [ // ใบรับหมายคดีอาญา (ตามรูปที่ผู้ใช้กำหนด): วันที่ชิดขวา · ข้าพเจ้าขึ้นบรรทัดใหม่ · ปี พ.ศ. เต็มบนเส้น · มีคำว่า ลงชื่อ
      row([{ label: '', w: 0, plain: true }, { label: 'วันที่', value: '', w: 30 }, { label: 'เดือน', value: '', w: 45 }, { label: 'พ.ศ.', value: '', w: 32 }]),
      row([{ label: 'ข้าพเจ้า', value: recvName, w: 0, left: true, after: `ได้รับ${recv}พยานเอกสารหรือพยานวัตถุของ` }]),
      row([{ label: 'ศาล', value: court, w: 62 }, { label: 'ซึ่งได้กำหนดให้ข้าพเจ้าส่ง', value: `${kindLabel}ตามรายละเอียดท้าย${mark}นี้`, w: 0 }]),
      row([{ label: 'ไปประกอบการพิจารณา ในคดีระหว่าง', value: pName, w: 0, left: true, after: 'โจทก์' }]),
      row([{ label: '', value: allD, w: 72, left: true, after: 'จำเลย' }, { label: 'ก่อนวันที่', value: hp.d, w: 27 }, { label: 'เดือน', value: hp.m, w: 33 }, { label: 'พ.ศ.', value: hp.y, w: 0, after: 'ไว้แล้ว' }]),
    ] : [
      row([{ label: 'วันที่', value: '', w: 16 }, { label: 'เดือน', value: '', w: 36 }, { label: 'พ.ศ. ๒๕', value: '', w: 21.7 }, { label: 'ข้าพเจ้า', value: recvName, w: 0 }], { indent: 2.1 }),
      row([{ label: `ได้รับ${recv}พยานเอกสารหรือพยานวัตถุของศาล`, value: court, w: 0, after: 'ซึ่งได้กำหนดให้ข้าพเจ้าส่ง' }]),
      row([{ label: '', value: `${kindLabel}ตามรายละเอียดท้าย${mark}นี้`, w: 0 }]),
      row([...(textEm(pName) > 9 ? [] : [{ label: '', value: '', w: 47 }]), { label: 'ไปประกอบการพิจารณา ในคดีระหว่าง', value: pName, w: 0, after: 'โจทก์' }]), // ชื่อยาว: ใช้ทั้งบรรทัด ไม่ย่อจนตกสองบรรทัด
      row([{ label: '', value: allD, w: 69, after: 'จำเลย' }, { label: '\u00a0ก่อนวันที่', value: hp.d, w: 24.8 }, { label: 'เดือน', value: hp.m, w: 39.4 }, { ...year, w: 0, after: 'ไว้แล้ว' }]),
    ]),
    ...writMarks(w0, 'sig'),
    { ...sigBlock([{ label: `ผู้รับ${mark}`, name: '' }, { label: `ผู้ส่ง${mark}`, name: '' }], true), ...(crim ? {} : { bare: true }) },
    ...back,
  ] };
}

/** จำนวนเงินที่พิมพ์ในหมายอายัด: 8200 → 8,200.00 ; อ่านเป็นตัวเลขไม่ได้ = พิมพ์ตามที่กรอก */
export function freezeAmountText(v) {
  const s = String(v ?? '').trim();
  if (!s) return '';
  const n = toNum(s.replace(/บาท/g, '').trim());
  return Number.isFinite(n) && n > 0 ? n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : s;
}

/** หมายอายัดชั่วคราว (ถึงธนาคาร) — คดีแพ่ง ฉบับละบัญชี ; ไม่พิมพ์ชื่อผู้พิพากษาและตราศาล (เว้นที่ลงลายมือชื่อไว้ให้ศาล) */
function freezeDoc(c, f, id) {
  const s = (x) => String(x ?? '').trim(), bank0 = s(f.bank), bank = bank0 && !/ธนาคาร|bank/i.test(bank0) ? `ธนาคาร ${bank0}` : bank0, what = s(f.what);
  return {
    id, fitFront: true,
    title: `หมายอายัดชั่วคราว (ถึงธนาคาร)${bank ? ` – ${bank}` : ''}${s(f.accNo) ? ` บัญชี ${s(f.accNo)}` : ''}`,
    blocks: [
      top(c, '', 'หมายอายัด\nชั่วคราว\n(ถึงธนาคาร)', { courtUse: true }),
      { t: 'center', text: 'ในพระปรมาภิไธยพระมหากษัตริย์', b: true, big: true, royal: true },
      courtBlock(c, undefined, f.date),
      betweenBlock(c),
      p([t('หมายถึง '), bank ? val(bank) : dots(40)], { indent: 0 }),
      ...tplParas(ft('freeze.body'), {
        applicant: [val(groupName(c, 'plaintiff')) || dots(24), t(' โจทก์')], bank, acc: s(f.accNo), name: s(f.accName), amount: freezeAmountText(f.amount),
        what: what ? [t(' '), val(what)] : [],
      }),
      ...tplParas(ft('freeze.order'), { days: s(f.days) }),
      sigBlock([{ label: 'ผู้พิพากษา', name: '' }]),
    ],
  };
}

/** คำให้การจำเลย (แบบ ๑๑) — ข้อความบนเส้นจุดเต็มหน้า หมายเหตุ/ลงชื่อท้ายหน้าแรก เลขหน้าตั้งแต่หน้าสอง (โครงเดียวกับแบบ ๗) */
function answerDoc(c, idx) {
  const df = defendants(c);
  const d = df.find((x) => x.id === c.answer?.defendantId) || df[0];
  if (!d) return null;
  const items = textToItems(c.answer?.text);
  const role = df.length > 1 || cleanRoleNo(d.roleNo) ? partyLabel(c, d) : 'จำเลย';
  const head = [
    top(c, '๑๑', 'คำให้การจำเลย', { courtUse: true }),
    courtBlock(c, undefined, ownDate(c, 'answer')),
    betweenBlock(c),
    ...personRows(d, role, { answer: true, indent: ITEM_INDENT }),
    p([t(ft('answer.intro'))], { indent: 0 }),
  ];
  return ruledDoc({ id: 'answer', title: 'คำให้การจำเลย' }, 'คำให้การ', head,
    [...(items.length ? items.flatMap((it, i) => itemParas(i + 1, it, c, idx)) : blankRuled()), p([t(ft('motion.closing.2'))], { align: 'right' })],
    [{ ...sigBlock([{ label: role, name: `(${partyName(d)})` }]), grp: 'sign' }, ...authorLine(c, 'คำให้การ', d, c.answer)],
    { signer: role, note: ft('answer.note') });
}

/** สัญญาประนีประนอมยอมความ (แบบ ๒๙) */
function settlementDoc(c, idx) {
  const pl = plaintiffs(c), df = defendants(c);
  const clauses = (c.settlement?.clauses || []).map((x) => (x.text || '').trim()).filter(Boolean);
  const names = (list) => list.map(partyName).filter(Boolean).join(' และ ');
  const blocks = [
    top(c, '๒๙', 'สัญญาประนีประนอมยอมความ'),
    courtBlock(c, undefined, ownDate(c, 'settlement')),
    betweenBlock(c),
    p([t('เรื่อง '), c.settlement?.subject ? val(c.settlement.subject) : dots(40)], { indent: 0 }),
    p([t('ข้าพเจ้า '), val(names(pl)), t(` ${pl.length > 1 ? 'โจทก์ทั้งหมด' : 'โจทก์'} กับ `), val(names(df)), t(` ${df.length > 1 ? 'จำเลยทั้งหมด' : 'จำเลย'}`)], { indent: 1.5, justify: true }),
    p([t('ขอทำสัญญาประนีประนอมยอมความต่อหน้าศาล มีข้อความตามที่จะกล่าวต่อไปนี้')], { indent: 0 }),
  ];
  if (clauses.length) clauses.forEach((cl, i) => blocks.push(...itemParas(i + 1, cl, c, idx)));
  else blocks.push(p([itemLabel(1), t(' '), dots(60)], { indent: 1.5 }), { t: 'lines', n: 8 });
  blocks.push(
    p([t(ft('settlement.closing'))], { indent: 1.5, justify: true, gap: true }),
    sigBlock([
      ...pl.map((x) => ({ label: pl.length > 1 || x.title || cleanRoleNo(x.roleNo) ? partyLabel(c, x) : roleWord(c, 'plaintiff'), name: `(${partyName(x)})` })),
      ...df.map((x) => ({ label: df.length > 1 || x.title || cleanRoleNo(x.roleNo) ? partyLabel(c, x) : roleWord(c, 'defendant'), name: `(${partyName(x)})` })),
      { label: 'พยาน', name: '' },
    ]),
  );
  return { id: 'settlement', title: 'สัญญาประนีประนอมยอมความ', blocks };
}

/** ข้อความจากแม่แบบที่มี {ตัวแปร} → runs : ค่าเป็นสตริง (ว่าง = จุดไข่ปลา) หรือ run/รายการ run ที่เตรียมไว้แล้ว */
function ftRuns(key, vars) {
  const raw = ft(key, Object.fromEntries(Object.keys(vars).map((k) => [k, `\u0000${k}\u0000`])));
  const out = [];
  raw.split('\u0000').forEach((s, i) => {
    if (i % 2 === 0) { if (s) out.push(t(s)); return; }
    const v = vars[s];
    if (typeof v === 'string') out.push(v ? val(v) : dots(12));
    else if (Array.isArray(v)) out.push(...v);
    else if (v) out.push(v);
  });
  return out;
}

/** สิ่งที่อุทธรณ์คัดค้านได้ (ตัวเลือกในหน้ากรอก — พิมพ์เองได้) */
export const APPEAL_AGAINST = ['คำพิพากษา', 'คำสั่ง', 'คำพิพากษาตามสัญญาประนีประนอมยอมความ'];
/** อุทธรณ์ คำแก้อุทธรณ์ ฎีกา คำแก้ฎีกา: เลขแบบ [ตัวฟ้อง, ท้าย] · ป้ายลงชื่อ · reply = เอกสารของอีกฝ่ายที่แก้ (ข้อมูลอยู่ที่ c[key]) */
export const APPEAL_FORMS = {
  appeal: { no: ['๓๒', '๓๓'], noun: 'อุทธรณ์', signer: 'ผู้อุทธรณ์' },
  appealReply: { no: ['๓๔', '๓๕'], noun: 'คำแก้อุทธรณ์', signer: 'ผู้แก้อุทธรณ์', reply: 'อุทธรณ์' },
  supreme: { no: ['๓๖', '๓๗'], noun: 'ฎีกา', signer: 'ผู้ฎีกา' },
  supremeReply: { no: ['๓๘', '๓๙'], noun: 'คำแก้ฎีกา', signer: 'ผู้แก้ฎีกา', reply: 'ฎีกา' }, // แบบพิมพ์ ๓๙ พิมพ์ “ผู้ฎีกา” แต่ผู้ลงชื่อคือผู้แก้ฎีกา
};
/** ผู้อุทธรณ์/ผู้แก้/ผู้ฎีกา: คู่ความฝั่งที่เปิดอยู่ (เลือกบางคนด้วย partyIds — ไม่เลือก/เลือกไม่ตรง = ทุกคน) */
export function appellants(c, key = 'appeal') {
  const all = filers(c), ids = Array.isArray(c[key]?.partyIds) ? c[key].partyIds : [];
  const sel = all.filter((x) => ids.includes(x.id));
  return sel.length ? sel : all;
}
/** ชื่ออีกฝ่ายที่ยื่นอุทธรณ์/ฎีกา (ใช้ในคำแก้) — ไม่ได้พิมพ์เอง = คู่ความอีกฝั่งของสำนวน */
export function appealOpponent(c, key) {
  const own = String(c[key]?.of || '').trim();
  if (own) return own;
  const role = filerRole(c) === 'defendant' ? 'plaintiff' : 'defendant', name = groupName(c, role);
  return name ? `${name} ${roleWord(c, role) || ''}`.trim() : '';
}
/** วันที่ (ISO) → ช่อง “วันที่ … เดือน … พ.ศ. ๒๕…” ของแบบพิมพ์ */
function dateCells(iso, lead, w, last = {}) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || ''), [pre, yr] = splitYear25(m ? String(+m[1] + 543) : '');
  return [{ label: lead, value: m ? String(+m[3]) : '', w: w[0] }, { label: 'เดือน', value: m ? THAI_MONTHS[+m[2] - 1] : '', w: w[1] }, { label: `พ.ศ. ${pre}`, value: yr, w: w[2], join: !!pre, ...last }];
}
/** ประโยคนำตามแบบพิมพ์แต่ละแบบ */
function appealIntro(c, key, a) {
  const F = APPEAL_FORMS[key], NEXT = 'มีข้อความตามที่จะกล่าวต่อไปนี้';
  const row = (cells, o) => ({ t: 'formrow', cells, ...o }), line = (s) => p([t(s)], { indent: 0 });
  if (F.reply) {
    const of = appealOpponent(c, key), after = `แล้ว ขอทำ${F.noun}`;
    const one = fitRow([{ label: `ได้รับสำเนา${F.reply}ของ`, value: of, after, w: 0 }]);
    return one ? [one, line(`ยื่นต่อศาล ${NEXT}`)] : [p([t(`ได้รับสำเนา${F.reply}ของ `), val(of), t(` ${after}ยื่นต่อศาล ${NEXT}`)], { indent: 0, justify: true })];
  }
  const what = String(a.against || '').trim() || 'คำพิพากษา', W = [23, 36, 26];
  if (key === 'supreme') {
    const court = String(a.toCourt || '').trim() || 'ศาลอุทธรณ์', lead = 'ขอยื่นฎีกาคัดค้าน';
    const one = fitRow([{ label: lead, value: what, after: court, w: 0 }, ...dateCells(a.decisionDate, 'ลงวันที่', W)]);
    return [...(one ? [one] : [p([t(`${lead} `), val(what), t(court.startsWith('ศาล') ? ` ${court}` : ` ของ ${court}`)], { indent: 0, tailFill: true }), row([...dateCells(a.decisionDate, 'ลงวันที่', [35, 70, 0])])]),
      row([{ label: 'ที่ได้อ่าน', value: String(a.readNote || '').trim(), w: 0 }, ...dateCells(a.readDate, 'เมื่อวันที่', [27, 40, 28])]), line(NEXT)];
  }
  const court = courtShort(c.court), full = what.includes('ศาล') ? what : `${what}ของศาล${court || 'ชั้นต้น'}`, lead = 'ขอยื่นอุทธรณ์คัดค้าน', to = String(a.toCourt || '').trim();
  const one = fitRow([{ label: lead, value: full, w: 0 }, ...dateCells(a.decisionDate, 'ลงวันที่', W)]);
  return [...(one ? [one] : [p([t(`${lead} `), val(full)], { indent: 0, tailFill: true }), row(dateCells(a.decisionDate, 'ลงวันที่', [35, 70, 0]))]),
    ...(to ? [row(dateCells(a.readDate, 'ที่ได้อ่านเมื่อวันที่', [55, 65, 0])), p([t('ต่อ'), val(to), t(` ${NEXT}`)], { indent: 0 })]
      : [row(dateCells(a.readDate, 'ที่ได้อ่านเมื่อวันที่', [47, 48, 0], { after: 'มีข้อความตาม' })), line('ที่จะกล่าวต่อไปนี้')])];
}
/**
 * อุทธรณ์ (๓๒+๓๓) · คำแก้อุทธรณ์ (๓๔+๓๕) · ฎีกา (๓๖+๓๗) · คำแก้ฎีกา (๓๘+๓๙) — สองฉบับคู่กัน (id '<key>' และ '<key>-tail' → ชนิดเดียวกัน)
 * ตัวฟ้อง: หัวแบบ (อุทธรณ์/ฎีกามีข้อหาและทุนทรัพย์ คำแก้ไม่มี) → “ข้าพเจ้า …” → ประโยคนำ → ข้อความบนเส้นจุดเต็มหน้า เลขหน้าตั้งแต่หน้าสอง
 * ท้าย: ไม่มีเลขคดี · จำนวนสำเนา → ลงชื่อ → ผู้เรียงและเขียนหรือพิมพ์ช่องเดียว (composerBlocks)
 */
function appealDocs(c, idx, key = 'appeal') {
  const F = APPEAL_FORMS[key], a = c[key] || {};
  const list = appellants(c, key);
  if (!list.length) return [];
  const all = filers(c), word = filerWord(c);
  const label = (x) => (all.length > 1 || cleanRoleNo(x.roleNo) ? partyLabel(c, x) : word);
  const names = list.map((x, i) => `${i ? (i === list.length - 1 ? ' และ ' : ', ') : ''}${partyName(x)} ${label(x)}`).join('') + ` ${F.signer}`;
  const items = textToItems(a.text);
  // อุทธรณ์: แอดมินแก้ประโยคนำเอง (หน้าแก้ข้อความ) → ใช้ประโยคนั้นต่อท้ายชื่อเป็นย่อหน้าเดียวตามเดิม
  const custom = key === 'appeal' && ft('appeal.intro') !== defaultFormText('appeal.intro');
  const who = list.some((x) => partyName(x)) ? names : '';
  const short = textEm('ข้าพเจ้า ' + who) * LAYOUT_DEFAULTS['font.size'] * 0.3528 < 167 - ITEM_INDENT * 10 - 4;
  const court = courtShort(c.court);
  const head = [
    top(c, F.no[0], F.noun),
    courtBlock(c, undefined, ownDate(c, key)),
    betweenBlock(c),
    ...(F.reply ? [] : chargeAmountBlocks(c, idx, a)),
    ...(custom ? [p([t('ข้าพเจ้า '), val(names), t(' '), ...ftRuns('appeal.intro', {
      what: String(a.against || '').trim() || 'คำพิพากษา', court: court ? `ศาล${court}` : 'ศาลชั้นต้น', date: isoToThaiLong(a.decisionDate), read: isoToThaiLong(a.readDate),
      to: String(a.toCourt || '').trim() ? [t(' ต่อ'), val(String(a.toCourt).trim())] : [],
    })], { indent: ITEM_INDENT, justify: true })]
      // แบบพิมพ์มีสองบรรทัดสำหรับชื่อ: ชื่อสั้น = บรรทัดที่สองเป็นเส้นจุดเปล่า
      : [p([t('ข้าพเจ้า '), ...(who ? [val(who)] : [])], { indent: ITEM_INDENT, justify: true, tailFill: true }), ...(short ? [dotLine()] : []), ...appealIntro(c, key, a)]),
  ];
  const main = ruledDoc({ id: key, title: `${F.noun} (${c.type === 'civil' ? 'แพ่ง' : 'อาญา'})` }, '', head,
    [...(items.length ? items.flatMap((it, i) => itemParas(i + 1, it, c, idx)) : blankRuled()), p([t(ft('motion.closing.2'))], { align: 'right' })], [], { noFoot: true });
  const tailDoc = { id: `${key}-tail`, title: `ท้าย${F.noun}`, blocks: [
    top(c, F.no[1], `ท้าย${F.noun}`, { showRed: false, noEmblem: true, noCase: true }),
    p(ftRuns(`${key}.copies`, { n: String(a.copies || '').trim() }), { indent: 1.5, justify: true, gap: true }),
    { ...sigBlock(list.map((x) => ({ label: F.signer, name: `(${partyName(x)})` }))), grp: 'sign' },
    ...composerBlocks(c, F.noun, list[0]),
  ] };
  // สำเนาตามจำนวนในแบบท้าย (“ยื่นสำเนามาด้วย n ฉบับ”): ชุดที่ 2 ขึ้นไปพิมพ์ “สำเนาถูกต้อง” มุมซ้ายบนของหน้าแรกทั้งสองฉบับ (ไม่เกิน 10 ชุด)
  const n = Math.min(10, Math.max(0, Math.floor(toNum(a.copies) || 0)));
  const out = [main, tailDoc];
  for (let k = 1; k <= n; k++) {
    const mark = (d) => ({ ...d, blocks: d.blocks.map((b, i) => (i === 0 && b.t === 'top' ? { ...b, copyMark: 'สำเนาถูกต้อง' } : b)) });
    out.push({ ...mark(main), id: `${key}-copy${k}`, title: `${main.title} — สำเนาชุดที่ ${k + 1}` }, { ...mark(tailDoc), id: `${key}-tail-copy${k}`, title: `${tailDoc.title} — สำเนาชุดที่ ${k + 1}` });
  }
  return out;
}

/** โหมดการส่งหมาย: cross-post | post | cross | none (รองรับข้อมูลเก่าที่เป็น boolean) */
export function serviceMode(c) {
  const svc = c.service || {};
  if (svc.mode) return svc.mode;
  return svc.crossDistrict && svc.postNotice ? 'cross-post' : svc.crossDistrict ? 'cross' : svc.postNotice ? 'post' : 'none';
}

const SERVICE_TITLES = { 'cross-post': 'ขอส่งหมายนอกเขตและปิดหมาย', post: 'ขอปิดหมาย', cross: 'ขอส่งหมายนอกเขต' };

/** คำร้องส่งหมาย/ปิดหมาย — เอกสารขั้นต่ำของชุดฟ้อง สร้างอัตโนมัติจากข้อมูลคดี (แก้ข้อความเองได้) */
function serviceDoc(c, data, idx) {
  const mode = serviceMode(c);
  if (mode === 'none') return null;
  const svc = c.service || {};
  const text = svc.custom && (svc.text || '').trim() ? svc.text : serviceMotionText(c, data);
  const d = motionDoc(c, idx, { id: 'service', title: SERVICE_TITLES[mode], text }, 0);
  return { ...d, id: 'service', title: 'คำร้อง – ' + SERVICE_TITLES[mode] };
}

/** ข้อความคำร้องขอส่งหมายนอกเขต/ปิดหมาย สร้างจากข้อมูลคดี (ตามแนวคำร้องที่ใช้จริงในศาล) */
export function serviceMotionText(c, data) {
  const idx = indexLaw(data);
  const df = defendants(c);
  const dfWord = df.length > 1 ? 'จำเลยทั้งหมด' : 'จำเลย';
  const secs = chargeSectionsText(c, idx);
  const names = (c.chargeText || '').trim() || chargeNamesText(c, idx);
  const d0 = df[0];
  const addr = d0 ? addressText(d0.address, isBkk(d0.address.province)) : '';
  const svc = c.service || {};
  const mode = serviceMode(c);
  const out = [];
  const hd = c.hearing?.date ? isoToThaiLong(c.hearing.date) : '';
  const crim = c.type !== 'civil';
  const dayTxt = hd || '........ เดือน ................ พ.ศ. ..................';  // ไม่ระบุวันนัด → เว้นว่างให้เขียนเติมเอง
  out.push(`โจทก์ได้ยื่นฟ้อง${groupName(c, 'defendant') || dfWord} เป็นจำเลยต่อศาลนี้${crim ? `ในความผิดฐาน${names || '...'}${secs ? ' ตาม' + secs : ''}` : (names ? ` เรื่อง${names}` : '')} และศาลนัด${crim ? 'ไต่สวนมูลฟ้อง' : 'พิจารณา'}ในวันที่ ${dayTxt}`);
  if (mode.includes('cross')) {
    const dom = df.length > 1
      ? df.map((d) => `${partyLabel(c, d)}มีภูมิลำเนาอยู่${addressText(d.address, isBkk(d.address.province)) || '…'}`).join(' ')
      : `${dfWord}มีภูมิลำเนาอยู่${addr ? addr + ' ' : ''}`;
    out.push(`${dom.trim()} ซึ่งอยู่นอกเขตอำนาจของศาลนี้ โจทก์จึงขอให้ศาลอนุญาตให้ส่ง${crim ? 'สำเนาคำฟ้องและหมายแจ้งวันนัดไต่สวนมูลฟ้อง' : 'หมายเรียกและสำเนาคำฟ้อง'}ไปยัง${svc.court || 'ศาลที่มีเขตอำนาจ'} เพื่อจัดการส่งให้แก่${dfWord} ณ ภูมิลำเนาดังกล่าว`);
  }
  if (mode.includes('post')) {
    const fi = serviceFeeInfo(c);
    const money = (n) => n.toLocaleString('en-US');
    const base = c.type === 'civil' ? 'ประมวลกฎหมายวิธีพิจารณาความแพ่ง มาตรา 79' : 'ประมวลกฎหมายวิธีพิจารณาความแพ่ง มาตรา 79 ประกอบประมวลกฎหมายวิธีพิจารณาความอาญา มาตรา 15';
    // วิธีส่งเลือกรายจำเลยได้: ไปรษณีย์ตอบรับด่วนพิเศษ (80 บาท/คน) · เจ้าพนักงานศาล (อัตราศาลปลายทาง ขอปิดหมายได้ถ้าไม่มีผู้รับโดยชอบ) · ส่งเอง (นำหางหมายคืนศาล)
    // ไปรษณีย์/ส่งเอง ขอปิดหมายไม่ได้ — ต้องมีผู้ลงลายมือชื่อรับหมาย
    const who = (rows) => (fi.multi ? ` ให้แก่${rows.map((r) => (r.party ? partyLabel(c, r.party) : '')).filter(Boolean).join(' ')}` : '');
    const rowsOf = (m) => fi.per.filter((r) => r.method === m);
    const ems = rowsOf('ems'), officer = rowsOf('officer'), self = rowsOf('self'), email = rowsOf('email');
    if (ems.length) {
      const feePhrase = ems.length > 1 ? `อัตราค่านำหมายรวม ${money(ems.length * fi.unit)} บาท (คนละ ${money(fi.unit)} บาท จำนวน ${ems.length} คน)` : `อัตราค่านำหมาย ${money(fi.unit)} บาท`;
      out.push(`โจทก์ขอให้ศาลส่งสำเนาคำฟ้องและหมายทางไปรษณีย์ตอบรับด่วนพิเศษ${who(ems)} มี${feePhrase} โดยต้องมีผู้ลงลายมือชื่อรับหมายไว้เป็นหลักฐาน โจทก์จะเป็นผู้ชำระแก่ศาลตามระเบียบต่อไป`);
    }
    if (officer.length) {
      const known = officer.filter((r) => r.known);
      let rate = ' ตามอัตราของศาลปลายทาง';
      if (known.length && officer.length === 1) rate = ` ตามอัตราของศาลปลายทาง${officer[0].court ? ` (${String(officer[0].court).startsWith('ศาล') ? officer[0].court : 'ศาล' + officer[0].court})` : ''} อัตราค่านำหมาย ${money(known[0].fee)} บาท`;
      else if (known.length) rate = ` ตามอัตราของศาลปลายทาง ได้แก่ ${known.map((r) => `${partyLabel(c, r.party)} ${r.court ? `(${String(r.court).startsWith('ศาล') ? r.court : 'ศาล' + r.court}) ` : ''}${money(r.fee)} บาท`).join(' ')} รวม ${money(known.reduce((a, r) => a + r.fee, 0))} บาท`;
      out.push(`โจทก์ขอให้ศาลส่งสำเนาคำฟ้องและหมายโดยเจ้าพนักงานศาล${who(officer)}${rate} โจทก์จะเป็นผู้ชำระแก่ศาลตามระเบียบต่อไป หากเจ้าพนักงานเดินหมายไปส่งแล้วไม่พบ${officer.length > 1 ? 'จำเลยดังกล่าว' : dfWord} หรือไม่มีผู้รับหมายโดยชอบ โจทก์ขอให้ศาลอนุญาตให้ส่งโดยวิธีปิดหมาย ณ ภูมิลำเนาของ${officer.length > 1 ? 'จำเลยดังกล่าว' : dfWord} ตาม${base}`);
    }
    if (self.length) {
      out.push(`โจทก์ขอรับหมายและสำเนาคำฟ้องไปส่งเอง${who(self)} โดยต้องมีผู้ลงลายมือชื่อรับหมายไว้ และโจทก์จะนำหางหมายที่มีผู้รับลงชื่อแล้วส่งคืนต่อศาลภายในกำหนด (ไม่มีค่านำหมายในส่วนนี้)`);
    }
    if (email.length) {
      // ป.วิ.พ. มาตรา 73 ทวิ: ส่งคำคู่ความ/เอกสารทางไปรษณีย์อิเล็กทรอนิกส์ตามข้อกำหนดของประธานศาลฎีกา
      const addrOf = (r) => String(r.party?.email || '').trim() || '................................';
      const list = email.length > 1 ? email.map((r) => `${partyLabel(c, r.party)} ${addrOf(r)}`).join(' ') : addrOf(email[0]);
      const what = crim ? 'สำเนาคำฟ้องและหมาย' : 'หมายเรียกและสำเนาคำฟ้อง';
      out.push(`โจทก์ขอให้ศาลส่ง${what}${who(email)}ทางไปรษณีย์อิเล็กทรอนิกส์ ณ ที่อยู่ไปรษณีย์อิเล็กทรอนิกส์ ${list} ตามประมวลกฎหมายวิธีพิจารณาความแพ่ง มาตรา 73 ทวิ${crim ? ' ประกอบประมวลกฎหมายวิธีพิจารณาความอาญา มาตรา 15' : ''} และข้อกำหนดของประธานศาลฎีกาที่เกี่ยวข้อง (ไม่มีค่านำหมายในส่วนนี้) หากส่งทางไปรษณีย์อิเล็กทรอนิกส์ไม่ได้ โจทก์จะแถลงขอให้ส่งโดยวิธีอื่นต่อไป`);
    }
  }
  return out.join('\n\n');
}

// ---------- ประกอบชุดเอกสาร ----------
export const DOC_TYPES = [
  { key: 'complaint', label: 'คำฟ้อง (แบบ ๔)' },
  { key: 'prayer', label: 'คำขอท้ายคำฟ้อง (แบบ ๕/๖)' },
  { key: 'attachment', label: 'เอกสารแนบท้ายคำฟ้อง (รายละเอียดโจทก์/จำเลยหลายคน — สร้างเมื่อมีมากกว่าหนึ่งคน)' },
  { key: 'service', label: 'คำร้องส่งหมายนอกเขต / ปิดหมาย (แบบ ๗)' },
  { key: 'motions', label: 'คำร้อง / คำแถลง / คำขออื่น ๆ (แบบ ๗)' },
  { key: 'complaintAmend', label: 'คำฟ้อง (แก้ไขเพิ่มเติม) ครั้งที่ … พร้อมคำขอท้ายคำฟ้อง (สร้างเมื่อเริ่มแก้ไขเพิ่มเติมฟ้องในหน้าคำฟ้อง)' },
  { key: 'witness', label: 'บัญชีพยาน (แบบ ๑๕)' },
  { key: 'witnessExtra', label: 'บัญชีพยาน (เพิ่มเติม) ครั้งที่ … (แบบ ๑๕ — สร้างอัตโนมัติเมื่อมีพยานที่ติดธง “เพิ่มเติมภายหลังยื่นฟ้อง”)' },
  { key: 'witnessRequest', label: 'คำร้องขอให้ศาลออกหมายเรียกพยาน (สร้างอัตโนมัติจากบัญชีพยานที่ขอให้ศาลออกหมาย)' },
  { key: 'witnessSummons', label: 'หมายเรียกพยานบุคคล / เอกสาร / วัตถุ (แบบ ๑๖ · ๑๗ · ๑๘ — สร้างอัตโนมัติจากบัญชีพยาน ฉบับละพยาน)' },
  { key: 'attorney', label: 'ใบแต่งทนายความ (แบบ ๙)' },
  { key: 'proxy', label: 'ใบมอบอำนาจ (แบบ ๑๐)' },
  { key: 'mandate', label: 'ใบมอบฉันทะ (ไปยื่น/รับเอกสารแทน)' },
  { key: 'summons', label: 'ร่างหมายนัดไต่สวนมูลฟ้อง (แบบ ๑๙ ตรี) · คดีแพ่ง: หมายเรียกและสำเนาคำฟ้อง (แบบ ๑๙)' },
  { key: 'freeze', label: 'หมายอายัดชั่วคราว (ถึงธนาคาร) — คดีแพ่ง ฉบับละบัญชี ตามที่กรอกในหน้าหมายอายัด' },
  { key: 'answer', label: 'คำให้การจำเลย (แบบ ๑๑)' },
  { key: 'settlement', label: 'สัญญาประนีประนอมยอมความ (แบบ ๒๙)' },
  { key: 'appeal', label: 'อุทธรณ์ + ท้ายอุทธรณ์ (แบบ ๓๒ · ๓๓)' },
  { key: 'appealReply', label: 'คำแก้อุทธรณ์ + ท้ายคำแก้อุทธรณ์ (แบบ ๓๔ · ๓๕)' },
  { key: 'supreme', label: 'ฎีกา + ท้ายฎีกา (แบบ ๓๖ · ๓๗)' },
  { key: 'supremeReply', label: 'คำแก้ฎีกา + ท้ายคำแก้ฎีกา (แบบ ๓๘ · ๓๙)' },
];


/** บรรทัดปิดท้ายคำร้อง «ขอศาลได้โปรดอนุญาต» — แก้ข้อความหรือปิดได้ต่อฉบับ (closingOff / closingText) ; ว่าง = ข้อความมาตรฐาน */
export function motionClosingText(src, fallback) {
  if (src && src.closingOff === true) return '';
  const custom = String(src?.closingText ?? '').trim();
  return custom || String(fallback ?? '').trim();
}

function motionClosingSource(c, mOrKey) {
  if (mOrKey && typeof mOrKey === 'object') return mOrKey;
  if (mOrKey === 'witnessRequest') return c?.witnessRequestClosing || {};
  return mOrKey;
}

function motionClosingBlocks(mOrC, key) {
  const src = key ? motionClosingSource(mOrC, key) : mOrC;
  const line = motionClosingText(src, ft('motion.closing.1'));
  const blocks = [];
  if (line) blocks.push(p([t(line)], { indent: 1.5, gap: true }));
  blocks.push(p([t(ft('motion.closing.2'))], { align: 'right' }));
  return blocks;
}

/** เอกสารหลังยื่นฟ้อง = หมายเรียกพยาน · บัญชีพยานเพิ่มเติม · คำร้อง/คำแถลง (ไม่รวมคำร้องส่งหมายซึ่งเป็นของชุดคำฟ้อง) */
export const POST_FILING_KEYS = ['motions', 'complaintAmend', 'witnessExtra', 'witnessRequest', 'witnessSummons'];
/** เอกสารที่ต้องพิมพ์หน้า-หลังทุกครั้ง: คำฟ้อง · บัญชีพยาน (รวมเพิ่มเติม) · คำร้อง/คำแถลง/คำขอ (รวมคำร้องขอหมายเรียกพยาน) — ในชุดรวมจึงเติมแผ่นเปล่าท้ายฉบับหน้าคี่เสมอ ไม่ขึ้นกับสวิตช์ options.duplex */
export const alwaysDuplexDoc = (d) => d.id === 'complaint' || d.id === 'witness' || /^witnessExtra(-|$)/.test(d.id) || /^motion-/.test(d.id) || d.id === 'witnessRequest';
export const isPostFilingDoc =(d) => /^(witnessSummons-|motion-|complaintAmend-)/.test(d.id) || /^witnessExtra(-|$)/.test(d.id) || d.id === 'witnessRequest';

/**
 * ลำดับเอกสารมาตรฐานในชุด (ทั้งตัวอย่าง PDF ไฟล์ที่อัปโหลด และ Word) — ผู้ใช้จัดเองได้ที่ c.docOrder
 *  คำฟ้อง → คำขอท้ายคำฟ้อง → เอกสารแนบท้ายคำฟ้อง → บัญชีพยาน → บัญชีพยานเพิ่มเติม → หมายนัดไต่สวนมูลฟ้อง
 *  → คำร้องส่งหมายนอกเขต/ปิดหมาย → ใบแต่งทนาย → ใบมอบอำนาจ → คำร้องขอให้ศาลออกหมายเรียกพยาน
 *  → หมายเรียกพยานบุคคล/เอกสาร/วัตถุ → คำร้อง/คำแถลง/คำขออื่น ๆ → คำให้การ → สัญญาประนีประนอม → อุทธรณ์
 * เอกสารชนิดเดียวกันคงลำดับเดิม (เช่น คำร้องหลายฉบับ)
 * ชั้น 'pre' / 'trial' ใช้จัดกลุ่มในเมนูและหน้าออกเอกสาร ไม่สลับลำดับมาตรฐานในชุดอีกต่อไป (คดีที่ฟ้องแล้วก็ใช้ลำดับเดียวกัน)
 */
export const DOC_ORDER = ['complaint', 'prayer', 'attachment', 'witness', 'witnessExtra', 'summons', 'freeze', 'service',
  'attorney', 'proxy', 'mandate', 'witnessRequest', 'witnessSummons', 'motions', 'complaintAmend', 'answer', 'settlement', 'appeal', 'appealReply', 'supreme', 'supremeReply'];
export const DOC_STAGE = {
  complaint: 'pre', prayer: 'pre', attachment: 'pre', service: 'pre', witness: 'pre', summons: 'pre', freeze: 'pre', attorney: 'pre', proxy: 'pre', mandate: 'pre',
  motions: 'trial', complaintAmend: 'trial', witnessExtra: 'trial', witnessRequest: 'trial', witnessSummons: 'trial', answer: 'trial', settlement: 'trial', appeal: 'trial', appealReply: 'trial', supreme: 'trial', supremeReply: 'trial',
};
/** id เอกสาร (หรือ object เอกสาร) → คีย์ชนิดเอกสาร : 'motion-x' → 'motions' · 'witnessSummons-p-…' → 'witnessSummons' · 'summons-<id>' → 'summons' · 'appeal-tail' → 'appeal' */
export function docKey(idOrDoc) {
  const id = String((idOrDoc && idOrDoc.id) ?? idOrDoc ?? '');
  if (id.startsWith('motion-')) return 'motions';
  if (id.startsWith('complaintAmend-')) return 'complaintAmend';
  const ap = /^(appeal|appealReply|supreme|supremeReply)-/.exec(id);
  if (ap) return ap[1];
  if (id.startsWith('witnessSummons-')) return 'witnessSummons';
  if (id.startsWith('summons-')) return 'summons';
  if (id.startsWith('freeze-')) return 'freeze';
  if (id.startsWith('witnessExtra-')) return 'witnessExtra';
  return id;
}
/** ชั้นของเอกสาร: 'pre' (ก่อนฟ้อง/ไต่สวนมูลฟ้อง) | 'trial' (พิจารณา) — เอกสารกำหนดเองได้ด้วย d.stage (คำร้องขอหมายเรียกพยานชั้นไต่สวนมูลฟ้อง) ; ไม่รู้จัก = 'pre' */
export const docStage = (idOrDoc) => (idOrDoc && idOrDoc.stage) || DOC_STAGE[docKey(idOrDoc)] || 'pre';
/** ลำดับที่ผู้ใช้จัดเอง (c.docOrder) ครบทุกชนิด: ชนิดที่จัดไว้มาก่อนตามลำดับ ชนิดที่ไม่ได้จัดต่อท้ายตาม DOC_ORDER — null เมื่อไม่ได้จัด */
export function customDocOrder(c) {
  const set = Array.isArray(c?.docOrder) ? c.docOrder.filter((k, i, a) => DOC_ORDER.includes(k) && a.indexOf(k) === i) : [];
  return set.length ? [...set, ...DOC_ORDER.filter((k) => !set.includes(k))] : null;
}
/** ลำดับชนิดเอกสารที่ใช้จริงในชุด (คีย์ครบทุกชนิด) สำหรับหน้าจัดลำดับ: จัดเอง หรือลำดับมาตรฐาน (คดีที่ฟ้องแล้วใช้ลำดับเดียวกัน) */
export function docOrderKeys(c) {
  return customDocOrder(c) || [...DOC_ORDER];
}

/** ลำดับ id ฉบับที่ผู้ใช้จัดเอง — ค่าที่ไม่มีในชุดถูกตัด ท้ายแทรกฉบับใหม่ในกลุ่มชนิดเดียวกัน */
export function mergeDocItemOrder(docs, c) {
  const list = Array.isArray(docs) ? docs : [];
  const have = new Map(list.map((d) => [d.id, d]));
  const saved = Array.isArray(c?.docItemOrder)
    ? c.docItemOrder.filter((id, i, a) => have.has(id) && a.indexOf(id) === i)
    : [];
  if (!saved.length) return list;
  const out = saved.map((id) => have.get(id));
  const placed = new Set(saved);
  const leftover = list.filter((d) => !placed.has(d.id));
  const kindRank = (d) => {
    const order = customDocOrder(c) || DOC_ORDER;
    const i = order.indexOf(docKey(d));
    return i < 0 ? order.length : i;
  };
  for (const d of leftover) {
    let at = -1;
    for (let i = out.length - 1; i >= 0; i--) {
      if (docKey(out[i]) === docKey(d)) { at = i + 1; break; }
    }
    if (at < 0) {
      let slot = -1;
      for (let i = 0; i < out.length; i++) {
        if (kindRank(out[i]) <= kindRank(d)) slot = i;
      }
      at = slot + 1;
    }
    out.splice(at, 0, d);
  }
  return out;
}

export function movedDocItemOrder(docs, id, dir) {
  const ids = (docs || []).map((d) => d.id);
  const i = ids.indexOf(id), j = i + Number(dir);
  if (i < 0 || j < 0 || j >= ids.length) return null;
  [ids[i], ids[j]] = [ids[j], ids[i]];
  return ids;
}

/** เลื่อนเอกสารทั้งชนิด (คำร้องทุกฉบับเลื่อนไปด้วยกัน) ในลำดับฉบับปัจจุบัน */
export function movedKindItemOrder(docs, kind, dir) {
  const list = docs || [];
  const groups = [];
  for (const d of list) {
    const k = docKey(d);
    if (!groups.length || groups[groups.length - 1].key !== k) groups.push({ key: k, ids: [d.id] });
    else groups[groups.length - 1].ids.push(d.id);
  }
  // ถ้าชนิดเดียวกันไม่ติดกัน ให้รวมเป็นก้อนเดียวที่ตำแหน่งก้อนแรก
  const first = [];
  const seen = new Set();
  for (const g of groups) {
    if (seen.has(g.key)) {
      const dest = first.find((x) => x.key === g.key);
      dest.ids.push(...g.ids);
    } else { first.push({ key: g.key, ids: [...g.ids] }); seen.add(g.key); }
  }
  const i = first.findIndex((g) => g.key === kind), j = i + Number(dir);
  if (i < 0 || j < 0 || j >= first.length) return null;
  [first[i], first[j]] = [first[j], first[i]];
  return first.flatMap((g) => g.ids);
}

export function hasCustomDocOrder(c) {
  return (Array.isArray(c?.docOrder) && c.docOrder.length > 0) || (Array.isArray(c?.docItemOrder) && c.docItemOrder.length > 0);
}

/** เลขไทยบังคับในเอกสารทุกชนิด (แบบพิมพ์ศาลใช้เลขไทย) : แปลงข้อความที่มองเห็นทั้งหมดที่จุดเดียวนี้ — เว้นอีเมล/ที่อยู่เว็บ ; ข้อมูลคดีที่เก็บไว้ไม่ถูกแก้ */
function deepDigits(o) {
  if (typeof o === 'string') return thaiDigitsDoc(o);
  if (Array.isArray(o)) return o.map(deepDigits);
  if (o && typeof o === 'object') {
    const r = {};
    for (const k of Object.keys(o)) r[k] = k === 't' || k === 'kind' || k === 'id' ? o[k] : deepDigits(o[k]);
    return r;
  }
  return o;
}

export function buildDocuments(c, data, only) {
  // หนังสือบอกกล่าว/เอกสารกฎหมายทั่วไป (ไม่ใช่คดี) — ใช้เส้นทางพรีวิว/PDF/Word เดียวกัน
  if (c && c.type === 'letter') return deepDigits(buildLetterDocs(c));
  setFormTextOverrides(data.formText);
  const idx = indexLaw(data);
  const want = (k) => (only ? only.includes(k) : c.docs[k]);
  const docs = [];
  const orig = originalView(c); // แก้ไขเพิ่มเติมฟ้องแล้ว: ชุดคำฟ้องเดิมพิมพ์ตามที่ยื่นไว้ ส่วนฉบับแก้ไขเป็นเอกสารแยก (amendedDocs)
  if (want('complaint')) docs.push(complaintDoc(orig, idx));
  if (want('prayer')) docs.push(prayerDoc(orig, idx));
  if (want('attachment')) { const at = attachmentDoc(orig); if (at) docs.push(at); }
  if (filerRole(c) === 'plaintiff' && (only ? only.includes('complaintAmend') : c.docs.complaintAmend !== false)) docs.push(...amendedDocs(c, idx));
  if (want('service')) { const sv = serviceDoc(c, data, idx); if (sv) docs.push(sv); }
  if (want('motions')) c.motions.forEach((m, i) => docs.push(motionDoc(c, idx, fillAmendMotion(c, m, idx), i)));
  if (want('witness')) docs.push(witnessDoc(c, idx));
  // บัญชีพยาน (เพิ่มเติม) ครั้งที่ … (แบบ ๑๕): สร้างเองเมื่อมีพยานที่ติดธง extra (ปิดได้ด้วย docs.witnessExtra = false)
  if (only ? only.includes('witnessExtra') : c.docs.witnessExtra !== false) docs.push(...witnessExtraDocs(c, idx));
  if (only ? only.includes('witnessRequest') : c.docs.witnessRequest !== false) { const wr = witnessRequestDoc(c, idx); if (wr) docs.push(wr); }
  // หมายเรียกพยาน: เปิดโดยปริยายเมื่อมีพยานที่ต้องเรียก (ปิดได้ด้วย docs.witnessSummons = false)
  if (only ? only.includes('witnessSummons') : c.docs.witnessSummons !== false) witnessSummonsPlan(c, !!only).forEach((g) => docs.push(witnessSummonsDoc(c, data, g)));
  if (want('summons')) {
    const df = defendants(c);
    if (df.length > 1) df.forEach((d) => docs.push(summonsDoc(c, idx, data, d)));
    else docs.push(summonsDoc(c, idx, data));
  }
  // หมายอายัดชั่วคราว (คดีแพ่ง ฝั่งโจทก์): ฉบับละบัญชีใน c.freezes ; เลือกดูแบบเปล่าได้ (only) แม้ยังไม่ได้เพิ่ม
  if (c.type === 'civil' && filerRole(c) === 'plaintiff' && (only ? only.includes('freeze') : c.docs.freeze !== false)) {
    const list = Array.isArray(c.freezes) ? c.freezes : [];
    list.forEach((f) => docs.push(freezeDoc(c, f, `freeze-${f.id}`)));
    if (only && !list.length) docs.push(freezeDoc(c, { days: '15' }, 'freeze'));
  }
  // ใบแต่งทนายความ (แบบ ๙): ฝั่งโจทก์/จำเลยใช้ข้อมูลทนายของฝั่งตนเอง — ออกอัตโนมัติเมื่อเปิด “มีทนายความ” ; เลือกออกเองจากหน้าออกเอกสาร (only) ได้แม้ยังไม่เปิด (ได้แบบฟอร์มเว้นว่าง)
  if (want('attorney') && (only || c.counsel?.enabled)) docs.push(attorneyDoc(c, idx));
  if (want('proxy')) docs.push(proxyDoc(c, idx));
  if (want('mandate')) docs.push(mandateDoc(c));
  if (want('answer')) { const a = answerDoc(c, idx); if (a) docs.push(a); }
  if (want('settlement')) docs.push(settlementDoc(c, idx));
  for (const k of Object.keys(APPEAL_FORMS)) if (want(k)) docs.push(...appealDocs(c, idx, k));
  // เรียงตามลำดับมาตรฐาน DOC_ORDER (คงลำดับเดิมของเอกสารชนิดเดียวกัน เช่น คำร้องหลายฉบับ/หมายเรียกหลายฉบับ) ;
  // ผู้ใช้จัดลำดับเองได้เป็นชุดเอกสาร (c.docOrder = รายการคีย์ชนิดเอกสาร) → ใช้ลำดับนั้นทั้งชุด
  const order = customDocOrder(c) || DOC_ORDER;
  const rank = (d) => { const i = order.indexOf(docKey(d)); return i < 0 ? order.length : i; };
  docs.sort((a, b) => rank(a) - rank(b));
  const arranged = mergeDocItemOrder(docs, c);
  const clean = arranged.map((d) => ({ ...d, blocks: d.blocks.map((b) => (b.runs ? { ...b, runs: b.runs.filter(Boolean) } : b)) }));
  return clean.map((d) => relabelParties(d, c)).map(deepDigits);
}

/**
 * คำเรียกคู่ความตามรูปแบบคดี: ถ้อยคำตายตัวในแบบพิมพ์ (“โจทก์ขอ…”, “ให้จำเลย…”) เปลี่ยนเป็นคำเรียกของคดีนี้ เช่น ผู้ร้อง / ผู้คัดค้าน
 * เปลี่ยนเฉพาะข้อความของระบบ — ค่าที่ผู้ใช้กรอก (run ชนิด val) ไม่แตะ ; คดีโจทก์/จำเลยปกติไม่เปลี่ยนอะไร
 * คดีฝ่ายเดียวไม่มีคำแทน “จำเลย” จึงคงไว้ (เอกสารที่อ้างจำเลยไม่ใช้กับคดีประเภทนี้)
 */
function relabelParties(d, c) {
  const a = roleWord(c, 'plaintiff'), b = roleWord(c, 'defendant');
  const map = {};
  if (a && a !== 'โจทก์') map['โจทก์'] = a;
  if (b && b !== 'จำเลย') map['จำเลย'] = b;
  const keys = Object.keys(map);
  if (!keys.length) return d;
  const re = new RegExp(keys.join('|'), 'g');
  const fix = (s) => (typeof s === 'string' ? s.replace(re, (m) => map[m]) : s);
  const walk = (o) => {
    if (Array.isArray(o)) return o.map(walk);
    if (!o || typeof o !== 'object') return o;
    if (o.kind === 'val') return o; // ค่าที่ผู้ใช้กรอก
    const out = {};
    for (const [k, v] of Object.entries(o)) {
      if (k === 'between' || k === 'pl' || k === 'df') { out[k] = v; continue; } // ชื่อ/ป้ายในหัว “ระหว่าง” ตั้งไว้แล้ว
      out[k] = (k === 'text' || k === 'label' || k === 'title' || k === 'name' || k === 'after' || k === 'tail') && typeof v === 'string' ? fix(v) : walk(v);
    }
    return out;
  };
  return { ...d, title: fix(d.title), blocks: walk(d.blocks) };
}


