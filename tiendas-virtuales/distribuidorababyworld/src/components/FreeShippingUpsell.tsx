import React, { useMemo } from 'react'
import { Plus, Sparkles, Truck } from 'lucide-react'
import { Product } from '../data/productos'
import { getOptimizedImageUrl } from '../lib/imageOptimizer'

export const FREE_SHIPPING_LOCAL = 150000
export const FREE_SHIPPING_NATIONAL = 300000

interface FreeShippingUpsellProps {
  subtotal: number
  isLocal?: boolean
  catalog: Product[]
  cartProductIds: number[]
  onAddProduct: (product: Product) => void
  compact?: boolean
  hideProgressBar?: boolean
}

const fmtPrice = (val: number) =>
  new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    maximumFractionDigits: 0,
  }).format(val)

export function FreeShippingUpsell({
  subtotal,
  isLocal = true,
  catalog,
  cartProductIds,
  onAddProduct,
  compact = false,
  hideProgressBar = false,
}: FreeShippingUpsellProps) {
  const target = isLocal ? FREE_SHIPPING_LOCAL : FREE_SHIPPING_NATIONAL
  const remaining = Math.max(0, target - subtotal)
  const progress = Math.min(100, Math.round((subtotal / target) * 100))
  const cartKey = cartProductIds.join(',')

  const sugeridos = useMemo(() => {
    if (remaining <= 0 || !Array.isArray(catalog) || catalog.length === 0) return []
    const cartSet = new Set(cartKey ? cartKey.split(',').map(Number) : [])
    const maxIdeal = Math.max(remaining + 25000, 95000)
    const idealTarget = Math.min(remaining, 85000)

    return catalog
      .filter((p) => {
        if (!p || p.stock <= 0 || p.precio <= 0 || !p.imagen) return false
        if (cartSet.has(p.id)) return false
        if (p.tieneVariantes || (Array.isArray(p.variantes) && p.variantes.length > 0)) {
          return false
        }
        return true
      })
      .map((p) => {
        let score = 0
        if (p.precio >= 15000 && p.precio <= maxIdeal) score += 50
        else if (p.precio < 15000) score += 20
        if (String(p.categoria || '').toLowerCase().includes('juguet')) score += 20
        if (p.esDestacado || p.esTendencia) score += 10
        if ((p.descuentoPct ?? 0) > 0) score += 8
        const diff = Math.abs(p.precio - idealTarget)
        score -= diff / 10000
        return { product: p, score }
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, 3)
      .map((entry) => entry.product)
  }, [catalog, cartKey, remaining])

  if (hideProgressBar && (remaining === 0 || sugeridos.length === 0)) {
    return null
  }

  if (remaining === 0) {
    const remainingNational = Math.max(0, FREE_SHIPPING_NATIONAL - subtotal)
    return (
      <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-xl text-[11px] text-emerald-800 space-y-0.5">
        <p className="font-bold flex items-center gap-1.5">
          <span>🎉</span>
          <span>
            {isLocal && subtotal < FREE_SHIPPING_NATIONAL
              ? '¡Desbloqueaste Envío GRATIS en Cali y alrededores!'
              : '¡Desbloqueaste Envío GRATIS a toda Colombia!'}
          </span>
        </p>
        {isLocal && remainingNational > 0 && (
          <p className="text-[10.5px] text-emerald-700/90 font-medium">
            Agrega <b>{fmtPrice(remainingNational)}</b> más para <b>Envío Gratis nacional</b> ($300k).
          </p>
        )}
      </div>
    )
  }

  return (
    <div
      className={`rounded-2xl border border-sky-200/80 bg-gradient-to-br from-sky-50/90 via-white to-emerald-50/50 ${
        compact ? 'p-2.5 space-y-2' : 'p-3.5 space-y-2.5'
      }`}
    >
      {/* Encabezado motivador */}
      {!hideProgressBar && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="text-slate-700 font-semibold leading-snug flex items-center gap-1.5">
              <Truck size={13} className="text-sky-600 shrink-0" />
              <span>
                {isLocal ? (
                  <>
                    ¡Te faltan <b className="text-sky-700">{fmtPrice(remaining)}</b> para <b>Envío GRATIS</b>!
                  </>
                ) : (
                  <>
                    ¡Te faltan <b className="text-sky-700">{fmtPrice(remaining)}</b> para <b>Envío GRATIS nacional</b>!
                  </>
                )}
              </span>
            </span>
            {isLocal && (
              <span className="shrink-0 text-[10px] font-extrabold text-emerald-700 bg-emerald-100/80 border border-emerald-200 px-1.5 py-0.5 rounded-md">
                Ahorras $8.000
              </span>
            )}
          </div>

          <div className="w-full h-1.5 bg-sky-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-sky-500 to-emerald-500 rounded-full transition-all duration-500"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>
      )}

      {/* Sugerencias en 1 clic */}
      {sugeridos.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-[10.5px] font-bold text-slate-600 flex items-center gap-1">
            <Sparkles size={11} className="text-amber-500 shrink-0" />
            <span>Completa tu pedido con 1 clic:</span>
          </p>

          <div
            className={
              compact
                ? 'flex gap-2 overflow-x-auto pb-1 snap-x'
                : 'space-y-1.5'
            }
          >
            {sugeridos.map((p) => (
              <div
                key={p.id}
                className={
                  compact
                    ? 'min-w-[205px] max-w-[220px] shrink-0 snap-start flex items-center gap-2 p-2 bg-white border border-slate-200/90 rounded-xl shadow-2xs'
                    : 'flex items-center gap-2.5 p-2 bg-white border border-slate-200/90 rounded-xl shadow-2xs hover:border-sky-200 transition-colors'
                }
              >
                <img
                  src={getOptimizedImageUrl(p.imagen, 120)}
                  alt={p.nombre}
                  className="w-10 h-10 object-contain rounded-lg bg-slate-50 border border-slate-100 shrink-0 p-0.5"
                  loading="lazy"
                  decoding="async"
                />
                <div className="flex-1 min-w-0">
                  <p className="text-[11px] font-bold text-slate-800 truncate leading-tight">
                    {p.nombre}
                  </p>
                  <div className="flex items-center gap-1.5 mt-0.5">
                    <span className="text-[11px] font-extrabold text-sky-700">
                      {fmtPrice(p.precio)}
                    </span>
                    {(p.descuentoPct ?? 0) > 0 && (
                      <span className="text-[9px] font-extrabold text-rose-600 bg-rose-50 border border-rose-200 px-1 rounded">
                        -{Math.round(p.descuentoPct!)}%
                      </span>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onAddProduct(p)}
                  className="shrink-0 px-2 py-1.5 bg-slate-900 hover:bg-emerald-600 text-white rounded-lg text-[10.5px] font-bold inline-flex items-center gap-0.5 transition-colors active:scale-95 cursor-pointer"
                  title={`Agregar ${p.nombre}`}
                >
                  <Plus size={11} />
                  <span>Sumar</span>
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
