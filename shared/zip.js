// สร้างไฟล์ .zip แบบไม่บีบอัด (STORE) ในเบราว์เซอร์/node โดยไม่ใช้ไลบรารี
// ชื่อไฟล์ภาษาไทยใช้ UTF-8 พร้อมธง “language encoding” (บิต 11) — Windows 10+/macOS/แอปไฟล์บนมือถือแสดงชื่อไทยถูกต้อง
// PDF/JPEG บีบอัดอยู่แล้ว การ STORE จึงได้ขนาดใกล้เคียงกันและเร็วกว่า

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
export function crc32(bytes, crc = 0) {
  let c = ~crc >>> 0;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return ~c >>> 0;
}

/** เวลาแบบ DOS (เวลาท้องถิ่นของเครื่อง) */
function dosTime(d) {
  const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (Math.floor(d.getSeconds() / 2));
  const date = ((Math.max(1980, d.getFullYear()) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  return { time, date };
}

/** ชื่อในไฟล์ zip: ใช้ / คั่นโฟลเดอร์ ตัดช่องว่าง/จุดท้ายของแต่ละส่วน กันชื่อซ้ำด้วยเลข (๒) (๓) */
export function uniqueZipNames(names) {
  const seen = new Map();
  return names.map((n) => {
    const clean = String(n).split('/').map((p) => p.replace(/[\s.]+$/g, '').trim() || '_').join('/');
    const key = clean.normalize('NFC').toLowerCase();
    if (!seen.has(key)) { seen.set(key, 1); return clean; }
    const k = seen.get(key) + 1; seen.set(key, k);
    const m = /^(.*?)(\.[^./]{1,5})?$/.exec(clean);
    return `${m[1]} (${'๐๑๒๓๔๕๖๗๘๙'.split('').reduce((s, d, i) => s.replaceAll(String(i), d), String(k))})${m[2] || ''}`;
  });
}

/**
 * entries: [{ name: 'โฟลเดอร์/ไฟล์.pdf', data: Uint8Array }] → Uint8Array ของไฟล์ zip
 * ขนาดรวมต้องไม่เกิน 4 GB (zip ธรรมดา ไม่ใช้ ZIP64) — ชุดเอกสารคดีเล็กกว่านั้นมาก
 */
export function buildZip(entries, { now = new Date() } = {}) {
  const enc = new TextEncoder();
  const { time, date } = dosTime(now);
  const names = uniqueZipNames(entries.map((e) => e.name));
  const locals = []; const centrals = []; let offset = 0;
  entries.forEach((e, i) => {
    const name = enc.encode(names[i].normalize('NFC'));
    const data = e.data instanceof Uint8Array ? e.data : new Uint8Array(e.data);
    const crc = crc32(data);
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true);
    lh.setUint16(10, time, true); lh.setUint16(12, date, true); lh.setUint32(14, crc, true);
    lh.setUint32(18, data.length, true); lh.setUint32(22, data.length, true); lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true);
    locals.push(new Uint8Array(lh.buffer), name, data);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 0x031e, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, 0, true);
    ch.setUint16(12, time, true); ch.setUint16(14, date, true); ch.setUint32(16, crc, true);
    ch.setUint32(20, data.length, true); ch.setUint32(24, data.length, true); ch.setUint16(28, name.length, true);
    ch.setUint16(30, 0, true); ch.setUint16(32, 0, true); ch.setUint16(34, 0, true); ch.setUint16(36, 0, true);
    ch.setUint32(38, (0o100644 << 16) >>> 0, true); ch.setUint32(42, offset, true);
    centrals.push(new Uint8Array(ch.buffer), name);
    offset += 30 + name.length + data.length;
  });
  const cdSize = centrals.reduce((a, b) => a + b.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, entries.length, true); end.setUint16(10, entries.length, true);
  end.setUint32(12, cdSize, true); end.setUint32(16, offset, true);
  const parts = [...locals, ...centrals, new Uint8Array(end.buffer)];
  const out = new Uint8Array(parts.reduce((a, b) => a + b.length, 0));
  let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}
