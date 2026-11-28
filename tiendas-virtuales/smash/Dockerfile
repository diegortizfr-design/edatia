# Stage 1: Build
FROM node:18-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm install
COPY . .
ARG VITE_API_BASE="https://api.edatia.com/api/v1"
ENV VITE_API_BASE=$VITE_API_BASE
ARG VITE_STORE_SLUG="smash"
ENV VITE_STORE_SLUG=$VITE_STORE_SLUG
RUN npm run build

# Stage 2: Serve
FROM caddy:2-alpine
COPY --from=build /app/dist /usr/share/caddy
COPY Caddyfile /etc/caddy/Caddyfile
EXPOSE 80
CMD ["caddy", "run", "--config", "/etc/caddy/Caddyfile", "--adapter", "caddyfile"]
