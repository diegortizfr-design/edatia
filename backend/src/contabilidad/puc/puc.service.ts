import { Injectable, NotFoundException, ConflictException, BadRequestException } from '@nestjs/common'
import { PrismaService } from '../../prisma/prisma.service'
import { PUC_SEED } from './puc-seed.data'

@Injectable()
export class PucService {
  constructor(private prisma: PrismaService) {}

  findAll(empresaId: number, nivel?: number, tipo?: string, soloActivas?: boolean) {
    return this.prisma.cuentaPUC.findMany({
      where: {
        empresaId,
        ...(nivel ? { nivel: Number(nivel) } : {}),
        ...(tipo ? { tipo } : {}),
        ...(soloActivas ? { activo: true } : {}),
      },
      orderBy: { codigo: 'asc' },
    })
  }

  async findOne(id: number, empresaId: number) {
    const c = await this.prisma.cuentaPUC.findFirst({ where: { id: Number(id), empresaId } })
    if (!c) throw new NotFoundException('Cuenta no encontrada')
    return c
  }

  async findByCodigo(codigo: string, empresaId: number) {
    return this.prisma.cuentaPUC.findFirst({ where: { codigo: String(codigo).trim(), empresaId } })
  }

  async create(data: any, empresaId: number) {
    const codigo = String(data.codigo || '').replace(/\D/g, '').trim()
    const nombre = String(data.nombre || '').trim()

    if (!codigo || !nombre) {
      throw new BadRequestException('Código numérico y nombre de cuenta son obligatorios')
    }

    // Regla Contable: Clase (1 dígito) y Grupo (2 dígitos) son intocables y no se pueden crear
    if (codigo.length < 4) {
      throw new BadRequestException(
        'El código debe tener al menos 4 dígitos. Las Clases (1 dígito) y los Grupos (2 dígitos) son estructurales e intocables según la normativa contable.',
      )
    }

    // Calcular nivel automáticamente si no es coherente con los dígitos
    let nivel = Number(data.nivel || 0)
    if (codigo.length === 4) nivel = 3 // Cuenta
    else if (codigo.length === 6) nivel = 4 // Subcuenta
    else if (codigo.length >= 8) nivel = 5 // Auxiliar
    else if (nivel < 3 || nivel > 5) nivel = codigo.length <= 4 ? 3 : codigo.length <= 6 ? 4 : 5

    if (nivel <= 2) {
      throw new BadRequestException(
        'Las Clases (Nivel 1) y los Grupos (Nivel 2) son estructurales e intocables del PUC. Solo se permite crear Cuentas (Nivel 3), Subcuentas (Nivel 4) o Auxiliares (Nivel 5).',
      )
    }

    // Determinar código padre
    let codigoPadre = data.codigoPadre?.trim() ? String(data.codigoPadre).replace(/\D/g, '').trim() : null
    if (!codigoPadre) {
      if (nivel === 3 || codigo.length === 4) {
        codigoPadre = codigo.substring(0, 2)
      } else if (nivel === 4 || codigo.length === 6) {
        codigoPadre = codigo.substring(0, 4)
      } else {
        codigoPadre = codigo.substring(0, 6)
      }
    }

    // Validar que el código empiece por el código padre
    if (codigoPadre && !codigo.startsWith(codigoPadre)) {
      throw new BadRequestException(
        `El código "${codigo}" debe comenzar obligatoriamente con el prefijo de su cuenta padre "${codigoPadre}".`,
      )
    }

    // Verificar que la cuenta padre exista en la base de datos para esta empresa
    const padre = codigoPadre
      ? await this.prisma.cuentaPUC.findUnique({
          where: { empresaId_codigo: { empresaId, codigo: codigoPadre } },
        })
      : null

    if (codigoPadre && !padre) {
      throw new BadRequestException(
        `La cuenta superior/padre con código "${codigoPadre}" no existe en el PUC de la empresa. Debe existir primero la cuenta inmediatamente superior.`,
      )
    }

    // Herencia contable de Tipo y Naturaleza desde el padre
    const tipo = padre ? padre.tipo : String(data.tipo || 'ACTIVO').trim()
    const naturaleza = data.naturaleza === 'CREDITO' || data.naturaleza === 'DEBITO'
      ? data.naturaleza
      : (padre?.naturaleza || 'DEBITO')

    const exists = await this.prisma.cuentaPUC.findUnique({
      where: { empresaId_codigo: { empresaId, codigo } },
    })
    if (exists) throw new ConflictException(`Ya existe la cuenta contable con código ${codigo}`)

    return this.prisma.cuentaPUC.create({
      data: {
        empresaId,
        codigo,
        nombre,
        nivel,
        codigoPadre,
        naturaleza,
        tipo,
        requiereNit: Boolean(data.requiereNit),
        requiereCentro: Boolean(data.requiereCentro),
        ajustable: Boolean(data.ajustable),
        activo: data.activo !== false,
      },
    })
  }

