// frontend/src/services/reportes.service.ts
// Capa de datos del módulo Reportes.
// Fase 1 (frontend): agrega la información desde los endpoints existentes.
// Fase 2 (backend): se reemplazará por un endpoint dedicado /reportes/... con
// agregaciones en SQL sin cambiar la interfaz que consumen las pantallas.

import { getFacturasCompra, getProductos } from './inventario.service'
import { getVentasPos } from './pos.service'
import { getFacturas } from './ventas.service'

export type MetodoCosto = 'SIMPLE' | 'PONDERADO'

export interface ProductoMargen {
  id: number
  nombre: string
  sku: string
  costo: number
  precio: number
  costoPct: number   // costo / precio
  margenPct: number  // 1 - costoPct
  stock: number
}

export interface PuntoMensual {
  mes: string        // YYYY-MM
  compras: number    // FC sin IVA
  ventas: number     // ventas netas sin IVA
}

export interface ReporteComprasVentas {
  desde: string
  hasta: string
  // Compras (FC)
  comprasTotal: number      // con IVA
  comprasNetas: number      // sin IVA
  numFacturasCompra: number
  // Ventas
  ventasPosNetas: number
  ventasFacturaNetas: number
  ventasNetas: number       // sin IVA
  ventasBrutas: number      // con IVA
  numVentasPos: number
  numFacturasVenta: number
  ventasPosPosiblementeTruncadas: boolean
  // Costo porcentual promedio
  metodo: MetodoCosto
  costoPctSimple: number
  costoPctPonderado: number
  costoPct: number
  productosAnalizados: number
  productosSinPrecio: number
  // Distribución de las ventas
  capitalReinversion: number   // ventasNetas × costoPct
  utilidadBruta: number        // ventasNetas × (1 - costoPct)
  // Cobertura
  coberturaCompras: number     // capitalReinversion / comprasNetas
  // Detalle
  productos: ProductoMargen[]
  mensual: PuntoMensual[]
}

const n = (v: any) => {
  const x = Number(v)
  return Number.isFinite(x) ? x : 0
}

const fechaISO = (v: any): string => {
  if (!v) return ''
  const d = new Date(v)
  if (isNaN(d.getTime())) return String(v).slice(0, 10)
  // Fecha calendario en Colombia (UTC-5)
  const s = new Date(d.getTime() - 5 * 60 * 60 * 1000)
  return s.toISOString().slice(0, 10)
}

const LIMITE_POS = 100

