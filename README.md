# ระบบเอกสารยื่นศาล (เว็บบริการกฎหมาย + หลังบ้านร่างคำฟ้อง)

- `/` เว็บไซต์หลัก (สไตล์มินิมอล): ค้นหาประมวลกฎหมาย, ตรวจเขตอำนาจศาล (จังหวัด → อำเภอ/เขต → ตำบล/แขวง), ขั้นตอนฟ้องคดี
- `/workspace/` หลังบ้าน (ลิงก์เก่า `/admin/` เด้งต่ออัตโนมัติ): กรอกข้อมูลคดีครั้งเดียว → ออกคำฟ้อง คำขอท้ายฟ้อง คำร้องส่งหมาย/ปิดหมาย บัญชีพยาน หมายนัดไต่สวนมูลฟ้อง (แยกต่อจำเลย) เอกสารแนบท้ายคำฟ้อง ใบแต่งทนายความ ใบมอบฉันทะ คำให้การ สัญญาประนีประนอม เป็น Word (.docx) หรือพิมพ์ PDF

## เริ่มใช้งาน
```
cd app
npm install
npm start          # http://localhost:3000     (หรือดับเบิลคลิก start.bat)
```
ล็อกอินหลังบ้านเมื่อรันบนเซิร์ฟเวอร์: ตั้ง `ADMIN_PASSWORD` (และ `ADMIN_USER`, ค่าเริ่มต้น `admin`) ก่อนรัน เซิร์ฟเวอร์ผูกกับ `127.0.0.1` ถ้าจะเปิดสาธารณะให้ตั้ง `HOST=0.0.0.0` พร้อม `ADMIN_PASSWORD` และวางหลัง HTTPS

## โหมดเก็บข้อมูล
- **ไฟล์ในเครื่อง** (ค่าเริ่มต้น): คดีอยู่ที่ `cases/`, สมุดรายชื่ออยู่ที่ `cases/_people.json`
- **Supabase**: ใส่ `url` + `anonKey` ใน `public/js/config.js` (anonKey เป็นคีย์สาธารณะ ห้ามใส่ service_role) — คดี/สมุดรายชื่ออยู่ในฐานข้อมูล (RLS: เฉพาะอีเมลในตาราง `admins`), ข้อมูลกฎหมายอยู่ในตาราง `law_data` (อ่านสาธารณะ), ไฟล์ Word สร้างในเบราว์เซอร์ของผู้ใช้ (`public/js/word-export.js`) — Edge Function `docx` เหลือไว้ให้หน้าเว็บรุ่นเก่าที่เปิดค้าง
  - สร้างตาราง: `supabase/migrations/*.sql`
  - อัปโหลดข้อมูลกฎหมาย: `SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… node server/seed-supabase.js`
  - deploy ฟังก์ชัน: `node server/build-edge.js` แล้ว `SUPABASE_ACCESS_TOKEN=… npx supabase functions deploy docx --project-ref <ref> --use-api`
  - ห้ามเก็บ token/service_role ในไฟล์โปรเจกต์
  - **แชร์คดี & PDF ชุดเอกสาร** (หน้า “ออกเอกสาร” → แผง “PDF ชุดเอกสาร & แชร์”):
    - สร้าง PDF รวมทั้งชุดในเบราว์เซอร์ (`public/js/pdf-export.js` — ตัวอักษรเป็นเวกเตอร์ ฟอนต์ฝังเฉพาะตัวที่ใช้ ตราครุฑฝังครั้งเดียว) แล้วอัปโหลดทับไฟล์เดิมที่ bucket ส่วนตัว `case-pdfs/<id คดี>/bundle.pdf` (ไฟล์เดียวต่อคดี)
    - ลิงก์ดู PDF (ไม่ต้องล็อกอิน): token สุ่มใน `case_pdfs.share_token` ให้ Edge Function `pdf` ส่งไฟล์ล่าสุดเสมอ — เปิด/ปิด/ออกลิงก์ใหม่ได้ (`set_case_share`) deploy: `npx supabase functions deploy pdf --project-ref <ref> --use-api --no-verify-jwt`
    - เชิญผู้ร่วมแก้ไขด้วยอีเมล Google (ตาราง `case_members`): เห็น/แก้คดีและอัปโหลด PDF ได้ ลบคดี/เชิญคนอื่นไม่ได้ ; บันทึกแบบตรวจ `updated_at` ถ้ามีคนบันทึกไปก่อนจะถามว่าโหลดฉบับล่าสุดหรือบันทึกทับ
    - สร้างตาราง/นโยบาย/bucket: `supabase/migrations/20261006000000_case_sharing.sql` (รัน: `npx supabase db query --linked --project-ref <ref> -f <ไฟล์>`)
    - อีเมลแจ้งผู้ที่ถูกเชิญ: Edge Function `invite-email` (ส่งผ่าน Resend จาก alert@law-craft.co, เทมเพลต `supabase/functions/invite-email/template.js`, พรีวิว/ทดสอบ `node test/invite-email.mjs <โฟลเดอร์>`) — ตั้ง secret ด้วย `npx supabase secrets set RESEND_API_KEY=… MAIL_FROM=alert@law-craft.co MAIL_FROM_FALLBACK=<ผู้ส่งที่ยืนยันแล้ว> APP_URL=https://www.law-craft.co --project-ref <ref>` (ห้ามใส่คีย์ในไฟล์ · โดเมนผู้ส่งต้องเพิ่ม/ยืนยันใน resend.com/domains — ถ้ายังไม่ยืนยัน ฟังก์ชันถอยไปใช้ MAIL_FROM_FALLBACK อัตโนมัติ) · deploy: `npx supabase functions deploy invite-email --project-ref <ref> --use-api` · ส่งได้เฉพาะเจ้าของคดีและเฉพาะอีเมลที่เชิญไว้ ซ้ำถึงคนเดิมได้ทุก 30 วินาที (ส่งได้หลายครั้ง ปุ่มในหน้าแชร์นับถอยหลังให้เห็น)
    - ทดสอบสิทธิ์ (ต้องล็อกอิน supabase CLI): `node test/sharing-rls.mjs` (รัน SQL ในธุรกรรมที่ยกเลิกเอง ไม่แก้ฐานข้อมูล) · `node test/sharing-e2e.mjs` (ผู้ใช้ชั่วคราว 3 คน + Storage + ลิงก์ดู แล้วลบทิ้ง)
