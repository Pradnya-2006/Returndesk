import { NextResponse } from "next/server";
import { getPool } from "@/db";

export async function GET() {
  try {
    const pool = getPool();
    await pool.query("SELECT 1");
    return NextResponse.json(
      { data: { status: "ok", database: "connected" }, meta: {} },
      { status: 200 }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Database unavailable";
    return NextResponse.json(
      {
        error: {
          code: "DATABASE_UNAVAILABLE",
          message: "Could not connect to PostgreSQL.",
          details: { reason: message },
        },
      },
      { status: 503 }
    );
  }
}
