import { Building2, Sparkles } from 'lucide-react'
import { getMediaUrl } from '../services/api'

export type PosicionLogo =
  | 'auto'
  | 'arriba-derecha'
  | 'arriba-izquierda'
  | 'abajo-derecha'
  | 'abajo-izquierda'

export interface EmpresaLogoInfo {
  tieneLogo: boolean
  logoUrl: string | null
  nombreEmpresa: string
}

const STORAGE_KEY = 'edatia_ia_logo_pref'

const POSICIONES_OPCIONES: { value: PosicionLogo; label: string }[] = [
  { value: 'auto', label: 'Auto (esquina libre)' },
  { value: 'arriba-derecha', label: 'Arriba derecha' },
  { value: 'arriba-izquierda', label: 'Arriba izquierda' },
  { value: 'abajo-derecha', label: 'Abajo derecha' },
  { value: 'abajo-izquierda', label: 'Abajo izquierda' },
]

export function loadLogoPref(): { incluirLogo: boolean; posicionLogo: PosicionLogo } {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      const validPos = POSICIONES_OPCIONES.some((o) => o.value === parsed?.posicionLogo)
        ? (parsed.posicionLogo as PosicionLogo)
        : 'auto'
      return {
        incluirLogo: Boolean(parsed?.incluirLogo),
        posicionLogo: validPos,
      }
    }
  } catch {
    // ignorar errores de localStorage
  }
  return { incluirLogo: false, posicionLogo: 'auto' }
}

export function saveLogoPref(incluirLogo: boolean, posicionLogo: PosicionLogo): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ incluirLogo, posicionLogo }))
  } catch {
    // ignorar errores de localStorage
  }
}

interface LogoEmpresaToggleProps {
  incluirLogo: boolean
  posicionLogo: PosicionLogo
  onChangeIncluir: (val: boolean) => void
  onChangePosicion: (val: PosicionLogo) => void
  logoInfo: EmpresaLogoInfo | null
  loading?: boolean
  compact?: boolean
}

/**
 * Selector reutilizable para incluir opcionalmente el logo de la empresa autenticada
 * en las imágenes generadas por IA o estandarizadas, con selección de esquina o modo automático.
 */
export function LogoEmpresaToggle({
  incluirLogo,
  posicionLogo,
  onChangeIncluir,
  onChangePosicion,
  logoInfo,
  loading = false,
  compact = false,
}: LogoEmpresaToggleProps) {
  const tieneLogo = Boolean(logoInfo?.tieneLogo && logoInfo?.logoUrl)
  const activo = incluirLogo && tieneLogo

  return (
    <div
      className={`rounded-2xl border transition-colors ${
        activo
          ? 'bg-indigo-50/70 border-indigo-200'
          : 'bg-slate-50/80 border-slate-200'
      } ${compact ? 'px-3 py-2' : 'p-3.5'}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <label
          className={`flex items-center gap-2.5 select-none ${
            tieneLogo ? 'cursor-pointer' : 'cursor-not-allowed opacity-70'
          }`}
        >
          <input
            type="checkbox"
            checked={activo}
            disabled={!tieneLogo || loading}
            onChange={(e) => onChangeIncluir(e.target.checked)}
            className="w-4 h-4 text-indigo-600 rounded border-slate-300 focus:ring-indigo-500 cursor-pointer disabled:cursor-not-allowed"
          />

          {tieneLogo && logoInfo?.logoUrl ? (
            <img
              src={getMediaUrl(logoInfo.logoUrl)}
              alt={logoInfo.nombreEmpresa}
              className="w-6 h-6 rounded-md border border-slate-200 bg-white object-contain p-0.5 shrink-0"
            />
          ) : (
            <span className="w-6 h-6 rounded-md border border-slate-200 bg-white text-slate-400 flex items-center justify-center shrink-0">
              <Building2 size={13} />
            </span>
          )}

          <div className="leading-tight">
            <span className="text-xs font-bold text-slate-800 flex items-center gap-1">
              Incluir logo de la empresa
              {activo && <Sparkles size={11} className="text-indigo-600" />}
            </span>
            {!compact && (
              <p className="text-[11px] text-slate-500 mt-0.5">
                {tieneLogo
                  ? `Se estampa nítidamente en una esquina libre (${logoInfo?.nombreEmpresa}).`
                  : loading
                  ? 'Verificando logo de la empresa...'
                  : 'Carga el logo de tu empresa en Configuración para activar esta opción.'}
              </p>
            )}
          </div>
        </label>

        {activo && (
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] font-bold uppercase text-indigo-700 tracking-wide">
              Ubicación:
            </span>
            <select
              value={posicionLogo}
              onChange={(e) => onChangePosicion(e.target.value as PosicionLogo)}
              className="px-2.5 py-1 bg-white border border-indigo-200 rounded-xl text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-400 cursor-pointer"
            >
              {POSICIONES_OPCIONES.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {compact && !loading && !tieneLogo && (
        <p className="text-[10px] text-amber-700 font-medium mt-1.5">
          Carga el logo de tu empresa en Configuración para activar esta opción.
        </p>
      )}
    </div>
  )
}

