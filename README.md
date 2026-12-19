# Nextfolio

A clean, fast, and lightweight portfolio template built with [Next.js](https://nextjs.org/), [Vercel](https://vercel.com/), and [Tailwind CSS](https://tailwindcss.com/).

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2F1msirius%2FNextfolio)

## Technologies Used

- Framework: [Next.js](https://nextjs.org/)
- Typography: [Vercel Geist Font](https://vercel.com/font)
- Styling: [Tailwind CSS](https://tailwindcss.com/)
- Analytics: [Vercel Web Analytics](https://vercel.com/docs/speed-insights) and [Speed Insights](https://vercel.com/docs/speed-insights)
- Deployment: [Vercel](https://vercel.com/)

## Features

- **[MDX](https://mdxjs.com/) Support**: Use Markdown with JSX components for blog posts.
- **Light and Dark Mode Toggle**: Switch between themes for better readability.
- **Dynamic [OG Images](https://vercel.com/docs/functions/og-image-generation)**: Auto-generate Open Graph images for sharing.
- **SEO Optimization**: Enhance search visibility with sitemap, robots.txt, and JSON-LD schema.
- **Dynamic Feed Generation**: Automatic dynamic [RSS](https://nextfolio-template.vercel.app/rss.xml), [Atom](https://nextfolio-template.vercel.app/atom.xml), and [JSON](https://nextfolio-template.vercel.app/feed.json) feeds.
- **[KaTeX](https://katex.org/) Integration**: Render mathematical expressions smoothly.
- **Performance Tracking**: Monitor web performance with [Vercel Web Analytics](https://vercel.com/docs/speed-insights) and [Speed Insights](https://vercel.com/docs/speed-insights).
- **Interactive Embeds**: Easily embed interactive tweets and YouTube videos.
- **Captions**: Add descriptive captions to photos, tweets, and videos.
- **Image Grid**: Easily showcase image galleries or photos.

## Installation

Nextfolio uses [pnpm](https://pnpm.io/installation) for dependency management, so ensure it is installed on your system.

Execute [`create-next-app`](https://github.com/vercel/next.js/tree/canary/packages/create-next-app) with [pnpm](https://pnpm.io/installation) to bootstrap the example:

```
pnpm create next-app --example https://github.com/1msirius/Nextfolio my-portfolio
```

Start the development server:

```
pnpm dev
```

The server will be running at [http://localhost:3000](http://localhost:3000).

## Configuration

1. Update the site metadata and social links in `app/config.ts` to set up SEO, feeds, social links, and Open Graph settings.
2. Update your routes in `app/sitemap.ts` for SEO optimization.
3. Update your blog posts in the `/content` folder.

For more information about configuration, follow the instructions in the [Getting Started](https://nextfolio-template.vercel.app/blog/getting-started#configuration) post.

## Blog (/blog)

A Markdown blog you manage entirely from the admin area.

- **Public posts** are listed on `/blog` and rendered at `/blog/<slug>`.
- **Private posts** are never listed — each is shared through an unguessable
  `/blog/p/<token>` link (great for a single job proposal or draft).
- **Editing** lives under the `Blog` tab at `/admin/blog` and uses the same
  credentials as the rest of the admin area.

Setup:

1. Run `supabase/schema.sql` once in Supabase (SQL Editor) — it adds the
   `blog_posts` table.
2. `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` must be set (same as the
   links backend), and `ADMIN_USER` / `ADMIN_PASSWORD` as usual.
3. Create posts from `/admin/blog` → "New post". Write in Markdown
   (GitHub-flavored: tables, code blocks, etc.).

No additional environment variables are required — it reuses the existing
Supabase and admin credentials.

## Short links API (/links/&lt;id&gt; for agents)

`/links/<id>` shorteners (e.g. `/links/promptlaburo`) are hidden buttons in the
Default list of the live links config (Supabase `link_config`). Besides
`/admin/config`, they can be created by a single authenticated call, so agents
(the CRM's `/new-post` flow, etc.) don't need the admin UI.

**Setup (once):**

1. Generate a long random token:
   `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.
2. Netlify → Site configuration → Environment variables → Add `LINKS_API_TOKEN`
   with that value (scope: Functions/runtime), then redeploy.
   Unset/empty = the API answers 404 (off).
3. Put the same `LINKS_API_TOKEN=...` in this repo's `.env.local` (gitignored)
   for the local client.

It writes through the same `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` and
the same validation as the admin "Save" button; no other variables.

**HTTP** (`Authorization: Bearer <LINKS_API_TOKEN>`):

```
POST /api/links
{ "id": "laforja-x", "href": "https://…", "title"?: "Label", "hidden"?: true,
  "list"?: "Default", "overwrite"?: false }
→ 201 { "url": "https://flynnpedroa.engineer/links/laforja-x", "id", "href",
        "title", "hidden", "list", "created": true }   (200 + "updated": true on overwrite)
  400 invalid id/href · 401 bad token · 404 API off or unknown list
  409 id taken (pass overwrite), id is a group or a list slug

GET /api/links?id=<id>[&list=<slug>]     (or GET /api/links/<id>)
→ 200 { "exists": true, "id", "href", "title", "hidden", "group", "list", "url" }
  404 { "exists": false, ... }
```

`id`: lowercase letters, numbers, `-`, `_` (max 32). `href`: absolute
`https://` URL. New links are hidden (`enabled: false`) with the `link` icon,
appended to the end of the list. Overwrite keeps icon/color/stats and changes
the href (and label if `title` is given).

**MCP** — `.mcp.json` registers `portfolio-links` (`node scripts/links-mcp.mjs`)
with tools `create_short_link {id, href, title?, overwrite?, hidden?, list?}`
and `get_short_link {id, list?}`. From another repo, add the same entry with
the absolute script path. Reads `PORTFOLIO_URL` (default
`https://flynnpedroa.engineer`) and `LINKS_API_TOKEN` from the environment or
this repo's `.env.local`.

**CLI:**

```
node scripts/links-mcp.mjs create <id> <https-url> [--title "T"] [--overwrite] [--visible] [--list slug]
node scripts/links-mcp.mjs get <id>
```

Prints the JSON response; exits 1 on errors (or when `get` finds nothing).
Tests for the validation/merge logic: `npm test`.

## Contributing

Contributions are welcome! To get involved, just push your code to the repo. Whether you're enhancing existing features or adding new ones, your efforts are greatly appreciated!

## Licence

Nextfolio is open-source and released under the MIT License.
