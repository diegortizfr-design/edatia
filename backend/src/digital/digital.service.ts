import { Injectable, NotFoundException, ConflictException, BadRequestException, UnauthorizedException, Logger } from '@nestjs/common';
import { Response } from 'express';
import { PrismaService } from '../prisma/prisma.service';
import { MercadoPagoService } from './mercadopago.service';
import { OrderWebhookService, OrderWebhookInput } from './order-webhook.service';
import { MetaCapiService } from './meta-capi.service';
import { CarritoAbandonadoService } from './carrito-abandonado.service';
import {
  mergeConfigAliados,
  normalizarTelefonoCol,
  esCategoriaHabilitadaAliado,
  calcularGananciaUnitariaAliado,
} from './aliados.utils';

@Injectable()
export class DigitalService {
  private readonly logger = new Logger(DigitalService.name);
  private readonly popularidadCache = new Map<number, { scores: Map<number, number>; expiresAt: number }>();
  private readonly POPULARIDAD_CACHE_TTL_MS = 10 * 60 * 1000;

  constructor(
    private prisma: PrismaService,
    private mp: MercadoPagoService,
    private orderWebhook: OrderWebhookService,
    private metaCapi: MetaCapiService,
    private carritoAbandonado: CarritoAbandonadoService,
  ) { }

  async getConfig(empresaId: number) {
    let config = await this.prisma.configuracionTienda.findUnique({
      where: { empresaId },
    });

    if (!config) {
      // Crear configuración inicial si no existe
      const empresa = await this.prisma.empresa.findUnique({ where: { id: empresaId } });
      config = await this.prisma.configuracionTienda.create({
        data: {
          empresaId,
          slugTienda: `tienda-${empresaId}-${Math.random().toString(36).substring(7)}`,
          nombreTienda: empresa?.nombre || 'Mi Tienda Virtual',
        },
      });
    }

    return config;
  }

  async updateConfig(empresaId: number, data: any) {
    const { id, empresaId: _, createdAt, updatedAt, empresa, ...rawUpdate } = data;
    const updateData: any = { ...rawUpdate };

    if (updateData.bodegasIds !== undefined) {
      updateData.bodegasIds = Array.isArray(updateData.bodegasIds)
        ? updateData.bodegasIds.map((bid: any) => Number(bid)).filter((bid: number) => !isNaN(bid))
        : [];
    }
    if (updateData.bodegaDespachoId !== undefined) {
      updateData.bodegaDespachoId = updateData.bodegaDespachoId ? Number(updateData.bodegaDespachoId) : null;
    }
    if (updateData.costoEnvioBase !== undefined) {
      updateData.costoEnvioBase = Number(updateData.costoEnvioBase || 0);
    }
    if (updateData.montoEnvioGratis !== undefined) {
      updateData.montoEnvioGratis = Number(updateData.montoEnvioGratis || 0);
    }

    try {
      return await this.prisma.configuracionTienda.upsert({
        where: { empresaId },
        update: updateData,
        create: {
          ...updateData,
          empresaId,
        },
      });
    } catch (error: any) {
      if (error.code === 'P2002') {
        const target = error.meta?.target || [];
        if (target.includes('slugTienda')) {
          throw new ConflictException('El identificador de la tienda (slug) ya está en uso por otra empresa.');
        }
        if (target.includes('dominioPropio')) {
          throw new ConflictException('El dominio personalizado ya está registrado por otra empresa.');
        }
        throw new ConflictException('El identificador o dominio ya están en uso.');
      }
      throw error;
    }
  }

  async getReglasPrecios(empresaId: number) {
    const config = await this.getConfig(empresaId);
    return (config as any)?.reglasPrecios || {
      recargos: { activo: false, global: 0, redondeo: 'CENTENA', categorias: {} },
      descuentos: { activo: false, global: 0, categorias: {}, productos: {} },
    };
  }

  async updateReglasPrecios(empresaId: number, data: any) {
    const config = await this.getConfig(empresaId);
    const updated = await this.prisma.configuracionTienda.update({
      where: { id: config.id },
      data: {
        reglasPrecios: data,
      },
      select: {
        id: true,
        reglasPrecios: true,
      },
    });
    return updated.reglasPrecios;
  }

  async getPreciosPreview(empresaId: number) {
    const config = await this.getConfig(empresaId);
    const reglas = (config as any)?.reglasPrecios || {
      recargos: { activo: false, global: 0, redondeo: 'CENTENA', categorias: {} },
      descuentos: { activo: false, global: 0, categorias: {}, productos: {} },
    };

    const [productos, categorias] = await Promise.all([
      this.prisma.producto.findMany({
        where: { empresaId, publicadoWeb: true, activo: true },
        select: {
          id: true,
          nombre: true,
          sku: true,
          referencia: true,
          imagen: true,
          costoPromedio: true,
          precioBase: true,
          precioWeb: true,
          tipoIva: true,
          liquidarIva: true,
          productoExentoIva: true,
          appliedTaxIds: true,
          categoriaId: true,
          categoria: {
            select: {
              id: true,
              nombre: true,
              parentId: true,
              parent: { select: { id: true, nombre: true } },
            },
          },
        },
        orderBy: { nombre: 'asc' },
      }),
      this.prisma.categoria.findMany({
        where: { empresaId, activo: true },
        select: {
          id: true,
          nombre: true,
          parentId: true,
          parent: { select: { id: true, nombre: true } },
        },
        orderBy: [{ parentId: 'asc' }, { nombre: 'asc' }],
      }),
    ]);

    const previewProductos = productos.map((p) => {
      const pricing = this.resolverPrecioYImpuesto(p, reglas);
      const costo = Number(p.costoPromedio || 0);
      const precioVenta = pricing.precioTotal;
      const alertaBajoCosto = costo > 0 && precioVenta < costo;

      return {
        id: p.id,
        nombre: p.nombre,
        sku: p.sku,
        referencia: p.referencia,
        imagen: p.imagen,
        categoriaId: p.categoriaId,
        categoriaPadreId: p.categoria?.parentId || (p.categoria?.parent as any)?.id || null,
        categoriaPadreNombre: (p.categoria?.parent as any)?.nombre || null,
        categoriaNombre: p.categoria
          ? (p.categoria.parent ? `${(p.categoria.parent as any).nombre} > ${p.categoria.nombre}` : p.categoria.nombre)
          : 'Sin categoría',
        costoPromedio: costo,
        precioBase: Number(p.precioBase || 0),
        precioWebManual: p.precioWeb ? Number(p.precioWeb) : null,
        recargoPct: pricing.recargoPct,
        precioRegular: pricing.precioAnterior || pricing.precioTotal,
        descuentoPct: pricing.descuentoPct,
        precioVenta: pricing.precioTotal,
        precioAnterior: pricing.precioAnterior,
        tieneDescuento: pricing.tieneDescuento,
        alertaBajoCosto,
        margenGanancia: precioVenta - costo,
        ivaPct: pricing.ivaPct,
      };
    });

    return {
      reglas,
      categorias,
      productos: previewProductos,
    };
  }

  async getProductosWeb(empresaId: number, query?: { publicado?: boolean }) {
    const where: any = { empresaId };
    if (query?.publicado !== undefined) {
      where.publicadoWeb = query.publicado;
    }
    return this.prisma.producto.findMany({
      where,
      select: {
        id: true,
        nombre: true,
        sku: true,
        precioBase: true,
        precioWeb: true,
        publicadoWeb: true,
        slug: true,
        imagen: true,
        activo: true,
        categoria: { select: { id: true, nombre: true } },
        variantes: {
          where: { activo: true },
          select: { id: true, nombre: true, precioBase: true },
        },
        stock: {
          select: { cantidad: true, cantidadReservada: true },
        },
      },
      orderBy: [
        { publicadoWeb: 'desc' },
        { nombre: 'asc' },
      ],
    });
  }

  async toggleProductoWeb(empresaId: number, productoId: number, publicado: boolean) {
    return this.prisma.producto.update({
      where: { id: productoId, empresaId },
      data: { publicadoWeb: publicado },
    });
  }

  // 🌐 Métodos Públicos para la Tienda Virtual (Aislada / SaaS)

  private async autoInitializeSmash() {
    const storeConfig = await this.prisma.configuracionTienda.findFirst({
      where: { slugTienda: 'smash' }
    });
    if (storeConfig) return;

    try {
      const { seedSmashClient } = await import('./smash-seed');
      await seedSmashClient(this.prisma);
    } catch (err: any) {
      console.error('[DigitalService.autoInitializeSmash] Error auto-inicializando tienda Smash:', err?.message);
    }
  }

  private async autoInitializeBabyWorld(slug: string) {
    if (slug === 'smash') {
      await this.autoInitializeSmash();
      return;
    }

    if (slug !== 'distribuidorababyworld' && slug !== 'glowxir') return;

    const targetSlug = slug === 'glowxir' ? 'glowxir' : 'distribuidorababyworld';

    // 1. Validar si ya existe la configuración de la tienda
    let storeConfig = await this.prisma.configuracionTienda.findFirst({
      where: { slugTienda: targetSlug }
    });

    if (!storeConfig) {
      const firstEmpresa = await this.prisma.empresa.findFirst() || { id: 1 };

      storeConfig = await this.prisma.configuracionTienda.create({
        data: {
          empresaId: firstEmpresa.id,
          slugTienda: targetSlug,
          nombreTienda: 'Distribuidora Baby World',
          colorPrimario: '#0ea5e9',
          costoEnvioBase: 9500,
          activo: true
        }
      });
      console.log(`🌱 Autoinicializada tienda virtual Distribuidora Baby World (${targetSlug}) para empresaId ${firstEmpresa.id}`);

      // 2. Sembrar productos para bebés si la empresa no tiene productos publicados en web
      const webProductsCount = await this.prisma.producto.count({
        where: { empresaId: firstEmpresa.id, publicadoWeb: true }
      });

      if (webProductsCount === 0) {
        const seedBabyProducts = [
          {
            sku: "PAN-WINNY-E0-50",
            nombre: "Pañal Winny Sensitive Etapa 0 (RN) x 50 Unidades",
            descripcion: "Cuidado superior con indicador de humedad y tela supersuavecita para recién nacido.",
            descripcionWeb: "Pañal Winny Sensitive Etapa 0 (RN) especialmente diseñado para la piel ultrasensible del recién nacido (hasta 4.5 Kg / 10 lbs). Cuenta con indicador de humedad que cambia de color cuando es momento del cambio, tela supersuavecita, diseño anatómico y corte especial para el cuidado del cordón umbilical.",
            precioBase: 41000,
            precioWeb: 41000,
            publicadoWeb: true,
            slug: "panal-winny-sensitive-etapa-0-50",
            imagen: "/productos/winny-sensitive-etapa-0-50.jpg",
            esDestacado: true
          },
          {
            sku: "PAN-WINNY-PANTS-E5-50",
            nombre: "Pañal Winny Pants Etapa 5 (XXG) x 50 Unidades",
            descripcion: "Pañal tipo calzoncito ultra absorbente con fibra natural, fácil de poner y quitar.",
            descripcionWeb: "Pañal Winny Pants Etapa 5 (XXG) diseñado como ropita interior para bebés de más de 14 Kg (más de 30 lbs). Ofrece máxima absorción con fibra natural, cintura elástica 360° ultra suave que se adapta a cada movimiento del bebé y laterales fáciles de rasgar para un cambio rápido y cómodo.",
            precioBase: 75000,
            precioWeb: 75000,
            publicadoWeb: true,
            slug: "panal-winny-pants-etapa-5-50",
            imagen: "/productos/winny-pants-etapa-5-50.jpg",
            esDestacado: true
          },
          {
            sku: "GEND-HUMO-01",
            nombre: "Kit Cañones de Humo Revelación de Género (Dúo Rosa / Azul)",
            descripcion: "Efecto de humo continuo de alta densidad y colores ultrabrillantes para revelación de género.",
            descripcionWeb: "Cañones de humo formulados con polvos de color 100% orgánicos, biodegradables y no tóxicos. El tubo viene con empaque neutro que oculta el color con código secreto.",
            precioBase: 55000,
            precioWeb: 55000,
            publicadoWeb: true,
            slug: "canones-humo-revelacion",
            imagen: "https://images.unsplash.com/photo-1530103862676-de8c9debad1d?w=700&auto=format&fit=crop&q=80",
            esDestacado: true
          },
          {
            sku: "SHOW-TORTA-01",
            nombre: "Torta de Pañales Temática 'Oso Soñador' 3 Pisos",
            descripcion: "Espectacular centro de mesa y regalo útil para Baby Shower con 60 pañales y accesorios.",
            descripcionWeb: "Creación artesanal premium elaborada con 60 pañales Huggies/Pampers Etapa 1, decorada con cintas de raso, peluche de apego hipoalergénico y manta térmica.",
            precioBase: 145000,
            precioWeb: 145000,
            publicadoWeb: true,
            slug: "torta-panales-baby-shower",
            imagen: "https://images.unsplash.com/photo-1515488042361-ee00e0ddd4e4?w=700&auto=format&fit=crop&q=80",
            esDestacado: true
          },
          {
            sku: "PAN-HUGGIES-120",
            nombre: "Bulto Pañales Huggies Natural Care x120 Unidades",
            descripcion: "Pañal con tecnología de máxima absorción y suavidad tipo algodón con indicador de humedad.",
            descripcionWeb: "Pañales con absorción reforzada de hasta 12 horas de protección continua. Cuentan con indicador de humedad inteligente y barreras antifugas.",
            precioBase: 94000,
            precioWeb: 94000,
            publicadoWeb: true,
            slug: "bulto-panales-huggies-120",
            imagen: "https://images.unsplash.com/photo-1584820927498-cfe5211fd8bf?w=700&auto=format&fit=crop&q=80",
            esDestacado: true
          },
          {
            sku: "JUG-PIANO-01",
            nombre: "Gimnasio Sensorial Piano Musical Kick & Play",
            descripcion: "Manta acolchada con arco de estimulación visual y piano musical interactivo.",
            descripcionWeb: "Estimula el desarrollo motriz y sensorial del bebé desde los primeros meses con 5 juguetes colgantes desmontables y piano de 4 teclas luminosas.",
            precioBase: 135000,
            precioWeb: 135000,
            publicadoWeb: true,
            slug: "gimnasio-piano-sensorial",
            imagen: "https://images.unsplash.com/photo-1596461404969-9ae70f2830c1?w=700&auto=format&fit=crop&q=80",
            esDestacado: true
          },
          {
            sku: "ROP-AJUAR-PIMA",
            nombre: "Ajuar Completo Primera Puesta 100% Algodón Pima (5 Piezas)",
            descripcion: "Set de bienvenida para la clínica con algodón Pima hipoalergénico ultrasuave.",
            descripcionWeb: "Confeccionado con el algodón Pima más suave del mundo, transpirable y sin costuras que rocen la delicada piel del recién nacido.",
            precioBase: 89000,
            precioWeb: 89000,
            publicadoWeb: true,
            slug: "ajuar-primera-puesta-pima",
            imagen: "https://images.unsplash.com/photo-1522771739844-6a9f6d5f14af?w=700&auto=format&fit=crop&q=80",
            esDestacado: true
          },
          {
            sku: "PAS-COCHE-COMPACT",
            nombre: "Coche Paseador Ultracompacto Plegado Automático",
            descripcion: "Coche ligero de aluminio aeroespacial apto desde recién nacido hasta los 22kg.",
            descripcionWeb: "Máxima comodidad y practicidad para los padres. Se pliega de forma autónoma con presionar un botón en el manillar.",
            precioBase: 490000,
            precioWeb: 490000,
            publicadoWeb: true,
            slug: "coche-paseador-ultracompacto",
            imagen: "https://images.unsplash.com/photo-1591088398332-8a7791972843?w=700&auto=format&fit=crop&q=80",
            esDestacado: true
          }
        ];

        for (const p of seedBabyProducts) {
          await this.prisma.producto.create({
            data: {
              empresaId: firstEmpresa.id,
              ...p
            }
          });
        }
        console.log(`🌱 Sembrados productos Distribuidora Baby World para la empresaId ${firstEmpresa.id}`);
      }
    }
  }

  /**
   * Calcula las unidades reales disponibles según Control de Existencias (bodegas activas: cantidad - reservada).
   * Si el producto no maneja bodega (ej. servicio), devuelve 999.
   */
  public calcularStockDisponible(
    prod: {
      manejaBodega?: boolean | null;
      stock?: Array<{ cantidad?: any; cantidadReservada?: any; bodegaId?: number; bodega?: { id?: number; activo?: boolean } | null }> | null;
    },
    bodegasPermitidas?: number[] | null,
  ): number {
    if (prod.manejaBodega === false) return 999;
    return (prod.stock || []).reduce((sum, s) => {
      if (s.bodega && s.bodega.activo === false) return sum;
      const bId = s.bodegaId ?? (s.bodega as any)?.id;
      if (bodegasPermitidas && bodegasPermitidas.length > 0 && bId && !bodegasPermitidas.includes(bId)) {
        return sum;
      }
      const disponible = Math.max(0, Number(s.cantidad || 0) - Number(s.cantidadReservada || 0));
      return sum + disponible;
    }, 0);
  }

  private redondearPrecio(valor: number, modo?: string): number {
    if (modo === 'CENTENA') {
      return Math.round(valor / 100) * 100;
    }
    if (modo === 'MILLAR') {
      return Math.round(valor / 1000) * 1000;
    }
    return Math.round(valor);
  }

