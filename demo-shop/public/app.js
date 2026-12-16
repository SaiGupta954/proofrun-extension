// Lumen & Co. — the Proofrun demo shop. Plain JS, hash routes, cart in localStorage.
const $app = document.getElementById('app');
const money = (n) => `$${n.toFixed(2)}`;
const store = {
  get cart() { return JSON.parse(localStorage.getItem('cart') || '[]'); },
  set cart(v) { localStorage.setItem('cart', JSON.stringify(v)); renderHeader(); },
  get user() { return JSON.parse(localStorage.getItem('user') || 'null'); },
  set user(v) {
    if (v) localStorage.setItem('user', JSON.stringify(v));
    else localStorage.removeItem('user');
    renderHeader();
  },
  get promo() { return localStorage.getItem('promo') || ''; },
  set promo(v) {
    if (v) localStorage.setItem('promo', v);
    else localStorage.removeItem('promo');
  },
};
let bugs = new Set();
let products = [];
const EMOJI = { 'tee-blue': '👕', mug: '☕', tote: '👜', stickers: '✨' };
const TINT = { 'tee-blue': '#dbeafe', mug: '#fde7d4', tote: '#ece6da', stickers: '#f3e8ff' };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

async function api(path, body) {
  const res = await fetch(path, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : undefined);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || `HTTP ${res.status}`), { status: res.status });
  return data;
}

function renderHeader() {
  const count = store.cart.reduce((n, l) => n + l.qty, 0);
  document.getElementById('cart-count').textContent = count;
  const u = store.user;
  document.getElementById('account').innerHTML = u
    ? `<span class="muted">Hi, ${esc(u.name)}</span> <button class="secondary" id="logout">Log out</button>`
    : `<a href="/#/login">Log in</a>`;
  document.getElementById('logout')?.addEventListener('click', () => { store.user = null; location.hash = '#/login'; });
  document.getElementById('bug-badge').innerHTML = bugs.size ? `<span class="badge">${bugs.size} on</span>` : '';
}

function totals() {
  const lines = store.cart.map((l) => ({ ...l, product: products.find((p) => p.id === l.id) })).filter((l) => l.product);
  const subtotal = lines.reduce((s, l) => s + l.product.price * l.qty, 0);
  const promoValid = store.promo === 'SAVE10';
  const discount = promoValid && !bugs.has('promo-ignored') ? Math.round(subtotal * 10) / 100 : 0;
  const hidden = bugs.has('wrong-total') && lines.length ? 2.5 : 0;
  return { lines, subtotal, discount, promoValid, total: subtotal - discount + hidden };
}

function addToCart(id) {
  const realId = bugs.has('add-wrong-item') && id === 'tee-blue' ? 'mug' : id;
  const cart = store.cart;
  const line = cart.find((l) => l.id === realId);
  if (line) line.qty += 1; else cart.push({ id: realId, qty: 1 });
  store.cart = cart;
  const p = products.find((x) => x.id === id);
  flash(`Added ${p.name} to your cart.`);
}

function flash(msg) {
  const el = document.getElementById('flash');
  if (el) { el.textContent = msg; el.hidden = false; }
}

