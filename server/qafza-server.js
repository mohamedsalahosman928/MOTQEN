// QAFZA | قفزة — كود الخادم (يُستورد من دالة Supabase)
export function start(createClient) {

// QAFZA | قفزة — الخادم الحقيقي على Supabase Edge Functions
// نفس منطق الخادم الموجود في الموقع (p2_core + p3_server)، والحالة محفوظة في Postgres والملفات في Storage.

const SB = createClient(Deno.env.get('SUPABASE_URL'), Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });
const BUCKET = 'files';
const __mem = new Map();
globalThis.localStorage = { getItem: (k) => (__mem.has(k) ? __mem.get(k) : null), setItem: (k, v) => __mem.set(k, String(v)), removeItem: (k) => __mem.delete(k) };
globalThis.location = { search: '?env=production', hash: '', origin: '', pathname: '/' };
// المفتاح النهائي = مفتاح الخدمة الداخلي (طويل وسري) + القيمة اللي المدير حطها، فيبقى قوي مهما كان طول القيمة
globalThis.QAFZA_SECRET = (Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '') + '|' + (Deno.env.get('QAFZA_SECRET') || '');
// بدون كود إعداد محدد، إنشاء حساب المدير مقفول تمامًا
globalThis.QAFZA_SETUP_CODE = (Deno.env.get('QAFZA_SETUP_CODE') || '').trim() || ('__locked__' + crypto.randomUUID());
let __reqSid = null, __outSid;
globalThis.QAFZA_EDGE = { cookie: { get: () => __reqSid, set: (v) => { __outSid = v; }, clear: () => { __outSid = ''; } } };
const __NOT_READY = !Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
if (__NOT_READY) console.error('SUPABASE_SERVICE_ROLE_KEY is missing');


// عنوان الخادم الحقيقي (Supabase Edge Function)
const QAFZA_API_BASE = 'https://njrwwidzafdqdayraeax.supabase.co/functions/v1/qafza';
/* =====================================================================
   QAFZA | قفزة — منصة تعليمية لمدرب واحد
   هذا الملف تطبيق كامل يعمل في المتصفح:
   - طبقة "خادم" معزولة (Server) تحاكي الـ Backend: Router + RBAC + Subscription
     Middleware + Validation + Transactions + Audit Log + Webhooks + Signed URLs.
   - طبقة تخزين كائنات (Object Storage) فوق IndexedDB.
   - واجهة عربية RTL كاملة (موقع عام + بوابة الطالب + لوحة إدارة).
   ملاحظة: الواجهة لا تصل إلى قاعدة البيانات مباشرة أبدًا؛ كل شيء يمر عبر api().
   للإنتاج الحقيقي: انقل Server إلى Node/Next.js كما في قسم "التوثيق التقني".
   ===================================================================== */

const CONFIG = {
  // غيّر إلى 'production' لإلغاء محاكي الطالب وبيانات البذور (Seed) وتفعيل شاشة إنشاء المدير الأول
  // الخادم الحقيقي على Supabase. افتح الموقع بـ ?local=1 لتجربة النسخة المحلية ببيانات تجريبية
  API_BASE: (typeof QAFZA_API_BASE === 'string' && !new URLSearchParams(location.search).has('local')) ? QAFZA_API_BASE : '',
  ENV: (new URLSearchParams(location.search).get('env') === 'production' || (typeof QAFZA_API_BASE === 'string' && !new URLSearchParams(location.search).has('local'))) ? 'production' : 'development',
  APP_VERSION: '2.0.0',
  LATENCY_MS: 180,
  DB_KEY: 'qafza_db_v2_' + ((new URLSearchParams(location.search).get('env') === 'production') ? 'prod' : 'dev'),
  SESSION_KEY: (typeof QAFZA_API_BASE === 'string' && !new URLSearchParams(location.search).has('local')) ? 'qafza_sid_live' : 'qafza_sid',
  SESSION_TTL_H: 24 * 7,
  SIGNED_URL_TTL_S: 300,
  DEFAULT_TZ: 'Africa/Cairo',
  UPLOAD: {
    image: { max: 5 * 1024 * 1024, types: ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/svg+xml'] },
    video: { max: 500 * 1024 * 1024, types: ['video/mp4', 'video/webm'] },
    doc: { max: 25 * 1024 * 1024, types: ['application/pdf', 'application/zip', 'application/x-zip-compressed', 'text/plain', 'text/markdown',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'image/jpeg', 'image/png', 'image/webp'] },
  },
};
const IS_DEV = CONFIG.ENV === 'development';

/* ------------------------------ Utils ------------------------------ */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const uid = (p = '') => p + (crypto.randomUUID ? crypto.randomUUID().replace(/-/g, '').slice(0, 20) : Math.random().toString(36).slice(2) + Date.now().toString(36));
const nowISO = () => new Date().toISOString();
const clone = (o) => (typeof structuredClone === 'function' ? structuredClone(o) : JSON.parse(JSON.stringify(o)));
const fmtMoney = (n, c = 'ج.م') => `${Number(n || 0).toLocaleString('ar-EG')} ${c}`;
const fmtNum = (n) => Number(n || 0).toLocaleString('ar-EG');
const fmtBytes = (b) => b > 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB';
const fmtDate = (iso, tz = CONFIG.DEFAULT_TZ, opts = {}) => iso ? new Intl.DateTimeFormat('ar-EG', { timeZone: tz, year: 'numeric', month: 'short', day: 'numeric', ...opts }).format(new Date(iso)) : '—';
const fmtDateTime = (iso, tz = CONFIG.DEFAULT_TZ) => iso ? new Intl.DateTimeFormat('ar-EG', { timeZone: tz, year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(iso)) : '—';
const fmtTime = (iso, tz = CONFIG.DEFAULT_TZ) => iso ? new Intl.DateTimeFormat('ar-EG', { timeZone: tz, hour: 'numeric', minute: '2-digit' }).format(new Date(iso)) : '—';
const ls = {
  get(k, d = null) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } },
  del(k) { try { localStorage.removeItem(k); } catch { } },
};
const debounce = (fn, ms = 300) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