export async function getReporteComprasVentas(params: {
  desde: string
  hasta: string
  metodo: MetodoCosto
}): Promise<ReporteComprasVentas> {
  const { desde, hasta, metodo } = params

  const [fcs, ventasPos, facturas, productos] = await Promise.all([
    getFacturasCompra().catch(() => []),
    getVentasPos({ desde, hasta }).catch(() => []),
    getFacturas({ desde, hasta }).catch(() => []),
    getProductos({ activo: true }).catch(() => []),
  ])

  // ── Compras (FC) en el rango ──────────────────────────────────────────────
  const fcRango = (fcs as any[]).filter(fc => {
    if (String(fc.estado).toUpperCase() === 'ANULADA') return false
    const f = fechaISO(fc.fechaEmision || fc.createdAt)
    return f >= desde && f <= hasta
  })
  const comprasTotal = fcRango.reduce((a, fc) => a + n(fc.total), 0)
  const comprasNetas = fcRango.reduce((a, fc) => a + (n(fc.subtotal) - n(fc.descuento)), 0)

  // ── Ventas POS ────────────────────────────────────────────────────────────
  const posValidas = (ventasPos as any[]).filter(v => String(v.estado).toUpperCase() !== 'ANULADA')
  const netoPos = (v: any) => n(v.total) - n(v.iva19) - n(v.iva5)
  const ventasPosNetas = posValidas.reduce((a, v) => a + netoPos(v), 0)
  const ventasPosBrutas = posValidas.reduce((a, v) => a + n(v.total), 0)

  // ── Facturas de venta ─────────────────────────────────────────────────────
  const fvValidas = (facturas as any[]).filter(f => {
    const e = String(f.estado).toUpperCase()
    return e !== 'ANULADA' && e !== 'BORRADOR'
  })
  const netoFv = (f: any) => n(f.total) - n(f.iva19) - n(f.iva5)
  const ventasFacturaNetas = fvValidas.reduce((a, f) => a + netoFv(f), 0)
  const ventasFacturaBrutas = fvValidas.reduce((a, f) => a + n(f.total), 0)

  const ventasNetas = ventasPosNetas + ventasFacturaNetas
  const ventasBrutas = ventasPosBrutas + ventasFacturaBrutas

  // ── Costo porcentual promedio de los productos ───────────────────────────
  const listado: ProductoMargen[] = []
  let sinPrecio = 0
  for (const p of productos as any[]) {
    const costo = n(p.costoPromedio)
    const precio = n(p.precioBase)
    if (precio <= 0 || costo <= 0) {
      sinPrecio++
      continue
    }
    const stock = Array.isArray(p.stock)
      ? p.stock.reduce((a: number, s: any) => a + n(s.cantidad), 0)
      : 0
    const costoPct = Math.min(costo / precio, 1.5)
    listado.push({
      id: p.id,
      nombre: p.nombre,
      sku: p.sku,
      costo,
      precio,
      costoPct,
      margenPct: 1 - costoPct,
      stock,
    })
  }

  const costoPctSimple = listado.length
    ? listado.reduce((a, p) => a + p.costoPct, 0) / listado.length
    : 0

  // Ponderado por valor de inventario a precio de venta (refleja lo que realmente se vende/tiene)
  const pesoTotal = listado.reduce((a, p) => a + Math.max(p.stock, 0) * p.precio, 0)
  const costoPctPonderado = pesoTotal > 0
    ? listado.reduce((a, p) => a + Math.max(p.stock, 0) * p.costo, 0) / pesoTotal
    : costoPctSimple

  const costoPct = metodo === 'PONDERADO' ? costoPctPonderado : costoPctSimple

  const capitalReinversion = ventasNetas * costoPct
  const utilidadBruta = ventasNetas - capitalReinversion
  const coberturaCompras = comprasNetas > 0 ? capitalReinversion / comprasNetas : 0

  // ── Serie mensual ─────────────────────────────────────────────────────────
  const mapa = new Map<string, PuntoMensual>()
  const add = (mes: string, campo: 'compras' | 'ventas', valor: number) => {
    if (!mes) return
    const p = mapa.get(mes) || { mes, compras: 0, ventas: 0 }
    p[campo] += valor
    mapa.set(mes, p)
  }
  fcRango.forEach(fc => add(fechaISO(fc.fechaEmision || fc.createdAt).slice(0, 7), 'compras', n(fc.subtotal) - n(fc.descuento)))
  posValidas.forEach(v => add(fechaISO(v.fecha).slice(0, 7), 'ventas', netoPos(v)))
  fvValidas.forEach(f => add(fechaISO(f.fecha || f.createdAt).slice(0, 7), 'ventas', netoFv(f)))
  const mensual = Array.from(mapa.values()).sort((a, b) => a.mes.localeCompare(b.mes))

  return {
    desde,
    hasta,
    comprasTotal,
    comprasNetas,
    numFacturasCompra: fcRango.length,
    ventasPosNetas,
    ventasFacturaNetas,
    ventasNetas,
    ventasBrutas,
    numVentasPos: posValidas.length,
    numFacturasVenta: fvValidas.length,
    ventasPosPosiblementeTruncadas: (ventasPos as any[]).length >= LIMITE_POS,
    metodo,
    costoPctSimple,
    costoPctPonderado,
    costoPct,
    productosAnalizados: listado.length,
    productosSinPrecio: sinPrecio,
    capitalReinversion,
    utilidadBruta,
    coberturaCompras,
    productos: listado.sort((a, b) => b.costoPct - a.costoPct),
    mensual,
  }
}