const views = {
  async login() {
    if (store.user) return (location.hash = '#/shop');
    $app.innerHTML = `
      <div class="narrow">
        <h1>Log in</h1><p class="sub">Use the demo account to try checkout.</p>
        <form class="card" id="login-form" novalidate>
          <div id="login-error" class="error" role="alert" hidden></div>
          <label>Email<input id="email" name="email" type="email" autocomplete="username" required></label>
          <label>Password<input id="password" name="password" type="password" autocomplete="current-password" required></label>
          <button type="submit" class="primary" style="width:100%">Sign in</button>
        </form>
      </div>`;
    document.getElementById('login-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const err = document.getElementById('login-error');
      err.hidden = true;
      try {
        store.user = await api('/api/login', { email: e.target.email.value, password: e.target.password.value });
        location.hash = '#/shop?welcome=1';
      } catch (ex) {
        err.textContent = ex.message;
        err.hidden = false;
      }
    });
  },

  async shop(params) {
    $app.innerHTML = `<h1>Shop</h1><p class="sub" id="greeting"></p><div class="notice" id="flash" role="status" hidden></div>
      <div class="row" style="margin-bottom:18px"><label style="flex:1;margin:0">Search products<input id="search" type="search" placeholder="Search products" value="${esc(params.get('q') ?? '')}"></label></div>
      <div id="products" class="grid"><p class="spinner">Loading products…</p></div>`;
    const u = store.user;
    document.getElementById('greeting').textContent = u ? (params.get('welcome') ? `Welcome back, ${u.name}!` : `Signed in as ${u.email}`) : 'Browse our small collection.';
    if (!products.length) products = (await api('/api/products')).products;
    const draw = () => {
      const q = document.getElementById('search').value.trim().toLowerCase();
      const list = products.filter((p) => !q || p.name.toLowerCase().includes(q));
      document.getElementById('products').innerHTML = list.length
        ? list.map((p) => `
          <article class="card product" aria-label="${esc(p.name)}">
            <div class="swatch" style="background:${TINT[p.id]}" aria-hidden="true">${EMOJI[p.id]}</div>
            <h3>${esc(p.name)}</h3><p>${esc(p.blurb)}</p>
            <div class="row"><span class="price">${money(p.price)}</span><span class="spacer"></span>
            <button data-add="${p.id}" aria-label="Add ${esc(p.name)} to cart">Add to cart</button></div>
          </article>`).join('')
        : `<p class="muted">No products match “${esc(q)}”.</p>`;
      document.querySelectorAll('[data-add]').forEach((b) => b.addEventListener('click', () => addToCart(b.dataset.add)));
    };
    document.getElementById('search').addEventListener('input', draw);
    draw();
  },

  async cart() {
    if (!products.length) products = (await api('/api/products')).products;
    const t = totals();
    if (bugs.has('console-error')) setTimeout(() => { const cfg = undefined; console.log(cfg.currency); }, 0);
    const checkoutLabel = bugs.has('renamed-checkout') ? 'Proceed to payment' : 'Checkout';
    $app.innerHTML = `<h1>Your cart</h1><p class="sub">${t.lines.length ? 'Review your items.' : 'Your cart is empty.'}</p>
      ${t.lines.length ? `
      <div class="card">
        <table class="lines">${t.lines.map((l) => `
          <tr><td><strong>${esc(l.product.name)}</strong><div class="muted">${money(l.product.price)} each</div></td>
          <td><span class="qty"><button class="secondary" data-dec="${l.id}" aria-label="Decrease ${esc(l.product.name)}">−</button>
          <span aria-label="Quantity of ${esc(l.product.name)}">${l.qty}</span>
          <button class="secondary" data-inc="${l.id}" aria-label="Increase ${esc(l.product.name)}">+</button></span></td>
          <td class="num">${money(l.product.price * l.qty)}</td>
          <td class="num"><button class="secondary" data-rm="${l.id}">Remove</button></td></tr>`).join('')}
        </table>
        <form class="row" id="promo-form" style="margin-top:16px">
          <label style="margin:0;flex:1">Promo code<input id="promo" name="promo" value="${esc(store.promo)}" placeholder="Promo code"></label>
          <button class="secondary" type="submit" style="align-self:flex-end">Apply</button>
        </form>
        <div id="promo-msg"></div>
        <div class="summary">
          <div class="row"><span>Subtotal</span><span class="spacer"></span><span>${money(t.subtotal)}</span></div>
          ${t.promoValid ? `<div class="row"><span>Discount (SAVE10)</span><span class="spacer"></span><span>−${money(t.discount)}</span></div>` : ''}
          <div class="row"><span>Shipping</span><span class="spacer"></span><span>Free</span></div>
          <div class="row total"><span>Total</span><span class="spacer"></span><span id="total">${money(t.total)}</span></div>
          <button class="primary" id="checkout">${checkoutLabel}</button>
        </div>
      </div>` : `<a class="btn" href="/#/shop">Continue shopping</a>`}`;
    const change = (id, d) => {
      const cart = store.cart.map((l) => (l.id === id ? { ...l, qty: l.qty + d } : l)).filter((l) => l.qty > 0);
      store.cart = cart;
      views.cart();
    };
    document.querySelectorAll('[data-inc]').forEach((b) => b.addEventListener('click', () => change(b.dataset.inc, 1)));
    document.querySelectorAll('[data-dec]').forEach((b) => b.addEventListener('click', () => change(b.dataset.dec, -1)));
    document.querySelectorAll('[data-rm]').forEach((b) => b.addEventListener('click', () => change(b.dataset.rm, -999)));
    document.getElementById('promo-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const code = e.target.promo.value.trim().toUpperCase();
      store.promo = code === 'SAVE10' ? code : '';
      views.cart().then(() => {
        document.getElementById('promo-msg').innerHTML = code === 'SAVE10'
          ? '<div class="notice" role="status">Promo code applied: 10% off.</div>'
          : '<div class="error" role="alert">That promo code is not valid.</div>';
      });
    });
    document.getElementById('checkout')?.addEventListener('click', () => (location.hash = '#/checkout'));
  },

  async checkout() {
    if (!store.user) return (location.hash = '#/login');
    if (!products.length) products = (await api('/api/products')).products;
    const t = totals();
    if (!t.lines.length) return (location.hash = '#/cart');
    $app.innerHTML = `<div class="narrow"><h1>Checkout</h1><p class="sub">Total to pay: <strong id="pay-total">${money(t.total)}</strong></p>
      <form class="card" id="checkout-form">
        <div id="checkout-error" class="error" role="alert" hidden></div>
        <label>Full name<input name="name" autocomplete="name" required></label>
        <label>Address<input name="address" autocomplete="street-address" required></label>
        <label>Card number<input name="card" autocomplete="cc-number" inputmode="numeric" placeholder="4242 4242 4242 4242" required></label>
        <button class="primary" type="submit" style="width:100%">Place order</button>
        <p class="muted" style="font-size:12px;margin:10px 0 0">Demo only. Use the test card 4242 4242 4242 4242. Nothing is charged.</p>
      </form></div>`;
    document.getElementById('checkout-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = e.target;
      const err = document.getElementById('checkout-error');
      err.hidden = true;
      if (!f.name.value.trim() || !f.address.value.trim() || f.card.value.replace(/\s/g, '').length < 12) {
        err.textContent = 'Please fill in your name, address and card number.';
        err.hidden = false;
        return;
      }
      try {
        const { order } = await api('/api/checkout', { items: store.cart, total: t.total });
        store.cart = [];
        store.promo = '';
        location.hash = `#/done?order=${order}&total=${t.total.toFixed(2)}`;
      } catch (ex) {
        console.error('Checkout failed:', ex.message);
        err.textContent = 'Something went wrong placing your order. Please try again.';
        err.hidden = false;
      }
    });
  },

  async done(params) {
    $app.innerHTML = `<div class="narrow card" style="text-align:center">
      <div style="font-size:44px">🎉</div><h1>Order confirmed</h1>
      <p>Thank you! Your order number is <strong id="order-number">${esc(params.get('order') ?? '')}</strong>.</p>
      <p class="muted">Amount paid: ${money(Number(params.get('total') ?? 0))}</p>
      <a class="btn" href="/#/shop">Back to shop</a></div>`;
  },

  async bugs() {
    const { bugs: on, all } = await api('/api/bugs');
    bugs = new Set(on);
    renderHeader();
    $app.innerHTML = `<h1>Bug switches</h1><p class="sub">Turn on a bug, then run a Proofrun test and watch it fail. Changes apply immediately.</p>
      <div class="card">${Object.entries(all).map(([id, label]) => `
        <div class="bug"><label class="switch"><input type="checkbox" aria-label="${esc(label)}" data-bug="${id}" ${on.includes(id) ? 'checked' : ''}><span></span></label>
        <div><div>${esc(label)}</div><code>${id}</code></div></div>`).join('')}
        <div class="row" style="margin-top:14px"><button class="secondary" id="all-off">Turn all off</button>
        <span class="spacer"></span><button class="secondary" id="reset-shop">Reset cart and login</button></div></div>
      <p class="muted" style="margin-top:16px">Tip: start the server with <code>BUGS=wrong-total,checkout-500 pnpm demo</code> to begin with bugs on.</p>`;
    document.querySelectorAll('[data-bug]').forEach((i) => i.addEventListener('change', async () => {
      await api('/api/bugs', { bug: i.dataset.bug, on: i.checked });
      views.bugs();
    }));
    document.getElementById('all-off').addEventListener('click', async () => { await api('/api/bugs', { bug: '*' }); views.bugs(); });
    document.getElementById('reset-shop').addEventListener('click', () => { localStorage.clear(); renderHeader(); });
  },
};

async function route() {
  try {
    bugs = new Set((await api('/api/bugs')).bugs);
  } catch { /* server down */ }
  if (location.pathname === '/bugs') return views.bugs();
  const [path, query] = (location.hash.slice(2) || 'shop').split('?');
  const view = views[path] ?? views.shop;
  renderHeader();
  await view(new URLSearchParams(query ?? ''));
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', route);
route();
