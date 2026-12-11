# ---- Build stage ----
FROM node:18-alpine AS build

RUN apk add --no-cache openssl

WORKDIR /app

# Instalar dependencias primero (aprovecha caché de Docker)
COPY package*.json ./
RUN npm install

# Copiar fuente y compilar
COPY . .
RUN npx prisma generate --schema prisma/schema.prisma
RUN npx prisma generate --schema prisma/herramientas.prisma
RUN npm run build

# ---- Production stage ----
FROM node:18-alpine

# OpenSSL para Prisma y tzdata para huso horario oficial America/Bogota (UTC-5)
RUN apk add --no-cache openssl tzdata
ENV TZ=America/Bogota

WORKDIR /app

# Solo copiar lo necesario para producción
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/prisma ./prisma
COPY package*.json ./

EXPOSE 4000

CMD ["node", "dist/main"]
