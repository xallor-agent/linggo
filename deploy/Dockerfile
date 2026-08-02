FROM node:22-bookworm-slim AS base
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@9.15.0 --activate
RUN apt-get update && apt-get install -y python3 make g++ && rm -rf /var/lib/apt/lists/*

FROM base AS build
COPY package.json pnpm-workspace.yaml ./
COPY packages ./packages
COPY apps ./apps
RUN pnpm install --frozen-lockfile=false
RUN pnpm -r run build

FROM base AS runtime
WORKDIR /app
COPY --from=build /app /app
ENV NODE_ENV=production
ENV LINGGO_DB_PATH=/data/linggo.db
ENV APP=api
CMD ["sh", "-c", "cd apps/$APP && pnpm start"]
