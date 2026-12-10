# Módulo de Creación Asistida por IA y Compartir en Redes — Documentación Técnica

> ⚠️ **Este archivo es un documento vivo.**
> Refleja la arquitectura, flujos y componentes implementados para la catalogación rápida multi-empresa con Inteligencia Artificial (Gemini), estandarización con logo opcional por empresa y publicación/difusión omnicanal en redes sociales (WhatsApp, Instagram, TikTok y Facebook Marketplace) para Edatia ERP y sus tiendas virtuales.

**Módulo:** Catálogo Digital / IA Productos & Redes  
**Submódulo:** `ia-productos`  
**Estado:** Completado, Desplegado y Verificado en Producción VPS (`edatia.com`) ✅  

---

## 1. Propósito y Flujo del Módulo

El objetivo es permitir a un comerciante o encargado de bodega catalogar un nuevo producto en menos de **30 segundos** simplemente tomando 1 a 3 fotos del empaque desde su celular o PC e ingresando el precio de venta en COP:

```mermaid
flowchart TD
    A["📸 Subir 1-3 fotos + Precio COP (ERP)"] --> B["🔄 Normalización y decodificación HEIC (iPhone)"]
    B --> C["⚡ Gemini Flash Lite: Extracción de packaging"]
    C --> D["🎨 Gemini Image / Imagen: Fondo de estudio blanco"]
    D --> E["📐 Estandarización 1200x1200 sin logos (Sharp)"]
    E --> F["☁️ Almacenamiento seguro en Cloudinary"]
    F --> G["💾 Creación de Borrador (stock=0, publicadoWeb=false)"]
    G --> H["📲 Botón Compartir en Redes"]
    H --> I["🟢 WhatsApp Status (Story 1080x1920 + Copy)"]
    H --> J["🔵 Facebook Marketplace (Textos + Descarga)"]
```

---

## 2. Arquitectura de Backend

### 2.1 Ubicación
* Módulo: `backend/src/digital/ia-productos/`
* Módulo padre: `backend/src/digital/digital.module.ts`

### 2.2 Servicios Implementados

| Servicio | Archivo | Responsabilidad |
| :--- | :--- | :--- |
| `IaProductosService` | `ia-productos.service.ts` | Orquestador multi-empresa del pipeline: inyecta contexto real de la empresa (`obtenerContextoEmpresaIa`), resuelve/cachea el logo de la empresa (`ConfiguracionTienda.logoUrl` o `Empresa.logo`), valida archivos, invoca a Gemini, estandariza con `Sharp`, sube a Cloudinary y limpia automáticamente versiones derivadas reemplazadas (`destruirEnCloudinarySiEsDeEmpresa`). |
| `GeminiService` | `gemini.service.ts` | Conexión con la API de Google AI Studio. Prompts 100% dinámicos por empresa (`EmpresaContextoIa`). Soporta clave separada opcional `GEMINI_TEXT_API_KEY` (Nivel gratuito) para texto y `GEMINI_IMAGE_API_KEY` / `GEMINI_API_KEY` para imagen (`gemini-2.5-flash-image`), con corte rápido ante `HTTP 402` sin reintentos inútiles. |
| `IaCuotaService` | `ia-cuota.service.ts` | Control mensual por empresa (`CuotaIaEmpresa` y `ConsumoIa`): cupo automático según plan (*Tienda Virtual*: 30 fotos + 200 textos; *Premium*: 100 fotos + 500 textos), paquetes extra acumulables (`bonusImagenes` / `bonusTextos`) y estimación de costos USD/COP. |
| `ImagenEstandarService` | `imagen-estandar.service.ts` | Corrección EXIF, decodificación HEIC (`heic-convert`), normalización optimizada (`1280px` / `mozjpeg q84`), auto-recorte de márgenes (`trim`), encuadre centrado al **90%** (1080 px en 1200×1200 px) con salida `mozjpeg q86` (~60% menos peso) y superposición opcional del logo de la empresa en esquina fija o **detección automática de esquina libre (`auto`)**. |

### 2.3 Endpoints REST

