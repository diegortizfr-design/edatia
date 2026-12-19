import type { CartItem } from '../components/CartDrawer'

const CART_TTL_MS = 7 * 24 * 60 * 60 * 1000
const CUSTOMER_TTL_MS = 30 * 24 * 60 * 60 * 1000

export const getCartStorageKey = (storeSlug: string) => `bw_cart_v1_${storeSlug}`
const getCustomerStorageKey = (storeSlug: string) => `bw_checkout_customer_v1_${storeSlug}`

export interface StoredCheckoutCustomer {
  nombre: string
  telefono: string
  direccion: string
  barrio: string
  ciudad?: string
  selectedCityZone?: string
  nationalCity?: string
  customCity?: string
}

interface StoredCartPayload {
  savedAt: number
  items: CartItem[]
}

interface StoredCustomerPayload {
  savedAt: number
  customer: Partial<StoredCheckoutCustomer>
}

const isValidCartItem = (item: unknown): item is CartItem => {
  if (!item || typeof item !== 'object') return false
  const candidate = item as Partial<CartItem>
  if (typeof candidate.quantity !== 'number' || !Number.isFinite(candidate.quantity) || candidate.quantity <= 0) {
    return false
  }
  const product = candidate.product as Partial<CartItem['product']> | undefined
  if (!product || typeof product.id !== 'number' || typeof product.nombre !== 'string') {
    return false
  }
  return true
}

/**
 * Carga el carrito guardado en localStorage validando vigencia (7 días) y estructura.
 */
export function loadStoredCart(storeSlug: string): CartItem[] {
  const key = getCartStorageKey(storeSlug)
  try {
    const raw = window.localStorage.getItem(key)
    if (!raw) return []
    const parsed = JSON.parse(raw) as Partial<StoredCartPayload>
    if (
      !parsed ||
      typeof parsed.savedAt !== 'number' ||
      Date.now() - parsed.savedAt > CART_TTL_MS
    ) {
      window.localStorage.removeItem(key)
      return []
    }
    if (!Array.isArray(parsed.items)) {
      window.localStorage.removeItem(key)
      return []
    }
    return parsed.items.filter(isValidCartItem)
  } catch {
    return []
  }
}

/**
 * Persiste el carrito actual en localStorage (o limpia la clave si queda vacío).
 */
export function saveStoredCart(storeSlug: string, items: CartItem[]): void {
  const key = getCartStorageKey(storeSlug)
  try {
    if (items.length === 0) {
      window.localStorage.removeItem(key)
      return
    }
    const payload: StoredCartPayload = {
      savedAt: Date.now(),
      items,
    }
    window.localStorage.setItem(key, JSON.stringify(payload))
  } catch {
    // Ignora errores de cuota o modo privado
  }
}

/**
 * Elimina el carrito guardado en localStorage para la tienda indicada.
 */
export function clearStoredCart(storeSlug: string): void {
  try {
    window.localStorage.removeItem(getCartStorageKey(storeSlug))
  } catch {
    // Ignora errores de almacenamiento restringido
  }
}

const sanitizeField = (val: unknown): string | undefined => {
  if (typeof val !== 'string') return undefined
  return val.slice(0, 160)
}

/**
 * Carga los datos de entrega no sensibles del cliente si están vigentes (30 días).
 */
export function loadCheckoutCustomer(storeSlug: string): Partial<StoredCheckoutCustomer> | null {
  const key = getCustomerStorageKey(storeSlug)
  try {
    const raw = window.localStorage.getItem(key)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<StoredCustomerPayload>
    if (
      !parsed ||
      typeof parsed.savedAt !== 'number' ||
      Date.now() - parsed.savedAt > CUSTOMER_TTL_MS ||
      !parsed.customer ||
      typeof parsed.customer !== 'object'
    ) {
      window.localStorage.removeItem(key)
      return null
    }
    const c = parsed.customer
    return {
      nombre: sanitizeField(c.nombre),
      telefono: sanitizeField(c.telefono),
      direccion: sanitizeField(c.direccion),
      barrio: sanitizeField(c.barrio),
      ciudad: sanitizeField(c.ciudad),
      selectedCityZone: sanitizeField(c.selectedCityZone),
      nationalCity: sanitizeField(c.nationalCity),
      customCity: sanitizeField(c.customCity),
    }
  } catch {
    return null
  }
}

/**
 * Guarda únicamente datos básicos de envío cuando el usuario ha escrito al menos un campo.
 */
export function saveCheckoutCustomer(storeSlug: string, customer: StoredCheckoutCustomer): void {
  const hasAnyAddressInput =
    customer.nombre.trim().length > 0 ||
    customer.telefono.trim().length > 0 ||
    customer.direccion.trim().length > 0 ||
    customer.barrio.trim().length > 0 ||
    (customer.ciudad || '').trim().length > 0

  if (!hasAnyAddressInput) return

  const key = getCustomerStorageKey(storeSlug)
  try {
    const payload: StoredCustomerPayload = {
      savedAt: Date.now(),
      customer: {
        nombre: customer.nombre.slice(0, 160),
        telefono: customer.telefono.slice(0, 160),
        direccion: customer.direccion.slice(0, 160),
        barrio: customer.barrio.slice(0, 160),
        ciudad: customer.ciudad !== undefined ? customer.ciudad.slice(0, 160) : undefined,
        selectedCityZone: customer.selectedCityZone !== undefined ? customer.selectedCityZone.slice(0, 160) : undefined,
        nationalCity: customer.nationalCity !== undefined ? customer.nationalCity.slice(0, 160) : undefined,
        customCity: customer.customCity !== undefined ? customer.customCity.slice(0, 160) : undefined,
      },
    }
    window.localStorage.setItem(key, JSON.stringify(payload))
  } catch {
    // Ignora errores de cuota o modo privado
  }
}
