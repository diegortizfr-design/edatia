import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import {
  Ban,
  BarChart3,
  Check,
  CheckCircle2,
  Clock,
  CreditCard,
  ExternalLink,
  Eye,
  FileText,
  Globe,
  MapPin,
  MessageCircle,
  Package,
  Plus,
  RefreshCw,
  Search,
  ShoppingBag,
  ShoppingCart,
  Store,
  Trash2,
  User,
  X,
} from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import {
  cambiarEstadoCarritoAbandonado,
  cambiarEstadoDigitalPedido,
  convertirCarritoAbandonadoAPedido,
  crearPedidoWhatsApp,
  getCarritosAbandonados,
  getDigitalPedidos,
  getDigitalProductos,
  probarWebhookPedidos,
} from '../../services/ventas.service'
import { fmtCantidad, formatCOP, formatDateTime } from '../../lib/utils'
import {
  PEDIDO_ESTADOS_EDITABLES,
  PEDIDO_ESTADO_META,
  buildPedidoWhatsAppUrl,
  getPagoMeta,
} from '../../lib/pedidos'

type TabPedidos = 'CONFIRMADOS' | 'POR_CONFIRMAR' | 'CARRITOS_ABANDONADOS' | 'ANULADO'
type FiltroCarrito = 'ACTIVOS' | 'ABANDONADO' | 'CONTACTADO' | 'RECUPERADO' | 'DESCARTADO'

