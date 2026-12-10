import { Injectable, NotFoundException, BadRequestException, ConflictException } from '@nestjs/common'
import { PrismaService } from '../prisma/prisma.service'

@Injectable()
export class ConfiguracionService {
  constructor(private readonly prisma: PrismaService) {}

  // ──────────────────────────────────────────────────────────────
  // EMPRESA (datos legales y de contacto)
  // ──────────────────────────────────────────────────────────────

  async getEmpresa(empresaId: number) {
    const empresa = await this.prisma.empresa.findUnique({
      where: { id: empresaId },
      select: {
        id: true,
        nit: true,
        digitoVerificacion: true,
        nombre: true,
        nombreComercial: true,
        tipoPersona: true,
        representanteLegal: true,
        representanteLegalDoc: true,
        matriculaMercantil: true,
        fechaMatriculaMercantil: true,
        ciudadMatricula: true,
        regimenFiscal: true,
        actividadEconomica: true,
        responsabilidades: true,
        granContribuyente: true,
        autoretenedor: true,
        agenteRetencion: true,
        direccion: true,
        municipio: true,
        departamento: true,
        codigoDane: true,
        codigoPostal: true,
        pais: true,
        telefono: true,
        email: true,
        correoFacturacion: true,
        web: true,
        logo: true,
        colorPrimario: true,
        slogan: true,
        permiteStockNegativo: true,
        createdAt: true,
        updatedAt: true,
      },
    })
    if (!empresa) throw new NotFoundException('Empresa no encontrada')
    return empresa
  }

  async updateEmpresa(empresaId: number, dto: any) {
    const { id, createdAt, ...data } = dto

    if (data.nit !== undefined) {
      const cleanNit = String(data.nit).trim()
      if (!cleanNit) {
        throw new BadRequestException('El NIT no puede estar vacío')
      }
      const existing = await this.prisma.empresa.findFirst({
        where: {
          nit: cleanNit,
          id: { not: empresaId },
        },
      })
      if (existing) {
        throw new ConflictException('Ya existe otra empresa registrada con este NIT')
      }
      data.nit = cleanNit
    }

    if (typeof data.fechaMatriculaMercantil === 'string') {
      data.fechaMatriculaMercantil = data.fechaMatriculaMercantil.trim() === ''
        ? null
        : new Date(data.fechaMatriculaMercantil)
    }
    return this.prisma.empresa.update({ where: { id: empresaId }, data })
  }

  // ──────────────────────────────────────────────────────────────
  // CONFIGURACIÓN ERP (operativa: contabilidad, costos, ventas, etc.)
  // ──────────────────────────────────────────────────────────────

  async getConfigERP(empresaId: number) {
    let config = await (this.prisma as any).configuracionERP.findUnique({
      where: { empresaId },
    })
    // Si no existe, la creamos con defaults
    if (!config) {
      config = await (this.prisma as any).configuracionERP.create({
        data: { empresaId },
      })
    }
    return config
  }

  async updateConfigERP(empresaId: number, dto: any) {
    const { id, empresaId: _eid, createdAt, updatedAt, ...data } = dto
    return (this.prisma as any).configuracionERP.upsert({
      where: { empresaId },
      update: data,
      create: { empresaId, ...data },
    })
  }

  // ──────────────────────────────────────────────────────────────
  // FORMATOS DE IMPRESIÓN
  // ──────────────────────────────────────────────────────────────

  async getFormatos(empresaId: number) {
    const tipos = ['CARTA', 'POS_80', 'POS_58']
    const existing = await (this.prisma as any).formatoImpresion.findMany({
      where: { empresaId },
    })
    // Asegurar que existan los 3 tipos con defaults
    const missing = tipos.filter(t => !existing.find((e: any) => e.tipo === t))
    if (missing.length > 0) {
      await (this.prisma as any).formatoImpresion.createMany({
        data: missing.map(tipo => ({ empresaId, tipo })),
        skipDuplicates: true,
      })
      return (this.prisma as any).formatoImpresion.findMany({ where: { empresaId } })
    }
    return existing
  }

