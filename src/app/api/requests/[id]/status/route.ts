import { transitionReturnRequestStatus } from "@/lib/services/requests";
import {
  fail,
  methodNotAllowed,
  ok,
  parseJsonBody,
} from "@/lib/api/response";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const body = await parseJsonBody(request);
    const updated = await transitionReturnRequestStatus(id, body);
    return ok(updated);
  } catch (err) {
    return fail(err);
  }
}

export async function GET() {
  return methodNotAllowed(["POST"]);
}

export async function PUT() {
  return methodNotAllowed(["POST"]);
}

export async function PATCH() {
  return methodNotAllowed(["POST"]);
}

export async function DELETE() {
  return methodNotAllowed(["POST"]);
}
