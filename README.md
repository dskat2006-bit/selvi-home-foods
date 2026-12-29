# செல்வி ஹோம் ஃபுட்ஸ் & ஸ்நாக்ஸ் | Selvi Home Foods & Snacks

A full-stack homemade South Indian snacks & tiffin showcase website built with **Node.js**, **Express**, **SQLite (`node:sqlite`)**, and **Vanilla HTML/CSS/JS**, featuring bilingual Tamil & English support, owner-controlled pricing, first-time admin setup, and automatic live notifications for logged-in customers.

## Features
- **Bilingual Menu & Time Slots (`தமிழ் / EN`)**: Morning (`காலை`), Afternoon (`மதியம்`), Evening (`மாலை`), and Night (`இரவு 7:30 – 9:00 PM`).
- **Owner-Controlled Pricing**: No hardcoded prices; items display `விலை விரைவில் · Rate on Request` until the owner sets the exact rate in `/admin`.
- **First-Time Admin Setup & Credential Management (`/admin-login`, `/admin`)**: Create your own admin username & password on first visit, and update credentials anytime.
- **Home Kitchen Details**: Editable phone number, home kitchen address, and pickup note.
- **Automatic Customer Notifications**: Logged-in customers automatically receive real-time updates (via SSE + `🔔` Notification Bell) whenever menu items or rates are updated.

## Quick Start
```bash
npm install
npm start
```
Open `http://localhost:3000` for the storefront and `http://localhost:3000/admin` for the Kitchen Admin portal.
