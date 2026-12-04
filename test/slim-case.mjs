// ข้อมูลคดีที่ส่งออกจากเบราว์เซอร์ต้องไม่มีภาพหน้าเอกสารแนบ/ลิงก์ blob: (ทำให้คดีหนักและเกิน 4 MB ที่ /api/pdf รับ)
import assert from 'node:assert/strict';
import { newCase, slimCase } from '../shared/model.js';
const c = newCase('civil');
assert.equal(slimCase(c), c, 'ไม่มีเอกสารแนบ = คืนตัวเดิม');
c.attachments = [{ id: 'a', headerText: 'เอกสารแนบท้ายคำฟ้อง หมายเลข ๑', pageImages: ['data:image/jpeg;base64,' + 'A'.repeat(500000)], blobUrl: 'blob:x' }, { id: 'b', num: '2' }];
const s = slimCase(c);
assert.notEqual(s, c);
assert.deepEqual(s.attachments, [{ id: 'a', headerText: 'เอกสารแนบท้ายคำฟ้อง หมายเลข ๑' }, { id: 'b', num: '2' }]);
assert.ok(c.attachments[0].pageImages, 'ข้อมูลในหน่วยความจำไม่ถูกแก้ (ตัวอย่างในหน้าต่างนั้นยังแสดงได้)');
assert.ok(JSON.stringify(s).length < 10000);
console.log('slim-case: ok');
