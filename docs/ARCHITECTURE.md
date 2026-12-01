# ReturnDesk — Architecture Plan

## 1. Product & Engineering Overview

ReturnDesk is a Return Merchandise Authorization (RMA) operations desk built for an online store's support team. Every business rule is enforced atomically in the PostgreSQL schema and server-side service layer—never solely in the UI.

### Core Stack Decisions
- **Framework**: Next.js (App Router) + React + TypeScript (`strict: true`). Route Handlers provide the REST API alongside server-rendered/client-interactive App Router pages.
- **Database & Query Layer**: PostgreSQL + **Drizzle ORM** (`drizzle-orm` + `pg`).
  - *Why Drizzle + `pg` over Prisma*: Drizzle lets us keep first-class, readable SQL migrations for advanced PostgreSQL primitives—specifically our `SEQUENCE` for reference numbers, partial unique index (`WHERE status IN (...) AND deleted_at IS NULL`), `CHECK` constraints coupling `status`/`resolution`/`refund_amount`, `pg_trgm` + `lower()` functional indexes, `BEFORE UPDATE OR DELETE` trigger on `request_notes`, `SELECT ... FOR UPDATE` row locking, and single-query `COUNT(*) OVER()` search/filter/sort/pagination.
- **Validation**: Shared **Zod** schemas consumed by API Route Handlers, React Hook Form (`@hookform/resolvers/zod`), and the database seed script.
- **UI & Charts**: Tailwind CSS, Lucide React icons, Recharts for analytics visualizations.
- **Testing**: Vitest integration tests executing against a real PostgreSQL test database.

---

## 2. Database Design (`PostgreSQL`)

### Enums & Sequence
- `return_reason`: `'DAMAGED' | 'WRONG_ITEM' | 'SIZE_ISSUE' | 'NOT_AS_DESCRIBED' | 'CHANGED_MIND'`
- `return_status`: `'OPEN' | 'IN_REVIEW' | 'APPROVED' | 'REJECTED' | 'COMPLETED'`
- `return_resolution`: `'REFUND' | 'REPLACEMENT' | 'STORE_CREDIT'`
- `return_reference_seq`: PostgreSQL `SEQUENCE` starting at `1`, formatted server-side as `RD-YYYY-NNNNN` (e.g. `RD-2026-00042`). Never accepted from user input.

### Tables
1. **`agents`**
   - `id` (`uuid` PK, default `gen_random_uuid()`)
   - `name` (`text` NOT NULL)
   - `email` (`text` NOT NULL)
   - `role` (`text` NOT NULL DEFAULT `'Support Agent'`)
   - `created_at`, `updated_at` (`timestamptz` NOT NULL DEFAULT `now()`)
   - Stores the active desk agent profile editable in Settings and referenced by `request_notes.author_id` and `request_events.actor_id`.

2. **`return_requests`**
   - `id` (`uuid` PK, default `gen_random_uuid()`)
   - `reference` (`text` NOT NULL UNIQUE)
   - `customer_name`, `customer_email`, `customer_phone`, `order_number`, `item_name` (`text` NOT NULL)
   - `quantity` (`integer` NOT NULL)
   - `reason` (`return_reason` NOT NULL)
   - `status` (`return_status` NOT NULL DEFAULT `'OPEN'`)
   - `resolution` (`return_resolution` NULL)
   - `refund_amount` (`numeric(10, 2)` NULL)
   - `created_at`, `updated_at` (`timestamptz` NOT NULL DEFAULT `now()`)
   - `deleted_at` (`timestamptz` NULL) — soft-delete timestamp (Rule 5).

   **Database-Enforced Constraints & Indexes**:
   - `chk_quantity_positive`: `CHECK (quantity > 0)`
   - `chk_refund_resolution_consistency`:
     `CHECK ((resolution = 'REFUND' AND refund_amount IS NOT NULL AND refund_amount > 0) OR ((resolution IS NULL OR resolution <> 'REFUND') AND refund_amount IS NULL))`
   - `chk_status_resolution_consistency`:
     `CHECK ((status IN ('APPROVED', 'COMPLETED') AND resolution IS NOT NULL) OR (status IN ('OPEN', 'IN_REVIEW', 'REJECTED') AND resolution IS NULL))`
   - **Rule 3 Partial Unique Index**:
     `CREATE UNIQUE INDEX ux_live_return_request ON return_requests (lower(customer_email), lower(order_number), lower(item_name)) WHERE status IN ('OPEN', 'IN_REVIEW', 'APPROVED') AND deleted_at IS NULL;`
   - **Query & Search Indexes**:
     - `idx_return_requests_status`, `idx_return_requests_reason`, `idx_return_requests_created_at`, `idx_return_requests_deleted_at`
     - Functional `lower()` indexes on `order_number`, `reference`, `customer_email`, `customer_name`
     - `pg_trgm` GIN indexes on `customer_name`, `customer_email`, `order_number`, `reference` for fast `ILIKE '%q%'` search.

3. **`request_notes`** (Append-Only)
   - `id` (`uuid` PK), `request_id` (`uuid` FK → `return_requests.id`), `author_id` (`uuid` FK → `agents.id`), `body` (`text` NOT NULL, `CHECK (length(trim(body)) > 0)`), `created_at` (`timestamptz` NOT NULL DEFAULT `now()`).
   - Enforced immutable at the DB layer via a `BEFORE UPDATE OR DELETE` trigger (`prevent_note_mutation`) raising an exception.

