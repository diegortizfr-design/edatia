import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import {
  ArrowLeft, ShoppingCart, TrendingUp, PiggyBank, RefreshCw, Info, AlertTriangle,
  Package, Percent, Wallet, Search, BarChart3,
} from 'lucide-react'
import { getReporteComprasVentas, type MetodoCosto } from '../../services/reportes.service'
import { getFechaLocalISO } from '../../lib/utils'

const cop = (v: number) =>
  new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(v || 0)

const pct = (v: number, dec = 1) => `${((v || 0) * 100).toFixed(dec)}%`

const MESES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic']
const labelMes = (ym: string) => {
  const [y, m] = ym.split('-')
  return `${MESES[Number(m) - 1] || m} ${y?.slice(2)}`
}

export function ReporteComprasVentas() {
  const hoy = getFechaLocalISO()
  const [desde, setDesde] = useState(`${hoy.slice(0, 7)}-01`)
  const [hasta, setHasta] = useState(hoy)
  const [metodo, setMetodo] = useState<MetodoCosto>('SIMPLE')
  const [busqueda, setBusqueda] = useState('')
  const [verTodos, setVerTodos] = useState(false)

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ['reporte-compras-ventas', desde, hasta, metodo],
    queryFn: () => getReporteComprasVentas({ desde, hasta, metodo }),
    enabled: !!desde && !!hasta && desde <= hasta,
  })

  const setRango = (tipo: 'mes' | 'mesAnterior' | 'trimestre' | 'anio') => {
    const [y, m] = hoy.split('-').map(Number)
    if (tipo === 'mes') {
      setDesde(`${hoy.slice(0, 7)}-01`); setHasta(hoy)
    } else if (tipo === 'mesAnterior') {
      const py = m === 1 ? y - 1 : y
      const pm = m === 1 ? 12 : m - 1
      const ultimo = new Date(Date.UTC(py, pm, 0)).getUTCDate()
      setDesde(`${py}-${String(pm).padStart(2, '0')}-01`)
      setHasta(`${py}-${String(pm).padStart(2, '0')}-${String(ultimo).padStart(2, '0')}`)
    } else if (tipo === 'trimestre') {
      const d = new Date(Date.UTC(y, m - 3, 1))
      setDesde(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-01`); setHasta(hoy)
    } else {
      setDesde(`${y}-01-01`); setHasta(hoy)
    }
  }

  const productosFiltrados = useMemo(() => {
    const list = data?.productos || []
    const q = busqueda.trim().toLowerCase()
    const f = q ? list.filter(p => p.nombre.toLowerCase().includes(q) || p.sku?.toLowerCase().includes(q)) : list
    return verTodos ? f : f.slice(0, 15)
  }, [data, busqueda, verTodos])

  const maxMensual = useMemo(
    () => Math.max(1, ...(data?.mensual || []).flatMap(p => [p.compras, p.ventas])),
    [data],
  )

  const costoPct = data?.costoPct || 0
  const margenPct = 1 - costoPct

  return (
    <div className="w-full space-y-6">
      {/* Encabezado */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
        <div className="flex items-start gap-3">
          <Link to="/reportes/inventario" className="p-2 rounded-lg hover:bg-slate-100 mt-0.5">
            <ArrowLeft size={18} className="text-slate-500" />
          </Link>
          <div>
            <p className="text-[11px] text-slate-400 font-semibold">Reportes · Inventario</p>
            <h1 className="text-xl md:text-2xl font-extrabold text-slate-800 tracking-tight">
              Compras vs Ventas y Capital de Reinversión
            </h1>
            <p className="text-xs text-slate-500 mt-0.5 max-w-2xl">
              Cuánto invertiste en facturas de compra, cuánto vendiste y cómo se distribuyen tus ventas entre
              <strong> capital para recompra</strong> y <strong>utilidad bruta</strong>, según el costo porcentual promedio de tus productos.
            </p>
          </div>
        </div>
        <button
          onClick={() => refetch()}
          className="flex items-center gap-2 px-3.5 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-50"
        >
          <RefreshCw size={14} className={isFetching ? 'animate-spin' : ''} /> Actualizar
        </button>
      </div>

      {/* Filtros */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2 border border-slate-200 px-3 py-2 bg-slate-50/50 rounded-xl">
          <span className="text-[10px] text-slate-400 font-bold uppercase">Desde</span>
          <input type="date" value={desde} onChange={e => setDesde(e.target.value)} className="text-xs outline-none bg-transparent font-bold text-slate-700" />
        </div>
        <div className="flex items-center gap-2 border border-slate-200 px-3 py-2 bg-slate-50/50 rounded-xl">
          <span className="text-[10px] text-slate-400 font-bold uppercase">Hasta</span>
          <input type="date" value={hasta} onChange={e => setHasta(e.target.value)} className="text-xs outline-none bg-transparent font-bold text-slate-700" />
        </div>
        <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200">
          {([
            ['mes', 'Este mes'], ['mesAnterior', 'Mes anterior'], ['trimestre', 'Últimos 3 meses'], ['anio', 'Este año'],
          ] as const).map(([k, l]) => (
            <button key={k} onClick={() => setRango(k)} className="px-2 py-1 rounded-lg text-[10px] font-bold text-slate-600 hover:bg-white hover:text-indigo-700">
              {l}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 ml-auto">
          <span className="text-[10px] text-slate-400 font-bold uppercase">Costo promedio</span>
          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200">
            {([
              ['SIMPLE', 'Simple'],
              ['PONDERADO', 'Ponderado por inventario'],
            ] as const).map(([k, l]) => (
              <button
                key={k}
                onClick={() => setMetodo(k)}
                className={`px-2.5 py-1 rounded-lg text-[10px] font-bold transition-all ${
                  metodo === k ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {l}
              </button>
            ))}
          </div>
        </div>
      </div>

      {desde > hasta && (
        <div className="text-xs bg-rose-50 border border-rose-200 text-rose-700 rounded-xl px-4 py-2.5">
          La fecha "Desde" no puede ser mayor que "Hasta".
        </div>
      )}

      {isLoading && (
        <div className="bg-white rounded-2xl border border-slate-200 p-16 text-center text-slate-400 text-sm">
          Calculando reporte...
        </div>
      )}

      {data && (
        <>
          {data.ventasPosPosiblementeTruncadas && (
            <div className="flex items-start gap-2 text-xs bg-amber-50 border border-amber-200 text-amber-800 rounded-xl px-4 py-2.5">
              <AlertTriangle size={15} className="shrink-0 mt-0.5" />
              <span>
                El rango tiene 100 o más ventas POS; la vista previa actual solo suma las 100 más recientes.
                Al conectar el endpoint dedicado del reporte (fase backend) se tomarán todas las ventas del periodo.
              </span>
            </div>
          )}

          {/* KPIs principales */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <Kpi
              icon={<ShoppingCart size={20} />} color="rose"
              titulo="Invertido en compras (FC)"
              valor={cop(data.comprasNetas)}
              detalle={`${data.numFacturasCompra} facturas · ${cop(data.comprasTotal)} con IVA`}
            />
            <Kpi
              icon={<TrendingUp size={20} />} color="emerald"
              titulo="Total vendido (neto)"
              valor={cop(data.ventasNetas)}
              detalle={`POS ${cop(data.ventasPosNetas)} · Facturas ${cop(data.ventasFacturaNetas)}`}
            />
            <Kpi
              icon={<RefreshCw size={20} />} color="indigo"
              titulo="Capital para recompra"
              valor={cop(data.capitalReinversion)}
              detalle={`${pct(costoPct)} de las ventas (costo promedio)`}
            />
            <Kpi
              icon={<PiggyBank size={20} />} color="amber"
              titulo="Utilidad bruta estimada"
              valor={cop(data.utilidadBruta)}
              detalle={`${pct(margenPct)} de las ventas (margen promedio)`}
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Distribución de las ventas */}
            <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-5">
              <div className="flex items-center gap-2">
                <Wallet size={16} className="text-indigo-600" />
                <h3 className="font-extrabold text-slate-800 text-sm uppercase tracking-wider">¿Qué hacer con lo vendido?</h3>
              </div>

              <div>
                <div className="flex justify-between text-[11px] font-bold text-slate-500 mb-1.5">
                  <span>Ventas netas del periodo</span>
                  <span className="text-slate-800">{cop(data.ventasNetas)}</span>
                </div>
                <div className="h-9 w-full rounded-xl overflow-hidden flex bg-slate-100 border border-slate-200">
                  <div
                    className="bg-indigo-600 text-white text-[11px] font-bold flex items-center justify-center whitespace-nowrap overflow-hidden"
                    style={{ width: `${Math.min(100, costoPct * 100)}%` }}
                  >
                    {costoPct > 0.12 && `Recompra ${pct(costoPct, 0)}`}
                  </div>
                  <div
                    className="bg-amber-400 text-amber-950 text-[11px] font-bold flex items-center justify-center whitespace-nowrap overflow-hidden"
                    style={{ width: `${Math.max(0, margenPct * 100)}%` }}
                  >
                    {margenPct > 0.12 && `Utilidad ${pct(margenPct, 0)}`}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-xl border border-indigo-100 bg-indigo-50/60 p-4">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-indigo-500">Destinar a recompra</p>
                  <p className="text-xl font-extrabold text-indigo-700 mt-1">{cop(data.capitalReinversion)}</p>
                  <p className="text-[11px] text-indigo-700/80 mt-1 leading-snug">
                    Es el dinero que debes reinvertir para reponer la mercancía vendida y mantener tu inventario.
                  </p>
                </div>
                <div className="rounded-xl border border-amber-100 bg-amber-50/70 p-4">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-amber-600">Utilidad bruta</p>
                  <p className="text-xl font-extrabold text-amber-700 mt-1">{cop(data.utilidadBruta)}</p>
                  <p className="text-[11px] text-amber-800/80 mt-1 leading-snug">
                    Lo que queda para cubrir gastos operativos (arriendo, nómina, servicios) y la ganancia.
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Recuperación de lo invertido en FC</p>
                  <span className={`text-sm font-extrabold ${data.coberturaCompras >= 1 ? 'text-emerald-600' : 'text-rose-600'}`}>
                    {data.comprasNetas > 0 ? pct(data.coberturaCompras, 0) : '—'}
                  </span>
                </div>
                <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className={`h-2 rounded-full ${data.coberturaCompras >= 1 ? 'bg-emerald-500' : 'bg-rose-500'}`}
                    style={{ width: `${Math.min(100, data.coberturaCompras * 100)}%` }}
                  />
                </div>
                <p className="text-[11px] text-slate-500 leading-snug">
                  {data.comprasNetas <= 0
                    ? 'No hay facturas de compra en el periodo seleccionado.'
                    : data.coberturaCompras >= 1
                      ? `Con lo vendido ya recuperaste el costo de lo comprado en el periodo y te sobran ${cop(data.capitalReinversion - data.comprasNetas)} de capital.`
                      : `El costo de lo vendido cubre ${pct(data.coberturaCompras, 0)} de lo comprado. Aún hay ${cop(data.comprasNetas - data.capitalReinversion)} invertidos en mercancía en bodega.`}
                </p>
              </div>
            </div>

            {/* Cálculo del costo porcentual */}
            <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4">
              <div className="flex items-center gap-2">
                <Percent size={16} className="text-indigo-600" />
                <h3 className="font-extrabold text-slate-800 text-sm uppercase tracking-wider">Costo porcentual promedio</h3>
              </div>

              <div className="text-center py-3">
                <p className="text-5xl font-black text-indigo-700 tracking-tight">{pct(costoPct)}</p>
                <p className="text-xs text-slate-500 mt-1">
                  De cada $100 vendidos, <strong>{cop(costoPct * 100)}</strong> son costo y <strong>{cop(margenPct * 100)}</strong> margen bruto.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className={`rounded-xl border p-3 ${metodo === 'SIMPLE' ? 'border-indigo-300 bg-indigo-50/50' : 'border-slate-200'}`}>
                  <p className="text-[10px] font-bold uppercase text-slate-400">Simple</p>
                  <p className="text-lg font-extrabold text-slate-800">{pct(data.costoPctSimple)}</p>
                  <p className="text-[10px] text-slate-500 leading-snug">Promedio de (costo ÷ precio) de cada producto.</p>
                </div>
                <div className={`rounded-xl border p-3 ${metodo === 'PONDERADO' ? 'border-indigo-300 bg-indigo-50/50' : 'border-slate-200'}`}>
                  <p className="text-[10px] font-bold uppercase text-slate-400">Ponderado</p>
                  <p className="text-lg font-extrabold text-slate-800">{pct(data.costoPctPonderado)}</p>
                  <p className="text-[10px] text-slate-500 leading-snug">Pesa más los productos con más unidades en stock.</p>
                </div>
              </div>

              <div className="flex items-start gap-2 text-[11px] bg-slate-50 border border-slate-200 rounded-xl p-3 text-slate-600">
                <Info size={14} className="shrink-0 mt-0.5 text-slate-400" />
                <span>
                  Calculado con <strong>{data.productosAnalizados}</strong> productos activos con costo y precio de venta.
                  {data.productosSinPrecio > 0 && <> Se excluyeron <strong>{data.productosSinPrecio}</strong> sin costo o sin precio.</>}
                  {' '}Fórmula: <em>Recompra = Ventas netas × % costo</em>; <em>Utilidad bruta = Ventas netas − Recompra</em>.
                </span>
              </div>
            </div>
          </div>

          {/* Evolución mensual */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-2">
                <BarChart3 size={16} className="text-indigo-600" />
                <h3 className="font-extrabold text-slate-800 text-sm uppercase tracking-wider">Compras vs ventas por mes</h3>
              </div>
              <div className="flex items-center gap-3 text-[11px] font-semibold text-slate-500">
                <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-rose-400" /> Compras (sin IVA)</span>
                <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-emerald-500" /> Ventas netas</span>
              </div>
            </div>

            {data.mensual.length === 0 ? (
              <p className="text-center text-sm text-slate-400 py-10">Sin movimientos en el periodo.</p>
            ) : (
              <div className="flex items-end gap-4 h-56 overflow-x-auto pb-1">
                {data.mensual.map(p => (
                  <div key={p.mes} className="flex flex-col items-center gap-1.5 min-w-[64px] flex-1 h-full justify-end">
                    <div className="flex items-end gap-1 h-full w-full justify-center">
                      <div
                        className="w-5 bg-rose-400 rounded-t-md"
                        style={{ height: `${(p.compras / maxMensual) * 100}%` }}
                        title={`Compras: ${cop(p.compras)}`}
                      />
                      <div
                        className="w-5 bg-emerald-500 rounded-t-md"
                        style={{ height: `${(p.ventas / maxMensual) * 100}%` }}
                        title={`Ventas: ${cop(p.ventas)}`}
                      />
                    </div>
                    <span className="text-[10px] font-bold text-slate-500">{labelMes(p.mes)}</span>
                  </div>
                ))}
              </div>
            )}

            {data.mensual.length > 0 && (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-[10px] uppercase tracking-wider text-slate-400 border-b border-slate-100">
                      <th className="text-left py-2 px-2">Mes</th>
                      <th className="text-right py-2 px-2">Compras</th>
                      <th className="text-right py-2 px-2">Ventas netas</th>
                      <th className="text-right py-2 px-2">Recompra ({pct(costoPct, 0)})</th>
                      <th className="text-right py-2 px-2">Utilidad bruta</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-50">
                    {data.mensual.map(p => (
                      <tr key={p.mes} className="text-slate-700">
                        <td className="py-2 px-2 font-semibold">{labelMes(p.mes)}</td>
                        <td className="py-2 px-2 text-right tabular-nums">{cop(p.compras)}</td>
                        <td className="py-2 px-2 text-right tabular-nums">{cop(p.ventas)}</td>
                        <td className="py-2 px-2 text-right tabular-nums text-indigo-700 font-semibold">{cop(p.ventas * costoPct)}</td>
                        <td className="py-2 px-2 text-right tabular-nums text-amber-700 font-semibold">{cop(p.ventas * margenPct)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Detalle por producto */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4">
            <div className="flex items-center justify-between flex-wrap gap-3">
              <div className="flex items-center gap-2">
                <Package size={16} className="text-indigo-600" />
                <h3 className="font-extrabold text-slate-800 text-sm uppercase tracking-wider">Costo porcentual por producto</h3>
              </div>
              <div className="flex items-center gap-2 border border-slate-200 px-3 py-1.5 bg-slate-50/50 rounded-xl">
                <Search size={13} className="text-slate-400" />
                <input
                  value={busqueda}
                  onChange={e => setBusqueda(e.target.value)}
                  placeholder="Buscar producto o SKU..."
                  className="text-xs outline-none bg-transparent w-48"
                />
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-[10px] uppercase tracking-wider text-slate-400 border-b border-slate-100">
                    <th className="text-left py-2 px-2">Producto</th>
                    <th className="text-right py-2 px-2">Costo prom.</th>
                    <th className="text-right py-2 px-2">Precio venta</th>
                    <th className="text-right py-2 px-2">% Costo</th>
                    <th className="text-right py-2 px-2">% Margen</th>
                    <th className="text-right py-2 px-2">Stock</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50">
                  {productosFiltrados.map(p => (
                    <tr key={p.id} className="text-slate-700">
                      <td className="py-2 px-2">
                        <p className="font-semibold text-slate-800">{p.nombre}</p>
                        <p className="text-[10px] font-mono text-slate-400">{p.sku}</p>
                      </td>
                      <td className="py-2 px-2 text-right tabular-nums">{cop(p.costo)}</td>
                      <td className="py-2 px-2 text-right tabular-nums">{cop(p.precio)}</td>
                      <td className="py-2 px-2 text-right">
                        <span className={`font-bold ${p.costoPct > costoPct + 0.1 ? 'text-rose-600' : p.costoPct < costoPct - 0.1 ? 'text-emerald-600' : 'text-slate-700'}`}>
                          {pct(p.costoPct)}
                        </span>
                      </td>
                      <td className="py-2 px-2 text-right tabular-nums">{pct(p.margenPct)}</td>
                      <td className="py-2 px-2 text-right tabular-nums">{p.stock}</td>
                    </tr>
                  ))}
                  {productosFiltrados.length === 0 && (
                    <tr><td colSpan={6} className="text-center py-8 text-slate-400">Sin productos para mostrar.</td></tr>
                  )}
                </tbody>
              </table>
            </div>

            {(data.productos.length > 15 && !busqueda) && (
              <button
                onClick={() => setVerTodos(v => !v)}
                className="text-xs font-bold text-indigo-600 hover:text-indigo-800"
              >
                {verTodos ? 'Ver menos' : `Ver los ${data.productos.length} productos`}
              </button>
            )}
            <p className="text-[10px] text-slate-400">
              Ordenado de mayor a menor % de costo. En rojo los productos con costo muy por encima del promedio (menor margen); en verde los de mejor margen.
            </p>
          </div>
        </>
      )}
    </div>
  )
}

function Kpi({ icon, color, titulo, valor, detalle }: {
  icon: React.ReactNode
  color: 'rose' | 'emerald' | 'indigo' | 'amber'
  titulo: string
  valor: string
  detalle: string
}) {
  const c = {
    rose: 'bg-rose-50 text-rose-600',
    emerald: 'bg-emerald-50 text-emerald-600',
    indigo: 'bg-indigo-50 text-indigo-600',
    amber: 'bg-amber-50 text-amber-600',
  }[color]
  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 flex items-start gap-3">
      <div className={`p-2.5 rounded-xl ${c}`}>{icon}</div>
      <div className="min-w-0">
        <span className="text-[10px] text-slate-400 font-bold block uppercase tracking-wider">{titulo}</span>
        <span className="text-lg font-extrabold text-slate-800 block truncate">{valor}</span>
        <span className="text-[10px] text-slate-500 block leading-snug">{detalle}</span>
      </div>
    </div>
  )
}
