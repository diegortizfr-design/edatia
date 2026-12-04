import { getMediaUrl } from '../services/api'

export interface FormatoImpresionPos {
  tipo: 'CARTA' | 'TIRILLA_80' | 'TIRILLA_58' | string
  margenSup?: number
  margenInf?: number
  margenIzq?: number
  margenDer?: number
  mostrarLogo?: boolean
  colorAcento?: string
  encabezado?: string
  piePagina?: string
}

const DEFAULT_TIRILLA_80: FormatoImpresionPos = {
  tipo: 'TIRILLA_80',
  margenSup: 4,
  margenInf: 4,
  margenIzq: 3,
  margenDer: 3,
  mostrarLogo: false,
  colorAcento: '#1E293B',
  encabezado: '',
  piePagina: '¡Gracias por su compra!',
}

const DEFAULT_TIRILLA_58: FormatoImpresionPos = {
  tipo: 'TIRILLA_58',
  margenSup: 2,
  margenInf: 2,
  margenIzq: 2,
  margenDer: 2,
  mostrarLogo: false,
  colorAcento: '#000000',
  encabezado: '',
  piePagina: '¡Gracias por su compra!',
}

function escapeHtml(val: any): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function fmtCop(n: any): string {
  return new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    maximumFractionDigits: 0,
  }).format(Number(n ?? 0))
}

function resolveLogoSrc(logo?: string | null): string | null {
  if (!logo || typeof logo !== 'string') return null
  const trimmed = logo.trim()
  if (!trimmed) return null
  if (trimmed.startsWith('data:') || trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return trimmed
  }
  return getMediaUrl(trimmed)
}

function formatNitConDv(nit?: string, dv?: string): string {
  if (!nit) return ''
  const clean = String(nit).trim()
  if (!dv || clean.includes('-')) return clean
  return `${clean}-${String(dv).trim()}`
}

export function resolverFormatoTirilla(params: {
  formatos?: FormatoImpresionPos[]
  plantillaDocumento?: string | null
  anchoPapelCaja?: number | null
  plantillaEmpresa?: string | null
}): { formato: FormatoImpresionPos; es58mm: boolean } {
  const { formatos = [], plantillaDocumento, anchoPapelCaja, plantillaEmpresa } = params

  let tipoObjetivo: 'TIRILLA_80' | 'TIRILLA_58' = 'TIRILLA_80'
  if (plantillaDocumento === 'TIRILLA_58' || plantillaDocumento === 'TIRILLA_80') {
    tipoObjetivo = plantillaDocumento
  } else if (Number(anchoPapelCaja) === 58) {
    tipoObjetivo = 'TIRILLA_58'
  } else if (plantillaEmpresa === 'TIRILLA_58') {
    tipoObjetivo = 'TIRILLA_58'
  }

  const es58mm = tipoObjetivo === 'TIRILLA_58'
  const fallback = es58mm ? DEFAULT_TIRILLA_58 : DEFAULT_TIRILLA_80
  const encontrado = Array.isArray(formatos)
    ? formatos.find((f) => f.tipo === tipoObjetivo)
    : undefined

  return {
    es58mm,
    formato: {
      ...fallback,
      ...(encontrado || {}),
      mostrarLogo: encontrado?.mostrarLogo ?? fallback.mostrarLogo,
      margenSup: encontrado?.margenSup ?? fallback.margenSup,
      margenInf: encontrado?.margenInf ?? fallback.margenInf,
      margenIzq: encontrado?.margenIzq ?? fallback.margenIzq,
      margenDer: encontrado?.margenDer ?? fallback.margenDer,
      encabezado: encontrado?.encabezado ?? fallback.encabezado,
      piePagina: encontrado?.piePagina ?? fallback.piePagina,
      colorAcento: encontrado?.colorAcento ?? fallback.colorAcento,
    },
  }
}

