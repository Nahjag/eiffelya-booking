'use strict';
// نظام حجز طاولات إيفيليا. بدون أي مكتبات خارجية: node server.js

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const zlib = require('node:zlib');
const crypto = require('node:crypto');
const config = require('./data');
const { svgPath } = require('./lib/qr');
const Shared = require('./lib/shared');
const { assemble } = require('./lib/page');

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC = path.join(__dirname, 'public');
const DB_DIR = process.env.DB_DIR || path.join(__dirname, 'data');
const DB = path.join(DB_DIR, 'bookings.json');

const { hours, floors, zones, features, addons, restaurant } = config;
const tables = new Map();
for (const floor of floors) for (const t of floor.tables) tables.set(t.id, { ...t, floor });

/* ---------- التخزين ---------- */
fs.mkdirSync(DB_DIR, { recursive: true });
let bookings = [];
try {
  bookings = JSON.parse(fs.readFileSync(DB, 'utf8'));
} catch (err) {
  // لا نكمل على ملف تالف حتى لا نكتب فوق الحجوزات
  if (err.code !== 'ENOENT') throw err;
}
function save() {
  fs.writeFileSync(DB + '.tmp', JSON.stringify(bookings, null, 1));
  fs.renameSync(DB + '.tmp', DB);
}

/* ---------- الوقت (بتوقيت دمشق) ---------- */
const now = () => Shared.nowIn(hours.timeZone);
const addDays = (date, n) => new Date(Date.parse(date + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
function bookableDates() {
  const { date, minutes } = now();
  const start = minutes >= hours.lastSlot ? 1 : 0;
  return Array.from({ length: hours.daysAhead }, (_, i) => addDays(date, i + start));
}
const { timeLabel, dateLabel } = Shared;

/* ---------- التوفر ---------- */
function busyFor(date) {
  const busy = {};
  for (const [id, t] of config.demoBusy) (busy[id] ||= []).push(t);
  for (const b of bookings) if (b.date === date) (busy[b.tableId] ||= []).push(b.time);
  return busy;
}
const isTaken = (date, tableId, time) =>
  (busyFor(date)[tableId] || []).some((start) => Math.abs(start - time) < hours.duration);

/* ---------- إنشاء الحجز ---------- */
class Invalid extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}

function createBooking(input) {
  const requestId = String(input.requestId || '').slice(0, 40);
  if (requestId.length < 8) throw new Invalid('طلب غير مكتمل، حدّث الصفحة وحاول مرة أخرى.');
  // إعادة الإرسال بسبب ضعف النت لا تنشئ حجزاً ثانياً
  const existing = bookings.find((b) => b.requestId === requestId);
  if (existing) return existing;

  const table = tables.get(input.tableId);
  if (!table) throw new Invalid('اختر طاولة من الخريطة.');
  const { date } = input;
  if (!bookableDates().includes(date)) throw new Invalid('اختر يوماً من الأيام المتاحة.');
  const time = Number(input.time);
  if (!Number.isInteger(time) || time < hours.firstSlot || time > hours.lastSlot || (time - hours.firstSlot) % hours.step) {
    throw new Invalid('اختر وقتاً ضمن مواعيد الحجز.');
  }
  const current = now();
  if (date === current.date && time <= current.minutes) throw new Invalid('هذا الوقت مضى، اختر وقتاً لاحقاً.');
  const guests = Number(input.guests);
  if (!Number.isInteger(guests) || guests < 1 || guests > table.seats) {
    throw new Invalid(`هذه الطاولة تتسع حتى ${table.seats} أشخاص.`);
  }
  const clean = (v, max) => String(v || '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
  const name = clean(input.name, 60);
  if (name.length < 2) throw new Invalid('اكتب اسمك.');
  const phone = clean(input.phone, 25)
    .replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))
    .replace(/[\s()-]/g, '');
  if (!/^\+?\d{8,15}$/.test(phone)) throw new Invalid('رقم الهاتف غير صحيح، مثال: 09XXXXXXXX');
  if (isTaken(date, table.id, time)) throw new Invalid('سبقك أحد إلى هذه الطاولة. اختر طاولة أو وقتاً آخر.', 409);

  const booking = {
    code: crypto.randomBytes(9).toString('base64url'),
    requestId, tableId: table.id, date, time, guests, name, phone,
    note: clean(input.note, 200),
    addons: addons.map((a) => a.id).filter((id) => Array.isArray(input.addons) && input.addons.includes(id)),
    createdAt: new Date().toISOString(),
    checkedInAt: null,
  };
  bookings.push(booking);
  save();
  return booking;
}

