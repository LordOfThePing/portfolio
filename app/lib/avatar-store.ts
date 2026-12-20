import "server-only";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

/**
 * Profile photos for /links and custom lists, uploaded from /admin/config.
 *
 * Files land in `AVATAR_DIR` on the host (bind-mounted into the app container).
 * They're served back at `${AVATAR_PUBLIC_BASE}/<uuid>.<ext>` by the
 * `app/avatars/[name]/route.ts` route handler — not a separate web server, so
 * the whole backend stays behind one Cloudflare Tunnel.
 *
 * The editor crops and re-encodes to a 512px square before sending, so real
 * uploads are ~50–150 KB; the cap here is only a backstop.
 */

const MAX_BYTES = 1024 * 1024;

/**
 * Raster formats only. SVG is deliberately excluded: it can carry script, and
 * the file is served from a public URL.
 */
const EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

/**
 * Where the uuid.<ext> files live on disk. Defaults to a repo-local path so
 * `next dev` on a laptop just works without extra env setup.
 */
const avatarDir = (): string =>
  process.env.AVATAR_DIR?.trim() || path.join(process.cwd(), ".avatars");

/**
 * URL prefix the browser hits. Defaults to the sibling route handler
 * (`/avatars/<name>`) — same origin, no CORS to worry about. Override with
 * AVATAR_PUBLIC_BASE if you ever want a CDN in front.
 */
const avatarPublicBase = (): string =>
  process.env.AVATAR_PUBLIC_BASE?.trim().replace(/\/+$/, "") || "/avatars";

/** Returns the public URL. Throws a readable message on any failure. */
export async function uploadAvatar(file: File): Promise<string> {
  const extension = EXTENSIONS[file.type];
  if (!extension) throw new Error("Use a JPG, PNG or WebP image.");
  if (file.size === 0) throw new Error("That file is empty.");
  if (file.size > MAX_BYTES) throw new Error("Image is too large (max 1 MB).");

  // A fresh name per upload: no overwrite races, and browsers/CDNs never serve
  // a stale cached photo after a change.
  const name = `${randomUUID()}.${extension}`;
  const dir = avatarDir();
  const dest = path.join(dir, name);

  const bytes = Buffer.from(await file.arrayBuffer());

  // First call on a fresh deploy can land before the volume has the dir — make
  // it idempotently so one failed upload doesn't block the next.
  await mkdir(dir, { recursive: true });
  await writeFile(dest, bytes);

  return `${avatarPublicBase()}/${name}`;
}
