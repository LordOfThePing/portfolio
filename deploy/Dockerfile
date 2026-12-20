# syntax=docker/dockerfile:1.7
#
# Next.js standalone build in three stages. Final image is ~180 MB on alpine,
# no pnpm, no build toolchain, just the server.js that `next build` emitted
# and the handful of runtime deps standalone pruned for us.
#
#   docker build -f deploy/Dockerfile -t portfolio-app .

ARG NODE_VERSION=22.11.0

# ---- deps -------------------------------------------------------------------
# Install ALL dependencies (including devDeps) — the build step needs TypeScript.
FROM node:${NODE_VERSION}-alpine AS deps

# corepack in Node 22.11 ships a trusted-keys set that doesn't match newer pnpm
# release signatures — the install dies with "Cannot find matching keyid". Skip
# corepack and install the exact local pnpm version via npm instead; same end
# result, deterministic across image rebuilds.
RUN npm install -g pnpm@11.22.0

WORKDIR /app

COPY package.json pnpm-lock.yaml ./
# Bring in both so the "frozen lockfile" resolution works the same as locally.
RUN --mount=type=cache,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile

# ---- builder ----------------------------------------------------------------
FROM node:${NODE_VERSION}-alpine AS builder

# corepack in Node 22.11 ships a trusted-keys set that doesn't match newer pnpm
# release signatures — the install dies with "Cannot find matching keyid". Skip
# corepack and install the exact local pnpm version via npm instead; same end
# result, deterministic across image rebuilds.
RUN npm install -g pnpm@11.22.0

WORKDIR /app

COPY --from=deps /app/node_modules ./node_modules
COPY . .

ENV NEXT_TELEMETRY_DISABLED=1
RUN pnpm build

# ---- runner -----------------------------------------------------------------
# No source, no pnpm, no devDeps — just the standalone server bundle.
FROM node:${NODE_VERSION}-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0

# Run as a non-root user even inside the container — rootless Docker already
# maps us off root on the host, this adds another layer.
RUN addgroup --system --gid 1001 nodejs \
 && adduser --system --uid 1001 nextjs

COPY --from=builder /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

USER nextjs

EXPOSE 3000

# The standalone bundle emits server.js at the project root; it reads PORT
# and HOSTNAME from the environment set above.
CMD ["node", "server.js"]
