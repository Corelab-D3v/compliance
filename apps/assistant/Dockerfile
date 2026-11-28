# Build a partir da raiz do monorepo: docker build -f apps/assistant/Dockerfile .
# Stage 1: Build the application
FROM node:24-alpine AS builder

WORKDIR /repo

COPY package.json package-lock.json ./
COPY apps/assistant/package.json ./apps/assistant/

RUN npm ci --workspace @compliance/assistant --include-workspace-root=false

COPY apps/assistant ./apps/assistant

RUN npm run build --workspace @compliance/assistant

# Stage 2: Run the application
FROM node:24-alpine

WORKDIR /repo

COPY package.json package-lock.json ./
COPY apps/assistant/package.json ./apps/assistant/
RUN npm ci --workspace @compliance/assistant --include-workspace-root=false --omit=dev

COPY --from=builder /repo/apps/assistant/dist ./apps/assistant/dist
# Documentos oficiais do cenário: indexados no Qdrant ao subir (só corpus/, nunca eval/)
COPY apps/assistant/corpus ./apps/assistant/corpus

# The .env file should be provided by the deployment environment
# or mounted as a volume for development. Do NOT copy it directly into the image.

WORKDIR /repo/apps/assistant
EXPOSE 3002

CMD ["npm", "run", "start"]
