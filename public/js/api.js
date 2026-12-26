// ชั้นเก็บข้อมูลของหลังบ้าน: เลือกใช้เซิร์ฟเวอร์ Node ในเครื่อง (local) หรือ Supabase (ถ้าตั้งค่าใน config.js)
import config from './config.js';
import { slimCase } from '/shared/model.js';

const http = (url, opt) => fetch(url, opt).then(async (r) => {
  if (!r.ok) { const e = new Error(String(r.status)); e.status = r.status; throw e; }
  return r.json();
});
const jsonOpt = (method, body) => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

export const localBackend = {
  mode: 'local',
  label: 'เครื่องนี้ (ไฟล์ในโฟลเดอร์ cases)',
  needsLogin: false,
  role: () => 'admin', // โหมดไฟล์ในเครื่อง = เครื่องของเจ้าของระบบ ไม่มีบัญชี
  providerToken: async () => '',
  clearProviderToken: () => {},
  async init() {},
  accessToken: async () => '',
  async loadAll() {
    const [data, geo, people] = await Promise.all([http('/api/data'), http('/api/geo').catch(() => ({ provinces: [] })), http('/api/people').catch(() => [])]);
    return { data, geo, people };
  },
  listCases: () => http('/api/cases'),
  getCase: (id) => http(`/api/cases/${id}`),
  saveCase: (c) => http(`/api/cases/${c.id}`, jsonOpt('PUT', slimCase(c))),
  deleteCase: (id) => http(`/api/cases/${id}`, { method: 'DELETE' }),
  deletePerson: (id) => http(`/api/people/${id}`, { method: 'DELETE' }),
  savePerson: (rec) => http(`/api/people/${rec.id}`, jsonOpt('PUT', rec)),
  saveLayout: (obj) => http('/api/layout', jsonOpt('PUT', obj)),
  loadSite: () => http('/api/site'),
  loadContent: (key) => http('/api/content/' + encodeURIComponent(key)),
  saveContent: (key, obj) => http('/api/content/' + encodeURIComponent(key), jsonOpt('PUT', obj)),
  saveSite: (obj) => http('/api/site', jsonOpt('PUT', obj)),
  saveFormText: (obj) => http('/api/formtext', jsonOpt('PUT', obj)),
  // กล่องข้อความปรึกษาจากหน้าเว็บ
  listInquiries: () => http('/api/inquiries'),
  setInquiryStatus: (id, status) => http(`/api/inquiries/${encodeURIComponent(id)}`, jsonOpt('PATCH', { status })),
  deleteInquiry: (id) => http(`/api/inquiries/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  // รายชื่อทนายความบนเว็บ (ในเครื่องมีผู้ใช้คนเดียว id = 'local')
  listLawyerProfiles: () => http('/api/lawyers'),
  myLawyerProfile: async () => (await http('/api/lawyers')).find((x) => x.id === 'local') || null,
  saveLawyerProfile: (v) => http('/api/lawyers/local', jsonOpt('PUT', v)),
  setLawyerStatus: (id, status) => http(`/api/lawyers/${encodeURIComponent(id)}`, jsonOpt('PATCH', { status })),
  deleteLawyerProfile: (id) => http(`/api/lawyers/${encodeURIComponent(id)}`, { method: 'DELETE' }),
};

export let backend = localBackend;

/**
 * เรียกครั้งเดียวตอนเริ่ม:
 *  - ไม่ได้ตั้ง Supabase → ใช้ไฟล์ในเครื่อง (ผู้ใช้คนเดียว = ผู้ดูแล)
 *  - ตั้ง Supabase แล้ว: มี session → Supabase (แอดมินหรือผู้ใช้ทั่วไป) | ไม่มี session → Supabase เช่นกัน (app.js จะแสดงหน้าเข้าสู่ระบบ — บังคับล็อกอิน ไม่มีโหมดทดลอง)
 */
export async function selectBackend() {
  if (config.supabase?.url && config.supabase?.anonKey) {
    const mod = await import('./supabase-backend.js');
    backend = mod.supabaseBackend;
  }
  await backend.init();
  return backend;
}
