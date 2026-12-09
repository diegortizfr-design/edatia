import { useEffect, useState } from 'react'
import { Sparkles, Image as ImageIcon, FileText, PauseCircle } from 'lucide-react'
import api from '../services/api'

interface BloqueCupo {
  usadasMes: number
  usadasBonusMes: number
  totalMes: number
  limiteMes: number
  bonus: number
  disponiblesBase: number
  disponibles: number
  porcentajeMes: number
}

export interface ResumenCuotaIa {
  periodo: string
  iaActiva: boolean
  claveTextoSeparada: boolean
  imagenes: BloqueCupo
  textos: BloqueCupo
}

interface CuotaIaBadgeProps {
  refreshKey?: number
  compact?: boolean
  className?: string
}

function claseEstadoBloque(bloque: BloqueCupo): string {
  if (bloque.disponibles <= 0) {
    return 'bg-rose-50 border-rose-200 text-rose-700'
  }
  const totalDisponibleTecho = Math.max(1, bloque.limiteMes + bloque.bonus)
  if (bloque.disponibles / totalDisponibleTecho <= 0.2) {
    return 'bg-amber-50 border-amber-200 text-amber-800'
  }
  return 'bg-slate-50 border-slate-200 text-slate-700'
}

export function CuotaIaBadge({
  refreshKey = 0,
  compact = false,
  className = '',
}: CuotaIaBadgeProps) {
  const [cuota, setCuota] = useState<ResumenCuotaIa | null>(null)

  useEffect(() => {
    let cancelado = false
    api
      .get<ResumenCuotaIa>('/digital/ia/productos/cuota')
      .then((res) => {
        if (!cancelado) setCuota(res.data)
      })
      .catch(() => {
        if (!cancelado) setCuota(null)
      })
    return () => {
      cancelado = true
    }
  }, [refreshKey])

  if (!cuota) return null

  const { imagenes, textos } = cuota

  return (
    <div
      className={`rounded-2xl border border-indigo-100 bg-gradient-to-r from-indigo-50/70 via-white to-purple-50/60 ${
        compact ? 'px-3.5 py-2' : 'px-4 py-3'
      } ${className}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center justify-center w-6 h-6 rounded-lg bg-indigo-100 text-indigo-700">
            <Sparkles size={13} />
          </span>
          <div>
            <p className="text-[11px] font-extrabold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
              Cupo IA del mes ({cuota.periodo})
              {!cuota.iaActiva && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 text-[10px] font-bold normal-case">
                  <PauseCircle size={10} />
                  IA pausada
                </span>
              )}
            </p>
            {!compact && (
              <p className="text-[11px] text-slate-500">
                Saldo incluido en tu plan más paquetes adicionales disponibles.
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border text-[11px] font-bold ${claseEstadoBloque(
              imagenes,
            )}`}
            title={`Fotos de estudio IA: ${imagenes.usadasMes} usadas de ${imagenes.limiteMes} del plan${
              imagenes.bonus > 0 ? ` + ${imagenes.bonus} extra` : ''
            }`}
          >
            <ImageIcon size={12} />
            <span>
              Fotos IA: <strong>{imagenes.disponibles}</strong> disp.
            </span>
            <span className="opacity-70 font-normal">
              ({imagenes.usadasMes}/{imagenes.limiteMes}
              {imagenes.bonus > 0 ? ` +${imagenes.bonus}` : ''})
            </span>
          </div>

          <div
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border text-[11px] font-bold ${claseEstadoBloque(
              textos,
            )}`}
            title={`Textos / SEO IA: ${textos.usadasMes} usados de ${textos.limiteMes} del plan${
              textos.bonus > 0 ? ` + ${textos.bonus} extra` : ''
            }`}
          >
            <FileText size={12} />
            <span>
              Textos IA: <strong>{textos.disponibles}</strong> disp.
            </span>
            <span className="opacity-70 font-normal">
              ({textos.usadasMes}/{textos.limiteMes}
              {textos.bonus > 0 ? ` +${textos.bonus}` : ''})
            </span>
          </div>
        </div>
      </div>
    </div>
  )
}
