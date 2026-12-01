import "dotenv/config";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Pool } from "pg";
import { closePool, getPool } from "@/db";
import { runMigrations } from "@/db/migrate";
import {
  GET as listRequestsHandler,
  POST as createRequestHandler,
  DELETE as requestsMethodDeleteHandler,
} from "@/app/api/requests/route";
import {
  GET as getRequestHandler,
  PATCH as patchRequestHandler,
  DELETE as deleteRequestHandler,
  POST as requestDetailPostHandler,
} from "@/app/api/requests/[id]/route";
import {
  POST as transitionStatusHandler,
  GET as statusGetHandler,
} from "@/app/api/requests/[id]/status/route";
import {
  GET as listNotesHandler,
  POST as createNoteHandler,
  PUT as notesPutHandler,
  PATCH as notesPatchHandler,
  DELETE as notesDeleteHandler,
} from "@/app/api/requests/[id]/notes/route";
import { GET as analyticsOverviewHandler } from "@/app/api/analytics/overview/route";
import {
  GET as getAgentHandler,
  PATCH as patchAgentHandler,
} from "@/app/api/agent/route";
import { RETURN_STATUSES, type ReturnStatus } from "@/lib/validation/requests";

const testDbUrl = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL;
const describeWithDb = testDbUrl ? describe : describe.skip;

