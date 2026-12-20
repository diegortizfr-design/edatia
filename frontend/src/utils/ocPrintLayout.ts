/**
 * Motor dinámico de geometría de hoja, paginación multipágina e impresión limpia
 * para documentos gráficos PDF (Orden de Compra, etc.) respetando la configuración
 * de Tamaño de Hoja, Orientación y Márgenes definida en:
 * Configuración → General → Formatos de Impresión.
 */

export type TamanoHoja = 'CARTA' | 'A4' | 'OFICIO' | 'MEDIA_CARTA'
export type OrientacionHoja = 'VERTICAL' | 'HORIZONTAL'

export interface PaperSizeOption {
  value: TamanoHoja
  label: string
  shortLabel: string
  /** Dimensiones en orientación vertical (ancho × alto en mm) */
  widthMm: number
  heightMm: number
  defaultOrientacion: OrientacionHoja
  dimensionsHint: string
}

export const TAMANOS_HOJA_OPTIONS: PaperSizeOption[] = [
  {
    value: 'CARTA',
    label: 'Carta (Letter)',
    shortLabel: 'Carta',
    widthMm: 215.9,
    heightMm: 279.4,
    defaultOrientacion: 'VERTICAL',
    dimensionsHint: '215.9 × 279.4 mm',
  },
  {
    value: 'A4',
    label: 'A4 Estándar',
    shortLabel: 'A4',
    widthMm: 210,
    heightMm: 297,
    defaultOrientacion: 'VERTICAL',
    dimensionsHint: '210 × 297 mm',
  },
  {
    value: 'OFICIO',
    label: 'Oficio (Legal)',
    shortLabel: 'Oficio',
    widthMm: 215.9,
    heightMm: 355.6,
    defaultOrientacion: 'VERTICAL',
    dimensionsHint: '215.9 × 355.6 mm',
  },
  {
    value: 'MEDIA_CARTA',
    label: 'Media Carta',
    shortLabel: 'Media Carta',
    widthMm: 139.7,
    heightMm: 215.9,
    defaultOrientacion: 'HORIZONTAL',
    dimensionsHint: '215.9 × 139.7 mm (media hoja)',
  },
]

export interface PaperSpec {
  tamanoHoja: TamanoHoja
  orientacion: OrientacionHoja
  label: string
  shortLabel: string
  widthMm: number
  heightMm: number
  widthPx: number
  heightPx: number
  /** Altura en px con 2px de margen de seguridad para evitar hoja en blanco extra en html2pdf */
  safeHeightPx: number
  jsPdfOrientation: 'portrait' | 'landscape'
  isCompactSheet: boolean
}

export interface SheetMarginsMm {
  top: number
  bottom: number
  left: number
  right: number
}

export interface OcPageChunk<T = any> {
  pageNumber: number
  totalPages: number
  isFirstPage: boolean
  isLastPage: boolean
  items: T[]
  showTotalsAndSignatures: boolean
}

export interface PaginarOcOptions {
  paperSpec: PaperSpec
  margins: SheetMarginsMm
  notas?: string | null
  headerExtraMm?: number
  proveedorExtraMm?: number
}

export const MM_TO_PX = 96 / 25.4 // 3.7795275591 px/mm

export function mmToPx(mm: number): number {
  return Math.round(mm * MM_TO_PX)
}

/**
 * Resuelve dimensiones exactas en mm y px según tamaño de hoja y orientación.
 * Garantiza que VERTICAL siempre tenga alto > ancho y HORIZONTAL ancho > alto.
 */
