import { NestFactory } from '@nestjs/core';
import { ValidationPipe, Logger } from '@nestjs/common';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import helmet from 'helmet';
import * as cookieParser from 'cookie-parser';
import { json, urlencoded } from 'express';
import { AppModule } from './app.module';
import { PrismaService } from './prisma/prisma.service';
import { AllExceptionsFilter } from './common/filters/http-exception.filter';
import { LoggingInterceptor } from './common/interceptors/logging.interceptor';

const STATIC_ORIGINS = new Set([
  'https://erp.edatia.com',
  'https://manager.edatia.com',
  'https://herramientas.edatia.com',
  'https://distribuidorababyworld.com',
  'https://www.distribuidorababyworld.com',
  'http://localhost:5173',
  'http://localhost:5174',
  'http://localhost:5175',
  'http://localhost:3000',
  'http://localhost:3005',
]);

const EDATIA_SUBDOMAIN_RE = /^https:\/\/[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.edatia\.com$/i;
const CORS_CACHE_TTL_MS = 5 * 60 * 1000;

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    logger: ['error', 'warn', 'log'],
  });

  // Aumentar el límite de carga para manejar carteras grandes de Excel
  app.use(json({ limit: '50mb' }));
  app.use(urlencoded({ extended: true, limit: '50mb' }));

  const logger = new Logger('Bootstrap');
  const isProd = process.env.NODE_ENV === 'production';

  // Prefijo global
  app.setGlobalPrefix('api/v1');

  // ── Cookie parser (necesario para leer httpOnly cookies en refresh/logout) ──
  app.use(cookieParser());

  // ── Seguridad: headers HTTP ────────────────────────────────────────────────
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          styleSrc:   ["'self'", "'unsafe-inline'"],
          scriptSrc:  ["'self'"],
          imgSrc:     ["'self'", 'data:', 'https:'],
        },
      },
      crossOriginEmbedderPolicy: false, // necesario para Swagger en desarrollo
      crossOriginResourcePolicy: { policy: 'cross-origin' }, // permitir incrustar imágenes en otros dominios
    }),
  );

  // ── CORS dinámico (*.edatia.com + dominioPropio cacheados 5 min) ──────────
  const prisma = app.get(PrismaService);
  let dynamicOrigins = new Set<string>();
  let dynamicCacheExpiresAt = 0;

  const getDynamicOrigins = async (): Promise<Set<string>> => {
    const now = Date.now();
    if (now < dynamicCacheExpiresAt) {
      return dynamicOrigins;
    }
    try {
      const tiendas = await prisma.configuracionTienda.findMany({
        where: { activo: true, dominioPropio: { not: null } },
        select: { dominioPropio: true },
      });
      const updated = new Set<string>();
      for (const t of tiendas) {
        const dom = String(t.dominioPropio || '')
          .trim()
          .toLowerCase()
          .replace(/^https?:\/\//, '')
          .replace(/\/.*$/, '')
          .replace(/^www\./, '');
        if (dom) {
          updated.add(`https://${dom}`);
          updated.add(`https://www.${dom}`);
        }
      }
      dynamicOrigins = updated;
      dynamicCacheExpiresAt = now + CORS_CACHE_TTL_MS;
    } catch (err: any) {
      logger.warn(`No se pudo refrescar CORS dinámico desde BD: ${err?.message || err}`);
      dynamicCacheExpiresAt = now + 30_000; // evita golpear la BD si está ocupada
    }
    return dynamicOrigins;
  };

  app.enableCors({
    origin: (origin, callback) => {
      if (!origin) return callback(null, true);
      const norm = origin.toLowerCase().replace(/\/$/, '');
      if (STATIC_ORIGINS.has(norm) || EDATIA_SUBDOMAIN_RE.test(norm)) {
        return callback(null, true);
      }
      getDynamicOrigins()
        .then((set) => callback(null, set.has(norm)))
        .catch(() => callback(null, false));
    },
    methods: 'GET,HEAD,PUT,PATCH,POST,DELETE,OPTIONS',
    credentials: true,
  });

  // ── Validación de DTOs ─────────────────────────────────────────────────────
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist:              true,
      forbidNonWhitelisted:   true,
      transform:              true,
      transformOptions:       { enableImplicitConversion: true },
    }),
  );

  // ── Filtro global de excepciones ──────────────────────────────────────────
  app.useGlobalFilters(new AllExceptionsFilter());

  // ── Interceptor de logging ─────────────────────────────────────────────────
  app.useGlobalInterceptors(new LoggingInterceptor());

  // ── Swagger — solo disponible fuera de producción ─────────────────────────
  if (!isProd) {
    const config = new DocumentBuilder()
      .setTitle('Edatia ERP API')
      .setDescription('API REST para el sistema ERP SaaS de Edatia')
      .setVersion('1.0')
      .addBearerAuth()
      .addServer('https://api.edatia.com', 'Producción')
      .addServer('http://localhost:4000', 'Desarrollo local')
      .build();

    const document = SwaggerModule.createDocument(app, config);
    SwaggerModule.setup('api/docs', app, document, {
      swaggerOptions: { persistAuthorization: true },
    });

    logger.log(`📚 Swagger docs: http://localhost:${process.env.PORT ?? 4000}/api/docs`);
  } else {
    logger.warn('📵 Swagger deshabilitado en producción');
  }

  // ── Graceful shutdown ─────────────────────────────────────────────────────
  app.enableShutdownHooks();

  const port = process.env.PORT ?? 4000;
  await app.listen(port);

  logger.log(`🚀 API corriendo en: http://localhost:${port}/api/v1`);
  logger.log(`🌍 Entorno: ${isProd ? 'PRODUCCIÓN' : 'DESARROLLO'}`);
}

bootstrap();