```http
GET    /api/v1/digital/ia/productos/logo-info
       Retorna { tieneLogo, logoUrl, nombreEmpresa } para la empresa autenticada

GET    /api/v1/digital/ia/productos/cuota
       Retorna cupo mensual y saldo extra disponible de fotos/textos IA para la empresa autenticada

GET    /api/v1/manager/ia/consumo?mes=YYYY-MM
       (Admin Manager) Listado de consumo y costos estimados USD/COP por empresa

PATCH  /api/v1/manager/ia/cuotas/:empresaId
       (Admin Manager) Ajusta cupos mensuales, pausa/reactiva la IA o agrega paquetes bonus

POST   /api/v1/digital/ia/productos
       Content-Type: multipart/form-data
       Campos: archivos (1-3 fotos), precio (COP), notas?, incluirLogo?, posicionLogo?
       Respuesta: { producto: Producto, advertencia?: string, imagenesGeneradas, imagenesOriginales }

POST   /api/v1/digital/ia/productos/:id/generar-info-publicacion
       Genera automáticamente los textos comerciales y SEO para e-commerce con contexto de la empresa
       Respuesta: { nombreWeb, slug, etiquetaSeo, metaDescripcion, descripcionWeb }

POST   /api/v1/digital/ia/productos/:id/procesar-imagen-estudio
       Content-Type: multipart/form-data ('file') o application/json ({ imageUrl, incluirLogo?, posicionLogo? })
       Genera fondo blanco estudio (#FFFFFF) 1:1 1200x1200 px (mozjpeg) con logo opcional de la empresa
       Respuesta: { url: string, imagenes: string[], producto: Producto }

POST   /api/v1/digital/ia/productos/:id/estandarizar-imagen
       Content-Type: multipart/form-data ('file') o application/json ({ imageUrl, incluirLogo?, posicionLogo? })
       Cuadra la foto 1:1 1200x1200 px SIN IA (solo Sharp) con logo opcional de la empresa
       Respuesta: { url: string, imagenes: string[], producto: Producto }

POST   /api/v1/digital/ia/productos/:id/aplicar-logo
       Body: { imageUrl: string, posicionLogo?: 'auto' | 'arriba-derecha' | 'arriba-izquierda' | 'abajo-derecha' | 'abajo-izquierda' }
       Estampa el logo de la empresa sobre una foto existente SIN consumir tokens de Gemini
       Respuesta: { url: string, imagenes: string[], producto: Producto }

POST   /api/v1/digital/ia/productos/:id/regenerar-imagen
       Body: { indice: number, modo: 'ia' | 'original', instruccion?: string, incluirLogo?: boolean, posicionLogo?: string }
       Respuesta: { producto: Producto, nuevaImagenUrl: string, indice: number }

PATCH  /api/v1/digital/ia/productos/:id
       Body: { nombre?, precioBase?, descripcion?, descripcionWeb?, categoriaId? }
       Respuesta: Producto actualizado

POST   /api/v1/digital/ia/productos/:id/compartido
       Body: { red: 'whatsapp' | 'instagram' | 'tiktok' | 'marketplace' }
       Respuesta: { success: true, red: string, fecha: string }

GET    /api/v1/public/tiendas/:slug/og/:productoSlug
       Endpoint público HTML para crawlers (WhatsApp, Facebook, Twitter, Telegram)
       Devuelve etiquetas Open Graph dinámicas (og:title, og:image, og:description)
```

### 2.4 Cuadrar imágenes existentes del catálogo

Script `backend/scripts/cuadrar_imagenes_catalogo.js`: recorre las imágenes de los productos de una empresa, deja intactas las que ya son cuadradas (tolerancia 2%) y cuadra el resto con `ImagenEstandarService`. Es reversible: guarda `metadataWeb.imagenesAntesCuadrar` (`{ urlNueva: urlAnterior }`) y no borra nada de Cloudinary.

```bash
docker cp backend/scripts/cuadrar_imagenes_catalogo.js edatia-backend:/app/cuadrar.js
docker exec -w /app edatia-backend node /app/cuadrar.js --empresa 2              # simulación
docker exec -w /app edatia-backend node /app/cuadrar.js --empresa 2 --muestras 8 # + vistas previas en /tmp/cuadrar-preview
docker exec -w /app edatia-backend node /app/cuadrar.js --empresa 2 --aplicar    # aplica
docker exec -w /app edatia-backend node /app/cuadrar.js --empresa 2 --revertir --aplicar
```

> En la tienda virtual (`ProductCard`), las imágenes se muestran con `object-contain` sobre fondo blanco, por lo que tampoco se recortan fotos no cuadradas.

---

## 3. Integración con Google Gemini & Facturación Prepay

1. **Modelos Utilizados:**
   - **Análisis y Extracción:** `gemini-flash-lite-latest` (Ultra rápido, ~1 segundo por producto).
   - **Fondo de Estudio:** `gemini-2.5-flash-image` (Genera renderización con iluminación de catálogo y sombra de contacto suave).
