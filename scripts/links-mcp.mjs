#!/usr/bin/env node
/**
 * Short links on flynnpedroa.engineer/links/<id>, for agents: a stdio MCP
 * server and a CLI in one file. Talks to the site's /api/links (see
 * app/api/links/route.ts). Node 18+, no dependencies.
 *
 * Settings, from the environment or else this repo's .env.local:
 *   PORTFOLIO_URL    default https://flynnpedroa.engineer
 *   LINKS_API_TOKEN  the same value the site has (Netlify env var)
 *
 * MCP (Claude Code starts it from .mcp.json):
 *   node scripts/links-mcp.mjs            JSON-RPC 2.0, one message per line
 *   tools: create_short_link {id, href, title?, overwrite?, hidden?, list?}
 *          get_short_link    {id, list?}
 *
 * CLI (prints JSON, exit code 1 on failure):
 *   node scripts/links-mcp.mjs create <id> <href> [--title "T"] [--overwrite] [--visible] [--list slug]
 *   node scripts/links-mcp.mjs get <id> [--list slug]
 *
 * stdout is reserved for JSON-RPC in MCP mode; logs go to stderr.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createInterface } from "node:readline";

const SERVER = { name: "portfolio-links", version: "1.0" };
const PROTOCOLS = ["2025-06-18", "2025-03-26", "2024-11-05"];
const REPO = join(dirname(fileURLToPath(import.meta.url)), "..");
const TIMEOUT_MS = 30_000;

class ToolError extends Error {}

function loadEnv() {
  const fromFile = {};
  try {
    for (const line of readFileSync(join(REPO, ".env.local"), "utf8").split(/\r?\n/)) {
      const match = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
      if (!match) continue;
      let value = match[2].trim();
      if (/^(['"]).*\1$/.test(value)) value = value.slice(1, -1);
      // Later duplicates win, as with dotenv-style loaders; skip blank values so
      // a filled-in line isn't erased by an empty template line after it.
      if (value) fromFile[match[1]] = value;
    }
  } catch {
    // No .env.local: environment only.
  }
  const pick = (name) => (process.env[name] ?? "").trim() || fromFile[name] || "";
  return {
    url: (pick("PORTFOLIO_URL") || "https://flynnpedroa.engineer").replace(/\/+$/, ""),
    token: pick("LINKS_API_TOKEN"),
  };
}

async function api(settings, method, path, body) {
  if (!settings.token) {
    throw new ToolError(
      "LINKS_API_TOKEN is not set: put it in the environment or in the portfolio repo's .env.local (same value as on Netlify).",
    );
  }
  let response;
  try {
    response = await fetch(`${settings.url}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${settings.token}`,
        ...(body ? { "content-type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    throw new ToolError(`Could not reach ${settings.url}: ${error.message}`);
  }
  const text = await response.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = { error: text.slice(0, 300) };
  }
  return { status: response.status, data };
}

const describe = ({ status, data }) => {
  const detail = data.errors ? data.errors.join(" ") : data.error ?? JSON.stringify(data);
  if (status === 401) return `401 Unauthorized: LINKS_API_TOKEN doesn't match the site's.`;
  if (status === 404 && data.error === "Not found") {
    return "404: the short-link API is off on this site (LINKS_API_TOKEN not set there, or not deployed yet).";
  }
  return `${status}: ${detail}`;
};

async function createShortLink(settings, args) {
  const body = { id: args.id, href: args.href };
  for (const key of ["title", "overwrite", "hidden", "list"]) {
    if (args[key] !== undefined) body[key] = args[key];
  }
  const result = await api(settings, "POST", "/api/links", body);
  if (result.status !== 200 && result.status !== 201) throw new ToolError(describe(result));
  return result.data;
}

async function getShortLink(settings, args) {
  if (typeof args.id !== "string" || !args.id.trim()) throw new ToolError("`id` is required.");
  const query = new URLSearchParams({ id: args.id.trim() });
  if (args.list) query.set("list", args.list);
  const result = await api(settings, "GET", `/api/links?${query}`);
  if (result.status === 404 && result.data.exists === false) return result.data;
  if (result.status !== 200) throw new ToolError(describe(result));
  return result.data;
}

const TOOLS = [
  {
    name: "create_short_link",
    description:
      "Create (or with overwrite, repoint) a short link https://flynnpedroa.engineer/links/<id> that 307-redirects" +
      " to href and counts clicks. Hidden from the /links page by default, like the existing shorteners." +
      " Fails with 409 if the id is taken and overwrite is not set: call get_short_link first to check." +
      " Returns {url, id, href, created|updated}.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string", description: "slug: lowercase letters, numbers, - and _ (max 32)" },
        href: { type: "string", description: "destination, an absolute https:// URL" },
        title: { type: "string", description: "label shown in /admin/config (default: the id)" },
        overwrite: { type: "boolean", description: "repoint an existing link with this id (default false)" },
        hidden: { type: "boolean", description: "hide from the /links page (default true)" },
        list: { type: "string", description: 'custom list slug; default the "Default" list (/links/<id>)' },
      },
      required: ["id", "href"],
    },
  },
  {
    name: "get_short_link",
    description:
      "Does /links/<id> exist, and where does it go. Returns {exists, id, href, url, hidden, ...} or {exists: false}.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string" },
        list: { type: "string", description: 'custom list slug; default the "Default" list' },
      },
      required: ["id"],
    },
  },
];

const RUN = { create_short_link: createShortLink, get_short_link: getShortLink };

async function handle(settings, message) {
  const { method, id } = message;
  if (id === undefined || id === null) return null; // notification
  const params = message.params ?? {};
  let result;
  if (method === "initialize") {
    const asked = params.protocolVersion;
    result = {
      protocolVersion: PROTOCOLS.includes(asked) ? asked : PROTOCOLS[0],
      capabilities: { tools: {} },
      serverInfo: SERVER,
      instructions:
        "Short links on the user's site, flynnpedroa.engineer/links/<id>. Check an id with get_short_link before" +
        " creating it; only pass overwrite: true when the user wants an existing link repointed.",
    };
  } else if (method === "ping") {
    result = {};
  } else if (method === "tools/list") {
    result = { tools: TOOLS };
  } else if (method === "tools/call") {
    const run = RUN[params.name];
    try {
      if (!run) throw new ToolError(`unknown tool ${JSON.stringify(params.name)}`);
      const data = await run(settings, params.arguments ?? {});
      result = { content: [{ type: "text", text: JSON.stringify(data, null, 1) }] };
    } catch (error) {
      const text = error instanceof ToolError ? error.message : `${error.name}: ${error.message}`;
      result = { content: [{ type: "text", text }], isError: true };
    }
  } else {
    return { jsonrpc: "2.0", id, error: { code: -32601, message: `unknown method ${method}` } };
  }
  return { jsonrpc: "2.0", id, result };
}

function serve(settings) {
  const write = (reply) => process.stdout.write(`${JSON.stringify(reply)}\n`);
  const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
  rl.on("line", async (line) => {
    if (!line.trim()) return;
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      write({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "parse error" } });
      return;
    }
    if (!message || typeof message !== "object" || Array.isArray(message)) return;
    const reply = await handle(settings, message);
    if (reply) write(reply);
  });
}

function parseFlags(argv) {
  const positional = [];
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--overwrite") flags.overwrite = true;
    else if (arg === "--visible") flags.hidden = false;
    else if (arg === "--title" || arg === "--list") flags[arg.slice(2)] = argv[++i];
    else positional.push(arg);
  }
  return { positional, flags };
}

const USAGE = `usage:
  node scripts/links-mcp.mjs                         MCP server on stdio
  node scripts/links-mcp.mjs create <id> <href> [--title "T"] [--overwrite] [--visible] [--list slug]
  node scripts/links-mcp.mjs get <id> [--list slug]`;

async function cli(command, argv) {
  const settings = loadEnv();
  const { positional, flags } = parseFlags(argv);
  try {
    let data;
    if (command === "create" && positional.length === 2) {
      data = await createShortLink(settings, { id: positional[0], href: positional[1], ...flags });
    } else if (command === "get" && positional.length === 1) {
      data = await getShortLink(settings, { id: positional[0], ...flags });
      if (data.exists === false) {
        console.log(JSON.stringify(data, null, 1));
        return 1;
      }
    } else {
      console.error(USAGE);
      return 2;
    }
    console.log(JSON.stringify(data, null, 1));
    return 0;
  } catch (error) {
    console.error(error instanceof ToolError ? error.message : error);
    return 1;
  }
}

const [command, ...rest] = process.argv.slice(2);
if (!command) serve(loadEnv());
else if (command === "-h" || command === "--help") console.log(USAGE);
else process.exitCode = await cli(command, rest);
