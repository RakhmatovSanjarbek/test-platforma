# 1) Veb-panelni yig'ish (React → oddiy fayllar)
FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
ARG BASE_DOMAIN
ARG OWNER_HOST=""
ENV VITE_BASE_DOMAIN=$BASE_DOMAIN
ENV VITE_OWNER_HOST=$OWNER_HOST
RUN npm run build

# 2) Caddy: veb-panel fayllari + /api → Django + avtomatik SSL
FROM caddy:2.10
COPY --from=build /app/dist /srv
COPY Caddyfile /etc/caddy/Caddyfile
