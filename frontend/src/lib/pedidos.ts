/**
 * Utilidades y metadatos compartidos para visualizar pedidos Web y pedidos ERP.
 */

export const PEDIDO_ESTADO_META: Record<string, { label: string; badgeClass: string }> = {
  PENDIENTE: {
    label: 'Pendiente',
    badgeClass: 'bg-amber-50 text-amber-700 border-amber-200',
  },
  BORRADOR: {
    label: 'Borrador',
    badgeClass: 'bg-slate-100 text-slate-600 border-slate-200',
  },
  APROBADO: {
    label: 'Aprobado',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  DESPACHADO: {
    label: 'Despachado',
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
  },
  ENTREGADO: {
    label: 'Entregado',
    badgeClass: 'bg-teal-50 text-teal-700 border-teal-200',
  },
  FACTURADO: {
    label: 'Facturado',
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  },
  ANULADO: {
    label: 'Anulado',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
  },
}

export const PEDIDO_ESTADOS_EDITABLES = ['PENDIENTE', 'APROBADO', 'DESPACHADO', 'ENTREGADO', 'ANULADO'] as const

export function getPagoMeta(condicionesPago?: string | null): { label: string; badgeClass: string } {
  const code = String(condicionesPago ?? '').trim().toUpperCase()
  switch (code) {
    case 'MERCADOPAGO_APROBADO':
      return {
        label: 'Pagado Mercado Pago',
        badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200',
      }
    case 'MERCADOPAGO_PENDIENTE':
      return {
        label: 'Mercado Pago (pendiente)',
        badgeClass: 'bg-amber-100 text-amber-800 border-amber-200',
      }
    case 'MERCADOPAGO_RECHAZADO':
      return {
        label: 'MP Rechazado',
        badgeClass: 'bg-rose-100 text-rose-800 border-rose-200',
      }
    case 'CONTRA_ENTREGA':
      return {
        label: 'Contra Entrega',
        badgeClass: 'bg-sky-100 text-sky-800 border-sky-200',
      }
    case 'CREDITO_PENDIENTE':
      return {
        label: 'Crédito (Addi / Sistecrédito)',
        badgeClass: 'bg-indigo-100 text-indigo-800 border-indigo-200',
      }
    case 'ANTICIPADO':
      return {
        label: 'Transferencia',
        badgeClass: 'bg-violet-100 text-violet-800 border-violet-200',
      }
    default:
      return {
        label: condicionesPago ? String(condicionesPago) : 'Por definir',
        badgeClass: 'bg-slate-100 text-slate-600 border-slate-200',
      }
  }
}

export function isPedidoWeb(pedido: { numero?: string | null; usuarioId?: number | null }): boolean {
  return String(pedido.numero ?? '').startsWith('PED-') || pedido.usuarioId == null
}

/**
 * Normaliza un número telefónico colombiano para abrir chat en WhatsApp.
 */
export function buildPedidoWhatsAppUrl(params: {
  telefono?: string | null
  nombreCliente?: string | null
  nombreTienda?: string | null
  numeroPedido?: string | null
}): string | null {
  const digits = String(params.telefono ?? '').replace(/\D/g, '')
  if (digits.length < 7) return null

  const normalized = digits.length === 10 ? `57${digits}` : digits
  const nombre = (params.nombreCliente || 'Cliente').trim()
  const tienda = (params.nombreTienda || 'nuestra tienda').trim()
  const numero = params.numeroPedido ? `#${params.numeroPedido}` : ''
  const texto = `Hola ${nombre}, te escribimos de ${tienda} respecto a tu pedido ${numero}.`

  return `https://wa.me/${normalized}?text=${encodeURIComponent(texto)}`
}
