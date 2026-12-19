import { NextRequest } from "next/server";
import { guard, lookup } from "app/lib/links-api";

/**
 * GET /api/links/<id>[?list=<slug>]: does this short link exist, and where does
 * it go. Same auth as POST /api/links. (A link named "event" can only be looked
 * up as /api/links?id=event: /api/links/event is the stats endpoint.)
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const denied = guard(request);
  if (denied) return denied;
  const { id } = await params;
  return lookup(
    decodeURIComponent(id).trim().toLowerCase(),
    request.nextUrl.searchParams.get("list")?.trim() || undefined,
  );
}
