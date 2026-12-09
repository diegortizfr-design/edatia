// Analítica de la tienda: Google Analytics 4 (opcional) + contador propio en el backend de Edatia.
// Solo datos anónimos: no se envía nombre, teléfono, dirección ni ningún dato personal.

import { getActiveReferralCode } from './referral'

declare global {
  interface Window {
    dataLayer: unknown[]
    gtag?: (...args: unknown[]) => void
    fbq?: (...args: unknown[]) => void
  }
}

type TipoEvento =
  | 'VISITA'
  | 'VISITA_ALIADOS'
  | 'VER_PRODUCTO'
  | 'AGREGAR_CARRITO'
  | 'INICIO_CHECKOUT'
  | 'CONTACTO_WHATSAPP'

export interface AnalyticsCartItem {
  id: number
  sku?: string
  quantity: number
  price: number
}

const normalizeContentId = (id: number, sku?: string): string => (sku && sku.trim()) || String(id)

const buildFbItemsPayload = (items?: AnalyticsCartItem[]) => {
  if (!items?.length) return {}
  const contentIds: string[] = []
  const contents: Array<{ id: string; quantity: number; item_price: number }> = []
  let numItems = 0
  for (const item of items) {
    const cid = normalizeContentId(item.id, item.sku)
    contentIds.push(cid)
    contents.push({ id: cid, quantity: item.quantity, item_price: item.price })
    numItems += item.quantity
  }
  return {
    content_type: 'product',
    content_ids: contentIds,
    contents,
    num_items: numItems,
  }
}

// El ID de GA4 (G-XXXXXXXXXX) se define en el build: VITE_GA_MEASUREMENT_ID. Si no existe, GA4 queda desactivado.
const GA_ID = (import.meta.env.VITE_GA_MEASUREMENT_ID as string | undefined) || ''
const GA_ID_VALIDO = /^G-[A-Z0-9]{6,12}$/.test(GA_ID)

const VISITOR_KEY = 'bw_visitor_id'
const ALIADO_TOKEN_KEY = 'bw_aliado_token_v1'
const CODIGO_ALIADO_REGEX = /^[A-Z0-9_-]{3,32}$/

const isRutaAliados = (): boolean => {
  try {
    const p = window.location.pathname.replace(/\/+$/, '')
    return p === '/aliados' || p === '/vendedores'
  } catch {
    return false
  }
}

const isAliadoLogueado = (): boolean => {
  try {
    return Boolean(localStorage.getItem(ALIADO_TOKEN_KEY))
  } catch {
    return false
  }
}

const getCodigoAliadoActivo = (): string | null => {
  try {
    const params = new URLSearchParams(window.location.search)
    const raw = (params.get('ref') || params.get('aliado') || '').trim().toUpperCase()
    if (CODIGO_ALIADO_REGEX.test(raw)) return raw
  } catch {
    /* ignore query parsing */
  }
  return getActiveReferralCode()
}

// ID anónimo aleatorio (no es un token de autenticación, no da acceso a nada).
const getVisitorId = (): string => {
  try {
    let id = localStorage.getItem(VISITOR_KEY)
    if (!id || !/^[A-Za-z0-9-]{8,64}$/.test(id)) {
      id = crypto.randomUUID()
      localStorage.setItem(VISITOR_KEY, id)
    }
    return id
  } catch {
    return crypto.randomUUID()
  }
}

const getDispositivo = (): 'MOVIL' | 'TABLET' | 'ESCRITORIO' => {
  const w = window.innerWidth
  if (w < 768) return 'MOVIL'
  if (w < 1024) return 'TABLET'
  return 'ESCRITORIO'
}

// Origen del tráfico: ?utm_source= > ?fbclid= > referrer > navegador in-app > ?ref= > sessionStorage > directo
const ORIGEN_SESION_KEY = 'bw_origen_sesion'

const CANAL_CANONICO_MAP: Record<string, string> = {
  fb: 'meta_ads',
  meta: 'meta_ads',
  meta_ads: 'meta_ads',
  facebook: 'facebook',
  'facebook.com': 'facebook',
  'm.facebook.com': 'facebook',
  'l.facebook.com': 'facebook',
  'lm.facebook.com': 'facebook',
  'fb.com': 'facebook',
  ig: 'instagram',
  instagram: 'instagram',
  'instagram.com': 'instagram',
  'l.instagram.com': 'instagram',
  wa: 'whatsapp',
  whatsapp: 'whatsapp',
  'wa.me': 'whatsapp',
  'api.whatsapp.com': 'whatsapp',
  'l.wl.co': 'whatsapp',
  tiktok: 'tiktok',
  'tiktok.com': 'tiktok',
  'vm.tiktok.com': 'tiktok',
  google: 'google',
  'google.com': 'google',
  'google.com.co': 'google',
}

const normalizarCanal = (raw: string): string => {
  const clean = raw.toLowerCase().replace(/[^a-z0-9._-]/g, '').slice(0, 60)
  if (!clean) return 'directo'
  return CANAL_CANONICO_MAP[clean] || clean
}

