import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
  OnModuleInit,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ComprobantesService } from '../contabilidad/comprobantes/comprobantes.service';
import { AuditoriaErpService } from '../auditoria-erp/auditoria-erp.service';
import {
  getColombiaDateParts,
  getFechaColombiaISO,
  parseInicioDiaColombia,
  parseFinDiaColombia,
} from '../common/utils/timezone.util';
import {
  DEFAULT_PARAMETRO_NOMINA,
  CONCEPTOS_NOMINA_SEED,
  RRHH_ENSURE_TABLES_DDL,
} from './rrhh-defaults.data';
import {
  UpdateParametroNominaDto,
  CreateConceptoNominaDto,
  UpdateConceptoNominaDto,
  CreateEmpleadoDto,
  UpdateEmpleadoDto,
  CreateNovedadNominaDto,
  CreatePrestamoEmpleadoDto,
  UpdatePrestamoEmpleadoDto,
  CreateNominaPeriodoDto,
  AprobarNominaDto,
  PagarNominaDto,
  AnularNominaDto,
  CreatePrestacionDto,
  PagarPrestacionDto,
} from './dto/rrhh.dto';

const MESES_ES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
];

function roundCOP(val: number): number {
  return Math.round(Number(val || 0));
}

function diasComerciales360(inicio: Date, fin: Date): number {
  const y1 = inicio.getUTCFullYear();
  const m1 = inicio.getUTCMonth() + 1;
  const d1 = Math.min(inicio.getUTCDate(), 30);
  const y2 = fin.getUTCFullYear();
  const m2 = fin.getUTCMonth() + 1;
  const d2 = Math.min(fin.getUTCDate(), 30);
  const dias = (y2 - y1) * 360 + (m2 - m1) * 30 + (d2 - d1) + 1;
  return Math.max(1, dias);
}

@Injectable()
export class RrhhService implements OnModuleInit {
  private readonly logger = new Logger(RrhhService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly comprobantes: ComprobantesService,
    private readonly auditoria: AuditoriaErpService,
  ) {}

  async onModuleInit() {
    await this.ensureTables();
  }

