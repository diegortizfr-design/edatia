import { Injectable, Logger, ServiceUnavailableException, BadGatewayException } from '@nestjs/common';

/**
 * Cliente mínimo de la API de Gemini (Google AI Studio) usado para:
 *  - Analizar fotos de productos y generar su ficha (nombre, descripción, categoría...).
 *  - Convertir una foto en una imagen de estudio (fondo blanco) para el catálogo.
 *
 * La API key vive solo en el backend (GEMINI_API_KEY) y nunca se expone al frontend.
 */

export interface ImagenEntrada {
  data: Buffer;
  mimeType: string;
}

export interface CategoriaContexto {
  id: number;
  nombre: string;
  padre?: string | null;
}

export interface EmpresaContextoIa {
  nombreTienda: string;
  giro?: string | null;
  ciudad?: string | null;
  slugTienda?: string | null;
}

export interface AnalisisProducto {
  nombre: string;
  descripcion: string;
  descripcionWeb: string;
  marca: string;
  presentacion: string;
  etapaTalla: string;
  tipoProducto: string;
  detalles: string[];
  categoriaId: number | null;
  nuevaCategoria: { nombre: string; padreId: number | null } | null;
  prefijoSku: string;
  sufijoSku: string;
  advertencia: string;
}

export interface InfoPublicacionWeb {
  nombreWeb: string;
  slug: string;
  etiquetaSeo: string;
  metaDescripcion: string;
  descripcionWeb: string;
}

export interface CopyRedesAliado {
  titulo: string;
  texto: string;
  hashtags: string[];
  usadoIa?: boolean;
}

class GeminiError extends Error {
  constructor(message: string, public readonly status: number) {
    super(message);
  }
}

const API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

// Sin facturación activa, Google responde 429 con "limit: 0" para modelos de imagen.
const RE_SIN_FACTURACION = /limit:\s*0|billing|free[_ ]?tier|FreeTier/i;

// Modelos ordenados por estabilidad y velocidad comprobada
const MODELOS_TEXTO_FALLBACK = [
  'gemini-flash-lite-latest',
  'gemini-3.1-flash-lite',
  'gemini-3.8-flash',
];

@Injectable()
export class GeminiService {
  private readonly logger = new Logger(GeminiService.name);

  readonly modeloTexto = process.env.GEMINI_TEXT_MODEL || 'gemini-flash-lite-latest';
  readonly modeloImagen = process.env.GEMINI_IMAGE_MODEL || 'gemini-2.5-flash-image';

  private get apiKeyTexto(): string {
    const key = process.env.GEMINI_TEXT_API_KEY?.trim() || process.env.GEMINI_API_KEY?.trim();
    if (!key) {
      throw new ServiceUnavailableException('Falta configurar GEMINI_API_KEY (o GEMINI_TEXT_API_KEY) en el servidor.');
    }
    return key;
  }

  private get apiKeyImagen(): string {
    const key = process.env.GEMINI_IMAGE_API_KEY?.trim() || process.env.GEMINI_API_KEY?.trim();
    if (!key) {
      throw new ServiceUnavailableException('Falta configurar GEMINI_API_KEY (o GEMINI_IMAGE_API_KEY) en el servidor.');
    }
    return key;
  }

  get estadoClaves(): { tieneClaveTexto: boolean; tieneClaveImagen: boolean; claveTextoSeparada: boolean } {
    const keyBase = Boolean(process.env.GEMINI_API_KEY?.trim());
    const keyTexto = Boolean(process.env.GEMINI_TEXT_API_KEY?.trim());
    const keyImagen = Boolean(process.env.GEMINI_IMAGE_API_KEY?.trim());
    return {
      tieneClaveTexto: keyTexto || keyBase,
      tieneClaveImagen: keyImagen || keyBase,
      claveTextoSeparada: keyTexto,
    };
  }

