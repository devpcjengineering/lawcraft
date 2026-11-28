// จับคู่รายการศาลใน jurisdiction.json กับอำเภอ/เขต และตำบล/แขวง
// ใช้ทั้งเครื่องมือค้นหาบนเว็บ (public/site/jurisdiction-tool.js) และการวิเคราะห์ส่งหมาย (shared/model.js)
// คีย์พิเศษเช่น "บางเขน (เฉพาะแขวงอนุสาวรีย์)" หรือ "สายไหม (ยกเว้นแขวงคลองถนน)"

export function stripPlacePrefix(s) {
  return String(s || '').replace(/^(?:จังหวัด|อำเภอ|เขต|อ\.)\s*/, '').trim();
}

export function parseDistrictKey(key) {
  const t = String(key || '').trim();
  const m = t.match(/^(.*?)(?:\s*\(\s*)?(ยกเว้น|เฉพาะ)\s*(แขวง|ตำบล)([^)]+?)\s*\)?\s*$/);
  if (!m) return { key: t, base: t, mode: null, names: [] };
  return {
    key: t,
    base: m[1].trim(),
    mode: m[2],
    names: m[4].split(/\s*และ\s*/).map((x) => x.trim()).filter(Boolean),
  };
}

export function relatedDistrictKeys(districts, distName) {
  const d = stripPlacePrefix(distName);
  if (!d) return [];
  return Object.keys(districts || {}).map(parseDistrictKey)
    .filter((p) => stripPlacePrefix(p.base) === d || stripPlacePrefix(p.key) === d);
}

export function isSplitDistrict(districts, distName) {
  return relatedDistrictKeys(districts, distName).some((p) => p.mode);
}

function mergeCourts(districts, keys) {
  const courts = [];
  const seen = new Set();
  for (const p of keys) {
    for (const c of districts[p.key] || []) {
      const n = c?.name;
      if (!n || seen.has(n)) continue;
      seen.add(n);
      courts.push(c);
    }
  }
  return courts;
}

/** รวมรายการศาลจากคีย์ที่ตรงแขวง/ตำบล
 *  ถ้าไม่ระบุแขวงและเขตถูกแบ่ง (มีแต่คีย์เฉพาะ/ยกเว้น) จะคืน split:true โดยยังไม่มี courts */
export function resolveDistrictCourts(jp, distName, subName) {
  if (!jp?.districts || !distName) return { courts: null, split: false, key: null, keys: [] };
  const related = relatedDistrictKeys(jp.districts, distName);
  if (!related.length) return { courts: null, split: false, key: null, keys: [] };
  const sub = String(subName || '').trim();
  let picked = [];
  if (sub) {
    picked = related.filter((p) => p.mode === 'เฉพาะ' && p.names.includes(sub));
    if (!picked.length) picked = related.filter((p) => p.mode === 'ยกเว้น' && !p.names.includes(sub));
    if (!picked.length) picked = related.filter((p) => !p.mode);
  } else {
    picked = related.filter((p) => !p.mode);
    if (!picked.length && related.some((p) => p.mode)) {
      return { courts: null, split: true, key: null, keys: related };
    }
    if (!picked.length) picked = related;
  }
  if (!picked.length) return { courts: null, split: false, key: null, keys: related };
  return { courts: mergeCourts(jp.districts, picked), split: false, key: picked[0].key, keys: picked };
}

/** รวมศาลทั้งหมดของจังหวัดจากรายการรายอำเภอและศาลหลัก — ไม่รวมศาลอุทธรณ์ */
export function collectProvinceCourts(jp) {
  const map = new Map();
  const add = (c) => {
    if (!c?.name) return;
    if (c.scope === 'appeal' || c.type === 'appeal') return;
    if (!map.has(c.name)) map.set(c.name, c);
  };
  for (const list of Object.values(jp?.districts || {})) {
    if (Array.isArray(list)) list.forEach(add);
  }
  (jp?.default || []).forEach(add);
  return [...map.values()];
}