  /**
   * Resuelve el subtotal base, el porcentaje/tipo de IVA ERP y el total con impuestos incluidos.
   * Aplica la regla en dos fases:
   *  1. Recargo de tienda virtual (Markup) sobre el precio base o web manual.
   *  2. Descuento de tienda virtual (Sale) aplicado SOBRE el precio regular de la tienda.
   * Si hay descuento activo, genera el `precioAnterior` (tachado) y el `precioTotal` final con descuento.
   */
  public resolverPrecioYImpuesto(
    prod: {
      id?: number;
      categoriaId?: number | null;
      precioBase?: any;
      precioWeb?: any;
      tipoIva?: string | null;
      liquidarIva?: boolean | null;
      productoExentoIva?: boolean | null;
      appliedTaxIds?: any;
    },
    reglasPrecios?: any,
  ) {
    const web = Number(prod.precioWeb ?? 0);
    const base = Number(prod.precioBase ?? 0);
    const precioBaseCalculo = web > 0 ? web : base;

    const catId = prod.categoriaId ? String(prod.categoriaId) : null;
    const parentCatId = (prod as any).categoria?.parentId
      ? String((prod as any).categoria.parentId)
      : ((prod as any).categoria?.parent?.id ? String((prod as any).categoria.parent.id) : null);
    const prodId = prod.id ? String(prod.id) : null;

    const recargos = reglasPrecios?.recargos;
    const descuentos = reglasPrecios?.descuentos;
    const modoRedondeo = recargos?.redondeo || 'CENTENA';

    // 1. Recargo de tienda virtual (Markup)
    let recargoPct = 0;
    let precioRegularSubtotal = precioBaseCalculo;

    if (recargos && recargos.activo !== false) {
      if (catId && recargos.categorias && recargos.categorias[catId] !== undefined && recargos.categorias[catId] !== null && recargos.categorias[catId] !== '') {
        recargoPct = Number(recargos.categorias[catId]);
      } else if (parentCatId && recargos.categorias && recargos.categorias[parentCatId] !== undefined && recargos.categorias[parentCatId] !== null && recargos.categorias[parentCatId] !== '') {
        recargoPct = Number(recargos.categorias[parentCatId]);
      } else if (recargos.global !== undefined && recargos.global !== null && recargos.global !== '') {
        recargoPct = Number(recargos.global);
      }

      if (recargoPct !== 0 && !isNaN(recargoPct)) {
        precioRegularSubtotal = this.redondearPrecio(precioBaseCalculo * (1 + recargoPct / 100), modoRedondeo);
      }
    }

    // 2. Descuento de tienda virtual (Sale) - Se aplica SOBRE el precio regular de la tienda
    let descuentoPct = 0;
    let precioFinalSubtotal = precioRegularSubtotal;
    let tieneDescuento = false;

    if (descuentos && descuentos.activo !== false) {
      if (prodId && descuentos.productos && descuentos.productos[prodId] !== undefined && descuentos.productos[prodId] !== null && descuentos.productos[prodId] !== '') {
        descuentoPct = Number(descuentos.productos[prodId]);
      } else if (catId && descuentos.categorias && descuentos.categorias[catId] !== undefined && descuentos.categorias[catId] !== null && descuentos.categorias[catId] !== '') {
        descuentoPct = Number(descuentos.categorias[catId]);
      } else if (parentCatId && descuentos.categorias && descuentos.categorias[parentCatId] !== undefined && descuentos.categorias[parentCatId] !== null && descuentos.categorias[parentCatId] !== '') {
        descuentoPct = Number(descuentos.categorias[parentCatId]);
      } else if (descuentos.global !== undefined && descuentos.global !== null && descuentos.global !== '') {
        descuentoPct = Number(descuentos.global);
      }

      if (descuentoPct > 0 && !isNaN(descuentoPct)) {
        tieneDescuento = true;
        const montoDcto = precioRegularSubtotal * (descuentoPct / 100);
        precioFinalSubtotal = this.redondearPrecio(precioRegularSubtotal - montoDcto, modoRedondeo);
      }
    }

    const appliedTaxIds = Array.isArray(prod.appliedTaxIds) ? prod.appliedTaxIds.map((t: any) => String(t)) : null;
    let effectiveTipoIva = String(prod.tipoIva || 'GRAVADO_19').toUpperCase();

    if (prod.productoExentoIva === true) {
      effectiveTipoIva = 'EXENTO';
    } else if (prod.liquidarIva === false || (appliedTaxIds && appliedTaxIds.length === 0)) {
      effectiveTipoIva = 'EXCLUIDO';
    } else if (appliedTaxIds && appliedTaxIds.some((t) => t.toLowerCase().includes('5'))) {
      effectiveTipoIva = 'GRAVADO_5';
    }

    let ivaPct = 0;
    let pedidoTipoIva: 'IVA_19' | 'IVA_5' | 'IVA_0' | 'EXCLUIDO' = 'EXCLUIDO';

    if (effectiveTipoIva === 'GRAVADO_19' || effectiveTipoIva === 'IVA_19') {
      ivaPct = 19;
      pedidoTipoIva = 'IVA_19';
    } else if (effectiveTipoIva === 'GRAVADO_5' || effectiveTipoIva === 'IVA_5') {
      ivaPct = 5;
      pedidoTipoIva = 'IVA_5';
    } else if (effectiveTipoIva === 'EXENTO' || effectiveTipoIva === 'IVA_0') {
      ivaPct = 0;
      pedidoTipoIva = 'IVA_0';
    } else {
      ivaPct = 0;
      pedidoTipoIva = 'EXCLUIDO';
    }

    // Precio a cobrar en la tienda (con descuento aplicado)
    const precioSubtotal = Math.round(precioFinalSubtotal);
    const impuesto = Math.round(precioSubtotal * (ivaPct / 100));
    const precioTotal = precioSubtotal + impuesto;

    // Precio anterior (tachado en la tienda, precio regular con recargo si aplica)
    let precioAnterior: number | null = null;
    let precioAnteriorSubtotal: number | null = null;
    if (tieneDescuento && precioRegularSubtotal > precioFinalSubtotal) {
      precioAnteriorSubtotal = Math.round(precioRegularSubtotal);
      const impuestoAnterior = Math.round(precioAnteriorSubtotal * (ivaPct / 100));
      precioAnterior = precioAnteriorSubtotal + impuestoAnterior;
    }

    return {
      precioSubtotal,
      impuesto,
      precioTotal,
      ivaPct,
      tipoIva: effectiveTipoIva,
      pedidoTipoIva,
      recargoPct,
      descuentoPct,
      precioAnterior,
      precioAnteriorSubtotal,
      tieneDescuento,
    };
  }

  private async obtenerPopularidadProductos30d(empresaId: number): Promise<Map<number, number>> {
    const ahora = Date.now();
    const cached = this.popularidadCache.get(empresaId);
    if (cached && cached.expiresAt > ahora) {
      return cached.scores;
    }

    const hace30d = new Date(ahora - 30 * 24 * 60 * 60 * 1000);
    const scores = new Map<number, number>();
    const sumar = (productoId: number | null | undefined, puntos: number) => {
      if (!productoId || puntos <= 0) return;
      scores.set(productoId, (scores.get(productoId) || 0) + puntos);
    };

    try {
      const [eventos, itemsVendidos] = await Promise.all([
        this.prisma.eventoTienda.groupBy({
          by: ['productoId', 'tipo'],
          where: {
            empresaId,
            productoId: { not: null },
            tipo: { in: ['VER_PRODUCTO', 'AGREGAR_CARRITO', 'CONTACTO_WHATSAPP'] },
            createdAt: { gte: hace30d },
          },
          _count: { _all: true },
        }),
        this.prisma.pedidoVentaItem.findMany({
          where: {
            pedido: {
              empresaId,
              estado: { not: 'ANULADO' },
              createdAt: { gte: hace30d },
            },
          },
          select: { productoId: true },
        }),
      ]);

      const pesosEvento: Record<string, number> = {
        VER_PRODUCTO: 1,
        AGREGAR_CARRITO: 5,
        CONTACTO_WHATSAPP: 8,
      };
      for (const ev of eventos) {
        const peso = pesosEvento[ev.tipo] || 0;
        const count = Number((ev as any)._count?._all || 0);
        sumar(ev.productoId, count * peso);
      }

      for (const item of itemsVendidos) {
        sumar(item.productoId, 15);
      }
    } catch (err: any) {
      this.logger.warn(`No se pudo calcular popularidad 30d para empresaId ${empresaId}: ${err?.message || err}`);
    }

    if (this.popularidadCache.size >= 50) {
      const oldestKey = this.popularidadCache.keys().next().value;
      if (oldestKey !== undefined) this.popularidadCache.delete(oldestKey);
    }
    this.popularidadCache.set(empresaId, {
      scores,
      expiresAt: ahora + this.POPULARIDAD_CACHE_TTL_MS,
    });

    return scores;
  }

  async getProductosWebPublic(slug: string) {
    await this.autoInitializeBabyWorld(slug);

    const config = await this.prisma.configuracionTienda.findFirst({
      where: {
        OR: [
          { slugTienda: slug },
          { dominioPropio: slug }
        ]
      },
      include: {
        empresa: {
          select: { id: true, nombre: true, nombreComercial: true, municipio: true, permiteStockNegativo: true }
        }
      }
    });
    if (!config || !config.activo) {
      throw new NotFoundException('Tienda no encontrada o inactiva');
    }

    const [productos, popularidadMap] = await Promise.all([
      this.prisma.producto.findMany({
        where: { empresaId: config.empresaId, publicadoWeb: true, activo: true },
        select: {
          id: true,
          nombre: true,
          sku: true,
          referencia: true,
          precioBase: true,
          precioWeb: true,
          tipoIva: true,
          liquidarIva: true,
          productoExentoIva: true,
          appliedTaxIds: true,
          manejaBodega: true,
          slug: true,
          imagen: true,
          descripcion: true,
          descripcionWeb: true,
          esDestacado: true,
          metadataWeb: true,
          categoriaId: true,
          categoria: {
            select: {
              id: true,
              nombre: true,
              parentId: true,
              parent: {
                select: {
                  id: true,
                  nombre: true
                }
              }
            }
          },
          marca: {
            select: {
              nombre: true
            }
          },
          stock: {
            select: {
              cantidad: true,
              cantidadReservada: true,
              bodegaId: true,
              bodega: {
                select: {
                  id: true,
                  activo: true
                }
              }
            }
          },
          variantes: {
            where: { activo: true },
            select: {
              id: true,
              sku: true,
              nombre: true,
              atributos: true,
              precioBase: true,
              stock: {
                select: {
                  cantidad: true,
                  cantidadReservada: true,
                  bodegaId: true,
                  bodega: {
                    select: { id: true, activo: true }
                  }
                }
              }
            }
          }
        }
      }),
      this.obtenerPopularidadProductos30d(config.empresaId),
    ]);

    const bodegasFiltro = Array.isArray(config.bodegasIds) && config.bodegasIds.length > 0
      ? (config.bodegasIds as any[]).map((bid: any) => Number(bid)).filter((bid: number) => !isNaN(bid))
      : null;

    return productos
      .map((p) => {
        const pricing = this.resolverPrecioYImpuesto(p, (config as any)?.reglasPrecios);

        const variantesFormateadas = ((p as any).variantes ?? []).map((v: any) => {
          const vStock = (v.stock ?? [])
            .filter((s: any) => {
              if (s.bodega && s.bodega.activo === false) return false;
              const bId = s.bodegaId ?? s.bodega?.id;
              if (bodegasFiltro && bodegasFiltro.length > 0 && bId && !bodegasFiltro.includes(bId)) {
                return false;
              }
              return true;
            })
            .reduce((sum: number, s: any) => sum + Math.max(0, Number(s.cantidad || 0) - Number(s.cantidadReservada || 0)), 0);

          const vBase = Number(v.precioBase || 0);
          // Si la variante tiene precio base específico diferente del producto padre,
          // se calcula su pricing aplicando las mismas reglas de recargo, descuento e impuesto.
          // Si no tiene precio base o es igual al producto padre, hereda exactamente el pricing del producto.
          let vPricing = pricing;
          if (vBase > 0 && vBase !== Number(p.precioBase || 0)) {
            vPricing = this.resolverPrecioYImpuesto({ ...p, precioBase: vBase, precioWeb: null }, (config as any)?.reglasPrecios);
          }

          return {
            id: v.id,
            sku: v.sku,
            nombre: v.nombre,
            atributos: v.atributos,
            precioBase: vBase > 0 ? vBase : Number(p.precioBase || 0),
            precio: vPricing.precioTotal,
            precioSubtotal: vPricing.precioSubtotal,
            impuesto: vPricing.impuesto,
            precioAnterior: vPricing.precioAnterior,
            stockDisponible: vStock,
          };
        });

        const tieneVariantes = variantesFormateadas.length > 0;
        let stockDisponible = tieneVariantes
          ? variantesFormateadas.reduce((acc: number, v: any) => acc + v.stockDisponible, 0)
          : this.calcularStockDisponible(p, bodegasFiltro);

        const ventaSinStock = Boolean((config as any)?.empresa?.permiteStockNegativo);
        if (ventaSinStock) {
          stockDisponible = Math.max(stockDisponible, 999);
          if (tieneVariantes) {
            variantesFormateadas.forEach((v: any) => {
              if (v.stockDisponible <= 0) v.stockDisponible = 999;
            });
          }
        }
        return {
          ...p,
          variantes: variantesFormateadas,
          tieneVariantes,
          stockDisponible,
          precioSubtotal: pricing.precioSubtotal,
          impuesto: pricing.impuesto,
          precioTotal: pricing.precioTotal,
          precio: pricing.precioTotal,
          precioAnterior: pricing.precioAnterior,
          descuentoPct: pricing.descuentoPct,
          recargoPct: pricing.recargoPct,
          tieneDescuento: pricing.tieneDescuento,
          ivaPct: pricing.ivaPct,
          tipoIvaEfectivo: pricing.tipoIva,
          popularidadScore: popularidadMap.get(p.id) || 0,
        };
      })
      .sort((a, b) => {
        if (a.stockDisponible > 0 && b.stockDisponible <= 0) return -1;
        if (a.stockDisponible <= 0 && b.stockDisponible > 0) return 1;
        return 0;
      });
  }

  async getCategoriasWebPublic(slug: string) {
    await this.autoInitializeBabyWorld(slug);

    const config = await this.prisma.configuracionTienda.findFirst({
      where: {
        OR: [
          { slugTienda: slug },
          { dominioPropio: slug }
        ]
      },
      include: {
        empresa: {
          select: { id: true, nombre: true, nombreComercial: true, municipio: true, permiteStockNegativo: true }
        }
      }
    });
    if (!config || !config.activo) {
      throw new NotFoundException('Tienda no encontrada o inactiva');
    }

    const categorias = await this.prisma.categoria.findMany({
      where: {
        empresaId: config.empresaId,
        activo: true,
      },
      select: {
        id: true,
        nombre: true,
        slug: true,
        parentId: true,
        parent: {
          select: {
            id: true,
            nombre: true,
            slug: true,
          }
        },
        hijos: {
          where: { activo: true },
          select: {
            id: true,
            nombre: true,
            slug: true,
          }
        },
        _count: {
          select: {
            productos: {
              where: {
                publicadoWeb: true,
                activo: true,
              }
            }
          }
        }
      },
      orderBy: [
        { parentId: 'asc' },
        { nombre: 'asc' }
      ]
    });

    return categorias;
  }

  async getTiendaInfoPublic(slug: string) {
    await this.autoInitializeBabyWorld(slug);

    const config = await this.prisma.configuracionTienda.findFirst({
      where: {
        OR: [
          { slugTienda: slug },
          { dominioPropio: slug }
        ]
      },
      select: {
        nombreTienda: true,
        slugTienda: true,
        dominioPropio: true,
        whatsappVentas: true,
        instagramUrl: true,
        facebookUrl: true,
        costoEnvioBase: true,
        montoEnvioGratis: true,
        activo: true,
      }
    });

    if (!config || !config.activo) {
      throw new NotFoundException('Tienda no encontrada o inactiva');
    }

    return config;
  }

  // Zonas de cobertura regional directa para Distribuidora Baby World (Valle del Cauca cercano)
  private readonly ZONAS_LOCALES = [
    'cali',
    'candelaria',
    'poblado campestre',
    'ciudad del campo',
    'palmira',
    'jamundi',
    'jamundí',
    'yumbo',
    'buga',
    'guadalajara de buga',
    'tulua',
    'tuluá',
    'pradera',
    'florida',
    'el cerrito',
    'ginebra',
    'guacari',
    'guacarí',
    'rozo',
    'villagorgona',
    'juanchito',
    'san pedro',
    'andalucia',
    'andalucía',
    'bugalagrande',
  ];

  private resolverNombreTienda(config: any): string {
    const raw = config?.nombreTienda && config.nombreTienda !== 'Edatia Demo SAS'
      ? String(config.nombreTienda).trim()
      : '';
    if (raw) return raw;
    const emp = config?.empresa?.nombreComercial?.trim() || config?.empresa?.nombre?.trim();
    if (emp) return emp;
    if (config?.slugTienda === 'distribuidorababyworld') return 'Distribuidora Baby World';
    return config?.slugTienda || 'Tienda Virtual';
  }

