FROM node:20-alpine

WORKDIR /app

COPY package*.json ./
RUN npm ci --omit=dev

COPY . .
RUN npm ci && npm run build && npm prune --omit=dev

# Ejecutar como usuario no-root (el usuario 'node' ya existe en la imagen base).
USER node
EXPOSE 3002

CMD ["node", "dist/index.js"]
