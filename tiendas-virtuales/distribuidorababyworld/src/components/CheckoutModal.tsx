import React, { useState, useEffect, useMemo, useRef } from 'react'
import { 
  X, CheckCircle, Truck, ShieldCheck,
  ArrowRight, CreditCard, Smartphone, Banknote, Copy, Check, Info, Clock,
  RefreshCw, Edit3, QrCode, Download, KeyRound, Sparkles, MapPin, Search
} from 'lucide-react'
import { WhatsAppIcon } from './WhatsAppIcon'
import { FreeShippingUpsell } from './FreeShippingUpsell'
import { Product, ProductVariant } from '../data/productos'
import { getActiveReferralCode } from '../lib/referral'
import { analytics, getMetaTrackingContext } from '../lib/analytics'
import { loadCheckoutCustomer, saveCheckoutCustomer, type StoredCheckoutCustomer } from '../lib/cartStorage'

interface CartItem {
  product: Product
  quantity: number
  variante?: ProductVariant
}

interface CheckoutModalProps {
  isOpen: boolean
  onClose: () => void
  cartItems: CartItem[]
  onSuccess: () => void
  API_BASE: string
  storeSlug: string
  catalog?: Product[]
  onAddProduct?: (product: Product) => void
}

type PaymentMethodType = 'contra_entrega' | 'transferencia' | 'mercadopago' | 'credito'
type WalletType = 'Nequi' | 'Daviplata' | 'Bancolombia'

const normalizeText = (str: string): string =>
  str.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim()

const isChristmasCutoffActive = (): boolean => {
  return Date.now() <= new Date('2026-12-24T23:59:59-05:00').getTime()
}

