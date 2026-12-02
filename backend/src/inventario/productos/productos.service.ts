import { Injectable, NotFoundException, ConflictException, BadRequestException, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateProductoDto, UpdateProductoDto } from './dto/producto.dto';
import { normalizarVideosWeb } from './video-web.util';
import { v2 as cloudinary } from 'cloudinary';

const PRODUCTO_INCLUDE = {
  categoria: {
    select: {
      id: true,
      nombre: true,
      parentId: true,
      parent: { select: { id: true, nombre: true } },
    },
  },
  marca: { select: { id: true, nombre: true } },
  unidadMedida: { select: { id: true, nombre: true, abreviatura: true } },
  grupo: { select: { id: true, nombre: true } },
  subgrupo: { select: { id: true, nombre: true } },
  color: { select: { id: true, nombre: true } },
  talla: { select: { id: true, nombre: true } },
  clasificacion: { select: { id: true, nombre: true, pucCuenta: true } },
  proveedoresRel: {
    include: {
      proveedor: { select: { id: true, nombre: true, nombreComercial: true, email: true, telefono: true } },
      impuesto: { select: { id: true, nombre: true, tarifa: true, tipo: true } }
    }
  },
  codigosBarrasRel: true,
  stock: {
    include: { bodega: { select: { id: true, nombre: true, codigo: true } } },
  },
  variantes: {
    include: {
      stock: { include: { bodega: { select: { id: true, nombre: true, codigo: true } } } },
    },
    orderBy: { sku: 'asc' },
  },
};

@Injectable()
export class ProductosService implements OnModuleInit {
  constructor(private readonly prisma: PrismaService) {}

  async onModuleInit() {
    try {
      await this.prisma.$executeRawUnsafe(
        `ALTER TABLE "Producto" ADD COLUMN IF NOT EXISTS "valorMedida" DECIMAL(12, 3)`,
      );
    } catch {
      // Ignorar si ya existe o durante inicialización temprana
    }
  }

  generarEan13Interno(productoId: number): string {
    const prefijo = '20';
    const idStr = productoId.toString().padStart(10, '0');
    const base = prefijo + idStr;
    let sum = 0;
    for (let i = 0; i < 12; i++) {
      const digit = parseInt(base[i], 10);
      sum += (i % 2 === 0) ? digit : digit * 3;
    }
    const checkDigit = (10 - (sum % 10)) % 10;
    return base + checkDigit.toString();
  }

  async findAll(empresaId: number, query?: { q?: string; categoriaId?: number; marcaId?: number; activo?: boolean; publicadoWeb?: boolean }) {
    const where: any = { empresaId };
    if (query?.activo !== undefined) where.activo = query.activo;
    if (query?.publicadoWeb !== undefined) where.publicadoWeb = query.publicadoWeb;
    if (query?.categoriaId) where.categoriaId = query.categoriaId;
    if (query?.marcaId) where.marcaId = query.marcaId;
    if (query?.q) {
      const qTrim = query.q.trim();
      where.OR = [
        { nombre: { contains: qTrim, mode: 'insensitive' } },
        { sku: { contains: qTrim, mode: 'insensitive' } },
        { codigoBarras: { contains: qTrim, mode: 'insensitive' } },
        { referencia: { contains: qTrim, mode: 'insensitive' } },
        {
          codigosBarrasRel: {
            some: {
              codigo: { contains: qTrim, mode: 'insensitive' },
            },
          },
        },
      ];
    }

    return (this.prisma as any).producto.findMany({
      where,
      include: PRODUCTO_INCLUDE,
      orderBy: { nombre: 'asc' },
    });
  }

  async buscar(q: string, empresaId: number, bodegaId?: number) {
    const query = q?.trim() || '';
    if (!bodegaId && query.length < 2) {
      throw new BadRequestException('Mínimo 2 caracteres para buscar');
    }

    const where: any = {
      empresaId,
      activo: true,
    };

    if (query.length > 0) {
      where.OR = [
        { nombre: { contains: query, mode: 'insensitive' } },
        { sku: { contains: query, mode: 'insensitive' } },
        { codigoBarras: { contains: query, mode: 'insensitive' } },
        { referencia: { contains: query, mode: 'insensitive' } },
        {
          codigosBarrasRel: {
            some: {
              codigo: { contains: query, mode: 'insensitive' },
            },
          },
        },
        {
          variantes: {
            some: {
              activo: true,
              OR: [
                { sku: { contains: query, mode: 'insensitive' } },
                { nombre: { contains: query, mode: 'insensitive' } },
                { codigoBarras: { contains: query, mode: 'insensitive' } },
              ],
            },
          },
        },
      ];
    }

    if (bodegaId) {
      where.stock = {
        some: {
          bodegaId,
          cantidad: { gt: 0 },
        },
      };
    }

    return (this.prisma as any).producto.findMany({
      where,
      include: {
        unidadMedida: { select: { abreviatura: true } },
        stock: { include: { bodega: { select: { id: true, nombre: true, codigo: true } } } },
        variantes: {
          where: { activo: true },
          include: {
            stock: { include: { bodega: { select: { id: true, nombre: true, codigo: true } } } },
          },
          orderBy: { sku: 'asc' },
        },
      },
      take: bodegaId ? 250 : 25,
      orderBy: { nombre: 'asc' },
    });
  }

