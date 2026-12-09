import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import * as fs from 'fs';
import { basename, join } from 'path';
import { PrismaService } from '../../prisma/prisma.service';
import { GeminiService, ImagenEntrada, EmpresaContextoIa } from './gemini.service';
import { IaCuotaService } from './ia-cuota.service';
import { ImagenEstandarService, OpcionesLogo, PosicionLogo } from './imagen-estandar.service';
import {
  CrearProductoIaDto,
  RegenerarImagenIaDto,
  ActualizarBorradorIaDto,
  RegistrarCompartidoDto,
} from './dto/ia-productos.dto';
import { v2 as cloudinary } from 'cloudinary';

function slugify(text: string): string {
  return text
    .toString()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

@Injectable()
export class IaProductosService {
  private readonly logger = new Logger(IaProductosService.name);
  private readonly logoCache = new Map<string, { buffer: Buffer; expiresAt: number }>();
  private readonly LOGO_CACHE_TTL_MS = 10 * 60 * 1000;
  private readonly LOGO_CACHE_MAX_SIZE = 50;

  constructor(
    private readonly prisma: PrismaService,
    private readonly gemini: GeminiService,
    private readonly iaCuota: IaCuotaService,
    private readonly imagenEstandar: ImagenEstandarService,
  ) {
    cloudinary.config({
      cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
      api_key: process.env.CLOUDINARY_API_KEY,
      api_secret: process.env.CLOUDINARY_API_SECRET,
    });
  }

  private async obtenerContextoEmpresaIa(empresaId: number): Promise<EmpresaContextoIa> {
    const [empresa, config] = await Promise.all([
      (this.prisma as any).empresa.findUnique({
        where: { id: empresaId },
        select: {
          nombre: true,
          nombreComercial: true,
          municipio: true,
          actividadEconomica: true,
          slogan: true,
        },
      }),
      (this.prisma as any).configuracionTienda.findUnique({
        where: { empresaId },
        select: {
          nombreTienda: true,
          slugTienda: true,
        },
      }),
    ]);

    const nombreConfig = config?.nombreTienda && config.nombreTienda !== 'Edatia Demo SAS'
      ? String(config.nombreTienda).trim()
      : '';
    const nombreTienda =
      nombreConfig ||
      empresa?.nombreComercial?.trim() ||
      empresa?.nombre?.trim() ||
      'Tienda Virtual';

    return {
      nombreTienda,
      giro: empresa?.slogan?.trim() || empresa?.actividadEconomica?.trim() || null,
      ciudad: empresa?.municipio?.trim() || null,
      slugTienda: config?.slugTienda || null,
    };
  }

  async obtenerCuotaIa(empresaId: number) {
    return this.iaCuota.obtenerResumenEmpresa(empresaId, false);
  }

  /**
   * Retorna si la empresa cuenta con logo configurado (tienda virtual o perfil ERP) y su URL.
   */
  async obtenerInfoLogoEmpresa(empresaId: number): Promise<{
    tieneLogo: boolean;
    logoUrl: string | null;
    nombreEmpresa: string;
  }> {
    const [empresa, config] = await Promise.all([
      (this.prisma as any).empresa.findUnique({
        where: { id: empresaId },
        select: { nombre: true, nombreComercial: true, logo: true },
      }),
      (this.prisma as any).configuracionTienda.findUnique({
        where: { empresaId },
        select: { nombreTienda: true, logoUrl: true },
      }),
    ]);

    const logoUrl = config?.logoUrl?.trim() || empresa?.logo?.trim() || null;
    const nombreConfig =
      config?.nombreTienda && config.nombreTienda !== 'Edatia Demo SAS'
        ? String(config.nombreTienda).trim()
        : '';
    const nombreEmpresa =
      nombreConfig ||
      empresa?.nombreComercial?.trim() ||
      empresa?.nombre?.trim() ||
      'Tu Empresa';

    return {
      tieneLogo: Boolean(logoUrl),
      logoUrl,
      nombreEmpresa,
    };
  }

  private async obtenerBufferLogoEmpresa(empresaId: number): Promise<Buffer | null> {
    const { logoUrl } = await this.obtenerInfoLogoEmpresa(empresaId);
    if (!logoUrl) return null;

    const cacheKey = `${empresaId}:${logoUrl}`;
    const ahora = Date.now();
    const cached = this.logoCache.get(cacheKey);
    if (cached && cached.expiresAt > ahora) {
      return cached.buffer;
    }

    let buffer: Buffer | null = null;

    try {
      if (logoUrl.startsWith('data:image/')) {
        const commaIdx = logoUrl.indexOf(',');
        if (commaIdx !== -1) {
          buffer = Buffer.from(logoUrl.slice(commaIdx + 1), 'base64');
        }
      } else if (/^https?:\/\//i.test(logoUrl)) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 8000);
        try {
          const resp = await fetch(logoUrl, { signal: controller.signal });
          if (resp.ok) {
            const ab = await resp.arrayBuffer();
            if (ab.byteLength > 0 && ab.byteLength <= 10 * 1024 * 1024) {
              buffer = Buffer.from(ab as any);
            }
          }
        } finally {
          clearTimeout(timer);
        }
      } else {
        const safeFile = basename(logoUrl.split('?')[0]);
        const localPath = join(
          __dirname,
          '..',
          '..',
          '..',
          'uploads',
          `empresa_${empresaId}`,
          safeFile,
        );
        if (fs.existsSync(localPath)) {
          buffer = fs.readFileSync(localPath);
        }
      }
    } catch (err: any) {
      this.logger.warn(
        `No se pudo cargar el logo de empresaId ${empresaId}: ${err?.message || err}`,
      );
      return null;
    }

    if (!buffer || buffer.length === 0) return null;

    if (this.logoCache.size >= this.LOGO_CACHE_MAX_SIZE) {
      const oldestKey = this.logoCache.keys().next().value;
      if (oldestKey) this.logoCache.delete(oldestKey);
    }
    this.logoCache.set(cacheKey, {
      buffer,
      expiresAt: ahora + this.LOGO_CACHE_TTL_MS,
    });

    return buffer;
  }

  private async resolverOpcionesLogo(
    empresaId: number,
    incluirLogo?: boolean,
    posicionLogo?: PosicionLogo,
    obligatorio = false,
  ): Promise<OpcionesLogo | undefined> {
    if (!incluirLogo && !obligatorio) return undefined;

    const logoBuffer = await this.obtenerBufferLogoEmpresa(empresaId);
    if (!logoBuffer) {
      if (obligatorio) {
        throw new BadRequestException(
          'Tu empresa aún no tiene un logo configurado. Súbelo primero en Configuración de Empresa o Tienda Virtual.',
        );
      }
      this.logger.warn(
        `Se solicitó incluir logo para empresaId ${empresaId}, pero no se encontró un logo válido. Se generará la imagen limpia.`,
      );
      return undefined;
    }

    return {
      logoBuffer,
      posicion: posicionLogo || 'auto',
    };
  }

  /**
   * Pipeline completo para crear un producto borrador asistido por IA:
   *  1. Valida archivos (1 a 3 fotos).
   *  2. Normaliza las fotos de entrada.
   *  3. Carga categorías y marcas existentes de la empresa para pasarlas como contexto a Gemini.
   *  4. Analiza las fotos con Gemini (nombre, descripción, categoría, talla, marca, SKU sugerido).
   *  5. Resuelve la categoría (asigna existente o crea una nueva si la IA la propone).
   *  6. Resuelve la marca (asocia o crea si aplica).
   *  7. Genera la imagen de estudio (fondo blanco) con Gemini Image (con fallback si falla)
   *     y monta el logo en la mejor esquina con sharp.
   *  8. Sube las imágenes resultantes y originales a Cloudinary.
   *  9. Guarda el producto en la BD con publicadoWeb = false y stock = 0.
   */
  async crearBorrador(
    empresaId: number,
    archivos: Express.Multer.File[],
    dto: CrearProductoIaDto,
    usuarioId?: number,
  ) {
    if (!archivos || archivos.length === 0) {
      throw new BadRequestException('Debes subir al menos una foto del producto.');
    }
    if (archivos.length > 3) {
      throw new BadRequestException('Puedes subir máximo 3 fotos por producto.');
    }

    // 1. Normalizar fotos
    const fotosNormalizadas: { buffer: Buffer; mimeType: string }[] = [];
    for (const file of archivos) {
      const buffer = await this.imagenEstandar.normalizarEntrada(file.buffer);
      fotosNormalizadas.push({ buffer, mimeType: 'image/jpeg' });
    }

    // 2. Obtener categorías, marcas y contexto de la empresa
    const [categoriasRaw, marcasRaw, contextoEmpresa] = await Promise.all([
      (this.prisma as any).categoria.findMany({
        where: { empresaId, activo: true },
        include: { parent: { select: { nombre: true } } },
      }),
      (this.prisma as any).marca.findMany({
        where: { empresaId, activo: true },
        select: { id: true, nombre: true },
      }),
      this.obtenerContextoEmpresaIa(empresaId),
    ]);

    const categoriasContexto = categoriasRaw.map((c: any) => ({
      id: c.id,
      nombre: c.nombre,
      padre: c.parent?.nombre || null,
    }));
    const marcasLista = marcasRaw.map((m: any) => m.nombre);

    // 3. Analizar con Gemini
    await this.iaCuota.verificarCupo(empresaId, 'TEXTO', 1);
    const entradasIa: ImagenEntrada[] = fotosNormalizadas.map((f) => ({
      data: f.buffer,
      mimeType: f.mimeType,
    }));
    let aiData;
    try {
      aiData = await this.gemini.analizarProducto(
        entradasIa,
        categoriasContexto,
        marcasLista,
        dto.notas,
        contextoEmpresa,
      );
      await this.iaCuota.registrarConsumo({
        empresaId,
        usuarioId,
        tipo: 'ANALISIS_PRODUCTO',
        categoria: 'TEXTO',
        modelo: this.gemini.modeloTexto,
        exitoso: true,
      });
    } catch (err: any) {
      await this.iaCuota.registrarConsumo({
        empresaId,
        usuarioId,
        tipo: 'ANALISIS_PRODUCTO',
        categoria: 'TEXTO',
        modelo: this.gemini.modeloTexto,
        exitoso: false,
        errorDetalle: err?.message,
      });
      throw err;
    }

    // 4. Resolver Categoría
    let categoriaId = aiData.categoriaId;
    if (!categoriaId && aiData.nuevaCategoria?.nombre) {
      categoriaId = await this.asegurarCategoria(
        empresaId,
        aiData.nuevaCategoria.nombre,
        aiData.nuevaCategoria.padreId,
      );
    }

    // 5. Resolver Marca
    let marcaId: number | null = null;
    if (aiData.marca && aiData.marca.trim()) {
      marcaId = await this.asegurarMarca(empresaId, aiData.marca.trim());
    }

    // 6. Generar SKU único
    const sku = await this.generarSkuUnico(
      empresaId,
      aiData.prefijoSku,
      aiData.sufijoSku,
    );

    // 7. Procesar imágenes: Formato 1:1 estándar centrado (con logo opcional de la empresa)
    const opcionesLogo = await this.resolverOpcionesLogo(
      empresaId,
      dto.incluirLogo,
      dto.posicionLogo,
      false,
    );
    const imagenesFinalesUrls: string[] = [];
    const imagenesOriginalesUrls: string[] = [];
    let advertenciaCupoImagen: string | null = null;

    for (let i = 0; i < fotosNormalizadas.length; i++) {
      const foto = fotosNormalizadas[i];
      let bufferBaseEstudio = foto.buffer;
      let usoIaEstudio = false;

      let cupoImagenOk = false;
      try {
        await this.iaCuota.verificarCupo(empresaId, 'IMAGEN', 1);
        cupoImagenOk = true;
      } catch (err: any) {
        if (!advertenciaCupoImagen) {
          advertenciaCupoImagen = err?.message || 'Cupo mensual de fotos de estudio con IA agotado.';
        }
        this.logger.warn(`Cupo imagen IA agotado para empresaId ${empresaId}: ${advertenciaCupoImagen}`);
      }

      if (cupoImagenOk) {
        // Intentar transformación de estudio con Gemini
        try {
          bufferBaseEstudio = await this.gemini.generarImagenEstudio({
            data: foto.buffer,
            mimeType: foto.mimeType,
          });
          usoIaEstudio = true;
          await this.iaCuota.registrarConsumo({
            empresaId,
            usuarioId,
            tipo: 'IMAGEN_ESTUDIO',
            categoria: 'IMAGEN',
            modelo: this.gemini.modeloImagen,
            exitoso: true,
          });
        } catch (err: any) {
          await this.iaCuota.registrarConsumo({
            empresaId,
            usuarioId,
            tipo: 'IMAGEN_ESTUDIO',
            categoria: 'IMAGEN',
            modelo: this.gemini.modeloImagen,
            exitoso: false,
            errorDetalle: err?.message,
          });
          this.logger.warn(
            `No se pudo generar fondo de estudio con Gemini para imagen ${i + 1}: ${err.message}. Se usará la foto normalizada centrada en blanco.`,
          );
        }
      }

      // Estandarizar imagen (cuadrada 1:1, centrada, fondo blanco limpio y logo opcional)
      const { imagen: bufferEstandar } = await this.imagenEstandar.componer(
        bufferBaseEstudio,
        opcionesLogo,
      );

      // Subir a Cloudinary (estándar)
      const sufijo = fotosNormalizadas.length > 1 ? `-${i + 1}` : '';
      const publicId = `${sku}${sufijo}`;
      const urlEstandar = await this.subirACloudinary(
        bufferEstandar,
        `edatia_erp/empresa_${empresaId}/productos`,
        publicId,
      );
      imagenesFinalesUrls.push(urlEstandar);

      // Subir también la foto original (para poder regenerar o revertir)
      const urlOriginal = await this.subirACloudinary(
        foto.buffer,
        `edatia_erp/empresa_${empresaId}/productos/originales`,
        `${sku}${sufijo}-orig`,
      );
      imagenesOriginalesUrls.push(urlOriginal);
    }

    // 8. Armar precios y slug
    const precioNumerico = Number(dto.precio);
    const precios = Array(11).fill(0);
    precios[0] = precioNumerico;

    const baseSlug = slugify(aiData.nombre);
    const slug = `${baseSlug}-${sku.toLowerCase()}`;

    const advertenciaFinal =
      [aiData.advertencia, advertenciaCupoImagen].filter(Boolean).join(' · ') || null;

    // 9. Guardar Producto en BD
    const metadataWeb = {
      imagenes: imagenesFinalesUrls,
      imagenesOriginales: imagenesOriginalesUrls,
      detalles: aiData.detalles,
      marca: aiData.marca,
      presentacion: aiData.presentacion,
      etapaTalla: aiData.etapaTalla,
      tipoProducto: aiData.tipoProducto,
      ia: {
        modeloTexto: this.gemini.modeloTexto,
        modeloImagen: this.gemini.modeloImagen,
        fecha: new Date().toISOString(),
        advertencia: advertenciaFinal,
      },
      compartido: {
        whatsapp: null,
        marketplace: null,
      },
    };

    const productoCreado = await (this.prisma as any).producto.create({
      data: {
        empresaId,
        sku,
        nombre: aiData.nombre,
        descripcion: aiData.descripcion,
        descripcionWeb: aiData.descripcionWeb,
        precioBase: precioNumerico,
        precioWeb: precioNumerico,
        precios,
        imagen: imagenesFinalesUrls[0],
        categoriaId: categoriaId || null,
        marcaId: marcaId || null,
        activo: true,
        publicadoWeb: false, // 🔒 Borrador: el usuario decide cuándo publicarlo
        esDestacado: false,
        slug,
        tipoIva: 'EXENTO',
        manejaBodega: true,
        costoPromedio: 0,
        costo: 0,
        stockMinimo: 0,
        puntoReorden: 0,
        metadataWeb,
      },
      include: {
        categoria: { select: { id: true, nombre: true } },
        marca: { select: { id: true, nombre: true } },
      },
    });

    return {
      producto: productoCreado,
      advertencia: advertenciaFinal,
      imagenesGeneradas: imagenesFinalesUrls,
      imagenesOriginales: imagenesOriginalesUrls,
    };
  }

  /**
   * Regenera o altera una imagen específica de un producto borrador.
   * - modo 'ia': vuelve a pasar por Gemini Image y remonta logo.
   * - modo 'original': toma la foto original directa y solo le monta el logo.
   */
  async regenerarImagen(
    empresaId: number,
    productoId: number,
    dto: RegenerarImagenIaDto,
    usuarioId?: number,
  ) {
    const producto = await (this.prisma as any).producto.findFirst({
      where: { id: productoId, empresaId },
    });
    if (!producto) throw new NotFoundException('Producto no encontrado');

    const meta = (producto.metadataWeb as Record<string, any>) || {};
    const originales: string[] = Array.isArray(meta.imagenesOriginales)
      ? meta.imagenesOriginales
      : [];
    const imagenesActuales: string[] = Array.isArray(meta.imagenes)
      ? [...meta.imagenes]
      : [];

    const urlOrig = originales[dto.indice];
    if (!urlOrig) {
      throw new BadRequestException(
        `No se encontró la foto original del índice ${dto.indice}`,
      );
    }

    // Descargar buffer de la imagen original
    const resp = await fetch(urlOrig);
    if (!resp.ok) {
      throw new BadRequestException(
        'No se pudo recuperar la imagen original desde el almacenamiento',
      );
    }
    const arrayBuffer = await resp.arrayBuffer();
    const origBuffer: Buffer = Buffer.from(arrayBuffer as any);

    let bufferProcesar: Buffer = origBuffer;
    if (dto.modo === 'ia') {
      await this.iaCuota.verificarCupo(empresaId, 'IMAGEN', 1);
      try {
        bufferProcesar = await this.gemini.generarImagenEstudio(
          { data: origBuffer, mimeType: 'image/jpeg' },
          dto.instruccion,
        );
        await this.iaCuota.registrarConsumo({
          empresaId,
          usuarioId,
          productoId,
          tipo: 'IMAGEN_ESTUDIO',
          categoria: 'IMAGEN',
          modelo: this.gemini.modeloImagen,
          exitoso: true,
        });
      } catch (err: any) {
        await this.iaCuota.registrarConsumo({
          empresaId,
          usuarioId,
          productoId,
          tipo: 'IMAGEN_ESTUDIO',
          categoria: 'IMAGEN',
          modelo: this.gemini.modeloImagen,
          exitoso: false,
          errorDetalle: err?.message,
        });
        throw err;
      }
    }

    const opcionesLogo = await this.resolverOpcionesLogo(
      empresaId,
      dto.incluirLogo,
      dto.posicionLogo,
      false,
    );
    const { imagen: bufferEstandar } = await this.imagenEstandar.componer(
      bufferProcesar,
      opcionesLogo,
    );

    const sufijo =
      originales.length > 1 ? `-${dto.indice + 1}` : '';
    const publicId = `${producto.sku}${sufijo}-regen-${Date.now().toString().slice(-4)}`;
    const nuevaUrl = await this.subirACloudinary(
      bufferEstandar,
      `edatia_erp/empresa_${empresaId}/productos`,
      publicId,
    );

    const urlAnterior = imagenesActuales[dto.indice];
    imagenesActuales[dto.indice] = nuevaUrl;

    const metadataActualizada = {
      ...meta,
      imagenes: imagenesActuales,
    };

    const productoActualizado = await (this.prisma as any).producto.update({
      where: { id: productoId },
      data: {
        imagen: imagenesActuales[0],
        metadataWeb: metadataActualizada,
      },
    });

    // Limpiar en Cloudinary la versión reemplazada para no acumular archivos huérfanos
    if (
      urlAnterior &&
      urlAnterior !== nuevaUrl &&
      !imagenesActuales.includes(urlAnterior) &&
      !originales.includes(urlAnterior)
    ) {
      await this.destruirEnCloudinarySiEsDeEmpresa(empresaId, urlAnterior);
    }

    return {
      producto: productoActualizado,
      nuevaImagenUrl: nuevaUrl,
      indice: dto.indice,
    };
  }

  /**
   * Actualiza datos básicos del borrador (nombre, precio, descripciones, categoría)
   */
  async actualizarBorrador(
    empresaId: number,
    productoId: number,
    dto: ActualizarBorradorIaDto,
  ) {
    const producto = await (this.prisma as any).producto.findFirst({
      where: { id: productoId, empresaId },
    });
    if (!producto) throw new NotFoundException('Producto no encontrado');

    const dataUpdate: any = {};
    if (dto.nombre) {
      dataUpdate.nombre = dto.nombre;
      dataUpdate.slug = `${slugify(dto.nombre)}-${producto.sku.toLowerCase()}`;
    }
    if (dto.descripcion !== undefined) dataUpdate.descripcion = dto.descripcion;
    if (dto.descripcionWeb !== undefined)
      dataUpdate.descripcionWeb = dto.descripcionWeb;
    if (dto.precio !== undefined) {
      const precioNum = Number(dto.precio);
      dataUpdate.precioBase = precioNum;
      dataUpdate.precioWeb = precioNum;
      const precios = Array(11).fill(0);
      precios[0] = precioNum;
      dataUpdate.precios = precios;
    }
    if (dto.categoriaId !== undefined) {
      dataUpdate.categoriaId = dto.categoriaId || null;
    }

    return (this.prisma as any).producto.update({
      where: { id: productoId },
      data: dataUpdate,
      include: {
        categoria: { select: { id: true, nombre: true } },
        marca: { select: { id: true, nombre: true } },
      },
    });
  }

  /**
   * Registra la fecha de publicación en WhatsApp o Marketplace para métricas del vendedor
   */
  async registrarCompartido(
    empresaId: number,
    productoId: number,
    dto: RegistrarCompartidoDto,
  ) {
    const producto = await (this.prisma as any).producto.findFirst({
      where: { id: productoId, empresaId },
    });
    if (!producto) throw new NotFoundException('Producto no encontrado');

    const meta = (producto.metadataWeb as Record<string, any>) || {};
    const compartido = meta.compartido || {};

    const nuevoCompartido = {
      ...compartido,
      [dto.red]: new Date().toISOString(),
    };

    await (this.prisma as any).producto.update({
      where: { id: productoId },
      data: {
        metadataWeb: {
          ...meta,
          compartido: nuevoCompartido,
        },
      },
    });

    return { success: true, red: dto.red, fecha: nuevoCompartido[dto.red] };
  }

  /**
   * Genera textos optimizados de publicación web (nombreWeb, slug, etiquetaSeo, metaDescripcion, descripcionWeb)
   * a partir de los datos registrados del producto y de su imagen (si existe) utilizando Gemini.
   */
  async generarInfoPublicacion(
    empresaId: number,
    productoId: number,
    imageUrlParam?: string,
    usuarioId?: number,
  ) {
    const producto = await (this.prisma as any).producto.findFirst({
      where: { id: productoId, empresaId },
      include: {
        categoria: { select: { nombre: true } },
        marca: { select: { nombre: true } },
      },
    });
    if (!producto) throw new NotFoundException('Producto no encontrado');

    await this.iaCuota.verificarCupo(empresaId, 'TEXTO', 1);

    const precio = Number(
      producto.precioWeb ||
      producto.precioBase ||
      (Array.isArray(producto.precios) ? producto.precios[0] : 0),
    );

    // Identificar imagen para análisis visual multimodal
    const meta = (producto.metadataWeb as Record<string, any>) || {};
    const candidateUrl: string | null = (imageUrlParam && typeof imageUrlParam === 'string' && imageUrlParam.trim())
      ? imageUrlParam.trim()
      : (producto.imagen || (Array.isArray(meta.imagenes) && meta.imagenes[0]) || null);

    let imagenEntrada: ImagenEntrada | null = null;

    if (candidateUrl && (candidateUrl.startsWith('http://') || candidateUrl.startsWith('https://'))) {
      try {
        let urlDescarga = candidateUrl;
        // Si es Cloudinary, optimizar resolución a ~1000px para acelerar transferencia y consumo de tokens
        if (urlDescarga.includes('res.cloudinary.com') && urlDescarga.includes('/upload/')) {
          if (!urlDescarga.includes('/upload/w_') && !urlDescarga.includes('/upload/c_')) {
            urlDescarga = urlDescarga.replace('/upload/', '/upload/w_1000,c_limit,q_auto/');
          }
        }

        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 8000);
        const resp = await fetch(urlDescarga, { signal: controller.signal });
        clearTimeout(timeout);

        if (resp.ok) {
          const contentType = resp.headers.get('content-type') || 'image/jpeg';
          const ab = await resp.arrayBuffer();
          const buffer = Buffer.from(ab as any);

          if (buffer.length > 0 && buffer.length <= 15 * 1024 * 1024) {
            imagenEntrada = {
              data: buffer,
              mimeType: contentType.startsWith('image/') ? contentType.split(';')[0] : 'image/jpeg',
            };
          }
        }
      } catch (err: any) {
        this.logger.warn(`No se pudo descargar imagen para generarInfoPublicacion (${err?.message || err}). Continuando solo con texto.`);
      }
    }

    const contextoEmpresa = await this.obtenerContextoEmpresaIa(empresaId);

    try {
      const info = await this.gemini.generarInfoPublicacion({
        nombre: producto.nombre,
        descripcion: producto.descripcion,
        descripcionAlterna: producto.descripcionAlterna,
        marca: producto.marca?.nombre,
        categoria: producto.categoria?.nombre,
        sku: producto.sku,
        precio,
        imagen: imagenEntrada,
        empresa: contextoEmpresa,
      });
      await this.iaCuota.registrarConsumo({
        empresaId,
        usuarioId,
        productoId,
        tipo: 'TEXTO_SEO',
        categoria: 'TEXTO',
        modelo: this.gemini.modeloTexto,
        exitoso: true,
      });
      return info;
    } catch (err: any) {
      await this.iaCuota.registrarConsumo({
        empresaId,
        usuarioId,
        productoId,
        tipo: 'TEXTO_SEO',
        categoria: 'TEXTO',
        modelo: this.gemini.modeloTexto,
        exitoso: false,
        errorDetalle: err?.message,
      });
      throw err;
    }
  }

  /**
   * Procesa una foto de producto (archivo cargado o URL) para generarle un fondo
   * de estudio blanco puro (#FFFFFF), centrado 1:1 (1200x1200 px), con logo opcional,
   * y la guarda en Cloudinary y en el producto.
   */
  async procesarImagenEstudio(
    empresaId: number,
    productoId: number,
    bufferEntrada?: Buffer,
    imageUrl?: string,
    incluirLogo?: boolean,
    posicionLogo?: PosicionLogo,
    usuarioId?: number,
  ) {
    const producto = await this.obtenerProducto(empresaId, productoId);
    await this.iaCuota.verificarCupo(empresaId, 'IMAGEN', 1);
    const [bufferOriginal, opcionesLogo] = await Promise.all([
      this.obtenerBufferEntrada(empresaId, bufferEntrada, imageUrl),
      this.resolverOpcionesLogo(empresaId, incluirLogo, posicionLogo, false),
    ]);

    // 1. Normalizar entrada (HEIC, orientación EXIF, max 1536px, JPEG)
    const bufferNormalizado = await this.imagenEstandar.normalizarEntrada(bufferOriginal);

    // 2. Generar imagen de estudio con Gemini
    let bufferIa: Buffer;
    try {
      bufferIa = await this.gemini.generarImagenEstudio({
        data: bufferNormalizado,
        mimeType: 'image/jpeg',
      });
      await this.iaCuota.registrarConsumo({
        empresaId,
        usuarioId,
        productoId,
        tipo: 'IMAGEN_ESTUDIO',
        categoria: 'IMAGEN',
        modelo: this.gemini.modeloImagen,
        exitoso: true,
      });
    } catch (err: any) {
      await this.iaCuota.registrarConsumo({
        empresaId,
        usuarioId,
        productoId,
        tipo: 'IMAGEN_ESTUDIO',
        categoria: 'IMAGEN',
        modelo: this.gemini.modeloImagen,
        exitoso: false,
        errorDetalle: err?.message,
      });
      throw err;
    }

    // 3. Componer a 1200x1200 cuadrado centrado con fondo blanco puro (#FFFFFF) y logo opcional
    const { imagen: bufferFinal } = await this.imagenEstandar.componer(bufferIa, opcionesLogo);

    // 4. Subir a Cloudinary y guardar en el producto
    return this.guardarImagenEnProducto(empresaId, producto, bufferFinal, 'estudio', imageUrl);
  }

  /**
   * Estandariza una foto SIN IA: corrige orientación/HEIC y la centra en un lienzo
   * cuadrado 1:1 (1200x1200 px) rellenando con el color de fondo detectado (o blanco),
   * con logo opcional de la empresa.
   */
  async estandarizarImagen(
    empresaId: number,
    productoId: number,
    bufferEntrada?: Buffer,
    imageUrl?: string,
    incluirLogo?: boolean,
    posicionLogo?: PosicionLogo,
  ) {
    const producto = await this.obtenerProducto(empresaId, productoId);
    const [bufferOriginal, opcionesLogo] = await Promise.all([
      this.obtenerBufferEntrada(empresaId, bufferEntrada, imageUrl),
      this.resolverOpcionesLogo(empresaId, incluirLogo, posicionLogo, false),
    ]);

    const bufferNormalizado = await this.imagenEstandar.normalizarEntrada(bufferOriginal);
    const { imagen: bufferFinal } = await this.imagenEstandar.componer(bufferNormalizado, opcionesLogo);

    return this.guardarImagenEnProducto(empresaId, producto, bufferFinal, 'std', imageUrl);
  }

  /**
   * Estampa el logo de la empresa sobre una imagen existente del producto sin consumir Gemini IA.
   */
  async aplicarLogoImagen(
    empresaId: number,
    productoId: number,
    imageUrl: string,
    posicionLogo?: PosicionLogo,
  ) {
    const producto = await this.obtenerProducto(empresaId, productoId);
    const opcionesLogo = await this.resolverOpcionesLogo(empresaId, true, posicionLogo, true);
    const bufferOriginal = await this.obtenerBufferEntrada(empresaId, undefined, imageUrl);
    const bufferNormalizado = await this.imagenEstandar.normalizarEntrada(bufferOriginal);
    const { imagen: bufferFinal } = await this.imagenEstandar.componer(bufferNormalizado, opcionesLogo);

    return this.guardarImagenEnProducto(empresaId, producto, bufferFinal, 'logo', imageUrl);
  }

  private async obtenerProducto(empresaId: number, productoId: number) {
    const producto = await (this.prisma as any).producto.findFirst({
      where: { id: productoId, empresaId },
    });
    if (!producto) throw new NotFoundException('Producto no encontrado');
    return producto;
  }

  private async obtenerBufferEntrada(
    empresaId: number,
    bufferEntrada?: Buffer,
    imageUrl?: string,
  ): Promise<Buffer> {
    if (bufferEntrada && bufferEntrada.length > 0) {
      return bufferEntrada;
    }
    if (imageUrl && imageUrl.trim()) {
      const url = imageUrl.trim();
      if (/^https?:\/\//i.test(url)) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 12000);
        try {
          const resp = await fetch(url, { signal: controller.signal });
          if (!resp.ok) {
            throw new BadRequestException('No se pudo descargar la imagen desde la URL');
          }
          const ab = await resp.arrayBuffer();
          return Buffer.from(ab as any);
        } catch (e: any) {
          if (e instanceof BadRequestException) throw e;
          throw new BadRequestException('Error al descargar la imagen de la URL: ' + (e?.message || e));
        } finally {
          clearTimeout(timer);
        }
      }
      if (url.startsWith('/')) {
        const safeFile = basename(url.split('?')[0]);
        const localPath = join(
          __dirname,
          '..',
          '..',
          '..',
          'uploads',
          `empresa_${empresaId}`,
          safeFile,
        );
        if (fs.existsSync(localPath)) {
          return fs.readFileSync(localPath);
        }
        throw new BadRequestException('No se encontró el archivo de imagen local para esta empresa');
      }
      throw new BadRequestException('La URL de la imagen debe comenzar por http:// o https://');
    }
    throw new BadRequestException('Debes proporcionar un archivo de imagen o una URL válida');
  }

  /**
   * Sube el buffer final a Cloudinary y lo agrega al producto. Si `imageUrl` ya era una
   * de las imágenes del producto, la reemplaza en la misma posición.
   */
  private async guardarImagenEnProducto(
    empresaId: number,
    producto: any,
    bufferFinal: Buffer,
    etiqueta: string,
    imageUrl?: string,
  ) {
    const timestamp = Date.now();
    const publicId = `${producto.sku || 'prod'}-${etiqueta}-${timestamp.toString().slice(-6)}`;
    const urlSubida = await this.subirACloudinary(
      bufferFinal,
      `edatia_erp/empresa_${empresaId}/productos`,
      publicId,
    );

    const meta = (producto.metadataWeb as Record<string, any>) || {};
    const imagenesActuales: string[] = Array.isArray(meta.imagenes) && meta.imagenes.length > 0
      ? [...meta.imagenes]
      : (producto.imagen ? [producto.imagen] : []);

    let nuevasImagenes: string[];
    let urlReemplazada: string | null = null;
    if (imageUrl && imagenesActuales.includes(imageUrl.trim())) {
      const idx = imagenesActuales.indexOf(imageUrl.trim());
      urlReemplazada = imagenesActuales[idx];
      nuevasImagenes = [...imagenesActuales];
      nuevasImagenes[idx] = urlSubida;
    } else {
      nuevasImagenes = [...imagenesActuales, urlSubida];
    }

    const productoActualizado = await (this.prisma as any).producto.update({
      where: { id: producto.id },
      data: {
        imagen: nuevasImagenes[0] || urlSubida,
        metadataWeb: { ...meta, imagenes: nuevasImagenes },
      },
    });

    const originales: string[] = Array.isArray(meta.imagenesOriginales) ? meta.imagenesOriginales : [];
    if (
      urlReemplazada &&
      urlReemplazada !== urlSubida &&
      !nuevasImagenes.includes(urlReemplazada) &&
      !originales.includes(urlReemplazada)
    ) {
      await this.destruirEnCloudinarySiEsDeEmpresa(empresaId, urlReemplazada);
    }

    return {
      url: urlSubida,
      imagenes: nuevasImagenes,
      producto: productoActualizado,
    };
  }

  // ── Helpers de Base de Datos y Cloudinary ──────────────────────────────────

  private async asegurarCategoria(
    empresaId: number,
    nombre: string,
    padreId?: number | null,
  ): Promise<number> {
    const slug = slugify(nombre);
    let cat = await (this.prisma as any).categoria.findFirst({
      where: { empresaId, slug },
    });
    if (!cat) {
      cat = await (this.prisma as any).categoria.create({
        data: {
          empresaId,
          nombre,
          slug,
          parentId: padreId || null,
          activo: true,
        },
      });
    }
    return cat.id;
  }

  private async asegurarMarca(empresaId: number, nombre: string): Promise<number> {
    const norm = nombre.trim();
    let marca = await (this.prisma as any).marca.findFirst({
      where: { empresaId, nombre: { equals: norm, mode: 'insensitive' } },
    });
    if (!marca) {
      marca = await (this.prisma as any).marca.create({
        data: {
          empresaId,
          nombre: norm,
          activo: true,
        },
      });
    }
    return marca.id;
  }

  private async generarSkuUnico(
    empresaId: number,
    prefijo: string,
    sufijo: string,
  ): Promise<string> {
    const pref = (prefijo || 'PRD').toUpperCase().slice(0, 3);
    const suf = (sufijo || 'U').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);

    const productosPrefijo = await (this.prisma as any).producto.findMany({
      where: {
        empresaId,
        sku: { startsWith: `${pref}-` },
      },
      select: { sku: true },
    });

    let maxNum = 0;
    for (const p of productosPrefijo) {
      const parts = (p.sku || '').split('-');
      if (parts.length >= 2) {
        const num = parseInt(parts[1], 10);
        if (!isNaN(num) && num > maxNum) maxNum = num;
      }
    }

    const proximoNum = (maxNum + 1).toString().padStart(3, '0');
    return `${pref}-${proximoNum}-${suf}`;
  }

  private async subirACloudinary(
    buffer: Buffer,
    folder: string,
    publicId?: string,
  ): Promise<string> {
    return new Promise((resolve, reject) => {
      const uploadStream = cloudinary.uploader.upload_stream(
        {
          folder,
          public_id: publicId,
          overwrite: true,
          resource_type: 'image',
        },
        (error, result) => {
          if (error || !result) {
            this.logger.error('Error Cloudinary upload_stream:', error);
            return reject(new BadRequestException('Error al subir imagen a Cloudinary'));
          }
          resolve(result.secure_url);
        },
      );
      uploadStream.end(buffer);
    });
  }

  /**
   * Elimina de Cloudinary una imagen derivada reemplazada perteneciente a esta empresa,
   * protegiendo las fotos originales y las carpetas de otras empresas.
   */
  private async destruirEnCloudinarySiEsDeEmpresa(
    empresaId: number,
    url?: string | null,
  ): Promise<void> {
    if (!url || !url.includes('res.cloudinary.com') || !url.includes('/upload/')) {
      return;
    }
    try {
      const parts = url.split('/upload/');
      if (parts.length < 2) return;
      let pathPart = parts[1].split('?')[0];
      const folderIndex = pathPart.indexOf('edatia_erp/');
      if (folderIndex === -1) return;
      pathPart = pathPart.substring(folderIndex);
      const lastDot = pathPart.lastIndexOf('.');
      const publicId = lastDot !== -1 ? pathPart.substring(0, lastDot) : pathPart;

      const prefijoProductos = `edatia_erp/empresa_${empresaId}/productos/`;
      const prefijoOriginales = `edatia_erp/empresa_${empresaId}/productos/originales/`;
      if (publicId.startsWith(prefijoProductos) && !publicId.startsWith(prefijoOriginales)) {
        await cloudinary.uploader.destroy(publicId);
      }
    } catch (err: any) {
      this.logger.warn(
        `No se pudo limpiar imagen reemplazada en Cloudinary (${empresaId}): ${err?.message || err}`,
      );
    }
  }
}

