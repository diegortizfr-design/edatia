import {
  Injectable, NotFoundException, BadRequestException, ForbiddenException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { StockService } from '../stock/stock.service';
import { AuditLogService } from '../../audit-log/audit-log.service';
import {
  EntradaManualDto, SalidaManualDto, AjusteDto, TrasladoDto, TrasladoItemDto,
  DevolucionProveedorDto, DevolucionClienteDto, ModificarKardexManualDto,
  AjusteTomaFisicaBatchDto,
} from './dto/movimiento.dto';
import { Decimal } from '@prisma/client/runtime/library';
import { calcularNuevoCPP } from '../common/costo-promedio.helper';

@Injectable()
export class MovimientosService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly stock: StockService,
    private readonly auditLog: AuditLogService,
  ) {}

  /**
   * Registra una salida de inventario de forma centralizada.
   * Puede ser llamada desde otros servicios dentro de una transacción.
   */
  async registrarSalidaInterna(
    tx: any,
    data: {
      empresaId: number;
      productoId: number;
      bodegaId: number;
      cantidad: number;
      concepto: string;
      tipo: string;
      referenciaId?: string;
      referenciaTipo?: string;
      usuarioId?: number;
      numeroMov?: string;
      notas?: string;
      loteNumero?: string;
      seriales?: string[];
    },
  ) {
    const producto = await tx.producto.findUnique({ where: { id: data.productoId } });
    if (!producto) throw new NotFoundException('Producto no encontrado');

    const stock = await this.getOrCreateStock(data.productoId, data.bodegaId, data.empresaId, tx);
    const cantidadDisponible = Number(stock.cantidad) - Number(stock.cantidadReservada ?? 0);

    // Verificar política de stock negativo
    const empresa = await tx.empresa.findUnique({
      where: { id: data.empresaId },
      select: { permiteStockNegativo: true },
    });
    const bodega = await tx.bodega.findUnique({
      where: { id: data.bodegaId },
      select: { permiteStockNegativo: true },
    });
    const permiteNegativo = (empresa?.permiteStockNegativo ?? false) && (bodega?.permiteStockNegativo ?? false);
    
    if (!permiteNegativo && cantidadDisponible < data.cantidad) {
      throw new BadRequestException(
        `Stock insuficiente para ${producto.nombre}. Disponible: ${cantidadDisponible}, solicitado: ${data.cantidad}`,
      );
    }

    const cpp = Number(producto.costoPromedio);
    const saldoAnterior = Number(stock.cantidad);
    const nuevoSaldo = saldoAnterior - data.cantidad;
    const numero = data.numeroMov || (await this.generarNumero('MOV', data.empresaId, tx));

    // 1. Actualizar Stock
    await tx.stock.update({
      where: { id: stock.id },
      data: { cantidad: { decrement: data.cantidad } },
    });

    const loteNotas = data.loteNumero ? ` [Lote: ${data.loteNumero}]` : '';
    const finalNotas = data.notas ? `${data.notas}${loteNotas}` : `${data.concepto}${loteNotas}`;

    // 2. Crear Movimiento (Kardex)
    // NOTA: Guardamos cantidad absoluta (positiva), el tipo define la dirección.
    const mov = await tx.movimientoInventario.create({
      data: {
        empresaId: data.empresaId,
        numero,
        tipo: data.tipo,
        concepto: data.concepto,
        productoId: data.productoId,
        bodegaOrigenId: data.bodegaId,
        cantidad: data.cantidad,
        costoUnitario: cpp,
        costoTotal: data.cantidad * cpp,
        saldoCantidad: nuevoSaldo,
        saldoCostoTotal: nuevoSaldo * cpp,
        saldoCpp: cpp,
        usuarioId: data.usuarioId,
        referenciaId: data.referenciaId,
        referenciaTipo: data.referenciaTipo,
        notas: finalNotas,
      },
    });

    // ── Consumo de Lotes por FEFO / Específico ──────────────────
    if (producto.manejaLotes) {
      if (data.loteNumero) {
        const lote = await tx.lote.findFirst({
          where: {
            empresaId: data.empresaId,
            productoId: data.productoId,
            bodegaId: data.bodegaId,
            numero: data.loteNumero,
          },
        });
        if (!lote) {
          if (!permiteNegativo) {
            throw new BadRequestException(`El lote ${data.loteNumero} no existe en esta bodega.`);
          } else {
            await tx.lote.create({
              data: {
                empresaId: data.empresaId,
                productoId: data.productoId,
                bodegaId: data.bodegaId,
                numero: data.loteNumero,
                cantidad: -data.cantidad,
                cantidadInicial: 0,
                activo: true,
              },
            });
          }
        } else {
          const cantLote = Number(lote.cantidad);
          if (!permiteNegativo && cantLote < data.cantidad) {
            throw new BadRequestException(`Stock insuficiente en el lote ${data.loteNumero}. Disponible: ${cantLote}`);
          }
          await tx.lote.update({
            where: { id: lote.id },
            data: { cantidad: { decrement: data.cantidad } },
          });
        }
      } else {
        const lotes = await tx.lote.findMany({
          where: {
            productoId: data.productoId,
            bodegaId: data.bodegaId,
            empresaId: data.empresaId,
            cantidad: { gt: 0 },
            activo: true,
          },
          orderBy: [
            { fechaVencimiento: 'asc' },
            { id: 'asc' },
          ],
        });

        let restante = data.cantidad;
        for (const lote of lotes) {
          if (restante <= 0) break;
          const cantLote = Number(lote.cantidad);
          if (cantLote <= restante) {
            await tx.lote.update({
              where: { id: lote.id },
              data: { cantidad: 0 },
            });
            restante -= cantLote;
          } else {
            await tx.lote.update({
              where: { id: lote.id },
              data: { cantidad: { decrement: restante } },
            });
            restante = 0;
            break;
          }
        }

        if (restante > 0) {
          if (lotes.length > 0) {
            await tx.lote.update({
              where: { id: lotes[0].id },
              data: { cantidad: { decrement: restante } },
            });
          } else {
            await tx.lote.create({
              data: {
                empresaId: data.empresaId,
                productoId: data.productoId,
                bodegaId: data.bodegaId,
                numero: 'LOTE-GENERICO-NEG',
                cantidad: -restante,
                cantidadInicial: 0,
                activo: true,
              },
            });
          }
        }
      }
    }

    // ── Consumo de Seriales ─────────────────────────────────────
    if (producto.manejaSerial) {
      let nuevoEstado = 'VENDIDO';
      if (data.concepto === 'MERMA' || data.concepto === 'averia' || data.concepto === 'perdida' || data.concepto === 'dar de baja') {
        nuevoEstado = 'BAJA';
      }

      if (data.seriales && data.seriales.length > 0) {
        await tx.numeroSerie.updateMany({
          where: {
            empresaId: data.empresaId,
            productoId: data.productoId,
            serial: { in: data.seriales },
          },
          data: {
            estado: nuevoEstado,
            bodegaId: null,
            movimientoSalidaId: mov.id,
          },
        });
      } else {
        const serialsDisponibles = await tx.numeroSerie.findMany({
          where: {
            empresaId: data.empresaId,
            productoId: data.productoId,
            bodegaId: data.bodegaId,
            estado: 'DISPONIBLE',
          },
          orderBy: { id: 'asc' },
          take: Math.ceil(data.cantidad),
        });

        const serialIds = serialsDisponibles.map((s: any) => s.id);
        if (serialIds.length > 0) {
          await tx.numeroSerie.updateMany({
            where: { id: { in: serialIds } },
            data: {
              estado: nuevoEstado,
              bodegaId: null,
              movimientoSalidaId: mov.id,
            },
          });
        }
      }
    }

    // 3. Auditoría
    void this.auditLog.log({
      accion: 'STOCK_OUT',
      entidad: 'Producto',
      entidadId: data.productoId,
      colaboradorId: data.usuarioId,
      detalles: {
        cantidad: data.cantidad,
        tipo: data.tipo,
        concepto: data.concepto,
        bodegaId: data.bodegaId,
        numeroMov: numero,
      },
    });

    return mov;
  }

  /**
   * Registra una entrada de inventario de forma centralizada.
   * Puede ser llamada desde otros servicios dentro de una transacción.
   */
  async registrarEntradaInterna(
    tx: any,
    data: {
      empresaId: number;
      productoId: number;
      bodegaId: number;
      cantidad: number;
      concepto: string;
      tipo: string;
      referenciaId?: string;
      referenciaTipo?: string;
      usuarioId?: number;
      numeroMov?: string;
      notas?: string;
      loteNumero?: string;
      seriales?: string[];
      costoUnitario?: number;
    },
  ) {
    const producto = await tx.producto.findUnique({ where: { id: data.productoId } });
    if (!producto) throw new NotFoundException('Producto no encontrado');

    const stock = await this.getOrCreateStock(data.productoId, data.bodegaId, data.empresaId, tx);

    const cantAnterior = parseFloat(stock.cantidad.toString());
    const cppAnterior  = parseFloat(producto.costoPromedio.toString());
    const cantNueva    = data.cantidad;
    const costoNuevo   = data.costoUnitario !== undefined && data.costoUnitario !== null
      ? data.costoUnitario
      : cppAnterior;

    // Recalcular CPP ponderado multi-bodega
    const { nuevoCPP } = await calcularNuevoCPP(tx, {
      productoId: data.productoId,
      empresaId: data.empresaId,
      cantNueva,
      costoUnitario: costoNuevo,
    });
    const cantTotal     = cantAnterior + cantNueva;
    const saldoCantidad = cantTotal;

    // 1. Actualizar stock
    await tx.stock.update({
      where: { productoId_bodegaId: { productoId: data.productoId, bodegaId: data.bodegaId } },
      data: { cantidad: { increment: cantNueva } },
    });

    // 2. Actualizar CPP y Costo Última Compra del producto
    await tx.producto.update({
      where: { id: data.productoId },
      data: {
        costoPromedio: nuevoCPP,
        ...(data.costoUnitario !== undefined && data.costoUnitario !== null ? { costoUltimo: data.costoUnitario } : {}),
      },
    });

    // 3. Crear movimiento
    const numero = data.numeroMov || await this.generarNumero('MOV', data.empresaId, tx);
    const mov = await tx.movimientoInventario.create({
      data: {
        numero,
        empresaId: data.empresaId,
        tipo: data.tipo,
        concepto: data.concepto,
        productoId: data.productoId,
        bodegaDestinoId: data.bodegaId,
        cantidad: cantNueva,
        costoUnitario: costoNuevo,
        costoTotal: cantNueva * costoNuevo,
        saldoCantidad,
        saldoCostoTotal: saldoCantidad * nuevoCPP,
        saldoCpp: nuevoCPP,
        usuarioId: data.usuarioId,
        referenciaId: data.referenciaId,
        referenciaTipo: data.referenciaTipo,
        notas: data.notas,
      },
    });

    // 4. Auditoría
    void this.auditLog.log({
      accion: 'STOCK_IN',
      entidad: 'Producto',
      entidadId: data.productoId,
      colaboradorId: data.usuarioId,
      detalles: {
        cantidad: data.cantidad,
        tipo: data.tipo,
        concepto: data.concepto,
        bodegaId: data.bodegaId,
        numeroMov: numero,
      },
    });

    return mov;
  }


  // ── Helpers ────────────────────────────────────────────────────────────────

  private async generarNumero(prefijo: string, empresaId: number, tx?: any): Promise<string> {
    const year = new Date().getFullYear();
    const db = tx || this.prisma;
    // Contar movimientos de este año estrictamente por empresaId (aislamiento multitenant)
    const count = await (db as any).movimientoInventario.count({
      where: { empresaId, numero: { startsWith: `${prefijo}-${year}-` } },
    });
    let seq = count + 1;
    let num = `${prefijo}-${year}-${String(seq).padStart(5, '0')}`;
    while (await (db as any).movimientoInventario.findFirst({ where: { empresaId, numero: num } })) {
      seq++;
      num = `${prefijo}-${year}-${String(seq).padStart(5, '0')}`;
    }
    return num;
  }

  private async getOrCreateStock(productoId: number, bodegaId: number, empresaId: number, tx: any = this.prisma) {
    let stock = await tx.stock.findUnique({
      where: { productoId_bodegaId: { productoId, bodegaId } },
    });
    if (!stock) {
      stock = await tx.stock.create({
        data: { productoId, bodegaId, empresaId, cantidad: 0, cantidadReservada: 0 },
      });
    }
    return stock;
  }

  private async getOrCreateBodegaEspecial(empresaId: number, codigo: string, nombre: string, tx: any) {
    let bodega = await tx.bodega.findUnique({
      where: { empresaId_codigo: { empresaId, codigo } },
    });
    if (!bodega) {
      bodega = await tx.bodega.create({
        data: {
          empresaId,
          codigo,
          nombre,
          tipo: 'VIRTUAL',
          activo: true,
          esPrincipal: false,
          permiteStockNegativo: true,
        },
      });
    }
    return bodega;
  }

  private async getProducto(productoId: number, empresaId: number) {
    const p = await (this.prisma as any).producto.findFirst({ where: { id: productoId, empresaId } });
    if (!p) throw new NotFoundException('Producto no encontrado');
    return p;
  }

  // ── Kardex / Historial ─────────────────────────────────────────────────────

  async findAll(empresaId: number, filters?: { productoId?: number; bodegaId?: number; tipo?: string; limit?: number; offset?: number }) {
    const where: any = { empresaId };
    if (filters?.productoId) where.productoId = filters.productoId;
    if (filters?.bodegaId) {
      where.OR = [{ bodegaOrigenId: filters.bodegaId }, { bodegaDestinoId: filters.bodegaId }];
    }
    if (filters?.tipo) where.tipo = filters.tipo;

    const [total, data] = await Promise.all([
      (this.prisma as any).movimientoInventario.count({ where }),
      (this.prisma as any).movimientoInventario.findMany({
        where,
        include: {
          producto: { select: { id: true, nombre: true, sku: true, manejaLotes: true, manejaSerial: true } },
          bodegaOrigen: { select: { id: true, nombre: true, codigo: true, sucursalId: true } },
          bodegaDestino: { select: { id: true, nombre: true, codigo: true, sucursalId: true } },
          serialesEntrada: { select: { id: true, serial: true } },
          serialesSalida: { select: { id: true, serial: true } },
        },
        orderBy: { fechaMovimiento: 'desc' },
        take: filters?.limit ?? 50,
        skip: filters?.offset ?? 0,
      }),
    ]);

    return { total, data };
  }

  async getKardex(productoId: number, empresaId: number, bodegaId?: number) {
    await this.getProducto(productoId, empresaId);

    const where: any = { productoId, empresaId };
    if (bodegaId) {
      where.OR = [{ bodegaOrigenId: bodegaId }, { bodegaDestinoId: bodegaId }];
    }

    return (this.prisma as any).movimientoInventario.findMany({
      where,
      include: {
        bodegaOrigen: { select: { nombre: true, codigo: true } },
        bodegaDestino: { select: { nombre: true, codigo: true } },
      },
      orderBy: { fechaMovimiento: 'asc' },
    });
  }

  // ── Entrada Manual ─────────────────────────────────────────────────────────

  async procesarEntrada(dto: EntradaManualDto, empresaId: number, usuarioId: number) {
    const producto = await this.getProducto(dto.productoId, empresaId);
    const bodega = await (this.prisma as any).bodega.findFirst({ where: { id: dto.bodegaId, empresaId } });
    if (!bodega) throw new NotFoundException('Bodega no encontrada');

    // Validaciones de Lotes y Seriales
    if (producto.manejaLotes && !dto.loteNumero) {
      throw new BadRequestException(`Debe especificar el número de lote para el producto ${producto.nombre}`);
    }
    if (producto.manejaSerial) {
      if (!dto.seriales || dto.seriales.length === 0) {
        throw new BadRequestException(`Debe especificar los números de serie para el producto ${producto.nombre}`);
      }
      if (dto.seriales.length !== Math.ceil(dto.cantidad)) {
        throw new BadRequestException(`La cantidad de seriales (${dto.seriales.length}) no coincide con la cantidad a ingresar (${dto.cantidad})`);
      }
    }

    return this.prisma.$transaction(async (tx: any) => {
      const numero = await this.generarNumero('MOV', empresaId, tx);
      const stock = await this.getOrCreateStock(dto.productoId, dto.bodegaId, empresaId, tx);

      const cantAnterior = parseFloat(stock.cantidad.toString());
      const cantNueva = dto.cantidad;
      const costoNuevo = dto.costoUnitario;

      // Recalcular CPP ponderado multi-bodega
      const { nuevoCPP } = await calcularNuevoCPP(tx, {
        productoId: dto.productoId,
        empresaId,
        cantNueva,
        costoUnitario: costoNuevo,
      });

      const cantidadTotal = cantAnterior + cantNueva;
      const saldoCantidad = cantidadTotal;
      const saldoCostoTotal = saldoCantidad * nuevoCPP;

      // 1. Actualizar stock
      await tx.stock.update({
        where: { productoId_bodegaId: { productoId: dto.productoId, bodegaId: dto.bodegaId } },
        data: { cantidad: { increment: cantNueva } },
      });

      // 2. Actualizar CPP y Costo Última Compra del producto
      await tx.producto.update({
        where: { id: dto.productoId },
        data: {
          costoPromedio: nuevoCPP,
          costoUltimo: costoNuevo,
        },
      });

      // 3. Procesar Lote
      let loteId: number | undefined;
      if (producto.manejaLotes && dto.loteNumero) {
        let lote = await tx.lote.findFirst({
          where: {
            empresaId,
            productoId: dto.productoId,
            bodegaId: dto.bodegaId,
            numero: dto.loteNumero,
          },
        });
        if (lote) {
          lote = await tx.lote.update({
            where: { id: lote.id },
            data: {
              cantidad: { increment: cantNueva },
              cantidadInicial: { increment: cantNueva },
              fechaVencimiento: dto.fechaVencimiento ? new Date(dto.fechaVencimiento) : lote.fechaVencimiento,
            },
          });
        } else {
          lote = await tx.lote.create({
            data: {
              empresaId,
              productoId: dto.productoId,
              bodegaId: dto.bodegaId,
              numero: dto.loteNumero,
              cantidadInicial: cantNueva,
              cantidad: cantNueva,
              fechaVencimiento: dto.fechaVencimiento ? new Date(dto.fechaVencimiento) : null,
              activo: true,
            },
          });
        }
        loteId = lote.id;
      }

      // 4. Crear movimiento (kardex)
      const loteNotas = dto.loteNumero ? ` [Lote: ${dto.loteNumero}]` : '';
      const mov = await tx.movimientoInventario.create({
        data: {
          numero,
          empresaId,
          tipo: 'ENTRADA',
          concepto: dto.concepto ?? 'OTRO',
          productoId: dto.productoId,
          bodegaDestinoId: dto.bodegaId,
          cantidad: cantNueva,
          costoUnitario: costoNuevo,
          costoTotal: cantNueva * costoNuevo,
          saldoCantidad,
          saldoCostoTotal,
          saldoCpp: nuevoCPP,
          usuarioId,
          notas: dto.notas ? `${dto.notas}${loteNotas}` : (dto.concepto ?? 'OTRO') + loteNotas,
          referenciaTipo: 'Manual',
        },
      });

      // 5. Procesar Seriales
      if (producto.manejaSerial && dto.seriales && dto.seriales.length > 0) {
        for (const s of dto.seriales) {
          const existeSerial = await tx.numeroSerie.findFirst({
            where: {
              empresaId,
              productoId: dto.productoId,
              serial: s,
            },
          });
          if (existeSerial) {
            await tx.numeroSerie.update({
              where: { id: existeSerial.id },
              data: {
                estado: 'DISPONIBLE',
                bodegaId: dto.bodegaId,
                loteId: loteId ?? null,
                movimientoEntradaId: mov.id,
              },
            });
          } else {
            await tx.numeroSerie.create({
              data: {
                empresaId,
                productoId: dto.productoId,
                bodegaId: dto.bodegaId,
                loteId: loteId ?? null,
                serial: s,
                estado: 'DISPONIBLE',
                movimientoEntradaId: mov.id,
              },
            });
          }
        }
      }

      return mov;
    });
  }

  // ── Salida Manual ──────────────────────────────────────────────────────────

  async procesarSalida(dto: SalidaManualDto, empresaId: number, usuarioId: number) {
    const producto = await this.getProducto(dto.productoId, empresaId);
    const bodega = await (this.prisma as any).bodega.findFirst({ where: { id: dto.bodegaId, empresaId } });
    if (!bodega) throw new NotFoundException('Bodega no encontrada');

    const stock = await (this.prisma as any).stock.findUnique({
      where: { productoId_bodegaId: { productoId: dto.productoId, bodegaId: dto.bodegaId } },
    });

    const cantidadDisponible = stock ? parseFloat(stock.cantidad.toString()) - parseFloat((stock.cantidadReservada ?? 0).toString()) : 0;

    // Verificar stock suficiente
    const empresa = await (this.prisma as any).empresa.findUnique({
      where: { id: empresaId },
      select: { permiteStockNegativo: true },
    });
    const permiteNegativo = (empresa?.permiteStockNegativo ?? false) && (bodega?.permiteStockNegativo ?? false);

    if (!permiteNegativo && cantidadDisponible < dto.cantidad) {
      throw new BadRequestException(
        `Stock insuficiente. Disponible: ${cantidadDisponible}, solicitado: ${dto.cantidad}`
      );
    }

    // Validar seriales si maneja serial
    if (producto.manejaSerial && dto.seriales && dto.seriales.length > 0) {
      if (dto.seriales.length !== Math.ceil(dto.cantidad)) {
        throw new BadRequestException(`La cantidad de seriales (${dto.seriales.length}) no coincide con la salida (${dto.cantidad})`);
      }
    }

    return this.prisma.$transaction(async (tx: any) => {
      return this.registrarSalidaInterna(tx, {
        empresaId,
        productoId: dto.productoId,
        bodegaId: dto.bodegaId,
        cantidad: dto.cantidad,
        concepto: dto.concepto ?? 'Salida Manual',
        tipo: 'SALIDA',
        usuarioId,
        notas: dto.notas,
        loteNumero: dto.loteNumero,
        seriales: dto.seriales,
      });
    });
  }

  // ── Ajuste ────────────────────────────────────────────────────────────────

  async procesarAjuste(dto: AjusteDto, empresaId: number, usuarioId: number) {
    const producto = await this.getProducto(dto.productoId, empresaId);
    let bodegaIdProcesamiento = dto.bodegaId;
    const bodega = await (this.prisma as any).bodega.findFirst({ where: { id: dto.bodegaId, empresaId } });
    if (!bodega) throw new NotFoundException('Bodega no encontrada');

    const cppAnterior = parseFloat(producto.costoPromedio.toString());
    const tipo = dto.cantidad >= 0 ? 'AJUSTE_POSITIVO' : 'AJUSTE_NEGATIVO';
    const cantAbs = Math.abs(dto.cantidad);

    // Validaciones
    if (dto.cantidad >= 0) {
      if (producto.manejaLotes && !dto.loteNumero) {
        throw new BadRequestException(`Debe especificar el número de lote para el producto ${producto.nombre}`);
      }
      if (producto.manejaSerial) {
        if (!dto.seriales || dto.seriales.length === 0) {
          throw new BadRequestException(`Debe especificar los números de serie para el producto ${producto.nombre}`);
        }
        if (dto.seriales.length !== Math.ceil(cantAbs)) {
          throw new BadRequestException(`La cantidad de seriales (${dto.seriales.length}) no coincide con el ajuste (${cantAbs})`);
        }
      }
    } else {
      if (producto.manejaSerial && dto.seriales && dto.seriales.length > 0) {
        if (dto.seriales.length !== Math.ceil(cantAbs)) {
          throw new BadRequestException(`La cantidad de seriales (${dto.seriales.length}) no coincide con el ajuste (${cantAbs})`);
        }
      }
    }

    return this.prisma.$transaction(async (tx: any) => {
      let numero = '';
      let documentoConfigId: number | null = null;
      if (dto.documentoId) {
        const docConfig = await tx.documentoConfig.findFirst({
          where: { id: dto.documentoId, empresaId },
        });
        if (!docConfig) {
          throw new BadRequestException('El documento de configuración no existe o no pertenece a esta empresa');
        }
        numero = `${docConfig.prefijo}-${docConfig.consecutivoSiguiente}`;
        documentoConfigId = docConfig.id;

        await tx.documentoConfig.update({
          where: { id: docConfig.id },
          data: { consecutivoSiguiente: { increment: 1 } },
        });
      } else {
        const docAI = await tx.documentoConfig.findFirst({
          where: {
            empresaId,
            tipoOperacion: 'INVENTARIO',
            estado: 'ACTIVO',
            OR: [
              { prefijo: 'AI' },
              { sigla: 'AI' },
              { prefijo: 'AJ' },
              { sigla: 'AJ' },
              { nombre: { contains: 'Ajuste', mode: 'insensitive' } },
            ],
          },
          orderBy: { id: 'asc' },
        });

        if (docAI) {
          numero = `${docAI.prefijo}-${docAI.consecutivoSiguiente}`;
          documentoConfigId = docAI.id;
          await tx.documentoConfig.update({
            where: { id: docAI.id },
            data: { consecutivoSiguiente: { increment: 1 } },
          });
        } else {
          numero = await this.generarNumero('MOV', empresaId, tx);
        }
      }
      // BC-02 + BC-03: Si el motivo es DAR_DE_BAJA, procesamos desde la bodega especial de averías/pérdidas
      if (dto.motivo === 'DAR_DE_BAJA') {
        const esPerdida = dto.notas?.toLowerCase().includes('pérdidas') || dto.notas?.toLowerCase().includes('perdidas');
        const codigoBolsa = esPerdida ? 'B-PERDIDAS' : 'B-AVERIAS';
        const nombreBolsa = esPerdida ? 'Bolsa de Pérdidas' : 'Bolsa de Averías';
        const bodegaEspecial = await this.getOrCreateBodegaEspecial(empresaId, codigoBolsa, nombreBolsa, tx);
        bodegaIdProcesamiento = bodegaEspecial.id;
      }

      // Si es un ajuste negativo por avería o pérdida, hacemos un traslado interno a la bodega especial
      if (dto.cantidad < 0 && (dto.motivo === 'AVERIA' || dto.motivo === 'PERDIDA')) {
        // Descontar stock de la bodega de origen
        const stockOrigen = await this.getOrCreateStock(dto.productoId, dto.bodegaId, empresaId, tx);
        const cantOrigen = parseFloat(stockOrigen.cantidad.toString());
        if (cantOrigen < cantAbs) {
          throw new BadRequestException(`Stock insuficiente en origen para avería/pérdida. Disponible: ${cantOrigen}`);
        }
        await tx.stock.update({
          where: { id: stockOrigen.id },
          data: { cantidad: { decrement: cantAbs } },
        });

        // Crear/sumar stock a la bodega especial
        const codigoBolsa = dto.motivo === 'AVERIA' ? 'B-AVERIAS' : 'B-PERDIDAS';
        const nombreBolsa = dto.motivo === 'AVERIA' ? 'Bolsa de Averías' : 'Bolsa de Pérdidas';
        const bodegaEspecial = await this.getOrCreateBodegaEspecial(empresaId, codigoBolsa, nombreBolsa, tx);
        const stockEspecial = await this.getOrCreateStock(dto.productoId, bodegaEspecial.id, empresaId, tx);
        await tx.stock.update({
          where: { id: stockEspecial.id },
          data: { cantidad: { increment: cantAbs } },
        });

        // Procesar lote en origen y destino si aplica
        let loteId: number | undefined;
        if (producto.manejaLotes) {
          if (dto.loteNumero) {
            const loteOrigen = await tx.lote.findFirst({
              where: { empresaId, productoId: dto.productoId, bodegaId: dto.bodegaId, numero: dto.loteNumero },
            });
            if (loteOrigen) {
              await tx.lote.update({
                where: { id: loteOrigen.id },
                data: { cantidad: { decrement: cantAbs } },
              });
              let loteEspecial = await tx.lote.findFirst({
                where: { empresaId, productoId: dto.productoId, bodegaId: bodegaEspecial.id, numero: dto.loteNumero },
              });
              if (loteEspecial) {
                await tx.lote.update({
                  where: { id: loteEspecial.id },
                  data: { cantidad: { increment: cantAbs } },
                });
              } else {
                await tx.lote.create({
                  data: {
                    empresaId,
                    productoId: dto.productoId,
                    bodegaId: bodegaEspecial.id,
                    numero: dto.loteNumero,
                    cantidadInicial: cantAbs,
                    cantidad: cantAbs,
                    fechaVencimiento: loteOrigen.fechaVencimiento,
                    activo: true,
                  },
                });
              }
            }
          }
        }

        // Mover seriales si maneja seriales
        if (producto.manejaSerial && dto.seriales && dto.seriales.length > 0) {
          await tx.numeroSerie.updateMany({
            where: {
              empresaId,
              productoId: dto.productoId,
              bodegaId: dto.bodegaId,
              serial: { in: dto.seriales },
            },
            data: {
              bodegaId: bodegaEspecial.id,
            },
          });
        }

        // Registrar movimientos en el Kardex
        const notasAjuste = dto.notas || `Ajuste por ${dto.motivo.toLowerCase()}`;
        const mov1 = await tx.movimientoInventario.create({
          data: {
            numero,
            empresaId,
            tipo: 'AJUSTE_NEGATIVO',
            concepto: 'AJUSTE_FISICO',
            productoId: dto.productoId,
            bodegaOrigenId: dto.bodegaId,
            cantidad: cantAbs,
            costoUnitario: cppAnterior,
            costoTotal: cantAbs * cppAnterior,
            saldoCantidad: cantOrigen - cantAbs,
            saldoCostoTotal: (cantOrigen - cantAbs) * cppAnterior,
            saldoCpp: cppAnterior,
            usuarioId,
            notas: `${notasAjuste} (Salida Bodega de Origen)`,
            documentoConfigId,
          },
        });

        const numeroEntrada = await this.generarNumero('MOV', empresaId, tx);
        const cantEspecialAnterior = parseFloat(stockEspecial.cantidad.toString());
        await tx.movimientoInventario.create({
          data: {
            numero: numeroEntrada,
            empresaId,
            tipo: 'AJUSTE_POSITIVO',
            concepto: 'AJUSTE_FISICO',
            productoId: dto.productoId,
            bodegaDestinoId: bodegaEspecial.id,
            cantidad: cantAbs,
            costoUnitario: cppAnterior,
            costoTotal: cantAbs * cppAnterior,
            saldoCantidad: cantEspecialAnterior + cantAbs,
            saldoCostoTotal: (cantEspecialAnterior + cantAbs) * cppAnterior,
            saldoCpp: cppAnterior,
            usuarioId,
            notas: `${notasAjuste} (Ingreso a Bolsa de Control)`,
          },
        });

        return mov1;
      }

      // Proceso normal de ajuste
      const stock = await this.getOrCreateStock(dto.productoId, bodegaIdProcesamiento, empresaId, tx);
      const cantAnterior = parseFloat(stock.cantidad.toString());
      const saldoCantidad = cantAnterior + dto.cantidad;

      // Verificar stock negativo
      const empresa = await tx.empresa.findUnique({
        where: { id: empresaId },
        select: { permiteStockNegativo: true },
      });
      const permiteNegativo = (empresa?.permiteStockNegativo ?? false) && (bodega?.permiteStockNegativo ?? false);

      if (dto.cantidad < 0 && !permiteNegativo && (cantAnterior - (stock.cantidadReservada ?? 0)) < cantAbs) {
        throw new BadRequestException(`Stock insuficiente para realizar el ajuste negativo. Disponible: ${cantAnterior - (stock.cantidadReservada ?? 0)}`);
      }

      await tx.stock.update({
        where: { id: stock.id },
        data: { cantidad: { increment: dto.cantidad } },
      });

      // BC-04: Recalcular CPP si es ajuste positivo
      let nuevoCPP = cppAnterior;
      if (dto.cantidad >= 0) {
        const costoNuevo = dto.costoUnitario ?? cppAnterior;
        const res = await calcularNuevoCPP(tx, {
          productoId: dto.productoId,
          empresaId,
          cantNueva: dto.cantidad,
          costoUnitario: costoNuevo,
        });
        nuevoCPP = res.nuevoCPP;

        await tx.producto.update({
          where: { id: dto.productoId },
          data: {
            costoPromedio: nuevoCPP,
            ...(dto.costoUnitario ? { costoUltimo: dto.costoUnitario } : {}),
          },
        });
      }

      // Procesar Lote
      let loteId: number | undefined;
      const lotesConsumidos: string[] = [];
      if (producto.manejaLotes) {
        if (dto.cantidad >= 0) {
          let lote = await tx.lote.findFirst({
            where: { empresaId, productoId: dto.productoId, bodegaId: bodegaIdProcesamiento, numero: dto.loteNumero! },
          });
          if (lote) {
            lote = await tx.lote.update({
              where: { id: lote.id },
              data: {
                cantidad: { increment: cantAbs },
                cantidadInicial: { increment: cantAbs },
                fechaVencimiento: dto.fechaVencimiento ? new Date(dto.fechaVencimiento) : lote.fechaVencimiento,
              },
            });
          } else {
            lote = await tx.lote.create({
              data: {
                empresaId,
                productoId: dto.productoId,
                bodegaId: bodegaIdProcesamiento,
                numero: dto.loteNumero!,
                cantidadInicial: cantAbs,
                cantidad: cantAbs,
                fechaVencimiento: dto.fechaVencimiento ? new Date(dto.fechaVencimiento) : null,
                activo: true,
              },
            });
          }
          loteId = lote.id;
        } else {
          if (dto.loteNumero) {
            const lote = await tx.lote.findFirst({
              where: { empresaId, productoId: dto.productoId, bodegaId: bodegaIdProcesamiento, numero: dto.loteNumero },
            });
            if (!lote) {
              if (!permiteNegativo) throw new BadRequestException(`El lote ${dto.loteNumero} no existe`);
              const newLote = await tx.lote.create({
                data: {
                  empresaId,
                  productoId: dto.productoId,
                  bodegaId: bodegaIdProcesamiento,
                  numero: dto.loteNumero,
                  cantidad: -cantAbs,
                  cantidadInicial: 0,
                  activo: true,
                },
              });
              loteId = newLote.id;
            } else {
              await tx.lote.update({
                where: { id: lote.id },
                data: { cantidad: { decrement: cantAbs } },
              });
              loteId = lote.id;
            }
          } else {
            const lotes = await tx.lote.findMany({
              where: { empresaId, productoId: dto.productoId, bodegaId: bodegaIdProcesamiento, activo: true, cantidad: { gt: 0 } },
              orderBy: [{ fechaVencimiento: 'asc' }, { id: 'asc' }],
            });
            let restante = cantAbs;
            for (const lote of lotes) {
              if (restante <= 0) break;
              const cantLote = Number(lote.cantidad);
              const cantTomada = Math.min(cantLote, restante);
              lotesConsumidos.push(`${lote.numero} (${cantTomada} und)`);
              if (cantLote <= restante) {
                await tx.lote.update({ where: { id: lote.id }, data: { cantidad: 0 } });
                restante -= cantLote;
              } else {
                await tx.lote.update({ where: { id: lote.id }, data: { cantidad: { decrement: restante } } });
                restante = 0;
                break;
              }
            }
            if (restante > 0) {
              if (lotes.length > 0) {
                lotesConsumidos.push(`${lotes[0].numero} (${restante} und extra-neg)`);
                await tx.lote.update({ where: { id: lotes[0].id }, data: { cantidad: { decrement: restante } } });
                loteId = lotes[0].id;
              } else {
                const newLote = await tx.lote.create({
                  data: {
                    empresaId,
                    productoId: dto.productoId,
                    bodegaId: bodegaIdProcesamiento,
                    numero: 'LOTE-GENERICO-NEG',
                    cantidad: -restante,
                    cantidadInicial: 0,
                    activo: true,
                  },
                });
                loteId = newLote.id;
                lotesConsumidos.push(`LOTE-GENERICO-NEG (${restante} und)`);
              }
            } else if (lotes.length > 0) {
              loteId = lotes[0].id;
            }
          }
        }
      }

      const loteNotas = dto.loteNumero 
        ? ` [Lote: ${dto.loteNumero}]` 
        : (lotesConsumidos.length > 0 ? ` [Lotes FEFO: ${lotesConsumidos.join(', ')}]` : '');
      const mov = await tx.movimientoInventario.create({
        data: {
          numero,
          empresaId,
          tipo,
          concepto: 'AJUSTE_FISICO',
          productoId: dto.productoId,
          bodegaOrigenId: dto.cantidad < 0 ? bodegaIdProcesamiento : null,
          bodegaDestinoId: dto.cantidad >= 0 ? bodegaIdProcesamiento : null,
          cantidad: cantAbs,
          costoUnitario: dto.cantidad >= 0 ? (dto.costoUnitario ?? cppAnterior) : cppAnterior,
          costoTotal: cantAbs * (dto.cantidad >= 0 ? (dto.costoUnitario ?? cppAnterior) : cppAnterior),
          saldoCantidad,
          saldoCostoTotal: saldoCantidad * nuevoCPP,
          saldoCpp: nuevoCPP,
          usuarioId,
          notas: dto.notas ? `${dto.notas}${loteNotas}` : `Ajuste físico${loteNotas}`,
          referenciaTipo: 'Manual',
          documentoConfigId,
        },
      });

      // Procesar Seriales
      if (producto.manejaSerial) {
        if (dto.cantidad >= 0) {
          for (const s of dto.seriales!) {
            const existeSerial = await tx.numeroSerie.findFirst({
              where: { empresaId, productoId: dto.productoId, serial: s },
            });
            if (existeSerial) {
              await tx.numeroSerie.update({
                where: { id: existeSerial.id },
                data: {
                  estado: 'DISPONIBLE',
                  bodegaId: bodegaIdProcesamiento,
                  loteId: loteId ?? null,
                  movimientoEntradaId: mov.id,
                },
              });
            } else {
              await tx.numeroSerie.create({
                data: {
                  empresaId,
                  productoId: dto.productoId,
                  bodegaId: bodegaIdProcesamiento,
                  loteId: loteId ?? null,
                  serial: s,
                  estado: 'DISPONIBLE',
                  movimientoEntradaId: mov.id,
                },
              });
            }
          }
        } else {
          let nuevoEstado = 'BAJA';
          if (dto.seriales && dto.seriales.length > 0) {
            await tx.numeroSerie.updateMany({
              where: { empresaId, productoId: dto.productoId, serial: { in: dto.seriales } },
              data: {
                estado: nuevoEstado,
                bodegaId: null,
                movimientoSalidaId: mov.id,
              },
            });
          } else {
            const serialsDisponibles = await tx.numeroSerie.findMany({
              where: { empresaId, productoId: dto.productoId, bodegaId: bodegaIdProcesamiento, estado: 'DISPONIBLE' },
              orderBy: { id: 'asc' },
              take: Math.ceil(cantAbs),
            });
            const serialIds = serialsDisponibles.map((s: any) => s.id);
            if (serialIds.length > 0) {
              await tx.numeroSerie.updateMany({
                where: { id: { in: serialIds } },
                data: {
                  estado: nuevoEstado,
                  bodegaId: null,
                  movimientoSalidaId: mov.id,
                },
              });
            }
          }
        }
      }

      return mov;
    });
  }

  // ── Modificación Manual de Kardex con Validación de Contraseña ──────────────
  async modificarKardexManual(dto: ModificarKardexManualDto, empresaId: number, usuarioId: number) {
    // 1. Validar código de autorización configurado en la empresa
    const config = await (this.prisma as any).configuracionERP.findUnique({
      where: { empresaId },
    });
    const codigoValido = config?.codeModificarKardex ?? 'KARDEX123';
    if (!dto.codigoAutorizacion || dto.codigoAutorizacion.trim() !== codigoValido.trim()) {
      throw new ForbiddenException('Código de autorización incorrecto para modificar el kardex');
    }

    if (!dto.motivo || !dto.motivo.trim()) {
      throw new BadRequestException('Debe ingresar un motivo o justificación para la modificación manual del kardex');
    }

    // 2. Obtener producto y validar existencia
    const producto = await this.getProducto(dto.productoId, empresaId);

    // Caso A: Si se enviaron ajustes por variantes múltiples (producto padre con variantes / tallas)
    if (dto.ajustesVariantes && dto.ajustesVariantes.length > 0) {
      const movimientosCreados: any[] = [];
      let totalDiferencia = 0;

      for (const item of dto.ajustesVariantes) {
        const variante = await (this.prisma as any).varianteProducto.findFirst({
          where: { id: item.varianteId, productoId: dto.productoId, empresaId },
        });
        if (!variante) continue;

        let stockVar = await (this.prisma as any).stockVariante.findFirst({
          where: { varianteId: item.varianteId, bodegaId: dto.bodegaId },
        });

        const cantActualVar = stockVar ? parseFloat(stockVar.cantidad.toString()) : 0;
        const nuevoStockNum = Number(item.nuevoStock) || 0;
        const diferenciaVar = nuevoStockNum - cantActualVar;

        if (stockVar) {
          await (this.prisma as any).stockVariante.update({
            where: { id: stockVar.id },
            data: { cantidad: nuevoStockNum },
          });
        } else {
          await (this.prisma as any).stockVariante.create({
            data: {
              empresaId,
              varianteId: item.varianteId,
              bodegaId: dto.bodegaId,
              cantidad: nuevoStockNum,
              cantidadReservada: 0,
            },
          });
        }

        if (Math.abs(diferenciaVar) >= 0.0001) {
          totalDiferencia += diferenciaVar;
          const mov = await this.procesarAjuste(
            {
              productoId: dto.productoId,
              bodegaId: dto.bodegaId,
              cantidad: diferenciaVar,
              motivo: 'MODIFICACION_MANUAL_KARDEX',
              notas: `Ajuste Kardex Talla/Variante "${variante.nombre}" (${variante.sku}). Anterior: ${cantActualVar} -> Nuevo: ${nuevoStockNum}. Justificación: ${dto.motivo}`,
              costoUnitario: dto.costoUnitario,
              documentoId: dto.documentoId,
            },
            empresaId,
            usuarioId,
          );
          movimientosCreados.push(mov);
        }
      }

      // Sincronizar el stock del producto padre para que sea exactamente la suma de todas sus variantes en esta bodega
      const allStockVars = await (this.prisma as any).stockVariante.findMany({
        where: {
          bodegaId: dto.bodegaId,
          variante: { productoId: dto.productoId, empresaId },
        },
      });
      const nuevoTotalPadre = allStockVars.reduce((sum: number, sv: any) => sum + parseFloat(sv.cantidad.toString()), 0);

      const stockPadre = await this.getOrCreateStock(dto.productoId, dto.bodegaId, empresaId, this.prisma);
      await (this.prisma as any).stock.update({
        where: { id: stockPadre.id },
        data: { cantidad: nuevoTotalPadre },
      });

      return {
        mensaje: `Kardex y existencias actualizadas para ${dto.ajustesVariantes.length} variante(s). Saldo total consolidado en bodega: ${nuevoTotalPadre}`,
        movimientos: movimientosCreados,
        nuevoSaldo: nuevoTotalPadre,
        diferencia: totalDiferencia,
      };
    }

    // Caso B: Si se envió un ajuste para una variante individual
    if (dto.varianteId) {
      const variante = await (this.prisma as any).varianteProducto.findFirst({
        where: { id: dto.varianteId, productoId: dto.productoId, empresaId },
      });
      if (!variante) throw new NotFoundException('Variante no encontrada');

      let stockVar = await (this.prisma as any).stockVariante.findFirst({
        where: { varianteId: dto.varianteId, bodegaId: dto.bodegaId },
      });

      const cantActualVar = stockVar ? parseFloat(stockVar.cantidad.toString()) : 0;
      const nuevoStockNum = Number(dto.nuevoStock) || 0;
      const diferenciaVar = nuevoStockNum - cantActualVar;

      if (stockVar) {
        await (this.prisma as any).stockVariante.update({
          where: { id: stockVar.id },
          data: { cantidad: nuevoStockNum },
        });
      } else {
        await (this.prisma as any).stockVariante.create({
          data: {
            empresaId,
            varianteId: dto.varianteId,
            bodegaId: dto.bodegaId,
            cantidad: nuevoStockNum,
            cantidadReservada: 0,
          },
        });
      }

      let mov: any = null;
      if (Math.abs(diferenciaVar) >= 0.0001) {
        mov = await this.procesarAjuste(
          {
            productoId: dto.productoId,
            bodegaId: dto.bodegaId,
            cantidad: diferenciaVar,
            motivo: 'MODIFICACION_MANUAL_KARDEX',
            notas: `Ajuste Kardex Talla/Variante "${variante.nombre}" (${variante.sku}). Anterior: ${cantActualVar} -> Nuevo: ${nuevoStockNum}. Justificación: ${dto.motivo}`,
            costoUnitario: dto.costoUnitario,
            documentoId: dto.documentoId,
          },
          empresaId,
          usuarioId,
        );
      }

      // Sincronizar el stock del producto padre
      const allStockVars = await (this.prisma as any).stockVariante.findMany({
        where: {
          bodegaId: dto.bodegaId,
          variante: { productoId: dto.productoId, empresaId },
        },
      });
      const nuevoTotalPadre = allStockVars.reduce((sum: number, sv: any) => sum + parseFloat(sv.cantidad.toString()), 0);

      const stockPadre = await this.getOrCreateStock(dto.productoId, dto.bodegaId, empresaId, this.prisma);
      await (this.prisma as any).stock.update({
        where: { id: stockPadre.id },
        data: { cantidad: nuevoTotalPadre },
      });

      return {
        mensaje: `Kardex y existencia de la variante "${variante.nombre}" actualizada correctamente`,
        movimiento: mov,
        saldoAnterior: cantActualVar,
        nuevoSaldo: nuevoStockNum,
        diferencia: diferenciaVar,
      };
    }

    // Caso C: Producto estándar sin variantes
    const stockActual = await this.getOrCreateStock(dto.productoId, dto.bodegaId, empresaId, this.prisma);
    const cantActual = parseFloat(stockActual.cantidad.toString());
    const nuevoStock = dto.nuevoStock ?? 0;
    const diferencia = nuevoStock - cantActual;

    if (Math.abs(diferencia) < 0.0001) {
      return {
        mensaje: 'El stock actual ya coincide con el saldo indicado. No fue necesario realizar ajustes.',
        saldoAnterior: cantActual,
        nuevoSaldo: nuevoStock,
        diferencia: 0,
      };
    }

    const mov = await this.procesarAjuste(
      {
        productoId: dto.productoId,
        bodegaId: dto.bodegaId,
        cantidad: diferencia,
        motivo: 'MODIFICACION_MANUAL_KARDEX',
        notas: `Ajuste manual de Kardex: Saldo anterior ${cantActual} -> Nuevo saldo ${nuevoStock}. Justificación: ${dto.motivo}`,
        costoUnitario: dto.costoUnitario,
        loteNumero: dto.loteNumero,
        fechaVencimiento: dto.fechaVencimiento,
        seriales: dto.seriales,
        documentoId: dto.documentoId,
      },
      empresaId,
      usuarioId,
    );

    return {
      mensaje: 'Kardex modificado y stock actualizado correctamente',
      movimiento: mov,
      saldoAnterior: cantActual,
      nuevoSaldo: nuevoStock,
      diferencia,
    };
  }

  async ajusteTomaFisicaBatch(dto: AjusteTomaFisicaBatchDto, empresaId: number, usuarioId: number) {
    // 1. Validar código de autorización configurado en la empresa
    const config = await (this.prisma as any).configuracionERP.findUnique({
      where: { empresaId },
    });
    const codigoValido = config?.codeModificarKardex ?? 'KARDEX123';
    if (!dto.codigoAutorizacion || dto.codigoAutorizacion.trim() !== codigoValido.trim()) {
      throw new ForbiddenException('Código de autorización incorrecto para modificar el kardex');
    }

    if (!dto.motivo || !dto.motivo.trim()) {
      throw new BadRequestException('Debe ingresar un motivo o justificación para la toma física de inventario');
    }

    if (!dto.items || dto.items.length === 0) {
      throw new BadRequestException('No hay productos con diferencias para ajustar');
    }

    // 2. Validar bodega
    const bodega = await (this.prisma as any).bodega.findFirst({
      where: { id: dto.bodegaId, empresaId },
    });
    if (!bodega) throw new NotFoundException('Bodega no encontrada');

    // 3. Ejecutar en transacción atómica con timeout extendido para inventarios completos
    return this.prisma.$transaction(async (tx: any) => {
      // 3.1 Resolver DocumentoConfig priorizando AI (Ajuste de Inventario)
      let docConfig: any = null;
      if (dto.documentoId) {
        docConfig = await tx.documentoConfig.findFirst({
          where: { id: dto.documentoId, empresaId, deletedAt: null },
        });
      }
      if (!docConfig) {
        docConfig = await tx.documentoConfig.findFirst({
          where: {
            empresaId,
            tipoOperacion: 'INVENTARIO',
            OR: [{ prefijo: 'AI' }, { sigla: 'AI' }],
            estado: 'ACTIVO',
            deletedAt: null,
          },
          orderBy: [{ id: 'asc' }],
        });
      }
      if (!docConfig) {
        docConfig = await tx.documentoConfig.findFirst({
          where: {
            empresaId,
            tipoOperacion: 'INVENTARIO',
            OR: [
              { prefijo: 'AJ' },
              { sigla: 'AJ' },
              { nombre: { contains: 'Ajuste', mode: 'insensitive' } },
            ],
            estado: 'ACTIVO',
            deletedAt: null,
          },
          orderBy: [{ id: 'asc' }],
        });
      }

      let numeroDocumentoBase = '';
      let documentoConfigId: number | null = null;
      const docRefTipo = (docConfig?.sigla || docConfig?.prefijo || 'AI').toUpperCase();
      if (docConfig) {
        let consecutivo = docConfig.consecutivoSiguiente;
        while (
          await tx.movimientoInventario.findFirst({
            where: {
              empresaId,
              OR: [
                { numero: `${docConfig.prefijo}-${consecutivo}` },
                { numero: { startsWith: `${docConfig.prefijo}-${consecutivo}-` } },
                { referenciaId: `${docConfig.prefijo}-${consecutivo}` },
              ],
            },
          })
        ) {
          consecutivo++;
        }
        numeroDocumentoBase = `${docConfig.prefijo}-${consecutivo}`;
        documentoConfigId = docConfig.id;
        // Incrementar el consecutivo del documento una sola vez para toda la toma física
        await tx.documentoConfig.update({
          where: { id: docConfig.id },
          data: { consecutivoSiguiente: consecutivo + 1 },
        });
      } else {
        numeroDocumentoBase = `AI-${Date.now().toString().slice(-6)}`;
      }

      let itemsAjustados = 0;
      let totalDiferenciaUnidades = 0;
      const movimientosCreados: any[] = [];

      for (let idx = 0; idx < dto.items.length; idx++) {
        const item = dto.items[idx];
        const prod = await tx.producto.findFirst({
          where: { id: item.productoId, empresaId },
        });
        if (!prod) continue;

        const cpp = parseFloat(prod.costoPromedio.toString()) || 0;
        const numMov = `${numeroDocumentoBase}-${idx + 1}`;

        // Caso con variantes múltiples
        if (item.ajustesVariantes && item.ajustesVariantes.length > 0) {
          for (const varItem of item.ajustesVariantes) {
            const variante = await tx.varianteProducto.findFirst({
              where: { id: varItem.varianteId, productoId: item.productoId, empresaId },
            });
            if (!variante) continue;

            const stockVar = await tx.stockVariante.findFirst({
              where: { varianteId: varItem.varianteId, bodegaId: dto.bodegaId },
            });
            const cantActualVar = stockVar ? parseFloat(stockVar.cantidad.toString()) : 0;
            const nuevoStockNum = Number(varItem.nuevoStock) || 0;
            const dif = nuevoStockNum - cantActualVar;

            if (Math.abs(dif) >= 0.0001) {
              if (stockVar) {
                await tx.stockVariante.update({
                  where: { id: stockVar.id },
                  data: { cantidad: nuevoStockNum },
                });
              } else {
                await tx.stockVariante.create({
                  data: {
                    empresaId,
                    varianteId: varItem.varianteId,
                    bodegaId: dto.bodegaId,
                    cantidad: nuevoStockNum,
                    cantidadReservada: 0,
                  },
                });
              }

              const tipoMov = dif >= 0 ? 'AJUSTE_POSITIVO' : 'AJUSTE_NEGATIVO';
              const cantAbs = Math.abs(dif);
              const mov = await tx.movimientoInventario.create({
                data: {
                  numero: `${numMov}-V${variante.id}`,
                  empresaId,
                  tipo: tipoMov,
                  concepto: 'AJUSTE_TOMA_FISICA',
                  productoId: item.productoId,
                  bodegaOrigenId: dif < 0 ? dto.bodegaId : null,
                  bodegaDestinoId: dif >= 0 ? dto.bodegaId : null,
                  cantidad: cantAbs,
                  costoUnitario: cpp,
                  costoTotal: cantAbs * cpp,
                  saldoCantidad: nuevoStockNum,
                  saldoCostoTotal: nuevoStockNum * cpp,
                  saldoCpp: cpp,
                  usuarioId,
                  referenciaId: numeroDocumentoBase,
                  referenciaTipo: docRefTipo,
                  documentoConfigId,
                  notas: `Ajuste Toma Física Tablet [${numeroDocumentoBase}]. Variante: ${variante.nombre} (${variante.sku}). Anterior: ${cantActualVar} -> Físico: ${nuevoStockNum}. Motivo: ${dto.motivo}`,
                },
              });
              movimientosCreados.push(mov);
              itemsAjustados++;
              totalDiferenciaUnidades += dif;
            }
          }

          // Sincronizar stock total del producto padre
          const allVars = await tx.stockVariante.findMany({
            where: { bodegaId: dto.bodegaId, variante: { productoId: item.productoId, empresaId } },
          });
          const totalPadre = allVars.reduce((sum: number, sv: any) => sum + parseFloat(sv.cantidad.toString()), 0);
          const stockPadre = await this.getOrCreateStock(item.productoId, dto.bodegaId, empresaId, tx);
          await tx.stock.update({
            where: { id: stockPadre.id },
            data: { cantidad: totalPadre },
          });
        } else {
          // Producto estándar sin variantes
          const stockActual = await this.getOrCreateStock(item.productoId, dto.bodegaId, empresaId, tx);
          const cantActual = parseFloat(stockActual.cantidad.toString());
          const nuevoStock = Number(item.nuevoStock) || 0;
          const dif = nuevoStock - cantActual;

          if (Math.abs(dif) >= 0.0001) {
            await tx.stock.update({
              where: { id: stockActual.id },
              data: { cantidad: nuevoStock },
            });

            const tipoMov = dif >= 0 ? 'AJUSTE_POSITIVO' : 'AJUSTE_NEGATIVO';
            const cantAbs = Math.abs(dif);
            const mov = await tx.movimientoInventario.create({
              data: {
                numero: numMov,
                empresaId,
                tipo: tipoMov,
                concepto: 'AJUSTE_TOMA_FISICA',
                productoId: item.productoId,
                bodegaOrigenId: dif < 0 ? dto.bodegaId : null,
                bodegaDestinoId: dif >= 0 ? dto.bodegaId : null,
                cantidad: cantAbs,
                costoUnitario: cpp,
                costoTotal: cantAbs * cpp,
                saldoCantidad: nuevoStock,
                saldoCostoTotal: nuevoStock * cpp,
                saldoCpp: cpp,
                usuarioId,
                referenciaId: numeroDocumentoBase,
                referenciaTipo: docRefTipo,
                documentoConfigId,
                notas: `Ajuste Toma Física Tablet [${numeroDocumentoBase}]: Saldo anterior ${cantActual} -> Físico contado ${nuevoStock}. Motivo: ${dto.motivo}`,
              },
            });
            movimientosCreados.push(mov);
            itemsAjustados++;
            totalDiferenciaUnidades += dif;
          }
        }
      }

      // Log de auditoría
      if (this.auditLog) {
        void this.auditLog.log({
          accion: 'AJUSTE_INVENTARIO_TOMA_FISICA',
          entidad: 'DocumentoConfig',
          entidadId: documentoConfigId ?? undefined,
          colaboradorId: usuarioId,
          detalles: {
            numeroDocumento: numeroDocumentoBase,
            bodegaId: dto.bodegaId,
            itemsAjustados,
            totalDiferenciaUnidades,
            motivo: dto.motivo,
          },
        });
      }

      return {
        mensaje: `Ajuste de inventario aplicado exitosamente bajo el documento ${numeroDocumentoBase}. Se sincronizaron ${itemsAjustados} línea(s) en Kardex.`,
        numeroDocumento: numeroDocumentoBase,
        documentoConfigId,
        itemsAjustados,
        totalDiferenciaUnidades,
      };
    }, { timeout: 120000, maxWait: 15000 });
  }

  // ── Traslado ──────────────────────────────────────────────────────────────

  async procesarTraslado(dto: TrasladoDto, empresaId: number, usuarioId: number) {
    if (dto.bodegaOrigenId === dto.bodegaDestinoId) {
      throw new BadRequestException('La bodega origen y destino deben ser diferentes');
    }

    const items: TrasladoItemDto[] = (dto.items && dto.items.length > 0)
      ? dto.items
      : (dto.productoId && dto.cantidad)
        ? [{
            productoId: dto.productoId,
            cantidad: dto.cantidad,
            loteNumero: dto.loteNumero,
            seriales: dto.seriales,
            notas: dto.notas,
          }]
        : [];

    if (items.length === 0) {
      throw new BadRequestException('Debe incluir al menos un producto a trasladar');
    }

    const [bodegaOrigen, bodegaDestino] = await Promise.all([
      (this.prisma as any).bodega.findFirst({ where: { id: dto.bodegaOrigenId, empresaId } }),
      (this.prisma as any).bodega.findFirst({ where: { id: dto.bodegaDestinoId, empresaId } }),
    ]);
    if (!bodegaOrigen) throw new NotFoundException('Bodega origen no encontrada');
    if (!bodegaDestino) throw new NotFoundException('Bodega destino no encontrada');

    const sameSucursal = bodegaOrigen.sucursalId === bodegaDestino.sucursalId;

    if (!sameSucursal && !dto.documentoId) {
      throw new BadRequestException('El documento de traslado es obligatorio para traslados entre diferentes sucursales.');
    }

    // Pre-validar stock en origen de cada producto
    for (const item of items) {
      const producto = await this.getProducto(item.productoId, empresaId);
      const stockOrigen = await (this.prisma as any).stock.findUnique({
        where: { productoId_bodegaId: { productoId: item.productoId, bodegaId: dto.bodegaOrigenId } },
      });
      const cantOrigen = stockOrigen ? parseFloat(stockOrigen.cantidad.toString()) : 0;
      const reservada = stockOrigen ? parseFloat(stockOrigen.cantidadReservada?.toString() ?? '0') : 0;
      const disponible = cantOrigen - reservada;
      if (disponible < item.cantidad) {
        throw new BadRequestException(
          `Stock disponible insuficiente en origen para "${producto.nombre}". Disponible: ${disponible}, Solicitado: ${item.cantidad}`
        );
      }

      if (producto.manejaSerial && item.seriales && item.seriales.length > 0) {
        if (item.seriales.length !== Math.ceil(item.cantidad)) {
          throw new BadRequestException(
            `La cantidad de seriales (${item.seriales.length}) no coincide con el traslado (${item.cantidad}) para "${producto.nombre}"`
          );
        }
      }
    }

    return this.prisma.$transaction(async (tx: any) => {
      let numeroSalida = '';
      let documentoConfigId: number | null = null;
      if (dto.documentoId) {
        const docConfig = await tx.documentoConfig.findFirst({
          where: { id: dto.documentoId, empresaId },
        });
        if (!docConfig) {
          throw new BadRequestException('El documento de configuración no existe o no pertenece a esta empresa');
        }

        let consecutivo = docConfig.consecutivoSiguiente;

        // Búsqueda defensiva del siguiente consecutivo disponible para evitar colisión de clave única
        while (
          await tx.movimientoInventario.findFirst({
            where: {
              empresaId,
              OR: [
                { numero: `${docConfig.prefijo}-${consecutivo}` },
                { numero: { startsWith: `${docConfig.prefijo}-${consecutivo}-` } },
                { referenciaId: `${docConfig.prefijo}-${consecutivo}` },
              ],
            },
          })
        ) {
          consecutivo++;
        }

        numeroSalida = `${docConfig.prefijo}-${consecutivo}`;
        documentoConfigId = docConfig.id;

        // Se incrementa el consecutivo del documento una sola vez para todo el traslado
        await tx.documentoConfig.update({
          where: { id: docConfig.id },
          data: { consecutivoSiguiente: consecutivo + 1 },
        });
      } else {
        const prefijo = sameSucursal ? 'TRI' : 'TR';
        numeroSalida = await this.generarNumero(prefijo, empresaId, tx);
      }

      const movimientosSalida: any[] = [];
      const todosMovimientos: any[] = [];

      for (let idx = 0; idx < items.length; idx++) {
        const item = items[idx];
        const producto = await this.getProducto(item.productoId, empresaId);
        const cpp = parseFloat(producto.costoPromedio.toString());

        const stockOrigen = await tx.stock.findUnique({
          where: { productoId_bodegaId: { productoId: item.productoId, bodegaId: dto.bodegaOrigenId } },
        });
        const cantOrigen = stockOrigen ? parseFloat(stockOrigen.cantidad.toString()) : 0;

        // Salida de origen
        await tx.stock.update({
          where: { id: stockOrigen.id },
          data: { cantidad: { decrement: item.cantidad } },
        });

        const saldoOrigen = cantOrigen - item.cantidad;

        // Procesar Lote en origen
        let loteId: number | undefined;
        if (producto.manejaLotes) {
          if (item.loteNumero) {
            const lote = await tx.lote.findFirst({
              where: { empresaId, productoId: item.productoId, bodegaId: dto.bodegaOrigenId, numero: item.loteNumero },
            });
            if (!lote) throw new BadRequestException(`El lote ${item.loteNumero} no existe en la bodega origen para "${producto.nombre}"`);
            await tx.lote.update({
              where: { id: lote.id },
              data: { cantidad: { decrement: item.cantidad } },
            });
            loteId = lote.id;
          } else {
            const lotes = await tx.lote.findMany({
              where: { empresaId, productoId: item.productoId, bodegaId: dto.bodegaOrigenId, activo: true, cantidad: { gt: 0 } },
              orderBy: [{ fechaVencimiento: 'asc' }, { id: 'asc' }],
            });
            let restante = item.cantidad;
            for (const lote of lotes) {
              if (restante <= 0) break;
              const cantLote = Number(lote.cantidad);
              if (cantLote <= restante) {
                await tx.lote.update({ where: { id: lote.id }, data: { cantidad: 0 } });
                restante -= cantLote;
              } else {
                await tx.lote.update({ where: { id: lote.id }, data: { cantidad: { decrement: restante } } });
                restante = 0;
                break;
              }
            }
            if (restante > 0 && lotes.length > 0) {
              await tx.lote.update({ where: { id: lotes[0].id }, data: { cantidad: { decrement: restante } } });
            }
          }
        }

        const itemNotas = item.notas || dto.notas || '';
        const loteNotas = item.loteNumero ? ` [Lote: ${item.loteNumero}]` : '';
        const finalNotas = itemNotas ? `${itemNotas}${loteNotas}` : `Traslado en tránsito${loteNotas}`;

        // Cada movimiento individual debe tener un numero único en la BD.
        // Si es 1 producto usa numeroSalida (ej: TIPC-3). Si son varios, numera TIPC-3-1, TIPC-3-2...
        const numSalidaItem = items.length === 1 ? numeroSalida : `${numeroSalida}-${idx + 1}`;

        const mov1 = await tx.movimientoInventario.create({
          data: {
            numero: numSalidaItem,
            empresaId,
            tipo: 'TRASLADO_SALIDA',
            concepto: 'TRASLADO',
            productoId: item.productoId,
            bodegaOrigenId: dto.bodegaOrigenId,
            bodegaDestinoId: dto.bodegaDestinoId,
            cantidad: item.cantidad,
            costoUnitario: cpp,
            costoTotal: item.cantidad * cpp,
            saldoCantidad: saldoOrigen,
            saldoCostoTotal: saldoOrigen * cpp,
            saldoCpp: cpp,
            usuarioId,
            notas: finalNotas,
            estado: sameSucursal ? 'RECIBIDO' : 'EN_TRANSITO',
            referenciaId: numeroSalida,
            referenciaTipo: 'TRASLADO_TI',
            documentoConfigId,
          },
        });

        movimientosSalida.push(mov1);
        todosMovimientos.push(mov1);

        if (sameSucursal) {
          // --- Mismo Establecimiento: Recepción Inmediata Directa ---
          const stockDestino = await this.getOrCreateStock(item.productoId, dto.bodegaDestinoId, empresaId, tx);
          const cantDestinoAnterior = parseFloat(stockDestino.cantidad.toString());
          const saldoDestino = cantDestinoAnterior + item.cantidad;

          await tx.stock.update({
            where: { id: stockDestino.id },
            data: { cantidad: { increment: item.cantidad } },
          });

          let loteDestinoId: number | undefined;
          if (producto.manejaLotes && item.loteNumero) {
            let loteD = await tx.lote.findFirst({
              where: { empresaId, productoId: item.productoId, bodegaId: dto.bodegaDestinoId, numero: item.loteNumero },
            });
            if (loteD) {
              loteD = await tx.lote.update({
                where: { id: loteD.id },
                data: {
                  cantidad: { increment: item.cantidad },
                  cantidadInicial: { increment: item.cantidad },
                },
              });
            } else {
              const loteOrigen = await tx.lote.findFirst({
                where: { empresaId, productoId: item.productoId, bodegaId: dto.bodegaOrigenId, numero: item.loteNumero },
              });
              loteD = await tx.lote.create({
                data: {
                  empresaId,
                  productoId: item.productoId,
                  bodegaId: dto.bodegaDestinoId,
                  numero: item.loteNumero,
                  cantidadInicial: item.cantidad,
                  cantidad: item.cantidad,
                  fechaVencimiento: loteOrigen?.fechaVencimiento ?? null,
                  activo: true,
                },
              });
            }
            loteDestinoId = loteD.id;
          }

          // Número único para la entrada en destino
          const numEntradaItem = items.length === 1 
            ? `${numeroSalida}-E` 
            : `${numeroSalida}-E-${idx + 1}`;

          const mov2 = await tx.movimientoInventario.create({
            data: {
              numero: numEntradaItem,
              empresaId,
              tipo: 'TRASLADO_ENTRADA',
              concepto: 'TRASLADO',
              productoId: item.productoId,
              bodegaOrigenId: dto.bodegaOrigenId,
              bodegaDestinoId: dto.bodegaDestinoId,
              cantidad: item.cantidad,
              costoUnitario: cpp,
              costoTotal: item.cantidad * cpp,
              saldoCantidad: saldoDestino,
              saldoCostoTotal: saldoDestino * cpp,
              saldoCpp: cpp,
              usuarioId,
              notas: finalNotas,
              estado: 'RECIBIDO',
              movimientoParId: mov1.id,
              referenciaId: numeroSalida,
              referenciaTipo: 'TRASLADO_TI',
              documentoConfigId,
            },
          });

          await tx.movimientoInventario.update({
            where: { id: mov1.id },
            data: { movimientoParId: mov2.id },
          });

          todosMovimientos.push(mov2);

          if (producto.manejaSerial) {
            if (item.seriales && item.seriales.length > 0) {
              await tx.numeroSerie.updateMany({
                where: { empresaId, productoId: item.productoId, serial: { in: item.seriales } },
                data: {
                  estado: 'DISPONIBLE',
                  bodegaId: dto.bodegaDestinoId,
                  loteId: loteDestinoId ?? null,
                  movimientoSalidaId: mov1.id,
                  movimientoEntradaId: mov2.id,
                },
              });
            } else {
              const serialsDisponibles = await tx.numeroSerie.findMany({
                where: { empresaId, productoId: item.productoId, bodegaId: dto.bodegaOrigenId, estado: 'DISPONIBLE' },
                orderBy: { id: 'asc' },
                take: Math.ceil(item.cantidad),
              });
              const serialIds = serialsDisponibles.map((s: any) => s.id);
              if (serialIds.length > 0) {
                await tx.numeroSerie.updateMany({
                  where: { id: { in: serialIds } },
                  data: {
                    estado: 'DISPONIBLE',
                    bodegaId: dto.bodegaDestinoId,
                    loteId: loteDestinoId ?? null,
                    movimientoSalidaId: mov1.id,
                    movimientoEntradaId: mov2.id,
                  },
                });
              }
            }
          }
        } else {
          // --- Diferente Establecimiento: Flujo en Tránsito ---
          if (producto.manejaSerial) {
            if (item.seriales && item.seriales.length > 0) {
              await tx.numeroSerie.updateMany({
                where: { empresaId, productoId: item.productoId, serial: { in: item.seriales } },
                data: {
                  estado: 'EN_TRANSITO',
                  bodegaId: null,
                  movimientoSalidaId: mov1.id,
                },
              });
            } else {
              const serialsDisponibles = await tx.numeroSerie.findMany({
                where: { empresaId, productoId: item.productoId, bodegaId: dto.bodegaOrigenId, estado: 'DISPONIBLE' },
                orderBy: { id: 'asc' },
                take: Math.ceil(item.cantidad),
              });
              const serialIds = serialsDisponibles.map((s: any) => s.id);
              if (serialIds.length > 0) {
                await tx.numeroSerie.updateMany({
                  where: { id: { in: serialIds } },
                  data: {
                    estado: 'EN_TRANSITO',
                    bodegaId: null,
                    movimientoSalidaId: mov1.id,
                  },
                });
              }
            }
          }
        }
      }

      return {
        numero: numeroSalida,
        traslado: movimientosSalida[0],
        movimientos: todosMovimientos,
        itemsCount: items.length,
      };
    });
  }

  async recibirTraslado(id: number, empresaId: number, usuarioId: number, documentoId?: number) {
    const mov1 = await (this.prisma as any).movimientoInventario.findFirst({
      where: { id, empresaId, tipo: 'TRASLADO_SALIDA' },
    });
    if (!mov1) throw new NotFoundException('Traslado no encontrado');
    if (mov1.estado !== 'EN_TRANSITO') {
      throw new BadRequestException('Este traslado ya fue recibido o no está en tránsito');
    }
    if (!mov1.bodegaDestinoId) {
      throw new BadRequestException(
        'Este traslado no tiene bodega destino definida y no puede ser recibido. Contacte al administrador.'
      );
    }

    const [bodegaOrigen, bodegaDestino] = await Promise.all([
      (this.prisma as any).bodega.findFirst({ where: { id: mov1.bodegaOrigenId, empresaId } }),
      (this.prisma as any).bodega.findFirst({ where: { id: mov1.bodegaDestinoId, empresaId } }),
    ]);
    const sameSucursal = bodegaOrigen?.sucursalId === bodegaDestino?.sucursalId;

    if (!sameSucursal && !documentoId) {
      throw new BadRequestException('El documento de recepción (RP) es obligatorio para recibir traslados entre sucursales.');
    }

    // Identificar todos los movimientos pertenecientes al mismo documento maestro de traslado que estén en tránsito
    const masterDocRef = mov1.referenciaId;
    const itemsSalida: any[] = masterDocRef
      ? await (this.prisma as any).movimientoInventario.findMany({
          where: {
            empresaId,
            tipo: 'TRASLADO_SALIDA',
            estado: 'EN_TRANSITO',
            referenciaId: masterDocRef,
          },
        })
      : [mov1];

    const itemsToProcess = itemsSalida.length > 0 ? itemsSalida : [mov1];

    return this.prisma.$transaction(async (tx: any) => {
      // Generar consecutivo para el documento de recepción
      let numeroEntrada = '';
      let documentoConfigId: number | null = null;
      if (!sameSucursal && documentoId) {
        const docConfig = await tx.documentoConfig.findFirst({
          where: { id: documentoId, empresaId },
        });
        if (!docConfig) {
          throw new BadRequestException('El documento de configuración de recepción no existe');
        }

        let consecutivo = docConfig.consecutivoSiguiente;
        while (
          await tx.movimientoInventario.findFirst({
            where: {
              empresaId,
              OR: [
                { numero: `${docConfig.prefijo}-${consecutivo}` },
                { numero: { startsWith: `${docConfig.prefijo}-${consecutivo}-` } },
                { referenciaId: `${docConfig.prefijo}-${consecutivo}` },
              ],
            },
          })
        ) {
          consecutivo++;
        }

        numeroEntrada = `${docConfig.prefijo}-${consecutivo}`;
        documentoConfigId = docConfig.id;

        await tx.documentoConfig.update({
          where: { id: docConfig.id },
          data: { consecutivoSiguiente: consecutivo + 1 },
        });
      } else {
        numeroEntrada = await this.generarNumero('MOV', empresaId, tx);
      }

      const updatedMovsSalida: any[] = [];
      const movsEntrada: any[] = [];

      for (let idx = 0; idx < itemsToProcess.length; idx++) {
        const itemSalida = itemsToProcess[idx];
        const prod = await this.getProducto(itemSalida.productoId, empresaId);
        const cpp = parseFloat(prod.costoPromedio.toString());

        const stockDestino = await this.getOrCreateStock(itemSalida.productoId, itemSalida.bodegaDestinoId, empresaId, tx);
        const cantDestinoAnterior = parseFloat(stockDestino.cantidad.toString());
        const saldoDestino = cantDestinoAnterior + parseFloat(itemSalida.cantidad.toString());

        // Entrada en destino
        await tx.stock.update({
          where: { id: stockDestino.id },
          data: { cantidad: { increment: itemSalida.cantidad } },
        });

        // Extraer número de lote de las notas de itemSalida si existe
        let loteNumero: string | null = null;
        if (itemSalida.notas) {
          const match = itemSalida.notas.match(/\[Lote:\s*([^\]]+)\]/);
          if (match) {
            loteNumero = match[1].trim();
          }
        }

        // Procesar Lote en destino
        let loteId: number | undefined;
        if (prod.manejaLotes && loteNumero) {
          let lote = await tx.lote.findFirst({
            where: {
              empresaId,
              productoId: itemSalida.productoId,
              bodegaId: itemSalida.bodegaDestinoId,
              numero: loteNumero,
            },
          });
          if (lote) {
            lote = await tx.lote.update({
              where: { id: lote.id },
              data: {
                cantidad: { increment: itemSalida.cantidad },
                cantidadInicial: { increment: itemSalida.cantidad },
              },
            });
          } else {
            const loteOrigen = await tx.lote.findFirst({
              where: {
                empresaId,
                productoId: itemSalida.productoId,
                bodegaId: itemSalida.bodegaOrigenId,
                numero: loteNumero,
              },
            });
            lote = await tx.lote.create({
              data: {
                empresaId,
                productoId: itemSalida.productoId,
                bodegaId: itemSalida.bodegaDestinoId,
                numero: loteNumero,
                cantidadInicial: itemSalida.cantidad,
                cantidad: itemSalida.cantidad,
                fechaVencimiento: loteOrigen?.fechaVencimiento ?? null,
                activo: true,
              },
            });
          }
          loteId = lote.id;
        }

        // Número único de movimiento para la entrada
        const numEntradaItem = itemsToProcess.length === 1 
          ? numeroEntrada 
          : `${numeroEntrada}-${idx + 1}`;

        // Crear el movimiento TRASLADO_ENTRADA
        const mov2 = await tx.movimientoInventario.create({
          data: {
            numero: numEntradaItem,
            empresaId,
            tipo: 'TRASLADO_ENTRADA',
            concepto: 'TRASLADO',
            productoId: itemSalida.productoId,
            bodegaOrigenId: itemSalida.bodegaOrigenId,
            bodegaDestinoId: itemSalida.bodegaDestinoId,
            cantidad: itemSalida.cantidad,
            costoUnitario: cpp,
            costoTotal: parseFloat(itemSalida.cantidad.toString()) * cpp,
            saldoCantidad: saldoDestino,
            saldoCostoTotal: saldoDestino * cpp,
            saldoCpp: cpp,
            usuarioId,
            notas: itemSalida.notas,
            estado: 'RECIBIDO',
            movimientoParId: itemSalida.id,
            referenciaId: numeroEntrada,
            referenciaTipo: 'RP',
            documentoConfigId,
          },
        });

        // Procesar seriales en destino: ponerlos como DISPONIBLE en la bodega destino
        if (prod.manejaSerial) {
          await tx.numeroSerie.updateMany({
            where: {
              empresaId,
              productoId: itemSalida.productoId,
              movimientoSalidaId: itemSalida.id,
              estado: 'EN_TRANSITO',
            },
            data: {
              estado: 'DISPONIBLE',
              bodegaId: itemSalida.bodegaDestinoId,
              loteId: loteId ?? null,
              movimientoEntradaId: mov2.id,
            },
          });
        }

        // Actualizar itemSalida a RECIBIDO y enlazar con mov2
        const updatedMovSalida = await tx.movimientoInventario.update({
          where: { id: itemSalida.id },
          data: {
            estado: 'RECIBIDO',
            movimientoParId: mov2.id,
          },
        });

        updatedMovsSalida.push(updatedMovSalida);
        movsEntrada.push(mov2);
      }

      return { 
        numero: numeroEntrada, 
        traslado: updatedMovsSalida[0], 
        movimientos: [...updatedMovsSalida, ...movsEntrada] 
      };
    });
  }

  // ── Devolución a Proveedor ─────────────────────────────────────────────────
  // Reduce stock (producto regresa al proveedor por defecto de calidad, etc.)

  async procesarDevolucionProveedor(dto: DevolucionProveedorDto, empresaId: number, usuarioId: number) {
    const producto = await this.getProducto(dto.productoId, empresaId);
    const bodega = await (this.prisma as any).bodega.findFirst({ where: { id: dto.bodegaId, empresaId } });
    if (!bodega) throw new NotFoundException('Bodega no encontrada');

    const stock = await (this.prisma as any).stock.findUnique({
      where: { productoId_bodegaId: { productoId: dto.productoId, bodegaId: dto.bodegaId } },
    });
    const disponible = stock ? parseFloat(stock.cantidad.toString()) : 0;
    if (disponible < dto.cantidad) {
      throw new BadRequestException(`Stock insuficiente. Disponible: ${disponible}, solicitado: ${dto.cantidad}`);
    }

    return this.prisma.$transaction(async (tx: any) => {
      const numero = await this.generarNumero('DEV', empresaId, tx);
      // BC-05: delegar el procesamiento a registrarSalidaInterna para consistencia de lotes y seriales
      return this.registrarSalidaInterna(tx, {
        empresaId,
        productoId: dto.productoId,
        bodegaId: dto.bodegaId,
        cantidad: dto.cantidad,
        concepto: 'DEVOLUCION_PROVEEDOR',
        tipo: 'DEVOLUCION_PROVEEDOR',
        referenciaId: dto.referenciaId,
        referenciaTipo: dto.referenciaId ? 'OrdenCompra' : 'Manual',
        usuarioId,
        numeroMov: numero,
        notas: dto.notas,
        loteNumero: dto.loteNumero,
        seriales: dto.seriales,
      });
    });
  }

  // ── Devolución de Cliente ──────────────────────────────────────────────────
  // Aumenta stock (cliente devuelve mercancía — puede recalcular CPP)

  async procesarDevolucionCliente(dto: DevolucionClienteDto, empresaId: number, usuarioId: number) {
    const producto = await this.getProducto(dto.productoId, empresaId);
    const bodega = await (this.prisma as any).bodega.findFirst({ where: { id: dto.bodegaId, empresaId } });
    if (!bodega) throw new NotFoundException('Bodega no encontrada');

    return this.prisma.$transaction(async (tx: any) => {
      const numero = await this.generarNumero('DEV', empresaId, tx);
      const stock = await this.getOrCreateStock(dto.productoId, dto.bodegaId, empresaId, tx);

      const cantAnterior = parseFloat(stock.cantidad.toString());
      const cppAnterior  = parseFloat(producto.costoPromedio.toString());
      const cantNueva    = dto.cantidad;
      const costoNuevo   = dto.costoUnitario !== undefined && dto.costoUnitario !== null
        ? dto.costoUnitario
        : cppAnterior;

      // Recalcula CPP ponderado multi-bodega
      const { nuevoCPP } = await calcularNuevoCPP(tx, {
        productoId: dto.productoId,
        empresaId,
        cantNueva,
        costoUnitario: costoNuevo,
      });
      const cantTotal     = cantAnterior + cantNueva;
      const saldoCantidad = cantTotal;

      await tx.stock.update({
        where: { productoId_bodegaId: { productoId: dto.productoId, bodegaId: dto.bodegaId } },
        data: { cantidad: { increment: cantNueva } },
      });

      await tx.producto.update({
        where: { id: dto.productoId },
        data: { costoPromedio: nuevoCPP },
      });

      return tx.movimientoInventario.create({
        data: {
          numero,
          empresaId,
          tipo: 'DEVOLUCION_CLIENTE',
          concepto: 'DEVOLUCION_CLIENTE',
          productoId: dto.productoId,
          bodegaDestinoId: dto.bodegaId,
          cantidad: cantNueva,
          costoUnitario: costoNuevo,
          costoTotal: cantNueva * costoNuevo,
          saldoCantidad,
          saldoCostoTotal: saldoCantidad * nuevoCPP,
          saldoCpp: nuevoCPP,
          usuarioId,
          referenciaId: dto.referenciaId,
          referenciaTipo: dto.referenciaId ? 'Factura' : 'Manual',
          notas: dto.notas,
        },
      });
    });
  }
}
