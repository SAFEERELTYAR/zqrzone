const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = __dirname;
const PUBLIC = path.join(ROOT, 'public');
const DATA = path.join(ROOT, 'data');
const DB = path.join(DATA, 'store.json');

const seedProducts = [
  { id: 'nfc-review-stand', name: 'NFC + QR Review Stand', category: 'Acrylic Stands', price: 450, tag: 'الأكثر طلبًا', desc: 'ستاند أكريليك للمراجعات والتقييمات، يعمل باللمس أو المسح.', stock: 50, image: '', active: true },
  { id: 'nfc-business-card', name: 'NFC Smart Business Card', category: 'NFC Products', price: 250, tag: 'هوية ذكية', desc: 'كارت NFC يفتح صفحة بياناتك وروابط التواصل مباشرة.', stock: 100, image: '', active: true },
  { id: 'qr-menu-stand', name: 'Restaurant QR Menu Stand', category: 'Acrylic Stands', price: 520, tag: 'للمطاعم', desc: 'ستاند منيو QR بتصميم يحمل هوية المطعم.', stock: 40, image: '', active: true },
  { id: 'payment-counter-stand', name: 'Z ONE Pay Counter Stand', category: 'Smart Payment', price: 590, tag: 'جديد', desc: 'ستاند دفع أكريليك مخصص لعرض وسائل الدفع وروابط التحويل.', stock: 30, image: '', active: true },
  { id: 'nfc-keychain', name: 'NFC Smart Keychain', category: 'NFC Products', price: 180, tag: 'عملي', desc: 'ميدالية NFC لفتح صفحة أو رابط مخصص.', stock: 80, image: '', active: true },
  { id: 'smart-packaging', name: 'Smart Packaging QR', category: 'QR Solutions', price: 120, tag: 'للبراندات', desc: 'QR للمنتج يفتح التعليمات أو الضمان أو صفحة إعادة الطلب.', stock: 200, image: '', active: true }
];

const initial = {
  orders: [],
  leads: [],
  qrPages: [],
  products: seedProducts,
  shippingAreas: [
    { id: 'cairo', name: 'القاهرة', fee: 50, days: '1–3 أيام' },
    { id: 'giza', name: 'الجيزة', fee: 60, days: '2–4 أيام' },
    { id: 'qalyubia', name: 'القليوبية', fee: 55, days: '1–3 أيام' },
    { id: 'other', name: 'محافظات أخرى', fee: 85, days: '3–6 أيام' }
  ]
};

const mime = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp'
};

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function loadEnvFile(root) {
  try {
    const lines = fs.readFileSync(path.join(root, '.env'), 'utf8').split(/\r?\n/);
    for (const line of lines) {
      const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (match && !process.env[match[1]]) {
        process.env[match[1]] = match[2].replace(/^['"]|['"]$/g, '');
      }
    }
  } catch {}
}

function send(res, status, data) {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store'
  });
  res.end(JSON.stringify(data));
}

function body(req) {
  return new Promise((resolve, reject) => {
    let s = '';
    req.on('data', chunk => {
      s += chunk;
      if (s.length > 1e6) {
        reject(new HttpError(413, 'Payload too large'));
        req.destroy();
      }
    });
    req.on('end', () => {
      try {
        resolve(s ? JSON.parse(s) : {});
      } catch {
        reject(new HttpError(400, 'Invalid JSON'));
      }
    });
  });
}

function safe(v, n = 300) {
  return String(v ?? '').trim().slice(0, n);
}

function phoneNorm(v) {
  return String(v || '').replace(/\D/g, '').replace(/^002/, '').replace(/^0/, '20');
}

function constantTimeEqual(a, b) {
  const left = crypto.createHash('sha256').update(String(a)).digest();
  const right = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(left, right);
}

