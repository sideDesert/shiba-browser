FROM node:24-bookworm-slim AS build
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY vite.config.ts tsconfig.json tsconfig.build.json ./
COPY scripts/pcm.ts scripts/route-styles.ts scripts/radio-art.ts ./scripts/
COPY public/ ./public/
COPY src/ ./src/
ARG VITE_RADIO_BASE_URL
RUN npm run build:civo

FROM node:24-bookworm-slim
WORKDIR /app

ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000
COPY --from=build --chown=node:node /app/.output/ ./.output/
USER node
EXPOSE 3000
CMD ["node", ".output/server/index.mjs"]
