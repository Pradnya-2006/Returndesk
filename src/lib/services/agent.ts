import type { Pool } from "pg";
import { getPool } from "@/db";
import { updateAgentSchema } from "@/lib/validation/requests";
import { ensureDefaultAgent, mapAgent } from "./requests";
import type { AgentDTO } from "./types";

export async function getDefaultAgent(externalPool?: Pool): Promise<AgentDTO> {
  const pool = externalPool ?? getPool();
  const client = await pool.connect();
  try {
    return await ensureDefaultAgent(client);
  } finally {
    client.release();
  }
}

export async function updateDefaultAgent(
  rawInput: unknown,
  externalPool?: Pool
): Promise<AgentDTO> {
  const input = updateAgentSchema.parse(rawInput);
  const pool = externalPool ?? getPool();
  const client = await pool.connect();

  try {
    await client.query("BEGIN");
    const current = await ensureDefaultAgent(client);

    const { rows } = await client.query<{
      id: string;
      name: string;
      email: string;
      role: string;
      created_at: Date | string;
      updated_at: Date | string;
    }>(
      `UPDATE agents
       SET name = $1,
           email = $2,
           role = COALESCE($3, role),
           updated_at = now()
       WHERE id = $4
       RETURNING id, name, email, role, created_at, updated_at`,
      [input.name, input.email, input.role ?? null, current.id]
    );

    await client.query("COMMIT");
    return mapAgent(rows[0]);
  } catch (err) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}
