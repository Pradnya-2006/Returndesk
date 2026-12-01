import {
  pgTable,
  pgEnum,
  uuid,
  text,
  integer,
  numeric,
  timestamp,
  jsonb,
} from "drizzle-orm/pg-core";

export const returnReasonEnum = pgEnum("return_reason", [
  "DAMAGED",
  "WRONG_ITEM",
  "SIZE_ISSUE",
  "NOT_AS_DESCRIBED",
  "CHANGED_MIND",
]);

export const returnStatusEnum = pgEnum("return_status", [
  "OPEN",
  "IN_REVIEW",
  "APPROVED",
  "REJECTED",
  "COMPLETED",
]);

export const returnResolutionEnum = pgEnum("return_resolution", [
  "REFUND",
  "REPLACEMENT",
  "STORE_CREDIT",
]);

export const agents = pgTable("agents", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull(),
  role: text("role").notNull().default("Support Agent"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const returnRequests = pgTable("return_requests", {
  id: uuid("id").defaultRandom().primaryKey(),
  reference: text("reference").notNull().unique(),
  customerName: text("customer_name").notNull(),
  customerEmail: text("customer_email").notNull(),
  customerPhone: text("customer_phone").notNull(),
  orderNumber: text("order_number").notNull(),
  itemName: text("item_name").notNull(),
  quantity: integer("quantity").notNull(),
  reason: returnReasonEnum("reason").notNull(),
  status: returnStatusEnum("status").notNull().default("OPEN"),
  resolution: returnResolutionEnum("resolution"),
  refundAmount: numeric("refund_amount", { precision: 10, scale: 2 }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
});

export const requestNotes = pgTable("request_notes", {
  id: uuid("id").defaultRandom().primaryKey(),
  requestId: uuid("request_id")
    .notNull()
    .references(() => returnRequests.id, { onDelete: "restrict" }),
  authorId: uuid("author_id")
    .notNull()
    .references(() => agents.id, { onDelete: "restrict" }),
  body: text("body").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const requestEvents = pgTable("request_events", {
  id: uuid("id").defaultRandom().primaryKey(),
  requestId: uuid("request_id")
    .notNull()
    .references(() => returnRequests.id, { onDelete: "restrict" }),
  actorId: uuid("actor_id").references(() => agents.id, {
    onDelete: "set null",
  }),
  eventType: text("event_type").notNull(),
  fromStatus: returnStatusEnum("from_status"),
  toStatus: returnStatusEnum("to_status"),
  metadata: jsonb("metadata").notNull().default({}),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export type AgentRow = typeof agents.$inferSelect;
export type ReturnRequestRow = typeof returnRequests.$inferSelect;
export type RequestNoteRow = typeof requestNotes.$inferSelect;
export type RequestEventRow = typeof requestEvents.$inferSelect;
