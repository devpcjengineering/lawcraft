// รายชื่อศาลในกรุงเทพมหานครครบ 24 แห่ง — ใช้ขึ้นต้นตัวเลือกศาล (public/js/tabs.js)
// ศาลชำนัญพิเศษและศาลเยาวชนและครอบครัวกลางมีเขตอำนาจทั่วกรุงเทพมหานคร (ตามประเภทคดี)
export const BANGKOK_IP_COURT = 'ศาลทรัพย์สินทางปัญญาและการค้าระหว่างประเทศกลาง';
export const BANGKOK_IP_COURT_ALIAS = 'ศาลทรัพย์สินทางปัญญาและการค้าระหว่างประเทศ';

export const BANGKOK_COURTS = [
  { name: 'ศาลอาญา', type: 'ศาลอาญา', scope: 'criminal' },
  { name: 'ศาลแพ่ง', type: 'ศาลแพ่ง', scope: 'civil' },
  { name: 'ศาลแพ่งธนบุรี', type: 'ศาลแพ่ง', scope: 'civil' },
  { name: 'ศาลแพ่งกรุงเทพใต้', type: 'ศาลแพ่ง', scope: 'civil' },
  { name: 'ศาลอาญาธนบุรี', type: 'ศาลอาญา', scope: 'criminal' },
  { name: 'ศาลอาญากรุงเทพใต้', type: 'ศาลอาญา', scope: 'criminal' },
  { name: 'ศาลแรงงานกลาง', type: 'ศาลแรงงาน', scope: 'special', note: 'มีเขตอำนาจทั่วกรุงเทพมหานคร (และทั่วประเทศตามประเภทคดี)' },
  { name: 'ศาลภาษีอากรกลาง', type: 'ศาลภาษีอากร', scope: 'special', note: 'มีเขตอำนาจทั่วกรุงเทพมหานคร (และทั่วประเทศตามประเภทคดี)' },
  { name: 'ศาลเยาวชนและครอบครัวกลาง', type: 'ศาลเยาวชนและครอบครัว', scope: 'special', note: 'มีเขตอำนาจทั่วกรุงเทพมหานคร ยกเว้นท้องที่ที่อยู่ในเขตแผนกคดีเยาวชนและครอบครัวของศาลแพ่งมีนบุรีและศาลอาญามีนบุรี' },
  { name: BANGKOK_IP_COURT, type: 'ศาลทรัพย์สินทางปัญญาและการค้าระหว่างประเทศ', scope: 'special', note: 'มีเขตอำนาจทั่วกรุงเทพมหานคร (และทั่วประเทศตามประเภทคดี)', aliases: [BANGKOK_IP_COURT_ALIAS] },
  { name: 'ศาลล้มละลายกลาง', type: 'ศาลล้มละลาย', scope: 'special', note: 'มีเขตอำนาจทั่วกรุงเทพมหานคร (และทั่วประเทศตามประเภทคดี)' },
  { name: 'ศาลแพ่งพระโขนง', type: 'ศาลแพ่ง', scope: 'civil' },
  { name: 'ศาลอาญาพระโขนง', type: 'ศาลอาญา', scope: 'criminal' },
  { name: 'ศาลแพ่งตลิ่งชัน', type: 'ศาลแพ่ง', scope: 'civil' },
  { name: 'ศาลอาญาตลิ่งชัน', type: 'ศาลอาญา', scope: 'criminal' },
  { name: 'ศาลแพ่งมีนบุรี', type: 'ศาลแพ่ง', scope: 'civil' },
  { name: 'ศาลอาญามีนบุรี', type: 'ศาลอาญา', scope: 'criminal' },
  { name: 'ศาลแขวงดุสิต', type: 'ศาลแขวง', scope: 'both' },
  { name: 'ศาลแขวงธนบุรี', type: 'ศาลแขวง', scope: 'both' },
  { name: 'ศาลแขวงพระนครเหนือ', type: 'ศาลแขวง', scope: 'both' },
  { name: 'ศาลแขวงพระนครใต้', type: 'ศาลแขวง', scope: 'both' },
  { name: 'ศาลแขวงปทุมวัน', type: 'ศาลแขวง', scope: 'both' },
  { name: 'ศาลแขวงดอนเมือง', type: 'ศาลแขวง', scope: 'both' },
  { name: 'ศาลแขวงบางบอน', type: 'ศาลแขวง', scope: 'both' },
];