export function getPaperSpec(
  tamanoRaw?: string | null,
  orientacionRaw?: string | null,
): PaperSpec {
  const code = String(tamanoRaw || 'CARTA').toUpperCase() as TamanoHoja
  const base =
    TAMANOS_HOJA_OPTIONS.find((o) => o.value === code) || TAMANOS_HOJA_OPTIONS[0]

  const orientCode = String(
    orientacionRaw || base.defaultOrientacion || 'VERTICAL',
  ).toUpperCase()
  const orientacion: OrientacionHoja =
    orientCode === 'HORIZONTAL' ? 'HORIZONTAL' : 'VERTICAL'

  const shortSide = Math.min(base.widthMm, base.heightMm)
  const longSide = Math.max(base.widthMm, base.heightMm)

  const widthMm = orientacion === 'HORIZONTAL' ? longSide : shortSide
  const heightMm = orientacion === 'HORIZONTAL' ? shortSide : longSide

  const widthPx = mmToPx(widthMm)
  const heightPx = mmToPx(heightMm)

  return {
    tamanoHoja: base.value,
    orientacion,
    label: base.label,
    shortLabel: base.shortLabel,
    widthMm,
    heightMm,
    widthPx,
    heightPx,
    safeHeightPx: Math.max(240, heightPx - 2),
    jsPdfOrientation: widthMm > heightMm ? 'landscape' : 'portrait',
    isCompactSheet: heightMm <= 175,
  }
}

function clampMargin(val: any, fallback: number): number {
  const n = Number(val)
  if (!Number.isFinite(n)) return fallback
  return Math.min(24, Math.max(6, Math.round(n)))
}

/**
 * Normaliza márgenes configurados en Formatos de Impresión para evitar valores extremos.
 */
export function resolveSheetMargins(formato?: any): SheetMarginsMm {
  return {
    top: clampMargin(formato?.margenSup, 10),
    bottom: clampMargin(formato?.margenInf, 10),
    left: clampMargin(formato?.margenIzq, 11),
    right: clampMargin(formato?.margenDer, 11),
  }
}

/**
 * Estima la altura (en mm) de una fila según el ancho real útil de la hoja elegida.
 */
function estimateItemRowHeightMm(item: any, usableWidthMm: number, compact: boolean): number {
  const skuText = String(item?.variante?.sku || item?.producto?.sku || '').trim()
  const nombre = String(item?.producto?.nombre || '').trim()
  const variante = item?.variante?.nombre ? ` [${item.variante.nombre}]` : ''
  const descText = `${nombre}${variante}`

  // Proporciones de tabla: SKU 13%, Descripción 34%
  const skuWidthMm = usableWidthMm * 0.13
  const descWidthMm = usableWidthMm * 0.34

  const skuCharsPerLine = Math.max(8, Math.floor(skuWidthMm / 2.0))
  const descCharsPerLine = Math.max(16, Math.floor(descWidthMm / 1.95))

  const skuLines = Math.max(1, Math.ceil(skuText.length / skuCharsPerLine))
  const descLines = Math.max(1, Math.ceil(descText.length / descCharsPerLine))
  const lines = Math.max(skuLines, descLines)

  const basePad = compact ? 3.2 : 4.2
  const lineH = compact ? 3.9 : 4.4
  return basePad + lines * lineH
}

/**
 * Estima la altura (en mm) del bloque final (Notas + Totales + Firmas).
 */
function estimateEndBlockHeightMm(
  notas: string | null | undefined,
  usableWidthMm: number,
  compact: boolean,
): number {
  const notasText = (notas || '').trim()
  const charsPerLine = Math.max(24, Math.floor((usableWidthMm * 0.46) / 1.95))
  const notasParagraphs = notasText ? notasText.split(/\r?\n/) : ['']
  const notasLines = notasParagraphs.reduce(
    (acc, line) => acc + Math.max(1, Math.ceil(line.length / charsPerLine)),
    0,
  )
  const extraNotasLines = Math.max(0, notasLines - 3)
  const baseBlock = compact ? 54 : 74
  return baseBlock + extraNotasLines * 4.0
}

/**
 * Divide los ítems de una Orden de Compra en hojas exactas según el tamaño de hoja,
 * orientación y márgenes configurados dinámicamente por la empresa.
 */
