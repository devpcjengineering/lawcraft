// ทดสอบตัวกันความปลอดภัย: allowlist คำขอของ Chrome ฝั่งเซิร์ฟเวอร์ (กัน SSRF) และตัวจำกัดอัตรา
import assert from 'node:assert/strict';
import { allowedRequest } from '../api/_pdf-render.js';
import { limited } from '../api/_ratelimit.js';

const O = 'https://www.law-craft.co';
const SB = 'https://rertcaxuqeuytleaqqft.supabase.co';
assert.equal(allowedRequest(`${O}/print/`, O, [SB]), true);
assert.equal(allowedRequest(`${O}/js/render-html.js?v=1`, O, [SB]), true);
assert.equal(allowedRequest(`${SB}/rest/v1/law_data?select=data`, O, [SB]), true);
assert.equal(allowedRequest('data:image/png;base64,AAAA', O, [SB]), true);
assert.equal(allowedRequest('blob:https://www.law-craft.co/x', O, [SB]), true);
assert.equal(allowedRequest('http://169.254.169.254/latest/meta-data/', O, [SB]), false);
assert.equal(allowedRequest('http://127.0.0.1:9001/2018-06-01/runtime/invocation/next', O, [SB]), false);
assert.equal(allowedRequest('https://evil.example/x.png', O, [SB]), false);
assert.equal(allowedRequest('file:///etc/passwd', O, [SB]), false);
assert.equal(allowedRequest('https://www.law-craft.co.evil.example/', O, [SB]), false);
assert.equal(allowedRequest('not a url', O, [SB]), false);

const hdr = {}; const res = { setHeader: (k, v) => { hdr[k] = v; } };
const req = { headers: { 'x-real-ip': '203.0.113.9' } };
for (let i = 0; i < 3; i++) assert.equal(limited(req, res, { scope: 't', limit: 3, windowMs: 60_000 }), false);
assert.equal(limited(req, res, { scope: 't', limit: 3, windowMs: 60_000 }), true);
assert.ok(Number(hdr['Retry-After']) > 0);
assert.equal(limited({ headers: { 'x-real-ip': '203.0.113.10' } }, res, { scope: 't', limit: 3, windowMs: 60_000 }), false);
console.log('security OK');
