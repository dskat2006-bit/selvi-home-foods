const express = require('express');
const cors = require('cors');
const crypto = require('node:crypto');
const path = require('node:path');
const { db, hashPassword, verifyPassword } = require('./db/database');

const app = express();
const PORT = process.env.PORT || 3000;
const SESSION_SECRET = process.env.SESSION_SECRET || 'selvi-home-foods-secret-key-2026';

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public'), { index: false }));

// Connected SSE clients for logged-in customers
const sseClients = new Map();

function parseCookies(req) {
  const header = req.headers.cookie || '';
  const cookies = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0) {
      const k = part.slice(0, idx).trim();
      const v = decodeURIComponent(part.slice(idx + 1).trim());
      cookies[k] = v;
    }
  }
  return cookies;
}

function signToken(payload) {
  const data = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(data).digest('base64url');
  return `${data}.${sig}`;
}

function verifyToken(token) {
  if (!token || !token.includes('.')) return null;
  const [data, sig] = token.split('.');
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(data).digest('base64url');
  if (sig.length !== expected.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8'));
    if (parsed.exp && Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

function attachUser(req, res, next) {
  const cookies = parseCookies(req);
  const authHeader = req.headers.authorization || '';
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
  const token = bearer || cookies.selvi_session;
  const session = verifyToken(token);
  if (session) {
    const user = db.prepare('SELECT id, username, full_name, phone, role FROM users WHERE id = ?').get(session.id);
    req.user = user || null;
  } else {
    req.user = null;
  }
  next();
}

function requireAuth(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ error: 'Authentication required. Please log in.' });
  }
  next();
}

function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Admin or Developer login required to make changes.' });
  }
  next();
}

