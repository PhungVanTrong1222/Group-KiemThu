FROM node:22-bookworm-slim AS build
WORKDIR /site
COPY package*.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY . .
ARG MAX_ORDER_ITEMS
ARG MAX_CART_QUANTITY
ARG VIETQR_MINUTES
ARG MAX_IMAGE_MB
RUN node --experimental-vm-modules build.mjs

FROM nginx:alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY laravel-fastcgi.conf /etc/nginx/laravel-fastcgi.conf
COPY --from=build /site/dist/routes.conf /etc/nginx/techshop-routes.conf
COPY --from=build /site/dist/pages /srv/site/pages
COPY --from=build /site/dist/assets /srv/site/assets
COPY robots.txt /srv/site/
RUN nginx -t