/* ---------- رابط الـQR ---------- */
function lanAddress() {
  const all = Object.values(os.networkInterfaces()).flat().filter((n) => n && n.family === 'IPv4' && !n.internal);
  const home = all.find((n) => n.address.startsWith('192.168.')) || all[0];
  return home && home.address;
}
function baseUrl(req) {
  if (process.env.PUBLIC_URL) return process.env.PUBLIC_URL.replace(/\/$/, '');
  let host = String(req.headers.host || `localhost:${PORT}`);
  if (!/^[\w.\-:[\]]+$/.test(host)) host = `localhost:${PORT}`;
  // هاتف الموظف لا يفتح localhost، فنستبدله بعنوان الجهاز على الشبكة
  if (/^(localhost|127\.0\.0\.1)(:|$)/.test(host) && lanAddress()) host = host.replace(/^[^:]+/, lanAddress());
  return `http://${host}`;
}

function ticket(b, req) {
  const table = tables.get(b.tableId);
  const url = `${baseUrl(req)}/c/${b.code}`;
  return {
    code: b.code, date: b.date, time: b.time, guests: b.guests, name: b.name,
    dateLabel: dateLabel(b.date), timeLabel: timeLabel(b.time),
    tableId: b.tableId, zone: zones[table.zone].name, floorId: table.floor.id, floorName: table.floor.name,
    addons: addons.filter((a) => b.addons.includes(a.id)).map((a) => a.label),
    url, qr: svgPath(url),
  };
}

/* ---------- الإرسال المضغوط ---------- */
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8',
};

function send(req, res, status, body, type, headers = {}) {
  body = Buffer.from(body);
  const etag = `"${crypto.createHash('sha1').update(body).digest('base64url')}"`;
  const head = {
    'Content-Type': type, ETag: etag, Vary: 'Accept-Encoding',
    'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
    'Cache-Control': 'no-cache', ...headers,
  };
  if (status === 200 && req.method === 'GET' && req.headers['if-none-match'] === etag) {
    res.writeHead(304, head);
    return res.end();
  }
  if (body.length > 600 && !/^(image|font)\//.test(type)) {
    const accept = String(req.headers['accept-encoding'] || '');
    if (/\bbr\b/.test(accept)) {
      body = zlib.brotliCompressSync(body, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 9 } });
      head['Content-Encoding'] = 'br';
    } else if (/\bgzip\b/.test(accept)) {
      body = zlib.gzipSync(body, { level: 9 });
      head['Content-Encoding'] = 'gzip';
    }
  }
  head['Content-Length'] = body.length;
  res.writeHead(status, head);
  res.end(req.method === 'HEAD' ? undefined : body);
}
const json = (req, res, status, data) => send(req, res, status, JSON.stringify(data), TYPES['.json']);

/* ---------- الصفحة الرئيسية: ملف واحد فيه التصميم والكود والبيانات ---------- */
const { shell, cssHash, jsHash } = assemble();
const CSP = `default-src 'none'; script-src ${jsHash}; style-src ${cssHash}; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'self'`;

function page(req, res, booking) {
  const dates = bookableDates();
  const boot = {
    static: false, restaurant, hours, floors, zones, features, addons,
    dates, today: now(), busy: busyFor(dates[0]),
    ticket: booking ? ticket(booking, req) : null,
  };
  const data = JSON.stringify(boot).replace(/</g, '\\u003c');
  send(req, res, 200, shell.replace('/*DATA*/', () => data), TYPES['.html'], { 'Content-Security-Policy': CSP });
}

/* ---------- صفحة الموظف (بدون جافاسكربت، خفيفة جداً) ---------- */
const secret = crypto.randomBytes(32);
const staffToken = crypto.createHmac('sha256', secret).update(config.staffPin).digest('base64url');
const isStaff = (req) => String(req.headers.cookie || '').split(/;\s*/).includes(`staff=${staffToken}`);
const attempts = new Map();

