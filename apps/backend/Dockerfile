# syntax=docker/dockerfile:1
FROM node:24-bookworm-slim AS base
WORKDIR /app
RUN apt-get update \
    && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*

FROM base AS deps
COPY package.json package-lock.json ./
COPY apps/backend/package.json ./apps/backend/package.json
COPY apps/frontend/package.json ./apps/frontend/package.json
RUN npm ci --workspace @deskflow/backend --include-workspace-root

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
USER node
CMD ["npm", "run", "db:setup"]

FROM base AS production-deps
COPY package.json package-lock.json ./
COPY apps/backend/package.json ./apps/backend/package.json
COPY apps/frontend/package.json ./apps/frontend/package.json
RUN npm ci --omit=dev --omit=optional --ignore-scripts --workspace @deskflow/backend --include-workspace-root \
    && npm cache clean --force

FROM base AS runtime
ENV NODE_ENV=production
COPY --from=production-deps --chown=node:node /app/node_modules ./node_modules
COPY --from=production-deps --chown=node:node /app/apps/backend/package.json ./apps/backend/package.json
COPY --from=production-deps --chown=node:node /app/package.json ./package.json
COPY --from=build --chown=node:node /app/apps/backend/dist ./apps/backend/dist
USER node
EXPOSE 4000
CMD ["node", "apps/backend/dist/main.js"]
