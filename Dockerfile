# syntax=docker/dockerfile:1.7
ARG NODE_IMAGE=node:26-alpine
ARG ALPINE_MIRROR=dl-cdn.alpinelinux.org
ARG NPM_REGISTRY=https://registry.npmjs.org/
ARG APP_VERSION=unknown

FROM ${NODE_IMAGE} AS base
ARG ALPINE_MIRROR
WORKDIR /app

# Use the official Alpine mirror by default. A repository variable/build arg can
# override it for environments that require a regional mirror.
RUN if [ "$ALPINE_MIRROR" != "dl-cdn.alpinelinux.org" ]; then \
      sed -i "s|dl-cdn.alpinelinux.org|${ALPINE_MIRROR}|g" /etc/apk/repositories; \
    fi

FROM base AS builder
ARG NPM_REGISTRY
# Build-time only (Dokploy → Build Time Arguments). Runtime DB comes from
# Dokploy Environment on the runner — never bake production credentials here.
ARG DATABASE_URL
ARG DATABASE_PROVIDER
ENV DATABASE_URL=${DATABASE_URL}
ENV DATABASE_PROVIDER=${DATABASE_PROVIDER}

RUN apk add --no-cache python3 make g++ linux-headers

COPY package.json ./
COPY prisma ./prisma
COPY scripts/prisma-generate.mjs ./scripts/prisma-generate.mjs
# @frani-ai/* lives on GitHub Packages. The token is a BuildKit secret (or the
# Dokploy build-arg fallback) and is deleted before the layer is committed.
ARG NPM_TOKEN
RUN --mount=type=cache,target=/root/.npm \
    --mount=type=secret,id=npm_token,required=false \
    sh -ec '\
      token=""; \
      if [ -f /run/secrets/npm_token ]; then \
        token="$(tr -d "\r\n" < /run/secrets/npm_token)"; \
      elif [ -n "$NPM_TOKEN" ]; then \
        token="$NPM_TOKEN"; \
      fi; \
      if [ -z "$token" ]; then \
        echo "Missing GitHub Packages token for @frani-ai. Pass --secret id=npm_token or --build-arg NPM_TOKEN." >&2; \
        exit 1; \
      fi; \
      umask 077; \
      printf "%s\n" \
        "@frani-ai:registry=https://npm.pkg.github.com" \
        "//npm.pkg.github.com/:_authToken=${token}" \
        "//npm.pkg.github.com/:always-auth=true" \
        > .npmrc; \
      npm install; \
      rm -f .npmrc \
    '

COPY . ./
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run prisma:generate && npm run build

# https://github.com/decolua/9router/issues/5245
# wreq-js and playwright-core are lazy runtime dependencies (loaded by
# lazyRuntime.js via createRequire). Next standalone tracing does not include
# them, so OpenCode Free fails with HTTP 502 ("resolve is undefined").
# Install them (with their native bindings/transitive deps) in an isolated dir
# so the runner stage can copy them into /app/node_modules.
RUN --mount=type=cache,target=/root/.npm \
    mkdir -p /opt/lazy-runtime && cd /opt/lazy-runtime && \
    npm init -y >/dev/null && \
    npm install --no-save \
      --registry="${NPM_REGISTRY}" \
      --fetch-retries=5 \
      --fetch-retry-factor=2 \
      --fetch-retry-mintimeout=10000 \
      --fetch-retry-maxtimeout=120000 \
      --fetch-timeout=300000 \
      wreq-js playwright-core

FROM ${NODE_IMAGE} AS runner
ARG ALPINE_MIRROR
ARG APP_VERSION
WORKDIR /app

RUN if [ "$ALPINE_MIRROR" != "dl-cdn.alpinelinux.org" ]; then \
      sed -i "s|dl-cdn.alpinelinux.org|${ALPINE_MIRROR}|g" /etc/apk/repositories; \
    fi

LABEL org.opencontainers.image.title="9router" \
      org.opencontainers.image.version="${APP_VERSION}"

# Runtime config (NODE_ENV, PORT, HOSTNAME, DATA_DIR, …) comes from Dokploy
# Environment — do not bake deploy values into the image.

COPY --from=builder /app/public ./public
COPY --from=builder /app/.next/static ./.next/static
COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/custom-server.js ./custom-server.js
COPY --from=builder /app/open-sse ./open-sse
COPY --from=builder /app/prisma ./prisma
COPY --from=builder /app/src/lib/db/generated ./src/lib/db/generated
# Next file tracing can omit sibling files; MITM runs server.js as a separate process.
COPY --from=builder /app/src/mitm ./src/mitm
# Standalone node_modules may omit deps only required by the MITM child process.
COPY --from=builder /app/node_modules/node-forge ./node_modules/node-forge
# Ensure `next` is available at runtime in case tracing did not include it.
COPY --from=builder /app/node_modules/next ./node_modules/next
COPY --from=builder /app/node_modules/@prisma ./node_modules/@prisma
COPY --from=builder /app/node_modules/.prisma ./node_modules/.prisma
COPY --from=builder /app/node_modules/@prisma/client ./node_modules/@prisma/client
# node-machine-id is createRequire-loaded at runtime; tracing omits it.
COPY --from=builder /app/node_modules/node-machine-id ./node_modules/node-machine-id
# wreq-js + playwright-core (and deps) are lazy-loaded at runtime and omitted by
# tracing. See https://github.com/decolua/9router/issues/5245
COPY --from=builder /opt/lazy-runtime/node_modules/. ./node_modules/

RUN mkdir -p /app/data /app/data-home /home/node && chown -R node:node /app /home/node && \
  ln -sfn /app/data-home /root/.9router && \
  ln -sfn /app/data-home /home/node/.9router && \
  chown -h node:node /home/node/.9router

# Avoid a full distribution upgrade in the runtime image. It makes builds less
# reproducible and is unrelated to installing the runtime entrypoint helper.
# openssl + libc6-compat: Prisma engine on Alpine; ffmpeg: media tooling; su-exec: drop privileges.
# The default runtime user is node. If the container is started as root, the
# entrypoint still repairs volume ownership and then drops privileges.
RUN apk add --no-cache su-exec ffmpeg openssl libc6-compat && \
  printf '%s\n' \
    '#!/bin/sh' \
    'if [ "$(id -u)" = "0" ]; then' \
    '  chown -R node:node /app/data /app/data-home 2>/dev/null || true' \
    '  exec su-exec node "$@"' \
    'fi' \
    'exec "$@"' \
    > /entrypoint.sh && \
  chmod +x /entrypoint.sh

VOLUME ["/app/data"]

EXPOSE 20128

HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=5 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||20128)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

STOPSIGNAL SIGTERM

USER node

ENTRYPOINT ["/entrypoint.sh"]
CMD ["node", "custom-server.js"]
