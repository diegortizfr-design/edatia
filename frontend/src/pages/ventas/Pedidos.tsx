import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import {
  Ban,
  CheckCircle2,
  ClipboardList,
  Eye,
  FileText,
  Globe,
  Plus,
  RefreshCw,
  Search,
  ShoppingBag,
} from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { cambiarEstadoPedido, getPedidos } from '../../services/ventas.service'
import { formatCOP, formatDateTime } from '../../lib/utils'
import { PEDIDO_ESTADO_META, getPagoMeta, isPedidoWeb } from '../../lib/pedidos'

export function Pedidos() {
  const { user } = useAuth()
  const qc = useQueryClient()
  const navigate = useNavigate()

  const [estado, setEstado] = useState('')
  const [origen, setOrigen] = useState<'TODOS' | 'WEB' | 'ERP'>('TODOS')
  const [busqueda, setBusqueda] = useState('')

  const hasDigital = !user?.modulosPermitidos || user.modulosPermitidos.includes('digital')

  const { data: pedidos = [], isLoading, isFetching, refetch } = useQuery({
    queryKey: ['pedidos', { estado: estado || undefined }],
    queryFn: () => getPedidos({ estado: estado || undefined }),
  })

  const mutEstado = useMutation({
    mutationFn: ({ id, e }: { id: number; e: string }) => cambiarEstadoPedido(id, e),
    onSuccess: (_, vars) => {
      toast.success(`Pedido actualizado a ${PEDIDO_ESTADO_META[vars.e]?.label || vars.e}`)
      qc.invalidateQueries({ queryKey: ['pedidos'] })
      qc.invalidateQueries({ queryKey: ['digital-pedidos'] })
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'No se pudo cambiar el estado del pedido')
    },
  })

  const lista = useMemo(() => {
    const q = busqueda.trim().toLowerCase()
    return (pedidos as any[]).filter((p) => {
      const web = isPedidoWeb(p)
      if (origen === 'WEB' && !web) return false
      if (origen === 'ERP' && web) return false
      if (!q) return true
      return (
        String(p.numero ?? '').toLowerCase().includes(q) ||
        String(p.cliente?.nombre ?? '').toLowerCase().includes(q) ||
        String(p.cliente?.telefono ?? '').toLowerCase().includes(q)
      )
    })
  }, [pedidos, origen, busqueda])

  const handleAnular = (p: any) => {
    if (window.confirm(`¿Deseas anular el pedido ${p.numero}?`)) {
      mutEstado.mutate({ id: p.id, e: 'ANULADO' })
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
            <ClipboardList size={24} className="text-indigo-600" />
            <span>Pedidos y Pre-facturas</span>
          </h1>
          <p className="text-slate-500 text-sm mt-0.5">{(pedidos as any[]).length} registro(s) en el ERP</p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {hasDigital && (
            <Link
              to="/digital/dashboard"
              className="flex items-center gap-2 px-3.5 py-2 bg-white border border-slate-200 text-slate-700 rounded-xl text-sm font-medium hover:bg-slate-50 transition-colors shadow-sm"
            >
              <ShoppingBag size={15} className="text-indigo-600" />
              <span>Panel Pedidos Web</span>
            </Link>
          )}
          <Link
            to="/ventas/pedidos/nuevo"
            className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-xl text-sm font-semibold hover:bg-indigo-700 transition-colors shadow-sm"
          >
            <Plus size={16} />
            <span>Nuevo Pedido</span>
          </Link>
        </div>
      </div>

      {/* Filtros */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-4 flex flex-wrap gap-3 items-center">
        <div className="relative flex-1 min-w-[210px] max-w-xs">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar número, cliente o teléfono..."
            className="w-full pl-8 pr-3 py-2 border border-slate-200 rounded-xl text-xs outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-500 transition-all"
          />
        </div>

        <select
          value={origen}
          onChange={(e) => setOrigen(e.target.value as 'TODOS' | 'WEB' | 'ERP')}
          aria-label="Filtrar por origen"
          className="px-3 py-2 border border-slate-200 rounded-xl text-xs font-medium outline-none focus:ring-2 focus:ring-indigo-100 bg-white text-slate-700"
        >
          <option value="TODOS">Todos los orígenes</option>
          <option value="WEB">Tienda Web (PED-...)</option>
          <option value="ERP">Manuales ERP (PV-...)</option>
        </select>

        <select
          value={estado}
          onChange={(e) => setEstado(e.target.value)}
          aria-label="Filtrar por estado"
          className="px-3 py-2 border border-slate-200 rounded-xl text-xs font-medium outline-none focus:ring-2 focus:ring-indigo-100 bg-white text-slate-700"
        >
          <option value="">Todos los estados</option>
          {['PENDIENTE', 'BORRADOR', 'APROBADO', 'DESPACHADO', 'ENTREGADO', 'FACTURADO', 'ANULADO'].map((e) => (
            <option key={e} value={e}>
              {PEDIDO_ESTADO_META[e]?.label || e}
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={() => refetch()}
          className="p-2 border border-slate-200 rounded-xl text-slate-600 hover:bg-slate-50 transition-colors"
          title="Refrescar pedidos"
        >
          <RefreshCw size={15} className={isFetching ? 'animate-spin text-indigo-600' : ''} />
        </button>

        <span className="ml-auto text-xs text-slate-400">{lista.length} resultado(s)</span>
      </div>

      {/* Tabla */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
        {isLoading ? (
          <div className="flex flex-col items-center justify-center py-16 text-slate-400 gap-2">
            <RefreshCw size={24} className="animate-spin text-indigo-500" />
            <span className="text-sm">Cargando pedidos...</span>
          </div>
        ) : lista.length === 0 ? (
          <div className="p-14 text-center text-slate-400 space-y-2">
            <ClipboardList size={38} className="mx-auto text-slate-300" />
            <p className="text-sm font-semibold text-slate-600">No se encontraron pedidos con los filtros seleccionados</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="text-[11px] font-bold text-slate-500 uppercase tracking-wider border-b border-slate-200 bg-slate-50/80">
                  <th className="px-4 py-3.5">Número</th>
                  <th className="px-4 py-3.5">Fecha</th>
                  <th className="px-4 py-3.5">Cliente</th>
                  <th className="px-4 py-3.5">Pago</th>
                  <th className="px-4 py-3.5 text-center">Ítems</th>
                  <th className="px-4 py-3.5 text-right">Total</th>
                  <th className="px-4 py-3.5">Estado</th>
                  <th className="px-4 py-3.5 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {lista.map((p: any) => {
                  const web = isPedidoWeb(p)
                  const estadoMeta = PEDIDO_ESTADO_META[p.estado] ?? {
                    label: p.estado,
                    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
                  }
                  const pagoMeta = getPagoMeta(p.condicionesPago)
                  const factura = p.facturas?.[0]

                  return (
                    <tr key={p.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <Link
                            to={`/ventas/pedidos/${p.id}`}
                            className="font-mono text-xs font-extrabold text-indigo-600 hover:underline"
                          >
                            {p.numero}
                          </Link>
                          {web && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-50 text-sky-700 border border-sky-200">
                              <Globe size={10} />
                              Web
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="px-4 py-3 whitespace-nowrap text-xs text-slate-500">
                        {formatDateTime(p.createdAt || p.fecha)}
                      </td>

                      <td className="px-4 py-3">
                        <p className="text-xs font-semibold text-slate-800">{p.cliente?.nombre || 'Cliente'}</p>
                        {p.cliente?.telefono && (
                          <p className="text-[11px] text-slate-400">{p.cliente.telefono}</p>
                        )}
                      </td>

                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold border ${pagoMeta.badgeClass}`}>
                          {pagoMeta.label}
                        </span>
                      </td>

                      <td className="px-4 py-3 text-center text-xs font-medium text-slate-600">
                        {p._count?.items ?? p.items?.length ?? 0}
                      </td>

                      <td className="px-4 py-3 text-right whitespace-nowrap font-bold text-slate-800 text-xs">
                        {formatCOP(p.total)}
                      </td>

                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${estadoMeta.badgeClass}`}>
                          {estadoMeta.label}
                        </span>
                      </td>

                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => navigate(`/ventas/pedidos/${p.id}`)}
                            className="p-1.5 text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors"
                            title="Ver / Editar pedido"
                          >
                            <Eye size={15} />
                          </button>

                          {(p.estado === 'PENDIENTE' || p.estado === 'BORRADOR') && (
                            <button
                              type="button"
                              disabled={mutEstado.isLoading}
                              onClick={() => mutEstado.mutate({ id: p.id, e: 'APROBADO' })}
                              className="px-2 py-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors"
                              title="Aprobar pedido"
                            >
                              Aprobar
                            </button>
                          )}

                          {factura ? (
                            <button
                              type="button"
                              onClick={() => navigate(`/ventas/facturas/${factura.id}`)}
                              className="px-2.5 py-1 text-[11px] font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-lg inline-flex items-center gap-1"
                            >
                              <FileText size={12} />
                              <span>{factura.numero}</span>
                            </button>
                          ) : (
                            p.estado !== 'ANULADO' &&
                            p.estado !== 'FACTURADO' && (
                              <button
                                type="button"
                                onClick={() => navigate(`/ventas/facturas/nueva?pedidoId=${p.id}`)}
                                className="px-2.5 py-1 text-[11px] font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg inline-flex items-center gap-1"
                              >
                                <CheckCircle2 size={12} />
                                <span>Facturar</span>
                              </button>
                            )
                          )}

                          {p.estado !== 'FACTURADO' && p.estado !== 'ANULADO' && (
                            <button
                              type="button"
                              disabled={mutEstado.isLoading}
                              onClick={() => handleAnular(p)}
                              className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                              title="Anular pedido"
                            >
                              <Ban size={14} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
