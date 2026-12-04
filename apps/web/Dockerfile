# Build a partir da raiz do monorepo: docker build -f apps/web/Dockerfile .
FROM node:24-alpine AS builder

WORKDIR /repo

COPY package.json package-lock.json ./
COPY apps/web/package.json ./apps/web/
RUN npm ci --workspace @compliance/web --include-workspace-root=false

COPY apps/web ./apps/web

ENV NEXT_TELEMETRY_DISABLED=1
# Com API_URL no build (variável de build no Coolify), páginas como /avaliacoes saem estáticas com os dados;
# sem ela o build passa igual, mas essas páginas re-renderizam a cada visita. Só a URL pública, nenhum segredo.
ARG API_URL
RUN npm run build --workspace @compliance/web

FROM node:24-alpine

WORKDIR /repo
ENV NODE_ENV=production \
	NEXT_TELEMETRY_DISABLED=1 \
	PORT=3000 \
	HOSTNAME=0.0.0.0

# output: "standalone" já traz só o node_modules necessário
COPY --from=builder --chown=node:node /repo/apps/web/.next/standalone ./
COPY --from=builder --chown=node:node /repo/apps/web/.next/static ./apps/web/.next/static
# O standalone não inclui public/ (imagens da Lina etc.)
COPY --from=builder --chown=node:node /repo/apps/web/public ./apps/web/public

USER node
EXPOSE 3000

# API_URL é lida em runtime pelo servidor (não é NEXT_PUBLIC_)
CMD ["node", "apps/web/server.js"]
