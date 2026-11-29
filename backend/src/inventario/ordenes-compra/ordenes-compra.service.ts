import {
  Injectable, NotFoundException, BadRequestException, ConflictException, OnModuleInit,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateOrdenCompraDto, UpdateOrdenCompraDto, RecibirOrdenCompraDto, AprobarOrdenCompraDto, RechazarOrdenCompraDto } from './dto/orden-compra.dto';
import { calcularNuevoCPP } from '../common/costo-promedio.helper';

const OC_INCLUDE = {
  empresa: {
    select: {
      id: true,
      nombre: true,
      nombreComercial: true,
      nit: true,
      digitoVerificacion: true,
      regimenFiscal: true,
      responsabilidades: true,
      telefono: true,
      email: true,
      correoFacturacion: true,
      direccion: true,
      municipio: true,
      departamento: true,
      logo: true,
    },
  },
  proveedor: {
    select: {
      id: true,
      nombre: true,
      nombreComercial: true,
      tipoDocumento: true,
      numeroDocumento: true,
      digitoVerificacion: true,
      email: true,
      telefono: true,
      celular: true,
      direccion: true,
      municipio: true,
    },
  },
  bodega: { select: { id: true, nombre: true, codigo: true, sucursalId: true } },
  documentoConfig: { select: { id: true, nombre: true, prefijo: true } },
  aprobadoPor: { select: { id: true, nombre: true, usuario: true } },
  rechazadoPor: { select: { id: true, nombre: true, usuario: true } },
  items: {
    include: {
      producto: { select: { id: true, nombre: true, sku: true, costoPromedio: true, tipoIva: true, unidadMedida: { select: { abreviatura: true } } } },
      variante: { select: { id: true, nombre: true, sku: true, atributos: true } },
    },
  },
  recepciones: {
    include: {
      documentoConfig: { select: { id: true, nombre: true, prefijo: true } },
      bodega: { select: { id: true, nombre: true, codigo: true } },
      items: {
        include: {
          producto: { select: { id: true, nombre: true, sku: true, tipoIva: true } },
          ordenCompraItem: {
            include: {
              producto: { select: { id: true, nombre: true, sku: true, tipoIva: true } },
              variante: { select: { id: true, nombre: true, sku: true, atributos: true } },
            },
          },
          facturaCompraItem: {
            include: {
              producto: { select: { id: true, nombre: true, sku: true, tipoIva: true } },
              variante: { select: { id: true, nombre: true, sku: true, atributos: true } },
            },
          },
          variante: { select: { id: true, nombre: true, sku: true, atributos: true } },
        },
      },
    },
    orderBy: { createdAt: 'desc' as const },
  },
  facturas: {
    select: { id: true, numero: true, total: true, estado: true, createdAt: true }
  }
};

@Injectable()
export class OrdenesCompraService implements OnModuleInit {
  constructor(private readonly prisma: PrismaService) {}

  async onModuleInit() {
    await this.sincronizarRecepcionesPendientes();
  }

