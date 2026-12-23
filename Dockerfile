FROM node:24-alpine AS build
WORKDIR /app
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable
COPY package.json pnpm-lock.yaml ./
# --ignore-scripts: the only install script sets up git hooks.
RUN pnpm install --frozen-lockfile --ignore-scripts
COPY tsconfig.json vite.config.ts ./
COPY src ./src
COPY static ./static
# Shown on the help page.
COPY docs/assets/figures ./docs/assets/figures
RUN pnpm build

FROM nginxinc/nginx-unprivileged:1.31-alpine-slim
LABEL org.opencontainers.image.title="Bed tape planner" \
	org.opencontainers.image.description="Plans where to tape under a 3D printer's build plate to flatten the bed" \
	org.opencontainers.image.source="https://github.com/andrewboyley/3d-printer-tape-optimiser" \
	org.opencontainers.image.licenses="MIT"
COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/build /usr/share/nginx/html
COPY LICENSE /usr/share/licenses/tape-planner/LICENSE
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --start-interval=1s \
	CMD wget -q -O /dev/null http://127.0.0.1:8080/ || exit 1