export function paginarItemsOC<T = any>(
  items: T[],
  options: PaginarOcOptions,
): OcPageChunk<T>[] {
  const safeItems = Array.isArray(items) ? items : []
  const { paperSpec, margins } = options
  const compact = paperSpec.isCompactSheet
  const headerExtraMm = options.headerExtraMm ?? 0
  const proveedorExtraMm = options.proveedorExtraMm ?? 0

  const usableWidthMm = Math.max(90, paperSpec.widthMm - margins.left - margins.right)
  const FOOTER_MM = compact ? 11 : 13
  const usableBodyMm = Math.max(
    70,
    paperSpec.heightMm - margins.top - margins.bottom - FOOTER_MM,
  )

  const HEADER_MM = (compact ? 25 : 31) + headerExtraMm
  const PAGE1_INFO_MM = (compact ? 30 : 38) + proveedorExtraMm
  const CONT_BAR_MM = compact ? 11 : 14
  const TABLE_HEAD_MM = compact ? 11 : 14
  const SAFETY_BUFFER_MM = compact ? 5 : 9

  const page1MaxRowsMm = Math.max(
    24,
    usableBodyMm - HEADER_MM - PAGE1_INFO_MM - TABLE_HEAD_MM - SAFETY_BUFFER_MM,
  )
  const pageNMaxRowsMm = Math.max(
    36,
    usableBodyMm - HEADER_MM - CONT_BAR_MM - TABLE_HEAD_MM - SAFETY_BUFFER_MM,
  )

  const endBlockMm = estimateEndBlockHeightMm(options.notas, usableWidthMm, compact)

  const rawPages: Array<{
    isFirstPage: boolean
    items: T[]
    usedRowsMm: number
    budgetMm: number
    showTotalsAndSignatures: boolean
  }> = []

  if (safeItems.length === 0) {
    rawPages.push({
      isFirstPage: true,
      items: [],
      usedRowsMm: 0,
      budgetMm: page1MaxRowsMm,
      showTotalsAndSignatures: true,
    })
  } else {
    let currentItems: T[] = []
    let currentUsedMm = 0
    let isFirst = true
    let currentBudget = page1MaxRowsMm

    for (const item of safeItems) {
      const rowH = estimateItemRowHeightMm(item, usableWidthMm, compact)

      if (currentItems.length > 0 && currentUsedMm + rowH > currentBudget) {
        rawPages.push({
          isFirstPage: isFirst,
          items: currentItems,
          usedRowsMm: currentUsedMm,
          budgetMm: currentBudget,
          showTotalsAndSignatures: false,
        })
        isFirst = false
        currentBudget = pageNMaxRowsMm
        currentItems = [item]
        currentUsedMm = rowH
      } else {
        currentItems.push(item)
        currentUsedMm += rowH
      }
    }

    if (currentItems.length > 0) {
      rawPages.push({
        isFirstPage: isFirst,
        items: currentItems,
        usedRowsMm: currentUsedMm,
        budgetMm: currentBudget,
        showTotalsAndSignatures: false,
      })
    }

    const lastPage = rawPages[rawPages.length - 1]
    const remainingMm = lastPage.budgetMm - lastPage.usedRowsMm

    if (remainingMm >= endBlockMm) {
      lastPage.showTotalsAndSignatures = true
    } else {
      rawPages.push({
        isFirstPage: false,
        items: [],
        usedRowsMm: 0,
        budgetMm: pageNMaxRowsMm,
        showTotalsAndSignatures: true,
      })
    }
  }

  const totalPages = rawPages.length
  return rawPages.map((p, idx) => ({
    pageNumber: idx + 1,
    totalPages,
    isFirstPage: p.isFirstPage,
    isLastPage: idx === totalPages - 1,
    items: p.items,
    showTotalsAndSignatures: p.showTotalsAndSignatures,
  }))
}

/**
 * Imprime exclusivamente las hojas `.oc-sheet` dentro de un iframe aislado,
 * respetando exactamente el tamaño de hoja y orientación configurados.
 */
