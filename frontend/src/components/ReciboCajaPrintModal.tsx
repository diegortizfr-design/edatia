import { useEffect, useMemo, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Download, FileText, Loader2, Printer, X } from 'lucide-react'
import { getRecibo } from '../services/ventas.service'
import { getEmpresaConfig, getMediosPago } from '../services/configuracion.service'
import { getFormatosImpresion } from '../services/erp.service'
import { getMediaUrl } from '../services/api'
import {
  getPaperSpec,
  imprimirOrdenCompraEnIframe,
  mmToPx,
  resolveSheetMargins,
  type PaperSpec,
  type SheetMarginsMm,
} from '../utils/ocPrintLayout'
import { numeroALetrasCOP } from '../utils/numeroALetras'

interface ReciboCajaPrintModalProps {
  reciboId: number
  onClose: () => void
  autoDownloadPdf?: boolean
}

interface FilaDocumentoCruce {
  key: string
  tipo: string
  numero: string
  fecha: string | null
  valorDocumento: number
  valorAplicado: number
  saldoPendiente: number | null
}

interface ReciboPageChunk {
  pageNumber: number
  totalPages: number
  isFirstPage: boolean
  isLastPage: boolean
  filas: FilaDocumentoCruce[]
  showEndBlock: boolean
}

const MEDIO_PAGO_FALLBACK: Record<string, string> = {
  EFECTIVO: 'Efectivo',
  TRANSFERENCIA: 'Transferencia Bancaria',
  CHEQUE: 'Cheque',
  TARJETA_CREDITO: 'Tarjeta de Crédito',
  TARJETA_DEBITO: 'Tarjeta de Débito',
  NEQUI: 'Nequi',
  DAVIPLATA: 'Daviplata',
  MIXTO: 'Pago Mixto',
  OTRO: 'Otro',
}

function fmtCOP(n: number) {
  return new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    maximumFractionDigits: 0,
  }).format(Number(n || 0))
}

function formatNit(nit?: string | null, dv?: string | null) {
  if (!nit) return ''
  const trimmed = String(nit).trim()
  if (!dv || trimmed.includes('-')) return trimmed
  return `${trimmed}-${dv}`
}

function getRegimenFiscalLabel(empresa: any): string {
  const resps: string[] = Array.isArray(empresa?.responsabilidades) ? empresa.responsabilidades : []
  if (resps.includes('49') || resps.includes('R-49')) return 'No Responsable de IVA'
  if (resps.includes('48') || resps.includes('O-48')) return 'Responsable de IVA'
  if (resps.includes('O-47') || resps.includes('47') || empresa?.regimenFiscal === '47') {
    return 'Régimen Simple de Tributación'
  }
  if (empresa?.regimenFiscal === '49') return 'No Responsable de IVA'
  if (empresa?.regimenFiscal === '48') return 'Responsable de IVA'
  return 'No Responsable de IVA'
}

function fmtFechaColombia(date?: string | Date | null, withTime = false) {
  if (!date) return '—'
  const d = new Date(date)
  if (isNaN(d.getTime())) return '—'
  if (withTime) {
    return d.toLocaleString('es-CO', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
      timeZone: 'America/Bogota',
    })
  }
  return d.toLocaleDateString('es-CO', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'America/Bogota',
  })
}

