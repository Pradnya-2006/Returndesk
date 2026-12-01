import { addRequestNote, listRequestNotes } from "@/lib/services/requests";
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
    const notes = await listRequestNotes(id);
    return ok(notes, { count: notes.length });
  } catch (err) {
    return fail(err);
  }
}

export async function POST(request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const body = await parseJsonBody(request);
    const note = await addRequestNote(id, body);
    return ok(note, {}, 201);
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