const CARRITO_ESTADO_META: Record<string, { label: string; badgeClass: string }> = {
  ABANDONADO: {
    label: 'Sin contactar',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
  },
  CONTACTADO: {
    label: 'Contactado WA',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  RECUPERADO: {
    label: 'Recuperado',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  DESCARTADO: {
    label: 'Descartado',
    badgeClass: 'bg-slate-100 text-slate-600 border-slate-200',
  },
}

const SUBFILTROS_CARRITOS: { key: FiltroCarrito; label: string }[] = [
  { key: 'ACTIVOS', label: 'Activos (Por recuperar)' },
  { key: 'ABANDONADO', label: 'Sin contactar' },
  { key: 'CONTACTADO', label: 'Contactados' },
  { key: 'RECUPERADO', label: 'Recuperados' },
  { key: 'DESCARTADO', label: 'Descartados' },
]

function buildCarritoWhatsAppUrl(carrito: any, nombreTienda: string): string | null {
  const digits = String(carrito?.telefono || '').replace(/\D/g, '')
  if (digits.length < 10) return null
  const waPhone = digits.length === 10 ? `57${digits}` : digits
  const items: any[] = Array.isArray(carrito?.items) ? carrito.items : []
  const itemsText = items
    .slice(0, 2)
    .map((it) => `${it.cantidad}x ${it.nombre}${it.varianteNombre ? ` (${it.varianteNombre})` : ''}`)
    .join(', ')
  const extra = items.length > 2 ? ` y ${items.length - 2} producto(s) más` : ''
  const saludo = carrito?.nombre ? `¡Hola ${carrito.nombre}!` : '¡Hola!'
  const resumen = itemsText ? `${itemsText}${extra}` : 'unos productos'
  const msg = `${saludo} 👋 Te escribimos de ${nombreTienda}. Vimos que dejaste ${resumen} en tu bolsa por ${formatCOP(Number(carrito?.totalEstimado || 0))}. ¿Te quedó alguna duda con el envío o pago contra entrega? Si quieres te ayudamos a apartarlo.`
  return `https://api.whatsapp.com/send?phone=${waPhone}&text=${encodeURIComponent(msg)}`
}

const SUBFILTROS_CONFIRMADOS = [
  { key: 'TODOS', label: 'Todos' },
  { key: 'APROBADO', label: 'Aprobado' },
  { key: 'DESPACHADO', label: 'Despachado' },
  { key: 'ENTREGADO', label: 'Entregado' },
  { key: 'FACTURADO', label: 'Facturado' },
  { key: 'RECUPERADOS', label: 'Recuperados' },
]

interface ConvertirCarritoForm {
  nombre: string
  telefono: string
  ciudad: string
  barrio: string
  direccion: string
  metodoPagoCodigo: string
  notasAdicionales: string
}

interface PedidoWaItem {
  productoId: number
  nombre: string
  varianteId: number | null
  variantes: Array<{ id: number; nombre: string; precioBase?: number }>
  cantidad: number
  precioUnitario: number
}

interface PedidoWaForm {
  nombre: string
  telefono: string
  ciudad: string
  barrio: string
  direccion: string
  metodoPagoCodigo: string
  estadoInicial: 'APROBADO' | 'DESPACHADO' | 'ENTREGADO'
  notasAdicionales: string
  reportarMeta: boolean
}

const INITIAL_WA_FORM: PedidoWaForm = {
  nombre: '',
  telefono: '',
  ciudad: 'Cali',
  barrio: '',
  direccion: '',
  metodoPagoCodigo: 'contra_entrega',
  estadoInicial: 'APROBADO',
  notasAdicionales: '',
  reportarMeta: true,
}

export function DigitalDashboard() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [searchParams, setSearchParams] = useSearchParams()

  const [tab, setTab] = useState<TabPedidos>('CONFIRMADOS')
  const [subEstadoConfirmado, setSubEstadoConfirmado] = useState<string>('TODOS')
  const [subFiltroCarrito, setSubFiltroCarrito] = useState<FiltroCarrito>('ACTIVOS')
  const [search, setSearch] = useState('')
  const [detallePedido, setDetallePedido] = useState<any | null>(null)
  const [carritoAConvertir, setCarritoAConvertir] = useState<any | null>(null)
  const [convertirForm, setConvertirForm] = useState<ConvertirCarritoForm>({
    nombre: '',
    telefono: '',
    ciudad: '',
    barrio: '',
    direccion: '',
    metodoPagoCodigo: 'contra_entrega',
    notasAdicionales: '',
  })
  const [modalWaOpen, setModalWaOpen] = useState(false)
  const [waForm, setWaForm] = useState<PedidoWaForm>(INITIAL_WA_FORM)
  const [waItems, setWaItems] = useState<PedidoWaItem[]>([])
  const [waProdQuery, setWaProdQuery] = useState('')

  const hasVentas = !user?.modulosPermitidos || user.modulosPermitidos.includes('ventas')

  const { data, isLoading, isFetching, refetch } = useQuery<any>({
    queryKey: ['digital-pedidos'],
    queryFn: () => getDigitalPedidos(),
    refetchInterval: 60_000,
  })

  const {
    data: carritosData,
    isLoading: isLoadingCarritos,
    isFetching: isFetchingCarritos,
    refetch: refetchCarritos,
  } = useQuery<any>({
    queryKey: ['digital-carritos-abandonados'],
    queryFn: () => getCarritosAbandonados(),
    refetchInterval: 60_000,
  })

  const { data: productosSelector = [], isLoading: isLoadingProductosWa } = useQuery<any[]>({
    queryKey: ['digital-productos-selector'],
    queryFn: () => getDigitalProductos(),
    enabled: modalWaOpen,
    staleTime: 60_000,
  })

  const mutEstadoCarrito = useMutation({
    mutationFn: ({ id, estado }: { id: number; estado: string }) =>
      cambiarEstadoCarritoAbandonado(id, estado),
    onSuccess: (_updated, vars) => {
      toast.success(`Carrito marcado como ${CARRITO_ESTADO_META[vars.estado]?.label || vars.estado}`)
      qc.invalidateQueries({ queryKey: ['digital-carritos-abandonados'] })
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'No se pudo actualizar el estado del carrito')
    },
  })

  const mutConvertirCarrito = useMutation({
    mutationFn: ({ id, data }: { id: number; data: ConvertirCarritoForm }) =>
      convertirCarritoAbandonadoAPedido(id, data),
    onSuccess: (res: any) => {
      const numero = res?.pedido?.numero || 'nuevo pedido'
      toast.success(
        `Carrito convertido en ${numero} dentro de Confirmados${res?.metaCapiEnviado ? ' · Compra reportada a Meta' : ''}`,
      )
      setCarritoAConvertir(null)
      setTab('CONFIRMADOS')
      setSubEstadoConfirmado('TODOS')
      qc.invalidateQueries({ queryKey: ['digital-pedidos'] })
      qc.invalidateQueries({ queryKey: ['digital-carritos-abandonados'] })
      qc.invalidateQueries({ queryKey: ['pedidos'] })
      qc.invalidateQueries({ queryKey: ['notificaciones-bell'] })
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'No se pudo convertir el carrito en pedido')
    },
  })

  const mutCrearPedidoWa = useMutation({
    mutationFn: (payload: any) => crearPedidoWhatsApp(payload),
    onSuccess: (res: any) => {
      const numero = res?.pedido?.numero || 'nuevo pedido'
      toast.success(
        `Pedido ${numero} registrado en Confirmados${res?.metaCapiEnviado ? ' · Compra reportada a Meta' : ''}`,
      )
      setModalWaOpen(false)
      setWaForm(INITIAL_WA_FORM)
      setWaItems([])
      setWaProdQuery('')
      setTab('CONFIRMADOS')
      setSubEstadoConfirmado('TODOS')
      qc.invalidateQueries({ queryKey: ['digital-pedidos'] })
      qc.invalidateQueries({ queryKey: ['digital-carritos-abandonados'] })
      qc.invalidateQueries({ queryKey: ['pedidos'] })
      qc.invalidateQueries({ queryKey: ['notificaciones-bell'] })
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'No se pudo registrar el pedido de WhatsApp')
    },
  })

  const productosSugeridosWa = useMemo(() => {
    const q = waProdQuery.trim().toLowerCase()
    const activos = (Array.isArray(productosSelector) ? productosSelector : []).filter(
      (p) => p?.activo !== false,
    )
    const filtrados = q
      ? activos.filter(
          (p) =>
            String(p.nombre || '').toLowerCase().includes(q) ||
            String(p.sku || '').toLowerCase().includes(q),
        )
      : activos
    return filtrados.slice(0, 8)
  }, [productosSelector, waProdQuery])

  const waTotalCalculado = useMemo(
    () =>
      waItems.reduce(
        (acc, it) => acc + Math.max(0, Number(it.precioUnitario || 0)) * Math.max(1, Number(it.cantidad || 1)),
        0,
      ),
    [waItems],
  )

  const agregarProductoWa = (p: any) => {
    const variantes: any[] = Array.isArray(p?.variantes) ? p.variantes : []
    const primeraVar = variantes[0] ?? null
    const basePrecio = Number(p?.precioWeb) > 0 ? Number(p.precioWeb) : Number(p?.precioBase || 0)
    const varPrecio = primeraVar && Number(primeraVar.precioBase) > 0 ? Number(primeraVar.precioBase) : basePrecio

    setWaItems((prev) => {
      const idxExistente = prev.findIndex(
        (it) => it.productoId === p.id && it.varianteId === (primeraVar?.id ?? null),
      )
      if (idxExistente >= 0) {
        return prev.map((it, i) => (i === idxExistente ? { ...it, cantidad: it.cantidad + 1 } : it))
      }
      return [
        ...prev,
        {
          productoId: p.id,
          nombre: p.nombre,
          varianteId: primeraVar?.id ?? null,
          variantes,
          cantidad: 1,
          precioUnitario: Math.round(varPrecio),
        },
      ]
    })
    setWaProdQuery('')
  }

  const abrirModalConvertirCarrito = (c: any) => {
    setCarritoAConvertir(c)
    setConvertirForm({
      nombre: c?.nombre || '',
      telefono: c?.telefono || '',
      ciudad: c?.ciudad || '',
      barrio: c?.barrio || '',
      direccion: c?.direccion || '',
      metodoPagoCodigo: 'contra_entrega',
      notasAdicionales: '',
    })
  }

  const verPedidoVinculado = (pedidoId: number) => {
    const found = rawPedidos.find((p) => p.id === pedidoId)
    if (found) {
      if (found.estado === 'ANULADO') setTab('ANULADO')
      else if (found.esConfirmado) {
        setTab('CONFIRMADOS')
        setSubEstadoConfirmado('TODOS')
      } else {
        setTab('POR_CONFIRMAR')
      }
      setDetallePedido(found)
      return
    }
    navigate(`/digital/dashboard?pedido=${pedidoId}`)
  }

  const mutEstado = useMutation({
    mutationFn: ({ id, estado }: { id: number; estado: string }) =>
      cambiarEstadoDigitalPedido(id, estado),
    onSuccess: (updated: any, vars) => {
      toast.success(`Pedido actualizado a ${PEDIDO_ESTADO_META[vars.estado]?.label || vars.estado}`)
      qc.invalidateQueries({ queryKey: ['digital-pedidos'] })
      qc.invalidateQueries({ queryKey: ['pedidos'] })
      qc.invalidateQueries({ queryKey: ['notificaciones-bell'] })
      if (detallePedido && detallePedido.id === vars.id) {
        setDetallePedido((prev: any) => (prev ? { ...prev, estado: updated?.estado ?? vars.estado } : null))
      }
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'No se pudo actualizar el estado del pedido')
    },
  })

  const mutProbarWebhook = useMutation({
    mutationFn: () => probarWebhookPedidos(),
    onSuccess: (res: any) => {
      if (res?.sent) {
        toast.success(res.message || 'Alerta de prueba enviada correctamente a n8n.')
      } else {
        toast.error(res?.message || 'No se pudo enviar la alerta de prueba a n8n.')
      }
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'Error al probar el webhook de n8n')
    },
  })

  const tienda = data?.tienda ?? { nombre: 'Mi Tienda', slug: null, url: null, webhookN8nActivo: false }
  const kpis = data?.kpis ?? {
    ventasWebHoy: 0,
    ventasWeb30d: 0,
    pedidosHoy: 0,
    pedidosConfirmados: 0,
    pedidosPorConfirmar: 0,
    pedidosAbandonados: 0,
    pedidosPendientes: 0,
    pedidosAprobados: 0,
    pedidosAnulados: 0,
    pagosMpAprobados: 0,
    pedidosRecuperados: 0,
    ventasRecuperadas: 0,
    visitasHoy: 0,
    visitantesHoy: 0,
  }
  const rawPedidos: any[] = data?.pedidos ?? []
  const carritosKpis = carritosData?.kpis ?? {
    abandonados: 0,
    contactados: 0,
    recuperados: 0,
    descartados: 0,
    activos: 0,
    valorEnRiesgo: 0,
    valorRecuperado: 0,
  }
  const rawCarritos: any[] = carritosData?.carritos ?? []

  const carritosFiltrados = useMemo(() => {
    const q = search.trim().toLowerCase()
    return rawCarritos.filter((c) => {
      if (subFiltroCarrito === 'ACTIVOS') {
        if (c.estado !== 'ABANDONADO' && c.estado !== 'CONTACTADO') return false
      } else if (c.estado !== subFiltroCarrito) {
        return false
      }

      if (!q) return true
      const matchNombre = String(c.nombre || '').toLowerCase().includes(q)
      const matchTel = String(c.telefono || '').toLowerCase().includes(q)
      const matchCiudad = String(c.ciudad || '').toLowerCase().includes(q)
      const matchBarrio = String(c.barrio || '').toLowerCase().includes(q)
      const matchItem = (Array.isArray(c.items) ? c.items : []).some((it: any) =>
        String(it?.nombre || '').toLowerCase().includes(q),
      )
      return matchNombre || matchTel || matchCiudad || matchBarrio || matchItem
    })
  }, [rawCarritos, subFiltroCarrito, search])

  // Abrir pestaña de Carritos Abandonados si viene ?tab=carritos en la URL
  const queryTab = searchParams.get('tab')
  useEffect(() => {
    if (queryTab !== 'carritos') return
    setTab('CARRITOS_ABANDONADOS')
    const next = new URLSearchParams(searchParams)
    next.delete('tab')
    setSearchParams(next, { replace: true })
  }, [queryTab, searchParams, setSearchParams])

  // Abrir detalle automáticamente si viene ?pedido=<id> en la URL (ej. desde la campana)
  const queryPedidoId = searchParams.get('pedido')
  useEffect(() => {
    if (!queryPedidoId || rawPedidos.length === 0) return
    const idNum = Number(queryPedidoId)
    if (!Number.isInteger(idNum)) return
    const found = rawPedidos.find((p) => p.id === idNum)
    if (found) {
      if (found.estado === 'ANULADO') setTab('ANULADO')
      else if (found.esConfirmado) setTab('CONFIRMADOS')
      else setTab('POR_CONFIRMAR')
      setDetallePedido(found)
      const next = new URLSearchParams(searchParams)
      next.delete('pedido')
      setSearchParams(next, { replace: true })
    }
  }, [queryPedidoId, rawPedidos, searchParams, setSearchParams])

  const pedidosFiltrados = useMemo(() => {
    const q = search.trim().toLowerCase()
    return rawPedidos.filter((p) => {
      if (tab === 'CONFIRMADOS') {
        if (!p.esConfirmado) return false
        if (subEstadoConfirmado === 'RECUPERADOS') {
          if (!p.esRecuperado) return false
        } else if (subEstadoConfirmado !== 'TODOS' && p.estado !== subEstadoConfirmado) {
          return false
        }
      } else if (tab === 'POR_CONFIRMAR') {
        if (p.estado !== 'PENDIENTE' && p.estado !== 'BORRADOR') return false
      } else if (tab === 'ANULADO') {
        if (p.estado !== 'ANULADO') return false
      }

      if (!q) return true
      const matchNum = String(p.numero ?? '').toLowerCase().includes(q)
      const matchCli = String(p.cliente?.nombre ?? '').toLowerCase().includes(q)
      const matchTel = String(p.cliente?.telefono ?? '').toLowerCase().includes(q)
      const matchNotas = String(p.notas ?? '').toLowerCase().includes(q)
      const matchItems = (p.items || []).some((it: any) =>
        String(it.descripcion ?? '').toLowerCase().includes(q),
      )
      return matchNum || matchCli || matchTel || matchNotas || matchItems
    })
  }, [rawPedidos, tab, subEstadoConfirmado, search])

  return (
    <div className="space-y-6">
      {/* Cabecera */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs text-slate-400 mb-1">
            <span>Digital</span>
            <span>/</span>
            <span className="text-slate-600 font-medium">Panel de Pedidos Web</span>
          </div>
          <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2.5">
            <ShoppingBag size={24} className="text-indigo-600 shrink-0" />
            <span>Panel de Pedidos Web</span>
          </h1>
          <p className="text-slate-500 text-sm mt-0.5">
            {tienda.nombre} · Seguimiento en tiempo real de compras y pagos online.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              setWaForm(INITIAL_WA_FORM)
              setWaItems([])
              setWaProdQuery('')
              setModalWaOpen(true)
            }}
            className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-semibold transition-colors flex items-center gap-1.5 shadow-sm"
            title="Registrar venta cerrada directamente por asesoría WhatsApp"
          >
            <Plus size={16} />
            <span>Pedido WhatsApp</span>
          </button>

          {tienda.webhookN8nActivo ? (
            <button
              type="button"
              disabled={mutProbarWebhook.isLoading}
              onClick={() => mutProbarWebhook.mutate()}
              className="px-3.5 py-2 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-700 rounded-xl text-sm font-semibold transition-colors flex items-center gap-2 shadow-sm disabled:opacity-60"
              title="Enviar alerta de prueba al webhook de n8n para WhatsApp"
            >
              <MessageCircle size={15} />
              <span>{mutProbarWebhook.isLoading ? 'Enviando...' : 'Probar alerta WA'}</span>
            </button>
          ) : (
            <span
              className="px-3 py-1.5 bg-amber-50 border border-amber-200 text-amber-700 rounded-xl text-xs font-medium"
              title="Configura N8N_PEDIDOS_WEBHOOK_URL en el backend para recibir alertas automáticas por WhatsApp"
            >
              Alertas WhatsApp (n8n): pendiente URL
            </span>
          )}

          <button
            type="button"
            onClick={() => {
              refetch()
              refetchCarritos()
            }}
            className="px-3.5 py-2 bg-white border border-slate-200 text-slate-700 rounded-xl text-sm font-medium hover:bg-slate-50 transition-colors flex items-center gap-2 shadow-sm"
            title="Actualizar pedidos y carritos"
          >
            <RefreshCw size={15} className={(isFetching || isFetchingCarritos) ? 'animate-spin text-indigo-600' : ''} />
            <span>Refrescar</span>
          </button>

          <button
            type="button"
            onClick={() => navigate('/digital/visitas')}
            className="px-3.5 py-2 bg-white border border-slate-200 text-slate-700 rounded-xl text-sm font-medium hover:bg-slate-50 transition-colors flex items-center gap-2 shadow-sm"
          >
            <BarChart3 size={15} className="text-indigo-600" />
            <span>Analítica Web</span>
          </button>

          {tienda.url && (
            <a
              href={tienda.url}
              target="_blank"
              rel="noopener noreferrer"
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-semibold transition-colors flex items-center gap-2 shadow-sm"
            >
              <Globe size={15} />
              <span>Ver mi tienda</span>
              <ExternalLink size={13} className="opacity-80" />
            </a>
          )}
        </div>
      </div>

      {/* KPIs en tiempo real */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <div className="p-2 bg-indigo-50 text-indigo-600 rounded-xl">
              <ShoppingBag size={18} />
            </div>
            <span className="text-[11px] font-semibold text-indigo-700 bg-indigo-50 px-2.5 py-0.5 rounded-full">
              {kpis.pedidosHoy} hoy
            </span>
          </div>
          <p className="text-slate-500 text-xs font-semibold uppercase tracking-wider">Ventas Web (Hoy)</p>
          <p className="text-2xl font-extrabold text-slate-800 mt-1">{formatCOP(kpis.ventasWebHoy)}</p>
          <p className="text-xs text-slate-400 mt-1">
            Confirmados · 30 días: {formatCOP(kpis.ventasWeb30d)}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setTab('POR_CONFIRMAR')}
          className="text-left bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm hover:border-amber-300 hover:shadow-md transition-all cursor-pointer"
        >
          <div className="flex items-center justify-between mb-3">
            <div className="p-2 bg-amber-50 text-amber-600 rounded-xl">
              <Clock size={18} />
            </div>
            <span className="text-[11px] font-semibold text-amber-700 bg-amber-50 px-2.5 py-0.5 rounded-full">
              Seguimiento
            </span>
          </div>
          <p className="text-slate-500 text-xs font-semibold uppercase tracking-wider">Por Confirmar</p>
          <p className="text-2xl font-extrabold text-slate-800 mt-1">{kpis.pedidosPorConfirmar ?? 0}</p>
          <p className="text-xs text-slate-400 mt-1">
            {kpis.pedidosAbandonados ?? 0} sin confirmar (&gt;24h) · {kpis.pedidosAprobados ?? 0} aprobado(s)
          </p>
        </button>

        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <div className="p-2 bg-emerald-50 text-emerald-600 rounded-xl">
              <CreditCard size={18} />
            </div>
            <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full">
              Online
            </span>
          </div>
          <p className="text-slate-500 text-xs font-semibold uppercase tracking-wider">Pagados Mercado Pago</p>
          <p className="text-2xl font-extrabold text-emerald-700 mt-1">{kpis.pagosMpAprobados}</p>
          <p className="text-xs text-slate-400 mt-1">Pagos aprobados verificados</p>
        </div>

        <button
          type="button"
          onClick={() => navigate('/digital/visitas')}
          className="text-left bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm hover:border-sky-300 hover:shadow-md transition-all cursor-pointer"
        >
          <div className="flex items-center justify-between mb-3">
            <div className="p-2 bg-sky-50 text-sky-600 rounded-xl">
              <Eye size={18} />
            </div>
            <span className="text-[11px] font-semibold text-sky-700 bg-sky-50 px-2.5 py-0.5 rounded-full">
              Ver analítica →
            </span>
          </div>
          <p className="text-slate-500 text-xs font-semibold uppercase tracking-wider">Visitas Hoy</p>
          <p className="text-2xl font-extrabold text-slate-800 mt-1">
            {Number(kpis.visitasHoy ?? 0).toLocaleString('es-CO')}
          </p>
          <p className="text-xs text-slate-400 mt-1">
            {Number(kpis.visitantesHoy ?? 0).toLocaleString('es-CO')} persona(s) única(s)
          </p>
        </button>
      </div>

      {/* Pestañas y Buscador */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-4 space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setTab('CONFIRMADOS')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all border inline-flex items-center gap-2 ${
                tab === 'CONFIRMADOS'
                  ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                  : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
              }`}
            >
              <span>Confirmados</span>
              <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-extrabold ${
                tab === 'CONFIRMADOS' ? 'bg-white/20 text-white' : 'bg-indigo-100 text-indigo-700'
              }`}>
                {kpis.pedidosConfirmados ?? 0}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setTab('POR_CONFIRMAR')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all border inline-flex items-center gap-2 ${
                tab === 'POR_CONFIRMAR'
                  ? 'bg-amber-600 text-white border-amber-600 shadow-sm'
                  : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
              }`}
            >
              <span>Por Confirmar</span>
              <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-extrabold ${
                tab === 'POR_CONFIRMAR' ? 'bg-white/20 text-white' : 'bg-amber-100 text-amber-800'
              }`}>
                {kpis.pedidosPendientes ?? 0}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setTab('CARRITOS_ABANDONADOS')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all border inline-flex items-center gap-2 ${
                tab === 'CARRITOS_ABANDONADOS'
                  ? 'bg-rose-600 text-white border-rose-600 shadow-sm'
                  : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
              }`}
            >
              <ShoppingCart size={13} />
              <span>Carritos Abandonados</span>
              <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-extrabold ${
                tab === 'CARRITOS_ABANDONADOS'
                  ? 'bg-white/20 text-white'
                  : (carritosKpis.activos ?? 0) > 0
                  ? 'bg-rose-100 text-rose-700'
                  : 'bg-slate-200 text-slate-700'
              }`}>
                {carritosKpis.activos ?? 0}
              </span>
              {(carritosKpis.recuperados ?? 0) > 0 && (
                <span
                  title={`${carritosKpis.recuperados} carrito(s) recuperado(s)`}
                  className={`px-1.5 py-0.5 rounded-full text-[10px] font-extrabold ${
                    tab === 'CARRITOS_ABANDONADOS'
                      ? 'bg-emerald-400/30 text-white'
                      : 'bg-emerald-100 text-emerald-700'
                  }`}
                >
                  ✓ {carritosKpis.recuperados}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setTab('ANULADO')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all border inline-flex items-center gap-2 ${
                tab === 'ANULADO'
                  ? 'bg-slate-700 text-white border-slate-700 shadow-sm'
                  : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
              }`}
            >
              <span>Anulados / Pruebas</span>
              <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-extrabold ${
                tab === 'ANULADO' ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-700'
              }`}>
                {kpis.pedidosAnulados ?? 0}
              </span>
            </button>
          </div>

          <div className="relative w-full md:w-72">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar pedido, cliente, teléfono o producto..."
              className="w-full pl-9 pr-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-500 transition-all"
            />
          </div>
        </div>

        {tab === 'CONFIRMADOS' && (
          <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100">
            {SUBFILTROS_CONFIRMADOS.map((f) => {
              const active = subEstadoConfirmado === f.key
              const isRec = f.key === 'RECUPERADOS'
              const countRec = kpis.pedidosRecuperados ?? 0
              return (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => setSubEstadoConfirmado(f.key)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all border inline-flex items-center gap-1.5 ${
                    active
                      ? isRec
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : 'bg-indigo-50 text-indigo-700 border-indigo-200'
                      : isRec && countRec > 0
                        ? 'bg-white text-emerald-700 border-emerald-200 hover:bg-emerald-50'
                        : 'bg-white text-slate-500 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <span>{f.label}</span>
                  {isRec && countRec > 0 && (
                    <span className="px-1.5 py-0.2 rounded-full text-[10px] font-extrabold bg-emerald-100 text-emerald-800">
                      {countRec}
                    </span>
                  )}
                </button>
              )
            })}
          </div>
        )}
        {tab === 'CARRITOS_ABANDONADOS' && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-slate-100">
            <div className="flex flex-wrap gap-1.5">
              {SUBFILTROS_CARRITOS.map((f) => {
                const active = subFiltroCarrito === f.key
                return (
                  <button
                    key={f.key}
                    type="button"
                    onClick={() => setSubFiltroCarrito(f.key)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all border ${
                      active
                        ? 'bg-rose-50 text-rose-700 border-rose-200'
                        : 'bg-white text-slate-500 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {f.label}
                  </button>
                )
              })}
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <span className="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-800 border border-rose-200 font-semibold">
                Por recuperar: <strong>{formatCOP(carritosKpis.valorEnRiesgo || 0)}</strong>
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 font-semibold">
                Recuperados ({carritosKpis.recuperados || 0}): <strong>{formatCOP(carritosKpis.valorRecuperado || 0)}</strong>
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Listado de Pedidos o Carritos Abandonados */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
        {tab === 'CARRITOS_ABANDONADOS' ? (
          isLoadingCarritos ? (
            <div className="flex flex-col items-center justify-center py-16 text-slate-400 gap-2">
              <RefreshCw size={24} className="animate-spin text-rose-500" />
              <span className="text-sm">Cargando carritos abandonados...</span>
            </div>
          ) : carritosFiltrados.length === 0 ? (
            <div className="p-14 text-center space-y-2">
              <ShoppingCart size={40} className="mx-auto text-slate-300" />
              <h3 className="text-base font-bold text-slate-700">No hay carritos abandonados en esta vista</h3>
              <p className="text-xs text-slate-400 max-w-md mx-auto">
                Cuando un comprador escriba su celular en el formulario de compra pero no finalice el pedido, aparecerá aquí para que puedas contactarlo por WhatsApp.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead>
                  <tr className="text-[11px] font-bold text-slate-500 uppercase tracking-wider border-b border-slate-200 bg-slate-50/80">
                    <th className="px-4 py-3.5">Cliente y Contacto</th>
                    <th className="px-4 py-3.5">Productos en Bolsa</th>
                    <th className="px-4 py-3.5">Total Estimado</th>
                    <th className="px-4 py-3.5">Estado</th>
                    <th className="px-4 py-3.5 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {carritosFiltrados.map((c) => {
                    const meta = CARRITO_ESTADO_META[c.estado] ?? {
                      label: c.estado,
                      badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
                    }
                    const waUrl = buildCarritoWhatsAppUrl(c, tienda.nombre)
                    const itemsArr: any[] = Array.isArray(c.items) ? c.items : []
                    const primerItem = itemsArr[0]
                    const restantes = Math.max(0, itemsArr.length - 1)

                    return (
                      <tr key={c.id} className="hover:bg-slate-50/70 transition-colors align-top">
                        <td className="px-4 py-3.5 min-w-[200px]">
                          <p className="font-semibold text-slate-800 text-xs">
                            {c.nombre || 'Comprador sin nombre'}
                          </p>
                          <div className="flex flex-wrap items-center gap-2 mt-1 text-[11px] text-slate-500">
                            <span className="font-mono font-semibold text-slate-700">{c.telefono}</span>
                            {c.ciudad && (
                              <>
                                <span>·</span>
                                <span className="inline-flex items-center gap-0.5">
                                  <MapPin size={10} />
                                  {c.ciudad}{c.barrio ? ` (${c.barrio})` : ''}
                                </span>
                              </>
                            )}
                          </div>
                          <p className="text-[10.5px] text-slate-400 mt-0.5">
                            Última actividad: {formatDateTime(c.updatedAt)}
                          </p>
                        </td>

                        <td className="px-4 py-3.5 min-w-[220px]">
                          {primerItem ? (
                            <div className="text-xs">
                              <span className="font-bold text-indigo-600 mr-1">
                                {primerItem.cantidad}x
                              </span>
                              <span className="text-slate-700 font-medium">
                                {primerItem.nombre}
                                {primerItem.varianteNombre ? ` (${primerItem.varianteNombre})` : ''}
                              </span>
                              {restantes > 0 && (
                                <span className="block text-[11px] text-slate-400 mt-0.5">
                                  + {restantes} producto(s) más ({c.cantidadItems} uds.)
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400">{c.cantidadItems} uds.</span>
                          )}
                        </td>

                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <p className="font-extrabold text-slate-800 text-sm">
                            {formatCOP(c.totalEstimado || 0)}
                          </p>
                          <p className="text-[10.5px] text-slate-400">
                            {c.cantidadItems} {c.cantidadItems === 1 ? 'unidad' : 'unidades'}
                          </p>
                        </td>

                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <span className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${meta.badgeClass}`}>
                            {meta.label}
                          </span>
                          {c.alertaEnviadaAt && (
                            <p className="text-[10px] text-slate-400 mt-1">
                              Alerta WA enviada: {formatDateTime(c.alertaEnviadaAt)}
                            </p>
                          )}
                          {c.contactadoAt && (
                            <p className="text-[10px] text-slate-400 mt-0.5">
                              Contactado: {formatDateTime(c.contactadoAt)}
                            </p>
                          )}
                        </td>

                        <td className="px-4 py-3.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {waUrl && (
                              <a
                                href={waUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={() => {
                                  if (c.estado === 'ABANDONADO') {
                                    mutEstadoCarrito.mutate({ id: c.id, estado: 'CONTACTADO' })
                                  }
                                }}
                                className="px-2.5 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors inline-flex items-center gap-1 shadow-sm"
                              >
                                <MessageCircle size={13} />
                                <span>Escribir por WhatsApp</span>
                              </a>
                            )}

                            {c.pedidoConvertidoId ? (
                              <button
                                type="button"
                                onClick={() => verPedidoVinculado(c.pedidoConvertidoId)}
                                className="px-2.5 py-1.5 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-lg transition-colors inline-flex items-center gap-1"
                                title="Ver pedido generado desde este carrito"
                              >
                                <Eye size={13} />
                                <span>Ver {c.pedidoNumero || 'Pedido'}</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={mutConvertirCarrito.isLoading || mutEstadoCarrito.isLoading}
                                onClick={() => abrirModalConvertirCarrito(c)}
                                className="px-2.5 py-1.5 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors inline-flex items-center gap-1"
                                title="Confirmar venta y crear pedido en Confirmados"
                              >
                                <ShoppingBag size={13} />
                                <span>
                                  {c.estado === 'RECUPERADO' ? 'Crear Pedido' : 'Recuperar → Pedido'}
                                </span>
                              </button>
                            )}

                            {c.estado !== 'DESCARTADO' && c.estado !== 'RECUPERADO' && (
                              <button
                                type="button"
                                disabled={mutEstadoCarrito.isLoading}
                                onClick={() => mutEstadoCarrito.mutate({ id: c.id, estado: 'DESCARTADO' })}
                                className="px-2 py-1.5 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors inline-flex items-center gap-1"
                                title="Descartar carrito"
                              >
                                <Ban size={13} />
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
          )
        ) : isLoading ? (
          <div className="flex flex-col items-center justify-center py-16 text-slate-400 gap-2">
            <RefreshCw size={24} className="animate-spin text-indigo-500" />
            <span className="text-sm">Cargando pedidos de la tienda...</span>
          </div>
        ) : pedidosFiltrados.length === 0 ? (
          <div className="p-14 text-center space-y-2">
            <Store size={40} className="mx-auto text-slate-300" />
            <h3 className="text-base font-bold text-slate-700">No hay pedidos web en esta vista</h3>
            <p className="text-xs text-slate-400 max-w-md mx-auto">
              Cuando un cliente realice un pedido en tu tienda virtual aparecerá aquí al instante con su detalle de pago y envío.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="text-[11px] font-bold text-slate-500 uppercase tracking-wider border-b border-slate-200 bg-slate-50/80">
                  <th className="px-4 py-3.5">Pedido</th>
                  <th className="px-4 py-3.5">Cliente y Entrega</th>
                  <th className="px-4 py-3.5">Productos</th>
                  <th className="px-4 py-3.5">Pago y Total</th>
                  <th className="px-4 py-3.5">Estado</th>
                  <th className="px-4 py-3.5 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pedidosFiltrados.map((p) => {
                  const estadoMeta = PEDIDO_ESTADO_META[p.estado] ?? {
                    label: p.estado,
                    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
                  }
                  const pagoMeta = getPagoMeta(p.condicionesPago)
                  const waUrl = buildPedidoWhatsAppUrl({
                    telefono: p.cliente?.telefono,
                    nombreCliente: p.cliente?.nombre,
                    nombreTienda: tienda.nombre,
                    numeroPedido: p.numero,
                  })
                  const primerItem = p.items?.[0]
                  const restantes = Math.max(0, (p.items?.length ?? 0) - 1)
                  const factura = p.facturas?.[0]

                  return (
                    <tr key={p.id} className="hover:bg-slate-50/70 transition-colors align-top">
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setDetallePedido(p)}
                          className="font-mono text-xs font-extrabold text-indigo-600 hover:text-indigo-800 hover:underline"
                        >
                          {p.numero}
                        </button>
                        <p className="text-[11px] text-slate-400 mt-0.5">{formatDateTime(p.createdAt)}</p>
                        <div className="flex flex-wrap gap-1 mt-1">
                          {p.esRecuperado && (
                            <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                              Recuperado
                            </span>
                          )}
                          {p.esWhatsApp && (
                            <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-bold bg-teal-50 text-teal-700 border border-teal-200">
                              WhatsApp
                            </span>
                          )}
                          {p.comisionesAliado?.[0]?.aliado && (
                            <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold bg-purple-50 text-purple-700 border border-purple-200">
                              Aliado: {p.comisionesAliado[0].aliado.nombre}
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="px-4 py-3.5 min-w-[200px]">
                        <p className="font-semibold text-slate-800 text-xs">{p.cliente?.nombre || 'Cliente Web'}</p>
                        <div className="flex flex-wrap items-center gap-2 mt-1 text-[11px] text-slate-500">
                          {p.cliente?.telefono && <span>{p.cliente.telefono}</span>}
                          {p.cliente?.municipio && (
                            <span className="inline-flex items-center gap-0.5 text-slate-400">
                              <MapPin size={11} />
                              {p.cliente.municipio}
                            </span>
                          )}
                        </div>
                        {waUrl && (
                          <a
                            href={waUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 mt-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-[11px] font-semibold transition-colors"
                          >
                            <MessageCircle size={12} />
                            <span>WhatsApp</span>
                          </a>
                        )}
                      </td>

                      <td className="px-4 py-3.5 min-w-[210px]">
                        {primerItem ? (
                          <div className="space-y-0.5">
                            <p className="text-xs font-medium text-slate-700 line-clamp-2">
                              <span className="font-bold text-slate-900">{fmtCantidad(primerItem.cantidad)}×</span>{' '}
                              {primerItem.descripcion}
                            </p>
                            {restantes > 0 && (
                              <span className="inline-block text-[11px] text-indigo-600 font-semibold">
                                (+{restantes} producto{restantes > 1 ? 's' : ''} más)
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">Sin ítems</span>
                        )}
                      </td>

                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <span className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-bold border ${pagoMeta.badgeClass}`}>
                          {pagoMeta.label}
                        </span>
                        <p className="text-sm font-extrabold text-slate-900 mt-1">
                          {formatCOP(p.envioEstimado > 0 ? p.totalConEnvio : p.total)}
                        </p>
                        {p.envioEstimado > 0 && (
                          <p className="text-[10px] text-slate-400">
                            Prod: {formatCOP(p.total)} + Envío: {formatCOP(p.envioEstimado)}
                          </p>
                        )}
                      </td>

                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <div className="flex flex-col items-start gap-1">
                          <span className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${estadoMeta.badgeClass}`}>
                            {estadoMeta.label}
                          </span>
                          {p.esAbandonado && (
                            <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                              Pago no completado (&gt;24h)
                            </span>
                          )}
                        </div>
                        {p.estado !== 'FACTURADO' && (
                          <div className="mt-1.5">
                            <select
                              aria-label={`Cambiar estado de ${p.numero}`}
                              value={PEDIDO_ESTADOS_EDITABLES.includes(p.estado) ? p.estado : 'PENDIENTE'}
                              disabled={mutEstado.isLoading}
                              onChange={(e) => mutEstado.mutate({ id: p.id, estado: e.target.value })}
                              className="text-[11px] px-2 py-1 bg-white border border-slate-200 rounded-lg text-slate-700 outline-none focus:border-indigo-400 cursor-pointer"
                            >
                              {PEDIDO_ESTADOS_EDITABLES.map((est) => (
                                <option key={est} value={est}>
                                  {PEDIDO_ESTADO_META[est]?.label || est}
                                </option>
                              ))}
                            </select>
                          </div>
                        )}
                      </td>

                      <td className="px-4 py-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setDetallePedido(p)}
                            className="px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors inline-flex items-center gap-1"
                          >
                            <Eye size={13} />
                            <span>Ver detalle</span>
                          </button>

                          {tab === 'POR_CONFIRMAR' && (
                            <>
                              <button
                                type="button"
                                disabled={mutEstado.isLoading}
                                onClick={() => mutEstado.mutate({ id: p.id, estado: 'APROBADO' })}
                                className="px-2.5 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors inline-flex items-center gap-1 shadow-sm"
                              >
                                <Check size={13} />
                                <span>Confirmar venta</span>
                              </button>
                              <button
                                type="button"
                                disabled={mutEstado.isLoading}
                                onClick={() => {
                                  if (window.confirm(`¿Descartar ${p.numero} como prueba o intento no completado?`)) {
                                    mutEstado.mutate({ id: p.id, estado: 'ANULADO' })
                                  }
                                }}
                                className="px-2.5 py-1.5 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg transition-colors inline-flex items-center gap-1"
                              >
                                <Ban size={13} />
                                <span>Descartar</span>
                              </button>
                            </>
                          )}

                          {hasVentas && factura && (
                            <button
                              type="button"
                              onClick={() => navigate(`/ventas/facturas/${factura.id}`)}
                              className="px-2.5 py-1.5 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-lg transition-colors inline-flex items-center gap-1"
                            >
                              <FileText size={13} />
                              <span>Factura {factura.numero}</span>
                            </button>
                          )}

                          {hasVentas && !factura && p.estado !== 'ANULADO' && p.estado !== 'FACTURADO' && (
                            <button
                              type="button"
                              onClick={() => navigate(`/ventas/facturas/nueva?pedidoId=${p.id}`)}
                              className="px-2.5 py-1.5 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors inline-flex items-center gap-1 shadow-sm"
                            >
                              <CheckCircle2 size={13} />
                              <span>Facturar</span>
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

      {/* Modal de Detalle del Pedido */}
      {detallePedido && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            onClick={() => setDetallePedido(null)}
            className="absolute inset-0 bg-slate-900/60 backdrop-blur-xs"
          />
          <div className="relative bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl max-h-[90vh] overflow-y-auto">
            <div className="sticky top-0 bg-white/95 backdrop-blur border-b border-slate-100 px-6 py-4 flex items-center justify-between z-10">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-base font-extrabold text-indigo-700">
                    {detallePedido.numero}
                  </span>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                      (PEDIDO_ESTADO_META[detallePedido.estado] ?? { badgeClass: 'bg-slate-100 text-slate-700' }).badgeClass
                    }`}
                  >
                    {PEDIDO_ESTADO_META[detallePedido.estado]?.label || detallePedido.estado}
                  </span>
                  {detallePedido.esRecuperado && (
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold border bg-emerald-50 text-emerald-700 border-emerald-200">
                      Carrito Recuperado
                    </span>
                  )}
                  {detallePedido.esWhatsApp && (
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold border bg-teal-50 text-teal-700 border-teal-200">
                      WhatsApp
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-400 mt-0.5">{formatDateTime(detallePedido.createdAt)}</p>
              </div>
              <button
                type="button"
                onClick={() => setDetallePedido(null)}
                className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-xl transition-colors"
                aria-label="Cerrar detalle"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-6 space-y-5">
              {/* Info Cliente */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50 rounded-xl p-4 border border-slate-100">
                <div className="space-y-1">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                    <User size={12} /> Cliente
                  </p>
                  <p className="text-sm font-bold text-slate-800">{detallePedido.cliente?.nombre || 'Cliente Web'}</p>
                  {detallePedido.cliente?.numeroDocumento && (
                    <p className="text-xs text-slate-500">Doc: {detallePedido.cliente.numeroDocumento}</p>
                  )}
                  {detallePedido.cliente?.telefono && (
                    <p className="text-xs text-slate-600">Tel: {detallePedido.cliente.telefono}</p>
                  )}
                  {detallePedido.cliente?.email && (
                    <p className="text-xs text-slate-500 truncate">{detallePedido.cliente.email}</p>
                  )}
                </div>

                <div className="space-y-1">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                    <MapPin size={12} /> Entrega y Pago
                  </p>
                  <p className="text-xs text-slate-700">
                    {detallePedido.cliente?.direccion || 'Ver dirección en notas'}
                  </p>
                  {detallePedido.cliente?.municipio && (
                    <p className="text-xs font-medium text-slate-600">{detallePedido.cliente.municipio}</p>
                  )}
                  <div className="pt-1">
                    <span
                      className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                        getPagoMeta(detallePedido.condicionesPago).badgeClass
                      }`}
                    >
                      {getPagoMeta(detallePedido.condicionesPago).label}
                    </span>
                  </div>
                </div>
              </div>

              {/* Notas del pedido */}
              {detallePedido.notas && (
                <div className="space-y-1.5">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Notas e Historial</p>
                  <div className="p-3.5 bg-amber-50/50 border border-amber-100 rounded-xl text-xs text-slate-700 whitespace-pre-line leading-relaxed">
                    {detallePedido.notas}
                  </div>
                </div>
              )}

              {/* Ítems */}
              <div className="space-y-2">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                  <Package size={12} /> Productos ({detallePedido.items?.length ?? 0})
                </p>
                <div className="border border-slate-200 rounded-xl overflow-hidden">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                      <tr>
                        <th className="px-3 py-2 text-left font-semibold">Producto</th>
                        <th className="px-3 py-2 text-right font-semibold">Cant.</th>
                        <th className="px-3 py-2 text-right font-semibold">V. Unit</th>
                        <th className="px-3 py-2 text-right font-semibold">Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {(detallePedido.items || []).map((it: any) => (
                        <tr key={it.id}>
                          <td className="px-3 py-2.5 font-medium text-slate-800">{it.descripcion}</td>
                          <td className="px-3 py-2.5 text-right">{fmtCantidad(it.cantidad)}</td>
                          <td className="px-3 py-2.5 text-right">{formatCOP(it.precioUnitario)}</td>
                          <td className="px-3 py-2.5 text-right font-semibold text-slate-900">{formatCOP(it.total)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Resumen financiero */}
              <div className="bg-slate-50 rounded-xl p-4 border border-slate-100 space-y-1.5 text-xs">
                <div className="flex justify-between text-slate-600">
                  <span>Subtotal productos</span>
                  <span>{formatCOP(detallePedido.subtotal)}</span>
                </div>
                {(detallePedido.iva19 > 0 || detallePedido.iva5 > 0) && (
                  <div className="flex justify-between text-slate-600">
                    <span>IVA</span>
                    <span>{formatCOP((detallePedido.iva19 || 0) + (detallePedido.iva5 || 0))}</span>
                  </div>
                )}
                <div className="flex justify-between text-slate-600">
                  <span>Envío estimado</span>
                  <span>{detallePedido.envioEstimado > 0 ? formatCOP(detallePedido.envioEstimado) : 'Gratis / Al cobro'}</span>
                </div>
                <div className="flex justify-between text-sm font-extrabold text-slate-900 pt-2 border-t border-slate-200">
                  <span>Total Pedido</span>
                  <span>{formatCOP(detallePedido.envioEstimado > 0 ? detallePedido.totalConEnvio : detallePedido.total)}</span>
                </div>
                {detallePedido.comisionesAliado?.[0] && (
                  <div className="flex justify-between text-xs text-purple-700 pt-1">
                    <span>
                      Comisión Aliado ({detallePedido.comisionesAliado[0].aliado?.nombre} · {detallePedido.comisionesAliado[0].estado})
                    </span>
                    <span className="font-bold">{formatCOP(detallePedido.comisionesAliado[0].valorComision)}</span>
                  </div>
                )}
              </div>

              {/* Acciones del modal */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
                <div className="flex flex-wrap items-center gap-2">
                  {(() => {
                    const waUrl = buildPedidoWhatsAppUrl({
                      telefono: detallePedido.cliente?.telefono,
                      nombreCliente: detallePedido.cliente?.nombre,
                      nombreTienda: tienda.nombre,
                      numeroPedido: detallePedido.numero,
                    })
                    return waUrl ? (
                      <a
                        href={waUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
                      >
                        <MessageCircle size={14} />
                        <span>Escribir por WhatsApp</span>
                      </a>
                    ) : null
                  })()}

                  {detallePedido.estado !== 'FACTURADO' && (
                    <select
                      aria-label="Cambiar estado del pedido"
                      value={PEDIDO_ESTADOS_EDITABLES.includes(detallePedido.estado) ? detallePedido.estado : 'PENDIENTE'}
                      disabled={mutEstado.isLoading}
                      onChange={(e) => mutEstado.mutate({ id: detallePedido.id, estado: e.target.value })}
                      className="px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 outline-none focus:border-indigo-400"
                    >
                      {PEDIDO_ESTADOS_EDITABLES.map((est) => (
                        <option key={est} value={est}>
                          Estado: {PEDIDO_ESTADO_META[est]?.label || est}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                {hasVentas && detallePedido.facturas?.[0] ? (
                  <button
                    type="button"
                    onClick={() => {
                      const facId = detallePedido.facturas[0].id
                      setDetallePedido(null)
                      navigate(`/ventas/facturas/${facId}`)
                    }}
                    className="px-4 py-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-xl text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <FileText size={14} />
                    <span>Ver Factura {detallePedido.facturas[0].numero}</span>
                  </button>
                ) : (
                  hasVentas &&
                  detallePedido.estado !== 'ANULADO' &&
                  detallePedido.estado !== 'FACTURADO' && (
                    <button
                      type="button"
                      onClick={() => {
                        const pedId = detallePedido.id
                        setDetallePedido(null)
                        navigate(`/ventas/facturas/nueva?pedidoId=${pedId}`)
                      }}
                      className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold inline-flex items-center gap-1.5 shadow-sm"
                    >
                      <CheckCircle2 size={14} />
                      <span>Convertir en Factura</span>
                    </button>
                  )
                )}
              </div>
            </div>
          </div>
        </div>
      )}
      {/* Modal de Confirmación para Convertir Carrito Abandonado en Pedido */}
      {carritoAConvertir && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            onClick={() => !mutConvertirCarrito.isLoading && setCarritoAConvertir(null)}
            className="absolute inset-0 bg-slate-900/60 backdrop-blur-xs"
          />
          <div className="relative bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg max-h-[90vh] overflow-y-auto">
            <div className="sticky top-0 bg-white/95 backdrop-blur border-b border-slate-100 px-6 py-4 flex items-center justify-between z-10">
              <div>
                <h3 className="text-base font-bold text-slate-800 flex items-center gap-2">
                  <ShoppingBag size={18} className="text-emerald-600" />
                  <span>Confirmar Venta de Carrito Recuperado</span>
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Creará el pedido aprobado en <b>Confirmados</b> con etiqueta <b>Recuperado</b>.
                </p>
              </div>
              <button
                type="button"
                disabled={mutConvertirCarrito.isLoading}
                onClick={() => setCarritoAConvertir(null)}
                className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-xl transition-colors"
                aria-label="Cerrar"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-3.5 space-y-1.5">
                <div className="flex items-center justify-between text-xs font-bold text-slate-700">
                  <span>Productos ({carritoAConvertir.cantidadItems} uds.)</span>
                  <span className="text-emerald-700">{formatCOP(carritoAConvertir.totalEstimado || 0)}</span>
                </div>
                <ul className="space-y-1 text-xs text-slate-600 max-h-28 overflow-y-auto">
                  {(Array.isArray(carritoAConvertir.items) ? carritoAConvertir.items : []).map((it: any, idx: number) => (
                    <li key={idx} className="flex justify-between gap-2">
                      <span className="truncate">
                        <b>{it.cantidad}×</b> {it.nombre}{it.varianteNombre ? ` (${it.varianteNombre})` : ''}
                      </span>
                      <span className="shrink-0 font-mono">{formatCOP((it.precioUnitario || 0) * (it.cantidad || 1))}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Nombre del cliente</label>
                  <input
                    type="text"
                    value={convertirForm.nombre}
                    onChange={(e) => setConvertirForm((f) => ({ ...f, nombre: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl outline-none focus:border-emerald-500"
                    placeholder="Nombre completo"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Teléfono / WhatsApp</label>
                  <input
                    type="text"
                    value={convertirForm.telefono}
                    onChange={(e) => setConvertirForm((f) => ({ ...f, telefono: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl outline-none focus:border-emerald-500"
                    placeholder="3XXXXXXXXX"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Ciudad / Municipio</label>
                  <input
                    type="text"
                    value={convertirForm.ciudad}
                    onChange={(e) => setConvertirForm((f) => ({ ...f, ciudad: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl outline-none focus:border-emerald-500"
                    placeholder="Ej. Cali"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Barrio (opcional)</label>
                  <input
                    type="text"
                    value={convertirForm.barrio}
                    onChange={(e) => setConvertirForm((f) => ({ ...f, barrio: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl outline-none focus:border-emerald-500"
                    placeholder="Barrio"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-600 mb-1">Dirección de entrega</label>
                  <input
                    type="text"
                    value={convertirForm.direccion}
                    onChange={(e) => setConvertirForm((f) => ({ ...f, direccion: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl outline-none focus:border-emerald-500"
                    placeholder="Dirección completa"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-600 mb-1">Medio de pago acordado</label>
                  <select
                    value={convertirForm.metodoPagoCodigo}
                    onChange={(e) => setConvertirForm((f) => ({ ...f, metodoPagoCodigo: e.target.value }))}
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl outline-none focus:border-emerald-500"
                  >
                    <option value="contra_entrega">Pago Contra Entrega</option>
                    <option value="transferencia">Transferencia / Bre-B</option>
                    <option value="credito">Crédito (Addi / Sistecrédito)</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-600 mb-1">Notas adicionales (opcional)</label>
                  <input
                    type="text"
                    value={convertirForm.notasAdicionales}
                    onChange={(e) => setConvertirForm((f) => ({ ...f, notasAdicionales: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl outline-none focus:border-emerald-500"
                    placeholder="Ej. Entregar después de las 4pm"
                  />
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-3 border-t border-slate-100">
                {carritoAConvertir.estado !== 'RECUPERADO' ? (
                  <button
                    type="button"
                    disabled={mutConvertirCarrito.isLoading || mutEstadoCarrito.isLoading}
                    onClick={() => {
                      mutEstadoCarrito.mutate({ id: carritoAConvertir.id, estado: 'RECUPERADO' })
                      setCarritoAConvertir(null)
                    }}
                    className="text-xs font-semibold text-slate-500 hover:text-slate-700 underline text-left"
                  >
                    Solo marcar recuperado (ya facturado aparte)
                  </button>
                ) : (
                  <span />
                )}

                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    disabled={mutConvertirCarrito.isLoading}
                    onClick={() => setCarritoAConvertir(null)}
                    className="px-3.5 py-2 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    disabled={mutConvertirCarrito.isLoading}
                    onClick={() =>
                      mutConvertirCarrito.mutate({
                        id: carritoAConvertir.id,
                        data: convertirForm,
                      })
                    }
                    className="px-4 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl inline-flex items-center gap-1.5 shadow-sm disabled:opacity-60"
                  >
                    <Check size={14} />
                    <span>{mutConvertirCarrito.isLoading ? 'Creando pedido...' : 'Confirmar y crear pedido'}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal para Registrar Venta Cerrada por WhatsApp */}
      {modalWaOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            onClick={() => !mutCrearPedidoWa.isLoading && setModalWaOpen(false)}
            className="absolute inset-0 bg-slate-900/60 backdrop-blur-xs"
          />
          <div className="relative bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl max-h-[92vh] overflow-y-auto">
            <div className="sticky top-0 bg-white/95 backdrop-blur border-b border-slate-100 px-6 py-4 flex items-center justify-between z-10">
              <div>
                <h3 className="text-base font-bold text-slate-800 flex items-center gap-2">
                  <MessageCircle size={18} className="text-emerald-600" />
                  <span>Registrar Pedido por WhatsApp</span>
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Entra directo a <b>Confirmados</b> con etiqueta <b>WhatsApp</b> y opcionalmente reporta la compra a Meta.
                </p>
              </div>
              <button
                type="button"
                disabled={mutCrearPedidoWa.isLoading}
                onClick={() => setModalWaOpen(false)}
                className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-xl transition-colors"
                aria-label="Cerrar"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-6 space-y-5 text-xs">
              {/* Datos Cliente */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Nombre del cliente *</label>
                  <input
                    type="text"
                    value={waForm.nombre}
                    onChange={(e) => setWaForm((f) => ({ ...f, nombre: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl outline-none focus:border-emerald-500"
                    placeholder="Ej. Jilary Mora Plaza"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Teléfono / WhatsApp *</label>
                  <input
                    type="text"
                    value={waForm.telefono}
                    onChange={(e) => setWaForm((f) => ({ ...f, telefono: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl outline-none focus:border-emerald-500"
                    placeholder="3XXXXXXXXX"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Ciudad / Municipio</label>
                  <input
                    type="text"
                    value={waForm.ciudad}
                    onChange={(e) => setWaForm((f) => ({ ...f, ciudad: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl outline-none focus:border-emerald-500"
                    placeholder="Ej. Cali"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Barrio (opcional)</label>
                  <input
                    type="text"
                    value={waForm.barrio}
                    onChange={(e) => setWaForm((f) => ({ ...f, barrio: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl outline-none focus:border-emerald-500"
                    placeholder="Barrio"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-600 mb-1">Dirección de entrega (opcional)</label>
                  <input
                    type="text"
                    value={waForm.direccion}
                    onChange={(e) => setWaForm((f) => ({ ...f, direccion: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl outline-none focus:border-emerald-500"
                    placeholder="Ej. Calle 20 # 14-04 (o dejar vacío si ya se coordinó por chat)"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Medio de pago</label>
                  <select
                    value={waForm.metodoPagoCodigo}
                    onChange={(e) => setWaForm((f) => ({ ...f, metodoPagoCodigo: e.target.value }))}
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl outline-none focus:border-emerald-500"
                  >
                    <option value="contra_entrega">Pago Contra Entrega</option>
                    <option value="transferencia">Transferencia / Bre-B</option>
                    <option value="credito">Crédito (Addi / Sistecrédito)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Estado del pedido</label>
                  <select
                    value={waForm.estadoInicial}
                    onChange={(e) => setWaForm((f) => ({ ...f, estadoInicial: e.target.value as any }))}
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl outline-none focus:border-emerald-500"
                  >
                    <option value="APROBADO">Aprobado (por despachar)</option>
                    <option value="DESPACHADO">Despachado (ya enviado)</option>
                    <option value="ENTREGADO">Entregado</option>
                  </select>
                </div>
              </div>

              {/* Buscador de Productos */}
              <div className="space-y-2">
                <label className="block font-semibold text-slate-700">Agregar productos *</label>
                <div className="relative">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={waProdQuery}
                    onChange={(e) => setWaProdQuery(e.target.value)}
                    placeholder={isLoadingProductosWa ? 'Cargando catálogo...' : 'Buscar juguete o pañal por nombre o SKU...'}
                    className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-emerald-500"
                  />
                </div>
                {(waProdQuery.trim().length > 0 || waItems.length === 0) && productosSugeridosWa.length > 0 && (
                  <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 max-h-44 overflow-y-auto bg-white">
                    {productosSugeridosWa.map((p) => {
                      const precioSug = Number(p.precioWeb) > 0 ? Number(p.precioWeb) : Number(p.precioBase || 0)
                      const stockTotal = Array.isArray(p.stock)
                        ? p.stock.reduce(
                            (sum: number, s: any) =>
                              sum + Math.max(0, Number(s.cantidad || 0) - Number(s.cantidadReservada || 0)),
                            0,
                          )
                        : null
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => agregarProductoWa(p)}
                          className="w-full px-3 py-2 text-left hover:bg-emerald-50/70 flex items-center justify-between gap-2 transition-colors"
                        >
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-800 truncate">{p.nombre}</p>
                            <p className="text-[11px] text-slate-400">
                              {p.sku ? `SKU: ${p.sku} · ` : ''}
                              {stockTotal !== null ? `Stock: ${stockTotal}` : ''}
                            </p>
                          </div>
                          <span className="shrink-0 font-bold text-emerald-700">
                            + {formatCOP(precioSug)}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                )}

                {/* Ítems seleccionados */}
                {waItems.length > 0 && (
                  <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 bg-slate-50/60">
                    {waItems.map((it, idx) => (
                      <div key={`${it.productoId}-${idx}`} className="p-2.5 flex flex-wrap sm:flex-nowrap items-center gap-2">
                        <div className="flex-1 min-w-[160px]">
                          <p className="font-semibold text-slate-800 leading-tight">{it.nombre}</p>
                          {it.variantes.length > 0 && (
                            <select
                              value={it.varianteId ?? ''}
                              onChange={(e) => {
                                const vid = e.target.value ? Number(e.target.value) : null
                                const vObj = it.variantes.find((v) => v.id === vid)
                                setWaItems((prev) =>
                                  prev.map((row, rIdx) =>
                                    rIdx === idx
                                      ? {
                                          ...row,
                                          varianteId: vid,
                                          precioUnitario:
                                            vObj && Number(vObj.precioBase) > 0
                                              ? Math.round(Number(vObj.precioBase))
                                              : row.precioUnitario,
                                        }
                                      : row,
                                  ),
                                )
                              }}
                              className="mt-1 px-2 py-1 bg-white border border-slate-200 rounded-lg text-[11px] outline-none"
                            >
                              {it.variantes.map((v) => (
                                <option key={v.id} value={v.id}>
                                  {v.nombre}
                                </option>
                              ))}
                            </select>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5">
                          <label className="text-[11px] text-slate-500">Cant.</label>
                          <input
                            type="number"
                            min={1}
                            max={999}
                            value={it.cantidad}
                            onChange={(e) => {
                              const cant = Math.max(1, Math.min(999, Number(e.target.value) || 1))
                              setWaItems((prev) =>
                                prev.map((row, rIdx) => (rIdx === idx ? { ...row, cantidad: cant } : row)),
                              )
                            }}
                            className="w-14 px-2 py-1 bg-white border border-slate-200 rounded-lg text-center font-semibold"
                          />
                        </div>
                        <div className="flex items-center gap-1.5">
                          <label className="text-[11px] text-slate-500">Valor</label>
                          <input
                            type="number"
                            min={0}
                            step={100}
                            value={it.precioUnitario}
                            onChange={(e) => {
                              const val = Math.max(0, Number(e.target.value) || 0)
                              setWaItems((prev) =>
                                prev.map((row, rIdx) => (rIdx === idx ? { ...row, precioUnitario: val } : row)),
                              )
                            }}
                            className="w-24 px-2 py-1 bg-white border border-slate-200 rounded-lg text-right font-mono font-semibold"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => setWaItems((prev) => prev.filter((_, rIdx) => rIdx !== idx))}
                          className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg"
                          title="Quitar producto"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    ))}
                    <div className="px-3 py-2 flex items-center justify-between bg-white rounded-b-xl">
                      <span className="font-semibold text-slate-600">Total productos</span>
                      <span className="text-sm font-extrabold text-emerald-700">{formatCOP(waTotalCalculado)}</span>
                    </div>
                  </div>
                )}
              </div>

              <div>
                <label className="block font-semibold text-slate-600 mb-1">Notas adicionales (opcional)</label>
                <input
                  type="text"
                  value={waForm.notasAdicionales}
                  onChange={(e) => setWaForm((f) => ({ ...f, notasAdicionales: e.target.value }))}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl outline-none focus:border-emerald-500"
                  placeholder="Ej. Despachado el jueves / Envío acordado por chat"
                />
              </div>

              <label className="flex items-start gap-2.5 p-3 bg-emerald-50/70 border border-emerald-200/80 rounded-xl cursor-pointer">
                <input
                  type="checkbox"
                  checked={waForm.reportarMeta}
                  onChange={(e) => setWaForm((f) => ({ ...f, reportarMeta: e.target.checked }))}
                  className="mt-0.5 rounded border-emerald-400 text-emerald-600 focus:ring-emerald-500"
                />
                <span>
                  <span className="font-bold text-emerald-900 block">Reportar como Compra a Meta Ads (CAPI)</span>
                  <span className="text-[11px] text-emerald-800/80">
                    Envía teléfono, nombre y ciudad encriptados para que Meta sume la venta a tu campaña si hizo clic recientemente.
                  </span>
                </span>
              </label>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  disabled={mutCrearPedidoWa.isLoading}
                  onClick={() => setModalWaOpen(false)}
                  className="px-3.5 py-2 font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={
                    mutCrearPedidoWa.isLoading ||
                    waForm.nombre.trim().length < 2 ||
                    waForm.telefono.replace(/\D/g, '').length < 7 ||
                    waItems.length === 0
                  }
                  onClick={() =>
                    mutCrearPedidoWa.mutate({
                      ...waForm,
                      items: waItems.map((it) => ({
                        productoId: it.productoId,
                        varianteId: it.varianteId,
                        cantidad: it.cantidad,
                        precioUnitario: it.precioUnitario,
                      })),
                    })
                  }
                  className="px-4 py-2 font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl inline-flex items-center gap-1.5 shadow-sm disabled:opacity-50"
                >
                  <Check size={14} />
                  <span>{mutCrearPedidoWa.isLoading ? 'Registrando...' : 'Registrar Pedido'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
