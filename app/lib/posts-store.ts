import "server-only";
import crypto from "node:crypto";
import { describeError, query } from "./db";
import {
  POST_LIMITS,
  slugify,
  type PostDraft,
  type PostVisibility,
} from "./posts-shared";

// Re-export the client-safe pieces so callers can import from one module.
export { POST_LIMITS, slugify };
export type { PostDraft, PostVisibility };

/**
 * Blog backend — Markdown posts edited at /admin/blog and stored in the
 * `blog_posts` table (see supabase/schema.sql).
 *
 * Two visibility levels:
 *   - public  -> listed on /blog, rendered at /blog/<slug>.
 *   - private -> never listed; rendered only at the secret path
 *                /blog/p/<token>. Each post carries a random 32-char token so
 *                a single unguessable link can share it (e.g. a job proposal).
 *
 * Every row is inserted with a random token up front (never derived from the
 * slug), so private posts can't be guessed by path.
 */

const TABLE = "blog_posts";

export type BlogPost = {
  id: number;
  slug: string;
  title: string;
  excerpt: string;
  visibility: PostVisibility;
  token: string;
  bodyMd: string;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** 32 hex chars (128 bits). Good enough for sharing a single private doc. */
function newToken(): string {
  return crypto.randomBytes(16).toString("hex");
}

/** Strip `token` before a post ever leaves the server for public rendering. */
function toPublic(post: BlogPost): Omit<BlogPost, "token"> {
  const { token: _token, ...rest } = post;
  return rest;
}

/**
 * Timestamps come back from pg as Date objects; the rest of the app expects
 * ISO strings, so normalize here once.
 */
function iso(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  return String(value ?? "");
}
function isoOrNull(value: unknown): string | null {
  if (value == null) return null;
  return iso(value);
}

/** Map a raw DB row to our typed shape. */
function rowToPost(row: Record<string, unknown>): BlogPost {
  return {
    id: Number(row.id),
    slug: String(row.slug ?? ""),
    title: String(row.title ?? ""),
    excerpt: String(row.excerpt ?? ""),
    visibility: (row.visibility === "private" ? "private" : "public"),
    token: String(row.token ?? ""),
    bodyMd: String(row.body_md ?? ""),
    publishedAt: isoOrNull(row.published_at),
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
  };
}

/**
 * Returns a usable draft with a normalization fix-up list. Saving rejects when
 * errors is non-empty; reading from the admin can still load a malformed row.
 */
export function validateDraft(input: unknown): { draft: PostDraft; errors: string[] } {
  const errors: string[] = [];
  const raw = (input ?? {}) as Partial<PostDraft>;

  const title = String(raw.title ?? "").trim().slice(0, POST_LIMITS.title);
  const excerpt = String(raw.excerpt ?? "").trim().slice(0, POST_LIMITS.excerpt);
  const bodyMd = String(raw.bodyMd ?? "").slice(0, POST_LIMITS.body);

  const rawSlug = String(raw.slug ?? "").trim().toLowerCase().slice(0, POST_LIMITS.slug);
  const derived = slugify(title);
  let slug = rawSlug || derived;
  if (!SLUG_PATTERN.test(slug)) {
    errors.push("Slug may only use lowercase letters, numbers and single dashes.");
  }

  if (!title) errors.push("Title can't be empty.");
  if (!bodyMd.trim()) errors.push("Body can't be empty.");

  const visibility: PostVisibility = raw.visibility === "private" ? "private" : "public";

  return {
    draft: { slug, title, excerpt, visibility, bodyMd },
    errors,
  };
}

/** The list shown on /blog — public posts only, newest first, no body/token. */
export async function listPublicPosts(): Promise<
  { id: number; slug: string; title: string; excerpt: string; publishedAt: string }[]
> {
  try {
    const { rows } = await query(
      `
      SELECT id, slug, title, excerpt, published_at
      FROM ${TABLE}
      WHERE visibility = 'public' AND published_at IS NOT NULL
      ORDER BY published_at DESC
      LIMIT $1
      `,
      [POST_LIMITS.list],
    );
    return rows.map((row) => ({
      id: Number(row.id),
      slug: String(row.slug),
      title: String(row.title),
      excerpt: String(row.excerpt ?? ""),
      publishedAt: iso(row.published_at),
    }));
  } catch (error) {
    throw new Error(describeError(error));
  }
}

/** Public post full body by slug, or null. Token is never returned. */
export async function getPublicPostBySlug(
  slug: string,
): Promise<(Omit<BlogPost, "token"> & { token: null }) | null> {
  try {
    const { rows } = await query(
      `
      SELECT * FROM ${TABLE}
      WHERE slug = $1 AND visibility = 'public' AND published_at IS NOT NULL
      LIMIT 1
      `,
      [slug],
    );
    if (!rows[0]) return null;
    const post = rowToPost(rows[0]);
    return { ...toPublic(post), token: null };
  } catch (error) {
    throw new Error(describeError(error));
  }
}

/** Any post whose share token matches — public OR private. Used for /blog/p/<token>. */
export async function getPostByToken(token: string): Promise<BlogPost | null> {
  try {
    const { rows } = await query(
      `
      SELECT * FROM ${TABLE}
      WHERE token = $1 AND published_at IS NOT NULL
      LIMIT 1
      `,
      [token],
    );
    if (!rows[0]) return null;
    return rowToPost(rows[0]);
  } catch (error) {
    throw new Error(describeError(error));
  }
}

/* ---------------------------------------------------------------------------
 * Admin-only reads/writes. Every function here is called from a server page or
 * server action that already passed isAdmin(), so we don't re-check here.
 * --------------------------------------------------------------------------- */

/** All posts (any visibility, drafts included) for the admin editor. */
export async function listAllPosts(): Promise<
  { id: number; slug: string; title: string; excerpt: string; visibility: PostVisibility; publishedAt: string | null; token: string }[]
> {
  try {
    const { rows } = await query(
      `
      SELECT id, slug, title, excerpt, visibility, published_at, token
      FROM ${TABLE}
      ORDER BY created_at DESC
      LIMIT $1
      `,
      [POST_LIMITS.list],
    );
    return rows.map((row) => ({
      id: Number(row.id),
      slug: String(row.slug),
      title: String(row.title),
      excerpt: String(row.excerpt ?? ""),
      visibility: row.visibility === "private" ? "private" : "public",
      publishedAt: isoOrNull(row.published_at),
      token: String(row.token ?? ""),
    }));
  } catch (error) {
    throw new Error(describeError(error));
  }
}

/** A single post by id for editing, or null. */
export async function getPostById(id: number): Promise<BlogPost | null> {
  try {
    const { rows } = await query(
      `SELECT * FROM ${TABLE} WHERE id = $1 LIMIT 1`,
      [id],
    );
    if (!rows[0]) return null;
    return rowToPost(rows[0]);
  } catch (error) {
    throw new Error(describeError(error));
  }
}

/** Insert a new post (publishes immediately). */
export async function insertPost(draft: PostDraft): Promise<BlogPost> {
  try {
    const { rows } = await query(
      `
      INSERT INTO ${TABLE}
        (slug, title, excerpt, visibility, token, body_md, published_at)
      VALUES ($1, $2, $3, $4, $5, $6, now())
      RETURNING *
      `,
      [
        draft.slug,
        draft.title,
        draft.excerpt,
        draft.visibility,
        newToken(),
        draft.bodyMd,
      ],
    );
    return rowToPost(rows[0]!);
  } catch (error) {
    throw new Error(describeError(error));
  }
}

export async function updatePost(id: number, draft: PostDraft): Promise<void> {
  try {
    await query(
      `
      UPDATE ${TABLE}
      SET slug = $1, title = $2, excerpt = $3, visibility = $4,
          body_md = $5, updated_at = now()
      WHERE id = $6
      `,
      [draft.slug, draft.title, draft.excerpt, draft.visibility, draft.bodyMd, id],
    );
  } catch (error) {
    throw new Error(describeError(error));
  }
}

export async function deletePost(id: number): Promise<void> {
  try {
    await query(`DELETE FROM ${TABLE} WHERE id = $1`, [id]);
  } catch (error) {
    throw new Error(describeError(error));
  }
}

/** True only if the slug is taken by ANOTHER post (the one with `exceptId` excluded). */
export async function slugTaken(
  slug: string,
  exceptId: number | null = null,
): Promise<boolean> {
  try {
    const { rows } = await query(
      exceptId === null
        ? `SELECT 1 FROM ${TABLE} WHERE slug = $1 LIMIT 1`
        : `SELECT 1 FROM ${TABLE} WHERE slug = $1 AND id <> $2 LIMIT 1`,
      exceptId === null ? [slug] : [slug, exceptId],
    );
    return rows.length > 0;
  } catch (error) {
    throw new Error(describeError(error));
  }
}
