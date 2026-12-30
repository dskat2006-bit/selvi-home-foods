const { DatabaseSync } = require('node:sqlite');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const DB_DIR = process.env.DB_DIR || process.env.RAILWAY_VOLUME_MOUNT_PATH || __dirname;
fs.mkdirSync(DB_DIR, { recursive: true });
const DB_PATH = path.join(DB_DIR, 'selvi_foods.db');
const SCHEMA_PATH = path.join(__dirname, 'schema.sql');

const db = new DatabaseSync(DB_PATH);

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password, storedHash) {
  const [salt, key] = String(storedHash || '').split(':');
  if (!salt || !key) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(key, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

function initDatabase() {
  const schema = fs.readFileSync(SCHEMA_PATH, 'utf8');
  db.exec(schema);

  const slotCount = db.prepare('SELECT COUNT(*) AS count FROM time_slots').get().count;
  if (slotCount === 0) {
    seedTimeSlots();
    seedMenuItems();
    seedKitchenInfo();
    seedReviews();
  }

  seedUsersAndNotifications();
}

function seedUsersAndNotifications() {
  const customerCount = db.prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'customer'").get().count;
  if (customerCount === 0) {
    db.prepare(`
      INSERT INTO users (username, password_hash, full_name, phone, role)
      VALUES (?, ?, ?, ?, ?)
    `).run('priya', hashPassword('Priya@123'), 'Priya Karthik', '9876543211', 'customer');
  }

  const notifCount = db.prepare('SELECT COUNT(*) AS count FROM notifications').get().count;
  if (notifCount === 0) {
    db.prepare(`
      INSERT INTO notifications (slot_id, title_ta, title_en, message_ta, message_en, created_by)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(
      'morning',
      '🌅 செல்வி ஹோம் ஃபுட்ஸ் வரவேற்பு!',
      '🌅 Welcome to Selvi Home Foods!',
      'காலை, மதியம், மாலை மற்றும் இரவு நேர வீட்டு உணவு & ஸ்நாக்ஸ் விவரங்களை இங்கே பார்க்கலாம்.',
      'Check our daily Morning, Afternoon, Evening & Night homemade menu and rates here.',
      'selvi_admin'
    );
  }
}

function seedTimeSlots() {
  const insertSlot = db.prepare(`
    INSERT INTO time_slots (id, name_ta, name_en, timing_label, icon, banner_image, sort_order)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  const slots = [
    ['morning', 'காலை', 'Morning', '7:00 – 10:30 AM', '🌅', '/images/morning.jpg', 1],
    ['afternoon', 'மதியம்', 'Afternoon', '12:30 – 3:30 PM', '☀️', '/images/afternoon.jpg', 2],
    ['evening', 'மாலை', 'Evening', '4:00 – 7:00 PM', '🌆', '/images/evening.jpg', 3],
    ['night', 'இரவு', 'Night', '7:30 – 9:00 PM', '🌙', '/images/night.jpg', 4]
  ];

  for (const s of slots) {
    insertSlot.run(...s);
  }
}

function seedMenuItems() {
  const insertItem = db.prepare(`
    INSERT INTO menu_items (
      slot_id, name_ta, name_en, description_ta, description_en,
      price, unit_ta, unit_en, image_url, is_available, is_popular
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  // Prices are intentionally NULL so only the owner-defined prices are displayed
  const items = [
    [
      'morning', 'அவுல் சுண்டல்', 'Avul Sundal',
      'கடுகு, கறிவேப்பிலை, துருவிய தேங்காய் சேர்த்து சத்தான காலை அவுல் சுண்டல்.',
      'Light, wholesome flattened rice tempered with mustard, curry leaves & fresh grated coconut.',
      null, '1 பிளேட்', '1 Plate', '/images/morning.jpg', 1, 1
    ],
    [
      'morning', 'மெதுவடை', 'Medhu Vadai',
      'வெளியே மொறுமொறுப்பாகவும் உள்ளே பஞ்சு போலவும் இருக்கும் சுடச்சுட உளுந்து வடை.',
      'Crispy golden urad dal fritters, fluffy inside, served with fresh coconut chutney.',
      null, '1 செட்', '1 Set', '/images/morning.jpg', 1, 1
    ],
    [
      'morning', 'சமோசா', 'Samosa',
      'மசாலா உருளைக்கிழங்கு மற்றும் பட்டாணி நிரப்பப்பட்ட மொறுமொறுப்பான வீட்டு சமோசா.',
      'Flaky golden pastry triangles stuffed with spiced potato & green peas.',
      null, '1 செட்', '1 Set', '/images/morning.jpg', 1, 0
    ],
    [
      'afternoon', 'முறுக்கு', 'Murukku',
      'சுத்தமான அரிசி மாவு, எள் மற்றும் வெண்ணெய் சேர்த்து சுட்ட மொறுமொறுப்பான கைமுறுக்கு.',
      'Traditional hand-twisted crispy rice flour spirals with sesame seeds & butter.',
      null, '1 பாக்கெட்', '1 Pack', '/images/afternoon.jpg', 1, 1
    ],
    [
      'evening', 'வாழைக்காய் பஜ்ஜி', 'Vazhakkai Bajji',
      'சூடான தேநீருக்கு ஏற்ற மொறுமொறுப்பான வாழைக்காய் பஜ்ஜி & தேங்காய் சட்னி.',
      'Crisp raw banana slices dipped in spiced gram flour batter, served hot with chutney.',
      null, '1 பிளேட்', '1 Plate', '/images/evening.jpg', 1, 1
    ],
    [
      'evening', 'மசால் பஜ்ஜி', 'Masal Bajji',
      'சுவையான மசாலா மற்றும் வெங்காயம் நிரப்பப்பட்ட ஸ்பெஷல் மாலை நேர பஜ்ஜி.',
      'Golden fried bajji stuffed with tangy onion-masala filling & fresh coriander.',
      null, '1 பிளேட்', '1 Plate', '/images/evening.jpg', 1, 1
    ],
    [
      'evening', 'பிரெட் பஜ்ஜி', 'Bread Bajji',
      'உள்ளே காரமான உருளை மசாலாவுடன் கூடிய சுடச்சுட பிரெட் பஜ்ஜி.',
      'Spiced potato-stuffed bread sandwiches dipped in seasoned besan batter & fried golden.',
      null, '1 பிளேட்', '1 Plate', '/images/evening.jpg', 1, 0
    ],
    [
      'evening', 'வெங்காய பஜ்ஜி', 'Vengaya Bajji',
      'பெரிய வெங்காய வளையங்களில் பொரித்த மொறுமொறுப்பான வெங்காய பஜ்ஜி.',
      'Crispy golden onion rings coated in aromatic gram flour & ajwain batter.',
      null, '1 பிளேட்', '1 Plate', '/images/evening.jpg', 1, 0
    ],
    [
      'night', 'சப்பாத்தி', 'Chapathi',
      'மிருதுவான கோதுமை சப்பாத்தி, வீட்டுச் சுவை குருமாவுடன்.',
      'Soft, layered whole-wheat homemade chapathis served with comforting veg kurma.',
      null, '1 செட்', '1 Set', '/images/night.jpg', 1, 1
    ],
    [
      'night', 'பணியாரம்', 'Paniyaram',
      'வெளியே பொன்னிறமாகவும் உள்ளே மென்மையாகவும் இருக்கும் பாரம்பரிய குழி பணியாரம்.',
      'Traditional cast-iron kuzhi paniyaram tempered with mustard, onions & served with chutney.',
      null, '1 பிளேட்', '1 Plate', '/images/night.jpg', 1, 1
    ]
  ];

  for (const item of items) {
    insertItem.run(...item);
  }
}

function seedKitchenInfo() {
  db.prepare(`
    INSERT INTO kitchen_info (id, phone, address_ta, address_en, pickup_note_ta, pickup_note_en)
    VALUES (1, ?, ?, ?, ?, ?)
  `).run(
    '+91 98765 00001',
    'செல்வி இல்லம், வீட்டுத் தயாரிப்பு சமையலறை (உள்ளூர் நேரடிப் பெறுதல் மட்டும்)',
    'Selvi Home Kitchen — Small-batch homemade cooking (Local home pickup)',
    'தினமும் காலை 7:00 முதல் இரவு 9:00 மணி வரை சுடச்சுட வீட்டிலேயே தயாரிக்கப்படுகிறது. நேரில் வந்து பெற்றுக்கொள்ளலாம்.',
    'Freshly prepared at home daily from 7:00 AM to 9:00 PM. Walk-in & phone inquiry welcome for home pickup.'
  );
}

function seedReviews() {
  const insertReview = db.prepare(`
    INSERT INTO reviews (customer_name, rating, comment_ta, comment_en, favorite_item)
    VALUES (?, ?, ?, ?, ?)
  `);

  const reviews = [
    [
      'Kavitha Rajan', 5,
      'மாலை நேர வாழைக்காய் பஜ்ஜியும் மெதுவடையும் அச்சு அசல் வீட்டுச் சுவை! சுத்தமான எண்ணெயில் செய்கிறார்கள்.',
      'The evening Vazhakkai Bajji and Medhu Vadai taste just like home. Very clean oil and fresh chutney!',
      'வாழைக்காய் பஜ்ஜி · Vazhakkai Bajji'
    ],
    [
      'Senthil Kumar', 5,
      'இரவு 7:30 மணிக்கு சப்பாத்தி & பணியாரம் ரொம்ப சாஃப்டா, சூடா கிடைக்குது. குடும்பத்துடன் தினமும் வாங்குகிறோம்.',
      'Night Chapathi and Paniyaram at 7:30 PM are always piping hot and soft. Our daily family dinner favorite.',
      'பணியாரம் · Paniyaram'
    ],
    [
      'Meenakshi Sundaram', 5,
      'மதியம் முறுக்கு ரொம்ப மொறுமொறுப்பாக இருக்கிறது. குழந்தைகளுக்கு மிகவும் பிடித்துள்ளது.',
      'The afternoon Murukku is super crispy and light. My kids finished the whole pack in minutes!',
      'முறுக்கு · Murukku'
    ]
  ];

  for (const r of reviews) {
    insertReview.run(...r);
  }
}

initDatabase();

module.exports = { db, hashPassword, verifyPassword };