  async findOne(id: number, empresaId: number) {
    const p = await (this.prisma as any).producto.findFirst({
      where: { id, empresaId },
      include: PRODUCTO_INCLUDE,
    });
    if (!p) throw new NotFoundException('Producto no encontrado');

    const metadata = (p.metadataWeb as Record<string, any>) || {};
    return {
      ...p,
      esDigital: metadata.esDigital ?? false,
      nombreWeb: metadata.nombreWeb ?? '',
      imagenes: Array.isArray(metadata.imagenes) ? metadata.imagenes : [],
      videos: Array.isArray(metadata.videos) ? metadata.videos : [],
      etiquetaSeo: metadata.etiquetaSeo ?? '',
      metaDescripcion: metadata.metaDescripcion ?? '',
      ordenMostrar: metadata.ordenMostrar ?? 0,
      urlDescarga: metadata.urlDescarga ?? '',
    };
  }

  async create(dto: CreateProductoDto, empresaId: number) {
    const exists = await (this.prisma as any).producto.findUnique({
      where: { empresaId_sku: { empresaId, sku: dto.sku } },
    });
    if (exists) throw new ConflictException(`Ya existe un producto con SKU "${dto.sku}"`);
    
    const { proveedores, codigos, ...productData } = dto as any;

    const videosWeb = productData.videos !== undefined
      ? await normalizarVideosWeb(productData.videos)
      : [];

    const metadataFields = {
      esDigital: productData.esDigital,
      nombreWeb: productData.nombreWeb,
      imagenes: productData.imagenes,
      videos: videosWeb,
      etiquetaSeo: productData.etiquetaSeo,
      metaDescripcion: productData.metaDescripcion,
      ordenMostrar: productData.ordenMostrar,
      urlDescarga: productData.urlDescarga
    };

    delete productData.esDigital;
    delete productData.nombreWeb;
    delete productData.imagenes;
    delete productData.videos;
    delete productData.etiquetaSeo;
    delete productData.metaDescripcion;
    delete productData.ordenMostrar;
    delete productData.urlDescarga;

    productData.metadataWeb = metadataFields;
    if (Array.isArray(metadataFields.imagenes) && metadataFields.imagenes.length > 0) {
      productData.imagen = metadataFields.imagenes[0];
    }

    if (!productData.tipoIva) {
      if (productData.productoExentoIva) {
        productData.tipoIva = 'EXENTO';
      } else if (productData.liquidarIva === false || (Array.isArray(productData.appliedTaxIds) && productData.appliedTaxIds.length === 0)) {
        productData.tipoIva = 'EXCLUIDO';
      } else if (Array.isArray(productData.appliedTaxIds) && productData.appliedTaxIds.some((t: string) => t.toLowerCase().includes('5'))) {
        productData.tipoIva = 'GRAVADO_5';
      } else {
        productData.tipoIva = 'GRAVADO_19';
      }
    }

    if (productData.precioBase !== undefined && (productData.precioWeb === undefined || productData.precioWeb === null || productData.precioWeb === 0)) {
      productData.precioWeb = productData.precioBase;
    }

    // Normalizar slug: si está vacío o solo espacios, asignarlo como null para evitar colisión de unique constraint en Postgres
    if (productData.slug !== undefined) {
      const cleanSlug = productData.slug ? String(productData.slug).trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/(^-|-$)/g, '') : null;
      if (cleanSlug && cleanSlug.length > 0) {
        const slugConflict = await (this.prisma as any).producto.findFirst({
          where: { empresaId, slug: cleanSlug },
        });
        if (slugConflict) {
          throw new ConflictException(`Ya existe un producto con el slug "${cleanSlug}". Usa uno diferente.`);
        }
        productData.slug = cleanSlug;
      } else {
        productData.slug = null;
      }
    }

    const p = await (this.prisma as any).producto.create({
      data: {
        ...productData,
        empresaId,
      },
      include: PRODUCTO_INCLUDE,
    });