function broadcastNotificationToCustomers({ slot_id, title_ta, title_en, message_ta, message_en, created_by }) {
  const info = db.prepare(`
    INSERT INTO notifications (slot_id, title_ta, title_en, message_ta, message_en, created_by)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(slot_id || null, title_ta, title_en, message_ta, message_en, created_by || 'Selvi Kitchen');

  const notif = db.prepare('SELECT * FROM notifications WHERE id = ?').get(info.lastInsertRowid);
  const payload = `data: ${JSON.stringify(notif)}\n\n`;

  for (const [, resSet] of sseClients.entries()) {
    for (const clientRes of resSet) {
      try {
        clientRes.write(payload);
      } catch {
        // Ignore broken streams
      }
    }
  }
  return notif;
}

app.use(attachUser);

// Page Routes
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.get('/admin-login', (req, res) => {
  if (req.user && req.user.role === 'admin') {
    return res.redirect('/admin');
  }
  res.sendFile(path.join(__dirname, 'public', 'admin-login.html'));
});

app.get('/admin', (req, res) => {
  if (!req.user || req.user.role !== 'admin') {
    return res.redirect('/admin-login');
  }
  res.sendFile(path.join(__dirname, 'public', 'admin.html'));
});

// Session API
app.post('/api/session/signin', (req, res) => {
  try {
    const { username, password, expectedRole } = req.body;
    if (!username || !password) {
      return res.status(400).json({ error: 'Username and password are required.' });
    }

    const user = db.prepare('SELECT * FROM users WHERE LOWER(username) = LOWER(?)').get(username.trim());
    if (!user || !verifyPassword(password, user.password_hash)) {
      return res.status(401).json({ error: 'Invalid username or password.' });
    }
    if (expectedRole && user.role !== expectedRole) {
      return res.status(403).json({ error: `This login requires a ${expectedRole} account.` });
    }

    const token = signToken({
      id: user.id,
      username: user.username,
      role: user.role,
      exp: Date.now() + 7 * 24 * 60 * 60 * 1000
    });

    res.setHeader('Set-Cookie', `selvi_session=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800`);
    res.json({
      user: {
        id: user.id,
        username: user.username,
        full_name: user.full_name,
        phone: user.phone,
        role: user.role
      }
    });
  } catch (err) {
    res.status(500).json({ error: 'Login failed', details: err.message });
  }
});

app.post('/api/session/signup', (req, res) => {
  try {
    const { username, password, full_name, phone } = req.body;
    if (!username || !password || !full_name) {
      return res.status(400).json({ error: 'Username, full name, and password are required.' });
    }
    if (password.length < 4) {
      return res.status(400).json({ error: 'Password must be at least 4 characters.' });
    }

    const existing = db.prepare('SELECT id FROM users WHERE LOWER(username) = LOWER(?)').get(username.trim());
    if (existing) {
      return res.status(409).json({ error: 'Username already exists. Please choose another.' });
    }

    const info = db.prepare(`
      INSERT INTO users (username, password_hash, full_name, phone, role)
      VALUES (?, ?, ?, ?, 'customer')
    `).run(username.trim(), hashPassword(password), full_name.trim(), (phone || '').trim());

    const user = db.prepare('SELECT id, username, full_name, phone, role FROM users WHERE id = ?').get(info.lastInsertRowid);
    const token = signToken({
      id: user.id,
      username: user.username,
      role: user.role,
      exp: Date.now() + 7 * 24 * 60 * 60 * 1000
    });

    res.setHeader('Set-Cookie', `selvi_session=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800`);
    res.status(201).json({ user });
  } catch (err) {
    res.status(500).json({ error: 'Registration failed', details: err.message });
  }
});

app.post('/api/session/signout', (req, res) => {
  res.setHeader('Set-Cookie', 'selvi_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0');
  res.json({ ok: true });
});

app.get('/api/session/current', (req, res) => {
  res.json({ user: req.user || null });
});

app.get('/api/session/setup-status', (req, res) => {
  const adminCount = db.prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'admin'").get().count;
  res.json({ needsAdminSetup: adminCount === 0 });
});

app.post('/api/session/setup-admin', (req, res) => {
  try {
    const adminCount = db.prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'admin'").get().count;
    if (adminCount > 0) {
      return res.status(403).json({ error: 'Admin account is already set up. Please log in.' });
    }

    const { username, password, full_name = 'Selvi (Owner / Admin)' } = req.body;
    if (!username || !password) {
      return res.status(400).json({ error: 'Username and password are required.' });
    }
    if (password.length < 4) {
      return res.status(400).json({ error: 'Password must be at least 4 characters.' });
    }

    const existing = db.prepare('SELECT id FROM users WHERE LOWER(username) = LOWER(?)').get(username.trim());
    if (existing) {
      return res.status(409).json({ error: 'That username is already taken.' });
    }

    const info = db.prepare(`
      INSERT INTO users (username, password_hash, full_name, phone, role)
      VALUES (?, ?, ?, '', 'admin')
    `).run(username.trim(), hashPassword(password), full_name.trim());

    const user = db.prepare('SELECT id, username, full_name, phone, role FROM users WHERE id = ?').get(info.lastInsertRowid);
    const token = signToken({
      id: user.id,
      username: user.username,
      role: user.role,
      exp: Date.now() + 7 * 24 * 60 * 60 * 1000
    });

    res.setHeader('Set-Cookie', `selvi_session=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800`);
    res.status(201).json({ user });
  } catch (err) {
    res.status(500).json({ error: 'Admin setup failed', details: err.message });
  }
});

app.put('/api/session/admin-credentials', requireAdmin, (req, res) => {
  try {
    const { currentPassword, newUsername, newPassword } = req.body;
    if (!currentPassword) {
      return res.status(400).json({ error: 'Current password is required.' });
    }

    const currentAdmin = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
    if (!currentAdmin || !verifyPassword(currentPassword, currentAdmin.password_hash)) {
      return res.status(401).json({ error: 'Current password is incorrect.' });
    }

    const targetUsername = (newUsername && newUsername.trim()) ? newUsername.trim() : currentAdmin.username;
    if (targetUsername.toLowerCase() !== currentAdmin.username.toLowerCase()) {
      const conflict = db.prepare('SELECT id FROM users WHERE LOWER(username) = LOWER(?) AND id != ?').get(targetUsername, currentAdmin.id);
      if (conflict) {
        return res.status(409).json({ error: 'Username already exists.' });
      }
    }

    let nextHash = currentAdmin.password_hash;
    if (newPassword && newPassword.length > 0) {
      if (newPassword.length < 4) {
        return res.status(400).json({ error: 'New password must be at least 4 characters.' });
      }
      nextHash = hashPassword(newPassword);
    }

    db.prepare('UPDATE users SET username = ?, password_hash = ? WHERE id = ?').run(targetUsername, nextHash, currentAdmin.id);
    const updated = db.prepare('SELECT id, username, full_name, phone, role FROM users WHERE id = ?').get(currentAdmin.id);

    const token = signToken({
      id: updated.id,
      username: updated.username,
      role: updated.role,
      exp: Date.now() + 7 * 24 * 60 * 60 * 1000
    });
    res.setHeader('Set-Cookie', `selvi_session=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800`);
    res.json({ user: updated });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update credentials', details: err.message });
  }
});

// Health check
app.get('/api/health', (req, res) => {
  res.json({ ok: true, service: 'Selvi Home Foods & Snacks API', timestamp: new Date().toISOString() });
});

// Public: Time slots, Menu & Kitchen Info
app.get('/api/slots', (req, res) => {
  try {
    const slots = db.prepare('SELECT * FROM time_slots ORDER BY sort_order ASC').all();
    res.json({ slots });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load time slots', details: err.message });
  }
});

app.get('/api/kitchen-info', (req, res) => {
  try {
    const info = db.prepare('SELECT * FROM kitchen_info WHERE id = 1').get();
    res.json({ info });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load kitchen info', details: err.message });
  }
});

app.put('/api/kitchen-info', requireAdmin, (req, res) => {
  try {
    const existing = db.prepare('SELECT * FROM kitchen_info WHERE id = 1').get();
    const {
      phone = existing.phone,
      address_ta = existing.address_ta,
      address_en = existing.address_en,
      pickup_note_ta = existing.pickup_note_ta,
      pickup_note_en = existing.pickup_note_en
    } = req.body;

    db.prepare(`
      UPDATE kitchen_info
      SET phone = ?, address_ta = ?, address_en = ?, pickup_note_ta = ?, pickup_note_en = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = 1
    `).run(phone.trim(), address_ta.trim(), address_en.trim(), pickup_note_ta.trim(), pickup_note_en.trim());

    const updated = db.prepare('SELECT * FROM kitchen_info WHERE id = 1').get();
    res.json({ info: updated });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update kitchen info', details: err.message });
  }
});

app.get('/api/menu', (req, res) => {
  try {
    const { slot, available } = req.query;
    let sql = `
      SELECT m.*, t.name_ta AS slot_name_ta, t.name_en AS slot_name_en,
             t.timing_label AS slot_timing, t.icon AS slot_icon
      FROM menu_items m
      JOIN time_slots t ON m.slot_id = t.id
      WHERE 1=1
    `;
    const params = [];

    if (slot && slot !== 'all') {
      sql += ' AND m.slot_id = ?';
      params.push(slot);
    }
    if (available === '1' || available === 'true') {
      sql += ' AND m.is_available = 1';
    }

    sql += ' ORDER BY t.sort_order ASC, m.id ASC';
    const items = db.prepare(sql).all(...params);
    res.json({ items });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load menu items', details: err.message });
  }
});

function normalizePrice(val) {
  if (val === null || val === undefined || val === '') return null;
  const num = Number(val);
  return Number.isFinite(num) && num > 0 ? Math.round(num) : null;
}

// Admin Protected: Add new menu item (with owner-set rate & auto-notification)
app.post('/api/menu', requireAdmin, (req, res) => {
  try {
    const {
      slot_id, name_ta, name_en, description_ta, description_en,
      price, unit_ta, unit_en, image_url, is_available = 1, is_popular = 0
    } = req.body;

    if (!slot_id || !name_ta || !name_en) {
      return res.status(400).json({ error: 'slot_id, name_ta, and name_en are required' });
    }

    const slot = db.prepare('SELECT * FROM time_slots WHERE id = ?').get(slot_id);
    if (!slot) {
      return res.status(400).json({ error: 'Invalid slot_id' });
    }

    const cleanPrice = normalizePrice(price);

    const info = db.prepare(`
      INSERT INTO menu_items (
        slot_id, name_ta, name_en, description_ta, description_en,
        price, unit_ta, unit_en, image_url, is_available, is_popular
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      slot_id,
      name_ta.trim(),
      name_en.trim(),
      (description_ta || name_ta).trim(),
      (description_en || name_en).trim(),
      cleanPrice,
      (unit_ta || '1 பிளேட்').trim(),
      (unit_en || '1 Plate').trim(),
      image_url || slot.banner_image,
      is_available ? 1 : 0,
      is_popular ? 1 : 0
    );

    const created = db.prepare('SELECT * FROM menu_items WHERE id = ?').get(info.lastInsertRowid);

    const rateTextTa = cleanPrice !== null ? `₹${cleanPrice} (${created.unit_ta})` : 'விலை விரைவில் அறிவிக்கப்படும்';
    const rateTextEn = cleanPrice !== null ? `₹${cleanPrice} (${created.unit_en})` : 'Rate to be announced';

    const notif = broadcastNotificationToCustomers({
      slot_id,
      title_ta: `${slot.icon} ${slot.name_ta} புதிய உணவு: ${created.name_ta}`,
      title_en: `${slot.icon} New ${slot.name_en} Dish: ${created.name_en}`,
      message_ta: `${slot.name_ta} (${slot.timing_label}) மெனுவில் "${created.name_ta}" (${rateTextTa}) சேர்க்கப்பட்டுள்ளது!`,
      message_en: `"${created.name_en}" has been added to ${slot.name_en} (${slot.timing_label}) — ${rateTextEn}.`,
      created_by: req.user.username
    });

    res.status(201).json({ item: created, notification: notif });
  } catch (err) {
    res.status(500).json({ error: 'Failed to create menu item', details: err.message });
  }
});