  // ── Análisis de producto (texto estructurado) ────────────────────────────────
  async analizarProducto(
    imagenes: ImagenEntrada[],
    categorias: CategoriaContexto[],
    marcas: string[],
    notas?: string,
    empresa?: EmpresaContextoIa,
  ): Promise<AnalisisProducto> {
    const listaCategorias = categorias.length
      ? categorias.map((c) => `${c.id} | ${c.padre ? `${c.padre} > ` : ''}${c.nombre}`).join('\n')
      : '(no hay categorías creadas)';

    const nombreTienda = empresa?.nombreTienda?.trim() || 'la tienda';
    const categoriasEjemplo = Array.from(
      new Set(categorias.map((c) => (c.padre ? c.padre : c.nombre)).filter(Boolean)),
    ).slice(0, 8);
    const detalleGiro = [
      empresa?.giro?.trim() ? `Actividad/enfoque: ${empresa.giro.trim()}` : null,
      categoriasEjemplo.length ? `Líneas principales del catálogo: ${categoriasEjemplo.join(', ')}` : null,
      empresa?.ciudad?.trim() ? `Ciudad base: ${empresa.ciudad.trim()}, Colombia` : null,
    ]
      .filter(Boolean)
      .join('. ');

    const prompt = `Eres el catalogador experto de "${nombreTienda}", una tienda de comercio electrónico en Colombia.${detalleGiro ? `\nContexto de la tienda: ${detalleGiro}.` : ''}
Analiza las fotos (todas son del MISMO producto) y genera su ficha comercial en español de Colombia.

Reglas:
- Lee con atención el empaque, etiqueta o producto: marca, modelo/línea, talla/etapa/calibre, capacidad, peso neto o cantidad de unidades.
- "nombre": comercial y completo, máximo 70 caracteres (Marca + Producto + Variante/Capacidad/Talla).
- "descripcion": corta para inventario, máximo 130 caracteres.
- "descripcionWeb": persuasiva y clara (2 a 4 párrafos cortos) con beneficios reales para el comprador. No inventes certificaciones ni datos que no se vean o no sean de conocimiento común de la marca.
- "detalles": 3 a 5 viñetas cortas con beneficios, materiales o especificaciones.
- Categoría: elige el "categoriaId" de la lista si alguna encaja bien. Si ninguna encaja, deja "categoriaId" en null y propone "nuevaCategoria" (nombre corto en plural, y "padreId" si debe ir dentro de una categoría existente).
- "prefijoSku": 3 letras mayúsculas representativas del tipo o categoría del producto (ej: RAQ raquetas, PEL pelotas, ROP ropa, CAL calzado, JUG juguetes, ACC accesorios, PRD producto).
- "sufijoSku": 1 a 4 caracteres de talla/variante/presentación (ej: M, XL, 300G, U). Si no aplica usa "U".
- "advertencia": texto breve si la foto es borrosa, el producto no se distingue o hay datos que no pudiste confirmar; si todo está bien, cadena vacía.
${marcas.length ? `\nMarcas ya registradas (usa el mismo nombre si coincide): ${marcas.join(', ')}` : ''}
${notas ? `\nNotas del vendedor (tienen prioridad): ${notas}` : ''}

Categorías existentes (id | ruta):
${listaCategorias}`;

    const body = {
      contents: [
        {
          parts: [
            { text: prompt },
            ...imagenes.map((img) => ({ inlineData: { mimeType: img.mimeType, data: img.data.toString('base64') } })),
          ],
        },
      ],
      generationConfig: {
        temperature: 0.4,
        responseMimeType: 'application/json',
        responseSchema: {
          type: 'OBJECT',
          properties: {
            nombre: { type: 'STRING' },
            descripcion: { type: 'STRING' },
            descripcionWeb: { type: 'STRING' },
            marca: { type: 'STRING' },
            presentacion: { type: 'STRING' },
            etapaTalla: { type: 'STRING' },
            tipoProducto: { type: 'STRING' },
            detalles: { type: 'ARRAY', items: { type: 'STRING' } },
            categoriaId: { type: 'INTEGER', nullable: true },
            nuevaCategoria: {
              type: 'OBJECT',
              nullable: true,
              properties: {
                nombre: { type: 'STRING' },
                padreId: { type: 'INTEGER', nullable: true },
              },
              required: ['nombre'],
            },
            prefijoSku: { type: 'STRING' },
            sufijoSku: { type: 'STRING' },
            advertencia: { type: 'STRING' },
          },
          required: [
            'nombre', 'descripcion', 'descripcionWeb', 'marca', 'presentacion', 'etapaTalla',
            'tipoProducto', 'detalles', 'prefijoSku', 'sufijoSku', 'advertencia',
          ],
        },
      },
    };

    let json: any;
    let ultimoErr: unknown;

    // Intentar con el modelo configurado y luego con los fallbacks si hay saturación
    const modelosATratar = Array.from(new Set([this.modeloTexto, ...MODELOS_TEXTO_FALLBACK]));

    for (const mod of modelosATratar) {
      try {
        json = await this.llamar(mod, body, 35_000, 'texto');
        if (json?.candidates?.[0]?.content?.parts) {
          break; // Éxito con este modelo
        }
      } catch (e: any) {
        ultimoErr = e;
        if (this.esErrorFacturacion(e)) {
          this.logger.warn(`Modelo ${mod} detenido por facturación/créditos (${e?.message || e}).`);
          break;
        }
        this.logger.warn(`Modelo ${mod} no disponible (${e?.message || e}). Probando siguiente alternativa...`);
      }
    }

    if (!json?.candidates?.[0]?.content?.parts) {
      throw this.traducirError(ultimoErr, 'analizar el producto');
    }

    const texto: string | undefined = json?.candidates?.[0]?.content?.parts?.find((p: any) => typeof p.text === 'string')?.text;
    if (!texto) {
      throw new BadGatewayException('La IA no devolvió información del producto. Intenta con otra foto más clara.');
    }

    let crudo: any;
    try {
      crudo = JSON.parse(texto);
    } catch {
      throw new BadGatewayException('La respuesta de la IA no tuvo el formato esperado. Intenta de nuevo.');
    }

    return this.sanitizarAnalisis(crudo, categorias);
  }

