export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: Record<string, unknown>;

  constructor(
    status: number,
    code: string,
    message: string,
    details?: Record<string, unknown>
  ) {
    super(message);
    this.name = "ApiClientError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export interface ApiEnvelope<T, M = Record<string, unknown>> {
  data: T;
  meta: M;
}

export async function apiFetch<T, M = Record<string, unknown>>(
  input: string,
  init?: RequestInit
): Promise<ApiEnvelope<T, M>> {
  const response = await fetch(input, {
    ...init,
    headers: {
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...init?.headers,
    },
  });

  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) {
    throw new ApiClientError(
      response.status,
      "UNEXPECTED_RESPONSE",
      `Server returned non-JSON response (HTTP ${response.status}).`
    );
  }

  const payload = await response.json();

  if (!response.ok || payload.error) {
    const err = payload.error ?? {};
    throw new ApiClientError(
      response.status,
      err.code ?? "REQUEST_FAILED",
      err.message ?? `Request failed with status ${response.status}.`,
      err.details
    );
  }

  return payload as ApiEnvelope<T, M>;
}

export function getErrorMessage(err: unknown): string {
  if (err instanceof ApiClientError) {
    return err.message;
  }
  if (err instanceof Error) {
    return err.message;
  }
  return "An unexpected error occurred.";
}
