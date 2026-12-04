// สร้าง data/district-codes.json: รหัสอำเภอ/เขต 4 หลัก (รหัสกรมการปกครอง DOPA) + ชื่ออังกฤษ ให้ทุกอำเภอ/เขตที่หน้า /jurisdiction/<จังหวัด>/<รหัส>/ ใช้
// ที่มา: kongvut/thai-province-data (ชุดเดียวกับ data/geo.json) — รันเองเมื่อข้อมูลอำเภอเปลี่ยน: node scripts/build-district-codes.mjs <ไฟล์ province_with_district_and_sub_district.json>
// build ปกติอ่านเฉพาะ data/district-codes.json (ไม่ดึงเน็ตตอน build)
import fs from 'node:fs';
const rd = (f) => JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, ''));
const kv = rd(process.argv[2]);
const jur = rd('data/jurisdiction.json');
const strip = (s) => String(s || '').replace(/^(?:จังหวัด|อำเภอ|เขต|อ\.)\s*/, '').trim();
const base = (k) => strip(String(k).replace(/\s*\(.*$/, ''));
// ชื่อในข้อมูลศาลสะกดต่างจากต้นทาง (ตรวจแล้ว: รหัส 9310 ป่าพะยอม · 4906 หว้านใหญ่ · 9508 กรงปินัง)
const ALIAS = { 'พัทลุง/ป่าพยอม': ['9310', 'Pa Phayom'], 'มุกดาหาร/ว่านใหญ่': ['4906', 'Wan Yai'], 'ยะลา/กรงปีนัง': ['9508', 'Krong Pinang'] };
const out = {};
let miss = [];
for (const [pn, p] of Object.entries(jur.provinces)) {
  const kp = kv.find((x) => strip(x.name?.th) === strip(pn) || x.name?.th === pn);
  if (!kp) { miss.push(`จังหวัด ${pn}`); continue; }
  out[pn] = {};
  for (const dk of new Set(Object.keys(p.districts).map(base))) {
    const cand = kp.districts.filter((d) => !d.deleted_at);
    const d = cand.find((x) => strip(x.name.th) === dk) || cand.find((x) => strip(x.name.th) === `เมือง${dk}`) || cand.find((x) => strip(x.name.th) === dk.replace(/^เมือง/, ''));
    if (!d && ALIAS[`${pn}/${dk}`]) { out[pn][dk] = { code: ALIAS[`${pn}/${dk}`][0], en: ALIAS[`${pn}/${dk}`][1] }; continue; }
    if (!d) { miss.push(`${pn}/${dk}`); continue; }
    out[pn][dk] = { code: String(d.id), en: d.name.en };
  }
}
fs.writeFileSync('data/district-codes.json', JSON.stringify({ source: 'kongvut/thai-province-data (รหัส id = รหัสอำเภอกรมการปกครอง)', provinces: out }, null, 1));
console.log('ไม่พบ:', miss.length, miss.join(' | '));