export function imprimirOrdenCompraEnIframe(
  sourceEl: HTMLElement,
  titulo: string,
  paperSpec: PaperSpec,
): void {
  const iframe = document.createElement('iframe')
  iframe.style.position = 'fixed'
  iframe.style.right = '0'
  iframe.style.bottom = '0'
  iframe.style.width = '0'
  iframe.style.height = '0'
  iframe.style.border = '0'
  iframe.style.visibility = 'hidden'
  document.body.appendChild(iframe)

  const doc = iframe.contentDocument || iframe.contentWindow?.document
  if (!doc || !iframe.contentWindow) {
    document.body.removeChild(iframe)
    window.print()
    return
  }

  const headStyles = Array.from(
    document.querySelectorAll('link[rel="stylesheet"], style'),
  )
    .map((el) => el.outerHTML)
    .join('\n')

  const safeTitle = titulo.replace(/[<>]/g, '')
  const printHeightMm = Number((paperSpec.heightMm - 0.5).toFixed(2))

  doc.open()
  doc.write(`<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <title>${safeTitle}</title>
  ${headStyles}
  <style>
    @page {
      size: ${paperSpec.widthMm}mm ${paperSpec.heightMm}mm;
      margin: 0;
    }
    html, body {
      margin: 0 !important;
      padding: 0 !important;
      background: #ffffff !important;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    #printable-voucher,
    .oc-sheets-stack {
      display: block !important;
      width: ${paperSpec.widthMm}mm !important;
      margin: 0 !important;
      padding: 0 !important;
      gap: 0 !important;
      background: #ffffff !important;
    }
    .oc-sheet {
      width: ${paperSpec.widthMm}mm !important;
      height: ${printHeightMm}mm !important;
      min-height: ${printHeightMm}mm !important;
      max-height: ${printHeightMm}mm !important;
      margin: 0 !important;
      box-shadow: none !important;
      border: none !important;
      border-radius: 0 !important;
      overflow: hidden !important;
      box-sizing: border-box !important;
      page-break-after: always !important;
      break-after: page !important;
      page-break-inside: avoid !important;
      break-inside: avoid !important;
    }
    .oc-sheet:last-child {
      page-break-after: auto !important;
      break-after: auto !important;
    }
  </style>
</head>
<body>
  ${sourceEl.outerHTML}
</body>
</html>`)
  doc.close()

  let printed = false
  const triggerPrint = () => {
    if (printed) return
    printed = true
    try {
      iframe.contentWindow?.focus()
      iframe.contentWindow?.print()
    } finally {
      setTimeout(() => {
        if (iframe.parentNode) {
          iframe.parentNode.removeChild(iframe)
        }
      }, 1500)
    }
  }

  const imgs = Array.from(doc.querySelectorAll('img'))
  if (imgs.length === 0) {
    setTimeout(triggerPrint, 120)
    return
  }

  let pending = imgs.length
  const onAssetDone = () => {
    pending -= 1
    if (pending <= 0) {
      setTimeout(triggerPrint, 80)
    }
  }

  imgs.forEach((img) => {
    if (img.complete) {
      onAssetDone()
    } else {
      img.addEventListener('load', onAssetDone, { once: true })
      img.addEventListener('error', onAssetDone, { once: true })
    }
  })

  setTimeout(triggerPrint, 1800)
}

/**
 * Carga html2pdf.js si aún no está disponible en window.
 */
async function ensureHtml2PdfLoaded(): Promise<any> {
  if (typeof (window as any).html2pdf !== 'undefined') {
    return (window as any).html2pdf
  }
  await new Promise<void>((resolve, reject) => {
    const script = document.createElement('script')
    script.src = 'https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js'
    script.onload = () => resolve()
    script.onerror = () => reject(new Error('No se pudo cargar la librería para exportar a PDF'))
    document.body.appendChild(script)
  })
  return (window as any).html2pdf
}

/**
 * Espera la carga de las imágenes (ej. logo) antes de capturar el PDF.
 */
