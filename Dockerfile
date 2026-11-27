FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY --from=build --chown=node:node /app/dist ./dist
COPY --chown=node:node server.ts ./
COPY --chown=node:node server ./server
COPY --chown=node:node public ./public
COPY --chown=node:node database ./database
USER node
EXPOSE 3000
CMD ["node", "--import", "tsx", "server.ts"]
