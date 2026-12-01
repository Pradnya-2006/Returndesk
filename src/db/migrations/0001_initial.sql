-- ReturnDesk Initial Schema
-- Enforces domain invariants at the PostgreSQL layer.

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE TYPE return_reason AS ENUM (
  'DAMAGED',
  'WRONG_ITEM',
  'SIZE_ISSUE',
  'NOT_AS_DESCRIBED',
  'CHANGED_MIND'
);

CREATE TYPE return_status AS ENUM (
  'OPEN',
  'IN_REVIEW',
  'APPROVED',
  'REJECTED',
  'COMPLETED'
);

CREATE TYPE return_resolution AS ENUM (
  'REFUND',
  'REPLACEMENT',
  'STORE_CREDIT'
);

CREATE SEQUENCE return_reference_seq START WITH 1 INCREMENT BY 1;

CREATE TABLE agents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(btrim(name)) > 0),
  email text NOT NULL CHECK (length(btrim(email)) > 0),
  role text NOT NULL DEFAULT 'Support Agent',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE return_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reference text NOT NULL UNIQUE DEFAULT (
    'RD-' ||
    EXTRACT(YEAR FROM timezone('UTC', now()))::int::text ||
    '-' ||
    lpad(nextval('return_reference_seq')::text, 5, '0')
  ),
  customer_name text NOT NULL CHECK (length(btrim(customer_name)) > 0),
  customer_email text NOT NULL CHECK (length(btrim(customer_email)) > 0),
  customer_phone text NOT NULL CHECK (length(btrim(customer_phone)) > 0),
  order_number text NOT NULL CHECK (length(btrim(order_number)) > 0),
  item_name text NOT NULL CHECK (length(btrim(item_name)) > 0),
  quantity integer NOT NULL,
  reason return_reason NOT NULL,
  status return_status NOT NULL DEFAULT 'OPEN',
  resolution return_resolution NULL,
  refund_amount numeric(10, 2) NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL,

  CONSTRAINT chk_quantity_positive CHECK (quantity > 0),
  CONSTRAINT chk_refund_resolution_consistency CHECK (
    (resolution = 'REFUND' AND refund_amount IS NOT NULL AND refund_amount > 0)
    OR
    ((resolution IS NULL OR resolution <> 'REFUND') AND refund_amount IS NULL)
  ),
  CONSTRAINT chk_status_resolution_consistency CHECK (
    (status IN ('APPROVED', 'COMPLETED') AND resolution IS NOT NULL)
    OR
    (status IN ('OPEN', 'IN_REVIEW', 'REJECTED') AND resolution IS NULL)
  )
);

-- Rule 3: One live request per customer + order + item (case-insensitive).
-- Live statuses are OPEN, IN_REVIEW, APPROVED. Soft-removed records are excluded.
CREATE UNIQUE INDEX ux_live_return_request
  ON return_requests (
    lower(customer_email),
    lower(order_number),
    lower(item_name)
  )
  WHERE status IN ('OPEN', 'IN_REVIEW', 'APPROVED') AND deleted_at IS NULL;

-- Filter, sort, and search indexes
CREATE INDEX idx_return_requests_status
  ON return_requests (status)
  WHERE deleted_at IS NULL;

CREATE INDEX idx_return_requests_reason
  ON return_requests (reason)
  WHERE deleted_at IS NULL;

CREATE INDEX idx_return_requests_created_at
  ON return_requests (created_at DESC)
  WHERE deleted_at IS NULL;

CREATE INDEX idx_return_requests_deleted_at
  ON return_requests (deleted_at);

CREATE INDEX idx_return_requests_order_number_lower
  ON return_requests (lower(order_number));

CREATE INDEX idx_return_requests_reference_lower
  ON return_requests (lower(reference));

CREATE INDEX idx_return_requests_customer_email_lower
  ON return_requests (lower(customer_email));

CREATE INDEX idx_return_requests_customer_name_lower
  ON return_requests (lower(customer_name));

CREATE INDEX idx_return_requests_customer_name_trgm
  ON return_requests USING gin (customer_name gin_trgm_ops);

CREATE INDEX idx_return_requests_customer_email_trgm
  ON return_requests USING gin (customer_email gin_trgm_ops);

CREATE INDEX idx_return_requests_order_number_trgm
  ON return_requests USING gin (order_number gin_trgm_ops);

CREATE INDEX idx_return_requests_reference_trgm
  ON return_requests USING gin (reference gin_trgm_ops);

-- Append-only request notes
CREATE TABLE request_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES return_requests(id) ON DELETE RESTRICT,
  author_id uuid NOT NULL REFERENCES agents(id) ON DELETE RESTRICT,
  body text NOT NULL CHECK (length(btrim(body)) > 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_request_notes_request_id_created_at
  ON request_notes (request_id, created_at ASC);

CREATE OR REPLACE FUNCTION prevent_note_mutation()
RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'request_notes are append-only and cannot be updated or deleted';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_request_notes_immutable
  BEFORE UPDATE OR DELETE ON request_notes
  FOR EACH ROW
  EXECUTE FUNCTION prevent_note_mutation();

-- Audit log powering activity timeline & notifications
CREATE TABLE request_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES return_requests(id) ON DELETE RESTRICT,
  actor_id uuid NULL REFERENCES agents(id) ON DELETE SET NULL,
  event_type text NOT NULL CHECK (
    event_type IN (
      'CREATED',
      'STATUS_CHANGED',
      'DETAILS_UPDATED',
      'NOTE_ADDED',
      'SOFT_DELETED'
    )
  ),
  from_status return_status NULL,
  to_status return_status NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_request_events_request_id_created_at
  ON request_events (request_id, created_at ASC);

CREATE INDEX idx_request_events_created_at
  ON request_events (created_at DESC);