2. **Compatibilidad con Google Cloud Prepay, Clave Separada y Control de Cuotas:**
   - La API key principal (`GEMINI_API_KEY`) utiliza facturación vinculada (*Pay-As-You-Go* / prepago) para generación de imágenes (`gemini-2.5-flash-image`).
   - Opcionalmente puede configurarse `GEMINI_TEXT_API_KEY` con una clave de **Nivel gratuito** de AI Studio para que todo el texto (`TEXTO_SEO`, `ANALISIS_PRODUCTO`, `COPY_REDES`) no consuma saldo pago ni falle si se agotan los créditos de imagen.
   - El servicio `IaCuotaService` controla cupos mensuales por empresa (`CuotaIaEmpresa`, por defecto 100 fotos / 500 textos en plan *Premium* y 30 fotos / 200 textos en otros planes) y registra cada llamada exitosa o fallida (`ConsumoIa`, migración `20261209020000_add_consumo_y_cuota_ia`), registrando costo `$0` en `TEXTO` cuando `GEMINI_TEXT_API_KEY` está configurada por separado y degradando limpiamente a estandarización local sin IA cuando se agota el cupo de imágenes al crear borradores.
   - En el ERP, el componente `CuotaIaBadge.tsx` muestra el cupo mensual disponible en vivo dentro de `ModalProductoIa.tsx` y `ConfigProductoDetalle.tsx`, y el portal administrativo `manager.edatia.com/consumo-ia` (`ConsumoIa.tsx`) permite monitorear costos USD/COP por empresa, pausar/activar la IA y recargar paquetes adicionales.
3. **Resiliencia:**
   - Si la llamada de imagen falla por latencia o cuota, el sistema degrada limpiamente a la foto normalizada y centrada localmente por `sharp`, garantizando que el usuario nunca quede bloqueado.
4. **Optimización de Escala y Encuadre (90% Close-Up):**
   - El prompt instruye a Gemini generar tomas en primer plano (`88-92%`) con sombra directa en la base (evitando que el producto parezca flotar o verse alejado).
   - Sharp aplica `trim` de umbral para remover márgenes artificiales y remonta el producto ocupando el 90% del lienzo cuadrado de 1200×1200 px.

---

## 4. Arquitectura de Frontend

