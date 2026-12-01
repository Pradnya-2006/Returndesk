import type { Pool, PoolClient } from "pg";
import { getPool } from "@/db";
import {
  AppError,
  ConflictAppError,
  NotFoundAppError,
} from "@/lib/api/errors";
import {
  ALLOWED_TRANSITIONS,
  createNoteSchema,
  createRequestSchema,
  isRequestDeletable,
  isRequestLocked,
  isTransitionAllowed,
  listRequestsQuerySchema,
  type ReturnReason,
  type ReturnResolution,
  type ReturnStatus,
  type SortableColumn,
  transitionStatusSchema,
  updateRequestSchema,
  uuidSchema,
} from "@/lib/validation/requests";
import type {
  AgentDTO,
  ListReturnRequestsResult,
  RequestEventDTO,
  RequestEventType,
  RequestNoteDTO,
  ReturnRequestDTO,
  ReturnRequestDetailDTO,
  StatusCounts,
} from "./types";

interface DbReturnRequestRow {
  id: string;
  reference: string;
  customer_name: string;
  customer_email: string;
  customer_phone: string;
  order_number: string;
  item_name: string;
  quantity: number;
  reason: ReturnReason;
  status: ReturnStatus;
  resolution: ReturnResolution | null;
  refund_amount: string | number | null;
  created_at: Date | string;
  updated_at: Date | string;
  deleted_at: Date | string | null;
  note_count?: number;
}

interface DbAgentRow {
  id: string;
  name: string;
  email: string;
  role: string;
  created_at: Date | string;
  updated_at: Date | string;
}

const SORT_COLUMN_MAP: Record<SortableColumn, string> = {
  createdAt: "f.created_at",
  updatedAt: "f.updated_at",
  reference: "f.reference",
  customerName: "lower(f.customer_name)",
  status: "f.status",
  reason: "f.reason",
  quantity: "f.quantity",
  refundAmount: "f.refund_amount",
};

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function mapReturnRequest(row: DbReturnRequestRow): ReturnRequestDTO {
  return {
    id: row.id,
    reference: row.reference,
    customerName: row.customer_name,
    customerEmail: row.customer_email,
    customerPhone: row.customer_phone,
    orderNumber: row.order_number,
    itemName: row.item_name,
    quantity: Number(row.quantity),
    reason: row.reason,
    status: row.status,
    resolution: row.resolution,
    refundAmount:
      row.refund_amount === null || row.refund_amount === undefined
        ? null
        : Number(row.refund_amount),
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
    ...(row.note_count !== undefined
      ? { noteCount: Number(row.note_count) }
      : {}),
  };
}