function jsonRequest(url: string, method: string, body?: unknown): Request {
  return new Request(url, {
    method,
    headers: { "Content-Type": "application/json" },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

async function createSampleRequest(overrides: Record<string, unknown> = {}) {
  const payload = {
    customerName: "Alex Mercer",
    customerEmail: "alex.mercer@example.com",
    customerPhone: "+1 (415) 555-0142",
    orderNumber: "ORD-9001",
    itemName: "Wireless Mechanical Keyboard",
    quantity: 1,
    reason: "DAMAGED",
    ...overrides,
  };
  const res = await createRequestHandler(
    jsonRequest("http://localhost:3000/api/requests", "POST", payload)
  );
  const json = await res.json();
  return { status: res.status, json };
}

describeWithDb("ReturnDesk API & PostgreSQL Integration Tests", () => {
  let pool: Pool;

  beforeAll(async () => {
    if (testDbUrl && !process.env.DATABASE_URL) {
      process.env.DATABASE_URL = testDbUrl;
    } else if (testDbUrl && process.env.TEST_DATABASE_URL) {
      process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
    }
    pool = getPool();
    await runMigrations(pool);
  });

  beforeEach(async () => {
    await pool.query(`
      TRUNCATE TABLE request_events, request_notes, return_requests, agents RESTART IDENTITY CASCADE;
      ALTER SEQUENCE return_reference_seq RESTART WITH 1;
    `);
  });

  afterAll(async () => {
    await closePool();
  });

  it("creates requests with server-generated RD-YYYY-NNNNN reference and ignores client reference", async () => {
    const { status, json } = await createSampleRequest();
    expect(status).toBe(201);
    expect(json.data.reference).toMatch(/^RD-\d{4}-00001$/);
    expect(json.data.status).toBe("OPEN");
    expect(json.data.resolution).toBeNull();
    expect(json.data.refundAmount).toBeNull();

    // Attempting to supply a reference is rejected (422)
    const bad = await createSampleRequest({ reference: "RD-CUSTOM-999" });
    expect(bad.status).toBe(422);
    expect(bad.json.error.code).toBe("VALIDATION_ERROR");
  });

  it("enforces Rule 1: allows only legal status transitions and refuses all illegal pairs", async () => {
    const legalTransitions = new Set([
      "OPEN->IN_REVIEW",
      "IN_REVIEW->APPROVED",
      "IN_REVIEW->REJECTED",
      "APPROVED->COMPLETED",
    ]);

    async function makeRequestInStatus(target: ReturnStatus): Promise<string> {
      const unique = `${target}-${Math.random().toString(36).slice(2, 8)}`;
      const { json } = await createSampleRequest({
        orderNumber: `ORD-${unique}`,
      });
      const id = json.data.id as string;

      if (target === "OPEN") return id;

      await transitionStatusHandler(
        jsonRequest(`http://localhost:3000/api/requests/${id}/status`, "POST", {
          to: "IN_REVIEW",
        }),
        { params: Promise.resolve({ id }) }
      );
      if (target === "IN_REVIEW") return id;

      if (target === "REJECTED") {
        await transitionStatusHandler(
          jsonRequest(`http://localhost:3000/api/requests/${id}/status`, "POST", {
            to: "REJECTED",
          }),
          { params: Promise.resolve({ id }) }
        );
        return id;
      }

      await transitionStatusHandler(
        jsonRequest(`http://localhost:3000/api/requests/${id}/status`, "POST", {
          to: "APPROVED",
          resolution: "REPLACEMENT",
        }),
        { params: Promise.resolve({ id }) }
      );
      if (target === "APPROVED") return id;

      await transitionStatusHandler(
        jsonRequest(`http://localhost:3000/api/requests/${id}/status`, "POST", {
          to: "COMPLETED",
        }),
        { params: Promise.resolve({ id }) }
      );
      return id;
    }

    for (const from of RETURN_STATUSES) {
      await Promise.all(
        RETURN_STATUSES.map(async (to) => {
          const id = await makeRequestInStatus(from);
          const body =
            to === "APPROVED"
              ? { to, resolution: "STORE_CREDIT" }
              : { to };

          const res = await transitionStatusHandler(
            jsonRequest(
              `http://localhost:3000/api/requests/${id}/status`,
              "POST",
              body
            ),
            { params: Promise.resolve({ id }) }
          );
          const json = await res.json();

          if (legalTransitions.has(`${from}->${to}`)) {
            expect(res.status).toBe(200);
            expect(json.data.status).toBe(to);
          } else {
            expect(res.status).toBe(409);
            expect(json.error.code).toBe("INVALID_TRANSITION");
          }
        })
      );
    }
  }, 60000);

  it("enforces Rule 2: approval requires valid resolution and refundAmount rules", async () => {
    const { json: created } = await createSampleRequest();
    const id = created.data.id as string;

    await transitionStatusHandler(
      jsonRequest(`http://localhost:3000/api/requests/${id}/status`, "POST", {
        to: "IN_REVIEW",
      }),
      { params: Promise.resolve({ id }) }
    );

    // 1. Missing resolution
    const noRes = await transitionStatusHandler(
      jsonRequest(`http://localhost:3000/api/requests/${id}/status`, "POST", {
        to: "APPROVED",
      }),
      { params: Promise.resolve({ id }) }
    );
    expect(noRes.status).toBe(422);
    expect((await noRes.json()).error.code).toBe("VALIDATION_ERROR");

    // 2. REFUND without amount
    const refundMissingAmt = await transitionStatusHandler(
      jsonRequest(`http://localhost:3000/api/requests/${id}/status`, "POST", {
        to: "APPROVED",
        resolution: "REFUND",
      }),
      { params: Promise.resolve({ id }) }
    );
    expect(refundMissingAmt.status).toBe(422);

    // 3. REFUND with <= 0 amount
    const refundZero = await transitionStatusHandler(
      jsonRequest(`http://localhost:3000/api/requests/${id}/status`, "POST", {
        to: "APPROVED",
        resolution: "REFUND",
        refundAmount: 0,
      }),
      { params: Promise.resolve({ id }) }
    );
    expect(refundZero.status).toBe(422);

    // 4. REPLACEMENT with refundAmount must be rejected (not silently dropped)
    const replacementWithAmt = await transitionStatusHandler(
      jsonRequest(`http://localhost:3000/api/requests/${id}/status`, "POST", {
        to: "APPROVED",
        resolution: "REPLACEMENT",
        refundAmount: 35,
      }),
      { params: Promise.resolve({ id }) }
    );
    expect(replacementWithAmt.status).toBe(422);

    // 5. Valid REFUND approval succeeds
    const validRefund = await transitionStatusHandler(
      jsonRequest(`http://localhost:3000/api/requests/${id}/status`, "POST", {
        to: "APPROVED",
        resolution: "REFUND",
        refundAmount: 89.5,
      }),
      { params: Promise.resolve({ id }) }
    );
    expect(validRefund.status).toBe(200);
    const validJson = await validRefund.json();
    expect(validJson.data.status).toBe("APPROVED");
    expect(validJson.data.resolution).toBe("REFUND");
    expect(validJson.data.refundAmount).toBe(89.5);
  });

  it("enforces Rule 3: prevents duplicate live requests including concurrent creates, allows re-create after REJECTED/COMPLETED/removed", async () => {
    const payload = {
      customerName: "Nora Diaz",
      customerEmail: "Nora.Diaz@Example.com",
      customerPhone: "+1 (305) 555-0199",
      orderNumber: "ORD-7700",
      itemName: "Travel Espresso Mug",
      quantity: 1,
      reason: "WRONG_ITEM",
    };

    // Concurrent creates: exactly 1 succeeds (201), 1 fails (409 DUPLICATE_LIVE_REQUEST)
    const [resA, resB] = await Promise.all([
      createRequestHandler(
        jsonRequest("http://localhost:3000/api/requests", "POST", payload)
      ),
      createRequestHandler(
        jsonRequest("http://localhost:3000/api/requests", "POST", {
          ...payload,
          customerEmail: "nora.diaz@example.com",
          orderNumber: "ord-7700",
          itemName: "travel espresso mug",
        })
      ),
    ]);

    const statuses = [resA.status, resB.status].sort((a, b) => a - b);
    expect(statuses).toEqual([201, 409]);

    const winnerJson = resA.status === 201 ? await resA.json() : await resB.json();
    const loserJson = resA.status === 409 ? await resA.json() : await resB.json();
    expect(loserJson.error.code).toBe("DUPLICATE_LIVE_REQUEST");
    expect(loserJson.error.details.existingReference).toBe(
      winnerJson.data.reference
    );

    const firstId = winnerJson.data.id as string;

    // Move to IN_REVIEW -> REJECTED; now re-create is allowed
    await transitionStatusHandler(
      jsonRequest(`http://localhost:3000/api/requests/${firstId}/status`, "POST", {
        to: "IN_REVIEW",
      }),
      { params: Promise.resolve({ id: firstId }) }
    );
    await transitionStatusHandler(
      jsonRequest(`http://localhost:3000/api/requests/${firstId}/status`, "POST", {
        to: "REJECTED",
      }),
      { params: Promise.resolve({ id: firstId }) }
    );

    const secondRes = await createRequestHandler(
      jsonRequest("http://localhost:3000/api/requests", "POST", payload)
    );
    expect(secondRes.status).toBe(201);
    const secondJson = await secondRes.json();
    const secondId = secondJson.data.id as string;

    // Soft-delete the OPEN second request -> re-create is allowed
    const delRes = await deleteRequestHandler(
      new Request(`http://localhost:3000/api/requests/${secondId}`, {
        method: "DELETE",
      }),
      { params: Promise.resolve({ id: secondId }) }
    );
    expect(delRes.status).toBe(200);

    const thirdRes = await createRequestHandler(
      jsonRequest("http://localhost:3000/api/requests", "POST", payload)
    );
    expect(thirdRes.status).toBe(201);
    const thirdId = (await thirdRes.json()).data.id as string;

    // Move third to COMPLETED -> re-create is allowed
    await transitionStatusHandler(
      jsonRequest(`http://localhost:3000/api/requests/${thirdId}/status`, "POST", {
        to: "IN_REVIEW",
      }),
      { params: Promise.resolve({ id: thirdId }) }
    );
    await transitionStatusHandler(
      jsonRequest(`http://localhost:3000/api/requests/${thirdId}/status`, "POST", {
        to: "APPROVED",
        resolution: "STORE_CREDIT",
      }),
      { params: Promise.resolve({ id: thirdId }) }
    );
    await transitionStatusHandler(
      jsonRequest(`http://localhost:3000/api/requests/${thirdId}/status`, "POST", {
        to: "COMPLETED",
      }),
      { params: Promise.resolve({ id: thirdId }) }
    );

    const fourthRes = await createRequestHandler(
      jsonRequest("http://localhost:3000/api/requests", "POST", payload)
    );
    expect(fourthRes.status).toBe(201);
  });

  it("enforces Rule 4: locks edits once APPROVED/REJECTED/COMPLETED, re-checks Rule 3 on editable updates, allows notes always", async () => {
    const req1 = (
      await createSampleRequest({
        orderNumber: "ORD-EDIT-1",
        itemName: "Lamp A",
      })
    ).json.data;
    const req2 = (
      await createSampleRequest({
        orderNumber: "ORD-EDIT-2",
        itemName: "Lamp B",
      })
    ).json.data;

    // Editing req2 to match live req1 fails with 409 DUPLICATE_LIVE_REQUEST
    const collideRes = await patchRequestHandler(
      jsonRequest(`http://localhost:3000/api/requests/${req2.id}`, "PATCH", {
        orderNumber: "ORD-EDIT-1",
        itemName: "Lamp A",
      }),
      { params: Promise.resolve({ id: req2.id }) }
    );
    expect(collideRes.status).toBe(409);
    expect((await collideRes.json()).error.code).toBe("DUPLICATE_LIVE_REQUEST");

    // Valid edit while OPEN succeeds
    const validPatch = await patchRequestHandler(
      jsonRequest(`http://localhost:3000/api/requests/${req1.id}`, "PATCH", {
        quantity: 2,
        itemName: "Lamp A Pro",
      }),
      { params: Promise.resolve({ id: req1.id }) }
    );
    expect(validPatch.status).toBe(200);
    expect((await validPatch.json()).data.quantity).toBe(2);

    // Move req1 to APPROVED
    await transitionStatusHandler(
      jsonRequest(`http://localhost:3000/api/requests/${req1.id}/status`, "POST", {
        to: "IN_REVIEW",
      }),
      { params: Promise.resolve({ id: req1.id }) }
    );
    await transitionStatusHandler(
      jsonRequest(`http://localhost:3000/api/requests/${req1.id}/status`, "POST", {
        to: "APPROVED",
        resolution: "STORE_CREDIT",
      }),
      { params: Promise.resolve({ id: req1.id }) }
    );

    // Edit locked APPROVED request -> 409 REQUEST_LOCKED
    const lockedPatch = await patchRequestHandler(
      jsonRequest(`http://localhost:3000/api/requests/${req1.id}`, "PATCH", {
        quantity: 3,
      }),
      { params: Promise.resolve({ id: req1.id }) }
    );
    expect(lockedPatch.status).toBe(409);
    expect((await lockedPatch.json()).error.code).toBe("REQUEST_LOCKED");

    // Move req1 to COMPLETED -> still locked, notes still allowed
    await transitionStatusHandler(
      jsonRequest(`http://localhost:3000/api/requests/${req1.id}/status`, "POST", {
        to: "COMPLETED",
      }),
      { params: Promise.resolve({ id: req1.id }) }
    );

    const completedPatch = await patchRequestHandler(
      jsonRequest(`http://localhost:3000/api/requests/${req1.id}`, "PATCH", {
        customerPhone: "+1 (415) 999-8888",
      }),
      { params: Promise.resolve({ id: req1.id }) }
    );
    expect(completedPatch.status).toBe(409);

    const noteOnCompleted = await createNoteHandler(
      jsonRequest(`http://localhost:3000/api/requests/${req1.id}/notes`, "POST", {
        body: "Post-completion warehouse confirmation logged.",
      }),
      { params: Promise.resolve({ id: req1.id }) }
    );
    expect(noteOnCompleted.status).toBe(201);
  });

  it("enforces Rule 5: soft-deletes only OPEN or REJECTED, hides from API & analytics, preserves in DB", async () => {
    const req = (await createSampleRequest({ orderNumber: "ORD-DEL-1" })).json
      .data;

    // Move to IN_REVIEW -> DELETE refused
    await transitionStatusHandler(
      jsonRequest(`http://localhost:3000/api/requests/${req.id}/status`, "POST", {
        to: "IN_REVIEW",
      }),
      { params: Promise.resolve({ id: req.id }) }
    );
    const delInReview = await deleteRequestHandler(
      new Request(`http://localhost:3000/api/requests/${req.id}`, {
        method: "DELETE",
      }),
      { params: Promise.resolve({ id: req.id }) }
    );
    expect(delInReview.status).toBe(409);
    expect((await delInReview.json()).error.code).toBe("DELETE_NOT_ALLOWED");

    // Move to APPROVED -> DELETE refused
    await transitionStatusHandler(
      jsonRequest(`http://localhost:3000/api/requests/${req.id}/status`, "POST", {
        to: "APPROVED",
        resolution: "REFUND",
        refundAmount: 50,
      }),
      { params: Promise.resolve({ id: req.id }) }
    );
    const delApproved = await deleteRequestHandler(
      new Request(`http://localhost:3000/api/requests/${req.id}`, {
        method: "DELETE",
      }),
      { params: Promise.resolve({ id: req.id }) }
    );
    expect(delApproved.status).toBe(409);

    // Move to COMPLETED -> DELETE refused
    await transitionStatusHandler(
      jsonRequest(`http://localhost:3000/api/requests/${req.id}/status`, "POST", {
        to: "COMPLETED",
      }),
      { params: Promise.resolve({ id: req.id }) }
    );
    const delCompleted = await deleteRequestHandler(
      new Request(`http://localhost:3000/api/requests/${req.id}`, {
        method: "DELETE",
      }),
      { params: Promise.resolve({ id: req.id }) }
    );
    expect(delCompleted.status).toBe(409);

    // Create REJECTED request and delete it -> allowed
    const rej = (await createSampleRequest({ orderNumber: "ORD-DEL-2" })).json
      .data;
    await transitionStatusHandler(
      jsonRequest(`http://localhost:3000/api/requests/${rej.id}/status`, "POST", {
        to: "IN_REVIEW",
      }),
      { params: Promise.resolve({ id: rej.id }) }
    );
    await transitionStatusHandler(
      jsonRequest(`http://localhost:3000/api/requests/${rej.id}/status`, "POST", {
        to: "REJECTED",
      }),
      { params: Promise.resolve({ id: rej.id }) }
    );

    const delRej = await deleteRequestHandler(
      new Request(`http://localhost:3000/api/requests/${rej.id}`, {
        method: "DELETE",
      }),
      { params: Promise.resolve({ id: rej.id }) }
    );
    expect(delRej.status).toBe(200);

    // Fetching soft-deleted returns 404
    const getDeleted = await getRequestHandler(
      new Request(`http://localhost:3000/api/requests/${rej.id}`),
      { params: Promise.resolve({ id: rej.id }) }
    );
    expect(getDeleted.status).toBe(404);

    // List and analytics exclude soft-deleted record
    const listRes = await listRequestsHandler(
      new Request("http://localhost:3000/api/requests")
    );
    const listJson = await listRes.json();
    expect(listJson.data.map((r: { id: string }) => r.id)).toEqual([req.id]);

    const analyticsRes = await analyticsOverviewHandler(
      new Request("http://localhost:3000/api/analytics/overview")
    );
    const analyticsJson = await analyticsRes.json();
    expect(analyticsJson.data.summary.totalRequests).toBe(1);

    // Row still exists in PostgreSQL with deleted_at set
    const dbCheck = await pool.query<{ deleted_at: Date | null }>(
      "SELECT deleted_at FROM return_requests WHERE id = $1",
      [rej.id]
    );
    expect(dbCheck.rows.length).toBe(1);
    expect(dbCheck.rows[0].deleted_at).not.toBeNull();
  });

  it("enforces append-only notes at API (405) and PostgreSQL trigger layers", async () => {
    const req = (await createSampleRequest({ orderNumber: "ORD-NOTE-1" })).json
      .data;

    const createdNote = await createNoteHandler(
      jsonRequest(`http://localhost:3000/api/requests/${req.id}/notes`, "POST", {
        body: "Initial inspection note.",
      }),
      { params: Promise.resolve({ id: req.id }) }
    );
    expect(createdNote.status).toBe(201);
    const noteId = (await createdNote.json()).data.id as string;

    const listRes = await listNotesHandler(
      new Request(`http://localhost:3000/api/requests/${req.id}/notes`),
      { params: Promise.resolve({ id: req.id }) }
    );
    expect(listRes.status).toBe(200);
    expect((await listRes.json()).data).toHaveLength(1);

    // Unsupported mutation endpoints return 405
    expect((await notesPutHandler()).status).toBe(405);
    expect((await notesPatchHandler()).status).toBe(405);
    expect((await notesDeleteHandler()).status).toBe(405);

    // Database trigger blocks UPDATE and DELETE directly
    await expect(
      pool.query("UPDATE request_notes SET body = 'tampered' WHERE id = $1", [
        noteId,
      ])
    ).rejects.toThrow(/append-only/i);

    await expect(
      pool.query("DELETE FROM request_notes WHERE id = $1", [noteId])
    ).rejects.toThrow(/append-only/i);
  });

  it("supports combined server-side search, status filter, reason filter, sorting, and pagination", async () => {
    const r1 = (
      await createSampleRequest({
        customerName: "Alpha Customer",
        customerEmail: "alpha@example.com",
        orderNumber: "ORD-SEARCH-10",
        itemName: "Keyboard",
        quantity: 3,
        reason: "DAMAGED",
      })
    ).json.data;
    const r2 = (
      await createSampleRequest({
        customerName: "Beta Customer",
        customerEmail: "beta@example.com",
        orderNumber: "ORD-SEARCH-20",
        itemName: "Mouse",
        quantity: 1,
        reason: "DAMAGED",
      })
    ).json.data;
    await createSampleRequest({
      customerName: "Gamma Customer",
      customerEmail: "gamma@example.com",
      orderNumber: "ORD-OTHER-30",
      itemName: "Desk Mat",
      quantity: 2,
      reason: "SIZE_ISSUE",
    });

    // Move r1 and r2 to IN_REVIEW
    for (const id of [r1.id, r2.id]) {
      await transitionStatusHandler(
        jsonRequest(`http://localhost:3000/api/requests/${id}/status`, "POST", {
          to: "IN_REVIEW",
        }),
        { params: Promise.resolve({ id }) }
      );
    }

    const res = await listRequestsHandler(
      new Request(
        "http://localhost:3000/api/requests?q=ORD-SEARCH&status=IN_REVIEW&reason=DAMAGED&sort=quantity&order=asc&page=1&pageSize=1"
      )
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.meta.total).toBe(2);
    expect(json.meta.totalPages).toBe(2);
    expect(json.data).toHaveLength(1);
    expect(json.data[0].id).toBe(r2.id); // quantity 1 comes before quantity 3

    const page2Res = await listRequestsHandler(
      new Request(
        "http://localhost:3000/api/requests?q=ORD-SEARCH&status=IN_REVIEW&reason=DAMAGED&sort=quantity&order=asc&page=2&pageSize=1"
      )
    );
    const page2Json = await page2Res.json();
    expect(page2Json.data).toHaveLength(1);
    expect(page2Json.data[0].id).toBe(r1.id);
  });

  it("returns consistent JSON errors for malformed JSON, invalid UUIDs, unsupported methods, and persists across DB reconnect", async () => {
    // Malformed JSON -> 400
    const badJsonRes = await createRequestHandler(
      new Request("http://localhost:3000/api/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{bad json",
      })
    );
    expect(badJsonRes.status).toBe(400);
    expect((await badJsonRes.json()).error.code).toBe("MALFORMED_JSON");

    // Invalid UUID -> 400
    const badUuidRes = await getRequestHandler(
      new Request("http://localhost:3000/api/requests/not-a-uuid"),
      { params: Promise.resolve({ id: "not-a-uuid" }) }
    );
    expect(badUuidRes.status).toBe(400);

    // Unsupported methods -> 405
    expect((await requestsMethodDeleteHandler()).status).toBe(405);
    expect((await requestDetailPostHandler()).status).toBe(405);
    expect((await statusGetHandler()).status).toBe(405);

    // Agent settings + request persistence across pool disconnect/reconnect
    await patchAgentHandler(
      jsonRequest("http://localhost:3000/api/agent", "PATCH", {
        name: "Samira Rao",
        email: "samira.rao@returndesk.io",
      })
    );
    const { json: created } = await createSampleRequest({
      orderNumber: "ORD-PERSIST-1",
    });

    await closePool();
    pool = getPool();

    const fetched = await getRequestHandler(
      new Request(`http://localhost:3000/api/requests/${created.data.id}`),
      { params: Promise.resolve({ id: created.data.id }) }
    );
    expect(fetched.status).toBe(200);
    expect((await fetched.json()).data.reference).toBe(created.data.reference);

    const agentRes = await getAgentHandler();
    expect(agentRes.status).toBe(200);
    expect((await agentRes.json()).data.name).toBe("Samira Rao");
  });
});
