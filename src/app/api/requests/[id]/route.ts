import {
  getReturnRequestById,
  softDeleteReturnRequest,
  updateReturnRequest,
} from "@/lib/services/requests";
import {
  fail,
  methodNotAllowed,
  ok,
  parseJsonBody,
} from "@/lib/api/response";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const detail = await getReturnRequestById(id);
    return ok(detail);
  } catch (err) {
    return fail(err);
  }
}

export async function PATCH(request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const body = await parseJsonBody(request);
    const updated = await updateReturnRequest(id, body);
    return ok(updated);
  } catch (err) {
    return fail(err);
  }
}

export async function DELETE(_request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const deleted = await softDeleteReturnRequest(id);
    return ok(deleted);
  } catch (err) {
    return fail(err);
  }
}

export async function POST() {
  return methodNotAllowed(["GET", "PATCH", "DELETE"]);
}

export async function PUT() {
  return methodNotAllowed(["GET", "PATCH", "DELETE"]);
}