export function mapAgent(row: DbAgentRow): AgentDTO {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

export function assertValidUuid(id: string): string {
  const parsed = uuidSchema.safeParse(id);
  if (!parsed.success) {
    throw new AppError(400, "BAD_REQUEST", "Invalid request ID; expected UUID.", {
      id,
    });
  }
  return parsed.data;
}

export async function ensureDefaultAgent(client: PoolClient): Promise<AgentDTO> {
  const existing = await client.query<DbAgentRow>(
    `SELECT id, name, email, role, created_at, updated_at
     FROM agents
     ORDER BY created_at ASC
     LIMIT 1`
  );
  if (existing.rows.length > 0) {
    return mapAgent(existing.rows[0]);
  }

  await client.query("SELECT pg_advisory_xact_lock(991122)");
  const recheck = await client.query<DbAgentRow>(
    `SELECT id, name, email, role, created_at, updated_at
     FROM agents
     ORDER BY created_at ASC
     LIMIT 1`
  );
  if (recheck.rows.length > 0) {
    return mapAgent(recheck.rows[0]);
  }

  const inserted = await client.query<DbAgentRow>(
    `INSERT INTO agents (name, email, role)
     VALUES ($1, $2, $3)
     RETURNING id, name, email, role, created_at, updated_at`,
    ["Maya Lin", "maya.lin@returndesk.io", "Returns Desk Lead"]
  );
  return mapAgent(inserted.rows[0]);
}

async function findLiveConflict(
  client: PoolClient | Pool,
  customerEmail: string,
  orderNumber: string,
  itemName: string,
  excludeId?: string
): Promise<{ id: string; reference: string; status: ReturnStatus } | null> {
  const params: unknown[] = [customerEmail, orderNumber, itemName];
  let excludeClause = "";
  if (excludeId) {
    params.push(excludeId);
    excludeClause = `AND id <> $4`;
  }

  const { rows } = await client.query<{
    id: string;
    reference: string;
    status: ReturnStatus;
  }>(
    `SELECT id, reference, status
     FROM return_requests
     WHERE lower(customer_email) = lower($1)
       AND lower(order_number) = lower($2)
       AND lower(item_name) = lower($3)
       AND status IN ('OPEN', 'IN_REVIEW', 'APPROVED')
       AND deleted_at IS NULL
       ${excludeClause}
     LIMIT 1`,
    params
  );

  return rows[0] ?? null;
}

function isUniqueLiveViolation(err: unknown): boolean {
  if (typeof err !== "object" || err === null) return false;
  const pgErr = err as { code?: string; constraint?: string };
  return (
    pgErr.code === "23505" &&
    (!pgErr.constraint || pgErr.constraint === "ux_live_return_request")
  );
}

export async function createReturnRequest(
  rawInput: unknown,
  options?: { pool?: Pool; createdAt?: Date }
): Promise<ReturnRequestDTO> {
  const input = createRequestSchema.parse(rawInput);
  const pool = options?.pool ?? getPool();
  const client = await pool.connect();

  try {
    await client.query("BEGIN");
    const agent = await ensureDefaultAgent(client);

    const createdAt = options?.createdAt ?? new Date();
    const referenceSql = options?.createdAt
      ? `'RD-' || $9::text || '-' || lpad(nextval('return_reference_seq')::text, 5, '0')`
      : `DEFAULT`;

    let insertedRow: DbReturnRequestRow;
    try {
      const queryText = options?.createdAt
        ? `INSERT INTO return_requests (
             reference,
             customer_name,
             customer_email,
             customer_phone,
             order_number,
             item_name,
             quantity,
             reason,
             created_at,
             updated_at
           )
           VALUES (
             ${referenceSql},
             $1, $2, $3, $4, $5, $6, $7, $8, $8
           )
           RETURNING *`
        : `INSERT INTO return_requests (
             customer_name,
             customer_email,
             customer_phone,
             order_number,
             item_name,
             quantity,
             reason
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7)
           RETURNING *`;

      const params: unknown[] = [
        input.customerName,
        input.customerEmail,
        input.customerPhone,
        input.orderNumber,
        input.itemName,
        input.quantity,
        input.reason,
      ];

      if (options?.createdAt) {
        params.push(createdAt, createdAt.getUTCFullYear());
      }

      const result = await client.query<DbReturnRequestRow>(queryText, params);
      insertedRow = result.rows[0];
    } catch (err) {
      await client.query("ROLLBACK");
      if (isUniqueLiveViolation(err)) {
        const conflict = await findLiveConflict(
          pool,
          input.customerEmail,
          input.orderNumber,
          input.itemName
        );
        throw new ConflictAppError(
          "DUPLICATE_LIVE_REQUEST",
          conflict
            ? `A live return request (${conflict.reference}, status ${conflict.status}) already exists for this customer, order, and item.`
            : "A live return request already exists for this customer, order, and item.",
          conflict
            ? {
                existingRequestId: conflict.id,
                existingReference: conflict.reference,
                existingStatus: conflict.status,
              }
            : undefined
        );
      }
      throw err;
    }

    await client.query(
      `INSERT INTO request_events (
         request_id, actor_id, event_type, to_status, metadata, created_at
       )
       VALUES ($1, $2, 'CREATED', 'OPEN', $3::jsonb, $4)`,
      [
        insertedRow.id,
        agent.id,
        JSON.stringify({
          reference: insertedRow.reference,
          reason: insertedRow.reason,
        }),
        insertedRow.created_at,
      ]
    );

    await client.query("COMMIT");
    return mapReturnRequest(insertedRow);
  } catch (err) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}

export async function listReturnRequests(
  rawQuery: Record<string, unknown>,
  externalPool?: Pool
): Promise<ListReturnRequestsResult> {
  const query = listRequestsQuerySchema.parse(rawQuery);
  const pool = externalPool ?? getPool();

  const whereParts: string[] = ["r.deleted_at IS NULL"];
  const filterParams: unknown[] = [];

  if (query.status) {
    filterParams.push(query.status);
    whereParts.push(`r.status = $${filterParams.length}::return_status`);
  }

  if (query.reason) {
    filterParams.push(query.reason);
    whereParts.push(`r.reason = $${filterParams.length}::return_reason`);
  }

  if (query.q) {
    filterParams.push(`%${query.q}%`);
    const p = `$${filterParams.length}`;
    whereParts.push(
      `(r.customer_name ILIKE ${p} OR r.customer_email ILIKE ${p} OR r.order_number ILIKE ${p} OR r.reference ILIKE ${p})`
    );
  }

  const whereSql = whereParts.join(" AND ");
  const sortExpr = SORT_COLUMN_MAP[query.sort];
  const orderDir = query.order === "asc" ? "ASC" : "DESC";
  const nullsPlacement =
    query.sort === "refundAmount" ? "NULLS LAST" : "";

  const offset = (query.page - 1) * query.pageSize;
  const limitIdx = filterParams.length + 1;
  const offsetIdx = filterParams.length + 2;

  const sql = `
    WITH filtered AS (
      SELECT
        r.id,
        r.reference,
        r.customer_name,
        r.customer_email,
        r.customer_phone,
        r.order_number,
        r.item_name,
        r.quantity,
        r.reason,
        r.status,
        r.resolution,
        r.refund_amount,
        r.created_at,
        r.updated_at,
        r.deleted_at
      FROM return_requests r
      WHERE ${whereSql}
    ),
    counted AS (
      SELECT COUNT(*)::int AS total_count FROM filtered
    ),
    status_totals AS (
      SELECT
        COUNT(*)::int AS all_count,
        COUNT(*) FILTER (WHERE status = 'OPEN')::int AS open_count,
        COUNT(*) FILTER (WHERE status = 'IN_REVIEW')::int AS in_review_count,
        COUNT(*) FILTER (WHERE status = 'APPROVED')::int AS approved_count,
        COUNT(*) FILTER (WHERE status = 'REJECTED')::int AS rejected_count,
        COUNT(*) FILTER (WHERE status = 'COMPLETED')::int AS completed_count
      FROM return_requests
      WHERE deleted_at IS NULL
    ),
    paged AS (
      SELECT
        f.*,
        row_number() OVER (
          ORDER BY ${sortExpr} ${orderDir} ${nullsPlacement}, f.created_at DESC, f.id DESC
        ) AS rn,
        (
          SELECT COUNT(*)::int
          FROM request_notes n
          WHERE n.request_id = f.id
        ) AS note_count
      FROM filtered f
      ORDER BY ${sortExpr} ${orderDir} ${nullsPlacement}, f.created_at DESC, f.id DESC
      LIMIT $${limitIdx} OFFSET $${offsetIdx}
    )
    SELECT
      c.total_count,
      st.all_count,
      st.open_count,
      st.in_review_count,
      st.approved_count,
      st.rejected_count,
      st.completed_count,
      COALESCE(
        json_agg(
          json_build_object(
            'id', p.id,
            'reference', p.reference,
            'customer_name', p.customer_name,
            'customer_email', p.customer_email,
            'customer_phone', p.customer_phone,
            'order_number', p.order_number,
            'item_name', p.item_name,
            'quantity', p.quantity,
            'reason', p.reason,
            'status', p.status,
            'resolution', p.resolution,
            'refund_amount', p.refund_amount,
            'created_at', p.created_at,
            'updated_at', p.updated_at,
            'deleted_at', p.deleted_at,
            'note_count', p.note_count
          ) ORDER BY p.rn ASC
        ) FILTER (WHERE p.id IS NOT NULL),
        '[]'::json
      ) AS rows
    FROM counted c
    CROSS JOIN status_totals st
    LEFT JOIN paged p ON true
    GROUP BY
      c.total_count,
      st.all_count,
      st.open_count,
      st.in_review_count,
      st.approved_count,
      st.rejected_count,
      st.completed_count
  `;

  const { rows } = await pool.query<{
    total_count: number;
    all_count: number;
    open_count: number;
    in_review_count: number;
    approved_count: number;
    rejected_count: number;
    completed_count: number;
    rows: DbReturnRequestRow[];
  }>(sql, [...filterParams, query.pageSize, offset]);

  const row = rows[0];
  const total = row ? Number(row.total_count) : 0;
  const items = row ? row.rows.map(mapReturnRequest) : [];
  const totalPages = Math.max(1, Math.ceil(total / query.pageSize));

  const statusCounts: StatusCounts = row
    ? {
        all: Number(row.all_count),
        OPEN: Number(row.open_count),
        IN_REVIEW: Number(row.in_review_count),
        APPROVED: Number(row.approved_count),
        REJECTED: Number(row.rejected_count),
        COMPLETED: Number(row.completed_count),
      }
    : {
        all: 0,
        OPEN: 0,
        IN_REVIEW: 0,
        APPROVED: 0,
        REJECTED: 0,
        COMPLETED: 0,
      };

  return {
    items,
    total,
    page: query.page,
    pageSize: query.pageSize,
    totalPages,
    statusCounts,
  };
}

export async function getReturnRequestById(
  id: string,
  externalPool?: Pool
): Promise<ReturnRequestDetailDTO> {
  const validId = assertValidUuid(id);
  const pool = externalPool ?? getPool();

  const reqResult = await pool.query<DbReturnRequestRow>(
    `SELECT *
     FROM return_requests
     WHERE id = $1 AND deleted_at IS NULL
     LIMIT 1`,
    [validId]
  );

  if (reqResult.rows.length === 0) {
    throw new NotFoundAppError("Return request not found.", { id: validId });
  }

  const [notesResult, eventsResult] = await Promise.all([
    pool.query<{
      id: string;
      request_id: string;
      author_id: string;
      author_name: string;
      author_email: string;
      body: string;
      created_at: Date | string;
    }>(
      `SELECT
         n.id,
         n.request_id,
         n.author_id,
         a.name AS author_name,
         a.email AS author_email,
         n.body,
         n.created_at
       FROM request_notes n
       INNER JOIN agents a ON a.id = n.author_id
       WHERE n.request_id = $1
       ORDER BY n.created_at ASC, n.id ASC`,
      [validId]
    ),
    pool.query<{
      id: string;
      request_id: string;
      actor_id: string | null;
      actor_name: string | null;
      event_type: RequestEventType;
      from_status: ReturnStatus | null;
      to_status: ReturnStatus | null;
      metadata: Record<string, unknown>;
      created_at: Date | string;
    }>(
      `SELECT
         e.id,
         e.request_id,
         e.actor_id,
         a.name AS actor_name,
         e.event_type,
         e.from_status,
         e.to_status,
         e.metadata,
         e.created_at
       FROM request_events e
       LEFT JOIN agents a ON a.id = e.actor_id
       WHERE e.request_id = $1
       ORDER BY e.created_at ASC, e.id ASC`,
      [validId]
    ),
  ]);

  const notes: RequestNoteDTO[] = notesResult.rows.map((n) => ({
    id: n.id,
    requestId: n.request_id,
    authorId: n.author_id,
    authorName: n.author_name,
    authorEmail: n.author_email,
    body: n.body,
    createdAt: toIso(n.created_at),
  }));

  const events: RequestEventDTO[] = eventsResult.rows.map((e) => ({
    id: e.id,
    requestId: e.request_id,
    actorId: e.actor_id,
    actorName: e.actor_name,
    eventType: e.event_type,
    fromStatus: e.from_status,
    toStatus: e.to_status,
    metadata: e.metadata ?? {},
    createdAt: toIso(e.created_at),
  }));

  return {
    ...mapReturnRequest(reqResult.rows[0]),
    noteCount: notes.length,
    notes,
    events,
  };
}

export async function updateReturnRequest(
  id: string,
  rawInput: unknown,
  externalPool?: Pool
): Promise<ReturnRequestDTO> {
  const validId = assertValidUuid(id);
  const input = updateRequestSchema.parse(rawInput);
  const pool = externalPool ?? getPool();
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const lockedResult = await client.query<DbReturnRequestRow>(
      `SELECT *
       FROM return_requests
       WHERE id = $1 AND deleted_at IS NULL
       FOR UPDATE`,
      [validId]
    );

    if (lockedResult.rows.length === 0) {
      await client.query("ROLLBACK");
      throw new NotFoundAppError("Return request not found.", { id: validId });
    }

    const current = lockedResult.rows[0];
    if (isRequestLocked(current.status)) {
      await client.query("ROLLBACK");
      throw new ConflictAppError(
        "REQUEST_LOCKED",
        `Request ${current.reference} is ${current.status} and its customer/item details are locked.`,
        {
          id: current.id,
          reference: current.reference,
          status: current.status,
        }
      );
    }

    const setClauses: string[] = [];
    const params: unknown[] = [];
    const changedFields: string[] = [];

    const fieldMap: Array<[keyof typeof input, string, unknown]> = [
      ["customerName", "customer_name", current.customer_name],
      ["customerEmail", "customer_email", current.customer_email],
      ["customerPhone", "customer_phone", current.customer_phone],
      ["orderNumber", "order_number", current.order_number],
      ["itemName", "item_name", current.item_name],
      ["quantity", "quantity", current.quantity],
      ["reason", "reason", current.reason],
    ];

    for (const [key, column, currentVal] of fieldMap) {
      const nextVal = input[key];
      if (nextVal !== undefined) {
        params.push(nextVal);
        setClauses.push(`${column} = $${params.length}`);
        if (nextVal !== currentVal) {
          changedFields.push(key);
        }
      }
    }

    setClauses.push("updated_at = now()");
    params.push(validId);

    let updatedRow: DbReturnRequestRow;
    try {
      const updated = await client.query<DbReturnRequestRow>(
        `UPDATE return_requests
         SET ${setClauses.join(", ")}
         WHERE id = $${params.length}
         RETURNING *`,
        params
      );
      updatedRow = updated.rows[0];
    } catch (err) {
      await client.query("ROLLBACK");
      if (isUniqueLiveViolation(err)) {
        const targetEmail = input.customerEmail ?? current.customer_email;
        const targetOrder = input.orderNumber ?? current.order_number;
        const targetItem = input.itemName ?? current.item_name;
        const conflict = await findLiveConflict(
          pool,
          targetEmail,
          targetOrder,
          targetItem,
          validId
        );
        throw new ConflictAppError(
          "DUPLICATE_LIVE_REQUEST",
          conflict
            ? `Editing these details conflicts with an existing live return request (${conflict.reference}, status ${conflict.status}).`
            : "Editing these details conflicts with an existing live return request.",
          conflict
            ? {
                existingRequestId: conflict.id,
                existingReference: conflict.reference,
                existingStatus: conflict.status,
              }
            : undefined
        );
      }
      throw err;
    }

    const agent = await ensureDefaultAgent(client);
    await client.query(
      `INSERT INTO request_events (request_id, actor_id, event_type, metadata)
       VALUES ($1, $2, 'DETAILS_UPDATED', $3::jsonb)`,
      [validId, agent.id, JSON.stringify({ changedFields })]
    );

    await client.query("COMMIT");
    return mapReturnRequest(updatedRow);
  } catch (err) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}

