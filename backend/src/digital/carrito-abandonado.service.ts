import {
  Injectable,
  NotFoundException,
  BadRequestException,
  Logger,
  OnModuleInit,
  OnModuleDestroy,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { OrderWebhookService } from './order-webhook.service';

export interface CarritoAbandonadoItemDto {
  productoId: number;
  varianteId?: number;
  nombre: string;
  varianteNombre?: string;
  cantidad: number;
  precioUnitario: number;
}

const ESTADOS_PERMITIDOS = [
  'ABANDONADO',
  'CONTACTADO',
  'RECUPERADO',
  'DESCARTADO',
] as const;

const VISITOR_REGEX = /^[A-Za-z0-9_-]{6,80}$/;
const ALIADO_REGEX = /^[A-Z0-9_-]{3,32}$/;

@Injectable()
export class CarritoAbandonadoService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(CarritoAbandonadoService.name);
  private intervalRef: ReturnType<typeof setInterval> | null = null;
  private procesandoAlertas = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly orderWebhook: OrderWebhookService,
  ) {}

  onModuleInit() {
    this.intervalRef = setInterval(() => {
      void this.procesarAlertasPendientes();
    }, 180_000);
    this.intervalRef.unref?.();
    this.logger.log('Monitor de alertas WhatsApp para carritos abandonados iniciado (cada 3 min).');
  }

  onModuleDestroy() {
    if (this.intervalRef) {
      clearInterval(this.intervalRef);
      this.intervalRef = null;
    }
  }

  private sanitizeText(val: unknown, maxLen: number): string | null {
    if (typeof val !== 'string') return null;
    const cleaned = val
      .replace(/[\u0000-\u001F\u007F]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, maxLen);
    return cleaned.length > 0 ? cleaned : null;
  }

  private normalizarTelefono(raw: unknown): { limpio: string; normalizado: string } | null {
    if (typeof raw !== 'string') return null;
    const digits = raw.replace(/\D/g, '');
    if (digits.length < 10 || digits.length > 15) return null;
    const normalizado =
      digits.length === 12 && digits.startsWith('57')
        ? digits.slice(2)
        : digits.length > 10 && digits.startsWith('57')
          ? digits.slice(-10)
          : digits;
    return {
      limpio: digits.slice(0, 32),
      normalizado: normalizado.slice(0, 20),
    };
  }

  private sanitizarItems(rawItems: unknown): CarritoAbandonadoItemDto[] {
    if (!Array.isArray(rawItems) || rawItems.length === 0) return [];
    const result: CarritoAbandonadoItemDto[] = [];

    for (const raw of rawItems.slice(0, 30)) {
      if (!raw || typeof raw !== 'object') continue;
      const it = raw as Record<string, unknown>;
      const productoId = Number(it.productoId);
      const cantidad = Number(it.cantidad);
      const precioUnitario = Number(it.precioUnitario);
      const nombre = this.sanitizeText(it.nombre, 160);

      if (
        !Number.isInteger(productoId) ||
        productoId <= 0 ||
        !Number.isInteger(cantidad) ||
        cantidad < 1 ||
        cantidad > 99 ||
        !Number.isFinite(precioUnitario) ||
        precioUnitario < 0 ||
        !nombre
      ) {
        continue;
      }

      const item: CarritoAbandonadoItemDto = {
        productoId,
        nombre,
        cantidad,
        precioUnitario: Math.round(precioUnitario),
      };

      if (it.varianteId !== undefined && it.varianteId !== null) {
        const varianteId = Number(it.varianteId);
        if (Number.isInteger(varianteId) && varianteId > 0) {
          item.varianteId = varianteId;
        }
      }

      const varianteNombre = this.sanitizeText(it.varianteNombre, 80);
      if (varianteNombre) {
        item.varianteNombre = varianteNombre;
      }

      result.push(item);
    }

    return result;
  }

  async capturarCarrito(
    slug: string,
    body: any,
    clientMeta?: { ip?: string; userAgent?: string },
  ) {
    const cleanSlug = typeof slug === 'string' ? slug.trim().slice(0, 80) : '';
    const config = await this.prisma.configuracionTienda.findUnique({
      where: { slugTienda: cleanSlug },
      select: { empresaId: true, activo: true },
    });

    if (!config || !config.activo) {
      throw new NotFoundException('Tienda no encontrada');
    }

    const tel = this.normalizarTelefono(body?.telefono);
    if (!tel) {
      return { ok: false, skipped: true };
    }

    const items = this.sanitizarItems(body?.items);
    if (items.length === 0) {
      return { ok: false, skipped: true };
    }

    const rawVisitor = typeof body?.visitorId === 'string' ? body.visitorId.trim() : '';
    const visitorId = VISITOR_REGEX.test(rawVisitor)
      ? rawVisitor
      : `tel_${tel.normalizado}`;

    const hace10Min = new Date(Date.now() - 10 * 60 * 1000);
    const tel10 = tel.normalizado.slice(-10);

    const carritoRecienConvertido = await this.prisma.carritoAbandonado.findFirst({
      where: {
        empresaId: config.empresaId,
        estado: { in: ['COMPLETADO', 'RECUPERADO'] },
        pedidoConvertidoId: { not: null },
        updatedAt: { gte: hace10Min },
        OR: [
          { telefonoNormalizado: tel.normalizado },
          { visitorId },
        ],
      },
      select: { id: true },
    });
    if (carritoRecienConvertido) {
      return { ok: false, skipped: true };
    }

    const pedidoReciente = await this.prisma.pedidoVenta.findFirst({
      where: {
        empresaId: config.empresaId,
        estado: { not: 'ANULADO' },
        createdAt: { gte: hace10Min },
        cliente: {
          OR: [
            { telefono: { contains: tel10 } },
            { celular: { contains: tel10 } },
          ],
        },
      },
      select: { id: true },
    });
    if (pedidoReciente) {
      return { ok: false, skipped: true };
    }

    const nombre = this.sanitizeText(body?.nombre, 120);
    const ciudad = this.sanitizeText(body?.ciudad, 80);
    const barrio = this.sanitizeText(body?.barrio, 80);
    const direccion = this.sanitizeText(body?.direccion, 200);
    const fbp = this.sanitizeText(body?.fbp ?? body?.meta?.fbp, 120);
    const fbc = this.sanitizeText(body?.fbc ?? body?.meta?.fbc, 255);
    const clientIp = this.sanitizeText(clientMeta?.ip, 64);
    const clientUserAgent = this.sanitizeText(clientMeta?.userAgent, 400);
    const rawAliado =
      typeof body?.codigoAliado === 'string' ? body.codigoAliado.trim().toUpperCase() : '';
    const codigoAliado = ALIADO_REGEX.test(rawAliado) ? rawAliado : null;

    const cantidadItems = items.reduce((acc, it) => acc + it.cantidad, 0);
    const totalEstimado = items.reduce(
      (acc, it) => acc + it.precioUnitario * it.cantidad,
      0,
    );

    const ventana24h = new Date(Date.now() - 24 * 60 * 60 * 1000);

    const existente = await this.prisma.carritoAbandonado.findFirst({
      where: {
        empresaId: config.empresaId,
        estado: { in: ['ABANDONADO', 'CONTACTADO'] },
        updatedAt: { gte: ventana24h },
        OR: [
          { telefonoNormalizado: tel.normalizado },
          { visitorId },
        ],
      },
      orderBy: { updatedAt: 'desc' },
      select: { id: true },
    });

    if (existente) {
      const updated = await this.prisma.carritoAbandonado.update({
        where: { id: existente.id },
        data: {
          visitorId,
          nombre: nombre ?? undefined,
          telefono: tel.limpio,
          telefonoNormalizado: tel.normalizado,
          ciudad: ciudad ?? undefined,
          barrio: barrio ?? undefined,
          direccion: direccion ?? undefined,
          codigoAliado: codigoAliado ?? undefined,
          fbp: fbp ?? undefined,
          fbc: fbc ?? undefined,
          clientIp: clientIp ?? undefined,
          clientUserAgent: clientUserAgent ?? undefined,
          items: items as any,
          cantidadItems,
          totalEstimado,
        },
        select: { id: true },
      });
      return { ok: true, id: updated.id };
    }

    const created = await this.prisma.carritoAbandonado.create({
      data: {
        empresaId: config.empresaId,
        visitorId,
        nombre,
        telefono: tel.limpio,
        telefonoNormalizado: tel.normalizado,
        ciudad,
        barrio,
        direccion,
        codigoAliado,
        fbp,
        fbc,
        clientIp,
        clientUserAgent,
        items: items as any,
        cantidadItems,
        totalEstimado,
        estado: 'ABANDONADO',
      },
      select: { id: true },
    });

    return { ok: true, id: created.id };
  }

  esRecuperacionReal(c: {
    estado: string;
    contactadoAt?: Date | null;
    alertaEnviadaAt?: Date | null;
    pedidoConvertidoId?: number | null;
    createdAt: Date;
    updatedAt: Date;
  }): boolean {
    if (c.estado !== 'RECUPERADO') return false;
    return (
      Boolean(c.contactadoAt) ||
      Boolean(c.alertaEnviadaAt) ||
      !c.pedidoConvertidoId ||
      new Date(c.updatedAt).getTime() - new Date(c.createdAt).getTime() >= 15 * 60 * 1000
    );
  }

  async marcarConvertidoPorPedido(
    empresaId: number,
    params: { telefono?: string; visitorId?: string; pedidoId: number },
  ) {
    try {
      const tel = this.normalizarTelefono(params.telefono);
      const rawVisitor =
        typeof params.visitorId === 'string' ? params.visitorId.trim() : '';
      const visitorId = VISITOR_REGEX.test(rawVisitor) ? rawVisitor : null;

      const orConditions: any[] = [];
      if (tel) orConditions.push({ telefonoNormalizado: tel.normalizado });
      if (visitorId) orConditions.push({ visitorId });

      if (orConditions.length === 0) return;

      const hace7Dias = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
      const candidatos = await this.prisma.carritoAbandonado.findMany({
        where: {
          empresaId,
          estado: { in: ['ABANDONADO', 'CONTACTADO'] },
          updatedAt: { gte: hace7Dias },
          OR: orConditions,
        },
        select: {
          id: true,
          contactadoAt: true,
          alertaEnviadaAt: true,
          createdAt: true,
        },
      });

      const ahoraMs = Date.now();
      for (const c of candidatos) {
        const esRecuperado =
          Boolean(c.contactadoAt) ||
          Boolean(c.alertaEnviadaAt) ||
          ahoraMs - new Date(c.createdAt).getTime() >= 15 * 60 * 1000;

        await this.prisma.carritoAbandonado.update({
          where: { id: c.id },
          data: {
            estado: esRecuperado ? 'RECUPERADO' : 'COMPLETADO',
            pedidoConvertidoId: params.pedidoId,
          },
        });
      }
    } catch (err: any) {
      this.logger.warn(
        `No se pudo vincular carrito abandonado al pedido #${params.pedidoId}: ${err?.message || err}`,
      );
    }
  }

  async listarCarritos(
    empresaId: number,
    filtros?: { estado?: string; q?: string },
  ) {
    const todosRaw = await this.prisma.carritoAbandonado.findMany({
      where: { empresaId },
      orderBy: { updatedAt: 'desc' },
      take: 150,
    });

    const todos = todosRaw.filter((c) => {
      if (c.estado === 'COMPLETADO') return false;
      if (c.estado === 'RECUPERADO' && !this.esRecuperacionReal(c)) return false;
      return true;
    });

    let abandonados = 0;
    let contactados = 0;
    let recuperados = 0;
    let descartados = 0;
    let valorEnRiesgo = 0;
    let valorRecuperado = 0;

    for (const c of todos) {
      const val = Number(c.totalEstimado || 0);
      if (c.estado === 'ABANDONADO') {
        abandonados += 1;
        valorEnRiesgo += val;
      } else if (c.estado === 'CONTACTADO') {
        contactados += 1;
        valorEnRiesgo += val;
      } else if (c.estado === 'RECUPERADO') {
        recuperados += 1;
        valorRecuperado += val;
      } else if (c.estado === 'DESCARTADO') {
        descartados += 1;
      }
    }

    const pedidoIds = Array.from(
      new Set(
        todos
          .map((c) => c.pedidoConvertidoId)
          .filter((id): id is number => typeof id === 'number' && id > 0),
      ),
    );
    const pedidosMap = new Map<number, { numero: string; estado: string }>();
    if (pedidoIds.length > 0) {
      const pedidos = await (this.prisma as any).pedidoVenta.findMany({
        where: { empresaId, id: { in: pedidoIds } },
        select: { id: true, numero: true, estado: true },
      });
      for (const p of pedidos) {
        pedidosMap.set(p.id, { numero: p.numero, estado: p.estado });
      }
    }

    const estadoFiltro = (filtros?.estado || '').trim().toUpperCase();
    const q = (filtros?.q || '').trim().toLowerCase();

    const filtrados = todos
      .filter((c) => {
        if (estadoFiltro === 'ACTIVOS') {
          if (c.estado !== 'ABANDONADO' && c.estado !== 'CONTACTADO') return false;
        } else if (
          estadoFiltro &&
          estadoFiltro !== 'TODOS' &&
          ESTADOS_PERMITIDOS.includes(estadoFiltro as any)
        ) {
          if (c.estado !== estadoFiltro) return false;
        }

        if (!q) return true;
        const itemsArr = Array.isArray(c.items) ? (c.items as any[]) : [];
        const matchNombre = String(c.nombre || '').toLowerCase().includes(q);
        const matchTel = String(c.telefono || '').toLowerCase().includes(q);
        const matchCiudad = String(c.ciudad || '').toLowerCase().includes(q);
        const matchBarrio = String(c.barrio || '').toLowerCase().includes(q);
        const matchItem = itemsArr.some((it) =>
          String(it?.nombre || '').toLowerCase().includes(q),
        );
        return matchNombre || matchTel || matchCiudad || matchBarrio || matchItem;
      })
      .map((c) => {
        const pedidoInfo = c.pedidoConvertidoId
          ? pedidosMap.get(c.pedidoConvertidoId)
          : undefined;
        return {
          ...c,
          totalEstimado: Number(c.totalEstimado || 0),
          items: Array.isArray(c.items) ? c.items : [],
          pedidoNumero: pedidoInfo?.numero ?? null,
          pedidoEstado: pedidoInfo?.estado ?? null,
        };
      });

    return {
      kpis: {
        abandonados,
        contactados,
        recuperados,
        descartados,
        activos: abandonados + contactados,
        valorEnRiesgo,
        valorRecuperado,
      },
      carritos: filtrados,
    };
  }

  async cambiarEstado(empresaId: number, id: number, estado: string) {
    const estadoUpper = typeof estado === 'string' ? estado.trim().toUpperCase() : '';
    if (!ESTADOS_PERMITIDOS.includes(estadoUpper as any)) {
      throw new BadRequestException('Estado de carrito inválido');
    }

    const existing = await this.prisma.carritoAbandonado.findFirst({
      where: { id, empresaId },
      select: { id: true, contactadoAt: true },
    });
    if (!existing) {
      throw new NotFoundException('Carrito abandonado no encontrado');
    }

    const updated = await this.prisma.carritoAbandonado.update({
      where: { id: existing.id },
      data: {
        estado: estadoUpper,
        contactadoAt:
          estadoUpper === 'CONTACTADO' && !existing.contactadoAt
            ? new Date()
            : undefined,
      },
    });

    return {
      ...updated,
      totalEstimado: Number(updated.totalEstimado || 0),
    };
  }

  private formatCOP(val: number): string {
    return new Intl.NumberFormat('es-CO', {
      style: 'currency',
      currency: 'COP',
      maximumFractionDigits: 0,
    }).format(Math.round(Number(val) || 0));
  }

  private buildWhatsAppRescateUrl(
    carrito: {
      nombre?: string | null;
      telefonoNormalizado: string;
      totalEstimado: any;
      items: any;
    },
    nombreTienda: string,
  ): string | null {
    const digits = String(carrito.telefonoNormalizado || '').replace(/\D/g, '');
    if (digits.length < 10) return null;
    const waPhone = digits.length === 10 ? `57${digits}` : digits;
    const itemsArr = Array.isArray(carrito.items) ? carrito.items : [];
    const itemsText = itemsArr
      .slice(0, 2)
      .map(
        (it: any) =>
          `${it.cantidad}x ${it.nombre}${it.varianteNombre ? ` (${it.varianteNombre})` : ''}`,
      )
      .join(', ');
    const extra =
      itemsArr.length > 2 ? ` y ${itemsArr.length - 2} producto(s) más` : '';
    const saludo = carrito.nombre ? `¡Hola ${carrito.nombre}!` : '¡Hola!';
    const resumen = itemsText ? `${itemsText}${extra}` : 'unos productos';
    const msg = `${saludo} 👋 Te escribimos de ${nombreTienda}. Vimos que dejaste ${resumen} en tu bolsa por ${this.formatCOP(Number(carrito.totalEstimado || 0))}. ¿Te quedó alguna duda con el envío o pago contra entrega? Si quieres te ayudamos a apartarlo.`;
    return `https://api.whatsapp.com/send?phone=${waPhone}&text=${encodeURIComponent(msg)}`;
  }

  async procesarAlertasPendientes() {
    if (this.procesandoAlertas) return;
    this.procesandoAlertas = true;

    try {
      const rawMin = Number(process.env.CARRITO_ABANDONADO_ALERTA_MINUTOS);
      const delayMin = Number.isFinite(rawMin)
        ? Math.min(180, Math.max(5, Math.round(rawMin)))
        : 15;
      const rawMinValor = Number(process.env.CARRITO_ABANDONADO_MIN_ALERTA);
      const minValor =
        Number.isFinite(rawMinValor) && rawMinValor > 0 ? rawMinValor : 0;

      const now = Date.now();
      const cutoffOlderThan = new Date(now - delayMin * 60 * 1000);
      const cutoff24h = new Date(now - 24 * 60 * 60 * 1000);

      const pendientes = await this.prisma.carritoAbandonado.findMany({
        where: {
          estado: 'ABANDONADO',
          alertaEnviadaAt: null,
          updatedAt: {
            lte: cutoffOlderThan,
            gte: cutoff24h,
          },
          totalEstimado: { gte: minValor },
        },
        orderBy: { updatedAt: 'asc' },
        take: 20,
      });

      if (pendientes.length === 0) return;

      const erpBase = (
        process.env.ERP_URL ||
        process.env.FRONTEND_URL ||
        'https://erp.edatia.com'
      )
        .trim()
        .replace(/\/+$/, '');
      const erpUrl = `${erpBase}/digital/dashboard?tab=carritos`;
      const configCache = new Map<number, any>();

      for (const c of pendientes) {
        let config = configCache.get(c.empresaId);
        if (config === undefined) {
          config = await this.prisma.configuracionTienda.findUnique({
            where: { empresaId: c.empresaId },
            include: { empresa: { select: { nombre: true } } },
          });
          configCache.set(c.empresaId, config ?? null);
        }

        if (!config || !config.activo || !this.orderWebhook.isEnabled(config.slugTienda)) {
          continue;
        }

        const claim = await this.prisma.carritoAbandonado.updateMany({
          where: {
            id: c.id,
            estado: 'ABANDONADO',
            alertaEnviadaAt: null,
          },
          data: {
            alertaEnviadaAt: new Date(),
          },
        });
        if (claim.count === 0) continue;

        const nombreTienda = (
          config.nombreTienda ||
          config.empresa?.nombre ||
          'Mi Tienda Virtual'
        ).trim();
        const storeUrl = (config as any).dominioPropio
          ? `https://${String((config as any).dominioPropio).replace(/^https?:\/\//, '')}`
          : `https://${config.slugTienda}.edatia.com`;

        const itemsArr = Array.isArray(c.items) ? (c.items as any[]) : [];
        const itemsWebhook = itemsArr.map((it) => {
          const cant = Number(it.cantidad || 1);
          const precio = Number(it.precioUnitario || 0);
          return {
            productoId: typeof it.productoId === 'number' ? it.productoId : null,
            descripcion: it.varianteNombre
              ? `${it.nombre} (${it.varianteNombre})`
              : String(it.nombre || 'Producto'),
            cantidad: cant,
            precioUnitario: precio,
            total: Math.round(precio * cant),
          };
        });

        const totalEst = Number(c.totalEstimado || 0);
        const ubicacion =
          [
            c.ciudad,
            c.barrio ? `Barrio ${c.barrio}` : null,
            c.direccion,
          ]
            .filter(Boolean)
            .join(', ') || null;

        const whatsappRescateUrl = this.buildWhatsAppRescateUrl(c, nombreTienda);

        const res = await this.orderWebhook.send(config.slugTienda, {
          evento: 'CARRITO_ABANDONADO',
          tienda: {
            empresaId: config.empresaId,
            slug: config.slugTienda,
            nombre: nombreTienda,
            whatsappVentas: config.whatsappVentas ?? null,
            url: storeUrl,
          },
          pedido: {
            id: c.id,
            numero: `CARRITO-${c.id}`,
            estado: `Sin confirmar hace ~${delayMin} min`,
            condicionesPago: null,
            metodoPago: 'Carrito abandonado',
            subtotal: totalEst,
            impuesto: 0,
            envio: 0,
            totalProductos: totalEst,
            totalConEnvio: totalEst,
            notas: null,
            erpUrl,
          },
          cliente: {
            nombre: c.nombre || 'Comprador sin nombre',
            telefono: c.telefono,
            whatsappClienteUrl: whatsappRescateUrl,
            email: null,
            ciudad: c.ciudad || null,
            direccion: ubicacion,
          },
          items: itemsWebhook,
          aliado: c.codigoAliado
            ? { nombre: c.codigoAliado, codigoReferido: c.codigoAliado }
            : null,
        });

        if (res.sent) {
          this.logger.log(
            `Alerta WhatsApp de carrito abandonado enviada: id=${c.id} tienda=${config.slugTienda}`,
          );
        } else {
          this.logger.warn(
            `Fallo enviando alerta de carrito abandonado id=${c.id} tienda=${config.slugTienda}: ${res.error || 'sin detalle'}`,
          );
        }
      }
    } catch (err: any) {
      this.logger.error(
        `Error procesando alertas de carritos abandonados: ${err?.message || err}`,
      );
    } finally {
      this.procesandoAlertas = false;
    }
  }
}