* **Componentes Clave:**
  - `CameraCaptureModal.tsx` (Captura de Foto en Vivo):
    - **Visor WebRTC Nativo:** Acceso directo a la cámara para smartphones (Android/iOS), tablets y computadores (webcam).
    - **Experiencia de Pantalla Completa Móvil (`100dvh`):** Diseñado como aplicación de cámara nativa en celulares (borde a borde) con capa de prioridad máxima `z-[99999]` para garantizar que nunca sea obstruido por barras laterales o menús de navegación del ERP.
    - **Guía de Encuadre 1:1 Cuadrado:** Viñeta con retícula y esquinas de enfoque para encuadrar productos en la proporción exacta del catálogo virtual.
    - **Recorte Automático 1:1 en Alta Resolución:** Al disparar, procesa el canvas extrayendo exactamente el recuadro cuadrado central (hasta 1400×1400 px), descartando fondos sobrantes laterales o verticales.
    - **Controles de Captura:** Alternancia fluida entre cámara trasera (`environment`) y delantera (`user`), soporte para linterna/flash (`torch`) en navegadores compatibles, y opción de previsualización ("Tomar otra" vs "Usar esta foto").
    - **Integración con Fondo de Estudio IA:** Al confirmar la captura, la imagen se envía directamente al pipeline de IA para remover el fondo y dejar el producto sobre blanco puro de estudio 1:1.
    - **Fallback de Emergencia:** Acceso directo para invocar la app de cámara nativa del sistema operativo (`capture="environment"`) en caso de restricciones de permisos en el navegador.
  - `LogoEmpresaToggle.tsx` y `utils/descargarImagen.ts`:
    - **Selector Reutilizable de Logo por Empresa (`LogoEmpresaToggle.tsx`):** Muestra la miniatura real del logo de la empresa autenticada (`/logo-info`), switch *"Incluir logo de la empresa"*, selector de posición (`Auto (esquina libre)` o 4 esquinas manuales) y persistencia en `localStorage` (`edatia_ia_logo_pref`).
    - **Descarga Universal Compatible (`utils/descargarImagen.ts`):** Normaliza URLs de Cloudinary eliminando `f_auto` (o forzando `f_jpg`) para entregar siempre JPEG/PNG reales compatibles con Windows Fotos y WhatsApp, con conversión cliente vía `<canvas>` si algún proveedor externo entrega AVIF/WebP y fallback `fl_attachment` de Cloudinary.
  - `ModalProductoIa.tsx`: Modal responsivo multi-empresa con arrastrar y soltar, botón *"O tomar foto con la cámara"*, atajo `Ctrl + V`, selector `LogoEmpresaToggle` en creación y regeneración, visor con botón **"Descargar"** directo, fallback amigable para iPhone (HEIC) y editor rápido de títulos/precios.
  - `CompartirRedesModal.tsx`:
    - **Descarga Unificada (DRY):** Delega la descarga al helper central `utils/descargarImagen.ts` (asegurando JPEG universal compatible con Windows Fotos y WhatsApp, sin extensiones duplicadas y con retardo de 4 s al revocar el `Blob`).
    - **Flujo Adaptativo Móvil vs. PC:**
      - En smartphones reales (Android / iOS): Invoca la Web Share API nativa (`navigator.share`) para compartir directamente en *"WhatsApp > Mi Estado"*.
      - En computadores de escritorio (Windows / Mac / Linux): Descarga automáticamente la foto nítida (1080×1920 para Estado o 1200×1200 para Feed), copia el texto con el enlace al portapapeles y abre WhatsApp Web de forma fluida.
      - Incluye botón dedicado **"⬇️ Descargar JPG"** en la tarjeta de previsualización para bajar el archivo con 1 solo clic.
    - **Estructura de Copy Orientada a Conversión:** El enlace directo al producto en la tienda virtual se ubica estratégicamente en la **parte superior** del texto sugerido, garantizando que los clientes lo vean de inmediato sin necesidad de desplegar el mensaje completo.
    - **Pestañas Multicanal:**
      - **WhatsApp:** Opciones de formato vertical para estados (1080×1920) o cuadrado (1200×1200), envío directo por chat (`api.whatsapp.com/send`) y publicación en Estado.
      - **Instagram:** Selector de formato Feed (1:1) o Story (9:16), copy comercial con hashtags locales colombianos de maternidad y juguetes, descarga de imagen y enlace a Instagram.
      - **TikTok:** Guion publicitario estructurado con gancho (Hook 0-3s), desarrollo de beneficios, precio y llamada a la acción (CTA) con hashtags virales, descarga de imagen 9:16 y acceso directo a la plataforma.
      - **Facebook Marketplace:** Formato optimizado para copiar título limpio, precio en COP, descripción con enlace web y descarga de imagen cuadrada estandarizada de 1200×1200 px.
  - `ConfigProductoDetalle.tsx` (Pestaña "Web / Digital"):
    - **Encabezado Optimizado:** Se removieron los botones repetidos del encabezado general para mantener la interfaz despejada y profesional, centralizando los accesos en el banner destacado.
    - **Banner Difusión Omnicanal:** Bloque interactivo con accesos directos a WhatsApp, Instagram, TikTok y Marketplace.
    - **Autogeneración con IA Multimodal (OCR Visual):** Botón `✨ Autogenerar con IA` en la tarjeta "Información de Publicación" que genera y puebla automáticamente `nombreWeb`, `slug`, `etiquetaSeo`, `metaDescripcion` y `descripcionWeb`. Envía la URL de la imagen principal procesada (`imageUrl`) para que `gemini-flash-lite` lea directamente marcas, textos del empaque, edades sugeridas y advertencias mediante OCR visual multimodal, con fallback automático a texto.
    - **Botón «Tomar Foto»:** Permite accionar la cámara en vivo del dispositivo directamente desde la tarjeta de imágenes, integrando automáticamente el visor con encuadre 1:1 y el procesamiento con fondo de estudio IA.
    - **Fondo de Estudio IA, Logo Opcional y Descarga:** Checkbox toggle para aplicar fondo blanco estudio (`#FFFFFF`) 1200×1200 px + control `LogoEmpresaToggle` (opcional por empresa). Cada miniatura incluye botones de **Descargar** (`Download`), **Fondo Blanco IA** (`Wand2`) y **Estampar logo sin gastar IA** (`Award`).
    - **Visor Lightbox Interactivo de Imágenes:**
      - Miniaturas ampliadas (48×48 px) con esquinas redondeadas, sombra suave e indicador interactivo de ojo (`👁️`).
      - Modal Lightbox en pantalla completa con navegación por teclado (`←`, `→`, `Esc`) y pie ordenado en dos filas: enlace del archivo a ancho completo arriba y acciones abajo (*Hacer Principal*, *Descargar*, *Estampar Logo*, *Fondo Blanco IA* y *Cerrar*).
  - `CatalogoDigital.tsx`: Integración de accesos directos de difusión omnicanal y creación asistida por IA.

---

## 5. Experiencia de Usuario en Tienda Virtual (`distribuidorababyworld`)

Para maximizar la conversión en la tienda online y aprovechar las fotos de estudio de alta definición:

1. **Lupa Dinámica Interactiva (Hover Zoom 2.2x):**
   - Implementada en `ProductDetailPage.tsx` y `ProductDetailModal.tsx`.
   - Cursor en cruz (`cursor-crosshair`) con seguimiento dinámico del puntero (`transformOrigin: x% y%`) y ampliación fluida del **220%** sin pixelación.
   - Permite al comprador inspeccionar detalles clave del producto (texturas, advertencias de empaque, certificados de seguridad, piezas incluidas).
   - Incluye badge flotante interactivo: `🔍 Lupa zoom` / `Pasa el cursor`.