  async update(id: number, data: any, empresaId: number) {
    const c = await this.findOne(id, empresaId)

    // Regla Contable: Clase y Grupo son intocables y no se pueden modificar
    if (c.nivel <= 2) {
      throw new BadRequestException(
        'Las Clases (Nivel 1) y los Grupos (Nivel 2) son cuentas estructurales e intocables del PUC colombiano y no pueden ser modificadas.',
      )
    }

    // Verificar si la cuenta ya tiene movimientos contables registrados
    const movimientos = await this.prisma.comprobanteLinea.count({ where: { cuentaId: c.id } })
    if (movimientos > 0) {
      if (data.codigo && String(data.codigo).trim() !== c.codigo) {
        throw new BadRequestException(
          `No se puede cambiar el código de la cuenta ${c.codigo} porque tiene ${movimientos} movimiento(s) contable(s) registrado(s).`,
        )
      }
      if (data.naturaleza && data.naturaleza !== c.naturaleza) {
        throw new BadRequestException(
          `No se puede alterar la naturaleza contable (${c.naturaleza}) de una cuenta con movimientos históricos.`,
        )
      }
      if (data.tipo && String(data.tipo).trim() !== c.tipo) {
        throw new BadRequestException(
          `No se puede alterar el tipo (${c.tipo}) de una cuenta con movimientos contables registrados.`,
        )
      }
    }

    const updateData: any = {}
    if (data.nombre !== undefined) updateData.nombre = String(data.nombre).trim()
    if (data.nivel !== undefined && movimientos === 0) {
      const nuevoNivel = Number(data.nivel)
      if (nuevoNivel <= 2) {
        throw new BadRequestException('No se puede asignar un nivel 1 (Clase) o 2 (Grupo).')
      }
      updateData.nivel = nuevoNivel
    }
    if (data.codigoPadre !== undefined && movimientos === 0) {
      updateData.codigoPadre = data.codigoPadre?.trim() ? String(data.codigoPadre).trim() : null
    }
    if (data.naturaleza !== undefined && movimientos === 0) {
      updateData.naturaleza = data.naturaleza === 'CREDITO' ? 'CREDITO' : 'DEBITO'
    }
    if (data.tipo !== undefined && movimientos === 0) {
      updateData.tipo = String(data.tipo).trim()
    }
    if (data.requiereNit !== undefined) updateData.requiereNit = Boolean(data.requiereNit)
    if (data.requiereCentro !== undefined) updateData.requiereCentro = Boolean(data.requiereCentro)
    if (data.ajustable !== undefined) updateData.ajustable = Boolean(data.ajustable)
    if (data.activo !== undefined) updateData.activo = Boolean(data.activo)

    return this.prisma.cuentaPUC.update({ where: { id: Number(id) }, data: updateData })
  }

  async toggle(id: number, empresaId: number) {
    const c = await this.findOne(id, empresaId)

    // Regla Contable: Clase y Grupo son intocables y no se pueden desactivar
    if (c.nivel <= 2) {
      throw new BadRequestException(
        'Las Clases (Nivel 1) y los Grupos (Nivel 2) son estructurales e intocables del PUC y deben permanecer siempre activas.',
      )
    }

    // Si se va a desactivar, verificar que no tenga subcuentas o auxiliares activos dependientes
    if (c.activo) {
      const hijasActivas = await this.prisma.cuentaPUC.count({
        where: { empresaId, codigoPadre: c.codigo, activo: true },
      })
      if (hijasActivas > 0) {
        throw new BadRequestException(
          `No se puede desactivar la cuenta ${c.codigo} porque tiene ${hijasActivas} subcuenta(s) o cuenta(s) hija(s) activa(s).`,
        )
      }
    }

    return this.prisma.cuentaPUC.update({ where: { id: Number(id) }, data: { activo: !c.activo } })
  }

  /**
   * Sembrar el PUC estándar colombiano para una empresa.
   * Idempotente — omite cuentas que ya existen.
   */
  async seed(empresaId: number) {
    let creadas = 0
    let omitidas = 0
    for (const item of PUC_SEED) {
      const exists = await this.prisma.cuentaPUC.findUnique({
        where: { empresaId_codigo: { empresaId, codigo: item.codigo } },
      })
      if (!exists) {
        await this.prisma.cuentaPUC.create({ data: { ...item, empresaId } })
        creadas++
      } else {
        omitidas++
      }
    }
    return { creadas, omitidas, total: PUC_SEED.length }
  }

  // Árbol de cuentas (para selector jerárquico en UI)
  async arbol(empresaId: number) {
    const cuentas = await this.prisma.cuentaPUC.findMany({
      where: { empresaId, activo: true },
      orderBy: { codigo: 'asc' },
    })

    const map = new Map<string, any>()
    cuentas.forEach(c => map.set(c.codigo, { ...c, hijos: [] }))

    const raices: any[] = []
    cuentas.forEach(c => {
      if (c.codigoPadre && map.has(c.codigoPadre)) {
        map.get(c.codigoPadre).hijos.push(map.get(c.codigo))
      } else if (!c.codigoPadre) {
        raices.push(map.get(c.codigo))
      }
    })
    return raices
  }

  // Cuentas auxiliares para comprobantes (solo cuentas imputables, nivel >= 3 y nunca clases ni grupos)
  cuentasAuxiliares(empresaId: number, q?: string) {
    return this.prisma.cuentaPUC.findMany({
      where: {
        empresaId,
        nivel: { gte: 3 }, // Nunca clase (1) ni grupo (2)
        activo: true,
        ...(q
          ? {
              OR: [
                { codigo: { startsWith: q } },
                { nombre: { contains: q, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      orderBy: { codigo: 'asc' },
      take: 50,
    })
  }
}
