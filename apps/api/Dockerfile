# Build a partir da raiz do monorepo: docker build -f apps/api/Dockerfile .
# Stage 1: Build the application
FROM node:24-alpine AS builder

WORKDIR /repo

COPY package.json package-lock.json ./
COPY apps/api/package.json ./apps/api/

RUN npm ci --workspace @compliance/api --include-workspace-root=false

COPY apps/api ./apps/api

RUN npm run build --workspace @compliance/api

# Stage 2: Run the application
FROM node:24-alpine

WORKDIR /repo

COPY package.json package-lock.json ./
COPY apps/api/package.json ./apps/api/
RUN npm ci --workspace @compliance/api --include-workspace-root=false --omit=dev

COPY --from=builder /repo/apps/api/dist ./apps/api/dist
# Migrations aplicadas pelo próprio servidor ao subir (src/infra/db/migrate.ts)
COPY apps/api/drizzle ./apps/api/drizzle
# Documentos do kit para a carga inicial (CORPUS_SEED_DIR=../assistant/corpus)
COPY apps/assistant/corpus ./apps/assistant/corpus

# The .env file should be provided by the deployment environment
# or mounted as a volume for development. Do NOT copy it directly into the image.

WORKDIR /repo/apps/api
EXPOSE 3000

CMD ["npm", "run", "start"]
