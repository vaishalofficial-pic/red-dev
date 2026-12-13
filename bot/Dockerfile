FROM node:20-alpine

WORKDIR /app

# Install production dependencies
COPY package*.json ./
RUN npm ci --omit=dev

# Copy bot source (config.json & settings.json included; secrets come from Coolify env vars)
COPY src ./src

ENV NODE_ENV=production
ENV API_HOST=0.0.0.0
ENV API_PORT=3001

EXPOSE 3001

CMD ["node", "src/index.js"]
