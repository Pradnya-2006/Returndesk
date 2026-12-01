import { describe, expect, it } from "vitest";
import {
  ALLOWED_TRANSITIONS,
  RETURN_STATUSES,
  createRequestSchema,
  isTransitionAllowed,
  transitionStatusSchema,
  updateRequestSchema,
} from "@/lib/validation/requests";

describe("ReturnDesk validation & transition rules", () => {
  it("allows only the 4 defined lifecycle transitions", () => {
    const legalPairs = new Set([
      "OPEN->IN_REVIEW",
      "IN_REVIEW->APPROVED",
      "IN_REVIEW->REJECTED",
      "APPROVED->COMPLETED",
    ]);

    for (const from of RETURN_STATUSES) {
      for (const to of RETURN_STATUSES) {
        const key = `${from}->${to}`;
        expect(isTransitionAllowed(from, to)).toBe(legalPairs.has(key));
      }
    }

    expect(ALLOWED_TRANSITIONS.REJECTED).toEqual([]);
    expect(ALLOWED_TRANSITIONS.COMPLETED).toEqual([]);
  });

  it("enforces resolution and refundAmount rules on APPROVED", () => {
    // Missing resolution
    expect(
      transitionStatusSchema.safeParse({ to: "APPROVED" }).success
    ).toBe(false);

    // REFUND missing amount
    expect(
      transitionStatusSchema.safeParse({
        to: "APPROVED",
        resolution: "REFUND",
      }).success
    ).toBe(false);

    // REFUND <= 0
    expect(
      transitionStatusSchema.safeParse({
        to: "APPROVED",
        resolution: "REFUND",
        refundAmount: 0,
      }).success
    ).toBe(false);

    expect(
      transitionStatusSchema.safeParse({
        to: "APPROVED",
        resolution: "REFUND",
        refundAmount: -15,
      }).success
    ).toBe(false);

    // Valid REFUND
    expect(
      transitionStatusSchema.safeParse({
        to: "APPROVED",
        resolution: "REFUND",
        refundAmount: 49.99,
      }).success
    ).toBe(true);

    // Non-refund with refundAmount must be rejected (never silently dropped)
    expect(
      transitionStatusSchema.safeParse({
        to: "APPROVED",
        resolution: "REPLACEMENT",
        refundAmount: 25,
      }).success
    ).toBe(false);

    expect(
      transitionStatusSchema.safeParse({
        to: "APPROVED",
        resolution: "STORE_CREDIT",
        refundAmount: 0,
      }).success
    ).toBe(false);

    // Valid REPLACEMENT / STORE_CREDIT without refundAmount
    expect(
      transitionStatusSchema.safeParse({
        to: "APPROVED",
        resolution: "REPLACEMENT",
      }).success
    ).toBe(true);
    expect(
      transitionStatusSchema.safeParse({
        to: "APPROVED",
        resolution: "STORE_CREDIT",
      }).success
    ).toBe(true);
  });

  it("rejects reference or status in create/update payloads", () => {
    const createWithRef = createRequestSchema.safeParse({
      reference: "RD-2026-99999",
      customerName: "Jane Doe",
      customerEmail: "jane@example.com",
      customerPhone: "+1 555-234-5678",
      orderNumber: "ORD-1001",
      itemName: "Ceramic Mug",
      quantity: 1,
      reason: "DAMAGED",
    });
    expect(createWithRef.success).toBe(false);

    const patchWithStatus = updateRequestSchema.safeParse({
      status: "APPROVED",
    });
    expect(patchWithStatus.success).toBe(false);
  });
});
