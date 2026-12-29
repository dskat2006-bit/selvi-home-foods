const state = {
  lang: 'bilingual', // 'bilingual' | 'ta' | 'en'
  slots: [],
  menu: [],
  activeSlot: 'all',
  searchQuery: ''
};

const $ = (sel) => document.querySelector(sel);

function showToast(message) {
  const toast = $('#toast');
  toast.textContent = message;
  toast.classList.add('show');
  setTimeout(() => toast.classList.remove('show'), 2800);
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function fetchInitialData() {
  try {
    const [slotsRes, menuRes, reviewsRes, infoRes] = await Promise.all([
      fetch('/api/slots'),
      fetch('/api/menu'),
      fetch('/api/reviews'),
      fetch('/api/kitchen-info')
    ]);
    const slotsData = await slotsRes.json();
    const menuData = await menuRes.json();
    const reviewsData = await reviewsRes.json();
    const infoData = await infoRes.json();

    state.slots = slotsData.slots || [];
    state.menu = menuData.items || [];

    renderSlots();
    renderFilterPills();
    renderMenu();
    renderKitchenInfo(infoData.info);
    renderReviews(reviewsData.reviews || []);
  } catch (err) {
    console.error('Failed to load initial data:', err);
    showToast('Unable to connect to kitchen server.');
  }
}

function renderKitchenInfo(info) {
  if (!info) return;
  $('#info-phone').textContent = info.phone || '-';
  $('#info-address-ta').textContent = info.address_ta || '-';
  $('#info-address-en').textContent = info.address_en || '-';
  $('#info-note-ta').textContent = info.pickup_note_ta || '-';
  $('#info-note-en').textContent = info.pickup_note_en || '-';
}

function renderSlots() {
  const grid = $('#slots-grid');
  grid.innerHTML = state.slots.map((slot) => {
    const isActive = state.activeSlot === slot.id;
    const count = state.menu.filter((m) => m.slot_id === slot.id && m.is_available).length;
    return `
      <button type="button" class="slot-card ${isActive ? 'active' : ''}" data-slot="${slot.id}">
        <div class="slot-top">
          <span>${slot.icon}</span>
          <span style="font-size:0.78rem;font-weight:700;opacity:0.85;">${count} items</span>
        </div>
        <div class="slot-name tamil">${slot.name_ta} · ${slot.name_en}</div>
        <div class="slot-timing">${slot.timing_label}</div>
        <div class="slot-sub">Click to view ${slot.name_en.toLowerCase()} specials</div>
      </button>
    `;
  }).join('');

  grid.querySelectorAll('.slot-card').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.activeSlot = btn.dataset.slot;
      renderSlots();
      renderFilterPills();
      renderMenu();
      document.getElementById('menu').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  });
}

function renderFilterPills() {
  const container = $('#filter-pills');
  const allActive = state.activeSlot === 'all';
  let html = `<button type="button" class="pill ${allActive ? 'active' : ''}" data-slot="all">All (${state.menu.length})</button>`;

  html += state.slots.map((slot) => {
    const active = state.activeSlot === slot.id;
    return `<button type="button" class="pill ${active ? 'active' : ''}" data-slot="${slot.id}">${slot.icon} ${slot.name_ta} · ${slot.name_en}</button>`;
  }).join('');

  container.innerHTML = html;
  container.querySelectorAll('.pill').forEach((pill) => {
    pill.addEventListener('click', () => {
      state.activeSlot = pill.dataset.slot;
      renderSlots();
      renderFilterPills();
      renderMenu();
    });
  });
}