function abrirYImprimirHtml(html: string, widthPx: number, autoClose = false) {
  const w = window.open('', '_blank', `width=${widthPx},height=650`)
  if (!w) return
  w.document.open()
  w.document.write(html)
  w.document.close()

  let printed = false
  const doPrint = () => {
    if (printed) return
    printed = true
    try {
      w.focus()
      w.print()
      if (autoClose) {
        setTimeout(() => {
          try { w.close() } catch { /* ignore */ }
        }, 300)
      }
    } catch { /* ignore */ }
  }

  // Esperar a que cargue el logo (si existe) antes de lanzar w.print()
  const imgs = Array.from(w.document.images || [])
  if (imgs.length === 0) {
    setTimeout(doPrint, 120)
    return
  }

  let pending = imgs.length
  const onDone = () => {
    pending -= 1
    if (pending <= 0) setTimeout(doPrint, 100)
  }

  imgs.forEach((img) => {
    if (img.complete) {
      onDone()
    } else {
      img.addEventListener('load', onDone, { once: true })
      img.addEventListener('error', onDone, { once: true })
    }
  })

  // Timeout de seguridad para no bloquear la impresión si una URL externa demora
  setTimeout(doPrint, 1800)
}

export function imprimirTirillaVentaPos(opts: {
  venta: any
  empresa?: any
  sucursal?: any
  caja?: any
  docConfig?: any
  vendedorNombre?: string | null
  formatos?: FormatoImpresionPos[]
  mediosPago?: any[]
  autoClose?: boolean
}) {
  const {
    venta,
    empresa,
    sucursal,
    caja,
    docConfig,
    vendedorNombre,
    formatos = [],
    mediosPago = [],
    autoClose = false,
  } = opts

  const { formato, es58mm } = resolverFormatoTirilla({
    formatos,
    plantillaDocumento: docConfig?.plantillaImpresion,
    anchoPapelCaja: caja?.anchoPapel,
    plantillaEmpresa: empresa?.configuracionErp?.plantillaImpresion,
  })

  const pageWidthMm = es58mm ? 58 : 80
  const bodyWidthPx = es58mm ? 210 : 285
  const fontSizePx = es58mm ? 10 : 11
  const logoMaxWidthPx = es58mm ? 115 : 155
  const logoMaxHeightPx = es58mm ? 55 : 75

  const mSup = Math.max(0, Number(formato.margenSup ?? 3))
  const mInf = Math.max(0, Number(formato.margenInf ?? 3))
  const mIzq = Math.max(0, Number(formato.margenIzq ?? 2))
  const mDer = Math.max(0, Number(formato.margenDer ?? 2))

  const logoSrc = formato.mostrarLogo ? resolveLogoSrc(empresa?.logo) : null
  const nombreSucursal = sucursal?.nombre || ''
  const razonSocial = empresa?.nombre || empresa?.nombreComercial || 'EDATIA ERP'
  const nitStr = formatNitConDv(empresa?.nit, empresa?.digitoVerificacion)
  const correoMostrar = sucursal?.correo || empresa?.correoFacturacion || empresa?.email || ''
  const dirSucursal = sucursal?.direccion || empresa?.direccion || ''
  const ciudadSucursal = [
    sucursal?.municipio || empresa?.municipio,
    sucursal?.departamento || empresa?.departamento,
  ].filter(Boolean).join(' - ')
  const lineaDirCompleta = [dirSucursal, ciudadSucursal].filter(Boolean).join(' · ')
  const encabezadoAdicional = String(formato.encabezado || '').trim()
  const piePaginaTexto = String(formato.piePagina || '').trim() || '¡Gracias por su compra!'

  const pagosHtml =
    venta.pagosDetalle && typeof venta.pagosDetalle === 'object' && Object.keys(venta.pagosDetalle).length > 0
      ? Object.entries(venta.pagosDetalle)
          .filter(([_, amt]) => Number(amt) > 0)
          .map(([code, amt]) => {
            const medioObj = mediosPago.find((m: any) => m.codigo === code || m.nombre === code)
            const nombre = medioObj?.nombre || code
            return `<div class="row"><span>${escapeHtml(nombre)}:</span><span>${fmtCop(amt)}</span></div>`
          })
          .join('')
      : [
          Number(venta.pagoEfectivo) > 0 ? `<div class="row"><span>Efectivo:</span><span>${fmtCop(venta.pagoEfectivo)}</span></div>` : '',
          Number(venta.pagoTarjetaDebito) > 0 ? `<div class="row"><span>T. Débito:</span><span>${fmtCop(venta.pagoTarjetaDebito)}</span></div>` : '',
          Number(venta.pagoTarjetaCredito) > 0 ? `<div class="row"><span>T. Crédito:</span><span>${fmtCop(venta.pagoTarjetaCredito)}</span></div>` : '',
          Number(venta.pagoTransferencia) > 0 ? `<div class="row"><span>Transferencia:</span><span>${fmtCop(venta.pagoTransferencia)}</span></div>` : '',
          Number(venta.pagoNequi) > 0 ? `<div class="row"><span>Nequi:</span><span>${fmtCop(venta.pagoNequi)}</span></div>` : '',
        ]
          .filter(Boolean)
          .join('')

  const itemsHtml = (venta.items ?? [])
    .map((i: any) => {
      const nombreItem = i.descripcion || i.producto?.nombre || 'Producto'
      const cant = Number(i.cantidad || 0)
      const precioUnit = Number(i.precioUnitario || 0)
      const totalLinea = Number(i.total ?? i.subtotal ?? cant * precioUnit)
      return `
        <div class="item">
          <div class="bold">${escapeHtml(nombreItem)}</div>
          <div class="row">
            <span>${cant} x ${fmtCop(precioUnit)}</span>
            <span>${fmtCop(totalLinea)}</span>
          </div>
        </div>
      `
    })
    .join('')

  const iva19 = Number(venta.iva19 || 0)
  const iva5 = Number(venta.iva5 || 0)
  const ivaGenerico = iva19 === 0 && iva5 === 0 ? Number(venta.iva || 0) : 0

  const html = `
    <!DOCTYPE html>
    <html lang="es">
    <head>
      <meta charset="UTF-8" />
      <title>Tirilla ${escapeHtml(venta.numero || '')}</title>
      <style>
        @page {
          size: ${pageWidthMm}mm auto;
          margin: ${mSup}mm ${mDer}mm ${mInf}mm ${mIzq}mm;
        }
        * { box-sizing: border-box; }
        body {
          font-family: 'Courier New', Courier, monospace;
          font-size: ${fontSizePx}px;
          line-height: 1.3;
          color: #000;
          margin: 0 auto;
          padding: ${mSup}mm ${mDer}mm ${mInf}mm ${mIzq}mm;
          width: ${bodyWidthPx}px;
        }
        @media print {
          body {
            width: 100%;
            padding: 0;
            margin: 0;
          }
        }
        .center { text-align: center; }
        .bold { font-weight: bold; }
        .small { font-size: ${Math.max(8, fontSizePx - 2)}px; }
        .line { border-top: 1px dashed #000; margin: 5px 0; }
        .row { display: flex; justify-content: space-between; gap: 6px; }
        .row span:last-child { white-space: nowrap; }
        .big { font-size: ${fontSizePx + 3}px; font-weight: bold; }
        .item { margin-bottom: 3px; }
        .logo-wrap { text-align: center; margin-bottom: 6px; }
        .logo-img {
          max-width: ${logoMaxWidthPx}px;
          max-height: ${logoMaxHeightPx}px;
          width: auto;
          height: auto;
          object-fit: contain;
          display: inline-block;
        }
        .encabezado-extra {
          margin-top: 3px;
          font-size: ${Math.max(9, fontSizePx - 1)}px;
          font-weight: bold;
          white-space: pre-line;
        }
        .pie-pagina {
          margin-top: 4px;
          font-size: ${Math.max(9, fontSizePx - 1)}px;
          white-space: pre-line;
        }
        .software-credit {
          margin-top: 8px;
          padding-top: 4px;
          border-top: 1px dotted #888;
          text-align: center;
          font-size: ${es58mm ? 7.5 : 8}px;
          line-height: 1.25;
          color: #444;
        }
      </style>
    </head>
    <body>
      ${logoSrc ? `<div class="logo-wrap"><img class="logo-img" src="${escapeHtml(logoSrc)}" alt="Logo" /></div>` : ''}
      ${nombreSucursal ? `<div class="center bold" style="font-size:${fontSizePx + 2}px">${escapeHtml(nombreSucursal)}</div>` : ''}
      <div class="center bold" style="font-size:${nombreSucursal ? fontSizePx + 1 : fontSizePx + 2}px">${escapeHtml(razonSocial)}</div>
      ${nitStr ? `<div class="center">NIT: ${escapeHtml(nitStr)}</div>` : ''}
      ${correoMostrar ? `<div class="center small">${escapeHtml(correoMostrar)}</div>` : ''}
      ${lineaDirCompleta ? `<div class="center small">${escapeHtml(lineaDirCompleta)}</div>` : ''}
      ${encabezadoAdicional ? `<div class="center encabezado-extra">${escapeHtml(encabezadoAdicional)}</div>` : ''}

      <div class="line"></div>

      <div class="row"><span>Ticket:</span><span class="bold">${escapeHtml(venta.numero || '')}</span></div>
      ${venta.reciboCaja?.numero ? `<div class="row"><span>Recibo Caja:</span><span class="bold">${escapeHtml(venta.reciboCaja.numero)}</span></div>` : ''}
      ${caja?.nombre ? `<div class="row"><span>Caja:</span><span>${escapeHtml(caja.nombre)}</span></div>` : ''}
      <div class="row"><span>Fecha:</span><span>${escapeHtml(new Date(venta.fecha ?? Date.now()).toLocaleString('es-CO'))}</span></div>
      <div class="row"><span>Cliente:</span><span>${escapeHtml(venta.clienteNombre || 'Consumidor Final')}</span></div>
      ${venta.clienteDoc ? `<div class="row"><span>Doc/NIT:</span><span>${escapeHtml(venta.clienteDoc)}</span></div>` : ''}
      ${vendedorNombre ? `<div class="row"><span>Vendedor:</span><span>${escapeHtml(vendedorNombre)}</span></div>` : ''}

      <div class="line"></div>
      ${itemsHtml}
      <div class="line"></div>

      <div class="row"><span>Subtotal:</span><span>${fmtCop(venta.subtotal)}</span></div>
      ${Number(venta.descuento) > 0 ? `<div class="row"><span>Descuento:</span><span>-${fmtCop(venta.descuento)}</span></div>` : ''}
      ${iva19 > 0 ? `<div class="row"><span>IVA 19%:</span><span>${fmtCop(iva19)}</span></div>` : ''}
      ${iva5 > 0 ? `<div class="row"><span>IVA 5%:</span><span>${fmtCop(iva5)}</span></div>` : ''}
      ${ivaGenerico > 0 ? `<div class="row"><span>IVA / Impuestos:</span><span>${fmtCop(ivaGenerico)}</span></div>` : ''}
      ${Number(venta.recargoMedioPago) > 0 ? `<div class="row"><span>Recargo Medio Pago:</span><span>+${fmtCop(venta.recargoMedioPago)}</span></div>` : ''}

      <div class="line"></div>
      <div class="row big"><span>TOTAL:</span><span>${fmtCop(venta.total)}</span></div>
      <div class="line"></div>

      ${pagosHtml}
      ${Number(venta.cambio) > 0 ? `<div class="row bold"><span>Cambio:</span><span>${fmtCop(venta.cambio)}</span></div>` : ''}

      ${docConfig?.resolucionDian ? `
        <div class="line"></div>
        <div class="center small">
          Resolución DIAN No. ${escapeHtml(docConfig.resolucionDian)}<br/>
          Autoriza prefijo ${escapeHtml(docConfig.prefijo || '')}<br/>
          del No. ${escapeHtml(docConfig.rangoDesde ?? 1)} al ${escapeHtml(docConfig.rangoHasta ?? 999999)}
        </div>
      ` : ''}

      <div class="line"></div>
      <div class="center pie-pagina">${escapeHtml(piePaginaTexto)}</div>
      <div class="software-credit">
        <div>Edatia ERP · www.edatia.com</div>
        <div>3506659930 · contacto@edatia.com</div>
        <div>¿Necesitas un software contable y de facturación? Contáctanos</div>
      </div>
      <br/><br/>
    </body>
    </html>
  `

  abrirYImprimirHtml(html, bodyWidthPx + 40, autoClose)
}

