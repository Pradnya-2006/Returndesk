import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { AppError } from "./errors";

export function ok<T>(
  data: T,
  meta: Record<string, unknown> = {},
  status = 200
) {
  return NextResponse.json({ data, meta }, { status });
}

export function formatZodDetails(error: ZodError): Record<string, unknown> {
  const fields: Record<string, string[]> = {};
  const formErrors: string[] = [];

  for (const issue of error.issues) {
    if (issue.path.length === 0) {
      formErrors.push(issue.message);
    } else {
      const key = issue.path.join(".");
      if (!fields[key]) fields[key] = [];
      fields[key].push(issue.message);
    }
  }

  return {
    fields,
    ...(formErrors.length > 0 ? { formErrors } : {}),
  };
}

export function fail(error: unknown) {
  if (error instanceof AppError) {
    return NextResponse.json(
      {
        error: {
          code: error.code,
          message: error.message,
          ...(error.details !== undefined ? { details: error.details } : {}),
        },
      },
      { status: error.statusCode }
    );
  }

  if (error instanceof ZodError) {
    return NextResponse.json(
      {
        error: {
          code: "VALIDATION_ERROR",
          message: "One or more fields failed validation.",
          details: formatZodDetails(error),
        },
      },
      { status: 422 }
    );
  }

  const pgCode =
    typeof error === "object" && error !== null && "code" in error
      ? String((error as { code?: unknown }).code)
      : undefined;

  if (pgCode === "ECONNREFUSED" || pgCode === "ENOTFOUND" || pgCode === "57P01") {
    return NextResponse.json(
      {
        error: {
          code: "DATABASE_UNAVAILABLE",
          message: "Database connection is unavailable.",
        },
      },
      { status: 503 }
    );
  }

  console.error("[ReturnDesk API Unexpected Error]", error);
  return NextResponse.json(
    {
      error: {
        code: "INTERNAL_ERROR",
        message: "An unexpected server error occurred.",
      },
    },
    { status: 500 }
  );
}

export async function parseJsonBody(request: Request): Promise<unknown> {
  const raw = await request.text();
  if (!raw || raw.trim() === "") {
    throw new AppError(400, "MALFORMED_JSON", "Request body cannot be empty.");
  }
  try {
    return JSON.parse(raw);
  } catch {
    throw new AppError(
      400,
      "MALFORMED_JSON",
      "Request body contains malformed JSON."
    );
  }
}

export function methodNotAllowed(allowed: string[]) {
  return NextResponse.json(
    {
      error: {
        code: "METHOD_NOT_ALLOWED",
        message: `Method not allowed. Supported methods: ${allowed.join(", ")}.`,
        details: { allowed },
      },
    },
    {
      status: 405,
      headers: {
        Allow: allowed.join(", "),
      },
    }
  );
}
