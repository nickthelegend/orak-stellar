# The Orak web app and its bridge in one container: docker compose up --build, then http://localhost:7457
# The software Orak runs in the visitor's browser, so the container holds no key. A USB Orak needs `pnpm bridge` on the
# computer itself. Copyright (c) 2026 Nivesh Gajengi. MIT License.
FROM node:22-slim
WORKDIR /app
RUN corepack enable
COPY . .
RUN pnpm install --frozen-lockfile && pnpm web:build && mkdir -p .demo && chown node:node .demo
USER node
ENV ORAK_BRIDGE_HOST=0.0.0.0
EXPOSE 7457
CMD ["packages/bridge/node_modules/.bin/tsx", "packages/bridge/src/server.ts", "--web"]
