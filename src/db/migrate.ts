import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import type { Pool } from "pg";
import { closePool, getPool } from "./index";

const MIGRATIONS_DIR = path.join(process.cwd(), "src", "db", "migrations");
const MIGRATION_LOCK_ID = 74829103;

export async function runMigrations(externalPool?: Pool): Promise<string[]> {
  const pool = externalPool ?? getPool();
  const client = await pool.connect();
  const applied: string[] = [];

  try {
    await client.query("SELECT pg_advisory_lock($1)", [MIGRATION_LOCK_ID]);

    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        filename text PRIMARY KEY,
        applied_at timestamptz NOT NULL DEFAULT now()
      )
    `);

    const files = fs
      .readdirSync(MIGRATIONS_DIR)
      .filter((f) => f.endsWith(".sql"))
      .sort();

    const { rows } = await client.query<{ filename: string }>(
      "SELECT filename FROM schema_migrations"
    );
    const alreadyApplied = new Set(rows.map((r) => r.filename));

    for (const file of files) {
      if (alreadyApplied.has(file)) continue;

      const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), "utf8");
      await client.query("BEGIN");
      try {
        await client.query(sql);
        await client.query(
          "INSERT INTO schema_migrations (filename) VALUES ($1)",
          [file]
        );
        await client.query("COMMIT");
        applied.push(file);
      } catch (err) {
        await client.query("ROLLBACK");
        throw err;
      }
    }

    return applied;
  } finally {
    await client
      .query("SELECT pg_advisory_unlock($1)", [MIGRATION_LOCK_ID])
      .catch(() => undefined);
    client.release();
  }
}

const isCli =
  typeof process !== "undefined" &&
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(__filename);

if (isCli) {
  runMigrations()
    .then(async (applied) => {
      if (applied.length === 0) {
        console.log("Database is up to date (no pending migrations).");
      } else {
        console.log(`Applied migrations: ${applied.join(", ")}`);
      }
      await closePool();
    })
    .catch(async (err) => {
      console.error("Migration failed:", err);
      await closePool();
      process.exit(1);
    });
}
