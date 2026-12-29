FROM node:22-alpine@sha256:83d923b3c7447fd998cbada9d918d67f64efc7375a104f4ce681f0e8cd496400 AS build
WORKDIR /src
COPY package.json package-lock.json ./
COPY packages/ packages/
RUN npm ci --no-audit --no-fund
COPY tsconfig.json ./
COPY shared/ shared/
COPY plugins/ plugins/
COPY addons/ addons/
COPY scripts/flashcards-notices.mjs scripts/
COPY marketplace/build.mjs marketplace/
# Packed only for a test copy: --build-arg BA_SHOWCASE=1
COPY examples/showcase/ examples/showcase/
ARG BA_SHOWCASE=
RUN npm run market:build

FROM node:22-alpine@sha256:83d923b3c7447fd998cbada9d918d67f64efc7375a104f4ce681f0e8cd496400
WORKDIR /app
ENV HOST=0.0.0.0 PORT=8789 MARKET_DATA=/data
COPY --from=build /src/node_modules/semver/ node_modules/semver/
COPY --from=build /src/node_modules/zod/ node_modules/zod/
COPY --from=build /src/node_modules/fflate/ node_modules/fflate/
COPY --from=build /src/packages/cli/catalog.mjs /src/packages/cli/manifest.mjs /src/packages/cli/isolated.mjs node_modules/create-hashieh-plugin/
COPY --from=build /src/marketplace/catalog/ catalog/
COPY marketplace/server.mjs ./
COPY marketplace/public/ public/
RUN mkdir /data && chown node:node /data
USER node
EXPOSE 8789
HEALTHCHECK --interval=30s --timeout=5s CMD ["node","-e","fetch('http://127.0.0.1:8789/health').then(r=>process.exit(r.ok?0:1))"]
CMD ["node","server.mjs"]