  // ── Imagen de estudio ────────────────────────────────────────────────────────
  async generarImagenEstudio(imagen: ImagenEntrada, instruccionExtra?: string): Promise<Buffer> {
    const prompt = `Edit this product photo into a professional e-commerce catalog image.
- Pure white seamless studio background (#FFFFFF) with a subtle, natural contact shadow directly beneath the base of the product (do not make the product float high in the air).
- Close-up studio framing: product must be upright, centered, prominent and fill approximately 88-92% of the frame (avoid distant shots or excessive empty margins).
- Keep the product and its packaging EXACTLY as they are: same brand logos, texts, numbers, sizes, colors and proportions. Do not invent, translate, blur or rewrite any text on the package.
- Remove everything that is not the product: hands, fingers, tables, retail price tags, store hanging labels, stickers, barcodes, watermarks, hangers and reflections.
- Do NOT add any new logos, text, frames, badges or watermarks.
- Square 1:1 composition.${instruccionExtra ? `\nAdditional instruction from the seller: ${instruccionExtra}` : ''}`;

    const body = {
      contents: [
        {
          parts: [
            { text: prompt },
            { inlineData: { mimeType: imagen.mimeType, data: imagen.data.toString('base64') } },
          ],
        },
      ],
      generationConfig: {
        responseModalities: ['TEXT', 'IMAGE'],
        imageConfig: { aspectRatio: '1:1' },
      },
    };

    let json: any;
    try {
      json = await this.llamar(this.modeloImagen, body, 25_000, 'imagen');
    } catch (e) {
      throw this.traducirError(e, 'generar la imagen');
    }

    const partes: any[] = json?.candidates?.[0]?.content?.parts || [];
    const parteImagen = partes.find((p) => p?.inlineData?.data || p?.inline_data?.data);
    const data: string | undefined = parteImagen?.inlineData?.data || parteImagen?.inline_data?.data;
    if (!data) {
      const motivo = json?.candidates?.[0]?.finishReason || json?.promptFeedback?.blockReason;
      this.logger.warn(`Gemini no devolvió imagen (motivo: ${motivo || 'desconocido'})`);
      throw new BadGatewayException('La IA no devolvió una imagen. Puedes regenerarla o usar la foto original.');
    }
    return Buffer.from(data, 'base64');
  }

