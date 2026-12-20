# TODO

## In progress

- Migrar app de Netlify + Supabase a Hetzner + Cloudflare Tunnel.
  - Fase 3 (código): reemplazar `@supabase/supabase-js` por `pg`, avatares a
    filesystem servido por la app. Afecta `app/lib/supabase.ts`,
    `app/lib/db.ts` (nuevo), `app/lib/metrics.ts`, `app/lib/links-store.ts`,
    `app/lib/links-api.ts`, `app/lib/posts-store.ts`, `app/lib/avatar-store.ts`,
    `package.json`.
  - Fases pendientes después: infra (Dockerfile + compose + Cloudflare Tunnel),
    data migration (pg_dump + copiar avatares), cutover DNS.
