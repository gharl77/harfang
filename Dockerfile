FROM node:24-alpine
LABEL org.opencontainers.image.title="Harfang" \
      org.opencontainers.image.description="Self-hosted webmail for JMAP and IMAP mail servers" \
      org.opencontainers.image.source="https://github.com/gharl77/harfang" \
      org.opencontainers.image.licenses="MIT"
# Les correctifs d'Alpine publiés depuis l'image de Node.js (la veille des failles le surveille : voir scripts/veille.mjs).
# /data appartient à l'utilisateur du conteneur : un volume nommé fonctionne sans réglage.
RUN apk upgrade --no-cache && apk add --no-cache tzdata && mkdir -p /data && chown node:node /data
WORKDIR /app
# Les bibliothèques ne servent qu'au mode IMAP/SMTP ; les scripts d'installation ne sont pas exécutés.
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund && npm cache clean --force
COPY server.js ./
COPY lib ./lib
COPY public ./public
ENV NODE_ENV=production DATA_DIR=/data PORT=8080 TZ=Etc/UTC
EXPOSE 8080
VOLUME /data
HEALTHCHECK --interval=60s --timeout=5s --retries=3 CMD wget -qO- http://127.0.0.1:8080/healthz || exit 1
USER node
CMD ["node", "server.js"]