async function waitForImages(root: HTMLElement, timeoutMs = 1800): Promise<void> {
  const imgs = Array.from(root.querySelectorAll('img'))
  if (imgs.length === 0) return

  await Promise.race([
    Promise.all(
      imgs.map(
        (img) =>
          new Promise<void>((resolve) => {
            if (img.complete) return resolve()
            img.addEventListener('load', () => resolve(), { once: true })
            img.addEventListener('error', () => resolve(), { once: true })
          }),
      ),
    ),
    new Promise<void>((resolve) => setTimeout(resolve, timeoutMs)),
  ])
}

/**
 * Exporta a PDF un contenedor de hojas `.oc-sheet` sin desplazamientos horizontales
 * ni recortes por centrado (`margin: auto`) del contenedor interno de html2pdf.js.
 */
export async function exportarDocumentoGraficoPDF(
  sourceEl: HTMLElement,
  filename: string,
  paperSpec: PaperSpec,
): Promise<void> {
  const html2pdf = await ensureHtml2PdfLoaded()
  await waitForImages(sourceEl)

  // Clonar el contenido para no alterar ni parpadear la vista previa en el modal
  const clone = sourceEl.cloneNode(true) as HTMLElement
  clone.id = 'oc-pdf-export-clone'
  clone.classList.remove('mx-auto', 'gap-6')
  clone.classList.add('oc-pdf-export')
  clone.style.width = `${paperSpec.widthPx}px`
  clone.style.margin = '0'
  clone.style.padding = '0'
  clone.style.gap = '0'
  clone.style.background = '#ffffff'

  clone.querySelectorAll<HTMLElement>('.oc-sheet').forEach((sheet) => {
    sheet.style.width = `${paperSpec.widthPx}px`
    sheet.style.height = `${paperSpec.safeHeightPx}px`
    sheet.style.minHeight = `${paperSpec.safeHeightPx}px`
    sheet.style.maxHeight = `${paperSpec.safeHeightPx}px`
    sheet.style.margin = '0'
    sheet.style.border = 'none'
    sheet.style.boxShadow = 'none'
    sheet.style.borderRadius = '0'
  })

  // Forzar el contenedor interno de html2pdf a iniciar exactamente en (0, 0) sin margin: auto
  const styleFix = document.createElement('style')
  styleFix.setAttribute('data-oc-pdf-fix', '1')
  styleFix.textContent = `
    .html2pdf__overlay {
      position: fixed !important;
      left: 0 !important;
      top: 0 !important;
      right: auto !important;
      width: ${paperSpec.widthPx}px !important;
    }
    .html2pdf__container {
      position: absolute !important;
      left: 0 !important;
      top: 0 !important;
      right: auto !important;
      margin: 0 !important;
      padding: 0 !important;
      width: ${paperSpec.widthPx}px !important;
    }
  `
  document.head.appendChild(styleFix)

  try {
    const opt = {
      margin: 0,
      filename,
      image: { type: 'jpeg', quality: 0.98 },
      html2canvas: {
        scale: 2,
        useCORS: true,
        logging: false,
        x: 0,
        y: 0,
        scrollX: 0,
        scrollY: 0,
        width: paperSpec.widthPx,
        windowWidth: paperSpec.widthPx,
        onclone: (clonedDoc: Document) => {
          const overlay = clonedDoc.querySelector<HTMLElement>('.html2pdf__overlay')
          if (overlay) {
            overlay.style.left = '0px'
            overlay.style.top = '0px'
            overlay.style.right = 'auto'
            overlay.style.width = `${paperSpec.widthPx}px`
          }
          const container = clonedDoc.querySelector<HTMLElement>('.html2pdf__container')
          if (container) {
            container.style.left = '0px'
            container.style.top = '0px'
            container.style.right = 'auto'
            container.style.margin = '0px'
            container.style.padding = '0px'
            container.style.width = `${paperSpec.widthPx}px`
          }
        },
      },
      jsPDF: {
        unit: 'mm',
        format: [paperSpec.widthMm, paperSpec.heightMm],
        orientation: paperSpec.jsPdfOrientation,
      },
      pagebreak: { mode: ['css'], after: '.oc-page-break' },
    }

    await html2pdf().set(opt).from(clone).save()
  } finally {
    styleFix.remove()
  }
}