function paginarFilasRecibo(
  filas: FilaDocumentoCruce[],
  paperSpec: PaperSpec,
  margins: SheetMarginsMm,
  hasContabilidad: boolean,
  numLineasContables: number,
  conceptoLen: number,
): ReciboPageChunk[] {
  const compact = paperSpec.isCompactSheet
  const FOOTER_MM = compact ? 11 : 13
  const usableBodyMm = Math.max(60, paperSpec.heightMm - margins.top - margins.bottom - FOOTER_MM)

  const HEADER_MM = compact ? 25 : 31
  const CLIENT_BLOCK_MM = compact ? 28 : 35
  const AMOUNT_BANNER_MM = compact ? 17 : 22
  const CONCEPTO_MM = (compact ? 11 : 14) + (conceptoLen > 95 ? 5 : 0)
  const CONT_BAR_MM = compact ? 11 : 14
  const TABLE_HEAD_MM = compact ? 11 : 13
  const SAFETY_MM = compact ? 5 : 8

  const page1MaxRowsMm = Math.max(
    18,
    usableBodyMm - HEADER_MM - CLIENT_BLOCK_MM - AMOUNT_BANNER_MM - CONCEPTO_MM - TABLE_HEAD_MM - SAFETY_MM,
  )
  const pageNMaxRowsMm = Math.max(
    36,
    usableBodyMm - HEADER_MM - CONT_BAR_MM - TABLE_HEAD_MM - SAFETY_MM,
  )

  const contabBlockMm = hasContabilidad
    ? (compact ? 14 : 18) + Math.min(numLineasContables, 6) * (compact ? 4.8 : 5.5)
    : 0
  const endBlockMm = (compact ? 38 : 50) + contabBlockMm
  const rowMm = compact ? 7.2 : 8.5

  const rawPages: Array<{
    isFirstPage: boolean
    filas: FilaDocumentoCruce[]
    usedMm: number
    budgetMm: number
    showEndBlock: boolean
  }> = []

  if (filas.length === 0) {
    const emptyTableH = compact ? 10 : 12
    const fitsEndOnPage1 = page1MaxRowsMm - emptyTableH >= endBlockMm
    rawPages.push({
      isFirstPage: true,
      filas: [],
      usedMm: emptyTableH,
      budgetMm: page1MaxRowsMm,
      showEndBlock: fitsEndOnPage1,
    })
    if (!fitsEndOnPage1) {
      rawPages.push({
        isFirstPage: false,
        filas: [],
        usedMm: 0,
        budgetMm: pageNMaxRowsMm,
        showEndBlock: true,
      })
    }
  } else {
    let currentFilas: FilaDocumentoCruce[] = []
    let usedMm = 0
    let isFirst = true
    let budget = page1MaxRowsMm

    for (const fila of filas) {
      if (currentFilas.length > 0 && usedMm + rowMm > budget) {
        rawPages.push({
          isFirstPage: isFirst,
          filas: currentFilas,
          usedMm,
          budgetMm: budget,
          showEndBlock: false,
        })
        isFirst = false
        budget = pageNMaxRowsMm
        currentFilas = [fila]
        usedMm = rowMm
      } else {
        currentFilas.push(fila)
        usedMm += rowMm
      }
    }

    if (currentFilas.length > 0) {
      rawPages.push({
        isFirstPage: isFirst,
        filas: currentFilas,
        usedMm,
        budgetMm: budget,
        showEndBlock: false,
      })
    }

    const last = rawPages[rawPages.length - 1]
    if (last.budgetMm - last.usedMm >= endBlockMm) {
      last.showEndBlock = true
    } else {
      rawPages.push({
        isFirstPage: false,
        filas: [],
        usedMm: 0,
        budgetMm: pageNMaxRowsMm,
        showEndBlock: true,
      })
    }
  }

  const totalPages = rawPages.length
  return rawPages.map((p, idx) => ({
    pageNumber: idx + 1,
    totalPages,
    isFirstPage: p.isFirstPage,
    isLastPage: idx === totalPages - 1,
    filas: p.filas,
    showEndBlock: p.showEndBlock,
  }))
}

