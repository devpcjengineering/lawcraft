// บทความประกันตัว + ฟอร์มให้จัดหานายประกัน: ฟอร์มขึ้นเฉพาะบทความนี้ และข้อมูลที่ส่งผ่านข้อกำหนดของตาราง inquiries
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';

// โมดูลหน้าเว็บ import ด้วยพาธจากราก (/consult/…) → ชี้ไปที่ public/
const pub = new URL('../public', import.meta.url).href;
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(s, c, n) { return n(/^\\/(consult)\\//.test(s) ? ${JSON.stringify(pub)} + s : s.startsWith('/shared/') ? ${JSON.stringify(new URL('..', import.meta.url).href.replace(/\/$/, ''))} + s : s, c); }`));
const { bailPayload, bailErrors, criminalCourts } = await import('../public/site/bail-form.js');
const { renderArticleMain, articleSeo, bailQuote, TITLE_MAX, DESC_MIN, DESC_MAX } = await import('../shared/post-seo.js');
const { normArticle } = await import('../public/articles/merge.js');
const { loadArticles } = await import('../server/load-data.js');

const all = loadArticles();
const a = all.find((x) => x.slug === 'bail-release-guide');
assert.ok(a, 'ต้องมีบทความประกันตัว');
const seo = articleSeo(a);
assert.ok(seo.title.length <= TITLE_MAX, `title ${seo.title.length}`);
assert.ok(seo.description.length >= DESC_MIN && seo.description.length <= DESC_MAX, `desc ${seo.description.length}`);

const html = renderArticleMain(normArticle(a), {});
assert.equal(html.split('id="bailForm"').length - 1, 1);
assert.match(html, /href="#bail-form"/);
for (const n of ['name', 'phone', 'court', 'stage', 'needs', 'station', 'caseno', 'charge', 'date', 'note', 'consent', 'website', 'd_nick', 'd_phone', 'd_job', 'd_income', 'd_work', 'd_addr', 'd_car', ...[1, 2, 3, 4].flatMap((i) => ['name', 'rel', 'phone', 'job', 'income', 'work', 'addr'].map((k) => `g${i}_${k}`))]) assert.ok(html.includes(`name="${n}"`), n);
const ids = [...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
assert.equal(new Set(ids).size, ids.length, 'id ซ้ำ');
assert.ok(!renderArticleMain(normArticle(all.find((x) => x.slug !== a.slug)), {}).includes('bailForm'), 'บทความอื่นต้องไม่มีฟอร์มนี้');

const v = { name: ' สมมติ  ทดสอบ ', phone: '+66 81-234-5678', stage: 'ชั้นศาล', court: 'ศาลอาญา', caseno: 'อ.1/2569', charge: 'ลักทรัพย์', needs: ['จัดหานายประกัน', 'กรมธรรม์ประกันอิสรภาพ'], d_nick: 'เอ', g2_name: 'คนค้ำ สอง', g2_phone: '0812345678', consent: true };
assert.deepEqual(bailErrors(v), []);
const p = bailPayload(v);
assert.equal(p.name, 'สมมติ ทดสอบ');
assert.equal(p.contact, 'โทร 0812345678');
assert.equal(p.message, 'ชื่อศาล: ศาลอาญา\nเลขคดี: อ.1/2569\nข้อหา: ลักทรัพย์\nคดีอยู่ชั้น: ชั้นศาล\nต้องการให้ช่วย: จัดหานายประกัน, กรมธรรม์ประกันอิสรภาพ\n\nข้อมูลของจำเลย\nชื่อเล่น: เอ\n\nคนค้ำคนที่ 2\nชื่อ-นามสกุล: คนค้ำ สอง\nเบอร์โทร: 0812345678');
assert.ok(p.topic.length <= 80);
// ชั้นศาลต้องมีเลขคดี ; ชั้นสอบสวนต้องมี สน./สภ. (ศาลไม่บังคับ) ; คนค้ำที่เริ่มกรอกต้องมีชื่อและเบอร์
const keys = (x) => bailErrors(x).map((e) => e[0]);
assert.deepEqual(keys({ stage: 'ชั้นศาล' }), ['name', 'phone', 'court', 'caseno', 'charge', 'consent']);
assert.deepEqual(keys({ stage: 'ชั้นสอบสวน', needs: ['กรมธรรม์ประกันอิสรภาพ'], g3_job: 'ค้าขาย' }), ['name', 'phone', 'station', 'charge', 'g3_name', 'g3_phone', 'consent']);
assert.match(bailPayload({ ...v, stage: 'ชั้นสอบสวน', station: 'สน.ตัวอย่าง' }).message, /^สน\.\/สภ\.: สน\.ตัวอย่าง\nศาลที่จะถูกนำตัวไป: ศาลอาญา\n/);
// กรอกเต็มทุกช่องต้องไม่ถูกตัดท้าย (ตารางรับข้อความไม่เกิน 4,000 ตัวอักษร)
const full = { ...v, stage: 'ชั้นสอบสวน', needs: ['จัดหานายประกัน', 'กรมธรรม์ประกันอิสรภาพ', 'พาเข้ามอบตัว', 'ทนายความในคดี'] };
for (const m of html.matchAll(/<(?:input|textarea)[^>]* name="([^"]+)"[^>]* maxlength="(\d+)"/g)) full[m[1]] = 'ก'.repeat(+m[2]);
const big = bailPayload(full);
assert.ok(big.message.length < 4000 && big.message.endsWith('ก'.repeat(400)), `ยาว ${big.message.length}`);
assert.ok(big.message.includes('คนค้ำคนที่ 4') && big.contact.length <= 200 && big.name.length <= 120);

const courts = criminalCourts(JSON.parse(readFileSync(new URL('../data/courts.json', import.meta.url), 'utf8')));
assert.ok(courts.includes('ศาลอาญา') && !courts.includes('ศาลแพ่ง') && courts.length > 100);
// ไม่ได้ซื้อประกันอิสรภาพ = ไม่ตรวจและไม่ส่งข้อมูลคนค้ำ
const noIns = { ...v, needs: ['จัดหานายประกัน'], g2_phone: 'x' };
assert.deepEqual(bailErrors(noIns), []);
assert.ok(!bailPayload(noIns).message.includes('คนค้ำ'));
assert.match(html, /data-ins hidden/);
// โปรแกรมคำนวณ: ประกันอิสรภาพ 15% · นายประกัน 17%
assert.deepEqual(bailQuote('300,000'), { amount: '300,000 บาท', insurance: '45,000 บาท', bondsman: '51,000 บาท' });
assert.deepEqual(bailQuote('๑๐๐๐๐๐'), bailQuote(100000));
for (const x of ['', 'abc', '0', '-5', null]) assert.equal(bailQuote(x), null, String(x));
assert.match(html, /id="bail-calc"/);
const insA = all.find((x) => x.slug === 'bail-insurance-guide');
assert.ok(insA, 'ต้องมีบทความประกันอิสรภาพ');
const insSeo = articleSeo(insA);
assert.ok(insSeo.title.length <= TITLE_MAX, `title ${insSeo.title.length}`);
assert.ok(insSeo.description.length >= DESC_MIN && insSeo.description.length <= DESC_MAX, `desc ${insSeo.description.length}`);
const insHtml = renderArticleMain(normArticle(insA), {});
assert.match(insHtml, /id="bail-calc"/);
assert.ok(insHtml.includes('value="กรมธรรม์ประกันอิสรภาพ" checked') && !/data-ins hidden/.test(insHtml));
console.log('bail-form OK');