// Admin Protected: Update menu item price/unit/availability (auto-notifies logged-in customers)
app.put('/api/menu/:id', requireAdmin, (req, res) => {
  try {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM menu_items WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ error: 'Menu item not found' });
    }

    const {
      slot_id = existing.slot_id,
      name_ta = existing.name_ta,
      name_en = existing.name_en,
      description_ta = existing.description_ta,
      description_en = existing.description_en,
      price = existing.price,
      unit_ta = existing.unit_ta,
      unit_en = existing.unit_en,
      image_url = existing.image_url,
      is_available = existing.is_available,
      is_popular = existing.is_popular
    } = req.body;

    const cleanPrice = normalizePrice(price);

    db.prepare(`
      UPDATE menu_items SET
        slot_id = ?, name_ta = ?, name_en = ?, description_ta = ?, description_en = ?,
        price = ?, unit_ta = ?, unit_en = ?, image_url = ?, is_available = ?,
        is_popular = ?
      WHERE id = ?
    `).run(
      slot_id, name_ta, name_en, description_ta, description_en,
      cleanPrice, unit_ta, unit_en, image_url, is_available ? 1 : 0,
      is_popular ? 1 : 0, id
    );

    const updated = db.prepare('SELECT * FROM menu_items WHERE id = ?').get(id);
    const slot = db.prepare('SELECT * FROM time_slots WHERE id = ?').get(updated.slot_id);

    const statusTextTa = updated.is_available ? 'இப்போது கிடைக்கும்' : 'தற்போது இல்லை';
    const statusTextEn = updated.is_available ? 'Available Now' : 'Currently Unavailable';
    const rateTa = updated.price !== null ? `₹${updated.price} (${updated.unit_ta})` : 'விலை விரைவில்';
    const rateEn = updated.price !== null ? `₹${updated.price} (${updated.unit_en})` : 'Ask Kitchen';

    const notif = broadcastNotificationToCustomers({
      slot_id: updated.slot_id,
      title_ta: `${slot.icon} ${slot.name_ta} விலை & மெனு அப்டேட்: ${updated.name_ta}`,
      title_en: `${slot.icon} ${slot.name_en} Rate Update: ${updated.name_en}`,
      message_ta: `${slot.name_ta} நேர உணவு "${updated.name_ta}" — ${rateTa} (${statusTextTa}).`,
      message_en: `${slot.name_en} item "${updated.name_en}" — ${rateEn} (${statusTextEn}).`,
      created_by: req.user.username
    });

    res.json({ item: updated, notification: notif });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update menu item', details: err.message });
  }
});

