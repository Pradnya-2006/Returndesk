import { z } from "zod";

export const RETURN_REASONS = [
  "DAMAGED",
  "WRONG_ITEM",
  "SIZE_ISSUE",
  "NOT_AS_DESCRIBED",
  "CHANGED_MIND",
] as const;

export type ReturnReason = (typeof RETURN_REASONS)[number];

export const RETURN_STATUSES = [
  "OPEN",
  "IN_REVIEW",
  "APPROVED",
  "REJECTED",
  "COMPLETED",
] as const;

export type ReturnStatus = (typeof RETURN_STATUSES)[number];

export const RETURN_RESOLUTIONS = [
  "REFUND",
  "REPLACEMENT",
  "STORE_CREDIT",
] as const;

export type ReturnResolution = (typeof RETURN_RESOLUTIONS)[number];

export const LIVE_STATUSES: readonly ReturnStatus[] = [
  "OPEN",
  "IN_REVIEW",
  "APPROVED",
];

export const LOCKED_STATUSES: readonly ReturnStatus[] = [
  "APPROVED",
  "REJECTED",
  "COMPLETED",
];

export const FINAL_STATUSES: readonly ReturnStatus[] = [
  "REJECTED",
  "COMPLETED",
];

export const DELETABLE_STATUSES: readonly ReturnStatus[] = [
  "OPEN",
  "REJECTED",
];

export const ALLOWED_TRANSITIONS: Record<ReturnStatus, readonly ReturnStatus[]> = {
  OPEN: ["IN_REVIEW"],
  IN_REVIEW: ["APPROVED", "REJECTED"],
  APPROVED: ["COMPLETED"],
  REJECTED: [],
  COMPLETED: [],
};

export function isTransitionAllowed(from: ReturnStatus, to: ReturnStatus): boolean {
  return ALLOWED_TRANSITIONS[from].includes(to);
}

export function isRequestLocked(status: ReturnStatus): boolean {
  return LOCKED_STATUSES.includes(status);
}

export function isRequestDeletable(status: ReturnStatus): boolean {
  return DELETABLE_STATUSES.includes(status);
}

export const REASON_LABELS: Record<ReturnReason, string> = {
  DAMAGED: "Damaged",
  WRONG_ITEM: "Wrong Item",
  SIZE_ISSUE: "Size Issue",
  NOT_AS_DESCRIBED: "Not As Described",
  CHANGED_MIND: "Changed Mind",
};

export const STATUS_LABELS: Record<ReturnStatus, string> = {
  OPEN: "Open",
  IN_REVIEW: "In Review",
  APPROVED: "Approved",
  REJECTED: "Rejected",
  COMPLETED: "Completed",
};

export const RESOLUTION_LABELS: Record<ReturnResolution, string> = {
  REFUND: "Refund",
  REPLACEMENT: "Replacement",
  STORE_CREDIT: "Store Credit",
};

const phoneRegex = /^[+]?[\d\s().-]{7,30}$/;

const customerNameField = z
  .string({ required_error: "Customer name is required" })
  .trim()
  .min(2, "Customer name must be at least 2 characters")
  .max(120, "Customer name must be at most 120 characters");

const customerEmailField = z
  .string({ required_error: "Customer email is required" })
  .trim()
  .email("Enter a valid email address")
  .max(254, "Email must be at most 254 characters");

const customerPhoneField = z
  .string({ required_error: "Customer phone is required" })
  .trim()
  .regex(phoneRegex, "Enter a valid phone number (7-30 characters)")
  .refine(
    (val) => val.replace(/\D/g, "").length >= 7,
    "Phone number must contain at least 7 digits"
  );

const orderNumberField = z
  .string({ required_error: "Order number is required" })
  .trim()
  .min(2, "Order number must be at least 2 characters")
  .max(60, "Order number must be at most 60 characters");

const itemNameField = z
  .string({ required_error: "Item name is required" })
  .trim()
  .min(2, "Item name must be at least 2 characters")
  .max(160, "Item name must be at most 160 characters");

const quantityField = z.coerce
  .number({
    required_error: "Quantity is required",
    invalid_type_error: "Quantity must be a whole number",
  })
  .int("Quantity must be a whole number")
  .min(1, "Quantity must be at least 1")
  .max(1000, "Quantity cannot exceed 1000");

export const createRequestSchema = z
  .object({
    customerName: customerNameField,
    customerEmail: customerEmailField,
    customerPhone: customerPhoneField,
    orderNumber: orderNumberField,
    itemName: itemNameField,
    quantity: quantityField,
    reason: z.enum(RETURN_REASONS, {
      required_error: "Return reason is required",
      invalid_type_error: "Invalid return reason",
    }),
  })
  .strict();

export type CreateRequestInput = z.infer<typeof createRequestSchema>;

export const updateRequestSchema = z
  .object({
    customerName: customerNameField.optional(),
    customerEmail: customerEmailField.optional(),
    customerPhone: customerPhoneField.optional(),
    orderNumber: orderNumberField.optional(),
    itemName: itemNameField.optional(),
    quantity: quantityField.optional(),
    reason: z
      .enum(RETURN_REASONS, {
        invalid_type_error: "Invalid return reason",
      })
      .optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: "Provide at least one editable field to update",
  });