  async ensureTables() {
    for (const sql of RRHH_ENSURE_TABLES_DDL) {
      try {
        await this.prisma.$executeRawUnsafe(sql);
      } catch (err: any) {
        this.logger.warn(`Advertencia asegurando esquema RRHH: ${err?.message || err}`);
      }
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // 0. SEED PEREZOSO POR EMPRESA (100% AISLADO POR empresaId)
  // ═══════════════════════════════════════════════════════════════════════════

  async ensureParametroAnio(empresaId: number, anio?: number) {
    const year = anio || getColombiaDateParts().year;
    let param = await this.prisma.parametroNomina.findUnique({
      where: { empresaId_anio: { empresaId, anio: year } },
    });
    if (!param) {
      // Si existe parámetro del año anterior, clonarlo como base
      const anterior = await this.prisma.parametroNomina.findFirst({
        where: { empresaId },
        orderBy: { anio: 'desc' },
      });
      if (anterior) {
        const { id: _id, anio: _a, createdAt: _c, updatedAt: _u, empresaId: _e, ...rest } = anterior as any;
        param = await this.prisma.parametroNomina.create({
          data: { empresaId, anio: year, ...rest },
        });
      } else {
        param = await this.prisma.parametroNomina.create({
          data: { empresaId, anio: year, ...DEFAULT_PARAMETRO_NOMINA },
        });
      }
    }
    return param;
  }

  async ensureConceptosSeed(empresaId: number) {
    const existentes = await this.prisma.conceptoNomina.count({ where: { empresaId } });
    if (existentes === 0) {
      await this.prisma.conceptoNomina.createMany({
        data: CONCEPTOS_NOMINA_SEED.map((c) => ({
          empresaId,
          codigo: c.codigo,
          nombre: c.nombre,
          tipo: c.tipo,
          categoria: c.categoria,
          esSalarial: c.esSalarial,
          aplicaSeguridadSocial: c.aplicaSeguridadSocial,
          factorHora: c.factorHora ?? null,
          cuentaPucCodigo: c.cuentaPucCodigo ?? null,
          codigoDian: c.codigoDian ?? null,
          esSistema: c.esSistema,
          activo: true,
        })),
        skipDuplicates: true,
      });
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // 1. DASHBOARD RRHH
  // ═══════════════════════════════════════════════════════════════════════════

  async getDashboard(empresaId: number) {
    const now = getColombiaDateParts();
    await this.ensureParametroAnio(empresaId, now.year);
    await this.ensureConceptosSeed(empresaId);

    const [
      empleadosActivos,
      empleadosTotal,
      nominasRecientes,
      novedadesPendientes,
      prestamosActivos,
      prestacionesRecientes,
      parametroActual,
    ] = await Promise.all([
      this.prisma.empleado.findMany({
        where: { empresaId, estado: 'ACTIVO' },
        include: {
          tercero: { select: { id: true, nombre: true, numeroDocumento: true, email: true, celular: true } },
          sucursal: { select: { id: true, nombre: true } },
        },
      }),
      this.prisma.empleado.count({ where: { empresaId } }),
      this.prisma.nominaPeriodo.findMany({
        where: { empresaId },
        orderBy: [{ anio: 'desc' }, { mes: 'desc' }, { id: 'desc' }],
        take: 6,
        include: {
          comprobante: { select: { id: true, numero: true } },
          egreso: { select: { id: true, numero: true } },
        },
      }),
      this.prisma.novedadNomina.count({ where: { empresaId, estado: 'PENDIENTE' } }),
      this.prisma.prestamoEmpleado.findMany({
        where: { empresaId, estado: 'ACTIVO' },
        select: { id: true, saldoPendiente: true, empleadoId: true },
      }),
      this.prisma.prestacionLiquidacion.findMany({
        where: { empresaId },
        orderBy: { createdAt: 'desc' },
        take: 5,
        include: {
          empleado: { include: { tercero: { select: { nombre: true, numeroDocumento: true } } } },
        },
      }),
      this.ensureParametroAnio(empresaId, now.year),
    ]);

    const nominaMensualEstimada = empleadosActivos.reduce((acc, e) => acc + Number(e.salarioBase || 0), 0);
    const saldoPrestamos = prestamosActivos.reduce((acc, p) => acc + Number(p.saldoPendiente || 0), 0);

    // Contratos por vencer en los próximos 45 días
    const hoyDate = parseInicioDiaColombia(getFechaColombiaISO());
    const limite45 = new Date(hoyDate.getTime() + 45 * 24 * 60 * 60 * 1000);
    const contratosPorVencer = empleadosActivos
      .filter((e) => e.fechaFinContrato && e.fechaFinContrato >= hoyDate && e.fechaFinContrato <= limite45)
      .map((e) => ({
        id: e.id,
        codigo: e.codigo,
        nombre: e.tercero?.nombre || '',
        cargo: e.cargo,
        fechaFinContrato: e.fechaFinContrato,
      }));

    // Cumpleaños del mes actual
    const cumpleanosMes = empleadosActivos
      .filter((e) => e.fechaNacimiento && (e.fechaNacimiento.getUTCMonth() + 1) === now.month)
      .map((e) => ({
        id: e.id,
        nombre: e.tercero?.nombre || '',
        cargo: e.cargo,
        dia: e.fechaNacimiento!.getUTCDate(),
      }))
      .sort((a, b) => a.dia - b.dia);

    const ultimaNomina = nominasRecientes.find((n) => n.estado !== 'ANULADA') || null;
    const nominasBorrador = nominasRecientes.filter((n) => n.estado === 'BORRADOR').length;

    return {
      kpis: {
        empleadosActivos: empleadosActivos.length,
        empleadosTotal,
        nominaMensualBase: roundCOP(nominaMensualEstimada),
        costoUltimaNomina: ultimaNomina ? Number(ultimaNomina.costoTotalEmpresa) : 0,
        netoUltimaNomina: ultimaNomina ? Number(ultimaNomina.totalNeto) : 0,
        novedadesPendientes,
        prestamosActivosCount: prestamosActivos.length,
        saldoPrestamos: roundCOP(saldoPrestamos),
        nominasBorrador,
      },
      parametroActual,
      ultimaNomina,
      nominasRecientes,
      prestacionesRecientes,
      contratosPorVencer,
      cumpleanosMes,
    };
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // 2. PARÁMETROS LEGALES Y CONCEPTOS DE NÓMINA
  // ═══════════════════════════════════════════════════════════════════════════

  async getParametros(empresaId: number, anio?: number) {
    const targetYear = anio || getColombiaDateParts().year;
    await this.ensureParametroAnio(empresaId, targetYear);
    const list = await this.prisma.parametroNomina.findMany({
      where: { empresaId },
      orderBy: { anio: 'desc' },
    });
    const actual = list.find((p) => p.anio === targetYear) || list[0];
    return { actual, anios: list };
  }

  async updateParametro(empresaId: number, anio: number, dto: UpdateParametroNominaDto, usuarioId?: number) {
    const existing = await this.ensureParametroAnio(empresaId, anio);
    const updated = await this.prisma.parametroNomina.update({
      where: { id: existing.id },
      data: { ...dto },
    });

    await this.auditoria.log(empresaId, {
      modulo: 'RRHH',
      accion: 'PARAMETRO_NOMINA_ACTUALIZAR',
      entidad: 'ParametroNomina',
      entidadId: String(updated.id),
      descripcion: `Parámetros legales de nómina ${anio} actualizados (SMMLV: ${updated.smmlv}, Aux. Transp: ${updated.auxilioTransporte})`,
      usuarioId,
    });

    return updated;
  }

  async getConceptos(empresaId: number, tipo?: string) {
    await this.ensureConceptosSeed(empresaId);
    return this.prisma.conceptoNomina.findMany({
      where: {
        empresaId,
        ...(tipo ? { tipo } : {}),
      },
      orderBy: [{ tipo: 'asc' }, { esSistema: 'desc' }, { nombre: 'asc' }],
    });
  }

  async createConcepto(empresaId: number, dto: CreateConceptoNominaDto) {
    const codigo = dto.codigo.trim().toUpperCase().replace(/\s+/g, '_');
    const exists = await this.prisma.conceptoNomina.findUnique({
      where: { empresaId_codigo: { empresaId, codigo } },
    });
    if (exists) throw new ConflictException(`Ya existe un concepto de nómina con código "${codigo}"`);

    return this.prisma.conceptoNomina.create({
      data: {
        empresaId,
        codigo,
        nombre: dto.nombre.trim(),
        tipo: dto.tipo,
        categoria: dto.categoria || 'OTRO',
        esSalarial: dto.esSalarial ?? (dto.tipo === 'DEVENGADO'),
        aplicaSeguridadSocial: dto.aplicaSeguridadSocial ?? (dto.tipo === 'DEVENGADO'),
        factorHora: dto.factorHora ?? null,
        cuentaPucCodigo: dto.cuentaPucCodigo?.trim() || null,
        codigoDian: dto.codigoDian?.trim() || null,
        esSistema: false,
        activo: dto.activo ?? true,
      },
    });
  }

  async updateConcepto(empresaId: number, id: number, dto: UpdateConceptoNominaDto) {
    const c = await this.prisma.conceptoNomina.findFirst({ where: { id, empresaId } });
    if (!c) throw new NotFoundException('Concepto de nómina no encontrado');

    return this.prisma.conceptoNomina.update({
      where: { id: c.id },
      data: {
        ...(dto.nombre !== undefined ? { nombre: dto.nombre.trim() } : {}),
        ...(dto.categoria !== undefined ? { categoria: dto.categoria } : {}),
        ...(dto.esSalarial !== undefined ? { esSalarial: dto.esSalarial } : {}),
        ...(dto.aplicaSeguridadSocial !== undefined ? { aplicaSeguridadSocial: dto.aplicaSeguridadSocial } : {}),
        ...(dto.factorHora !== undefined ? { factorHora: dto.factorHora } : {}),
        ...(dto.cuentaPucCodigo !== undefined ? { cuentaPucCodigo: dto.cuentaPucCodigo?.trim() || null } : {}),
        ...(dto.codigoDian !== undefined ? { codigoDian: dto.codigoDian?.trim() || null } : {}),
        ...(dto.activo !== undefined ? { activo: dto.activo } : {}),
      },
    });
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // 3. EMPLEADOS Y CONTRATOS (VINCULADOS A TERCERO)
  // ═══════════════════════════════════════════════════════════════════════════

  async getTercerosDisponibles(empresaId: number, search?: string) {
    const empleados = await this.prisma.empleado.findMany({
      where: { empresaId },
      select: { terceroId: true },
    });
    const usados = empleados.map((e) => e.terceroId);

    return this.prisma.tercero.findMany({
      where: {
        empresaId,
        activo: true,
        ...(usados.length > 0 ? { id: { notIn: usados } } : {}),
        ...(search?.trim()
          ? {
              OR: [
                { nombre: { contains: search.trim(), mode: 'insensitive' } },
                { numeroDocumento: { contains: search.trim(), mode: 'insensitive' } },
                { email: { contains: search.trim(), mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      select: {
        id: true,
        tipoDocumento: true,
        numeroDocumento: true,
        nombre: true,
        email: true,
        telefono: true,
        celular: true,
        direccion: true,
        municipio: true,
        esColaborador: true,
        esVendedor: true,
      },
      orderBy: [{ esColaborador: 'desc' }, { esVendedor: 'desc' }, { nombre: 'asc' }],
      take: 60,
    });
  }

  async getEmpleados(empresaId: number, params?: { estado?: string; search?: string; sucursalId?: number }) {
    const where: any = { empresaId };
    if (params?.estado && params.estado !== 'TODOS') {
      where.estado = params.estado;
    }
    if (params?.sucursalId) {
      where.sucursalId = Number(params.sucursalId);
    }
    if (params?.search?.trim()) {
      const q = params.search.trim();
      where.OR = [
        { codigo: { contains: q, mode: 'insensitive' } },
        { cargo: { contains: q, mode: 'insensitive' } },
        { area: { contains: q, mode: 'insensitive' } },
        { tercero: { nombre: { contains: q, mode: 'insensitive' } } },
        { tercero: { numeroDocumento: { contains: q, mode: 'insensitive' } } },
      ];
    }

    return this.prisma.empleado.findMany({
      where,
      include: {
        tercero: true,
        sucursal: { select: { id: true, codigo: true, nombre: true } },
        _count: {
          select: {
            prestamos: { where: { estado: 'ACTIVO' } },
            novedades: { where: { estado: 'PENDIENTE' } },
          },
        },
      },
      orderBy: [{ estado: 'asc' }, { codigo: 'asc' }],
    });
  }

  async getEmpleadoById(empresaId: number, id: number) {
    const emp = await this.prisma.empleado.findFirst({
      where: { id, empresaId },
      include: {
        tercero: true,
        sucursal: true,
        prestamos: { orderBy: { createdAt: 'desc' }, take: 10 },
        novedades: {
          include: { concepto: { select: { codigo: true, nombre: true, tipo: true } } },
          orderBy: { fecha: 'desc' },
          take: 15,
        },
      },
    });
    if (!emp) throw new NotFoundException('Empleado no encontrado');
    return emp;
  }

  private async generarCodigoEmpleado(empresaId: number): Promise<string> {
    const count = await this.prisma.empleado.count({ where: { empresaId } });
    let seq = count + 1;
    for (let i = 0; i < 50; i++) {
      const candidate = `EMP-${String(seq).padStart(3, '0')}`;
      const exists = await this.prisma.empleado.findUnique({
        where: { empresaId_codigo: { empresaId, codigo: candidate } },
      });
      if (!exists) return candidate;
      seq++;
    }
    return `EMP-${Date.now()}`;
  }

  async createEmpleado(empresaId: number, dto: CreateEmpleadoDto, usuarioId?: number) {
    let terceroId: number;

    if (dto.terceroId) {
      terceroId = dto.terceroId;
      const tercero = await this.prisma.tercero.findFirst({ where: { id: terceroId, empresaId } });
      if (!tercero) throw new NotFoundException('El tercero seleccionado no existe en esta empresa');

      const already = await this.prisma.empleado.findUnique({ where: { terceroId } });
      if (already) throw new ConflictException('Este tercero ya está registrado como empleado');

      // Asegurar bandera esColaborador = true y sincronizar datos si fueron enviados
      await this.prisma.tercero.update({
        where: { id: terceroId },
        data: {
          esColaborador: true,
          ...(dto.nombre ? { nombre: dto.nombre.trim() } : {}),
          ...(dto.email !== undefined ? { email: dto.email?.trim() || null } : {}),
          ...(dto.telefono !== undefined ? { telefono: dto.telefono?.trim() || null } : {}),
          ...(dto.celular !== undefined ? { celular: dto.celular?.trim() || null } : {}),
          ...(dto.direccion !== undefined ? { direccion: dto.direccion?.trim() || null } : {}),
          ...(dto.municipio !== undefined ? { municipio: dto.municipio?.trim() || null } : {}),
          ...(dto.departamento !== undefined ? { departamento: dto.departamento?.trim() || null } : {}),
        },
      });
    } else {
      if (!dto.numeroDocumento?.trim() || !dto.nombre?.trim()) {
        throw new BadRequestException('Debe ingresar número de documento y nombre completo, o vincular un tercero existente.');
      }
      const tipoDoc = (dto.tipoDocumento || 'CC').trim().toUpperCase();
      const numDoc = dto.numeroDocumento.trim();

      // Si el tercero ya existe con esa cédula en esta empresa, reutilizarlo si no es ya empleado
      const existente = await this.prisma.tercero.findUnique({
        where: {
          empresaId_tipoDocumento_numeroDocumento: {
            empresaId,
            tipoDocumento: tipoDoc,
            numeroDocumento: numDoc,
          },
        },
      });

      if (existente) {
        const already = await this.prisma.empleado.findUnique({ where: { terceroId: existente.id } });
        if (already) {
          throw new ConflictException(`Ya existe un empleado con ${tipoDoc} ${numDoc} (${already.codigo})`);
        }
        await this.prisma.tercero.update({
          where: { id: existente.id },
          data: {
            esColaborador: true,
            nombre: dto.nombre.trim(),
            email: dto.email?.trim() || existente.email,
            telefono: dto.telefono?.trim() || existente.telefono,
            celular: dto.celular?.trim() || existente.celular,
            direccion: dto.direccion?.trim() || existente.direccion,
            municipio: dto.municipio?.trim() || existente.municipio,
            departamento: dto.departamento?.trim() || existente.departamento,
          },
        });
        terceroId = existente.id;
      } else {
        const nuevoTercero = await this.prisma.tercero.create({
          data: {
            empresaId,
            tipoPersona: 'NATURAL',
            tipoDocumento: tipoDoc,
            numeroDocumento: numDoc,
            nombre: dto.nombre.trim(),
            email: dto.email?.trim() || null,
            telefono: dto.telefono?.trim() || null,
            celular: dto.celular?.trim() || null,
            direccion: dto.direccion?.trim() || null,
            municipio: dto.municipio?.trim() || null,
            departamento: dto.departamento?.trim() || null,
            esColaborador: true,
            regimenFiscal: '49',
            responsabilidades: ['R-99-PN'],
          },
        });
        terceroId = nuevoTercero.id;
      }
    }

    const codigo = dto.codigo?.trim()
      ? dto.codigo.trim().toUpperCase()
      : await this.generarCodigoEmpleado(empresaId);

    const dupCode = await this.prisma.empleado.findUnique({
      where: { empresaId_codigo: { empresaId, codigo } },
    });
    if (dupCode) throw new ConflictException(`El código de empleado "${codigo}" ya está en uso`);

    if (dto.sucursalId) {
      const suc = await this.prisma.sucursal.findFirst({ where: { id: dto.sucursalId, empresaId } });
      if (!suc) throw new NotFoundException('La sucursal seleccionada no pertenece a esta empresa');
    }

    const emp = await this.prisma.empleado.create({
      data: {
        empresaId,
        terceroId,
        sucursalId: dto.sucursalId || null,
        codigo,
        cargo: dto.cargo.trim(),
        area: dto.area?.trim() || null,
        centroCosto: dto.centroCosto || 'ADMIN',
        tipoContrato: dto.tipoContrato || 'INDEFINIDO',
        tipoSalario: dto.tipoSalario || 'ORDINARIO',
        salarioBase: Number(dto.salarioBase),
        aplicaAuxTransporte: dto.aplicaAuxTransporte ?? true,
        frecuenciaPago: dto.frecuenciaPago || 'QUINCENAL',
        fechaIngreso: parseInicioDiaColombia(dto.fechaIngreso),
        fechaFinContrato: dto.fechaFinContrato ? parseInicioDiaColombia(dto.fechaFinContrato) : null,
        fechaRetiro: dto.fechaRetiro ? parseInicioDiaColombia(dto.fechaRetiro) : null,
        motivoRetiro: dto.motivoRetiro?.trim() || null,
        fechaNacimiento: dto.fechaNacimiento ? parseInicioDiaColombia(dto.fechaNacimiento) : null,
        riesgoArl: dto.riesgoArl ?? 1,
        eps: dto.eps?.trim() || null,
        fondoPension: dto.fondoPension?.trim() || null,
        fondoCesantias: dto.fondoCesantias?.trim() || null,
        arl: dto.arl?.trim() || null,
        cajaCompensacion: dto.cajaCompensacion?.trim() || null,
        banco: dto.banco?.trim() || null,
        tipoCuenta: dto.tipoCuenta?.trim() || null,
        numeroCuenta: dto.numeroCuenta?.trim() || null,
        medioPago: dto.medioPago || 'TRANSFERENCIA',
        tipoTrabajadorDian: dto.tipoTrabajadorDian || '01',
        subtipoTrabajadorDian: dto.subtipoTrabajadorDian || '00',
        altoRiesgoPension: dto.altoRiesgoPension ?? false,
        estado: dto.estado || 'ACTIVO',
        observaciones: dto.observaciones?.trim() || null,
      },
      include: {
        tercero: true,
        sucursal: { select: { id: true, codigo: true, nombre: true } },
      },
    });

    await this.auditoria.log(empresaId, {
      modulo: 'RRHH',
      accion: 'EMPLEADO_CREAR',
      entidad: 'Empleado',
      entidadId: String(emp.id),
      descripcion: `Empleado ${emp.codigo} (${emp.tercero.nombre}) creado con cargo ${emp.cargo}`,
      usuarioId,
    });

    return emp;
  }

  async updateEmpleado(empresaId: number, id: number, dto: UpdateEmpleadoDto, usuarioId?: number) {
    const emp = await this.prisma.empleado.findFirst({
      where: { id, empresaId },
      include: { tercero: true },
    });
    if (!emp) throw new NotFoundException('Empleado no encontrado');

    // Sincronizar cambios personales en Tercero si se enviaron
    const terceroPatch: any = {};
    if (dto.nombre !== undefined) terceroPatch.nombre = dto.nombre.trim();
    if (dto.email !== undefined) terceroPatch.email = dto.email?.trim() || null;
    if (dto.telefono !== undefined) terceroPatch.telefono = dto.telefono?.trim() || null;
    if (dto.celular !== undefined) terceroPatch.celular = dto.celular?.trim() || null;
    if (dto.direccion !== undefined) terceroPatch.direccion = dto.direccion?.trim() || null;
    if (dto.municipio !== undefined) terceroPatch.municipio = dto.municipio?.trim() || null;
    if (dto.departamento !== undefined) terceroPatch.departamento = dto.departamento?.trim() || null;

    if (Object.keys(terceroPatch).length > 0) {
      await this.prisma.tercero.update({
        where: { id: emp.terceroId },
        data: terceroPatch,
      });
    }

    if (dto.sucursalId) {
      const suc = await this.prisma.sucursal.findFirst({ where: { id: dto.sucursalId, empresaId } });
      if (!suc) throw new NotFoundException('La sucursal seleccionada no pertenece a esta empresa');
    }

    const updated = await this.prisma.empleado.update({
      where: { id: emp.id },
      data: {
        ...(dto.codigo !== undefined ? { codigo: dto.codigo.trim().toUpperCase() } : {}),
        ...(dto.sucursalId !== undefined ? { sucursalId: dto.sucursalId || null } : {}),
        ...(dto.cargo !== undefined ? { cargo: dto.cargo.trim() } : {}),
        ...(dto.area !== undefined ? { area: dto.area?.trim() || null } : {}),
        ...(dto.centroCosto !== undefined ? { centroCosto: dto.centroCosto } : {}),
        ...(dto.tipoContrato !== undefined ? { tipoContrato: dto.tipoContrato } : {}),
        ...(dto.tipoSalario !== undefined ? { tipoSalario: dto.tipoSalario } : {}),
        ...(dto.salarioBase !== undefined ? { salarioBase: Number(dto.salarioBase) } : {}),
        ...(dto.aplicaAuxTransporte !== undefined ? { aplicaAuxTransporte: dto.aplicaAuxTransporte } : {}),
        ...(dto.frecuenciaPago !== undefined ? { frecuenciaPago: dto.frecuenciaPago } : {}),
        ...(dto.fechaIngreso !== undefined ? { fechaIngreso: parseInicioDiaColombia(dto.fechaIngreso) } : {}),
        ...(dto.fechaFinContrato !== undefined
          ? { fechaFinContrato: dto.fechaFinContrato ? parseInicioDiaColombia(dto.fechaFinContrato) : null }
          : {}),
        ...(dto.fechaRetiro !== undefined
          ? { fechaRetiro: dto.fechaRetiro ? parseInicioDiaColombia(dto.fechaRetiro) : null }
          : {}),
        ...(dto.motivoRetiro !== undefined ? { motivoRetiro: dto.motivoRetiro?.trim() || null } : {}),
        ...(dto.fechaNacimiento !== undefined
          ? { fechaNacimiento: dto.fechaNacimiento ? parseInicioDiaColombia(dto.fechaNacimiento) : null }
          : {}),
        ...(dto.riesgoArl !== undefined ? { riesgoArl: dto.riesgoArl } : {}),
        ...(dto.eps !== undefined ? { eps: dto.eps?.trim() || null } : {}),
        ...(dto.fondoPension !== undefined ? { fondoPension: dto.fondoPension?.trim() || null } : {}),
        ...(dto.fondoCesantias !== undefined ? { fondoCesantias: dto.fondoCesantias?.trim() || null } : {}),
        ...(dto.arl !== undefined ? { arl: dto.arl?.trim() || null } : {}),
        ...(dto.cajaCompensacion !== undefined ? { cajaCompensacion: dto.cajaCompensacion?.trim() || null } : {}),
        ...(dto.banco !== undefined ? { banco: dto.banco?.trim() || null } : {}),
        ...(dto.tipoCuenta !== undefined ? { tipoCuenta: dto.tipoCuenta?.trim() || null } : {}),
        ...(dto.numeroCuenta !== undefined ? { numeroCuenta: dto.numeroCuenta?.trim() || null } : {}),
        ...(dto.medioPago !== undefined ? { medioPago: dto.medioPago } : {}),
        ...(dto.tipoTrabajadorDian !== undefined ? { tipoTrabajadorDian: dto.tipoTrabajadorDian } : {}),
        ...(dto.subtipoTrabajadorDian !== undefined ? { subtipoTrabajadorDian: dto.subtipoTrabajadorDian } : {}),
        ...(dto.altoRiesgoPension !== undefined ? { altoRiesgoPension: dto.altoRiesgoPension } : {}),
        ...(dto.estado !== undefined ? { estado: dto.estado } : {}),
        ...(dto.observaciones !== undefined ? { observaciones: dto.observaciones?.trim() || null } : {}),
      },
      include: {
        tercero: true,
        sucursal: { select: { id: true, codigo: true, nombre: true } },
      },
    });

    await this.auditoria.log(empresaId, {
      modulo: 'RRHH',
      accion: 'EMPLEADO_ACTUALIZAR',
      entidad: 'Empleado',
      entidadId: String(updated.id),
      descripcion: `Ficha laboral de ${updated.tercero.nombre} (${updated.codigo}) actualizada`,
      usuarioId,
    });

    return updated;
  }

  async deleteEmpleado(empresaId: number, id: number, usuarioId?: number) {
    const emp = await this.prisma.empleado.findFirst({
      where: { id, empresaId },
      include: {
        tercero: { select: { nombre: true } },
        _count: { select: { nominas: true, prestaciones: true } },
      },
    });
    if (!emp) throw new NotFoundException('Empleado no encontrado');

    if (emp._count.nominas > 0 || emp._count.prestaciones > 0) {
      // Si ya tiene historial de nómina, solo marcar como INACTIVO/RETIRADO para preservar integridad
      const updated = await this.prisma.empleado.update({
        where: { id: emp.id },
        data: { estado: 'RETIRADO', fechaRetiro: emp.fechaRetiro || new Date() },
      });
      return {
        softDeleted: true,
        message: 'El empleado tiene histórico de nóminas; su estado fue cambiado a RETIRADO.',
        empleado: updated,
      };
    }

    await this.prisma.empleado.delete({ where: { id: emp.id } });
    await this.auditoria.log(empresaId, {
      modulo: 'RRHH',
      accion: 'EMPLEADO_ELIMINAR',
      entidad: 'Empleado',
      entidadId: String(emp.id),
      descripcion: `Empleado ${emp.codigo} (${emp.tercero.nombre}) eliminado sin histórico`,
      usuarioId,
    });
    return { softDeleted: false, message: 'Empleado eliminado correctamente' };
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // 4. NOVEDADES DE NÓMINA Y PRÉSTAMOS A EMPLEADOS
  // ═══════════════════════════════════════════════════════════════════════════

  async getNovedades(empresaId: number, params?: { estado?: string; empleadoId?: number; periodoId?: number }) {
    return this.prisma.novedadNomina.findMany({
      where: {
        empresaId,
        ...(params?.estado && params.estado !== 'TODAS' ? { estado: params.estado } : {}),
        ...(params?.empleadoId ? { empleadoId: Number(params.empleadoId) } : {}),
        ...(params?.periodoId ? { periodoId: Number(params.periodoId) } : {}),
      },
      include: {
        empleado: {
          include: { tercero: { select: { id: true, nombre: true, numeroDocumento: true } } },
        },
        concepto: true,
        periodo: { select: { id: true, numero: true, nombre: true, estado: true } },
      },
      orderBy: [{ fecha: 'desc' }, { id: 'desc' }],
    });
  }

  async createNovedad(empresaId: number, dto: CreateNovedadNominaDto, usuarioId?: number) {
    const [emp, concepto] = await Promise.all([
      this.prisma.empleado.findFirst({ where: { id: dto.empleadoId, empresaId } }),
      this.prisma.conceptoNomina.findFirst({ where: { id: dto.conceptoId, empresaId, activo: true } }),
    ]);
    if (!emp) throw new NotFoundException('Empleado no encontrado');
    if (!concepto) throw new NotFoundException('Concepto de nómina no encontrado o inactivo');

    const fecha = parseInicioDiaColombia(dto.fecha);
    const param = await this.ensureParametroAnio(empresaId, fecha.getUTCFullYear());
    const salarioMensual = Number(emp.salarioBase);
    const valorHoraOrdinaria = salarioMensual / (param.horasMesLegal || 220);
    const valorDia = salarioMensual / 30;
    const cantidad = Number(dto.cantidad || 1);

    let valorUnitario = dto.valorUnitario !== undefined ? Number(dto.valorUnitario) : 0;
    let valorTotal = dto.valorTotal !== undefined ? Number(dto.valorTotal) : 0;

    // Cálculo automático inteligente cuando el usuario no digita valor manual
    if (valorTotal <= 0) {
      if (valorUnitario > 0) {
        valorTotal = roundCOP(valorUnitario * cantidad);
      } else if (concepto.factorHora && Number(concepto.factorHora) > 0) {
        valorUnitario = roundCOP(valorHoraOrdinaria * Number(concepto.factorHora));
        valorTotal = roundCOP(valorHoraOrdinaria * Number(concepto.factorHora) * cantidad);
      } else if (concepto.codigo === 'INCAP_EPS') {
        // Incapacidad EPS: 66.67% del salario diario con piso de 1 SMMLV diario
        const diarioMin = Number(param.smmlv) / 30;
        const diarioIncap = Math.max(valorDia * 0.6667, diarioMin);
        valorUnitario = roundCOP(diarioIncap);
        valorTotal = roundCOP(diarioIncap * cantidad);
      } else if (concepto.codigo === 'LIC_NOREM') {
        valorUnitario = roundCOP(valorDia);
        valorTotal = roundCOP(valorDia * cantidad);
      } else if (concepto.codigo === 'LIC_REM') {
        valorUnitario = roundCOP(valorDia);
        valorTotal = roundCOP(valorDia * cantidad);
      } else {
        throw new BadRequestException('Debe indicar el valor unitario o valor total para este concepto.');
      }
    } else if (valorUnitario <= 0 && cantidad > 0) {
      valorUnitario = roundCOP(valorTotal / cantidad);
    }

    if (dto.periodoId) {
      const p = await this.prisma.nominaPeriodo.findFirst({ where: { id: dto.periodoId, empresaId } });
      if (!p) throw new NotFoundException('Período de nómina no encontrado');
      if (p.estado !== 'BORRADOR') {
        throw new BadRequestException('Solo se pueden asociar novedades a una nómina en estado BORRADOR.');
      }
    }

    return this.prisma.novedadNomina.create({
      data: {
        empresaId,
        empleadoId: emp.id,
        conceptoId: concepto.id,
        periodoId: dto.periodoId || null,
        fecha,
        cantidad,
        valorUnitario,
        valorTotal: roundCOP(valorTotal),
        observacion: dto.observacion?.trim() || null,
        estado: 'PENDIENTE',
        usuarioId,
      },
      include: {
        empleado: { include: { tercero: { select: { nombre: true, numeroDocumento: true } } } },
        concepto: true,
      },
    });
  }

  async deleteNovedad(empresaId: number, id: number) {
    const nov = await this.prisma.novedadNomina.findFirst({
      where: { id, empresaId },
      include: { periodo: { select: { estado: true } } },
    });
    if (!nov) throw new NotFoundException('Novedad no encontrada');
    if (nov.estado === 'APLICADA' && nov.periodo && nov.periodo.estado !== 'BORRADOR') {
      throw new BadRequestException('No se puede eliminar una novedad ya aplicada en una nómina aprobada o pagada.');
    }
    await this.prisma.novedadNomina.delete({ where: { id: nov.id } });
    return { ok: true };
  }

  async getPrestamos(empresaId: number, params?: { estado?: string; empleadoId?: number }) {
    return this.prisma.prestamoEmpleado.findMany({
      where: {
        empresaId,
        ...(params?.estado && params.estado !== 'TODOS' ? { estado: params.estado } : {}),
        ...(params?.empleadoId ? { empleadoId: Number(params.empleadoId) } : {}),
      },
      include: {
        empleado: { include: { tercero: { select: { id: true, nombre: true, numeroDocumento: true } } } },
      },
      orderBy: [{ estado: 'asc' }, { createdAt: 'desc' }],
    });
  }

  async createPrestamo(empresaId: number, dto: CreatePrestamoEmpleadoDto, usuarioId?: number) {
    const emp = await this.prisma.empleado.findFirst({ where: { id: dto.empleadoId, empresaId } });
    if (!emp) throw new NotFoundException('Empleado no encontrado');

    const monto = roundCOP(dto.montoTotal);
    const cuotas = Math.max(1, Number(dto.cuotasTotales || 1));
    const valorCuota = dto.valorCuota ? roundCOP(dto.valorCuota) : roundCOP(monto / cuotas);

    return this.prisma.prestamoEmpleado.create({
      data: {
        empresaId,
        empleadoId: emp.id,
        fechaDesembolso: parseInicioDiaColombia(dto.fechaDesembolso),
        concepto: dto.concepto.trim(),
        montoTotal: monto,
        cuotasTotales: cuotas,
        cuotasPagadas: 0,
        valorCuota,
        saldoPendiente: monto,
        descuentoAutomatico: dto.descuentoAutomatico ?? true,
        estado: 'ACTIVO',
        observaciones: dto.observaciones?.trim() || null,
        usuarioId,
      },
      include: {
        empleado: { include: { tercero: { select: { nombre: true, numeroDocumento: true } } } },
      },
    });
  }

  async updatePrestamo(empresaId: number, id: number, dto: UpdatePrestamoEmpleadoDto) {
    const p = await this.prisma.prestamoEmpleado.findFirst({ where: { id, empresaId } });
    if (!p) throw new NotFoundException('Préstamo no encontrado');

    return this.prisma.prestamoEmpleado.update({
      where: { id: p.id },
      data: {
        ...(dto.concepto !== undefined ? { concepto: dto.concepto.trim() } : {}),
        ...(dto.valorCuota !== undefined ? { valorCuota: roundCOP(dto.valorCuota) } : {}),
        ...(dto.descuentoAutomatico !== undefined ? { descuentoAutomatico: dto.descuentoAutomatico } : {}),
        ...(dto.estado !== undefined ? { estado: dto.estado, ...(dto.estado === 'PAGADO' ? { saldoPendiente: 0 } : {}) } : {}),
        ...(dto.observaciones !== undefined ? { observaciones: dto.observaciones?.trim() || null } : {}),
      },
      include: {
        empleado: { include: { tercero: { select: { nombre: true, numeroDocumento: true } } } },
      },
    });
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // 5. MOTOR DE LIQUIDACIÓN DE NÓMINA (COLOMBIA)
  // ═══════════════════════════════════════════════════════════════════════════

  async getNominas(empresaId: number, params?: { anio?: number; estado?: string }) {
    return this.prisma.nominaPeriodo.findMany({
      where: {
        empresaId,
        ...(params?.anio ? { anio: Number(params.anio) } : {}),
        ...(params?.estado && params.estado !== 'TODAS' ? { estado: params.estado } : {}),
      },
      include: {
        documentoConfig: { select: { id: true, nombre: true, prefijo: true, sigla: true } },
        comprobante: { select: { id: true, numero: true, estado: true } },
        egreso: { select: { id: true, numero: true, estado: true } },
        _count: { select: { empleados: true } },
      },
      orderBy: [{ anio: 'desc' }, { mes: 'desc' }, { id: 'desc' }],
    });
  }

  async getNominaById(empresaId: number, id: number) {
    const nomina = await this.prisma.nominaPeriodo.findFirst({
      where: { id, empresaId },
      include: {
        documentoConfig: true,
        comprobante: {
          include: {
            lineas: {
              include: { cuenta: { select: { codigo: true, nombre: true } } },
              orderBy: { orden: 'asc' },
            },
          },
        },
        egreso: {
          include: { cajaBanco: { select: { id: true, nombre: true, tipo: true } } },
        },
        empleados: {
          include: {
            empleado: {
              include: {
                tercero: true,
                sucursal: { select: { id: true, nombre: true, codigo: true } },
              },
            },
            detalles: {
              include: { concepto: { select: { id: true, codigo: true, nombre: true, categoria: true } } },
              orderBy: [{ tipo: 'asc' }, { orden: 'asc' }],
            },
          },
          orderBy: { empleado: { codigo: 'asc' } },
        },
      },
    });
    if (!nomina) throw new NotFoundException('Período de nómina no encontrado');
    return nomina;
  }

  private async generarNumeroNomina(empresaId: number, documentoConfigId?: number | null): Promise<{ numero: string; docConfigId: number | null }> {
    let docConfig = documentoConfigId
      ? await this.prisma.documentoConfig.findFirst({
          where: { id: documentoConfigId, empresaId, estado: 'ACTIVO', deletedAt: null },
        })
      : await this.prisma.documentoConfig.findFirst({
          where: {
            empresaId,
            estado: 'ACTIVO',
            deletedAt: null,
            OR: [{ tipoOperacion: 'NOMINA' }, { sigla: { in: ['NO', 'NE', 'NOM'] } }],
          },
          orderBy: { id: 'asc' },
        });

    if (docConfig) {
      for (let attempt = 0; attempt < 25; attempt++) {
        const updated = await this.prisma.documentoConfig.update({
          where: { id: docConfig.id },
          data: { consecutivoSiguiente: { increment: 1 } },
        });
        const num = updated.consecutivoSiguiente - 1;
        const pref = (docConfig.prefijo || docConfig.sigla || 'NO').trim();
        const candidate = pref.endsWith('-') ? `${pref}${num}` : `${pref}-${num}`;
        const dup = await this.prisma.nominaPeriodo.findUnique({
          where: { empresaId_numero: { empresaId, numero: candidate } },
        });
        if (!dup) return { numero: candidate, docConfigId: docConfig.id };
      }
    }

    // Fallback limpio sin requerir DocumentoConfig previo
    const year = getColombiaDateParts().year;
    const count = await this.prisma.nominaPeriodo.count({ where: { empresaId } });
    let seq = count + 1;
    for (let i = 0; i < 50; i++) {
      const candidate = `NO-${year}-${String(seq).padStart(3, '0')}`;
      const dup = await this.prisma.nominaPeriodo.findUnique({
        where: { empresaId_numero: { empresaId, numero: candidate } },
      });
      if (!dup) return { numero: candidate, docConfigId: null };
      seq++;
    }
    return { numero: `NO-${year}-${Date.now()}`, docConfigId: null };
  }

  private getArlPct(param: any, riesgoArl: number): number {
    switch (riesgoArl) {
      case 2: return Number(param.arlRiesgo2Pct || 1.044);
      case 3: return Number(param.arlRiesgo3Pct || 2.436);
      case 4: return Number(param.arlRiesgo4Pct || 4.35);
      case 5: return Number(param.arlRiesgo5Pct || 6.96);
      default: return Number(param.arlRiesgo1Pct || 0.522);
    }
  }

  private getFspPct(ibcMensualEq: number, smmlv: number): number {
    if (smmlv <= 0) return 0;
    const ratio = ibcMensualEq / smmlv;
    if (ratio < 4) return 0;
    if (ratio < 16) return 1.0;
    if (ratio < 17) return 1.2;
    if (ratio < 18) return 1.4;
    if (ratio < 19) return 1.6;
    if (ratio < 20) return 1.8;
    return 2.0;
  }

  private async calcularYLlenarPeriodo(
    empresaId: number,
    periodoId: number,
    empleadoIdsFiltro?: number[],
  ) {
    const periodo = await this.prisma.nominaPeriodo.findFirst({ where: { id: periodoId, empresaId } });
    if (!periodo) throw new NotFoundException('Período de nómina no encontrado');
    if (periodo.estado !== 'BORRADOR') {
      throw new BadRequestException('Solo se puede calcular o recalcular una nómina en estado BORRADOR.');
    }

    await this.ensureConceptosSeed(empresaId);
    const [param, conceptos] = await Promise.all([
      this.ensureParametroAnio(empresaId, periodo.anio),
      this.prisma.conceptoNomina.findMany({ where: { empresaId } }),
    ]);

    const conceptoByCodigo = new Map(conceptos.map((c) => [c.codigo, c]));

    // Determinar empleados a incluir
    let empleados: any[];
    if (empleadoIdsFiltro && empleadoIdsFiltro.length > 0) {
      empleados = await this.prisma.empleado.findMany({
        where: { empresaId, id: { in: empleadoIdsFiltro }, estado: 'ACTIVO' },
        include: { tercero: true },
        orderBy: { codigo: 'asc' },
      });
    } else {
      // Si ya tenía empleados en el período, usar los mismos (si siguen activos) + activos nuevos de la misma frecuencia
      const yaIncluidos = await this.prisma.nominaEmpleado.findMany({
        where: { periodoId },
        select: { empleadoId: true },
      });
      if (yaIncluidos.length > 0) {
        empleados = await this.prisma.empleado.findMany({
          where: { empresaId, id: { in: yaIncluidos.map((x) => x.empleadoId) } },
          include: { tercero: true },
          orderBy: { codigo: 'asc' },
        });
      } else {
        // Primero los activos con la misma frecuencia; si no hay ninguno con esa frecuencia, todos los activos
        empleados = await this.prisma.empleado.findMany({
          where: { empresaId, estado: 'ACTIVO', frecuenciaPago: periodo.frecuencia },
          include: { tercero: true },
          orderBy: { codigo: 'asc' },
        });
        if (empleados.length === 0) {
          empleados = await this.prisma.empleado.findMany({
            where: { empresaId, estado: 'ACTIVO' },
            include: { tercero: true },
            orderBy: { codigo: 'asc' },
          });
        }
      }
    }

    if (empleados.length === 0) {
      throw new BadRequestException('No hay empleados activos para liquidar en este período. Crea al menos un empleado en RRHH → Empleados.');
    }

    // Limpiar cálculo previo de este borrador (sin afectar préstamos)
    await this.prisma.nominaEmpleado.deleteMany({ where: { periodoId } });

    const diasPeriodo = periodo.diasPeriodo || (periodo.frecuencia === 'MENSUAL' ? 30 : periodo.frecuencia === 'SEMANAL' ? 7 : 15);
    const smmlv = Number(param.smmlv);
    const auxTransMensual = Number(param.auxilioTransporte);
    const topeAuxSmmlv = Number(param.topeAuxTransporteSmmlv || 2);

    let sumDevengado = 0;
    let sumDeducciones = 0;
    let sumNeto = 0;
    let sumAportes = 0;
    let sumProvisiones = 0;
    let sumCostoEmpresa = 0;

    for (const emp of empleados) {
      // Novedades aplicables: las ya asignadas a este periodo O las pendientes hasta fechaFin
      const novedades = await this.prisma.novedadNomina.findMany({
        where: {
          empresaId,
          empleadoId: emp.id,
          OR: [
            { periodoId, estado: { in: ['PENDIENTE', 'APLICADA'] } },
            { periodoId: null, estado: 'PENDIENTE', fecha: { lte: periodo.fechaFin } },
          ],
        },
        include: { concepto: true },
        orderBy: { fecha: 'asc' },
      });

      const prestamosActivos = await this.prisma.prestamoEmpleado.findMany({
        where: {
          empresaId,
          empleadoId: emp.id,
          estado: 'ACTIVO',
          descuentoAutomatico: true,
          saldoPendiente: { gt: 0 },
        },
        orderBy: { createdAt: 'asc' },
      });

      const salarioMensual = Number(emp.salarioBase);
      const esPrestacionServicios = emp.tipoContrato === 'PRESTACION_SERVICIOS';
      const esAprendiz = emp.tipoContrato === 'APRENDIZAJE';
      const esIntegral = emp.tipoSalario === 'INTEGRAL';

      let diasLicenciaNoRem = 0;
      let diasIncapacidad = 0;

      for (const nov of novedades) {
        if (nov.concepto.codigo === 'LIC_NOREM') {
          diasLicenciaNoRem += Math.round(Number(nov.cantidad || 0));
        } else if (nov.concepto.codigo === 'INCAP_EPS') {
          diasIncapacidad += Math.round(Number(nov.cantidad || 0));
        }
      }

      const diasTrabajados = Math.max(0, Math.min(diasPeriodo, diasPeriodo - diasLicenciaNoRem - diasIncapacidad));
      const salarioBasePeriodo = roundCOP((salarioMensual / 30) * diasTrabajados);

      // Auxilio de transporte
      const tieneDerechoAux =
        emp.aplicaAuxTransporte &&
        !esPrestacionServicios &&
        !esAprendiz &&
        !esIntegral &&
        salarioMensual <= smmlv * topeAuxSmmlv &&
        diasTrabajados > 0;
      const auxilioTransporte = tieneDerechoAux ? roundCOP((auxTransMensual / 30) * diasTrabajados) : 0;

      const detalles: Array<{
        conceptoId?: number | null;
        codigo: string;
        descripcion: string;
        tipo: string;
        cantidad: number;
        unidad: string;
        valorUnitario: number;
        valorTotal: number;
        esSalarial: boolean;
        novedadId?: number | null;
        prestamoId?: number | null;
        orden: number;
      }> = [];

      let orden = 1;
      if (salarioBasePeriodo > 0 || diasTrabajados > 0) {
        detalles.push({
          conceptoId: conceptoByCodigo.get('SALARIO')?.id ?? null,
          codigo: 'SALARIO',
          descripcion: esPrestacionServicios ? 'Honorarios del período' : 'Sueldo Básico',
          tipo: 'DEVENGADO',
          cantidad: diasTrabajados,
          unidad: 'DIAS',
          valorUnitario: roundCOP(salarioMensual / 30),
          valorTotal: salarioBasePeriodo,
          esSalarial: true,
          orden: orden++,
        });
      }

      if (auxilioTransporte > 0) {
        detalles.push({
          conceptoId: conceptoByCodigo.get('AUX_TRANS')?.id ?? null,
          codigo: 'AUX_TRANS',
          descripcion: 'Auxilio de Transporte',
          tipo: 'DEVENGADO',
          cantidad: diasTrabajados,
          unidad: 'DIAS',
          valorUnitario: roundCOP(auxTransMensual / 30),
          valorTotal: auxilioTransporte,
          esSalarial: false,
          orden: orden++,
        });
      }

      let totalOtrosDevengados = 0;
      let otrosDevengadosSalariales = 0;
      let otrosDevengadosSS = 0;
      let retefuente = 0;
      let totalOtrasDeducciones = 0;

      for (const nov of novedades) {
        if (nov.concepto.codigo === 'LIC_NOREM') {
          // Ya redujo diasTrabajados; asociar novedad al período sin doble descuento
          await this.prisma.novedadNomina.update({
            where: { id: nov.id },
            data: { periodoId },
          });
          continue;
        }

        const val = roundCOP(Number(nov.valorTotal));
        if (nov.concepto.tipo === 'DEVENGADO') {
          totalOtrosDevengados += val;
          if (nov.concepto.esSalarial) otrosDevengadosSalariales += val;
          if (nov.concepto.aplicaSeguridadSocial) otrosDevengadosSS += val;
        } else {
          if (nov.concepto.codigo === 'RETEFUENTE') {
            retefuente += val;
          } else {
            totalOtrasDeducciones += val;
          }
        }

        const unidad =
          nov.concepto.categoria === 'HORA_EXTRA' || nov.concepto.categoria === 'RECARGO'
            ? 'HORAS'
            : nov.concepto.categoria === 'INCAPACIDAD' || nov.concepto.categoria === 'LICENCIA'
            ? 'DIAS'
            : 'UND';

        detalles.push({
          conceptoId: nov.conceptoId,
          codigo: nov.concepto.codigo,
          descripcion: nov.observacion ? `${nov.concepto.nombre} — ${nov.observacion}` : nov.concepto.nombre,
          tipo: nov.concepto.tipo,
          cantidad: Number(nov.cantidad),
          unidad,
          valorUnitario: roundCOP(Number(nov.valorUnitario)),
          valorTotal: val,
          esSalarial: nov.concepto.esSalarial,
          novedadId: nov.id,
          orden: orden++,
        });

        await this.prisma.novedadNomina.update({
          where: { id: nov.id },
          data: { periodoId },
        });
      }

      const totalDevengado = salarioBasePeriodo + auxilioTransporte + totalOtrosDevengados;

      // Cálculo IBC
      let ibc = 0;
      if (!esPrestacionServicios) {
        const ibcBruto = salarioBasePeriodo + otrosDevengadosSS;
        ibc = esIntegral ? roundCOP(ibcBruto * 0.7) : ibcBruto;
        const diasCotizados = Math.max(diasTrabajados + diasIncapacidad, 0);
        if (diasCotizados > 0) {
          const pisoIbc = roundCOP((smmlv / 30) * diasCotizados);
          const topeIbc = roundCOP(((smmlv * 25) / 30) * diasCotizados);
          if (ibc > 0 && ibc < pisoIbc && !esAprendiz) ibc = pisoIbc;
          if (ibc > topeIbc) ibc = topeIbc;
        }
      }

      // Deducciones legales del empleado
      let saludEmpleado = 0;
      let pensionEmpleado = 0;
      let fondoSolidaridad = 0;

      if (!esPrestacionServicios && !esAprendiz && ibc > 0) {
        saludEmpleado = roundCOP((ibc * Number(param.saludEmpleadoPct || 4)) / 100);
        pensionEmpleado = roundCOP((ibc * Number(param.pensionEmpleadoPct || 4)) / 100);

        const factorMensual = diasPeriodo > 0 ? 30 / diasPeriodo : 1;
        const ibcMensualEq = Math.max(salarioMensual, ibc * factorMensual);
        const fspPct = this.getFspPct(ibcMensualEq, smmlv);
        if (fspPct > 0) {
          fondoSolidaridad = roundCOP((ibc * fspPct) / 100);
        }
      }

      if (saludEmpleado > 0) {
        detalles.push({
          conceptoId: conceptoByCodigo.get('SALUD_EMP')?.id ?? null,
          codigo: 'SALUD_EMP',
          descripcion: `Aporte Salud Empleado (${Number(param.saludEmpleadoPct)}%)`,
          tipo: 'DEDUCCION',
          cantidad: 1,
          unidad: 'UND',
          valorUnitario: saludEmpleado,
          valorTotal: saludEmpleado,
          esSalarial: false,
          orden: orden++,
        });
      }
      if (pensionEmpleado > 0) {
        detalles.push({
          conceptoId: conceptoByCodigo.get('PENSION_EMP')?.id ?? null,
          codigo: 'PENSION_EMP',
          descripcion: `Aporte Pensión Empleado (${Number(param.pensionEmpleadoPct)}%)`,
          tipo: 'DEDUCCION',
          cantidad: 1,
          unidad: 'UND',
          valorUnitario: pensionEmpleado,
          valorTotal: pensionEmpleado,
          esSalarial: false,
          orden: orden++,
        });
      }
      if (fondoSolidaridad > 0) {
        detalles.push({
          conceptoId: conceptoByCodigo.get('FSP')?.id ?? null,
          codigo: 'FSP',
          descripcion: 'Fondo de Solidaridad Pensional',
          tipo: 'DEDUCCION',
          cantidad: 1,
          unidad: 'UND',
          valorUnitario: fondoSolidaridad,
          valorTotal: fondoSolidaridad,
          esSalarial: false,
          orden: orden++,
        });
      }

      // Descuentos automáticos de préstamos activos
      for (const prest of prestamosActivos) {
        const cuota = roundCOP(Math.min(Number(prest.valorCuota), Number(prest.saldoPendiente)));
        if (cuota <= 0) continue;
        totalOtrasDeducciones += cuota;
        detalles.push({
          conceptoId: conceptoByCodigo.get('PRESTAMO')?.id ?? null,
          codigo: 'PRESTAMO',
          descripcion: `Cuota ${prest.cuotasPagadas + 1}/${prest.cuotasTotales} — ${prest.concepto}`,
          tipo: 'DEDUCCION',
          cantidad: 1,
          unidad: 'UND',
          valorUnitario: cuota,
          valorTotal: cuota,
          esSalarial: false,
          prestamoId: prest.id,
          orden: orden++,
        });
      }

      const totalDeducciones = saludEmpleado + pensionEmpleado + fondoSolidaridad + retefuente + totalOtrasDeducciones;
      const netoPagar = Math.max(0, totalDevengado - totalDeducciones);

      // Aportes Patronales
      let epsEmpleador = 0;
      let pensionEmpleador = 0;
      let arlEmpleador = 0;
      let ccfEmpleador = 0;
      let senaEmpleador = 0;
      let icbfEmpleador = 0;

      if (!esPrestacionServicios && ibc > 0) {
        const aplicaExoneracion1607 =
          Boolean(param.exoneradoLey1607) && salarioMensual < smmlv * 10 && !esIntegral;
        const arlPct = this.getArlPct(param, emp.riesgoArl || 1);

        if (esAprendiz) {
          epsEmpleador = aplicaExoneracion1607 ? 0 : roundCOP((ibc * Number(param.saludEmpleadorPct || 8.5)) / 100);
          arlEmpleador = roundCOP((ibc * arlPct) / 100);
        } else {
          epsEmpleador = aplicaExoneracion1607 ? 0 : roundCOP((ibc * Number(param.saludEmpleadorPct || 8.5)) / 100);
          pensionEmpleador = roundCOP((ibc * Number(param.pensionEmpleadorPct || 12)) / 100);
          arlEmpleador = roundCOP((ibc * arlPct) / 100);
          ccfEmpleador = roundCOP((ibc * Number(param.ccfPct || 4)) / 100);
          senaEmpleador = aplicaExoneracion1607 ? 0 : roundCOP((ibc * Number(param.senaPct || 2)) / 100);
          icbfEmpleador = aplicaExoneracion1607 ? 0 : roundCOP((ibc * Number(param.icbfPct || 3)) / 100);
        }
      }
      const totalAportesEmpleador =
        epsEmpleador + pensionEmpleador + arlEmpleador + ccfEmpleador + senaEmpleador + icbfEmpleador;

      // Provisiones de Prestaciones Sociales
      let provCesantias = 0;
      let provInteresesCesantias = 0;
      let provPrima = 0;
      let provVacaciones = 0;

      if (!esPrestacionServicios && !esAprendiz) {
        const basePrestaciones = salarioBasePeriodo + otrosDevengadosSalariales + auxilioTransporte;
        if (esIntegral) {
          // Salario integral incluye prestaciones excepto vacaciones (sobre 100% del salario integral)
          provVacaciones = roundCOP((salarioBasePeriodo * Number(param.vacacionesPct || 4.1667)) / 100);
        } else {
          provCesantias = roundCOP((basePrestaciones * Number(param.cesantiasPct || 8.3333)) / 100);
          provInteresesCesantias = roundCOP(provCesantias * 0.12);
          provPrima = roundCOP((basePrestaciones * Number(param.primaPct || 8.3333)) / 100);
          provVacaciones = roundCOP((salarioBasePeriodo * Number(param.vacacionesPct || 4.1667)) / 100);
        }
      }
      const totalProvisiones = provCesantias + provInteresesCesantias + provPrima + provVacaciones;
      const costoTotalEmpresa = totalDevengado + totalAportesEmpleador + totalProvisiones;

      await this.prisma.nominaEmpleado.create({
        data: {
          empresaId,
          periodoId,
          empleadoId: emp.id,
          diasTrabajados,
          diasIncapacidad,
          diasLicenciaNoRem,
          salarioBaseMensual: salarioMensual,
          salarioBasePeriodo,
          auxilioTransporte,
          totalOtrosDevengados,
          ibc,
          totalDevengado,
          saludEmpleado,
          pensionEmpleado,
          fondoSolidaridad,
          retefuente,
          totalOtrasDeducciones,
          totalDeducciones,
          netoPagar,
          epsEmpleador,
          pensionEmpleador,
          arlEmpleador,
          ccfEmpleador,
          senaEmpleador,
          icbfEmpleador,
          totalAportesEmpleador,
          provCesantias,
          provInteresesCesantias,
          provPrima,
          provVacaciones,
          totalProvisiones,
          costoTotalEmpresa,
          detalles: {
            create: detalles.map((d) => ({
              conceptoId: d.conceptoId ?? null,
              codigo: d.codigo,
              descripcion: d.descripcion,
              tipo: d.tipo,
              cantidad: d.cantidad,
              unidad: d.unidad,
              valorUnitario: d.valorUnitario,
              valorTotal: d.valorTotal,
              esSalarial: d.esSalarial,
              novedadId: d.novedadId ?? null,
              prestamoId: d.prestamoId ?? null,
              orden: d.orden,
            })),
          },
        },
      });

      sumDevengado += totalDevengado;
      sumDeducciones += totalDeducciones;
      sumNeto += netoPagar;
      sumAportes += totalAportesEmpleador;
      sumProvisiones += totalProvisiones;
      sumCostoEmpresa += costoTotalEmpresa;
    }

    await this.prisma.nominaPeriodo.update({
      where: { id: periodoId },
      data: {
        totalEmpleados: empleados.length,
        totalDevengado: sumDevengado,
        totalDeducciones: sumDeducciones,
        totalNeto: sumNeto,
        totalAportesEmpleador: sumAportes,
        totalProvisiones: sumProvisiones,
        costoTotalEmpresa: sumCostoEmpresa,
      },
    });

    return this.getNominaById(empresaId, periodoId);
  }

  async createNominaPeriodo(empresaId: number, dto: CreateNominaPeriodoDto, usuarioId?: number) {
    const { numero, docConfigId } = await this.generarNumeroNomina(empresaId, dto.documentoConfigId);
    const mesNombre = MESES_ES[(dto.mes - 1) % 12] || `Mes ${dto.mes}`;
    const numPer = dto.numeroPeriodo || 1;
    const nombreAuto =
      dto.nombre?.trim() ||
      (dto.frecuencia === 'QUINCENAL'
        ? `Quincena ${numPer} — ${mesNombre} ${dto.anio}`
        : dto.frecuencia === 'SEMANAL'
        ? `Semana ${numPer} — ${mesNombre} ${dto.anio}`
        : `Nómina Mensual — ${mesNombre} ${dto.anio}`);

    const diasPeriodo =
      dto.diasPeriodo || (dto.frecuencia === 'MENSUAL' ? 30 : dto.frecuencia === 'SEMANAL' ? 7 : 15);

    const periodo = await this.prisma.nominaPeriodo.create({
      data: {
        empresaId,
        numero,
        documentoConfigId: docConfigId,
        nombre: nombreAuto,
        frecuencia: dto.frecuencia,
        anio: dto.anio,
        mes: dto.mes,
        numeroPeriodo: numPer,
        fechaInicio: parseInicioDiaColombia(dto.fechaInicio),
        fechaFin: parseFinDiaColombia(dto.fechaFin),
        fechaPago: parseInicioDiaColombia(dto.fechaPago),
        diasPeriodo,
        estado: 'BORRADOR',
        observaciones: dto.observaciones?.trim() || null,
        usuarioId,
      },
    });

    try {
      const calculated = await this.calcularYLlenarPeriodo(empresaId, periodo.id, dto.empleadoIds);
      await this.auditoria.log(empresaId, {
        modulo: 'RRHH',
        accion: 'NOMINA_CREAR',
        entidad: 'NominaPeriodo',
        entidadId: String(periodo.id),
        descripcion: `Nómina ${periodo.numero} (${nombreAuto}) generada en borrador para ${calculated.totalEmpleados} empleado(s)`,
        usuarioId,
      });
      return calculated;
    } catch (err) {
      // Si falló (ej. sin empleados activos), limpiar el cascarón
      await this.prisma.nominaPeriodo.delete({ where: { id: periodo.id } }).catch(() => null);
      throw err;
    }
  }

  async recalcularNominaPeriodo(empresaId: number, id: number) {
    return this.calcularYLlenarPeriodo(empresaId, id);
  }

  // ── Helper: garantizar cuenta PUC existe para el tenant antes de causar ───
  private async ensureCuentaPuc(
    empresaId: number,
    codigo: string,
    nombreFallback: string,
    naturaleza: 'DEBITO' | 'CREDITO',
    tipo: 'ACTIVO' | 'PASIVO' | 'GASTO',
  ) {
    const clean = codigo.trim();
    const existing = await this.prisma.cuentaPUC.findUnique({
      where: { empresaId_codigo: { empresaId, codigo: clean } },
    });
    if (existing) return existing;

    const nivel = clean.length <= 1 ? 1 : clean.length <= 2 ? 2 : clean.length <= 4 ? 3 : clean.length <= 6 ? 4 : 5;
    const codigoPadre = clean.length > 4 ? clean.slice(0, 4) : clean.length > 2 ? clean.slice(0, 2) : null;

    return this.prisma.cuentaPUC.create({
      data: {
        empresaId,
        codigo: clean,
        nombre: nombreFallback,
        nivel,
        codigoPadre,
        naturaleza,
        tipo,
        activo: true,
      },
    });
  }

  async aprobarNominaPeriodo(empresaId: number, id: number, dto: AprobarNominaDto, usuarioId?: number) {
    const nomina = await this.getNominaById(empresaId, id);
    if (nomina.estado !== 'BORRADOR') {
      throw new BadRequestException(`Solo se pueden aprobar nóminas en estado BORRADOR (actual: ${nomina.estado}).`);
    }
    if (!nomina.empleados || nomina.empleados.length === 0) {
      throw new BadRequestException('La nómina no tiene empleados liquidados.');
    }

    const param = await this.ensureParametroAnio(empresaId, nomina.anio);

    // 1. Marcar novedades vinculadas como APLICADA y descontar cuotas de préstamos
    for (const ne of nomina.empleados) {
      for (const det of ne.detalles) {
        if (det.novedadId) {
          await this.prisma.novedadNomina.updateMany({
            where: { id: det.novedadId, empresaId },
            data: { estado: 'APLICADA', periodoId: nomina.id },
          });
        }
        if (det.prestamoId) {
          const prest = await this.prisma.prestamoEmpleado.findFirst({
            where: { id: det.prestamoId, empresaId },
          });
          if (prest && prest.estado === 'ACTIVO') {
            const nuevoSaldo = Math.max(0, roundCOP(Number(prest.saldoPendiente) - Number(det.valorTotal)));
            const nuevasCuotas = prest.cuotasPagadas + 1;
            await this.prisma.prestamoEmpleado.update({
              where: { id: prest.id },
              data: {
                cuotasPagadas: nuevasCuotas,
                saldoPendiente: nuevoSaldo,
                estado: nuevoSaldo <= 0 ? 'PAGADO' : 'ACTIVO',
              },
            });
          }
        }
      }
    }

    // Marcar también novedades de licencia no remunerada asociadas a este período
    await this.prisma.novedadNomina.updateMany({
      where: { empresaId, periodoId: nomina.id, estado: 'PENDIENTE' },
      data: { estado: 'APLICADA' },
    });

    // 2. Causación Contable Automática (si la empresa tiene PUC activo y el usuario no lo desactivó)
    let comprobanteId: number | null = null;
    const generarComp = dto.generarComprobanteContable !== false;
    const tienePuc = (await this.prisma.cuentaPUC.count({ where: { empresaId } })) > 0;

    if (generarComp && tienePuc) {
      try {
        const debitosMap = new Map<string, { nombre: string; tipo: 'ACTIVO' | 'PASIVO' | 'GASTO'; nat: 'DEBITO' | 'CREDITO'; monto: number; desc: string }>();
        const creditosMap = new Map<string, { nombre: string; tipo: 'ACTIVO' | 'PASIVO' | 'GASTO'; nat: 'DEBITO' | 'CREDITO'; monto: number; desc: string }>();

        const addDb = (codigo: string, nombre: string, monto: number, desc: string) => {
          const m = roundCOP(monto);
          if (m <= 0) return;
          const prev = debitosMap.get(codigo);
          if (prev) prev.monto += m;
          else debitosMap.set(codigo, { nombre, tipo: 'GASTO', nat: 'DEBITO', monto: m, desc });
        };
        const addCr = (codigo: string, nombre: string, tipo: 'ACTIVO' | 'PASIVO', nat: 'DEBITO' | 'CREDITO', monto: number, desc: string) => {
          const m = roundCOP(monto);
          if (m <= 0) return;
          const prev = creditosMap.get(codigo);
          if (prev) prev.monto += m;
          else creditosMap.set(codigo, { nombre, tipo, nat, monto: m, desc });
        };

        for (const ne of nomina.empleados) {
          const esVentas = ne.empleado?.centroCosto === 'VENTAS';
          const pucSueldo = esVentas ? param.pucSueldoVentas : param.pucSueldoAdmin;
          const nombreSueldo = esVentas ? 'Sueldos y salarios — ventas' : 'Sueldos y salarios';

          addDb(pucSueldo, nombreSueldo, Number(ne.salarioBasePeriodo), `Sueldos ${nomina.numero}`);
          addDb(param.pucAuxTransporte, 'Auxilio de transporte', Number(ne.auxilioTransporte), `Auxilio de transporte ${nomina.numero}`);

          // Otros devengados por cuenta
          let otrosSum = 0;
          for (const d of ne.detalles) {
            if (d.tipo === 'DEVENGADO' && d.codigo !== 'SALARIO' && d.codigo !== 'AUX_TRANS') {
              const pucOtros =
                d.codigo === 'COMISION'
                  ? param.pucComisiones
                  : d.concepto?.categoria === 'HORA_EXTRA' || d.concepto?.categoria === 'RECARGO'
                  ? param.pucHorasExtras
                  : pucSueldo;
              const nomOtros =
                d.codigo === 'COMISION'
                  ? 'Comisiones — ventas'
                  : pucOtros === param.pucHorasExtras
                  ? 'Horas extras y recargos'
                  : nombreSueldo;
              addDb(pucOtros, nomOtros, Number(d.valorTotal), `${nomOtros} ${nomina.numero}`);
              otrosSum += Number(d.valorTotal);
            }
          }
          // Ajuste si hubo diferencia de redondeo
          const diffOtros = roundCOP(Number(ne.totalOtrosDevengados) - otrosSum);
          if (diffOtros > 0) addDb(pucSueldo, nombreSueldo, diffOtros, `Otros devengados ${nomina.numero}`);

          // Aportes patronales (Débito Gasto)
          addDb(param.pucAporteEps, 'Aportes EPS patronal', Number(ne.epsEmpleador), `Aportes EPS empleador ${nomina.numero}`);
          addDb(param.pucAportePension, 'Aportes fondo de pensiones patronal', Number(ne.pensionEmpleador), `Aportes pensión empleador ${nomina.numero}`);
          addDb(param.pucAporteArl, 'ARL', Number(ne.arlEmpleador), `Aportes ARL ${nomina.numero}`);
          addDb(
            param.pucAporteCcf,
            'Caja de compensación y parafiscales',
            Number(ne.ccfEmpleador) + Number(ne.senaEmpleador) + Number(ne.icbfEmpleador),
            `Parafiscales CCF/SENA/ICBF ${nomina.numero}`,
          );

          // Provisiones (Débito Gasto + Crédito Pasivo)
          addDb(param.pucProvisionCesantias, 'Cesantías', Number(ne.provCesantias), `Provisión cesantías ${nomina.numero}`);
          addDb(param.pucProvisionIntereses, 'Intereses sobre cesantías', Number(ne.provInteresesCesantias), `Provisión int. cesantías ${nomina.numero}`);
          addDb(param.pucProvisionPrima, 'Prima de servicios', Number(ne.provPrima), `Provisión prima ${nomina.numero}`);
          addDb(param.pucProvisionVacaciones, 'Vacaciones', Number(ne.provVacaciones), `Provisión vacaciones ${nomina.numero}`);

          addCr(param.pucPasivoCesantias, 'Cesantías consolidadas', 'PASIVO', 'CREDITO', Number(ne.provCesantias), `Pasivo cesantías ${nomina.numero}`);
          addCr(param.pucPasivoIntereses, 'Intereses sobre cesantías', 'PASIVO', 'CREDITO', Number(ne.provInteresesCesantias), `Pasivo int. cesantías ${nomina.numero}`);
          addCr(param.pucPasivoPrima, 'Prima de servicios', 'PASIVO', 'CREDITO', Number(ne.provPrima), `Pasivo prima ${nomina.numero}`);
          addCr(param.pucPasivoVacaciones, 'Vacaciones consolidadas', 'PASIVO', 'CREDITO', Number(ne.provVacaciones), `Pasivo vacaciones ${nomina.numero}`);

          // Pasivos laborales y deducciones (Crédito)
          addCr(param.pucSalariosPorPagar, 'Salarios por pagar', 'PASIVO', 'CREDITO', Number(ne.netoPagar), `Neto salarios por pagar ${nomina.numero}`);
          addCr(
            param.pucAportesPorPagar,
            'Retenciones y aportes de nómina',
            'PASIVO',
            'CREDITO',
            Number(ne.saludEmpleado) + Number(ne.epsEmpleador) + Number(ne.arlEmpleador) + Number(ne.ccfEmpleador) + Number(ne.senaEmpleador) + Number(ne.icbfEmpleador),
            `Aportes EPS/ARL/CCF ${nomina.numero}`,
          );
          addCr(
            param.pucFondosPensionPagar,
            'Acreedores varios — Fondos de pensión',
            'PASIVO',
            'CREDITO',
            Number(ne.pensionEmpleado) + Number(ne.fondoSolidaridad) + Number(ne.pensionEmpleador),
            `Aportes pensión y FSP ${nomina.numero}`,
          );
          addCr(param.pucRetefuentePagar, 'Retención en la fuente', 'PASIVO', 'CREDITO', Number(ne.retefuente), `ReteFuente salarios ${nomina.numero}`);

          // Separar préstamos descontados vs otras deducciones (libranzas/embargos)
          let prestamosDesc = 0;
          for (const d of ne.detalles) {
            if (d.tipo === 'DEDUCCION' && d.prestamoId) prestamosDesc += Number(d.valorTotal);
          }
          const otrasDescRest = Math.max(0, roundCOP(Number(ne.totalOtrasDeducciones) - prestamosDesc));
          addCr(param.pucPrestamosEmpleados, 'Cuentas por cobrar a trabajadores', 'ACTIVO', 'DEBITO', prestamosDesc, `Abono préstamos empleados ${nomina.numero}`);
          addCr(param.pucFondosPensionPagar, 'Acreedores varios — Otras deducciones', 'PASIVO', 'CREDITO', otrasDescRest, `Libranzas y otras deducciones ${nomina.numero}`);
        }

        const lineas: any[] = [];
        let orden = 0;
        let sumDb = 0;
        let sumCr = 0;

        for (const [codigo, item] of debitosMap.entries()) {
          const cuenta = await this.ensureCuentaPuc(empresaId, codigo, item.nombre, 'DEBITO', 'GASTO');
          lineas.push({ cuentaId: cuenta.id, descripcion: item.desc, debito: item.monto, credito: 0, orden: orden++ });
          sumDb += item.monto;
        }
        for (const [codigo, item] of creditosMap.entries()) {
          const cuenta = await this.ensureCuentaPuc(empresaId, codigo, item.nombre, item.nat, item.tipo);
          lineas.push({ cuentaId: cuenta.id, descripcion: item.desc, debito: 0, credito: item.monto, orden: orden++ });
          sumCr += item.monto;
        }

        // Si por redondeo hay 1-2 pesos de diferencia, ajustar sobre 2505 para cuadrar al peso exacto
        const diff = roundCOP(sumDb - sumCr);
        if (Math.abs(diff) > 0 && Math.abs(diff) <= 50 && lineas.length > 0) {
          const cta2505 = await this.ensureCuentaPuc(empresaId, param.pucSalariosPorPagar, 'Salarios por pagar', 'CREDITO', 'PASIVO');
          if (diff > 0) {
            lineas.push({ cuentaId: cta2505.id, descripcion: `Ajuste redondeo ${nomina.numero}`, debito: 0, credito: diff, orden: orden++ });
          } else {
            lineas.push({ cuentaId: cta2505.id, descripcion: `Ajuste redondeo ${nomina.numero}`, debito: Math.abs(diff), credito: 0, orden: orden++ });
          }
        }

        if (lineas.length >= 2) {
          const comp = await this.comprobantes.create(
            {
              tipo: 'NC',
              concepto: `Causación Nómina ${nomina.numero} — ${nomina.nombre}`,
              fecha: nomina.fechaFin.toISOString(),
              referenciaId: nomina.id,
              referenciaTipo: 'NOMINA',
              lineas,
            },
            empresaId,
            usuarioId,
          );
          comprobanteId = comp.id;
        }
      } catch (err: any) {
        this.logger.warn(`No se pudo generar comprobante automático para nómina ${nomina.numero}: ${err?.message || err}`);
      }
    }

    await this.prisma.nominaPeriodo.update({
      where: { id: nomina.id },
      data: {
        estado: 'APROBADA',
        comprobanteId,
        aprobadoPorId: usuarioId ?? null,
        aprobadoAt: new Date(),
      },
    });

    await this.auditoria.log(empresaId, {
      modulo: 'RRHH',
      accion: 'NOMINA_APROBAR',
      entidad: 'NominaPeriodo',
      entidadId: String(nomina.id),
      descripcion: `Nómina ${nomina.numero} aprobada por neto ${nomina.totalNeto}${comprobanteId ? ` (Comprobante #${comprobanteId})` : ''}`,
      usuarioId,
    });

    return this.getNominaById(empresaId, nomina.id);
  }

  async pagarNominaPeriodo(empresaId: number, id: number, dto: PagarNominaDto, usuarioId?: number) {
    const nomina = await this.getNominaById(empresaId, id);
    if (nomina.estado !== 'APROBADA') {
      throw new BadRequestException('La nómina debe estar en estado APROBADA para registrar su pago.');
    }

    const cajaBanco = await this.prisma.cajaBanco.findFirst({
      where: { id: dto.cajaBancoId, empresaId, activo: true },
    });
    if (!cajaBanco) throw new NotFoundException('La cuenta de Caja o Banco seleccionada no existe o está inactiva.');

    const param = await this.ensureParametroAnio(empresaId, nomina.anio);
    const fechaPago = dto.fechaPago ? parseInicioDiaColombia(dto.fechaPago) : new Date();
    const montoNeto = roundCOP(Number(nomina.totalNeto));

    // Resolver consecutivo de Egreso (CE)
    const docCe = dto.documentoConfigId
      ? await this.prisma.documentoConfig.findFirst({
          where: { id: dto.documentoConfigId, empresaId, estado: 'ACTIVO', deletedAt: null },
        })
      : await this.prisma.documentoConfig.findFirst({
          where: { empresaId, sigla: 'CE', estado: 'ACTIVO', deletedAt: null },
          orderBy: { id: 'asc' },
        });

    let numeroEgreso = `CE-NOM-${nomina.numero}`;
    if (docCe) {
      for (let attempt = 0; attempt < 25; attempt++) {
        const upd = await this.prisma.documentoConfig.update({
          where: { id: docCe.id },
          data: { consecutivoSiguiente: { increment: 1 } },
        });
        const n = upd.consecutivoSiguiente - 1;
        const pref = (docCe.prefijo || docCe.sigla || 'CE').trim();
        const cand = pref.endsWith('-') ? `${pref}${n}` : `${pref}-${n}`;
        const dup = await this.prisma.egreso.findUnique({ where: { empresaId_numero: { empresaId, numero: cand } } });
        if (!dup) {
          numeroEgreso = cand;
          break;
        }
      }
    } else {
      const dup = await this.prisma.egreso.findUnique({ where: { empresaId_numero: { empresaId, numero: numeroEgreso } } });
      if (dup) numeroEgreso = `CE-NOM-${nomina.id}-${Date.now()}`;
    }

    // Asegurar cuenta PUC 2505 (Salarios por pagar) y cuenta salida Caja/Banco
    const cta2505 = await this.ensureCuentaPuc(empresaId, param.pucSalariosPorPagar || '2505', 'Salarios por pagar', 'CREDITO', 'PASIVO');
    const pucSalidaCode = cajaBanco.cuentaPUC?.trim() || (cajaBanco.tipo === 'CAJA' ? '110505' : '111005');
    const ctaSalida = await this.ensureCuentaPuc(
      empresaId,
      pucSalidaCode,
      cajaBanco.tipo === 'CAJA' ? 'Caja general' : 'Bancos nacionales',
      'DEBITO',
      'ACTIVO',
    );

    // Crear Comprobante Contable de Pago (DB 2505 / CR Caja-Banco)
    let comprobantePagoId: number | null = null;
    if (montoNeto > 0) {
      try {
        const compPago = await this.comprobantes.create(
          {
            tipo: 'CP',
            concepto: `Pago Nómina ${nomina.numero} — ${nomina.nombre} (${cajaBanco.nombre})`,
            fecha: fechaPago.toISOString(),
            referenciaId: nomina.id,
            referenciaTipo: 'PAGO_NOMINA',
            lineas: [
              {
                cuentaId: cta2505.id,
                descripcion: `Cancelación salarios por pagar ${nomina.numero}`,
                debito: montoNeto,
                credito: 0,
                orden: 0,
              },
              {
                cuentaId: ctaSalida.id,
                descripcion: `Desembolso nómina desde ${cajaBanco.nombre}`,
                debito: 0,
                credito: montoNeto,
                orden: 1,
              },
            ],
          },
          empresaId,
          usuarioId,
        );
        comprobantePagoId = compPago.id;
      } catch (err: any) {
        this.logger.warn(`No se pudo crear comprobante de pago para nómina ${nomina.numero}: ${err?.message || err}`);
      }
    }

    // Crear Egreso en Tesorería
    const egreso = await this.prisma.egreso.create({
      data: {
        empresaId,
        numero: numeroEgreso,
        fecha: fechaPago,
        beneficiarioNombre: `Nómina Empleados (${nomina.totalEmpleados} colaboradores)`,
        categoriaGasto: 'Nómina y Salarios',
        concepto: `Pago Nómina ${nomina.numero} — ${nomina.nombre}`,
        referencia: dto.referencia?.trim() || nomina.numero,
        cuentaGastoId: cta2505.id,
        cajaBancoId: cajaBanco.id,
        medioPago: dto.medioPago || 'TRANSFERENCIA',
        monto: montoNeto,
        aplicaRetencion: false,
        tarifaRetencion: 0,
        valorRetencion: 0,
        montoNeto,
        comprobanteId: comprobantePagoId,
        documentoConfigId: docCe?.id ?? null,
        estado: 'APROBADO',
        notas: dto.notas?.trim() || null,
        usuarioId,
      },
    });

    await this.prisma.nominaPeriodo.update({
      where: { id: nomina.id },
      data: {
        estado: 'PAGADA',
        egresoId: egreso.id,
        pagadoPorId: usuarioId ?? null,
        pagadoAt: new Date(),
      },
    });

    await this.auditoria.log(empresaId, {
      modulo: 'RRHH',
      accion: 'NOMINA_PAGAR',
      entidad: 'NominaPeriodo',
      entidadId: String(nomina.id),
      descripcion: `Nómina ${nomina.numero} pagada por ${montoNeto} desde ${cajaBanco.nombre} (Egreso ${egreso.numero})`,
      usuarioId,
    });

    return this.getNominaById(empresaId, nomina.id);
  }

  async anularNominaPeriodo(empresaId: number, id: number, dto: AnularNominaDto, usuarioId?: number) {
    const nomina = await this.getNominaById(empresaId, id);
    if (nomina.estado === 'ANULADA') {
      throw new BadRequestException('Esta nómina ya está anulada.');
    }

    // Si estaba aprobada o pagada, validar código de anulación si fue configurado
    if (nomina.estado !== 'BORRADOR') {
      const cfg = await this.prisma.configuracionERP.findUnique({ where: { empresaId } });
      const expected = cfg?.codeAnularTransaccion?.trim();
      if (expected && dto.codigoAutorizacion?.trim() !== expected) {
        throw new BadRequestException('Código de autorización de anulación incorrecto.');
      }

      // Revertir cuotas de préstamos descontados
      for (const ne of nomina.empleados) {
        for (const det of ne.detalles) {
          if (det.prestamoId) {
            const prest = await this.prisma.prestamoEmpleado.findFirst({
              where: { id: det.prestamoId, empresaId },
            });
            if (prest) {
              const nuevoSaldo = Math.min(Number(prest.montoTotal), roundCOP(Number(prest.saldoPendiente) + Number(det.valorTotal)));
              await this.prisma.prestamoEmpleado.update({
                where: { id: prest.id },
                data: {
                  cuotasPagadas: Math.max(0, prest.cuotasPagadas - 1),
                  saldoPendiente: nuevoSaldo,
                  estado: 'ACTIVO',
                },
              });
            }
          }
        }
      }

      // Anular comprobante contable y egreso si existen
      if (nomina.comprobanteId) {
        await this.comprobantes.anular(nomina.comprobanteId, empresaId, usuarioId).catch(() => null);
      }
      if (nomina.egresoId) {
        if (nomina.egreso?.comprobanteId) {
          await this.comprobantes.anular(nomina.egreso.comprobanteId, empresaId, usuarioId).catch(() => null);
        }
        await this.prisma.egreso.updateMany({
          where: { id: nomina.egresoId, empresaId },
          data: { estado: 'ANULADO' },
        });
      }
    }

    // Liberar novedades para que puedan aplicarse en otra liquidación
    await this.prisma.novedadNomina.updateMany({
      where: { empresaId, periodoId: nomina.id },
      data: { estado: 'PENDIENTE', periodoId: null },
    });

    await this.prisma.nominaPeriodo.update({
      where: { id: nomina.id },
      data: {
        estado: 'ANULADA',
        observaciones: dto.motivo
          ? `${nomina.observaciones ? nomina.observaciones + ' | ' : ''}ANULADA: ${dto.motivo.trim()}`
          : nomina.observaciones,
      },
    });

    await this.auditoria.log(empresaId, {
      modulo: 'RRHH',
      accion: 'NOMINA_ANULAR',
      entidad: 'NominaPeriodo',
      entidadId: String(nomina.id),
      descripcion: `Nómina ${nomina.numero} anulada. Motivo: ${dto.motivo || 'Sin motivo'}`,
      usuarioId,
    });

    return this.getNominaById(empresaId, nomina.id);
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // 6. PRESTACIONES SOCIALES Y LIQUIDACIÓN DEFINITIVA DE CONTRATO
  // ═══════════════════════════════════════════════════════════════════════════

  async getPrestaciones(empresaId: number, tipo?: string) {
    return this.prisma.prestacionLiquidacion.findMany({
      where: {
        empresaId,
        ...(tipo && tipo !== 'TODAS' ? { tipo } : {}),
      },
      include: {
        empleado: {
          include: {
            tercero: true,
            sucursal: { select: { id: true, nombre: true } },
          },
        },
        egreso: { select: { id: true, numero: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async calcularPrestacionPreview(empresaId: number, dto: CreatePrestacionDto) {
    const emp = await this.prisma.empleado.findFirst({
      where: { id: dto.empleadoId, empresaId },
      include: {
        tercero: true,
        prestamos: { where: { estado: 'ACTIVO', saldoPendiente: { gt: 0 } } },
      },
    });
    if (!emp) throw new NotFoundException('Empleado no encontrado');

    const fechaInicio = parseInicioDiaColombia(dto.fechaInicio);
    const fechaCorte = parseInicioDiaColombia(dto.fechaCorte);
    if (fechaCorte < fechaInicio) {
      throw new BadRequestException('La fecha de corte debe ser posterior o igual a la fecha de inicio.');
    }

    const param = await this.ensureParametroAnio(empresaId, fechaCorte.getUTCFullYear());
    const diasLiquidados = dto.diasLiquidados || diasComerciales360(fechaInicio, fechaCorte);
    const salarioBase = Number(emp.salarioBase);
    const smmlv = Number(param.smmlv);
    const topeAux = Number(param.topeAuxTransporteSmmlv || 2);
    const auxilioTransporte =
      emp.aplicaAuxTransporte &&
      emp.tipoSalario !== 'INTEGRAL' &&
      emp.tipoContrato !== 'PRESTACION_SERVICIOS' &&
      salarioBase <= smmlv * topeAux
        ? Number(param.auxilioTransporte)
        : 0;
    const promedioVariables = Number(dto.promedioVariables || 0);
    const baseLiquidacion = salarioBase + auxilioTransporte + promedioVariables;
    const baseVacaciones = salarioBase + promedioVariables;

    let valorPrima = 0;
    let valorCesantias = 0;
    let valorInteresesCesantias = 0;
    let valorVacaciones = 0;

    if (dto.tipo === 'PRIMA') {
      valorPrima = roundCOP((baseLiquidacion * diasLiquidados) / 360);
    } else if (dto.tipo === 'VACACIONES') {
      valorVacaciones = roundCOP((baseVacaciones * diasLiquidados) / 720);
    } else if (dto.tipo === 'CESANTIAS') {
      valorCesantias = roundCOP((baseLiquidacion * diasLiquidados) / 360);
      valorInteresesCesantias = roundCOP((valorCesantias * Math.min(diasLiquidados, 360) * 0.12) / 360);
    } else if (dto.tipo === 'LIQUIDACION_CONTRATO') {
      // Prima del semestre en curso (o días trabajados si es menor a 180)
      const anioCorte = fechaCorte.getUTCFullYear();
      const mesCorte = fechaCorte.getUTCMonth() + 1;
      const inicioSemestre = new Date(Date.UTC(anioCorte, mesCorte <= 6 ? 0 : 6, 1));
      const inicioPrima = fechaInicio > inicioSemestre ? fechaInicio : inicioSemestre;
      const diasPrima = Math.min(diasLiquidados, diasComerciales360(inicioPrima, fechaCorte));

      // Cesantías del año en curso (o desde ingreso)
      const inicioAnio = new Date(Date.UTC(anioCorte, 0, 1));
      const inicioCesantias = fechaInicio > inicioAnio ? fechaInicio : inicioAnio;
      const diasCesantias = Math.min(diasLiquidados, diasComerciales360(inicioCesantias, fechaCorte));

      if (emp.tipoSalario !== 'INTEGRAL') {
        valorPrima = roundCOP((baseLiquidacion * diasPrima) / 360);
        valorCesantias = roundCOP((baseLiquidacion * diasCesantias) / 360);
        valorInteresesCesantias = roundCOP((valorCesantias * diasCesantias * 0.12) / 360);
      }
      valorVacaciones = roundCOP((baseVacaciones * diasLiquidados) / 720);
    }

    const saldoPrestamos = emp.prestamos.reduce((acc, p) => acc + Number(p.saldoPendiente || 0), 0);
    const valorIndemnizacion = roundCOP(Number(dto.valorIndemnizacion || 0));
    const otrosDevengados = roundCOP(Number(dto.otrosDevengados || 0));
    const totalDeducciones =
      dto.totalDeducciones !== undefined
        ? roundCOP(Number(dto.totalDeducciones))
        : dto.tipo === 'LIQUIDACION_CONTRATO'
        ? roundCOP(saldoPrestamos)
        : 0;

    const totalBruto =
      valorPrima + valorCesantias + valorInteresesCesantias + valorVacaciones + valorIndemnizacion + otrosDevengados;
    const totalNeto = Math.max(0, totalBruto - totalDeducciones);

    return {
      empleado: emp,
      tipo: dto.tipo,
      fechaInicio,
      fechaCorte,
      diasLiquidados,
      salarioBase,
      auxilioTransporte,
      promedioVariables,
      baseLiquidacion,
      valorPrima,
      valorCesantias,
      valorInteresesCesantias,
      valorVacaciones,
      valorIndemnizacion,
      otrosDevengados,
      totalDeducciones,
      saldoPrestamosSugerido: roundCOP(saldoPrestamos),
      totalBruto,
      totalNeto,
    };
  }

  async createPrestacion(empresaId: number, dto: CreatePrestacionDto, usuarioId?: number) {
    const calc = await this.calcularPrestacionPreview(empresaId, dto);
    const prefMap: Record<string, string> = {
      PRIMA: 'PRI',
      VACACIONES: 'VAC',
      CESANTIAS: 'CES',
      LIQUIDACION_CONTRATO: 'LIQ',
    };
    const pref = prefMap[dto.tipo] || 'LIQ';
    const year = calc.fechaCorte.getUTCFullYear();
    const count = await this.prisma.prestacionLiquidacion.count({ where: { empresaId, tipo: dto.tipo } });
    let seq = count + 1;
    let numero = `${pref}-${year}-${String(seq).padStart(3, '0')}`;
    for (let i = 0; i < 30; i++) {
      const dup = await this.prisma.prestacionLiquidacion.findUnique({
        where: { empresaId_numero: { empresaId, numero } },
      });
      if (!dup) break;
      seq++;
      numero = `${pref}-${year}-${String(seq).padStart(3, '0')}`;
    }

    const created = await this.prisma.prestacionLiquidacion.create({
      data: {
        empresaId,
        numero,
        empleadoId: calc.empleado.id,
        tipo: dto.tipo,
        fechaInicio: calc.fechaInicio,
        fechaCorte: calc.fechaCorte,
        diasLiquidados: calc.diasLiquidados,
        salarioBase: calc.salarioBase,
        auxilioTransporte: calc.auxilioTransporte,
        promedioVariables: calc.promedioVariables,
        baseLiquidacion: calc.baseLiquidacion,
        valorPrima: calc.valorPrima,
        valorCesantias: calc.valorCesantias,
        valorInteresesCesantias: calc.valorInteresesCesantias,
        valorVacaciones: calc.valorVacaciones,
        valorIndemnizacion: calc.valorIndemnizacion,
        otrosDevengados: calc.otrosDevengados,
        totalDeducciones: calc.totalDeducciones,
        totalNeto: calc.totalNeto,
        motivoRetiro: dto.motivoRetiro?.trim() || null,
        observaciones: dto.observaciones?.trim() || null,
        estado: 'APROBADA',
        usuarioId,
      },
      include: {
        empleado: { include: { tercero: true, sucursal: { select: { id: true, nombre: true } } } },
      },
    });

    if (dto.tipo === 'LIQUIDACION_CONTRATO' && dto.retirarEmpleado) {
      await this.prisma.empleado.update({
        where: { id: calc.empleado.id },
        data: {
          estado: 'RETIRADO',
          fechaRetiro: calc.fechaCorte,
          motivoRetiro: dto.motivoRetiro?.trim() || 'Liquidación definitiva de contrato',
        },
      });
    }

    await this.auditoria.log(empresaId, {
      modulo: 'RRHH',
      accion: 'PRESTACION_CREAR',
      entidad: 'PrestacionLiquidacion',
      entidadId: String(created.id),
      descripcion: `Liquidación ${created.numero} (${created.tipo}) para ${created.empleado.tercero.nombre} por neto ${created.totalNeto}`,
      usuarioId,
    });

    return created;
  }

  async pagarPrestacion(empresaId: number, id: number, dto: PagarPrestacionDto, usuarioId?: number) {
    const prest = await this.prisma.prestacionLiquidacion.findFirst({
      where: { id, empresaId },
      include: { empleado: { include: { tercero: true } } },
    });
    if (!prest) throw new NotFoundException('Liquidación de prestación no encontrada');
    if (prest.estado === 'PAGADA') throw new BadRequestException('Esta liquidación ya fue pagada.');
    if (prest.estado === 'ANULADA') throw new BadRequestException('Esta liquidación está anulada.');

    const cajaBanco = await this.prisma.cajaBanco.findFirst({
      where: { id: dto.cajaBancoId, empresaId, activo: true },
    });
    if (!cajaBanco) throw new NotFoundException('Caja o Banco no encontrado o inactivo');

    const param = await this.ensureParametroAnio(empresaId, prest.fechaCorte.getUTCFullYear());
    const pucPasivo =
      prest.tipo === 'PRIMA'
        ? param.pucPasivoPrima
        : prest.tipo === 'VACACIONES'
        ? param.pucPasivoVacaciones
        : prest.tipo === 'CESANTIAS'
        ? param.pucPasivoCesantias
        : param.pucSalariosPorPagar;

    const ctaPasivo = await this.ensureCuentaPuc(empresaId, pucPasivo || '2505', 'Obligaciones laborales', 'CREDITO', 'PASIVO');
    const montoNeto = roundCOP(Number(prest.totalNeto));
    const fechaPago = dto.fechaPago ? parseInicioDiaColombia(dto.fechaPago) : new Date();

    const numeroEgreso = `CE-${prest.numero}`;
    const dup = await this.prisma.egreso.findUnique({ where: { empresaId_numero: { empresaId, numero: numeroEgreso } } });
    const finalNum = dup ? `CE-${prest.numero}-${Date.now()}` : numeroEgreso;

    const egreso = await this.prisma.egreso.create({
      data: {
        empresaId,
        numero: finalNum,
        fecha: fechaPago,
        terceroId: prest.empleado.terceroId,
        beneficiarioNombre: prest.empleado.tercero.nombre,
        beneficiarioDoc: prest.empleado.tercero.numeroDocumento,
        categoriaGasto: 'Prestaciones Sociales',
        concepto: `Pago ${prest.tipo.replace('_', ' ')} ${prest.numero} — ${prest.empleado.tercero.nombre}`,
        referencia: dto.referencia?.trim() || prest.numero,
        cuentaGastoId: ctaPasivo.id,
        cajaBancoId: cajaBanco.id,
        medioPago: dto.medioPago || 'TRANSFERENCIA',
        monto: montoNeto,
        aplicaRetencion: false,
        tarifaRetencion: 0,
        valorRetencion: 0,
        montoNeto,
        estado: 'APROBADO',
        usuarioId,
      },
    });

    return this.prisma.prestacionLiquidacion.update({
      where: { id: prest.id },
      data: { estado: 'PAGADA', egresoId: egreso.id },
      include: {
        empleado: { include: { tercero: true } },
        egreso: { select: { id: true, numero: true } },
      },
    });
  }

  async anularPrestacion(empresaId: number, id: number) {
    const prest = await this.prisma.prestacionLiquidacion.findFirst({ where: { id, empresaId } });
    if (!prest) throw new NotFoundException('Liquidación no encontrada');
    if (prest.egresoId) {
      await this.prisma.egreso.updateMany({ where: { id: prest.egresoId, empresaId }, data: { estado: 'ANULADO' } });
    }
    return this.prisma.prestacionLiquidacion.update({
      where: { id: prest.id },
      data: { estado: 'ANULADA' },
    });
  }
}