const detectarOrigenActual = (codigoAliado?: string | null): string => {
  try {
    const params = new URLSearchParams(window.location.search)
    const utm = params.get('utm_source')
    if (utm) return normalizarCanal(utm)

    const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : ''
    const refLower = (document.referrer || '').toLowerCase()

    if (params.get('fbclid')) return 'meta_ads'

    if (document.referrer) {
      const host = new URL(document.referrer).hostname.replace(/^www\./, '')
      if (host && host !== window.location.hostname.replace(/^www\./, '')) {
        return normalizarCanal(host)
      }
    }

    if (/Instagram/i.test(ua)) return 'instagram'
    if (/FBAN|FBAV|FB_IAB/i.test(ua)) return 'facebook'
  } catch {
    /* referrer o query inválidos: continuar con respaldo */
  }

  if (codigoAliado) return 'aliados'
  return 'directo'
}

const getOrigen = (codigoAliado?: string | null): string => {
  const detectado = detectarOrigenActual(codigoAliado)
  if (detectado !== 'directo') {
    try {
      sessionStorage.setItem(ORIGEN_SESION_KEY, detectado)
    } catch {
      /* sin sessionStorage */
    }
    return detectado
  }

  try {
    const guardado = sessionStorage.getItem(ORIGEN_SESION_KEY)
    if (guardado) return normalizarCanal(guardado)
  } catch {
    /* sin sessionStorage */
  }
  return 'directo'
}

let apiBase = ''
let storeSlug = ''

const enviarEventoPropio = (tipo: TipoEvento, productoId?: number) => {
  if (!apiBase || !storeSlug) return
  // Evita contaminar métricas de la tienda con navegadores automatizados de pruebas
  if (typeof navigator !== 'undefined' && navigator.webdriver) return
  const codigoAliado = tipo === 'VISITA_ALIADOS' ? null : getCodigoAliadoActivo()
  fetch(`${apiBase}/public/tiendas/${encodeURIComponent(storeSlug)}/eventos`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      tipo,
      visitorId: getVisitorId(),
      productoId,
      origen: getOrigen(codigoAliado),
      dispositivo: getDispositivo(),
      codigoAliado: codigoAliado || undefined,
    }),
    keepalive: true,
  }).catch(() => {
    /* la analítica nunca debe afectar la experiencia de compra */
  })
}