  /**
   * Auto-repara recepciones históricas que quedaron con inventarioAfectado: false
   * garantizando que sumen al stock físico y generen su respectivo Kardex.
   */
  async sincronizarRecepcionesPendientes() {
    try {
      const pendientes = await (this.prisma as any).recepcionMercancia.findMany({
        where: { inventarioAfectado: false },
        include: {
          items: true,
          ordenCompra: { select: { bodegaId: true } },
        },
      });

      if (!pendientes || pendientes.length === 0) return;

      console.log(`[OrdenesCompraService] Sincronizando ${pendientes.length} recepción(es) con inventario pendiente...`);

      for (const rec of pendientes) {
        let bodegaId = rec.bodegaId || rec.ordenCompra?.bodegaId;
        if (!bodegaId) {
          const bPrincipal = await this.prisma.bodega.findFirst({
            where: { empresaId: rec.empresaId, activo: true },
            orderBy: [{ esPrincipal: 'desc' }, { id: 'asc' }],
          });
          bodegaId = bPrincipal?.id;
        }
        if (!bodegaId) continue;

        await this.prisma.$transaction(async (tx: any) => {
          for (const item of rec.items) {
            const productoId = item.productoId;
            const cantNueva = Number(item.cantidadRecibida);
            const costoUnitario = Number(item.costoUnitario);
            if (!productoId || cantNueva <= 0) continue;

            const movExistente = await tx.movimientoInventario.findFirst({
              where: { referenciaId: rec.numero, productoId, empresaId: rec.empresaId },
            });
            if (movExistente) continue;

            let stock = await tx.stock.findUnique({
              where: { productoId_bodegaId: { productoId, bodegaId } },
            });
            if (!stock) {
              stock = await tx.stock.create({
                data: { productoId, bodegaId, empresaId: rec.empresaId, cantidad: 0, cantidadReservada: 0 },
              });
            }

            const cantAnterior = Number(stock.cantidad);
            const cantTotal = cantAnterior + cantNueva;

            const { nuevoCPP } = await calcularNuevoCPP(tx, {
              productoId,
              empresaId: rec.empresaId,
              cantNueva,
              costoUnitario,
            });

            await tx.stock.update({
              where: { id: stock.id },
              data: { cantidad: { increment: cantNueva } },
            });

            if (item.varianteId) {
              let stockVar = await (tx as any).stockVariante.findFirst({
                where: { varianteId: item.varianteId, bodegaId },
              });
              if (!stockVar) {
                await (tx as any).stockVariante.create({
                  data: { empresaId: rec.empresaId, varianteId: item.varianteId, bodegaId, cantidad: cantNueva, cantidadReservada: 0 },
                });
              } else {
                await (tx as any).stockVariante.update({
                  where: { id: stockVar.id },
                  data: { cantidad: { increment: cantNueva } },
                });
              }
            }

            await tx.producto.update({
              where: { id: productoId },
              data: { costoPromedio: nuevoCPP, costoUltimo: costoUnitario, costo: costoUnitario },
            });

            const year = new Date().getFullYear();
            const movCount = await tx.movimientoInventario.count({
              where: { empresaId: rec.empresaId, numero: { startsWith: `MOV-${year}-` } },
            });
            let seqMov = movCount + 1;
            let numMov = `MOV-${year}-${String(seqMov).padStart(5, '0')}`;
            while (await tx.movimientoInventario.findFirst({ where: { empresaId: rec.empresaId, numero: numMov } })) {
              seqMov++;
              numMov = `MOV-${year}-${String(seqMov).padStart(5, '0')}`;
            }

            await tx.movimientoInventario.create({
              data: {
                numero: numMov,
                empresaId: rec.empresaId,
                tipo: 'ENTRADA',
                concepto: 'RECEPCION_COMPRA',
                productoId,
                bodegaDestinoId: bodegaId,
                cantidad: cantNueva,
                costoUnitario,
                costoTotal: cantNueva * costoUnitario,
                saldoCantidad: cantTotal,
                saldoCostoTotal: cantTotal * nuevoCPP,
                saldoCpp: nuevoCPP,
                usuarioId: rec.usuarioId,
                referenciaId: rec.numero,
                referenciaTipo: 'RP',
                notas: `Auto-sincronización de inventario para recepción ${rec.numero}`,
              },
            });
          }

          await tx.recepcionMercancia.update({
            where: { id: rec.id },
            data: { inventarioAfectado: true },
          });
        });
      }
      console.log(`[OrdenesCompraService] Recepciones pendientes sincronizadas exitosamente.`);
    } catch (err: any) {
      console.warn(`[OrdenesCompraService] Advertencia en sincronizarRecepcionesPendientes:`, err?.message);
    }
  }

  // ── Helpers ──────────────────────────────────────────────────────────────

  private async generarNumeroOC(empresaId: number, tx?: any): Promise<string> {
    const year = new Date().getFullYear();
    const db = tx || this.prisma;
    const count = await (db as any).ordenCompra.count({
      where: { empresaId, numero: { startsWith: `OC-${year}-` } },
    });
    let seq = count + 1;
    let num = `OC-${year}-${String(seq).padStart(5, '0')}`;
    while (await (db as any).ordenCompra.findFirst({ where: { empresaId, numero: num } })) {
      seq++;
      num = `OC-${year}-${String(seq).padStart(5, '0')}`;
    }
    return num;
  }

