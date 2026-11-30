# API image (ADR-0087). Build context is the REPO ROOT, not apps/api, so the
# root package-lock.json is visible and every install is pinned by it.
# Railway: service Root Directory = repo root; config path = apps/api/railway.json.
#
# The Node major here must match .nvmrc. CI fails if they disagree.

# ---- build: full install (dev deps included), generate Prisma client, compile
FROM node:24-alpine AS build
WORKDIR /app

# Manifests first so the npm ci layer is cached until dependencies change.
# Every workspace manifest is copied because npm ci checks the whole lockfile.
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY e2e/package.json e2e/
RUN npm ci --workspace apps/api

COPY apps/api apps/api
WORKDIR /app/apps/api
RUN npx prisma generate && npm run build && test -f dist/main.js

# ---- prod-deps: production dependencies only, from the same lockfile
FROM node:24-alpine AS prod-deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY e2e/package.json e2e/
RUN npm ci --workspace apps/api --omit=dev

# ---- runtime: compiled output + production dependencies, no build tooling
FROM node:24-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY --from=prod-deps /app/node_modules ./node_modules
# The generated Prisma client (and its query engine) lives outside any package,
# so it is taken from the build stage rather than reinstalled.
COPY --from=build /app/node_modules/.prisma ./node_modules/.prisma
COPY --from=build /app/apps/api/package.json ./apps/api/package.json
COPY --from=build /app/apps/api/dist ./apps/api/dist

WORKDIR /app/apps/api
USER node
EXPOSE 3000
CMD ["node", "dist/main"]
