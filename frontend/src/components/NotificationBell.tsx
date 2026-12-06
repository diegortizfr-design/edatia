import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, Bell, CheckCheck, CreditCard, Info, ShoppingBag } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import {
  getNotificaciones,
  marcarNotificacionLeida,
  marcarTodasLeidas,
} from '../services/erp.service'
import { formatDateTime } from '../lib/utils'

interface NotificacionItem {
  id: number
  tipo: 'ALERTA' | 'INFO' | 'ADVERTENCIA' | 'ERROR' | string
  titulo: string
  mensaje: string
  modulo: string | null
  leida: boolean
  accionUrl: string | null
  createdAt: string
}

function getNotifIcon(n: NotificacionItem) {
  const txt = `${n.titulo} ${n.mensaje}`.toLowerCase()
  if (txt.includes('mercado pago') || txt.includes('pago recibido')) {
    return <CreditCard size={15} className="text-emerald-600 shrink-0" />
  }
  if (txt.includes('pedido') || txt.includes('ped-')) {
    return <ShoppingBag size={15} className="text-indigo-600 shrink-0" />
  }
  if (n.tipo === 'ADVERTENCIA' || n.tipo === 'ERROR' || n.tipo === 'ALERTA') {
    return <AlertTriangle size={15} className="text-amber-600 shrink-0" />
  }
  return <Info size={15} className="text-sky-600 shrink-0" />
}

export function NotificationBell() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)

  const { data } = useQuery<NotificacionItem[]>({
    queryKey: ['notificaciones-bell'],
    queryFn: getNotificaciones,
    refetchInterval: 60_000,
    staleTime: 30_000,
  })

  const lista = useMemo(() => (Array.isArray(data) ? data : []), [data])
  const unreadCount = useMemo(() => lista.filter((n) => !n.leida).length, [lista])
  const recientes = useMemo(() => lista.slice(0, 10), [lista])

  useEffect(() => {
    if (!open) return
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  const handleMarkAll = async () => {
    try {
      await marcarTodasLeidas()
      qc.invalidateQueries({ queryKey: ['notificaciones-bell'] })
    } catch {
      /* ignora fallo silencioso */
    }
  }

  const handleClickNotif = async (n: NotificacionItem) => {
    if (!n.leida) {
      try {
        await marcarNotificacionLeida(n.id)
        qc.invalidateQueries({ queryKey: ['notificaciones-bell'] })
      } catch {
        /* ignora fallo silencioso */
      }
    }
    setOpen(false)

    if (n.accionUrl && n.accionUrl.startsWith('/')) {
      navigate(n.accionUrl)
      return
    }
    const contenido = `${n.titulo ?? ''} ${n.mensaje ?? ''}`
    if (
      contenido.includes('PED-') ||
      contenido.toLowerCase().includes('pedido web') ||
      contenido.toLowerCase().includes('mercado pago')
    ) {
      navigate('/digital/dashboard')
      return
    }
    if (user?.rol === 'admin') {
      navigate('/seguridad/notificaciones')
    }
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="relative p-2 text-slate-600 hover:text-indigo-600 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
        aria-label="Notificaciones"
        title="Notificaciones y alertas"
      >
        <Bell size={19} />
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-extrabold flex items-center justify-center shadow-sm ring-2 ring-white">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white rounded-2xl shadow-2xl border border-slate-200 z-50 overflow-hidden">
          {/* Header */}
          <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-slate-800 uppercase tracking-wider">Notificaciones</span>
              {unreadCount > 0 && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-700">
                  {unreadCount} sin leer
                </span>
              )}
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={handleMarkAll}
                className="text-[11px] font-semibold text-indigo-600 hover:text-indigo-800 inline-flex items-center gap-1"
              >
                <CheckCheck size={13} />
                <span>Marcar todo leído</span>
              </button>
            )}
          </div>

          {/* Lista */}
          <div className="max-h-96 overflow-y-auto divide-y divide-slate-100">
            {recientes.length === 0 ? (
              <div className="py-10 px-4 text-center text-xs text-slate-400">
                No tienes notificaciones recientes.
              </div>
            ) : (
              recientes.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => handleClickNotif(n)}
                  className={`w-full text-left px-4 py-3 hover:bg-slate-50 transition-colors flex items-start gap-3 ${
                    !n.leida ? 'bg-indigo-50/50' : ''
                  }`}
                >
                  <div className="mt-0.5 p-1.5 rounded-lg bg-white border border-slate-200/80 shadow-2xs">
                    {getNotifIcon(n)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className={`text-xs truncate ${!n.leida ? 'font-bold text-slate-900' : 'font-semibold text-slate-700'}`}>
                        {n.titulo}
                      </p>
                      {!n.leida && <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" />}
                    </div>
                    <p className="text-[11px] text-slate-600 mt-0.5 line-clamp-2 leading-snug">{n.mensaje}</p>
                    <p className="text-[10px] text-slate-400 mt-1">{formatDateTime(n.createdAt)}</p>
                  </div>
                </button>
              ))
            )}
          </div>

          {/* Footer */}
          {user?.rol === 'admin' && (
            <div className="px-4 py-2.5 border-t border-slate-100 bg-slate-50/70 text-center">
              <button
                type="button"
                onClick={() => {
                  setOpen(false)
                  navigate('/seguridad/notificaciones')
                }}
                className="text-xs font-semibold text-indigo-600 hover:text-indigo-800"
              >
                Ver historial completo →
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
