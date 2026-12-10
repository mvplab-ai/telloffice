# Build:  docker build -f docker/Dockerfile -t telloffice .
# Run:    docker run -p 4300:4300 -v telloffice-data:/data telloffice
FROM node:24-slim AS build
WORKDIR /src
RUN corepack enable
COPY . .
RUN pnpm install --frozen-lockfile && pnpm build

FROM node:24-slim
WORKDIR /app
COPY --from=build /src/apps/server/dist ./
ENV HOST=0.0.0.0 PORT=4300 TELLOFFICE_DATA=/data
VOLUME /data
EXPOSE 4300
CMD ["node", "telloffice.mjs"]
