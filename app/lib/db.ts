import "server-only";
import { Pool, type PoolClient, type QueryResult, type QueryResultRow } from "pg";

/**
 * Server-only Postgres pool for the /links backend (metrics + config) and the
 * blog. Replaces the previous @supabase/supabase-js client now that we host
 * Postgres ourselves (Hetzner, inside the project's docker-compose).
 *
 * Connection string via DATABASE_URL, e.g.
 *   postgres://portfolio:<pw>@postgres:5432/portfolio
 *
 * The pool is cached at module scope so each request reuses connections. A
 * globalThis hack keeps it alive across Next.js dev HMR reloads; in production
 * the module is evaluated once per process.
 */

declare global {
  // eslint-disable-next-line no-var
  var __pgPool: Pool | undefined;
}

const connectionString = process.env.DATABASE_URL?.trim();

export const isDbConfigured = (): boolean => Boolean(connectionString);

export function pool(): Pool {
  if (!connectionString) {
    throw new Error("Database is not configured: set DATABASE_URL.");
  }
  if (!globalThis.__pgPool) {
    globalThis.__pgPool = new Pool({
      connectionString,
      // Small ceiling: the app is one Node process with modest concurrency.
      // Raising this without also raising Postgres max_connections just queues
      // locally.
      max: 10,
      // Drop idle connections aggressively so a crashed Postgres doesn't leave
      // half-dead sockets we only discover on the next query.
      idleTimeoutMillis: 30_000,
    });
    // Without a listener, an unhandled 'error' on an idle client crashes the
    // whole process. Logging is enough — pg will retire the socket itself.
    globalThis.__pgPool.on("error", (err) => {
      console.error("[db] idle client error:", err);
    });
  }
  return globalThis.__pgPool;
}

/** Thin wrapper so call sites stay short: `const { rows } = await query(...)`. */
export function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params?: readonly unknown[],
): Promise<QueryResult<T>> {
  return pool().query<T>(text, params as unknown[]);
}

/**
 * Run `fn` inside a single checked-out connection, with BEGIN/COMMIT around it.
 * Rolls back on any throw. Use when two writes have to land together.
 */
export async function transaction<T>(
  fn: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool().connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // The transaction is already doomed; swallow so the original error wins.
    }
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Turns a node-postgres error (plain object, prints as "[object Object]")
 * into a readable one-line message. Matches the shape the previous
 * supabase/PostgREST helper returned, so error-handling call sites stay stable.
 */
export function describeError(error: unknown): string {
  if (error && typeof error === "object") {
    const e = error as {
      message?: string;
      detail?: string;
      hint?: string;
      code?: string;
      constraint?: string;
      table?: string;
    };
    const parts = [
      e.message,
      e.detail,
      e.hint,
      e.constraint ? `constraint ${e.constraint}` : null,
      e.table ? `table ${e.table}` : null,
      e.code ? `(code ${e.code})` : null,
    ].filter(Boolean);
    if (parts.length) return parts.join(" — ");
  }
  return String(error);
}
