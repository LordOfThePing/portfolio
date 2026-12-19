import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { guard, lookup } from "app/lib/links-api";
import {
  readConfigForUpdate,
  validateConfig,
  writeConfig,
} from "app/lib/links-store";
import {
  parseShortLinkRequest,
  shortLinkUrl,
  upsertShortLink,
} from "app/lib/short-links";

/**
 * Short-link API, for agents and scripts (scripts/links-mcp.mjs):
 *
 *   POST /api/links   { id, href, hidden?, list?, title?, overwrite? }
 *   GET  /api/links?id=<id>[&list=<slug>]   (also /api/links/<id>)
 *
 * Both need `Authorization: Bearer <LINKS_API_TOKEN>`. With LINKS_API_TOKEN
 * unset the API doesn't exist (404). Writes go through the same validateConfig
 * + writeConfig as the admin "Save" button, so the stored shape is identical.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const denied = guard(request);
  if (denied) return denied;
  const id = request.nextUrl.searchParams.get("id")?.trim().toLowerCase();
  if (!id) return NextResponse.json({ error: "`id` query parameter is required" }, { status: 400 });
  return lookup(id, request.nextUrl.searchParams.get("list")?.trim() || undefined);
}

export async function POST(request: NextRequest) {
  const denied = guard(request);
  if (denied) return denied;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = parseShortLinkRequest(body);
  if (!parsed.ok) return NextResponse.json({ errors: parsed.errors }, { status: 400 });
  const { input } = parsed;

  let current;
  try {
    current = await readConfigForUpdate();
  } catch (error) {
    console.error("[links-api] failed to read config:", error);
    return NextResponse.json({ error: "Could not read the links config" }, { status: 502 });
  }
  if (current.errors.length) {
    // Saving would drop the malformed entries; fix them in /admin/config first.
    return NextResponse.json(
      { error: "The stored links config has problems; fix it in /admin/config first.", errors: current.errors },
      { status: 409 },
    );
  }

  const merged = upsertShortLink(current.config, input);
  if (!merged.ok) return NextResponse.json({ error: merged.error }, { status: merged.status });

  const { config, errors } = validateConfig({ ...current.config, ...merged.config });
  if (errors.length) return NextResponse.json({ errors }, { status: 400 });

  try {
    await writeConfig(config);
  } catch (error) {
    console.error("[links-api] failed to write config:", error);
    return NextResponse.json({ error: "Could not save the links config" }, { status: 502 });
  }

  revalidatePath("/links");
  revalidatePath("/admin/config");

  return NextResponse.json(
    {
      url: shortLinkUrl(merged.link.id, input.list),
      id: merged.link.id,
      href: merged.link.href,
      title: merged.link.label,
      hidden: merged.link.enabled === false,
      list: input.list ?? "Default",
      [merged.status]: true,
    },
    { status: merged.status === "created" ? 201 : 200 },
  );
}
