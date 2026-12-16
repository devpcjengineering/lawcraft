// นโยบายว่าหน้าไหนส่งให้เสิร์ชเอนจินผ่าน sitemap (ใช้ทั้ง api/sitemap.js และ sitemap สำรองใน scripts/build-static.js)
// ฎีกา ข้อกฎหมาย และมาตราวิธีพิจารณา เป็นข้อมูลที่ซ้ำกับแหล่งอื่น/สร้างจากแม่แบบจำนวนมาก — ส่งเฉพาะหน้าหลักของแต่ละกลุ่ม (ค้นหากฎหมาย ค้นหาฎีกา ขั้นตอนฟ้องคดี)
// หน้าย่อยยังเปิดอ่านและลิงก์ถึงกันได้ตามเดิม แค่ไม่อยู่ใน sitemap ; เขตอำนาจศาลและบทความส่งครบทุกหน้า

/** true = ใส่ฎีกาทั้งคลังและหน้าเรียกดูตามปีใน sitemap (ปิดไว้: ตัวบทฎีกาซ้ำกับเว็บศาล)
 *  false = sitemap-precedents-1.xml มีเฉพาะฎีกาที่มีบทสรุป/วิเคราะห์ใน data/precedent-analysis/ */
export const PRECEDENTS_IN_SITEMAP = false;

/** พาธของหน้าข้อมูลกฎหมายสถิต (seo-urls.json) ที่ส่งใน sitemap ได้ */
export const inSitemap = (p) => !/^\/(laws|procedure|precedents)\/[^/]/.test(String(p));
