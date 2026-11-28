# Compliance que fala português

Solução para o desafio 7 do Hacklab Glina 2026: um assistente que responde em português simples dúvidas sobre as regras de uma estrutura de investimento **fictícia**, cita o documento e o item usados em cada resposta e encaminha a um humano tudo o que não tem certeza.

## Estrutura

- `apps/web`: front em Next.js 16, React 19, Tailwind 4 e zod.
- `apps/api`: API em Fastify 5, Drizzle e PostgreSQL.

## Rodando localmente

Requer Node 24 (`nvm use`) e Docker.

```bash
npm install
cp apps/api/.env.example apps/api/.env   # preencha as variáveis
cp apps/web/.env.example apps/web/.env.local
docker compose -f apps/api/docker-compose.yml up -d
npm run api   # http://localhost:3000, docs em /docs
npm run web   # http://localhost:3001
```

## Dados

Todos os documentos e regras são fictícios e criados para o cenário do hackathon. Não representam regras reais da Glina nem um produto de investimento.
