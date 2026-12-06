import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

const COLOMBIA_OFFSET_MS = 5 * 60 * 60 * 1000;
const ESTADOS_PEDIDO_CONFIRMADO = ['APROBADO', 'DESPACHADO', 'ENTREGADO', 'FACTURADO'];

function inicioHaceDiasColombia(dias: number): Date {
  const ahoraCol = new Date(Date.now() - COLOMBIA_OFFSET_MS);
  const inicioHoyColUtcMs =
    Date.UTC(ahoraCol.getUTCFullYear(), ahoraCol.getUTCMonth(), ahoraCol.getUTCDate()) + COLOMBIA_OFFSET_MS;
  return new Date(inicioHoyColUtcMs - (dias - 1) * 24 * 60 * 60 * 1000);
}

function formatearFechaColombia(d: Date): string {
  const col = new Date(d.getTime() - COLOMBIA_OFFSET_MS);
  return col.toISOString().slice(0, 10);
}

const TIPOS_VALIDOS = [
  'VISITA',
  'VISITA_ALIADOS',
  'VER_PRODUCTO',
  'AGREGAR_CARRITO',
  'INICIO_CHECKOUT',
  'CONTACTO_WHATSAPP',
] as const;

const CANAL_CANONICO_MAP: Record<string, string> = {
  fb: 'meta_ads',
  meta: 'meta_ads',
  meta_ads: 'meta_ads',
  facebook: 'facebook',
  'facebook.com': 'facebook',
  'm.facebook.com': 'facebook',
  'l.facebook.com': 'facebook',
  'lm.facebook.com': 'facebook',
  'fb.com': 'facebook',
  ig: 'instagram',
  instagram: 'instagram',
  'instagram.com': 'instagram',
  'l.instagram.com': 'instagram',
  wa: 'whatsapp',
  whatsapp: 'whatsapp',
  'wa.me': 'whatsapp',
  'api.whatsapp.com': 'whatsapp',
  'l.wl.co': 'whatsapp',
  tiktok: 'tiktok',
  'tiktok.com': 'tiktok',
  'vm.tiktok.com': 'tiktok',
  google: 'google',
  'google.com': 'google',
  'google.com.co': 'google',
};

const ORIGENES_EXCLUIDOS = new Set(['eventsmanager.facebook.com']);

function normalizarOrigen(raw?: string | null): string {
  const clean = (raw || 'directo').trim().toLowerCase();
  return CANAL_CANONICO_MAP[clean] || clean || 'directo';
}
const DISPOSITIVOS_VALIDOS = ['MOVIL', 'ESCRITORIO', 'TABLET'];
const VISITOR_ID_REGEX = /^[A-Za-z0-9-]{8,64}$/;
const CODIGO_ALIADO_REGEX = /^[A-Z0-9_-]{3,32}$/;

@Injectable()
export class AnaliticaService {
  private readonly logger = new Logger(AnaliticaService.name);

  constructor(private prisma: PrismaService) {}

  /** Registra un evento anónimo. Valida todo con listas permitidas; nunca lanza error al visitante. */
  async registrarEvento(slug: string, body: any) {
    const tipo = String(body?.tipo ?? '');
    const visitorId = String(body?.visitorId ?? '');
    if (!(TIPOS_VALIDOS as readonly string[]).includes(tipo) || !VISITOR_ID_REGEX.test(visitorId)) {
      return { ok: false };
    }

    const config = await this.prisma.configuracionTienda.findFirst({
      where: { OR: [{ slugTienda: slug }, { dominioPropio: slug }] },
      select: { empresaId: true, activo: true },
    });
    if (!config || !config.activo) return { ok: false };

    const productoIdNum = Number(body?.productoId);
    const productoId = Number.isInteger(productoIdNum) && productoIdNum > 0 ? productoIdNum : null;
    const origenRaw = typeof body?.origen === 'string' ? body.origen : '';
    const origen = origenRaw.toLowerCase().replace(/[^a-z0-9._-]/g, '').slice(0, 60) || 'directo';
    const dispositivo = DISPOSITIVOS_VALIDOS.includes(body?.dispositivo) ? body.dispositivo : null;
    const codigoAliadoRaw = typeof body?.codigoAliado === 'string' ? body.codigoAliado.trim().toUpperCase() : '';
    const codigoAliado =
      tipo !== 'VISITA_ALIADOS' && CODIGO_ALIADO_REGEX.test(codigoAliadoRaw) ? codigoAliadoRaw : null;

    try {
      await this.prisma.eventoTienda.create({
        data: { empresaId: config.empresaId, tipo, visitorId, productoId, origen, dispositivo, codigoAliado },
      });
      return { ok: true };
    } catch (error: any) {
      this.logger.warn(`No se pudo registrar evento de tienda: ${error?.code ?? 'error'}`);
      return { ok: false };
    }
  }