// Admin Protected: Delete menu item
app.delete('/api/menu/:id', requireAdmin, (req, res) => {
  try {
    const id = Number(req.params.id);
    const result = db.prepare('DELETE FROM menu_items WHERE id = ?').run(id);
    if (result.changes === 0) {
      return res.status(404).json({ error: 'Menu item not found' });
    }
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete menu item', details: err.message });
  }
});

// Customer Notifications (Auto-delivered to logged-in customers)
app.get('/api/notifications', requireAuth, (req, res) => {
  try {
    const rows = db.prepare(`
      SELECT n.*,
             CASE WHEN r.user_id IS NOT NULL THEN 1 ELSE 0 END AS is_read
      FROM notifications n
      LEFT JOIN notification_reads r
        ON r.notification_id = n.id AND r.user_id = ?
      ORDER BY n.id DESC
      LIMIT 30
    `).all(req.user.id);

    const unreadCount = rows.filter((r) => !r.is_read).length;
    res.json({ notifications: rows, unreadCount });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch notifications', details: err.message });
  }
});

app.post('/api/notifications/read-all', requireAuth, (req, res) => {
  try {
    const unread = db.prepare(`
      SELECT id FROM notifications
      WHERE id NOT IN (SELECT notification_id FROM notification_reads WHERE user_id = ?)
    `).all(req.user.id);

    const insertRead = db.prepare('INSERT OR IGNORE INTO notification_reads (notification_id, user_id) VALUES (?, ?)');
    for (const row of unread) {
      insertRead.run(row.id, req.user.id);
    }
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'Failed to mark notifications read', details: err.message });
  }
});

