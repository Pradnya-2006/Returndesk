import type { Pool } from "pg";
import { asc, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { getDb, getPool } from "@/db";
import { agents } from "@/db/schema";
import { updateAgentSchema } from "@/lib/validation/requests";
import { mapAgent } from "./requests";
import type { AgentDTO } from "./types";

export async function getDefaultAgent(externalPool?: Pool): Promise<AgentDTO> {
  const db = externalPool ? drizzle(externalPool) : getDb();

  const existing = await db
    .select()
    .from(agents)
    .orderBy(asc(agents.createdAt))
    .limit(1);

  if (existing.length > 0) {
    const row = existing[0];
    return {
      id: row.id,
      name: row.name,
      email: row.email,
      role: row.role,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  const [inserted] = await db
    .insert(agents)
    .values({
      name: "Maya Lin",
      email: "maya.lin@returndesk.io",
      role: "Returns Desk Lead",
    })
    .returning();

  return {
    id: inserted.id,
    name: inserted.name,
    email: inserted.email,
    role: inserted.role,
    createdAt: inserted.createdAt.toISOString(),
    updatedAt: inserted.updatedAt.toISOString(),
  };
}

export async function updateDefaultAgent(
  rawInput: unknown,
  externalPool?: Pool
): Promise<AgentDTO> {
  const input = updateAgentSchema.parse(rawInput);
  const pool = externalPool ?? getPool();
  const db = drizzle(pool);

  const current = await getDefaultAgent(pool);

  const [updated] = await db
    .update(agents)
    .set({
      name: input.name,
      email: input.email,
      ...(input.role !== undefined ? { role: input.role } : {}),
      updatedAt: new Date(),
    })
    .where(eq(agents.id, current.id))
    .returning();

  return mapAgent({
    id: updated.id,
    name: updated.name,
    email: updated.email,
    role: updated.role,
    created_at: updated.createdAt,
    updated_at: updated.updatedAt,
  });
}