2. **Visor Lightbox Pantalla Completa:**
   - Accesible haciendo clic directo en el escenario de la imagen o mediante el botón flotante `⛶`.
   - Fondo oscuro translúcido con efecto de desenfoque (`backdrop-blur-md`).
   - Navegación táctil, selector inferior de miniaturas y atajos de teclado (`Esc`, `←`, `→`).
3. **Escenario Blanco de Integración (`bg-white`):**
   - Contenedor con fondo blanco puro y borde sutil que se funde con los fondos de estudio generados por IA.
4. **Mapeo Comercial y Resiliencia en Rutas:**
   - `App.tsx` prioriza `p.metadataWeb?.nombreWeb || p.nombreWeb || p.nombre` para mostrar siempre el título comercial persuasivo optimizado para e-commerce.
   - Búsqueda tolerante en deep links de productos (`/producto/:slug` o `?p=:slug`) resolviendo contra `slug`, nombre con slugify, SKU o ID.
   - Cabeceras HTTP `no-cache, no-store, must-revalidate` en API pública y `{ cache: 'no-store' }` en `fetch` para garantizar sincronización instantánea sin que el caché del navegador retenga datos antiguos.
5. **Paridad de Descuentos en Modal y Página:**
   - La modal de vista rápida (`ProductDetailModal.tsx`) cuenta con la misma visualización de descuentos promocionales que la página de detalle: badges `-X% OFF`, precio tachado y ahorro calculado en COP (`¡Ahorras $X!`).
6. **Protección Integral contra Imágenes Rotas (`onError` Fallback):**
   - En `ProductCard.tsx`, `ProductDetailModal.tsx` y `ProductDetailPage.tsx` (incluyendo miniaturas de la galería y modal Lightbox), todos los elementos `<img>` cuentan con manejadores `onError` vinculados a `FALLBACK_IMAGE`. Si una URL externa o de Cloudinary no responde (HTTP 404), la interfaz degrada limpiamente sin dejar recuadros en blanco ni íconos rotos del navegador.
7. **Checkout Nacional, Rescate WhatsApp, Experiencia de Ficha y Persistencia:**
   - **Lupa HD y Ficha Sin Scroll (`ProductDetailPage.tsx`, `ProductZoomImage.tsx`, `WhatsAppIcon.tsx`):** La ficha usa proporción equilibrada `6/6`, lupa circular localizada con zoom de alta definición (`q_auto:best`), ícono oficial de WhatsApp unificado en toda la tienda (`ProductDetailPage.tsx`, `ProductDetailModal.tsx`, `CheckoutModal.tsx`, `CartDrawer.tsx`), *Trust Badges* horizontales compactos y distribución vertical ajustada para visualizar toda la foto, miniaturas y zona de compra completa *above the fold* sin scroll en escritorio.
   - **Ranking Híbrido de Tendencias (`FeaturedCarousel.tsx` + `DigitalService.getProductosWebPublic`):** Calcula demanda real de los últimos 30 días en caché (10 min) y etiqueta con badge `🔥 Tendencia` los productos de mayor rotación real con stock.
   - **Persistencia del Carrito y Datos de Entrega (`cartStorage.ts`, `App.tsx`, `CheckoutModal.tsx`):** La bolsa se conserva en `localStorage` por 7 días (`bw_cart_v1_<slug>`) con sincronización entre pestañas, re-sincronización automática contra precios/descuentos/stock vigentes del ERP al cargar y recordatorio de datos básicos de entrega por 30 días (nunca cédula de crédito ni notas).
   - `CheckoutModal.tsx` inicia cobertura por defecto en **Cali**, habilita pago **Contra Entrega** a nivel nacional (con transportadora para otras ciudades), aplica envío gratis en dos tramos (`≥ \$150.000` Valle del Cauca regional y `≥ \$300.000` nacional), envía metadatos `_fbp`/`_fbc`/`eventSourceUrl` para CAPI, ubica el acceso discreto de rescate por WhatsApp en una sola línea debajo de *Finalizar Pedido* y ejecuta captura silenciosa de carritos abandonados.
   - El pie de página en `App.tsx` muestra la razón social comercial exacta (`PAÑALERA Y JUGUETERIA BABY WORLD`), NIT (`1143875756-4`), titular y ubicación según RUT DIAN para verificación de empresa en Meta.

---

## 6. Detección de Bots Sociales y Open Graph

