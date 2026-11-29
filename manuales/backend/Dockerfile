FROM node:20-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:20-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY --from=builder /app/dist ./dist
# /data holds uploaded images and fonts. Created and owned by the unprivileged user so
# that a fresh named volume mounted here inherits writable ownership.
RUN mkdir -p /data && chown node:node /data
USER node
EXPOSE 3019
CMD ["node", "dist/index.js"]
