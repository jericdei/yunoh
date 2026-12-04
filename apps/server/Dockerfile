# Build context: repository root.
FROM oven/bun:1.3.14-alpine

WORKDIR /app

# Install only the server's production dependencies. Every workspace manifest is needed to
# satisfy the frozen lockfile.
COPY package.json bun.lock tsconfig.base.json ./
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
RUN bun install --frozen-lockfile --production --filter @yunoh/server

COPY packages/shared/src packages/shared/src
COPY apps/server/src apps/server/src

ENV NODE_ENV=production \
    PORT=4000 \
    STATE_FILE=/app/data/rooms.json

# Rooms are saved here on shutdown and restored on boot, so deploys don't end games. Mount a
# volume on it (docker-compose.yml does) so the file outlives the container.
RUN mkdir -p /app/data && chown bun:bun /app/data

USER bun
EXPOSE 4000

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s \
  CMD wget -qO- http://127.0.0.1:4000/api/health || exit 1

CMD ["bun", "apps/server/src/index.ts"]
