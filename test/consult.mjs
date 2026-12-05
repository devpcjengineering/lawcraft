// หน้าลงทะเบียนปรึกษากฎหมาย: เป็นของ LawCraft ชัดเจน ไม่ใช่หน้าของขวัญ/รางวัล และตรวจเบอร์มือถือไทยได้
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanPhone, nationalPhone, formatPhone, validMobile, consultPayload } from '../public/consult/consult.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const html = readFileSync(join(root, 'public', 'consult', 'index.html'), 'utf8');
const css = readFileSync(join(root, 'public', 'consult', 'consult.css'), 'utf8');

assert.equal((html.match(/<h1[\s>]/g) || []).length, 1);
assert.match(html, /<h1 data-live="consult.heading">ปรึกษากฎหมายกับ LawCraft<\/h1>/);
assert.match(html, /LawCraft by PKT/);
assert.match(html, /ลอว์คราฟต์/);
assert.match(html, /ลงทะเบียนปรึกษา/);
assert.match(html, /ดูรายละเอียดบริการ/);
assert.match(html, /นโยบายความเป็นส่วนตัว/);
assert.match(html, /ทีมงานจะติดต่อกลับเพื่อให้คำปรึกษาเบื้องต้น/);
assert.match(html, /รับเรื่องแล้ว ทีมงานจะติดต่อกลับ/);
assert.match(html, /placeholder="08x-xxx-xxxx"/);
assert.match(html, /<link rel="canonical" href="https:\/\/www\.law-craft\.co\/consult\/">/);
assert.doesNotMatch(html, /TrueMoney|truemoney|ทรูมันนี่|ทรูมันนี/i);
assert.doesNotMatch(html, /ซอง|ของรางวัล|รับเงิน|คุณได้รับ|giftmoney/i);
assert.doesNotMatch(css, /TrueMoney|truemoney/i);

assert.equal(formatPhone('0812345678'), '081-234-5678');
assert.equal(formatPhone('081-234-5678'), '081-234-5678');
assert.equal(formatPhone('+66812345678'), '081-234-5678');
assert.equal(nationalPhone('+66 81-234-5678'), '0812345678');
assert.equal(cleanPhone('081-234-5678'), '0812345678');
assert.equal(validMobile('081-234-5678'), true);
assert.equal(validMobile('0612345678'), true);
assert.equal(validMobile('0912345678'), true);
assert.equal(validMobile('0212345678'), false);
assert.equal(validMobile('081234567'), false);
assert.equal(validMobile(''), false);

const payload = consultPayload('081-234-5678');
assert.equal(payload.contact, 'โทร 0812345678');
assert.equal(payload.consent, true);
assert.ok(payload.message.length >= 10);
assert.ok(payload.name.length >= 2);
assert.match(payload.topic, /ปรึกษากฎหมาย/);

assert.ok(existsSync(join(root, 'public', 'consult', 'consult.js')));
const vcfg = JSON.parse(readFileSync(join(root, 'vercel.json'), 'utf8'));
const hosts = (vcfg.rewrites || []).filter((r) => r.destination === '/consult/').map((r) => r.has?.[0]?.value);
assert.ok(hosts.includes('giftmoney.lawcraft.co'), 'ต้องมี rewrite โฮสต์ giftmoney.lawcraft.co → /consult/');


assert.match(html, /data-live="consult.subtitle"/);
assert.match(html, /data-live="consult.button"/);
assert.match(html, /data-live="consult.linkText"/);
assert.match(html, /data-live-href="consult.linkUrl"/);
assert.match(html, /data-live="consult.who"/);
assert.match(html, /data-live="consult.privacy"/);
assert.match(html, /data-live-image="consult.image"/);
assert.match(html, /src="\/site\/live-pages.js"/);

import { PAGES, cleanHref, cleanMediaUrl } from '../public/site/live-pages-schema.js';
const consult = PAGES.find((p) => p.id === 'consult');
assert.ok(consult, 'ต้องมีหน้าปรึกษากฎหมายในข้อความหน้าเว็บ');
assert.deepEqual(consult.fields.map((f) => f.k), ['heading', 'subtitle', 'button', 'linkText', 'linkUrl', 'who', 'privacy', 'image']);
assert.equal(cleanHref('/service-fee/'), '/service-fee/');
assert.equal(cleanHref('https://www.law-craft.co/contact/'), '/contact/');
assert.equal(cleanHref('https://evil.example/x'), '');
assert.equal(cleanHref('javascript:alert(1)'), '');
assert.equal(cleanHref('//evil.example/x'), '');
assert.equal(cleanMediaUrl('/brand/logo/lawcraft-wordmark.svg'), 'https://www.law-craft.co/brand/logo/lawcraft-wordmark.svg');
assert.ok(cleanMediaUrl('https://xyzabc.supabase.co/storage/v1/object/public/media/consult/a.webp').includes('/media/consult/'));
assert.equal(cleanMediaUrl('https://evil.example/pic.png'), '');
assert.equal(cleanMediaUrl('data:image/png;base64,aaaa'), '');

console.log('consult OK');

