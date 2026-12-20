import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";

/**
 * Serves profile photos written by avatar-store.ts. One handler per request so
 * the whole backend stays behind a single Cloudflare Tunnel — no sidecar web
 * server needed for static files.
 *
 * Filenames are `<uuid>.<ext>` and immutable (each upload gets a fresh UUID),
 * so the long cache header is always safe.
 */

export const runtime = "nodejs";
// Files land on disk via upload — don't let Next cache a 404 from before the
// first upload. The browser-side `Cache-Control: immutable` is what actually
// makes repeat loads free.
export const dynamic = "force-dynamic";

/**
 * Only names the uploader could have produced: hex + dashes (UUID) + one dot +
 * an allowed extension. Rejects anything with `/`, `..`, or extra dots, which
 * is what blocks path-traversal — path.join would otherwise happily resolve
 * `../../etc/passwd`.
 */
const NAME_RE = /^[a-f0-9-]{8,64}\.(jpg|jpeg|png|webp)$/i;

const MIME: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

const avatarDir = (): string =>
  process.env.AVATAR_DIR?.trim() || path.join(process.cwd(), ".avatars");

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ name: string }> },
) {
  const { name } = await params;
  if (!NAME_RE.test(name)) {
    return new NextResponse("Not found", { status: 404 });
  }

  const ext = name.slice(name.lastIndexOf(".") + 1).toLowerCase();
  const mime = MIME[ext];
  if (!mime) return new NextResponse("Not found", { status: 404 });

  try {
    const file = await readFile(path.join(avatarDir(), name));
    return new NextResponse(new Uint8Array(file), {
      status: 200,
      headers: {
        "Content-Type": mime,
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    });
  } catch {
    return new NextResponse("Not found", { status: 404 });
  }
}
