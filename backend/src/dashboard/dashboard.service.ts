import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { getRangoHoyColombia } from '../common/utils/timezone.util';

@Injectable()
export class DashboardService {
  constructor(private prisma: PrismaService) {}

  async getBusinessKpis(empresaId: number) {
    const { inicio: inicioHoy, fin: finHoy } = getRangoHoyColombia();

    const [
      ventasHoyPos,
      ventasHoyFacturas,
      totalClientes,
      sesionesAbiertas,
    ] = await Promise.all([
      // Ventas POS de hoy (hora Colombia UTC-5)
      this.prisma.ventaPos.aggregate({
        where: { empresaId, fecha: { gte: inicioHoy, lte: finHoy }, estado: { not: 'ANULADA' } },
        _sum: { total: true },
      }),
      // Ventas Facturas de hoy (hora Colombia UTC-5)
      this.prisma.facturaVenta.aggregate({
        where: { empresaId, fecha: { gte: inicioHoy, lte: finHoy }, estado: { not: 'ANULADA' } },
        _sum: { total: true },
      }),
      // Clientes totales
      this.prisma.tercero.count({ where: { empresaId, esCliente: true, activo: true } }),
      // Sesiones POS abiertas
      this.prisma.sesionCaja.count({ where: { empresaId, estado: 'ABIERTA' } }),
    ]);

    // Calculamos alertas de stock de forma precisa (cantidad < stockMinimo)
    const stocks = await this.prisma.stock.findMany({
      where: { empresaId },
      include: { producto: { select: { stockMinimo: true } } }
    });
    const stockAlertsCount = stocks.filter(s => s.cantidad < (s.producto?.stockMinimo || 0)).length;

    const totalVentasHoy = Number(ventasHoyPos._sum.total || 0) + Number(ventasHoyFacturas._sum.total || 0);

    return {
      totalVentasHoy,
      totalClientes,
      stockAlertsCount,
      sesionesAbiertas,
    };
  }
}
