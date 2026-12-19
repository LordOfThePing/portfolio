import "server-only";
import { NextRequest, NextResponse } from "next/server";
import { isSupabaseConfigured } from "app/lib/supabase";
import { readConfigForUpdate } from "app/lib/links-store";
import { bearerMatches, findShortLink, shortLinkUrl } from "app/lib/short-links";

/** Shared by app/api/links/route.ts and app/api/links/[id]/route.ts. */

/** null = authorized; otherwise the response to send. */
export function guard(request: NextRequest): NextResponse | null {
  if (!process.env.LINKS_API_TOKEN?.trim()) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  if (!bearerMatches(request.headers.get("authorization"), process.env.LINKS_API_TOKEN)) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: { "WWW-Authenticate": "Bearer" } },
    );
  }
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Links backend is not configured" }, { status: 503 });
  }
  return null;
}

export async function lookup(id: string, list: string | undefined) {
  // Not readConfig: it falls back to the seed on errors, which would answer
  // "exists" or "not found" from defaults instead of the live config.
  let config;
  try {
    ({ config } = await readConfigForUpdate());
  } catch (error) {
    console.error("[links-api] failed to read config:", error);
    return NextResponse.json({ error: "Could not read the links config" }, { status: 502 });
  }
  const listId = list && list.toLowerCase() !== "default" ? list : undefined;
  const link = findShortLink(config, id, listId);
  if (!link) {
    return NextResponse.json({ exists: false, id, list: listId ?? "Default" }, { status: 404 });
  }
  return NextResponse.json({
    exists: true,
    id: link.id,
    href: link.href,
    title: link.label,
    hidden: link.enabled === false,
    group: Boolean(link.children?.length),
    list: listId ?? "Default",
    url: shortLinkUrl(link.id, listId),
  });
}