export async function transitionReturnRequestStatus(
  id: string,
  rawInput: unknown,
  options?: { pool?: Pool; timestamp?: Date }
): Promise<ReturnRequestDTO> {
  const validId = assertValidUuid(id);
  const input = transitionStatusSchema.parse(rawInput);
  const pool = options?.pool ?? getPool();
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const lockedResult = await client.query<DbReturnRequestRow>(
      `SELECT *
       FROM return_requests
       WHERE id = $1 AND deleted_at IS NULL
       FOR UPDATE`,
      [validId]
    );

    if (lockedResult.rows.length === 0) {
      await client.query("ROLLBACK");
      throw new NotFoundAppError("Return request not found.", { id: validId });
    }

    const current = lockedResult.rows[0];
    if (!isTransitionAllowed(current.status, input.to)) {
      await client.query("ROLLBACK");
      const allowed = ALLOWED_TRANSITIONS[current.status];
      const msg =
        allowed.length === 0
          ? `Request ${current.reference} is ${current.status}, which is a final status and cannot transition to ${input.to}.`
          : `Illegal status transition from ${current.status} to ${input.to}. Allowed next status: ${allowed.join(", ")}.`;

      throw new ConflictAppError("INVALID_TRANSITION", msg, {
        from: current.status,
        to: input.to,
        allowed,
      });
    }

    const nextResolution =
      input.to === "APPROVED"
        ? (input.resolution ?? null)
        : current.resolution;
    const nextRefundAmount =
      input.to === "APPROVED"
        ? input.resolution === "REFUND"
          ? Number(input.refundAmount).toFixed(2)
          : null
        : current.refund_amount;

    const updatedAt = options?.timestamp ?? new Date();
    const updated = await client.query<DbReturnRequestRow>(
      `UPDATE return_requests
       SET status = $1::return_status,
           resolution = $2::return_resolution,
           refund_amount = $3::numeric,
           updated_at = $4
       WHERE id = $5
       RETURNING *`,
      [input.to, nextResolution, nextRefundAmount, updatedAt, validId]
    );

    const agent = await ensureDefaultAgent(client);
    await client.query(
      `INSERT INTO request_events (
         request_id, actor_id, event_type, from_status, to_status, metadata, created_at
       )
       VALUES ($1, $2, 'STATUS_CHANGED', $3::return_status, $4::return_status, $5::jsonb, $6)`,
      [
        validId,
        agent.id,
        current.status,
        input.to,
        JSON.stringify({
          resolution: nextResolution,
          refundAmount:
            nextRefundAmount !== null ? Number(nextRefundAmount) : null,
        }),
        updatedAt,
      ]
    );

    await client.query("COMMIT");
    return mapReturnRequest(updated.rows[0]);
  } catch (err) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}

