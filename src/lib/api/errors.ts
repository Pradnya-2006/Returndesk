export type ApiErrorCode =
  | "MALFORMED_JSON"
  | "BAD_REQUEST"
  | "VALIDATION_ERROR"
  | "NOT_FOUND"
  | "DUPLICATE_LIVE_REQUEST"
  | "INVALID_TRANSITION"
  | "REQUEST_LOCKED"
  | "DELETE_NOT_ALLOWED"
  | "METHOD_NOT_ALLOWED"
  | "DATABASE_UNAVAILABLE"
  | "INTERNAL_ERROR";

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: ApiErrorCode;
  public readonly details?: Record<string, unknown>;

  constructor(
    statusCode: number,
    code: ApiErrorCode,
    message: string,
    details?: Record<string, unknown>
  ) {
    super(message);
    this.name = "AppError";
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export class ValidationAppError extends AppError {
  constructor(message: string, details?: Record<string, unknown>) {
    super(422, "VALIDATION_ERROR", message, details);
  }
}

export class NotFoundAppError extends AppError {
  constructor(message = "Resource not found", details?: Record<string, unknown>) {
    super(404, "NOT_FOUND", message, details);
  }
}

export class ConflictAppError extends AppError {
  constructor(
    code:
      | "DUPLICATE_LIVE_REQUEST"
      | "INVALID_TRANSITION"
      | "REQUEST_LOCKED"
      | "DELETE_NOT_ALLOWED",
    message: string,
    details?: Record<string, unknown>
  ) {
    super(409, code, message, details);
  }
}
