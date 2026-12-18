# ponytail: one stage with dev deps kept, so the same image runs `npm run db:*` scripts (tsx). Split into build/runtime stages if image size matters.
FROM node:22-bookworm-slim
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1 MONGOMS_DISABLE_POSTINSTALL=1
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
# Live build: the demo store and its fictional seed are left out of the bundle.
ENV NEXT_PUBLIC_DEMO_MODE=false
RUN npm run build
ENV NODE_ENV=production PORT=3000
EXPOSE 3000
# Not through npm: next must get SIGTERM itself to finish open requests and exit at once.
CMD ["node_modules/.bin/next", "start"]
