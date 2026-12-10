# Edatia ERP SaaS - Arquitectura Moderna de Contenedores

Este proyecto es la versión SaaS moderna y escalable de Edatia ERP, estructurada como un monorepo administrado por **Docker** y **Traefik**.

## 🏗️ Estructura del Proyecto
- `/backend`: API REST construida con **NestJS**, **TypeScript** y **Prisma ORM**.
- `/frontend`: SPA construida con **React**, **Vite** y **shadcn/ui**, servida por **Caddy**, incluyendo tablero **Pedidos Web** (`/digital/dashboard` con pestañas diferenciadas *Confirmados*, *Por Confirmar* y *Carritos Abandonados* con rescate por WhatsApp en 1 clic), **Visitas de la Tienda Virtual** en horario Colombia (`UTC-5`) con filtro histórico completo (`Todo`), métricas del Programa de Aliados y medidor en vivo de cupos mensuales IA (`CuotaIaBadge`).
- `/manager`: Portal interno administrativo (`manager.edatia.com`) con gestión de clientes SaaS, planes, tickets, auditoría de seguridad y panel de **Consumo y Cuotas IA** (`/consumo-ia`).
- `/tiendas-virtuales/distribuidorababyworld`: Storefront de e-commerce (Headless Commerce) conectado en tiempo real al ERP con geolocalización física GPS, sistema de navegación de catálogo escalable con carrusel de píldoras asistido por flechas y desvanecimiento adaptativo (*fade mask*), cajón maestro (*CategoriesDrawerModal*) con búsqueda en tiempo real, conteo de existencias y subcategorías interactivas, barra inferior móvil táctil optimizada (*MobileBottomNav*), ficha de producto compactada *above the fold* sin scroll en escritorio (`ProductDetailPage.tsx`), lupa circular HD por zona (`ProductZoomImage`), ícono oficial de WhatsApp unificado (`WhatsAppIcon`), ranking híbrido de popularidad/tendencias 30d (`FeaturedCarousel` + badge `🔥 Tendencia`), persistencia de bolsa en `localStorage` por 7 días con re-sincronización de precios/stock ERP y recordatorio de datos de entrega (`cartStorage.ts`), campaña Black Days con barra superior dinámica (marquee continuo, cuenta regresiva digital de urgencia y vitrina de ofertas sin alterar inventario del ERP), BNPL (Addi/Sistecrédito), checkout con contra entrega nacional, 2 tramos de envío gratis (`≥ $150.000` Valle regional / `≥ $300.000` nacional), acceso superior discreto de rescate por WhatsApp y captura silenciosa de carritos abandonados (`CheckoutModal.tsx`), catálogo con encuadre cuadrado 1:1 adaptativo (auto-trim y relleno inteligente), protección `onError` resiliente ante imágenes remotas, gestión de productos en stock y agotados con consulta directa a WhatsApp, hero banner en carrusel con imágenes 2x (HiDPI), detección de bots para tarjetas enriquecidas Open Graph con microdatos `product:*` (WhatsApp, Facebook, Twitter, Telegram), **Programa de Aliados Comerciales** (`/aliados` con shell dedicado, Kit de Venta paso a paso compatible con iOS Safari/Chrome, pedidos multi-producto, tracking `?ref=` de 15 días con atribución en analítica y alcance de 30 días, recuperación de PIN, piezas promocionales `estado-aliados.jpg` / `og-aliados.jpg?v=3` y liquidaciones por **Nequi o Bre-B** en el ERP), verificación de dominio/empresa Meta, Meta Pixel + **Conversions API (CAPI)** deduplicados (`Purchase` por SKU + `Contact`) y feed XML (`meta-feed.xml`) con `nombreWeb`, `<g:inventory>`, `<g:sale_price>`, `custom_label_1` y `google_product_category` para Meta Commerce Manager y catálogo WhatsApp (servicio docker `glowxir`).
- `/tiendas-virtuales/smash`: Storefront de e-commerce para catálogo de calzado conectado por empresa en modo multitenant al ERP (servicio docker `smash`).
- `/tiendas-virtuales/prestamos`: Plataforma SaaS multitenant para control de préstamos, cobranza de cartera, amortizaciones y rutas diarias (servicio docker `edatia-prestamos`).
- `/traefik`: Configuración del proxy inverso y almacenamiento de certificados SSL.
- `docker-compose.yml`: Orquestador de todos los servicios.

