FROM node:22-bookworm-slim
WORKDIR /srv/provider
RUN mkdir -p /run/provider /var/lib/provider && chown node:node /run/provider /var/lib/provider
COPY *.mjs ./
COPY public ./public
RUN node --check server.mjs && node --check protocol.mjs && node --check public/app.js
USER node
EXPOSE 8080
CMD ["node", "server.mjs"]
