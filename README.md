# SmartSpend — Personal Daily Expense & Budget Tracker

SmartSpend is a production-ready, mobile-first Personal Expense Tracker PWA built with **Next.js (App Router)**, **TypeScript**, **Tailwind CSS**, **Drizzle ORM**, and **PostgreSQL**.

## Key Features
- **₹200 Default Daily Budget**: Live remaining budget, utilization percentage, circular progress ring, and automatic midnight reset in `Asia/Kolkata` (configurable). Unused daily budget does not carry forward unless Rollover is enabled.
- **Smart Spending Alerts**: Deduplicated per-threshold alerts (`50% / ₹100`, `75% / ₹150`, `90% / ₹180`, `100% / ₹200`, and `Exceeded`) across daily, weekly, monthly, and category budgets via in-app banners/toasts, Browser Notifications, and Web Push (`web-push`).
- **<5s Quick Expense Entry**: Floating `+` button, quick amount chips (`₹10`–`₹200`), all 15 categories, payment methods (`UPI`, `Cash`, `Card`, `Other`), live budget preview, and keyboard shortcut (`N` / `Cmd+K`).
- **Complete History & Analytics**: Grouped date history, search, filters, inline edit/delete, interactive SVG charts (daily, weekly, monthly, trend, category donut), month-over-month comparison, real-data Smart Insights, and UTF-8 CSV export.
- **Wishlist & Future Purchase Planner**: Plan future purchases with priorities, target dates, product links, optional images, savings target tracker (`saved`, `remaining`, `estimated days`), reminders (`specific`, `7d`, `15d`, `30d`, `monthly`, milestone & overdue), and 1-click conversion to a real expense upon purchase.
- **Installable Offline-First PWA**: Web App Manifest, Service Worker (`public/sw.js`), IndexedDB offline cache & ordered mutation queue (`CREATE`/`UPDATE`/`DELETE`), Background Sync (`smartspend-sync`), and automatic online reconciliation.
- **Security & Backups**: `scrypt` salted password hashing, `HttpOnly` database-backed sessions, Zod validation, per-user PostgreSQL isolation, JSON backup export/restore, and server backup script.

## Getting Started

### 1. Environment Configuration
Copy `.env.example` to `.env` and configure `DATABASE_URL`, `SESSION_SECRET`, and VAPID keys (`npx web-push generate-vapid-keys --json`).

### 2. Start PostgreSQL
Option A — **Docker Compose** (recommended for production/Linux/macOS/Docker Desktop):
```bash
docker compose up -d
```

Option B — **Local Embedded PostgreSQL** (no Docker required for local dev):
```bash
npm run db:local
```

### 3. Push Schema & Run
```bash
npm run db:push
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Database Backups
- In-app: **Settings → Download Full Backup (JSON)** or **Export Expenses CSV**.
- CLI full backup: `npm run db:backup` (writes timestamped JSON backup to `backups/`).

## Testing
- Unit & domain logic tests: `npm test`
- End-to-end browser verification: `npm run test:e2e`
