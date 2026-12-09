# Stage 1: Build & optimize video
FROM node:18-alpine AS build
RUN apk add --no-cache ffmpeg
WORKDIR /app
COPY package*.json ./
RUN npm install
COPY . .
RUN if [ -f public/media/villa-raw.mov ]; then \
      ffmpeg -y -i public/media/villa-raw.mov \
        -c:v libx264 -preset fast -crf 26 \
        -vf "scale='min(720,iw)':-2" \
        -movflags +faststart \
        -c:a aac -b:a 96k \
        public/media/villa-experience.mp4 && \
      rm -f public/media/villa-raw.mov; \
    fi
RUN npm run build

# Stage 2: Serve
FROM caddy:2-alpine
COPY --from=build /app/dist /usr/share/caddy
COPY Caddyfile /etc/caddy/Caddyfile
EXPOSE 80
CMD ["caddy", "run", "--config", "/etc/caddy/Caddyfile", "--adapter", "caddyfile"]
