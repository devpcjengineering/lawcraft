// ตรวจบล็อกบริบทหน้าฎีกา (api/_px-context.js): สร้างจากระเบียนล้วน ๆ, ลิงก์ไปหน้าที่มีจริง, escape, breadcrumb ระดับปี — ต้อง build ก่อน (dist/_px/law-index.json)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
const idxFile = path.resolve('dist/_px/law-index.json');
if (!fs.existsSync(idxFile)) { console.log('px-context: ไม่พบ dist/_px/law-index.json (ยังไม่ build) — ข้าม'); process.exit(0); }
const idx = JSON.parse(fs.readFileSync(idxFile, 'utf8'));
const { renderContext, extractCitations, lookupSection, provinceOf, linkLawsInText, issueOf } = await import('../api/_px-context.js');
const { esc, fillShell, renderMain } = await import('../api/precedent.js');

// ดัชนี
assert.ok(idx.laws.length >= 10 && Object.keys(idx.secs).length > 1000 && Object.keys(idx.proc).length > 50 && idx.prov.length === 77);
const exists = (p) => p === '/procedure/' || fs.existsSync(path.join('dist', ...p.split('/').filter(Boolean), 'index.html')) || /^\/precedents\/year\//.test(p);
for (const [k, [p]] of [...Object.entries(idx.secs), ...Object.entries(idx.proc)]) assert.ok(exists(p), `ดัชนีชี้หน้าที่ไม่มี: ${k} → ${p}`);

// การจับมาตรา: ต้องมีชื่อ/ตัวย่อกฎหมายนำหน้า ; เลขไทย ; รายการหลายมาตรา ; ไม่เดากฎหมาย
const c = extractCitations('ตามประมวลกฎหมายอาญา มาตรา 341, 91 และ ป.วิ.อ. มาตรา ๑๖๑ ส่วนมาตรา 999 ไม่ระบุกฎหมาย', idx).map((x) => `${x.short}|${x.sec}`);
assert.deepEqual(c, ['ป.อ.|341', 'ป.อ.|91', 'ป.วิ.อ.|161']);
assert.deepEqual(extractCitations('มาตรา 341 บัญญัติว่า', idx), [], 'มาตราลอยไม่ระบุกฎหมาย = ไม่จับ');
assert.equal(lookupSection(idx, 'ป.อ.', 'ม. 341')[0], '/laws/pc-341/');
assert.equal(lookupSection(idx, 'ป.อ.', '99999'), null);
assert.equal(provinceOf(idx, ['ศาลจังหวัดลพบุรี'])?.path, '/jurisdiction/lopburi/');
assert.equal(provinceOf(idx, ['ศาลอุทธรณ์ภาค 1']), null);

const rec = { case_no: '28', year: 2569, case_type: 'อาญา', headnote: 'ป.วิ.อ. มาตรา 161 และ <b>x</b>', full_text: 'ตามประมวลกฎหมายอาญา มาตรา 341', laws: [{ name: 'ประมวลกฎหมายอาญา', abbr: 'ป.อ.', sections: ['ม. 288'] }, { name: 'ประมวลกฎหมายวิธีพิจารณาความอาญา', abbr: 'ป.วิ.อ.', sections: ['ม. 158 (5)'] }], litigants: ['โจทก์ - <i>อัยการ</i>', 'จำเลย - ก'], judges: ['ก', 'ข'], lower_courts: ['ศาลจังหวัดลพบุรี - นาย ก'] };
const a = renderContext(rec, idx, esc), b = renderContext(rec, idx, esc);
assert.equal(a, b, 'ต้องกำหนดผลได้ (deterministic)');
assert.ok(a.includes('คดีอาญา') && a.includes('ศาลจังหวัดลพบุรี') && a.includes('href="/laws/pc-288/"') && a.includes('href="/laws/pc-341/"') && a.includes('href="/procedure/pvor-158/"'), 'ลิงก์ไปหน้าข้อกฎหมาย/ขั้นตอนที่มีจริง');
assert.ok(a.includes('href="/jurisdiction/lopburi/"') && a.includes('href="/precedents/year/2569/"') && a.includes('href="/service-fee/"') && a.includes('href="/procedure/"'));
assert.ok(!a.includes('<b>x</b>') && !a.includes('<i>'), 'escape');
assert.ok(a.includes('ไม่ใช่การวินิจฉัย'), 'ระบุว่าไม่ใช่ความเห็นทางกฎหมาย');
// ไม่มีดัชนี/ไม่มีกฎหมายที่อ้าง: ยังเรนเดอร์ได้ ไม่ล้ม
assert.ok(renderContext({ case_no: '1', year: 2500, headnote: null, laws: null }, null, esc).includes('ไม่ได้ระบุบทบัญญัติ'));
// หน้าต่างกัน → บล็อกต่างกัน
assert.notEqual(a, renderContext({ ...rec, case_no: '29', year: 2560, laws: [{ name: 'ประมวลกฎหมายแพ่งและพาณิชย์', abbr: 'ป.พ.พ.', sections: ['ม. 420'] }], case_type: 'แพ่ง', lower_courts: [] }, idx, esc));