  // ── Generar Información de Publicación Web (SEO y Copywriting) ───────────────
  async generarInfoPublicacion(producto: {
    nombre: string;
    descripcion?: string | null;
    descripcionAlterna?: string | null;
    marca?: string | null;
    categoria?: string | null;
    sku?: string | null;
    precio?: number | null;
    imagen?: ImagenEntrada | null;
    empresa?: EmpresaContextoIa;
  }): Promise<InfoPublicacionWeb> {
    const tieneImagen = Boolean(producto.imagen?.data && producto.imagen.data.length > 0);
    const nombreTienda = producto.empresa?.nombreTienda?.trim() || 'la tienda';
    const ciudadTienda = producto.empresa?.ciudad?.trim();

    const prompt = `Eres un copywriter y especialista en SEO e-commerce para la tienda "${nombreTienda}" en ${ciudadTienda ? `${ciudadTienda}, Colombia` : 'Colombia'}.
Tu tarea es generar la información de publicación web optimizada para vender el siguiente producto según su categoría y características reales:
- Tienda: ${nombreTienda}${producto.empresa?.giro ? ` (${producto.empresa.giro})` : ''}
- Nombre actual: ${producto.nombre}
- SKU: ${producto.sku || 'N/A'}
- Categoría: ${producto.categoria || 'General'}
- Marca: ${producto.marca || 'N/A'}
- Descripción actual: ${producto.descripcion || producto.descripcionAlterna || 'N/A'}
- Precio de venta aproximado: $${producto.precio || 0} COP${tieneImagen ? `
- FOTO REAL DEL PRODUCTO ADJUNTA:
  * Analiza con máxima atención la foto y su empaque (caja, etiqueta, prenda, equipo o producto físico).
  * Lee minuciosamente cualquier texto impreso visible: marca, modelo, referencia, capacidad, talla, peso, dimensiones, cantidad de unidades, especificaciones técnicas o sellos reales.
  * Identifica los colores reales, materiales, acabados, diseño y presentación física.
  * Si el nombre actual en el ERP es muy genérico, corto o está en mayúsculas sin detalles, CORRÍGELO Y COMPLETA "nombreWeb" con lo que lees y ves directamente en la foto (ej: Marca + Tipo de producto + Referencia/Capacidad/Talla + Color/Estilo).` : ''}

Reglas:
1. "nombreWeb": Nombre comercial claro, atractivo y completo para el catálogo online (máx 70 caracteres).
2. "slug": URL amigable en minúsculas separada por guiones sin tildes ni caracteres especiales.
3. "etiquetaSeo": Título SEO optimizado para buscadores de Google (máx 60 caracteres), cerrando con " | ${nombreTienda}" cuando el largo lo permita.
4. "metaDescripcion": Resumen atractivo de venta para resultados de búsqueda de Google, con beneficios clave y llamado a la acción (máx 155 caracteres).
5. "descripcionWeb": Redacción comercial persuasiva y detallada (2 a 4 párrafos o secciones cortas con viñetas) que destaque beneficios concretos para el cliente, materiales o especificaciones técnicas, modo de uso/recomendación y respaldo de la marca. Redactado en español colombiano natural.${tieneImagen ? ' Incorpora de forma precisa las características, sellos y beneficios reales que se observan en la foto.' : ''}`;

    const parts: any[] = [{ text: prompt }];

    if (tieneImagen && producto.imagen) {
      parts.push({
        inlineData: {
          mimeType: producto.imagen.mimeType || 'image/jpeg',
          data: producto.imagen.data.toString('base64'),
        },
      });
    }

    const body = {
      contents: [{ parts }],
      generationConfig: {
        temperature: 0.4,
        responseMimeType: 'application/json',
        responseSchema: {
          type: 'OBJECT',
          properties: {
            nombreWeb: { type: 'STRING' },
            slug: { type: 'STRING' },
            etiquetaSeo: { type: 'STRING' },
            metaDescripcion: { type: 'STRING' },
            descripcionWeb: { type: 'STRING' },
          },
          required: ['nombreWeb', 'slug', 'etiquetaSeo', 'metaDescripcion', 'descripcionWeb'],
        },
      },
    };

    const modelosATratar = Array.from(new Set([this.modeloTexto, ...MODELOS_TEXTO_FALLBACK]));
    let json: any;
    let ultimoErr: any;

    for (const mod of modelosATratar) {
      try {
        json = await this.llamar(mod, body, 25_000, 'texto');
        if (json?.candidates?.[0]?.content?.parts) break;
      } catch (e: any) {
        ultimoErr = e;
        if (this.esErrorFacturacion(e)) break;
      }
    }

    // Fallback de seguridad: si falló con la foto, reintentar con solo texto
    if (!json?.candidates?.[0]?.content?.parts && tieneImagen && !this.esErrorFacturacion(ultimoErr)) {
      this.logger.warn(`Llamada multimodal falló (${ultimoErr?.message || ultimoErr}). Reintentando generación con solo texto...`);
      const bodySoloTexto = {
        ...body,
        contents: [{ parts: [{ text: prompt }] }],
      };
      for (const mod of modelosATratar) {
        try {
          json = await this.llamar(mod, bodySoloTexto, 25_000, 'texto');
          if (json?.candidates?.[0]?.content?.parts) break;
        } catch (e: any) {
          ultimoErr = e;
          if (this.esErrorFacturacion(e)) break;
        }
      }
    }

    if (!json?.candidates?.[0]?.content?.parts) {
      throw this.traducirError(ultimoErr, 'generar información de publicación');
    }

    const texto = json.candidates[0].content.parts.find((p: any) => typeof p.text === 'string')?.text;
    const crudo = JSON.parse(texto);

    return {
      nombreWeb: String(crudo.nombreWeb || producto.nombre).slice(0, 100).trim(),
      slug: String(crudo.slug || producto.nombre).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, ''),
      etiquetaSeo: String(crudo.etiquetaSeo || producto.nombre).slice(0, 70).trim(),
      metaDescripcion: String(crudo.metaDescripcion || '').slice(0, 160).trim(),
      descripcionWeb: String(crudo.descripcionWeb || producto.descripcion || '').trim(),
    };
  }

  private construirHashtagsFallback(
    tienda: string,
    categoria?: string | null,
    esBabyWorld = false,
  ): string[] {
    if (esBabyWorld) {
      return ['#JuguetesColombia', '#BabyWorld', '#RegalosParaNiños'];
    }
    const toTag = (raw?: string | null) => {
      const cleaned = String(raw || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-zA-Z0-9\s]/g, ' ')
        .trim()
        .split(/\s+/)
        .filter(Boolean)
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
        .join('');
      return cleaned.length >= 2 ? `#${cleaned.slice(0, 24)}` : null;
    };
    return Array.from(
      new Set([toTag(tienda), toTag(categoria), '#ComprasColombia'].filter((t): t is string => Boolean(t))),
    );
  }

  // ── Generar Copy de Redes Sociales para Aliados Comerciales ──────────────────
  async generarCopyRedesAliado(
    producto: {
      nombre: string;
      descripcion?: string | null;
      descripcionWeb?: string | null;
      precio: number;
      categoria?: string | null;
      marca?: string | null;
      tiendaNombre?: string | null;
      ciudad?: string | null;
      esTiendaBabyWorld?: boolean;
      facilidadesPagoTexto?: string | null;
    },
    estilo: 'whatsapp' | 'marketplace' | 'instagram',
    usarIa = true,
  ): Promise<CopyRedesAliado> {
    const precioNum = Math.round(Number(producto.precio || 0));
    const precioFmt = `$${precioNum.toLocaleString('es-CO')}`;
    const cuotaAddiFmt = `$${Math.round(precioNum / 3).toLocaleString('es-CO')}`;
    const tienda = producto.tiendaNombre?.trim() || 'la tienda';
    const esBabyWorld = Boolean(producto.esTiendaBabyWorld);
    const tipoItem = esBabyWorld ? 'juguete' : 'producto';
    const iconoItem = esBabyWorld ? '🧸' : '✨';

    const facilidadesPago = producto.facilidadesPagoTexto?.trim()
      ? producto.facilidadesPagoTexto.trim()
      : esBabyWorld
      ? precioNum >= 50000
        ? `pago contra entrega en toda Colombia, Nequi/transferencia o a cuotas sin tarjeta con Addi (hasta 3 cuotas de ${cuotaAddiFmt} sin interés) y Sistecrédito (envío gratis desde $150.000 en Cali, Palmira, Buga, Tuluá y alrededores, y desde $300.000 a toda Colombia)`
        : 'pago contra entrega en toda Colombia, Nequi/transferencia, Sistecrédito o Addi en compras desde $50.000 (envío gratis desde $150.000 en Cali, Palmira, Buga, Tuluá y alrededores, y desde $300.000 a toda Colombia)'
      : `transferencia, pago en línea y envíos a toda Colombia${producto.ciudad?.trim() ? ` (domicilio en ${producto.ciudad.trim()})` : ''}`;

    const buildFallback = (): CopyRedesAliado => {
      const desc = (
        producto.descripcionWeb ||
        producto.descripcion ||
        (esBabyWorld ? 'Ideal para regalar y sorprender en casa.' : 'Excelente calidad y entrega garantizada.')
      )
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 180);

      const hashtagsBase = this.construirHashtagsFallback(tienda, producto.categoria, esBabyWorld);

      if (estilo === 'marketplace') {
        return {
          titulo: producto.nombre.slice(0, 85),
          texto: `🛍️ ${producto.nombre} — ${precioFmt} COP\n👉 Míralo, fotos y pedido directo aquí: {{URL}}\n\n✨ ${desc}\n\n✅ Producto nuevo y garantizado.\n💳 Paga fácil con ${facilidadesPago} 🚚.`,
          hashtags: hashtagsBase,
          usadoIa: false,
        };
      }
      if (estilo === 'instagram') {
        return {
          titulo: producto.nombre.slice(0, 85),
          texto: `✨ *${producto.nombre}* — Solo ${precioFmt} COP ${iconoItem}\n👉 Pídelo aquí: {{URL}}\n\n${desc}\n\n💳 Paga fácil con ${facilidadesPago}.`,
          hashtags: esBabyWorld
            ? ['#JuguetesColombia', '#RegalosInfantiles', '#MamasColombia', '#BabyWorld']
            : hashtagsBase,
          usadoIa: false,
        };
      }
      return {
        titulo: producto.nombre.slice(0, 85),
        texto: `${iconoItem} *${producto.nombre}* — *${precioFmt} COP*\n👉 Míralo o pídelo aquí: {{URL}}\n\n✨ ${desc}\n💳 Disponible con ${facilidadesPago} (${tienda}).`,
        hashtags: hashtagsBase,
        usadoIa: false,
      };
    };

    if (!usarIa || !this.estadoClaves.tieneClaveTexto) {
      return buildFallback();
    }

    const guiaEstilo =
      estilo === 'marketplace'
        ? 'Anuncio directo para Facebook Marketplace / grupos de ventas: Línea 1 gancho corto con el nombre del producto y precio en COP; Línea 2 llamado a la acción con {{URL}}; luego beneficios concretos, producto nuevo y las facilidades de pago disponibles.'
        : estilo === 'instagram'
        ? `Caption cercano para Instagram / TikTok / Reels: Línea 1 gancho atractivo con nombre del ${tipoItem} y precio en COP; Línea 2 {{URL}} visible (útil para copiar a Facebook o sticker de enlace en Historias); luego tono entusiasta de recomendador, facilidades de pago disponibles y 3-5 hashtags relevantes.`
        : 'Mensaje breve, cálido y persuasivo para Estados de WhatsApp o chat directo: Línea 1 nombre/gancho + precio en COP; Línea 2 {{URL}} visible sin tener que abrir "Leer más"; luego 2-3 líneas con beneficios clave y facilidades de pago disponibles.';

    const prompt = `Eres un experto en Social Selling en Colombia ayudando a un aliado independiente que recomienda productos de "${tienda}".
Escribe un texto en español de Colombia listo para copiar y publicar, desde la voz de un recomendador/vendedor cercano (no suenes como robot).

Datos del ${tipoItem}:
- Nombre: ${producto.nombre}
- Categoría: ${producto.categoria || 'General'}
- Marca: ${producto.marca || 'N/A'}
- Precio al público: ${precioFmt} COP
- Medios de pago disponibles: ${facilidadesPago}
- Descripción: ${(producto.descripcionWeb || producto.descripcion || '').slice(0, 450) || 'Producto de excelente calidad'}

Formato solicitado (${estilo}):
${guiaEstilo}

Estructura obligatoria del campo "texto":
- Línea 1: Gancho breve atractivo con el nombre del producto y el precio ${precioFmt} COP (SIN poner el enlace aquí).
- Línea 2: Llamado a la acción corto seguido de exactamente {{URL}} (ejemplo: 👉 Míralo o pídelo aquí: {{URL}}).
- Línea 3 en adelante (después de una línea en blanco): Beneficios concretos y mención natural de los medios de pago disponibles indicados arriba, breve y fácil de escanear.

Reglas estrictas:
- {{URL}} debe ir OBLIGATORIAMENTE en la línea 2 (nunca solo en la línea 1 ni al final del mensaje), usando exactamente el marcador literal {{URL}} (no inventes otro enlace).
- Incluye el precio ${precioFmt}.
- Menciona solo las facilidades de pago indicadas arriba en "Medios de pago disponibles" (NUNCA menciones "sistema de separado" ni "plan separe", y NO menciones Addi si no aparece en "Medios de pago disponibles").
- No inventes garantías ni promociones falsas que no estén en la descripción.
- "titulo": título atractivo máximo 80 caracteres (útil para Marketplace).
- "texto": el mensaje completo respetando el orden Gancho+Precio (línea 1) -> {{URL}} (línea 2) -> beneficios y medios de pago.
- "hashtags": 3 a 5 hashtags en español relevantes para "${tienda}" y la categoría del producto.`;

    const body = {
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.7,
        responseMimeType: 'application/json',
        responseSchema: {
          type: 'OBJECT',
          properties: {
            titulo: { type: 'STRING' },
            texto: { type: 'STRING' },
            hashtags: { type: 'ARRAY', items: { type: 'STRING' } },
          },
          required: ['titulo', 'texto', 'hashtags'],
        },
      },
    };

    const modelosATratar = Array.from(new Set([this.modeloTexto, ...MODELOS_TEXTO_FALLBACK]));
    let json: any;

    for (const mod of modelosATratar) {
      try {
        json = await this.llamar(mod, body, 18_000, 'texto');
        if (json?.candidates?.[0]?.content?.parts) break;
      } catch (e: any) {
        if (this.esErrorFacturacion(e)) break;
        // continúa con el siguiente fallback
      }
    }

    const textoPart = json?.candidates?.[0]?.content?.parts?.find((p: any) => typeof p.text === 'string')?.text;
    if (!textoPart) {
      return buildFallback();
    }

    try {
      const crudo = JSON.parse(textoPart);
      let texto = String(crudo?.texto || '').trim();
      if (!texto) return buildFallback();
      texto = this.posicionarUrlArriba(texto);
      const hashtags = Array.isArray(crudo?.hashtags)
        ? crudo.hashtags.map((h: any) => String(h || '').trim()).filter(Boolean).slice(0, 6)
        : [];
      return {
        titulo: String(crudo?.titulo || producto.nombre).slice(0, 90).trim(),
        texto: texto.slice(0, 1400),
        hashtags,
        usadoIa: true,
      };
    } catch {
      return buildFallback();
    }
  }

  /**
   * Garantiza que {{URL}} aparezca siempre en la línea 2 (justo debajo del gancho + precio),
   * evitando que quede oculto al final tras "Ver más" o en frío en la línea 1.
   */
  private posicionarUrlArriba(rawTexto: string): string {
    const lines = rawTexto.split(/\r?\n/);
    const nonEmptyIdx = lines
      .map((l, idx) => (l.trim().length > 0 ? idx : -1))
      .filter((idx) => idx !== -1);

    if (nonEmptyIdx.length === 0) {
      return '👉 Míralo o pídelo aquí: {{URL}}';
    }

    const urlIdx = lines.findIndex((l) => l.includes('{{URL}}'));

    if (urlIdx === -1) {
      const firstIdx = nonEmptyIdx[0];
      const nextIsEmpty = lines[firstIdx + 1]?.trim() === '';
      lines.splice(firstIdx + 1, 0, ...(nextIsEmpty ? ['👉 Míralo o pídelo aquí: {{URL}}'] : ['👉 Míralo o pídelo aquí: {{URL}}', '']));
      return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
    }

    const posInNonEmpty = nonEmptyIdx.indexOf(urlIdx);

    if (posInNonEmpty === 0 && nonEmptyIdx.length >= 2) {
      const sinUrl = lines[urlIdx]
        .replace(/\{\{URL\}\}/g, '')
        .replace(/[^\p{L}\p{N}\s]+/gu, '')
        .trim();
      if (sinUrl.length < 15) {
        const urlLine = lines[urlIdx].trim();
        lines.splice(urlIdx, 1);
        const updatedNonEmpty = lines
          .map((l, idx) => (l.trim().length > 0 ? idx : -1))
          .filter((idx) => idx !== -1);
        const firstIdx = updatedNonEmpty[0];
        if (firstIdx !== undefined) {
          const nextIsEmpty = lines[firstIdx + 1]?.trim() === '';
          lines.splice(firstIdx + 1, 0, ...(nextIsEmpty ? [urlLine] : [urlLine, '']));
        } else {
          lines.unshift(urlLine);
        }
        return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
      }
    }

    if (posInNonEmpty >= 2) {
      const urlLine = lines[urlIdx].trim();
      lines.splice(urlIdx, 1);
      const firstIdx = nonEmptyIdx[0];
      const nextIsEmpty = lines[firstIdx + 1]?.trim() === '';
      lines.splice(firstIdx + 1, 0, ...(nextIsEmpty ? [urlLine] : [urlLine, '']));
      return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
    }

    return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  // ── Infraestructura ──────────────────────────────────────────────────────────
  private async llamar(
    modelo: string,
    body: unknown,
    timeoutMs: number,
    tipo: 'texto' | 'imagen' = 'texto',
  ): Promise<any> {
    const MAX_INTENTOS = 3;
    const apiKey = tipo === 'imagen' ? this.apiKeyImagen : this.apiKeyTexto; // falla de inmediato (sin reintentos) si no está configurada
    let ultimoError: unknown;

    for (let intento = 1; intento <= MAX_INTENTOS; intento++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const res = await fetch(`${API_BASE}/${modelo}:generateContent`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
          body: JSON.stringify(body),
          signal: controller.signal,
        });
        const json: any = await res.json().catch(() => ({}));
        if (res.ok) return json;
        throw new GeminiError(json?.error?.message || `HTTP ${res.status}`, res.status);
      } catch (e: any) {
        ultimoError = e?.name === 'AbortError' ? new GeminiError('Tiempo de espera agotado', 504) : e;
        if (!this.esReintentable(ultimoError) || intento === MAX_INTENTOS) break;
        await new Promise((r) => setTimeout(r, 1500 * intento));
      } finally {
        clearTimeout(timer);
      }
    }
    throw ultimoError;
  }

  private esErrorFacturacion(e: unknown): boolean {
    if (!(e instanceof GeminiError)) return false;
    if (e.status === 402) return true;
    return e.status === 429 && RE_SIN_FACTURACION.test(e.message);
  }

  private esReintentable(e: unknown): boolean {
    if (this.esErrorFacturacion(e)) return false;
    if (!(e instanceof GeminiError)) return true; // errores de red
    if (e.status === 429) return true;
    return e.status >= 500;
  }

  private traducirError(e: unknown, accion: string): Error {
    if (e instanceof ServiceUnavailableException) return e;
    if (e instanceof GeminiError) {
      this.logger.error(`Gemini (${accion}) → ${e.status}: ${e.message}`);
      if (e.status === 402) {
        return new ServiceUnavailableException(
          'Se agotaron los créditos de Gemini AI Studio. Recarga saldo en Google AI Studio (Billing) para continuar usando la IA.',
        );
      }
      if (e.status === 429 && RE_SIN_FACTURACION.test(e.message)) {
        return new ServiceUnavailableException(
          'La clave de Gemini no tiene facturación activa para esta función. Actívala en Google AI Studio (Billing) e intenta de nuevo.',
        );
      }
      if (e.status === 429) {
        return new ServiceUnavailableException('La IA está saturada en este momento. Espera un minuto e intenta de nuevo.');
      }
      if (e.status === 400 || e.status === 403) {
        return new ServiceUnavailableException(`No se pudo ${accion}: la clave de Gemini es inválida o no tiene permisos.`);
      }
      if (e.status === 504) {
        return new ServiceUnavailableException(`La IA tardó demasiado en ${accion}. Intenta de nuevo.`);
      }
    } else {
      this.logger.error(`Gemini (${accion}) → error de red: ${(e as any)?.message}`);
    }
    return new ServiceUnavailableException(`No se pudo ${accion} con la IA. Intenta de nuevo en unos minutos.`);
  }

  private sanitizarAnalisis(crudo: any, categorias: CategoriaContexto[]): AnalisisProducto {
    const txt = (v: unknown, max: number) => String(v ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, max);
    const idsValidos = new Set(categorias.map((c) => c.id));

    const categoriaId = Number.isInteger(crudo?.categoriaId) && idsValidos.has(crudo.categoriaId) ? crudo.categoriaId : null;
    let nuevaCategoria: AnalisisProducto['nuevaCategoria'] = null;
    if (!categoriaId && crudo?.nuevaCategoria?.nombre) {
      const padreId = Number.isInteger(crudo.nuevaCategoria.padreId) && idsValidos.has(crudo.nuevaCategoria.padreId)
        ? crudo.nuevaCategoria.padreId
        : null;
      nuevaCategoria = { nombre: txt(crudo.nuevaCategoria.nombre, 60), padreId };
    }

    const prefijo = txt(crudo?.prefijoSku, 3).toUpperCase().replace(/[^A-Z]/g, '');
    const sufijo = txt(crudo?.sufijoSku, 4).toUpperCase().replace(/[^A-Z0-9]/g, '');

    return {
      nombre: txt(crudo?.nombre, 70) || 'Producto sin nombre',
      descripcion: txt(crudo?.descripcion, 130),
      descripcionWeb: txt(crudo?.descripcionWeb, 3000),
      marca: txt(crudo?.marca, 60),
      presentacion: txt(crudo?.presentacion, 80),
      etapaTalla: txt(crudo?.etapaTalla, 40),
      tipoProducto: txt(crudo?.tipoProducto, 40),
      detalles: Array.isArray(crudo?.detalles) ? crudo.detalles.map((d: unknown) => txt(d, 120)).filter(Boolean).slice(0, 6) : [],
      categoriaId,
      nuevaCategoria,
      prefijoSku: prefijo.length === 3 ? prefijo : 'PRD',
      sufijoSku: sufijo || 'U',
      advertencia: txt(crudo?.advertencia, 200),
    };
  }
}
