# Build:  docker build -f docker/Dockerfile -t telloffice .
# Run:    docker run -p 4300:4300 -v telloffice-data:/data telloffice
# Or use the published image: ghcr.io/mvplab-ai/telloffice
FROM node:24-slim AS build
WORKDIR /src
RUN corepack enable
COPY . .
RUN pnpm install --frozen-lockfile && pnpm build

FROM node:24-slim
LABEL org.opencontainers.image.title="TellOffice" \
      org.opencontainers.image.description="An open-source office suite where you tell an AI agent what to make." \
      org.opencontainers.image.source="https://github.com/mvplab-ai/telloffice" \
      org.opencontainers.image.licenses="Apache-2.0"
WORKDIR /app
COPY --from=build /src/apps/server/dist ./
COPY --chmod=755 docker/entrypoint.sh /usr/local/bin/telloffice-entrypoint
# The entrypoint gives /data to the unprivileged user node and runs the server as node.
RUN mkdir /data && chown node:node /data
ENV HOST=0.0.0.0 PORT=4300 TELLOFFICE_DATA=/data
VOLUME /data
EXPOSE 4300
ENTRYPOINT ["telloffice-entrypoint"]
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+process.env.PORT+'/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "telloffice.mjs"]
