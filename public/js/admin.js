const $ = (sel) => document.querySelector(sel);

function showToast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  setTimeout(() => t.classList.remove('show'), 2800);
}

async function ensureAdminAuth() {
  const res = await fetch('/api/session/current');
  const { user } = await res.json();
  if (!user || user.role !== 'admin') {
    window.location.href = '/admin-login';
    return false;
  }
  $('#admin-user-label').textContent = `Logged in as ${user.full_name} (${user.username})`;
  return true;
}

async function loadAllAdminData() {
  const ok = await ensureAdminAuth();
  if (!ok) return;
  await Promise.all([loadStats(), loadMenu(), loadKitchenInfo(), loadNotificationLog()]);
}

async function loadStats() {
  const res = await fetch('/api/stats');
  if (res.status === 401 || res.status === 403) {
    window.location.href = '/admin-login';
    return;
  }
  const { stats } = await res.json();
  $('#stat-total-items').textContent = stats.totalItems;
  $('#stat-available-items').textContent = stats.availableItems;
  $('#stat-priced-items').textContent = `${stats.pricedItems} / ${stats.totalItems}`;
  $('#stat-customers').textContent = stats.customerCount;
}

async function loadKitchenInfo() {
  const res = await fetch('/api/kitchen-info');
  if (!res.ok) return;
  const { info } = await res.json();
  if (!info) return;
  $('#ki-phone').value = info.phone || '';
  $('#ki-addr-ta').value = info.address_ta || '';
  $('#ki-addr-en').value = info.address_en || '';
  $('#ki-note-ta').value = info.pickup_note_ta || '';
  $('#ki-note-en').value = info.pickup_note_en || '';
}

