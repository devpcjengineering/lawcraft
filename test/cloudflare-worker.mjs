// ตรวจกฎเส้นทางของ Cloudflare Worker ให้ตรงกับ vercel.json (rewrite / redirect / SPA / ของขวัญ)
import assert from 'node:assert/strict';
import { routeRequest } from '../workers/index.js';

const req = (path, { host = 'www.law-craft.co', method = 'GET' } = {}) =>
  new Request(`https://${host}${path}`, { method });

const r = (path, opts) => routeRequest(req(path, opts));

assert.equal(r('/').type, 'asset');
assert.deepEqual(r('/', { host: 'giftmoney.lawcraft.co' }), { type: 'rewrite-asset', assetPath: '/consult/' });
assert.deepEqual(r('/', { host: 'giftmoney.law-craft.co' }), { type: 'rewrite-asset', assetPath: '/consult/' });

assert.equal(r('/articles/?a=hello-world').type, 'redirect');
assert.equal(r('/articles/?a=hello-world').location, '/articles/hello-world/');
assert.equal(r('/articles?a=hello-world').location, '/articles/hello-world/');
assert.equal(r('/articles/hello-world/?a=').location, '/articles/hello-world/');
assert.equal(r('/portfolio/?p=my-work').location, '/portfolio/my-work/');
assert.equal(r('/portfolio/my-work?p=x').location, '/portfolio/my-work/');

assert.equal(r('/workspace/').type, 'spa');
assert.equal(r('/workspace/case/abc/export/').assetPath, '/workspace/');
assert.equal(r('/workspace').assetPath, '/workspace/');
assert.equal(r('/admin/login/').type, 'spa');
assert.equal(r('/admin/login/').assetPath, '/admin/');

const tok = 'a'.repeat(64);
assert.equal(r(`/p/${tok}/`).type, 'share-pdf');
assert.equal(r(`/p/${tok}/`).token, tok);
assert.equal(r(`/p/${tok}.pdf`).asPdf, true);

assert.equal(r('/sitemap.xml').type, 'sitemap');
assert.equal(r('/sitemap-pages.xml').part, 'pages');
assert.equal(r('/sitemap-precedents-2.xml').n, '2');
assert.equal(r('/api/pdf').type, 'api-pdf');
assert.equal(r('/api/draft-petition?health=1').type, 'api-draft');
assert.equal(r('/consult/').type, 'asset');
assert.equal(r('/api/unknown-thing').type, 'api-unknown');

console.log('cloudflare-worker OK');

// ไฟล์ js/css ต้องถามเซิร์ฟเวอร์ทุกครั้ง (no-cache) ไม่งั้นช่วง deploy ผู้ใช้ติดโค้ดเก่าและกล่องเวอร์ชันใหม่วนค้าง
{
  const { readFileSync } = await import('node:fs');
  const rules = readFileSync(new URL('../public/_headers', import.meta.url), 'utf8').split(/\r?\n/).filter((l) => /Cache-Control/.test(l));
  assert.equal(rules.length, 5);
  assert.ok(rules.every((l) => l.trim() === 'Cache-Control: no-cache'), rules.join());
}