function staffPage(req, res, b, message = '', status = 200) {
  let view = { found: false, base: '/', demo: true };
  if (b) {
    const table = tables.get(b.tableId);
    view = {
      ...view, found: true, tableId: b.tableId, zone: zones[table.zone].name, floor: table.floor.name,
      dateLabel: dateLabel(b.date), timeLabel: timeLabel(b.time), guests: b.guests, notToday: b.date !== now().date,
      unlocked: isStaff(req), name: b.name, phone: b.phone, note: b.note,
      addons: addons.filter((a) => b.addons.includes(a.id)),
      checkedIn: b.checkedInAt && new Intl.DateTimeFormat('ar-SY-u-nu-latn', { timeZone: hours.timeZone, hour: 'numeric', minute: '2-digit' }).format(new Date(b.checkedInAt)),
      message, pinAction: `/c/${b.code}/pin`, checkinAction: `/c/${b.code}/checkin`,
    };
  }
  const html = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><meta name="theme-color" content="#0a2730"><title>إيفيليا: بيانات الحجز</title>
<style>${Shared.staffCss}</style></head><body><main>${Shared.staffBody(view)}</main></body></html>`;
  send(req, res, b ? status : 404, html, TYPES['.html'], {
    'Cache-Control': 'no-store',
    'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; form-action 'self'",
  });
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 4096) { reject(new Invalid('الطلب كبير جداً.', 413)); req.destroy(); }
    });
    req.on('end', () => resolve(body));
    req.on('error', reject);
  });
}

/* ---------- المسارات ---------- */
async function handle(req, res) {
  const url = new URL(req.url, 'http://x');
  const parts = url.pathname.split('/').filter(Boolean);
  const get = req.method === 'GET' || req.method === 'HEAD';
  const find = (code) => bookings.find((b) => b.code === code);

  if (get && parts.length === 0) return page(req, res, url.searchParams.get('t') && find(url.searchParams.get('t')));
  // الروابط القديمة: التذكرة صارت على ?t= حتى تعمل نفس الصفحة على GitHub Pages
  if (get && parts[0] === 't' && parts.length === 2) {
    res.writeHead(301, { Location: `/?t=${encodeURIComponent(parts[1])}` });
    return res.end();
  }

  if (get && url.pathname === '/api/availability') {
    const date = url.searchParams.get('date');
    if (!bookableDates().includes(date)) return json(req, res, 400, { error: 'يوم غير متاح.' });
    return json(req, res, 200, { date, busy: busyFor(date) });
  }

  if (req.method === 'POST' && url.pathname === '/api/bookings') {
    let input;
    try { input = JSON.parse(await readBody(req)); } catch (err) {
      if (err instanceof Invalid) throw err;
      throw new Invalid('طلب غير صالح.');
    }
    return json(req, res, 201, ticket(createBooking(input || {}), req));
  }

  if (parts[0] === 'c' && parts[1]) {
    const b = find(parts[1]);
    if (get && parts.length === 2) return staffPage(req, res, b);
    if (req.method === 'POST' && b && parts[2] === 'pin') {
      const ip = req.socket.remoteAddress;
      const a = attempts.get(ip);
      const slot = a && Date.now() - a.since < 60000 ? a : { count: 0, since: Date.now() };
      attempts.set(ip, slot);
      if (++slot.count > 5) return staffPage(req, res, b, 'محاولات كثيرة، انتظر دقيقة.', 429);
      const pin = new URLSearchParams(await readBody(req)).get('pin');
      if (pin !== config.staffPin) return staffPage(req, res, b, 'الرمز غير صحيح.', 403);
      res.writeHead(303, {
        Location: `/c/${b.code}`,
        'Set-Cookie': `staff=${staffToken}; Path=/c; HttpOnly; SameSite=Strict; Max-Age=43200`,
      });
      return res.end();
    }
    if (req.method === 'POST' && b && parts[2] === 'checkin') {
      if (!isStaff(req)) return staffPage(req, res, b, 'أدخل رمز الموظف أولاً.', 403);
      if (!b.checkedInAt) { b.checkedInAt = new Date().toISOString(); save(); }
      res.writeHead(303, { Location: `/c/${b.code}` });
      return res.end();
    }
    return staffPage(req, res, null);
  }

  const asset = { img: /^[\w-]+\.(webp|png)$/, fonts: /^[\w-]+\.woff2$/ }[parts[0]];
  if (get && asset && parts.length === 2 && asset.test(parts[1])) {
    const file = path.join(PUBLIC, parts[0], parts[1]);
    if (fs.existsSync(file)) {
      return send(req, res, 200, fs.readFileSync(file), TYPES[path.extname(file)], { 'Cache-Control': 'public, max-age=2592000' });
    }
  }

  send(req, res, 404, 'الصفحة غير موجودة', TYPES['.txt']);
}

http.createServer((req, res) => {
  handle(req, res).catch((err) => {
    if (!(err instanceof Invalid)) console.error(err);
    if (res.headersSent || res.destroyed) return res.end();
    json(req, res, err.status || 500, { error: err instanceof Invalid ? err.message : 'حدث خطأ، حاول مرة أخرى.' });
  });
}).listen(PORT, () => {
  console.log(`الحجز:            http://localhost:${PORT}`);
  if (lanAddress()) console.log(`من موبايل على نفس الشبكة: http://${lanAddress()}:${PORT}`);
  console.log(`رمز الموظف:        ${process.env.STAFF_PIN ? '(من STAFF_PIN)' : config.staffPin}`);
});