async function loadMenu() {
  const res = await fetch('/api/menu');
  const { items } = await res.json();
  const tbody = $('#menu-tbody');

  tbody.innerHTML = items.map((item) => `
    <tr>
      <td>
        <strong class="tamil">${item.name_ta}</strong><br>
        <span style="font-size:0.8rem;color:var(--text-secondary);">${item.name_en}</span>
      </td>
      <td style="font-size:0.82rem;">${item.slot_icon} ${item.slot_name_en}</td>
      <td>
        <input type="number" class="menu-price-input" data-id="${item.id}" value="${item.price ?? ''}" placeholder="Set ₹" min="1" style="width:80px;padding:6px 8px;border:1px solid var(--border-strong);border-radius:8px;" />
      </td>
      <td>
        <input type="text" class="menu-unit-input" data-id="${item.id}" value="${item.unit_en}" style="width:92px;padding:6px 8px;border:1px solid var(--border-strong);border-radius:8px;font-size:0.8rem;" />
      </td>
      <td>
        <label style="display:inline-flex;align-items:center;gap:6px;font-size:0.82rem;cursor:pointer;">
          <input type="checkbox" class="menu-avail-check" data-id="${item.id}" ${item.is_available ? 'checked' : ''} />
          <span>${item.is_available ? 'Available' : 'Sold Out'}</span>
        </label>
      </td>
      <td style="white-space:nowrap;">
        <button type="button" class="btn btn-primary btn-sm save-menu-btn" data-id="${item.id}">Save</button>
        <button type="button" class="btn btn-secondary btn-sm delete-menu-btn" data-id="${item.id}" title="Delete">🗑</button>
      </td>
    </tr>
  `).join('');

  tbody.querySelectorAll('.save-menu-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.id;
      const rawPrice = tbody.querySelector(`.menu-price-input[data-id="${id}"]`).value.trim();
      const price = rawPrice === '' ? null : Number(rawPrice);
      const unit_en = tbody.querySelector(`.menu-unit-input[data-id="${id}"]`).value.trim();
      const is_available = tbody.querySelector(`.menu-avail-check[data-id="${id}"]`).checked ? 1 : 0;

      const res = await fetch(`/api/menu/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ price, unit_en, unit_ta: unit_en, is_available })
      });
      if (res.ok) {
        showToast('Rate updated & customers notified automatically!');
        loadAllAdminData();
      } else {
        const err = await res.json();
        showToast(err.error || 'Update failed');
      }
    });
  });

  tbody.querySelectorAll('.delete-menu-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.id;
      const res = await fetch(`/api/menu/${id}`, { method: 'DELETE' });
      if (res.ok) {
        showToast('Dish removed');
        loadAllAdminData();
      }
    });
  });
}

async function loadNotificationLog() {
  const res = await fetch('/api/admin/notifications');
  if (!res.ok) return;
  const { notifications, customerCount } = await res.json();
  $('#customer-count-badge').textContent = `${customerCount} Registered Customers`;
  const log = $('#admin-notifications-log');
  if (!notifications.length) {
    log.innerHTML = '<p style="color:var(--text-secondary);font-size:0.86rem;">No notifications sent yet.</p>';
    return;
  }
  log.innerHTML = notifications.map((n) => `
    <div style="padding:10px 12px;border:1px solid var(--border);border-radius:10px;background:var(--bg-cream);">
      <div style="font-weight:700;font-size:0.86rem;">${n.title_ta}</div>
      <div style="font-size:0.82rem;color:var(--text-secondary);margin:2px 0;">${n.message_ta}</div>
      <div style="font-size:0.74rem;color:var(--text-muted);">${n.created_at} • by ${n.created_by}</div>
    </div>
  `).join('');
}

$('#add-dish-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const rawPrice = $('#new-price').value.trim();
  const payload = {
    slot_id: $('#new-slot').value,
    name_ta: $('#new-name-ta').value.trim(),
    name_en: $('#new-name-en').value.trim(),
    price: rawPrice === '' ? null : Number(rawPrice),
    unit_ta: $('#new-unit-en').value.trim(),
    unit_en: $('#new-unit-en').value.trim(),
    description_ta: $('#new-desc-en').value.trim() || $('#new-name-ta').value.trim(),
    description_en: $('#new-desc-en').value.trim() || $('#new-name-en').value.trim()
  };

  const res = await fetch('/api/menu', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });

  if (res.ok) {
    $('#add-dish-form').reset();
    showToast('New item added & auto-message sent to customers!');
    loadAllAdminData();
  } else {
    const err = await res.json();
    showToast(err.error || 'Failed to add dish');
  }
});

$('#kitchen-info-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const payload = {
    phone: $('#ki-phone').value.trim(),
    address_ta: $('#ki-addr-ta').value.trim(),
    address_en: $('#ki-addr-en').value.trim(),
    pickup_note_ta: $('#ki-note-ta').value.trim(),
    pickup_note_en: $('#ki-note-en').value.trim()
  };
  const res = await fetch('/api/kitchen-info', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  if (res.ok) {
    showToast('Home kitchen details updated!');
    loadKitchenInfo();
  }
});

$('#broadcast-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const slot_id = $('#bc-slot').value;
  const title = $('#bc-title').value.trim();
  const msg = $('#bc-msg').value.trim();
  const res = await fetch('/api/notifications/broadcast', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      slot_id,
      title_ta: title || undefined,
      title_en: title || undefined,
      message_ta: msg,
      message_en: msg
    })
  });
  if (res.ok) {
    $('#broadcast-form').reset();
    showToast('Announcement sent to all logged-in customers!');
    loadNotificationLog();
  }
});

$('#admin-creds-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const payload = {
    currentPassword: $('#cred-current-pass').value,
    newUsername: $('#cred-new-user').value.trim(),
    newPassword: $('#cred-new-pass').value
  };
  const res = await fetch('/api/session/admin-credentials', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  const data = await res.json();
  if (res.ok) {
    $('#admin-creds-form').reset();
    showToast(`Admin credentials updated (${data.user.username})!`);
    loadAllAdminData();
  } else {
    showToast(data.error || 'Failed to update credentials');
  }
});

$('#admin-logout-btn').addEventListener('click', async () => {
  await fetch('/api/session/signout', { method: 'POST' });
  window.location.href = '/admin-login';
});

$('#refresh-admin-btn').addEventListener('click', loadAllAdminData);

loadAllAdminData();
