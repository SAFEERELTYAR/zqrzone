const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createServer } = require('../server');
const renderer = require('../public/product-renderer');

function baseDb() {
  return {
    orders: [],
    leads: [],
    qrPages: [],
    products: [
      { id: 'test-product', name: 'Test Product', category: 'Test', price: 10, stock: 1, image: '', active: true }
    ],
    shippingAreas: [
      { id: 'test-area', name: 'Test Area', fee: 5, days: '1 day' }
    ]
  };
}

function tempDb(data) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'z-one-test-'));
  const dbPath = path.join(dir, 'store.json');
  if (data !== undefined) fs.writeFileSync(dbPath, typeof data === 'string' ? data : JSON.stringify(data));
  return { dir, dbPath };
}

async function startServer(dbPath, options = {}) {
  const server = createServer({
    dbPath,
    publicDir: path.join(__dirname, '..', 'public'),
    envValues: { ADMIN_PASSWORD: 'test-password', ...options.envValues },
    sessionTtlMs: options.sessionTtlMs,
    loginMaxFailures: options.loginMaxFailures,
    loginLockMs: options.loginLockMs
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  return { server, origin: `http://127.0.0.1:${address.port}` };
}

async function closeServer(server) {
  await new Promise(resolve => server.close(resolve));
}

function orderBody(items) {
  return {
    customer: { name: 'Test Customer', phone: '01000000000', address: 'Test address' },
    shippingArea: 'test-area',
    paymentMethod: 'cod',
    items
  };
}

test('concurrent orders preserve one stock unit and one order', async () => {
  const { dir, dbPath } = tempDb(baseDb());
  const { server, origin } = await startServer(dbPath);
  try {
    const responses = await Promise.all([
      fetch(origin + '/api/orders', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(orderBody([{ id: 'test-product', qty: 1 }]))
      }),
      fetch(origin + '/api/orders', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(orderBody([{ id: 'test-product', qty: 1 }]))
      })
    ]);
    assert.deepEqual(responses.map(r => r.status).sort(), [201, 400]);
    const stored = JSON.parse(fs.readFileSync(dbPath, 'utf8'));
    assert.equal(stored.products[0].stock, 0);
    assert.equal(stored.orders.length, 1);
    assert.equal(fs.existsSync(dbPath + '.bak'), true);
  } finally {
    await closeServer(server);
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('duplicate product entries aggregate before stock validation', async () => {
  const { dir, dbPath } = tempDb(baseDb());
  const { server, origin } = await startServer(dbPath);
  try {
    const response = await fetch(origin + '/api/orders', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(orderBody([
        { id: 'test-product', qty: 1 },
        { id: 'test-product', qty: 1 }
      ]))
    });
    assert.equal(response.status, 400);
    const stored = JSON.parse(fs.readFileSync(dbPath, 'utf8'));
    assert.equal(stored.products[0].stock, 1);
    assert.equal(stored.orders.length, 0);
  } finally {
    await closeServer(server);
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('corrupted database returns an error instead of seeding over it', async () => {
  const { dir, dbPath } = tempDb('{bad json');
  const { server, origin } = await startServer(dbPath);
  try {
    const response = await fetch(origin + '/api/products');
    assert.equal(response.status, 500);
    assert.equal(fs.readFileSync(dbPath, 'utf8'), '{bad json');
  } finally {
    await closeServer(server);
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('admin tokens expire and logout revokes them', async () => {
  const { dir, dbPath } = tempDb(baseDb());
  const { server, origin } = await startServer(dbPath, { sessionTtlMs: 20 });
  try {
    const login = await fetch(origin + '/api/admin/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ password: 'test-password' })
    });
    const { token } = await login.json();
    await new Promise(resolve => setTimeout(resolve, 40));
    const expired = await fetch(origin + '/api/admin/overview', {
      headers: { authorization: `Bearer ${token}` }
    });
    assert.equal(expired.status, 401);

    const secondLogin = await fetch(origin + '/api/admin/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ password: 'test-password' })
    });
    const second = await secondLogin.json();
    const logout = await fetch(origin + '/api/admin/logout', {
      method: 'POST',
      headers: { authorization: `Bearer ${second.token}` }
    });
    assert.equal(logout.status, 200);
    const revoked = await fetch(origin + '/api/admin/overview', {
      headers: { authorization: `Bearer ${second.token}` }
    });
    assert.equal(revoked.status, 401);
  } finally {
    await closeServer(server);
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('admin login locks after repeated failures', async () => {
  const { dir, dbPath } = tempDb(baseDb());
  const { server, origin } = await startServer(dbPath, {
    loginMaxFailures: 2,
    loginLockMs: 10000
  });
  try {
    for (let i = 0; i < 2; i += 1) {
      const failed = await fetch(origin + '/api/admin/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ password: 'wrong' })
      });
      assert.equal(failed.status, 401);
    }
    const blocked = await fetch(origin + '/api/admin/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ password: 'test-password' })
    });
    assert.equal(blocked.status, 429);
  } finally {
    await closeServer(server);
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function fakeElement(tagName) {
  return {
    tagName,
    children: [],
    dataset: {},
    style: {},
    appendChild(child) {
      this.children.push(child);
      return child;
    },
    set textContent(value) {
      this._text = String(value);
    },
    get textContent() {
      return this._text || '';
    }
  };
}

test('product renderer uses textContent and rejects unsafe image URLs', () => {
  const doc = { createElement: fakeElement };
  const unsafe = renderer.createProductCard(doc, {
    id: 'x',
    name: '<img onerror=alert(1)>',
    category: '<script>alert(1)</script>',
    tag: 'tag',
    desc: '<b>description</b>',
    price: 10,
    stock: 1,
    image: 'javascript:alert(1)'
  }, 0, n => `${n} EGP`);

  const find = (node, tag) => {
    if (node.tagName === tag) return node;
    for (const child of node.children || []) {
      const found = find(child, tag);
      if (found) return found;
    }
    return null;
  };

  assert.equal(find(unsafe, 'h3').textContent, '<img onerror=alert(1)>');
  assert.equal(find(unsafe, 'p').textContent, '<b>description</b>');
  assert.equal(find(unsafe, 'img'), null);
  assert.equal(renderer.safeImageUrl(''), null);
  assert.equal(renderer.safeImageUrl('https://example.com/image.jpg'), 'https://example.com/image.jpg');
  assert.equal(renderer.safeImageUrl('javascript:alert(1)'), null);
});

test('storefront wires the safe product renderer', () => {
  const appSource = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  const htmlSource = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
  assert.match(appSource, /ProductRenderer\.createProductCard/);
  assert.doesNotMatch(appSource, /innerHTML=list\.map/);
  assert.match(htmlSource, /src="\/product-renderer\.js"/);
});
