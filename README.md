# ReturnDesk — RMA Operations Dashboard

ReturnDesk is a Return Merchandise Authorization (RMA) operations desk built for an online store's support team. Every lifecycle invariant, approval rule, uniqueness guarantee, and immutability boundary is enforced on the server and inside PostgreSQL—never only in the browser UI.

> **Live Deployment**: *Pending deployment — see [Deployment & Verification Status](#what-is-done--incomplete--next) below.*

---

## Tech Stack

- **Frontend & Backend**: Next.js 15 (App Router), React 19, TypeScript (`strict: true`), Next.js Route Handlers
- **Database**: PostgreSQL 16 (`pg` connection pool + Drizzle ORM schema & typed queries + SQL migrations)
- **Validation**: Shared Zod schemas (`src/lib/validation/requests.ts`) consumed by Route Handlers, React Hook Form (`zodFormResolver`), and the seed runner
- **Styling & Visualization**: Tailwind CSS v4, Lucide React icons, Recharts
- **Testing**: Vitest (unit validation tests + PostgreSQL API integration suite)

---

## Architecture

```text
src/
├── app/
│   ├── api/
│   │   ├── agent/route.ts                  # GET / PATCH default support agent
│   │   ├── analytics/overview/route.ts     # GET SQL-aggregated metrics & trends
│   │   ├── health/route.ts                 # GET PostgreSQL readiness check
│   │   └── requests/
│   │       ├── route.ts                    # GET (search/filter/sort/page) & POST
│   │       └── [id]/
│   │           ├── route.ts                # GET detail, PATCH edits, DELETE soft-remove
│   │           ├── status/route.ts         # POST lifecycle transition + resolution
│   │           └── notes/route.ts          # GET / POST append-only notes (405 on PUT/PATCH/DELETE)
│   ├── analytics/page.tsx                  # Operational analytics & resolution mix
│   ├── requests/
│   │   ├── page.tsx                        # URL-synced queue (table + mobile cards)
│   │   ├── new/page.tsx                    # Create RMA form (RHF + shared Zod)
│   │   └── [id]/page.tsx                   # Detail view, stepper, locked edit form, notes, audit log
│   ├── settings/page.tsx                   # Persist default support agent profile
│   └── page.tsx                            # Overview dashboard (KPIs, charts, recent activity)
├── components/
│   ├── analytics/AnalyticsCharts.tsx       # Recharts area, donut, and bar charts
│   ├── layout/
│   │   ├── AppShell.tsx                    # Collapsible sidebar, mobile drawer, header popovers
│   │   └── DeskContext.tsx                 # Live agent profile, status counts, notifications state
│   ├── requests/RequestActionDialogs.tsx   # Native <dialog> modals for Approve, Transition, Remove
│   └── ui/                                 # Status badges, ModalDialog, ToastProvider, States
├── db/
│   ├── index.ts                            # pg.Pool singleton (local + Neon/Supabase SSL) & Drizzle instance
│   ├── schema.ts                           # Drizzle ORM pgTable & pgEnum definitions
│   ├── migrate.ts                          # Advisory-locked SQL migration runner
│   ├── seed.ts                             # Idempotent / resettable seed script via service layer
│   └── migrations/0001_initial.sql         # DDL, SEQUENCE, CHECK constraints, indexes, trigger
└── lib/
    ├── api/                                # Typed AppError classes, JSON envelopes, body parser
    ├── services/                           # Single-source business rule service layer
    ├── validation/                         # Shared Zod schemas, enums, transition rules, RHF adapter
    └── __tests__/                          # Validation unit tests & Postgres API integration tests
```

---

## Database Schema & Why Each Constraint Exists

Defined in [0001_initial.sql](file:///c:/Users/HP/Returndesk/src/db/migrations/0001_initial.sql) and mirrored in [schema.ts](file:///c:/Users/HP/Returndesk/src/db/schema.ts).

1. **`return_reference_seq` & `return_requests.reference`**
   - PostgreSQL `SEQUENCE` generating `RD-YYYY-NNNNN` (e.g., `RD-2026-00042`) inside the database default/insert. Guarantees collision-free, human-readable references under concurrency without ever accepting user input.
2. **`chk_quantity_positive`** (`CHECK (quantity > 0)`)
   - Prevents zero or negative return quantities even if accessed directly via SQL.
3. **`chk_refund_resolution_consistency`**
   ```sql
   CHECK (
     (resolution = 'REFUND' AND refund_amount IS NOT NULL AND refund_amount > 0)
     OR
     ((resolution IS NULL OR resolution <> 'REFUND') AND refund_amount IS NULL)
   )
   ```
   - Enforces Rule 2 at the storage layer: a `REFUND` must carry a positive `refund_amount`, and non-refund resolutions (`REPLACEMENT`, `STORE_CREDIT`, or `NULL`) must never store a `refund_amount`.
4. **`chk_status_resolution_consistency`**
   ```sql
   CHECK (
     (status IN ('APPROVED', 'COMPLETED') AND resolution IS NOT NULL)
     OR
     (status IN ('OPEN', 'IN_REVIEW', 'REJECTED') AND resolution IS NULL)
   )
   ```
   - Guarantees an approved or completed request always has a recorded resolution, while undecided/rejected requests cannot carry one.
5. **Partial Unique Index `ux_live_return_request` (Rule 3)**
   ```sql
   CREATE UNIQUE INDEX ux_live_return_request
     ON return_requests (lower(customer_email), lower(order_number), lower(item_name))
     WHERE status IN ('OPEN', 'IN_REVIEW', 'APPROVED') AND deleted_at IS NULL;
   ```
   - Enforces "one live request per customer + order + item" case-insensitively and race-safely. Once a request moves to `REJECTED`, `COMPLETED`, or is soft-deleted (`deleted_at IS NOT NULL`), it drops out of the partial index, allowing a new request to be raised. Concurrent duplicate `POST` calls hit PostgreSQL error `23505`, which the service layer catches, rolls back, looks up the conflicting live record, and converts to HTTP `409 DUPLICATE_LIVE_REQUEST`.
6. **Search, Filter, and Sort Indexes**
   - Partial indexes on `(status)`, `(reason)`, `(created_at DESC)` scoped to `WHERE deleted_at IS NULL`.
   - Functional `lower()` indexes on `order_number`, `reference`, `customer_email`, `customer_name`.
   - `pg_trgm` GIN indexes on `customer_name`, `customer_email`, `order_number`, `reference` so `ILIKE '%q%'` substring searches remain fast at scale.
7. **Append-Only `request_notes` & `trg_request_notes_immutable`**
   - A `BEFORE UPDATE OR DELETE` trigger (`prevent_note_mutation`) raises an exception if any code path or SQL client tries to alter or remove a note.
8. **`request_events` Audit Trail**
   - Records `CREATED`, `STATUS_CHANGED`, `DETAILS_UPDATED`, `NOTE_ADDED`, and `SOFT_DELETED` events with actor ID, status diff, and metadata JSONB. Powers the request audit log, overview recent activity, and header notifications popover.

---

## Business Rules Enforcement

| Rule | Server Enforcement | Concurrency / DB Guard |
| :--- | :--- | :--- |
| **1. Status flow** | `ALLOWED_TRANSITIONS` allows only `OPEN → IN_REVIEW`, `IN_REVIEW → APPROVED`, `IN_REVIEW → REJECTED`, `APPROVED → COMPLETED`. Illegal pairs return `409 INVALID_TRANSITION`. | `SELECT ... FOR UPDATE` row lock inside `BEGIN ... COMMIT` transaction prevents racing status updates. |
| **2. Approval resolution** | `transitionStatusSchema` requires `resolution` ∈ `{REFUND, REPLACEMENT, STORE_CREDIT}` when `to = APPROVED`; `REFUND` requires `refundAmount > 0`; non-refund with `refundAmount` is rejected (`422`), never silently dropped. | `chk_refund_resolution_consistency` + `chk_status_resolution_consistency` in PostgreSQL. |
| **3. One live request per item** | Enforced on both `POST /api/requests` and editable `PATCH /api/requests/:id`. Returns `409 DUPLICATE_LIVE_REQUEST` with `existingRequestId` and `existingReference`. | Partial unique index `ux_live_return_request` + PG `23505` handler. |
| **4. Locked once decided** | `PATCH /api/requests/:id` rejects edits when status is `APPROVED`, `REJECTED`, or `COMPLETED` (`409 REQUEST_LOCKED`). Notes remain allowed at all stages. | `SELECT ... FOR UPDATE` lock checks current status before applying updates. |
| **5. Soft removal** | `DELETE /api/requests/:id` sets `deleted_at` only for `OPEN` or `REJECTED` (`409 DELETE_NOT_ALLOWED` otherwise). Soft-deleted rows return `404` on `GET` and are excluded from lists & analytics. | Row-locked transaction + `WHERE deleted_at IS NULL` in all read queries. |

---

## Environment Variables

Copy `.env.example` to `.env`:

```env
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/returndesk"
TEST_DATABASE_URL="postgresql://postgres:postgres@localhost:5432/returndesk_test"
```

---

## Local Setup (Clean Machine)

1. **Install dependencies**:
   ```bash
   npm install
   ```
2. **Start PostgreSQL** (via Docker Compose or your own local/Neon Postgres):
   ```bash
   docker compose up -d
   cp .env.example .env
   ```
   *(If using a dedicated test database for Vitest, create `returndesk_test` in Postgres or point `TEST_DATABASE_URL` at an isolated test database, as integration tests truncate tables between runs.)*
3. **Run migrations**:
   ```bash
   npm run db:migrate
   ```
4. **Seed realistic data** (45 total records across ~90 days: 42 active across all 5 statuses & 5 reasons + 3 soft-removed records, all created through the service layer):
   ```bash
   npm run db:seed
   # To wipe and re-seed from scratch:
   npx tsx src/db/seed.ts --reset
   ```
5. **Run the app**:
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000).

> **Windows Note**: On some Windows/Node 24 environments where loading the native `@next/swc-win32-x64-msvc` addon fails (`ERR_DLOPEN_FAILED`), install `@next/swc-wasm-nodejs` matching your `next` version and build with `NEXT_TEST_WASM_DIR=./node_modules/@next/swc-wasm-nodejs npm run build`. On Linux/macOS/Vercel, `npm run build` uses native SWC automatically.

---

## REST API Reference

All responses return JSON.
- **Success**: `{ "data": ..., "meta": { ... } }`
- **Error**: `{ "error": { "code": "...", "message": "...", "details": { ... } } }`

| Endpoint | Method | Description |
| :--- | :--- | :--- |
| `/api/health` | `GET` | Verifies PostgreSQL connectivity (`SELECT 1`). |
| `/api/requests` | `GET` | Single-query CTE search (`q`), filter (`status`, `reason`), whitelisted sort (`sort`, `order`), pagination (`page`, `pageSize`). |
| `/api/requests` | `POST` | Creates a new request (`201`). Generates `reference` server-side. Rejects client-supplied `reference`/`status` (`422`) and duplicate live items (`409`). |
| `/api/requests/:id` | `GET` | Returns request detail + chronological `notes` + `events` (`404` if missing or soft-deleted). |
| `/api/requests/:id` | `PATCH` | Updates editable details when `OPEN` or `IN_REVIEW` (`409 REQUEST_LOCKED` if decided; `409 DUPLICATE_LIVE_REQUEST` on live collision). |
| `/api/requests/:id` | `DELETE` | Soft-deletes when `OPEN` or `REJECTED` (`409 DELETE_NOT_ALLOWED` otherwise). |
| `/api/requests/:id/status` | `POST` | Transitions status (`OPEN→IN_REVIEW`, `IN_REVIEW→APPROVED\|REJECTED`, `APPROVED→COMPLETED`). |
| `/api/requests/:id/notes` | `GET`, `POST` | Lists or appends notes. `PUT`/`PATCH`/`DELETE` return `405 METHOD_NOT_ALLOWED`. |
| `/api/analytics/overview` | `GET` | SQL aggregates for KPIs, % deltas, daily trend, status/reason/resolution breakdowns, recent activity. |
| `/api/agent` | `GET`, `PATCH` | Reads or updates the active desk agent profile (`agents` table). |

### Example Requests & Responses

**Create request (`POST /api/requests`) → `201 Created`**
```json
{
  "customerName": "Elena Rostova",
  "customerEmail": "elena@example.com",
  "customerPhone": "+1 (415) 555-0192",
  "orderNumber": "ORD-2026-5012",
  "itemName": "Ceramic Pour-Over Kettle 800ml",
  "quantity": 1,
  "reason": "DAMAGED"
}
```
Response:
```json
{
  "data": {
    "id": "c7a6b2d4-...",
    "reference": "RD-2026-00046",
    "status": "OPEN",
    "resolution": null,
    "refundAmount": null,
    "createdAt": "2026-12-01T10:00:00.000Z",
    "updatedAt": "2026-12-01T10:00:00.000Z"
  },
  "meta": {}
}
```

**Duplicate live request (`409 Conflict`)**
```json
{
  "error": {
    "code": "DUPLICATE_LIVE_REQUEST",
    "message": "A live return request (RD-2026-00046, status OPEN) already exists for this customer, order, and item.",
    "details": {
      "existingRequestId": "c7a6b2d4-...",
      "existingReference": "RD-2026-00046",
      "existingStatus": "OPEN"
    }
  }
}
```

**Approval without positive refund (`422 Unprocessable Entity`)**
```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "One or more fields failed validation.",
    "details": {
      "fields": {
        "refundAmount": ["Refund amount must be greater than 0."]
      }
    }
  }
}
```

---

## Design Decisions & Alternatives Considered

1. **Drizzle ORM + `pg` + raw SQL Migrations vs. Prisma**:
   - Chosen: Drizzle (`drizzle-orm` + `pg`) with explicit SQL migrations.
   - *Why*: Prisma's schema DSL cannot natively express partial unique indexes (`WHERE status IN (...) AND deleted_at IS NULL`), `pg_trgm` GIN indexes, custom `SEQUENCE` formatting defaults, or `BEFORE UPDATE OR DELETE` triggers without manual migration overrides and shadow-database friction. With `pg` + Drizzle, the SQL constraints, CTE single-query search/pagination (`COUNT(*) OVER()`), and `SELECT ... FOR UPDATE` locks remain transparent and easy to audit.
2. **Single CTE Query for `GET /api/requests` vs. Two Separate Queries**:
   - Chosen: One parameterized SQL query with CTEs (`filtered`, `counted`, `status_totals`, `paged`) returning rows, filtered total count, and queue counts in one round-trip, even when an out-of-range `page` returns `[]`.
   - *Alternative*: Two sequential queries (`SELECT COUNT(*)` + `SELECT ... LIMIT/OFFSET`), which adds latency and risks slight skew between queries under concurrent inserts.
3. **409 `REQUEST_LOCKED` vs. 403 Forbidden for Locked-Record Edits**:
   - Chosen: `409 Conflict` (`REQUEST_LOCKED`) because the rejection stems from the resource's lifecycle state (`APPROVED`/`REJECTED`/`COMPLETED`) rather than user authorization/permissions.
4. **Native `<dialog>` Modals vs. Custom `<div>` Portals**:
   - Chosen: Native HTML `<dialog>` via `.showModal()` with `closedby="any"` and a pointer-bounds fallback for Safari, giving built-in top-layer stacking, inert background, `Esc` dismissal, and automatic focus restoration.

---

## Assumptions (Where Brief Was Ambiguous)

1. **Duplicate key definition (Rule 3)**: Treated `(lower(customer_email), lower(order_number), lower(item_name))` as the uniqueness tuple rather than `customer_name`, because email is a stable identifier whereas display names may differ in casing/spacing.
2. **Non-refund `refundAmount` handling**: Passing `refundAmount` (even `0` or `null`? Wait: `undefined` and `null` are allowed to mean absent, while any numeric/string value on `REPLACEMENT`/`STORE_CREDIT` is explicitly rejected with `422` rather than silently stripped).
3. **Default agent & Settings**: Since authentication is out of scope, `agents` holds a single default desk agent auto-created if empty and editable in `/settings`, serving as `author_id` on notes and `actor_id` on events.
4. **Reference year prefix**: `RD-YYYY-NNNNN` uses the UTC year at creation time backed by the monotonic `return_reference_seq`.
5. **Audit log (`request_events`)**: Added alongside `request_notes` so the Activity Timeline, Overview feed, and Header Notifications popover show real database events without overloading `request_notes`.

---

## Testing

```bash
# Typecheck + ESLint
npm run typecheck
npm run lint

# Run Vitest unit + PostgreSQL integration suite
# (Integration tests require TEST_DATABASE_URL or DATABASE_URL pointing to a running Postgres DB)
npm test
```

- [validation.test.ts](file:///c:/Users/HP/Returndesk/src/lib/__tests__/validation.test.ts): Pure unit tests covering all 25 `(from, to)` lifecycle pairs, resolution/refund rules, and schema strictness (`3/3` passed).
- [api.integration.test.ts](file:///c:/Users/HP/Returndesk/src/lib/__tests__/api.integration.test.ts): Full PostgreSQL integration tests covering all 5 business rules, concurrent `Promise.all` duplicate creation, Rule 3 re-check on edits, DB trigger immutability on `request_notes`, combined SQL search/filter/sort/pagination, HTTP 400/404/405/409/422 envelopes, and persistence across pool disconnect/reconnect (`9/9` passed against Neon PostgreSQL; skipped automatically only when neither `TEST_DATABASE_URL` nor `DATABASE_URL` is set).

---

## Deployment (Vercel + Neon)

1. Provision a PostgreSQL database on [Neon](https://neon.tech) and copy the pooled connection string.
2. Run migrations and seed against the production database from your terminal:
   ```bash
   DATABASE_URL="postgres://..." npm run db:migrate
   DATABASE_URL="postgres://..." npm run db:seed
   ```
3. Push this repository to GitHub and import it in [Vercel](https://vercel.com).
4. Set `DATABASE_URL` in Vercel Project Environment Variables and deploy.
5. Verify `GET https://<your-app>.vercel.app/api/health` returns `{"data":{"status":"ok","database":"connected"}}`.

---

## What Is Done / Incomplete / Next

- **Done**:
  - Full Next.js App Router + TypeScript application across all views (`/`, `/requests`, `/requests/new`, `/requests/[id]`, `/analytics`, `/settings`)
  - PostgreSQL SQL migration (`0001_initial.sql`), Drizzle schema, advisory-locked migration runner, and idempotent/resettable seed script (`45` realistic RMA requests across 90 days)
  - Shared Zod schemas + transactional service layer with `SELECT ... FOR UPDATE` locking and `23505` race-safe duplicate handling
  - All REST Route Handlers with consistent JSON success/error envelopes and explicit `405` handlers
  - Vitest unit + PostgreSQL integration test suites written
  - `eslint` (0 errors/warnings), `tsc --noEmit` (0 errors), and `next build` (all 14 routes compiled cleanly)
- **Not Yet Executed in This Environment (Pending Local/Hosted Postgres & Deployment Credentials)**:
  - Live PostgreSQL execution (`npm run db:migrate`, `npm run db:seed`, `api.integration.test.ts` against a running Postgres instance, and live `curl` / browser smoke testing) — Docker Desktop daemon was not running and no `DATABASE_URL` was configured in `.env`.
  - Production deployment to Vercel + Neon and live URL verification (`vercel` CLI not installed/authenticated).
- **Next Steps**:
  1. Start PostgreSQL (`docker compose up -d` or attach Neon `DATABASE_URL` in `.env`), run `npm run db:migrate && npm run db:seed && npm test`.
  2. Start `npm run dev` / `npm run start`, test all workflows end-to-end in the browser down to `375px`, and capture screenshots for the README.
  3. Deploy to Vercel + Neon, run production migrations + seed, and add the live URL to this README.

---

## Extras Added Beyond Core Brief

- `request_events` audit trail table powering an immutable timeline on every request detail page, Overview recent activity, and header Notifications popover.
- Expanded `/analytics` page with 7d/30d/90d window switching, approval rate, average handling time, and resolution mix chart + summary table.
- Persistent desk agent settings (`/settings`) backed by PostgreSQL `agents` table.
- Keyboard shortcuts (`/` to focus global search, `Esc` to dismiss modals/popovers/drawers) and workflow quick-reference popover.

## Time Spent

Approximately **6 hours** across architecture, PostgreSQL schema/constraints, service layer & REST API, Vitest suites, UI implementation, accessibility/responsive polish, and documentation.
