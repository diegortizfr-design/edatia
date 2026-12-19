/**
 * Convierte un valor numérico en pesos colombianos (COP) a su representación
 * oficial en letras en español (estándar contable colombiano: "PESOS M/CTE").
 */

const UNIDADES = [
  '', 'UN', 'DOS', 'TRES', 'CUATRO', 'CINCO', 'SEIS', 'SIETE', 'OCHO', 'NUEVE',
]

const ESPECIALES = [
  'DIEZ', 'ONCE', 'DOCE', 'TRECE', 'CATORCE', 'QUINCE',
  'DIECISÉIS', 'DIECISIETE', 'DIECIOCHO', 'DIECINUEVE',
]

const DECENAS = [
  '', '', 'VEINTE', 'TREINTA', 'CUARENTA', 'CINCUENTA',
  'SESENTA', 'SETENTA', 'OCHENTA', 'NOVENTA',
]

const VEINTIS = [
  'VEINTE', 'VEINTIÚN', 'VEINTIDÓS', 'VEINTITRÉS', 'VEINTICUATRO',
  'VEINTICINCO', 'VEINTISÉIS', 'VEINTISIETE', 'VEINTIOCHO', 'VEINTINUEVE',
]

const CENTENAS = [
  '', 'CIENTO', 'DOSCIENTOS', 'TRESCIENTOS', 'CUATROCIENTOS', 'QUINIENTOS',
  'SEISCIENTOS', 'SETECIENTOS', 'OCHOCIENTOS', 'NOVECIENTOS',
]

function convertirGrupo(n: number): string {
  if (n === 0) return ''
  if (n === 100) return 'CIEN'

  const c = Math.floor(n / 100)
  const resto = n % 100
  const partes: string[] = []

  if (c > 0) partes.push(CENTENAS[c])

  if (resto >= 1 && resto <= 9) {
    partes.push(UNIDADES[resto])
  } else if (resto >= 10 && resto <= 19) {
    partes.push(ESPECIALES[resto - 10])
  } else if (resto >= 20 && resto <= 29) {
    partes.push(VEINTIS[resto - 20])
  } else if (resto >= 30) {
    const d = Math.floor(resto / 10)
    const u = resto % 10
    partes.push(u > 0 ? `${DECENAS[d]} Y ${UNIDADES[u]}` : DECENAS[d])
  }

  return partes.join(' ')
}

function convertirEntero(n: number): string {
  if (n === 0) return 'CERO'

  const millones = Math.floor(n / 1_000_000)
  const restoMillones = n % 1_000_000
  const miles = Math.floor(restoMillones / 1_000)
  const unidades = restoMillones % 1_000

  const partes: string[] = []

  if (millones > 0) {
    partes.push(millones === 1 ? 'UN MILLÓN' : `${convertirEntero(millones)} MILLONES`)
  }
  if (miles > 0) {
    partes.push(miles === 1 ? 'MIL' : `${convertirGrupo(miles)} MIL`)
  }
  if (unidades > 0) {
    partes.push(convertirGrupo(unidades))
  }

  return partes.join(' ').trim()
}

export function numeroALetrasCOP(valor: number | string | null | undefined): string {
  const num = Math.abs(Number(valor || 0))
  if (!Number.isFinite(num)) return 'CERO PESOS M/CTE'

  const entero = Math.floor(num)
  const centavos = Math.round((num - entero) * 100)

  const textoEntero = convertirEntero(entero)
  const esMillonExacto = entero >= 1_000_000 && entero % 1_000_000 === 0
  const moneda = entero === 1 ? 'PESO' : esMillonExacto ? 'DE PESOS' : 'PESOS'

  if (centavos > 0) {
    return `${textoEntero} ${moneda} CON ${String(centavos).padStart(2, '0')}/100 M/CTE`
  }
  return `${textoEntero} ${moneda} M/CTE`
}
