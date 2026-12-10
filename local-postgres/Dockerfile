FROM node:22-alpine
WORKDIR /app
COPY package.json ./package.json
RUN npm install --omit=dev --no-audit --no-fund
COPY server.mjs ./server.mjs
CMD ["node", "server.mjs"]
