/**
 * Utilidades determinísticas de zona horaria para Colombia (America/Bogota, UTC-5).
 * Colombia no tiene horario de verano, por lo que el offset es siempre -05:00.
 *
 * Todas las fechas se almacenan como instantes UTC en PostgreSQL (estándar Prisma),
 * y estos helpers convierten rangos de consulta y fechas calendario exactamente a
 * la medianoche/fin de día de Colombia, evitando el salto de día a las 7:00 p.m.
 */

const COLOMBIA_OFFSET_MS = -5 * 60 * 60 * 1000

const pad2 = (n: number) => String(n).padStart(2, '0')

export interface ColombiaDateParts {
  year: number
  month: number // 1-12
  day: number // 1-31
  hours: number
  minutes: number
  seconds: number
}

export function getColombiaDateParts(date: Date = new Date()): ColombiaDateParts {
  const shifted = new Date(date.getTime() + COLOMBIA_OFFSET_MS)
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    hours: shifted.getUTCHours(),
    minutes: shifted.getUTCMinutes(),
    seconds: shifted.getUTCSeconds(),
  }
}

/** Devuelve 'YYYY-MM-DD' en hora oficial de Colombia (UTC-5). */
export function getFechaColombiaISO(date: Date = new Date()): string {
  const { year, month, day } = getColombiaDateParts(date)
  return `${year}-${pad2(month)}-${pad2(day)}`
}

/** Devuelve 'HH:mm:ss-05:00' en hora oficial de Colombia (formato DIAN UBL). */
export function getHoraColombiaDIAN(date: Date = new Date()): string {
  const { hours, minutes, seconds } = getColombiaDateParts(date)
  return `${pad2(hours)}:${pad2(minutes)}:${pad2(seconds)}-05:00`
}

/** Convierte 'YYYY-MM-DD' al instante 00:00:00.000-05:00 (inicio del día en Colombia). */
export function parseInicioDiaColombia(fechaStr: string): Date {
  const trimmed = String(fechaStr || '').trim()
  if (!trimmed) return new Date(NaN)
  const iso = trimmed.includes('T') ? trimmed : `${trimmed}T00:00:00.000-05:00`
  const d = new Date(iso)
  return isNaN(d.getTime()) ? new Date(trimmed) : d
}

/** Convierte 'YYYY-MM-DD' al instante 23:59:59.999-05:00 (fin del día en Colombia). */
export function parseFinDiaColombia(fechaStr: string): Date {
  const trimmed = String(fechaStr || '').trim()
  if (!trimmed) return new Date(NaN)
  const iso = trimmed.includes('T') ? trimmed : `${trimmed}T23:59:59.999-05:00`
  const d = new Date(iso)
  return isNaN(d.getTime()) ? new Date(trimmed) : d
}

/** Devuelve inicio (00:00:00.000-05:00) y fin (23:59:59.999-05:00) del día actual en Colombia. */
export function getRangoHoyColombia(date: Date = new Date()): {
  inicio: Date
  fin: Date
  siguienteDia: Date
} {
  const hoyStr = getFechaColombiaISO(date)
  const inicio = new Date(`${hoyStr}T00:00:00.000-05:00`)
  const fin = new Date(`${hoyStr}T23:59:59.999-05:00`)
  const siguienteDia = new Date(inicio.getTime() + 24 * 60 * 60 * 1000)
  return { inicio, fin, siguienteDia }
}

/** Devuelve inicio y fin del mes actual en hora de Colombia (UTC-5). */
export function getRangoMesColombia(date: Date = new Date()): {
  inicio: Date
  fin: Date
} {
  const { year, month } = getColombiaDateParts(date)
  const ultimoDia = new Date(Date.UTC(year, month, 0)).getUTCDate()
  const inicio = new Date(`${year}-${pad2(month)}-01T00:00:00.000-05:00`)
  const fin = new Date(`${year}-${pad2(month)}-${pad2(ultimoDia)}T23:59:59.999-05:00`)
  return { inicio, fin }
}
