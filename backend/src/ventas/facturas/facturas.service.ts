import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common'
import { PrismaService } from '../../prisma/prisma.service'
import { CreateFacturaDto } from './dto/factura.dto'
import { CufeService } from './cufe.service'
import { UblService } from './ubl.service'
import { MovimientosService } from '../../inventario/movimientos/movimientos.service'
import { calcularItem, calcularTotales } from '../cotizaciones/cotizaciones.service'
import { AuditoriaErpService } from '../../auditoria-erp/auditoria-erp.service'

import { RecibosService } from '../recibos/recibos.service'
import {
  getColombiaDateParts,
  getFechaColombiaISO,
  getHoraColombiaDIAN,
  parseFinDiaColombia,
  parseInicioDiaColombia,
} from '../../common/utils/timezone.util'

const INCLUDE_FULL = {
  cliente: true,
  empresa: true,
  bodega: { select: { nombre: true, codigo: true } },
  resolucion: true,
  pedido: true,
  documentoConfig: true,
  documentoCxc: true,
  reciboCaja: true,
  items: {
    include: { producto: { select: { sku: true, referencia: true, nombre: true, costoPromedio: true, unidadMedida: { select: { abreviatura: true } } } } },
    orderBy: { orden: 'asc' as const },
  },
  recibos: { include: { recibo: { select: { numero: true, fecha: true, valor: true } } } },
}

@Injectable()
export class FacturasService {
  constructor(
    private prisma: PrismaService,
    private cufeService: CufeService,
    private ublService: UblService,
    private movimientos: MovimientosService,
    private auditoria: AuditoriaErpService,
    private recibos: RecibosService,
  ) {}

  findAll(empresaId: number, params?: { clienteId?: number; estado?: string; desde?: string; hasta?: string }) {
    return this.prisma.facturaVenta.findMany({
      where: {
        empresaId,
        ...(params?.clienteId ? { clienteId: params.clienteId } : {}),
        ...(params?.estado ? { estado: params.estado } : {}),
        ...(params?.desde || params?.hasta ? {
          fecha: {
            ...(params.desde ? { gte: parseInicioDiaColombia(params.desde) } : {}),
            ...(params.hasta ? { lte: parseFinDiaColombia(params.hasta) } : {}),
          },
        } : {}),
      },
      include: {
        cliente: { select: { nombre: true, numeroDocumento: true } },
        _count: { select: { items: true } },
        documentoConfig: { select: { nombre: true, prefijo: true, sigla: true } },
        documentoCxc: { select: { nombre: true, prefijo: true, sigla: true } },
        reciboCaja: { select: { numero: true, valor: true } },
      },
      orderBy: { createdAt: 'desc' },
    })
  }

  async findOne(id: number, empresaId: number) {
    const f = await this.prisma.facturaVenta.findFirst({
      where: { id, empresaId },
      include: INCLUDE_FULL,
    })
    if (!f) throw new NotFoundException('Factura no encontrada')
    return f
  }

