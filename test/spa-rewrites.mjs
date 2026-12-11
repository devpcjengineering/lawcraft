// ตรวจว่า vercel.json มีกฎ rewrite ของ SPA ทั้งแบบมีและไม่มีเครื่องหมาย / ท้ายพาธ
// (trailingSlash: true จะเด้ง /workspace/case/<id>/export ไปลงท้าย / ก่อน จึงต้องมีกฎท้าย /)
// และเราเตอร์ฝั่งลูกข่ายถอดท้าย / ได้ เปิด deep link แล้วรู้แท็บถูก
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { parseRoute, urls } from '../public/js/router.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const cfg = JSON.parse(readFileSync(join(root, 'vercel.json'), 'utf8'));

assert.equal(cfg.trailingSlash, true);

const rewrites = cfg.rewrites || [];
const destOf = (source) => {
  const r = rewrites.find((x) => x.source === source);
  assert.ok(r, `ต้องมี rewrite source=${source}`);
  return r.destination;
};

assert.equal(destOf('/workspace/:path*/'), '/workspace/index.html');
assert.equal(destOf('/workspace/:path*'), '/workspace/index.html');
assert.equal(destOf('/admin/:path+/'), '/admin/index.html');
assert.equal(destOf('/admin/:path+'), '/admin/index.html');
assert.equal(destOf('/p/:token([a-f0-9]{64})/'), '/api/share-pdf?t=:token');
assert.equal(destOf('/p/:token([a-f0-9]{64})'), '/api/share-pdf?t=:token');

const cases = [
  ['/workspace/', 'home', urls.home()],
  ['/workspace', 'home', urls.home()],
  ['/workspace/login/', 'login', urls.login()],
  ['/workspace/login', 'login', urls.login()],
  ['/workspace/setup/', 'setup', urls.setup()],
  ['/workspace/contacts/', 'contacts', urls.contacts()],
  ['/workspace/inbox/', 'inbox', urls.inbox()],
  ['/workspace/site/', 'site', urls.site()],
  ['/workspace/content/articles/', 'content', urls.content('articles')],
  ['/workspace/new/criminal/', 'pickSide', urls.newCase('criminal')],
  ['/workspace/letters/', 'letterNew', urls.letters()],
  ['/workspace/letters/abc123', 'letter', urls.letter('abc123')],
  ['/workspace/case/rudh9bkh/export/', 'case', urls.caseTab('rudh9bkh', 'export')],
  ['/workspace/case/rudh9bkh/export', 'case', urls.caseTab('rudh9bkh', 'export')],
  ['/workspace/case/rudh9bkh/', 'case', urls.caseTab('rudh9bkh', 'case')],
  ['/workspace/case/rudh9bkh/parties/', 'case', urls.caseTab('rudh9bkh', 'parties')],
];
for (const [path, name, canonical] of cases) {
  const r = parseRoute(path, '');
  assert.equal(r.name, name, `${path} ต้องเป็น ${name}`);
  assert.equal(r.canonical, canonical, `${path} canonical`);
  if (name === 'case') {
    const tab = path.includes('export') ? 'export' : path.includes('parties') ? 'parties' : 'case';
    assert.equal(r.tab, tab, `${path} tab`);
    assert.equal(r.id, 'rudh9bkh');
  }
}

console.log('spa-rewrites OK');