    if (!p.codigoBarras && (!codigos || codigos.length === 0)) {
      const autoEan = this.generarEan13Interno(p.id);
      await (this.prisma as any).producto.update({
        where: { id: p.id },
        data: { codigoBarras: autoEan }
      });
      await (this.prisma as any).codigoBarras.create({
        data: { empresaId, productoId: p.id, codigo: autoEan, tipo: 'EAN13', esPrincipal: true }
      });
    }

    // Sync suppliers if any
    if (proveedores && Array.isArray(proveedores)) {
      await (this.prisma as any).productoProveedor.createMany({
        data: proveedores.map((prov: any) => ({
          productoId: p.id,
          proveedorId: Number(prov.id || prov.proveedorId),
          codigoProveedor: prov.codigoProveedor || null,
          precioCompra: Number(prov.precioCompra || prov.precioAcordado) || 0,
          impuestoId: prov.impuestoId ? Number(prov.impuestoId) : null,
          notas: prov.notas || null,
          tiempoEntregaDias: Number(prov.tiempoEntregaDias || prov.plazoEntrega) || 0,
          prioridad: prov.esPrincipal ? 1 : 2,
          empresaId,
        }))
      });
    }

    // Sync barcodes if any
    if (codigos && Array.isArray(codigos)) {
      await (this.prisma as any).codigoBarras.createMany({
        data: codigos.map((c: any) => ({
          productoId: p.id,
          codigo: c.codigo,
          tipo: c.tipo || 'EAN13',
          descripcion: c.descripcion || null,
          esPrincipal: !!c.esPrincipal,
          empresaId,
        }))
      });
    }