  async create(dto: CreateFacturaDto, empresaId: number, usuarioId: number) {
    if (!Array.isArray(dto.items) || dto.items.length === 0) {
      throw new BadRequestException('Debe agregar al menos un ítem para crear la factura')
    }

    const parseFechaDoc = (raw?: string): Date => {
      if (!raw) return new Date()
      const str = String(raw).trim()
      const parsed = str.includes('T') ? new Date(str) : new Date(`${str}T12:00:00-05:00`)
      return isNaN(parsed.getTime()) ? new Date() : parsed
    }

    const totales = calcularTotales(dto.items)

    const nuevaFactura = await this.prisma.$transaction(async (tx) => {
      // Validar que el cliente pertenezca a la empresa y esté activo
      const cliente = await tx.tercero.findFirst({
        where: { id: dto.clienteId, empresaId, activo: true },
      })
      if (!cliente) {
        throw new BadRequestException('El cliente seleccionado no pertenece a su empresa o se encuentra inactivo')
      }

      // Validar que la bodega pertenezca a la empresa y esté activa
      const bodega = await tx.bodega.findFirst({
        where: { id: dto.bodegaId, empresaId, activo: true },
        select: { id: true },
      })
      if (!bodega) {
        throw new BadRequestException('La bodega seleccionada no existe, está inactiva o no pertenece a su empresa')
      }

      if (dto.vendedorId) {
        const vendedor = await tx.tercero.findFirst({
          where: { id: dto.vendedorId, empresaId, activo: true },
        })
        if (!vendedor) {
          throw new BadRequestException('El vendedor asignado no pertenece a su empresa o se encuentra inactivo')
        }
      }

      // ── 1. Anclaje a DocumentoConfig (Por ahora exclusivamente FV) ─────────────
      let numero = dto.numero
      let documentoConfigId: number | null = dto.documentoConfigId ?? null

      const resolverNumeroLibreFactura = async (pref: string, inicial: number) => {
        let n = Math.max(1, Number(inicial) || 1)
        let candidato = `${pref}-${n}`
        while (await tx.facturaVenta.findFirst({ where: { empresaId, numero: candidato }, select: { id: true } })) {
          n += 1
          candidato = `${pref}-${n}`
        }
        return { numeroLibre: candidato, siguiente: n + 1 }
      }

      if (documentoConfigId) {
        const docConfig = await tx.documentoConfig.findFirst({
          where: { id: documentoConfigId, empresaId, estado: 'ACTIVO' },
        })
        if (!docConfig) {
          throw new BadRequestException('El documento de configuración seleccionado no existe o se encuentra inactivo')
        }
        if (docConfig.sigla !== 'FV') {
          throw new BadRequestException('Por el momento solo es posible anclar facturas a documentos tipo FV (Factura de Venta)')
        }
        const pref = docConfig.prefijo || docConfig.sigla || 'FV'
        const sigNum = docConfig.consecutivoSiguiente ?? docConfig.consecutivoInicial ?? 1
        const { numeroLibre, siguiente } = await resolverNumeroLibreFactura(pref, sigNum)
        numero = numeroLibre
        await tx.documentoConfig.update({
          where: { id: docConfig.id },
          data: { consecutivoSiguiente: siguiente },
        })
      } else {
        // Si no se envió documentoConfigId, buscar el documento FV predeterminado
        const defaultDoc = await tx.documentoConfig.findFirst({
          where: { empresaId, sigla: 'FV', estado: 'ACTIVO' },
          orderBy: { id: 'asc' },
        })
        if (defaultDoc) {
          documentoConfigId = defaultDoc.id
          const pref = defaultDoc.prefijo || defaultDoc.sigla || 'FV'
          const sigNum = defaultDoc.consecutivoSiguiente ?? defaultDoc.consecutivoInicial ?? 1
          const { numeroLibre, siguiente } = await resolverNumeroLibreFactura(pref, sigNum)
          numero = numeroLibre
          await tx.documentoConfig.update({
            where: { id: defaultDoc.id },
            data: { consecutivoSiguiente: siguiente },
          })
        } else if (!numero) {
          numero = await this.generarNumero(empresaId, dto.tipoDocumento || 'FV', tx)
        }
      }

      // Obtener costos actuales (CPP) y bandera manejaBodega de los productos
      const productosIds = [...new Set(dto.items.map(i => i.productoId))]
      const productos = await tx.producto.findMany({
        where: { id: { in: productosIds }, empresaId },
        select: { id: true, costoPromedio: true, manejaBodega: true },
      })
      if (productos.length !== productosIds.length) {
        throw new BadRequestException('Uno o más productos seleccionados no existen o no pertenecen a su empresa')
      }
      const prodMap = new Map(productos.map(p => [p.id, p]))
      const costoMap = new Map(productos.map(p => [p.id, Number(p.costoPromedio)]))

      const itemsConCosto = dto.items.map((item, idx) => {
        const r = calcularItem(item)
        const costoUnit = costoMap.get(item.productoId) ?? 0
        return {
          productoId: item.productoId,
          descripcion: item.descripcion,
          unidad: item.unidad ?? 'UND',
          cantidad: item.cantidad,
          precioUnitario: item.precioUnitario,
          descuentoPct: item.descuentoPct ?? 0,
          descuentoValor: r.descuentoValor,
          tipoIva: item.tipoIva,
          baseIva: r.baseIva,
          ivaValor: r.ivaValor,
          subtotal: r.subtotal,
          total: r.total,
          costoUnitario: costoUnit,
          costoTotal: costoUnit * Number(item.cantidad),
          orden: item.orden ?? idx,
        }
      })

      const totalPagar = totales.total - Number(dto.retefuente ?? 0) - Number(dto.reteiva ?? 0) - Number(dto.reteica ?? 0)

      // ── 2. Manejo de Formas de Pago, Cuentas por Cobrar (CXC) y Recibos de Caja (RC) ──
      let estado = 'EMITIDA'
      let saldo = totalPagar
      let totalPagado = 0
      let numeroCxc: string | null = null
      let documentoCxcId: number | null = dto.documentoCxcId ?? null
      let reciboCajaCreado: any = null

      const fpConfig = await tx.formaPago.findFirst({
        where: { empresaId, codigo: dto.formaPago },
      })
      const esCredito = fpConfig ? fpConfig.generaCartera : (dto.formaPago === 'CREDITO')

      if (esCredito) {
        // En ventas a CRÉDITO: Generar documento de Cuenta por Cobrar [CXC]
        if (documentoCxcId) {
          const cxcDoc = await tx.documentoConfig.findFirst({
            where: { id: documentoCxcId, empresaId, sigla: 'CXC', estado: 'ACTIVO' },
          })
          if (cxcDoc) {
            const cxcPref = cxcDoc.prefijo || 'CXC'
            const cxcNum = cxcDoc.consecutivoSiguiente ?? cxcDoc.consecutivoInicial ?? 1
            numeroCxc = `${cxcPref}-${cxcNum}`
            await tx.documentoConfig.update({
              where: { id: cxcDoc.id },
              data: { consecutivoSiguiente: cxcNum + 1 },
            })
          }
        } else {
          // Buscar si existe documento CXC configurado por defecto
          const defaultCxc = await tx.documentoConfig.findFirst({
            where: { empresaId, sigla: 'CXC', estado: 'ACTIVO' },
            orderBy: { id: 'asc' },
          })
          if (defaultCxc) {
            documentoCxcId = defaultCxc.id
            const cxcPref = defaultCxc.prefijo || 'CXC'
            const cxcNum = defaultCxc.consecutivoSiguiente ?? defaultCxc.consecutivoInicial ?? 1
            numeroCxc = `${cxcPref}-${cxcNum}`
            await tx.documentoConfig.update({
              where: { id: defaultCxc.id },
              data: { consecutivoSiguiente: cxcNum + 1 },
            })
          }
        }
        estado = 'EMITIDA'
        saldo = totalPagar
        totalPagado = 0
      } else {
        // En ventas a CONTADO: Opción de generar Recibo de Caja (RC) inmediatamente
        if (dto.generarReciboCaja) {
          let rcDocId: number | null = dto.documentoReciboConfigId ?? null
          let rcDoc: any = null

          if (rcDocId) {
            rcDoc = await tx.documentoConfig.findFirst({
              where: { id: rcDocId, empresaId, sigla: 'RC', estado: 'ACTIVO' },
            })
          }
          if (!rcDoc) {
            rcDoc = await tx.documentoConfig.findFirst({
              where: { empresaId, sigla: 'RC', estado: 'ACTIVO' },
              orderBy: { id: 'asc' },
            })
            if (rcDoc) rcDocId = rcDoc.id
          }

          let numeroRc = ''
          if (rcDoc) {
            const rcPref = rcDoc.prefijo || 'RC'
            let rcNum = Math.max(1, Number(rcDoc.consecutivoSiguiente ?? rcDoc.consecutivoInicial ?? 1) || 1)
            numeroRc = `${rcPref}-${rcNum}`
            while (await tx.reciboCaja.findFirst({ where: { empresaId, numero: numeroRc }, select: { id: true } })) {
              rcNum += 1
              numeroRc = `${rcPref}-${rcNum}`
            }
            await tx.documentoConfig.update({
              where: { id: rcDoc.id },
              data: { consecutivoSiguiente: rcNum + 1 },
            })
          } else {
            const { year } = getColombiaDateParts()
            const lastRc = await tx.reciboCaja.findFirst({ where: { empresaId }, orderBy: { id: 'desc' } })
            const parsedLast = lastRc ? parseInt(lastRc.numero.split('-').pop() ?? '0', 10) : 0
            let seq = Number.isFinite(parsedLast) && parsedLast > 0 ? parsedLast + 1 : 1
            numeroRc = `RC-${year}-${seq}`
            while (await tx.reciboCaja.findFirst({ where: { empresaId, numero: numeroRc }, select: { id: true } })) {
              seq += 1
              numeroRc = `RC-${year}-${seq}`
            }
          }

          reciboCajaCreado = await tx.reciboCaja.create({
            data: {
              empresaId,
              numero: numeroRc,
              clienteId: dto.clienteId,
              valor: totalPagar,
              medioPago: dto.medioPago || 'EFECTIVO',
              concepto: `Pago Factura ${numero} Contado`,
              documentoConfigId: rcDocId,
              usuarioId,
            },
            include: { cliente: true },
          })

          estado = 'PAGADA'
          saldo = 0
          totalPagado = totalPagar
        } else {
          // Opción de NO generar RC ahora: La factura queda normal con saldo pendiente para cruzarse luego en tesorería
          estado = 'EMITIDA'
          saldo = totalPagar
          totalPagado = 0
        }
      }

      const factura = await tx.facturaVenta.create({
        data: {
          empresaId,
          numero,
          documentoConfigId,
          documentoCxcId,
          numeroCxc,
          reciboCajaId: reciboCajaCreado ? reciboCajaCreado.id : null,
          clienteId: dto.clienteId,
          bodegaId: dto.bodegaId,
          cotizacionId: dto.cotizacionId,
          pedidoId: dto.pedidoId,
          fecha: parseFechaDoc(dto.fecha),
          fechaVencimiento: dto.fechaVencimiento ? parseFechaDoc(dto.fechaVencimiento) : parseFechaDoc(dto.fecha),
          formaPago: dto.formaPago,
          medioPago: dto.medioPago,
          retefuente: dto.retefuente ?? 0,
          reteiva: dto.reteiva ?? 0,
          reteica: dto.reteica ?? 0,
          notas: dto.notas,
          usuarioId,
          estado,
          saldo,
          totalPagado,
          vendedorNombre: dto.vendedorNombre,
          vendedorId: dto.vendedorId,
          atendidoPor: dto.atendidoPor,
          canal: dto.canal,
          nivel: dto.nivel,
          imprimeDcto: dto.imprimeDcto ?? true,
          tipoDocumento: dto.tipoDocumento ?? 'FV',
          direccion: dto.direccion,
          sucursalCliente: dto.sucursalCliente,
          cufe: null,
          qrUrl: null,
          xmlDIAN: null,
          estadoDIAN: 'PENDIENTE',
          numeroDIAN: null,
          prefijoDIAN: null,
          resolucionId: null,
          ...totales,
          items: { create: itemsConCosto },
        },
        include: INCLUDE_FULL,
      })

      // Si se generó Recibo de Caja inmediatamente, vincular cruce y asiento contable de tesorería
      if (reciboCajaCreado) {
        await tx.reciboCajaFactura.create({
          data: {
            reciboId: reciboCajaCreado.id,
            facturaId: factura.id,
            valor: totalPagar,
          },
        })
        await this.recibos.crearAsientoRecibo(tx, reciboCajaCreado, empresaId, usuarioId)
      }

      // Si viene de cotización, marcarla como FACTURADA
      if (dto.cotizacionId) {
        await tx.cotizacion.update({
          where: { id: dto.cotizacionId },
          data: { estado: 'FACTURADA' },
        })
      }

      // Si viene de pedido, marcarlo como FACTURADO
      if (dto.pedidoId) {
        await tx.pedidoVenta.update({
          where: { id: dto.pedidoId },
          data: { estado: 'FACTURADO' },
        })
      }

      // ── 3. Descontar inventario (Kardex inmediato) ──────────────────────────────
      for (const item of factura.items as any[]) {
        const prod = prodMap.get(item.productoId)
        if (prod && prod.manejaBodega === false) continue
        await this.movimientos.registrarSalidaInterna(tx, {
          empresaId,
          productoId: item.productoId,
          bodegaId: factura.bodegaId,
          cantidad: Number(item.cantidad),
          concepto: `Factura ${factura.numero}`,
          tipo: 'VENTA',
          usuarioId,
          referenciaId: factura.numero,
          referenciaTipo: 'FACTURA_VENTA',
          numeroMov: `VTA-${factura.numero}-${item.id}`,
        })
      }

      // ── 4. Generar asiento contable automático inmediato ────────────────────────
      await this.crearAsientoFactura(factura as any, empresaId, usuarioId, tx)

      return factura
    })

    // ── 5. Registrar log de auditoría ──────────────────────────────────────────
    await this.auditoria.log(empresaId, {
      modulo: 'VENTAS',
      accion: 'FACTURA_CREAR',
      entidad: 'FacturaVenta',
      entidadId: String(nuevaFactura.id),
      descripcion: `Creada factura de venta ${nuevaFactura.numero} por valor de $${nuevaFactura.total}`,
      valorAntes: undefined,
      valorDespues: JSON.parse(JSON.stringify(nuevaFactura)),
      usuarioId,
    });

    return nuevaFactura
  }

