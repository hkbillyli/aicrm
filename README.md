# ContactCRM

A web-based CRM with email/password login, responsive UI (EN/中文), and AI-powered
namecard import: snap or upload business cards, review the OCR result, edit, and
save contacts.

## Features

- **Login / register** — JWT auth via httpOnly cookies, bcrypt password hashing, per-user data isolation
- **Responsive design** — desktop sidebar + mobile bottom navigation, table → card list switch
- **Namecard import** — device camera capture, file upload, drag & drop, paste (Ctrl+V)
- **AI OCR via your own LLM** — any OpenAI-compatible vision API (OpenAI, Azure, DeepSeek, Qwen, Ollama…); endpoint/key/model configured in Settings, key encrypted at rest (AES-256-GCM)
- **Configurable OCR fields** — toggle built-in fields, rename labels (EN/中文), add custom fields with per-field AI hints
- **Batch import + review queue** — cards enter a pending queue; review, edit extracted values, submit as contact, retry failed OCR, or discard
- **Bilingual UI** — English (default) and Simplified Chinese, switchable at any time

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React 18 + Vite + TypeScript, Tailwind CSS v4, React Router, TanStack Query, react-i18next |
| Backend | Node.js + Express + TypeScript, Prisma ORM, Zod, Multer |
| Database | PostgreSQL 16 (Docker) |
| OCR | User-configured OpenAI-compatible LLM vision endpoint |

## Project Structure

```
├── docker-compose.yml      # PostgreSQL
├── server/                 # Express API + Prisma
│   ├── prisma/schema.prisma
│   ├── src/
│   │   ├── routes/         # auth, contacts, namecards, settings
│   │   ├── services/       # llm.ts (vision OCR), fields.ts (field schema)
│   │   ├── middleware/     # auth, validation, error handling
│   │   └── lib/            # crypto (AES-GCM), jwt
│   └── uploads/            # namecard images (local disk)
└── client/                 # React SPA
    └── src/
        ├── pages/          # Login, Register, Contacts, ContactDetail, ContactForm,
        │                   # Import, ReviewQueue, ReviewItem, Settings
        ├── components/     # Layout, CameraModal, LanguageSwitcher, icons
        ├── api/            # typed fetch client
        ├── context/        # Auth, Toast
        └── i18n/           # en.json, zh.json
```

## Setup

### Prerequisites

- Node.js 20+ (this project was built with Node 26 LTS)
- Docker Desktop (for PostgreSQL)

### 1. Start the database

```bash
docker compose up -d
```

### 2. Configure the server

```bash
cd server
copy .env.example .env    # Windows (use cp on Linux/macOS)
```

Fill in `.env`:

- `JWT_SECRET` — any long random string
- `ENCRYPTION_KEY` — exactly 64 hex characters (32 bytes). Generate with:
  ```bash
  node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
  ```
- `DATABASE_URL` — default matches docker-compose (`postgresql://crm:crm@localhost:5432/crm`)

Then install dependencies and run the migration:

```bash
npm install
npx prisma migrate dev
```

### 3. Configure the client

```bash
cd ../client
npm install
```

### 4. Run (two terminals)

```bash
# terminal 1 — API on http://localhost:3001
cd server && npm run dev

# terminal 2 — app on http://localhost:5173
cd client && npm run dev
```

Open http://localhost:5173, register an account, then go to **Settings** to:

1. Enter your LLM **API endpoint**, **API key**, and **model** (e.g. `gpt-4o`,
   `qwen-vl-max`), and click **Test connection**.
2. Adjust the **OCR field schema** (toggle/rename built-ins, add custom fields).

Then use **Import** to scan namecards and **Review** to approve them as contacts.

### Optional: nginx on port 80

A nginx container is included in `docker-compose.yml` that forwards port 80 to
the Vite dev server (`nginx/default.conf` → `host.docker.internal:5173`; Vite
itself proxies `/api` to the Express API). Start it with:

```bash
docker compose up -d nginx
```

The app is then reachable at http://localhost/ and from other devices on your
network at http://&lt;your-ip&gt;/ (Vite is configured with `host: true` and
`allowedHosts: true` for this). Note: browser camera capture requires a secure
context, so on non-localhost addresses use file upload / drag & drop / paste
instead of "Take photo".

## API Overview

