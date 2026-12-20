# TODO

## In progress

- Migrar app de Netlify + Supabase a Hetzner + Cloudflare Tunnel.
  - ✅ Fase 3 (código): `supabase-js` → `pg`, avatares en filesystem.
  - ✅ Fase 2 (infra): Dockerfile standalone + docker-compose + README.
  - ✅ Fase 1 (server): usuario `deploy-portfolio` con rootless Docker.
  - ✅ Cloudflare Tunnel: creado, hostname staging activo.
  - ✅ Fase 4 (data): 13.904 events + config + 1 blog post migrados; dos
    avatares copiados al volumen y URLs reescritas de
    `supabase.co/storage/...` a `/avatars/...`.
  - ✅ Fase 5 (smoke test): `/links` 200, `/avatars/<uuid>.webp` 200 con
    cache immutable, POST `/api/links/event` 204, el visit se grabó en
    el Postgres nuevo.
  - ⏳ Fase 6 (cutover): en Cloudflare Tunnel → Public Hostname, cambiar
    `flynnpedroa.engineer` → `http://app:3000` del tunnel `portfolio`.
    Desactivar/eliminar el record que apunta a Netlify. Lo hace el user
    desde el dashboard.
  - ⏳ Fase 7 (cleanup, a los ~30 días): pausar Netlify y Supabase.
