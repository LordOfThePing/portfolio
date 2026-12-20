# TODO

## In progress

- Migrar app de Netlify + Supabase a Hetzner + Cloudflare Tunnel.
  - ✅ Fase 3 (código): `supabase-js` reemplazado por `pg`, avatares a
    filesystem servidos por un route handler de Next (`app/avatars/[name]`).
    Commit `25f3684`.
  - ✅ Fase 2 (infra): `deploy/Dockerfile` standalone + `docker-compose.yml`
    con postgres + app + cloudflared + README. Commit `f827fb4`.
  - ⏳ Fase 1 (server): crear usuario `deploy-portfolio` con rootless Docker
    en el Hetzner. Comandos en `deploy/README.md`. Requiere confirmación del
    user para correr contra el server productivo.
  - ⏳ Cloudflare Tunnel: crear tunnel `portfolio` en Zero Trust dashboard,
    obtener token, definir hostname temporal
    (`portfolio-staging.flynnpedroa.engineer`) → `http://app:3000`. Lo hace
    el user desde el dashboard; después pega el token en `deploy/.env`.
  - ⏳ Fase 4 (data): `pg_dump --data-only` de Supabase → `psql` al
    container de postgres; `curl` loop para avatares desde Supabase storage
    al volumen; `UPDATE` sobre `link_config.data` para reemplazar las URLs
    absolutas de Supabase storage por `/avatars/<uuid>.ext`.
  - ⏳ Fase 5 (smoke test): `/links` carga avatares nuevos, visits/clicks se
    graban, `/admin/stats` muestra números, `/admin/config` guarda OK.
  - ⏳ Fase 6 (cutover): en el tunnel, agregar public hostname
    `flynnpedroa.engineer` → `http://app:3000`. Cloudflare DNS se actualiza
    solo.
  - ⏳ Fase 7 (cleanup, a los ~30 días): pausar Netlify + Supabase (no
    borrar hasta estar seguros).