- **ค้นหา/อ่านฎีกา (Aiven for PostgreSQL)** — หน้า `/precedents/` มีช่องค้นหาฎีกาทั้งคลัง ใครก็อ่านได้ ไม่ต้องสมัคร:
  - ข้อมูลอยู่ที่ Aiven (ตาราง `precedents_full`; โหลดด้วย `scripts/deka/load-aiven.mjs` ดู `scripts/deka/README.md`); เว็บเรียกผ่าน `api/precedents.js` ด้วยบทบาท `lawcraft_reader` (SELECT อย่างเดียว)
  - **ตั้งค่าบน Vercel** (Settings → Environment Variables): `AIVEN_READER_URL` = สตริงเชื่อมต่อของ `lawcraft_reader` (ดูใน `.env` ในเครื่อง/ไฟล์ `aiven-reader.url`) · `AIVEN_CA` (ไม่บังคับ: PEM ของ Aiven; ไม่ตั้งใช้ตัวที่ฝังใน `api/_aiven-ca.js`) แล้ว redeploy — ยังไม่ตั้ง = ช่องค้นหาแจ้งว่าระบบยังไม่พร้อม
  - ในเครื่อง: รหัสผ่านอยู่ใน `.env` (ถูก `.gitignore`; ตัวอย่างตัวแปร `AIVEN_DATABASE_URL`, `AIVEN_READER_URL`, `AIVEN_CA_FILE`) · ทดสอบ: `node test/precedents-api.mjs`, `node test/deka-map.mjs`

## โครงสร้าง
| ส่วน | ที่อยู่ |
|---|---|
| ข้อมูลกฎหมาย (JSON) | `data/` — โครงสร้างดู `data/SCHEMA.md` |
| เขตอำนาจศาลรายอำเภอ (ทางการ) | `data/jurisdiction.json` อัปเดตด้วย `node server/fetch-coj-jurisdiction.js` (ข้อมูล ณ 1 ส.ค. 2561 ตามระบบของสำนักงานศาลยุติธรรม) |
| ตัวสร้างเอกสาร (ใช้ร่วมเว็บ+เซิร์ฟเวอร์) | `shared/docs.js`, `model.js`, `thai.js`, `formtext.js` (ข้อความมาตรฐานแก้ได้), `layout.js` (ตำแหน่ง/ตราครุฑ) |
| พรีวิว/PDF | `public/js/render-html.js`, `public/css/doc.css` (ฟอนต์ TH Sarabun IT๙, ตราครุฑ `public/garuda.svg|png`) |
| ไฟล์ Word | `shared/render-docx.js` (ไลบรารี: `public/js/vendor/docx.js`) |
| แบบพิมพ์ศาลต้นฉบับ | `templates/word`, `templates/pdf` (ดัชนี `node server/build-template-index.js`) |
| การตั้งค่าที่แก้จากหลังบ้าน | `data/form-text.json` (ข้อความในแบบฟอร์ม), `data/layout.json` (การจัดหน้า/ขนาดโลโก้) |
| แจ้งเตือน/popup | `public/js/notify.js`, `public/css/notify.css`, `public/js/modal.js` |

## ข้อควรระวัง
เครื่องมือช่วยร่างเอกสาร ไม่ใช่คำปรึกษาทางกฎหมาย ข้อมูลกฎหมาย/ฎีกาตรวจจากเว็บรอง (รายการที่ยังไม่ยืนยันติดป้ายเตือน) ผู้ใช้ต้องตรวจตัวบทฉบับปัจจุบันก่อนยื่นศาลทุกครั้ง
ทดสอบเบื้องต้น: `npm test` · ตัวช่วยทดสอบหน้าเว็บด้วย Edge: `node test/cdp.mjs <url> <script.js> <out.png>`