export function imprimirTirillaCierrePos(opts: {
  cierre: any
  empresa?: any
  formatos?: FormatoImpresionPos[]
  autoClose?: boolean
}) {
  const { cierre, empresa, formatos = [], autoClose = true } = opts
  const { formato, es58mm } = resolverFormatoTirilla({
    formatos,
    anchoPapelCaja: cierre?.caja?.anchoPapel,
    plantillaEmpresa: empresa?.configuracionErp?.plantillaImpresion,
  })

  const pageWidthMm = es58mm ? 58 : 80
  const bodyWidthPx = es58mm ? 210 : 290
  const fontSizePx = es58mm ? 10 : 11
  const logoMaxWidthPx = es58mm ? 115 : 155
  const logoMaxHeightPx = es58mm ? 55 : 75

  const mSup = Math.max(0, Number(formato.margenSup ?? 3))
  const mInf = Math.max(0, Number(formato.margenInf ?? 3))
  const mIzq = Math.max(0, Number(formato.margenIzq ?? 2))
  const mDer = Math.max(0, Number(formato.margenDer ?? 2))

  const logoSrc = formato.mostrarLogo ? resolveLogoSrc(empresa?.logo) : null
  const sucursal = cierre?.caja?.documentoConfig?.sucursal
  const nombreSucursal = sucursal?.nombre || ''
  const razonSocial = empresa?.nombre || empresa?.nombreComercial || ''
  const nitStr = formatNitConDv(empresa?.nit, empresa?.digitoVerificacion)
  const correoMostrar = sucursal?.correo || empresa?.correoFacturacion || empresa?.email || ''
  const dirSucursal = sucursal?.direccion || empresa?.direccion || ''
  const ciudadSucursal = [
    sucursal?.municipio || empresa?.municipio,
    sucursal?.departamento || empresa?.departamento,
  ].filter(Boolean).join(' - ')
  const lineaDirCompleta = [dirSucursal, ciudadSucursal].filter(Boolean).join(' · ')
  const encabezadoAdicional = String(formato.encabezado || '').trim()
  const numDoc = cierre.numeroCierre || 'CF-S/N'
  const diferencia = Number(cierre.diferencia || 0)
  const totalSistema = Number(cierre.montoInicial || 0) + Number(cierre.totalEfectivo || 0)

  const html = `
    <!DOCTYPE html>
    <html lang="es">
    <head>
      <meta charset="UTF-8" />
      <title>Cierre ${escapeHtml(numDoc)}</title>
      <style>
        @page {
          size: ${pageWidthMm}mm auto;
          margin: ${mSup}mm ${mDer}mm ${mInf}mm ${mIzq}mm;
        }
        * { box-sizing: border-box; }
        body {
          font-family: 'Courier New', Courier, monospace;
          font-size: ${fontSizePx}px;
          line-height: 1.3;
          margin: 0 auto;
          padding: ${mSup}mm ${mDer}mm ${mInf}mm ${mIzq}mm;
          width: ${bodyWidthPx}px;
          color: #000;
        }
        @media print {
          body { width: 100%; padding: 0; margin: 0; }
        }
        .c { text-align: center; }
        .b { font-weight: bold; }
        .s { font-size: ${Math.max(8, fontSizePx - 2)}px; }
        .l { border-top: 1px dashed #000; margin: 5px 0; }
        .r { display: flex; justify-content: space-between; gap: 6px; }
        .big { font-size: ${fontSizePx + 2}px; font-weight: bold; }
        .logo-wrap { text-align: center; margin-bottom: 6px; }
        .logo-img { max-width: ${logoMaxWidthPx}px; max-height: ${logoMaxHeightPx}px; object-fit: contain; display: inline-block; }
      </style>
    </head>
    <body>
      ${logoSrc ? `<div class="logo-wrap"><img class="logo-img" src="${escapeHtml(logoSrc)}" alt="Logo" /></div>` : ''}
      ${nombreSucursal ? `<div class="c b" style="font-size:${fontSizePx + 2}px">${escapeHtml(nombreSucursal)}</div>` : ''}
      ${razonSocial ? `<div class="c b" style="font-size:${nombreSucursal ? fontSizePx + 1 : fontSizePx + 2}px">${escapeHtml(razonSocial)}</div>` : ''}
      ${nitStr ? `<div class="c">NIT: ${escapeHtml(nitStr)}</div>` : ''}
      ${correoMostrar ? `<div class="c s">${escapeHtml(correoMostrar)}</div>` : ''}
      ${lineaDirCompleta ? `<div class="c s">${escapeHtml(lineaDirCompleta)}</div>` : ''}
      ${encabezadoAdicional ? `<div class="c b s" style="margin-top:2px">${escapeHtml(encabezadoAdicional)}</div>` : ''}
      <div class="c b" style="font-size:${fontSizePx + 2}px; margin-top:4px">DOCUMENTO DE CIERRE DE CAJA</div>
      <div class="c b" style="font-size:${fontSizePx + 1}px; margin: 2px 0 4px">${escapeHtml(numDoc)}</div>
      <div class="c">${escapeHtml(cierre.caja?.nombre || 'Caja POS')}</div>
      <div class="l"></div>
      <div class="r"><span>Comprobante:</span><span class="b">${escapeHtml(numDoc)}</span></div>
      <div class="r"><span>Cajero / Resp:</span><span>${escapeHtml(cierre.vendedorNombre || '—')}</span></div>
      <div class="r"><span>Apertura:</span><span>${escapeHtml(new Date(cierre.abiertaAt).toLocaleString('es-CO'))}</span></div>
      <div class="r"><span>Cierre:</span><span>${cierre.cerradaAt ? escapeHtml(new Date(cierre.cerradaAt).toLocaleString('es-CO')) : '—'}</span></div>
      <div class="l"></div>
      <div class="r"><span>Base Inicial Efectivo:</span><span class="b">${fmtCop(cierre.montoInicial)}</span></div>
      <div class="r"><span>Ventas Efectivo:</span><span>${fmtCop(cierre.totalEfectivo)}</span></div>
      <div class="r"><span>Total Ventas Turno:</span><span class="b">${fmtCop(cierre.totalVentas)}</span></div>
      <div class="l"></div>
      <div class="r"><span>Total Efectivo Sistema:</span><span class="b">${fmtCop(totalSistema)}</span></div>
      <div class="r"><span>Total Contado (Arqueo):</span><span class="b">${fmtCop(cierre.montoFinalDeclarado)}</span></div>
      <div class="r big" style="margin: 4px 0;">
        <span>Diferencia:</span>
        <span>${diferencia >= 0 ? '+' : ''}${fmtCop(diferencia)}</span>
      </div>
      <div class="l"></div>
      ${cierre.observacionesCierre ? `<div><strong>Notas:</strong> ${escapeHtml(cierre.observacionesCierre)}</div><div class="l"></div>` : ''}
      <div class="c" style="margin-top: 20px;">_______________________________<br/>Firma Responsable de Caja</div>
      <br/>
    </body>
    </html>
  `

  abrirYImprimirHtml(html, bodyWidthPx + 40, autoClose)
}
