import { VideoInfo } from '../lib/videoEmbed'

export interface ProductVariant {
  id: number
  sku: string
  nombre: string
  atributos?: any[]
  precioBase?: number
  precio?: number
  precioSubtotal?: number
  impuesto?: number
  precioAnterior?: number
  stockDisponible: number
}

export interface Product {
  id: number
  sku?: string
  referencia?: string
  marca?: string
  slug?: string
  nombre: string
  descripcion: string
  descripcionLarga: string
  precio: number
  precioSubtotal: number
  impuesto: number
  ivaPct: number
  tipoIva?: string
  precioBase?: number
  recargoPct?: number
  descuentoPct?: number
  precioAnterior?: number
  categoria: string
  subcategoria?: string
  genero?: 'Niño' | 'Niña' | 'Unisex'
  etapa?: string
  imagen: string
  imagenes?: string[]
  videos?: VideoInfo[]
  rating: number
  reviewsCount?: number
  stock: number
  tieneVariantes?: boolean
  variantes?: ProductVariant[]
  esDestacado?: boolean
  esOferta?: boolean
  esNovedad?: boolean
  popularidadScore?: number
  esTendencia?: boolean
  detalles: string[]
  especificaciones?: { [key: string]: string }
}

export const CATEGORIAS_PRODUCTOS = [
  'Todos',
  'Calzado',
  'Juguetería',
  'Ropa',
  'Alimentación',
  'Pañales y Cuidado',
  'Variedades'
] as const

export const SUBCATEGORIAS_CUIDADO = [
  'Todos',
  'Pañales',
  'Cremas & Pomadas',
  'Toallitas & Pañitos',
  'Aseo & Baño',
  'Alimentación & Chupos'
] as const

export const PRODUCTOS_BABY_WORLD: Product[] = []