function renderMenu() {
  const grid = $('#menu-grid');
  const q = state.searchQuery.toLowerCase().trim();

  const filtered = state.menu.filter((item) => {
    const matchesSlot = state.activeSlot === 'all' || item.slot_id === state.activeSlot;
    const matchesSearch = !q ||
      item.name_ta.toLowerCase().includes(q) ||
      item.name_en.toLowerCase().includes(q) ||
      item.description_en.toLowerCase().includes(q);
    return matchesSlot && matchesSearch;
  });

  if (filtered.length === 0) {
    grid.innerHTML = `<p style="grid-column:1/-1;color:var(--text-secondary);padding:24px 0;">No items found matching your filter.</p>`;
    return;
  }

  grid.innerHTML = filtered.map((item) => {
    const unavailable = !item.is_available;

    const titleHtml = state.lang === 'ta'
      ? `<div class="menu-title-ta">${escapeHtml(item.name_ta)}</div>`
      : state.lang === 'en'
        ? `<div class="menu-title-ta">${escapeHtml(item.name_en)}</div>`
        : `<div class="menu-title-ta">${escapeHtml(item.name_ta)}</div><div class="menu-title-en">${escapeHtml(item.name_en)}</div>`;

    const descText = state.lang === 'ta' ? item.description_ta : item.description_en;
    const unitText = state.lang === 'ta' ? item.unit_ta : item.unit_en;

    const hasPrice = item.price !== null && item.price !== undefined;
    const priceHtml = hasPrice
      ? `<span class="price">₹${item.price}</span><span class="unit">${escapeHtml(unitText)}</span>`
      : `<span class="price" style="font-size:0.92rem;color:var(--terracotta);">விலை விரைவில் · Rate on Request</span><span class="unit">${escapeHtml(unitText)}</span>`;

    const statusBadge = unavailable
      ? `<span class="status-badge status-Cancelled">Sold Out</span>`
      : `<span class="status-badge status-Ready">Available</span>`;

    return `
      <article class="menu-card ${unavailable ? 'sold-out' : ''}" id="menu-item-${item.id}">
        <div class="menu-card-media">
          <img src="${item.image_url}" alt="${escapeHtml(item.name_en)}" />
          ${item.is_popular ? `<span class="badge-popular">★ Popular</span>` : ''}
        </div>
        <div class="menu-card-body">
          <div style="font-size:0.75rem;font-weight:700;color:var(--curry-green);margin-bottom:6px;">
            ${item.slot_icon} ${item.slot_name_ta} · ${item.slot_timing}
          </div>
          ${titleHtml}
          <p class="menu-desc">${escapeHtml(descText)}</p>
          <div class="menu-card-footer">
            <div class="price-block">
              ${priceHtml}
            </div>
            ${statusBadge}
          </div>
        </div>
      </article>
    `;
  }).join('');
}

function renderReviews(reviews) {
  const list = $('#reviews-list');
  if (!reviews.length) {
    list.innerHTML = '<p>No reviews yet. Be the first to review!</p>';
    return;
  }
  list.innerHTML = reviews.map((r) => `
    <article class="review-card">
      <div class="review-head">
        <strong>${escapeHtml(r.customer_name)}</strong>
        <span class="stars">${'★'.repeat(r.rating)}${'☆'.repeat(5 - r.rating)}</span>
      </div>
      ${r.comment_ta ? `<p class="tamil" style="font-size:0.9rem;margin-bottom:4px;">${escapeHtml(r.comment_ta)}</p>` : ''}
      <p style="font-size:0.88rem;color:var(--text-secondary);">${escapeHtml(r.comment_en)}</p>
      ${r.favorite_item ? `<div style="margin-top:8px;font-size:0.78rem;font-weight:700;color:var(--terracotta);">♥ Favorite: ${escapeHtml(r.favorite_item)}</div>` : ''}
    </article>
  `).join('');
}

// Event Listeners
$('#menu-search').addEventListener('input', (e) => {
  state.searchQuery = e.target.value;
  renderMenu();
});

$('#show-all-slots-btn').addEventListener('click', () => {
  state.activeSlot = 'all';
  renderSlots();
  renderFilterPills();
  renderMenu();
});

$('#lang-toggle-btn').addEventListener('click', () => {
  const order = ['bilingual', 'ta', 'en'];
  const next = order[(order.indexOf(state.lang) + 1) % order.length];
  state.lang = next;
  const labels = { bilingual: 'தமிழ் / EN', ta: 'தமிழ் Only', en: 'English Only' };
  $('#lang-toggle-btn').textContent = labels[next];
  renderMenu();
});

$('#review-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const payload = {
    customer_name: $('#rev-name').value.trim(),
    rating: Number($('#rev-rating').value),
    favorite_item: $('#rev-fav').value.trim(),
    comment_en: $('#rev-comment').value.trim()
  };

  try {
    const res = await fetch('/api/reviews', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (res.ok) {
      $('#review-form').reset();
      showToast('Thank you for your review!');
      const revRes = await fetch('/api/reviews');
      const revData = await revRes.json();
      renderReviews(revData.reviews || []);
    }
  } catch (err) {
    showToast('Could not submit review');
  }
});

// Customer Auth & Live Auto-Notifications
let notifEventSource = null;
let currentUser = null;

async function syncCustomerAuth() {
  try {
    const res = await fetch('/api/session/current');
    const { user } = await res.json();
    currentUser = user;
    const authBtn = $('#cust-auth-btn');
    const notifBtn = $('#cust-notif-btn');

    if (user && user.role === 'customer') {
      authBtn.textContent = `${user.full_name.split(' ')[0]} (Logout)`;
      notifBtn.style.display = 'inline-flex';
      await loadCustomerNotifications();
      connectNotificationStream();
    } else if (user && user.role === 'admin') {
      authBtn.textContent = 'Admin Logged In';
      notifBtn.style.display = 'none';
    } else {
      authBtn.textContent = 'Customer Login';
      notifBtn.style.display = 'none';
      if (notifEventSource) {
        notifEventSource.close();
        notifEventSource = null;
      }
    }
  } catch (err) {
    console.error('Auth sync error:', err);
  }
}