function createServer(options = {}) {
  const root = options.root || ROOT;
  const publicDir = options.publicDir || path.join(root, 'public');
  const dbPath = options.dbPath || DB;
  const envValues = options.envValues || process.env;
  const sessionTtlMs = Number(options.sessionTtlMs || envValues.ADMIN_SESSION_TTL_MS || 2 * 60 * 60 * 1000);
  const loginMaxFailures = Number(options.loginMaxFailures || envValues.ADMIN_LOGIN_MAX_FAILURES || 5);
  const loginLockMs = Number(options.loginLockMs || envValues.ADMIN_LOGIN_LOCK_MS || 15 * 60 * 1000);
  const env = (key, fallback = '') => envValues[key] || fallback;
  const sessions = new Map();
  const loginAttempts = new Map();
  let mutationQueue = Promise.resolve();

  fs.mkdirSync(path.dirname(dbPath), { recursive: true });

  function readDB() {
    if (!fs.existsSync(dbPath)) return structuredClone(initial);
    let parsed;
    try {
      parsed = JSON.parse(fs.readFileSync(dbPath, 'utf8'));
    } catch (error) {
      throw new HttpError(500, 'Database is corrupted or unreadable');
    }
    const data = { ...initial, ...parsed };
    if (!Array.isArray(data.products) || !data.products.length) data.products = seedProducts;
    return data;
  }

  function writeDB(data) {
    const tempPath = `${dbPath}.tmp-${process.pid}-${crypto.randomBytes(6).toString('hex')}`;
    try {
      fs.writeFileSync(tempPath, JSON.stringify(data, null, 2), 'utf8');
      if (fs.existsSync(dbPath)) fs.copyFileSync(dbPath, `${dbPath}.bak`);
      fs.renameSync(tempPath, dbPath);
    } catch (error) {
      try { fs.unlinkSync(tempPath); } catch {}
      throw new HttpError(500, 'Unable to persist database');
    }
  }

  function mutateDB(mutator) {
    const operation = mutationQueue.then(() => {
      const data = readDB();
      const result = mutator(data);
      writeDB(data);
      return result;
    });
    mutationQueue = operation.catch(() => {});
    return operation;
  }

  function authorized(req) {
    const token = (req.headers.authorization || '').replace(/^Bearer\s+/, '');
    const session = sessions.get(token);
    if (!token || !session) return false;
    if (session.expiresAt <= Date.now()) {
      sessions.delete(token);
      return false;
    }
    return true;
  }

  function clientKey(req) {
    return req.socket.remoteAddress || 'unknown';
  }

  function loginBlocked(req) {
    const key = clientKey(req);
    const attempt = loginAttempts.get(key);
    return attempt && attempt.lockedUntil > Date.now();
  }

  function recordLoginFailure(req) {
    const key = clientKey(req);
    const attempt = loginAttempts.get(key) || { failures: 0, lockedUntil: 0 };
    attempt.failures += 1;
    if (attempt.failures >= loginMaxFailures) {
      attempt.lockedUntil = Date.now() + loginLockMs;
      attempt.failures = 0;
    }
    loginAttempts.set(key, attempt);
  }

  function recordLoginSuccess(req) {
    loginAttempts.delete(clientKey(req));
  }

  const server = http.createServer(async (req, res) => {
    const u = new URL(req.url, 'http://localhost');
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'access-control-allow-methods': 'GET,POST,PATCH,DELETE,OPTIONS',
        'access-control-allow-headers': 'Content-Type,Authorization'
      });
      return res.end();
    }

    try {
      if (u.pathname === '/api/config' && req.method === 'GET') {
        const d = readDB();
        return send(res, 200, {
          storeName: env('STORE_NAME', 'Z ONE Smart'),
          instapayHandle: env('INSTAPAY_HANDLE'),
          walletNumber: env('WALLET_NUMBER'),
          whatsappNumber: env('WHATSAPP_NUMBER'),
          paymentMode: env('PAYMENT_PROVIDER', 'manual'),
          shippingAreas: d.shippingAreas
        });
      }

      if (u.pathname === '/api/products' && req.method === 'GET') {
        const d = readDB();
        return send(res, 200, { products: d.products.filter(p => p.active !== false) });
      }

      if (u.pathname === '/api/orders' && req.method === 'POST') {
        const b = await body(req);
        if (!b.customer?.name || !b.customer?.phone || !Array.isArray(b.items) || !b.items.length) {
          throw new HttpError(400, 'أدخل الاسم ورقم الهاتف وأضف منتجًا واحدًا على الأقل.');
        }

        const quantities = new Map();
        for (const item of b.items) {
          const id = safe(item?.id, 60);
          const qty = Number(item?.qty);
          if (!id || !Number.isInteger(qty) || qty < 1 || qty > 99) {
            throw new HttpError(400, 'بيانات المنتجات غير صحيحة.');
          }
          const total = (quantities.get(id) || 0) + qty;
          if (total > 99) throw new HttpError(400, 'الكمية القصوى للمنتج الواحد 99.');
          quantities.set(id, total);
        }

        const order = await mutateDB(d => {
          const area = d.shippingAreas.find(a => a.id === b.shippingArea);
          if (!area) throw new HttpError(400, 'اختر منطقة الشحن.');
          const items = [];
          for (const [id, qty] of quantities) {
            const product = d.products.find(p => p.id === id && p.active !== false);
            if (!product) throw new HttpError(400, 'منتج غير متاح');
            if (Number(product.stock) < qty) {
              throw new HttpError(400, `الكمية المتاحة من ${product.name} هي ${product.stock}`);
            }
            items.push({
              id: product.id,
              name: product.name,
              price: Number(product.price),
              qty,
              lineTotal: Number(product.price) * qty
            });
          }

          const subtotal = items.reduce((sum, item) => sum + item.lineTotal, 0);
          const created = {
            id: 'Z1-' + Date.now().toString(36).toUpperCase() + '-' + crypto.randomBytes(2).toString('hex').toUpperCase(),
            createdAt: new Date().toISOString(),
            customer: {
              name: safe(b.customer.name, 100),
              phone: safe(b.customer.phone, 30),
              email: safe(b.customer.email, 120),
              address: safe(b.customer.address, 500)
            },
            items,
            subtotal,
            shipping: { areaId: area.id, area: area.name, fee: Number(area.fee), days: area.days },
            total: subtotal + Number(area.fee),
            paymentMethod: ['instapay', 'wallet', 'cod'].includes(b.paymentMethod) ? b.paymentMethod : 'cod',
            paymentStatus: 'pending_verification',
            status: 'new',
            notes: safe(b.notes, 500)
          };

          for (const item of items) {
            const product = d.products.find(p => p.id === item.id);
            product.stock = Math.max(0, Number(product.stock) - item.qty);
          }
          d.orders.unshift(created);
          return created;
        });

        return send(res, 201, {
          order,
          paymentInstructions: {
            instapayHandle: env('INSTAPAY_HANDLE'),
            walletNumber: env('WALLET_NUMBER'),
            message: 'لا تعتبر عملية الدفع مؤكدة حتى تتم مراجعة التحويل يدويًا أو ربط مزود دفع معتمد.'
          }
        });
      }

      if (u.pathname === '/api/track' && req.method === 'POST') {
        const b = await body(req);
        const d = readDB();
        const order = d.orders.find(x =>
          x.id === safe(b.orderId, 80).toUpperCase() &&
          phoneNorm(x.customer.phone) === phoneNorm(b.phone)
        );
        if (!order) throw new HttpError(404, 'لم نعثر على طلب بهذه البيانات. راجع رقم الطلب ورقم الهاتف.');
        return send(res, 200, {
          order: {
            id: order.id,
            createdAt: order.createdAt,
            status: order.status,
            paymentStatus: order.paymentStatus,
            items: order.items,
            total: order.total,
            shipping: order.shipping,
            customerName: order.customer.name
          }
        });
      }

      if (u.pathname === '/api/leads' && req.method === 'POST') {
        const b = await body(req);
        if (!b.name || !b.phone) throw new HttpError(400, 'الاسم ورقم الهاتف مطلوبان');
        const lead = await mutateDB(d => {
          const created = {
            id: crypto.randomUUID(),
            createdAt: new Date().toISOString(),
            name: safe(b.name, 100),
            phone: safe(b.phone, 30),
            email: safe(b.email, 120),
            business: safe(b.business, 100),
            message: safe(b.message, 1000),
            type: safe(b.type, 50) || 'contact'
          };
          d.leads.unshift(created);
          return created;
        });
        return send(res, 201, { ok: true, id: lead.id });
      }

      if (u.pathname === '/api/admin/login' && req.method === 'POST') {
        const b = await body(req);
        if (loginBlocked(req)) throw new HttpError(429, 'تم قفل تسجيل الدخول مؤقتًا. حاول لاحقًا.');
        const password = env('ADMIN_PASSWORD');
        if (!password || password === 'change-this-password' || !constantTimeEqual(b.password || '', password)) {
          recordLoginFailure(req);
          throw new HttpError(401, 'بيانات الدخول غير صحيحة أو لم يتم ضبط كلمة مرور قوية في ملف .env');
        }
        recordLoginSuccess(req);
        const token = crypto.randomBytes(32).toString('hex');
        sessions.set(token, { expiresAt: Date.now() + sessionTtlMs });
        return send(res, 200, { token });
      }

      if (u.pathname === '/api/admin/logout' && req.method === 'POST') {
        if (!authorized(req)) throw new HttpError(401, 'غير مصرح.');
        const token = (req.headers.authorization || '').replace(/^Bearer\s+/, '');
        sessions.delete(token);
        return send(res, 200, { ok: true });
      }

      if (u.pathname.startsWith('/api/admin/')) {
        if (!authorized(req)) throw new HttpError(401, 'غير مصرح. سجّل الدخول أولًا.');
        if (u.pathname === '/api/admin/overview' && req.method === 'GET') {
          const d = readDB();
          return send(res, 200, {
            orders: d.orders,
            leads: d.leads,
            stats: {
              orders: d.orders.length,
              revenue: d.orders.filter(o => o.paymentStatus === 'paid').reduce((sum, o) => sum + o.total, 0),
              pending: d.orders.filter(o => ['new', 'processing'].includes(o.status)).length,
              leads: d.leads.length
            }
          });
        }

        if (u.pathname === '/api/admin/products' && req.method === 'GET') {
          return send(res, 200, { products: readDB().products });
        }

        if (u.pathname === '/api/admin/products' && req.method === 'POST') {
          const b = await body(req);
          const product = await mutateDB(d => {
            const created = {
              id: safe(b.id, 60).toLowerCase().replace(/[^a-z0-9-]/g, '-') || crypto.randomUUID(),
              name: safe(b.name, 120),
              category: safe(b.category, 80),
              price: Math.max(0, Number(b.price) || 0),
              stock: Math.max(0, Number(b.stock) || 0),
              tag: safe(b.tag, 60),
              desc: safe(b.desc, 500),
              image: safe(b.image, 1000),
              active: b.active !== 'false' && b.active !== false
            };
            if (!created.name || !created.category) throw new HttpError(400, 'اسم المنتج والقسم مطلوبان');
            if (d.products.some(x => x.id === created.id)) throw new HttpError(409, 'معرّف المنتج مستخدم بالفعل');
            d.products.unshift(created);
            return created;
          });
          return send(res, 201, { product });
        }

        const productMatch = u.pathname.match(/^\/api\/admin\/products\/([^/]+)$/);
        if (productMatch && req.method === 'PATCH') {
          const b = await body(req);
          const product = await mutateDB(d => {
            const found = d.products.find(x => x.id === productMatch[1]);
            if (!found) throw new HttpError(404, 'المنتج غير موجود');
            for (const key of ['name', 'category', 'tag', 'desc', 'image']) {
              if (b[key] !== undefined) found[key] = safe(b[key], key === 'desc' ? 500 : 1000);
            }
            if (b.price !== undefined) found.price = Math.max(0, Number(b.price) || 0);
            if (b.stock !== undefined) found.stock = Math.max(0, Number(b.stock) || 0);
            if (b.active !== undefined) found.active = !!b.active;
            return found;
          });
          return send(res, 200, { product });
        }

        if (productMatch && req.method === 'DELETE') {
          await mutateDB(d => {
            const index = d.products.findIndex(x => x.id === productMatch[1]);
            if (index < 0) throw new HttpError(404, 'المنتج غير موجود');
            d.products.splice(index, 1);
          });
          return send(res, 200, { ok: true });
        }

        if (u.pathname === '/api/admin/shipping' && req.method === 'GET') {
          return send(res, 200, { areas: readDB().shippingAreas });
        }

        if (u.pathname === '/api/admin/shipping' && req.method === 'PUT') {
          const b = await body(req);
          const areas = await mutateDB(d => {
            if (!Array.isArray(b.areas)) throw new HttpError(400, 'بيانات مناطق الشحن غير صحيحة');
            d.shippingAreas = b.areas.map(a => ({
              id: safe(a.id, 40).toLowerCase().replace(/[^a-z0-9-]/g, ''),
              name: safe(a.name, 80),
              fee: Math.max(0, Number(a.fee) || 0),
              days: safe(a.days, 60)
            })).filter(a => a.id && a.name);
            return d.shippingAreas;
          });
          return send(res, 200, { areas });
        }

        if (u.pathname === '/api/admin/qr-pages' && req.method === 'GET') {
          return send(res, 200, { pages: readDB().qrPages });
        }

        if (u.pathname === '/api/admin/qr-pages' && req.method === 'POST') {
          const b = await body(req);
          const page = await mutateDB(d => {
            const slug = safe(b.slug, 50).toLowerCase().replace(/[^a-z0-9-]/g, '-');
            if (!slug || !b.title || !/^https?:\/\//i.test(b.targetUrl || '')) {
              throw new HttpError(400, 'أدخل slug واسم الصفحة ورابطًا صحيحًا يبدأ بـ https://');
            }
            if (d.qrPages.some(p => p.slug === slug)) throw new HttpError(409, 'اسم الصفحة مستخدم بالفعل');
            const created = {
              slug,
              title: safe(b.title, 100),
              description: safe(b.description, 300),
              targetUrl: safe(b.targetUrl, 1000),
              scans: 0,
              createdAt: new Date().toISOString()
            };
            d.qrPages.unshift(created);
            return created;
          });
          return send(res, 201, { page });
        }

        const orderMatch = u.pathname.match(/^\/api\/admin\/orders\/([^/]+)$/);
        if (orderMatch && req.method === 'PATCH') {
          const b = await body(req);
          const order = await mutateDB(d => {
            const found = d.orders.find(x => x.id === orderMatch[1]);
            if (!found) throw new HttpError(404, 'الطلب غير موجود');
            if (['new', 'processing', 'shipped', 'completed', 'cancelled'].includes(b.status)) found.status = b.status;
            if (['pending_verification', 'paid', 'failed'].includes(b.paymentStatus)) found.paymentStatus = b.paymentStatus;
            return found;
          });
          return send(res, 200, { order });
        }

        throw new HttpError(404, 'Admin API route not found');
      }

      if (u.pathname.startsWith('/api/')) throw new HttpError(404, 'API route not found');

      if (u.pathname.startsWith('/p/')) {
        const slug = decodeURIComponent(u.pathname.slice(3)).replace(/[^a-zA-Z0-9-]/g, '');
        const page = await mutateDB(d => {
          const found = d.qrPages.find(x => x.slug === slug);
          if (!found) return null;
          found.scans = (found.scans || 0) + 1;
          return found;
        });
        if (!page) {
          res.writeHead(404, { 'content-type': 'text/html; charset=utf-8' });
          return res.end('<h1>QR page not found</h1><a href="/">Z ONE</a>');
        }
        const safeUrl = encodeURI(page.targetUrl).replace(/"/g, '%22');
        const safeTitle = page.title.replace(/[&<>"']/g, c => ({
          '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
        }[c]));
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        return res.end(`<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${safeTitle} | Z ONE</title><body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#0b1018;color:#f4f7fb;font-family:Arial,sans-serif;text-align:center"><main style="padding:35px;max-width:520px"><div style="color:#d9b66b;font-weight:bold;letter-spacing:4px">Z ONE SMART</div><h1>${safeTitle}</h1><p style="color:#9caabd">${page.description.replace(/[<>]/g, '')}</p><a href="${safeUrl}" rel="noopener" style="display:inline-block;background:#d9b66b;color:#111;padding:14px 24px;border-radius:9px;text-decoration:none;font-weight:bold">افتح الرابط</a><p style="color:#758397;font-size:12px;margin-top:30px">Powered by Z ONE</p></main></body></html>`);
      }

      let rel = u.pathname === '/' ? 'index.html'
        : u.pathname === '/pay' ? 'pay.html'
          : u.pathname === '/track' ? 'track.html'
            : decodeURIComponent(u.pathname.slice(1));
      if (rel.includes('..')) throw new HttpError(403, 'Forbidden');
      let file = path.join(publicDir, rel);
      if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(publicDir, 'index.html');
      res.writeHead(200, { 'content-type': mime[path.extname(file)] || 'application/octet-stream' });
      fs.createReadStream(file).pipe(res);
    } catch (error) {
      send(res, error instanceof HttpError ? error.status : 500, {
        error: error.message || 'Server error'
      });
    }
  });

  return server;
}

if (require.main === module) {
  loadEnvFile(ROOT);
  const port = Number(process.env.PORT || 3000);
  createServer().listen(port, () => {
    console.log(`Z ONE Smart running at http://localhost:${port}`);
  });
}

module.exports = { createServer };