  async emitir(id: number, empresaId: number, usuarioId: number) {
    const factura = await this.findOne(id, empresaId)
    if (factura.estado !== 'CREADA') {
      throw new BadRequestException('Solo se pueden emitir facturas en estado CREADA')
    }

    // ── 1. Generar CUFE + XML DIAN ────────────────────────────────────────────
    const config = await this.prisma.configuracionDIAN.findUnique({
      where: { empresaId },
      include: {
        resoluciones: {
          where: { tipoDocumento: '01', activo: true, fechaVigencia: { gte: new Date() } },
          orderBy: { id: 'desc' },
          take: 1,
        },
      },
    })

    let cufe: string | null = null
    let qrUrl: string | null = null
    let xmlDIAN: string | null = null
    let numeroDIAN: number | null = factura.numeroDIAN
    let prefijoDIAN: string | null = factura.prefijoDIAN
    let resolucionId: number | null = factura.resolucionId

    if (config?.activo && config.resoluciones.length > 0) {
      let res = config.resoluciones[0]
      if (!resolucionId) {
        const updated = await this.prisma.resolucionDIAN.update({
          where: { id: res.id },
          data: { numeroCurrent: { increment: 1 } },
        })
        numeroDIAN = updated.numeroCurrent
        prefijoDIAN = res.prefijo
        resolucionId = res.id
      } else {
        const specificRes = await this.prisma.resolucionDIAN.findUnique({
          where: { id: resolucionId },
        })
        if (specificRes) {
          res = specificRes
        }
      }

      const empresa = await this.prisma.empresa.findUnique({ where: { id: empresaId } })
      const cliente = factura.cliente as any
      const nitOFE = empresa!.nit.replace(/[^0-9]/g, '').replace(/-.*/, '')
      const ambiente = config.ambiente === 'PRODUCCION' ? '1' : '2'
      const numFac = `${prefijoDIAN}${numeroDIAN}`
      const now = new Date()
      const fecFac = getFechaColombiaISO(now)
      const horFac = getHoraColombiaDIAN(now)

      cufe = this.cufeService.calcularCufe({
        numFac,
        fecFac,
        horFac,
        valFac: Number(factura.subtotal) - Number(factura.descuento),
        valImp1: Number(factura.iva19) + Number(factura.iva5),
        valImp2: 0,
        valImp3: 0,
        valTot: Number(factura.total),
        nitOFE,
        numAdq: cliente.numeroDocumento,
        claveTecnica: res.claveTecnica,
        ambiente,
      })

      const secCode = this.cufeService.calcularSoftwareSecurityCode(
        config.softwareId ?? '', config.softwarePin ?? '', numFac
      )
      qrUrl = this.cufeService.qrUrl(cufe, ambiente)

      xmlDIAN = this.ublService.buildFacturaXml({
        empresa: { ...empresa!, digitoVerificacion: empresa!.digitoVerificacion },
        cliente,
        factura: { 
          ...factura, 
          numeroDIAN, 
          prefijoDIAN,
          numero: numFac, 
          formaPago: factura.formaPago, 
          medioPago: factura.medioPago,
          fecha: now,
        },
        items: factura.items as any[],
        resolucion: res,
        config,
        cufe,
        qrUrl,
        softwareSecurityCode: secCode,
      })
    }

    // Nota: El descuento de inventario y el asiento contable ya se crearon en el método `create` al quedar la factura en estado `CREADA`

    // ── 2. Actualizar factura a EMITIDA ────────────────────────────────────────
    const updated = await this.prisma.facturaVenta.update({
      where: { id },
      data: {
        estado: 'EMITIDA',
        cufe,
        qrUrl,
        xmlDIAN,
        estadoDIAN: cufe ? 'GENERADA' : 'PENDIENTE',
        numeroDIAN,
        prefijoDIAN,
        resolucionId,
        numero: (numeroDIAN && prefijoDIAN !== null)
          ? `${prefijoDIAN}${numeroDIAN}`
          : factura.numero,
      },
      include: INCLUDE_FULL,
    })

    // ── 3. Registrar log de auditoría ──────────────────────────────────────────
    await this.auditoria.log(empresaId, {
      modulo: 'VENTAS',
      accion: 'FACTURA_EMITIR_DIAN',
      entidad: 'FacturaVenta',
      entidadId: String(updated.id),
      descripcion: `Factura de venta ${updated.numero} emitida exitosamente a la DIAN. CUFE: ${cufe || 'N/A'}`,
      valorAntes: JSON.parse(JSON.stringify(factura)),
      valorDespues: JSON.parse(JSON.stringify(updated)),
      usuarioId,
    });

    return updated;
  }

