import { getAnalyticsOverview } from "@/lib/services/analytics";
import { fail, methodNotAllowed, ok } from "@/lib/api/response";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const rawDays = searchParams.get("days");
    const parsedDays = rawDays ? Number(rawDays) : 30;
    const days = Number.isFinite(parsedDays) ? parsedDays : 30;

    const overview = await getAnalyticsOverview(undefined, days);
    return ok(overview, { days: Math.min(Math.max(Math.trunc(days), 7), 90) });
  } catch (err) {
    return fail(err);
  }
}

export async function POST() {
  return methodNotAllowed(["GET"]);
}

export async function PUT() {
  return methodNotAllowed(["GET"]);
}

export async function PATCH() {
  return methodNotAllowed(["GET"]);
}

export async function DELETE() {
  return methodNotAllowed(["GET"]);
}