  async updateFormato(empresaId: number, tipo: string, dto: any) {
    const { id, empresaId: _eid, ...rawData } = dto || {}
    const allowedTamanos = ['CARTA', 'A4', 'OFICIO', 'MEDIA_CARTA']
    const allowedOrientaciones = ['VERTICAL', 'HORIZONTAL']
    const data: Record<string, any> = { ...rawData }
    if (data.tamanoHoja !== undefined) {
      data.tamanoHoja = allowedTamanos.includes(String(data.tamanoHoja).toUpperCase())
        ? String(data.tamanoHoja).toUpperCase()
        : 'CARTA'
    }
    if (data.orientacion !== undefined) {
      data.orientacion = allowedOrientaciones.includes(String(data.orientacion).toUpperCase())
        ? String(data.orientacion).toUpperCase()
        : 'VERTICAL'
    }
    return (this.prisma as any).formatoImpresion.upsert({
      where: { empresaId_tipo: { empresaId, tipo } },
      update: data,
      create: { empresaId, tipo, ...data },
    })
  }

  // ──────────────────────────────────────────────────────────────
  // CATÁLOGOS CONTABLES
  // ──────────────────────────────────────────────────────────────

  // Regímenes Fiscales
  async getRegimenes(empresaId: number) {
    return (this.prisma as any).regimenFiscal.findMany({
      where: { empresaId },
      orderBy: { codigo: 'asc' },
    })
  }

  async createRegimen(empresaId: number, dto: { codigo: string; nombre: string }) {
    return (this.prisma as any).regimenFiscal.create({
      data: { empresaId, ...dto },
    })
  }

  async updateRegimen(id: number, empresaId: number, dto: any) {
    await (this.prisma as any).regimenFiscal.findFirstOrThrow({ where: { id, empresaId } })
    return (this.prisma as any).regimenFiscal.update({ where: { id }, data: dto })
  }

  async deleteRegimen(id: number, empresaId: number) {
    await (this.prisma as any).regimenFiscal.findFirstOrThrow({ where: { id, empresaId } })
    return (this.prisma as any).regimenFiscal.delete({ where: { id } })
  }

  // Códigos CIIU
  async getCIIU(empresaId: number) {
    return (this.prisma as any).codigoCIIU.findMany({
      where: { empresaId },
      orderBy: { codigo: 'asc' },
    })
  }

  async createCIIU(empresaId: number, dto: { codigo: string; descripcion: string }) {
    return (this.prisma as any).codigoCIIU.create({
      data: { empresaId, ...dto },
    })
  }

  async updateCIIU(id: number, empresaId: number, dto: any) {
    await (this.prisma as any).codigoCIIU.findFirstOrThrow({ where: { id, empresaId } })
    return (this.prisma as any).codigoCIIU.update({ where: { id }, data: dto })
  }

  async deleteCIIU(id: number, empresaId: number) {
    await (this.prisma as any).codigoCIIU.findFirstOrThrow({ where: { id, empresaId } })
    return (this.prisma as any).codigoCIIU.delete({ where: { id } })
  }

  // Responsabilidades Fiscales
  async getResponsabilidades(empresaId: number) {
    return (this.prisma as any).responsabilidadFiscal.findMany({
      where: { empresaId },
      orderBy: { codigo: 'asc' },
    })
  }

  async createResponsabilidad(empresaId: number, dto: { codigo: string; descripcion: string }) {
    return (this.prisma as any).responsabilidadFiscal.create({
      data: { empresaId, ...dto },
    })
  }

  async updateResponsabilidad(id: number, empresaId: number, dto: any) {
    await (this.prisma as any).responsabilidadFiscal.findFirstOrThrow({ where: { id, empresaId } })
    return (this.prisma as any).responsabilidadFiscal.update({ where: { id }, data: dto })
  }

  async deleteResponsabilidad(id: number, empresaId: number) {
    await (this.prisma as any).responsabilidadFiscal.findFirstOrThrow({ where: { id, empresaId } })
    return (this.prisma as any).responsabilidadFiscal.delete({ where: { id } })
  }

  // Tipos de Identificación
  async getTiposIdentificacion(empresaId: number) {
    return (this.prisma as any).tipoIdentificacion.findMany({
      where: { empresaId },
      orderBy: { codigoDian: 'asc' },
    })
  }