  async anular(id: number, empresaId: number, usuarioId?: number) {
    const f = await this.findOne(id, empresaId)
    if (!['CREADA', 'EMITIDA'].includes(f.estado)) {
      throw new BadRequestException('No se puede anular una factura PAGADA o ya ANULADA')
    }
    const updated = await this.prisma.facturaVenta.update({ where: { id }, data: { estado: 'ANULADA' } })

    // ── 3. Registrar log de auditoría ──────────────────────────────────────────
    await this.auditoria.log(empresaId, {
      modulo: 'VENTAS',
      accion: 'FACTURA_ANULAR',
      entidad: 'FacturaVenta',
      entidadId: String(updated.id),
      descripcion: `Factura de venta ${updated.numero} anulada por el usuario`,
      valorAntes: JSON.parse(JSON.stringify(f)),
      valorDespues: JSON.parse(JSON.stringify(updated)),
      usuarioId,
    });

    return updated;
  }

  async getXml(id: number, empresaId: number): Promise<string> {
    const f = await this.findOne(id, empresaId)
    if (!f.xmlDIAN) throw new NotFoundException('Esta factura no tiene XML DIAN generado')
    return f.xmlDIAN
  }
  private async crearAsientoFactura(factura: any, empresaId: number, usuarioId: number, tx?: any) {
    const client = tx || this.prisma;
    // ── 1. Determinar cuenta de cargo (Clientes o Caja/Banco) ─────────────────
    let cuentaCargoId: number | null = null;
    let cuentaCargoCodigo = '1305'; // fallback por defecto si no cuadra nada

    // Consultar Forma de Pago
    const fp = await client.formaPago.findFirst({
      where: { empresaId, codigo: factura.formaPago },
    });

    const esCredito = fp ? fp.generaCartera : (factura.formaPago !== 'CONTADO');

    if (esCredito) {
      cuentaCargoCodigo = '1305';
    } else {
      const mp = await client.medioPago.findFirst({
        where: { empresaId, codigo: factura.medioPago },
        include: { cajaBanco: true },
      });

      if (mp?.cajaBanco?.cuentaPUC) {
        cuentaCargoCodigo = mp.cajaBanco.cuentaPUC;
      } else {
        cuentaCargoCodigo = '110505';
      }
    }

    // Asegurar que la cuenta contable existe en el PUC
    let dbCuentaCargo = await client.cuentaPUC.findFirst({
      where: { empresaId, codigo: cuentaCargoCodigo, activo: true },
      select: { id: true },
    });

    if (!dbCuentaCargo) {
      dbCuentaCargo = await client.cuentaPUC.findFirst({
        where: { empresaId, codigo: esCredito ? '1305' : '1105', activo: true },
        select: { id: true },
      }) ?? await client.cuentaPUC.findFirst({
        where: { empresaId, codigo: { startsWith: esCredito ? '13' : '11' }, activo: true },
        select: { id: true },
      });
    }

    cuentaCargoId = dbCuentaCargo?.id ?? null;

    // Buscar cuentas PUC necesarias
    const codigos = ['135515', '135517', '135518', '413505', '4135', '240801', '240802', '613505', '1435']
    const cuentas = await client.cuentaPUC.findMany({
      where: { empresaId, codigo: { in: codigos }, activo: true },
      select: { id: true, codigo: true },
    })
    const byCode = new Map<string, number>(cuentas.map((c: any) => [c.codigo as string, c.id as number]))

    const get = (pref: string) => byCode.get(pref) ?? null

    const cClientes  = cuentaCargoId
    const cRete      = get('135515')
    const cReteIva   = get('135517')
    const cReteIca   = get('135518')
    const cIngresos  = get('413505') ?? get('4135')
    const cIva19     = get('240801')
    const cIva5      = get('240802')
    const cCostoVta  = get('613505')
    const cInventario = get('1435')

    // Valores
    const iva19      = Number(factura.iva19 ?? 0)
    const iva5       = Number(factura.iva5  ?? 0)
    const base       = Number(factura.subtotal) - Number(factura.descuento ?? 0)
    const retefuente = Number(factura.retefuente ?? 0)
    const reteiva    = Number(factura.reteiva    ?? 0)
    const reteica    = Number(factura.reteica    ?? 0)
    const saldo      = Number(factura.total) - retefuente - reteiva - reteica
    const costoTotal = factura.items.reduce((s: number, i: any) => s + Number(i.costoTotal ?? 0), 0)

    const lineas: { cuentaId: number; descripcion: string; debito: number; credito: number }[] = []

    const push = (cuentaId: number | null, descripcion: string, debito: number, credito: number) => {
      if (!cuentaId || (debito === 0 && credito === 0)) return
      lineas.push({ cuentaId, descripcion, debito, credito })
    }

    // Débitos
    push(cClientes,  `Factura ${factura.numero}`, saldo,      0)
    push(cRete,      `ReteFuente Fact ${factura.numero}`,  retefuente, 0)
    push(cReteIva,   `ReteIVA Fact ${factura.numero}`,     reteiva,    0)
    push(cReteIca,   `ReteICA Fact ${factura.numero}`,     reteica,    0)

    // Créditos
    // Crédito a Ingresos por producto (Grupo contable)
    for (const item of factura.items) {
      const product = await client.producto.findUnique({
        where: { id: item.productoId },
        include: { grupo: true }
      })

      let cIngresoItem = cIngresos
      const customIngresoCode = (product?.grupo?.contable as any)?.ingresoEnVentas
      if (customIngresoCode) {
        const customAcc = await client.cuentaPUC.findFirst({
          where: { empresaId, codigo: customIngresoCode }
        })
        if (customAcc) cIngresoItem = customAcc.id
      }

      // item.subtotal ya viene neto de descuento desde calcularItem()
      const itemMonto = Number(item.subtotal)
      if (itemMonto > 0 && cIngresoItem) {
        push(cIngresoItem, `Venta Fact ${factura.numero} - ${item.descripcion}`, 0, itemMonto)
      }
    }

    push(cIva19,     `IVA 19% Fact ${factura.numero}`,     0, iva19)
    push(cIva5,      `IVA 5% Fact ${factura.numero}`,      0, iva5)

    // Asiento de costo de ventas por producto (Grupo contable / Clasificación)
    for (const item of factura.items) {
      const cTotal = Number(item.costoTotal || 0)
      if (cTotal > 0) {
        const product = await client.producto.findUnique({
          where: { id: item.productoId },
          include: { clasificacion: true, grupo: true }
        })

        let cInvId = cInventario
        const customInvCode = (product?.grupo?.contable as any)?.inventarioVenta
        if (customInvCode) {
          const customInv = await client.cuentaPUC.findFirst({
            where: { empresaId, codigo: customInvCode }
          })
          if (customInv) cInvId = customInv.id
        } else if (product?.clasificacion?.pucCuenta) {
          const customInv = await client.cuentaPUC.findFirst({
            where: { empresaId, codigo: product.clasificacion.pucCuenta }
          })
          if (customInv) cInvId = customInv.id
        }

        let cCostoVtaId = cCostoVta
        const customCostoCode = (product?.grupo?.contable as any)?.costoEnVentas
        if (customCostoCode) {
          const customCosto = await client.cuentaPUC.findFirst({
            where: { empresaId, codigo: customCostoCode }
          })
          if (customCosto) cCostoVtaId = customCosto.id
        }

        push(cCostoVtaId, `Costo Venta Fact ${factura.numero} - ${item.descripcion}`, cTotal, 0)
        push(cInvId, `Salida inventario Fact ${factura.numero} - ${item.descripcion}`, 0, cTotal)
      }
    }

    if (lineas.length < 2) return // No hay PUC sembrado, omitir silenciosamente

    const totalDB = lineas.reduce((a, l) => a + l.debito,  0)
    const totalCR = lineas.reduce((a, l) => a + l.credito, 0)
    if (Math.abs(totalDB - totalCR) > 0.01) return // No cuadra (datos incompletos), omitir

    // Encontrar o crear período contable en hora Colombia (UTC-5)
    const fecha = new Date(factura.fecha)
    const { year: anio, month: mes } = getColombiaDateParts(fecha)
    const periodo = await client.periodoContable.upsert({
      where: { empresaId_anio_mes: { empresaId, anio, mes } },
      create: { empresaId, anio, mes, estado: 'ABIERTO' },
      update: {},
    })

    // Número de comprobante único (evita colisión FV-YYYY-1 al buscar tipo 'FV' y 'VENTA')
    const ultimo = await client.comprobante.findFirst({
      where: { empresaId, tipo: { in: ['FV', 'VENTA'] } },
      orderBy: { id: 'desc' },
      select: { numero: true },
    })
    const parsedSeq = ultimo ? parseInt(ultimo.numero.split('-').pop() ?? '0', 10) : 0
    let seq = Number.isFinite(parsedSeq) && parsedSeq > 0 ? parsedSeq + 1 : 1
    let numero = `FV-${anio}-${seq}`
    while (await client.comprobante.findFirst({ where: { empresaId, numero }, select: { id: true } })) {
      seq += 1
      numero = `FV-${anio}-${seq}`
    }

    const comp = await client.comprobante.create({
      data: {
        empresaId,
        tipo: 'FV',
        numero,
        fecha,
        concepto: `Factura de venta ${factura.numero}`,
        estado: 'APROBADO',
        periodoId: periodo.id,
        usuarioId,
        referenciaId: factura.id,
        referenciaTipo: 'FACTURA_VENTA',
        lineas: { create: lineas },
      },
    })

    await client.facturaVenta.update({
      where: { id: factura.id },
      data: { comprobanteId: comp.id },
    })
  }

  private async generarNumero(empresaId: number, tipoDocumento = 'FV', tx?: any): Promise<string> {
    const client = tx || this.prisma
    const last = await client.facturaVenta.findFirst({
      where: { empresaId, tipoDocumento },
      orderBy: { id: 'desc' },
    })
    const { year } = getColombiaDateParts()
    const parsed = last ? parseInt(last.numero.split('-').pop() ?? '0', 10) : 0
    let seq = Number.isFinite(parsed) && parsed > 0 ? parsed + 1 : 1
    const prefix = tipoDocumento === 'FVE' ? 'FVE' : 'FV'
    let candidate = `${prefix}-${year}-${seq}`
    while (await client.facturaVenta.findFirst({ where: { empresaId, numero: candidate }, select: { id: true } })) {
      seq += 1
      candidate = `${prefix}-${year}-${seq}`
    }
    return candidate
  }
}