En `tiendas-virtuales/distribuidorababyworld/Caddyfile`, se implementó el enrutamiento condicional mediante bloques `handle` mutuamente excluyentes:
```caddy
@crawlers {
    header_regexp User-Agent "(?i)(facebookexternalhit|WhatsApp|TelegramBot|Twitterbot|LinkedInBot|Discordbot)"
    path_regexp prod ^/producto/([^/?#]+)
}
handle @crawlers {
    reverse_proxy http://api:4000 {
        rewrite /api/v1/public/tiendas/distribuidorababyworld/og/{re.prod.1}
    }
}

handle {
    @html {
        path *.html
        path /
    }
    header @html Cache-Control "no-cache, no-store, must-revalidate"
    header @html Pragma "no-cache"
    header @html Expires "0"

    try_files {path} /index.html
    file_server
}
```
Esto garantiza que la directiva `try_files` no intercepte prematuramente las solicitudes de los bots, asegurando que cuando un enlace del producto se comparta por chat o publicación, WhatsApp, Facebook, Telegram, Twitter y Discord reciban de inmediato la tarjeta con imagen grande en alta resolución, nombre y precio en COP. Los navegadores de usuarios finales son atendidos por el bloque `handle` secundario cargando la SPA normalmente.

### 6.1 Microdatos Meta Commerce, Píxel y Feed XML (`meta-feed.xml`)

* **Microdatos Open Graph (`getProductoOgHtml`):** El HTML servido a crawlers en `/producto/:slug` incluye `product:retailer_item_id`, `product:availability`, `product:condition` y `product:brand` para validación automática del catálogo en Meta.
* **Feed XML (`meta-feed.xml`):** Genera títulos comerciales usando `nombreWeb` en *Title Case* (en lugar de nombres cortos internos del ERP), imagen principal sincronizada con la galería web + imágenes adicionales deduplicadas, stock numérico exacto (`<g:inventory>`), precios de oferta (`<g:sale_price>`), `<g:google_product_category>` y `<g:custom_label_1>` por categoría raíz. El parámetro por defecto (`alto_margen`) alimenta las campañas activas de Meta Ads (`Catalogo_Baby_World`), mientras que `?filtro=todos` expone los 132 productos completos para un catálogo separado en WhatsApp (`Catalogo_WhatsApp_Baby_World`) sin alterar la segmentación ni el aprendizaje de anuncios.
* **Alineación del Meta Pixel y Conversions API (`analytics.ts` + `meta-capi.service.ts`):** Todos los eventos e-commerce (`ViewContent`, `AddToCart`, `InitiateCheckout`, `AddPaymentInfo`, `Purchase` y `Contact`) envían `content_ids: [sku || String(id)]` para coincidir con el `retailer_item_id` del feed, con deduplicación exacta (`eventID = purchase_<numero>`) en `Purchase` (diferido en Mercado Pago hasta `?pago=exito` o webhook aprobado). En backend, `MetaCapiService` (`backend/src/digital/meta-capi.service.ts`) envía `Purchase` server-side aislado por tienda (`META_CAPI_TOKEN_<SLUG>` / `META_PIXEL_ID_<SLUG>`) con datos normalizados en `SHA-256` (teléfono `57...`, nombre, apellido, ciudad, ignorando emails sintéticos `@cliente.babyworld.com`), cookies `_fbp`/`_fbc`, IP y `User-Agent`.

---

## 7. Programa de Aliados Comerciales (Social Selling)

Módulo de ventas por referidos y social selling integrado al ERP, Gemini y la tienda virtual (`distribuidorababyworld`), integrado en la ruta `/aliados` con acceso discreto desde el Footer y tarjeta al final del Home (oculta automáticamente cuando el visitante llega con `?ref=` activo).

### 7.1 Modelos Prisma y Migraciones

Definidos en `backend/prisma/schema.prisma` y migraciones idempotentes `20261125161500_add_programa_aliados` y `20261128225000_add_codigo_aliado_evento_tienda`:
* `ConfiguracionTienda.configAliados` (`Json?`): porcentaje de utilidad (`30%`), mínimo de retiro (`$30.000 COP`), código de invitación opcional, bloqueo de autocompras, stock mínimo y categorías habilitadas (por defecto *Juguetería / Didácticos*).
* `AliadoComercial`: perfil del vendedor, WhatsApp, documento, medio/cuenta de pago (`NEQUI`, `BRE_B`), `codigoReferido` único (`BW-NOMBRE##`), `pinHash` (`bcrypt`) y estado (`ACTIVO`, `PENDIENTE`, `SUSPENDIDO`).
* `ComisionAliado`: registra cada venta atribuida congelando `montoVenta`, `costoTotal`, `utilidadNeta`, `porcentajeAplicado`, `valorComision`, origen (`LINK_WEB` o `PEDIDO_ALIADO`) y estado (`PENDIENTE → APROBADA → PAGADA / ANULADA`).
* `EventoTienda.codigoAliado`: columna opcional indexada (`[empresaId, codigoAliado, createdAt]`) junto con el evento `VISITA_ALIADOS` para separar entradas al portal de reclutamiento de las visitas comerciales de clientes y atribuir tráfico por código de referido.