  async createTipoIdentificacion(empresaId: number, dto: { codigoDian: string; nombreCorto: string; descripcion: string; activo?: boolean }) {
    return (this.prisma as any).tipoIdentificacion.create({
      data: { empresaId, ...dto },
    })
  }

  async updateTipoIdentificacion(id: number, empresaId: number, dto: any) {
    await (this.prisma as any).tipoIdentificacion.findFirstOrThrow({ where: { id, empresaId } })
    return (this.prisma as any).tipoIdentificacion.update({ where: { id }, data: dto })
  }

  async deleteTipoIdentificacion(id: number, empresaId: number) {
    await (this.prisma as any).tipoIdentificacion.findFirstOrThrow({ where: { id, empresaId } })
    return (this.prisma as any).tipoIdentificacion.delete({ where: { id } })
  }

  // ──────────────────────────────────────────────────────────────
  // FORMAS DE PAGO
  // ──────────────────────────────────────────────────────────────

  async getFormasPago(empresaId: number) {
    return this.prisma.formaPago.findMany({
      where: { empresaId },
      orderBy: { codigo: 'asc' },
    })
  }

  async createFormaPago(empresaId: number, dto: { codigo: string; nombre: string; activo?: boolean; generaCartera?: boolean }) {
    return this.prisma.formaPago.create({
      data: {
        empresaId,
        codigo: dto.codigo.toUpperCase().trim(),
        nombre: dto.nombre.trim(),
        activo: dto.activo ?? true,
        generaCartera: dto.generaCartera ?? true,
      },
    })
  }

  async updateFormaPago(id: number, empresaId: number, dto: { codigo?: string; nombre?: string; activo?: boolean; generaCartera?: boolean }) {
    await this.prisma.formaPago.findFirstOrThrow({ where: { id, empresaId } })
    const data: any = { ...dto }
    if (data.codigo) data.codigo = data.codigo.toUpperCase().trim()
    if (data.nombre) data.nombre = data.nombre.trim()
    return this.prisma.formaPago.update({
      where: { id },
      data,
    })
  }

  async deleteFormaPago(id: number, empresaId: number) {
    await this.prisma.formaPago.findFirstOrThrow({ where: { id, empresaId } })
    return this.prisma.formaPago.delete({ where: { id } })
  }

  // ──────────────────────────────────────────────────────────────
  // MEDIOS DE PAGO
  // ──────────────────────────────────────────────────────────────

  async getMediosPago(empresaId: number) {
    return this.prisma.medioPago.findMany({
      where: { empresaId },
      include: { cajaBanco: { select: { id: true, nombre: true } } },
      orderBy: { codigo: 'asc' },
    })
  }

  async createMedioPago(empresaId: number, dto: { codigo: string; nombre: string; activo?: boolean; cajaBancoId?: number; recargoPct?: number }) {
    return this.prisma.medioPago.create({
      data: {
        empresaId,
        codigo: dto.codigo.toUpperCase().trim(),
        nombre: dto.nombre.trim(),
        activo: dto.activo ?? true,
        cajaBancoId: dto.cajaBancoId ?? null,
        recargoPct: dto.recargoPct !== undefined ? Number(dto.recargoPct) : 0,
      },
      include: { cajaBanco: { select: { id: true, nombre: true } } },
    })
  }

  async updateMedioPago(id: number, empresaId: number, dto: { codigo?: string; nombre?: string; activo?: boolean; cajaBancoId?: number; recargoPct?: number }) {
    await this.prisma.medioPago.findFirstOrThrow({ where: { id, empresaId } })
    const data: any = { ...dto }
    if (data.codigo) data.codigo = data.codigo.toUpperCase().trim()
    if (data.nombre) data.nombre = data.nombre.trim()
    if (data.recargoPct !== undefined) data.recargoPct = Number(data.recargoPct)
    return this.prisma.medioPago.update({
      where: { id },
      data,
      include: { cajaBanco: { select: { id: true, nombre: true } } },
    })
  }

  async deleteMedioPago(id: number, empresaId: number) {
    await this.prisma.medioPago.findFirstOrThrow({ where: { id, empresaId } })
    return this.prisma.medioPago.delete({ where: { id } })
  }
}
