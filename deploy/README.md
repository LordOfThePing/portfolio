# deploy/

Self-hosted stack for the portfolio project. Runs on Hetzner inside a
rootless Docker daemon owned by the `deploy-portfolio` user. Ingress is a
Cloudflare Tunnel — no ports are exposed to the host, no TLS certs on the
server, no shared reverse proxy.

## First-time server setup

As `root`, create the dedicated user and install rootless Docker's host deps:

```bash
sudo apt install -y uidmap dbus-user-session fuse-overlayfs slirp4netns
sudo adduser --system --group --home /home/deploy-portfolio --shell /bin/bash deploy-portfolio
sudo loginctl enable-linger deploy-portfolio
```

As `deploy-portfolio`:

```bash
curl -fsSL https://get.docker.com/rootless | sh
systemctl --user enable --now docker
cat >> ~/.bashrc <<'EOF'
export PATH=$HOME/bin:$PATH
export DOCKER_HOST=unix:///run/user/$(id -u)/docker.sock
EOF
source ~/.bashrc
```

## Clone + configure

```bash
git clone https://github.com/LordOfThePing/portfolio.git ~/app
cd ~/app
cp deploy/.env.example deploy/.env
# fill in POSTGRES_PASSWORD, ADMIN_PASSWORD, LINKS_API_TOKEN,
# CLOUDFLARE_TUNNEL_TOKEN (see .env.example)
```

## Cloudflare Tunnel

Dashboard → Zero Trust → Networks → Tunnels → Create → name it `portfolio`.
Copy the connector token into `deploy/.env` as `CLOUDFLARE_TUNNEL_TOKEN`.

Then under the tunnel's **Public Hostname** tab, add:

- Hostname: `flynnpedroa.engineer`
- Service: `http://app:3000`

(Add the staging hostname first — e.g. `portfolio-staging.flynnpedroa.engineer`
— to smoke-test before pointing the real domain. Cloudflare will create the
DNS record automatically.)

## Run

```bash
cd ~/app/deploy
docker compose up -d --build
docker compose logs -f app
```

The first boot creates the Postgres volume and runs `supabase/schema.sql`
against it automatically (from `docker-entrypoint-initdb.d`). Subsequent
restarts skip it.

## Day-2

```bash
# Pull new code + rebuild + restart
cd ~/app && git pull && cd deploy && docker compose up -d --build

# Backups (add to cron):
docker compose exec -T postgres pg_dump -U "$POSTGRES_USER" "$POSTGRES_DB" \
  | gzip > ~/backups/portfolio-$(date +%F).sql.gz

# Shell into Postgres
docker compose exec postgres psql -U "$POSTGRES_USER" "$POSTGRES_DB"
```