export function ReciboCajaPrintModal({
  reciboId,
  onClose,
  autoDownloadPdf = false,
}: ReciboCajaPrintModalProps) {
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false)
  const [pdfError, setPdfError] = useState<string | null>(null)
  const autoTriggeredRef = useRef(false)

  const { data: recibo, isLoading, isError } = useQuery({
    queryKey: ['recibo-detalle', reciboId],
    queryFn: () => getRecibo(reciboId),
    enabled: !!reciboId,
  })

  const { data: empresaConfig } = useQuery({
    queryKey: ['empresa-config'],
    queryFn: getEmpresaConfig,
  })

  const { data: formatosImpresion = [] } = useQuery({
    queryKey: ['formatos-impresion'],
    queryFn: getFormatosImpresion,
  })

  const { data: mediosPagoList = [] } = useQuery({
    queryKey: ['config-medios-pago'],
    queryFn: getMediosPago,
  })

  const formatoCarta = Array.isArray(formatosImpresion)
    ? formatosImpresion.find((f: any) => f.tipo === 'CARTA')
    : undefined
  const paperSpec = getPaperSpec(formatoCarta?.tamanoHoja, formatoCarta?.orientacion)
  const sheetMargins = resolveSheetMargins(formatoCarta)
  const mostrarLogo = formatoCarta ? formatoCarta.mostrarLogo !== false : true
  const accentColor = formatoCarta?.colorAcento || '#4F46E5'

  const sheetPaddingPx = {
    top: mmToPx(sheetMargins.top),
    bottom: mmToPx(sheetMargins.bottom),
    left: mmToPx(sheetMargins.left),
    right: mmToPx(sheetMargins.right),
  }

  const medioPagoLabel = useMemo(() => {
    if (!recibo?.medioPago) return '—'
    const found = (mediosPagoList as any[]).find((m: any) => m.codigo === recibo.medioPago)
    return found?.nombre || MEDIO_PAGO_FALLBACK[recibo.medioPago] || recibo.medioPago
  }, [mediosPagoList, recibo?.medioPago])

  const empresaData = recibo?.empresa || empresaConfig || {
    nombre: 'EDATIA S.A.S',
    nit: '',
    digitoVerificacion: '',
    regimenFiscal: '49',
    responsabilidades: ['49'],
    telefono: '',
    email: '',
    correoFacturacion: '',
    direccion: '',
    municipio: '',
    logo: '',
  }

  const logoEmpresaSrc = (() => {
    const raw = empresaData?.logo
    if (!raw || typeof raw !== 'string') return ''
    const trimmed = raw.trim()
    if (!trimmed) return ''
    if (trimmed.startsWith('data:') || trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
      return trimmed
    }
    return getMediaUrl(trimmed, false)
  })()

  const empresaContactoLine = [
    empresaData?.telefono ? `Tel: ${empresaData.telefono}` : null,
    empresaData?.email || empresaData?.correoFacturacion
      ? `Correo: ${empresaData.email || empresaData.correoFacturacion}`
      : null,
    empresaData?.direccion ? `Dir: ${empresaData.direccion}` : null,
    empresaData?.municipio ? empresaData.municipio : null,
  ]
    .filter(Boolean)
    .join(' · ')

  const filasCruce: FilaDocumentoCruce[] = useMemo(() => {
    if (!recibo) return []
    const rows: FilaDocumentoCruce[] = []

    if (Array.isArray(recibo.aplicaciones) && recibo.aplicaciones.length > 0) {
      for (const ap of recibo.aplicaciones) {
        rows.push({
          key: `ap-${ap.id}`,
          tipo: 'Factura de Venta',
          numero: ap.factura?.numero || `FV #${ap.facturaId}`,
          fecha: ap.factura?.fecha || null,
          valorDocumento: Number(ap.factura?.total ?? ap.valor ?? 0),
          valorAplicado: Number(ap.valor ?? 0),
          saldoPendiente: ap.factura?.saldo !== undefined ? Number(ap.factura.saldo) : null,
        })
      }
    } else if (Array.isArray(recibo.facturasDirectas) && recibo.facturasDirectas.length > 0) {
      for (const f of recibo.facturasDirectas) {
        rows.push({
          key: `fd-${f.id}`,
          tipo: 'Factura Contado',
          numero: f.numero,
          fecha: f.fecha || null,
          valorDocumento: Number(f.total ?? 0),
          valorAplicado: Number(recibo.valor ?? f.total ?? 0),
          saldoPendiente: Number(f.saldo ?? 0),
        })
      }
    } else if (Array.isArray(recibo.ventasPos) && recibo.ventasPos.length > 0) {
      for (const vp of recibo.ventasPos) {
        rows.push({
          key: `pos-${vp.id}`,
          tipo: 'Ticket POS',
          numero: vp.numero,
          fecha: vp.fecha || null,
          valorDocumento: Number(vp.total ?? 0),
          valorAplicado: Number(recibo.valor ?? vp.total ?? 0),
          saldoPendiente: 0,
        })
      }
    }

    return rows
  }, [recibo])

  const totalValor = Number(recibo?.valor ?? 0)
  const totalAplicado = filasCruce.reduce((s, r) => s + r.valorAplicado, 0)
  const saldoAFavor = Math.max(0, totalValor - totalAplicado)
  const lineasContables: any[] = Array.isArray(recibo?.comprobante?.lineas) ? recibo.comprobante.lineas : []
  const esAnulado = String(recibo?.estado || '').toUpperCase() === 'ANULADO'

  const pages = useMemo(() => {
    if (!recibo) return []
    return paginarFilasRecibo(
      filasCruce,
      paperSpec,
      sheetMargins,
      lineasContables.length > 0,
      lineasContables.length,
      String(recibo.concepto || '').length,
    )
  }, [recibo, filasCruce, paperSpec, sheetMargins, lineasContables.length])

  const handleImprimir = () => {
    const element = document.getElementById('printable-voucher')
    if (!element) return
    imprimirOrdenCompraEnIframe(element, `Recibo de Caja ${recibo?.numero || reciboId}`, paperSpec)
  }

  const handleDescargarPDF = async () => {
    const element = document.getElementById('printable-voucher')
    if (!element) return

    setPdfError(null)
    setIsGeneratingPdf(true)
    element.classList.add('oc-pdf-export')
    try {
      if (typeof (window as any).html2pdf === 'undefined') {
        await new Promise<void>((resolve, reject) => {
          const script = document.createElement('script')
          script.src = 'https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js'
          script.onload = () => resolve()
          script.onerror = () => reject(new Error('No se pudo cargar la librería para exportar a PDF'))
          document.body.appendChild(script)
        })
      }

      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      )

      const safeNumero = String(recibo?.numero || reciboId).replace(/[^a-zA-Z0-9_-]/g, '_')
      const opt = {
        margin: 0,
        filename: `Recibo_Caja_${safeNumero}.pdf`,
        image: { type: 'jpeg', quality: 0.98 },
        html2canvas: {
          scale: 2,
          useCORS: true,
          logging: false,
          width: paperSpec.widthPx,
          windowWidth: paperSpec.widthPx,
          scrollX: 0,
          scrollY: 0,
        },
        jsPDF: {
          unit: 'mm',
          format: [paperSpec.widthMm, paperSpec.heightMm],
          orientation: paperSpec.jsPdfOrientation,
        },
        pagebreak: { mode: ['css'], after: '.oc-page-break' },
      }

      await (window as any).html2pdf().set(opt).from(element).save()
    } catch (err) {
      console.error('Error generando PDF de recibo:', err)
      setPdfError('No se pudo generar el PDF automáticamente. Puedes usar el botón Imprimir → Guardar como PDF.')
    } finally {
      element.classList.remove('oc-pdf-export')
      setIsGeneratingPdf(false)
    }
  }

  useEffect(() => {
    if (autoDownloadPdf && recibo && !isLoading && !autoTriggeredRef.current) {
      autoTriggeredRef.current = true
      const timer = setTimeout(() => {
        handleDescargarPDF()
      }, 350)
      return () => clearTimeout(timer)
    }
  }, [autoDownloadPdf, recibo, isLoading])

  const clienteDocStr = recibo?.cliente
    ? `${recibo.cliente.tipoDocumento || 'CC/NIT'}: ${recibo.cliente.numeroDocumento || 'N/A'}${
        recibo.cliente.digitoVerificacion ? `-${recibo.cliente.digitoVerificacion}` : ''
      }`
    : 'N/A'

  const clienteDirStr = [recibo?.cliente?.direccion, recibo?.cliente?.municipio]
    .filter(Boolean)
    .join(', ')

  const fechaReciboFmt = fmtFechaColombia(recibo?.fecha || recibo?.createdAt, true)
  const fechaReciboCorta = fmtFechaColombia(recibo?.fecha || recibo?.createdAt, false)

  return (
    <div className="fixed inset-0 bg-slate-900/65 backdrop-blur-sm flex flex-col justify-center items-center z-50 p-3 md:p-6 select-text">
      <div className="w-full max-w-[1160px] max-h-[92vh] bg-slate-100 rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col">
        {/* Barra superior de acciones */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 border-b border-slate-200 bg-white shrink-0">
          <div className="flex items-center gap-2.5 min-w-0 flex-wrap">
            <FileText className="text-indigo-600 shrink-0" size={18} />
            <h3 className="font-extrabold text-slate-800 text-sm truncate">
              Formato Gráfico — Recibo de Caja {recibo?.numero ? `(${recibo.numero})` : ''}
            </h3>
            {recibo && (
              <span
                className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-100 shrink-0"
                title="Configurado en Configuración → General → Formatos de Impresión"
              >
                {paperSpec.shortLabel} · {paperSpec.orientacion === 'HORIZONTAL' ? 'Horizontal' : 'Vertical'} · {pages.length}{' '}
                {pages.length === 1 ? 'hoja' : 'hojas'}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleImprimir}
              disabled={isLoading || !recibo}
              className="flex items-center gap-1.5 px-3.5 py-2 bg-slate-800 hover:bg-slate-900 disabled:opacity-50 text-white rounded-xl text-xs font-bold transition-all shadow-sm active:scale-95"
              title={`Imprimir en formato ${paperSpec.shortLabel}`}
            >
              <Printer size={14} /> Imprimir
            </button>
            <button
              type="button"
              onClick={handleDescargarPDF}
              disabled={isLoading || !recibo || isGeneratingPdf}
              className="flex items-center gap-1.5 px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold transition-all shadow-md active:scale-95"
              title="Descargar Recibo de Caja como archivo PDF"
            >
              {isGeneratingPdf ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
              {isGeneratingPdf ? 'Generando PDF...' : 'Descargar PDF'}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="flex items-center gap-1.5 px-3 py-2 border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 rounded-xl text-xs font-bold transition-all"
            >
              <X size={14} /> Cerrar
            </button>
          </div>
        </div>

        {pdfError && (
          <div className="px-5 py-2 bg-amber-50 border-b border-amber-200 text-amber-800 text-xs font-medium shrink-0">
            {pdfError}
          </div>
        )}

        {/* Viewport con hojas exactas */}
        <div className="flex-1 overflow-auto p-4 md:p-6 bg-slate-200/80">
          {isLoading ? (
            <div className="flex flex-col items-center justify-center py-24 text-slate-500 gap-2">
              <Loader2 size={28} className="animate-spin text-indigo-600" />
              <p className="text-xs font-semibold">Cargando formato gráfico del recibo...</p>
            </div>
          ) : isError || !recibo ? (
            <div className="max-w-md mx-auto bg-white rounded-xl border border-red-200 p-6 text-center text-red-600 text-sm">
              No se pudo cargar la información del recibo de caja.
            </div>
          ) : (
            <div
              id="printable-voucher"
              className="oc-sheets-stack mx-auto flex flex-col gap-6"
              style={{ width: `${paperSpec.widthPx}px` }}
            >
              {pages.map((page) => (
                <section
                  key={page.pageNumber}
                  className={`oc-sheet relative bg-white shadow-lg border border-slate-200/90 box-border flex flex-col text-slate-800 overflow-hidden ${
                    !page.isLastPage ? 'oc-page-break' : ''
                  }`}
                  style={{
                    width: `${paperSpec.widthPx}px`,
                    height: `${paperSpec.safeHeightPx}px`,
                    paddingTop: `${sheetPaddingPx.top}px`,
                    paddingBottom: `${sheetPaddingPx.bottom}px`,
                    paddingLeft: `${sheetPaddingPx.left}px`,
                    paddingRight: `${sheetPaddingPx.right}px`,
                  }}
                >
                  {/* Marca de agua ANULADO si aplica */}
                  {esAnulado && (
                    <div className="pointer-events-none select-none absolute inset-0 flex items-center justify-center z-10">
                      <span className="text-6xl font-black uppercase tracking-[0.25em] text-red-500/15 border-4 border-red-500/20 px-8 py-3 rounded-2xl -rotate-12">
                        ANULADO
                      </span>
                    </div>
                  )}

                  {/* Encabezado Oficial (repetido en todas las hojas) */}
                  <header
                    className={`flex justify-between items-start border-b border-slate-200 gap-4 shrink-0 ${
                      paperSpec.isCompactSheet ? 'pb-2 mb-2' : 'pb-3.5 mb-3.5'
                    }`}
                  >
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      {mostrarLogo && logoEmpresaSrc ? (
                        <img
                          src={logoEmpresaSrc}
                          alt={empresaData.nombre || 'Logo'}
                          crossOrigin="anonymous"
                          className={`${
                            paperSpec.isCompactSheet ? 'h-9 max-w-[105px]' : 'h-12 max-w-[130px]'
                          } object-contain rounded shrink-0`}
                        />
                      ) : (
                        <div
                          className={`${
                            paperSpec.isCompactSheet ? 'h-9 w-9 text-sm' : 'h-11 w-11 text-base'
                          } text-white flex items-center justify-center rounded-xl font-black shadow-sm shrink-0`}
                          style={{ backgroundColor: accentColor }}
                        >
                          {empresaData.nombre ? empresaData.nombre.charAt(0).toUpperCase() : 'E'}
                        </div>
                      )}
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <h2
                          className={`${
                            paperSpec.isCompactSheet ? 'text-[14px]' : 'text-[17px]'
                          } leading-tight font-extrabold tracking-tight uppercase break-words`}
                          style={{ color: accentColor }}
                        >
                          {empresaData.nombre || 'EDATIA S.A.S'}
                        </h2>
                        <p className={`${paperSpec.isCompactSheet ? 'text-[10px]' : 'text-[11px]'} text-slate-600 font-medium break-words`}>
                          NIT: {formatNit(empresaData.nit, empresaData.digitoVerificacion) || 'N/A'} ·{' '}
                          {getRegimenFiscalLabel(empresaData)}
                        </p>
                        {empresaContactoLine && (
                          <p className={`${paperSpec.isCompactSheet ? 'text-[9px]' : 'text-[10px]'} text-slate-500 leading-snug break-words`}>
                            {empresaContactoLine}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="text-right space-y-0.5 shrink-0 pl-2">
                      <div className="flex items-center justify-end gap-1.5">
                        {esAnulado && (
                          <span className="px-2 py-0.5 rounded-md text-[9px] font-extrabold bg-red-100 text-red-700 border border-red-200 uppercase">
                            ANULADO
                          </span>
                        )}
                        <div
                          className="px-2.5 py-0.5 rounded-md text-[9.5px] font-extrabold inline-block border uppercase tracking-wider"
                          style={{
                            color: accentColor,
                            borderColor: `${accentColor}40`,
                            backgroundColor: `${accentColor}12`,
                          }}
                        >
                          RECIBO DE CAJA
                        </div>
                      </div>
                      <h1 className={`${paperSpec.isCompactSheet ? 'text-[14px]' : 'text-[18px]'} font-bold font-mono text-slate-800 leading-tight`}>
                        {recibo.numero}
                      </h1>
                      <p className="text-[9px] text-slate-500 font-semibold">
                        {fechaReciboCorta} · Página {page.pageNumber} de {page.totalPages}
                      </p>
                    </div>
                  </header>

                  {/* Hoja 1: Datos del Cliente + Detalle de Recaudo + Banda de Valor en Letras */}
                  {page.isFirstPage ? (
                    <>
                      <div
                        className={`grid grid-cols-2 gap-4 leading-snug border-b border-slate-200 shrink-0 ${
                          paperSpec.isCompactSheet ? 'text-[10px] pb-2 mb-2' : 'text-[11px] pb-3 mb-3'
                        }`}
                      >
                        <div className="min-w-0 break-words">
                          <h4 className="font-bold text-slate-400 uppercase tracking-wider text-[9px] mb-1">
                            RECIBIMOS DE (CLIENTE)
                          </h4>
                          <div className="space-y-0.5 text-slate-600">
                            <p className={`font-bold text-slate-800 break-words ${paperSpec.isCompactSheet ? 'text-[11px]' : 'text-[12.5px]'}`}>
                              {recibo.cliente?.nombre || 'Consumidor Final'}
                            </p>
                            <p className="break-words">
                              <strong>{recibo.cliente?.tipoDocumento || 'NIT/CC'}:</strong>{' '}
                              {recibo.cliente?.numeroDocumento || 'N/A'}
                              {recibo.cliente?.digitoVerificacion ? `-${recibo.cliente.digitoVerificacion}` : ''}
                            </p>
                            {recibo.cliente?.email && (
                              <p className="break-words">
                                <strong>Correo:</strong> {recibo.cliente.email}
                              </p>
                            )}
                            {(recibo.cliente?.telefono || recibo.cliente?.celular) && (
                              <p className="break-words">
                                <strong>Teléfono:</strong> {recibo.cliente.telefono || recibo.cliente.celular}
                              </p>
                            )}
                            {clienteDirStr && (
                              <p className="break-words">
                                <strong>Dirección:</strong> {clienteDirStr}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="min-w-0 break-words">
                          <h4 className="font-bold text-slate-400 uppercase tracking-wider text-[9px] mb-1">
                            DETALLE DEL RECAUDO
                          </h4>
                          <div className="space-y-0.5 text-slate-600">
                            <p>
                              <strong>Fecha y Hora:</strong> {fechaReciboFmt}
                            </p>
                            <p>
                              <strong>Medio de Pago:</strong>{' '}
                              <span className="font-semibold text-slate-800">{medioPagoLabel}</span>
                            </p>
                            {recibo.referencia && (
                              <p className="break-words">
                                <strong>Referencia:</strong>{' '}
                                <span className="font-mono">{recibo.referencia}</span>
                              </p>
                            )}
                            {recibo.documentoConfig?.nombre && (
                              <p className="break-words">
                                <strong>Documento:</strong> {recibo.documentoConfig.nombre}
                              </p>
                            )}
                            {recibo.comprobante?.numero && (
                              <p>
                                <strong>Comprobante Contable:</strong>{' '}
                                <span className="font-mono font-semibold text-slate-700">
                                  {recibo.comprobante.numero}
                                </span>
                              </p>
                            )}
                            <p>
                              <strong>Estado:</strong>{' '}
                              <span
                                className={`font-bold uppercase ${
                                  esAnulado ? 'text-red-600' : 'text-emerald-700'
                                }`}
                              >
                                {recibo.estado || 'ACTIVO'}
                              </span>
                            </p>
                          </div>
                        </div>
                      </div>

                      {/* Banda destacada: Suma recibida + Valor en letras */}
                      <div
                        className={`rounded-xl border flex items-center justify-between gap-4 shrink-0 ${
                          paperSpec.isCompactSheet ? 'px-3.5 py-2 mb-2' : 'px-4 py-3 mb-3'
                        }`}
                        style={{
                          borderColor: `${accentColor}30`,
                          backgroundColor: `${accentColor}08`,
                        }}
                      >
                        <div className="min-w-0 flex-1">
                          <span className="block text-[8.5px] font-bold uppercase tracking-widest text-slate-400">
                            La suma de (en letras)
                          </span>
                          <p
                            className={`${
                              paperSpec.isCompactSheet ? 'text-[10px]' : 'text-[11px]'
                            } font-bold text-slate-800 uppercase leading-snug break-words mt-0.5`}
                          >
                            {numeroALetrasCOP(totalValor)}
                          </p>
                        </div>
                        <div className="text-right shrink-0 pl-3 border-l border-slate-200/80">
                          <span className="block text-[8.5px] font-bold uppercase tracking-widest text-slate-400">
                            Valor Recibido
                          </span>
                          <span
                            className={`${
                              paperSpec.isCompactSheet ? 'text-base' : 'text-xl'
                            } font-black font-mono tabular-nums`}
                            style={{ color: esAnulado ? '#DC2626' : accentColor }}
                          >
                            {fmtCOP(totalValor)}
                          </span>
                        </div>
                      </div>

                      {/* Concepto */}
                      <div
                        className={`bg-slate-50 border border-slate-200/80 rounded-xl shrink-0 ${
                          paperSpec.isCompactSheet ? 'px-3 py-1.5 mb-2 text-[10px]' : 'px-3.5 py-2.5 mb-3 text-[11px]'
                        }`}
                      >
                        <span className="font-bold text-slate-400 uppercase tracking-wider text-[8.5px] block mb-0.5">
                          Por Concepto de
                        </span>
                        <p className="text-slate-700 leading-snug break-words">
                          {recibo.concepto || 'Recibo de caja por concepto de abono / recaudo de cartera.'}
                        </p>
                      </div>
                    </>
                  ) : (
                    /* Hojas 2+: Barra compacta de continuación */
                    <div
                      className={`${
                        paperSpec.isCompactSheet ? 'mb-2 py-1.5 text-[9.5px]' : 'mb-3.5 py-2 text-[10.5px]'
                      } px-3 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-3 text-slate-600 shrink-0`}
                    >
                      <div className="min-w-0 truncate">
                        <strong className="text-slate-800">Cliente:</strong> {recibo.cliente?.nombre || 'N/A'}{' '}
                        <span className="text-slate-400">({clienteDocStr})</span>
                        <span className="mx-1.5 text-slate-300">|</span>
                        <strong className="text-slate-800">Valor:</strong> {fmtCOP(totalValor)}
                        <span className="mx-1.5 text-slate-300">|</span>
                        <strong className="text-slate-800">Medio:</strong> {medioPagoLabel}
                      </div>
                      <span
                        className="shrink-0 font-bold uppercase text-[8.5px] tracking-wider px-2 py-0.5 rounded border"
                        style={{
                          color: accentColor,
                          borderColor: `${accentColor}35`,
                          backgroundColor: `${accentColor}10`,
                        }}
                      >
                        Continuación
                      </span>
                    </div>
                  )}

                  {/* Cuerpo: Tabla de documentos aplicados / cruzados y bloque final */}
                  <div className="flex-1 min-h-0 flex flex-col">
                    {(page.filas.length > 0 || (page.isFirstPage && filasCruce.length === 0)) && (
                      <div className="space-y-1">
                        <h4 className="font-bold text-slate-400 uppercase tracking-wider text-[9px]">
                          {page.isFirstPage
                            ? 'Detalle de Documentos Cruzados / Aplicados'
                            : 'Detalle de Documentos Cruzados / Aplicados (Continuación)'}
                        </h4>
                        <table
                          className={`w-full table-fixed border-collapse ${
                            paperSpec.isCompactSheet ? 'text-[10px]' : 'text-[11px]'
                          }`}
                        >
                          <colgroup>
                            <col style={{ width: '24%' }} />
                            <col style={{ width: '18%' }} />
                            <col style={{ width: '16%' }} />
                            <col style={{ width: '14%' }} />
                            <col style={{ width: '14%' }} />
                            <col style={{ width: '14%' }} />
                          </colgroup>
                          <thead>
                            <tr className="bg-slate-50 border-y border-slate-200 text-slate-500 font-bold uppercase tracking-wider text-[8.5px]">
                              <th className="py-1.5 px-1.5 text-left">Tipo Documento</th>
                              <th className="py-1.5 px-1.5 text-left">N° Documento</th>
                              <th className="py-1.5 px-1.5 text-left">Fecha Doc.</th>
                              <th className="py-1.5 px-1.5 text-right">Valor Doc.</th>
                              <th className="py-1.5 px-1.5 text-right">Valor Abonado</th>
                              <th className="py-1.5 px-1.5 text-right">Saldo Actual</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {page.filas.length > 0 ? (
                              page.filas.map((fila) => (
                                <tr key={fila.key} className="text-slate-700 align-top">
                                  <td className={`${paperSpec.isCompactSheet ? 'py-1' : 'py-1.5'} px-1.5 font-medium text-slate-600 break-words`}>
                                    {fila.tipo}
                                  </td>
                                  <td className={`${paperSpec.isCompactSheet ? 'py-1' : 'py-1.5'} px-1.5 font-mono font-bold text-slate-800 break-words`}>
                                    {fila.numero}
                                  </td>
                                  <td className={`${paperSpec.isCompactSheet ? 'py-1' : 'py-1.5'} px-1.5 text-slate-500 whitespace-nowrap`}>
                                    {fmtFechaColombia(fila.fecha, false)}
                                  </td>
                                  <td className={`${paperSpec.isCompactSheet ? 'py-1' : 'py-1.5'} px-1.5 text-right whitespace-nowrap tabular-nums`}>
                                    {fmtCOP(fila.valorDocumento)}
                                  </td>
                                  <td className={`${paperSpec.isCompactSheet ? 'py-1' : 'py-1.5'} px-1.5 text-right font-bold text-slate-900 whitespace-nowrap tabular-nums`}>
                                    {fmtCOP(fila.valorAplicado)}
                                  </td>
                                  <td className={`${paperSpec.isCompactSheet ? 'py-1' : 'py-1.5'} px-1.5 text-right whitespace-nowrap tabular-nums text-slate-500`}>
                                    {fila.saldoPendiente !== null ? fmtCOP(fila.saldoPendiente) : '—'}
                                  </td>
                                </tr>
                              ))
                            ) : (
                              <tr>
                                <td
                                  colSpan={6}
                                  className="py-3 px-2 text-center text-slate-500 italic text-[10.5px]"
                                >
                                  Recaudo / anticipo general a cuenta del cliente (sin cruce directo a factura).
                                </td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    )}

                    {!page.isLastPage && (
                      <div className="mt-auto pt-2 text-right text-[9.5px] italic text-slate-400">
                        Continúa en la página {page.pageNumber + 1} de {page.totalPages} →
                      </div>
                    )}

                    {/* Bloque Final: Resumen de Recaudo + Imputación Contable + Firmas */}
                    {page.showEndBlock && (
                      <div className={`${paperSpec.isCompactSheet ? 'mt-2.5 space-y-2.5' : 'mt-4 space-y-4'} shrink-0`}>
                        {/* Resumen de totales */}
                        <div className="flex justify-end pt-2.5 border-t border-slate-200">
                          <div
                            className={`space-y-1 ${
                              paperSpec.isCompactSheet ? 'text-[10px]' : 'text-[11px]'
                            } text-slate-600 w-full max-w-[280px] tabular-nums`}
                          >
                            {filasCruce.length > 0 && (
                              <div className="flex justify-between gap-2">
                                <span>Total Aplicado a Documentos:</span>
                                <span className="font-medium whitespace-nowrap">{fmtCOP(totalAplicado)}</span>
                              </div>
                            )}
                            {filasCruce.length > 0 && saldoAFavor > 0 && (
                              <div className="flex justify-between gap-2 text-indigo-700">
                                <span>Anticipo / Saldo a Favor:</span>
                                <span className="font-medium whitespace-nowrap">{fmtCOP(saldoAFavor)}</span>
                              </div>
                            )}
                            <div
                              className={`flex justify-between gap-2 font-extrabold text-slate-900 border-t border-slate-200 pt-1.5 ${
                                paperSpec.isCompactSheet ? 'text-[11.5px]' : 'text-[13px]'
                              }`}
                            >
                              <span>Total Recibido:</span>
                              <span className="whitespace-nowrap">{fmtCOP(totalValor)}</span>
                            </div>
                          </div>
                        </div>

                        {/* Imputación Contable (si existe asiento) */}
                        {lineasContables.length > 0 && (
                          <div className="space-y-1">
                            <h5 className="font-bold text-slate-400 uppercase tracking-wider text-[8.5px]">
                              Imputación Contable ({recibo.comprobante?.numero})
                            </h5>
                            <table className="w-full table-fixed border-collapse text-[9.5px]">
                              <colgroup>
                                <col style={{ width: '16%' }} />
                                <col style={{ width: '50%' }} />
                                <col style={{ width: '17%' }} />
                                <col style={{ width: '17%' }} />
                              </colgroup>
                              <thead>
                                <tr className="bg-slate-50 border-y border-slate-200 text-slate-500 font-bold uppercase text-[8px]">
                                  <th className="py-1 px-1.5 text-left">Cuenta PUC</th>
                                  <th className="py-1 px-1.5 text-left">Nombre Cuenta</th>
                                  <th className="py-1 px-1.5 text-right">Débito</th>
                                  <th className="py-1 px-1.5 text-right">Crédito</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100">
                                {lineasContables.slice(0, 6).map((lin: any) => (
                                  <tr key={lin.id} className="text-slate-600">
                                    <td className="py-1 px-1.5 font-mono text-slate-700">
                                      {lin.cuenta?.codigo || '—'}
                                    </td>
                                    <td className="py-1 px-1.5 truncate">
                                      {lin.cuenta?.nombre || lin.descripcion}
                                    </td>
                                    <td className="py-1 px-1.5 text-right tabular-nums whitespace-nowrap">
                                      {Number(lin.debito || 0) > 0 ? fmtCOP(Number(lin.debito)) : '—'}
                                    </td>
                                    <td className="py-1 px-1.5 text-right tabular-nums whitespace-nowrap">
                                      {Number(lin.credito || 0) > 0 ? fmtCOP(Number(lin.credito)) : '—'}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}

                        {/* Bloque de Firmas */}
                        <div
                          className={`grid grid-cols-2 gap-10 text-center text-slate-500 ${
                            paperSpec.isCompactSheet ? 'pt-5 text-[10px]' : 'pt-10 text-[11px]'
                          }`}
                        >
                          <div className="space-y-0.5 border-t border-dashed border-slate-300 pt-2 max-w-[260px] mx-auto w-full">
                            <p className="font-bold text-slate-700">Elaborado / Recibido Por</p>
                            <p className="text-[9px] text-slate-400 truncate">
                              {recibo.elaboradoPor?.nombre || recibo.elaboradoPor?.usuario || empresaData.nombre}
                            </p>
                            <p className="text-[9px] text-slate-400">Caja / Tesorería</p>
                          </div>
                          <div className="space-y-0.5 border-t border-dashed border-slate-300 pt-2 max-w-[260px] mx-auto w-full">
                            <p className="font-bold text-slate-700">Firma y C.C. / NIT (Quien Entrega)</p>
                            <p className="text-[9px] text-slate-400 truncate">
                              {recibo.cliente?.nombre || 'Cliente'}
                            </p>
                            <p className="text-[9px] text-slate-400">{clienteDocStr}</p>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Pie de Página Fijo (en TODAS las hojas) */}
                  <footer className="mt-auto pt-2 border-t border-slate-200 flex items-center justify-between gap-4 text-[9px] text-slate-400 shrink-0">
                    <div className="min-w-0 truncate">
                      {empresaData.nombre || 'EDATIA S.A.S'} · NIT{' '}
                      {formatNit(empresaData.nit, empresaData.digitoVerificacion) || 'N/A'} · Recibo de Caja{' '}
                      {recibo.numero}
                    </div>
                    <div className="shrink-0 font-bold text-slate-500 tabular-nums">
                      Página {page.pageNumber} de {page.totalPages}
                    </div>
                  </footer>
                </section>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Estilos específicos para exportación exacta a PDF (sin gap ni sombras entre hojas) */}
      <style>{`
        #printable-voucher.oc-pdf-export {
          width: ${paperSpec.widthPx}px !important;
          margin: 0 !important;
          padding: 0 !important;
          gap: 0 !important;
          background: #ffffff !important;
        }
        #printable-voucher.oc-pdf-export .oc-sheet {
          width: ${paperSpec.widthPx}px !important;
          height: ${paperSpec.safeHeightPx}px !important;
          min-height: ${paperSpec.safeHeightPx}px !important;
          max-height: ${paperSpec.safeHeightPx}px !important;
          margin: 0 !important;
          border: none !important;
          box-shadow: none !important;
          border-radius: 0 !important;
        }
      `}</style>
    </div>
  )
}