export async function softDeleteReturnRequest(
  id: string,
  options?: { pool?: Pool; timestamp?: Date }
): Promise<{ id: string; reference: string; deletedAt: string }> {
  const validId = assertValidUuid(id);
  const pool = options?.pool ?? getPool();
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const lockedResult = await client.query<DbReturnRequestRow>(
      `SELECT *
       FROM return_requests
       WHERE id = $1 AND deleted_at IS NULL
       FOR UPDATE`,
      [validId]
    );

    if (lockedResult.rows.length === 0) {
      await client.query("ROLLBACK");
      throw new NotFoundAppError("Return request not found.", { id: validId });
    }

    const current = lockedResult.rows[0];
    if (!isRequestDeletable(current.status)) {
      await client.query("ROLLBACK");
      throw new ConflictAppError(
        "DELETE_NOT_ALLOWED",
        `Request ${current.reference} cannot be removed while in ${current.status} status. Only OPEN or REJECTED requests may be removed.`,
        {
          id: current.id,
          reference: current.reference,
          status: current.status,
          allowedStatuses: ["OPEN", "REJECTED"],
        }
      );
    }

    const deletedAt = options?.timestamp ?? new Date();
    await client.query(
      `UPDATE return_requests
       SET deleted_at = $1, updated_at = $1
       WHERE id = $2`,
      [deletedAt, validId]
    );

    const agent = await ensureDefaultAgent(client);
    await client.query(
      `INSERT INTO request_events (
         request_id, actor_id, event_type, from_status, metadata, created_at
       )
       VALUES ($1, $2, 'SOFT_DELETED', $3::return_status, $4::jsonb, $5)`,
      [
        validId,
        agent.id,
        current.status,
        JSON.stringify({ reference: current.reference }),
        deletedAt,
      ]
    );

    await client.query("COMMIT");
    return {
      id: current.id,
      reference: current.reference,
      deletedAt: deletedAt.toISOString(),
    };
  } catch (err) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}

