import type {
  ReturnReason,
  ReturnResolution,
  ReturnStatus,
} from "@/lib/validation/requests";

export interface AgentDTO {
  id: string;
  name: string;
  email: string;
  role: string;
  createdAt: string;
  updatedAt: string;
}

export interface ReturnRequestDTO {
  id: string;
  reference: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  orderNumber: string;
  itemName: string;
  quantity: number;
  reason: ReturnReason;
  status: ReturnStatus;
  resolution: ReturnResolution | null;
  refundAmount: number | null;
  createdAt: string;
  updatedAt: string;
  noteCount?: number;
}

export interface RequestNoteDTO {
  id: string;
  requestId: string;
  authorId: string;
  authorName: string;
  authorEmail: string;
  body: string;
  createdAt: string;
}

export type RequestEventType =
  | "CREATED"
  | "STATUS_CHANGED"
  | "DETAILS_UPDATED"
  | "NOTE_ADDED"
  | "SOFT_DELETED";

export interface RequestEventDTO {
  id: string;
  requestId: string;
  actorId: string | null;
  actorName: string | null;
  eventType: RequestEventType;
  fromStatus: ReturnStatus | null;
  toStatus: ReturnStatus | null;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface ReturnRequestDetailDTO extends ReturnRequestDTO {
  notes: RequestNoteDTO[];
  events: RequestEventDTO[];
}

export interface StatusCounts {
  all: number;
  OPEN: number;
  IN_REVIEW: number;
  APPROVED: number;
  REJECTED: number;
  COMPLETED: number;
}

export interface ListReturnRequestsResult {
  items: ReturnRequestDTO[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  statusCounts: StatusCounts;
}
