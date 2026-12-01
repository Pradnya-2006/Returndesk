import {
  createReturnRequest,
  listReturnRequests,
} from "@/lib/services/requests";
import {
  fail,
  methodNotAllowed,
  ok,
  parseJsonBody,
} from "@/lib/api/response";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const rawQuery = {
      q: searchParams.get("q") ?? undefined,
      status: searchParams.get("status") ?? undefined,
      reason: searchParams.get("reason") ?? undefined,
      sort: searchParams.get("sort") ?? undefined,
      order: searchParams.get("order") ?? undefined,
      page: searchParams.get("page") ?? undefined,
      pageSize: searchParams.get("pageSize") ?? undefined,
    };

    const result = await listReturnRequests(rawQuery);

    return ok(result.items, {
      total: result.total,
      page: result.page,
      pageSize: result.pageSize,
      totalPages: result.totalPages,
      statusCounts: result.statusCounts,
    });
  } catch (err) {
    return fail(err);
  }
}

export async function POST(request: Request) {
  try {
    const body = await parseJsonBody(request);
    const created = await createReturnRequest(body);
    return ok(created, {}, 201);
  } catch (err) {
    return fail(err);
  }
}

export async function PUT() {
  return methodNotAllowed(["GET", "POST"]);
}

export async function PATCH() {
  return methodNotAllowed(["GET", "POST"]);
}

export async function DELETE() {
  return methodNotAllowed(["GET", "POST"]);
}
