import {
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { GeminiService } from './gemini.service';
import { ActualizarCuotaIaDto } from './dto/ia-cuota.dto';

export type TipoConsumoIa =
  | 'IMAGEN_ESTUDIO'
  | 'TEXTO_SEO'
  | 'ANALISIS_PRODUCTO'
  | 'COPY_REDES';

export type CategoriaConsumoIa = 'IMAGEN' | 'TEXTO';

export interface BloqueCupoIa {
  usadasMes: number;
  usadasBonusMes: number;
  totalMes: number;
  limiteMes: number;
  bonus: number;
  disponiblesBase: number;
  disponibles: number;
  porcentajeMes: number;
}

export interface ResumenCuotaIa {
  periodo: string;
  iaActiva: boolean;
  claveTextoSeparada: boolean;
  imagenes: BloqueCupoIa;
  textos: BloqueCupoIa;
  costoEstimadoMesUsd?: number;
  costoEstimadoMesCop?: number;
}

const COSTO_IMAGEN_USD = 0.0392;
const COSTO_TEXTO_USD = 0.0005;
const LIMITE_IMAGENES_PREMIUM = 100;
const LIMITE_TEXTOS_PREMIUM = 500;
const LIMITE_IMAGENES_BASE = 30;
const LIMITE_TEXTOS_BASE = 200;

@Injectable()
export class IaCuotaService {
  private readonly logger = new Logger(IaCuotaService.name);

  private get trmRefCop(): number {
    const val = Number(process.env.IA_TRM_COP || 4000);
    return Number.isFinite(val) && val > 0 ? val : 4000;
  }

  constructor(
    private readonly prisma: PrismaService,
    private readonly gemini: GeminiService,
  ) {}

  /**
   * Calcula inicio/fin del mes en zona horaria Colombia (UTC-5).
   */
  rangoMes(mesParam?: string): { periodo: string; inicio: Date; fin: Date } {
    let anio: number;
    let mes: number;

    if (mesParam && /^\d{4}-\d{2}$/.test(mesParam.trim())) {
      const [yStr, mStr] = mesParam.trim().split('-');
      const y = Number(yStr);
      const m = Number(mStr);
      if (y >= 2024 && y <= 2100 && m >= 1 && m <= 12) {
        anio = y;
        mes = m;
      } else {
        ({ anio, mes } = this.mesActualColombia());
      }
    } else {
      ({ anio, mes } = this.mesActualColombia());
    }

    // 00:00:00 COT (UTC-5) equivale a 05:00:00 UTC
    const inicio = new Date(Date.UTC(anio, mes - 1, 1, 5, 0, 0, 0));
    const fin = new Date(Date.UTC(anio, mes, 1, 5, 0, 0, 0));
    const periodo = `${anio}-${String(mes).padStart(2, '0')}`;
    return { periodo, inicio, fin };
  }

  private mesActualColombia(): { anio: number; mes: number } {
    const ahoraCot = new Date(Date.now() - 5 * 3600 * 1000);
    return {
      anio: ahoraCot.getUTCFullYear(),
      mes: ahoraCot.getUTCMonth() + 1,
    };
  }

  private cuposPorNombrePlan(nombrePlan?: string | null): {
    limiteImagenesMes: number;
    limiteTextosMes: number;
  } {
    const esPremium = String(nombrePlan || '').toLowerCase().includes('premium');
    return esPremium
      ? {
          limiteImagenesMes: LIMITE_IMAGENES_PREMIUM,
          limiteTextosMes: LIMITE_TEXTOS_PREMIUM,
        }
      : {
          limiteImagenesMes: LIMITE_IMAGENES_BASE,
          limiteTextosMes: LIMITE_TEXTOS_BASE,
        };
  }

  private armarBloqueResumen(
    limiteMes: number,
    bonus: number,
    usadasMes: number,
    usadasBonusMes: number,
  ): BloqueCupoIa {
    const disponiblesBase = Math.max(0, limiteMes - usadasMes);
    const disponibles = disponiblesBase + Math.max(0, bonus);
    const porcentajeMes =
      limiteMes > 0 ? Math.min(100, Math.round((usadasMes / limiteMes) * 100)) : 100;

    return {
      usadasMes,
      usadasBonusMes,
      totalMes: usadasMes + usadasBonusMes,
      limiteMes,
      bonus,
      disponiblesBase,
      disponibles,
      porcentajeMes,
    };
  }

  async asegurarCuotaEmpresa(empresaId: number) {
    const existente = await this.prisma.cuotaIaEmpresa.findUnique({
      where: { empresaId },
    });
    if (existente) return existente;

    const cliente = await this.prisma.clienteManager.findUnique({
      where: { empresaId },
      include: { planBase: { select: { nombre: true } } },
    });
    const defaults = this.cuposPorNombrePlan(cliente?.planBase?.nombre);

    try {
      return await this.prisma.cuotaIaEmpresa.create({
        data: {
          empresaId,
          limiteImagenesMes: defaults.limiteImagenesMes,
          limiteTextosMes: defaults.limiteTextosMes,
        },
      });
    } catch (err: any) {
      if (err?.code === 'P2002') {
        const retry = await this.prisma.cuotaIaEmpresa.findUnique({
          where: { empresaId },
        });
        if (retry) return retry;
      }
      throw err;
    }
  }

  async obtenerResumenEmpresa(
    empresaId: number,
    incluirCostos = false,
    mesParam?: string,
  ): Promise<ResumenCuotaIa> {
    const [cuota, rango] = [
      await this.asegurarCuotaEmpresa(empresaId),
      this.rangoMes(mesParam),
    ];

    const grupos = await this.prisma.consumoIa.groupBy({
      by: ['categoria', 'usoBonus'],
      where: {
        empresaId,
        exitoso: true,
        createdAt: { gte: rango.inicio, lt: rango.fin },
      },
      _sum: {
        cantidad: true,
        costoEstimadoUsd: true,
      },
    });

    let imgBase = 0;
    let imgBonus = 0;
    let txtBase = 0;
    let txtBonus = 0;
    let costoUsd = 0;

    for (const g of grupos) {
      const cant = Number(g._sum?.cantidad || 0);
      costoUsd += Number(g._sum?.costoEstimadoUsd || 0);
      if (g.categoria === 'IMAGEN') {
        if (g.usoBonus) imgBonus += cant;
        else imgBase += cant;
      } else if (g.categoria === 'TEXTO') {
        if (g.usoBonus) txtBonus += cant;
        else txtBase += cant;
      }
    }

    const resumen: ResumenCuotaIa = {
      periodo: rango.periodo,
      iaActiva: cuota.iaActiva,
      claveTextoSeparada: this.gemini.estadoClaves.claveTextoSeparada,
      imagenes: this.armarBloqueResumen(
        cuota.limiteImagenesMes,
        cuota.bonusImagenes,
        imgBase,
        imgBonus,
      ),
      textos: this.armarBloqueResumen(
        cuota.limiteTextosMes,
        cuota.bonusTextos,
        txtBase,
        txtBonus,
      ),
    };

    if (incluirCostos) {
      resumen.costoEstimadoMesUsd = Number(costoUsd.toFixed(4));
      resumen.costoEstimadoMesCop = Math.round(costoUsd * this.trmRefCop);
    }

    return resumen;
  }

  async verificarCupo(
    empresaId: number,
    categoria: CategoriaConsumoIa,
    cantidad = 1,
  ): Promise<{ resumen: ResumenCuotaIa; usaBonus: boolean }> {
    const resumen = await this.obtenerResumenEmpresa(empresaId, false);

    if (!resumen.iaActiva) {
      throw new ForbiddenException(
        'El módulo de IA está pausado para tu empresa. Contacta a soporte de Edatia.',
      );
    }

    const bloque = categoria === 'IMAGEN' ? resumen.imagenes : resumen.textos;
    if (bloque.disponibles < cantidad) {
      const mensaje =
        categoria === 'IMAGEN'
          ? `Alcanzaste tu cupo mensual de fotos de estudio con IA (${bloque.usadasMes}/${bloque.limiteMes}). Puedes usar "Estandarizar sin IA" gratis o solicitar un paquete adicional de créditos IA.`
          : `Alcanzaste tu cupo mensual de generaciones de texto con IA (${bloque.usadasMes}/${bloque.limiteMes}). Solicita una ampliación de cupo a soporte de Edatia.`;
      throw new HttpException(mensaje, HttpStatus.TOO_MANY_REQUESTS);
    }

    return {
      resumen,
      usaBonus: bloque.disponiblesBase < cantidad,
    };
  }

  async registrarConsumo(params: {
    empresaId: number;
    usuarioId?: number | null;
    productoId?: number | null;
    tipo: TipoConsumoIa;
    categoria: CategoriaConsumoIa;
    modelo: string;
    cantidad?: number;
    exitoso: boolean;
    errorDetalle?: string | null;
  }): Promise<void> {
    const cantidad = Math.max(1, params.cantidad ?? 1);
    try {
      if (!params.exitoso) {
        await this.prisma.consumoIa.create({
          data: {
            empresaId: params.empresaId,
            usuarioId: params.usuarioId ?? null,
            productoId: params.productoId ?? null,
            tipo: params.tipo,
            categoria: params.categoria,
            modelo: params.modelo,
            cantidad,
            usoBonus: false,
            costoEstimadoUsd: 0,
            exitoso: false,
            errorDetalle: params.errorDetalle ? String(params.errorDetalle).slice(0, 300) : null,
          },
        });
        return;
      }

      const rango = this.rangoMes();
      const cuota = await this.asegurarCuotaEmpresa(params.empresaId);
      const campoBonus = params.categoria === 'IMAGEN' ? 'bonusImagenes' : 'bonusTextos';
      const limiteBase =
        params.categoria === 'IMAGEN' ? cuota.limiteImagenesMes : cuota.limiteTextosMes;

      const agg = await this.prisma.consumoIa.aggregate({
        where: {
          empresaId: params.empresaId,
          categoria: params.categoria,
          exitoso: true,
          usoBonus: false,
          createdAt: { gte: rango.inicio, lt: rango.fin },
        },
        _sum: { cantidad: true },
      });

      const usadasMes = Number(agg._sum?.cantidad || 0);
      let usoBonus = false;

      if (usadasMes >= limiteBase) {
        const dec = await this.prisma.cuotaIaEmpresa.updateMany({
          where: {
            empresaId: params.empresaId,
            [campoBonus]: { gte: cantidad },
          },
          data: {
            [campoBonus]: { decrement: cantidad },
          },
        });
        if (dec.count > 0) {
          usoBonus = true;
        }
      }

      const costoUnitario =
        params.categoria === 'IMAGEN'
          ? COSTO_IMAGEN_USD
          : this.gemini.estadoClaves.claveTextoSeparada
          ? 0
          : COSTO_TEXTO_USD;

      await this.prisma.consumoIa.create({
        data: {
          empresaId: params.empresaId,
          usuarioId: params.usuarioId ?? null,
          productoId: params.productoId ?? null,
          tipo: params.tipo,
          categoria: params.categoria,
          modelo: params.modelo,
          cantidad,
          usoBonus,
          costoEstimadoUsd: Number((costoUnitario * cantidad).toFixed(6)),
          exitoso: true,
        },
      });
    } catch (err: any) {
      this.logger.error(
        `Error registrando ConsumoIa (empresaId=${params.empresaId}, tipo=${params.tipo}): ${err?.message || err}`,
      );
    }
  }

  async listarConsumoEmpresas(mesParam?: string) {
    const rango = this.rangoMes(mesParam);
    const [empresas, grupos] = await Promise.all([
      this.prisma.empresa.findMany({
        select: {
          id: true,
          nombre: true,
          nombreComercial: true,
          cuotaIa: true,
          clienteManager: {
            select: {
              estado: true,
              planBase: { select: { nombre: true } },
            },
          },
        },
        orderBy: { id: 'asc' },
      }),
      this.prisma.consumoIa.groupBy({
        by: ['empresaId', 'categoria', 'usoBonus'],
        where: {
          exitoso: true,
          createdAt: { gte: rango.inicio, lt: rango.fin },
        },
        _sum: {
          cantidad: true,
          costoEstimadoUsd: true,
        },
      }),
    ]);

    const mapaConsumo = new Map<
      number,
      { imgBase: number; imgBonus: number; txtBase: number; txtBonus: number; costoUsd: number }
    >();

    for (const g of grupos) {
      const actual = mapaConsumo.get(g.empresaId) || {
        imgBase: 0,
        imgBonus: 0,
        txtBase: 0,
        txtBonus: 0,
        costoUsd: 0,
      };
      const cant = Number(g._sum?.cantidad || 0);
      actual.costoUsd += Number(g._sum?.costoEstimadoUsd || 0);
      if (g.categoria === 'IMAGEN') {
        if (g.usoBonus) actual.imgBonus += cant;
        else actual.imgBase += cant;
      } else if (g.categoria === 'TEXTO') {
        if (g.usoBonus) actual.txtBonus += cant;
        else actual.txtBase += cant;
      }
      mapaConsumo.set(g.empresaId, actual);
    }

    let totalImagenes = 0;
    let totalTextos = 0;
    let costoTotalUsd = 0;

    const items = empresas.map((emp) => {
      const planNombre = emp.clienteManager?.planBase?.nombre || null;
      const defaults = this.cuposPorNombrePlan(planNombre);
      const limiteImg = emp.cuotaIa?.limiteImagenesMes ?? defaults.limiteImagenesMes;
      const limiteTxt = emp.cuotaIa?.limiteTextosMes ?? defaults.limiteTextosMes;
      const bonusImg = emp.cuotaIa?.bonusImagenes ?? 0;
      const bonusTxt = emp.cuotaIa?.bonusTextos ?? 0;
      const iaActiva = emp.cuotaIa?.iaActiva ?? true;

      const c = mapaConsumo.get(emp.id) || {
        imgBase: 0,
        imgBonus: 0,
        txtBase: 0,
        txtBonus: 0,
        costoUsd: 0,
      };

      const imagenes = this.armarBloqueResumen(limiteImg, bonusImg, c.imgBase, c.imgBonus);
      const textos = this.armarBloqueResumen(limiteTxt, bonusTxt, c.txtBase, c.txtBonus);

      totalImagenes += imagenes.totalMes;
      totalTextos += textos.totalMes;
      costoTotalUsd += c.costoUsd;

      return {
        empresaId: emp.id,
        nombre: emp.nombre?.trim() || emp.nombreComercial?.trim() || `Empresa ${emp.id}`,
        plan: planNombre || 'Sin plan',
        estadoCliente: emp.clienteManager?.estado || 'SIN_VINCULO',
        iaActiva,
        notas: emp.cuotaIa?.notas || null,
        imagenes,
        textos,
        costoEstimadoMesUsd: Number(c.costoUsd.toFixed(4)),
        costoEstimadoMesCop: Math.round(c.costoUsd * this.trmRefCop),
      };
    });

    return {
      periodo: rango.periodo,
      claveTextoSeparada: this.gemini.estadoClaves.claveTextoSeparada,
      trmReferenciaCop: this.trmRefCop,
      totales: {
        totalImagenes,
        totalTextos,
        costoEstimadoTotalUsd: Number(costoTotalUsd.toFixed(4)),
        costoEstimadoTotalCop: Math.round(costoTotalUsd * this.trmRefCop),
      },
      empresas: items,
    };
  }

  async actualizarCuotaEmpresa(empresaId: number, dto: ActualizarCuotaIaDto) {
    const empresa = await this.prisma.empresa.findUnique({
      where: { id: empresaId },
      select: { id: true },
    });
    if (!empresa) {
      throw new NotFoundException(`Empresa #${empresaId} no encontrada`);
    }

    await this.asegurarCuotaEmpresa(empresaId);

    const data: Record<string, any> = {};
    if (dto.limiteImagenesMes !== undefined) data.limiteImagenesMes = dto.limiteImagenesMes;
    if (dto.limiteTextosMes !== undefined) data.limiteTextosMes = dto.limiteTextosMes;
    if (dto.iaActiva !== undefined) data.iaActiva = dto.iaActiva;
    if (dto.notas !== undefined) data.notas = dto.notas;

    if (dto.agregarBonusImagenes && dto.agregarBonusImagenes > 0) {
      data.bonusImagenes = { increment: dto.agregarBonusImagenes };
    } else if (dto.bonusImagenes !== undefined) {
      data.bonusImagenes = dto.bonusImagenes;
    }

    if (dto.agregarBonusTextos && dto.agregarBonusTextos > 0) {
      data.bonusTextos = { increment: dto.agregarBonusTextos };
    } else if (dto.bonusTextos !== undefined) {
      data.bonusTextos = dto.bonusTextos;
    }

    if (Object.keys(data).length > 0) {
      await this.prisma.cuotaIaEmpresa.update({
        where: { empresaId },
        data,
      });
    }

    return this.obtenerResumenEmpresa(empresaId, true);
  }
}
