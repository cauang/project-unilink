# Imagem da API. O contexto do build é a raiz do repositório:
#   docker build -f server/Dockerfile .
# O Dockerfile da raiz é uma cópia deste, mantida porque a hospedagem pode usar qualquer
# um dos dois caminhos. A CI falha se eles divergirem.
FROM node:24-alpine AS deps
WORKDIR /app
COPY server/package.json server/package-lock.json ./
RUN npm ci --omit=dev

FROM node:24-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY server/ ./
USER node
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s \
  CMD wget -q -O /dev/null "http://127.0.0.1:${PORT:-8080}/" || exit 1
CMD ["node", "index.js"]