| Method | Endpoint | Description |
|---|---|---|
| POST | `/api/auth/register` | Create account |
| POST | `/api/auth/login` | Sign in (sets httpOnly cookie) |
| POST | `/api/auth/logout` | Sign out |
| GET | `/api/auth/me` | Current user |
| GET | `/api/contacts` | List/search contacts (`q`, `page`, `pageSize`, `sort`, `order`) |
| POST | `/api/contacts` | Create contact (optional `namecardId` approves a queued card) |
| GET/PUT/DELETE | `/api/contacts/:id` | Contact CRUD |
| POST | `/api/namecards/import` | Upload namecard image (multipart `image`) → OCR → queue |
| GET | `/api/namecards?status=` | Queue list (`pending`/`error`/`approved`/`discarded`/`all`) |
| GET | `/api/namecards/count` | Pending count (nav badge) |
| GET | `/api/namecards/:id` | Single namecard (review screen) |
| GET | `/api/namecards/:id/image` | Authenticated image |
| POST | `/api/namecards/:id/retry` | Re-run OCR |
| DELETE | `/api/namecards/:id` | Discard |
| GET/PUT | `/api/settings` | LLM config + OCR field schema |
| POST | `/api/settings/test` | Test LLM connection |
| GET | `/api/backup/export` | Download all records + raw namecard images as a ZIP |
| POST | `/api/backup/import` | Restore from a backup ZIP (multipart `file`) |

## Namecard OCR Flow

1. Capture/upload → image is compressed client-side, stored, and sent to the
   configured LLM with a prompt generated from your enabled field schema.
2. The LLM must return strict JSON; the server validates it and stores it as
   `ocrRaw.values` (namecard status → `pending`).
3. On the review screen you see the image + editable pre-filled fields
   (+ raw JSON under "Raw OCR result"). **Save contact** creates the record and
   marks the card `approved`; OCR failures stay `error` and are retryable —
   you can also fill fields manually and submit.

## Backup & Restore

Settings → **Backup & Restore**:

- **Export** downloads a ZIP containing `backup.json` (all your contacts and
  namecards, including OCR results and tags) plus `images/` with every raw
  namecard image, named by its stored file name.
- **Import** accepts such a ZIP and matches records by ID: ones you already
  own are updated in place, IDs owned by another user are copied under fresh
  IDs (namecard → contact links are remapped), and free IDs are created as-is.
  Contacts are restored before namecards so namecard → contact links stay
  intact. Re-importing your own backup is safe (updates instead of
  duplicating). Nothing is ever deleted.

The archive format is versioned (`app: "contact-crm"`, `version: 1`) and
validated with zod on import; image paths are sanitized against traversal.

## Production Deployment (Docker)

The repo ships a self-contained production stack (`docker-compose.prod.yml`):
PostgreSQL + the compiled API + an nginx container that serves the built SPA
and proxies `/api` to it. Migrations run automatically on API start.

```bash
# 1. create secrets (edit the generated values)
cp .env.production.example .env

# 2. build the images and start everything
docker compose -f docker-compose.prod.yml up -d --build

# 3. open http://<host>:80/  (or whatever WEB_PORT you set)
```

Useful commands:

```bash
docker compose -f docker-compose.prod.yml logs -f api   # API logs
docker compose -f docker-compose.prod.yml down          # stop (data kept in volumes)
docker compose -f docker-compose.prod.yml down -v       # stop and delete all data
```

Notes:

- The stack uses its own compose project name (`crm-prod`), so it can run
  side-by-side with the dev stack without collisions.
- The database is **not** published to the host; only `web` exposes a port
  (`WEB_PORT`, default 80). Namecard images live in the `crm_prod_uploads`
  volume and database data in `crm_prod_pgdata`.
- Behind HTTPS set `COOKIE_SECURE=true` (the default) and `CLIENT_ORIGIN` to
  your public URL. For plain-HTTP testing set `COOKIE_SECURE=false`, otherwise
  browsers refuse the session cookie.
- To move existing data in, export a backup from the dev app (Settings →
  Export) and import it after the production stack is up.

## Production Notes

- Serve the built client (`client/dist`) from the same origin as the API, or set
  `CLIENT_ORIGIN` and use `sameSite=none` cookies for cross-origin deployments.
- Set `NODE_ENV=production` (enables `secure` cookies unless `COOKIE_SECURE`
  overrides), put the app behind HTTPS, and use a process manager when running
  without Docker (pm2/systemd).
- `ENCRYPTION_KEY` and `JWT_SECRET` must be kept secret; rotating `ENCRYPTION_KEY`
  invalidates stored LLM API keys (users must re-enter them).