const MAG_NOTE = 'ศาลแขวง: แพ่งทุนทรัพย์ไม่เกิน 300,000 บาท / อาญาโทษจำคุกไม่เกิน 3 ปี ปรับไม่เกิน 60,000 บาท';
const ACT_NOTE = 'จัดตั้งและแยกประเภทคดีตามพ.ร.บ.จัดตั้งศาลแพ่ง/ศาลอาญาตลิ่งชัน พระโขนง มีนบุรี พ.ศ. 2562 เปิดทำการ 1 ส.ค. 2562';

export function bangkokCourtNames() {
  return BANGKOK_COURTS.flatMap((c) => [c.name, ...(c.aliases || [])]);
}

/** รายการสำหรับกลุ่มศาลชั้นต้น - กรุงเทพมหานคร ใน courts.json */
export function bangkokGroupCourts() {
  return BANGKOK_COURTS.map((c) => {
    const row = { name: c.name, type: c.type, scope: c.scope };
    if (c.type === 'ศาลแขวง') row.note = MAG_NOTE;
    else if (/ตลิ่งชัน|พระโขนง|มีนบุรี/.test(c.name) && c.type !== 'ศาลเยาวชนและครอบครัว') row.note = ACT_NOTE;
    else if (c.note) row.note = c.note;
    return row;
  });
}

/** จัดกลุ่มศาลกรุงเทพ 24 แห่ง สำหรับแสดงเมื่อเลือกจังหวัดแต่ยังไม่เลือกเขต */
export const BANGKOK_FIRST_AREAS = [
  { area: 'รัชดาภิเษก', names: ['ศาลอาญา', 'ศาลแพ่ง'] },
  { area: 'ธนบุรี', names: ['ศาลอาญาธนบุรี', 'ศาลแพ่งธนบุรี'] },
  { area: 'กรุงเทพใต้', names: ['ศาลอาญากรุงเทพใต้', 'ศาลแพ่งกรุงเทพใต้'] },
  { area: 'พระโขนง', names: ['ศาลอาญาพระโขนง', 'ศาลแพ่งพระโขนง'] },
  { area: 'ตลิ่งชัน', names: ['ศาลอาญาตลิ่งชัน', 'ศาลแพ่งตลิ่งชัน'] },
  { area: 'มีนบุรี', names: ['ศาลอาญามีนบุรี', 'ศาลแพ่งมีนบุรี'] },
];

export function bangkokOverviewGroups() {
  const byName = new Map(BANGKOK_COURTS.map((c) => [c.name, c]));
  const first = BANGKOK_FIRST_AREAS.flatMap(({ area, names }) => names.map((name) => {
    const c = byName.get(name);
    return { name, area, kind: 'first', type: c?.type, scope: c?.scope };
  }));
  const mag = BANGKOK_COURTS.filter((c) => c.type === 'ศาลแขวง').map((c) => ({
    name: c.name, kind: 'mag', type: c.type, scope: c.scope,
  }));
  const spec = BANGKOK_COURTS.filter((c) => c.scope === 'special').map((c) => ({
    name: c.name,
    kind: 'spec',
    type: c.type,
    scope: c.scope,
    tag: /เยาวชน/.test(c.name) ? 'ยกเว้นท้องที่ศาลมีนบุรี' : 'ทั่วกรุงเทพฯ',
  }));
  const firstByArea = BANGKOK_FIRST_AREAS.map(({ area, names: ns }) => ({
    area,
    courts: ns.map((name) => first.find((c) => c.name === name)).filter(Boolean),
  }));
  const names = [...first, ...mag, ...spec].map((c) => c.name);
  return { first, firstByArea, mag, spec, names };
}
