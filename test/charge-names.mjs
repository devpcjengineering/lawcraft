// ข้อหาหรือฐานความผิดในหัวคำฟ้อง: คั่นด้วยเว้นวรรค และใส่ “และ” หน้าข้อหาสุดท้ายเท่านั้น
import assert from 'node:assert/strict';
import { chargeNamesText } from '../shared/model.js';

const idx = { items: new Map(), laws: new Map() };
const c = (...names) => ({ charges: names.map((customName) => ({ customName })) });
const A = 'แจ้งความเท็จเกี่ยวกับความผิดอาญา', B = 'แจ้งความว่ามีความผิดเกิดขึ้นทั้งที่รู้ว่าไม่มี', C = 'แจ้งความเท็จเพื่อแกล้งให้ผู้อื่นต้องรับโทษ';
assert.equal(chargeNamesText(c(), idx), '');
assert.equal(chargeNamesText(c(A), idx), A);
assert.equal(chargeNamesText(c(A, B), idx), `${A} และ${B}`);
assert.equal(chargeNamesText(c(A, B, C), idx), `${A} ${B} และ${C}`);
assert.equal(chargeNamesText(c(A, A, ` ${C} `, ''), idx), `${A} และ${C}`); // ซ้ำ/ว่าง/มีช่องว่างหัวท้าย
console.log('charge-names OK');