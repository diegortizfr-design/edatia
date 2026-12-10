import {
  Injectable,
  NotFoundException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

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
export class CarritoAbandonadoService {
  private readonly logger = new Logger(CarritoAbandonadoService.name);

  constructor(private readonly prisma: PrismaService) {}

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

  async capturarCarrito(slug: string, body: any) {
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

    const nombre = this.sanitizeText(body?.nombre, 120);
    const ciudad = this.sanitizeText(body?.ciudad, 80);
    const barrio = this.sanitizeText(body?.barrio, 80);
    const direccion = this.sanitizeText(body?.direccion, 200);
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
        items: items as any,
        cantidadItems,
        totalEstimado,
        estado: 'ABANDONADO',
      },
      select: { id: true },
    });

    return { ok: true, id: created.id };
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
      await this.prisma.carritoAbandonado.updateMany({
        where: {
          empresaId,
          estado: { in: ['ABANDONADO', 'CONTACTADO'] },
          updatedAt: { gte: hace7Dias },
          OR: orConditions,
        },
        data: {
          estado: 'RECUPERADO',
          pedidoConvertidoId: params.pedidoId,
        },
      });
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
    const todos = await this.prisma.carritoAbandonado.findMany({
      where: { empresaId },
      orderBy: { updatedAt: 'desc' },
      take: 120,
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
      .map((c) => ({
        ...c,
        totalEstimado: Number(c.totalEstimado || 0),
        items: Array.isArray(c.items) ? c.items : [],
      }));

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
}