const isLocalCoverage = (ciudad: string): boolean => {
  if (!ciudad) return false
  const clean = normalizeText(ciudad)
  const LOCAL_KEYS = [
    'cali',
    'candelaria',
    'poblado campestre',
    'ciudad del campo',
    'palmira',
    'jamundi',
    'yumbo',
    'buga',
    'tulua',
    'pradera',
    'florida',
    'el cerrito',
    'ginebra',
    'guacari',
    'rozo',
    'villagorgona',
    'juanchito',
    'san pedro',
    'andalucia',
    'bugalagrande',
  ]
  return LOCAL_KEYS.some((k) => {
    const escaped = k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    return new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`).test(clean)
  })
}

interface CityGroup {
  region: string
  cities: string[]
}

interface CityOption {
  name: string
  region: string
  isLocal: boolean
  nameKey: string
  searchKey: string
}

const CIUDADES_VALLE_LOCAL: string[] = [
  'Cali',
  'Candelaria',
  'Poblado Campestre',
  'Ciudad del Campo',
  'Palmira',
  'Yumbo',
  'Jamundí',
  'Buga (Guadalajara de Buga)',
  'Tuluá',
  'Pradera',
  'Florida',
  'El Cerrito',
  'Ginebra',
  'Guacarí',
]

const QUICK_CITIES: string[] = [
  'Cali',
  'Palmira',
  'Candelaria',
  'Jamundí',
  'Yumbo',
  'Bogotá D.C.',
  'Medellín',
]

const CIUDADES_NACIONALES: CityGroup[] = [
  {
    region: 'Bogotá y Cundinamarca',
    cities: ['Bogotá D.C.', 'Soacha', 'Chía', 'Zipaquirá', 'Mosquera', 'Madrid', 'Funza', 'Facatativá', 'Fusagasugá', 'Girardot'],
  },
  {
    region: 'Antioquia',
    cities: ['Medellín', 'Bello', 'Itagüí', 'Envigado', 'Rionegro', 'Sabaneta', 'Apartadó', 'Copacabana', 'La Estrella'],
  },
  {
    region: 'Valle del Cauca (Otras ciudades)',
    cities: ['Cartago', 'Buenaventura', 'Zarzal', 'Roldanillo', 'Sevilla', 'Caicedonia'],
  },
  {
    region: 'Eje Cafetero',
    cities: ['Pereira', 'Manizales', 'Armenia', 'Dosquebradas', 'Santa Rosa de Cabal', 'Calarcá', 'Chinchiná', 'La Virginia'],
  },
  {
    region: 'Santander y Norte de Santander',
    cities: ['Bucaramanga', 'Floridablanca', 'Girón', 'Piedecuesta', 'Cúcuta', 'Barrancabermeja', 'Ocaña', 'Pamplona', 'Villa del Rosario', 'Los Patios'],
  },
  {
    region: 'Costa Caribe',
    cities: ['Barranquilla', 'Soledad', 'Cartagena', 'Santa Marta', 'Valledupar', 'Montería', 'Sincelejo', 'Riohacha', 'Malambo', 'Turbaco', 'Magangué', 'Aguachica'],
  },
  {
    region: 'Suroccidente (Cauca y Nariño)',
    cities: ['Pasto', 'Popayán', 'Ipiales', 'Santander de Quilichao', 'Tumaco', 'Piendamó', 'Puerto Asís'],
  },
  {
    region: 'Tolima y Huila',
    cities: ['Ibagué', 'Neiva', 'Espinal', 'Pitalito', 'Melgar', 'Garzón', 'Mariquita', 'Honda'],
  },
  {
    region: 'Boyacá',
    cities: ['Tunja', 'Duitama', 'Sogamoso', 'Chiquinquirá', 'Paipa'],
  },
  {
    region: 'Llanos y Orinoquía / Amazonía',
    cities: ['Villavicencio', 'Yopal', 'Florencia', 'Acacías', 'Granada', 'Arauca', 'San José del Guaviare', 'Mocoa'],
  },
]

const ALL_CITY_OPTIONS: CityOption[] = [
  ...CIUDADES_VALLE_LOCAL.map((name) => ({
    name,
    region: 'Valle del Cauca · Cobertura Local',
    isLocal: true,
    nameKey: normalizeText(name),
    searchKey: normalizeText(`${name} Valle del Cauca`),
  })),
  ...CIUDADES_NACIONALES.flatMap((group) =>
    group.cities.map((name) => ({
      name,
      region: group.region,
      isLocal: false,
      nameKey: normalizeText(name),
      searchKey: normalizeText(`${name} ${group.region}`),
    }))
  ),
]

const DEFAULT_CITY_SUGGESTIONS: CityOption[] = [
  ...ALL_CITY_OPTIONS.filter((c) => c.isLocal),
  ...['Bogotá D.C.', 'Medellín', 'Barranquilla', 'Pereira', 'Manizales', 'Bucaramanga']
    .map((name) => ALL_CITY_OPTIONS.find((c) => c.name === name))
    .filter((c): c is CityOption => Boolean(c)),
]

function resolveInitialCity(saved: Partial<StoredCheckoutCustomer> | null): string {
  if (!saved) return ''
  if (saved.ciudad && saved.ciudad.trim().length > 0) {
    return saved.ciudad.trim()
  }
  const hasSavedContact = Boolean(
    saved.nombre?.trim() || saved.telefono?.trim() || saved.direccion?.trim()
  )
  if (!hasSavedContact) return ''
  if (saved.selectedCityZone === 'OTRA') {
    if (saved.nationalCity === 'OTRO_MUNICIPIO') {
      return saved.customCity?.trim() || ''
    }
    return saved.nationalCity?.trim() || ''
  }
  return saved.selectedCityZone?.trim() || ''
}

export function CheckoutModal({
  isOpen,
  onClose,
  cartItems,
  onSuccess,
  API_BASE,
  storeSlug,
  catalog,
  onAddProduct,
}: CheckoutModalProps) {
  const initialCustomer = useMemo(() => loadCheckoutCustomer(storeSlug), [storeSlug])
  const [cityInput, setCityInput] = useState<string>(() => resolveInitialCity(initialCustomer))
  const [isCityDropdownOpen, setIsCityDropdownOpen] = useState(false)
  const cityComboboxRef = useRef<HTMLDivElement | null>(null)
  const cityInputRef = useRef<HTMLInputElement | null>(null)
  const [formData, setFormData] = useState({
    nombre: initialCustomer?.nombre || '',
    telefono: initialCustomer?.telefono || '',
    direccion: initialCustomer?.direccion || '',
    barrio: initialCustomer?.barrio || '',
    notas: '',
  })
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethodType>('contra_entrega')
  const [creditoProvider, setCreditoProvider] = useState<'addi' | 'sistecredito'>('addi')
  const [cedulaCredito, setCedulaCredito] = useState('')
  const [selectedWallet, setSelectedWallet] = useState<WalletType>('Nequi')
  const [transferView, setTransferView] = useState<'qr' | 'llave'>('qr')
  const [copiedKey, setCopiedKey] = useState<string | null>(null)
  const [isSuccess, setIsSuccess] = useState(false)
  const [orderNumber, setOrderNumber] = useState('')
  const [orderId, setOrderId] = useState<number | null>(null)
  const [savedCartItems, setSavedCartItems] = useState<CartItem[]>([])
  const [savedItemsCount, setSavedItemsCount] = useState<number>(0)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isSwitchingMethod, setIsSwitchingMethod] = useState(false)
  const [checkoutUrl, setCheckoutUrl] = useState<string | null>(null)
  const [serverSubtotal, setServerSubtotal] = useState<number | null>(null)
  const [serverImpuesto, setServerImpuesto] = useState<number | null>(null)
  const [serverEnvio, setServerEnvio] = useState<number | null>(null)
  const [serverTotal, setServerTotal] = useState<number | null>(null)
  const [submitError, setSubmitError] = useState('')
  const lastCapturedSigRef = useRef<string>('')
  const captureTimerRef = useRef<number | null>(null)
  const captureAbortRef = useRef<AbortController | null>(null)
  const isSubmittingRef = useRef(false)
  const isSuccessRef = useRef(false)

  useEffect(() => {
    isSuccessRef.current = isSuccess
  }, [isSuccess])

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        cityComboboxRef.current &&
        !cityComboboxRef.current.contains(event.target as Node)
      ) {
        setIsCityDropdownOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  useEffect(() => {
    saveCheckoutCustomer(storeSlug, {
      nombre: formData.nombre,
      telefono: formData.telefono,
      direccion: formData.direccion,
      barrio: formData.barrio,
      ciudad: cityInput.trim(),
    })
  }, [
    storeSlug,
    formData.nombre,
    formData.telefono,
    formData.direccion,
    formData.barrio,
    cityInput,
  ])

  useEffect(() => {
    if (!isOpen || isSuccess || isSubmitting || cartItems.length === 0) return
    const phoneDigits = formData.telefono.replace(/\D/g, '')
    if (phoneDigits.length < 10 || phoneDigits.length > 15) return

    const ciudadActual = cityInput.trim() || undefined

    let visitorId = ''
    try {
      visitorId = window.localStorage.getItem('bw_visitor_id') || ''
    } catch {
      visitorId = ''
    }

    const mappedItems = cartItems.map((item) => ({
      productoId: item.product.id,
      varianteId: item.variante?.id,
      nombre: item.product.nombre,
      varianteNombre: item.variante?.nombre,
      cantidad: item.quantity,
      precioUnitario:
        item.variante && typeof item.variante.precio === 'number' && item.variante.precio > 0
          ? item.variante.precio
          : item.product.precio,
    }))

    const metaCtx = getMetaTrackingContext()
    const capturePayload = {
      visitorId: visitorId || undefined,
      nombre: formData.nombre.trim() || undefined,
      telefono: formData.telefono.trim(),
      ciudad: ciudadActual,
      barrio: formData.barrio.trim() || undefined,
      direccion: formData.direccion.trim() || undefined,
      codigoAliado: getActiveReferralCode() || undefined,
      fbp: metaCtx.fbp || undefined,
      fbc: metaCtx.fbc || undefined,
      items: mappedItems,
    }

    const signature = JSON.stringify(capturePayload)
    if (signature === lastCapturedSigRef.current) return

    captureTimerRef.current = window.setTimeout(() => {
      captureTimerRef.current = null
      if (isSubmittingRef.current || isSuccessRef.current) return
      lastCapturedSigRef.current = signature
      const controller = new AbortController()
      captureAbortRef.current = controller
      fetch(`${API_BASE}/public/tiendas/${storeSlug}/carritos-abandonados`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(capturePayload),
        signal: controller.signal,
      }).catch(() => {
        // Captura silenciosa: no interrumpe al comprador
      })
    }, 2500)

    return () => {
      if (captureTimerRef.current !== null) {
        window.clearTimeout(captureTimerRef.current)
        captureTimerRef.current = null
      }
    }
  }, [
    isOpen,
    isSuccess,
    isSubmitting,
    cartItems,
    API_BASE,
    storeSlug,
    formData.nombre,
    formData.telefono,
    formData.barrio,
    formData.direccion,
    cityInput,
  ])

  const filteredCities = useMemo(() => {
    const q = normalizeText(cityInput)
    if (!q) return DEFAULT_CITY_SUGGESTIONS
    return ALL_CITY_OPTIONS
      .filter((opt) => opt.searchKey.includes(q))
      .sort((a, b) => {
        const aStarts = a.nameKey.startsWith(q) ? 0 : 1
        const bStarts = b.nameKey.startsWith(q) ? 0 : 1
        if (aStarts !== bStarts) return aStarts - bStarts
        if (a.isLocal !== b.isLocal) return a.isLocal ? -1 : 1
        return a.name.localeCompare(b.name, 'es')
      })
      .slice(0, 12)
  }, [cityInput])

  if (!isOpen) return null

  const trimmedCity = cityInput.trim()
  const hasCity = trimmedCity.length >= 2
  const effectiveCity = trimmedCity
  const isLocal = hasCity ? isLocalCoverage(effectiveCity) : false
  const showChristmasCutoff = isChristmasCutoffActive()
  const exactCityMatch = filteredCities.some((c) => c.nameKey === normalizeText(cityInput))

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

  const itemsCount = cartItems.reduce((sum, item) => sum + item.quantity, 0)
  const productosSubtotal = cartItems.reduce((sum, item) => sum + getItemSubtotal(item) * item.quantity, 0)
  const productosImpuesto = cartItems.reduce((sum, item) => sum + getItemImpuesto(item) * item.quantity, 0)
  const subtotal = cartItems.reduce((sum, item) => sum + getItemPrice(item) * item.quantity, 0)
  const isFreeNational = hasCity && !isLocal && subtotal >= 300000
  const shipping = hasCity && isLocal ? (subtotal >= 150000 ? 0 : 8000) : 0
  const total = subtotal + shipping
  const upsellIsLocal = hasCity ? isLocal : true
  const showFreeShippingUpsell = upsellIsLocal ? subtotal < 150000 : !isFreeNational

  // Congelamos datos para la vista de éxito
  const activeCartItems = savedCartItems.length > 0 ? savedCartItems : cartItems
  const displayItemsCount = savedItemsCount > 0 ? savedItemsCount : itemsCount
  const finalSubtotal = serverSubtotal ?? productosSubtotal
  const finalImpuesto = serverImpuesto ?? productosImpuesto
  const finalEnvio = serverEnvio ?? shipping
  const finalTotal = serverTotal ?? total

  // Solo se permite redirigir a dominios oficiales de Mercado Pago
  const isSafeMpUrl = (url: string) => {
    try {
      const u = new URL(url)
      return u.protocol === 'https:' && /(^|\.)mercadopago\.com(\.co)?$/.test(u.hostname)
    } catch {
      return false
    }
  }

  const handlePayWithMercadoPago = () => {
    if (!checkoutUrl || !isSafeMpUrl(checkoutUrl)) return
    window.location.href = checkoutUrl
  }

  const fmtPrice = (val: number) => {
    return new Intl.NumberFormat('es-CO', {
      style: 'currency', currency: 'COP', maximumFractionDigits: 0,
    }).format(val)
  }

  const handleCopy = (text: string, keyId: string) => {
    if (navigator?.clipboard?.writeText) {
      navigator.clipboard.writeText(text)
      setCopiedKey(keyId)
      setTimeout(() => setCopiedKey(null), 2500)
    }
  }

  const getPaymentMethodLabel = (method = paymentMethod, _wallet?: WalletType) => {
    if (method === 'contra_entrega') return 'Contra Entrega (Efectivo)'
    if (method === 'transferencia') return 'Transferencia (Bre-B / QR / Llave @eip656)'
    if (method === 'credito') return `Crédito ${creditoProvider === 'addi' ? 'Addi' : 'Sistecrédito'}${cedulaCredito.trim() ? ` (CC: ${cedulaCredito.trim()})` : ''}`
    return 'Mercado Pago (PSE / Tarjeta / Efecty)'
  }

  const handleSwitchPaymentMethod = async (newMethod: PaymentMethodType) => {
    if (newMethod === paymentMethod) return
    setPaymentMethod(newMethod)

    if (orderId) {
      try {
        setIsSwitchingMethod(true)
        const res = await fetch(`${API_BASE}/public/tiendas/${storeSlug}/pedidos/${orderId}/metodo-pago`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            metodoCodigo: newMethod,
            medioPago: getPaymentMethodLabel(newMethod, selectedWallet),
          }),
        })
        const data = await res.json().catch(() => ({}))
        if (data?.checkoutUrl && isSafeMpUrl(data.checkoutUrl)) {
          setCheckoutUrl(data.checkoutUrl)
        }
      } catch (err) {
        console.warn('No se pudo sincronizar el cambio de método de pago con el servidor', err)
      } finally {
        setIsSwitchingMethod(false)
      }
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (captureTimerRef.current !== null) {
      window.clearTimeout(captureTimerRef.current)
      captureTimerRef.current = null
    }
    if (captureAbortRef.current) {
      captureAbortRef.current.abort()
      captureAbortRef.current = null
    }
    isSubmittingRef.current = true
    setIsSubmitting(true)
    setSubmitError('')

    if (!effectiveCity || effectiveCity.length < 2) {
      setSubmitError('Por favor selecciona o escribe tu ciudad o municipio de entrega.')
      isSubmittingRef.current = false
      setIsSubmitting(false)
      cityInputRef.current?.focus()
      setIsCityDropdownOpen(true)
      return
    }

    const readableMethod = getPaymentMethodLabel()
    let visitorId = ''
    try {
      visitorId = window.localStorage.getItem('bw_visitor_id') || ''
    } catch {
      visitorId = ''
    }

    const payload = {
      orderId: orderId || undefined,
      visitorId: visitorId || undefined,
      refCodigo: getActiveReferralCode() || undefined,
      nombre: formData.nombre,
      email: `${formData.telefono}@cliente.babyworld.com`,
      telefono: formData.telefono,
      direccion: `${formData.direccion}, Barrio: ${formData.barrio || 'N/A'}, ${effectiveCity}. Notas: ${formData.notas || 'Ninguna'}`,
      ciudad: effectiveCity,
      medioPago: readableMethod,
      metodoPagoCodigo: paymentMethod,
      meta: getMetaTrackingContext(),
      items: (activeCartItems.length > 0 ? activeCartItems : cartItems).map(item => ({
        productoId: item.product.id,
        varianteId: item.variante?.id,
        nombre: item.variante ? `${item.product.nombre} · ${item.variante.nombre}` : item.product.nombre,
        precioUnitario: getItemPrice(item),
        cantidad: item.quantity,
      }))
    }

    setSubmitError('')
    try {
      const res = await fetch(`${API_BASE}/public/tiendas/${storeSlug}/pedidos`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setSubmitError(
          typeof data?.message === 'string'
            ? data.message
            : 'No pudimos registrar tu pedido. Intenta de nuevo o escríbenos por WhatsApp.'
        )
        return
      }
      const orderNum = data.numero
      setOrderNumber(orderNum)
      if (typeof data.orderId === 'number') setOrderId(data.orderId)
      setSavedItemsCount(itemsCount)
      setSavedCartItems([...cartItems])
      const appliedSubtotal = typeof data.subtotal === 'number' ? data.subtotal : productosSubtotal
      const appliedImpuesto = typeof data.impuesto === 'number' ? data.impuesto : productosImpuesto
      const appliedEnvio = typeof data.envio === 'number' ? data.envio : shipping
      const appliedTotal = typeof data.total === 'number' ? data.total : total
      if (typeof data.subtotal === 'number') setServerSubtotal(data.subtotal)
      if (typeof data.impuesto === 'number') setServerImpuesto(data.impuesto)
      if (typeof data.envio === 'number') setServerEnvio(data.envio)
      if (typeof data.total === 'number') setServerTotal(data.total)
      if (paymentMethod === 'mercadopago' && typeof data.checkoutUrl === 'string' && isSafeMpUrl(data.checkoutUrl)) {
        setCheckoutUrl(data.checkoutUrl)
      }
      const itemsPayload = cartItems.map(item => ({
        id: item.product.id,
        sku: item.product.sku,
        quantity: item.quantity,
        price: item.variante?.precio ?? item.product.precio,
      }))
      if (paymentMethod === 'mercadopago') {
        if (orderNum) {
          try {
            sessionStorage.setItem(
              `bw_mp_pending_purchase_${orderNum}`,
              JSON.stringify({ total: appliedTotal, items: itemsPayload }),
            )
          } catch {
            /* ignora error de sessionStorage */
          }
        }
        analytics.agregarInfoPago(appliedTotal, itemsPayload)
      } else {
        analytics.compra(appliedTotal, { orderId: orderNum, items: itemsPayload })
      }
      isSuccessRef.current = true
      setIsSuccess(true)
      onSuccess() // Vacía el carrito de compras

      // Si es Contra Entrega o Crédito Asistido, abrimos WhatsApp automáticamente de una vez
      if (paymentMethod === 'contra_entrega' || paymentMethod === 'credito') {
        const waUrl = buildWhatsAppUrl(
          orderNum,
          appliedSubtotal,
          appliedImpuesto,
          appliedEnvio,
          appliedTotal,
          paymentMethod,
          cartItems
        )
        try {
          window.open(waUrl, '_blank')
        } catch {
          window.location.href = waUrl
        }
      }
    } catch (err) {
      setSubmitError('Error de conexión. Revisa tu internet o escríbenos por WhatsApp.')
    } finally {
      isSubmittingRef.current = false
      setIsSubmitting(false)
    }
  }

  const buildWhatsAppUrl = (
    ordNum: string,
    subTot: number,
    taxVal: number,
    shipVal: number,
    totVal: number,
    method = paymentMethod,
    items = (activeCartItems.length > 0 ? activeCartItems : cartItems)
  ) => {
    const refCode = getActiveReferralCode()
    let msg = `*PEDIDO BABY-WORLD - ORDEN #${ordNum}*\n\n`
    if (refCode) msg += `*Código Aliado:* ${refCode}\n`
    msg += `*Cliente:* ${formData.nombre}\n`
    msg += `*Teléfono:* ${formData.telefono}\n`
    msg += `*Dirección:* ${formData.direccion}, ${effectiveCity}\n`
    msg += `*Método de Pago:* ${getPaymentMethodLabel(method)}\n\n`
    msg += `*Productos:*\n`
    items.forEach(i => {
      const varSuffix = i.variante ? ` [${i.variante.nombre}]` : ''
      msg += `• ${i.quantity}x ${i.product.nombre}${varSuffix} (${fmtPrice(getItemPrice(i) * i.quantity)})\n`
    })
    msg += `\n*Subtotal:* ${fmtPrice(subTot)}`
    msg += `\n*Impuesto (IVA):* ${fmtPrice(taxVal)}`
    if (isLocal) {
      msg += `\n*Envío:* ${shipVal === 0 ? 'Gratis (Domicilio Regional)' : `${fmtPrice(shipVal)} (Domicilio Regional)`}`
    } else if (subTot + taxVal >= 300000) {
      msg += `\n*Envío:* ¡Gratis! (Envío Nacional por compra ≥ $300.000)`
    } else {
      msg += `\n*Envío:* Flete al Cobro por Transportadora (lo pagas al recibir)`
    }
    msg += `\n*Total:* ${fmtPrice(totVal)}`

    if (method === 'transferencia') {
      if (isLocal) {
        msg += `\n\n*Nota:* Voy a transferir mediante *Bre-B (Llave: @eip656 / QR)*. Adjunto comprobante a continuación.`
      } else {
        msg += `\n\n*Despacho Nacional:* Voy a transferir mediante *Bre-B (Llave: @eip656 / QR)*. Por favor compártanme la guía de la transportadora cuando el pedido sea despachado.`
      }
    } else if (method === 'mercadopago') {
      msg += `\n\n*Nota:* Seleccioné pago online con Mercado Pago para la orden #${ordNum}.`
    } else if (method === 'credito') {
      msg += `\n\n*Financiación a Crédito con ${creditoProvider === 'addi' ? 'Addi' : 'Sistecrédito'}:*\n`
      if (cedulaCredito.trim()) msg += `*Cédula del titular:* ${cedulaCredito.trim()}\n`
      msg += `Solicito el enlace de pago oficial de ${creditoProvider === 'addi' ? 'Addi' : 'Sistecrédito'} para confirmar mi crédito y procesar la orden #${ordNum}. ¡Muchas gracias!`
    } else if (isLocal) {
      msg += `\n\n*Nota:* Pagaré contra entrega en efectivo al recibir en mi dirección.`
    } else {
      msg += `\n\n*Nota:* Pagaré contra entrega en efectivo directamente a la transportadora al recibir en mi dirección.`
    }

    return `https://api.whatsapp.com/send?phone=573136546975&text=${encodeURIComponent(msg)}`
  }

  const handleFinish = () => {
    setOrderId(null)
    setOrderNumber('')
    setSavedCartItems([])
    setSavedItemsCount(0)
    setServerSubtotal(null)
    setServerImpuesto(null)
    setServerEnvio(null)
    setServerTotal(null)
    setIsSuccess(false)
    onClose()
  }

  const handleClose = () => {
    setOrderId(null)
    setOrderNumber('')
    setSavedCartItems([])
    setSavedItemsCount(0)
    setServerSubtotal(null)
    setServerImpuesto(null)
    setServerEnvio(null)
    setServerTotal(null)
    setIsSuccess(false)
    onClose()
  }

  const handleSendWhatsAppConfirmation = () => {
    const waUrl = buildWhatsAppUrl(
      orderNumber,
      finalSubtotal,
      finalImpuesto,
      finalEnvio,
      finalTotal,
      paymentMethod,
      activeCartItems
    )
    window.open(waUrl, '_blank')
  }

  const handleQuickWhatsAppRescue = () => {
    const items = activeCartItems.length > 0 ? activeCartItems : cartItems
    const refCode = getActiveReferralCode()
    let msg = `¡Hola Baby-World! Quiero pedir este carrito por WhatsApp:\n\n`
    if (refCode) msg += `[Ref: ${refCode}]\n`
    items.forEach(i => {
      const varSuffix = i.variante ? ` [${i.variante.nombre}]` : ''
      msg += `• ${i.quantity}x ${i.product.nombre}${varSuffix} (${fmtPrice(getItemPrice(i) * i.quantity)})\n`
    })
    if (effectiveCity) msg += `\n*Ciudad:* ${effectiveCity}`
    if (formData.nombre.trim()) msg += `\n*Nombre:* ${formData.nombre.trim()}`
    if (formData.direccion.trim()) msg += `\n*Dirección:* ${formData.direccion.trim()}`
    msg += `\n*Subtotal productos:* ${fmtPrice(subtotal)}`
    msg += `\n\n¿Me ayudan a confirmar mi pedido?`

    const firstItem = items[0]
    if (firstItem) {
      analytics.contactoWhatsApp({
        id: firstItem.product.id,
        sku: firstItem.product.sku,
        nombre: firstItem.product.nombre,
        precio: getItemPrice(firstItem),
      })
    } else {
      analytics.contactoWhatsApp()
    }

    const waUrl = `https://api.whatsapp.com/send?phone=573136546975&text=${encodeURIComponent(msg)}`
    try {
      window.open(waUrl, '_blank')
    } catch {
      window.location.href = waUrl
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
      {/* Backdrop */}
      <div 
        onClick={isSuccess ? undefined : handleClose}
        className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm transition-opacity" 
      />

      {/* Modal Content */}
      <div className="relative bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl w-full max-w-lg max-h-[92vh] overflow-y-auto p-5 sm:p-7 border border-slate-100 animate-in slide-in-from-bottom-5 sm:zoom-in-95 duration-200">
        {!isSuccess && (
          <button 
            onClick={handleClose} 
            className="absolute top-4 right-4 p-2 text-slate-400 hover:text-slate-700 rounded-full bg-slate-100/80 transition-colors cursor-pointer"
          >
            <X size={18} />
          </button>
        )}

        {!isSuccess ? (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <span className="text-[10px] font-extrabold uppercase text-sky-600 tracking-wider">
                Baby-World · Envíos a Cali y toda Colombia
              </span>
              <h2 className="text-xl font-black text-slate-900 leading-snug">Finalizar Pedido</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Ingresa tus datos de entrega y selecciona el medio de pago más cómodo para ti.
              </p>
            </div>

            {/* Acceso discreto a pedido por WhatsApp sin formulario */}
            <div className="flex items-center justify-between gap-2 px-3 py-2 bg-emerald-50/70 border border-emerald-100 rounded-xl">
              <span className="text-[11px] text-slate-600 font-medium leading-tight">
                ¿Prefieres no llenar el formulario?
              </span>
              <button
                type="button"
                onClick={handleQuickWhatsAppRescue}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-white hover:bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-lg font-bold text-[11px] shrink-0 transition-all shadow-2xs cursor-pointer active:scale-95"
              >
                <WhatsAppIcon size={15} />
                <span>Pedir por WhatsApp</span>
                <ArrowRight size={12} />
              </button>
            </div>

            {/* Form Fields: Datos de Entrega */}
            <div className="space-y-3">
              <div>
                <label className="block text-[10px] font-bold text-slate-600 uppercase tracking-wider mb-1">
                  Nombre Completo *
                </label>
                <input
                  type="text"
                  required
                  value={formData.nombre}
                  onChange={e => setFormData({ ...formData, nombre: e.target.value })}
                  placeholder="Ej. María Pérez"
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs outline-none focus:ring-2 focus:ring-sky-300 focus:bg-white transition-all"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold text-slate-600 uppercase tracking-wider mb-1">
                  Celular / WhatsApp *
                </label>
                <input
                  type="tel"
                  required
                  value={formData.telefono}
                  onChange={e => setFormData({ ...formData, telefono: e.target.value })}
                  placeholder="Ej. 320 123 4567"
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs outline-none focus:ring-2 focus:ring-sky-300 focus:bg-white transition-all"
                />
                <p className="text-[10px] text-slate-400 mt-1">
                  Usaremos tu WhatsApp solo para confirmar o ayudarte con este pedido.
                </p>
              </div>

              <div className="space-y-2.5">
                <div ref={cityComboboxRef} className="relative">
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label className="block text-[10px] font-bold text-slate-600 uppercase tracking-wider">
                      Ciudad / Municipio *
                    </label>
                    <span className="text-[10px] font-semibold text-sky-700">
                      Envíos a toda Colombia 🇨🇴
                    </span>
                  </div>
                  <div className="relative">
                    <MapPin
                      size={14}
                      className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                    />
                    <input
                      ref={cityInputRef}
                      type="text"
                      required
                      autoComplete="off"
                      value={cityInput}
                      onFocus={() => setIsCityDropdownOpen(true)}
                      onChange={(e) => {
                        setCityInput(e.target.value)
                        setIsCityDropdownOpen(true)
                        setSubmitError('')
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') {
                          setIsCityDropdownOpen(false)
                        } else if (e.key === 'Enter' && isCityDropdownOpen && filteredCities.length > 0) {
                          const match = exactCityMatch
                            ? filteredCities.find((c) => c.nameKey === normalizeText(cityInput))
                            : filteredCities.length === 1
                            ? filteredCities[0]
                            : null
                          if (match) {
                            e.preventDefault()
                            setCityInput(match.name)
                            setIsCityDropdownOpen(false)
                            setSubmitError('')
                          }
                        }
                      }}
                      placeholder="Escribe tu ciudad (ej. Cali, Palmira, Bogotá...)"
                      className="w-full pl-8 pr-8 p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 placeholder-slate-400 outline-none focus:ring-2 focus:ring-sky-300 focus:bg-white transition-all"
                    />
                    {cityInput ? (
                      <button
                        type="button"
                        onClick={() => {
                          setCityInput('')
                          setIsCityDropdownOpen(true)
                          cityInputRef.current?.focus()
                        }}
                        aria-label="Limpiar ciudad"
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5 rounded-full cursor-pointer"
                      >
                        <X size={13} />
                      </button>
                    ) : (
                      <Search
                        size={13}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-300 pointer-events-none"
                      />
                    )}
                  </div>

                  {isCityDropdownOpen && (
                    <div className="absolute left-0 right-0 mt-1 z-30 bg-white border border-slate-200 rounded-xl shadow-lg max-h-56 overflow-y-auto divide-y divide-slate-100">
                      {filteredCities.map((opt) => (
                        <button
                          key={`${opt.region}-${opt.name}`}
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault()
                            setCityInput(opt.name)
                            setIsCityDropdownOpen(false)
                            setSubmitError('')
                          }}
                          className="w-full px-3 py-2 text-left hover:bg-sky-50 transition-colors flex items-center justify-between gap-2 cursor-pointer"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-slate-800 truncate">{opt.name}</p>
                            <p className="text-[10px] text-slate-400 truncate">{opt.region}</p>
                          </div>
                          <span
                            className={`shrink-0 text-[9.5px] font-bold px-2 py-0.5 rounded-full border ${
                              opt.isLocal
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-sky-50 text-sky-700 border-sky-200'
                            }`}
                          >
                            {opt.isLocal ? 'Domicilio $8k' : 'Nacional'}
                          </span>
                        </button>
                      ))}

                      {trimmedCity.length >= 2 && !exactCityMatch && (
                        <button
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault()
                            setCityInput(trimmedCity)
                            setIsCityDropdownOpen(false)
                            setSubmitError('')
                          }}
                          className="w-full px-3 py-2.5 text-left bg-slate-50 hover:bg-sky-50 transition-colors flex items-center justify-between gap-2 cursor-pointer"
                        >
                          <span className="text-xs font-semibold text-slate-700 truncate">
                            Usar <b>&ldquo;{trimmedCity}&rdquo;</b>
                          </span>
                          <span
                            className={`shrink-0 text-[9.5px] font-bold px-2 py-0.5 rounded-full border ${
                              isLocalCoverage(trimmedCity)
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-sky-50 text-sky-700 border-sky-200'
                            }`}
                          >
                            {isLocalCoverage(trimmedCity) ? 'Domicilio Regional' : 'Envío Nacional'}
                          </span>
                        </button>
                      )}
                    </div>
                  )}

                  {/* Chips de acceso rápido */}
                  <div className="flex flex-wrap gap-1.5 mt-1.5">
                    {QUICK_CITIES.map((chip) => {
                      const isActive = normalizeText(cityInput) === normalizeText(chip)
                      return (
                        <button
                          key={chip}
                          type="button"
                          onClick={() => {
                            setCityInput(chip)
                            setIsCityDropdownOpen(false)
                            setSubmitError('')
                          }}
                          className={`text-[10.5px] font-semibold px-2.5 py-1 rounded-full border transition-all cursor-pointer active:scale-95 ${
                            isActive
                              ? 'bg-sky-600 text-white border-sky-600 shadow-2xs'
                              : 'bg-white text-slate-600 border-slate-200 hover:border-sky-300 hover:text-sky-700'
                          }`}
                        >
                          {chip}
                        </button>
                      )
                    })}
                  </div>
                </div>

                {/* Aviso dinámico de cobertura y corte navideño */}
                {!hasCity ? (
                  showChristmasCutoff ? (
                    <div className="bg-emerald-50/90 border border-emerald-200 rounded-xl p-2.5 text-[10.5px] text-emerald-900 leading-snug">
                      🎄 <b>Entregas garantizadas antes del 24 dic</b> en Cali, Candelaria, Palmira, Jamundí, Yumbo y Valle cercano. Envíos a otras ciudades salen el <b>lunes 21</b> (sin garantía de llegada antes del 24).
                    </div>
                  ) : (
                    <p className="text-[10.5px] text-slate-500">
                      Enviamos a toda Colombia · Domicilio $8.000 en Cali y Valle (gratis ≥ $150k) · Envío nacional gratis ≥ $300k.
                    </p>
                  )
                ) : isLocal ? (
                  <div className="bg-emerald-50/90 border border-emerald-200 rounded-xl p-2.5 text-[10.5px] text-emerald-900 space-y-1 leading-snug animate-in fade-in duration-150">
                    <p>
                      🚚 <b>Domicilio Regional en {effectiveCity}:</b>{' '}
                      {shipping === 0 ? (
                        <b>¡GRATIS! (compra ≥ $150.000)</b>
                      ) : (
                        <><b>$8.000</b> (¡GRATIS desde $150.000!)</>
                      )}{' '}
                      · Pago Contra Entrega en efectivo.
                    </p>
                    {showChristmasCutoff && (
                      <p className="font-bold text-emerald-800">
                        🎄 ¡Entrega garantizada antes del 24 de diciembre! (entrega rápida en 24h).
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="bg-amber-50/90 border border-amber-200 rounded-xl p-2.5 text-[10.5px] text-amber-900 space-y-1 leading-snug animate-in fade-in duration-150">
                    {showChristmasCutoff && (
                      <p className="font-bold text-amber-950">
                        🎄 Corte navideño: Envíos a {effectiveCity} se despachan el lunes 21 por transportadora (sin garantía de llegada antes del 24 dic).
                      </p>
                    )}
                    <p className="text-[10px] text-amber-800 leading-tight">
                      {isFreeNational ? (
                        <>📦 <b>¡Tu envío a {effectiveCity} es GRATIS!</b> (por compra desde $300.000). Puedes pagar <b>Contra Entrega directamente a la transportadora</b>, por Bre-B, Mercado Pago o a cuotas.</>
                      ) : (
                        <>📦 <b>Envío por Transportadora a {effectiveCity}:</b> En compras menores a $300.000 el flete es al cobro al recibir (<b>¡GRATIS desde $300.000!</b>). Puedes pagar <b>Contra Entrega directamente a la transportadora</b>, Bre-B, Mercado Pago o a cuotas.</>
                      )}
                    </p>
                  </div>
                )}

                <div>
                  <label className="block text-[10px] font-bold text-slate-600 uppercase tracking-wider mb-1">
                    Barrio
                  </label>
                  <input
                    type="text"
                    value={formData.barrio}
                    onChange={e => setFormData({ ...formData, barrio: e.target.value })}
                    placeholder="Ej. El Poblado, Centro"
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs outline-none focus:ring-2 focus:ring-sky-300 focus:bg-white transition-all"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-bold text-slate-600 uppercase tracking-wider mb-1">
                  Dirección de Entrega *
                </label>
                <input
                  type="text"
                  required
                  value={formData.direccion}
                  onChange={e => setFormData({ ...formData, direccion: e.target.value })}
                  placeholder="Calle, Carrera, Manzana o Casa #"
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs outline-none focus:ring-2 focus:ring-sky-300 focus:bg-white transition-all"
                />
              </div>

              {/* Selector de Medios de Pago Moderno */}
              <div className="pt-2">
                <label className="block text-[10px] font-bold text-slate-700 uppercase tracking-wider mb-2">
                  Selecciona la Forma de Pago *
                </label>
                
                <div className="space-y-2">
                  {/* Opción 1: Contra Entrega */}
                  <div
                    onClick={() => {
                      setSubmitError('')
                      setPaymentMethod('contra_entrega')
                    }}
                    className={`cursor-pointer p-3 rounded-2xl border transition-all flex items-start gap-3 ${
                      paymentMethod === 'contra_entrega'
                        ? 'border-sky-500 bg-sky-50/50 shadow-sm ring-1 ring-sky-400'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div className={`mt-0.5 p-2 rounded-xl ${
                      paymentMethod === 'contra_entrega' ? 'bg-sky-500 text-white' : 'bg-slate-100 text-slate-600'
                    }`}>
                      <Banknote size={18} />
                    </div>
                    <div className="flex-1">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-slate-800">Pago Contra Entrega</span>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-md border text-emerald-700 bg-emerald-50 border-emerald-100">
                          Efectivo al recibir
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                        {!hasCity
                          ? 'Paga en efectivo al recibir tu pedido (en Cali/Valle o por transportadora).'
                          : isLocal
                          ? 'Pagas en efectivo al momento de recibir el pedido en tu puerta.'
                          : 'Pagas en efectivo el producto (y el flete si aplica) directamente a la transportadora al recibir en tu dirección.'}
                      </p>
                    </div>
                  </div>

                  {/* Opción 2: Transferencia Directa */}
                  <div
                    onClick={() => setPaymentMethod('transferencia')}
                    className={`cursor-pointer p-3 rounded-2xl border transition-all flex flex-col gap-2 ${
                      paymentMethod === 'transferencia'
                        ? 'border-sky-500 bg-sky-50/50 shadow-sm ring-1 ring-sky-400'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <div className={`mt-0.5 p-2 rounded-xl ${
                        paymentMethod === 'transferencia' ? 'bg-sky-500 text-white' : 'bg-slate-100 text-slate-600'
                      }`}>
                        <Smartphone size={18} />
                      </div>
                      <div className="flex-1">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-slate-800">Transferencia Bancaria / Bre-B</span>
                          <span className="text-[10px] font-bold text-sky-700 bg-sky-100/70 px-2 py-0.5 rounded-md">
                            Sin Comisiones
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                          QR oficial o Llave Bre-B <b>@eip656</b>. Paga desde Nequi, Daviplata, Bancolombia y cualquier banco del país.
                        </p>
                      </div>
                    </div>

                    {paymentMethod === 'transferencia' && (
                      <div className="pt-1.5 pl-10 border-t border-sky-100/80 flex items-center justify-between">
                        <span className="text-[10.5px] font-medium text-slate-600">
                          Llave Bre-B: <b className="font-mono text-sky-800 font-black">@eip656</b>
                        </span>
                        <span className="text-[10px] text-sky-700 bg-sky-100/80 font-bold px-2 py-0.5 rounded-full">
                          Interoperable
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Opción 3: Mercado Pago / Pago en Línea */}
                  <div
                    onClick={() => setPaymentMethod('mercadopago')}
                    className={`cursor-pointer p-3 rounded-2xl border transition-all flex items-start gap-3 ${
                      paymentMethod === 'mercadopago'
                        ? 'border-sky-500 bg-sky-50/50 shadow-sm ring-1 ring-sky-400'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div className={`mt-0.5 p-2 rounded-xl ${
                      paymentMethod === 'mercadopago' ? 'bg-[#009EE3] text-white' : 'bg-slate-100 text-slate-600'
                    }`}>
                      <CreditCard size={18} />
                    </div>
                    <div className="flex-1">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-slate-800">Mercado Pago (Online)</span>
                        <div className="flex items-center gap-1">
                          <span className="text-[9px] font-bold text-blue-700 bg-blue-50 px-1.5 py-0.5 rounded border border-blue-100">
                            PSE
                          </span>
                          <span className="text-[9px] font-bold text-slate-700 bg-slate-100 px-1.5 py-0.5 rounded">
                            Tarjetas
                          </span>
                        </div>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                        Paga seguro con Tarjeta Débito/Crédito, PSE o Efecty a través de la pasarela oficial de Mercado Pago.
                      </p>
                    </div>
                  </div>

                  {/* Opción 4: Crédito Addi / Sistecrédito */}
                  <div
                    onClick={() => {
                      setSubmitError('')
                      setPaymentMethod('credito')
                    }}
                    className={`cursor-pointer p-3 rounded-2xl border transition-all flex flex-col gap-2.5 ${
                      paymentMethod === 'credito'
                        ? 'border-emerald-500 bg-emerald-50/40 shadow-sm ring-1 ring-emerald-400'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <div className={`mt-0.5 p-2 rounded-xl ${
                        paymentMethod === 'credito' ? 'bg-emerald-500 text-white' : 'bg-slate-100 text-slate-600'
                      }`}>
                        <Sparkles size={18} />
                      </div>
                      <div className="flex-1">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-slate-800">Crédito Addi o Sistecrédito</span>
                            <div className="flex items-center gap-1.5">
                              <img src="/logo-addi.webp" alt="Addi" className="w-4 h-4 rounded-full object-contain" />
                              <img src="/logo-sistecredito.webp" alt="Sistecrédito" className="h-2.5 max-w-[45px] object-contain" />
                            </div>
                          </div>
                          <span className="text-[10px] font-bold text-emerald-800 bg-emerald-100/80 px-2 py-0.5 rounded-md border border-emerald-200">
                            Sin Tarjeta
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                          Financia tu compra a cuotas con Addi (0% interés en 3 cuotas) o a quincenas con Sistecrédito. Aprobación en minutos.
                        </p>
                      </div>
                    </div>

                    {paymentMethod === 'credito' && (
                      <div className="pt-2 border-t border-emerald-100/80 space-y-3 animate-in fade-in duration-150">
                        <div>
                          <label className="block text-[10px] font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                            ¿Con qué entidad deseas financiar? *
                          </label>
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation()
                                setCreditoProvider('addi')
                              }}
                              className={`p-2.5 rounded-xl border text-left transition-all ${
                                creditoProvider === 'addi'
                                  ? 'bg-white border-[#4766fc] ring-2 ring-blue-200 shadow-xs'
                                  : 'bg-white/60 border-slate-200 hover:bg-white'
                              }`}
                            >
                              <div className="flex items-center justify-between mb-1">
                                <div className="flex items-center gap-1.5">
                                  <img src="/logo-addi.webp" alt="Addi" className="w-5 h-5 rounded-full object-contain" />
                                  <span className="text-xs font-extrabold text-[#4766fc]">Addi</span>
                                </div>
                                <span className="text-[9px] font-bold bg-blue-100 text-[#4766fc] px-1.5 py-0.2 rounded">0% interés</span>
                              </div>
                              <p className="text-[10px] text-slate-500">Hasta 3 cuotas</p>
                            </button>

                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation()
                                setCreditoProvider('sistecredito')
                              }}
                              className={`p-2.5 rounded-xl border text-left transition-all ${
                                creditoProvider === 'sistecredito'
                                  ? 'bg-white border-emerald-500 ring-2 ring-emerald-200 shadow-xs'
                                  : 'bg-white/60 border-slate-200 hover:bg-white'
                              }`}
                            >
                              <div className="flex items-center justify-between mb-1">
                                <img src="/logo-sistecredito.webp" alt="Sistecrédito" className="h-4 max-w-[85px] object-contain" />
                                <span className="text-[9px] font-bold bg-emerald-100 text-emerald-800 px-1.5 py-0.2 rounded">Quincenas</span>
                              </div>
                              <p className="text-[10px] text-slate-500">Cómodas quincenas</p>
                            </button>
                          </div>
                        </div>

                        <div>
                          <label className="block text-[10px] font-bold text-slate-700 uppercase tracking-wider mb-1">
                            Número de Cédula del Titular (Opcional)
                          </label>
                          <input
                            type="text"
                            value={cedulaCredito}
                            onClick={(e) => e.stopPropagation()}
                            onChange={(e) => setCedulaCredito(e.target.value)}
                            placeholder="Para agilizar la aprobación de tu crédito..."
                            className="w-full p-2 bg-white border border-slate-200 rounded-xl text-xs outline-none focus:ring-2 focus:ring-emerald-300"
                          />
                        </div>

                        <div className="p-2.5 bg-white/80 rounded-xl border border-emerald-100 text-[10.5px] text-slate-600 space-y-1">
                          <p className="font-semibold text-emerald-800">
                            ⚡ ¿Cómo completas el pago?
                          </p>
                          <p className="leading-snug">
                            Al enviar el pedido, te contactaremos por WhatsApp con el enlace oficial de <b>{creditoProvider === 'addi' ? 'Addi' : 'Sistecrédito'}</b> para que apruebes el crédito desde tu teléfono en 3 minutos.
                          </p>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Price breakdown transparente ANTES de confirmar */}
            <div className="bg-slate-50 p-3.5 rounded-2xl border border-slate-200 text-xs space-y-1.5 mt-3 shadow-2xs">
              <div className="flex justify-between text-slate-600">
                <span>Subtotal productos ({itemsCount} {itemsCount === 1 ? 'item' : 'items'})</span>
                <span className="font-semibold text-slate-800">{fmtPrice(productosSubtotal)}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Impuesto (IVA)</span>
                <span className="font-semibold text-slate-800">{fmtPrice(productosImpuesto)}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span className="flex items-center gap-1">
                  <Truck size={13} className="text-sky-600" />
                  <span>
                    {!hasCity
                      ? 'Costo de Envío'
                      : isLocal
                      ? 'Costo de Envío a Domicilio'
                      : 'Envío por Transportadora'}
                  </span>
                </span>
                <span className={
                  !hasCity
                    ? 'text-slate-500 font-semibold text-[11px]'
                    : isLocal
                    ? (shipping === 0 ? 'text-emerald-600 font-bold' : 'font-semibold text-slate-800')
                    : isFreeNational
                    ? 'text-emerald-600 font-bold'
                    : 'text-amber-800 font-bold bg-amber-100/70 border border-amber-200 px-2 py-0.5 rounded text-[10.5px]'
                }>
                  {!hasCity
                    ? 'Según ciudad'
                    : isLocal
                    ? (shipping === 0 ? '¡Gratis! 🎉' : fmtPrice(shipping))
                    : isFreeNational
                    ? '¡Gratis! 🎉 (≥ $300k)'
                    : 'Al Cobro al recibir 📦'}
                </span>
              </div>
              <div className="flex justify-between font-black text-slate-900 text-sm pt-1.5 border-t border-slate-200">
                <span>Total a Pagar {(!hasCity || (!isLocal && !isFreeNational)) ? '(Productos)' : ''}</span>
                <span className="text-sky-600 font-black">{fmtPrice(total)}</span>
              </div>
              {showFreeShippingUpsell && catalog && onAddProduct ? (
                <div className="pt-1">
                  <FreeShippingUpsell
                    subtotal={subtotal}
                    isLocal={upsellIsLocal}
                    catalog={catalog}
                    cartProductIds={cartItems.map((i) => i.product.id)}
                    onAddProduct={onAddProduct}
                    compact
                  />
                </div>
              ) : (
                <>
                  {hasCity && isLocal && shipping > 0 && (
                    <p className="text-[10px] text-slate-400 pt-0.5 text-right font-medium">
                      * Agrega {fmtPrice(150000 - subtotal)} más para calificar a envío gratis
                    </p>
                  )}
                  {hasCity && !isLocal && !isFreeNational && (
                    <p className="text-[10.5px] text-amber-800 pt-1 text-right font-medium leading-tight">
                      * Agrega {fmtPrice(300000 - subtotal)} más para calificar a envío gratis a nivel nacional (o pagas el flete al cobro al recibir).
                    </p>
                  )}
                </>
              )}
            </div>

            {submitError && (
              <div role="alert" className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-[11px] font-semibold">
                {submitError}
              </div>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full py-3 bg-slate-900 hover:bg-slate-800 text-white rounded-xl font-bold text-xs uppercase tracking-wider transition-all shadow-md active:scale-95 disabled:opacity-50 flex items-center justify-center gap-2"
            >
              <span>
                {isSubmitting 
                  ? 'Procesando...' 
                  : paymentMethod === 'transferencia'
                  ? 'Confirmar Pedido y Ver Cuentas'
                  : paymentMethod === 'mercadopago'
                  ? 'Continuar al Pago con Mercado Pago'
                  : paymentMethod === 'credito'
                  ? `Solicitar Crédito con ${creditoProvider === 'addi' ? 'Addi' : 'Sistecrédito'}`
                  : 'Confirmar y Enviar Pedido'}
              </span>
              <ArrowRight size={14} />
            </button>
          </form>
        ) : (
          /* ==============================================================
             PANTALLA DE CONFIRMACIÓN CONTEXTUAL Y TRANSPARENTE
             ============================================================== */
          <div className="py-2 space-y-4">
            
            {/* Encabezado contextual según el método de pago */}
            {paymentMethod === 'credito' ? (
              <div className="text-center">
                <div className="mx-auto h-14 w-14 bg-emerald-50 border-2 border-emerald-200 rounded-2xl flex items-center justify-center text-emerald-600 shadow-sm mb-3">
                  <Sparkles size={28} />
                </div>
                <span className="text-[10px] font-black uppercase tracking-wider text-emerald-800 bg-emerald-50 px-3 py-1 rounded-full border border-emerald-200/80 inline-flex items-center gap-1.5">
                  <Clock size={12} />
                  Solicitud de Crédito ({creditoProvider === 'addi' ? 'Addi' : 'Sistecrédito'})
                </span>
                <h2 className="text-xl font-black text-slate-900 mt-2">
                  ¡Pedido Registrado, {formData.nombre}!
                </h2>
                <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto leading-relaxed">
                  Apartamos tu orden <b className="text-slate-900 bg-slate-100 px-2 py-0.5 rounded-md font-mono text-xs">#{orderNumber}</b>. Te compartiremos el enlace oficial de <b>{creditoProvider === 'addi' ? 'Addi' : 'Sistecrédito'}</b> a tu WhatsApp para que confirmes tu crédito en minutos.
                </p>
              </div>
            ) : paymentMethod === 'mercadopago' ? (
              <div className="text-center">
                <div className="mx-auto h-14 w-14 bg-blue-50 border-2 border-blue-200 rounded-2xl flex items-center justify-center text-[#009EE3] shadow-sm mb-3">
                  <CreditCard size={28} />
                </div>
                <span className="text-[10px] font-black uppercase tracking-wider text-[#009EE3] bg-blue-50 px-3 py-1 rounded-full border border-blue-200/80 inline-flex items-center gap-1.5">
                  <Clock size={12} />
                  Paso Final: Pago Pendiente
                </span>
                <h2 className="text-xl font-black text-slate-900 mt-2">
                  ¡Tu pedido está listo para pagar!
                </h2>
                <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto leading-relaxed">
                  Hola <b>{formData.nombre}</b>, hemos apartado tu orden <b className="text-slate-900 bg-slate-100 px-2 py-0.5 rounded-md font-mono text-xs">#{orderNumber}</b>. Para autorizar el despacho inmediato, completa tu pago seguro a continuación:
                </p>
              </div>
            ) : paymentMethod === 'transferencia' ? (
              <div className="text-center">
                <div className="mx-auto h-14 w-14 bg-sky-50 border-2 border-sky-200 rounded-2xl flex items-center justify-center text-sky-600 shadow-sm mb-3">
                  <Smartphone size={28} />
                </div>
                <span className="text-[10px] font-black uppercase tracking-wider text-sky-700 bg-sky-50 px-3 py-1 rounded-full border border-sky-200/80 inline-flex items-center gap-1.5">
                  <Clock size={12} />
                  Orden Guardada: Pendiente de Transferencia
                </span>
                <h2 className="text-xl font-black text-slate-900 mt-2">
                  ¡Pedido Apartado, {formData.nombre}!
                </h2>
                <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto leading-relaxed">
                  Tu orden <b className="text-slate-900 bg-slate-100 px-2 py-0.5 rounded-md font-mono text-xs">#{orderNumber}</b> fue reservada. Realiza la transferencia y envíanos el comprobante por WhatsApp para despachar:
                </p>
              </div>
            ) : (
              <div className="text-center">
                <div className="mx-auto h-14 w-14 bg-emerald-50 border-2 border-emerald-100 rounded-2xl flex items-center justify-center text-emerald-600 shadow-sm mb-3">
                  <CheckCircle size={30} />
                </div>
                <span className="text-[10px] font-black uppercase tracking-wider text-emerald-700 bg-emerald-50 px-3 py-1 rounded-full border border-emerald-200/80 inline-flex items-center gap-1.5">
                  <Check size={12} />
                  ¡Pedido Confirmado con Éxito!
                </span>
                <h2 className="text-xl font-black text-slate-900 mt-2">
                  ¡Gracias por tu compra, {formData.nombre}!
                </h2>
                <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto leading-relaxed">
                  Hemos registrado tu orden <b className="text-slate-900 bg-slate-100 px-2 py-0.5 rounded-md font-mono text-xs">#{orderNumber}</b>. Abrimos WhatsApp para coordinar el despacho de tu paquete; pagarás en efectivo al recibir en tu dirección.
                </p>
              </div>
            )}

            {/* Selector interactivo para cambiar método de pago si el cliente lo desea */}
            <div className="bg-slate-50/90 border border-slate-200 rounded-2xl p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-black text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                  <RefreshCw size={13} className={`text-sky-600 ${isSwitchingMethod ? 'animate-spin' : ''}`} />
                  ¿Deseas pagar con otro medio?
                </span>
                {isSwitchingMethod ? (
                  <span className="text-[10px] text-sky-600 font-bold animate-pulse">
                    Actualizando...
                  </span>
                ) : (
                  <span className="text-[10px] text-slate-400 font-medium">
                    Toca para cambiar
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                <button
                  type="button"
                  onClick={() => handleSwitchPaymentMethod('contra_entrega')}
                  disabled={isSwitchingMethod}
                  className={`py-2 px-1.5 rounded-xl text-[10.5px] font-extrabold flex flex-col items-center justify-center gap-1 transition-all border cursor-pointer active:scale-95 ${
                    paymentMethod === 'contra_entrega'
                      ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs ring-2 ring-emerald-200'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100/70'
                  }`}
                >
                  <Banknote size={15} />
                  <span className="leading-tight text-center">Contra Entrega</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleSwitchPaymentMethod('transferencia')}
                  disabled={isSwitchingMethod}
                  className={`py-2 px-1.5 rounded-xl text-[10.5px] font-extrabold flex flex-col items-center justify-center gap-1 transition-all border cursor-pointer active:scale-95 ${
                    paymentMethod === 'transferencia'
                      ? 'bg-sky-600 text-white border-sky-600 shadow-xs ring-2 ring-sky-200'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100/70'
                  }`}
                >
                  <Smartphone size={15} />
                  <span className="leading-tight text-center">Transferencia</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleSwitchPaymentMethod('mercadopago')}
                  disabled={isSwitchingMethod}
                  className={`py-2 px-1.5 rounded-xl text-[10.5px] font-extrabold flex flex-col items-center justify-center gap-1 transition-all border cursor-pointer active:scale-95 ${
                    paymentMethod === 'mercadopago'
                      ? 'bg-[#009EE3] text-white border-[#009EE3] shadow-xs ring-2 ring-blue-200'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100/70'
                  }`}
                >
                  <CreditCard size={15} />
                  <span className="leading-tight text-center">Mercado Pago</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleSwitchPaymentMethod('credito')}
                  disabled={isSwitchingMethod}
                  className={`py-2 px-1.5 rounded-xl text-[10.5px] font-extrabold flex flex-col items-center justify-center gap-1 transition-all border cursor-pointer active:scale-95 ${
                    paymentMethod === 'credito'
                      ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs ring-2 ring-emerald-200'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100/70'
                  }`}
                >
                  <Sparkles size={15} />
                  <span className="leading-tight text-center">Addi / Siste</span>
                </button>
              </div>
            </div>

            {/* Tarjeta de MERCADO PAGO con DESGLOSE TRANSPARENTE */}
            {paymentMethod === 'mercadopago' && (
              <div className="bg-gradient-to-br from-blue-50/90 to-sky-50/50 p-4 rounded-2xl border border-blue-200/80 text-xs space-y-3 shadow-xs">
                <div className="flex items-center justify-between pb-2 border-b border-blue-200/60">
                  <span className="font-bold text-blue-950 text-xs flex items-center gap-1.5">
                    <CreditCard size={15} className="text-[#009EE3]" />
                    Pago Seguro en Línea (Mercado Pago)
                  </span>
                  <span className="text-[10px] font-extrabold text-blue-700 bg-blue-100/80 px-2 py-0.5 rounded-md">
                    PSE / Tarjetas / Efecty
                  </span>
                </div>

                {/* Desglose transparente */}
                <div className="bg-white/95 rounded-xl p-3 border border-blue-100 space-y-1.5 shadow-2xs">
                  <div className="flex justify-between text-slate-600 text-[11px]">
                    <span>Subtotal ({displayItemsCount} {displayItemsCount === 1 ? 'item' : 'items'}):</span>
                    <span className="font-semibold text-slate-800">{fmtPrice(finalSubtotal)}</span>
                  </div>
                  <div className="flex justify-between text-slate-600 text-[11px]">
                    <span>Impuesto (IVA):</span>
                    <span className="font-semibold text-slate-800">{fmtPrice(finalImpuesto)}</span>
                  </div>
                  <div className="flex justify-between text-slate-600 text-[11px]">
                    <span className="flex items-center gap-1">
                      <Truck size={12} className="text-slate-400" />
                      Costo de Envío a Domicilio:
                    </span>
                    <span className={finalEnvio === 0 ? "text-emerald-600 font-bold" : "font-semibold text-slate-800"}>
                      {finalEnvio === 0 ? "¡Gratis! 🎉" : fmtPrice(finalEnvio)}
                    </span>
                  </div>
                  <div className="flex justify-between font-black text-slate-900 pt-2 border-t border-slate-100 text-xs">
                    <span>Total a Pagar en Mercado Pago:</span>
                    <span className="text-[#009EE3] text-sm font-black">{fmtPrice(finalTotal)}</span>
                  </div>
                </div>

                {checkoutUrl ? (
                  <div className="space-y-2 pt-1">
                    <p className="text-[11px] text-blue-900 leading-relaxed font-medium">
                      Presiona el botón para ir a la plataforma oficial de <b>Mercado Pago</b> y pagar con PSE, Tarjeta o Efecty:
                    </p>
                    <button
                      type="button"
                      onClick={handlePayWithMercadoPago}
                      className="w-full py-3.5 bg-[#009EE3] hover:bg-[#0089c7] text-white rounded-xl font-black text-xs uppercase tracking-wider transition-all shadow-[0_6px_20px_rgba(0,158,227,0.35)] flex items-center justify-center gap-2 active:scale-95 cursor-pointer"
                    >
                      <ShieldCheck size={18} />
                      <span>Pagar ahora {fmtPrice(finalTotal)} con Mercado Pago</span>
                    </button>
                    <p className="text-[10px] text-slate-500 text-center flex items-center justify-center gap-1">
                      <ShieldCheck size={12} className="text-emerald-600" />
                      Transacción 100% protegida y cifrada por Mercado Pago
                    </p>
                  </div>
                ) : (
                  <p className="text-[11px] text-blue-800 leading-relaxed">
                    Tu orden ya está registrada. Escríbenos por WhatsApp y te enviaremos el enlace oficial de pago de Mercado Pago.
                  </p>
                )}
              </div>
            )}

            {/* Tarjeta de TRANSFERENCIA con QR BRE-B y DESGLOSE TRANSPARENTE */}
            {paymentMethod === 'transferencia' && (
              <div className="bg-gradient-to-br from-sky-50 to-indigo-50/40 p-4 rounded-2xl border border-sky-100 text-xs space-y-3">
                <div className="flex items-center justify-between pb-2 border-b border-sky-200/50">
                  <span className="font-extrabold text-sky-900 text-xs flex items-center gap-1.5">
                    <QrCode size={15} className="text-sky-600" />
                    Paga con Bre-B o Transferencia
                  </span>
                  <span className="text-[10px] font-bold text-sky-700 bg-sky-100/70 px-2 py-0.5 rounded-md">
                    Sin comisiones
                  </span>
                </div>

                {/* Desglose transparente */}
                <div className="bg-white/95 rounded-xl p-3 border border-sky-100 space-y-1.5 shadow-2xs">
                  <div className="flex justify-between text-slate-600 text-[11px]">
                    <span>Subtotal ({displayItemsCount} {displayItemsCount === 1 ? 'item' : 'items'}):</span>
                    <span className="font-semibold text-slate-800">{fmtPrice(finalSubtotal)}</span>
                  </div>
                  <div className="flex justify-between text-slate-600 text-[11px]">
                    <span>Impuesto (IVA):</span>
                    <span className="font-semibold text-slate-800">{fmtPrice(finalImpuesto)}</span>
                  </div>
                  <div className="flex justify-between text-slate-600 text-[11px]">
                    <span className="flex items-center gap-1">
                      <Truck size={12} className="text-slate-400" />
                      {isLocal ? 'Costo de Envío a Domicilio:' : 'Envío por Transportadora:'}
                    </span>
                    <span className={isLocal ? (finalEnvio === 0 ? "text-emerald-600 font-bold" : "font-semibold text-slate-800") : "text-amber-800 font-bold"}>
                      {isLocal 
                        ? (finalEnvio === 0 ? "¡Gratis! 🎉" : fmtPrice(finalEnvio))
                        : "Al Cobro al recibir 📦"}
                    </span>
                  </div>
                  <div className="flex justify-between font-black text-slate-900 pt-2 border-t border-slate-100 text-xs">
                    <span>Total a Transferir {isLocal ? '' : '(Productos)'}:</span>
                    <span className="text-sky-600 text-sm font-black">{fmtPrice(finalTotal)}</span>
                  </div>
                  {!isLocal && (
                    <p className="text-[10px] text-amber-800 pt-0.5 text-right font-medium">
                      Pagas el flete a la transportadora al recibir en tu ciudad
                    </p>
                  )}
                </div>

                {/* Selector entre QR Bre-B y Llave Bre-B */}
                <div className="flex items-center justify-center p-1 bg-sky-100/60 rounded-xl gap-1">
                  <button
                    type="button"
                    onClick={() => setTransferView('qr')}
                    className={`flex-1 py-1.5 px-2 rounded-lg font-bold text-[11px] transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                      transferView === 'qr'
                        ? 'bg-white text-sky-900 shadow-xs ring-1 ring-sky-200'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <QrCode size={13} />
                    <span>Código QR Bre-B</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setTransferView('llave')}
                    className={`flex-1 py-1.5 px-2 rounded-lg font-bold text-[11px] transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                      transferView === 'llave'
                        ? 'bg-white text-sky-900 shadow-xs ring-1 ring-sky-200'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <KeyRound size={13} />
                    <span>Llave Bre-B (@eip656)</span>
                  </button>
                </div>

                {/* Vista 1: Código QR de Bre-B */}
                {transferView === 'qr' && (
                  <div className="bg-white rounded-2xl p-3 border border-sky-100 text-center space-y-2.5 shadow-2xs">
                    <div className="relative inline-block mx-auto bg-white p-2 rounded-xl border border-slate-200/80 shadow-xs">
                      <img
                        src="/qr-bre-b.webp"
                        alt="QR Bre-B Distribuidora Baby-World"
                        className="w-48 h-auto max-h-56 mx-auto rounded-lg object-contain"
                      />
                    </div>

                    {/* Llave Bre-B accesible directamente bajo el QR */}
                    <div className="flex items-center justify-between bg-sky-50/70 border border-sky-100 rounded-xl px-3 py-1.5 text-left">
                      <div>
                        <span className="text-[10px] text-slate-500 font-semibold block">Llave Bre-B para transferir:</span>
                        <span className="text-sm font-black text-sky-950 font-mono tracking-wide">@eip656</span>
                      </div>
                      <button
                        onClick={() => handleCopy('@eip656', 'qr-key')}
                        type="button"
                        className="flex items-center gap-1 px-2.5 py-1 bg-sky-600 hover:bg-sky-700 text-white rounded-lg font-bold text-[10.5px] transition-all active:scale-95 shadow-xs cursor-pointer"
                      >
                        {copiedKey === 'qr-key' ? <Check size={12} className="text-emerald-300" /> : <Copy size={12} />}
                        <span>{copiedKey === 'qr-key' ? '¡Copiada!' : 'Copiar'}</span>
                      </button>
                    </div>

                    <div className="text-[11px] text-slate-600 space-y-0.5">
                      <p className="font-extrabold text-slate-800">
                        Escanea y paga con la entidad financiera que prefieras
                      </p>
                      <p className="text-[10px] text-slate-500">
                        Compatible con <b>Nequi</b>, <b>Daviplata</b>, <b>Bancolombia</b>, <b>Dale</b> y cualquier banco en Colombia.
                      </p>
                    </div>
                    <div>
                      <a
                        href="/qr-bre-b.webp"
                        download="QR-Bre-B-BabyWorld.png"
                        className="inline-flex items-center gap-1 text-[10.5px] font-bold text-sky-700 bg-sky-50 hover:bg-sky-100 border border-sky-200 px-3 py-1.5 rounded-lg transition-colors cursor-pointer"
                      >
                        <Download size={12} />
                        <span>Descargar QR para pagar desde tu galería</span>
                      </a>
                    </div>
                  </div>
                )}

                {/* Vista 2: Llave Bre-B (@eip656) para copiar en vez del número */}
                {transferView === 'llave' && (
                  <div className="space-y-2.5">
                    {/* Tarjeta principal con la Llave Bre-B */}
                    <div className="bg-white rounded-2xl p-3.5 border border-sky-100 shadow-2xs space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-extrabold uppercase tracking-wider text-sky-800 bg-sky-100/70 px-2 py-0.5 rounded-md flex items-center gap-1">
                          <KeyRound size={11} /> Llave Bre-B Oficial
                        </span>
                        <span className="text-[10px] text-emerald-600 font-bold bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-100">
                          ● Activa y Verificada
                        </span>
                      </div>

                      <div className="bg-sky-50/60 p-3 rounded-xl border border-sky-100 flex items-center justify-between">
                        <div>
                          <span className="text-[10px] text-slate-400 font-bold block uppercase tracking-wider">
                            Llave Interoperable
                          </span>
                          <span className="text-xl font-black text-sky-950 font-mono tracking-wider">
                            @eip656
                          </span>
                          <span className="text-[10.5px] text-slate-500 block font-medium">
                            Titular: Distribuidora Baby-World
                          </span>
                        </div>
                        <button
                          onClick={() => handleCopy('@eip656', 'main-key')}
                          type="button"
                          className="flex items-center gap-1 px-3 py-1.5 bg-sky-600 hover:bg-sky-700 text-white rounded-lg font-bold text-[11px] transition-all active:scale-95 shadow-xs cursor-pointer"
                        >
                          {copiedKey === 'main-key' ? <Check size={13} className="text-emerald-300" /> : <Copy size={13} />}
                          <span>{copiedKey === 'main-key' ? '¡Copiada!' : 'Copiar Llave'}</span>
                        </button>
                      </div>

                      <p className="text-[10px] text-slate-500 leading-relaxed">
                        Entra a tu banco o billetera (<b>Nequi</b>, <b>Daviplata</b>, <b>Bancolombia</b>, etc.), selecciona <b>Bre-B / Transferencias Inmediatas</b> e introduce la llave <b>@eip656</b>.
                      </p>
                    </div>
                  </div>
                )}

                <div className="text-[11px] text-slate-600 space-y-1 pt-1">
                  <p className="font-bold text-slate-800 flex items-center gap-1">
                    <Info size={12} className="text-sky-600" /> Pasos para completar tu despacho:
                  </p>
                  <ol className="list-decimal pl-4 space-y-0.5 text-slate-600 text-[10.5px]">
                    <li>Transfiere el valor exacto (<b>{fmtPrice(finalTotal)}</b>) con el código QR o la llave <b>@eip656</b>.</li>
                    <li>Toma una captura o comprobante de la transacción.</li>
                    <li>Presiona el botón de abajo para enviarnos el comprobante por WhatsApp.</li>
                  </ol>
                </div>
              </div>
            )}

            {/* Tarjeta de CONTRA ENTREGA con DESGLOSE TRANSPARENTE */}
            {paymentMethod === 'contra_entrega' && (
              <div className="bg-emerald-50/70 p-4 rounded-2xl border border-emerald-100 text-xs space-y-3">
                <div className="flex items-center justify-between pb-2 border-b border-emerald-200/50">
                  <span className="font-bold text-emerald-900 flex items-center gap-1.5">
                    <Banknote size={16} className="text-emerald-600" />
                    Pago en Efectivo Contra Entrega
                  </span>
                  <span className="text-[10px] font-bold text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded-md">
                    Pagas al recibir
                  </span>
                </div>

                {/* Desglose transparente */}
                <div className="bg-white/95 rounded-xl p-3 border border-emerald-100 space-y-1.5 shadow-2xs">
                  <div className="flex justify-between text-slate-600 text-[11px]">
                    <span>Subtotal ({displayItemsCount} {displayItemsCount === 1 ? 'item' : 'items'}):</span>
                    <span className="font-semibold text-slate-800">{fmtPrice(finalSubtotal)}</span>
                  </div>
                  <div className="flex justify-between text-slate-600 text-[11px]">
                    <span>Impuesto (IVA):</span>
                    <span className="font-semibold text-slate-800">{fmtPrice(finalImpuesto)}</span>
                  </div>
                  <div className="flex justify-between text-slate-600 text-[11px]">
                    <span className="flex items-center gap-1">
                      <Truck size={12} className="text-slate-400" />
                      {isLocal ? 'Costo de Envío a Domicilio:' : 'Envío por Transportadora:'}
                    </span>
                    <span className={
                      (isLocal ? finalEnvio === 0 : finalTotal >= 300000)
                        ? 'text-emerald-600 font-bold'
                        : 'font-semibold text-slate-800'
                    }>
                      {isLocal
                        ? (finalEnvio === 0 ? '¡Gratis! 🎉' : fmtPrice(finalEnvio))
                        : finalTotal >= 300000
                        ? '¡Gratis! 🎉 (≥ $300k)'
                        : 'Al cobro (transportadora)'}
                    </span>
                  </div>
                  <div className="flex justify-between font-black text-slate-900 pt-2 border-t border-slate-100 text-xs">
                    <span>Total en Efectivo a Pagar:</span>
                    <span className="text-emerald-700 text-sm font-black">{fmtPrice(finalTotal)}</span>
                  </div>
                </div>

                <p className="text-[11px] text-emerald-800 leading-relaxed">
                  {isLocal ? (
                    <>Por favor ten a mano la cantidad exacta en efectivo (<b>{fmtPrice(finalTotal)}</b>) para cuando el domiciliario llegue a tu dirección: <b>{formData.direccion}, {effectiveCity}</b>.</>
                  ) : (
                    <>Por favor ten a mano el valor en efectivo (<b>{fmtPrice(finalTotal)}</b>{finalTotal < 300000 ? ' más el flete de la transportadora' : ''}) para pagarlo directamente a la transportadora al recibir en: <b>{formData.direccion}, {effectiveCity}</b>.</>
                  )}
                </p>
              </div>
            )}

            {/* Tarjeta de CRÉDITO ADDI / SISTECRÉDITO con DESGLOSE TRANSPARENTE */}
            {paymentMethod === 'credito' && (
              <div className="bg-gradient-to-br from-emerald-50/90 to-sky-50/50 p-4 rounded-2xl border border-emerald-200/80 text-xs space-y-3 shadow-xs">
                <div className="flex items-center justify-between pb-2 border-b border-emerald-200/60">
                  <div className="flex items-center gap-2">
                    <img 
                      src={creditoProvider === 'addi' ? '/logo-addi.webp' : '/logo-sistecredito.webp'} 
                      alt={creditoProvider === 'addi' ? 'Addi' : 'Sistecrédito'} 
                      className={creditoProvider === 'addi' ? 'w-6 h-6 rounded-full object-contain' : 'h-4 max-w-[85px] object-contain'} 
                    />
                    <span className="font-extrabold text-slate-900 text-xs">
                      Paga a Cuotas con {creditoProvider === 'addi' ? 'Addi' : 'Sistecrédito'}
                    </span>
                  </div>
                  <span className="text-[10px] font-bold text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded-md">
                    Sin tarjeta
                  </span>
                </div>

                {/* Desglose transparente */}
                <div className="bg-white/95 rounded-xl p-3 border border-emerald-100 space-y-1.5 shadow-2xs">
                  <div className="flex justify-between text-slate-600 text-[11px]">
                    <span>Subtotal ({displayItemsCount} {displayItemsCount === 1 ? 'item' : 'items'}):</span>
                    <span className="font-semibold text-slate-800">{fmtPrice(finalSubtotal)}</span>
                  </div>
                  <div className="flex justify-between text-slate-600 text-[11px]">
                    <span>Impuesto (IVA):</span>
                    <span className="font-semibold text-slate-800">{fmtPrice(finalImpuesto)}</span>
                  </div>
                  <div className="flex justify-between text-slate-600 text-[11px]">
                    <span className="flex items-center gap-1">
                      <Truck size={12} className="text-slate-400" />
                      {isLocal ? 'Costo de Envío a Domicilio:' : 'Envío por Transportadora:'}
                    </span>
                    <span className={isLocal ? (finalEnvio === 0 ? "text-emerald-600 font-bold" : "font-semibold text-slate-800") : "text-amber-800 font-bold"}>
                      {isLocal 
                        ? (finalEnvio === 0 ? "¡Gratis! 🎉" : fmtPrice(finalEnvio))
                        : "Al Cobro al recibir 📦"}
                    </span>
                  </div>
                  <div className="flex justify-between font-black text-slate-900 pt-2 border-t border-slate-100 text-xs">
                    <span>Monto Total a Financiar:</span>
                    <span className="text-emerald-700 text-sm font-black">{fmtPrice(finalTotal)}</span>
                  </div>
                  {creditoProvider === 'addi' && finalTotal >= 50000 && (
                    <p className="text-[10.5px] text-emerald-700 font-bold pt-1 border-t border-dashed border-emerald-100 text-right">
                      Aprox. 3 cuotas de {fmtPrice(Math.round(finalTotal / 3))} sin interés*
                    </p>
                  )}
                </div>

                <div className="text-[11px] text-slate-600 space-y-1 pt-1">
                  <p className="font-bold text-slate-800 flex items-center gap-1">
                    <Info size={12} className="text-emerald-600" /> Siguiente paso para tu despacho:
                  </p>
                  <ol className="list-decimal pl-4 space-y-0.5 text-slate-600 text-[10.5px]">
                    <li>Toca el botón verde abajo para abrir nuestro WhatsApp oficial.</li>
                    <li>Te enviaremos el link seguro de <b>{creditoProvider === 'addi' ? 'Addi' : 'Sistecrédito'}</b> para aprobar tu crédito en 3 minutos con tu cédula.</li>
                    <li>Una vez aprobado el crédito por la entidad, despachamos tu pedido inmediatamente.</li>
                  </ol>
                </div>
              </div>
            )}

            {/* Botones de acción contextuales */}
            <div className="space-y-2 pt-1">
              <button
                onClick={handleSendWhatsAppConfirmation}
                className={`w-full rounded-xl font-bold text-xs uppercase tracking-wider transition-all flex flex-col items-center justify-center gap-0.5 active:scale-95 cursor-pointer ${
                  paymentMethod === 'mercadopago' && checkoutUrl
                    ? 'py-2.5 bg-white border border-emerald-300 text-emerald-700 hover:bg-emerald-50'
                    : 'py-3 bg-[#25D366] hover:bg-[#20bd5a] text-white shadow-md'
                }`}
              >
                <div className="flex items-center gap-2">
                  <WhatsAppIcon size={18} />
                  <span>
                    {paymentMethod === 'transferencia'
                      ? 'Enviar Comprobante por WhatsApp'
                      : paymentMethod === 'mercadopago'
                      ? (checkoutUrl ? '¿Dudas con tu pago? Escríbenos' : 'Solicitar Enlace de Pago por WhatsApp')
                      : paymentMethod === 'credito'
                      ? `Abrir WhatsApp para Validación (${creditoProvider === 'addi' ? 'Addi' : 'Sistecrédito'})`
                      : 'Abrir WhatsApp para Coordinar Entrega'}
                  </span>
                </div>
                {paymentMethod === 'contra_entrega' && (
                  <span className="text-[10px] text-emerald-100 font-normal lowercase tracking-normal">
                    (Toca aquí si WhatsApp no se abrió automáticamente)
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setIsSuccess(false)}
                className="w-full py-1.5 text-slate-500 hover:text-slate-800 text-[11px] font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <Edit3 size={13} className="text-slate-400" />
                <span>¿Te equivocaste en tus datos? Modificar pedido</span>
              </button>

              <button
                onClick={handleFinish}
                className="w-full py-1.5 text-slate-400 hover:text-slate-600 text-xs font-semibold transition-colors cursor-pointer"
              >
                Volver a la Tienda
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
