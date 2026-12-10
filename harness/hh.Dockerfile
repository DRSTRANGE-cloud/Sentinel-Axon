FROM node:22-bookworm-slim

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY backend/config ./backend/config
COPY backend/controllers ./backend/controllers
COPY backend/middleware ./backend/middleware
COPY backend/models ./backend/models
COPY backend/routes ./backend/routes
COPY backend/utils ./backend/utils
COPY backend/server.js ./backend/server.js
RUN mkdir -p uploads

ENV NODE_ENV=development
EXPOSE 5000
CMD ["npm", "start"]