4. **`request_events`** (Audit Trail & Activity Feed)
   - `id` (`uuid` PK), `request_id` (`uuid` FK → `return_requests.id`), `actor_id` (`uuid` FK → `agents.id`), `event_type` (`text`), `from_status` (`return_status` NULL), `to_status` (`return_status` NULL), `metadata` (`jsonb`), `created_at` (`timestamptz`).
   - Powers the request detail activity timeline, top-bar notifications popover, and overview recent activity feed.

---

## 3. Single Source of Truth: Validation & Service Layer

- `src/lib/validation/requests.ts`: Zod schemas, enum constants, legal transition map (`ALLOWED_TRANSITIONS`), and resolution/refund refinements shared by API handlers, React Hook Form, and the seed runner.
- `src/lib/services/requests.ts`: Pure business-rule service layer executing inside `db.transaction(...)`:
  - **Concurrency Safety**: Mutations (`updateRequestDetails`, `transitionRequestStatus`, `softDeleteRequest`) acquire a row-level lock with `SELECT ... FOR UPDATE` on `return_requests WHERE id = $1 AND deleted_at IS NULL`.
  - **Race-Safe Duplicate Handling**: `createReturnRequest` and `updateReturnRequest` handle PostgreSQL unique violation `23505` on `ux_live_return_request`, look up the conflicting live record, and throw a typed `ConflictError('DUPLICATE_LIVE_REQUEST', ...)` mapped to HTTP `409`.

---

## 4. REST API Contract

### Response Envelopes
- **Success**: `{ "data": <payload>, "meta": { ... } }`
- **Error**: `{ "error": { "code": "<MACHINE_CODE>", "message": "<Human explanation>", "details": { ... } } }`
- Every route explicitly returns JSON (including `400` malformed JSON, `404` not found / soft-deleted, `405` unsupported HTTP methods with `Allow` header, `409` state/transition/duplicate/lock conflicts, `422` Zod validation errors with field map).

### Endpoints
- `GET /api/requests` — single SQL query with parameterized `q`, `status`, `reason`, whitelisted `sort` & `order`, `page`, `pageSize` using `COUNT(*) OVER()` for total count + status counts metadata.
- `POST /api/requests` — creates request (`201`), generates `reference` via DB sequence, logs `CREATED` event.
- `GET /api/requests/[id]` — returns request + chronological notes + events (`404` if missing or soft-deleted).
- `PATCH /api/requests/[id]` — updates editable customer/item fields when `status` is `OPEN` or `IN_REVIEW` (`409 REQUEST_LOCKED` once `APPROVED`/`REJECTED`/`COMPLETED`; re-enforces Rule 3).
- `DELETE /api/requests/[id]` — soft-deletes (`deleted_at = now()`) only when `OPEN` or `REJECTED` (`409 DELETE_NOT_ALLOWED` otherwise).
- `POST /api/requests/[id]/status` — enforces Rules 1 & 2 (`to`, `resolution?`, `refundAmount?`).
- `GET /api/requests/[id]/notes`, `POST /api/requests/[id]/notes` — append-only notes (allowed at any lifecycle stage, including final states). `PUT`/`PATCH`/`DELETE` return `405`.
- `GET /api/analytics/overview` — SQL aggregates for KPI cards (with period-over-period % deltas), daily trend, status breakdown, reason breakdown, resolution mix, and recent activity.
- `GET /api/agent`, `PATCH /api/agent` — fetch and persist default support agent settings.

---

## 5. UI Architecture

- **Design Language**: Light-mode Linear/Stripe/Vercel aesthetic (`Inter` font, `#FFFFFF` / `#F8FAFC` surfaces, `#0F172A` deep navy ink, `#4F46E5` indigo accent, `1px` `#E2E8F0` borders, `8px`/`12px` radii, dot + label status badges).
- **App Shell**: Collapsible sidebar with live DB counts per status, mobile drawer below `lg`, top bar with breadcrumbs, global search jump, real DB notifications popover, status-flow help popover, agent menu, and **New Request** CTA.
- **Pages**:
  - `/` — Overview dashboard (6 stat cards with deltas, returns trend, status donut, reasons bar chart, recent requests, activity timeline, quick actions).
  - `/requests` — Server-powered queue (`?q=&status=&reason=&sort=&order=&page=&pageSize=`), 300ms debounced search, stacked cards on mobile (`< 768px`), legal row actions only, modal/inline error surfacing.
  - `/requests/new` — React Hook Form + shared Zod validation, server duplicate links, redirect to detail on creation.
  - `/requests/[id]` — Lifecycle stepper (`Open → In Review → Approved → Completed` + `Rejected` branch), resolution/refund summary, locked-aware edit form, approve modal requiring resolution (+ refund amount if `REFUND`), confirm dialogs for Reject & Remove, chronological add-only notes + event timeline.
  - `/analytics` — Expanded operational analytics & SLA/reason/resolution breakdowns from PostgreSQL aggregates.
  - `/settings` — Agent profile editor persisted in `agents` table.