> **Despliegue en VPS:** Si `npx prisma migrate deploy` encuentra historial previo desincronizado (`P3009`), aplicar la migración SQL idempotente directamente sin alterar migraciones anteriores:
> ```bash
> docker compose exec -T api npx prisma db execute --file prisma/migrations/20261125161500_add_programa_aliados/migration.sql --schema prisma/schema.prisma
> ```

### 7.2 Endpoints REST (Públicos / Portal y Admin ERP)

* **Portal Público / Aliados (`/api/v1/public/tiendas/:slug/aliados`):**
  * `GET  /config-publica`: estado del programa, `videoGuiaUrl` y mínimo de retiro (sin exponer porcentajes internos de utilidad).
  * `POST /registro` y `POST /login`: autenticación stateless con token HMAC-SHA256.
  * `GET  /perfil`: resumen de saldos (*Pendiente*, *Disponible*, *Pagado*), alcance de los últimos 30 días en horario Colombia (`visitasEnlaces30d`, `personasEnlaces30d`, `productosVistos30d`) e historial sin exponer costos internos.
  * `GET  /catalogo`: solo productos activos con stock real y costo cargado (`costoPromedio > 0` o `comisionValor > 0`), mostrando exclusivamente precio público y `gananciaAliado` fija en pesos (incluyendo ganancia calculada por cada variante activa) y priorizando `descripcionWeb || descripcion`.
  * `POST /productos/:productoId/copy-ia` (`@Throttle` 10 req/min): invoca `GeminiService.generarCopyRedesAliado` bajo demanda en estilos `whatsapp`, `marketplace` o `instagram` con `?ref=CODIGO`, protegido con doble caché compartida entre aliados: caché en memoria (6 h) y caché persistente en PostgreSQL (`Producto.metadataWeb.copiesAliados`, v3 indexada por precio `precioRef`). Incluye `posicionarUrlArriba()` para garantizar `{{URL}}` en la línea 2 (justo debajo del gancho + precio) y facilidades de pago visibles siempre (Addi 3 cuotas 0% desde `$50.000` o `desde $50.000` en productos de menor valor, Sistecrédito, Nequi/transferencia, contra entrega local y envíos nacionales; sin sistema de separado).
  * `POST /pedidos`: permite al aliado registrar pedidos multi-producto de sus clientes de redes directamente para despacho contra entrega, transferencia o financiación (`credito`: Addi / Sistecrédito).
* **Administración ERP (`/api/v1/digital/aliados`, protegido con `JwtAuthGuard`):**
  * `GET / PATCH /config`, `GET / PATCH /:id`, `POST /:id/liquidar`, `GET /comisiones`, `PATCH /comisiones/:comisionId`.

### 7.3 Blindaje Financiero, Atribución y Analítica

* **Protección de margen:** Si `costoPromedio <= 0` y no existe comisión fija manual, el producto se excluye del catálogo de aliados y no liquida comisión automática. El domicilio se cobra aparte y no entra en el cálculo de utilidad.
* **Anti-autocompra:** En `DigitalService.crearPedidoWeb` se comparan los últimos 10 dígitos del teléfono y el documento del comprador contra los del aliado; si coinciden, el pedido se procesa sin generar comisión.
* **Tracking `?ref=` de 15 días (`tiendas-virtuales/distribuidorababyworld/src/lib/referral.ts`):** Captura `?ref=CODIGO` en `localStorage`, lo envía en `CheckoutModal.tsx` y `analytics.ts`, y añade `[Ref: CODIGO]` al mensaje prellenado de WhatsApp en `ProductDetailPage.tsx`.
* **Pantallas, compatibilidad móvil y ahorro de IA:** `AliadosDigital.tsx` en `/digital/aliados` (ERP) y `AliadosPortalPage.tsx` en `/aliados` (tienda virtual con shell dedicado sin barra retail duplicada, 3 pasos compactos encima del formulario en móvil y pestaña de registro por defecto para nuevos visitantes). El modal se presenta al aliado como **Kit de Venta Paso a Paso** (sin mencionar "IA" en la interfaz): carga plantilla instantánea (`$0` tokens IA) al abrir o cambiar de red, deja el botón **`Copiar`** en la cabecera del paso (usando selección síncrona `execCommand('copy')` + `navigator.clipboard.writeText` para compatibilidad real con iOS Safari/Chrome) y enlace opcional discreto debajo, abre Facebook Marketplace móvil sin pestaña residual `about:blank`, muestra siempre las opciones reales de pago (incluyendo Addi y Sistecrédito) e integra *Web Share API Level 2* en móviles. Incluye filtros por categoría / elegibilidad Addi (`≥ $50.000`), ordenamiento por mayor ganancia, **Video Guía** (`videoGuiaUrl`), pedidos multi-producto con notificación a WhatsApp (`573136546975`), recuperación de PIN por WhatsApp (`¿Olvidaste tu PIN?`), liquidaciones exclusivamente a **Nequi y Bre-B**, piezas promocionales actualizadas (`public/og-aliados.jpg?v=3` y `public/estado-aliados.jpg` con logo circular oficial y copy *¡Conviértete en nuestro aliado!* / *Gana vendiendo juguetes sin invertir*), además de detalle por ítem y origen en **Mis Ganancias** con alcance de enlaces de 30 días.
* **Métricas en *Visitas de la Tienda Virtual* (`VisitasTienda.tsx` / `AnaliticaService`):** Toda la agrupación y cortes diarios operan en horario Colombia (`America/Bogota`, UTC-5), con filtro histórico completo (`Todo` desde el primer evento). Las visitas a `/aliados` (`VISITA_ALIADOS`, omitidas cuando el aliado ya tiene sesión iniciada) no diluyen la conversión de tienda; el tráfico referido sin `utm_source` ni referrer externo se clasifica como origen **`aliados`**; y el tablero añade el bloque **Programa de Aliados** (embudo `/aliados` → registros, visitas atribuidas, inicios de compra) junto con la tabla **Rendimiento por Aliado**.

