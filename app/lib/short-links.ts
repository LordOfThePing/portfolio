/**
 * Pure logic behind the short-link API (POST /api/links): validates a request
 * and merges it into a links config. No I/O and no `server-only`, so it can be
 * tested with `node --test` (see short-links.test.ts).
 *
 * A "short link" is just a leaf button in a list — by default a hidden one in
 * the Default list, the same thing /admin/config makes when you add a link and
 * untick "visible": /links/<id> counts a click and 307s to its href.
 */
import { createHash, timingSafeEqual } from "node:crypto";
import type { LinkItem, LinksList } from "app/links-config";

export const SITE_URL = "https://flynnpedroa.engineer";

/** Same rules as links-store's ID_PATTERN / LIMITS.id / LIMITS.label / LIMITS.href. */
const ID_PATTERN = /^[a-z0-9][a-z0-9_-]*$/;
const MAX_ID = 32;
const MAX_LABEL = 60;
const MAX_HREF = 500;
/** "default" names the Default list in stats, so it can't be a custom list id. */
const DEFAULT_LIST = "default";

/** The subset of LinksConfig this module touches. */
export type ShortLinkConfig = { links: LinkItem[]; lists: LinksList[] };

export type ShortLinkInput = {
  id: string;
  href: string;
  /** Hidden from the list page (still served at its URL). Default true. */
  hidden: boolean;
  /** Undefined = the Default list; otherwise a custom list's slug. */
  list?: string;
  /** Button label. Defaults to the id on create; kept on update unless given. */
  title?: string;
  overwrite: boolean;
};

export type ParseResult =
  | { ok: true; input: ShortLinkInput }
  | { ok: false; errors: string[] };

export function parseShortLinkRequest(body: unknown): ParseResult {
  const errors: string[] = [];
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, errors: ["Body must be a JSON object."] };
  }
  const raw = body as Record<string, unknown>;

  const id = typeof raw.id === "string" ? raw.id.trim() : "";
  if (!id) errors.push("`id` is required.");
  else if (id.length > MAX_ID) errors.push(`\`id\` is longer than ${MAX_ID} characters.`);
  else if (!ID_PATTERN.test(id)) {
    errors.push(
      "`id` may only use lowercase letters, numbers, - and _, and must start with a letter or number.",
    );
  }

  const href = typeof raw.href === "string" ? raw.href.trim() : "";
  if (!href) errors.push("`href` is required.");
  else if (!isHttpsUrl(href)) errors.push("`href` must be an absolute https:// URL.");
  else if (href.length > MAX_HREF) errors.push(`\`href\` is longer than ${MAX_HREF} characters.`);

  if (raw.hidden !== undefined && typeof raw.hidden !== "boolean") {
    errors.push("`hidden` must be a boolean.");
  }
  if (raw.overwrite !== undefined && typeof raw.overwrite !== "boolean") {
    errors.push("`overwrite` must be a boolean.");
  }

  let list: string | undefined;
  if (raw.list !== undefined && raw.list !== null) {
    if (typeof raw.list !== "string") errors.push("`list` must be a string.");
    else {
      const value = raw.list.trim();
      list = !value || value.toLowerCase() === DEFAULT_LIST ? undefined : value;
    }
  }

  let title: string | undefined;
  if (raw.title !== undefined && raw.title !== null) {
    if (typeof raw.title !== "string") errors.push("`title` must be a string.");
    else {
      const value = raw.title.trim();
      if (value.length > MAX_LABEL) errors.push(`\`title\` is longer than ${MAX_LABEL} characters.`);
      title = value || undefined;
    }
  }

  if (errors.length) return { ok: false, errors };
  return {
    ok: true,
    input: {
      id,
      href,
      hidden: raw.hidden !== false,
      list,
      title,
      overwrite: raw.overwrite === true,
    },
  };
}

export function isHttpsUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && Boolean(url.hostname);
  } catch {
    return false;
  }
}

/** Public URL of a link: /links/<id> on Default, /links/<list>/<id> on a custom list. */
export const shortLinkUrl = (id: string, list?: string, site = SITE_URL): string =>
  list ? `${site}/links/${list}/${id}` : `${site}/links/${id}`;

export type MergeResult =
  | { ok: true; config: ShortLinkConfig; link: LinkItem; status: "created" | "updated" }
  | { ok: false; status: 404 | 409; error: string };

/**
 * Returns a new config with the link added (appended at the end of its list)
 * or updated in place. Never mutates `config`. The caller still runs the full
 * validateConfig before writing — this only enforces what that can't know
 * (collisions vs. overwrite, groups).
 */
export function upsertShortLink(config: ShortLinkConfig, input: ShortLinkInput): MergeResult {
  const listIndex = input.list ? config.lists.findIndex((l) => l.id === input.list) : -1;
  if (input.list && listIndex === -1) {
    return { ok: false, status: 404, error: `No list "${input.list}".` };
  }
  const target = listIndex === -1 ? config.links : config.lists[listIndex].links;

  // Default links and custom lists share /links/<id>.
  if (!input.list && config.lists.some((l) => l.id === input.id)) {
    return {
      ok: false,
      status: 409,
      error: `/links/${input.id} is a list page; pick another id.`,
    };
  }

  const index = target.findIndex((link) => link.id === input.id);
  const existing = index === -1 ? undefined : target[index];

  if (existing && !input.overwrite) {
    return {
      ok: false,
      status: 409,
      error: `"${input.id}" already exists (→ ${existing.href || "a group"}). Pass overwrite: true to change it.`,
    };
  }
  if (existing?.children?.length) {
    return {
      ok: false,
      status: 409,
      error: `"${input.id}" is a group of links; edit it in /admin/config.`,
    };
  }

  const link: LinkItem = existing
    ? {
        ...existing,
        href: input.href,
        label: input.title ?? existing.label,
        enabled: !input.hidden,
      }
    : {
        // Same shape the admin editor saves for a plain link.
        id: input.id,
        label: input.title ?? input.id,
        href: input.href,
        icon: "link",
        enabled: !input.hidden,
        featured: false,
      };

  const links = existing
    ? target.map((item, i) => (i === index ? link : item))
    : [...target, link];

  const next: ShortLinkConfig =
    listIndex === -1
      ? { ...config, links }
      : {
          ...config,
          lists: config.lists.map((l, i) => (i === listIndex ? { ...l, links } : l)),
        };

  return { ok: true, config: next, link, status: existing ? "updated" : "created" };
}

/** Finds a link by id in the Default list or a custom list. */
export function findShortLink(
  config: ShortLinkConfig,
  id: string,
  list?: string,
): LinkItem | undefined {
  const links = list ? config.lists.find((l) => l.id === list)?.links : config.links;
  return links?.find((link) => link.id === id);
}

/** Constant-time bearer check. Empty expected token = API disabled = never true. */
export function bearerMatches(
  header: string | null,
  expected: string | undefined,
): boolean {
  const token = expected?.trim() ?? "";
  if (!token) return false;
  const match = /^Bearer\s+(.+)$/i.exec(header?.trim() ?? "");
  const given = match?.[1].trim() ?? "";
  const a = createHash("sha256").update(given).digest();
  const b = createHash("sha256").update(token).digest();
  return timingSafeEqual(a, b) && given.length > 0;
}
