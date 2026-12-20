import "server-only";
import { query } from "./db";

/**
 * Counter storage for the /links page, backed by Postgres.
 *
 * Writes append one row to `link_events` per visit/click (no locking, no race
 * conditions). Reads run a single CTE over the window — one row per metric,
 * keyed as 'visits', 'visitors', 'click:<id>' — matching the counter keys the
 * Stats dashboard already uses, so nothing downstream had to change.
 *
 * See supabase/schema.sql for the table definition.
 */

export type Counters = Record<string, number>;

/** Metric names. Keep these in one place so the dashboard and reads agree. */
export const KEY = {
  /** Every load of /links. */
  visits: "visits",
  /** First load from a given device (deduped in the browser). */
  visitors: "visitors",
  click: (id: string) => `click:${id}`,
} as const;

export const CLICK_PREFIX = "click:";

/** UTC calendar day as YYYY-MM-DD. String order == date order. */
export function utcDay(date: Date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

/** N days ago (UTC), inclusive of today when n=0. */
export function utcDayAgo(n: number): string {
  return utcDay(new Date(Date.now() - n * 24 * 60 * 60 * 1000));
}

const DAY_MS = 24 * 60 * 60 * 1000;
const dayStart = (day: string) => new Date(`${day}T00:00:00.000Z`);
/** Start of the day AFTER `day` — the exclusive upper bound for a UTC range. */
const nextDayStart = (day: string) => new Date(dayStart(day).getTime() + DAY_MS);

/**
 * Record a visit. `firstVisit` is true only the first time a given device loads
 * that page (deduped client-side). `listId` is set for custom lists. Never
 * throws — a metrics failure must not break the page.
 */
export async function recordVisit(firstVisit: boolean, listId?: string): Promise<void> {
  try {
    await query(
      "INSERT INTO link_events (kind, first_visit, list_id) VALUES ($1, $2, $3)",
      ["visit", firstVisit, listId ?? null],
    );
  } catch (error) {
    console.error("[metrics] failed to record visit:", error);
  }
}

/** Record a click on a link. Never throws — must not break the click. */
export async function recordClick(linkId: string, listId?: string): Promise<void> {
  try {
    await query(
      "INSERT INTO link_events (kind, link_id, list_id) VALUES ($1, $2, $3)",
      ["click", linkId, listId ?? null],
    );
  } catch (error) {
    console.error(`[metrics] failed to record click "${linkId}":`, error);
  }
}

/** Stats filter value for the Default list (events with no list_id). */
export const DEFAULT_LIST = "default";

/**
 * Metric -> total count over the UTC range `from <= day <= to` (inclusive,
 * YYYY-MM-DD). Pass `from = null` for all time. `list` narrows to one list
 * (DEFAULT_LIST or a custom list id); omit it for every list combined.
 * Returns {} rather than crashing the dashboard.
 *
 * The CTE scopes to the time window + list filter once, then three UNION ALL
 * branches derive the metric rows — same shape the Supabase RPC returned, so
 * the dashboard code didn't have to change.
 */
export async function readRange(
  from: string | null,
  to: string,
  list?: string,
): Promise<Counters> {
  try {
    const fromTs = (from ? dayStart(from) : new Date(0)).toISOString();
    const toTs = nextDayStart(to).toISOString();
    const listFilter = list ?? null;

    const { rows } = await query<{ metric: string; count: string }>(
      `
      WITH e AS (
        SELECT kind, link_id, first_visit
        FROM link_events
        WHERE created_at >= $1 AND created_at < $2
          AND ($3::text IS NULL OR COALESCE(list_id, 'default') = $3)
      )
      SELECT 'visits'::text AS metric, COUNT(*)::bigint AS count
      FROM e WHERE kind = 'visit'
      UNION ALL
      SELECT 'visitors', COUNT(*)
      FROM e WHERE kind = 'visit' AND first_visit
      UNION ALL
      SELECT 'click:' || link_id, COUNT(*)
      FROM e WHERE kind = 'click' AND link_id IS NOT NULL
      GROUP BY link_id
      `,
      [fromTs, toTs, listFilter],
    );

    const totals: Counters = {};
    for (const row of rows) {
      totals[row.metric] = Number(row.count) || 0;
    }
    return totals;
  } catch (error) {
    console.error("[metrics] failed to read counters:", error);
    return {};
  }
}