const cargarGA4 = () => {
  if (!GA_ID_VALIDO || window.gtag) return
  window.dataLayer = window.dataLayer || []
  window.gtag = function gtag() {
    // eslint-disable-next-line prefer-rest-params
    window.dataLayer.push(arguments)
  }
  window.gtag('js', new Date())
  window.gtag('config', GA_ID, { anonymize_ip: true })
  const script = document.createElement('script')
  script.async = true
  script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(GA_ID)}`
  document.head.appendChild(script)
}

const enviarGA = (evento: string, params?: Record<string, unknown>) => {
  if (window.gtag) window.gtag('event', evento, params)
}

const enviarFB = (evento: string, params?: Record<string, unknown>, eventID?: string) => {
  try {
    if (typeof window !== 'undefined' && typeof window.fbq === 'function') {
      if (eventID) {
        window.fbq('track', evento, params || {}, { eventID })
      } else if (params) {
        window.fbq('track', evento, params)
      } else {
        window.fbq('track', evento)
      }
    }
  } catch {
    /* la analítica de Meta nunca debe interrumpir la navegación del usuario */
  }
}

const getCookieValue = (name: string): string | undefined => {
  try {
    if (typeof document === 'undefined' || !document.cookie) return undefined
    const prefix = `${name}=`
    const match = document.cookie
      .split(';')
      .map((c) => c.trim())
      .find((c) => c.startsWith(prefix))
    return match ? decodeURIComponent(match.slice(prefix.length)) : undefined
  } catch {
    return undefined
  }
}

export const getMetaTrackingContext = (): {
  fbp?: string
  fbc?: string
  eventSourceUrl?: string
} => {
  const fbp = getCookieValue('_fbp')
  let fbc = getCookieValue('_fbc')
  if (!fbc && typeof window !== 'undefined') {
    try {
      const fbclid = new URLSearchParams(window.location.search).get('fbclid')
      if (fbclid) {
        fbc = `fb.1.${Date.now()}.${fbclid}`
      }
    } catch {
      /* ignora query inválida */
    }
  }
  const eventSourceUrl = typeof window !== 'undefined' ? window.location.href : undefined
  return { fbp, fbc, eventSourceUrl }
}

export const analytics = {
  init(base: string, slug: string) {
    apiBase = base
    storeSlug = slug
    cargarGA4()
    if (isRutaAliados()) {
      this.registrarVisitaAliados()
    } else {
      this.registrarVisitaTienda()
    }
  },
  registrarVisitaTienda() {
    if (!apiBase || !storeSlug) return
    // Una sola visita por sesión de navegador (evita inflar el contador al recargar)
    try {
      if (sessionStorage.getItem('bw_visita_registrada')) return
      sessionStorage.setItem('bw_visita_registrada', '1')
    } catch {
      /* sin sessionStorage: se registra igualmente */
    }
    enviarEventoPropio('VISITA')
  },
  registrarVisitaAliados() {
    if (!apiBase || !storeSlug) return
    // Un aliado que ya inició sesión en su panel no infla la métrica de captación de /aliados
    if (isAliadoLogueado()) return
    try {
      if (sessionStorage.getItem('bw_visita_aliados_registrada')) return
      sessionStorage.setItem('bw_visita_aliados_registrada', '1')
    } catch {
      /* sin sessionStorage: se registra igualmente */
    }
    enviarEventoPropio('VISITA_ALIADOS')
  },
  verProducto(id: number, nombre: string, precio: number, sku?: string) {
    const cid = normalizeContentId(id, sku)
    enviarEventoPropio('VER_PRODUCTO', id)
    enviarGA('view_item', { currency: 'COP', value: precio, items: [{ item_id: cid, item_name: nombre, price: precio }] })
    enviarFB('ViewContent', {
      content_ids: [cid],
      content_name: nombre,
      content_type: 'product',
      value: precio,
      currency: 'COP',
    })
  },
  agregarCarrito(id: number, nombre: string, precio: number, cantidad: number, sku?: string) {
    const cid = normalizeContentId(id, sku)
    enviarEventoPropio('AGREGAR_CARRITO', id)
    enviarGA('add_to_cart', { currency: 'COP', value: precio * cantidad, items: [{ item_id: cid, item_name: nombre, price: precio, quantity: cantidad }] })
    enviarFB('AddToCart', {
      content_ids: [cid],
      contents: [{ id: cid, quantity: cantidad, item_price: precio }],
      num_items: cantidad,
      content_name: nombre,
      content_type: 'product',
      value: precio * cantidad,
      currency: 'COP',
    })
  },
  iniciarCheckout(valor: number, items?: AnalyticsCartItem[]) {
    enviarEventoPropio('INICIO_CHECKOUT')
    enviarGA('begin_checkout', { currency: 'COP', value: valor })
    enviarFB('InitiateCheckout', {
      ...buildFbItemsPayload(items),
      value: valor,
      currency: 'COP',
    })
  },
  agregarInfoPago(valor: number, items?: AnalyticsCartItem[]) {
    if (!valor || valor <= 0) return
    enviarGA('add_payment_info', { currency: 'COP', value: valor })
    enviarFB('AddPaymentInfo', {
      ...buildFbItemsPayload(items),
      value: valor,
      currency: 'COP',
    })
  },
  compra(valor: number, opts?: { orderId?: string; items?: AnalyticsCartItem[] }) {
    if (!valor || valor <= 0) return
    const orderId = opts?.orderId?.trim()
    if (orderId) {
      try {
        const key = `bw_purchase_tracked_${orderId}`
        if (sessionStorage.getItem(key)) return
        sessionStorage.setItem(key, '1')
      } catch {
        /* sin sessionStorage: se envía igualmente */
      }
    }
    const eventId = orderId ? `purchase_${orderId}` : `purchase_${Date.now()}`
    enviarGA('purchase', { currency: 'COP', value: valor, transaction_id: orderId || `bw-${Date.now()}` })
    enviarFB('Purchase', {
      ...buildFbItemsPayload(opts?.items),
      value: valor,
      currency: 'COP',
    }, eventId)
  },
  contactoWhatsApp(producto?: { id: number; sku?: string; nombre: string; precio: number; agotado?: boolean }) {
    enviarEventoPropio('CONTACTO_WHATSAPP', producto?.id)
    if (producto) {
      const cid = normalizeContentId(producto.id, producto.sku)
      enviarGA('generate_lead', {
        currency: 'COP',
        value: producto.precio,
        lead_source: producto.agotado ? 'whatsapp_agotado' : 'whatsapp_producto',
        items: [{ item_id: cid, item_name: producto.nombre, price: producto.precio }],
      })
      enviarFB('Contact', {
        content_ids: [cid],
        content_name: producto.nombre,
        content_type: 'product',
        value: producto.precio,
        currency: 'COP',
      })
      return
    }
    enviarGA('generate_lead', { lead_source: 'whatsapp_general' })
    enviarFB('Contact')
  },
  verVideo(id: number, nombre: string, plataforma: string, sku?: string) {
    const cid = normalizeContentId(id, sku)
    enviarEventoPropio('VER_PRODUCTO', id)
    enviarGA('view_video', { items: [{ item_id: cid, item_name: nombre, video_platform: plataforma }] })
    enviarFB('ViewContent', {
      content_ids: [cid],
      content_name: `${nombre} (Video ${plataforma})`,
      content_type: 'product',
    })
  },
}
