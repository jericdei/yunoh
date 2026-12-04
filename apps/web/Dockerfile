# Build context: repository root.
# Every workspace manifest is copied to satisfy the frozen lockfile; `--filter` still installs
# only what the web app needs.
FROM oven/bun:1.3.14 AS builder

WORKDIR /app

COPY package.json bun.lock tsconfig.base.json ./
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
RUN bun install --frozen-lockfile --filter @yunoh/web

COPY packages/shared packages/shared
COPY apps/web apps/web

# Leave empty to talk to the game server on the same origin (recommended behind a reverse proxy).
ARG NEXT_PUBLIC_SERVER_URL=""
ENV NEXT_PUBLIC_SERVER_URL=$NEXT_PUBLIC_SERVER_URL \
    NEXT_TELEMETRY_DISABLED=1

RUN cd apps/web && bun --bun next build

FROM node:24-alpine AS runner

WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0

COPY --from=builder --chown=node:node /app/apps/web/.next/standalone ./
COPY --from=builder --chown=node:node /app/apps/web/.next/static ./apps/web/.next/static
# Standalone output doesn't include public/ (sounds, etc.); it must be copied next to server.js.
COPY --from=builder --chown=node:node /app/apps/web/public ./apps/web/public

USER node
EXPOSE 3000

CMD ["node", "apps/web/server.js"]
