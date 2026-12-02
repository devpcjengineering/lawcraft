// ดัชนีสำหรับบล็อกบริบทของหน้าฎีกา (api/_px-context.js): แปลง "กฎหมาย + เลขมาตรา" ที่อ้างในฎีกา → หน้าข้อกฎหมาย/ขั้นตอนของเว็บเรา
// สร้างตอน build จากข้อมูลของเราเอง (data/*.json) → dist/_px/law-index.json ; ไม่มีข้อมูลจากภายนอก ไม่มี LLM
//   laws : [{ short, name, path, proc? }]     กฎหมายแต่ละฉบับที่มีหน้า /laws/<ฉบับ>/ (name = ชื่อเต็มที่ตัด (…) ออก) + ประมวลวิธีพิจารณา (proc:true → /procedure/)
//   secs : { "ป.อ.|341": [path, ชื่อข้อหา] }  ข้อหา/มาตราในหน้า /laws/…
//   proc : { "ป.วิ.อ.|161": [path, หัวข้อ] }  มาตราวิธีพิจารณาในหน้า /procedure/…
//   prov : [[ชื่อจังหวัด, path]]              หน้าเขตอำนาจศาลรายจังหวัด
const pure = (s) => /^\d+(\/\d+)?$/.test(s);
export const secKey = (s) => String(s ?? '').replace(/^\s*(มาตรา|ม\.)\s*/, '').replace(/\s+/g, '');

export function buildPxIndex({ items, lawIds, lawSlug, lawShort, lawName, cleanLaw, procSections, procLaws, lawById, provs, pathSet }) {
  const laws = lawIds.filter((l) => pathSet.has(`/laws/${lawSlug.get(l)}/`)).map((l) => ({ short: lawShort(l), name: cleanLaw(lawName(l)).replace(/\s*พ\.ศ\.\s*\d+\s*$/, ''), path: `/laws/${lawSlug.get(l)}/` }));
  for (const pl of procLaws) {
    const short = pl.short || pl.id;
    if (!laws.some((l) => l.short === short) && pl.name) laws.push({ short, name: cleanLaw(pl.name).replace(/\s*พ\.ศ\.\s*\d+\s*$/, ''), path: '/procedure/', proc: true });
  }
  const secs = {};
  for (const it of items) {
    const p = `/laws/${it.slug}/`;
    if (!pathSet.has(p)) continue;
    const k = `${lawShort(it.lawId)}|${secKey(it.section)}`;
    if (!secs[k]) secs[k] = [p, String(it.name)];
  }
  const proc = {};
  for (const s of procSections) {
    const p = `/procedure/${s.slug}/`;
    if (!pathSet.has(p)) continue;
    const short = (procLaws.find((l) => l.id === s.law) || lawById.get(s.law) || {}).short || s.law;
    const k = `${short}|${secKey(s.section)}`;
    if (!proc[k] && pure(secKey(s.section))) proc[k] = [p, String(s.title)];
  }
  const prov = provs.filter((p) => pathSet.has(`/jurisdiction/${p.slug}/`)).map((p) => [p.name, `/jurisdiction/${p.slug}/`]);
  return { laws, secs, proc, prov };
}