    return this.findOne(p.id, empresaId);
  }

  async update(id: number, dto: UpdateProductoDto, empresaId: number) {
    await this.findOne(id, empresaId);
    if (dto.sku) {
      const conflict = await (this.prisma as any).producto.findFirst({
        where: { empresaId, sku: dto.sku, NOT: { id } },
      });
      if (conflict) throw new ConflictException(`Ya existe un producto con SKU "${dto.sku}"`);
    }
    
    const { proveedores, codigos, ...productData } = dto as any;

    const existing = await this.findOne(id, empresaId);
    const existingMetadata = (existing.metadataWeb as Record<string, any>) || {};

    const videosWeb = productData.videos !== undefined
      ? await normalizarVideosWeb(productData.videos)
      : undefined;

    const metadataFields = {
      ...existingMetadata,
      ...(productData.esDigital !== undefined && { esDigital: productData.esDigital }),
      ...(productData.nombreWeb !== undefined && { nombreWeb: productData.nombreWeb }),
      ...(productData.imagenes !== undefined && { imagenes: productData.imagenes }),
      ...(videosWeb !== undefined && { videos: videosWeb }),
      ...(productData.etiquetaSeo !== undefined && { etiquetaSeo: productData.etiquetaSeo }),
      ...(productData.metaDescripcion !== undefined && { metaDescripcion: productData.metaDescripcion }),
      ...(productData.ordenMostrar !== undefined && { ordenMostrar: productData.ordenMostrar }),
      ...(productData.urlDescarga !== undefined && { urlDescarga: productData.urlDescarga }),
    };

    delete productData.esDigital;
    delete productData.nombreWeb;
    delete productData.imagenes;
    delete productData.videos;
    delete productData.etiquetaSeo;
    delete productData.metaDescripcion;
    delete productData.ordenMostrar;
    delete productData.urlDescarga;

    productData.metadataWeb = metadataFields;
    if (Array.isArray(metadataFields.imagenes) && metadataFields.imagenes.length > 0) {
      productData.imagen = metadataFields.imagenes[0];
    }

    if (productData.productoExentoIva !== undefined || productData.liquidarIva !== undefined || productData.appliedTaxIds !== undefined) {
      const isExempt = productData.productoExentoIva ?? existing.productoExentoIva;
      const isLiquidated = productData.liquidarIva ?? existing.liquidarIva;
      const appliedTaxes = productData.appliedTaxIds ?? existing.appliedTaxIds;

      if (isExempt) {
        productData.tipoIva = 'EXENTO';
      } else if (isLiquidated === false || (Array.isArray(appliedTaxes) && appliedTaxes.length === 0)) {
        productData.tipoIva = 'EXCLUIDO';
      } else if (Array.isArray(appliedTaxes) && appliedTaxes.some((t: string) => t.toLowerCase().includes('5'))) {
        productData.tipoIva = 'GRAVADO_5';
      } else if (Array.isArray(appliedTaxes) && appliedTaxes.some((t: string) => t.toLowerCase().includes('19'))) {
        productData.tipoIva = 'GRAVADO_19';
      }
    }

    if (productData.precioBase !== undefined && (productData.precioWeb === undefined || productData.precioWeb === null || productData.precioWeb === 0)) {
      productData.precioWeb = productData.precioBase;
    }

    // Normalizar slug: si está vacío o solo espacios, asignarlo como null para evitar colisión de unique constraint en Postgres
    if (productData.slug !== undefined) {
      const cleanSlug = productData.slug ? String(productData.slug).trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/(^-|-$)/g, '') : null;
      if (cleanSlug && cleanSlug.length > 0) {
        const slugConflict = await (this.prisma as any).producto.findFirst({
          where: { empresaId, slug: cleanSlug, NOT: { id } },
        });
        if (slugConflict) {
          throw new ConflictException(`Ya existe otro producto con el slug "${cleanSlug}". Usa uno diferente.`);
        }
        productData.slug = cleanSlug;
      } else {
        productData.slug = null;
      }
    }

    const p = await (this.prisma as any).producto.update({
      where: { id },
      data: productData,
      include: PRODUCTO_INCLUDE,
    });
    
    // Sync suppliers if any
    if (proveedores && Array.isArray(proveedores)) {
      await (this.prisma as any).productoProveedor.deleteMany({ where: { productoId: id } });
      await (this.prisma as any).productoProveedor.createMany({
        data: proveedores.map((prov: any) => ({
          productoId: id,
          proveedorId: Number(prov.id || prov.proveedorId),
          codigoProveedor: prov.codigoProveedor || null,
          precioCompra: Number(prov.precioCompra || prov.precioAcordado) || 0,
          impuestoId: prov.impuestoId ? Number(prov.impuestoId) : null,
          notas: prov.notas || null,
          tiempoEntregaDias: Number(prov.tiempoEntregaDias || prov.plazoEntrega) || 0,
          prioridad: prov.esPrincipal ? 1 : 2,
          empresaId,
        }))
      });
    }
    
    // Sync barcodes if any
    if (codigos && Array.isArray(codigos)) {
      await (this.prisma as any).codigoBarras.deleteMany({ where: { productoId: id } });
      await (this.prisma as any).codigoBarras.createMany({
        data: codigos.map((c: any) => ({
          productoId: id,
          codigo: c.codigo,
          tipo: c.tipo || 'EAN13',
          descripcion: c.descripcion || null,
          esPrincipal: !!c.esPrincipal,
          empresaId,
        }))
      });
    }
    
    return this.findOne(id, empresaId);
  }

  /**
   * Clasifica todos los productos de la empresa según el método ABC:
   *   A → acumula hasta el 80 % del valor de inventario
   *   B → del 80 % al 95 %
   *   C → del 95 % en adelante
   */
  async clasificarAbc(empresaId: number) {
    const stocks = await (this.prisma as any).stock.findMany({
      where: { empresaId },
      include: { producto: { select: { id: true, costoPromedio: true } } },
    });

    // Agrupar por producto (suma de todas las bodegas)
    const valorPorProducto = new Map<number, number>();
    for (const s of stocks) {
      const valor = parseFloat(s.cantidad) * parseFloat(s.producto.costoPromedio);
      valorPorProducto.set(s.productoId, (valorPorProducto.get(s.productoId) ?? 0) + valor);
    }

    const valorTotal = [...valorPorProducto.values()].reduce((a, v) => a + v, 0);
    const ordenados = [...valorPorProducto.entries()].sort((a, b) => b[1] - a[1]);

    let acumulado = 0;
    const updates: Promise<any>[] = [];
    for (const [productoId, valor] of ordenados) {
      acumulado += valor;
      const pct = valorTotal > 0 ? (acumulado / valorTotal) * 100 : 100;
      const clase = pct <= 80 ? 'A' : pct <= 95 ? 'B' : 'C';
      updates.push(
        (this.prisma as any).producto.update({ where: { id: productoId }, data: { claseAbc: clase } }),
      );
    }

    await Promise.all(updates);
    return { clasificados: updates.length, mensaje: 'Clasificación ABC actualizada correctamente' };
  }

  async getFacturas(productoId: number, empresaId: number) {
    await this.findOne(productoId, empresaId);

    // 1. Facturas de Venta (Tradicional / Electrónica DIAN)
    const facturasVenta = await (this.prisma as any).facturaVentaItem.findMany({
      where: {
        productoId,
        factura: {
          empresaId,
        },
      },
      include: {
        factura: {
          include: {
            cliente: {
              select: {
                nombre: true,
                numeroDocumento: true,
              },
            },
          },
        },
      },
      orderBy: { id: 'desc' },
    }).catch((err: any) => {
      console.error('[ProductosService.getFacturas] Error en facturaVentaItem:', err);
      return [];
    });

    // 2. Ventas POS (Punto de Venta / Facturación de mostrador)
    const ventasPos = await (this.prisma as any).ventaPosItem.findMany({
      where: {
        productoId,
        venta: {
          empresaId,
        },
      },
      include: {
        venta: {
          include: {
            cliente: {
              select: {
                nombre: true,
                numeroDocumento: true,
              },
            },
          },
        },
      },
      orderBy: { id: 'desc' },
    }).catch((err: any) => {
      console.error('[ProductosService.getFacturas] Error en ventaPosItem:', err);
      return [];
    });

    // Normalizar Facturas de Venta
    const fvMapped = (facturasVenta || []).map((item: any) => ({
      id: `FV-${item.id}`,
      itemId: item.id,
      tipoDocumento: 'FACTURA_VENTA',
      tipoLabel: item.factura?.tipoDocumento === 'FVE' ? 'Factura Electrónica' : 'Factura de Venta',
      documentoId: item.factura?.id,
      numero: item.factura?.numero || `FV-${item.factura?.id}`,
      fecha: item.factura?.fecha,
      clienteNombre: item.factura?.cliente?.nombre || '—',
      clienteDoc: item.factura?.cliente?.numeroDocumento || '—',
      cantidad: Number(item.cantidad || 0),
      precioUnitario: Number(item.precioUnitario || 0),
      descuentoPct: Number(item.descuentoPct || 0),
      total: Number(item.total || 0),
      url: `/ventas/facturas/${item.factura?.id}`,
      factura: item.factura,
    }));

    // Normalizar Ventas POS
    const posMapped = (ventasPos || []).map((item: any) => ({
      id: `POS-${item.id}`,
      itemId: item.id,
      tipoDocumento: 'VENTA_POS',
      tipoLabel: 'Venta POS',
      documentoId: item.venta?.id,
      numero: item.venta?.numero || `POS-${item.venta?.id}`,
      fecha: item.venta?.fecha,
      clienteNombre: item.venta?.clienteNombre || item.venta?.cliente?.nombre || 'Consumidor Final',
      clienteDoc: item.venta?.clienteDoc || item.venta?.cliente?.numeroDocumento || '—',
      cantidad: Number(item.cantidad || 0),
      precioUnitario: Number(item.precioUnitario || 0),
      descuentoPct: Number(item.descuentoPct || 0),
      total: Number(item.total || 0),
      url: `/pos/historial?search=${item.venta?.numero || ''}`,
      factura: {
        id: item.venta?.id,
        numero: item.venta?.numero,
        consecutivo: item.venta?.numero,
        fecha: item.venta?.fecha,
        cliente: {
          nombre: item.venta?.clienteNombre || item.venta?.cliente?.nombre || 'Consumidor Final',
          numeroDocumento: item.venta?.clienteDoc || item.venta?.cliente?.numeroDocumento || '—',
        },
      },
    }));

    // Unir y ordenar por fecha descendente
    const unificados = [...fvMapped, ...posMapped].sort((a, b) => {
      const timeA = a.fecha ? new Date(a.fecha).getTime() : 0;
      const timeB = b.fecha ? new Date(b.fecha).getTime() : 0;
      return timeB - timeA;
    });

    return unificados;
  }

  async remove(id: number, empresaId: number) {
    const prod = await this.findOne(id, empresaId);
    try {
      // Delete stock, lotes, serials, and variants first
      await (this.prisma as any).stock.deleteMany({ where: { productoId: id } });
      await (this.prisma as any).lote.deleteMany({ where: { productoId: id } });
      await (this.prisma as any).numeroSerie.deleteMany({ where: { productoId: id } });

      // Primero confirmar eliminación en BD (si falla por P2003 no borramos fotos de un producto activo)
      const deleted = await (this.prisma as any).producto.delete({ where: { id } });

      // Limpiar fotos físicas y originales en Cloudinary para no dejar archivos huérfanos
      try {
        const urlsSet = new Set<string>();
        if (prod.imagen) urlsSet.add(prod.imagen);

        const metaInfo = prod.metadataWeb as any;
        if (Array.isArray(metaInfo?.imagenes)) {
          for (const u of metaInfo.imagenes) if (typeof u === 'string') urlsSet.add(u);
        }
        if (Array.isArray(metaInfo?.imagenesOriginales)) {
          for (const u of metaInfo.imagenesOriginales) if (typeof u === 'string') urlsSet.add(u);
        }

        if (urlsSet.size > 0) {
          cloudinary.config({
            cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
            api_key: process.env.CLOUDINARY_API_KEY,
            api_secret: process.env.CLOUDINARY_API_SECRET,
          });
          const expectedPrefix = `edatia_erp/empresa_${empresaId}/`;

          for (const url of urlsSet) {
            if (url && url.includes('res.cloudinary.com') && url.includes('/upload/')) {
              const parts = url.split('/upload/');
              if (parts.length > 1) {
                let pathPart = parts[1].split('?')[0];
                const folderIndex = pathPart.indexOf('edatia_erp/');
                if (folderIndex !== -1) {
                  pathPart = pathPart.substring(folderIndex);
                  const lastDot = pathPart.lastIndexOf('.');
                  const publicId = lastDot !== -1 ? pathPart.substring(0, lastDot) : pathPart;
                  if (publicId.startsWith(expectedPrefix)) {
                    await cloudinary.uploader.destroy(publicId).catch(() => {});
                  }
                }
              }
            }
          }
        }
      } catch (err) {
        console.error('Error limpiando imágenes de Cloudinary al borrar el producto', id, err);
      }

      return deleted;
    } catch (e: any) {
      if (e.code === 'P2003') {
        throw new ConflictException(
          'No se puede eliminar el producto porque tiene movimientos de inventario, facturas o registros relacionados históricos.'
        );
      }
      throw e;
    }
  }

  async importarMasivo(items: any[], empresaId: number, userId?: number) {
    if (!Array.isArray(items) || items.length === 0) {
      throw new BadRequestException('Se requiere una lista de productos para importar.');
    }

    const resultados = {
      creados: 0,
      actualizados: 0,
      fallidos: 0,
      errores: [] as string[],
    };

    // Pre-obtener o crear bodega principal
    let defaultBodega = await (this.prisma as any).bodega.findFirst({
      where: { empresaId, esPrincipal: true, activo: true },
    });
    if (!defaultBodega) {
      defaultBodega = await (this.prisma as any).bodega.findFirst({
        where: { empresaId, activo: true },
      });
    }
    if (!defaultBodega) {
      defaultBodega = await (this.prisma as any).bodega.create({
        data: {
          empresaId,
          codigo: 'BOD-01',
          nombre: 'Bodega Principal',
          tipo: 'PRINCIPAL',
          esPrincipal: true,
          activo: true,
        },
      });
    }

    for (let i = 0; i < items.length; i++) {
      const row = items[i];
      const filaNum = i + 1;
      const sku = String(row.sku || row.SKU || '').trim();
      const nombre = String(row.nombre || row.Nombre || '').trim();

      if (!sku || !nombre) {
        resultados.fallidos++;
        resultados.errores.push(`Fila ${filaNum}: SKU y Nombre son obligatorios.`);
        continue;
      }

      try {
        // 1. Categoría
        let categoriaId: number | null = null;
        const catNombre = String(row.categoria || row.Categoria || '').trim();
        if (catNombre) {
          const catSlug = catNombre.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
          let cat = await (this.prisma as any).categoria.findFirst({
            where: { empresaId, OR: [{ nombre: { equals: catNombre, mode: 'insensitive' } }, { slug: catSlug }] },
          });
          if (!cat) {
            cat = await (this.prisma as any).categoria.create({
              data: { empresaId, nombre: catNombre, slug: catSlug, activo: true },
            });
          }
          categoriaId = cat.id;
        }

        // 2. Marca
        let marcaId: number | null = null;
        const marcaNombre = String(row.marca || row.Marca || '').trim();
        if (marcaNombre) {
          let m = await (this.prisma as any).marca.findFirst({
            where: { empresaId, nombre: { equals: marcaNombre, mode: 'insensitive' } },
          });
          if (!m) {
            m = await (this.prisma as any).marca.create({
              data: { empresaId, nombre: marcaNombre, activo: true },
            });
          }
          marcaId = m.id;
        }

        // 3. Unidad de Medida
        let unidadMedidaId: number | null = null;
        const undNombre = String(row.unidadMedida || row.Unidad_Medida || row.unidad || 'UND').trim().toUpperCase();
        if (undNombre) {
          let u = await (this.prisma as any).unidadMedida.findFirst({
            where: { empresaId, OR: [{ abreviatura: { equals: undNombre, mode: 'insensitive' } }, { nombre: { equals: undNombre, mode: 'insensitive' } }] },
          });
          if (!u) {
            u = await (this.prisma as any).unidadMedida.create({
              data: { empresaId, nombre: undNombre, abreviatura: undNombre, tipo: 'UNIDAD', activo: true },
            });
          }
          unidadMedidaId = u.id;
        }

        // 4. Bodega
        let targetBodegaId = defaultBodega.id;
        const bodegaNombre = String(row.bodega || row.Bodega || '').trim();
        if (bodegaNombre) {
          const b = await (this.prisma as any).bodega.findFirst({
            where: { empresaId, OR: [{ nombre: { equals: bodegaNombre, mode: 'insensitive' } }, { codigo: { equals: bodegaNombre, mode: 'insensitive' } }] },
          });
          if (b) targetBodegaId = b.id;
        }

        // 5. Precios y Costos
        const precioBase = Number(String(row.precioVenta || row.Precio_Venta || row.precio || 0).replace(/[^0-9.]/g, '')) || 0;
        const precio2 = Number(String(row.precio2 || row.Precio_2 || 0).replace(/[^0-9.]/g, '')) || 0;
        const costo = Number(String(row.costoUnitario || row.Costo_Unitario || row.costo || 0).replace(/[^0-9.]/g, '')) || 0;
        const stockInicial = Number(String(row.stockInicial || row.Stock_Inicial || row.stock || 0).replace(/[^0-9.]/g, '')) || 0;
        const stockMinimo = Number(String(row.stockMinimo || row.Stock_Minimo || 0).replace(/[^0-9.]/g, '')) || 0;
        const puntoReorden = Number(String(row.puntoReorden || row.Punto_Reorden || 0).replace(/[^0-9.]/g, '')) || 0;

        // 6. IVA
        const rawTipoIva = String(row.tipoIva || row.Tipo_IVA || 'GRAVADO_19').trim().toUpperCase();
        let tipoIva = 'GRAVADO_19';
        let productoExentoIva = false;
        let liquidarIva = true;
        let appliedTaxIds = ['iva_19'];

        if (rawTipoIva.includes('EXENTO') || rawTipoIva === '0') {
          tipoIva = 'EXENTO';
          productoExentoIva = true;
          liquidarIva = false;
          appliedTaxIds = [];
        } else if (rawTipoIva.includes('EXCLUIDO') || rawTipoIva === 'NO' || rawTipoIva === 'SIN_IVA') {
          tipoIva = 'EXCLUIDO';
          productoExentoIva = false;
          liquidarIva = false;
          appliedTaxIds = [];
        } else if (rawTipoIva.includes('5')) {
          tipoIva = 'GRAVADO_5';
          productoExentoIva = false;
          liquidarIva = true;
          appliedTaxIds = ['iva_5'];
        }

        const codigoBarras = String(row.codigoBarras || row.Codigo_Barras || '').trim() || null;
        const referencia = String(row.referencia || row.Referencia || '').trim() || null;
        const descripcion = String(row.descripcion || row.Descripcion || '').trim() || null;
        const ubicacion1 = String(row.ubicacion || row.Ubicacion || row.ubicacion1 || '').trim() || null;
        const manejaLotes = String(row.manejaLotes || row.Maneja_Lotes || '').toLowerCase() === 'si' || String(row.manejaLotes || row.Maneja_Lotes || '').toLowerCase() === 'true';
        const numeroLote = String(row.numeroLote || row.Numero_Lote || '').trim() || null;
        const fechaVencimiento = String(row.fechaVencimiento || row.Fecha_Vencimiento || '').trim() || null;

        // Precios array (11 precios)
        const precios = Array(11).fill(0);
        precios[0] = precioBase;
        if (precio2 > 0) precios[1] = precio2;

        const imagenesStr = String(row.imagenes || row.Imagenes || '').trim();
        const imagenesArray = imagenesStr ? imagenesStr.split(',').map(s => s.trim()).filter(Boolean) : [];

        // 7. Upsert Producto
        const existing = await (this.prisma as any).producto.findFirst({
          where: { empresaId, sku },
        });

        let productoId: number;
        if (existing) {
          const updated = await (this.prisma as any).producto.update({
            where: { id: existing.id },
            data: {
              nombre,
              codigoBarras: codigoBarras ?? existing.codigoBarras,
              referencia: referencia ?? existing.referencia,
              descripcion: descripcion ?? existing.descripcion,
              categoriaId: categoriaId ?? existing.categoriaId,
              marcaId: marcaId ?? existing.marcaId,
              unidadMedidaId: unidadMedidaId ?? existing.unidadMedidaId,
              precioBase: precioBase > 0 ? precioBase : existing.precioBase,
              precioWeb: precioBase > 0 ? precioBase : (existing.precioWeb || existing.precioBase),
              precios: precioBase > 0 ? precios : existing.precios,
              costo: costo > 0 ? costo : existing.costo,
              costoPromedio: costo > 0 ? costo : existing.costoPromedio,
              costoUltimo: costo > 0 ? costo : existing.costoUltimo,
              tipoIva,
              liquidarIva,
              productoExentoIva,
              appliedTaxIds,
              stockMinimo: stockMinimo > 0 ? stockMinimo : existing.stockMinimo,
              puntoReorden: puntoReorden > 0 ? puntoReorden : existing.puntoReorden,
              ubicacion1: ubicacion1 ?? existing.ubicacion1,
              manejaLotes: manejaLotes ?? existing.manejaLotes,
              ...(imagenesArray.length > 0 && {
                imagen: imagenesArray[0],
                metadataWeb: {
                  ...((existing.metadataWeb as Record<string, any>) || {}),
                  imagenes: imagenesArray
                }
              })
            },
          });
          productoId = updated.id;
          resultados.actualizados++;
        } else {
          const created = await (this.prisma as any).producto.create({
            data: {
              empresaId,
              sku,
              nombre,
              codigoBarras,
              referencia,
              descripcion,
              categoriaId,
              marcaId,
              unidadMedidaId,
              precioBase,
              precioWeb: precioBase,
              precios,
              costo,
              costoPromedio: costo,
              costoUltimo: costo,
              tipoIva,
              liquidarIva,
              productoExentoIva,
              appliedTaxIds,
              stockMinimo,
              puntoReorden,
              ubicacion1,
              manejaBodega: true,
              manejaLotes,
              activo: true,
              ...(imagenesArray.length > 0 && {
                imagen: imagenesArray[0],
                metadataWeb: { imagenes: imagenesArray }
              })
            },
          });
          productoId = created.id;
          resultados.creados++;
        }

        // Auto-generar código de barras si no tiene
        if (!codigoBarras) {
          const autoEan = this.generarEan13Interno(productoId);
          await (this.prisma as any).producto.update({
            where: { id: productoId },
            data: { codigoBarras: autoEan }
          });
          const cbExists = await (this.prisma as any).codigoBarras.findFirst({
            where: { empresaId, codigo: autoEan }
          });
          if (!cbExists) {
            await (this.prisma as any).codigoBarras.create({
              data: { empresaId, productoId, codigo: autoEan, tipo: 'EAN13', esPrincipal: true }
            });
          }
        } else if (!existing || existing.codigoBarras !== codigoBarras) {
          const cbExists = await (this.prisma as any).codigoBarras.findFirst({
            where: { empresaId, codigo: codigoBarras }
          });
          if (!cbExists) {
            await (this.prisma as any).codigoBarras.create({
              data: { empresaId, productoId, codigo: codigoBarras, tipo: 'EAN13', esPrincipal: true }
            });
          }
        }

        // 8. Stock Inicial y Movimiento de Entrada (SOLO SI EL PRODUCTO ES NUEVO)
        if (stockInicial > 0 && !existing) {
          const existingStock = await (this.prisma as any).stock.findFirst({
            where: { productoId, bodegaId: targetBodegaId },
          });

          if (existingStock) {
            await (this.prisma as any).stock.update({
              where: { id: existingStock.id },
              data: { cantidad: { increment: stockInicial } },
            });
          } else {
            await (this.prisma as any).stock.create({
              data: {
                empresaId,
                productoId,
                bodegaId: targetBodegaId,
                cantidad: stockInicial,
                cantidadReservada: 0,
              },
            });
          }

          // Kardex Entry
          const numeroMov = `ENT-INI-${Date.now().toString().slice(-6)}-${filaNum}`;
          await (this.prisma as any).movimientoInventario.create({
            data: {
              empresaId,
              numero: numeroMov,
              tipo: 'ENTRADA',
              concepto: 'Saldo Inicial / Importación Masiva Excel',
              productoId,
              bodegaDestinoId: targetBodegaId,
              cantidad: stockInicial,
              costoUnitario: costo,
              costoTotal: stockInicial * costo,
              saldoCantidad: stockInicial,
              saldoCostoTotal: stockInicial * costo,
              saldoCpp: costo,
              usuarioId: userId ?? null,
              notas: `Carga masiva fila #${filaNum}`,
            },
          });

          // Lote si aplica
          if (manejaLotes && numeroLote) {
            const expDate = fechaVencimiento ? new Date(fechaVencimiento) : null;
            await (this.prisma as any).lote.create({
              data: {
                empresaId,
                productoId,
                bodegaId: targetBodegaId,
                numero: numeroLote,
                cantidad: stockInicial,
                cantidadInicial: stockInicial,
                fechaVencimiento: expDate,
                activo: true,
              },
            });
          }
        }
      } catch (err: any) {
        resultados.fallidos++;
        resultados.errores.push(`Fila ${filaNum} (${sku}): ${err.message || 'Error al procesar'}`);
      }
    }

    return resultados;
  }
}