---

## 8. Módulo de Carritos Abandonados y Alertas WhatsApp

Captura automáticamente compradores que llegan al checkout, ingresan su celular y abandonan antes de finalizar el pedido, separándolos completamente de `PedidoVenta` para no contaminar métricas de ventas:

* **Modelo y Migraciones:** `CarritoAbandonado` en `backend/prisma/schema.prisma` (`20261210020000_add_carrito_abandonado` y `20261210023000_add_alerta_enviada_carrito`) con `visitorId`, teléfono normalizado, ciudad/barrio/dirección, `items` JSON, `totalEstimado` calculado en servidor, `estado` (`ABANDONADO | CONTACTADO | RECUPERADO | DESCARTADO`), `pedidoConvertidoId` y `alertaEnviadaAt`.
* **Endpoints:**
  * Público con rate-limit (`20 req/min`): `POST /api/v1/public/tiendas/:slug/carritos-abandonados`.
  * ERP (`JwtAuthGuard`, aislado por `empresaId`): `GET /api/v1/digital/carritos-abandonados` y `PATCH /api/v1/digital/carritos-abandonados/:id/estado`.
* **Captura, Deduplicación y Auto-Recuperación:** `CheckoutModal.tsx` dispara la captura tras debounce de 2,5 s con teléfono válido (10–15 dígitos) mostrando aviso de uso de WhatsApp. `CarritoAbandonadoService` deduplica por `telefonoNormalizado` o `visitorId` en ventana de 24 h y, al completarse `DigitalService.crearPedidoWeb`, marca el carrito como `RECUPERADO` automáticamente.
* **Alertas Automáticas WhatsApp (n8n) y Tablero ERP:** Un monitor interno (`setInterval` cada 3 min) detecta carritos `ABANDONADO` sin confirmar tras `CARRITO_ABANDONADO_ALERTA_MINUTOS` (por defecto `15` min) y `CARRITO_ABANDONADO_MIN_ALERTA` (por defecto `0`), ejecuta *claim* atómico sobre `alertaEnviadaAt` y envía `evento: CARRITO_ABANDONADO` vía `OrderWebhookService` con enlace WhatsApp prellenado hacia el cliente y acceso directo a `/digital/dashboard?tab=carritos`. En `DigitalDashboard.tsx`, la pestaña **Carritos Abandonados** permanece separada de **Por Confirmar** (pedidos reales pendientes) con botón **"Escribir por WhatsApp"** en 1 clic.

---

## 9. Verificación y Calidad

- **Sin logs residuales:** Sin llamadas de depuración (`console.log`, `var_dump`) en el código de producción.
- **Seguridad:** `.env` verificado en `.gitignore`; clave de API protegida exclusivamente en el backend; borrado en Cloudinary validado estrictamente con prefijo `edatia_erp/empresa_<empresaId>/`.
- **Optimización de almacenamiento:** Compresión `mozjpeg` en `Sharp`, limpieza automática en Cloudinary al reemplazar/regenerar imágenes derivadas y borrado post-`delete` (incluyendo `imagenesOriginales`) al eliminar un producto en `ProductosService`.
- **Higiene:** Scripts de diagnóstico y binarios temporales eliminados del repositorio.
- **Compatibilidad móvil y escritorio:** Probado con fotos HEIC nativas de iOS, descarga JPEG compatible con Windows Fotos y encuadres responsivos.