  private async generarNumeroREC(empresaId: number, tx?: any): Promise<string> {
    const year = new Date().getFullYear();
    const db = tx || this.prisma;
    const count = await (db as any).recepcionMercancia.count({
      where: { empresaId, numero: { startsWith: `REC-${year}-` } },
    });
    let seq = count + 1;
    let num = `REC-${year}-${String(seq).padStart(5, '0')}`;
    while (await (db as any).recepcionMercancia.findFirst({ where: { empresaId, numero: num } })) {
      seq++;
      num = `REC-${year}-${String(seq).padStart(5, '0')}`;
    }
    return num;
  }

  private calcularTotalesItem(
    cantidad: number,
    costoUnitario: number,
    descuentoPct = 0,
    producto?: any,
    ivaPctOverride?: number,
  ) {
    const subtotalBruto = cantidad * costoUnitario;
    const descuento = subtotalBruto * (descuentoPct / 100);
    const subtotal = subtotalBruto - descuento;

    let tasaIva = 0;
    if (typeof ivaPctOverride === 'number') {
      tasaIva = ivaPctOverride / 100;
    } else if (producto) {
      const isExento =
        producto.productoExentoIva === true ||
        producto.liquidarIva === false ||
        producto.tipoIva === 'EXENTO' ||
        producto.tipoIva === 'EXCLUIDO';
      if (!isExento) {
        if (producto.tipoIva === 'GRAVADO_19') {
          tasaIva = 0.19;
        } else if (producto.tipoIva === 'GRAVADO_5') {
          tasaIva = 0.05;
        } else if (Array.isArray(producto.appliedTaxIds) && producto.appliedTaxIds.length > 0) {
          if (producto.appliedTaxIds.some((t: string) => t.toLowerCase().includes('19'))) tasaIva = 0.19;
          else if (producto.appliedTaxIds.some((t: string) => t.toLowerCase().includes('5'))) tasaIva = 0.05;
        }
      }
    }

    const ivaValor = subtotal * tasaIva;
    const total = subtotal + ivaValor;
    return { subtotal, ivaValor, total, descuento };
  }

  private calcularTotalesOC(items: Array<{ subtotal: number; ivaValor: number; total: number }>) {
    return items.reduce(
      (acc, item) => ({
        subtotal: acc.subtotal + item.subtotal,
        iva: acc.iva + item.ivaValor,
        total: acc.total + item.total,
      }),
      { subtotal: 0, iva: 0, total: 0 },
    );
  }

  // ── CRUD ─────────────────────────────────────────────────────────────────

