FROM node:24-bookworm-slim AS build
WORKDIR /app
RUN npm install -g pnpm@11.14.0
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm build

FROM node:24-bookworm-slim
WORKDIR /app
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright \
    KAZI_HOST=0.0.0.0 \
    KAZI_HEADLESS=1 \
    KAZI_BROWSER_CHANNEL=chromium \
    KAZI_PROVIDER=anthropic \
    KAZI_DATA_DIR=/kazi/data \
    KAZI_DOCS_DIR=/kazi/docs
RUN npm install -g pnpm@11.14.0
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --prod --frozen-lockfile \
 && node node_modules/playwright-core/cli.js install --with-deps chromium \
 && rm -rf /var/lib/apt/lists/* \
 && mkdir -p /kazi/data /kazi/docs && chown -R node:node /kazi
COPY --from=build /app/dist ./dist
COPY src ./src
USER node
EXPOSE 4600
CMD ["node", "src/server/index.ts"]