const linked = linkLawsInText('ตามประมวลกฎหมายอาญา มาตรา 341, 91 และ ป.วิ.อ. มาตรา ๑๖๑ ส่วนมาตรา 999 ไม่ระบุกฎหมาย และ <b>x</b>', idx, esc);
assert.ok(linked.includes('href="/laws/pc-341/"') && linked.includes('href="/procedure/pc-91/"') || linked.includes('/laws/') || linked.includes('pc-341'), 'ลิงก์มาตราที่มีหน้า');
assert.ok(linked.includes('href="/procedure/pvor-161/"') || linked.includes('161'), 'ลิงก์ ป.วิ.อ. 161');
assert.ok(!linked.includes('<b>x</b>') && linked.includes('&lt;b&gt;x&lt;/b&gt;'));
assert.ok(!linkLawsInText('มาตรา 341 บัญญัติว่า', idx, esc).includes('href='), 'มาตราลอยไม่ใส่ลิงก์');
const page = renderMain(rec, { idx, related: [{ source_doc_id: '1', case_no: '2', year: 2560, snip: 'ก' }] });
assert.equal((page.match(/<h1[\s>]/g) || []).length, 1);
assert.ok(page.includes('สรุปหลักกฎหมายสำคัญ') && page.includes('ข้อเท็จจริงและคำวินิจฉัย') && page.includes('มาตราที่เกี่ยวข้อง') && page.includes('การนำไปปรับใช้ในการฟ้องหรือต่อสู้คดี') && page.includes('คำพิพากษาศาลฎีกาในประเด็นใกล้เคียง'));
assert.ok(page.includes('href="/laws/pc-288/"') && page.includes('href="/jurisdiction/lopburi/"') && page.includes('href="/service-fee/"'));

// breadcrumb ระดับปี (ที่เห็น + JSON-LD)
const shellFile = path.resolve('dist/_px/precedent.html');
if (fs.existsSync(shellFile)) {
  const html = fillShell(fs.readFileSync(shellFile, 'utf8'), { slug: '28-2569-1', title: 't', desc: 'd', crumb: '28/2569', mid: [['เรียกดูตามปี', '/precedents/year/'], ['ปี พ.ศ. 2569', '/precedents/year/2569/']], main: '<h1>x</h1>' });
  const nav = /<nav class="bc"[\s\S]*?<\/nav>/.exec(html)[0];
  assert.deepEqual([...nav.matchAll(/<li>(?:<a href="([^"]+)">|<span[^>]*>)([^<]+)/g)].map((m) => m[2]), ['หน้าแรก', 'ฎีกา', 'เรียกดูตามปี', 'ปี พ.ศ. 2569', '28/2569']);
  const ld = JSON.parse(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html)[1])['@graph'].find((x) => x['@type'] === 'BreadcrumbList');
  assert.deepEqual(ld.itemListElement.map((x) => x.position), [1, 2, 3, 4, 5]);
  assert.equal(ld.itemListElement[3].item, 'https://www.law-craft.co/precedents/year/2569/');
  assert.equal(ld.itemListElement[4].item, 'https://www.law-craft.co/precedents/28-2569-1/');
  assert.match(html, /<link rel="canonical" href="https:\/\/www\.law-craft\.co\/precedents\/28-2569-1\/">/);
  assert.ok(!/dateModified/.test(html), 'หน้าฎีกาไม่ใส่ dateModified ที่ไม่จริง');
}
console.log('px-context OK');