  async findAll(empresaId: number, filters?: { estado?: string; proveedorId?: number }) {
    const where: any = { empresaId };
    if (filters?.estado) where.estado = filters.estado;
    if (filters?.proveedorId) where.proveedorId = filters.proveedorId;

    return (this.prisma as any).ordenCompra.findMany({
      where,
      include: {
        proveedor: { select: { id: true, nombre: true, nombreComercial: true, numeroDocumento: true, telefono: true, email: true } },
        bodega: { select: { id: true, nombre: true, codigo: true } },
        items: {
          include: {
            producto: { select: { id: true, nombre: true, sku: true } },
            variante: { select: { id: true, nombre: true, sku: true } },
          }
        },
        recepciones: {
          include: {
            bodega: { select: { id: true, nombre: true, codigo: true } },
            items: {
              include: {
                producto: { select: { id: true, nombre: true, sku: true } },
                variante: { select: { id: true, nombre: true, sku: true } },
                ordenCompraItem: {
                  include: {
                    producto: { select: { id: true, nombre: true, sku: true } },
                    variante: { select: { id: true, nombre: true, sku: true } },
                  }
                },
                facturaCompraItem: {
                  include: {
                    producto: { select: { id: true, nombre: true, sku: true } },
                    variante: { select: { id: true, nombre: true, sku: true } },
                  }
                }
              }
            }
          }
        },
        _count: { select: { items: true, recepciones: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findOne(id: number, empresaId: number) {
    const oc = await (this.prisma as any).ordenCompra.findFirst({
      where: { id, empresaId },
      include: OC_INCLUDE,
    });
    if (!oc) throw new NotFoundException('Orden de compra no encontrada');
    return oc;
  }

  async create(dto: CreateOrdenCompraDto, empresaId: number, usuarioId: number) {
    if (!dto.items?.length) throw new BadRequestException('La orden debe tener al menos un ítem');

    if (dto.fechaEsperada) {
      const hoy = new Date();
      hoy.setHours(0, 0, 0, 0);
      const fechaEsp = new Date(dto.fechaEsperada);
      if (fechaEsp < hoy) {
        throw new BadRequestException('La fecha esperada de entrega no puede ser anterior a la fecha actual');
      }
    }

    // Verificar proveedor y bodega pertenecen a la empresa
    const [proveedor, bodega] = await Promise.all([
      this.prisma.tercero.findFirst({ where: { id: dto.proveedorId, empresaId, esProveedor: true } }),
      (this.prisma as any).bodega.findFirst({ where: { id: dto.bodegaId, empresaId } }),
    ]);
    if (!proveedor) throw new NotFoundException('Proveedor no encontrado');
    if (!bodega) throw new NotFoundException('Bodega no encontrada');

    // Obtener productos para calcular IVA
    const productoIds = dto.items.map(i => i.productoId);
    const productos = await (this.prisma as any).producto.findMany({
      where: { id: { in: productoIds }, empresaId },
      select: {
        id: true,
        tipoIva: true,
        liquidarIva: true,
        productoExentoIva: true,
        appliedTaxIds: true,
        costo: true,
        costoPromedio: true,
      },
    });
    const productoMap = new Map(productos.map((p: any) => [p.id, p]));

    // Calcular totales por ítem
    const itemsCalculados = dto.items.map(item => {
      const producto = productoMap.get(item.productoId) as any;
      if (!producto) throw new NotFoundException(`Producto ${item.productoId} no encontrado`);
      const totales = this.calcularTotalesItem(
        item.cantidad,
        item.costoUnitario,
        item.descuentoPct ?? 0,
        producto,
        item.ivaPct,
      );
      return { ...item, ...totales };
    });

    const totalesOC = this.calcularTotalesOC(itemsCalculados);

    return this.prisma.$transaction(async (tx: any) => {
      let numero: string;
      if (dto.documentoConfigId) {
        const docConfig = await tx.documentoConfig.findFirst({
          where: { id: dto.documentoConfigId, empresaId, sigla: 'OC' },
        });
        if (!docConfig) {
          throw new NotFoundException('Resolución de documento de orden de compra no encontrada');
        }
        numero = `${docConfig.prefijo}-${docConfig.consecutivoSiguiente}`;
        await tx.documentoConfig.update({
          where: { id: docConfig.id },
          data: { consecutivoSiguiente: { increment: 1 } },
        });
      } else {
        numero = await this.generarNumeroOC(empresaId, tx);
      }

      return tx.ordenCompra.create({
        data: {
          numero,
          empresaId,
          documentoConfigId: dto.documentoConfigId,
          proveedorId: dto.proveedorId,
          bodegaId: dto.bodegaId,
          fechaEsperada: dto.fechaEsperada ? new Date(dto.fechaEsperada) : undefined,
          notas: dto.notas,
          usuarioId,
          subtotal: totalesOC.subtotal,
          descuento: itemsCalculados.reduce((acc, i) => acc + i.descuento, 0),
          iva: totalesOC.iva,
          total: totalesOC.total,
          items: {
            create: itemsCalculados.map(item => ({
              productoId: item.productoId,
              varianteId: item.varianteId || undefined,
              cantidad: item.cantidad,
              costoUnitario: item.costoUnitario,
              descuentoPct: item.descuentoPct ?? 0,
              subtotal: item.subtotal,
              ivaValor: item.ivaValor,
              total: item.total,
            })),
          },
        },
        include: OC_INCLUDE,
      });
    });
  }

  async update(id: number, dto: UpdateOrdenCompraDto, empresaId: number) {
    const oc = await this.findOne(id, empresaId);
    if (oc.estado !== 'BORRADOR') {
      throw new BadRequestException('Solo se pueden editar órdenes en estado BORRADOR');
    }

    if (dto.fechaEsperada) {
      const hoy = new Date();
      hoy.setHours(0, 0, 0, 0);
      const fechaEsp = new Date(dto.fechaEsperada);
      if (fechaEsp < hoy) {
        throw new BadRequestException('La fecha esperada de entrega no puede ser anterior a la fecha actual');
      }
    }

    return this.prisma.$transaction(async (tx: any) => {
      // Si hay nuevos ítems, eliminar los anteriores y recrear
      if (dto.items && dto.items.length > 0) {
        await tx.ordenCompraItem.deleteMany({ where: { ordenCompraId: id } });

        const productoIds = dto.items.map(i => i.productoId);
        const productos = await tx.producto.findMany({
          where: { id: { in: productoIds }, empresaId },
          select: {
            id: true,
            tipoIva: true,
            liquidarIva: true,
            productoExentoIva: true,
            appliedTaxIds: true,
            costo: true,
            costoPromedio: true,
          },
        });
        const productoMap = new Map(productos.map((p: any) => [p.id, p]));

        const itemsCalculados = dto.items.map((item: any) => {
          const producto = productoMap.get(item.productoId) as any;
          if (!producto) throw new NotFoundException(`Producto ${item.productoId} no encontrado`);
          const totales = this.calcularTotalesItem(
            item.cantidad,
            item.costoUnitario,
            item.descuentoPct ?? 0,
            producto,
            item.ivaPct,
          );
          return { ...item, ...totales };
        });

        const totalesOC = this.calcularTotalesOC(itemsCalculados);

        await tx.ordenCompraItem.createMany({
          data: itemsCalculados.map((item: any) => ({
            ordenCompraId: id,
            productoId: item.productoId,
            cantidad: item.cantidad,
            costoUnitario: item.costoUnitario,
            descuentoPct: item.descuentoPct ?? 0,
            subtotal: item.subtotal,
            ivaValor: item.ivaValor,
            total: item.total,
          })),
        });

        return tx.ordenCompra.update({
          where: { id },
          data: {
            proveedorId: dto.proveedorId,
            bodegaId: dto.bodegaId,
            fechaEsperada: dto.fechaEsperada ? new Date(dto.fechaEsperada) : undefined,
            notas: dto.notas,
            subtotal: totalesOC.subtotal,
            iva: totalesOC.iva,
            total: totalesOC.total,
            descuento: itemsCalculados.reduce((acc: number, i: any) => acc + i.descuento, 0),
          },
          include: OC_INCLUDE,
        });
      }

      return tx.ordenCompra.update({
        where: { id },
        data: {
          proveedorId: dto.proveedorId,
          bodegaId: dto.bodegaId,
          fechaEsperada: dto.fechaEsperada ? new Date(dto.fechaEsperada) : undefined,
          notas: dto.notas,
        },
        include: OC_INCLUDE,
      });
    });
  }

  // ── Transiciones de estado ────────────────────────────────────────────────

  async aprobar(id: number, dto: AprobarOrdenCompraDto, empresaId: number, usuarioId: number) {
    const oc = await this.findOne(id, empresaId);
    if (oc.estado !== 'BORRADOR') {
      throw new BadRequestException(`No se puede aprobar una orden en estado ${oc.estado}`);
    }
    return (this.prisma as any).ordenCompra.update({
      where: { id },
      data: {
        estado: 'APROBADA',
        aprobadoPorId: usuarioId,
        fechaAprobacion: new Date(),
        notasAprobacion: dto.notasAprobacion || null,
      },
      include: OC_INCLUDE,
    });
  }

  async rechazar(id: number, dto: RechazarOrdenCompraDto, empresaId: number, usuarioId: number) {
    const oc = await this.findOne(id, empresaId);
    if (oc.estado !== 'BORRADOR') {
      throw new BadRequestException(`No se puede rechazar una orden en estado ${oc.estado}`);
    }
    return (this.prisma as any).ordenCompra.update({
      where: { id },
      data: {
        estado: 'RECHAZADA',
        rechazadoPorId: usuarioId,
        fechaRechazo: new Date(),
        notasRechazo: dto.notasRechazo || null,
      },
      include: OC_INCLUDE,
    });
  }

  async anular(id: number, empresaId: number) {
    const oc = await this.findOne(id, empresaId);
    if (['RECIBIDA', 'ANULADA'].includes(oc.estado)) {
      throw new BadRequestException(`No se puede anular una orden en estado ${oc.estado}`);
    }
    return (this.prisma as any).ordenCompra.update({
      where: { id },
      data: { estado: 'ANULADA' },
      include: OC_INCLUDE,
    });
  }

  // ── Recepción de Mercancía ─────────────────────────────────────────────────
  // Crea la recepción, actualiza stock (upsert) y recalcula CPP — todo en una sola transacción

  async recibir(id: number, dto: RecibirOrdenCompraDto, empresaId: number, usuarioId: number) {
    const oc = await this.findOne(id, empresaId);
    if (!['APROBADA', 'RECIBIDA_PARCIAL'].includes(oc.estado)) {
      throw new BadRequestException(
        `No se puede recibir mercancía de una orden en estado ${oc.estado}. Debe estar APROBADA o RECIBIDA_PARCIAL.`
      );
    }

    if (!dto.items?.length) throw new BadRequestException('Debe especificar al menos un ítem a recibir');

    // Validar que los ítems pertenecen a esta OC y no sobrepasan lo pendiente
    const ocItemsMap = new Map(oc.items.map((i: any) => [i.id, i]));
    for (const ri of dto.items) {
      const ocItem = ocItemsMap.get(ri.ordenCompraItemId) as any;
      if (!ocItem) throw new NotFoundException(`Ítem ${ri.ordenCompraItemId} no pertenece a esta orden`);
      const pendiente = parseFloat(ocItem.cantidad.toString()) - parseFloat(ocItem.cantidadRecibida.toString());
      if (ri.cantidadRecibida > pendiente + 0.001) {
        throw new BadRequestException(
          `Producto ${ocItem.producto?.nombre}: cantidad a recibir (${ri.cantidadRecibida}) supera lo pendiente (${pendiente.toFixed(3)})`
        );
      }
    }

    const year = new Date().getFullYear();

    return this.prisma.$transaction(async (tx: any) => {
      let numeroRec: string;
      let docConfig = null;
      if (dto.documentoConfigId) {
        docConfig = await tx.documentoConfig.findFirst({
          where: { id: dto.documentoConfigId, empresaId },
        });
      }
      if (!docConfig) {
        docConfig = await tx.documentoConfig.findFirst({
          where: {
            empresaId,
            estado: 'ACTIVO',
            OR: [
              { sigla: { in: ['RP', 'REC', 'RCO'] } },
              { prefijo: { in: ['RP', 'REC', 'RCO'] } },
              { tipoOperacion: { in: ['RECEPCION', 'RECEPCION_COMPRA', 'ENTRADA'] } },
            ],
          },
          orderBy: { id: 'asc' },
        });
      }

      if (docConfig) {
        let consecutivo = docConfig.consecutivoSiguiente || 1;
        numeroRec = `${docConfig.prefijo}-${consecutivo}`;
        while (await tx.recepcionMercancia.findFirst({ where: { empresaId, numero: numeroRec } })) {
          consecutivo++;
          numeroRec = `${docConfig.prefijo}-${consecutivo}`;
        }
        await tx.documentoConfig.update({
          where: { id: docConfig.id },
          data: { consecutivoSiguiente: consecutivo + 1 },
        });
      } else {
        numeroRec = await this.generarNumeroREC(empresaId, tx);
      }

      // Check if there is an uncrossed FacturaCompra for this OC
      const fc = await tx.facturaCompra.findFirst({
        where: { ordenCompraId: id, recepcionId: null, empresaId },
      });

      // La recepción física de mercancía en bodega SIEMPRE afecta inventario y suma stock
      const inventarioAfectado = true;

      // 1. Crear la recepción con sus ítems
      const recepcion = await tx.recepcionMercancia.create({
        data: {
          numero: numeroRec,
          empresaId,
          documentoConfigId: docConfig ? docConfig.id : null,
          ordenCompraId: id,
          bodegaId: oc.bodegaId ?? undefined,
          usuarioId,
          notas: dto.notas,
          inventarioAfectado,
          items: {
            create: dto.items.map(ri => {
              const ocItem = ocItemsMap.get(ri.ordenCompraItemId) as any;
              return {
                productoId: ocItem.productoId,
                varianteId: ri.varianteId || ocItem.varianteId || undefined,
                ordenCompraItemId: ri.ordenCompraItemId,
                cantidadRecibida: ri.cantidadRecibida,
                costoUnitario: ri.costoUnitario ?? parseFloat(ocItem.costoUnitario.toString()),
              };
            }),
          },
        },
      });

      if (fc) {
        // Link the FC to this reception
        await tx.facturaCompra.update({
          where: { id: fc.id },
          data: { recepcionId: numeroRec, estadoRecepcion: 'RECIBIDO' },
        });
      }

      // 2. Para cada ítem recibido: actualizar stock + recalcular CPP + crear movimiento en kardex
      for (const ri of dto.items) {
          const ocItem = ocItemsMap.get(ri.ordenCompraItemId) as any;
          const costoUnitario = ri.costoUnitario ?? parseFloat(ocItem.costoUnitario.toString());
          const productoId = ocItem.productoId;
          const bodegaId = oc.bodegaId;

          // Obtener producto actual (CPP vigente)
          const producto = await tx.producto.findUnique({ where: { id: productoId } });
          if (!producto) throw new NotFoundException(`Producto ${productoId} no encontrado`);

          // Validaciones de Lotes y Seriales
          if (producto.manejaLotes && !ri.loteNumero) {
            throw new BadRequestException(`Debe especificar el número de lote para el producto ${producto.nombre}`);
          }
          if (producto.manejaSerial) {
            if (!ri.seriales || ri.seriales.length === 0) {
              throw new BadRequestException(`Debe especificar los números de serie para el producto ${producto.nombre}`);
            }
            if (ri.seriales.length !== Math.ceil(ri.cantidadRecibida)) {
              throw new BadRequestException(`La cantidad de seriales (${ri.seriales.length}) no coincide con la cantidad recibida (${ri.cantidadRecibida}) para el producto ${producto.nombre}`);
            }
          }

          // Obtener o crear stock
          let stock = await tx.stock.findUnique({
            where: { productoId_bodegaId: { productoId, bodegaId } },
          });
          if (!stock) {
            stock = await tx.stock.create({
              data: { productoId, bodegaId, empresaId, cantidad: 0, cantidadReservada: 0 },
            });
          }

          const cantAnterior = parseFloat(stock.cantidad.toString());
          const cantNueva = ri.cantidadRecibida;
          const cantTotal = cantAnterior + cantNueva;

          // Recalcular CPP ponderado multi-bodega con prevención de saldo negativo
          const { nuevoCPP } = await calcularNuevoCPP(tx, {
            productoId,
            empresaId,
            cantNueva,
            costoUnitario,
          });

          // Actualizar stock
          await tx.stock.update({
            where: { productoId_bodegaId: { productoId, bodegaId } },
            data: { cantidad: { increment: cantNueva } },
          });

          // Actualizar CPP y Costo Última Compra del producto
          await tx.producto.update({
            where: { id: productoId },
            data: {
              costoPromedio: nuevoCPP,
              costoUltimo: costoUnitario,
            },
          });

          // Actualizar Stock de Variante si aplica
          const varId = ri.varianteId || ocItem.varianteId || null;
          if (varId) {
            let stockVar = await (tx as any).stockVariante.findFirst({
              where: { varianteId: varId, bodegaId },
            });
            if (!stockVar) {
              await (tx as any).stockVariante.create({
                data: {
                  empresaId,
                  varianteId: varId,
                  bodegaId,
                  cantidad: cantNueva,
                  cantidadReservada: 0,
                },
              });
            } else {
              await (tx as any).stockVariante.update({
                where: { id: stockVar.id },
                data: { cantidad: { increment: cantNueva } },
              });
            }
            await (tx as any).varianteProducto.update({
              where: { id: varId },
              data: { costoPromedio: nuevoCPP },
            }).catch(() => {});
          }

          // Procesar Lote si maneja lotes
          let loteId: number | undefined;
          if (producto.manejaLotes && ri.loteNumero) {
            let lote = await tx.lote.findFirst({
              where: {
                empresaId,
                productoId,
                bodegaId,
                numero: ri.loteNumero,
              },
            });
            if (lote) {
              lote = await tx.lote.update({
                where: { id: lote.id },
                data: {
                  cantidad: { increment: cantNueva },
                  cantidadInicial: { increment: cantNueva },
                  fechaVencimiento: ri.fechaVencimiento ? new Date(ri.fechaVencimiento) : lote.fechaVencimiento,
                },
              });
            } else {
              lote = await tx.lote.create({
                data: {
                  empresaId,
                  productoId,
                  bodegaId,
                  numero: ri.loteNumero,
                  cantidadInicial: cantNueva,
                  cantidad: cantNueva,
                  fechaVencimiento: ri.fechaVencimiento ? new Date(ri.fechaVencimiento) : null,
                  activo: true,
                },
              });
            }
            loteId = lote.id;
          }

          // Generar número de movimiento de Kardex (aislado por empresa)
          const movCount = await tx.movimientoInventario.count({
            where: { empresaId, numero: { startsWith: `MOV-${year}-` } },
          });
          let seqMov = movCount + 1;
          let numMov = `MOV-${year}-${String(seqMov).padStart(5, '0')}`;
          while (await tx.movimientoInventario.findFirst({ where: { empresaId, numero: numMov } })) {
            seqMov++;
            numMov = `MOV-${year}-${String(seqMov).padStart(5, '0')}`;
          }

          // Notas para registrar el lote si existe
          const loteNotas = ri.loteNumero ? ` [Lote: ${ri.loteNumero}]` : '';
          let varInfo = '';
          if (varId) {
            const v = await (tx as any).varianteProducto.findUnique({ where: { id: varId }, select: { nombre: true, sku: true } }).catch(() => null);
            if (v) varInfo = ` [Variante: ${v.nombre} (${v.sku})]`;
          }

          // Crear movimiento en el kardex
          const mov = await tx.movimientoInventario.create({
            data: {
              numero: numMov,
              empresaId,
              tipo: 'ENTRADA',
              concepto: 'COMPRA',
              productoId,
              bodegaDestinoId: bodegaId,
              cantidad: cantNueva,
              costoUnitario,
              costoTotal: cantNueva * costoUnitario,
              saldoCantidad: cantTotal,
              saldoCostoTotal: cantTotal * nuevoCPP,
              saldoCpp: nuevoCPP,
              usuarioId,
              referenciaId: numeroRec,
              referenciaTipo: 'RP',
              notas: `Recepción ${numeroRec} · OC ${oc.numero}${loteNotas}${varInfo}`,
            },
          });

          // Procesar Seriales si maneja seriales
          if (producto.manejaSerial && ri.seriales && ri.seriales.length > 0) {
            for (const s of ri.seriales) {
              const existeSerial = await tx.numeroSerie.findFirst({
                where: {
                  empresaId,
                  productoId,
                  serial: s,
                },
              });
              if (existeSerial) {
                await tx.numeroSerie.update({
                  where: { id: existeSerial.id },
                  data: {
                    estado: 'DISPONIBLE',
                    bodegaId,
                    loteId: loteId ?? null,
                    movimientoEntradaId: mov.id,
                  },
                });
              } else {
                await tx.numeroSerie.create({
                  data: {
                    empresaId,
                    productoId,
                    bodegaId,
                    loteId: loteId ?? null,
                    serial: s,
                    estado: 'DISPONIBLE',
                    movimientoEntradaId: mov.id,
                  },
                });
              }
            }
          }

          // Actualizar cantidadRecibida del ítem de la OC
          await tx.ordenCompraItem.update({
            where: { id: ri.ordenCompraItemId },
            data: { cantidadRecibida: { increment: cantNueva } },
          });
        }

      // 3. Determinar nuevo estado de la OC
      // Recargar ítems actualizados para verificar si todo fue recibido
      const itemsActualizados = await tx.ordenCompraItem.findMany({ where: { ordenCompraId: id } });
      const todoRecibido = itemsActualizados.every((item: any) => {
        const recibido = parseFloat(item.cantidadRecibida.toString());
        const total = parseFloat(item.cantidad.toString());
        return recibido >= total - 0.001;
      });

      const nuevoEstado = todoRecibido ? 'RECIBIDA' : 'RECIBIDA_PARCIAL';
      await tx.ordenCompra.update({
        where: { id },
        data: {
          estado: nuevoEstado,
          fechaRecepcion: todoRecibido ? new Date() : undefined,
        },
      });

      return {
        recepcion,
        estado: nuevoEstado,
        message: todoRecibido
          ? `Recepción completa registrada. OC marcada como RECIBIDA.`
          : `Recepción parcial registrada. Quedan ítems pendientes.`,
      };
    });
  }
}