  private resolverBaseUrlTienda(config: any): string {
    if (config?.dominioPropio) {
      const dom = String(config.dominioPropio).replace(/^https?:\/\//, '').replace(/\/$/, '');
      return `https://${dom}`;
    }
    if (config?.slugTienda && config.slugTienda !== 'distribuidorababyworld') {
      return `https://${config.slugTienda}.edatia.com`;
    }
    return 'https://distribuidorababyworld.com';
  }

  private obtenerZonasLocales(config?: any): string[] {
    const fromReglas = (config?.reglasPrecios as any)?.zonasLocales;
    const fromPagos = (config?.metodosPago as any)?.zonasLocales;
    const configured = Array.isArray(fromReglas) ? fromReglas : Array.isArray(fromPagos) ? fromPagos : null;
    if (configured) {
      const cleaned = configured.map((z: any) => String(z || '').trim()).filter(Boolean);
      if (cleaned.length > 0) return cleaned;
    }
    if (!config || config.slugTienda === 'distribuidorababyworld') {
      return this.ZONAS_LOCALES;
    }
    const municipio = config?.empresa?.municipio?.trim();
    return municipio ? [municipio] : [];
  }

  private buildMensajeErrorContraEntrega(config: any): string {
    const zonas = this.obtenerZonasLocales(config);
    if (zonas.length > 0) {
      return `El pago contra entrega solo está disponible para cobertura local (${zonas.join(', ')}). Para envíos nacionales, selecciona otro medio de pago.`;
    }
    return 'El pago contra entrega no está disponible para tu ciudad.';
  }

  public esZonaLocal(ciudad?: string | null, config?: any): boolean {
    const zonas = this.obtenerZonasLocales(config);
    if (zonas.length === 0) return true;
    if (!ciudad) return false;
    const norm = String(ciudad).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
    return zonas.some((z) => {
      const zNorm = z.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
      if (!zNorm) return false;
      const escaped = zNorm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`).test(norm);
    });
  }

  // Regla de envío: si la tienda tiene costoEnvioBase > 0 lo aplica; Baby World mantiene fallback $8.000 (gratis >= $150.000).
  private calcularEnvio(subtotal: number, ciudad?: string | null, config?: any) {
    const zonas = this.obtenerZonasLocales(config);
    if (ciudad && zonas.length > 0 && !this.esZonaLocal(ciudad, config)) {
      return 0; // Nacional: Flete al cobro directamente a la transportadora
    }
    const esBabyWorld = !config || config.slugTienda === 'distribuidorababyworld';
    const costoBase = Number(config?.costoEnvioBase ?? 0);
    const montoGratis = Number(config?.montoEnvioGratis ?? 0);
    const costoLocal = costoBase > 0 ? costoBase : (esBabyWorld ? 8000 : 0);
    const umbralGratis = montoGratis > 0 ? montoGratis : (esBabyWorld ? 150000 : 0);
    if (umbralGratis > 0 && subtotal >= umbralGratis) {
      return 0;
    }
    return costoLocal;
  }

  private sanitizeText(v: unknown, max: number): string {
    return String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);
  }

  async crearPedidoWeb(slug: string, dto: any, clientMeta?: { ip?: string; userAgent?: string }) {
    const config = await this.prisma.configuracionTienda.findFirst({
      where: {
        OR: [
          { slugTienda: slug },
          { dominioPropio: slug }
        ]
      },
      include: {
        empresa: {
          select: { id: true, nombre: true, nombreComercial: true, municipio: true, permiteStockNegativo: true }
        }
      }
    });
    if (!config || !config.activo) {
      throw new NotFoundException('Tienda no encontrada o inactiva');
    }

    const empresaId = config.empresaId;

    // ── Validación de entrada (nunca confiar en el navegador) ──
    const nombre = this.sanitizeText(dto?.nombre, 120);
    const telefono = this.sanitizeText(dto?.telefono, 30).replace(/[^\d+ ]/g, '');
    const ciudad = this.sanitizeText(dto?.ciudad, 80);
    const direccion = this.sanitizeText(dto?.direccion, 400);
    const email = this.sanitizeText(dto?.email, 120);
    const medioPago = this.sanitizeText(dto?.medioPago, 80);
    const metodoCodigo = ['contra_entrega', 'transferencia', 'mercadopago', 'credito'].includes(dto?.metodoPagoCodigo)
      ? dto.metodoPagoCodigo
      : (medioPago.includes('Contra Entrega') ? 'contra_entrega' : (medioPago.toLowerCase().includes('crédito') || medioPago.toLowerCase().includes('credito') ? 'credito' : 'transferencia'));

    const rawDocumento = this.sanitizeText(dto?.documento || dto?.numeroDocumento, 30).replace(/[^\w-]/g, '');
    const esConsumidorFinal = Boolean(dto?.esConsumidorFinal) || rawDocumento === '222222222222';
    const tipoDocumento = ['CC', 'NIT', 'CE', 'PASAPORTE', 'TI'].includes(dto?.tipoDocumento)
      ? dto.tipoDocumento
      : (esConsumidorFinal ? 'NIT' : 'CC');
    const numeroDocumento = esConsumidorFinal ? '222222222222' : rawDocumento;
    const refCodigo = this.sanitizeText(dto?.refCodigo, 40).toUpperCase();
    const origenAliado = dto?.origenAliado === 'PEDIDO_ALIADO' ? 'PEDIDO_ALIADO' : 'LINK_WEB';

    if (!nombre || telefono.replace(/\D/g, '').length < 7 || !direccion || !ciudad) {
      throw new BadRequestException('Datos de entrega incompletos');
    }
    if (!Array.isArray(dto?.items) || dto.items.length === 0 || dto.items.length > 100) {
      throw new BadRequestException('El carrito está vacío o es inválido');
    }

    // Agrupar cantidades por producto
    const cantidades = new Map<number, number>();
    for (const it of dto.items) {
      const id = Number(it?.productoId);
      const cant = Number(it?.cantidad);
      if (!Number.isInteger(id) || id <= 0 || !Number.isInteger(cant) || cant < 1 || cant > 999) {
        throw new BadRequestException('Producto o cantidad inválida');
      }
      cantidades.set(id, (cantidades.get(id) ?? 0) + cant);
    }

    // Precios, impuestos y stock real SIEMPRE desde la base de datos
    const bodegasFiltro = Array.isArray(config.bodegasIds) && config.bodegasIds.length > 0
      ? (config.bodegasIds as any[]).map((bid: any) => Number(bid)).filter((bid: number) => !isNaN(bid))
      : null;

    const productoIdsUnicos: number[] = Array.from(new Set<number>(dto.items.map((it: any) => Number(it.productoId))));
    const productos = await this.prisma.producto.findMany({
      where: { id: { in: productoIdsUnicos }, empresaId, publicadoWeb: true, activo: true },
      select: {
        id: true,
        nombre: true,
        precioWeb: true,
        precioBase: true,
        costoPromedio: true,
        comisionValor: true,
        tipoIva: true,
        liquidarIva: true,
        productoExentoIva: true,
        appliedTaxIds: true,
        manejaBodega: true,
        categoriaId: true,
        categoria: {
          select: {
            id: true,
            nombre: true,
            parentId: true,
            parent: { select: { id: true, nombre: true } },
          },
        },
        stock: {
          select: {
            cantidad: true,
            cantidadReservada: true,
            bodegaId: true,
            bodega: {
              select: {
                id: true,
                activo: true,
              },
            },
          },
        },
        variantes: {
          where: { activo: true },
          select: {
            id: true,
            sku: true,
            nombre: true,
            precioBase: true,
            stock: {
              select: {
                cantidad: true,
                cantidadReservada: true,
                bodegaId: true,
                bodega: { select: { id: true, activo: true } },
              },
            },
          },
        },
      },
    });

    const prodMap = new Map<number, any>(productos.map(p => [p.id, p]));
    if (prodMap.size !== productoIdsUnicos.length) {
      throw new BadRequestException('Uno o más productos ya no están disponibles');
    }

    const lineas: any[] = dto.items.map((it: any) => {
      const p = prodMap.get(Number(it.productoId))!;
      const cantidad = Number(it.cantidad);
      let variante: any = null;
      let nombreLinea = p.nombre;

      if (it.varianteId) {
        variante = (p.variantes || []).find((v: any) => v.id === Number(it.varianteId));
        if (!variante) {
          throw new BadRequestException(`La variante seleccionada para "${p.nombre}" no existe o fue desactivada.`);
        }
        nombreLinea = `${p.nombre} · ${variante.nombre}`;

        // Calcular stock de la variante en las bodegas autorizadas de la tienda
        const vStock = (variante.stock || [])
          .filter((s: any) => {
            if (s.bodega && s.bodega.activo === false) return false;
            const bId = s.bodegaId ?? s.bodega?.id;
            if (bodegasFiltro && bodegasFiltro.length > 0 && bId && !bodegasFiltro.includes(bId)) {
              return false;
            }
            return true;
          })
          .reduce((sum: number, s: any) => sum + Math.max(0, Number(s.cantidad || 0) - Number(s.cantidadReservada || 0)), 0);

        const ventaSinStock = Boolean((config as any)?.empresa?.permiteStockNegativo);

        if (!ventaSinStock && vStock < cantidad) {
          throw new BadRequestException(
            vStock <= 0
              ? `La variante "${variante.nombre}" de "${p.nombre}" se encuentra agotada.`
              : `Stock insuficiente para "${variante.nombre}" de "${p.nombre}": solo hay ${vStock} und disponible(s).`
          );
        }
      } else {
        const disponible = this.calcularStockDisponible(p, bodegasFiltro);
        const ventaSinStock = Boolean((config as any)?.empresa?.permiteStockNegativo);
        if (!ventaSinStock && disponible < cantidad) {
          throw new BadRequestException(
            disponible <= 0
              ? `El producto "${p.nombre}" se encuentra agotado en inventario.`
              : `Stock insuficiente para "${p.nombre}": solo hay ${disponible} unidad(es) disponible(s).`
          );
        }
      }

      // Si el item especifica una variante con precioBase diferente al producto padre
      const vBase = variante ? Number(variante.precioBase || 0) : 0;
      const targetProd = (vBase > 0 && vBase !== Number(p.precioBase || 0))
        ? { ...p, precioBase: vBase, precioWeb: null }
        : p;
      const pricing = this.resolverPrecioYImpuesto(targetProd, (config as any)?.reglasPrecios);
      const lineSubtotal = pricing.precioSubtotal * cantidad;
      const lineIva = pricing.impuesto * cantidad;
      const lineTotal = pricing.precioTotal * cantidad;

      return {
        productoId: p.id,
        sku: p.sku || null,
        varianteId: variante?.id,
        nombre: nombreLinea,
        cantidad,
        precioSubtotal: pricing.precioSubtotal,
        impuestoUnitario: pricing.impuesto,
        precioTotal: pricing.precioTotal,
        ivaPct: pricing.ivaPct,
        pedidoTipoIva: pricing.pedidoTipoIva,
        lineSubtotal,
        lineIva,
        lineTotal,
        costoPromedio: Number(p.costoPromedio || 0),
        comisionValor: Number(p.comisionValor || 0),
        categoriaId: p.categoriaId,
        categoria: p.categoria,
      };
    });
    if (lineas.some((l: any) => !(l.precioTotal > 0))) {
      throw new BadRequestException('Uno o más productos no tienen precio configurado');
    }

    // ── Evaluación de atribución a Aliado Comercial (Social Selling) ──
    const configAliados = mergeConfigAliados((config as any).configAliados);
    let aliadoAtribuido: any = null;
    let autocompraBloqueada = false;

    if (refCodigo && configAliados.activo) {
      const aliado = await (this.prisma as any).aliadoComercial.findFirst({
        where: { empresaId, codigoReferido: refCodigo, estado: 'ACTIVO' },
      });
      if (aliado) {
        const telClienteNorm = normalizarTelefonoCol(telefono);
        const telAliadoNorm = normalizarTelefonoCol(aliado.telefono);
        const mismoTel = Boolean(telClienteNorm && telAliadoNorm && telClienteNorm === telAliadoNorm);
        const mismoDoc = Boolean(!esConsumidorFinal && numeroDocumento && aliado.numeroDocumento === numeroDocumento);

        if (configAliados.bloquearAutocompra && (mismoTel || mismoDoc)) {
          autocompraBloqueada = true;
        } else {
          aliadoAtribuido = aliado;
        }
      }
    }

    if (metodoCodigo === 'contra_entrega' && config.slugTienda !== 'distribuidorababyworld' && !this.esZonaLocal(ciudad, config)) {
      throw new BadRequestException(this.buildMensajeErrorContraEntrega(config));
    }

    const subtotal = lineas.reduce((s: number, l: any) => s + l.lineSubtotal, 0);
    const baseIva19 = lineas.filter((l: any) => l.ivaPct === 19).reduce((s: number, l: any) => s + l.lineSubtotal, 0);
    const iva19 = lineas.filter((l: any) => l.ivaPct === 19).reduce((s: number, l: any) => s + l.lineIva, 0);
    const baseIva5 = lineas.filter((l: any) => l.ivaPct === 5).reduce((s: number, l: any) => s + l.lineSubtotal, 0);
    const iva5 = lineas.filter((l: any) => l.ivaPct === 5).reduce((s: number, l: any) => s + l.lineIva, 0);
    const impuesto = iva19 + iva5;
    const total = lineas.reduce((s: number, l: any) => s + l.lineTotal, 0);
    const envio = this.calcularEnvio(total, ciudad, config);

    const result = await this.prisma.$transaction(async (tx) => {
      // 1. Encontrar o Crear el Tercero (Cliente)
      let cliente: any = null;

      if (esConsumidorFinal) {
        cliente = await tx.tercero.findFirst({
          where: {
            empresaId,
            numeroDocumento: '222222222222',
          }
        });

        if (!cliente) {
          cliente = await tx.tercero.create({
            data: {
              empresaId,
              nombre: 'Consumidor Final',
              nombreComercial: nombre || 'Consumidor Final Web',
              tipoPersona: 'NATURAL',
              tipoDocumento: 'NIT',
              numeroDocumento: '222222222222',
              email: email || null,
              telefono,
              direccion,
              municipio: ciudad,
              esCliente: true,
              activo: true,
              notas: 'Cliente Consumidor Final registrado desde Tienda Web',
            }
          });
        }
      } else {
        if (numeroDocumento) {
          cliente = await tx.tercero.findFirst({
            where: {
              empresaId,
              numeroDocumento,
            }
          });
        }

        if (!cliente && (email || telefono)) {
          cliente = await tx.tercero.findFirst({
            where: {
              empresaId,
              OR: [
                ...(email ? [{ email }] : []),
                ...(telefono ? [{ telefono }] : [])
              ]
            }
          });
        }

        if (cliente) {
          const updateData: any = {};
          if (!cliente.esCliente) updateData.esCliente = true;
          if (!cliente.email && email) updateData.email = email;
          if (!cliente.telefono && telefono) updateData.telefono = telefono;
          if (!cliente.direccion && direccion) updateData.direccion = direccion;
          if (!cliente.municipio && ciudad) updateData.municipio = ciudad;

          if (Object.keys(updateData).length > 0) {
            cliente = await tx.tercero.update({
              where: { id: cliente.id },
              data: updateData,
            });
          }
        } else {
          const doc = numeroDocumento || `WEB-${1000 + await tx.tercero.count({ where: { empresaId } })}`;
          cliente = await tx.tercero.create({
            data: {
              empresaId,
              nombre,
              tipoPersona: 'NATURAL',
              tipoDocumento,
              numeroDocumento: doc,
              email: email || null,
              telefono,
              direccion,
              municipio: ciudad,
              esCliente: true,
              activo: true,
              notas: 'Cliente registrado desde la Tienda Virtual (Web)',
            }
          });
        }
      }

      // 2. Encontrar la bodega asignada para el pedido web
      let bodega: any = null;
      if (config.bodegaDespachoId) {
        bodega = await tx.bodega.findFirst({
          where: { id: config.bodegaDespachoId, empresaId, activo: true }
        });
      }
      if (!bodega) {
        bodega = await tx.bodega.findFirst({
          where: { empresaId, esPrincipal: true, activo: true }
        });
      }
      if (!bodega) {
        bodega = await tx.bodega.findFirst({
          where: { empresaId, activo: true }
        });
      }
      if (!bodega) {
        bodega = await tx.bodega.create({
          data: {
            empresaId,
            codigo: 'B-PRINCIPAL',
            nombre: 'Bodega Principal',
            esPrincipal: true,
            activo: true,
          }
        });
      }

      // 3. Verificar si viene un orderId previo en estado PENDIENTE para reutilizarlo
      let order: any = null;
      let orderNum = '';

      if (dto.orderId && Number.isInteger(Number(dto.orderId))) {
        const existing = await (tx as any).pedidoVenta.findFirst({
          where: { id: Number(dto.orderId), empresaId, estado: 'PENDIENTE' },
        });
        if (existing) {
          order = existing;
          orderNum = existing.numero;
        }
      }

      const esLocal = this.esZonaLocal(ciudad, config);
      const esGratisNacional = !esLocal && total >= 300000;
      const tipoEnvioTexto = esLocal
        ? `Domicilio Regional ($${envio === 0 ? 'Gratis' : envio})`
        : esGratisNacional
          ? 'Nacional por Transportadora (Envío GRATIS ≥ $300.000)'
          : 'Nacional por Transportadora (Flete al Cobro)';
      const etiquetaAliado = aliadoAtribuido
        ? ` [Aliado: ${aliadoAtribuido.nombre} (${aliadoAtribuido.codigoReferido})]`
        : autocompraBloqueada
          ? ` [Ref ${refCodigo} no comisionable: autocompra]`
          : '';
      const notasPedido = `Pedido recibido desde tienda virtual. Ciudad: ${ciudad}. Dirección: ${direccion}. Teléfono: ${telefono}. Método de pago: ${medioPago || metodoCodigo}. Tipo de Envío: ${tipoEnvioTexto}.${etiquetaAliado}`;
      const condicionesPago = metodoCodigo === 'contra_entrega'
        ? 'CONTRA_ENTREGA'
        : metodoCodigo === 'mercadopago'
          ? 'MERCADOPAGO_PENDIENTE'
          : metodoCodigo === 'credito'
            ? 'CREDITO_PENDIENTE'
            : 'ANTICIPADO';

      if (order) {
        // Reutilizar y actualizar pedido existente
        await (tx as any).pedidoVentaItem.deleteMany({ where: { pedidoId: order.id } });
        order = await (tx as any).pedidoVenta.update({
          where: { id: order.id },
          data: {
            clienteId: cliente.id,
            notas: notasPedido,
            condicionesPago,
            subtotal,
            total,
            descuento: 0,
            baseIva19,
            iva19,
            baseIva5,
            iva5,
            items: {
              create: lineas.map((l: any, idx: number) => ({
                productoId: l.productoId,
                descripcion: l.nombre,
                unidad: 'UND',
                cantidad: l.cantidad,
                precioUnitario: l.precioSubtotal,
                descuentoPct: 0,
                descuentoValor: 0,
                tipoIva: l.pedidoTipoIva,
                baseIva: l.lineSubtotal,
                ivaValor: l.lineIva,
                subtotal: l.lineSubtotal,
                total: l.lineTotal,
                orden: idx
              }))
            }
          }
        });
      } else {
        // Generar nuevo consecutivo de pedido (PedidoVenta)
        const lastOrder = await (tx as any).pedidoVenta.findFirst({
          where: { empresaId },
          orderBy: { id: 'desc' }
        });
        const seq = lastOrder ? parseInt(lastOrder.numero.split('-').pop() ?? '0') + 1 : 1;
        orderNum = `PED-${seq.toString().padStart(6, '0')}`;

        // 4. Crear PedidoVenta
        order = await (tx as any).pedidoVenta.create({
          data: {
            empresaId,
            numero: orderNum,
            clienteId: cliente.id,
            bodegaId: bodega.id,
            fecha: new Date(),
            notas: notasPedido,
            condicionesPago,
            subtotal,
            total,
            descuento: 0,
            baseIva19,
            iva19,
            baseIva5,
            iva5,
            estado: 'PENDIENTE',
            items: {
              create: lineas.map((l: any, idx: number) => ({
                productoId: l.productoId,
                descripcion: l.nombre,
                unidad: 'UND',
                cantidad: l.cantidad,
                precioUnitario: l.precioSubtotal,
                descuentoPct: 0,
                descuentoValor: 0,
                tipoIva: l.pedidoTipoIva,
                baseIva: l.lineSubtotal,
                ivaValor: l.lineIva,
                subtotal: l.lineSubtotal,
                total: l.lineTotal,
                orden: idx
              }))
            }
          }
        });

        // 5. Crear Notificación de Campana en el ERP
        await (tx as any).notificacion.create({
          data: {
            empresaId,
            tipo: 'INFO',
            modulo: 'DIGITAL',
            accionUrl: `/digital/dashboard?pedido=${order.id}`,
            titulo: aliadoAtribuido ? 'Nuevo Pedido Web (Aliado)' : 'Nuevo Pedido Web',
            mensaje: `Se ha recibido el pedido ${orderNum} de ${nombre} por valor de ${this.cop(total + envio)} (${medioPago || metodoCodigo}).${aliadoAtribuido ? ` Referido por aliado: ${aliadoAtribuido.nombre} (${aliadoAtribuido.codigoReferido}).` : ''}`,
            leida: false,
          }
        });
      }

      // 5B. Registrar comisión para el aliado si el pedido no tiene comisión previa y tiene ítems elegibles
      if (aliadoAtribuido) {
        const comisionExistente = await (tx as any).comisionAliado.findFirst({
          where: { pedidoId: order.id },
        });
        if (!comisionExistente) {
          const pctAliado = aliadoAtribuido.porcentajeUtilidad !== null && aliadoAtribuido.porcentajeUtilidad !== undefined
            ? Number(aliadoAtribuido.porcentajeUtilidad)
            : configAliados.porcentajeUtilidad;

          let montoVentaCom = 0;
          let costoTotalCom = 0;
          let utilidadNetaCom = 0;
          let valorComisionTotal = 0;
          const detalleItems: any[] = [];

          for (const l of lineas) {
            if (!esCategoriaHabilitadaAliado(l.categoria, l.categoriaId, configAliados)) continue;
            const calc = calcularGananciaUnitariaAliado({
              precioSubtotal: l.precioSubtotal,
              precioTotal: l.precioTotal,
              costoPromedio: l.costoPromedio,
              comisionValor: l.comisionValor,
              porcentajeUtilidad: pctAliado,
              redondeo: configAliados.redondeoComision,
            });
            if (!calc.elegible || calc.ganancia <= 0) continue;

            const vVenta = l.precioTotal * l.cantidad;
            const vCosto = calc.costo * l.cantidad;
            const vUtilidad = calc.utilidad * l.cantidad;
            const vCom = calc.ganancia * l.cantidad;

            montoVentaCom += vVenta;
            costoTotalCom += vCosto;
            utilidadNetaCom += vUtilidad;
            valorComisionTotal += vCom;
            detalleItems.push({
              productoId: l.productoId,
              nombre: l.nombre,
              cantidad: l.cantidad,
              precioUnitario: l.precioTotal,
              gananciaUnitaria: calc.ganancia,
              comisionTotal: vCom,
            });
          }

          if (valorComisionTotal > 0) {
            await (tx as any).comisionAliado.create({
              data: {
                empresaId,
                aliadoId: aliadoAtribuido.id,
                pedidoId: order.id,
                pedidoNumero: orderNum,
                origen: origenAliado,
                clienteNombre: nombre,
                clienteTelefono: telefono,
                montoVenta: montoVentaCom,
                costoTotal: costoTotalCom,
                utilidadNeta: utilidadNetaCom,
                porcentajeAplicado: pctAliado,
                valorComision: valorComisionTotal,
                estado: 'PENDIENTE',
                detalleItems,
              },
            });
          }
        }
      }

      return { orderId: order.id, numero: orderNum, notasPedido, condicionesPago };
    });

    void this.carritoAbandonado.marcarConvertidoPorPedido(config.empresaId, {
      telefono,
      visitorId: typeof dto?.visitorId === 'string' ? dto.visitorId : undefined,
      pedidoId: result.orderId,
    });

    const nombreTienda = this.resolverNombreTienda(config);
    const storeUrl = this.mp.getStoreUrl(config.slugTienda, (config as any).dominioPropio);

    // 6. Mercado Pago: se crea la preferencia FUERA de la transacción (llamada externa)
    let checkoutUrl: string | null = null;
    if (metodoCodigo === 'mercadopago' && this.mp.isEnabled(config.slugTienda)) {
      const items = lineas.map((l: any) => ({
        id: String(l.productoId),
        title: l.nombre.slice(0, 250),
        quantity: l.cantidad,
        unit_price: l.precioTotal,
      }));
      if (envio > 0) items.push({ id: 'ENVIO', title: 'Envío a domicilio', quantity: 1, unit_price: envio });

      const pref = await this.mp.createPreference({
        slug: config.slugTienda,
        dominioPropio: (config as any).dominioPropio,
        nombreTienda,
        orderId: result.orderId,
        orderNumero: result.numero,
        items,
        payerName: nombre,
      });
      checkoutUrl = pref?.initPoint ?? null;
    }

    // 7. Alerta webhook hacia n8n (WhatsApp) sin bloquear respuesta al comprador.
    // Para Mercado Pago se notifica únicamente cuando el pago queda aprobado o requiere revisión.
    if (metodoCodigo !== 'mercadopago') {
      this.orderWebhook.notifyAsync(config.slugTienda, {
        evento: 'PEDIDO_WEB_CREADO',
        tienda: {
          empresaId: config.empresaId,
          slug: config.slugTienda,
          nombre: nombreTienda,
          whatsappVentas: config.whatsappVentas ?? null,
          url: storeUrl,
        },
        pedido: {
          id: result.orderId,
          numero: result.numero,
          estado: 'PENDIENTE',
          condicionesPago: result.condicionesPago,
          metodoPago: medioPago || metodoCodigo,
          subtotal,
          impuesto,
          envio,
          totalProductos: total,
          totalConEnvio: total + envio,
          notas: result.notasPedido,
          erpUrl: this.resolverErpPedidoUrl(result.orderId),
        },
        cliente: {
          nombre,
          telefono,
          whatsappClienteUrl: this.orderWebhook.buildWhatsAppClientUrl(telefono),
          email: email || null,
          ciudad: ciudad || null,
          direccion: direccion || null,
        },
        items: lineas.map((l: any) => ({
          productoId: l.productoId ?? null,
          descripcion: l.nombre,
          cantidad: l.cantidad,
          precioUnitario: l.precioTotal,
          total: l.lineTotal,
        })),
        aliado: aliadoAtribuido
          ? { nombre: aliadoAtribuido.nombre, codigoReferido: aliadoAtribuido.codigoReferido }
          : null,
      });

      this.metaCapi.sendPurchaseAsync(config.slugTienda, {
        orderNumero: result.numero,
        total: total + envio,
        storeUrl,
        eventSourceUrl: typeof dto?.meta?.eventSourceUrl === 'string' ? dto.meta.eventSourceUrl : storeUrl,
        items: lineas.map((l: any) => ({
          id: l.sku || String(l.productoId),
          quantity: l.cantidad,
          item_price: l.precioTotal,
        })),
        cliente: {
          nombre,
          telefono,
          email: email || null,
          ciudad: ciudad || null,
        },
        fbp: typeof dto?.meta?.fbp === 'string' ? dto.meta.fbp : undefined,
        fbc: typeof dto?.meta?.fbc === 'string' ? dto.meta.fbc : undefined,
        clientIp: clientMeta?.ip,
        clientUserAgent: clientMeta?.userAgent,
      });
    }

    return {
      success: true,
      orderId: result.orderId,
      numero: result.numero,
      subtotal,
      impuesto,
      iva19,
      iva5,
      envio,
      total: total + envio,
      checkoutUrl,
    };
  }

  private resolverErpPedidoUrl(orderId: number): string {
    const base = (process.env.ERP_URL || 'https://erp.edatia.com').trim().replace(/\/+$/, '');
    return `${base}/digital/dashboard?pedido=${orderId}`;
  }

  private buildWebhookFromPedido(
    evento: OrderWebhookInput['evento'],
    config: any,
    pedido: any,
    overrides?: {
      estado?: string;
      condicionesPago?: string | null;
      metodoPago?: string;
      pago?: OrderWebhookInput['pago'];
    },
  ): OrderWebhookInput {
    const subtotal = Number(pedido.subtotal ?? 0);
    const impuesto = Number(pedido.iva19 ?? 0) + Number(pedido.iva5 ?? 0);
    const totalProductos = Number(pedido.total ?? 0);
    const envio = this.calcularEnvio(totalProductos, pedido.cliente?.municipio, config);
    const nombreTienda = this.resolverNombreTienda(config);
    const storeUrl = config?.slugTienda
      ? this.mp.getStoreUrl(config.slugTienda, (config as any).dominioPropio)
      : null;

    return {
      evento,
      tienda: {
        empresaId: config.empresaId,
        slug: config.slugTienda,
        nombre: nombreTienda,
        whatsappVentas: config.whatsappVentas ?? null,
        url: storeUrl,
      },
      pedido: {
        id: pedido.id,
        numero: pedido.numero,
        estado: overrides?.estado ?? pedido.estado,
        condicionesPago: overrides?.condicionesPago ?? pedido.condicionesPago ?? null,
        metodoPago: overrides?.metodoPago ?? (pedido.condicionesPago || 'Mercado Pago'),
        subtotal,
        impuesto,
        envio,
        totalProductos,
        totalConEnvio: totalProductos + envio,
        notas: pedido.notas ?? null,
        erpUrl: this.resolverErpPedidoUrl(pedido.id),
      },
      cliente: {
        nombre: pedido.cliente?.nombre || 'Cliente Web',
        telefono: pedido.cliente?.telefono ?? null,
        whatsappClienteUrl: this.orderWebhook.buildWhatsAppClientUrl(pedido.cliente?.telefono),
        email: pedido.cliente?.email ?? null,
        ciudad: pedido.cliente?.municipio ?? null,
        direccion: pedido.cliente?.direccion ?? null,
      },
      items: (pedido.items || []).map((it: any) => ({
        productoId: it.productoId ?? null,
        descripcion: it.descripcion,
        cantidad: Number(it.cantidad ?? 1),
        precioUnitario: Number(it.precioUnitario ?? 0),
        total: Number(it.total ?? 0),
      })),
      ...(overrides?.pago ? { pago: overrides.pago } : {}),
    };
  }

  private cop(v: number) {
    return new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(v);
  }

  /**
   * Webhook de Mercado Pago. Nunca se confía en el cuerpo: se consulta el pago
   * en la API de MP con el token de la tienda y se valida tienda, pedido y monto.
   */
  async procesarWebhookMercadoPago(slug: string, query: any, body: any, headers: Record<string, any>) {
    const tipo = String(body?.type ?? body?.topic ?? query?.type ?? query?.topic ?? '');
    const dataId = String(body?.data?.id ?? query?.['data.id'] ?? query?.id ?? '');

    if (tipo !== 'payment' || !/^\d{1,20}$/.test(dataId)) {
      return { received: true, ignored: true };
    }

    const config = await this.prisma.configuracionTienda.findFirst({
      where: { slugTienda: slug },
      include: { empresa: { select: { nombre: true, nombreComercial: true, municipio: true } } },
    });
    if (!config || !this.mp.isEnabled(slug)) return { received: true, ignored: true };

    if (!this.mp.verifySignature(slug, headers, dataId)) {
      throw new UnauthorizedException('Firma inválida');
    }

    const pago = await this.mp.getPayment(slug, dataId);
    if (!pago) return { received: true, ignored: true };

    const orderId = Number(pago.external_reference);
    if (!Number.isInteger(orderId) || orderId <= 0) return { received: true, ignored: true };

    const pedido = await this.prisma.pedidoVenta.findFirst({
      where: { id: orderId, empresaId: config.empresaId },
      include: {
        cliente: true,
        items: {
          orderBy: { orden: 'asc' },
          include: { producto: { select: { sku: true } } },
        },
      },
    });
    if (!pedido) return { received: true, ignored: true };

    const esperado = Number(pedido.total) + this.calcularEnvio(Number(pedido.total), pedido.cliente?.municipio, config);
    const marca = `[MP pago ${pago.id}]`;

    // Idempotencia: si ya se registró este pago aprobado, no repetir
    if (pedido.condicionesPago === 'MERCADOPAGO_APROBADO') return { received: true };

    if (pago.status === 'approved') {
      if (pago.currency_id !== 'COP' || Math.round(pago.transaction_amount) < Math.round(esperado)) {
        this.logger.warn(`Pago MP ${pago.id} con monto/moneda inesperados para pedido ${pedido.numero}`);
        await this.prisma.notificacion.create({
          data: {
            empresaId: config.empresaId, tipo: 'ADVERTENCIA', modulo: 'DIGITAL', accionUrl: `/digital/dashboard?pedido=${pedido.id}`,
            titulo: 'Revisar pago Mercado Pago',
            mensaje: `El pago ${pago.id} del pedido ${pedido.numero} no coincide con el total esperado (${this.cop(esperado)}).`,
            leida: false,
          },
        });
        this.orderWebhook.notifyAsync(
          config.slugTienda,
          this.buildWebhookFromPedido('PAGO_MERCADOPAGO_REVISAR', config, pedido, {
            metodoPago: 'Mercado Pago (monto/moneda por revisar)',
            pago: {
              proveedor: 'mercadopago',
              pagoId: pago.id,
              estado: pago.status,
              montoPagado: pago.transaction_amount,
              metodo: pago.payment_method_id ?? null,
            },
          }),
        );
        return { received: true };
      }

      await this.prisma.pedidoVenta.update({
        where: { id: pedido.id },
        data: {
          estado: 'APROBADO',
          condicionesPago: 'MERCADOPAGO_APROBADO',
          notas: `${pedido.notas ?? ''}\n${marca} APROBADO ${this.cop(pago.transaction_amount)} (${pago.payment_method_id ?? ''}).`,
        },
      });
      await this.prisma.notificacion.create({
        data: {
          empresaId: config.empresaId, tipo: 'ALERTA', modulo: 'DIGITAL', accionUrl: `/digital/dashboard?pedido=${pedido.id}`,
          titulo: '💳 Pago recibido (Mercado Pago)',
          mensaje: `El pedido ${pedido.numero} fue pagado: ${this.cop(pago.transaction_amount)}.`,
          leida: false,
        },
      });
      this.orderWebhook.notifyAsync(
        config.slugTienda,
        this.buildWebhookFromPedido('PAGO_MERCADOPAGO_APROBADO', config, pedido, {
          estado: 'APROBADO',
          condicionesPago: 'MERCADOPAGO_APROBADO',
          metodoPago: `Mercado Pago (${pago.payment_method_id ?? 'aprobado'})`,
          pago: {
            proveedor: 'mercadopago',
            pagoId: pago.id,
            estado: pago.status,
            montoPagado: pago.transaction_amount,
            metodo: pago.payment_method_id ?? null,
          },
        }),
      );

      const storeUrl = this.mp.getStoreUrl(config.slugTienda, (config as any).dominioPropio);
      this.metaCapi.sendPurchaseAsync(config.slugTienda, {
        orderNumero: pedido.numero,
        total: Number(pago.transaction_amount || esperado),
        storeUrl,
        eventSourceUrl: storeUrl,
        items: (pedido.items || []).map((i: any) => ({
          id: i.producto?.sku || String(i.productoId),
          quantity: Number(i.cantidad || 1),
          item_price: Number(i.total || 0) / Math.max(1, Number(i.cantidad || 1)),
        })),
        cliente: {
          nombre: pedido.cliente?.nombreComercial || pedido.cliente?.nombre || null,
          telefono: pedido.cliente?.telefono || null,
          email: pedido.cliente?.email || null,
          ciudad: pedido.cliente?.municipio || null,
        },
      });
    } else if (['rejected', 'cancelled', 'refunded', 'charged_back'].includes(pago.status)) {
      if (!(pedido.notas ?? '').includes(`${marca} ${pago.status}`)) {
        await this.prisma.pedidoVenta.update({
          where: { id: pedido.id },
          data: {
            condicionesPago: 'MERCADOPAGO_RECHAZADO',
            notas: `${pedido.notas ?? ''}\n${marca} ${pago.status} (${pago.status_detail}).`,
          },
        });
      }
    }

    return { received: true };
  }

  /**
   * Permite al cliente cambiar la forma de pago de un pedido pendiente desde la web.
   * Si cambia a Mercado Pago, genera la preferencia para que pueda pagar de inmediato.
   */
  async cambiarMetodoPagoWeb(slug: string, orderId: number, body: { metodoCodigo: string; medioPago?: string }) {
    const config = await this.prisma.configuracionTienda.findFirst({
      where: { slugTienda: slug },
      include: { empresa: { select: { nombre: true, nombreComercial: true, municipio: true } } },
    });
    if (!config) throw new NotFoundException('Tienda no encontrada');

    const pedido = await (this.prisma as any).pedidoVenta.findFirst({
      where: { id: orderId, empresaId: config.empresaId },
      include: { items: true, cliente: true },
    });
    if (!pedido) throw new NotFoundException('Pedido no encontrado');

    // Solo permitir si el pedido está en estado PENDIENTE
    if (pedido.estado !== 'PENDIENTE') {
      return { success: false, message: 'El pedido ya no está pendiente de pago.' };
    }

    const metodoCodigo = String(body?.metodoCodigo || '').trim().toLowerCase();
    const medioPago = String(body?.medioPago || metodoCodigo).slice(0, 100);

    if (metodoCodigo === 'contra_entrega' && config.slugTienda !== 'distribuidorababyworld' && !this.esZonaLocal(pedido.cliente?.municipio, config)) {
      throw new BadRequestException(this.buildMensajeErrorContraEntrega(config));
    }

    const condicionesPago = metodoCodigo === 'contra_entrega'
      ? 'CONTRA_ENTREGA'
      : metodoCodigo === 'mercadopago'
        ? 'MERCADOPAGO_PENDIENTE'
        : metodoCodigo === 'credito'
          ? 'CREDITO_PENDIENTE'
          : 'ANTICIPADO';

    const notaCambio = `[Forma de pago cambiada a: ${medioPago}]`;
    const notasActuales = pedido.notas || '';
    const notas = notasActuales.includes(notaCambio) ? notasActuales : `${notasActuales}\n${notaCambio}`;

    await (this.prisma as any).pedidoVenta.update({
      where: { id: pedido.id },
      data: {
        condicionesPago,
        notas,
      },
    });

    let checkoutUrl: string | null = null;
    if (metodoCodigo === 'mercadopago' && this.mp.isEnabled(config.slugTienda)) {
      const envio = this.calcularEnvio(Number(pedido.total), pedido.cliente?.municipio, config);
      const items = (pedido.items || []).map((it: any) => {
        const cant = Math.max(1, Number(it.cantidad || 1));
        const unitTotal = Number(it.total || 0) > 0 ? Math.round(Number(it.total) / cant) : Number(it.precioUnitario || 0);
        return {
          id: String(it.productoId),
          title: String(it.descripcion || 'Producto').slice(0, 250),
          quantity: cant,
          unit_price: unitTotal,
        };
      });
      if (envio > 0) items.push({ id: 'ENVIO', title: 'Envío a domicilio', quantity: 1, unit_price: envio });

      const pref = await this.mp.createPreference({
        slug: config.slugTienda,
        dominioPropio: (config as any).dominioPropio,
        nombreTienda: this.resolverNombreTienda(config),
        orderId: pedido.id,
        orderNumero: pedido.numero,
        items,
        payerName: pedido.cliente?.nombreRazonSocial || 'Cliente',
      });
      checkoutUrl = pref?.initPoint ?? null;
    }

    return {
      success: true,
      orderId: pedido.id,
      numero: pedido.numero,
      condicionesPago,
      checkoutUrl,
    };
  }

  /**
   * Registro público de clientes en el club "Familia Baby World" desde la tienda virtual.
   * Crea o actualiza el Tercero como cliente (tipoPersona NATURAL, CC) con barrio y fecha de cumpleaños.
   */
  async registrarClienteFamilia(slug: string, dto: any) {
    await this.autoInitializeBabyWorld(slug);

    const config = await this.prisma.configuracionTienda.findFirst({
      where: {
        OR: [{ slugTienda: slug }, { dominioPropio: slug }],
      },
      include: {
        empresa: { select: { nombre: true, nombreComercial: true } },
      },
    });
    if (!config || !config.activo) {
      throw new NotFoundException('Tienda no encontrada o inactiva');
    }

    const empresaId = config.empresaId;
    const nombreTienda = this.resolverNombreTienda(config);

    const identificacion = String(dto?.identificacion ?? '').replace(/\D/g, '');
    if (!/^\d{5,15}$/.test(identificacion) || identificacion === '222222222222') {
      throw new BadRequestException('Ingresa un número de identificación válido (solo números, entre 5 y 15 dígitos).');
    }

    const nombreCompleto = this.sanitizeText(dto?.nombreCompleto, 120).replace(/\s+/g, ' ');
    if (!/^[a-zA-ZáéíóúÁÉÍÓÚüÜñÑ\s]{3,120}$/.test(nombreCompleto)) {
      throw new BadRequestException('El nombre completo solo debe contener letras y espacios.');
    }

    const email = this.sanitizeText(dto?.email, 120).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      throw new BadRequestException('Ingresa un correo electrónico válido.');
    }

    const celular = String(dto?.celular ?? '').replace(/\D/g, '');
    if (!/^\d{10,12}$/.test(celular)) {
      throw new BadRequestException('Ingresa un número de celular válido (solo números, 10 dígitos).');
    }

    const departamento = this.sanitizeText(dto?.departamento, 80);
    const ciudad = this.sanitizeText(dto?.ciudad, 80);
    const barrio = this.sanitizeText(dto?.barrio, 80);
    const direccion = this.sanitizeText(dto?.direccion, 250);

    if (departamento.length < 2 || ciudad.length < 2 || barrio.length < 2 || direccion.length < 4) {
      throw new BadRequestException('Completa todos los datos de ubicación (departamento, ciudad, barrio y dirección).');
    }

    const cumpleanosDia = Number(dto?.cumpleanosDia);
    const cumpleanosMes = Number(dto?.cumpleanosMes);
    const diasPorMes = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    if (
      !Number.isInteger(cumpleanosMes) ||
      cumpleanosMes < 1 ||
      cumpleanosMes > 12 ||
      !Number.isInteger(cumpleanosDia) ||
      cumpleanosDia < 1 ||
      cumpleanosDia > diasPorMes[cumpleanosMes - 1]
    ) {
      throw new BadRequestException('Selecciona un día y mes de cumpleaños válido.');
    }

    const mesesNombres = [
      'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
      'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
    ];
    const cumpleTexto = `${cumpleanosDia} de ${mesesNombres[cumpleanosMes - 1]}`;
    const marcaClub = `[Club Familia ${nombreTienda} - Registro web | Barrio: ${barrio} | Cumpleaños: ${cumpleTexto}]`;

    const result = await this.prisma.$transaction(async (tx) => {
      let existing = await tx.tercero.findUnique({
        where: {
          empresaId_tipoDocumento_numeroDocumento: {
            empresaId,
            tipoDocumento: 'CC',
            numeroDocumento: identificacion,
          },
        },
      });

      if (!existing) {
        existing = await tx.tercero.findFirst({
          where: { empresaId, numeroDocumento: identificacion },
        });
      }

      let esNuevo = true;
      if (existing) {
        esNuevo = false;
        const notasPrevias = existing.notas || '';
        const notasActualizadas = notasPrevias.includes('Club Familia')
          ? notasPrevias
          : (notasPrevias ? `${notasPrevias}\n${marcaClub}` : marcaClub);

        await tx.tercero.update({
          where: { id: existing.id },
          data: {
            nombre: nombreCompleto,
            email,
            celular,
            telefono: existing.telefono || celular,
            departamento,
            municipio: ciudad,
            barrio,
            direccion,
            cumpleanosDia,
            cumpleanosMes,
            esCliente: true,
            activo: true,
            notas: notasActualizadas,
          },
        });
      } else {
        await tx.tercero.create({
          data: {
            empresaId,
            tipoPersona: 'NATURAL',
            tipoDocumento: 'CC',
            numeroDocumento: identificacion,
            nombre: nombreCompleto,
            nombreComercial: nombreCompleto,
            email,
            celular,
            telefono: celular,
            pais: 'CO',
            departamento,
            municipio: ciudad,
            barrio,
            direccion,
            cumpleanosDia,
            cumpleanosMes,
            esCliente: true,
            activo: true,
            regimenFiscal: '49',
            notas: marcaClub,
          },
        });
      }

      await (tx as any).notificacion.create({
        data: {
          empresaId,
          tipo: 'INFO',
          titulo: esNuevo ? `🎉 Nuevo miembro Club Familia ${nombreTienda}` : `🎉 Registro actualizado Club Familia ${nombreTienda}`,
          mensaje: `${nombreCompleto} (CC ${identificacion} • Cel ${celular}) de ${ciudad} (${barrio}) se registró para beneficios. Cumpleaños: ${cumpleTexto}.`,
          leida: false,
        },
      });

      return { esNuevo };
    });

    return {
      success: true,
      esNuevo: result.esNuevo,
      nombre: nombreCompleto,
      identificacion,
      cumpleanosDia,
      cumpleanosMes,
    };
  }

  // ── Feed XML para Meta Commerce Manager (Facebook / Instagram Catalog) ───────
  private readonly metaFeedCache = new Map<string, { xml: string; expiresAt: number }>();

  async getMetaFeedXml(slug: string, filtro: string = 'alto_margen', forceRefresh = false): Promise<string> {
    await this.autoInitializeBabyWorld(slug);

    const cacheKey = `${slug}:${filtro}`;
    const cached = this.metaFeedCache.get(cacheKey);
    if (!forceRefresh && cached && cached.expiresAt > Date.now()) {
      return cached.xml;
    }

    const config = await this.prisma.configuracionTienda.findFirst({
      where: {
        OR: [
          { slugTienda: slug },
          { dominioPropio: slug },
        ],
      },
      include: {
        empresa: { select: { nombre: true, nombreComercial: true } },
      },
    });

    if (!config || !config.activo) {
      throw new NotFoundException('Tienda no encontrada o inactiva');
    }

    const baseUrl = this.resolverBaseUrlTienda(config);
    const nombreTiendaMeta = this.resolverNombreTienda(config);

    const productos = await this.prisma.producto.findMany({
      where: {
        empresaId: config.empresaId,
        publicadoWeb: true,
        activo: true,
      },
      select: {
        id: true,
        nombre: true,
        sku: true,
        codigoBarras: true,
        precioBase: true,
        precioWeb: true,
        tipoIva: true,
        liquidarIva: true,
        productoExentoIva: true,
        appliedTaxIds: true,
        manejaBodega: true,
        costo: true,
        costoPromedio: true,
        slug: true,
        imagen: true,
        descripcion: true,
        descripcionWeb: true,
        esDestacado: true,
        metadataWeb: true,
        categoriaId: true,
        categoria: {
          select: {
            nombre: true,
            parent: {
              select: {
                nombre: true,
              },
            },
          },
        },
        marca: {
          select: {
            nombre: true,
          },
        },
        stock: {
          select: {
            cantidad: true,
            cantidadReservada: true,
            bodega: {
              select: {
                activo: true,
              },
            },
          },
        },
      },
    });

    // Términos estrictos de commodities masivos de muy bajo margen (leches y pañales sueltos)
    const isLowMarginCommodity = (nombre: string, mainCat: string, subcat: string) => {
      const textNombre = nombre.toLowerCase();
      const lowMarginTerms = [
        'pañal', 'panal', 'huggies', 'pampers', 'winny', 'babysec', 'pequeñin', 'pequenin',
        'toallitas', 'toallita', 'panitos', 'pañitos', 'shampoo', 'jabon', 'jabón',
        'formula infantil', 'fórmula', 'formula', 'leche en polvo', 'klim',
        'enfamil', 'similac', 'nan pro', 'nan optipro', 'nestógeno', 'nestogeno',
        'crema antipañalitis', 'crema antipanalitis', 'desitin', 'bepanthen',
      ];
      return lowMarginTerms.some((term) => textNombre.includes(term));
    };

    // Palabras clave de juguetería, estimulación y caminadores (SIEMPRE DENTRO)
    const toyTerms = [
      'caminador', 'nobily', 'pista', 'gimnasio', 'piano', 'montable', 'triciclo',
      'carro', 'patineta', 'juguete', 'juguetes', 'muñeca', 'muñecas', 'barbie',
      'cocina', 'cocinita', 'tocador', 'bloques', 'camion', 'camión', 'didactico',
      'didáctico', 'peluche', 'figura', 'dinosaurio', 'avión', 'avion', 'sonajero',
      'mordedor', 'balancin', 'balancín', 'alberca', 'burbuja', 'drone', 'control remoto',
    ];

    // Confort materno, sueño y descanso (SIEMPRE DENTRO - alta conversión y margen)
    const comfortMaternalTerms = [
      'nido', 'reductor', 'cojin', 'cojín', 'lactancia', 'toldillo', 'colchoneta',
      'fular', 'canguro', 'porteo', 'bacin', 'bacenilla', 'bañera', 'banera',
      'organizador', 'almohada', 'almohadita', 'cuna', 'corral', 'coche', 'silla',
      'extractor', 'esterilizador', 'ajuar', 'revelacion', 'revelación', 'humo',
    ];

    // Moda infantil y calzado (SIEMPRE DENTRO)
    const fashionTerms = [
      'zapato', 'zapatos', 'sandalia', 'sandalias', 'tenis', 'bota', 'botas',
      'conjunto', 'ropa', 'vestido', 'mameluco', 'pijama', 'semanario', 'calzado',
    ];

    const isHighMarginProduct = (prod: any) => {
      const precio = Number(prod.precioWeb || prod.precioBase || 0);
      const costo = Number(prod.costo || prod.costoPromedio || 0);
      const nombre = (prod.nombre || '').toLowerCase();
      const cat = (prod.categoria?.nombre || '').toLowerCase();
      const parentCat = (prod.categoria?.parent?.nombre || '').toLowerCase();
      const subcat = parentCat ? cat : '';
      const mainCat = parentCat || cat;

      // 1. Destacados por el administrador
      if (prod.esDestacado) return true;

      // 2. Juguetes y caminadores: PRIORIDAD ABSOLUTA (entran siempre)
      if (toyTerms.some((t) => nombre.includes(t) || cat.includes(t))) {
        return true;
      }

      // 3. Confort, sueño y maternidad: PRIORIDAD ABSOLUTA (entran siempre)
      if (comfortMaternalTerms.some((t) => nombre.includes(t) || cat.includes(t))) {
        return true;
      }

      // 4. Calzado y Moda infantil: PRIORIDAD ABSOLUTA (entran siempre)
      if (fashionTerms.some((t) => nombre.includes(t) || cat.includes(t) || mainCat.includes(t))) {
        return true;
      }

      // 5. Si tiene costo registrado y el margen es >= 25%
      if (precio > 0 && costo > 0) {
        const marginPct = (precio - costo) / precio;
        if (marginPct >= 0.25) return true;
        if (marginPct < 0.15) return false;
      }

      // 6. Excluir commodities masivos (leches, pañales sueltos, toallas masivas)
      if (isLowMarginCommodity(nombre, mainCat, subcat)) {
        // Excepción: Kits artesanales premium de alto valor (como tortas de pañales con peluche de $120.000+)
        if (nombre.includes('torta') || precio >= 120000) {
          return true;
        }
        return false;
      }

      // 7. Categorías complementarias típicamente rentables
      const highMarginCategories = ['juguetería', 'juguetes', 'calzado', 'ropa', 'variedades', 'accesorios'];
      if (highMarginCategories.some((c) => mainCat.includes(c))) {
        return true;
      }

      // 8. Por defecto, productos superiores a $35.000 COP que no sean pañales/aseo masivo
      return precio >= 35000;
    };

    // Filtrar según parámetro
    const productosFiltrados = filtro === 'alto_margen'
      ? productos.filter(isHighMarginProduct)
      : productos;

    const cleanCdata = (val: string | null | undefined, max = 5000): string => {
      if (!val) return '';
      return String(val).replace(/\]\]>/g, ']] >').trim().slice(0, max);
    };

    const xmlEscape = (val: string | null | undefined): string => {
      if (!val) return '';
      return String(val)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');
    };

    const ACRONIMOS_META = new Set([
      'LED', 'USB', 'UV', 'PVC', 'EVA', 'XXL', 'XL', 'RN', '3D', 'RC', 'SPF', 'BPA', 'HD', 'TV',
    ]);
    const CONECTORES_META = new Set([
      'de', 'del', 'la', 'las', 'el', 'los', 'y', 'en', 'con', 'para', 'por', 'a', 'x', 'und',
    ]);

    const formatMetaTitle = (rawTitle: string | null | undefined, categoryLeaf?: string): string => {
      let title = String(rawTitle || '').replace(/\s+/g, ' ').trim();
      if (!title) return 'Producto';

      const letters = title.replace(/[^a-zA-ZÁÉÍÓÚÜÑáéíóúüñ]/g, '');
      const upperCount = (letters.match(/[A-ZÁÉÍÓÚÜÑ]/g) || []).length;
      if (letters.length >= 4 && upperCount / letters.length > 0.75) {
        const words = title.split(' ');
        title = words
          .map((w, idx) => {
            const cleanAlpha = w.replace(/[^a-zA-ZÁÉÍÓÚÜÑáéíóúüñ0-9]/g, '');
            const upper = cleanAlpha.toUpperCase();
            if (ACRONIMOS_META.has(upper)) return w.toUpperCase();
            const lower = w.toLocaleLowerCase('es-CO');
            if (idx > 0 && CONECTORES_META.has(lower)) return lower;
            return lower.replace(
              /^([^a-záéíóúüñ0-9]*)([a-záéíóúüñ])/,
              (_m, pre: string, ch: string) => `${pre}${ch.toLocaleUpperCase('es-CO')}`,
            );
          })
          .join(' ');
      }

      if (title.length < 12 && categoryLeaf) {
        const catTitle = formatMetaTitle(categoryLeaf);
        if (catTitle && !title.toLowerCase().includes(catTitle.toLowerCase())) {
          title = `${title} - ${catTitle}`;
        }
      }
      return title;
    };

    const inferGoogleProductCategory = (categoryTree: string, nombre: string): string => {
      const texto = `${categoryTree} ${nombre}`
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');
      if (/(panal|toallit|panit)/.test(texto)) return 'Baby & Toddler > Diapering';
      if (/(banera|aseo|higiene|shampoo|crema|aceite|colonia|talco|jabon)/.test(texto)) {
        return 'Baby & Toddler > Baby Bathing';
      }
      if (/(tetero|biberon|lactancia|leche|formula|alimenta|chupo|papilla)/.test(texto)) {
        return 'Baby & Toddler > Nursing & Feeding';
      }
      if (/(coche|corral|silla|caminador|cargador|portabebe|cuna|mecedora)/.test(texto)) {
        return 'Baby & Toddler > Baby Transport';
      }
      if (/(juguete|didactic|munec|carro|pista|peluche|burbuj|bloque|rompecabe|sonajero|gimnasio)/.test(texto)) {
        return 'Toys & Games';
      }
      if (/(ropa|calzado|zapato|pijama|conjunto|vestido|media|gorro)/.test(texto)) {
        return 'Apparel & Accessories > Baby & Toddler Clothing';
      }
      if (/(tenis|padel|raqueta|pelota|deport)/.test(texto)) {
        return 'Sporting Goods';
      }
      return 'Baby & Toddler';
    };

    const itemsXml = productosFiltrados.map((p) => {
      const pricing = this.resolverPrecioYImpuesto(p, (config as any)?.reglasPrecios);
      const precio = pricing.precioTotal;
      const precioAnterior = pricing.precioAnterior || ((p.metadataWeb as any)?.precioAnterior ? Number((p.metadataWeb as any).precioAnterior) : null);

      const slugProducto = p.slug || p.id.toString();
      const productUrl = `${baseUrl}/producto/${slugProducto}`;

      const normalizeFeedImg = (raw: string): string => {
        const clean = raw.trim();
        if (clean.startsWith('/')) return `${baseUrl}${clean}`;
        if (clean.startsWith('http://')) return clean.replace('http://', 'https://');
        return clean;
      };

      const extraListRaw = Array.isArray((p.metadataWeb as any)?.imagenes)
        ? (p.metadataWeb as any).imagenes.filter((img: unknown): img is string => typeof img === 'string' && img.trim().length > 0)
        : [];

      // Imagen principal sincronizada con la tienda virtual (primera foto web o imagen ERP)
      const mainImg = normalizeFeedImg(
        extraListRaw[0] || p.imagen || 'https://images.unsplash.com/photo-1515488042361-ee00e0ddd4e4?w=700',
      );

      // Imágenes adicionales deduplicadas (máx. 10)
      const additionalSet = new Set<string>();
      for (const candidate of [...extraListRaw, p.imagen]) {
        if (typeof candidate === 'string' && candidate.trim()) {
          const fullImg = normalizeFeedImg(candidate);
          if (fullImg !== mainImg) {
            additionalSet.add(fullImg);
          }
        }
        if (additionalSet.size >= 10) break;
      }
      const additionalImgs = Array.from(additionalSet);

      // Stock real desde Control de Existencias
      const stockDisponible = this.calcularStockDisponible(p);
      const availability = stockDisponible > 0 ? 'in stock' : 'out of stock';
      const inventoryCount = Math.max(0, Math.floor(stockDisponible));

      // Marca
      const brandName = p.marca?.nombre || (p.metadataWeb as any)?.marca || nombreTiendaMeta;

      // Categoría
      let categoryTree = 'Variedades';
      if (p.categoria) {
        categoryTree = p.categoria.parent
          ? `${p.categoria.parent.nombre} > ${p.categoria.nombre}`
          : p.categoria.nombre;
      }

      const metaTitle = formatMetaTitle(
        (p.metadataWeb as any)?.nombreWeb || (p.metadataWeb as any)?.tituloWeb || p.nombre,
        p.categoria?.nombre,
      );
      const googleCategory = inferGoogleProductCategory(categoryTree, `${p.nombre} ${metaTitle}`);

      // Precios
      let priceTags = `<g:price>${precio.toFixed(2)} COP</g:price>`;
      if (precioAnterior && precioAnterior > precio) {
        priceTags = `<g:price>${precioAnterior.toFixed(2)} COP</g:price>\n      <g:sale_price>${precio.toFixed(2)} COP</g:sale_price>`;
      }

      const isHighMargin = isHighMarginProduct(p);
      const customLabel = isHighMargin ? 'alto_margen' : 'rotacion_regular';
      const customLabel1 =
        googleCategory === 'Toys & Games'
          ? 'jugueteria'
          : googleCategory === 'Baby & Toddler > Diapering'
            ? 'panales'
            : googleCategory === 'Baby & Toddler > Baby Bathing'
              ? 'bano_aseo'
              : googleCategory === 'Baby & Toddler > Nursing & Feeding'
                ? 'alimentacion'
                : googleCategory === 'Baby & Toddler > Baby Transport'
                  ? 'paseo'
                  : googleCategory === 'Apparel & Accessories > Baby & Toddler Clothing'
                    ? 'ropa_calzado'
                    : googleCategory === 'Sporting Goods'
                      ? 'deportes'
                      : 'otros';

      const optionalLines = [
        ...additionalImgs.map((img) => `      <g:additional_image_link>${xmlEscape(img)}</g:additional_image_link>`),
      ];
      const gtinLine = p.codigoBarras ? `\n      <g:gtin>${xmlEscape(p.codigoBarras)}</g:gtin>` : '';

      return `    <item>
      <g:id>${xmlEscape(p.sku || String(p.id))}</g:id>
      <g:title><![CDATA[${cleanCdata(metaTitle, 150)}]]></g:title>
      <g:description><![CDATA[${cleanCdata(p.descripcionWeb || p.descripcion || metaTitle, 5000)}]]></g:description>
      <g:link>${xmlEscape(productUrl)}</g:link>
      <g:image_link>${xmlEscape(mainImg)}</g:image_link>${optionalLines.length > 0 ? '\n' + optionalLines.join('\n') : ''}
      <g:brand><![CDATA[${cleanCdata(brandName, 70)}]]></g:brand>
      <g:condition>new</g:condition>
      <g:availability>${availability}</g:availability>
      <g:inventory>${inventoryCount}</g:inventory>
      ${priceTags}
      <g:product_type><![CDATA[${cleanCdata(categoryTree, 750)}]]></g:product_type>
      <g:google_product_category><![CDATA[${cleanCdata(googleCategory, 250)}]]></g:google_product_category>
      <g:custom_label_0>${customLabel}</g:custom_label_0>
      <g:custom_label_1>${customLabel1}</g:custom_label_1>${gtinLine}
    </item>`;
    }).join('\n');

    const feedXml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">
  <channel>
    <title><![CDATA[${cleanCdata(nombreTiendaMeta)} - Catálogo Meta]]></title>
    <link>${xmlEscape(baseUrl)}</link>
    <description><![CDATA[Feed oficial de productos para Meta Commerce Manager (Facebook e Instagram Shopping)]]></description>
${itemsXml}
  </channel>
</rss>`;

    // Guardar en caché con TTL de 2 horas
    this.metaFeedCache.set(cacheKey, {
      xml: feedXml,
      expiresAt: Date.now() + 2 * 60 * 60 * 1000,
    });

    return feedXml;
  }

  // ── Vista Previa Open Graph (WhatsApp, Facebook, Twitter, Telegram) ─────────
  async getProductoOgHtml(slugTienda: string, productoSlug: string): Promise<string> {
    const config = await this.prisma.configuracionTienda.findFirst({
      where: {
        OR: [
          { slugTienda },
          { dominioPropio: slugTienda },
        ],
      },
      include: {
        empresa: { select: { nombre: true, nombreComercial: true } },
      },
    });

    if (!config || !config.activo) {
      throw new NotFoundException('Tienda no encontrada o inactiva');
    }

    const baseUrl = this.resolverBaseUrlTienda(config);
    const nombreTienda = this.resolverNombreTienda(config);

    const cleanSlug = decodeURIComponent(productoSlug).trim().toLowerCase();
    const isId = /^\d+$/.test(cleanSlug);

    const producto = await this.prisma.producto.findFirst({
      where: {
        empresaId: config.empresaId,
        publicadoWeb: true,
        activo: true,
        OR: [
          { slug: cleanSlug },
          { sku: { equals: cleanSlug, mode: 'insensitive' } },
          ...(isId ? [{ id: parseInt(cleanSlug, 10) }] : []),
        ],
      },
      include: {
        marca: { select: { nombre: true } },
        stock: {
          select: {
            cantidad: true,
            cantidadReservada: true,
            bodega: { select: { activo: true } },
          },
        },
      },
    });

    const escapeHtml = (str?: string | null) =>
      (str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');

    if (!producto) {
      return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <title>${escapeHtml(nombreTienda)}</title>
  <meta http-equiv="refresh" content="0;url=${baseUrl}">
</head>
<body><script>window.location.href = '${baseUrl}';</script></body>
</html>`;
    }

    const stockDisponible = this.calcularStockDisponible(producto);
    const availability = stockDisponible > 0 ? 'in stock' : 'out of stock';
    const brandName = producto.marca?.nombre || (producto.metadataWeb as any)?.marca || nombreTienda;
    const retailerItemId = producto.sku || String(producto.id);

    const pricing = this.resolverPrecioYImpuesto(producto, (config as any)?.reglasPrecios);
    const precio = pricing.precioTotal;
    const precioFmt = pricing.precioAnterior
      ? `$${precio.toLocaleString('es-CO')} COP (Antes $${pricing.precioAnterior.toLocaleString('es-CO')} • -${pricing.descuentoPct}%)`
      : `$${precio.toLocaleString('es-CO')} COP`;
    const canonicalUrl = `${baseUrl}/producto/${producto.slug || producto.id}`;
    const titulo = escapeHtml(producto.nombre);
    const tienda = escapeHtml(nombreTienda);
    const descripcion = escapeHtml(
      `💰 ${precioFmt} — ${producto.descripcion || producto.nombre} en ${tienda}.`,
    );

    let imagenUrl =
      producto.imagen ||
      (Array.isArray((producto.metadataWeb as any)?.imagenes)
        ? (producto.metadataWeb as any).imagenes[0]
        : '') ||
      `${baseUrl}/logo.png`;

    if (imagenUrl.startsWith('/')) {
      imagenUrl = `${baseUrl}${imagenUrl}`;
    }

    return `<!DOCTYPE html>
<html lang="es" prefix="og: https://ogp.me/ns#">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${titulo} | ${tienda}</title>
  <meta name="description" content="${descripcion}">

  <!-- Open Graph / WhatsApp / Facebook -->
  <meta property="og:type" content="product">
  <meta property="og:site_name" content="${tienda}">
  <meta property="og:title" content="${titulo}">
  <meta property="og:description" content="${descripcion}">
  <meta property="og:image" content="${escapeHtml(imagenUrl)}">
  <meta property="og:image:secure_url" content="${escapeHtml(imagenUrl)}">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="1200">
  <meta property="og:image:alt" content="${titulo}">
  <meta property="og:url" content="${canonicalUrl}">
  <meta property="product:price:amount" content="${precio}">
  <meta property="product:price:currency" content="COP">
  <meta property="product:retailer_item_id" content="${escapeHtml(retailerItemId)}">
  <meta property="product:availability" content="${availability}">
  <meta property="product:condition" content="new">
  <meta property="product:brand" content="${escapeHtml(brandName)}">

  <!-- Twitter Card -->
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${titulo}">
  <meta name="twitter:description" content="${descripcion}">
  <meta name="twitter:image" content="${escapeHtml(imagenUrl)}">

  <!-- Redirección inmediata para usuarios en navegador -->
  <meta http-equiv="refresh" content="0;url=${canonicalUrl}">
</head>
<body style="font-family:system-ui,-apple-system,sans-serif;background:#f8fafc;padding:2rem;text-align:center;">
  <p>Cargando producto en <strong>${tienda}</strong>...</p>
  <p><a href="${canonicalUrl}">Haz clic aquí si no redirige automáticamente</a></p>
  <script>window.location.replace('${canonicalUrl}');</script>
</body>
</html>`;
  }

  async getAliadosOgHtml(slugTienda: string): Promise<string> {
    const config = await this.prisma.configuracionTienda.findFirst({
      where: {
        OR: [
          { slugTienda },
          { dominioPropio: slugTienda },
        ],
      },
      include: {
        empresa: { select: { nombre: true, nombreComercial: true } },
      },
    });

    if (!config || !config.activo) {
      throw new NotFoundException('Tienda no encontrada o inactiva');
    }

    const baseUrl = this.resolverBaseUrlTienda(config);

    const escapeHtml = (str?: string | null) =>
      (str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');

    const cfgAliados = ((config as any).configAliados && typeof (config as any).configAliados === 'object')
      ? (config as any).configAliados
      : {};
    const minRetiro = Number(cfgAliados.montoMinimoRetiro || 30000);

    const rawTienda = this.resolverNombreTienda(config);
    const esBabyWorld = config.slugTienda === 'distribuidorababyworld';
    const palabraCatalogo = esBabyWorld ? 'juguetes' : 'productos';
    const tienda = escapeHtml(rawTienda);
    const canonicalUrl = `${baseUrl}/aliados`;
    const imagenUrl = `${baseUrl}/og-aliados.jpg?v=3`;
    const titulo = escapeHtml(`Gana comisiones vendiendo ${palabraCatalogo} sin invertir | Programa de Aliados ${rawTienda}`);
    const descripcion = escapeHtml(
      `Únete al Programa de Aliados de ${rawTienda}. Comparte ${palabraCatalogo} en WhatsApp, Facebook Marketplace e Instagram con fotos y textos listos, sin invertir inventario. Retira tus ganancias desde $${minRetiro.toLocaleString('es-CO')} COP a tu Nequi o llave Bre-B.`,
    );

    return `<!DOCTYPE html>
<html lang="es" prefix="og: https://ogp.me/ns#">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${titulo}</title>
  <meta name="description" content="${descripcion}">

  <!-- Open Graph / WhatsApp / Facebook -->
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="${tienda}">
  <meta property="og:title" content="${titulo}">
  <meta property="og:description" content="${descripcion}">
  <meta property="og:image" content="${escapeHtml(imagenUrl)}">
  <meta property="og:image:secure_url" content="${escapeHtml(imagenUrl)}">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="${titulo}">
  <meta property="og:url" content="${canonicalUrl}">

  <!-- Twitter Card -->
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${titulo}">
  <meta name="twitter:description" content="${descripcion}">
  <meta name="twitter:image" content="${escapeHtml(imagenUrl)}">

  <!-- Redirección inmediata para usuarios en navegador -->
  <meta http-equiv="refresh" content="0;url=${canonicalUrl}">
</head>
<body style="font-family:system-ui,-apple-system,sans-serif;background:#f8fafc;padding:2rem;text-align:center;">
  <p>Cargando el Portal de Aliados de <strong>${tienda}</strong>...</p>
  <p><a href="${canonicalUrl}">Haz clic aquí si no redirige automáticamente</a></p>
  <script>window.location.replace('${canonicalUrl}');</script>
</body>
</html>`;
  }

  // Caché en memoria para evitar saturar el resolvedor de TikTok
  private streamVideoCache = new Map<string, { playUrl: string; cover?: string; timestamp: number }>();

  async resolverVideoStream(url: string) {
    if (!url) return { playUrl: null };
    const ahora = Date.now();
    const cached = this.streamVideoCache.get(url);
    if (cached && ahora - cached.timestamp < 1000 * 60 * 60 * 3) { // 3 horas
      return { playUrl: cached.playUrl, cover: cached.cover };
    }

    try {
      const resp = await fetch(`https://www.tikwm.com/api/?url=${encodeURIComponent(url)}`, {
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; EdatiaBot/1.0; +https://edatia.com)' },
      });
      if (resp.ok) {
        const json: any = await resp.json();
        if (json.code === 0 && json.data?.play) {
          const resultado = { playUrl: json.data.play, cover: json.data.cover, timestamp: ahora };
          this.streamVideoCache.set(url, resultado);
          return { playUrl: resultado.playUrl, cover: resultado.cover };
        }
      }
    } catch (e: any) {
      this.logger.warn(`Error resolviendo stream de video para ${url}: ${e?.message}`);
    }

    return { playUrl: null };
  }

  private isAllowedVideoHost(rawUrl: string): boolean {
    try {
      const u = new URL(rawUrl);
      if (u.protocol !== 'https:' || u.username || u.password) return false;
      const host = u.hostname.toLowerCase();
      return /(^|\.)(tiktokcdn\.com|tiktokcdn-us\.com|tiktokcdn-eu\.com|tiktokcdn-in\.com|tiktokv\.com|tikwm\.com|cloudinary\.com)$/.test(
        host,
      );
    } catch {
      return false;
    }
  }

  async descargarVideoProducto(
    empresaId: number,
    productoId: number,
    index: number,
    res: Response,
  ) {
    const producto = await this.prisma.producto.findFirst({
      where: { id: productoId, empresaId },
      select: { id: true, slug: true, nombre: true, metadataWeb: true },
    });
    if (!producto) {
      throw new NotFoundException('Producto no encontrado');
    }

    const videosRaw = (producto.metadataWeb as any)?.videos;
    if (!Array.isArray(videosRaw) || index < 0 || index >= videosRaw.length) {
      throw new NotFoundException('Video no encontrado en este producto');
    }

    const entry = videosRaw[index];
    const rawUrl =
      typeof entry === 'string'
        ? entry.trim()
        : typeof entry?.url === 'string'
          ? entry.url.trim()
          : '';
    if (!rawUrl) {
      throw new NotFoundException('El video no tiene URL válida');
    }

    let parsedSource: URL;
    try {
      parsedSource = new URL(rawUrl);
    } catch {
      throw new BadRequestException('URL de video inválida');
    }

    let mp4Url: string | null = null;
    if (
      parsedSource.protocol === 'https:' &&
      /(^|\.)tiktok\.com$/i.test(parsedSource.hostname)
    ) {
      const apiCtrl = new AbortController();
      const apiTimer = setTimeout(() => apiCtrl.abort(), 15_000);
      try {
        const resp = await fetch(
          `https://www.tikwm.com/api/?url=${encodeURIComponent(rawUrl)}&hd=1`,
          {
            headers: {
              'User-Agent': 'Mozilla/5.0 (compatible; EdatiaBot/1.0; +https://edatia.com)',
            },
            signal: apiCtrl.signal,
          },
        );
        if (resp.ok) {
          const json: any = await resp.json();
          const candidate = json?.data?.hdplay || json?.data?.play;
          if (json?.code === 0 && typeof candidate === 'string' && candidate.trim()) {
            mp4Url = candidate.startsWith('/')
              ? `https://www.tikwm.com${candidate}`
              : candidate.trim();
          }
        }
      } catch (e: any) {
        this.logger.warn(
          `Error resolviendo HD MP4 para producto=${productoId}: ${e?.message || e}`,
        );
      } finally {
        clearTimeout(apiTimer);
      }

      if (!mp4Url) {
        const fallback = await this.resolverVideoStream(rawUrl);
        mp4Url = fallback?.playUrl || null;
      }
    } else if (
      this.isAllowedVideoHost(rawUrl) &&
      /\.mp4$/i.test(parsedSource.pathname)
    ) {
      mp4Url = rawUrl;
    } else {
      throw new BadRequestException(
        'La descarga directa solo está disponible para videos de TikTok o archivos MP4 alojados en CDN permitido.',
      );
    }

    if (!mp4Url || !this.isAllowedVideoHost(mp4Url)) {
      throw new BadRequestException(
        'No fue posible obtener un origen seguro de descarga para este video.',
      );
    }

    const MAX_VIDEO_BYTES = 60 * 1024 * 1024;
    const dlCtrl = new AbortController();
    const dlTimer = setTimeout(() => dlCtrl.abort(), 45_000);

    try {
      let currentUrl = mp4Url;
      let upstream: globalThis.Response | null = null;

      for (let hop = 0; hop < 3; hop++) {
        if (!this.isAllowedVideoHost(currentUrl)) {
          throw new BadRequestException('Redirección hacia origen no permitido');
        }
        const resp = await fetch(currentUrl, {
          redirect: 'manual',
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          },
          signal: dlCtrl.signal,
        });
        if (resp.status >= 300 && resp.status < 400) {
          const loc = resp.headers.get('location');
          if (!loc) break;
          currentUrl = new URL(loc, currentUrl).toString();
          continue;
        }
        upstream = resp;
        break;
      }

      if (!upstream || !upstream.ok) {
        throw new BadRequestException('No se pudo descargar el archivo MP4 desde el proveedor');
      }

      const contentType = (upstream.headers.get('content-type') || '').toLowerCase();
      if (
        contentType &&
        !contentType.includes('video/') &&
        !contentType.includes('application/octet-stream')
      ) {
        throw new BadRequestException('El recurso devuelto no corresponde a un archivo de video MP4');
      }

      const contentLen = Number(upstream.headers.get('content-length') || 0);
      if (Number.isFinite(contentLen) && contentLen > MAX_VIDEO_BYTES) {
        throw new BadRequestException('El archivo de video excede el límite permitido (60 MB)');
      }

      const arrayBuf = await upstream.arrayBuffer();
      if (arrayBuf.byteLength === 0 || arrayBuf.byteLength > MAX_VIDEO_BYTES) {
        throw new BadRequestException('Tamaño de archivo de video inválido');
      }

      const baseName =
        (producto.slug || producto.nombre || 'producto')
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '')
          .slice(0, 50) || 'producto';
      const filename = `${baseName}-video-${index + 1}.mp4`;

      res.setHeader('Content-Type', 'video/mp4');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'private, no-store');
      return res.send(Buffer.from(arrayBuf));
    } finally {
      clearTimeout(dlTimer);
    }
  }

  /**
   * Panel de Pedidos Web (/digital/dashboard):
   * Devuelve KPIs en tiempo real, info de tienda y pedidos originados en la tienda virtual.
   */
  async getDashboardPedidos(empresaId: number, params?: { estado?: string; q?: string }) {
    const config = await this.prisma.configuracionTienda.findUnique({
      where: { empresaId },
      include: { empresa: { select: { nombre: true, nombreComercial: true, municipio: true } } },
    });

    const nowCot = new Date(Date.now() - 5 * 60 * 60 * 1000);
    const inicioHoyUtc = new Date(Date.UTC(nowCot.getUTCFullYear(), nowCot.getUTCMonth(), nowCot.getUTCDate(), 5, 0, 0));
    const hace30dUtc = new Date(inicioHoyUtc.getTime() - 29 * 24 * 60 * 60 * 1000);

    const [rawPedidos, eventosVisitaHoy, carritosRecuperados] = await Promise.all([
      (this.prisma as any).pedidoVenta.findMany({
        where: {
          empresaId,
          OR: [{ numero: { startsWith: 'PED-' } }, { usuarioId: null }],
        },
        include: {
          cliente: {
            select: {
              id: true,
              nombre: true,
              numeroDocumento: true,
              telefono: true,
              email: true,
              direccion: true,
              municipio: true,
            },
          },
          items: {
            include: { producto: { select: { sku: true, nombre: true } } },
            orderBy: { orden: 'asc' },
          },
          facturas: { select: { id: true, numero: true, estado: true }, take: 1 },
          comisionesAliado: {
            select: {
              id: true,
              valorComision: true,
              estado: true,
              aliado: { select: { nombre: true, codigoReferido: true } },
            },
            take: 1,
          },
        },
        orderBy: { createdAt: 'desc' },
        take: 200,
      }),
      this.prisma.eventoTienda.findMany({
        where: {
          empresaId,
          tipo: 'VISITA',
          createdAt: { gte: inicioHoyUtc },
        },
        select: { visitorId: true },
      }),
      this.prisma.carritoAbandonado.findMany({
        where: {
          empresaId,
          estado: 'RECUPERADO',
          pedidoConvertidoId: { not: null },
        },
        select: {
          id: true,
          pedidoConvertidoId: true,
          contactadoAt: true,
          alertaEnviadaAt: true,
          createdAt: true,
          updatedAt: true,
        },
      }),
    ]);

    const recuperadosMap = new Map<number, number>();
    for (const c of carritosRecuperados) {
      if (
        c.pedidoConvertidoId &&
        this.carritoAbandonado.esRecuperacionReal({ ...c, estado: 'RECUPERADO' })
      ) {
        recuperadosMap.set(c.pedidoConvertidoId, c.id);
      }
    }

    const ESTADOS_CONFIRMADOS = new Set(['APROBADO', 'DESPACHADO', 'ENTREGADO', 'FACTURADO']);
    const UMBRAL_ABANDONO_MS = 24 * 60 * 60 * 1000;
    const ahoraMs = Date.now();

    const allPedidos = (rawPedidos as any[]).map((p) => {
      const subtotal = Number(p.subtotal ?? 0);
      const descuento = Number(p.descuento ?? 0);
      const iva19 = Number(p.iva19 ?? 0);
      const iva5 = Number(p.iva5 ?? 0);
      const total = Number(p.total ?? 0);
      const envioEstimado = this.calcularEnvio(total, p.cliente?.municipio, config);
      const esConfirmado = ESTADOS_CONFIRMADOS.has(p.estado);
      const esIntencionPendiente = p.estado === 'PENDIENTE' || p.estado === 'BORRADOR';
      const esAbandonado =
        esIntencionPendiente && ahoraMs - new Date(p.createdAt).getTime() >= UMBRAL_ABANDONO_MS;
      const esRecuperado = Boolean(
        recuperadosMap.has(p.id) ||
        String(p.notas || '').includes('[Carrito Recuperado]'),
      );
      const esWhatsApp = Boolean(
        String(p.notas || '').includes('[Pedido WhatsApp]'),
      );
      return {
        ...p,
        subtotal,
        descuento,
        baseIva19: Number(p.baseIva19 ?? 0),
        iva19,
        baseIva5: Number(p.baseIva5 ?? 0),
        iva5,
        total,
        envioEstimado,
        totalConEnvio: total + envioEstimado,
        esConfirmado,
        esAbandonado,
        esRecuperado,
        esWhatsApp,
        carritoRecuperadoId: recuperadosMap.get(p.id) ?? null,
        items: (p.items || []).map((it: any) => ({
          ...it,
          cantidad: Number(it.cantidad ?? 0),
          precioUnitario: Number(it.precioUnitario ?? 0),
          descuentoPct: Number(it.descuentoPct ?? 0),
          descuentoValor: Number(it.descuentoValor ?? 0),
          baseIva: Number(it.baseIva ?? 0),
          ivaValor: Number(it.ivaValor ?? 0),
          subtotal: Number(it.subtotal ?? 0),
          total: Number(it.total ?? 0),
        })),
        comisionesAliado: (p.comisionesAliado || []).map((c: any) => ({
          ...c,
          valorComision: Number(c.valorComision ?? 0),
        })),
      };
    });

    let ventasWebHoy = 0;
    let ventasWeb30d = 0;
    let pedidosHoy = 0;
    let pedidosConfirmados = 0;
    let pedidosPorConfirmar = 0;
    let pedidosAbandonados = 0;
    let pedidosAprobados = 0;
    let pedidosAnulados = 0;
    let pagosMpAprobados = 0;
    let pedidosRecuperados = 0;
    let ventasRecuperadas = 0;
    let pedidosWhatsApp = 0;

    for (const p of allPedidos) {
      const fechaCreacion = new Date(p.createdAt);
      if (p.esConfirmado) {
        pedidosConfirmados += 1;
        if (p.esRecuperado) {
          pedidosRecuperados += 1;
          ventasRecuperadas += p.total;
        }
        if (p.esWhatsApp) {
          pedidosWhatsApp += 1;
        }
        if (fechaCreacion >= inicioHoyUtc) {
          pedidosHoy += 1;
          ventasWebHoy += p.total;
        }
        if (fechaCreacion >= hace30dUtc) {
          ventasWeb30d += p.total;
        }
      }
      if (p.estado === 'PENDIENTE' || p.estado === 'BORRADOR') {
        if (p.esAbandonado) pedidosAbandonados += 1;
        else pedidosPorConfirmar += 1;
      }
      if (p.estado === 'APROBADO') pedidosAprobados += 1;
      if (p.estado === 'ANULADO') pedidosAnulados += 1;
      if (p.condicionesPago === 'MERCADOPAGO_APROBADO' && p.estado !== 'ANULADO') pagosMpAprobados += 1;
    }

    const pedidosPendientes = pedidosPorConfirmar + pedidosAbandonados;
    const visitasHoy = eventosVisitaHoy.length;
    const visitantesHoy = new Set(eventosVisitaHoy.map((e) => e.visitorId)).size;

    const estadoFiltro = params?.estado?.trim().toUpperCase();
    const qFiltro = params?.q?.trim().toLowerCase();

    const pedidos = allPedidos.filter((p) => {
      if (estadoFiltro && estadoFiltro !== 'TODOS') {
        if (estadoFiltro === 'CONFIRMADOS') {
          if (!p.esConfirmado) return false;
        } else if (estadoFiltro === 'POR_CONFIRMAR') {
          if (p.estado !== 'PENDIENTE' && p.estado !== 'BORRADOR') return false;
        } else if (p.estado !== estadoFiltro) {
          return false;
        }
      }
      if (qFiltro) {
        const matchNumero = String(p.numero ?? '').toLowerCase().includes(qFiltro);
        const matchCliente = String(p.cliente?.nombre ?? '').toLowerCase().includes(qFiltro);
        const matchTelefono = String(p.cliente?.telefono ?? '').toLowerCase().includes(qFiltro);
        const matchNotas = String(p.notas ?? '').toLowerCase().includes(qFiltro);
        const matchItem = (p.items || []).some((it: any) =>
          String(it.descripcion ?? '').toLowerCase().includes(qFiltro),
        );
        if (!matchNumero && !matchCliente && !matchTelefono && !matchNotas && !matchItem) {
          return false;
        }
      }
      return true;
    });

    const storeUrl = config?.slugTienda
      ? this.mp.getStoreUrl(config.slugTienda, (config as any)?.dominioPropio)
      : null;

    return {
      tienda: {
        nombre: config ? this.resolverNombreTienda(config) : 'Mi Tienda',
        slug: config?.slugTienda ?? null,
        url: storeUrl,
        whatsappVentas: config?.whatsappVentas ?? null,
        webhookN8nActivo: this.orderWebhook.isEnabled(config?.slugTienda),
      },
      kpis: {
        ventasWebHoy,
        ventasWeb30d,
        pedidosHoy,
        pedidosConfirmados,
        pedidosPorConfirmar,
        pedidosAbandonados,
        pedidosPendientes,
        pedidosAprobados,
        pedidosAnulados,
        pagosMpAprobados,
        pedidosRecuperados,
        ventasRecuperadas,
        pedidosWhatsApp,
        visitasHoy,
        visitantesHoy,
      },
      pedidos,
    };
  }

  /**
   * Helper compartido para crear pedidos confirmados desde el Panel Digital
   * (carritos abandonados recuperados o ventas cerradas por asesoría WhatsApp).
   */
  private async crearPedidoConfirmadoDesdePanel(params: {
    empresaId: number;
    nombre: string;
    telefono: string;
    ciudad: string;
    barrio?: string | null;
    direccion: string;
    notasExtra?: string | null;
    metodoPagoCodigo?: string | null;
    estadoInicial: 'APROBADO' | 'DESPACHADO' | 'ENTREGADO';
    items: Array<{
      productoId: number;
      cantidad: number;
      varianteId?: number | null;
      varianteNombre?: string | null;
      precioUnitario?: number | null;
    }>;
    usarPrecioItemDirecto?: boolean;
    prefijoNota: string;
    origenClienteNota: string;
    notifTitulo: string;
    reportarMeta?: boolean;
    carritoVincular?: {
      id: number;
      contactadoAt?: Date | null;
      fbp?: string | null;
      fbc?: string | null;
      clientIp?: string | null;
      clientUserAgent?: string | null;
    };
  }) {
    const { empresaId, nombre, telefono, ciudad, barrio, direccion, notasExtra } = params;

    const config = await this.prisma.configuracionTienda.findUnique({
      where: { empresaId },
      include: {
        empresa: {
          select: { id: true, nombre: true, nombreComercial: true, municipio: true },
        },
      },
    });

    const metodoRaw = String(params.metodoPagoCodigo || 'contra_entrega').trim().toLowerCase();
    const metodoCodigo = ['contra_entrega', 'transferencia', 'credito'].includes(metodoRaw)
      ? metodoRaw
      : 'contra_entrega';

    const condicionesPago =
      metodoCodigo === 'transferencia'
        ? 'ANTICIPADO'
        : metodoCodigo === 'credito'
          ? 'CREDITO_PENDIENTE'
          : 'CONTRA_ENTREGA';
    const metodoLabel =
      metodoCodigo === 'transferencia'
        ? 'Transferencia / Bre-B'
        : metodoCodigo === 'credito'
          ? 'Crédito (Addi / Sistecrédito)'
          : 'Contra Entrega';

    const productoIds = Array.from(new Set(params.items.map((it) => Number(it.productoId))));
    const productos = await this.prisma.producto.findMany({
      where: { id: { in: productoIds }, empresaId },
      select: {
        id: true,
        sku: true,
        nombre: true,
        precioWeb: true,
        precioBase: true,
        tipoIva: true,
        liquidarIva: true,
        productoExentoIva: true,
        appliedTaxIds: true,
        categoriaId: true,
        categoria: {
          select: {
            id: true,
            nombre: true,
            parentId: true,
            parent: { select: { id: true, nombre: true } },
          },
        },
        variantes: {
          select: { id: true, nombre: true, precioBase: true },
        },
      },
    });
    const prodMap = new Map<number, any>(productos.map((p) => [p.id, p]));

    const missingIds = productoIds.filter((pid) => !prodMap.has(pid));
    if (missingIds.length > 0) {
      throw new BadRequestException(
        'Uno o más productos seleccionados ya no existen en el catálogo del ERP',
      );
    }

    const lineas = params.items.map((it) => {
      const p = prodMap.get(Number(it.productoId))!;
      const cantidad = Number(it.cantidad);
      const variante = it.varianteId
        ? (p.variantes || []).find((v: any) => v.id === Number(it.varianteId))
        : null;
      const varianteLabel = variante?.nombre || this.sanitizeText(it.varianteNombre, 80);
      const nombreLinea = varianteLabel ? `${p.nombre} · ${varianteLabel}` : p.nombre;

      const vBase = variante ? Number(variante.precioBase || 0) : 0;
      const targetProd =
        vBase > 0 && vBase !== Number(p.precioBase || 0)
          ? { ...p, precioBase: vBase, precioWeb: null }
          : p;

      const pricing = this.resolverPrecioYImpuesto(targetProd, (config as any)?.reglasPrecios);
      const precioOverride =
        params.usarPrecioItemDirecto &&
        it.precioUnitario !== undefined &&
        it.precioUnitario !== null &&
        Number.isFinite(Number(it.precioUnitario)) &&
        Number(it.precioUnitario) > 0
          ? Math.round(Number(it.precioUnitario))
          : null;

      if (precioOverride !== null) {
        const ivaPct = Number(pricing.ivaPct || 0);
        const precioSubtotal =
          ivaPct > 0
            ? Math.round((precioOverride / (1 + ivaPct / 100)) * 100) / 100
            : precioOverride;
        const impuestoUnitario = Math.round((precioOverride - precioSubtotal) * 100) / 100;
        return {
          productoId: p.id,
          sku: p.sku || null,
          nombre: nombreLinea,
          cantidad,
          precioSubtotal,
          impuestoUnitario,
          precioTotal: precioOverride,
          ivaPct,
          pedidoTipoIva: pricing.pedidoTipoIva || 'EXCLUIDO',
          lineSubtotal: Math.round(precioSubtotal * cantidad * 100) / 100,
          lineIva: Math.round(impuestoUnitario * cantidad * 100) / 100,
          lineTotal: precioOverride * cantidad,
        };
      }

      if (pricing.precioTotal > 0) {
        return {
          productoId: p.id,
          sku: p.sku || null,
          nombre: nombreLinea,
          cantidad,
          precioSubtotal: pricing.precioSubtotal,
          impuestoUnitario: pricing.impuesto,
          precioTotal: pricing.precioTotal,
          ivaPct: pricing.ivaPct,
          pedidoTipoIva: pricing.pedidoTipoIva,
          lineSubtotal: pricing.precioSubtotal * cantidad,
          lineIva: pricing.impuesto * cantidad,
          lineTotal: pricing.precioTotal * cantidad,
        };
      }

      const fallbackUnit = Math.max(0, Math.round(Number(it.precioUnitario || 0)));
      if (fallbackUnit <= 0) {
        throw new BadRequestException(
          `El producto "${p.nombre}" no tiene precio configurado`,
        );
      }
      return {
        productoId: p.id,
        sku: p.sku || null,
        nombre: nombreLinea,
        cantidad,
        precioSubtotal: fallbackUnit,
        impuestoUnitario: 0,
        precioTotal: fallbackUnit,
        ivaPct: 0,
        pedidoTipoIva: 'EXCLUIDO',
        lineSubtotal: fallbackUnit * cantidad,
        lineIva: 0,
        lineTotal: fallbackUnit * cantidad,
      };
    });

    const subtotal = lineas.reduce((s, l) => s + l.lineSubtotal, 0);
    const baseIva19 = lineas.filter((l) => l.ivaPct === 19).reduce((s, l) => s + l.lineSubtotal, 0);
    const iva19 = lineas.filter((l) => l.ivaPct === 19).reduce((s, l) => s + l.lineIva, 0);
    const baseIva5 = lineas.filter((l) => l.ivaPct === 5).reduce((s, l) => s + l.lineSubtotal, 0);
    const iva5 = lineas.filter((l) => l.ivaPct === 5).reduce((s, l) => s + l.lineIva, 0);
    const total = lineas.reduce((s, l) => s + l.lineTotal, 0);
    const envio = config ? this.calcularEnvio(total, ciudad, config) : 0;

    const esLocal = config ? this.esZonaLocal(ciudad, config) : true;
    const esGratisNacional = !esLocal && total >= 300000;
    const tipoEnvioTexto = esLocal
      ? `Domicilio Regional ($${envio === 0 ? 'Gratis' : envio})`
      : esGratisNacional
        ? 'Nacional por Transportadora (Envío GRATIS ≥ $300.000)'
        : 'Nacional por Transportadora (Flete al Cobro)';

    const digitsTel = telefono.replace(/\D/g, '');
    const tel10 = digitsTel.length >= 10 ? digitsTel.slice(-10) : digitsTel;

    const result = await this.prisma.$transaction(async (tx) => {
      let cliente = await tx.tercero.findFirst({
        where: {
          empresaId,
          numeroDocumento: { not: '222222222222' },
          OR: [
            { telefono },
            ...(digitsTel ? [{ telefono: digitsTel }] : []),
            ...(tel10 ? [{ telefono: tel10 }, { telefono: { contains: tel10 } }] : []),
          ],
        },
      });

      if (cliente) {
        const updateData: any = {};
        if (!cliente.esCliente) updateData.esCliente = true;
        if (!cliente.direccion && direccion) updateData.direccion = direccion;
        if (!cliente.municipio && ciudad) updateData.municipio = ciudad;
        if (Object.keys(updateData).length > 0) {
          cliente = await tx.tercero.update({
            where: { id: cliente.id },
            data: updateData,
          });
        }
      } else {
        const doc = `WEB-${1000 + (await tx.tercero.count({ where: { empresaId } }))}`;
        cliente = await tx.tercero.create({
          data: {
            empresaId,
            nombre,
            tipoPersona: 'NATURAL',
            tipoDocumento: 'CC',
            numeroDocumento: doc,
            telefono,
            direccion,
            municipio: ciudad,
            esCliente: true,
            activo: true,
            notas: params.origenClienteNota,
          },
        });
      }

      let bodega: any = null;
      if (config?.bodegaDespachoId) {
        bodega = await tx.bodega.findFirst({
          where: { id: config.bodegaDespachoId, empresaId, activo: true },
        });
      }
      if (!bodega) {
        bodega = await tx.bodega.findFirst({
          where: { empresaId, esPrincipal: true, activo: true },
        });
      }
      if (!bodega) {
        bodega = await tx.bodega.findFirst({
          where: { empresaId, activo: true },
        });
      }
      if (!bodega) {
        bodega = await tx.bodega.create({
          data: {
            empresaId,
            codigo: 'B-PRINCIPAL',
            nombre: 'Bodega Principal',
            esPrincipal: true,
            activo: true,
          },
        });
      }

      const lastOrder = await (tx as any).pedidoVenta.findFirst({
        where: { empresaId },
        orderBy: { id: 'desc' },
      });
      const seq = lastOrder ? parseInt(lastOrder.numero.split('-').pop() ?? '0') + 1 : 1;
      const orderNum = `PED-${seq.toString().padStart(6, '0')}`;

      const notasPedido = `${params.prefijoNota} Ciudad: ${ciudad}${barrio ? ` (${barrio})` : ''}. Dirección: ${direccion}. Teléfono: ${telefono}. Método de pago: ${metodoLabel}. Tipo de Envío: ${tipoEnvioTexto}.${notasExtra ? ` Notas: ${notasExtra}` : ''}`;

      const order = await (tx as any).pedidoVenta.create({
        data: {
          empresaId,
          numero: orderNum,
          clienteId: cliente.id,
          bodegaId: bodega.id,
          fecha: new Date(),
          notas: notasPedido,
          condicionesPago,
          subtotal,
          total,
          descuento: 0,
          baseIva19,
          iva19,
          baseIva5,
          iva5,
          estado: params.estadoInicial,
          items: {
            create: lineas.map((l, idx) => ({
              productoId: l.productoId,
              descripcion: l.nombre,
              unidad: 'UND',
              cantidad: l.cantidad,
              precioUnitario: l.precioSubtotal,
              descuentoPct: 0,
              descuentoValor: 0,
              tipoIva: l.pedidoTipoIva,
              baseIva: l.lineSubtotal,
              ivaValor: l.lineIva,
              subtotal: l.lineSubtotal,
              total: l.lineTotal,
              orden: idx,
            })),
          },
        },
      });

      if (params.carritoVincular) {
        await tx.carritoAbandonado.update({
          where: { id: params.carritoVincular.id },
          data: {
            estado: 'RECUPERADO',
            pedidoConvertidoId: order.id,
            contactadoAt: params.carritoVincular.contactadoAt ?? new Date(),
            nombre,
            ciudad,
            barrio: barrio || undefined,
            direccion,
          },
        });
      }

      await (tx as any).notificacion.create({
        data: {
          empresaId,
          tipo: 'INFO',
          modulo: 'DIGITAL',
          accionUrl: `/digital/dashboard?pedido=${order.id}`,
          titulo: params.notifTitulo,
          mensaje: `Pedido ${orderNum} de ${nombre} por ${this.cop(total + envio)} (${metodoLabel}).`,
          leida: false,
        },
      });

      return order;
    });

    if (!params.carritoVincular) {
      await this.carritoAbandonado.marcarConvertidoPorPedido(empresaId, {
        telefono,
        pedidoId: result.id,
      });
    }

    const debeReportar = params.reportarMeta !== false;
    const metaCapiEnviado = Boolean(
      debeReportar && config?.slugTienda && this.metaCapi.isEnabled(config.slugTienda),
    );
    if (debeReportar && config?.slugTienda && metaCapiEnviado) {
      const storeUrl = this.mp.getStoreUrl(config.slugTienda, (config as any).dominioPropio);
      this.metaCapi.sendPurchaseAsync(config.slugTienda, {
        orderNumero: result.numero,
        total: total + envio,
        storeUrl,
        eventSourceUrl: storeUrl,
        items: lineas.map((l) => ({
          id: l.sku || String(l.productoId),
          quantity: l.cantidad,
          item_price: l.precioTotal,
        })),
        cliente: {
          nombre,
          telefono,
          email: null,
          ciudad: ciudad || null,
        },
        fbp: params.carritoVincular?.fbp || undefined,
        fbc: params.carritoVincular?.fbc || undefined,
        clientIp: params.carritoVincular?.clientIp || undefined,
        clientUserAgent: params.carritoVincular?.clientUserAgent || undefined,
      });
    }

    return {
      ok: true,
      metaCapiEnviado,
      pedido: {
        id: result.id,
        numero: result.numero,
        estado: result.estado,
        total: Number(result.total || 0),
      },
    };
  }

  /**
   * Convierte un Carrito Abandonado recuperado por WhatsApp en un PedidoVenta confirmado (APROBADO)
   * etiquetado como [Carrito Recuperado] para aparecer directo en Confirmados.
   */
  async convertirCarritoEnPedido(empresaId: number, carritoId: number, dto?: any) {
    const carrito = await this.prisma.carritoAbandonado.findFirst({
      where: { id: carritoId, empresaId },
    });
    if (!carrito) {
      throw new NotFoundException('Carrito abandonado no encontrado');
    }

    if (carrito.pedidoConvertidoId) {
      const prev = await (this.prisma as any).pedidoVenta.findFirst({
        where: { id: carrito.pedidoConvertidoId, empresaId },
        select: { id: true, numero: true, estado: true },
      });
      if (prev && prev.estado !== 'ANULADO') {
        throw new BadRequestException(
          `Este carrito ya fue convertido en el pedido ${prev.numero}`,
        );
      }
    }

    const rawItems = Array.isArray(carrito.items) ? (carrito.items as any[]) : [];
    const itemsValidos = rawItems.filter((it) => {
      const pid = Number(it?.productoId);
      const cant = Number(it?.cantidad);
      return Number.isInteger(pid) && pid > 0 && Number.isInteger(cant) && cant >= 1 && cant <= 999;
    });
    if (itemsValidos.length === 0) {
      throw new BadRequestException('El carrito no contiene productos válidos para convertir en pedido');
    }

    const nombre = this.sanitizeText(dto?.nombre || carrito.nombre, 120) || 'Cliente Web';
    const telefono =
      this.sanitizeText(dto?.telefono || carrito.telefono, 30).replace(/[^\d+ ]/g, '') ||
      this.sanitizeText(carrito.telefono, 30);
    if (!telefono || telefono.replace(/\D/g, '').length < 7) {
      throw new BadRequestException('El carrito debe tener un número de teléfono válido');
    }

    const barrio = this.sanitizeText(dto?.barrio || carrito.barrio, 80);
    const ciudad = this.sanitizeText(dto?.ciudad || carrito.ciudad, 80) || 'Cali';
    const direccion =
      this.sanitizeText(dto?.direccion || carrito.direccion, 300) ||
      (barrio ? barrio : 'Coordinada por WhatsApp');
    const notasExtra = this.sanitizeText(dto?.notasAdicionales, 300);

    const res = await this.crearPedidoConfirmadoDesdePanel({
      empresaId,
      nombre,
      telefono,
      ciudad,
      barrio,
      direccion,
      notasExtra,
      metodoPagoCodigo: dto?.metodoPagoCodigo,
      estadoInicial: 'APROBADO',
      items: itemsValidos.map((it) => ({
        productoId: Number(it.productoId),
        cantidad: Number(it.cantidad),
        varianteId: it.varianteId ? Number(it.varianteId) : null,
        varianteNombre: it.varianteNombre ?? null,
        precioUnitario: it.precioUnitario ?? null,
      })),
      usarPrecioItemDirecto: false,
      prefijoNota: `[Carrito Recuperado] Pedido confirmado desde Carrito Abandonado #${carrito.id}.`,
      origenClienteNota: 'Cliente registrado desde Carrito Recuperado (WhatsApp)',
      notifTitulo: 'Carrito Recuperado → Pedido Confirmado',
      reportarMeta: true,
      carritoVincular: {
        id: carrito.id,
        contactadoAt: carrito.contactadoAt,
        fbp: carrito.fbp,
        fbc: carrito.fbc,
        clientIp: carrito.clientIp,
        clientUserAgent: carrito.clientUserAgent,
      },
    });

    return {
      ...res,
      carritoId: carrito.id,
    };
  }

  /**
   * Registra manualmente un pedido cerrado directo por asesoría WhatsApp en Confirmados
   * con etiqueta [Pedido WhatsApp] y envío opcional de Purchase a Meta CAPI.
   */
  async crearPedidoManualWhatsApp(empresaId: number, dto: any) {
    const nombre = this.sanitizeText(dto?.nombre, 120);
    if (!nombre || nombre.length < 2) {
      throw new BadRequestException('Ingresa el nombre del cliente');
    }

    const telefono = this.sanitizeText(dto?.telefono, 30).replace(/[^\d+ ]/g, '');
    if (!telefono || telefono.replace(/\D/g, '').length < 7) {
      throw new BadRequestException('Ingresa un número de teléfono válido (mínimo 7 dígitos)');
    }

    const rawItems = Array.isArray(dto?.items) ? dto.items : [];
    if (rawItems.length === 0 || rawItems.length > 50) {
      throw new BadRequestException('Agrega al menos 1 producto al pedido');
    }

    const items = rawItems.map((it: any) => {
      const productoId = Number(it?.productoId);
      const cantidad = Number(it?.cantidad);
      if (!Number.isInteger(productoId) || productoId <= 0) {
        throw new BadRequestException('Producto inválido en el listado');
      }
      if (!Number.isInteger(cantidad) || cantidad < 1 || cantidad > 999) {
        throw new BadRequestException('Cantidad inválida en el listado');
      }
      const varianteId =
        it?.varianteId !== undefined && it?.varianteId !== null && Number(it.varianteId) > 0
          ? Number(it.varianteId)
          : null;
      const precioUnitario =
        it?.precioUnitario !== undefined &&
        it?.precioUnitario !== null &&
        Number.isFinite(Number(it.precioUnitario)) &&
        Number(it.precioUnitario) >= 0
          ? Number(it.precioUnitario)
          : null;
      return { productoId, cantidad, varianteId, precioUnitario };
    });

    const barrio = this.sanitizeText(dto?.barrio, 80);
    const ciudad = this.sanitizeText(dto?.ciudad, 80) || 'Cali';
    const direccion =
      this.sanitizeText(dto?.direccion, 300) ||
      (barrio ? barrio : 'Coordinada por WhatsApp');
    const notasExtra = this.sanitizeText(dto?.notasAdicionales, 300);

    const estadoRaw = String(dto?.estadoInicial || 'APROBADO').trim().toUpperCase();
    const estadoInicial: 'APROBADO' | 'DESPACHADO' | 'ENTREGADO' =
      estadoRaw === 'DESPACHADO'
        ? 'DESPACHADO'
        : estadoRaw === 'ENTREGADO'
          ? 'ENTREGADO'
          : 'APROBADO';

    return this.crearPedidoConfirmadoDesdePanel({
      empresaId,
      nombre,
      telefono,
      ciudad,
      barrio,
      direccion,
      notasExtra,
      metodoPagoCodigo: dto?.metodoPagoCodigo,
      estadoInicial,
      items,
      usarPrecioItemDirecto: true,
      prefijoNota: '[Pedido WhatsApp] Pedido registrado manualmente desde asesoría WhatsApp.',
      origenClienteNota: 'Cliente registrado desde Venta por WhatsApp',
      notifTitulo: 'Nuevo Pedido WhatsApp',
      reportarMeta: dto?.reportarMeta !== false,
    });
  }

  /**
   * Cambia el estado operativo de un pedido web desde el Panel Digital.
   */
  async cambiarEstadoPedidoWeb(empresaId: number, pedidoId: number, estado: string) {
    const permitidos = ['PENDIENTE', 'APROBADO', 'DESPACHADO', 'ENTREGADO', 'ANULADO'];
    const nuevoEstado = String(estado || '').trim().toUpperCase();
    if (!permitidos.includes(nuevoEstado)) {
      throw new BadRequestException(`Estado inválido. Permitidos: ${permitidos.join(', ')}`);
    }

    const pedido = await this.prisma.pedidoVenta.findFirst({
      where: { id: pedidoId, empresaId },
    });
    if (!pedido) {
      throw new NotFoundException('Pedido no encontrado');
    }
    if (pedido.estado === 'FACTURADO') {
      throw new BadRequestException('El pedido ya fue facturado y no se puede modificar');
    }

    return this.prisma.pedidoVenta.update({
      where: { id: pedidoId },
      data: { estado: nuevoEstado },
    });
  }

  /**
   * Envía un evento de prueba hacia n8n usando el último pedido web o datos de ejemplo.
   */
  async probarWebhookPedidos(empresaId: number) {
    const config = await this.prisma.configuracionTienda.findUnique({
      where: { empresaId },
      include: { empresa: { select: { nombre: true, nombreComercial: true, municipio: true } } },
    });
    if (!config || !this.orderWebhook.isEnabled(config.slugTienda)) {
      return {
        sent: false,
        configured: false,
        message: 'No hay URL de webhook n8n configurada en el servidor (N8N_PEDIDOS_WEBHOOK_URL).',
      };
    }

    const ultimoPedido = await (this.prisma as any).pedidoVenta.findFirst({
      where: { empresaId, OR: [{ numero: { startsWith: 'PED-' } }, { usuarioId: null }] },
      include: { cliente: true, items: { orderBy: { orden: 'asc' } } },
      orderBy: { createdAt: 'desc' },
    });

    const payload: OrderWebhookInput = ultimoPedido
      ? this.buildWebhookFromPedido('PRUEBA_WEBHOOK', config, ultimoPedido)
      : {
        evento: 'PRUEBA_WEBHOOK',
        tienda: {
          empresaId,
          slug: config.slugTienda,
          nombre: this.resolverNombreTienda(config),
          whatsappVentas: config.whatsappVentas ?? null,
          url: this.mp.getStoreUrl(config.slugTienda, (config as any)?.dominioPropio),
        },
        pedido: {
          id: 0,
          numero: 'PED-PRUEBA',
          estado: 'PENDIENTE',
          condicionesPago: 'MERCADOPAGO_APROBADO',
          metodoPago: 'Mercado Pago (Prueba)',
          subtotal: 50000,
          impuesto: 0,
          envio: 8000,
          totalProductos: 50000,
          totalConEnvio: 58000,
          notas: 'Evento de prueba enviado desde Panel de Pedidos Web',
          erpUrl: this.resolverErpPedidoUrl(0),
        },
        cliente: {
          nombre: 'Cliente de Prueba',
          telefono: config.whatsappVentas ?? '3000000000',
          whatsappClienteUrl: this.orderWebhook.buildWhatsAppClientUrl(config.whatsappVentas ?? '3000000000'),
          email: null,
          ciudad: 'Cali',
          direccion: 'Dirección de prueba',
        },
        items: [
          {
            productoId: null,
            descripcion: 'Producto de prueba Edatia',
            cantidad: 1,
            precioUnitario: 50000,
            total: 50000,
          },
        ],
        aliado: null,
      };

    const res = await this.orderWebhook.send(config.slugTienda, payload);
    return {
      sent: res.sent,
      configured: res.configured,
      status: res.status,
      sentCount: res.data?.sentCount,
      total: res.data?.total,
      message:
        res.data?.message ||
        (res.sent
          ? 'Alerta de prueba enviada correctamente a n8n.'
          : (res.error || 'n8n no respondió correctamente.')),
    };
  }
}