export async function listRequestNotes(
  requestId: string,
  externalPool?: Pool
): Promise<RequestNoteDTO[]> {
  const validId = assertValidUuid(requestId);
  const pool = externalPool ?? getPool();

  const exists = await pool.query<{ id: string }>(
    `SELECT id FROM return_requests WHERE id = $1 AND deleted_at IS NULL LIMIT 1`,
    [validId]
  );

  if (exists.rows.length === 0) {
    throw new NotFoundAppError("Return request not found.", { id: validId });
  }

  const { rows } = await pool.query<{
    id: string;
    request_id: string;
    author_id: string;
    author_name: string;
    author_email: string;
    body: string;
    created_at: Date | string;
  }>(
    `SELECT
       n.id,
       n.request_id,
       n.author_id,
       a.name AS author_name,
       a.email AS author_email,
       n.body,
       n.created_at
     FROM request_notes n
     INNER JOIN agents a ON a.id = n.author_id
     WHERE n.request_id = $1
     ORDER BY n.created_at ASC, n.id ASC`,
    [validId]
  );

  return rows.map((n) => ({
    id: n.id,
    requestId: n.request_id,
    authorId: n.author_id,
    authorName: n.author_name,
    authorEmail: n.author_email,
    body: n.body,
    createdAt: toIso(n.created_at),
  }));
}