  /** Estadísticas para el panel admin, siempre acotadas a la empresa autenticada (horario Colombia UTC-5). */
  async getEstadisticas(empresaId: number, diasParam?: number | 'todo' | 'ayer') {
    const esAyer = diasParam === 'ayer';
    const esTodo = diasParam === 'todo' || diasParam === 0;
    const dias = esAyer ? 1 : esTodo ? null : Math.min(Math.max(Number(diasParam) || 30, 1), 365);
    const desde: Date | null = esAyer
      ? inicioHaceDiasColombia(2)
      : dias
        ? inicioHaceDiasColombia(dias)
        : null;
    const hasta: Date | null = esAyer ? inicioHaceDiasColombia(1) : null;

    const filtroFecha =
      desde || hasta
        ? {
            ...(desde ? { gte: desde } : {}),
            ...(hasta ? { lt: hasta } : {}),
          }
        : undefined;
    const filtro = filtroFecha ? { empresaId, createdAt: filtroFecha } : { empresaId };
    const filtroDesdeSql = desde ? Prisma.sql`AND "createdAt" >= ${desde}` : Prisma.empty;
    const filtroHastaSql = hasta ? Prisma.sql`AND "createdAt" < ${hasta}` : Prisma.empty;
    const filtroFechaSql = Prisma.sql`${filtroDesdeSql} ${filtroHastaSql}`;

    const [
      porTipo,
      visitantes,
      porDia,
      porOrigenRaw,
      porDispositivo,
      topProductos,
      aliadosEmpresa,
      portalUnicosRaw,
      primerEvento,
      pedidosWebAgg,
      pedidosPorConfirmarCount,
    ] = await Promise.all([
      this.prisma.eventoTienda.groupBy({ by: ['tipo'], where: filtro, _count: { _all: true } }),
      this.prisma.$queryRaw<{ total: bigint }[]>`
        SELECT COUNT(DISTINCT "visitorId") AS total FROM "EventoTienda"
        WHERE "empresaId" = ${empresaId} ${filtroFechaSql} AND "tipo" != 'VISITA_ALIADOS'`,
      this.prisma.$queryRaw<{ dia: string; visitas: bigint; visitantes: bigint }[]>`
        SELECT TO_CHAR(("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'America/Bogota', 'YYYY-MM-DD') AS dia,
               COUNT(*) FILTER (WHERE "tipo" = 'VISITA') AS visitas,
               COUNT(DISTINCT "visitorId") FILTER (WHERE "tipo" != 'VISITA_ALIADOS') AS visitantes
        FROM "EventoTienda"
        WHERE "empresaId" = ${empresaId} ${filtroFechaSql} AND "tipo" != 'VISITA_ALIADOS'
        GROUP BY 1 ORDER BY 1 ASC`,
      this.prisma.eventoTienda.groupBy({
        by: ['origen'],
        where: { ...filtro, tipo: 'VISITA' },
        _count: { _all: true },
        orderBy: { _count: { origen: 'desc' } },
        take: 50,
      }),
      this.prisma.eventoTienda.groupBy({
        by: ['dispositivo'],
        where: { ...filtro, tipo: 'VISITA' },
        _count: { _all: true },
      }),
      this.prisma.eventoTienda.groupBy({
        by: ['productoId'],
        where: { ...filtro, tipo: 'VER_PRODUCTO', productoId: { not: null } },
        _count: { _all: true },
        orderBy: { _count: { productoId: 'desc' } },
        take: 10,
      }),
      (this.prisma as any).aliadoComercial.findMany({
        where: { empresaId },
        select: { id: true, nombre: true, codigoReferido: true, estado: true, createdAt: true },
      }),
      this.prisma.$queryRaw<{ total: bigint }[]>`
        SELECT COUNT(DISTINCT "visitorId") AS total FROM "EventoTienda"
        WHERE "empresaId" = ${empresaId} ${filtroFechaSql} AND "tipo" = 'VISITA_ALIADOS'`,
      this.prisma.eventoTienda.findFirst({
        where: { empresaId },
        orderBy: { createdAt: 'asc' },
        select: { createdAt: true },
      }),
      this.prisma.pedidoVenta.aggregate({
        where: {
          empresaId,
          usuarioId: null,
          estado: { in: ESTADOS_PEDIDO_CONFIRMADO },
          ...(filtroFecha ? { createdAt: filtroFecha } : {}),
        },
        _count: { _all: true },
        _sum: { total: true },
      }),
      this.prisma.pedidoVenta.count({
        where: {
          empresaId,
          usuarioId: null,
          estado: { in: ['PENDIENTE', 'BORRADOR'] },
          ...(filtroFecha ? { createdAt: filtroFecha } : {}),
        },
      }),
    ]);

    const origenesAgrupados = new Map<string, number>();
    for (const o of porOrigenRaw) {
      const raw = (o.origen || '').trim().toLowerCase();
      if (raw && ORIGENES_EXCLUIDOS.has(raw)) continue;
      const canal = normalizarOrigen(o.origen);
      origenesAgrupados.set(canal, (origenesAgrupados.get(canal) ?? 0) + o._count._all);
    }
    const porOrigen = Array.from(origenesAgrupados.entries())
      .map(([origen, total]) => ({ origen, visitas: total }))
      .sort((a, b) => b.visitas - a.visitas)
      .slice(0, 10);

    const ids = topProductos.map((p) => p.productoId as number);
    const productos = ids.length
      ? await this.prisma.producto.findMany({
          where: { empresaId, id: { in: ids } },
          select: { id: true, nombre: true },
        })
      : [];
    const nombres = new Map(productos.map((p) => [p.id, p.nombre]));

    const conteo = (t: string) => porTipo.find((x) => x.tipo === t)?._count._all ?? 0;
    const visitas = conteo('VISITA');
    const checkout = conteo('INICIO_CHECKOUT');
    const contactosWhatsApp = conteo('CONTACTO_WHATSAPP');

    // Métricas del Programa de Aliados (sólo códigos reales de la empresa)
    const codigosValidos: string[] = aliadosEmpresa.map((a: any) => a.codigoReferido).filter(Boolean);
    const visitasPortal = conteo('VISITA_ALIADOS');
    const visitantesUnicosPortal = Number(portalUnicosRaw[0]?.total ?? 0);
    const registrosNuevos = desde || hasta
      ? aliadosEmpresa.filter((a: any) => {
          if (!a.createdAt) return false;
          const ts = new Date(a.createdAt).getTime();
          if (desde && ts < desde.getTime()) return false;
          if (hasta && ts >= hasta.getTime()) return false;
          return true;
        }).length
      : aliadosEmpresa.length;

    const [eventosAliados, unicosPorCodigoRaw, comisionesPorAliado] = codigosValidos.length
      ? await Promise.all([
          this.prisma.eventoTienda.groupBy({
            by: ['codigoAliado', 'tipo'],
            where: {
              ...filtro,
              codigoAliado: { in: codigosValidos },
              tipo: { in: ['VISITA', 'VER_PRODUCTO', 'AGREGAR_CARRITO', 'INICIO_CHECKOUT'] },
            },
            _count: { _all: true },
          }),
          this.prisma.$queryRaw<{ codigoAliado: string; total: bigint }[]>`
            SELECT "codigoAliado", COUNT(DISTINCT "visitorId") AS total
            FROM "EventoTienda"
            WHERE "empresaId" = ${empresaId}
              ${filtroFechaSql}
              AND "codigoAliado" IS NOT NULL
              AND "tipo" != 'VISITA_ALIADOS'
            GROUP BY "codigoAliado"`,
          (this.prisma as any).comisionAliado.groupBy({
            by: ['aliadoId'],
            where: filtroFecha
              ? { empresaId, createdAt: filtroFecha, estado: { not: 'ANULADA' } }
              : { empresaId, estado: { not: 'ANULADA' } },
            _count: { _all: true },
            _sum: { montoVenta: true },
          }),
        ])
      : [[], [], []];

    const unicosPorCodigo = new Map<string, number>();
    for (const row of unicosPorCodigoRaw) {
      if (row.codigoAliado) unicosPorCodigo.set(row.codigoAliado, Number(row.total ?? 0));
    }

    const statsPorCodigo = new Map<
      string,
      { visitas: number; productosVistos: number; carrito: number; checkout: number }
    >();
    for (const ev of eventosAliados) {
      const cod = ev.codigoAliado;
      if (!cod) continue;
      const cur = statsPorCodigo.get(cod) ?? { visitas: 0, productosVistos: 0, carrito: 0, checkout: 0 };
      const cnt = ev._count._all;
      if (ev.tipo === 'VISITA') cur.visitas += cnt;
      else if (ev.tipo === 'VER_PRODUCTO') cur.productosVistos += cnt;
      else if (ev.tipo === 'AGREGAR_CARRITO') cur.carrito += cnt;
      else if (ev.tipo === 'INICIO_CHECKOUT') cur.checkout += cnt;
      statsPorCodigo.set(cod, cur);
    }

    const pedidosPorAliado = new Map<number, { pedidos: number; ventas: number }>();
    for (const c of comisionesPorAliado) {
      pedidosPorAliado.set(c.aliadoId, {
        pedidos: Number(c._count?._all ?? 0),
        ventas: Number(c._sum?.montoVenta ?? 0),
      });
    }

    let visitasTiendaAliados = 0;
    let productosVistosAliados = 0;
    let iniciosCheckoutAliados = 0;
    let pedidosGenerados = 0;

    const topAliados = aliadosEmpresa
      .map((a: any) => {
        const s = statsPorCodigo.get(a.codigoReferido) ?? {
          visitas: 0,
          productosVistos: 0,
          carrito: 0,
          checkout: 0,
        };
        const p = pedidosPorAliado.get(a.id) ?? { pedidos: 0, ventas: 0 };
        visitasTiendaAliados += s.visitas;
        productosVistosAliados += s.productosVistos;
        iniciosCheckoutAliados += s.checkout;
        pedidosGenerados += p.pedidos;
        return {
          aliadoId: a.id,
          nombre: a.nombre,
          codigoReferido: a.codigoReferido,
          estado: a.estado,
          visitas: s.visitas,
          visitantesUnicos: unicosPorCodigo.get(a.codigoReferido) ?? 0,
          productosVistos: s.productosVistos,
          iniciosCheckout: s.checkout,
          pedidos: p.pedidos,
          ventas: p.ventas,
        };
      })
      .filter((a: any) => a.visitas > 0 || a.productosVistos > 0 || a.iniciosCheckout > 0 || a.pedidos > 0)
      .sort((a: any, b: any) => b.visitas - a.visitas || b.pedidos - a.pedidos || b.productosVistos - a.productosVistos)
      .slice(0, 15);

    return {
      rangoDias: dias,
      esAyer,
      esTodoHistorial: esTodo,
      zonaHoraria: 'America/Bogota',
      fechaInicioHistorial: primerEvento ? formatearFechaColombia(primerEvento.createdAt) : null,
      resumen: {
        visitas,
        visitantesUnicos: Number(visitantes[0]?.total ?? 0),
        productosVistos: conteo('VER_PRODUCTO'),
        agregadosCarrito: conteo('AGREGAR_CARRITO'),
        iniciosCheckout: checkout,
        contactosWhatsApp,
        pedidosWeb: Number(pedidosWebAgg._count._all ?? 0),
        pedidosPorConfirmar: pedidosPorConfirmarCount,
        ventasWeb: Number(pedidosWebAgg._sum.total ?? 0),
        conversionCheckoutPct: visitas > 0 ? Number(((checkout / visitas) * 100).toFixed(1)) : 0,
      },
      porDia: porDia.map((d) => ({
        dia: String(d.dia),
        visitas: Number(d.visitas),
        visitantes: Number(d.visitantes),
      })),
      porOrigen,
      porDispositivo: porDispositivo.map((d) => ({ dispositivo: d.dispositivo ?? 'DESCONOCIDO', visitas: d._count._all })),
      topProductos: topProductos.map((p) => ({
        productoId: p.productoId,
        nombre: nombres.get(p.productoId as number) ?? `Producto #${p.productoId}`,
        vistas: p._count._all,
      })),
      aliados: {
        visitasPortal,
        visitantesUnicosPortal,
        registrosNuevos,
        conversionRegistroPct:
          visitantesUnicosPortal > 0 ? Number(((registrosNuevos / visitantesUnicosPortal) * 100).toFixed(1)) : 0,
        visitasTienda: visitasTiendaAliados,
        participacionVisitasPct: visitas > 0 ? Number(((visitasTiendaAliados / visitas) * 100).toFixed(1)) : 0,
        productosVistos: productosVistosAliados,
        iniciosCheckout: iniciosCheckoutAliados,
        conversionCheckoutPct:
          visitasTiendaAliados > 0 ? Number(((iniciosCheckoutAliados / visitasTiendaAliados) * 100).toFixed(1)) : 0,
        pedidosGenerados,
        topAliados,
      },
    };
  }
}
