import { Pool, type PoolConfig } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";

function getConnectionString(): string {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error(
      "DATABASE_URL environment variable is not set. Copy .env.example to .env and configure PostgreSQL."
    );
  }
  return url;
}

function buildPoolConfig(connectionString: string): PoolConfig {
  const requiresSsl =
    connectionString.includes("sslmode=require") ||
    connectionString.includes("neon.tech") ||
    connectionString.includes("supabase.co");

  return {
    connectionString,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    ...(requiresSsl ? { ssl: { rejectUnauthorized: false } } : {}),
  };
}

const globalForDb = globalThis as unknown as {
  __returnDeskPool?: Pool;
};

export function getPool(): Pool {
  if (!globalForDb.__returnDeskPool) {
    globalForDb.__returnDeskPool = new Pool(buildPoolConfig(getConnectionString()));
  }
  return globalForDb.__returnDeskPool;
}

export function getDb() {
  return drizzle(getPool());
}

export async function closePool(): Promise<void> {
  if (globalForDb.__returnDeskPool) {
    await globalForDb.__returnDeskPool.end();
    globalForDb.__returnDeskPool = undefined;
  }
}
