import { Link, useParams } from 'react-router-dom'
import {
  BarChart3, Package, Receipt, Calculator, ArrowRight, Lock, PieChart,
  TrendingUp, Layers, Wallet, FileText, Scale,
} from 'lucide-react'

type Seccion = 'inventario' | 'facturacion' | 'contables'

interface ReporteDef {
  titulo: string
  descripcion: string
  to?: string
  icon: React.ReactNode
  disponible: boolean
}

const SECCIONES: Record<Seccion, {
  titulo: string
  descripcion: string
  icon: React.ReactNode
  color: string
  reportes: ReporteDef[]
}> = {
  inventario: {
    titulo: 'Reportes de Inventario',
    descripcion: 'Inversión en compras, rotación, valorización y capital de reinversión.',
    icon: <Package size={20} />,
    color: 'indigo',
    reportes: [
      {
        titulo: 'Compras vs Ventas y Capital de Reinversión',
        descripcion: 'Cuánto invertiste en FC, cuánto vendiste, qué parte de las ventas es utilidad bruta y cuánto debes destinar a recompra.',
        to: '/reportes/inventario/compras-vs-ventas',
        icon: <PieChart size={18} />,
        disponible: true,
      },
      { titulo: 'Valorización de Inventario', descripcion: 'Valor del stock a costo promedio y a precio de venta por bodega.', icon: <Layers size={18} />, disponible: false },
      { titulo: 'Rotación y Productos Sin Movimiento', descripcion: 'Días de inventario, productos estancados y sugerencia de recompra.', icon: <TrendingUp size={18} />, disponible: false },
    ],
  },
  facturacion: {
    titulo: 'Reportes de Facturación',
    descripcion: 'Ventas por periodo, canal, vendedor, cliente y producto.',
    icon: <Receipt size={20} />,
    color: 'emerald',
    reportes: [
      { titulo: 'Ventas por Periodo y Canal', descripcion: 'POS, facturas y tienda digital comparados por día, semana o mes.', icon: <BarChart3 size={18} />, disponible: false },
      { titulo: 'Ventas por Vendedor', descripcion: 'Desempeño y comisiones por vendedor.', icon: <Wallet size={18} />, disponible: false },
      { titulo: 'Top Productos y Clientes', descripcion: 'Productos más vendidos y clientes con mayor facturación.', icon: <FileText size={18} />, disponible: false },
    ],
  },
  contables: {
    titulo: 'Reportes Contables',
    descripcion: 'Estados financieros, balances y libros auxiliares.',
    icon: <Calculator size={20} />,
    color: 'amber',
    reportes: [
      { titulo: 'Balance de Comprobación', descripcion: 'Débitos, créditos y saldos por cuenta del PUC.', to: '/contabilidad/reportes', icon: <Scale size={18} />, disponible: true },
      { titulo: 'Estado de Resultados', descripcion: 'Ingresos, costos y gastos del periodo.', to: '/contabilidad/reportes', icon: <TrendingUp size={18} />, disponible: true },
      { titulo: 'Libro Auxiliar por Tercero', descripcion: 'Movimientos contables detallados por tercero.', icon: <FileText size={18} />, disponible: false },
    ],
  },
}

const COLOR: Record<string, { bg: string; text: string; border: string }> = {
  indigo:  { bg: 'bg-indigo-50',  text: 'text-indigo-600',  border: 'border-indigo-100' },
  emerald: { bg: 'bg-emerald-50', text: 'text-emerald-600', border: 'border-emerald-100' },
  amber:   { bg: 'bg-amber-50',   text: 'text-amber-600',   border: 'border-amber-100' },
}

export function ReportesHub() {
  const { seccion } = useParams<{ seccion?: Seccion }>()
  const visibles: Seccion[] = seccion && SECCIONES[seccion]
    ? [seccion]
    : ['inventario', 'facturacion', 'contables']

  return (
    <div className="w-full space-y-6">
      <div className="border-b border-slate-100 pb-4">
        <h1 className="text-2xl font-extrabold text-slate-800 flex items-center gap-2 tracking-tight">
          <BarChart3 size={24} className="text-indigo-600" />
          {seccion && SECCIONES[seccion] ? SECCIONES[seccion].titulo : 'Reportes'}
        </h1>
        <p className="text-slate-500 text-xs mt-0.5">
          Centro de análisis del negocio: inventario, facturación y contabilidad en un solo lugar.
        </p>
      </div>

      {/* Tabs de submódulos */}
      <div className="flex flex-wrap gap-2">
        <Link
          to="/reportes"
          className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border transition-all ${
            !seccion ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
          }`}
        >
          Todos
        </Link>
        {(Object.keys(SECCIONES) as Seccion[]).map(key => (
          <Link
            key={key}
            to={`/reportes/${key}`}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border transition-all ${
              seccion === key ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
            }`}
          >
            {SECCIONES[key].titulo.replace('Reportes ', '').replace(/^de /, '').replace(/^\w/, c => c.toUpperCase())}
          </Link>
        ))}
      </div>

      <div className="space-y-8">
        {visibles.map(key => {
          const s = SECCIONES[key]
          const c = COLOR[s.color]
          return (
            <section key={key} className="space-y-3">
              <div className="flex items-center gap-3">
                <div className={`p-2 rounded-xl ${c.bg} ${c.text}`}>{s.icon}</div>
                <div>
                  <h2 className="font-extrabold text-slate-800 text-sm uppercase tracking-wider">{s.titulo}</h2>
                  <p className="text-[11px] text-slate-500">{s.descripcion}</p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {s.reportes.map(r => {
                  const card = (
                    <div
                      className={`h-full bg-white rounded-2xl border p-5 flex flex-col gap-3 transition-all ${
                        r.disponible
                          ? `border-slate-200 hover:border-indigo-300 hover:shadow-md cursor-pointer`
                          : 'border-dashed border-slate-200 opacity-70'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className={`p-2 rounded-lg ${r.disponible ? `${c.bg} ${c.text}` : 'bg-slate-100 text-slate-400'}`}>
                          {r.icon}
                        </div>
                        {r.disponible ? (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-100">
                            Disponible
                          </span>
                        ) : (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-500 flex items-center gap-1">
                            <Lock size={10} /> Próximamente
                          </span>
                        )}
                      </div>
                      <div className="flex-1">
                        <h3 className="font-bold text-slate-800 text-sm leading-snug">{r.titulo}</h3>
                        <p className="text-xs text-slate-500 mt-1 leading-relaxed">{r.descripcion}</p>
                      </div>
                      {r.disponible && (
                        <div className={`flex items-center gap-1 text-xs font-bold ${c.text}`}>
                          Abrir reporte <ArrowRight size={13} />
                        </div>
                      )}
                    </div>
                  )
                  return r.disponible && r.to
                    ? <Link key={r.titulo} to={r.to}>{card}</Link>
                    : <div key={r.titulo}>{card}</div>
                })}
              </div>
            </section>
          )
        })}
      </div>
    </div>
  )
}
