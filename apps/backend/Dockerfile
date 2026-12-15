# syntax=docker/dockerfile:1
FROM node:24-bookworm-slim AS base
WORKDIR /app
RUN apt-get update \
    && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*
RUN install -d -o node -g node -m 0700 /run/deskflow-storage

FROM base AS deps
COPY package.json package-lock.json ./
COPY apps/backend/package.json ./apps/backend/package.json
COPY apps/frontend/package.json ./apps/frontend/package.json
RUN --mount=type=cache,id=deskflow-npm,target=/root/.npm \
    npm ci --prefer-offline --no-audit --no-fund --workspace @deskflow/backend --include-workspace-root

FROM deps AS build
COPY apps/backend ./apps/backend
RUN npm run build --workspace @deskflow/backend

# One-off database tooling; the API/worker runtime still excludes dev dependencies.
FROM build AS db-tools
RUN npm run build:tools --workspace @deskflow/backend \
    && npm run test:compile --workspace @deskflow/backend \
    && chown -R node:node /app/apps/backend
WORKDIR /app/apps/backend
ENV NODE_ENV=production CHECKPOINT_DISABLE=1
RUN install -d -o node -g node -m 0700 /run/deskflow-local
COPY apps/backend/docker/ /opt/deskflow/
USER node
ENTRYPOINT ["/bin/sh", "/opt/deskflow/start.sh", "migrate"]
CMD ["npm", "run", "db:setup"]

# Let the first install populate the package cache before the production-only install.
# npm ci replaces node_modules, so build tools never enter the runtime image.
FROM deps AS production-deps
RUN --mount=type=cache,id=deskflow-npm,target=/root/.npm \
    npm ci --prefer-offline --no-audit --no-fund --omit=dev --omit=optional --ignore-scripts \
    --workspace @deskflow/backend --include-workspace-root

FROM base AS runtime
ENV NODE_ENV=production
COPY --from=production-deps --chown=node:node /app/node_modules ./node_modules
# Keep Sharp's platform-specific decoder binaries while omitting optional dev peers.
COPY --from=deps --chown=node:node /app/node_modules/@img/ ./node_modules/@img/
COPY --from=production-deps --chown=node:node /app/apps/backend/package.json ./apps/backend/package.json
COPY --from=production-deps --chown=node:node /app/package.json ./package.json
COPY --from=build --chown=node:node /app/apps/backend/dist ./apps/backend/dist
RUN install -d -o node -g node -m 0700 /run/deskflow-local
COPY apps/backend/docker/ /opt/deskflow/
USER node
EXPOSE 4000
ENTRYPOINT ["/bin/sh", "/opt/deskflow/start.sh", "runtime"]
CMD ["node", "apps/backend/dist/main.js"]
