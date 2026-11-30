# আমিলুস সালিহাত (Amilus Salihat)

A full-stack **Quran reading, word-by-word translation, articles, membership, and live admin editing** web application built for **Cloudflare Workers**, **Cloudflare Workers Static Assets**, and **Cloudflare D1 (SQLite)**.

- **GitHub Repository:** `https://github.com/amilussalihat-org/amilussalihat.git`
- **Production Domain:** `https://amilussalihat.amilussalihat-org.workers.dev`
- **Cloudflare D1 Database ID:** `80816053-c7ce-41cb-9ac4-918b6f25a5c9`

---

## Key Features

1. **Quran.com-Style Reading Experience**
   - Browse & search all **114 Surahs** (Arabic, Bengali, and English names, Makkah/Madinah filters).
   - View **Uthmani Arabic script**, **Word-by-Word (WBW) breakdown** (clickable audio + Bengali & English word meanings + pronunciation), **Transliteration / উচ্চারণ** (Bengali phonetic + Latin), **Bengali translation (Taisirul Quran)**, and **English translation (Saheeh International)**.
   - Clean display toggles for Word-by-Word, Transliteration/উচ্চারণ, Bengali, English, Arabic font scale, and **Translation View vs. Mushaf Flow**.
   - Auto-hydrates unseeded Surahs into D1 on first visit (when `AUTO_HYDRATE_QURAN = "true"`), or bulk-import all 114 Surahs via CLI.

2. **Protected Admin Panel & Live D1 Editing (`/admin`)**
   - Protected by server-side D1 sessions + Web Crypto PBKDF2 / constant-time secret verification.
   - Live-edit any Surah metadata, Ayah text, Bengali/Latin transliteration, Bengali/English translations, Tafsir notes, and individual **Word-by-Word** entries directly in Cloudflare D1.
   - Create, edit, Markdown-preview, publish/unpublish, and delete Articles/Blog posts.
   - View & export Newsletter Subscribers (CSV) and manage Member tiers/roles/statuses.

3. **Articles / Blog (`/articles`)**
   - Category filtering, keyword search, estimated reading time, and Markdown article reading view.

4. **Newsletter Subscription & Extensible Membership (`/membership`)**
   - Newsletter signup stored in D1 `subscribers`.
   - Member registration/sign-in with PBKDF2 password hashing, cloud-synced D1 Ayah bookmarks (`member_bookmarks`), and extensible `membership_tier` / `membership_status` / `billing_provider` fields ready for payment gateways (SSLCommerz, bKash, Stripe).

5. **UI & UX**
   - Persistent **Dark / Light Mode** toggle with balanced contrast for Arabic, Bengali, and English typography.
   - Responsive Header Menu with global `Ctrl+K` quick search, structured Footer Menu with newsletter signup, and smooth **Scroll-to-Top** floating button.

---

## Tech Stack

- **Backend Runtime:** Cloudflare Workers + [Hono](https://hono.dev/) + Zod v4
- **Database:** Cloudflare D1 (SQLite) (`schema.sql` & `migrations/*.sql`)
- **Frontend:** React 19 + TypeScript + React Router v7 + Tailwind CSS v4 + Lucide Icons
- **Build & Dev:** Vite + `@cloudflare/vite-plugin` (`workerd` local runtime) + `@cloudflare/vitest-plugin`

---

## Local Development Setup

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Local Secrets
Copy `.dev.vars.example` to `.dev.vars` (never commit `.dev.vars`):
```bash
cp .dev.vars.example .dev.vars
```
Update `SESSION_SECRET`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD` in `.dev.vars`.

### 3. Apply D1 Schema & Seed Migrations Locally
```bash
npm run db:migrate:local
```
This applies:
- `migrations/0001_initial.sql` (matches `schema.sql`)
- `migrations/0002_seed_surahs.sql` (all 114 Surahs metadata)
- `migrations/0003_seed_core_quran.sql` (25 complete Surahs with full Ayahs & WBW data)
- `migrations/0004_seed_articles.sql` (5 initial articles)

*(Optional)* Import all 114 Surahs (all 6,236 Ayahs + WBW) into local D1:
```bash
npm run db:import-quran -- --local --surahs=1-114
```

*(Optional)* Create a database-backed Admin user in local D1:
```bash
npm run db:create-admin -- --local --email=admin@amilussalihat.org --name="Admin" --password="YourStrongPassword123!"
```

### 4. Start Local Full-Stack Dev Server
```bash
npm run dev
```
Open the URL printed by Vite (runs both the React frontend and the Hono Worker + local D1 inside `workerd`).

### 5. Typecheck, Test & Production Build
```bash
npm run typecheck
npm test
npm run build
```

---

## Cloudflare D1 & Workers Deployment

### 1. Authenticate Wrangler
```bash
npx wrangler login
```

### 2. Verify `wrangler.toml`
Ensure `database_name` in `wrangler.toml` matches the name of your Cloudflare D1 database (`80816053-c7ce-41cb-9ac4-918b6f25a5c9`).

### 3. Apply Remote D1 Migrations
```bash
npm run db:migrate:remote
```

*(Optional)* Import all 114 Surahs into remote D1:
```bash
npm run db:import-quran -- --remote --surahs=1-114
```

### 4. Configure Production Secrets on Cloudflare Workers
```bash
npx wrangler secret put SESSION_SECRET
npx wrangler secret put ADMIN_EMAIL
npx wrangler secret put ADMIN_PASSWORD
```
*(Or create a D1 admin account remotely via `npm run db:create-admin -- --remote --email=... --password=...`)*

### 5. Deploy Manually or via GitHub
**Manual deploy:**
```bash
npm run deploy
```

**Automated GitHub Push Deployment:**
1. Initialize and push to `https://github.com/amilussalihat-org/amilussalihat.git`:
   ```bash
   git remote add origin https://github.com/amilussalihat-org/amilussalihat.git
   git branch -M main
   git push -u origin main
   ```
2. **Option A — GitHub Actions (`.github/workflows/deploy.yml`):**
   Add `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` in GitHub Repository **Settings → Secrets and variables → Actions**. Every push to `main` automatically typechecks, tests, applies D1 migrations, builds, and deploys to `amilussalihat.amilussalihat-org.workers.dev`.
3. **Option B — Cloudflare Workers Builds (Native Git Integration):**
   In Cloudflare Dashboard → **Workers & Pages → amilussalihat → Settings → Builds**, connect `amilussalihat-org/amilussalihat` (`main` branch) with build command `npm run build` and deploy command `npx wrangler deploy`.
