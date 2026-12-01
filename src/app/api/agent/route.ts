import { getDefaultAgent, updateDefaultAgent } from "@/lib/services/agent";
import {
  fail,
  methodNotAllowed,
  ok,
  parseJsonBody,
} from "@/lib/api/response";

export async function GET() {
  try {
    const agent = await getDefaultAgent();
    return ok(agent);
  } catch (err) {
    return fail(err);
  }
}

export async function PATCH(request: Request) {
  try {
    const body = await parseJsonBody(request);
    const updated = await updateDefaultAgent(body);
    return ok(updated);
  } catch (err) {
    return fail(err);
  }
}

export async function POST() {
  return methodNotAllowed(["GET", "PATCH"]);
}

export async function PUT() {
  return methodNotAllowed(["GET", "PATCH"]);
}

export async function DELETE() {
  return methodNotAllowed(["GET", "PATCH"]);
}