## 🚀 Despliegue en Producción (VPS)

### 1. Requisitos Previos
- Docker y Docker Compose instalados.
- Los subdominios `api.edatia.com` y `erp.edatia.com` deben apuntar a la IP de este servidor.

### 2. Configuración Inicial
```bash
# Otorgar permisos al script de despliegue
chmod +x deploy.sh

# Configurar variables de entorno si es necesario
nano backend/.env
```

### 3. Ejecutar el Sistema
```bash
./deploy.sh
```
> **Nota:** `./deploy.sh` genera automáticamente un respaldo preventivo de todas las bases de datos antes de construir los contenedores.

## 💾 Copias de Seguridad y Restauración

El sistema cuenta con herramientas integrales de respaldo (`backup.sh`) y recuperación (`restore.sh`):

### Crear un Respaldo Completo
```bash
./backup.sh
```
Genera una copia en `backups/backup_YYYYMMDD_HHMMSS/` que incluye:
- Cluster completo de PostgreSQL (`cluster_all_*.sql.gz`)
- Dumps individuales comprimidos (`edatia_erp`, `prestamos_edatia`, `herramientas_edatia`)
- Archivos subidos por clientes (`uploads_*.tar.gz`)
- Variables de entorno sensibles (`configs_*.tar.gz`, permisos 600)
- Manifiesto con sumas criptográficas SHA-256 y conteo de registros clave (`manifest.txt`)
- Purga automática de copias de más de 14 días

### Restaurar un Respaldo
```bash
# Listar respaldos disponibles
./restore.sh list

# Restaurar la copia más reciente
./restore.sh latest

# Restaurar una copia específica
./restore.sh backups/backup_20261019_235349
```
*(Requiere confirmación explícita escribiendo `RESTAURAR` para evitar accidentes).*

## 🔍 Verificación Operativa
- **Frontend ERP**: https://erp.edatia.com
- **Manager Admin**: https://manager.edatia.com (incluye `/consumo-ia` para cuotas IA por empresa)
- **API Health**: https://api.edatia.com/api/v1/health (Debe retornar `{ "status": "ok" }`)
- **Meta Catalog Feed**: https://api.edatia.com/api/v1/public/tiendas/distribuidorababyworld/meta-feed.xml?filtro=todos (sincronización completa con `nombreWeb`, `<g:inventory>`, `<g:sale_price>` e imágenes deduplicadas para catálogo independiente de WhatsApp; la ruta sin `?filtro=todos` conserva `alto_margen` para Meta Ads)
- **Open Graph Social Crawler**: `https://distribuidorababyworld.com/producto/:slug` y `https://distribuidorababyworld.com/aliados` (Retornan HTML optimizado para bots de WhatsApp/Facebook/Twitter)
- **Traefik Dashboard**: (Configurado pero no expuesto públicamente por defecto).

## 🛠️ Tecnologías Utilizadas
- **Backend**: NestJS, PostgreSQL, Prisma, JWT, Cloudinary (Almacenamiento de imágenes).
- **Pipeline Multimodal IA**: Google Gemini (`gemini-flash-lite-latest` con clave separada gratuita opcional `GEMINI_TEXT_API_KEY` + `gemini-2.5-flash-image` para fotos de estudio y control mensual por empresa `IaCuotaService`).
- **Frontend / ERP**: React 18, Tailwind CSS, shadcn/ui.
- **Tiendas Virtuales**: React 18, Tailwind CSS, Headless API.
- **Infraestructura**: Docker, Traefik v2.10, Caddy, Let's Encrypt.

---
&copy; 2026 Edatia SaaS Premium. Todos los derechos reservados.
