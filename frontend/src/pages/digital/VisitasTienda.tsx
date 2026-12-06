import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { Eye, ShoppingBag, ShoppingCart, CreditCard, Loader2, TrendingUp, Share2, UserPlus, MessageCircle, CheckCircle2, ArrowUpRight } from 'lucide-react'
import api from '../../services/api'
import toast from 'react-hot-toast'

interface TopAliadoMetrica {
  aliadoId: number
  nombre: string
  codigoReferido: string
  estado: string
  visitas: number
  visitantesUnicos: number
  productosVistos: number
  iniciosCheckout: number
  pedidos: number
  ventas: number
}

interface EstadisticasAliados {
  visitasPortal: number
  visitantesUnicosPortal: number
  registrosNuevos: number
  conversionRegistroPct: number
  visitasTienda: number
  participacionVisitasPct: number
  productosVistos: number
  iniciosCheckout: number
  conversionCheckoutPct: number
  pedidosGenerados: number
  topAliados: TopAliadoMetrica[]
}

interface Estadisticas {
  rangoDias: number | null
  esTodoHistorial?: boolean
  zonaHoraria?: string
  fechaInicioHistorial?: string | null
  resumen: {
    visitas: number
    visitantesUnicos: number
    productosVistos: number
    agregadosCarrito: number
    iniciosCheckout: number
    contactosWhatsApp?: number
    pedidosWeb?: number
    pedidosPorConfirmar?: number
    ventasWeb?: number
    conversionCheckoutPct: number
  }
  porDia: { dia: string; visitas: number; visitantes: number }[]
  porOrigen: { origen: string; visitas: number }[]
  porDispositivo: { dispositivo: string; visitas: number }[]
  topProductos: { productoId: number; nombre: string; vistas: number }[]
  aliados?: EstadisticasAliados
}

type RangoFiltro = 1 | 'ayer' | 7 | 30 | 90 | 'todo'

const RANGOS: { valor: RangoFiltro; etiqueta: string }[] = [
  { valor: 1, etiqueta: 'Hoy' },
  { valor: 'ayer', etiqueta: 'Ayer' },
  { valor: 7, etiqueta: '7 días' },
  { valor: 30, etiqueta: '30 días' },
  { valor: 90, etiqueta: '90 días' },
  { valor: 'todo', etiqueta: 'Todo' },
]

const CANAL_UI: Record<string, { label: string; colorClass: string }> = {
  meta_ads: { label: 'Meta Ads (Pauta)', colorClass: 'bg-indigo-600' },
  facebook: { label: 'Facebook (Orgánico)', colorClass: 'bg-[#1877F2]' },
  instagram: { label: 'Instagram', colorClass: 'bg-pink-500' },
  whatsapp: { label: 'WhatsApp', colorClass: 'bg-emerald-500' },
  aliados: { label: 'Aliados (enlaces referidos)', colorClass: 'bg-teal-500' },
  google: { label: 'Google', colorClass: 'bg-amber-500' },
  tiktok: { label: 'TikTok', colorClass: 'bg-slate-900' },
  telegram: { label: 'Telegram', colorClass: 'bg-sky-500' },
  directo: { label: 'Directo', colorClass: 'bg-sky-500' },
}

const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']

function formatFechaCorta(fechaIso: string): string {
  const [anio, mes, dia] = fechaIso.split('-')
  const mesIdx = Number(mes) - 1
  if (!anio || !dia || Number.isNaN(mesIdx) || mesIdx < 0 || mesIdx > 11) return fechaIso
  return `${Number(dia)} ${MESES_CORTOS[mesIdx]} ${anio}`
}

const Tarjeta = ({
  icono,
  titulo,
  valor,
  sufijo,
  subtitulo,
  onClick,
}: {
  icono: React.ReactNode
  titulo: string
  valor: number
  sufijo?: string
  subtitulo?: string
  onClick?: () => void
}) => {
  const content = (
    <>
      <div className="flex items-center gap-2 text-slate-500 text-xs font-semibold uppercase tracking-wide">
        {icono}
        <span>{titulo}</span>
        {onClick && (
          <ArrowUpRight size={14} className="ml-auto text-slate-300 group-hover:text-emerald-600 transition-colors" />
        )}
      </div>
      <p className="text-3xl font-bold text-slate-800 mt-2">
        {valor.toLocaleString('es-CO')}
        {sufijo && <span className="text-lg text-slate-400 ml-1">{sufijo}</span>}
      </p>
      {subtitulo && <p className="text-xs text-slate-500 mt-1">{subtitulo}</p>}
    </>
  )

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm cursor-pointer hover:border-emerald-300 hover:shadow-md transition-all text-left w-full group"
        title="Ver panel de pedidos web"
      >
        {content}
      </button>
    )
  }

  return <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">{content}</div>
}