/* تحويل تاريخ + وقت محلي في منطقة زمنية إلى لحظة UTC */
function tzOffsetMs(tz, date) {
  const dtf = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const p = Object.fromEntries(dtf.formatToParts(date).map(x => [x.type, x.value]));
  const asUTC = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second);
  return asUTC - date.getTime();
}
function zonedToUtcISO(dateStr, timeStr, tz = CONFIG.DEFAULT_TZ) {
  if (!dateStr) return null;
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = (timeStr || '00:00').split(':').map(Number);
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  let off = tzOffsetMs(tz, new Date(guess));
  let ts = guess - off;
  const off2 = tzOffsetMs(tz, new Date(ts));
  if (off2 !== off) ts = guess - off2;
  return new Date(ts).toISOString();
}
function utcToZonedParts(iso, tz = CONFIG.DEFAULT_TZ) {
  const d = new Date(iso);
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(d).map(x => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${String(+p.hour % 24).padStart(2, '0')}:${p.minute}` };
}
function addDuration(date, type, value) {
  const d = new Date(date); const v = Number(value || 0);
  if (type === 'DAYS') d.setDate(d.getDate() + v);
  else if (type === 'MONTHS') d.setMonth(d.getMonth() + v);
  else if (type === 'YEARS') d.setFullYear(d.getFullYear() + v);
  return d;
}

/* ------------------------------ Crypto ------------------------------ */
const enc = new TextEncoder(), dec = new TextDecoder();
const hex = (buf) => Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
const unhex = (h) => new Uint8Array(h.match(/.{2}/g).map(x => parseInt(x, 16)));
const Crypto = {
  async sha256(data) { return hex(await crypto.subtle.digest('SHA-256', typeof data === 'string' ? enc.encode(data) : data)); },
  async hashPassword(password, saltHex) {
    const salt = saltHex ? unhex(saltHex) : crypto.getRandomValues(new Uint8Array(16));
    const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 120000 }, key, 256);
    return { hash: hex(bits), salt: hex(salt) };
  },
  async hmac(secret, msg) {
    const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    return hex(await crypto.subtle.sign('HMAC', key, enc.encode(msg)));
  },
  safeEqual(a, b) { if (!a || !b || a.length !== b.length) return false; let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i); return r === 0; },
  async aesKey(secret) {
    const base = await crypto.subtle.importKey('raw', enc.encode(secret), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode('qafza-secrets-v1'), iterations: 50000 }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  },
  async encrypt(secret, plaintext) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await this.aesKey(secret), enc.encode(plaintext));
    return hex(iv) + ':' + hex(ct);
  },
  async decrypt(secret, payload) {
    if (!payload) return '';
    const [iv, ct] = payload.split(':');
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unhex(iv) }, await this.aesKey(secret), unhex(ct));
    return dec.decode(pt);
  },
};

/* --------------------- Object Storage (IndexedDB) --------------------- */
const BlobStore = {
  async put(key, blob) { const { error } = await SB.storage.from(BUCKET).upload(key, blob, { contentType: blob.type || 'application/octet-stream', upsert: true }); if (error) throw new HttpError(500, 'STORAGE', 'تعذر حفظ الملف'); },
  async get(key) { const { data, error } = await SB.storage.from(BUCKET).download(key); return error ? null : data; },
  async del(key) { try { await SB.storage.from(BUCKET).remove([key]); } catch { } },
  async clear() { },
};
/* ===================================================================
   SHARED SCHEMAS — نفس المخطط يُستخدم في التحقق على الخادم وفي نماذج الواجهة
   =================================================================== */
const ENUMS = {
  role: { ADMIN: 'مدير', STUDENT: 'طالب' },
  gqStatus: { NEW: 'جديد', ANSWERED: 'تم الرد', CLOSED: 'مغلق' },
  season: { none: 'بدون زينة', ramadan: 'رمضان (فانوس)', eid: 'العيد (بالونات)' },
  userStatus: { ACTIVE: 'نشط', SUSPENDED: 'موقوف' },
  pubStatus: { PUBLISHED: 'منشور', DRAFT: 'مسودة', HIDDEN: 'مخفي' },
  durationType: { DAYS: 'أيام', MONTHS: 'أشهر', YEARS: 'سنوات', CUSTOM: 'مخصصة (تاريخ نهاية)' },
  activation: { ON_PAYMENT: 'عند الدفع', FIXED_DATE: 'تاريخ ثابت (بداية/نهاية)', START_DATE: 'من تاريخ بداية محدد' },
  lectureStatus: { AUTO: 'تلقائي حسب الموعد', CANCELLED: 'تم إلغاؤها', POSTPONED: 'تم تأجيلها' },
  lectureLive: { UPCOMING: 'قادمة', LIVE: 'بدأت الآن', ENDED: 'انتهت', CANCELLED: 'تم إلغاؤها', POSTPONED: 'تم تأجيلها' },
  contestType: { QUESTIONS: 'أسئلة', FILE_UPLOAD: 'رفع ملف', PRACTICAL_PROJECT: 'مشروع عملي' },
  contestStatus: { DRAFT: 'مسودة', OPEN: 'مفتوحة', CLOSED: 'مغلقة', RESULTS: 'تم إعلان النتائج' },
  scoring: { MANUAL: 'تقييم يدوي من المدرب', POINTS_PER_QUESTION: 'نقاط لكل سؤال', RUBRIC: 'معايير (Rubric)' },
  payStatus: { PENDING: 'قيد المراجعة', APPROVED: 'مقبول', REJECTED: 'مرفوض', FAILED: 'فشل' },
  methodType: { INSTAPAY: 'InstaPay', VODAFONE_CASH: 'Vodafone Cash', FAWRY: 'فوري Fawry', PAYMOB: 'دفع إلكتروني Paymob' },
  reviewStatus: { PENDING: 'بانتظار المراجعة', APPROVED: 'مقبول', REJECTED: 'مرفوض', HIDDEN: 'مخفي' },
  subStatus: { ACTIVE: 'نشط', EXPIRED: 'منتهي', CANCELLED: 'ملغي', UPGRADED: 'تمت الترقية' },
  audience: { ALL: 'كل الطلاب', ACTIVE: 'أصحاب الاشتراكات النشطة', PACKAGE: 'مشتركو باقة', USERS: 'طلاب محددون' },
  tz: { 'Africa/Cairo': 'القاهرة (Africa/Cairo)', 'Asia/Riyadh': 'الرياض (Asia/Riyadh)', 'Asia/Dubai': 'دبي (Asia/Dubai)', 'Europe/London': 'لندن (Europe/London)', 'UTC': 'UTC' },
};
const STATUS_BADGE = {
  ACTIVE: 'b-ok', PUBLISHED: 'b-ok', APPROVED: 'b-ok', OPEN: 'b-ok', LIVE: 'b-danger', RESULTS: 'b-accent',
  PENDING: 'b-warn', DRAFT: 'b-warn', UPCOMING: 'b-info', POSTPONED: 'b-warn', CLOSED: '',
  REJECTED: 'b-danger', SUSPENDED: 'b-danger', EXPIRED: 'b-danger', CANCELLED: 'b-danger', FAILED: 'b-danger', HIDDEN: '', ENDED: '', UPGRADED: 'b-info',
};

/* Field types: text, email, tel, password, textarea, number, select, rel, multirel, date, time, datetime, bool, image, video, files, images, tags, secret, lines, rating */
const RESOURCES = {
  students: {
    label: 'الطلاب', single: 'طالب', icon: '👥', table: 'users', where: { role: 'STUDENT' }, search: ['name', 'username', 'email', 'phone'],
    fields: [
      { key: 'avatarFileId', label: 'الصورة', type: 'image', list: true, visibility: 'public' },
      { key: 'name', label: 'الاسم', type: 'text', required: true, min: 2, max: 80, list: true },
      { key: 'username', label: 'اسم المستخدم', type: 'text', required: true, min: 3, max: 24, pattern: '^[A-Za-z0-9_.]{3,24}$', list: true },
      { key: 'email', label: 'البريد الإلكتروني', type: 'email', unique: true },
      { key: 'phone', label: 'الهاتف', type: 'tel', pattern: '^\\+?[0-9]{8,15}$', list: true },
      { key: 'password', label: 'كلمة المرور', type: 'password', min: 8, requiredOnCreate: true, hint: 'اتركها فارغة للإبقاء على الحالية', noList: true },
      { key: 'status', label: 'الحالة', type: 'select', options: 'userStatus', default: 'ACTIVE', list: true, filter: true },
      { key: 'showPhoto', label: 'إظهار صورته في السباق', type: 'bool', hint: 'الطالب يتحكم فيها من صفحة السباق' },
      { key: '_activePackages', label: 'الاشتراك الحالي', type: 'computed', list: true },
    ],
  },
  packages: {
    label: 'الباقات', single: 'باقة', icon: '💎', table: 'packages', search: ['name', 'description'], orderBy: 'order',
    fields: [
      { key: 'name', label: 'اسم الباقة', type: 'text', required: true, max: 60, list: true },
      { key: 'description', label: 'وصف مختصر', type: 'textarea', max: 400 },
      { key: 'price', label: 'السعر (ج.م)', type: 'number', required: true, min: 0, list: true },
      { key: 'durationType', label: 'نوع المدة', type: 'select', options: 'durationType', default: 'MONTHS', required: true },
      { key: 'durationValue', label: 'قيمة المدة', type: 'number', min: 1, default: 1, showIf: { durationType: ['DAYS', 'MONTHS', 'YEARS'] } },
      { key: 'activation', label: 'آلية التفعيل', type: 'select', options: 'activation', default: 'ON_PAYMENT', required: true, list: true },
      { key: 'startDate', label: 'تاريخ البداية', type: 'date', showIf: { activation: ['FIXED_DATE', 'START_DATE'] } },
      { key: 'endDate', label: 'تاريخ النهاية', type: 'date', showIfAny: [{ activation: ['FIXED_DATE'] }, { durationType: ['CUSTOM'] }] },
      { key: 'renewable', label: 'قابلة للتجديد', type: 'bool', default: true },
      { key: 'upgradable', label: 'قابلة للترقية منها', type: 'bool', default: true },
      { key: 'featured', label: 'باقة مميزة (تظهر مُبرزة)', type: 'bool', default: false },
      { key: 'features', label: 'المميزات (سطر لكل ميزة)', type: 'lines' },
      { key: 'courseIds', label: 'الكورسات المسموحة', type: 'multirel', rel: 'courses', join: { table: 'packageCourseAccess', self: 'packageId', other: 'courseId' }, list: true },
      { key: 'lectureIds', label: 'المحاضرات المسموحة', type: 'multirel', rel: 'lectures', join: { table: 'packageLectureAccess', self: 'packageId', other: 'lectureId' } },
      { key: 'videoIds', label: 'الفيديوهات المسجلة المسموحة', type: 'multirel', rel: 'videos', join: { table: 'packageVideoAccess', self: 'packageId', other: 'videoId' } },
      { key: 'contestIds', label: 'المسابقات المسموحة', type: 'multirel', rel: 'contests', join: { table: 'packageContestAccess', self: 'packageId', other: 'contestId' } },
      { key: 'fileIds', label: 'الملفات التعليمية للباقة', type: 'files', visibility: 'protected', join: { table: 'packageFiles', self: 'packageId', other: 'fileId' } },
      { key: 'status', label: 'الحالة', type: 'select', options: 'pubStatus', default: 'PUBLISHED', list: true, filter: true },
      { key: 'order', label: 'الترتيب', type: 'number', default: 0 },
    ],
  },
  courses: {
    label: 'الكورسات', single: 'كورس', icon: '📚', table: 'courses', search: ['title', 'description'], orderBy: 'order',
    fields: [
      { key: 'imageFileId', label: 'صورة الكورس', type: 'image', list: true, visibility: 'public' },
      { key: 'title', label: 'العنوان', type: 'text', required: true, max: 100, list: true },
      { key: 'description', label: 'الوصف', type: 'textarea', max: 2000 },
      { key: 'level', label: 'المستوى', type: 'text', max: 40, list: true },
      { key: 'packageIds', label: 'الباقات التي تتيح الكورس (مصفوفة الصلاحيات)', type: 'multirel', rel: 'packages', join: { table: 'packageCourseAccess', self: 'courseId', other: 'packageId' }, list: true },
      { key: 'status', label: 'الحالة', type: 'select', options: 'pubStatus', default: 'PUBLISHED', list: true, filter: true },
      { key: 'order', label: 'الترتيب', type: 'number', default: 0 },
    ],
  },
  lectures: {
    label: 'المحاضرات', single: 'محاضرة', icon: '🗓️', table: 'lectures', search: ['title', 'description'], orderBy: 'startAt',
    fields: [
      { key: 'imageFileId', label: 'الصورة', type: 'image', visibility: 'public' },
      { key: 'title', label: 'اسم المحاضرة', type: 'text', required: true, max: 120, list: true },
      { key: 'courseId', label: 'الكورس المرتبط', type: 'rel', rel: 'courses', required: true, list: true, filter: true },
      { key: 'description', label: 'الوصف', type: 'textarea', max: 2000 },
      { key: 'date', label: 'التاريخ', type: 'date', required: true },
      { key: 'startTime', label: 'وقت البداية', type: 'time', required: true },
      { key: 'endTime', label: 'وقت النهاية', type: 'time', required: true },
      { key: 'timezone', label: 'المنطقة الزمنية', type: 'select', options: 'tz', default: 'Africa/Cairo', required: true },
      { key: '_when', label: 'الموعد', type: 'computed', list: true },
      { key: 'liveUrl', label: 'رابط البث المباشر', type: 'url', hint: 'لا يُرسَل للطالب إلا إذا كان مصرحًا له وفي وقت المحاضرة' },
      { key: 'packageIds', label: 'الباقات المسموح لها', type: 'multirel', rel: 'packages', join: { table: 'packageLectureAccess', self: 'lectureId', other: 'packageId' } },
      { key: 'studentIds', label: 'طلاب مسموح لهم يدويًا', type: 'multirel', rel: 'students', join: { table: 'lectureStudentAccess', self: 'lectureId', other: 'userId' } },
      { key: 'fileIds', label: 'الملفات التعليمية المرفقة', type: 'files', visibility: 'protected', join: { table: 'lectureFiles', self: 'lectureId', other: 'fileId' } },
      { key: 'status', label: 'الحالة', type: 'select', options: 'lectureStatus', default: 'AUTO' },
      { key: '_live', label: 'الحالة', type: 'computed', list: true, filter: true, filterKey: 'liveStatus', filterOptions: 'lectureLive' },
    ],
  },
  videos: {
    label: 'الفيديوهات المسجلة', single: 'فيديو', icon: '🎬', table: 'videos', search: ['title', 'description'], orderBy: 'order',
    tabs: [{ r: 'videos', label: 'الفيديوهات' }, { r: 'videoGroups', label: 'مجموعات الفيديو' }],
    fields: [
      { key: 'coverFileId', label: 'صورة الغلاف', type: 'image', list: true, visibility: 'public' },
      { key: 'title', label: 'عنوان الفيديو', type: 'text', required: true, max: 140, list: true },
      { key: 'courseId', label: 'الكورس التابع له', type: 'rel', rel: 'courses', required: true, list: true, filter: true },
      { key: 'lectureId', label: 'المحاضرة (اختياري)', type: 'rel', rel: 'lectures' },
      { key: 'groupId', label: 'مجموعة الفيديوهات (اختياري)', type: 'rel', rel: 'videoGroups', list: true, filter: true },
      { key: 'description', label: 'الوصف', type: 'textarea', max: 3000 },
      { key: 'videoFileId', label: 'ملف الفيديو (MP4/WebM)', type: 'video', visibility: 'protected' },
      { key: 'externalUrl', label: 'أو رابط خارجي (YouTube/Vimeo غير مدرج)', type: 'url' },
      { key: 'duration', label: 'المدة (دقائق)', type: 'number', min: 0, list: true },
      { key: 'packageIds', label: 'الباقات المسموح لها بالمشاهدة', type: 'multirel', rel: 'packages', required: true, join: { table: 'packageVideoAccess', self: 'videoId', other: 'packageId' }, list: true, hint: 'الفيديوهات غير متاحة للجميع افتراضيًا' },
      { key: 'attachmentIds', label: 'ملفات مرفقة (PDF/ملاحظات/مشروع)', type: 'files', visibility: 'protected', join: { table: 'videoAttachments', self: 'videoId', other: 'fileId', extra: { kind: 'ATTACHMENT' } } },
      { key: 'imageIds', label: 'صور شروحات', type: 'images', visibility: 'protected', join: { table: 'videoAttachments', self: 'videoId', other: 'fileId', extra: { kind: 'IMAGE' } } },
      { key: 'status', label: 'الحالة', type: 'select', options: 'pubStatus', default: 'PUBLISHED', list: true, filter: true },
      { key: 'order', label: 'الترتيب', type: 'number', default: 0 },
    ],
  },
  videoGroups: {
    label: 'مجموعات الفيديو', single: 'مجموعة', icon: '🗂️', table: 'videoGroups', search: ['title'], orderBy: 'order', hideInNav: true, navParent: 'videos',
    tabs: [{ r: 'videos', label: 'الفيديوهات' }, { r: 'videoGroups', label: 'مجموعات الفيديو' }],
    fields: [
      { key: 'title', label: 'اسم المجموعة', type: 'text', required: true, max: 80, list: true },
      { key: 'courseId', label: 'الكورس', type: 'rel', rel: 'courses', required: true, list: true, filter: true },
      { key: 'order', label: 'الترتيب', type: 'number', default: 0, list: true },
    ],
  },
  contests: {
    label: 'المسابقات', single: 'مسابقة', icon: '🏆', table: 'contests', search: ['title', 'description'], orderBy: 'startAt',
    fields: [
      { key: 'imageFileId', label: 'الصورة', type: 'image', list: true, visibility: 'public' },
      { key: 'title', label: 'اسم المسابقة', type: 'text', required: true, max: 120, list: true },
      { key: 'description', label: 'الوصف', type: 'textarea', max: 3000 },
      { key: 'startAt', label: 'البداية', type: 'datetime', required: true, list: true },
      { key: 'endAt', label: 'النهاية', type: 'datetime', required: true },
      { key: 'terms', label: 'شروط المشاركة', type: 'textarea' },
      { key: 'type', label: 'نوع المسابقة', type: 'select', options: 'contestType', required: true, default: 'QUESTIONS', list: true, filter: true },
      { key: 'questions', label: 'الأسئلة (سطر لكل سؤال)', type: 'lines', showIf: { type: ['QUESTIONS'] } },
      { key: 'scoring', label: 'طريقة احتساب النقاط', type: 'select', options: 'scoring', default: 'MANUAL' },
      { key: 'maxScore', label: 'الدرجة القصوى', type: 'number', min: 1, default: 100 },
      { key: 'prizes', label: 'الجوائز', type: 'textarea' },
      { key: 'fileIds', label: 'ملفات مرفقة', type: 'files', visibility: 'protected', join: { table: 'contestFiles', self: 'contestId', other: 'fileId' } },
      { key: 'packageIds', label: 'مؤهلون: باقة أو أكثر', type: 'multirel', rel: 'packages', join: { table: 'packageContestAccess', self: 'contestId', other: 'packageId' } },
      { key: 'studentIds', label: 'مؤهلون: طلاب محددون يدويًا', type: 'multirel', rel: 'students', join: { table: 'contestStudentAccess', self: 'contestId', other: 'userId' } },
      { key: 'requireActive', label: 'مؤهلون: أصحاب اشتراك نشط فقط', type: 'bool', default: true },
      { key: 'eligibleCourseId', label: 'مؤهلون: طلاب كورس محدد', type: 'rel', rel: 'courses' },
      { key: 'status', label: 'الحالة', type: 'select', options: 'contestStatus', default: 'DRAFT', list: true, filter: true },
      { key: '_subs', label: 'المشاركات', type: 'computed', list: true },
    ],
  },
  albums: {
    label: 'معرض الصور', single: 'مجموعة صور', icon: '🖼️', table: 'albums', search: ['title', 'description'], orderBy: 'order',
    fields: [
      { key: 'coverFileId', label: 'الغلاف', type: 'image', list: true, visibility: 'public' },
      { key: 'title', label: 'اسم المجموعة', type: 'text', required: true, max: 80, list: true },
      { key: 'description', label: 'الوصف', type: 'textarea', max: 500 },
      { key: 'visible', label: 'ظاهرة في الموقع', type: 'bool', default: true, list: true },
      { key: 'order', label: 'الترتيب', type: 'number', default: 0 },
      { key: '_count', label: 'عدد الصور', type: 'computed', list: true },
    ],
  },
  reviews: {
    label: 'آراء الطلاب', single: 'رأي', icon: '⭐', table: 'reviews', search: ['comment', 'displayName'], orderBy: 'order', noCreate: true,
    fields: [
      { key: '_student', label: 'الطالب', type: 'computed', list: true },
      { key: 'displayName', label: 'الاسم المعروض', type: 'text', max: 60 },
      { key: 'rating', label: 'التقييم', type: 'rating', required: true, min: 1, max: 5, list: true },
      { key: 'comment', label: 'التعليق', type: 'textarea', required: true, min: 5, max: 1000, list: true },
      { key: 'photoFileId', label: 'صورة الطالب', type: 'image', visibility: 'public' },
      { key: 'status', label: 'الحالة', type: 'select', options: 'reviewStatus', default: 'PENDING', list: true, filter: true },
      { key: 'featured', label: 'مميز في الصفحة الرئيسية', type: 'bool', default: false, list: true },
      { key: 'order', label: 'الترتيب', type: 'number', default: 0 },
    ],
  },
  payments: {
    label: 'المدفوعات', single: 'معاملة', icon: '💳', table: 'payments', search: ['txnNo', 'reference', '_studentName'], orderBy: '-createdAt', noCreate: true, noEdit: true,
    fields: [
      { key: 'txnNo', label: 'رقم المعاملة', type: 'text', list: true },
      { key: 'createdAt', label: 'التاريخ', type: 'datetime', list: true },
      { key: '_student', label: 'الطالب', type: 'computed', list: true },
      { key: 'packageId', label: 'الباقة', type: 'rel', rel: 'packages', list: true, filter: true },
      { key: 'methodType', label: 'الوسيلة', type: 'select', options: 'methodType', list: true, filter: true },
      { key: 'amount', label: 'المبلغ', type: 'number', list: true },
      { key: 'status', label: 'الحالة', type: 'select', options: 'payStatus', list: true, filter: true },
    ],
  },
  paymentMethods: {
    label: 'إعدادات الدفع', single: 'وسيلة دفع', icon: '⚙️', table: 'paymentMethods', search: ['name'], orderBy: 'order',
    fields: [
      { key: 'type', label: 'نوع الوسيلة', type: 'select', options: 'methodType', required: true, default: 'INSTAPAY', list: true, filter: true },
      { key: 'name', label: 'الاسم المعروض', type: 'text', required: true, max: 60, list: true },
      { key: 'enabled', label: 'مفعّلة', type: 'bool', default: true, list: true },
      { key: 'accountNumber', label: 'رقم/عنوان الدفع أو رقم المحفظة', type: 'text', max: 80, showIf: { type: ['INSTAPAY', 'VODAFONE_CASH'] }, list: true },
      { key: 'accountName', label: 'اسم صاحب الحساب/المحفظة', type: 'text', max: 80, showIf: { type: ['INSTAPAY', 'VODAFONE_CASH'] } },
      { key: 'instructions', label: 'تعليمات الدفع للطالب', type: 'textarea', max: 1500 },
      { key: 'merchantCode', label: 'كود التاجر / بيانات الخدمة', type: 'text', showIf: { type: ['FAWRY'] } },
      { key: 'fawrySecurityKey', label: 'Fawry Security Key', type: 'secret', showIf: { type: ['FAWRY'] } },
      { key: 'paymobApiKey', label: 'Paymob API Key', type: 'secret', showIf: { type: ['PAYMOB'] } },
      { key: 'paymobIntegrationId', label: 'Integration ID', type: 'text', showIf: { type: ['PAYMOB'] } },
      { key: 'paymobIframeId', label: 'iFrame ID', type: 'text', showIf: { type: ['PAYMOB'] } },
      { key: 'paymobHmac', label: 'HMAC Secret (للتحقق من Webhook)', type: 'secret', showIf: { type: ['PAYMOB'] } },
      { key: 'supported', label: 'الوسائل المتاحة (سطر لكل وسيلة)', type: 'lines', showIf: { type: ['PAYMOB'] } },
      { key: 'order', label: 'الترتيب', type: 'number', default: 0 },
    ],
  },
  guideQuestions: {
    label: 'أسئلة لجدو', single: 'سؤال', icon: '💬', table: 'guideQuestions', search: ['text', 'name'], orderBy: '-createdAt', noCreate: true,
    fields: [
      { key: 'text', label: 'السؤال', type: 'textarea', readonly: true, list: true },
      { key: 'name', label: 'من', type: 'text', readonly: true, list: true },
      { key: 'contact', label: 'رقم للتواصل', type: 'text', readonly: true },
      { key: 'status', label: 'الحالة', type: 'select', options: 'gqStatus', default: 'NEW', list: true, filter: true },
      { key: 'reply', label: 'ردك', type: 'textarea', max: 1500, hint: 'لو السائل طالب مسجّل، الرد بيوصله إشعار. ولو السؤال بيتكرر، ضيفه للأسئلة الشائعة في إعدادات الموقع.' },
      { key: 'createdAt', label: 'وقت السؤال', type: 'datetime', list: true, readonly: true },
    ],
  },
  broadcasts: {
    label: 'الإشعارات', single: 'إشعار', icon: '🔔', table: 'broadcasts', search: ['title', 'body'], orderBy: '-createdAt',
    fields: [
      { key: 'title', label: 'العنوان', type: 'text', required: true, max: 120, list: true },
      { key: 'body', label: 'نص الإشعار', type: 'textarea', required: true, max: 1000 },
      { key: 'audience', label: 'الجمهور', type: 'select', options: 'audience', default: 'ALL', required: true, list: true, filter: true, createOnly: true },
      { key: 'packageId', label: 'الباقة', type: 'rel', rel: 'packages', showIf: { audience: ['PACKAGE'] }, createOnly: true },
      { key: 'userIds', label: 'الطلاب', type: 'multirel', rel: 'students', showIf: { audience: ['USERS'] }, createOnly: true, stored: true },
      { key: 'link', label: 'رابط داخلي (اختياري)', type: 'text', hint: 'مثال: #/me/lectures' },
      { key: 'recipients', label: 'عدد المستلمين', type: 'number', list: true, readonly: true },
      { key: 'createdAt', label: 'أُرسل في', type: 'datetime', list: true, readonly: true },
    ],
  },
};
const SETTINGS_FIELDS = [
    { key: 'siteName', label: 'اسم الموقع', type: 'text', required: true, max: 60 }, { key: 'tagline', label: 'الشعار النصي', type: 'text', max: 160 },
    { key: 'coachName', label: 'اسم المدرب', type: 'text', required: true, max: 80 }, { key: 'coachTitle', label: 'المسمى', type: 'text', max: 120 }, { key: 'coachBio', label: 'نبذة', type: 'textarea', max: 3000 },
    { key: 'coachImageFileId', label: 'صورة المدرب', type: 'image', visibility: 'public' }, { key: 'heroImageFileId', label: 'صورة الواجهة', type: 'image', visibility: 'public' },
    { key: 'email', label: 'البريد', type: 'email' }, { key: 'whatsapp', label: 'واتساب', type: 'tel', pattern: '^\\+?[0-9]{8,15}$' },
    { key: 'facebook', label: 'فيسبوك', type: 'url' }, { key: 'youtube', label: 'يوتيوب', type: 'url' }, { key: 'instagram', label: 'إنستجرام', type: 'url' },
    { key: 'footerText', label: 'نص التذييل', type: 'text', max: 200 }, { key: 'animations', label: 'تفعيل الحركات والأنيميشن في الموقع', type: 'bool', hint: 'تتوقف تلقائيًا لمن فعّل «تقليل الحركة» في جهازه' }, { key: 'reviewsAllowEdit', label: 'السماح للطالب بتعديل رأيه', type: 'bool' }, { key: 'reviewsMaxPerStudent', label: 'أقصى عدد آراء لكل طالب', type: 'number', min: 1, max: 10 },
    { key: 'pointsVideo', label: 'نقاط مشاهدة فيديو', type: 'number', min: 0, max: 100 }, { key: 'pointsCourse', label: 'نقاط إكمال كورس', type: 'number', min: 0, max: 1000 },
    { key: 'pointsContest', label: 'نقاط المشاركة في مسابقة', type: 'number', min: 0, max: 1000 }, { key: 'pointsWinner', label: 'نقاط الفوز في مسابقة', type: 'number', min: 0, max: 5000 },
    { key: 'pointsReview', label: 'نقاط كتابة رأي', type: 'number', min: 0, max: 500 }, { key: 'pointsDaily', label: 'نقاط الدخول اليومي', type: 'number', min: 0, max: 100 },
    { key: 'pointsDailyVideoCap', label: 'أقصى نقاط فيديو في اليوم', type: 'number', min: 0, max: 1000, hint: 'يمنع جمع النقاط بفتح فيديوهات كثيرة بسرعة. 0 = بدون حد' },
    { key: 'season', label: 'زينة المناسبات', type: 'select', options: 'season' },
  ];
// قائمة الموارد المسموح بالـ rel إليها (للخيارات في الواجهة)
const REL_LABEL = { courses: 'title', lectures: 'title', videos: 'title', contests: 'title', packages: 'name', students: 'name', videoGroups: 'title', albums: 'title' };

/* مدقق المخطط (يُستخدم في الخادم والواجهة) */
function validate(fields, input, { partial = false, isCreate = false } = {}) {
  const errors = {}; const out = {};
  const visible = (f) => {
    const val = (k) => input[k] !== undefined ? input[k] : undefined;
    if (f.showIf) return Object.entries(f.showIf).every(([k, vs]) => val(k) === undefined ? true : vs.includes(val(k)));
    if (f.showIfAny) return f.showIfAny.some(c => Object.entries(c).every(([k, vs]) => vs.includes(val(k))));
    return true;
  };
  for (const f of fields) {
    if (f.type === 'computed' || f.readonly) continue;
    if (f.createOnly && !isCreate) continue;
    let v = input[f.key];
    const present = v !== undefined;
    if (partial && !present) continue;
    if (!visible(f)) { continue; }
    const empty = v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0);
    if ((f.required || (f.requiredOnCreate && isCreate)) && empty) { errors[f.key] = `${f.label} مطلوب`; continue; }
    if (empty) { if (present) out[f.key] = (['multirel', 'files', 'images', 'lines'].includes(f.type)) ? [] : (f.type === 'bool' ? false : null); continue; }
    switch (f.type) {
      case 'number': case 'rating': {
        const n = Number(v); if (!Number.isFinite(n)) { errors[f.key] = 'قيمة رقمية غير صالحة'; break; }
        if (f.min != null && n < f.min) errors[f.key] = `الحد الأدنى ${f.min}`;
        if (f.max != null && n > f.max) errors[f.key] = `الحد الأقصى ${f.max}`;
        out[f.key] = n; break;
      }
      case 'bool': out[f.key] = v === true || v === 'true' || v === 'on' || v === 1; break;
      case 'select': {
        const opts = ENUMS[f.options] || {}; if (!(v in opts)) errors[f.key] = 'اختيار غير صالح'; else out[f.key] = v; break;
      }
      case 'multirel': case 'files': case 'images': case 'lines': {
        if (!Array.isArray(v)) v = String(v).split('\n');
        out[f.key] = v.map(x => String(x).trim()).filter(Boolean).slice(0, 500); break;
      }
      case 'email': {
        const s = String(v).trim().toLowerCase(); if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s)) errors[f.key] = 'بريد إلكتروني غير صالح'; else out[f.key] = s; break;
      }
      case 'url': {
        const s = String(v).trim(); try { const u = new URL(s); if (!['http:', 'https:'].includes(u.protocol)) throw 0; out[f.key] = s; } catch { errors[f.key] = 'رابط غير صالح (http/https)'; } break;
      }
      case 'date': if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) errors[f.key] = 'تاريخ غير صالح'; else out[f.key] = v; break;
      case 'time': if (!/^\d{2}:\d{2}$/.test(v)) errors[f.key] = 'وقت غير صالح'; else out[f.key] = v; break;
      case 'datetime': { const d = new Date(v); if (isNaN(d)) errors[f.key] = 'تاريخ/وقت غير صالح'; else out[f.key] = d.toISOString(); break; }
      default: {
        const s = String(v).trim();
        if (f.min != null && s.length < f.min) errors[f.key] = `${f.min} أحرف على الأقل`;
        else if (f.max != null && s.length > f.max) errors[f.key] = `${f.max} حرفًا كحد أقصى`;
        else if (f.pattern && !new RegExp(f.pattern).test(s)) errors[f.key] = 'صيغة غير صالحة';
        out[f.key] = s;
      }
    }
  }
  return { ok: Object.keys(errors).length === 0, errors, data: out };
}


/* =====================================================================
   SERVER — يحاكي Backend حقيقي. لا تستدعي الواجهة أي دالة هنا إلا عبر api().
   ===================================================================== */
class HttpError extends Error { constructor(status, code, message, details) { super(message); this.status = status; this.code = code; this.details = details; } }

const Server = (() => {
  // في الإنتاج: process.env.SERVER_SECRET (لا يُخزّن في الواجهة أبدًا)
  const SERVER_SECRET = globalThis.QAFZA_SECRET || 'qafza::server-secret::rotate-me';
  const EDGE = globalThis.QAFZA_EDGE || null;
  const TABLES = ['users', 'sessions', 'packages', 'courses', 'lectures', 'videoGroups', 'videos', 'contests', 'submissions', 'albums', 'photos',
    'reviews', 'paymentMethods', 'payments', 'subscriptions', 'notifications', 'broadcasts', 'files', 'auditLogs',
    'packageCourseAccess', 'packageLectureAccess', 'packageVideoAccess', 'packageContestAccess', 'packageFiles',
    'lectureStudentAccess', 'lectureFiles', 'videoAttachments', 'contestFiles', 'contestStudentAccess', 'courseCompletions', 'videoViews', 'points', 'guideQuestions'];
  let db = null;
  const rate = new Map();

  const emptyDB = () => { const d = { _meta: { version: 5, createdAt: nowISO() }, settings: defaultSettings(), layout: null }; TABLES.forEach(t => d[t] = []); d.layout = { draft: defaultLayout(), published: defaultLayout(), updatedAt: nowISO(), publishedAt: nowISO() }; return d; };
  let dirty = false;
  const persist = () => { dirty = true; if (!EDGE && !ls.set(CONFIG.DB_KEY, db)) console.error('Persist failed: storage quota?'); };
  async function tx(fn) { const snap = clone(db); try { const r = await fn(); persist(); return r; } catch (e) { db = snap; throw e; } }
  const T = (name) => db[name];
  const find = (t, id) => db[t].find(x => x.id === id);
  const must = (t, id, label = 'العنصر') => { const r = find(t, id); if (!r) throw new HttpError(404, 'NOT_FOUND', `${label} غير موجود`); return r; };

  function defaultSettings() {
    return {
      siteName: 'QAFZA | قفزة', tagline: 'قفزة حقيقية في مهاراتك — من الأساسيات إلى الاحتراف',
      coachName: 'م. أحمد سامي', coachTitle: 'مدرب تحليل بيانات وذكاء أعمال', coachBio: 'أكثر من 10 سنوات خبرة في تحليل البيانات وبناء لوحات المعلومات للشركات، درّب أكثر من 5,000 متدرب في مصر والوطن العربي.',
      coachImageFileId: null, heroImageFileId: null, email: 'hello@qafza.local', whatsapp: '+201000000000', facebook: '', youtube: '', instagram: '',
      footerText: 'جميع الحقوق محفوظة', animations: true, reviewsAllowEdit: true, reviewsMaxPerStudent: 1, pointsVideo: 1, pointsCourse: 50, pointsContest: 20, pointsWinner: 100, pointsReview: 10, pointsDaily: 2, pointsDailyVideoCap: 30, season: 'none', currency: 'ج.م', timezone: 'Africa/Cairo',
      faq: [{ q: "إزاي أشترك في باقة؟", a: "ادخل صفحة «الباقات» واختار الباقة اللي تناسبك، واضغط «اشترك». لو معندكش حساب هيطلب منك تعمله الأول في دقيقة، وبعدها تكمّل الدفع.", k: "اشترك اشتراك باقة ادفع أسجل", h: true }, { q: "الاشتراك بيتفعّل إمتى بعد الدفع؟", a: "لو دفعت إلكترونيًا بيتفعّل على طول. ولو حوّلت يدويًا ورفعت صورة الإيصال، المدرب بيراجعه وبيتفعّل في خلال 24 ساعة بحد أقصى، وبيوصلك إشعار.", k: "تفعيل اتفعل امتى دفعت حولت إيصال", h: true }, { q: "إيه طرق الدفع المتاحة؟", a: "طرق الدفع المفعّلة بتظهر لك في صفحة الدفع وإنت بتشترك، زي إنستاباي وفودافون كاش أو الكارت.", k: "دفع فودافون كاش انستاباي فيزا كارت فوري محفظة", h: true }, { q: "نسيت كلمة السر، أعمل إيه؟", a: "ولا يهمك يا بني. ابعت للمدرب على الواتساب باسم المستخدم بتاعك، وهو يعمل لك كلمة سر جديدة من لوحة الإدارة، وبعدها غيّرها من ملفك الشخصي.", k: "نسيت كلمة السر الباسورد باسورد مش عارف ادخل", h: true }, { q: "أغيّر بياناتي أو صورتي منين؟", a: "من «لوحتي» ادخل «الملف الشخصي»، وهناك تغيّر اسمك وصورتك ورقمك.", k: "تغيير بيانات ملف شخصي صورة اسم رقم", h: false }, { q: "أقدر أرقّي باقتي؟", a: "أيوه، لو الباقة قابلة للترقية هتلاقي زر «ترقية / تجديد» في لوحتك، أو ادخل صفحة الباقات واختار الأعلى.", k: "ترقية ارقي اغير الباقة أعلى", h: true }, { q: "الفيديوهات مش ظاهرة أو مقفولة؟", a: "الفيديوهات بتتفتح على حسب باقتك. اتأكد إن اشتراكك نشط من «لوحتي». ولو نشط والفيديو مش شغال، حدّث الصفحة أو جرّب متصفح تاني، ولو المشكلة فضلت ابعتلي السؤال وأنا أوصّله للمدرب.", k: "فيديو فيديوهات مش شغال مش ظاهر مقفول مش بيفتح", h: false }, { q: "المحاضرات المباشرة بتتعمل إزاي؟", a: "مواعيد المحاضرات بتظهر في «لوحتي ← المحاضرات» ومعاها عداد تنازلي، ولينك الدخول بيتفتح قبل الميعاد بشوية.", k: "محاضرة محاضرات مباشرة لايف زوم ميعاد مواعيد", h: false }, { q: "إزاي أجمع نقط في السباق؟", a: "كل فيديو جديد تتفرج عليه بنقطة، وكل كورس تخلّصه بنقط أكتر، والمشاركة والفوز في المسابقات والدخول كل يوم كمان. التفاصيل كلها في صفحة «السباق».", k: "نقط نقاط سباق ترتيب مركز أجمع", h: false }, { q: "قفّوز بيكبر إزاي؟", a: "مع كل كورس تخلّصه قفّوز بيطلع مرحلة: شنطة، ثم نظارة، ثم قبعة تخرج، ولما تخلّص الباقة كلها يلبس التاج وتتعمل لك حفلة تكريم.", k: "قفوز يكبر مرحلة ترقية تاج", h: false }, { q: "الشهادة بتطلع إزاي؟", a: "لما تخلّص كل كورسات الباقة بتتفتح حفلة التكريم، ومنها تنزّل شهادتك صورة أو تشاركها. وتقدر ترجع لها أي وقت من سلم التقدم في «لوحتي».", k: "شهادة الشهادة تكريم حفلة", h: false }, { q: "إزاي أشارك في مسابقة؟", a: "المسابقات المتاحة لباقتك بتظهر في «لوحتي ← المسابقات». افتح المسابقة وسلّم إجابتك أو ملفك قبل ميعاد النهاية.", k: "مسابقة مسابقات أشارك تسليم", h: false }, { q: "اشتراكي خلص، أجدّده إزاي؟", a: "من «لوحتي» اضغط «ترقية / تجديد»، أو ادخل صفحة الباقات واشترك تاني. تقدمك ونقاطك محفوظين.", k: "انتهى خلص انتهاء تجديد أجدد", h: false }, { q: "أتواصل مع المدرب إزاي؟", a: "تقدر تكلم المدرب على الواتساب من الزر اللي تحت، أو تكتب لي سؤالك وأنا أوصّله له.", k: "تواصل المدرب واتساب رقم أكلم", h: false }, { q: "أقدر أذاكر من الموبايل؟", a: "أكيد! الموقع شغال على الموبايل والتابلت، افتحه من المتصفح وسجّل دخول عادي.", k: "موبايل تليفون تطبيق ابلكيشن تابلت", h: false }],
    };
  }
  function defaultLayout() {
    const s = (type, title, subtitle = '', limit = 6) => ({ id: uid('sec_'), type, visible: true, title, subtitle, limit, bgFileId: null, body: '' });
    return {
      sections: [s('hero', 'قفزة حقيقية في مهاراتك', 'تعلّم بخطة واضحة، محاضرات مباشرة، وفيديوهات مسجلة تحت إشراف مدربك.'), s('about', 'نبذة عن المدرب'), s('programs', 'البرامج التعليمية', 'كورسات مصممة لتنقلك خطوة بخطوة'),
      s('packages', 'الباقات', 'اختر ما يناسب هدفك'), s('lectures', 'المحاضرات القادمة', 'مواعيد البث المباشر', 4), s('videos', 'الفيديوهات المسجلة', 'شاهد في أي وقت', 6),
      s('reviews', 'آراء الطلاب', 'تجارب حقيقية', 6), s('gallery', 'معرض الصور', '', 6), s('contests', 'المسابقات', 'نافس واربح', 3), s('achievements', 'إنجازات الطلاب', '', 8),
      s('faq', 'الأسئلة الشائعة'), s('cta', 'ابدأ قفزتك الآن'), s('footer', 'تواصل معنا')],
      nav: [{ key: 'home', label: 'الرئيسية', href: '#/', visible: true }, { key: 'programs', label: 'البرامج', href: '#/s/programs', visible: true },
      { key: 'packages', label: 'الباقات', href: '#/packages', visible: true }, { key: 'lectures', label: 'المحاضرات', href: '#/s/lectures', visible: true },
      { key: 'gallery', label: 'المعرض', href: '#/gallery', visible: true }, { key: 'reviews', label: 'الآراء', href: '#/reviews', visible: true },
      { key: 'contests', label: 'المسابقات', href: '#/s/contests', visible: true }, { key: 'race', label: 'السباق', href: '#/race', visible: true }, { key: 'tour', label: 'جولة مع جدو', href: '#/tour', visible: true }, { key: 'faq', label: 'الأسئلة', href: '#/s/faq', visible: false }],
    };
  }

  /* ----------------------------- Helpers ----------------------------- */
  const publicUser = (u) => u && ({ id: u.id, name: u.name, username: u.username, email: u.email, phone: u.phone, role: u.role, status: u.status, avatarFileId: u.avatarFileId, showPhoto: !!u.showPhoto, createdAt: u.createdAt, devProfile: IS_DEV ? u.devProfile : undefined });
  function audit(ctx, action, entity, entityId, before = null, after = null) {
    const strip = (o) => { if (!o) return o; const c = { ...o }; delete c.passwordHash; delete c.salt; delete c.secrets; return c; };
    db.auditLogs.unshift({ id: uid('al_'), actorId: ctx?.user?.id || null, actorName: ctx?.user?.name || ctx?.actor || 'SYSTEM', action, entity, entityId, before: strip(before), after: strip(after), at: nowISO() });
    if (db.auditLogs.length > 3000) db.auditLogs.length = 3000;
  }
  function notify(userIds, { title, body, link = '', type = 'INFO', broadcastId = null }) {
    const ids = [...new Set(userIds)].filter(Boolean);
    ids.forEach(userId => db.notifications.unshift({ id: uid('nt_'), userId, title, body, link, type, broadcastId, read: false, createdAt: nowISO() }));
    return ids.length;
  }
  const adminIds = () => db.users.filter(u => u.role === 'ADMIN').map(u => u.id);
  const joinIds = (table, selfKey, selfVal, otherKey, extra) => db[table].filter(x => x[selfKey] === selfVal && (!extra || Object.entries(extra).every(([k, v]) => x[k] === v))).map(x => x[otherKey]);
  function syncJoin(j, selfId, ids) {
    db[j.table] = db[j.table].filter(x => !(x[j.self] === selfId && (!j.extra || Object.entries(j.extra).every(([k, v]) => x[k] === v))));
    [...new Set(ids)].forEach(o => db[j.table].push({ [j.self]: selfId, [j.other]: o, ...(j.extra || {}) })); // Unique(self, other[, kind])
  }
  const endOfDay = (dateStr) => new Date(zonedToUtcISO(dateStr, '23:59', CONFIG.DEFAULT_TZ));

  /* -------------------------- Access Control -------------------------- */
  const Access = {
    isAdmin: (u) => u?.role === 'ADMIN',
    activeSubs(uid) { const n = Date.now(); return db.subscriptions.filter(s => s.userId === uid && s.status === 'ACTIVE' && new Date(s.startAt).getTime() <= n && new Date(s.endAt).getTime() > n); },
    pkgIds(u) { return u ? new Set(this.activeSubs(u.id).map(s => s.packageId)) : new Set(); },
    course(u, courseId) { if (!u) return false; if (this.isAdmin(u)) return true; const p = this.pkgIds(u); return db.packageCourseAccess.some(a => a.courseId === courseId && p.has(a.packageId)); },
    lecture(u, l) {
      if (!u) return false; if (this.isAdmin(u)) return true;
      if (db.lectureStudentAccess.some(a => a.lectureId === l.id && a.userId === u.id)) return true;
      const p = this.pkgIds(u); return db.packageLectureAccess.some(a => a.lectureId === l.id && p.has(a.packageId));
    },
    video(u, v) { if (!u) return false; if (this.isAdmin(u)) return true; const p = this.pkgIds(u); return db.packageVideoAccess.some(a => a.videoId === v.id && p.has(a.packageId)); },
    contest(u, c) {
      if (!u) return false; if (this.isAdmin(u)) return true;
      if (db.contestStudentAccess.some(a => a.contestId === c.id && a.userId === u.id)) return true;
      const p = this.pkgIds(u); const rules = [];
      const pk = joinIds('packageContestAccess', 'contestId', c.id, 'packageId');
      if (pk.length) rules.push(pk.some(id => p.has(id)));
      if (c.requireActive) rules.push(p.size > 0);
      if (c.eligibleCourseId) rules.push(this.course(u, c.eligibleCourseId));
      return rules.length > 0 && rules.every(Boolean);
    },
    file(u, f) {
      if (f.visibility === 'public') return true;
      if (!u) return false; if (this.isAdmin(u)) return true; if (f.uploadedBy === u.id) return true;
      switch (f.ownerType) {
        case 'videos': { const v = find('videos', f.ownerId); return !!v && v.status === 'PUBLISHED' && this.video(u, v); }
        case 'lectures': { const l = find('lectures', f.ownerId); return !!l && this.lecture(u, l); }
        case 'contests': { const c = find('contests', f.ownerId); return !!c && this.contest(u, c); }
        case 'packages': return this.pkgIds(u).has(f.ownerId);
        case 'payments': { const p = find('payments', f.ownerId); return !!p && p.userId === u.id; }
        case 'submissions': { const s = find('submissions', f.ownerId); return !!s && s.userId === u.id; }
        default: return false;
      }
    },
  };
  function lectureState(l, now = Date.now()) {
    if (l.status === 'CANCELLED') return 'CANCELLED';
    const s = new Date(l.startAt).getTime(), e = new Date(l.endAt).getTime();
    if (now >= s && now < e) return 'LIVE';
    if (now >= e) return 'ENDED';
    return l.status === 'POSTPONED' ? 'POSTPONED' : 'UPCOMING';
  }
  function affectedStudentsOfLecture(l) {
    const manual = joinIds('lectureStudentAccess', 'lectureId', l.id, 'userId');
    const pk = new Set(joinIds('packageLectureAccess', 'lectureId', l.id, 'packageId'));
    const subs = db.subscriptions.filter(s => s.status === 'ACTIVE' && pk.has(s.packageId) && new Date(s.endAt) > new Date()).map(s => s.userId);
    return [...new Set([...manual, ...subs])];
  }

  /* --------------------------- Subscriptions --------------------------- */
  function housekeeping() {
    const n = Date.now(); let changed = false;
    db.subscriptions.forEach(s => {
      if (s.status === 'ACTIVE' && new Date(s.endAt).getTime() <= n) {
        s.status = 'EXPIRED'; changed = true;
        const pkg = find('packages', s.packageId);
        notify([s.userId], { title: 'انتهى اشتراكك', body: `انتهت صلاحية اشتراكك في ${pkg?.name || 'الباقة'}. جدّد الآن لاستعادة الوصول.`, link: '#/me', type: 'WARNING' });
      }
    });
    for (const [k, v] of db.sessions.entries()) if (new Date(v.expiresAt).getTime() < n) { db.sessions.splice(k, 1); changed = true; break; }
    if (changed) persist();
  }
  function computePeriod(pkg, base = new Date()) {
    let start, end;
    if (pkg.activation === 'FIXED_DATE') { start = new Date(zonedToUtcISO(pkg.startDate, '00:00')); end = endOfDay(pkg.endDate); }
    else {
      start = new Date(base);
      if (pkg.activation === 'START_DATE' && pkg.startDate) { const sd = new Date(zonedToUtcISO(pkg.startDate, '00:00')); if (sd > start) start = sd; }
      end = pkg.durationType === 'CUSTOM' ? endOfDay(pkg.endDate) : addDuration(start, pkg.durationType, pkg.durationValue || 1);
    }
    return { start, end };
  }
  function grantSubscription(ctx, userId, pkg, { paymentId = null, source = 'PAYMENT' } = {}) {
    const now = new Date();
    const active = Access.activeSubs(userId);
    const same = active.find(s => s.packageId === pkg.id);
    if (same && !pkg.renewable) throw new HttpError(409, 'NOT_RENEWABLE', 'هذه الباقة غير قابلة للتجديد ولديك اشتراك نشط بها');
    if (same && pkg.activation !== 'FIXED_DATE') {
      const before = { ...same };
      const { end } = computePeriod(pkg, new Date(same.endAt));
      same.endAt = end.toISOString(); same.renewedAt = nowISO(); same.lastPaymentId = paymentId;
      audit(ctx, 'SUBSCRIPTION_EXTEND', 'subscriptions', same.id, before, same);
      return same;
    }
    const { start, end } = computePeriod(pkg, now);
    if (end <= now) throw new HttpError(409, 'PACKAGE_PERIOD_ENDED', 'انتهت فترة هذه الباقة ولا يمكن التفعيل');
    // الترقية: إنهاء الباقات الأقل سعرًا القابلة للترقية
    active.filter(s => s.packageId !== pkg.id).forEach(s => {
      const old = find('packages', s.packageId);
      if (old && old.upgradable && Number(old.price) < Number(pkg.price)) { const b = { ...s }; s.status = 'UPGRADED'; s.endedAt = nowISO(); audit(ctx, 'SUBSCRIPTION_UPGRADED', 'subscriptions', s.id, b, s); }
    });
    const sub = { id: uid('sb_'), userId, packageId: pkg.id, startAt: start.toISOString(), endAt: end.toISOString(), status: 'ACTIVE', paymentId, source, createdAt: nowISO() };
    db.subscriptions.push(sub);
    audit(ctx, 'SUBSCRIPTION_CREATE', 'subscriptions', sub.id, null, sub);
    return sub;
  }
  function approvePayment(ctx, p, actorLabel) {
    if (p.status === 'APPROVED') return p; // Idempotent
    if (!['PENDING', 'FAILED'].includes(p.status)) throw new HttpError(409, 'INVALID_STATE', 'لا يمكن قبول معاملة بحالتها الحالية');
    const pkg = find('packages', p.packageId); if (!pkg) throw new HttpError(409, 'PACKAGE_MISSING', 'الباقة المرتبطة لم تعد موجودة');
    const before = { ...p };
    p.status = 'APPROVED'; p.reviewedAt = nowISO(); p.reviewedBy = actorLabel;
    const sub = grantSubscription(ctx, p.userId, pkg, { paymentId: p.id });
    p.subscriptionId = sub.id;
    notify([p.userId], { title: 'تم تفعيل اشتراكك 🎉', body: `تم قبول الدفع للمعاملة ${p.txnNo} وتفعيل باقة ${pkg.name} حتى ${fmtDate(sub.endAt)}.`, link: '#/me', type: 'SUCCESS' });
    audit(ctx, 'PAYMENT_APPROVE', 'payments', p.id, before, p);
    return p;
  }
  const txnNo = () => { const d = new Date(); return `NQ-${String(d.getFullYear()).slice(2)}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`; };

  /* ----------------------------- Storage ----------------------------- */
  const SNIFF = [
    { mime: 'image/png', test: b => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4E && b[3] === 0x47 },
    { mime: 'image/jpeg', test: b => b[0] === 0xFF && b[1] === 0xD8 && b[2] === 0xFF },
    { mime: 'image/gif', test: b => b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 },
    { mime: 'image/webp', test: b => b[0] === 0x52 && b[1] === 0x49 && b[8] === 0x57 && b[9] === 0x45 },
    { mime: 'application/pdf', test: b => b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46 },
    { mime: 'video/mp4', test: b => b[4] === 0x66 && b[5] === 0x74 && b[6] === 0x79 && b[7] === 0x70 },
    { mime: 'video/webm', test: b => b[0] === 0x1A && b[1] === 0x45 && b[2] === 0xDF && b[3] === 0xA3 },
    { mime: 'application/zip', test: b => b[0] === 0x50 && b[1] === 0x4B },
  ];
  const ZIP_BASED = ['application/zip', 'application/x-zip-compressed', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/vnd.openxmlformats-officedocument.presentationml.presentation', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'];
  const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/svg+xml': 'svg', 'video/mp4': 'mp4', 'video/webm': 'webm', 'application/pdf': 'pdf', 'application/zip': 'zip', 'application/x-zip-compressed': 'zip', 'text/plain': 'txt', 'text/markdown': 'md', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx', 'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'pptx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx' };
  const PURPOSES = { ADMIN: ['IMAGE', 'VIDEO', 'DOC'], STUDENT: ['PAYMENT_PROOF', 'SUBMISSION', 'AVATAR', 'REVIEW_PHOTO'] };
  const PURPOSE_KIND = { IMAGE: 'image', VIDEO: 'video', DOC: 'doc', PAYMENT_PROOF: 'doc', SUBMISSION: 'doc', AVATAR: 'image', REVIEW_PHOTO: 'image' };
  async function storeFile(ctx, file, purpose) {
    if (!(file instanceof Blob)) throw new HttpError(400, 'NO_FILE', 'لم يتم إرفاق ملف');
    const allowedP = PURPOSES[ctx.user.role] || [];
    if (!allowedP.includes(purpose)) throw new HttpError(403, 'PURPOSE_FORBIDDEN', 'غير مسموح برفع هذا النوع من الملفات');
    const kind = PURPOSE_KIND[purpose]; const rule = CONFIG.UPLOAD[kind];
    const mime = (file.type || '').toLowerCase();
    if (!rule.types.includes(mime)) throw new HttpError(400, 'BAD_MIME', `نوع الملف غير مسموح (${mime || 'غير معروف'})`, { allowed: rule.types });
    if (file.size > rule.max) throw new HttpError(400, 'TOO_LARGE', `حجم الملف يتجاوز الحد الأقصى ${fmtBytes(rule.max)}`);
    if (file.size === 0) throw new HttpError(400, 'EMPTY', 'الملف فارغ');
    const buf = new Uint8Array(await file.slice(0, 16).arrayBuffer());
    const sniffed = SNIFF.find(s => s.test(buf))?.mime;
    const expect = ZIP_BASED.includes(mime) ? 'application/zip' : mime;
    if (SNIFF.some(s => s.mime === expect) && sniffed !== expect) throw new HttpError(400, 'MIME_MISMATCH', 'محتوى الملف لا يطابق نوعه المُعلن');
    const checksum = await Crypto.sha256(await file.arrayBuffer());
    const d = new Date();
    const key = `${purpose.toLowerCase()}/${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${uid()}.${EXT[mime] || 'bin'}`;
    await BlobStore.put(key, file);
    const visibility = (ctx.user.role === 'ADMIN' && purpose === 'IMAGE') || purpose === 'AVATAR' ? 'public' : 'protected';
    const rec = { id: uid('fl_'), key, url: `/storage/${key}`, mimeType: mime, size: file.size, checksum, originalName: String(file.name || 'file').replace(/[^\p{L}\p{N}._ -]/gu, '_').slice(0, 120), purpose, visibility, uploadedBy: ctx.user.id, ownerType: null, ownerId: null, createdAt: nowISO() };
    db.files.push(rec); persist();
    return rec;
  }
  async function signedUrl(f, user) {
    if (f.visibility === 'public') return f.url;
    const exp = Math.floor(Date.now() / 1000) + CONFIG.SIGNED_URL_TTL_S;
    const sig = await Crypto.hmac(SERVER_SECRET, `${f.key}|${exp}|${user?.id || ''}`);
    return `${f.url}?exp=${exp}&uid=${user?.id || ''}&sig=${sig}`;
  }
  function attachFiles(resName, rowId, fieldDef, ids) {
    (Array.isArray(ids) ? ids : [ids]).filter(Boolean).forEach(fid => {
      const f = find('files', fid); if (!f) throw new HttpError(400, 'FILE_NOT_FOUND', `ملف غير موجود (${fieldDef.label})`);
      f.ownerType = resName; f.ownerId = rowId; f.visibility = fieldDef.visibility || 'public';
    });
  }
  async function fileInfo(fid, user) { const f = find('files', fid); if (!f || !Access.file(user, f)) return null; return { id: f.id, name: f.originalName, mimeType: f.mimeType, size: f.size, url: await signedUrl(f, user) }; }

  /* ------------------------------ Router ------------------------------ */
  const routes = [];
  const route = (method, path, ...handlers) => { const keys = []; const re = new RegExp('^' + path.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '$'); routes.push({ method, re, keys, handlers }); };
  const authMw = (ctx) => { if (!ctx.user) throw new HttpError(401, 'UNAUTHENTICATED', 'يجب تسجيل الدخول أولًا'); if (ctx.user.status === 'SUSPENDED') throw new HttpError(403, 'SUSPENDED', 'الحساب موقوف'); };
  const adminMw = (ctx) => { authMw(ctx); if (ctx.user.role !== 'ADMIN') throw new HttpError(403, 'FORBIDDEN', 'ليس لديك صلاحية للوصول إلى هذا المورد'); };
  const studentMw = (ctx) => { authMw(ctx); if (ctx.user.role !== 'STUDENT') throw new HttpError(403, 'STUDENT_ONLY', 'هذا الإجراء للطلاب فقط'); };
  const devMw = () => { if (!IS_DEV) throw new HttpError(404, 'NOT_FOUND', 'غير موجود'); };
  const rateMw = (bucket, limit, windowMs) => (ctx) => {
    const k = bucket + ':' + (ctx.body?.identifier || ctx.body?.email || ctx.user?.id || '') + '@' + (ctx.ip || 'local'); const n = Date.now();
    const arr = (rate.get(k) || []).filter(t => n - t < windowMs); if (arr.length >= limit) throw new HttpError(429, 'RATE_LIMITED', 'محاولات كثيرة، حاول بعد دقيقة'); arr.push(n); rate.set(k, arr);
  };
  const body = (fields, opts) => (ctx) => { const r = validate(fields, ctx.body || {}, opts); if (!r.ok) throw new HttpError(400, 'VALIDATION', 'تحقق من البيانات المدخلة', r.errors); ctx.data = r.data; };
  const Cookie = EDGE ? EDGE.cookie : { get: () => ls.get(CONFIG.SESSION_KEY), set: (v) => ls.set(CONFIG.SESSION_KEY, v), clear: () => ls.del(CONFIG.SESSION_KEY) }; // في الخادم الحقيقي: توكن الجلسة في هيدر Authorization
  function createSession(user) {
    const token = uid('sess_') + uid();
    db.sessions.push({ id: token, userId: user.id, createdAt: nowISO(), expiresAt: new Date(Date.now() + CONFIG.SESSION_TTL_H * 3600e3).toISOString() });
    Cookie.set(token); persist();
  }

  async function handle(method, url, payload, meta = {}) {
    if (!EDGE) await sleep(CONFIG.LATENCY_MS * (0.6 + Math.random() * 0.8));
    const u = new URL(url, 'http://qafza.local');
    const ctx = { method, path: u.pathname, query: Object.fromEntries(u.searchParams), body: payload, params: {}, user: null, ip: meta.ip || '' };
    try {
      housekeeping();
      const sid = Cookie.get();
      if (sid) { const s = db.sessions.find(x => x.id === sid); if (s && new Date(s.expiresAt) > new Date()) ctx.user = find('users', s.userId) || null; ctx.sid = sid; }
      const r = routes.find(r => r.method === method && r.re.test(ctx.path));
      if (!r) throw new HttpError(404, 'ROUTE_NOT_FOUND', 'المسار غير موجود');
      const m = ctx.path.match(r.re); r.keys.forEach((k, i) => ctx.params[k] = decodeURIComponent(m[i + 1]));
      let result;
      for (const h of r.handlers) { result = await h(ctx); }
      if (result && result.__status) return { status: result.__status, body: { data: result.data } };
      return { status: 200, body: { data: result ?? null } };
    } catch (e) {
      if (e instanceof HttpError) return { status: e.status, body: { error: { code: e.code, message: e.message, details: e.details } } };
      console.error('[server 500]', e);
      return { status: 500, body: { error: { code: 'INTERNAL', message: 'حدث خطأ داخلي في الخادم' } } };
    }
  }
  async function storage(url) {
    const u = new URL(url, 'http://qafza.local');
    const key = decodeURIComponent(u.pathname.replace(/^\/storage\//, ''));
    const f = db.files.find(x => x.key === key); if (!f) throw new HttpError(404, 'NOT_FOUND', 'الملف غير موجود');
    if (f.visibility !== 'public') {
      const exp = +u.searchParams.get('exp'), uidp = u.searchParams.get('uid') || '', sig = u.searchParams.get('sig');
      if (!exp || exp < Date.now() / 1000) throw new HttpError(403, 'URL_EXPIRED', 'انتهت صلاحية الرابط');
      const expect = await Crypto.hmac(SERVER_SECRET, `${f.key}|${exp}|${uidp}`);
      if (!Crypto.safeEqual(expect, sig)) throw new HttpError(403, 'BAD_SIGNATURE', 'توقيع غير صالح');
    }
    const blob = await BlobStore.get(key); if (!blob) throw new HttpError(404, 'BLOB_MISSING', 'محتوى الملف غير متوفر');
    return blob;
  }

  /* ============================ AUTH ROUTES ============================ */
  const REG_FIELDS = [{ key: 'name', label: 'الاسم', type: 'text', required: true, min: 2, max: 80 }, { key: 'username', label: 'اسم المستخدم', type: 'text', required: true, min: 3, max: 24, pattern: '^[A-Za-z0-9_.]{3,24}$' },
  { key: 'email', label: 'البريد', type: 'email' }, { key: 'phone', label: 'الهاتف', type: 'tel', pattern: '^\\+?[0-9]{8,15}$' }, { key: 'password', label: 'كلمة المرور', type: 'password', required: true, min: 8, max: 128 }];
  const normU = (x) => String(x || '').trim().toLowerCase();
  function checkUnique(data, selfId = null) {
    if (db.users.some(x => x.id !== selfId && normU(x.username) === normU(data.username))) throw new HttpError(409, 'USERNAME_TAKEN', 'اسم المستخدم محجوز، اختر اسمًا آخر', { username: 'محجوز' });
    if (data.email && db.users.some(x => x.id !== selfId && x.email === data.email)) throw new HttpError(409, 'EMAIL_TAKEN', 'البريد الإلكتروني مسجل بالفعل', { email: 'مسجل بالفعل' });
  }
  route('POST', '/api/auth/register', rateMw('register', 5, 60e3), body(REG_FIELDS, { isCreate: true }), async (ctx) => {
    checkUnique(ctx.data);
    const { hash, salt } = await Crypto.hashPassword(ctx.data.password);
    const user = await tx(async () => { const u = { id: uid('us_'), name: ctx.data.name, username: normU(ctx.data.username), email: ctx.data.email || '', phone: ctx.data.phone || '', role: 'STUDENT', status: 'ACTIVE', passwordHash: hash, salt, avatarFileId: null, createdAt: nowISO(), updatedAt: nowISO() }; db.users.push(u); audit({ user: u }, 'REGISTER', 'users', u.id); return u; });
    createSession(user); return { __status: 201, data: publicUser(user) };
  });
  route('POST', '/api/auth/login', rateMw('login', 6, 60e3), body([{ key: 'identifier', label: 'اسم المستخدم', type: 'text', required: true, max: 120 }, { key: 'password', label: 'كلمة المرور', type: 'password', required: true }]), async (ctx) => {
    const idf = normU(ctx.data.identifier);
    const u = db.users.find(x => normU(x.username) === idf || (x.email && x.email === idf));
    const { hash } = await Crypto.hashPassword(ctx.data.password, u?.salt || '00000000000000000000000000000000');
    if (!u || !Crypto.safeEqual(hash, u.passwordHash)) throw new HttpError(401, 'BAD_CREDENTIALS', 'اسم المستخدم أو كلمة المرور غير صحيحة');
    if (u.status === 'SUSPENDED') throw new HttpError(403, 'SUSPENDED', 'هذا الحساب موقوف، تواصل مع الإدارة');
    createSession(u); audit({ user: u }, 'LOGIN', 'users', u.id); dailyCheckin(u); persist(); return publicUser(u);
  });
  route('POST', '/api/auth/logout', (ctx) => { db.sessions = db.sessions.filter(s => s.id !== ctx.sid); Cookie.clear(); persist(); return true; });
  route('GET', '/api/auth/me', (ctx) => publicUser(ctx.user));
  route('GET', '/api/setup/status', () => ({ needsSetup: !db.users.some(u => u.role === 'ADMIN'), env: CONFIG.ENV, needsCode: !!globalThis.QAFZA_SETUP_CODE }));
  route('POST', '/api/setup/admin', body(REG_FIELDS, { isCreate: true }), async (ctx) => {
    if (db.users.some(u => u.role === 'ADMIN')) throw new HttpError(409, 'ALREADY_SETUP', 'تم إعداد المنصة مسبقًا');
    if (globalThis.QAFZA_SETUP_CODE && String(ctx.body?.setupCode || '').trim() !== globalThis.QAFZA_SETUP_CODE) throw new HttpError(403, 'BAD_SETUP_CODE', 'كود الإعداد غير صحيح', { setupCode: 'غير صحيح' });
    checkUnique(ctx.data);
    const { hash, salt } = await Crypto.hashPassword(ctx.data.password);
    const u = await tx(async () => { const u = { id: uid('us_'), name: ctx.data.name, username: normU(ctx.data.username), email: ctx.data.email || '', phone: ctx.data.phone || '', role: 'ADMIN', status: 'ACTIVE', passwordHash: hash, salt, createdAt: nowISO(), updatedAt: nowISO() }; db.users.push(u); audit({ user: u }, 'SETUP_ADMIN', 'users', u.id); return u; });
    createSession(u); return publicUser(u);
  });
  route('PATCH', '/api/me/profile', authMw, body([{ key: 'name', label: 'الاسم', type: 'text', min: 2, max: 80 }, { key: 'phone', label: 'الهاتف', type: 'tel', pattern: '^\\+?[0-9]{8,15}$' }, { key: 'avatarFileId', label: 'الصورة', type: 'text' }, { key: 'showPhoto', label: 'إظهار الصورة في السباق', type: 'bool' }], { partial: true }), (ctx) => tx(() => {
    const u = ctx.user; const b = { ...u };
    if (ctx.data.avatarFileId) { const f = must('files', ctx.data.avatarFileId, 'الملف'); if (f.uploadedBy !== u.id) throw new HttpError(403, 'FORBIDDEN', 'لا يمكنك استخدام هذا الملف'); f.ownerType = 'users'; f.ownerId = u.id; f.visibility = 'public'; }
    Object.assign(u, ctx.data, { updatedAt: nowISO() }); audit(ctx, 'PROFILE_UPDATE', 'users', u.id, b, u); return publicUser(u);
  }));

  /* ---------------------------- Dev only ---------------------------- */
  route('POST', '/api/dev/impersonate', devMw, (ctx) => {
    const p = ctx.body?.profile;
    db.sessions = db.sessions.filter(s => s.id !== ctx.sid); Cookie.clear();
    if (p === 'GUEST') { persist(); return null; }
    const u = db.users.find(x => x.devProfile === p); if (!u) throw new HttpError(404, 'NO_PROFILE', 'ملف المحاكاة غير موجود');
    createSession(u); return publicUser(u);
  });
  route('POST', '/api/dev/reset', devMw, async () => { await BlobStore.clear(); db = emptyDB(); await seed(); Cookie.clear(); persist(); return true; });
  route('POST', '/api/dev/gateway-callback', devMw, async (ctx) => {
    // يمثل خادم بوابة الدفع (Paymob/Fawry) الذي يوقّع الطلب بالسر المشترك ويرسله للـ Webhook
    const p = must('payments', ctx.body.paymentId, 'المعاملة'); const m = must('paymentMethods', p.methodId, 'الوسيلة');
    const secret = await Crypto.decrypt(SERVER_SECRET, m.type === 'PAYMOB' ? m.secrets?.paymobHmac : m.secrets?.fawrySecurityKey);
    const obj = { id: 'gw_' + uid().slice(0, 10), order_id: p.gatewayOrderId, amount_cents: Math.round(p.amount * 100), success: !!ctx.body.success, currency: 'EGP' };
    const hmac = await Crypto.hmac(secret || 'missing', `${obj.order_id}|${obj.amount_cents}|${obj.success}|${obj.id}`);
    const res = await handle('POST', `/api/webhooks/${m.type.toLowerCase()}`, { obj, hmac: ctx.body.tamper ? hmac.replace(/.$/, '0') : hmac });
    if (res.status !== 200) throw new HttpError(res.status, res.body.error.code, res.body.error.message);
    return res.body.data;
  });

  /* ============================== PUBLIC ============================== */
  const pubSettings = () => { const s = db.settings; return { ...s }; };
  const pubCourse = (c) => ({ id: c.id, title: c.title, description: c.description, level: c.level, imageFileId: c.imageFileId, lectures: db.lectures.filter(l => l.courseId === c.id).length, videos: db.videos.filter(v => v.courseId === c.id && v.status === 'PUBLISHED').length });
  const pubPackage = (p) => ({ id: p.id, name: p.name, description: p.description, price: p.price, durationType: p.durationType, durationValue: p.durationValue, activation: p.activation, startDate: p.startDate, endDate: p.endDate, renewable: p.renewable, upgradable: p.upgradable, featured: p.featured, features: p.features || [], courses: joinIds('packageCourseAccess', 'packageId', p.id, 'courseId').map(id => find('courses', id)?.title).filter(Boolean), videosCount: joinIds('packageVideoAccess', 'packageId', p.id, 'videoId').length, lecturesCount: joinIds('packageLectureAccess', 'packageId', p.id, 'lectureId').length });
  const pubLecture = (l) => ({ id: l.id, title: l.title, description: l.description, imageFileId: l.imageFileId, courseId: l.courseId, courseTitle: find('courses', l.courseId)?.title, startAt: l.startAt, endAt: l.endAt, timezone: l.timezone, state: lectureState(l), postponedFrom: l.postponedFrom || null });
  const pubVideo = (v) => ({ id: v.id, title: v.title, description: v.description, coverFileId: v.coverFileId, courseId: v.courseId, courseTitle: find('courses', v.courseId)?.title, groupTitle: find('videoGroups', v.groupId)?.title, duration: v.duration });
  const pubContest = (c) => ({ id: c.id, title: c.title, description: c.description, imageFileId: c.imageFileId, startAt: c.startAt, endAt: c.endAt, type: c.type, prizes: c.prizes, status: c.status, terms: c.terms });
  const shortName = (n = '') => { const p = n.trim().split(/\s+/); return p.length > 1 ? `${p[0]} ${p[1][0]}.` : p[0]; };
  const pubReview = (r) => { const u = find('users', r.userId); return { id: r.id, name: r.displayName || shortName(u?.name || 'طالب'), rating: r.rating, comment: r.comment, photoFileId: r.photoFileId || u?.avatarFileId || null, featured: r.featured, demo: !!r.demo, createdAt: r.createdAt }; };
  const achievementsAlbum = () => db.albums.find(a => a.system === 'ACHIEVEMENTS');
  route('GET', '/api/public/home', (ctx) => {
    const preview = ctx.query.preview === '1' && Access.isAdmin(ctx.user);
    const now = Date.now();
    const ach = achievementsAlbum();
    return {
      settings: pubSettings(), layout: preview ? db.layout.draft : db.layout.published, preview,
      courses: db.courses.filter(c => c.status === 'PUBLISHED').sort((a, b) => a.order - b.order).map(pubCourse),
      packages: db.packages.filter(p => p.status === 'PUBLISHED').sort((a, b) => a.order - b.order).map(pubPackage),
      lectures: db.lectures.filter(l => new Date(l.endAt).getTime() > now && l.status !== 'CANCELLED').sort((a, b) => a.startAt.localeCompare(b.startAt)).map(pubLecture),
      videos: db.videos.filter(v => v.status === 'PUBLISHED').sort((a, b) => a.order - b.order).map(pubVideo),
      reviews: db.reviews.filter(r => r.status === 'APPROVED').sort((a, b) => (b.featured - a.featured) || (a.order - b.order)).map(pubReview),
      albums: db.albums.filter(a => a.visible && a.system !== 'ACHIEVEMENTS').sort((a, b) => a.order - b.order).map(a => ({ ...a, count: db.photos.filter(p => p.albumId === a.id).length, coverFileId: a.coverFileId || db.photos.find(p => p.albumId === a.id)?.fileId })),
      contests: db.contests.filter(c => c.status !== 'DRAFT').sort((a, b) => b.startAt.localeCompare(a.startAt)).map(pubContest),
      achievements: ach ? db.photos.filter(p => p.albumId === ach.id).sort((a, b) => a.order - b.order).map(p => ({ id: p.id, fileId: p.fileId, title: p.title, description: p.description })) : [],
      stats: { students: db.users.filter(u => u.role === 'STUDENT').length, courses: db.courses.filter(c => c.status === 'PUBLISHED').length, videos: db.videos.filter(v => v.status === 'PUBLISHED').length, lectures: db.lectures.length },
    };
  });
  route('GET', '/api/public/packages', () => db.packages.filter(p => p.status === 'PUBLISHED').sort((a, b) => a.order - b.order).map(pubPackage));
  route('GET', '/api/public/packages/:id', (ctx) => { const p = must('packages', ctx.params.id, 'الباقة'); if (p.status !== 'PUBLISHED') throw new HttpError(404, 'NOT_FOUND', 'الباقة غير متاحة'); return pubPackage(p); });
  route('GET', '/api/public/albums', () => db.albums.filter(a => a.visible).sort((a, b) => a.order - b.order).map(a => ({ id: a.id, title: a.title, description: a.description, system: a.system, coverFileId: a.coverFileId || db.photos.find(p => p.albumId === a.id)?.fileId, count: db.photos.filter(p => p.albumId === a.id).length })));
  route('GET', '/api/public/albums/:id', (ctx) => { const a = must('albums', ctx.params.id, 'المجموعة'); if (!a.visible) throw new HttpError(404, 'NOT_FOUND', 'المجموعة غير متاحة'); return { ...a, photos: db.photos.filter(p => p.albumId === a.id).sort((x, y) => x.order - y.order) }; });
  route('GET', '/api/public/reviews', () => db.reviews.filter(r => r.status === 'APPROVED').sort((a, b) => (b.featured - a.featured) || (a.order - b.order)).map(pubReview));
  route('GET', '/api/public/payment-methods', () => db.paymentMethods.filter(m => m.enabled).sort((a, b) => a.order - b.order).map(m => ({ id: m.id, type: m.type, name: m.name, accountNumber: m.accountNumber, accountName: m.accountName, instructions: m.instructions, merchantCode: m.type === 'FAWRY' ? m.merchantCode : undefined, supported: m.supported, online: ['PAYMOB', 'FAWRY'].includes(m.type) })));
  route('GET', '/api/contests/:id/leaderboard', (ctx) => {
    const c = must('contests', ctx.params.id, 'المسابقة'); if (c.status !== 'RESULTS') throw new HttpError(403, 'NOT_PUBLISHED', 'لم تُعلن النتائج بعد');
    return db.submissions.filter(s => s.contestId === c.id && s.score != null).sort((a, b) => b.score - a.score).map((s, i) => ({ rank: i + 1, name: shortName(find('users', s.userId)?.name || 'طالب'), score: s.score, isWinner: s.isWinner, me: s.userId === ctx.user?.id }));
  });

  /* ============================== FILES ============================== */
  route('POST', '/api/uploads', authMw, rateMw('upload', 40, 60e3), async (ctx) => { const f = await storeFile(ctx, ctx.body?.file, ctx.body?.purpose); audit(ctx, 'UPLOAD', 'files', f.id, null, { key: f.key, size: f.size }); persist(); return { __status: 201, data: { id: f.id, url: f.url, mimeType: f.mimeType, size: f.size, checksum: f.checksum, originalName: f.originalName, visibility: f.visibility } }; });
  route('GET', '/api/files/:id/url', async (ctx) => {
    const f = must('files', ctx.params.id, 'الملف');
    if (!Access.file(ctx.user, f)) throw new HttpError(ctx.user ? 403 : 401, 'FILE_FORBIDDEN', 'لا تملك صلاحية الوصول لهذا الملف');
    return { url: await signedUrl(f, ctx.user), mimeType: f.mimeType, name: f.originalName, size: f.size };
  });

  /* ============================== STUDENT ============================== */
  route('GET', '/api/me/summary', authMw, (ctx) => {
    const u = ctx.user; dailyCheckin(u); const all = db.subscriptions.filter(s => s.userId === u.id).sort((a, b) => b.endAt.localeCompare(a.endAt));
    const active = Access.activeSubs(u.id);
    const mapS = (s) => ({ ...s, packageName: find('packages', s.packageId)?.name || 'باقة محذوفة', renewable: !!find('packages', s.packageId)?.renewable, daysLeft: Math.ceil((new Date(s.endAt) - Date.now()) / 864e5) });
    const scheduled = all.filter(s => s.status === 'ACTIVE' && new Date(s.startAt) > new Date());
    return {
      user: publicUser(u), active: active.map(mapS), scheduled: scheduled.map(mapS), history: all.map(mapS),
      expired: !active.length && all.some(s => s.status === 'EXPIRED'), lastPackageId: all[0]?.packageId || null,
      unread: db.notifications.filter(n => n.userId === u.id && !n.read).length,
      pendingPayments: db.payments.filter(p => p.userId === u.id && p.status === 'PENDING').length,
      points: totals('all').get(u.id) || 0, streak: streakOf(u.id),
    };
  });

  /* ------------------------- جدو: أسئلة وأجوبة محفوظة ------------------------- */
  const AR_STOP = new Set('في من على عن الى إلى انا أنا انت إنت هو هي ده دي دا دى ايه إيه اي أي ازاي إزاي كيف هل لو يا مش مو عايز عاوز ممكن اقدر أقدر عشان علشان بس طيب و او أو ما لا اللي الي التي الذي كده كدا ليه لماذا امتى إمتى متى فين اين أين عندي عندى معايا بتاع بتاعي بتاعتي اعمل أعمل محتاج محتاجه عايزه عاوزه حاجه حاجة شويه سمحت الموقع موقع ابغي'.split(' ').map(w => w));
  const arNorm = (t) => String(t || '').toLowerCase().replace(/[\u064B-\u065F\u0670\u0640]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي').replace(/[^\p{L}\p{N}\s]/gu, ' ');
  const arStem = (w) => { let x = w; if (x.length > 4 && x.startsWith('ال')) x = x.slice(2); if (x.length > 4 && /^(وال|بال|كال|فال|لل)/.test(x)) x = x.slice(3); else if (x.length > 3 && /^[وبفل]/.test(x)) x = x.slice(1);
    if (x.length > 4) x = x.replace(/(هما|كما|كم|هم|ها|نا|ات|ين|ون|يه|ته)$/, ''); if (x.length > 3) x = x.replace(/[هيت]$/, ''); return x; };
  const arTokens = (t) => arNorm(t).split(/\s+/).filter(w => w && !AR_STOP.has(w) && w.length > 1).map(arStem).filter(w => w.length > 1);
  function faqMatch(q) {
    const qt = arTokens(q); if (!qt.length) return [];
    const has = (tok, set) => set.some(w => w === tok || (tok.length > 3 && w.length > 3 && (w.startsWith(tok) || tok.startsWith(w))));
    return (db.settings.faq || []).map((f, i) => {
      const qs_ = arTokens(f.q), ks = arTokens(f.k || ''); let sc = 0;
      let hit = 0; qt.forEach(t => { const a = has(t, ks), b = has(t, qs_); if (a) sc += 2; if (b) sc += 1.5; if (a || b) hit++; });
      return { i, f, score: sc / Math.sqrt(Math.max(2, qt.length)), cover: hit / qt.length };
    }).filter(x => x.score > 0).sort((a, b) => b.score - a.score);
  }
  function personalAnswer(q, u) {
    if (!u || u.role !== 'STUDENT') return null; const t = arNorm(q);
    if (/(اشتراكي|باقتي|اشتراك بتاعي|الاشتراك بتاعي|الباقه بتاعتي)/.test(t) && /(ينتهي|تنتهي|خلص|ينتهى|فاضل|لحد|امتي)/.test(t)) {
      const subs = db.subscriptions.filter(s => s.userId === u.id && s.status === 'ACTIVE');
      if (!subs.length) return 'معندكش اشتراك نشط دلوقتي يا بني. تقدر تشترك من صفحة «الباقات».';
      return subs.map(s => `اشتراكك في ${find('packages', s.packageId)?.name || 'الباقة'} شغال لحد ${fmtDate(s.endAt)}.`).join(' ');
    }
    if (/(دفعت|حولت|دفعتي|ايصالي|فلوسي|الدفعه بتاعتي|التحويل بتاعي)/.test(t) && /(حاله|اتقبل|وصل|اتراجع|اتفعل|فين|اتاخر|لسه)/.test(t)) {
      const p = db.payments.filter(x => x.userId === u.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
      if (!p) return 'ملقتش أي دفعة باسمك لسه.';
      const st = { PENDING: 'لسه تحت المراجعة، والمدرب هيراجعها قريب', APPROVED: 'اتقبلت واشتراكك اتفعّل 🎉', REJECTED: `اترفضت${p.rejectionReason ? ` والسبب: ${p.rejectionReason}` : ''}` }[p.status] || p.status;
      return `آخر دفعة ليك (${fmtMoney(p.amount)} بتاريخ ${fmtDate(p.createdAt)}) ${st}.`;
    }
    if (/(نقط|نقاط|ترتيب|مركز|سباق)/.test(t) && /(كام|بتاعي|عندي|انا|مركزي|ترتيبي|نقطي|نقاطي)/.test(t)) {
      const list = rankList('all'); const i = list.findIndex(r => r.u.id === u.id);
      return `معاك ${fmtNum(list[i]?.pts || 0)} نقطة، وترتيبك ${fmtNum(i + 1)} من ${fmtNum(list.length)} في السباق. ${i > 0 ? `فاضلك ${fmtNum(list[i - 1].pts - list[i].pts + 1)} نقطة وتعدّي اللي قدامك!` : 'إنت الأول، حافظ على مكانك 👑'}`;
    }
    return null;
  }
  const waLink = () => { const n = String(db.settings.whatsapp || '').replace(/\D/g, ''); return n.length >= 10 && !/^20?10{7,}$/.test(n) ? `https://wa.me/${n}` : null; };
  route('GET', '/api/guide/suggest', (ctx) => {
    const faq = db.settings.faq || []; const p = String(ctx.query.path || '/');
    const pref = p.startsWith('/race') ? /نقط|قفوز/ : p.startsWith('/checkout') || p.startsWith('/packages') ? /اشترك|دفع|تفعيل|ترقي/ : p.startsWith('/me') ? /فيديو|محاضر|شهاد|مسابق|نقط/ : null;
    const ranked = faq.map((f, i) => ({ f, i, s: pref && pref.test(arNorm(f.q)) ? 0 : 1 })).sort((a, b) => a.s - b.s || a.i - b.i);
    return { suggestions: ranked.slice(0, 5).map(x => x.f.q), whatsapp: waLink(), coach: db.settings.coachName || '' };
  });
  route('POST', '/api/guide/ask', rateMw('guide', 30, 60e3), body([{ key: 'q', label: 'السؤال', type: 'text', required: true, min: 2, max: 400 }]), (ctx) => {
    const mine = personalAnswer(ctx.data.q, ctx.user); if (mine) return { answer: mine, matched: true, related: [] };
    const m = faqMatch(ctx.data.q);
    if (m.length && m[0].score >= 1 && m[0].cover >= .5) return { answer: m[0].f.a, question: m[0].f.q, matched: true, related: m.slice(1, 4).filter(x => x.score >= .7).map(x => x.f.q), whatsapp: /تواصل|واتساب|المدرب/.test(m[0].f.q) ? waLink() : null };
    return { matched: false, answer: 'السؤال ده لسه مش عندي إجابته يا بني. تحب أوصّله للمدرب؟', related: m.slice(0, 3).map(x => x.f.q), whatsapp: waLink() };
  });
  route('POST', '/api/guide/forward', rateMw('guidefwd', 5, 60e3), body([{ key: 'q', label: 'السؤال', type: 'text', required: true, min: 2, max: 400 }, { key: 'name', label: 'الاسم', type: 'text', max: 80 }, { key: 'contact', label: 'رقم للتواصل', type: 'text', max: 40 }]), (ctx) => tx(() => {
    const row = { id: uid('gq_'), text: ctx.data.q, name: ctx.user?.name || ctx.data.name || 'زائر', contact: ctx.user?.phone || ctx.data.contact || '', userId: ctx.user?.id || null, status: 'NEW', reply: '', createdAt: nowISO() };
    db.guideQuestions.unshift(row); if (db.guideQuestions.length > 500) db.guideQuestions.length = 500;
    notify(adminIds(), { title: 'سؤال جديد لجدو 💬', body: `${row.name}: ${row.text.slice(0, 120)}`, link: '#/admin/r/guideQuestions', type: 'INFO' });
    return { ok: true, canReply: !!row.userId };
  }));

  /* ------------------------- Points & Race ------------------------- */
  // كل النقاط تُحسب هنا على الخادم فقط — الواجهة لا ترسل قيمة نقاط أبدًا
  const cairoDay = (d = new Date()) => new Date(new Date(d).getTime() + 2 * 3600e3).toISOString().slice(0, 10);
  const monthStart = () => { const d = new Date(Date.now() + 2 * 3600e3); return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) - 2 * 3600e3).toISOString(); };
  const POINT_KEYS = { Video: 'pointsVideo', Course: 'pointsCourse', Contest: 'pointsContest', Winner: 'pointsWinner', Review: 'pointsReview', Daily: 'pointsDaily' };
  const POINT_LABELS = { Video: 'مشاهدة فيديو', Course: 'إكمال كورس', Contest: 'مشاركة في مسابقة', Winner: 'فوز في مسابقة', Review: 'رأي في كورس', Daily: 'دخول يومي', Bonus: 'مكافأة من المدرب', Seed: 'نقاط سابقة' };
  const raceUsers = () => db.users.filter(u => u.role === 'STUDENT' && u.status === 'ACTIVE');
  function totals(period) {
    const since = period === 'month' ? monthStart() : null; const m = new Map();
    db.points.forEach(p => { if (since && p.at < since) return; m.set(p.userId, (m.get(p.userId) || 0) + p.amount); });
    return m;
  }
  function rankList(period) {
    const t = totals(period);
    return raceUsers().map(u => ({ u, pts: t.get(u.id) || 0 })).sort((a, b) => (b.pts - a.pts) || a.u.createdAt.localeCompare(b.u.createdAt));
  }
  function streakOf(uid_) {
    const days = new Set(db.points.filter(p => p.userId === uid_ && p.kind === 'Daily').map(p => p.ref));
    let d = new Date(); if (!days.has(cairoDay(d))) d = new Date(d - 864e5);
    let n = 0; while (days.has(cairoDay(d))) { n++; d = new Date(d - 864e5); }
    return n;
  }
  function award(u, kind, ref = null, amount = null) {
    if (!u || u.role !== 'STUDENT') return 0;
    let amt = amount != null ? Math.round(Number(amount)) : Number(db.settings[POINT_KEYS[kind]] || 0);
    if (!amt) return 0;
    if (ref && kind !== 'Bonus' && db.points.some(p => p.userId === u.id && p.kind === kind && p.ref === ref)) return 0;
    if (kind === 'Video') {
      const cap = Number(db.settings.pointsDailyVideoCap || 0); const today = cairoDay();
      const got = db.points.filter(p => p.userId === u.id && p.kind === 'Video' && cairoDay(p.at) === today).reduce((a, p) => a + p.amount, 0);
      if (cap) amt = Math.min(amt, Math.max(0, cap - got)); if (amt <= 0) return 0;
    }
    const before = rankList('all').map(r => r.u.id);
    db.points.push({ id: uid('pt_'), userId: u.id, kind, ref, amount: amt, at: nowISO() });
    if (amt > 0) {
      const after = rankList('all').map(r => r.u.id); const myOld = before.indexOf(u.id), myNew = after.indexOf(u.id);
      if (myNew < myOld) {
        const passed = before.slice(myNew, myOld).filter(id => id !== u.id).slice(0, 3); const t = totals('all');
        passed.forEach(id => notify([id], { title: `سبقك ${u.name.split(' ')[0]}! 🏁`, body: `فاضلك ${fmtNum((t.get(u.id) || 0) - (t.get(id) || 0) + 1)} نقطة وترجع قدامه. كمّل كورس أو اتفرج على فيديو.`, link: '#/race', type: 'INFO' }));
      }
    }
    return amt;
  }
  const revokePoints = (u, kind, ref) => { db.points = db.points.filter(p => !(p.userId === u.id && p.kind === kind && p.ref === ref)); };
  const dailyCheckin = (u) => { if (u?.role === 'STUDENT' && award(u, 'Daily', cairoDay())) persist(); };
  function badgesOf(u) {
    const done = db.courseCompletions.filter(c => c.userId === u.id).length;
    const ladders = packageLadders(u);
    return [
      { key: 'first', name: 'أول كورس', icon: '🥕', got: done >= 1 },
      { key: 'week', name: 'أسبوع متواصل', icon: '🔥', got: streakOf(u.id) >= 7 },
      { key: 'winner', name: 'بطل مسابقة', icon: '🏅', got: db.submissions.some(s => s.userId === u.id && s.isWinner) },
      { key: 'champ', name: 'بطل الباقة', icon: '👑', got: ladders.some(l => l.total && l.completed >= l.total) },
    ];
  }
  const raceName = (n) => { const p = String(n || '').trim().split(/\s+/); return p.length > 1 ? `${p[0]} ${p[1].charAt(0)}.` : p[0]; };
  route('GET', '/api/leaderboard', (ctx) => {
    const period = ctx.query.period === 'month' ? 'month' : 'all';
    const list = rankList(period); const me = ctx.user && ctx.user.role === 'STUDENT' ? ctx.user : null;
    const row = (r, i) => ({ rank: i + 1, key: r.u.id.slice(-6), name: me && r.u.id === me.id ? 'أنت' : raceName(r.u.name), points: r.pts, avatarFileId: r.u.showPhoto ? r.u.avatarFileId || null : null, me: !!(me && r.u.id === me.id) });
    const top = list.slice(0, 12).map(row); const mi = me ? list.findIndex(r => r.u.id === me.id) : -1;
    if (mi >= 12) top.push(row(list[mi], mi));
    return {
      period, list: top, total: list.length,
      values: Object.fromEntries(Object.entries(POINT_KEYS).map(([k, key]) => [k, Number(db.settings[key] || 0)])), labels: POINT_LABELS,
      me: me ? { rank: mi + 1, points: list[mi]?.pts || 0, allPoints: totals('all').get(me.id) || 0, streak: streakOf(me.id), showPhoto: !!me.showPhoto, hasAvatar: !!me.avatarFileId, badges: badgesOf(me),
        ahead: mi > 0 ? { name: raceName(list[mi - 1].u.name), gap: list[mi - 1].pts - list[mi].pts + 1 } : null } : null,
    };
  });
  route('GET', '/api/me/points', authMw, (ctx) => ({ total: totals('all').get(ctx.user.id) || 0, streak: streakOf(ctx.user.id),
    history: db.points.filter(p => p.userId === ctx.user.id).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 50).map(p => ({ kind: p.kind, label: POINT_LABELS[p.kind] || p.kind, amount: p.amount, at: p.at })) }));
  route('POST', '/api/admin/students/:id/points', adminMw, body([{ key: 'amount', label: 'النقاط', type: 'number', required: true, min: -1000, max: 1000 }, { key: 'note', label: 'السبب', type: 'text', max: 120 }]), (ctx) => {
    const u = must('users', ctx.params.id, 'الطالب'); if (u.role !== 'STUDENT') throw new HttpError(400, 'VALIDATION', 'النقاط للطلاب فقط');
    const amt = Math.round(Number(ctx.data.amount)); if (!amt) throw new HttpError(400, 'VALIDATION', 'اكتب عدد نقاط غير صفر');
    return tx(() => { award(u, 'Bonus', uid('bn_'), amt); if (amt > 0) notify([u.id], { title: `مكافأة ${fmtNum(amt)} نقطة 🎁`, body: ctx.data.note || 'المدرب منحك نقاط مكافأة على تميّزك.', link: '#/race', type: 'SUCCESS' }); audit(ctx, 'POINTS_BONUS', 'users', u.id, null, { amount: amt, note: ctx.data.note || '' }); return { total: totals('all').get(u.id) || 0 }; });
  });

  /* ------------------------- Course progress ------------------------- */
  const courseVideos = (cid) => db.videos.filter(v => v.courseId === cid && v.status === 'PUBLISHED').map(v => v.id);
  const isDone = (uid_, cid) => db.courseCompletions.some(c => c.userId === uid_ && c.courseId === cid);
  function autoComplete(u, cid) {
    const vids = courseVideos(cid); if (!vids.length || isDone(u.id, cid)) return false;
    const seen = new Set(db.videoViews.filter(v => v.userId === u.id).map(v => v.videoId));
    if (vids.every(id => seen.has(id))) { db.courseCompletions.push({ userId: u.id, courseId: cid, at: nowISO(), auto: true }); return true; }
    return false;
  }
  function packageLadders(u) {
    return Access.activeSubs(u.id).map(s => {
      const pkg = find('packages', s.packageId); if (!pkg) return null;
      const courses = joinIds('packageCourseAccess', 'packageId', pkg.id, 'courseId').map(id => find('courses', id)).filter(c => c && c.status === 'PUBLISHED').sort((a, b) => a.order - b.order);
      const seen = new Set(db.videoViews.filter(v => v.userId === u.id).map(v => v.videoId));
      const items = courses.map(c => { const vids = courseVideos(c.id); return { id: c.id, title: c.title, done: isDone(u.id, c.id), videos: vids.length, seen: vids.filter(id => seen.has(id)).length }; });
      return { packageId: pkg.id, packageName: pkg.name, endAt: s.endAt, total: items.length, completed: items.filter(i => i.done).length, courses: items };
    }).filter(Boolean);
  }
  route('GET', '/api/me/progress', authMw, (ctx) => packageLadders(ctx.user));
  route('POST', '/api/me/courses/:id/complete', studentMw, (ctx) => {
    const c = must('courses', ctx.params.id, 'الكورس');
    if (!Access.course(ctx.user, c.id)) throw new HttpError(403, 'SUBSCRIPTION_REQUIRED', 'هذا الكورس غير متاح في اشتراكك');
    return tx(() => {
      const done = ctx.body?.done !== false;
      db.courseCompletions = db.courseCompletions.filter(x => !(x.userId === ctx.user.id && x.courseId === c.id));
      if (done) db.courseCompletions.push({ userId: ctx.user.id, courseId: c.id, at: nowISO() });
      const points = done ? award(ctx.user, 'Course', c.id) : (revokePoints(ctx.user, 'Course', c.id), 0);
      audit(ctx, done ? 'COURSE_COMPLETE' : 'COURSE_UNCOMPLETE', 'courses', c.id);
      return { done, points, courseId: c.id, ladders: packageLadders(ctx.user) };
    });
  });
  route('GET', '/api/me/courses', authMw, (ctx) => db.courses.filter(c => c.status === 'PUBLISHED').sort((a, b) => a.order - b.order).map(c => { const vids = courseVideos(c.id); const seen = new Set(db.videoViews.filter(v => v.userId === ctx.user.id).map(v => v.videoId)); return { ...pubCourse(c), locked: !Access.course(ctx.user, c.id), done: isDone(ctx.user.id, c.id), seenVideos: vids.filter(id => seen.has(id)).length }; }));
  route('GET', '/api/me/lectures', authMw, (ctx) => db.lectures.slice().sort((a, b) => a.startAt.localeCompare(b.startAt)).map(l => {
    const allowed = Access.lecture(ctx.user, l); const st = lectureState(l); const soon = new Date(l.startAt) - Date.now() < 15 * 60e3;
    return { ...pubLecture(l), locked: !allowed, canJoin: allowed && (st === 'LIVE' || ((st === 'UPCOMING' || st === 'POSTPONED') && soon)), files: allowed ? joinIds('lectureFiles', 'lectureId', l.id, 'fileId').length : 0 };
  }));
  route('GET', '/api/me/lectures/:id', authMw, async (ctx) => {
    const l = must('lectures', ctx.params.id, 'المحاضرة');
    if (!Access.lecture(ctx.user, l)) throw new HttpError(403, 'SUBSCRIPTION_REQUIRED', 'هذه المحاضرة غير متاحة في اشتراكك');
    return { ...pubLecture(l), files: (await Promise.all(joinIds('lectureFiles', 'lectureId', l.id, 'fileId').map(id => fileInfo(id, ctx.user)))).filter(Boolean) };
  });
  route('POST', '/api/me/lectures/:id/join', authMw, (ctx) => {
    const l = must('lectures', ctx.params.id, 'المحاضرة');
    if (!Access.lecture(ctx.user, l)) throw new HttpError(403, 'SUBSCRIPTION_REQUIRED', 'غير مصرح لك بحضور هذه المحاضرة');
    const st = lectureState(l);
    if (st === 'CANCELLED') throw new HttpError(409, 'CANCELLED', 'تم إلغاء هذه المحاضرة');
    if (st === 'ENDED') throw new HttpError(409, 'ENDED', 'انتهت المحاضرة');
    if (st !== 'LIVE' && new Date(l.startAt) - Date.now() > 15 * 60e3) throw new HttpError(409, 'NOT_STARTED', 'يُفتح رابط الدخول قبل الموعد بـ 15 دقيقة');
    if (!l.liveUrl) throw new HttpError(409, 'NO_LINK', 'لم يُضف رابط البث بعد');
    audit(ctx, 'LECTURE_JOIN', 'lectures', l.id); persist();
    return { url: l.liveUrl };
  });
  route('GET', '/api/me/videos', authMw, (ctx) => db.videos.filter(v => v.status === 'PUBLISHED').sort((a, b) => a.order - b.order).map(v => ({ ...pubVideo(v), groupId: v.groupId, locked: !Access.video(ctx.user, v) })));
  route('GET', '/api/me/videos/:id', authMw, async (ctx) => {
    const v = must('videos', ctx.params.id, 'الفيديو');
    if (v.status !== 'PUBLISHED' && !Access.isAdmin(ctx.user)) throw new HttpError(404, 'NOT_FOUND', 'الفيديو غير متاح');
    if (!Access.video(ctx.user, v)) throw new HttpError(403, 'SUBSCRIPTION_REQUIRED', 'هذا الفيديو غير متاح في اشتراكك الحالي', { packages: joinIds('packageVideoAccess', 'videoId', v.id, 'packageId').map(id => find('packages', id)?.name).filter(Boolean) });
    const files = (ids) => Promise.all(ids.map(id => fileInfo(id, ctx.user))).then(a => a.filter(Boolean));
    let justCompleted = false, points = 0, ladders = null, ladderBefore = null;
    if (ctx.user.role === 'STUDENT') {
      if (!db.videoViews.some(x => x.userId === ctx.user.id && x.videoId === v.id)) { db.videoViews.push({ userId: ctx.user.id, videoId: v.id, at: nowISO() }); points += award(ctx.user, 'Video', v.id); }
      ladderBefore = packageLadders(ctx.user);
      justCompleted = autoComplete(ctx.user, v.courseId); if (justCompleted) { points += award(ctx.user, 'Course', v.courseId); ladders = packageLadders(ctx.user); }
      persist();
    }
    return { justCompleted, points, ladders, ladderBefore: justCompleted ? ladderBefore : null,
      ...pubVideo(v), stream: v.videoFileId ? await fileInfo(v.videoFileId, ctx.user) : null, externalUrl: v.externalUrl || null,
      attachments: await files(joinIds('videoAttachments', 'videoId', v.id, 'fileId', { kind: 'ATTACHMENT' })),
      images: await files(joinIds('videoAttachments', 'videoId', v.id, 'fileId', { kind: 'IMAGE' })),
      related: db.videos.filter(x => x.courseId === v.courseId && x.id !== v.id && x.status === 'PUBLISHED').slice(0, 6).map(x => ({ ...pubVideo(x), locked: !Access.video(ctx.user, x) })),
    };
  });
  route('GET', '/api/me/materials', authMw, async (ctx) => {
    const p = [...Access.pkgIds(ctx.user)];
    const ids = [...new Set(p.flatMap(pid => joinIds('packageFiles', 'packageId', pid, 'fileId')))];
    return (await Promise.all(ids.map(id => fileInfo(id, ctx.user)))).filter(Boolean);
  });
  route('GET', '/api/me/contests', authMw, (ctx) => db.contests.filter(c => c.status !== 'DRAFT' && Access.contest(ctx.user, c)).sort((a, b) => b.startAt.localeCompare(a.startAt)).map(c => {
    const s = db.submissions.find(x => x.contestId === c.id && x.userId === ctx.user.id);
    return { ...pubContest(c), mySubmission: s ? { status: s.status, score: c.status === 'RESULTS' ? s.score : null, isWinner: c.status === 'RESULTS' ? s.isWinner : false } : null };
  }));
  route('GET', '/api/me/contests/:id', authMw, async (ctx) => {
    const c = must('contests', ctx.params.id, 'المسابقة');
    if (c.status === 'DRAFT' || !Access.contest(ctx.user, c)) throw new HttpError(403, 'NOT_ELIGIBLE', 'أنت غير مؤهل للمشاركة في هذه المسابقة');
    const s = db.submissions.find(x => x.contestId === c.id && x.userId === ctx.user.id);
    const files = (await Promise.all(joinIds('contestFiles', 'contestId', c.id, 'fileId').map(id => fileInfo(id, ctx.user)))).filter(Boolean);
    return { ...pubContest(c), questions: c.type === 'QUESTIONS' ? (c.questions || []) : [], scoring: c.scoring, maxScore: c.maxScore, files,
      mySubmission: s ? { ...s, score: c.status === 'RESULTS' ? s.score : null, feedback: c.status === 'RESULTS' ? s.feedback : null, file: s.fileId ? await fileInfo(s.fileId, ctx.user) : null } : null };
  });
  route('POST', '/api/me/contests/:id/submissions', studentMw, async (ctx) => {
    const c = must('contests', ctx.params.id, 'المسابقة');
    if (!Access.contest(ctx.user, c)) throw new HttpError(403, 'NOT_ELIGIBLE', 'أنت غير مؤهل للمشاركة');
    const n = Date.now();
    if (c.status !== 'OPEN' || n < new Date(c.startAt) || n > new Date(c.endAt)) throw new HttpError(409, 'CLOSED', 'المسابقة غير مفتوحة لاستقبال المشاركات الآن');
    const b = ctx.body || {}; const answers = Array.isArray(b.answers) ? b.answers.map(a => String(a || '').slice(0, 5000)) : [];
    if (c.type === 'QUESTIONS' && answers.filter(a => a.trim()).length === 0) throw new HttpError(400, 'VALIDATION', 'أجب عن سؤال واحد على الأقل');
    if (c.type !== 'QUESTIONS' && !b.fileId && !b.link) throw new HttpError(400, 'VALIDATION', 'ارفع ملفًا أو أضف رابط المشروع');
    if (b.link) { try { const u = new URL(b.link); if (!/^https?:$/.test(u.protocol)) throw 0; } catch { throw new HttpError(400, 'VALIDATION', 'رابط غير صالح'); } }
    if (b.fileId) { const f = must('files', b.fileId, 'الملف'); if (f.uploadedBy !== ctx.user.id) throw new HttpError(403, 'FORBIDDEN', 'ملف غير مسموح'); }
    return tx(() => {
      let s = db.submissions.find(x => x.contestId === c.id && x.userId === ctx.user.id); // Unique(contestId,userId)
      if (s && s.status === 'REVIEWED') throw new HttpError(409, 'ALREADY_REVIEWED', 'تم تقييم مشاركتك ولا يمكن تعديلها');
      const before = s ? { ...s } : null;
      if (!s) { s = { id: uid('sm_'), contestId: c.id, userId: ctx.user.id, status: 'SUBMITTED', score: null, feedback: '', isWinner: false, createdAt: nowISO() }; db.submissions.push(s); }
      Object.assign(s, { answers, notes: String(b.notes || '').slice(0, 2000), link: b.link || '', fileId: b.fileId || s.fileId || null, updatedAt: nowISO() });
      if (s.fileId) { const f = find('files', s.fileId); f.ownerType = 'submissions'; f.ownerId = s.id; }
      audit(ctx, before ? 'SUBMISSION_UPDATE' : 'SUBMISSION_CREATE', 'submissions', s.id, before, s);
      const points = before ? 0 : award(ctx.user, 'Contest', c.id);
      return { __status: before ? 200 : 201, data: { id: s.id, status: s.status, points } };
    });
  });
  route('GET', '/api/me/payments', authMw, (ctx) => db.payments.filter(p => p.userId === ctx.user.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map(p => ({ id: p.id, txnNo: p.txnNo, amount: p.amount, status: p.status, methodType: p.methodType, packageName: find('packages', p.packageId)?.name, createdAt: p.createdAt, rejectReason: p.rejectReason })));
  function checkPurchasable(ctx, pkg) {
    if (pkg.status !== 'PUBLISHED') throw new HttpError(404, 'NOT_FOUND', 'الباقة غير متاحة');
    const same = Access.activeSubs(ctx.user.id).find(s => s.packageId === pkg.id);
    if (same && !pkg.renewable) throw new HttpError(409, 'NOT_RENEWABLE', 'لديك اشتراك نشط بهذه الباقة وهي غير قابلة للتجديد');
    if (pkg.activation === 'FIXED_DATE' && endOfDay(pkg.endDate) <= new Date()) throw new HttpError(409, 'PACKAGE_PERIOD_ENDED', 'انتهت فترة هذه الباقة');
  }
  route('POST', '/api/me/payments', studentMw, rateMw('pay', 5, 60e3), body([{ key: 'packageId', label: 'الباقة', type: 'text', required: true }, { key: 'methodId', label: 'وسيلة الدفع', type: 'text', required: true }, { key: 'reference', label: 'رقم العملية', type: 'text', max: 80 }, { key: 'proofFileId', label: 'إثبات الدفع', type: 'text' }, { key: 'senderNumber', label: 'رقم المُحوِّل', type: 'text', max: 30 }]), (ctx) => {
    const pkg = must('packages', ctx.data.packageId, 'الباقة'); const m = must('paymentMethods', ctx.data.methodId, 'وسيلة الدفع');
    if (!m.enabled || !['INSTAPAY', 'VODAFONE_CASH'].includes(m.type)) throw new HttpError(400, 'BAD_METHOD', 'وسيلة الدفع غير متاحة للتحويل اليدوي');
    if (!ctx.data.proofFileId && !ctx.data.reference) throw new HttpError(400, 'VALIDATION', 'ارفع صورة إثبات الدفع أو أدخل رقم العملية', { proofFileId: 'مطلوب أحدهما', reference: 'مطلوب أحدهما' });
    checkPurchasable(ctx, pkg);
    if (db.payments.some(p => p.userId === ctx.user.id && p.packageId === pkg.id && p.status === 'PENDING' && p.kind === 'MANUAL')) throw new HttpError(409, 'PENDING_EXISTS', 'لديك طلب تحويل قيد المراجعة لهذه الباقة بالفعل');
    if (ctx.data.proofFileId) { const f = must('files', ctx.data.proofFileId, 'ملف الإثبات'); if (f.uploadedBy !== ctx.user.id || f.purpose !== 'PAYMENT_PROOF') throw new HttpError(403, 'FORBIDDEN', 'ملف إثبات غير صالح'); }
    return tx(() => {
      const p = { id: uid('py_'), txnNo: txnNo(), kind: 'MANUAL', userId: ctx.user.id, packageId: pkg.id, methodId: m.id, methodType: m.type, amount: Number(pkg.price), currency: 'EGP', status: 'PENDING', reference: ctx.data.reference || '', senderNumber: ctx.data.senderNumber || '', proofFileId: ctx.data.proofFileId || null, createdAt: nowISO() };
      db.payments.push(p);
      if (p.proofFileId) { const f = find('files', p.proofFileId); f.ownerType = 'payments'; f.ownerId = p.id; f.visibility = 'protected'; }
      notify(adminIds(), { title: 'طلب دفع جديد', body: `${ctx.user.name} — ${pkg.name} (${fmtMoney(p.amount)}) عبر ${ENUMS.methodType[m.type]}`, link: '#/admin/payments', type: 'PAYMENT' });
      audit(ctx, 'PAYMENT_CREATE', 'payments', p.id, null, p);
      return { __status: 201, data: { id: p.id, txnNo: p.txnNo, status: p.status } };
    });
  });
  route('POST', '/api/me/payments/online', studentMw, rateMw('pay', 5, 60e3), (ctx) => {
    const pkg = must('packages', ctx.body?.packageId, 'الباقة'); const m = must('paymentMethods', ctx.body?.methodId, 'وسيلة الدفع');
    if (!m.enabled || !['PAYMOB', 'FAWRY'].includes(m.type)) throw new HttpError(400, 'BAD_METHOD', 'وسيلة الدفع الإلكتروني غير متاحة');
    if (!m.secrets || !(m.secrets.paymobHmac || m.secrets.fawrySecurityKey)) throw new HttpError(503, 'GATEWAY_NOT_CONFIGURED', 'بوابة الدفع غير مهيأة بعد من الإدارة');
    checkPurchasable(ctx, pkg);
    return tx(() => {
      const p = { id: uid('py_'), txnNo: txnNo(), kind: 'ONLINE', userId: ctx.user.id, packageId: pkg.id, methodId: m.id, methodType: m.type, amount: Number(pkg.price), currency: 'EGP', status: 'PENDING', gatewayOrderId: 'ord_' + uid().slice(0, 12), fawryRef: m.type === 'FAWRY' ? String(Math.floor(1e9 + Math.random() * 9e9)) : null, createdAt: nowISO() };
      db.payments.push(p); audit(ctx, 'PAYMENT_INIT_ONLINE', 'payments', p.id, null, p);
      return { __status: 201, data: { id: p.id, txnNo: p.txnNo, provider: m.type, orderId: p.gatewayOrderId, fawryRef: p.fawryRef, merchantCode: m.merchantCode, amount: p.amount } };
    });
  });
  route('POST', '/api/webhooks/:provider', async (ctx) => {
    const provider = ctx.params.provider.toUpperCase(); const { obj, hmac } = ctx.body || {};
    if (!obj || !hmac) throw new HttpError(400, 'BAD_PAYLOAD', 'Payload غير صالح');
    const p = db.payments.find(x => x.gatewayOrderId === obj.order_id); if (!p) throw new HttpError(404, 'ORDER_NOT_FOUND', 'طلب غير معروف');
    const m = find('paymentMethods', p.methodId); if (!m || m.type !== provider) throw new HttpError(400, 'PROVIDER_MISMATCH', 'مزود غير مطابق');
    const secret = await Crypto.decrypt(SERVER_SECRET, provider === 'PAYMOB' ? m.secrets?.paymobHmac : m.secrets?.fawrySecurityKey);
    const expected = await Crypto.hmac(secret, `${obj.order_id}|${obj.amount_cents}|${obj.success}|${obj.id}`);
    const wctx = { actor: `WEBHOOK:${provider}` };
    if (!Crypto.safeEqual(expected, hmac)) { audit(wctx, 'WEBHOOK_BAD_SIGNATURE', 'payments', p.id); persist(); throw new HttpError(401, 'BAD_SIGNATURE', 'توقيع Webhook غير صالح'); }
    if (obj.amount_cents !== Math.round(p.amount * 100)) throw new HttpError(400, 'AMOUNT_MISMATCH', 'المبلغ غير مطابق');
    return tx(() => {
      p.gatewayRef = obj.id;
      if (obj.success) approvePayment(wctx, p, `WEBHOOK:${provider}`);
      else if (p.status === 'PENDING') { const b = { ...p }; p.status = 'FAILED'; notify([p.userId], { title: 'فشل الدفع', body: `لم تكتمل عملية الدفع للمعاملة ${p.txnNo}. يمكنك المحاولة مرة أخرى.`, type: 'ERROR', link: '#/me/payments' }); audit(wctx, 'PAYMENT_FAILED', 'payments', p.id, b, p); }
      return { received: true, status: p.status };
    });
  });
  route('GET', '/api/me/notifications', authMw, (ctx) => db.notifications.filter(n => n.userId === ctx.user.id).slice(0, 100));
  route('POST', '/api/me/notifications/read', authMw, (ctx) => { db.notifications.forEach(n => { if (n.userId === ctx.user.id && (ctx.body?.all || n.id === ctx.body?.id)) n.read = true; }); persist(); return true; });
  const REVIEW_FIELDS = RESOURCES.reviews.fields.filter(f => ['displayName', 'rating', 'comment', 'photoFileId'].includes(f.key));
  route('GET', '/api/me/reviews', studentMw, (ctx) => db.reviews.filter(r => r.userId === ctx.user.id).map(r => ({ ...r, allowEdit: !!db.settings.reviewsAllowEdit })));
  route('POST', '/api/me/reviews', studentMw, rateMw('review', 3, 60e3), body(REVIEW_FIELDS, { isCreate: true }), (ctx) => {
    const mine = db.reviews.filter(r => r.userId === ctx.user.id).length;
    if (mine >= Number(db.settings.reviewsMaxPerStudent || 1)) throw new HttpError(409, 'LIMIT', 'لقد أرسلت الحد الأقصى من الآراء المسموح به');
    if (ctx.data.photoFileId) { const f = must('files', ctx.data.photoFileId); if (f.uploadedBy !== ctx.user.id) throw new HttpError(403, 'FORBIDDEN', 'ملف غير مسموح'); f.visibility = 'public'; }
    return tx(() => { const r = { id: uid('rv_'), userId: ctx.user.id, ...ctx.data, status: 'PENDING', featured: false, order: db.reviews.length, createdAt: nowISO(), updatedAt: nowISO() }; db.reviews.push(r); r.points = award(ctx.user, 'Review', r.id); notify(adminIds(), { title: 'رأي جديد بانتظار المراجعة', body: `${ctx.user.name}: ${'★'.repeat(r.rating)}`, link: '#/admin/reviews' }); audit(ctx, 'REVIEW_CREATE', 'reviews', r.id, null, r); return { __status: 201, data: r }; });
  });
  route('PATCH', '/api/me/reviews/:id', studentMw, body(REVIEW_FIELDS, { partial: true }), (ctx) => {
    const r = must('reviews', ctx.params.id, 'الرأي');
    if (r.userId !== ctx.user.id) throw new HttpError(403, 'FORBIDDEN', 'لا يمكنك تعديل رأي طالب آخر'); // منع IDOR
    if (!db.settings.reviewsAllowEdit) throw new HttpError(403, 'EDIT_DISABLED', 'تعديل الآراء غير مسموح حاليًا');
    return tx(() => { const b = { ...r }; Object.assign(r, ctx.data, { status: 'PENDING', updatedAt: nowISO() }); audit(ctx, 'REVIEW_UPDATE', 'reviews', r.id, b, r); return r; });
  });

  /* =============================== ADMIN =============================== */
  const COMPUTED = {
    students: (r) => ({ _activePackages: Access.activeSubs(r.id).map(s => find('packages', s.packageId)?.name).filter(Boolean).join('، ') || '—' }),
    lectures: (r) => ({ _when: r.startAt, _live: lectureState(r), _courseTitle: find('courses', r.courseId)?.title }),
    contests: (r) => ({ _subs: db.submissions.filter(s => s.contestId === r.id).length }),
    albums: (r) => ({ _count: db.photos.filter(p => p.albumId === r.id).length }),
    reviews: (r) => { const u = find('users', r.userId); return { _student: u ? `${u.name}` : 'طالب محذوف' }; },
    payments: (r) => { const u = find('users', r.userId); return { _student: u ? `${u.name} · ${u.email}` : 'طالب محذوف', _studentName: u?.name || '' }; },
  };
  const def = (name) => { const d = RESOURCES[name]; if (!d) throw new HttpError(404, 'UNKNOWN_RESOURCE', 'مورد غير معروف'); return d; };
  const rowsOf = (d) => db[d.table].filter(r => !d.where || Object.entries(d.where).every(([k, v]) => r[k] === v));
  function hydrate(name, row) {
    const d = def(name); const o = { ...row }; delete o.passwordHash; delete o.salt; delete o.secrets;
    d.fields.forEach(f => {
      if (f.join) o[f.key] = joinIds(f.join.table, f.join.self, row.id, f.join.other, f.join.extra);
      if (f.type === 'secret') { o[f.key] = ''; o['_set_' + f.key] = !!row.secrets?.[f.key]; }
    });
    return Object.assign(o, COMPUTED[name]?.(row) || {});
  }
  const sortRows = (rows, orderBy = '-createdAt') => { const desc = orderBy.startsWith('-'); const k = orderBy.replace('-', ''); return rows.sort((a, b) => { const x = a[k] ?? '', y = b[k] ?? ''; const c = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y)); return desc ? -c : c; }); };

  const HOOKS = {
    students: {
      async beforeSave(ctx, row, data, isCreate) {
        row.role = 'STUDENT';
        if (data.email && db.users.some(u => u.email === data.email && u.id !== row.id)) throw new HttpError(409, 'EMAIL_TAKEN', 'البريد مستخدم', { email: 'البريد مسجل لحساب آخر' });
        if (data.username) { row.username = normU(data.username); if (db.users.some(u => u.id !== row.id && normU(u.username) === row.username)) throw new HttpError(409, 'USERNAME_TAKEN', 'اسم المستخدم محجوز', { username: 'محجوز' }); }
        if (data.password) { const { hash, salt } = await Crypto.hashPassword(data.password); row.passwordHash = hash; row.salt = salt; }
        delete row.password;
      },
      beforeDelete(ctx, row) { db.subscriptions = db.subscriptions.filter(s => s.userId !== row.id); db.submissions = db.submissions.filter(s => s.userId !== row.id); db.reviews = db.reviews.filter(s => s.userId !== row.id); db.notifications = db.notifications.filter(s => s.userId !== row.id); db.sessions = db.sessions.filter(s => s.userId !== row.id); },
      impact: (row) => [['اشتراكات', db.subscriptions.filter(s => s.userId === row.id).length], ['مشاركات مسابقات', db.submissions.filter(s => s.userId === row.id).length], ['آراء', db.reviews.filter(s => s.userId === row.id).length], ['معاملات دفع (ستبقى في السجل المالي)', db.payments.filter(s => s.userId === row.id).length]],
    },
    packages: {
      beforeSave(ctx, row) {
        if (row.durationType === 'CUSTOM' && !row.endDate) throw new HttpError(400, 'VALIDATION', 'حدد تاريخ النهاية للمدة المخصصة', { endDate: 'مطلوب' });
        if (row.activation === 'FIXED_DATE') { if (!row.startDate || !row.endDate) throw new HttpError(400, 'VALIDATION', 'التاريخ الثابت يتطلب بداية ونهاية', { startDate: 'مطلوب', endDate: 'مطلوب' }); if (row.endDate < row.startDate) throw new HttpError(400, 'VALIDATION', 'النهاية قبل البداية', { endDate: 'يجب أن يكون بعد البداية' }); }
        if (row.activation === 'START_DATE' && !row.startDate) throw new HttpError(400, 'VALIDATION', 'حدد تاريخ البداية', { startDate: 'مطلوب' });
      },
      impact: (row) => [['اشتراكات نشطة ستفقد الوصول', db.subscriptions.filter(s => s.packageId === row.id && s.status === 'ACTIVE').length], ['روابط كورسات/محاضرات/فيديوهات/مسابقات', ['packageCourseAccess', 'packageLectureAccess', 'packageVideoAccess', 'packageContestAccess'].reduce((a, t) => a + db[t].filter(x => x.packageId === row.id).length, 0)], ['معاملات دفع (تبقى في السجل)', db.payments.filter(p => p.packageId === row.id).length]],
      beforeDelete(ctx, row) { db.subscriptions.filter(s => s.packageId === row.id && s.status === 'ACTIVE').forEach(s => { s.status = 'CANCELLED'; s.endedAt = nowISO(); }); },
    },
    courses: {
      impact: (row) => [['محاضرات مرتبطة', db.lectures.filter(l => l.courseId === row.id).length], ['فيديوهات مرتبطة', db.videos.filter(v => v.courseId === row.id).length], ['مجموعات فيديو', db.videoGroups.filter(v => v.courseId === row.id).length]],
      blockDelete: (row) => (db.lectures.some(l => l.courseId === row.id) || db.videos.some(v => v.courseId === row.id)) ? 'لا يمكن حذف كورس مرتبط بمحاضرات أو فيديوهات. انقلها لكورس آخر أو احذفها أولًا.' : null,
      beforeDelete(ctx, row) { db.videoGroups = db.videoGroups.filter(g => g.courseId !== row.id); },
    },
    lectures: {
      beforeSave(ctx, row, data, isCreate, before) {
        if (!find('courses', row.courseId)) throw new HttpError(400, 'VALIDATION', 'الكورس غير موجود', { courseId: 'غير موجود' });
        if (row.endTime <= row.startTime) throw new HttpError(400, 'VALIDATION', 'وقت النهاية يجب أن يكون بعد البداية', { endTime: 'بعد وقت البداية' });
        row.timezone = row.timezone || CONFIG.DEFAULT_TZ;
        row.startAt = zonedToUtcISO(row.date, row.startTime, row.timezone); row.endAt = zonedToUtcISO(row.date, row.endTime, row.timezone);
        if (!isCreate && before && before.startAt !== row.startAt && row.status === 'AUTO' && new Date(before.startAt) > new Date()) { row.postponedFrom = before.startAt; row.status = 'POSTPONED'; }
      },
      afterSave(ctx, row, isCreate, before) {
        if (isCreate) { const ids = affectedStudentsOfLecture(row); notify(ids, { title: 'محاضرة جديدة', body: `${row.title} — ${fmtDateTime(row.startAt, row.timezone)}`, link: '#/me/lectures', type: 'LECTURE' }); return; }
        if (before && (before.startAt !== row.startAt || before.status !== row.status)) {
          const msg = row.status === 'CANCELLED' ? `تم إلغاء محاضرة «${row.title}».` : `تم تعديل موعد «${row.title}» إلى ${fmtDateTime(row.startAt, row.timezone)}.`;
          notify(affectedStudentsOfLecture(row), { title: row.status === 'CANCELLED' ? 'إلغاء محاضرة' : 'تغيير موعد محاضرة', body: msg, link: '#/me/lectures', type: 'LECTURE' });
        }
      },
      impact: (row) => [['فيديوهات مرتبطة (سيُفك الربط)', db.videos.filter(v => v.lectureId === row.id).length], ['طلاب متأثرون', affectedStudentsOfLecture(row).length]],
      beforeDelete(ctx, row) { db.videos.forEach(v => { if (v.lectureId === row.id) v.lectureId = null; }); },
    },
    videos: {
      beforeSave(ctx, row) {
        if (!find('courses', row.courseId)) throw new HttpError(400, 'VALIDATION', 'الكورس غير موجود', { courseId: 'غير موجود' });
        if (row.lectureId && find('lectures', row.lectureId)?.courseId !== row.courseId) throw new HttpError(400, 'VALIDATION', 'المحاضرة يجب أن تتبع نفس الكورس', { lectureId: 'لا تتبع الكورس المحدد' });
        if (row.groupId && find('videoGroups', row.groupId)?.courseId !== row.courseId) throw new HttpError(400, 'VALIDATION', 'المجموعة يجب أن تتبع نفس الكورس', { groupId: 'لا تتبع الكورس المحدد' });
      },
      impact: (row) => [['ملفات مرفقة ستُحذف', db.videoAttachments.filter(a => a.videoId === row.id).length + (row.videoFileId ? 1 : 0)], ['باقات مرتبطة', db.packageVideoAccess.filter(a => a.videoId === row.id).length]],
    },
    videoGroups: {
      impact: (row) => [['فيديوهات (ستبقى بدون مجموعة)', db.videos.filter(v => v.groupId === row.id).length]],
      beforeDelete(ctx, row) { db.videos.forEach(v => { if (v.groupId === row.id) v.groupId = null; }); },
    },
    contests: {
      beforeSave(ctx, row) { if (new Date(row.endAt) <= new Date(row.startAt)) throw new HttpError(400, 'VALIDATION', 'النهاية يجب أن تكون بعد البداية', { endAt: 'بعد البداية' }); },
      impact: (row) => [['مشاركات ستُحذف', db.submissions.filter(s => s.contestId === row.id).length]],
      beforeDelete(ctx, row) { db.submissions = db.submissions.filter(s => s.contestId !== row.id); },
    },
    albums: {
      impact: (row) => [['صور داخل المجموعة', db.photos.filter(p => p.albumId === row.id).length]],
      beforeDelete(ctx, row) {
        const photos = db.photos.filter(p => p.albumId === row.id); if (!photos.length) return;
        const mode = ctx.query.photos;
        if (mode === 'move') { const t = must('albums', ctx.query.target, 'المجموعة الهدف'); if (t.id === row.id) throw new HttpError(400, 'VALIDATION', 'اختر مجموعة مختلفة'); photos.forEach(p => p.albumId = t.id); }
        else if (mode === 'delete') { db.photos = db.photos.filter(p => p.albumId !== row.id); photos.forEach(p => { const f = find('files', p.fileId); if (f) { BlobStore.del(f.key); db.files = db.files.filter(x => x.id !== f.id); } }); }
        else throw new HttpError(400, 'CHOOSE_MODE', 'حدد ماذا تريد أن تفعل بالصور: نقلها أو حذفها');
      },
    },
    payments: {
      blockDelete: (row) => row.status === 'APPROVED' ? 'لا يمكن حذف معاملة مقبولة من السجل المالي' : null,
      impact: () => [],
    },
    paymentMethods: {
      async beforeSave(ctx, row, data) {
        row.secrets = row.secrets || {};
        for (const f of RESOURCES.paymentMethods.fields.filter(f => f.type === 'secret')) { if (data[f.key]) row.secrets[f.key] = await Crypto.encrypt(SERVER_SECRET, data[f.key]); delete row[f.key]; }
      },
      impact: (row) => [['معاملات استخدمت الوسيلة (تبقى في السجل)', db.payments.filter(p => p.methodId === row.id).length]],
    },
    broadcasts: {
      beforeSave(ctx, row, data, isCreate) {
        if (!isCreate) return;
        let ids = [];
        const students = db.users.filter(u => u.role === 'STUDENT' && u.status === 'ACTIVE');
        if (row.audience === 'ALL') ids = students.map(u => u.id);
        else if (row.audience === 'ACTIVE') ids = students.filter(u => Access.activeSubs(u.id).length).map(u => u.id);
        else if (row.audience === 'PACKAGE') { if (!row.packageId) throw new HttpError(400, 'VALIDATION', 'اختر الباقة', { packageId: 'مطلوب' }); ids = students.filter(u => Access.activeSubs(u.id).some(s => s.packageId === row.packageId)).map(u => u.id); }
        else if (row.audience === 'USERS') { ids = (data.userIds || []).filter(id => find('users', id)); if (!ids.length) throw new HttpError(400, 'VALIDATION', 'اختر طالبًا واحدًا على الأقل', { userIds: 'مطلوب' }); }
        row.userIds = ids; row.recipients = notify(ids, { title: row.title, body: row.body, link: row.link, type: 'BROADCAST', broadcastId: row.id });
      },
      afterSave(ctx, row, isCreate) { if (!isCreate) db.notifications.forEach(n => { if (n.broadcastId === row.id) { n.title = row.title; n.body = row.body; n.link = row.link; } }); },
      impact: (row) => [['إشعارات مُرسلة ستُسحب من الطلاب', db.notifications.filter(n => n.broadcastId === row.id).length]],
      beforeDelete(ctx, row) { db.notifications = db.notifications.filter(n => n.broadcastId !== row.id); },
    },
    guideQuestions: {
      afterSave(ctx, row, isCreate, before) { if (!isCreate && row.reply && row.reply !== before?.reply) { row.status = 'ANSWERED'; if (row.userId) notify([row.userId], { title: 'المدرب رد على سؤالك 💬', body: `«${row.text.slice(0, 60)}» — ${row.reply}`, link: '#/me/notifications', type: 'INFO' }); persist(); } },
    },
    reviews: { impact: () => [] },
  };

  route('GET', '/api/admin/options/:res', adminMw, (ctx) => { const d = def(ctx.params.res); const lk = REL_LABEL[ctx.params.res] || 'title'; return sortRows(rowsOf(d).slice(), d.orderBy || 'createdAt').map(r => ({ id: r.id, label: r[lk] || r.name || r.title, courseId: r.courseId })); });
  route('GET', '/api/admin/r/:res', adminMw, (ctx) => {
    const name = ctx.params.res; const d = def(name); const q = (ctx.query.q || '').trim().toLowerCase();
    let rows = rowsOf(d).map(r => hydrate(name, r));
    d.fields.filter(f => f.filter).forEach(f => { const fk = f.filterKey || f.key; const v = ctx.query[fk]; if (v) rows = rows.filter(r => String(f.filterKey ? r[f.key] : r[f.key]) === v); });
    if (q) rows = rows.filter(r => (d.search || []).some(k => String(r[k] ?? '').toLowerCase().includes(q)));
    rows = sortRows(rows, ctx.query.sort || d.orderBy);
    const limit = Math.min(100, Math.max(1, +ctx.query.limit || 10)); const total = rows.length; const pages = Math.max(1, Math.ceil(total / limit)); const page = Math.min(pages, Math.max(1, +ctx.query.page || 1));
    return { items: rows.slice((page - 1) * limit, page * limit), total, page, pages, limit };
  });
  route('GET', '/api/admin/r/:res/:id', adminMw, (ctx) => { const d = def(ctx.params.res); const r = rowsOf(d).find(x => x.id === ctx.params.id); if (!r) throw new HttpError(404, 'NOT_FOUND', 'العنصر غير موجود'); return hydrate(ctx.params.res, r); });
  async function saveRow(ctx, name, existing) {
    const d = def(name); const isCreate = !existing;
    if (isCreate && d.noCreate) throw new HttpError(405, 'NOT_ALLOWED', 'الإنشاء غير متاح لهذا المورد');
    if (!isCreate && d.noEdit) throw new HttpError(405, 'NOT_ALLOWED', 'التعديل غير متاح لهذا المورد');
    const v = validate(d.fields, ctx.body || {}, { isCreate, partial: !isCreate });
    if (!v.ok) throw new HttpError(400, 'VALIDATION', 'تحقق من البيانات المدخلة', v.errors);
    return tx(async () => {
      const before = existing ? hydrate(name, existing) : null;
      const row = existing || { id: uid(name.slice(0, 2) + '_'), createdAt: nowISO() };
      const data = v.data;
      d.fields.forEach(f => {
        if (!(f.key in data) || f.type === 'computed') return;
        if (f.join) return;
        if (f.type === 'secret') return;
        if (f.createOnly && !isCreate) return;
        row[f.key] = data[f.key];
      });
      if (isCreate) d.fields.forEach(f => { if (row[f.key] === undefined && f.default !== undefined && !f.join) row[f.key] = f.default; });
      if (d.where) Object.assign(row, d.where);
      row.updatedAt = nowISO();
      await HOOKS[name]?.beforeSave?.(ctx, row, data, isCreate, before);
      // التحقق من وجود العلاقات
      for (const f of d.fields) {
        if (f.type === 'rel' && row[f.key] && !rowsOf(def(f.rel)).some(x => x.id === row[f.key])) throw new HttpError(400, 'VALIDATION', `${f.label}: عنصر غير موجود`, { [f.key]: 'غير موجود' });
        if (f.type === 'multirel' && Array.isArray(data[f.key])) { const pool = new Set(rowsOf(def(f.rel)).map(x => x.id)); const bad = data[f.key].find(id => !pool.has(id)); if (bad) throw new HttpError(400, 'VALIDATION', `${f.label}: عنصر غير موجود`, { [f.key]: 'عنصر غير موجود' }); }
      }
      if (isCreate) db[d.table].push(row);
      for (const f of d.fields) {
        if (f.join && f.key in data) syncJoin(f.join, row.id, data[f.key]);
        if (['image', 'video'].includes(f.type) && data[f.key]) attachFiles(name, row.id, f, data[f.key]);
        if (['files', 'images'].includes(f.type) && data[f.key]) attachFiles(name, row.id, f, data[f.key]);
        if (f.stored && f.key in data && !f.join) row[f.key] = data[f.key];
      }
      await HOOKS[name]?.afterSave?.(ctx, row, isCreate, before);
      const after = hydrate(name, row);
      audit(ctx, isCreate ? 'CREATE' : 'UPDATE', name, row.id, before, after);
      return { __status: isCreate ? 201 : 200, data: after };
    });
  }
  route('POST', '/api/admin/r/:res', adminMw, (ctx) => saveRow(ctx, ctx.params.res, null));
  route('PATCH', '/api/admin/r/:res/:id', adminMw, (ctx) => { const d = def(ctx.params.res); const r = rowsOf(d).find(x => x.id === ctx.params.id); if (!r) throw new HttpError(404, 'NOT_FOUND', 'العنصر غير موجود'); return saveRow(ctx, ctx.params.res, r); });
  route('GET', '/api/admin/r/:res/:id/impact', adminMw, (ctx) => {
    const name = ctx.params.res; const d = def(name); const r = rowsOf(d).find(x => x.id === ctx.params.id); if (!r) throw new HttpError(404, 'NOT_FOUND', 'العنصر غير موجود');
    return { items: (HOOKS[name]?.impact?.(r) || []).map(([label, count]) => ({ label, count })), blocked: HOOKS[name]?.blockDelete?.(r) || null };
  });
  route('DELETE', '/api/admin/r/:res/:id', adminMw, (ctx) => {
    const name = ctx.params.res; const d = def(name); const r = rowsOf(d).find(x => x.id === ctx.params.id); if (!r) throw new HttpError(404, 'NOT_FOUND', 'العنصر غير موجود');
    const block = HOOKS[name]?.blockDelete?.(r); if (block) throw new HttpError(409, 'DELETE_BLOCKED', block);
    return tx(() => {
      const before = hydrate(name, r);
      HOOKS[name]?.beforeDelete?.(ctx, r);
      d.fields.filter(f => f.join).forEach(f => { db[f.join.table] = db[f.join.table].filter(x => x[f.join.self] !== r.id); });
      // إزالة أي صفوف ربط تشير للعنصر من الجهة الأخرى
      TABLES.filter(t => /Access|Files|Attachments/.test(t)).forEach(t => { db[t] = db[t].filter(x => !Object.values(x).includes(r.id)); });
      db.files.filter(f => f.ownerType === name && f.ownerId === r.id).forEach(f => { BlobStore.del(f.key); db.files = db.files.filter(x => x.id !== f.id); });
      db[d.table] = db[d.table].filter(x => x.id !== r.id);
      audit(ctx, 'DELETE', name, r.id, before, null);
      return true;
    });
  });
  route('POST', '/api/admin/r/:res/reorder', adminMw, (ctx) => { const d = def(ctx.params.res); const ids = ctx.body?.ids || []; return tx(() => { ids.forEach((id, i) => { const r = rowsOf(d).find(x => x.id === id); if (r) r.order = i; }); audit(ctx, 'REORDER', ctx.params.res, null, null, { ids }); return true; }); });

  route('POST', '/api/admin/r/:res/:id/move', adminMw, (ctx) => {
    const d = def(ctx.params.res); const rows = sortRows(rowsOf(d).slice(), 'order'); const i = rows.findIndex(r => r.id === ctx.params.id); if (i < 0) throw new HttpError(404, 'NOT_FOUND', 'العنصر غير موجود');
    const j = i + (ctx.body?.dir < 0 ? -1 : 1); if (j < 0 || j >= rows.length) return true;
    return tx(() => { rows.forEach((r, k) => r.order = k); [rows[i].order, rows[j].order] = [rows[j].order, rows[i].order]; audit(ctx, 'REORDER', ctx.params.res, ctx.params.id); return true; });
  });
  // Dashboard
  route('GET', '/api/admin/dashboard', adminMw, () => {
    const approved = db.payments.filter(p => p.status === 'APPROVED'); const now = new Date();
    const months = Array.from({ length: 6 }, (_, i) => { const d = new Date(now.getFullYear(), now.getMonth() - 5 + i, 1); return { key: `${d.getFullYear()}-${d.getMonth()}`, label: new Intl.DateTimeFormat('ar-EG', { month: 'short' }).format(d), total: 0 }; });
    approved.forEach(p => { const d = new Date(p.reviewedAt || p.createdAt); const m = months.find(x => x.key === `${d.getFullYear()}-${d.getMonth()}`); if (m) m.total += p.amount; });
    const activeSubs = db.subscriptions.filter(s => s.status === 'ACTIVE' && new Date(s.endAt) > now && new Date(s.startAt) <= now);
    const thisMonth = months[5].total;
    return {
      kpis: { revenue: approved.reduce((a, p) => a + p.amount, 0), revenueMonth: thisMonth, activeSubs: activeSubs.length, pending: db.payments.filter(p => p.status === 'PENDING').length, upcoming: db.lectures.filter(l => ['UPCOMING', 'POSTPONED', 'LIVE'].includes(lectureState(l))).length, participations: db.submissions.length, students: db.users.filter(u => u.role === 'STUDENT').length, pendingReviews: db.reviews.filter(r => r.status === 'PENDING').length, courses: db.courses.length, expiringSoon: activeSubs.filter(s => new Date(s.endAt) - now < 7 * 864e5).length },
      months, byPackage: db.packages.map(p => ({ name: p.name, count: activeSubs.filter(s => s.packageId === p.id).length })),
      pendingPayments: db.payments.filter(p => p.status === 'PENDING').sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 5).map(p => hydrate('payments', p)),
      upcomingLectures: db.lectures.filter(l => ['UPCOMING', 'POSTPONED', 'LIVE'].includes(lectureState(l))).sort((a, b) => a.startAt.localeCompare(b.startAt)).slice(0, 5).map(l => ({ ...pubLecture(l) })),
      recentAudit: db.auditLogs.slice(0, 8),
    };
  });
  route('GET', '/api/admin/badges', adminMw, () => ({ payments: db.payments.filter(p => p.status === 'PENDING').length, reviews: db.reviews.filter(r => r.status === 'PENDING').length }));

  // Payments actions
  route('GET', '/api/admin/payments/:id/details', adminMw, async (ctx) => {
    const p = must('payments', ctx.params.id, 'المعاملة'); const u = find('users', p.userId);
    return { ...hydrate('payments', p), user: publicUser(u), package: find('packages', p.packageId) ? pubPackage(find('packages', p.packageId)) : null, method: find('paymentMethods', p.methodId)?.name, proof: p.proofFileId ? await fileInfo(p.proofFileId, ctx.user) : null, trail: db.auditLogs.filter(a => a.entityId === p.id) };
  });
  route('POST', '/api/admin/payments/:id/approve', adminMw, (ctx) => { const p = must('payments', ctx.params.id, 'المعاملة'); if (p.status !== 'PENDING') throw new HttpError(409, 'INVALID_STATE', 'المعاملة ليست قيد المراجعة'); return tx(() => hydrate('payments', approvePayment(ctx, p, ctx.user.name))); });
  route('POST', '/api/admin/payments/:id/reject', adminMw, (ctx) => {
    const p = must('payments', ctx.params.id, 'المعاملة'); if (p.status !== 'PENDING') throw new HttpError(409, 'INVALID_STATE', 'المعاملة ليست قيد المراجعة');
    return tx(() => { const b = { ...p }; p.status = 'REJECTED'; p.rejectReason = String(ctx.body?.reason || '').slice(0, 500); p.reviewedAt = nowISO(); p.reviewedBy = ctx.user.name; notify([p.userId], { title: 'تم رفض طلب الدفع', body: `المعاملة ${p.txnNo}${p.rejectReason ? ' — السبب: ' + p.rejectReason : ''}. يمكنك إعادة المحاولة.`, link: '#/me/payments', type: 'ERROR' }); audit(ctx, 'PAYMENT_REJECT', 'payments', p.id, b, p); return hydrate('payments', p); });
  });
  route('GET', '/api/admin/payments/export', adminMw, (ctx) => {
    let rows = db.payments.map(p => hydrate('payments', p)); if (ctx.query.status) rows = rows.filter(r => r.status === ctx.query.status); if (ctx.query.methodType) rows = rows.filter(r => r.methodType === ctx.query.methodType);
    const q = (ctx.query.q || '').toLowerCase(); if (q) rows = rows.filter(r => [r.txnNo, r.reference, r._student].some(x => String(x || '').toLowerCase().includes(q)));
    const cell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const head = ['رقم المعاملة', 'التاريخ', 'الطالب', 'الباقة', 'الوسيلة', 'المبلغ', 'الحالة', 'رقم العملية', 'مرجع البوابة'];
    const lines = sortRows(rows, '-createdAt').map(r => [r.txnNo, r.createdAt, r._student, find('packages', r.packageId)?.name || '', ENUMS.methodType[r.methodType], r.amount, ENUMS.payStatus[r.status], r.reference || '', r.gatewayRef || ''].map(cell).join(','));
    audit(ctx, 'PAYMENTS_EXPORT', 'payments', null, null, { count: lines.length }); persist();
    return '\uFEFF' + [head.map(cell).join(','), ...lines].join('\n');
  });

  // Students extras
  route('GET', '/api/admin/students/:id/details', adminMw, (ctx) => {
    const __pts = totals('all').get(ctx.params.id) || 0;
    const u = must('users', ctx.params.id, 'الطالب');
    return { points: __pts, streak: streakOf(u.id), user: publicUser(u), subscriptions: db.subscriptions.filter(s => s.userId === u.id).sort((a, b) => b.endAt.localeCompare(a.endAt)).map(s => ({ ...s, packageName: find('packages', s.packageId)?.name || 'محذوفة' })), payments: db.payments.filter(p => p.userId === u.id).map(p => ({ ...p, packageName: find('packages', p.packageId)?.name })), submissions: db.submissions.filter(s => s.userId === u.id).length };
  });
  route('POST', '/api/admin/students/:id/grant', adminMw, (ctx) => { const u = must('users', ctx.params.id, 'الطالب'); const pkg = must('packages', ctx.body?.packageId, 'الباقة'); return tx(() => { const s = grantSubscription(ctx, u.id, pkg, { source: 'MANUAL' }); notify([u.id], { title: 'تم تفعيل اشتراك', body: `تم تفعيل باقة ${pkg.name} لك من الإدارة حتى ${fmtDate(s.endAt)}.`, link: '#/me', type: 'SUCCESS' }); return s; }); });
  route('POST', '/api/admin/subscriptions/:id/revoke', adminMw, (ctx) => { const s = must('subscriptions', ctx.params.id, 'الاشتراك'); return tx(() => { const b = { ...s }; s.status = 'CANCELLED'; s.endedAt = nowISO(); audit(ctx, 'SUBSCRIPTION_REVOKE', 'subscriptions', s.id, b, s); return s; }); });

  // Lectures actions
  route('POST', '/api/admin/lectures/:id/postpone', adminMw, body([{ key: 'date', label: 'التاريخ', type: 'date', required: true }, { key: 'startTime', label: 'البداية', type: 'time', required: true }, { key: 'endTime', label: 'النهاية', type: 'time', required: true }, { key: 'note', label: 'ملاحظة', type: 'text', max: 300 }]), (ctx) => {
    const l = must('lectures', ctx.params.id, 'المحاضرة'); if (ctx.data.endTime <= ctx.data.startTime) throw new HttpError(400, 'VALIDATION', 'وقت النهاية بعد البداية', { endTime: 'بعد البداية' });
    return tx(() => { const b = { ...l }; l.postponedFrom = l.startAt; Object.assign(l, { date: ctx.data.date, startTime: ctx.data.startTime, endTime: ctx.data.endTime, status: 'POSTPONED', updatedAt: nowISO() }); l.startAt = zonedToUtcISO(l.date, l.startTime, l.timezone); l.endAt = zonedToUtcISO(l.date, l.endTime, l.timezone);
      const n = notify(affectedStudentsOfLecture(l), { title: 'تأجيل محاضرة', body: `تم تأجيل «${l.title}» إلى ${fmtDateTime(l.startAt, l.timezone)}.${ctx.data.note ? ' ' + ctx.data.note : ''}`, link: '#/me/lectures', type: 'LECTURE' });
      audit(ctx, 'LECTURE_POSTPONE', 'lectures', l.id, b, l); return { notified: n }; });
  });
  route('POST', '/api/admin/lectures/:id/cancel', adminMw, (ctx) => { const l = must('lectures', ctx.params.id, 'المحاضرة'); return tx(() => { const b = { ...l }; l.status = 'CANCELLED'; const n = notify(affectedStudentsOfLecture(l), { title: 'إلغاء محاضرة', body: `تم إلغاء «${l.title}» المقررة ${fmtDateTime(l.startAt, l.timezone)}.${ctx.body?.note ? ' ' + ctx.body.note : ''}`, link: '#/me/lectures', type: 'LECTURE' }); audit(ctx, 'LECTURE_CANCEL', 'lectures', l.id, b, l); return { notified: n }; }); });

  // Contests results
  route('GET', '/api/admin/contests/:id/submissions', adminMw, async (ctx) => {
    const c = must('contests', ctx.params.id, 'المسابقة');
    const subs = await Promise.all(db.submissions.filter(s => s.contestId === c.id).sort((a, b) => (b.score ?? -1) - (a.score ?? -1)).map(async s => ({ ...s, student: publicUser(find('users', s.userId)), file: s.fileId ? await fileInfo(s.fileId, ctx.user) : null })));
    return { contest: hydrate('contests', c), submissions: subs };
  });
  route('POST', '/api/admin/submissions/:id/review', adminMw, (ctx) => {
    const s = must('submissions', ctx.params.id, 'المشاركة'); const c = must('contests', s.contestId);
    const score = Number(ctx.body?.score); if (!Number.isFinite(score) || score < 0 || score > (c.maxScore || 100)) throw new HttpError(400, 'VALIDATION', `الدرجة بين 0 و ${c.maxScore || 100}`);
    return tx(() => { const b = { ...s }; Object.assign(s, { score, feedback: String(ctx.body?.feedback || '').slice(0, 2000), status: 'REVIEWED', reviewedAt: nowISO() }); audit(ctx, 'SUBMISSION_REVIEW', 'submissions', s.id, b, s); return s; });
  });
  route('POST', '/api/admin/contests/:id/winners', adminMw, (ctx) => { const c = must('contests', ctx.params.id, 'المسابقة'); const ids = new Set(ctx.body?.ids || []); return tx(() => { db.submissions.filter(s => s.contestId === c.id).forEach(s => { s.isWinner = ids.has(s.id); const wu = find('users', s.userId); if (s.isWinner) award(wu, 'Winner', c.id); else if (wu) revokePoints(wu, 'Winner', c.id); }); audit(ctx, 'CONTEST_WINNERS', 'contests', c.id, null, { winners: [...ids] }); return true; }); });
  route('POST', '/api/admin/contests/:id/publish', adminMw, (ctx) => {
    const c = must('contests', ctx.params.id, 'المسابقة'); const subs = db.submissions.filter(s => s.contestId === c.id);
    if (subs.some(s => s.status !== 'REVIEWED')) throw new HttpError(409, 'UNREVIEWED', 'قيّم جميع المشاركات قبل إعلان النتائج');
    return tx(() => { const b = { ...c }; c.status = 'RESULTS'; c.resultsAt = nowISO(); notify(subs.map(s => s.userId), { title: `نتائج ${c.title}`, body: 'تم إعلان النتائج! اطّلع على ترتيبك ودرجتك.', link: `#/me/contests/${c.id}`, type: 'CONTEST' }); audit(ctx, 'CONTEST_PUBLISH', 'contests', c.id, b, c); return true; });
  });
  route('POST', '/api/admin/contests/:id/achievements', adminMw, (ctx) => {
    const c = must('contests', ctx.params.id, 'المسابقة'); const fileIds = ctx.body?.fileIds || []; if (!fileIds.length) throw new HttpError(400, 'VALIDATION', 'ارفع صورة واحدة على الأقل');
    return tx(() => { let a = achievementsAlbum(); if (!a) { a = { id: uid('al_'), title: 'إنجازات الطلاب', description: 'الفائزون في مسابقات قفزة', visible: true, order: 99, system: 'ACHIEVEMENTS', createdAt: nowISO() }; db.albums.push(a); }
      fileIds.forEach((fid, i) => { const f = must('files', fid, 'الملف'); f.ownerType = 'photos'; f.visibility = 'public'; db.photos.push({ id: uid('ph_'), albumId: a.id, fileId: fid, title: ctx.body?.caption || `الفائزون — ${c.title}`, description: c.title, contestId: c.id, order: db.photos.filter(p => p.albumId === a.id).length + i, createdAt: nowISO() }); });
      audit(ctx, 'ACHIEVEMENTS_ADD', 'contests', c.id, null, { count: fileIds.length }); return { albumId: a.id }; });
  });

  // Photos
  route('GET', '/api/admin/albums/:id/photos', adminMw, (ctx) => { const a = must('albums', ctx.params.id, 'المجموعة'); return { album: hydrate('albums', a), photos: db.photos.filter(p => p.albumId === a.id).sort((x, y) => x.order - y.order) }; });
  route('POST', '/api/admin/albums/:id/photos', adminMw, (ctx) => { const a = must('albums', ctx.params.id, 'المجموعة'); const ids = ctx.body?.fileIds || []; if (!ids.length) throw new HttpError(400, 'VALIDATION', 'لا توجد صور'); return tx(() => { const base = db.photos.filter(p => p.albumId === a.id).length; const out = ids.map((fid, i) => { const f = must('files', fid, 'الملف'); if (!f.mimeType.startsWith('image/')) throw new HttpError(400, 'VALIDATION', 'الملف ليس صورة'); f.ownerType = 'photos'; f.visibility = 'public'; const p = { id: uid('ph_'), albumId: a.id, fileId: fid, title: '', description: '', order: base + i, createdAt: nowISO() }; db.photos.push(p); return p; }); audit(ctx, 'PHOTOS_ADD', 'albums', a.id, null, { count: out.length }); return out; }); });
  route('PATCH', '/api/admin/photos/:id', adminMw, body([{ key: 'title', label: 'العنوان', type: 'text', max: 120 }, { key: 'description', label: 'الوصف', type: 'textarea', max: 500 }], { partial: true }), (ctx) => { const p = must('photos', ctx.params.id, 'الصورة'); return tx(() => { const b = { ...p }; Object.assign(p, ctx.data); audit(ctx, 'PHOTO_UPDATE', 'photos', p.id, b, p); return p; }); });
  route('POST', '/api/admin/photos/:id/move', adminMw, (ctx) => { const p = must('photos', ctx.params.id, 'الصورة'); const t = must('albums', ctx.body?.albumId, 'المجموعة'); return tx(() => { const b = { ...p }; p.albumId = t.id; p.order = db.photos.filter(x => x.albumId === t.id).length; audit(ctx, 'PHOTO_MOVE', 'photos', p.id, b, p); return p; }); });
  route('POST', '/api/admin/albums/:id/photos/reorder', adminMw, (ctx) => { const ids = ctx.body?.ids || []; return tx(() => { ids.forEach((id, i) => { const p = find('photos', id); if (p && p.albumId === ctx.params.id) p.order = i; }); return true; }); });
  route('DELETE', '/api/admin/photos/:id', adminMw, (ctx) => { const p = must('photos', ctx.params.id, 'الصورة'); return tx(() => { db.photos = db.photos.filter(x => x.id !== p.id); const f = find('files', p.fileId); if (f && !db.albums.some(a => a.coverFileId === f.id)) { BlobStore.del(f.key); db.files = db.files.filter(x => x.id !== f.id); } audit(ctx, 'PHOTO_DELETE', 'photos', p.id, p, null); return true; }); });

  // Settings & Layout
  route('GET', '/api/admin/settings', adminMw, () => ({ ...db.settings }));
  route('PUT', '/api/admin/settings', adminMw, body(SETTINGS_FIELDS, { partial: true }), (ctx) => tx(() => {
    const b = { ...db.settings }; const faq = Array.isArray(ctx.body?.faq) ? ctx.body.faq.filter(x => x && x.q && x.a).map(x => ({ q: String(x.q).slice(0, 200), a: String(x.a).slice(0, 2000), k: String(x.k || '').slice(0, 300), h: x.h !== false })) : b.faq;
    ['coachImageFileId', 'heroImageFileId'].forEach(k => { if (ctx.data[k]) attachFiles('settings', 'site', { visibility: 'public', label: k }, ctx.data[k]); });
    db.settings = { ...db.settings, ...ctx.data, faq }; audit(ctx, 'SETTINGS_UPDATE', 'settings', 'site', b, db.settings); return db.settings;
  }));
  const SECTION_TYPES = ['cta', 'hero', 'about', 'programs', 'packages', 'lectures', 'videos', 'reviews', 'gallery', 'contests', 'achievements', 'faq', 'footer', 'custom'];
  route('GET', '/api/admin/layout', adminMw, () => ({ ...db.layout, dirty: JSON.stringify(db.layout.draft) !== JSON.stringify(db.layout.published), types: SECTION_TYPES }));
  route('PUT', '/api/admin/layout', adminMw, (ctx) => {
    const d = ctx.body?.draft; if (!d || !Array.isArray(d.sections) || !Array.isArray(d.nav)) throw new HttpError(400, 'VALIDATION', 'بنية غير صالحة');
    const sections = d.sections.map(s => { if (!SECTION_TYPES.includes(s.type)) throw new HttpError(400, 'VALIDATION', `نوع قسم غير معروف: ${s.type}`); return { id: String(s.id || uid('sec_')), type: s.type, visible: !!s.visible, title: String(s.title || '').slice(0, 120), subtitle: String(s.subtitle || '').slice(0, 300), limit: Math.min(24, Math.max(1, +s.limit || 6)), bgFileId: s.bgFileId || null, body: String(s.body || '').slice(0, 5000) }; });
    sections.forEach(s => { if (s.bgFileId) attachFiles('layout', 'site', { visibility: 'public', label: 'خلفية' }, s.bgFileId); });
    const nav = d.nav.map(n => ({ key: String(n.key || uid('nv_')), label: String(n.label || '').slice(0, 40), href: /^#\//.test(n.href) || /^https?:\/\//.test(n.href) ? n.href : '#/', visible: !!n.visible }));
    return tx(() => { db.layout.draft = { sections, nav }; db.layout.updatedAt = nowISO(); return db.layout.draft; });
  });
  route('POST', '/api/admin/layout/publish', adminMw, (ctx) => tx(() => { const b = clone(db.layout.published); db.layout.published = clone(db.layout.draft); db.layout.publishedAt = nowISO(); audit(ctx, 'LAYOUT_PUBLISH', 'layout', 'home', b, db.layout.published); return true; }));
  route('POST', '/api/admin/layout/discard', adminMw, () => tx(() => { db.layout.draft = clone(db.layout.published); return db.layout.draft; }));

  route('GET', '/api/admin/audit-logs', adminMw, (ctx) => {
    let rows = db.auditLogs; if (ctx.query.entity) rows = rows.filter(a => a.entity === ctx.query.entity); const q = (ctx.query.q || '').toLowerCase(); if (q) rows = rows.filter(a => [a.action, a.actorName, a.entity, a.entityId].some(x => String(x || '').toLowerCase().includes(q)));
    const limit = 20, total = rows.length, pages = Math.max(1, Math.ceil(total / limit)), page = Math.min(pages, Math.max(1, +ctx.query.page || 1));
    return { items: rows.slice((page - 1) * limit, page * limit), total, page, pages, entities: [...new Set(db.auditLogs.map(a => a.entity))] };
  });
  route('GET', '/api/admin/notifications/mine', adminMw, (ctx) => db.notifications.filter(n => n.userId === ctx.user.id).slice(0, 30));

  /* ============================== SEED (DEV) ============================== */
  function svgCover(title, h1, h2, glyph = '') {
    const s = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="500" viewBox="0 0 800 500"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${h1},70%,18%)"/><stop offset="1" stop-color="hsl(${h2},75%,34%)"/></linearGradient><pattern id="p" width="40" height="40" patternUnits="userSpaceOnUse"><path d="M40 0H0V40" fill="none" stroke="rgba(255,255,255,.06)"/></pattern></defs><rect width="800" height="500" fill="url(#g)"/><rect width="800" height="500" fill="url(#p)"/><circle cx="640" cy="120" r="170" fill="hsla(${h2},90%,60%,.18)"/><circle cx="120" cy="430" r="120" fill="hsla(${h1},90%,60%,.15)"/><text x="400" y="235" text-anchor="middle" font-family="Cairo,Arial" font-size="92" fill="rgba(255,255,255,.92)">${glyph}</text><text x="400" y="330" text-anchor="middle" font-family="Cairo,Arial" font-weight="800" font-size="40" fill="#fff">${title.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</text></svg>`;
    return new Blob([s], { type: 'image/svg+xml' });
  }
  async function seedFile(name, blob, visibility = 'public', ownerType = null) {
    const key = `seed/${uid()}.svg`; await BlobStore.put(key, blob);
    const f = { id: uid('fl_'), key, url: `/storage/${key}`, mimeType: blob.type, size: blob.size, checksum: await Crypto.sha256(await blob.arrayBuffer()), originalName: name, purpose: 'IMAGE', visibility, uploadedBy: null, ownerType, ownerId: null, createdAt: nowISO() };
    db.files.push(f); return f.id;
  }
  async function seed() { }
  async function init() {
    db = ls.get(CONFIG.DB_KEY);
    if (!db || !db._meta || db._meta.version !== 5) { db = emptyDB(); if (IS_DEV) await seed(); persist(); }
    TABLES.forEach(t => { if (!Array.isArray(db[t])) db[t] = []; });
  }
  return { init, handle, storage, __edge: { get: () => db, set: (d) => { db = d; TABLES.forEach(t => { if (!Array.isArray(db[t])) db[t] = []; }); }, dirty: () => dirty, clean: () => { dirty = false; }, fresh: () => emptyDB() } };
})();


/* ============================ Edge adapter ============================ */
let __cache = { v: -1, data: null }, __lastBackupCheck = 0;
async function loadState() {
  const { data: row, error } = await SB.from('app_state').select('version').eq('id', 1).maybeSingle();
  if (error) throw error;
  if (!row) {
    const fresh = Server.__edge.fresh();
    const { error: e2 } = await SB.from('app_state').insert({ id: 1, version: 1, data: fresh });
    if (e2 && !/duplicate|unique/i.test(e2.message)) throw e2;
    return loadState();
  }
  if (row.version !== __cache.v) {
    const { data: full, error: e3 } = await SB.from('app_state').select('version,data').eq('id', 1).single();
    if (e3) throw e3; __cache = { v: full.version, data: full.data };
  }
  return __cache;
}
async function saveState(v, data) {
  const { data: rows, error } = await SB.from('app_state').update({ data, version: v + 1, updated_at: new Date().toISOString() }).eq('id', 1).eq('version', v).select('version');
  if (error) throw error;
  if (!rows || !rows.length) return false;
  __cache = { v: v + 1, data };
  if (Date.now() - __lastBackupCheck > 3600e3) {
    __lastBackupCheck = Date.now();
    try {
      const { data: last } = await SB.from('app_state_backups').select('created_at').order('created_at', { ascending: false }).limit(1);
      if (!last?.length || Date.now() - new Date(last[0].created_at).getTime() > 864e5) {
        await SB.from('app_state_backups').insert({ version: v + 1, data });
        const { data: old } = await SB.from('app_state_backups').select('id').order('created_at', { ascending: false }).range(14, 100);
        if (old?.length) await SB.from('app_state_backups').delete().in('id', old.map(x => x.id));
      }
    } catch (e) { console.error('backup', e); }
  }
  return true;
}
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS', 'Access-Control-Allow-Headers': 'authorization, content-type, x-client-info, apikey', 'Access-Control-Expose-Headers': 'x-qafza-session', 'Access-Control-Max-Age': '86400' };
const json = (status, body, extra = {}) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extra } });
async function readBody(req) {
  if (req.method === 'GET' || req.method === 'HEAD') return undefined;
  const ct = req.headers.get('content-type') || '';
  if (ct.includes('multipart/form-data')) {
    const fd = await req.formData(); const o = {};
    for (const [k, v] of fd.entries()) { if (typeof v === 'string') { const t = v.trim(); o[k] = (t.startsWith('{') || t.startsWith('[')) ? (() => { try { return JSON.parse(t); } catch { return v; } })() : v; } else o[k] = v; }
    return o;
  }
  const txt = await req.text(); if (!txt) return undefined;
  try { return JSON.parse(txt); } catch { throw new HttpError(400, 'BAD_JSON', 'صيغة الطلب غير صحيحة'); }
}
let __chain = Promise.resolve();
const serial = (fn) => { const p = __chain.then(fn, fn); __chain = p.catch(() => { }); return p; };
async function handleApi(req, path, url) {
  let payload; try { payload = await readBody(req); } catch (e) { return json(e.status || 400, { error: { code: e.code || 'BAD_REQUEST', message: e.message } }); }
  const auth = req.headers.get('authorization') || ''; const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  const ip = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || req.headers.get('cf-connecting-ip') || '';
  // Paymob يرسل الـ HMAC في الرابط
  if (path.startsWith('/api/webhooks/') && payload && !payload.hmac && url.searchParams.get('hmac')) payload.hmac = url.searchParams.get('hmac');
  const full = path + url.search;
  for (let attempt = 0; attempt < 4; attempt++) {
    const st = await loadState();
    Server.__edge.set(structuredClone(st.data)); Server.__edge.clean();
    __reqSid = token || null; __outSid = undefined;
    const res = await Server.handle(req.method, full, payload, { ip });
    const extra = __outSid !== undefined ? { 'x-qafza-session': __outSid || '' } : {};
    if (!Server.__edge.dirty()) return json(res.status, res.body, extra);
    if (await saveState(st.v, Server.__edge.get())) return json(res.status, res.body, extra);
  }
  return json(503, { error: { code: 'BUSY', message: 'الخادم مشغول، حاول تاني بعد لحظة' } });
}
async function handleStorage(path, url) {
  const st = await loadState(); Server.__edge.set(st.data);
  try {
    const blob = await Server.storage(path + url.search);
    return new Response(blob, { status: 200, headers: { ...CORS, 'Content-Type': blob.type || 'application/octet-stream', 'Cache-Control': 'private, max-age=300' } });
  } catch (e) { return json(e.status || 404, { error: { code: e.code || 'NOT_FOUND', message: e.message } }); }
}
Deno.serve((req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  const url = new URL(req.url);
  const m = url.pathname.match(/\/(api|storage)\/.*/);
  if (!m) return json(200, { ok: true, service: 'qafza', ready: !__NOT_READY });
  if (__NOT_READY) return json(503, { error: { code: 'NOT_READY', message: 'الخادم لسه بيتجهز. حاول تاني بعد شوية' } });
  const path = m[0];
  return serial(async () => {
    try { return path.startsWith('/storage/') ? await handleStorage(path, url) : await handleApi(req, path, url); }
    catch (e) { console.error('edge error', e); return json(500, { error: { code: 'INTERNAL', message: 'حدث خطأ في الخادم، حاول تاني' } }); }
  });
});

}
