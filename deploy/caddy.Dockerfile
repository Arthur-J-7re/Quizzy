FROM node:22-alpine AS build
WORKDIR /app
COPY shared-types ./shared-types
COPY client/package*.json ./client/
RUN cd client && npm ci
COPY client ./client
RUN cd client && npm run build
# Empreinte du script inline d'index.html, autorisée par la CSP (même calcul que vite.config.ts).
COPY deploy/Caddyfile ./Caddyfile
RUN HASH=$(node -e "const s=require('fs').readFileSync('client/index.html','utf8').match(/<script>([\s\S]*?)<\/script>/)[1];process.stdout.write(require('crypto').createHash('sha256').update(s).digest('base64'))") \
 && sed -i "s|__INLINE_SCRIPT_HASH__|sha256-$HASH|" Caddyfile

FROM caddy:2-alpine
COPY --from=build /app/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/client/dist /srv
