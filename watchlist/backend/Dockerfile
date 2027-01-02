FROM node:20-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm install
COPY . .
RUN npm run build

FROM node:20-alpine
WORKDIR /app

COPY --from=builder /app/dist ./dist
COPY --from=builder /app/node_modules ./node_modules
COPY package*.json ./

# Ejecutar como usuario no-root (el usuario 'node' ya existe en la imagen base).
USER node
EXPOSE 3009
CMD ["node", "dist/index.js"]