app.get('/api/notifications/stream', requireAuth, (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  if (!sseClients.has(req.user.id)) {
    sseClients.set(req.user.id, new Set());
  }
  sseClients.get(req.user.id).add(res);
  res.write('event: connected\ndata: {"ok":true}\n\n');

  req.on('close', () => {
    const set = sseClients.get(req.user.id);
    if (set) {
      set.delete(res);
      if (set.size === 0) sseClients.delete(req.user.id);
    }
  });
});

// Admin Protected: Manual broadcast & notification log
app.post('/api/notifications/broadcast', requireAdmin, (req, res) => {
  try {
    const { slot_id = 'morning', title_ta, title_en, message_ta, message_en } = req.body;
    if (!message_en && !message_ta) {
      return res.status(400).json({ error: 'Message content is required.' });
    }
    const notif = broadcastNotificationToCustomers({
      slot_id,
      title_ta: (title_ta || '📢 செல்வி கிச்சன் அறிவிப்பு').trim(),
      title_en: (title_en || '📢 Selvi Kitchen Update').trim(),
      message_ta: (message_ta || message_en).trim(),
      message_en: (message_en || message_ta).trim(),
      created_by: req.user.username
    });
    res.status(201).json({ notification: notif });
  } catch (err) {
    res.status(500).json({ error: 'Failed to broadcast notification', details: err.message });
  }
});

app.get('/api/admin/notifications', requireAdmin, (req, res) => {
  try {
    const notifications = db.prepare('SELECT * FROM notifications ORDER BY id DESC LIMIT 25').all();
    const customerCount = db.prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'customer'").get().count;
    res.json({ notifications, customerCount });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch notification log', details: err.message });
  }
});

// Public: Reviews
app.get('/api/reviews', (req, res) => {
  try {
    const reviews = db.prepare('SELECT * FROM reviews ORDER BY id DESC').all();
    res.json({ reviews });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load reviews', details: err.message });
  }
});

app.post('/api/reviews', (req, res) => {
  try {
    const { customer_name, rating, comment_ta = '', comment_en, favorite_item = '' } = req.body;
    if (!customer_name || !comment_en || !rating) {
      return res.status(400).json({ error: 'customer_name, rating, and comment are required' });
    }
    const clampedRating = Math.min(5, Math.max(1, Number(rating)));
    const info = db.prepare(`
      INSERT INTO reviews (customer_name, rating, comment_ta, comment_en, favorite_item)
      VALUES (?, ?, ?, ?, ?)
    `).run(customer_name.trim(), clampedRating, comment_ta.trim(), comment_en.trim(), favorite_item.trim());

    const review = db.prepare('SELECT * FROM reviews WHERE id = ?').get(info.lastInsertRowid);
    res.status(201).json({ review });
  } catch (err) {
    res.status(500).json({ error: 'Failed to submit review', details: err.message });
  }
});

// Admin Protected: Dashboard Stats
app.get('/api/stats', requireAdmin, (req, res) => {
  try {
    const totalItems = db.prepare('SELECT COUNT(*) AS count FROM menu_items').get().count;
    const availableItems = db.prepare('SELECT COUNT(*) AS count FROM menu_items WHERE is_available = 1').get().count;
    const pricedItems = db.prepare('SELECT COUNT(*) AS count FROM menu_items WHERE price IS NOT NULL').get().count;
    const customerCount = db.prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'customer'").get().count;

    res.json({
      stats: {
        totalItems,
        availableItems,
        pricedItems,
        customerCount
      }
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load stats', details: err.message });
  }
});

app.listen(PORT, () => {
  console.log(`Selvi Home Foods & Snacks server running at http://localhost:${PORT}`);
});
