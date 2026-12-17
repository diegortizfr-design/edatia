import React from 'react'
import { X, Trash2, Plus, Minus, ShoppingBag, ArrowRight, Truck } from 'lucide-react'
import { WhatsAppIcon } from './WhatsAppIcon'
import { FreeShippingUpsell } from './FreeShippingUpsell'
import { Product, ProductVariant } from '../data/productos'
import { getOptimizedImageUrl } from '../lib/imageOptimizer'
import { extraerAtributosVisuales, buscarHexColor } from '../lib/variantesColores'

export interface CartItem {
  product: Product
  quantity: number
  variante?: ProductVariant
}

interface CartDrawerProps {
  isOpen: boolean
  onClose: () => void
  items: CartItem[]
  onUpdateQuantity: (id: number, q: number, varianteId?: number) => void
  onRemoveItem: (id: number, varianteId?: number) => void
  onCheckout: () => void
  catalog?: Product[]
  onAddProduct?: (product: Product) => void
}

const FREE_SHIPPING_LOCAL = 150000
const FREE_SHIPPING_NATIONAL = 300000

export function CartDrawer({
  isOpen,
  onClose,
  items,
  onUpdateQuantity,
  onRemoveItem,
  onCheckout,
  catalog,
  onAddProduct,
}: CartDrawerProps) {
  if (!isOpen) return null

  const fmtPrice = (val: number) => {
    return new Intl.NumberFormat('es-CO', {
      style: 'currency', currency: 'COP', maximumFractionDigits: 0,
    }).format(val)
  }

  const getItemPrice = (item: CartItem) => {
    return (item.variante && typeof item.variante.precio === 'number' && item.variante.precio > 0)
      ? item.variante.precio
      : item.product.precio
  }
  const getItemSubtotal = (item: CartItem) => {
    return (item.variante && typeof item.variante.precioSubtotal === 'number' && item.variante.precioSubtotal > 0)
      ? item.variante.precioSubtotal
      : item.product.precioSubtotal
  }
  const getItemImpuesto = (item: CartItem) => {
    return (item.variante && typeof item.variante.impuesto === 'number')
      ? item.variante.impuesto
      : item.product.impuesto
  }

  const baseSubtotal = items.reduce((sum, item) => sum + getItemSubtotal(item) * item.quantity, 0)
  const totalImpuesto = items.reduce((sum, item) => sum + getItemImpuesto(item) * item.quantity, 0)
  const subtotal = items.reduce((sum, item) => sum + getItemPrice(item) * item.quantity, 0)
  const remainingForLocalShipping = Math.max(0, FREE_SHIPPING_LOCAL - subtotal)
  const remainingForNationalShipping = Math.max(0, FREE_SHIPPING_NATIONAL - subtotal)
  const localProgress = Math.min(100, (subtotal / FREE_SHIPPING_LOCAL) * 100)
  const nationalProgress = Math.min(100, (subtotal / FREE_SHIPPING_NATIONAL) * 100)

  // Generate formatted WhatsApp Order Text
  const handleWhatsAppOrder = () => {
    let message = `*NUEVO PEDIDO - BABY-WORLD*\n\n`
    message += `¡Hola! Deseo ordenar los siguientes productos:\n\n`
    items.forEach((it) => {
      const varSuffix = it.variante ? ` [${it.variante.nombre}]` : ''
      message += `• *${it.quantity}x* ${it.product.nombre}${varSuffix} (${fmtPrice(getItemPrice(it) * it.quantity)})\n`
    })
    message += `\n*Subtotal:* ${fmtPrice(baseSubtotal)}`
    message += `\n*Impuesto (IVA):* ${fmtPrice(totalImpuesto)}`
    message += `\n*Total Productos:* ${fmtPrice(subtotal)}\n`
    message += `\nPor favor indíquenme disponibilidad para coordinar el envío. ¡Gracias!`

    const encoded = encodeURIComponent(message)
    window.open(`https://api.whatsapp.com/send?phone=573136546975&text=${encoded}`, '_blank')
  }

  return (
    <div className="fixed inset-0 z-50 overflow-hidden">
      {/* Backdrop */}
      <div 
        onClick={onClose}
        className="absolute inset-0 bg-slate-900/50 backdrop-blur-sm transition-opacity" 
      />

      <div className="absolute inset-y-0 right-0 max-w-full flex">
        <div className="w-screen max-w-md bg-white shadow-2xl flex flex-col h-full transform transition-all duration-300">
          {/* Header */}
          <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
            <h2 className="text-base font-bold text-slate-800 flex items-center gap-2">
              <ShoppingBag size={18} className="text-sky-500" />
              <span>Mi Bolsa de Compras</span>
              <span className="text-xs bg-sky-100 text-sky-700 font-bold px-2 py-0.5 rounded-full">
                {items.reduce((s, i) => s + i.quantity, 0)}
              </span>
            </h2>
            <button 
              onClick={onClose} 
              className="p-1.5 text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-100 transition-colors"
            >
              <X size={18} />
            </button>
          </div>

          {/* Free Shipping Progress Indicator */}
          <div className="px-5 py-2.5 bg-sky-50/80 border-b border-sky-100 text-xs">
            {remainingForLocalShipping > 0 ? (
              <div className="space-y-1">
                <p className="text-slate-600 font-medium flex items-center justify-between gap-2 text-[11px]">
                  <span>
                    Agrega <b>{fmtPrice(remainingForLocalShipping)}</b> para <b>Envío Gratis regional</b> <span className="text-emerald-700 font-bold">(ahorras $8.000)</span>
                  </span>
                  <Truck size={13} className="text-sky-600 shrink-0" />
                </p>
                <div className="w-full h-1.5 bg-sky-200/60 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-sky-500 rounded-full transition-all duration-500"
                    style={{ width: `${localProgress}%` }}
                  />
                </div>
              </div>
            ) : remainingForNationalShipping > 0 ? (
              <div className="space-y-1">
                <div className="flex items-center gap-1.5 text-emerald-700 font-bold text-[11px]">
                  <span>🎉 ¡Envío Gratis en Cali, Candelaria, Palmira, Buga, Tuluá y alrededores!</span>
                </div>
                <p className="text-slate-600 font-medium flex items-center justify-between gap-2 text-[10.5px]">
                  <span>Agrega <b>{fmtPrice(remainingForNationalShipping)}</b> más para <b>Envío Gratis a toda Colombia</b></span>
                  <Truck size={12} className="text-sky-600 shrink-0" />
                </p>
                <div className="w-full h-1 bg-sky-200/60 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-emerald-500 rounded-full transition-all duration-500"
                    style={{ width: `${nationalProgress}%` }}
                  />
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-1.5 text-emerald-700 font-bold text-[11px]">
                <span>🎉 ¡Calificas para <b>Envío Gratis a toda Colombia</b>!</span>
              </div>
            )}
          </div>

          {/* Items List */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3">
            {items.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center space-y-3 py-10">
                <div className="h-16 w-16 bg-sky-50 rounded-2xl flex items-center justify-center text-2xl shadow-inner">
                  🍼
                </div>
                <div>
                  <p className="text-slate-800 font-bold text-sm">Tu bolsa está vacía</p>
                  <p className="text-xs text-slate-400 mt-0.5 max-w-xs">
                    Explora pañales, juguetes y variedades para agregar productos a tu orden.
                  </p>
                </div>
                <button
                  onClick={onClose}
                  className="px-5 py-2.5 bg-slate-900 hover:bg-sky-600 text-white rounded-xl text-xs font-bold transition-all shadow-sm active:scale-95"
                >
                  Ver Catálogo
                </button>
              </div>
            ) : (
              items.map(item => {
                const visual = item.variante ? extraerAtributosVisuales(item.variante.atributos, item.variante.nombre) : null
                const hexColor = visual?.colorHex || (item.variante ? buscarHexColor(item.variante.nombre) : undefined)
                const maxStock = item.variante ? item.variante.stockDisponible : item.product.stock
                const itemKey = item.variante ? `${item.product.id}-${item.variante.id}` : item.product.id

                return (
                  <div 
                    key={itemKey} 
                    className="flex gap-3 p-3 bg-slate-50/80 border border-slate-100 rounded-2xl relative group"
                  >
                    <img
                      src={getOptimizedImageUrl(item.product.imagen, 160)}
                      alt={item.product.nombre}
                      className="w-14 h-14 object-contain p-0.5 rounded-xl bg-white border border-slate-100 flex-shrink-0"
                      loading="lazy"
                      decoding="async"
                    />
                    <div className="flex-1 flex flex-col justify-between min-w-0">
                      <div className="pr-6">
                        <h4 className="font-bold text-slate-800 text-xs truncate leading-snug">
                          {item.product.nombre}
                        </h4>
                        {item.variante ? (
                          <div className="flex items-center gap-1.5 mt-0.5">
                            {hexColor && (
                              <span
                                className="w-2.5 h-2.5 rounded-full border border-black/15 shrink-0"
                                style={{ backgroundColor: hexColor }}
                              />
                            )}
                            <span className="text-[10px] font-bold text-sky-700 bg-sky-50 px-1.5 py-0.5 rounded border border-sky-100">
                              {item.variante.nombre}
                            </span>
                            {item.variante.sku && (
                              <span className="text-[9px] font-mono text-slate-400">
                                {item.variante.sku}
                              </span>
                            )}
                          </div>
                        ) : (
                          <p className="text-[10px] text-sky-600 font-bold uppercase tracking-wider">
                            {item.product.categoria}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center justify-between mt-1">
                        <div className="flex items-center border border-slate-200 bg-white rounded-lg px-1 py-0.5">
                          <button
                            onClick={() => onUpdateQuantity(item.product.id, item.quantity - 1, item.variante?.id)}
                            className="p-0.5 hover:text-sky-600 text-slate-400 transition-colors"
                          >
                            <Minus size={11} />
                          </button>
                          <span className="font-bold text-slate-800 text-xs w-6 text-center">
                            {item.quantity}
                          </span>
                          <button
                            onClick={() => onUpdateQuantity(item.product.id, item.quantity + 1, item.variante?.id)}
                            disabled={item.quantity >= maxStock}
                            className="p-0.5 hover:text-sky-600 disabled:opacity-35 disabled:cursor-not-allowed text-slate-400 transition-colors"
                          >
                            <Plus size={11} />
                          </button>
                        </div>

                        <div className="text-right">
                          <span className="font-extrabold text-slate-900 text-xs block">
                            {fmtPrice(getItemPrice(item) * item.quantity)}
                          </span>
                          <span className="text-[9.5px] text-slate-400 block">
                            Sub: {fmtPrice(getItemSubtotal(item) * item.quantity)} + IVA: {fmtPrice(getItemImpuesto(item) * item.quantity)}
                          </span>
                        </div>
                      </div>
                    </div>

                    <button
                      onClick={() => onRemoveItem(item.product.id, item.variante?.id)}
                      className="absolute top-2.5 right-2.5 p-1 text-slate-400 hover:text-rose-600 rounded-lg transition-colors"
                      title="Eliminar"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                )
              })
            )}

            {items.length > 0 && remainingForLocalShipping > 0 && catalog && onAddProduct && (
              <div className="pt-1">
                <FreeShippingUpsell
                  subtotal={subtotal}
                  isLocal={true}
                  catalog={catalog}
                  cartProductIds={items.map((i) => i.product.id)}
                  onAddProduct={onAddProduct}
                  hideProgressBar
                />
              </div>
            )}
          </div>

          {/* Footer Subtotal, Impuesto & Checkouts */}
          {items.length > 0 && (
            <div className="border-t border-slate-100 p-4 sm:p-5 bg-slate-50/70 space-y-3">
              <div className="space-y-1.5 text-xs">
                <div className="flex items-center justify-between text-slate-500">
                  <span>Subtotal productos:</span>
                  <span className="font-bold text-slate-800">{fmtPrice(baseSubtotal)}</span>
                </div>
                <div className="flex items-center justify-between text-slate-500">
                  <span>Impuesto (IVA):</span>
                  <span className="font-bold text-slate-800">{fmtPrice(totalImpuesto)}</span>
                </div>
                <div className="flex items-center justify-between text-slate-500">
                  <span className="flex items-center gap-1">
                    <Truck size={12} className="text-sky-600" />
                    <span>Envío estimado:</span>
                  </span>
                  <span className={subtotal >= FREE_SHIPPING_LOCAL ? "font-bold text-emerald-600" : "font-semibold text-slate-800"}>
                    {subtotal >= FREE_SHIPPING_LOCAL ? "¡Gratis! 🎉" : fmtPrice(8000)}
                  </span>
                </div>
                <div className="flex items-center justify-between pt-1.5 border-t border-slate-200">
                  <span className="text-slate-800 font-extrabold text-xs">Total estimado (con IVA):</span>
                  <span className="font-black text-slate-900 text-base">
                    {fmtPrice(subtotal + (subtotal >= FREE_SHIPPING_LOCAL ? 0 : 8000))}
                  </span>
                </div>
              </div>

              {/* BNPL Credit Reminder */}
              <div className="p-2.5 bg-gradient-to-r from-blue-50/60 via-white to-emerald-50/60 rounded-xl border border-slate-200/80 flex items-center justify-between gap-2 text-[11px] shadow-2xs">
                <div className="flex items-center gap-2 text-slate-700">
                  <div className="flex items-center gap-1">
                    <img src="/logo-addi.webp" alt="Addi" className="w-4 h-4 rounded-full object-contain" />
                    <img src="/logo-sistecredito.webp" alt="Sistecrédito" className="h-2.5 max-w-[50px] object-contain" />
                  </div>
                  <span>Paga a cuotas sin tarjeta</span>
                </div>
                <span className="text-[10px] font-extrabold text-[#4766fc] bg-blue-50 border border-blue-100 px-2 py-0.5 rounded-md">
                  Aprobación en 3 min
                </span>
              </div>

              {/* Action Buttons */}
              <div className="space-y-2">
                <button
                  onClick={onCheckout}
                  className="w-full py-3 bg-slate-900 hover:bg-slate-800 text-white rounded-xl font-bold text-xs uppercase tracking-wider transition-all shadow-sm flex items-center justify-center gap-2 active:scale-95"
                >
                  <span>Finalizar Pedido</span>
                  <ArrowRight size={14} />
                </button>

                <button
                  onClick={handleWhatsAppOrder}
                  className="w-full py-2.5 bg-emerald-500 hover:bg-emerald-600 text-white rounded-xl font-bold text-xs transition-all shadow-sm flex items-center justify-center gap-2 active:scale-95"
                >
                  <WhatsAppIcon size={17} />
                  <span>Pedir Directo por WhatsApp</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