export type UpdateRequestInput = z.infer<typeof updateRequestSchema>;

export const transitionStatusSchema = z
  .object({
    to: z.enum(RETURN_STATUSES, {
      required_error: "Target status is required",
      invalid_type_error: "Invalid target status",
    }),
    resolution: z
      .enum(RETURN_RESOLUTIONS, {
        invalid_type_error: "Invalid resolution type",
      })
      .nullable()
      .optional(),
    refundAmount: z
      .union([z.number(), z.string()])
      .transform((val, ctx) => {
        if (typeof val === "number") {
          if (!Number.isFinite(val)) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              message: "Refund amount must be a valid number",
            });
            return z.NEVER;
          }
          return val;
        }
        const trimmed = val.trim();
        if (trimmed === "") {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: "Refund amount must be a valid number",
          });
          return z.NEVER;
        }
        const parsed = Number(trimmed);
        if (!Number.isFinite(parsed)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: "Refund amount must be a valid number",
          });
          return z.NEVER;
        }
        return parsed;
      })
      .nullable()
      .optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    const hasResolution =
      data.resolution !== undefined && data.resolution !== null;
    const hasRefundAmount =
      data.refundAmount !== undefined && data.refundAmount !== null;

    if (data.to === "APPROVED") {
      if (!hasResolution) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["resolution"],
          message:
            "Approving a request requires a resolution (REFUND, REPLACEMENT, or STORE_CREDIT).",
        });
        return;
      }

      if (data.resolution === "REFUND") {
        if (!hasRefundAmount) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["refundAmount"],
            message: "Refund amount is required when resolution is REFUND.",
          });
        } else if ((data.refundAmount as number) <= 0) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["refundAmount"],
            message: "Refund amount must be greater than 0.",
          });
        } else if (
          Math.round((data.refundAmount as number) * 100) !==
          (data.refundAmount as number) * 100
        ) {
          // Allow at most 2 decimal places (tolerating IEEE-754 representation)
          const fixed = Number((data.refundAmount as number).toFixed(2));
          if (Math.abs(fixed - (data.refundAmount as number)) > 1e-9) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ["refundAmount"],
              message: "Refund amount can have at most 2 decimal places.",
            });
          }
        }
      } else if (hasRefundAmount) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["refundAmount"],
          message: `Refund amount must not be provided when resolution is ${data.resolution}.`,
        });
      }
    } else {
      if (hasResolution) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["resolution"],
          message: `Resolution can only be set when transitioning to APPROVED, not ${data.to}.`,
        });
      }
      if (hasRefundAmount) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["refundAmount"],
          message: `Refund amount can only be set when approving with REFUND, not ${data.to}.`,
        });
      }
    }
  });

export type TransitionStatusInput = z.infer<typeof transitionStatusSchema>;

export const createNoteSchema = z
  .object({
    body: z
      .string({ required_error: "Note body is required" })
      .trim()
      .min(1, "Note cannot be empty")
      .max(2000, "Note must be at most 2000 characters"),
  })
  .strict();

export type CreateNoteInput = z.infer<typeof createNoteSchema>;

export const updateAgentSchema = z
  .object({
    name: z
      .string({ required_error: "Agent name is required" })
      .trim()
      .min(2, "Name must be at least 2 characters")
      .max(100, "Name must be at most 100 characters"),
    email: z
      .string({ required_error: "Agent email is required" })
      .trim()
      .email("Enter a valid email address")
      .max(254, "Email must be at most 254 characters"),
    role: z
      .string()
      .trim()
      .min(2, "Role must be at least 2 characters")
      .max(80, "Role must be at most 80 characters")
      .optional(),
  })
  .strict();

export type UpdateAgentInput = z.infer<typeof updateAgentSchema>;

export const SORTABLE_COLUMNS = [
  "createdAt",
  "updatedAt",
  "reference",
  "customerName",
  "status",
  "reason",
  "quantity",
  "refundAmount",
] as const;

export type SortableColumn = (typeof SORTABLE_COLUMNS)[number];

export const listRequestsQuerySchema = z.object({
  q: z
    .string()
    .trim()
    .max(120)
    .optional()
    .transform((v) => (v === "" ? undefined : v)),
  status: z
    .union([z.enum(RETURN_STATUSES), z.literal("")])
    .optional()
    .transform((v) => (v === "" ? undefined : v)),
  reason: z
    .union([z.enum(RETURN_REASONS), z.literal("")])
    .optional()
    .transform((v) => (v === "" ? undefined : v)),
  sort: z.enum(SORTABLE_COLUMNS).optional().default("createdAt"),
  order: z.enum(["asc", "desc"]).optional().default("desc"),
  page: z.coerce.number().int().min(1).optional().default(1),
  pageSize: z.coerce.number().int().min(1).max(100).optional().default(15),
});

export type ListRequestsQuery = z.infer<typeof listRequestsQuerySchema>;

export const uuidSchema = z.string().uuid("Invalid request ID format");