async function loadCustomerNotifications() {
  const res = await fetch('/api/notifications');
  if (!res.ok) return;
  const { notifications, unreadCount } = await res.json();
  $('#notif-count').textContent = unreadCount;

  const list = $('#notif-list');
  if (!notifications.length) {
    list.innerHTML = '<p style="color:var(--text-secondary);">No kitchen updates yet.</p>';
    return;
  }
  list.innerHTML = notifications.map((n) => `
    <div style="padding:12px 14px;border:1px solid ${n.is_read ? 'var(--border)' : 'var(--terracotta)'};background:${n.is_read ? 'var(--surface)' : 'var(--terracotta-soft)'};border-radius:12px;margin-bottom:10px;">
      <div style="font-weight:700;font-size:0.92rem;margin-bottom:4px;">${escapeHtml(n.title_ta)}</div>
      <p class="tamil" style="font-size:0.86rem;margin-bottom:4px;">${escapeHtml(n.message_ta)}</p>
      <p style="font-size:0.82rem;color:var(--text-secondary);">${escapeHtml(n.message_en)}</p>
      <div style="font-size:0.74rem;color:var(--text-muted);margin-top:6px;">${n.created_at}</div>
    </div>
  `).join('');
}

function connectNotificationStream() {
  if (notifEventSource) notifEventSource.close();
  notifEventSource = new EventSource('/api/notifications/stream');
  notifEventSource.onmessage = async (event) => {
    try {
      const notif = JSON.parse(event.data);
      showToast(`🔔 ${notif.title_ta}`);
      await loadCustomerNotifications();
      const menuRes = await fetch('/api/menu');
      const menuData = await menuRes.json();
      state.menu = menuData.items || [];
      renderMenu();
    } catch {
      // Ignore parse errors
    }
  };
}

$('#cust-auth-btn').addEventListener('click', async () => {
  if (currentUser && currentUser.role === 'customer') {
    await fetch('/api/session/signout', { method: 'POST' });
    showToast('Logged out');
    await syncCustomerAuth();
    return;
  }
  $('#auth-backdrop').classList.add('open');
});

$('#close-auth-btn').addEventListener('click', () => {
  $('#auth-backdrop').classList.remove('open');
});

$('#tab-login').addEventListener('click', () => {
  $('#tab-login').classList.add('active');
  $('#tab-register').classList.remove('active');
  $('#cust-login-form').style.display = 'block';
  $('#cust-register-form').style.display = 'none';
});

$('#tab-register').addEventListener('click', () => {
  $('#tab-register').classList.add('active');
  $('#tab-login').classList.remove('active');
  $('#cust-register-form').style.display = 'block';
  $('#cust-login-form').style.display = 'none';
});

$('#cust-login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const errEl = $('#cust-auth-error');
  errEl.style.display = 'none';
  try {
    const res = await fetch('/api/session/signin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: $('#login-username').value.trim(),
        password: $('#login-password').value,
        expectedRole: 'customer'
      })
    });
    const data = await res.json();
    if (!res.ok) {
      errEl.textContent = data.error || 'Login failed';
      errEl.style.display = 'block';
      return;
    }
    $('#auth-backdrop').classList.remove('open');
    $('#cust-login-form').reset();
    showToast(`Welcome, ${data.user.full_name}!`);
    await syncCustomerAuth();
  } catch (err) {
    errEl.textContent = 'Network error. Please try again.';
    errEl.style.display = 'block';
  }
});

$('#cust-register-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const errEl = $('#cust-reg-error');
  errEl.style.display = 'none';
  try {
    const res = await fetch('/api/session/signup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        full_name: $('#reg-fullname').value.trim(),
        phone: $('#reg-phone').value.trim(),
        username: $('#reg-username').value.trim(),
        password: $('#reg-password').value
      })
    });
    const data = await res.json();
    if (!res.ok) {
      errEl.textContent = data.error || 'Registration failed';
      errEl.style.display = 'block';
      return;
    }
    $('#auth-backdrop').classList.remove('open');
    $('#cust-register-form').reset();
    showToast(`Account created! Welcome, ${data.user.full_name}`);
    await syncCustomerAuth();
  } catch (err) {
    errEl.textContent = 'Network error. Please try again.';
    errEl.style.display = 'block';
  }
});

$('#cust-notif-btn').addEventListener('click', async () => {
  $('#notif-backdrop').classList.add('open');
  await fetch('/api/notifications/read-all', { method: 'POST' });
  await loadCustomerNotifications();
});

$('#close-notif-btn').addEventListener('click', () => {
  $('#notif-backdrop').classList.remove('open');
});

fetchInitialData();
syncCustomerAuth();