export function VisitasTienda() {
  const navigate = useNavigate()
  const [rango, setRango] = useState<RangoFiltro>(30)
  const [datos, setDatos] = useState<Estadisticas | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelado = false
    const cargar = async () => {
      try {
        setLoading(true)
        const res = await api.get('/digital/analitica', { params: { dias: rango } })
        if (!cancelado) setDatos(res.data)
      } catch {
        if (!cancelado) toast.error('No se pudieron cargar las estadísticas de la tienda')
      } finally {
        if (!cancelado) setLoading(false)
      }
    }
    cargar()
    return () => { cancelado = true }
  }, [rango])

  const maxDia = Math.max(1, ...(datos?.porDia.map(d => d.visitas) ?? [1]))
  const maxOrigen = Math.max(1, ...(datos?.porOrigen.map(o => o.visitas) ?? [1]))
  const maxProducto = Math.max(1, ...(datos?.topProductos.map(p => p.vistas) ?? [1]))

  return (
    <div className="space-y-6 max-w-6xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-800">Visitas de la Tienda Virtual</h1>
          <p className="text-slate-500 text-sm">
            Cuántas personas entran, de dónde llegan y qué productos miran. · Horario Colombia (COT)
            {rango === 'todo' && datos?.fechaInicioHistorial ? ` · Desde ${formatFechaCorta(datos.fechaInicioHistorial)}` : ''}
          </p>
        </div>
        <div className="flex flex-wrap gap-1 bg-slate-100 p-1 rounded-lg">
          {RANGOS.map(r => (
            <button
              key={String(r.valor)}
              onClick={() => setRango(r.valor)}
              className={`px-3 py-1.5 text-sm rounded-md font-medium transition ${rango === r.valor ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
            >
              {r.etiqueta}
            </button>
          ))}
        </div>
      </div>

      {loading && !datos ? (
        <div className="flex flex-col items-center justify-center py-20 text-slate-400">
          <Loader2 size={40} className="animate-spin mb-4" />
          <p>Cargando estadísticas...</p>
        </div>
      ) : datos && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
            <Tarjeta
              icono={<Eye size={14} />}
              titulo="Visitas"
              valor={datos.resumen.visitas}
              subtitulo={`${datos.resumen.visitantesUnicos.toLocaleString('es-CO')} únicos`}
            />
            <Tarjeta icono={<ShoppingBag size={14} />} titulo="Productos vistos" valor={datos.resumen.productosVistos} />
            <Tarjeta icono={<ShoppingCart size={14} />} titulo="Al carrito" valor={datos.resumen.agregadosCarrito} />
            <Tarjeta icono={<CreditCard size={14} />} titulo="Inician compra" valor={datos.resumen.iniciosCheckout} />
            <Tarjeta
              icono={<MessageCircle size={14} className="text-emerald-600" />}
              titulo="Clics WhatsApp"
              valor={datos.resumen.contactosWhatsApp ?? 0}
            />
            <Tarjeta
              icono={<CheckCircle2 size={14} className="text-emerald-600" />}
              titulo="Pedidos confirmados"
              valor={datos.resumen.pedidosWeb ?? 0}
              onClick={() => navigate('/digital/dashboard')}
              subtitulo={
                (() => {
                  const ventasTxt =
                    (datos.resumen.ventasWeb ?? 0) > 0
                      ? `$${Math.round(datos.resumen.ventasWeb ?? 0).toLocaleString('es-CO')} en ventas`
                      : 'Sin cierres web aún'
                  const porConfirmar = datos.resumen.pedidosPorConfirmar ?? 0
                  return porConfirmar > 0 ? `${ventasTxt} · ${porConfirmar} por confirmar` : ventasTxt
                })()
              }
            />
          </div>

          <div className="flex items-center gap-2 text-sm bg-emerald-50 text-emerald-700 px-4 py-2.5 rounded-lg font-medium w-fit">
            <TrendingUp size={16} />
            <span>
              {`De cada 100 visitas, ${datos.resumen.conversionCheckoutPct} inician compra web`}
              {(datos.resumen.contactosWhatsApp ?? 0) > 0 && ` · ${(datos.resumen.contactosWhatsApp ?? 0).toLocaleString('es-CO')} clics a WhatsApp`}
            </span>
          </div>

          <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
            <div className="flex items-center justify-between gap-2 mb-4">
              <h2 className="font-semibold text-slate-700">Visitas por día</h2>
              <span className="text-xs text-slate-400">Horario Colombia (UTC-5)</span>
            </div>
            {datos.porDia.length === 0 ? (
              <p className="text-sm text-slate-400">Aún no hay visitas registradas en este periodo.</p>
            ) : (
              <>
                <div className="flex items-end gap-1 h-40">
                  {datos.porDia.map(d => (
                    <div key={d.dia} className="flex-1 flex flex-col items-center justify-end h-full group relative">
                      <div
                        className="w-full bg-indigo-500 hover:bg-indigo-600 rounded-t transition-colors"
                        style={{ height: `${Math.max(4, (d.visitas / maxDia) * 100)}%` }}
                      />
                      <span className="absolute -top-6 hidden group-hover:block text-[10px] bg-slate-800 text-white px-2 py-0.5 rounded whitespace-nowrap z-10">
                        {`${formatFechaCorta(d.dia)}: ${d.visitas} visitas (${d.visitantes} únicos)`}
                      </span>
                    </div>
                  ))}
                </div>
                <div className="flex justify-between text-xs text-slate-400 mt-2 pt-2 border-t border-slate-100">
                  <span>{formatFechaCorta(datos.porDia[0].dia)}</span>
                  <span>{formatFechaCorta(datos.porDia[datos.porDia.length - 1].dia)}</span>
                </div>
              </>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
              <h2 className="font-semibold text-slate-700 mb-4">¿De dónde llegan?</h2>
              <div className="space-y-3">
                {datos.porOrigen.length === 0 && <p className="text-sm text-slate-400">Sin datos todavía.</p>}
                {datos.porOrigen.map(o => {
                  const canal = CANAL_UI[o.origen] ?? { label: o.origen, colorClass: 'bg-sky-500' }
                  return (
                    <div key={o.origen}>
                      <div className="flex justify-between text-sm mb-1">
                        <span className="text-slate-700 font-medium">{canal.label}</span>
                        <span className="font-semibold text-slate-800">{o.visitas}</span>
                      </div>
                      <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full ${canal.colorClass}`}
                          style={{ width: `${(o.visitas / maxOrigen) * 100}%` }}
                        />
                      </div>
                    </div>
                  )
                })}
              </div>
              {datos.porDispositivo.length > 0 && (
                <div className="flex flex-wrap gap-2 mt-5 pt-4 border-t border-slate-100">
                  {datos.porDispositivo.map(d => (
                    <span key={d.dispositivo} className="text-xs bg-slate-100 text-slate-600 px-2.5 py-1 rounded-full font-medium">
                      {`${d.dispositivo.toLowerCase()}: ${d.visitas}`}
                    </span>
                  ))}
                </div>
              )}
              <p className="text-[11px] text-slate-400 mt-3">
                Nota: los enlaces compartidos por WhatsApp sin <code>?utm_source=wa</code> llegan sin referrer y se cuentan en Directo.
              </p>
            </div>

            <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
              <h2 className="font-semibold text-slate-700 mb-4">Productos más vistos</h2>
              <div className="space-y-3">
                {datos.topProductos.length === 0 && <p className="text-sm text-slate-400">Sin datos todavía.</p>}
                {datos.topProductos.map(p => (
                  <div key={p.productoId}>
                    <div className="flex justify-between text-sm mb-1 gap-3">
                      <span className="text-slate-600 truncate">{p.nombre}</span>
                      <span className="font-semibold text-slate-800">{p.vistas}</span>
                    </div>
                    <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div className="h-full bg-indigo-500 rounded-full" style={{ width: `${(p.vistas / maxProducto) * 100}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {datos.aliados && (
            <div className="space-y-4 pt-2">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                <div className="flex items-center gap-2">
                  <Share2 size={18} className="text-emerald-600" />
                  <h2 className="text-lg font-bold text-slate-800">Programa de Aliados</h2>
                </div>
                <p className="text-xs text-slate-500">
                  {rango === 'todo'
                    ? 'Reclutamiento en /aliados y tráfico generado por enlaces referidos desde el inicio.'
                    : rango === 1
                      ? 'Reclutamiento en /aliados y tráfico generado por enlaces referidos hoy.'
                      : rango === 'ayer'
                        ? 'Reclutamiento en /aliados y tráfico generado por enlaces referidos ayer.'
                        : `Reclutamiento en /aliados y tráfico generado por enlaces referidos en los últimos ${rango} días.`}
                </p>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <Tarjeta
                  icono={<Eye size={14} />}
                  titulo="Visitas a /aliados"
                  valor={datos.aliados.visitasPortal}
                  subtitulo={`${datos.aliados.visitantesUnicosPortal.toLocaleString('es-CO')} visitantes únicos`}
                />
                <Tarjeta
                  icono={<UserPlus size={14} />}
                  titulo="Aliados registrados"
                  valor={datos.aliados.registrosNuevos}
                  subtitulo={`${datos.aliados.conversionRegistroPct}% de conversión`}
                />
                <Tarjeta
                  icono={<Share2 size={14} />}
                  titulo="Visitas por Aliados"
                  valor={datos.aliados.visitasTienda}
                  subtitulo={`${datos.aliados.participacionVisitasPct}% del tráfico tienda`}
                />
                <Tarjeta
                  icono={<CreditCard size={14} />}
                  titulo="Inician compra (Aliados)"
                  valor={datos.aliados.iniciosCheckout}
                  subtitulo={`${datos.aliados.conversionCheckoutPct}% conv. · ${datos.aliados.pedidosGenerados} pedidos`}
                />
              </div>

              <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
                  <h3 className="font-semibold text-slate-700">Rendimiento por Aliado</h3>
                  <span className="text-xs text-slate-400">
                    {`${datos.aliados.productosVistos.toLocaleString('es-CO')} productos vistos por enlaces`}
                  </span>
                </div>
                {datos.aliados.topAliados.length === 0 ? (
                  <p className="p-6 text-sm text-slate-400">
                    Aún no hay visitas ni pedidos atribuidos a aliados en este periodo.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                        <tr>
                          <th className="px-6 py-3">Aliado</th>
                          <th className="px-4 py-3 text-right">Visitas</th>
                          <th className="px-4 py-3 text-right">Únicos</th>
                          <th className="px-4 py-3 text-right">Productos vistos</th>
                          <th className="px-4 py-3 text-right">Inician compra</th>
                          <th className="px-4 py-3 text-right">Pedidos</th>
                          <th className="px-6 py-3 text-right">Ventas</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {datos.aliados.topAliados.map(a => (
                          <tr key={a.aliadoId} className="hover:bg-slate-50/70">
                            <td className="px-6 py-3">
                              <div className="font-medium text-slate-800">{a.nombre}</div>
                              <div className="text-xs font-mono text-slate-400">{a.codigoReferido}</div>
                            </td>
                            <td className="px-4 py-3 text-right font-semibold text-slate-700">{a.visitas.toLocaleString('es-CO')}</td>
                            <td className="px-4 py-3 text-right text-slate-600">{a.visitantesUnicos.toLocaleString('es-CO')}</td>
                            <td className="px-4 py-3 text-right text-slate-600">{a.productosVistos.toLocaleString('es-CO')}</td>
                            <td className="px-4 py-3 text-right text-slate-600">{a.iniciosCheckout.toLocaleString('es-CO')}</td>
                            <td className="px-4 py-3 text-right font-semibold text-emerald-700">{a.pedidos.toLocaleString('es-CO')}</td>
                            <td className="px-6 py-3 text-right font-semibold text-slate-800">
                              {`$${a.ventas.toLocaleString('es-CO')}`}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  )
}