export async function addRequestNote(
  requestId: string,
  rawInput: unknown,
  options?: { pool?: Pool; createdAt?: Date }
): Promise<RequestNoteDTO> {
  const validId = assertValidUuid(requestId);
  const input = createNoteSchema.parse(rawInput);
  const pool = options?.pool ?? getPool();
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const exists = await client.query<{ id: string; reference: string }>(
      `SELECT id, reference
       FROM return_requests
       WHERE id = $1 AND deleted_at IS NULL
       LIMIT 1`,
      [validId]
    );

    if (exists.rows.length === 0) {
      await client.query("ROLLBACK");
      throw new NotFoundAppError("Return request not found.", { id: validId });
    }

    const agent = await ensureDefaultAgent(client);
    const createdAt = options?.createdAt ?? new Date();

    const inserted = await client.query<{
      id: string;
      request_id: string;
      author_id: string;
      body: string;
      created_at: Date | string;
    }>(
      `INSERT INTO request_notes (request_id, author_id, body, created_at)
       VALUES ($1, $2, $3, $4)
       RETURNING id, request_id, author_id, body, created_at`,
      [validId, agent.id, input.body, createdAt]
    );

    await client.query(
      `INSERT INTO request_events (request_id, actor_id, event_type, metadata, created_at)
       VALUES ($1, $2, 'NOTE_ADDED', $3::jsonb, $4)`,
      [
        validId,
        agent.id,
        JSON.stringify({
          noteId: inserted.rows[0].id,
          preview: input.body.slice(0, 80),
        }),
        createdAt,
      ]
    );

    await client.query("COMMIT");

    return {
      id: inserted.rows[0].id,
      requestId: inserted.rows[0].request_id,
      authorId: agent.id,
      authorName: agent.name,
      authorEmail: agent.email,
      body: inserted.rows[0].body,
      createdAt: toIso(inserted.rows[0].created_at),
    };
  } catch (err) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}
