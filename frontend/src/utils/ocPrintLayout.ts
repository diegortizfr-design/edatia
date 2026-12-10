/**
 * Motor de paginación A4 y utilidad de impresión limpia para Orden de Compra (OC).
 * Garantiza que cada hoja respete encabezado, tabla, totales/firmas y pie de página
 * sin desbordes horizontales ni cortes verticales en múltiples páginas.
 */

export interface OcPageChunk<T = any> {
  pageNumber: number
  totalPages: number
  isFirstPage: boolean
  isLastPage: boolean
  items: T[]
  showTotalsAndSignatures: boolean
}

export interface PaginarOcOptions {
  notas?: string | null
  headerExtraMm?: number
  proveedorExtraMm?: number
}

/**
 * Calcula la tasa real de IVA (%) de un ítem de Orden de Compra a partir del
 * IVA liquidado en el registro (evita mostrar 19% cuando la OC se creó sin IVA).
 */
export function calcularTasaIvaItem(item: any): number {
  const ivaValor = Number(item?.ivaValor || 0)
  if (ivaValor <= 0) return 0

  const subtotal = Number(item?.subtotal || 0)
  if (subtotal > 0) {
    return Math.round((ivaValor / subtotal) * 100)
  }

  const cant = parseFloat(String(item?.cantidad || 0))
  const costo = parseFloat(String(item?.costoUnitario || 0))
  const dcto = parseFloat(String(item?.descuentoPct || 0))
  const base = cant * costo * (1 - dcto / 100)
  if (base > 0) {
    return Math.round((ivaValor / base) * 100)
  }

  if (item?.producto?.tipoIva === 'GRAVADO_19') return 19
  if (item?.producto?.tipoIva === 'GRAVADO_5') return 5
  return 0
}

/**
 * Estima la altura (en mm) de una fila de la tabla de ítems considerando
 * el ancho fijo de cada columna en A4 (188 mm útiles: SKU 13%, Descripción 35%).
 */
function estimateItemRowHeightMm(item: any): number {
  const skuText = String(item?.variante?.sku || item?.producto?.sku || '').trim()
  const nombre = String(item?.producto?.nombre || '').trim()
  const variante = item?.variante?.nombre ? ` [${item.variante.nombre}]` : ''
  const descText = `${nombre}${variante}`

  // Estimación conservadora de caracteres por línea para evitar desbordes sobre el pie de página
  const skuLines = Math.max(1, Math.ceil(skuText.length / 12))
  const descLines = Math.max(1, Math.ceil(descText.length / 33))
  const lines = Math.max(skuLines, descLines)

  // Padding vertical (py-1.5 ≈ 3.2 mm) + borde + 4.4 mm por línea de texto
  return 4.2 + lines * 4.4
}

/**
 * Estima la altura (en mm) del bloque final (Notas + Totales + Firmas).
 */
function estimateEndBlockHeightMm(notas?: string | null): number {
  const notasText = (notas || '').trim()
  const notasParagraphs = notasText ? notasText.split(/\r?\n/) : ['']
  const notasLines = notasParagraphs.reduce(
    (acc, line) => acc + Math.max(1, Math.ceil(line.length / 44)),
    0,
  )
  const extraNotasLines = Math.max(0, notasLines - 3)
  // Totales + caja de notas (~36mm) + espacio y bloque de firmas (~34mm) + holgura (6mm)
  return 76 + extraNotasLines * 4.2
}

/**
 * Divide los ítems de una Orden de Compra en hojas A4 exactas (210 × 297 mm),
 * reservando siempre espacio para encabezado repetido, barra de continuación
 * en hojas 2+, encabezados de tabla, bloque final de totales/firmas y pie de página fijo.
 */
export function paginarItemsOC<T = any>(
  items: T[],
  options: PaginarOcOptions = {},
): OcPageChunk<T>[] {
  const safeItems = Array.isArray(items) ? items : []
  const headerExtraMm = options.headerExtraMm ?? 0
  const proveedorExtraMm = options.proveedorExtraMm ?? 0

  // Hoja A4 útil: 296 mm - 20 mm (padding sup/inf) - 14 mm (pie de página fijo) = 262 mm
  const USABLE_BODY_MM = 262
  const HEADER_MM = 31 + headerExtraMm
  const PAGE1_INFO_MM = 38 + proveedorExtraMm
  const CONT_BAR_MM = 14
  const TABLE_HEAD_MM = 14
  const SAFETY_BUFFER_MM = 10

  // Presupuesto vertical disponible para filas de ítems en página 1 vs páginas 2+
  const page1MaxRowsMm = Math.max(
    90,
    USABLE_BODY_MM - HEADER_MM - PAGE1_INFO_MM - TABLE_HEAD_MM - SAFETY_BUFFER_MM,
  )
  const pageNMaxRowsMm = Math.max(
    110,
    USABLE_BODY_MM - HEADER_MM - CONT_BAR_MM - TABLE_HEAD_MM - SAFETY_BUFFER_MM,
  )

  const endBlockMm = estimateEndBlockHeightMm(options.notas)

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
      const rowH = estimateItemRowHeightMm(item)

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

    // Verificar si el bloque de Totales + Notas + Firmas cabe limpiamente en la última hoja
    const lastPage = rawPages[rawPages.length - 1]
    const remainingMm = lastPage.budgetMm - lastPage.usedRowsMm

    if (remainingMm >= endBlockMm) {
      lastPage.showTotalsAndSignatures = true
    } else {
      // Enviar Totales + Notas + Firmas a una nueva hoja limpia con encabezado y pie respetados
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
 * Imprime exclusivamente las hojas `.oc-sheet` dentro de un iframe oculto aislado,
 * evitando recortes por el layout del ERP, barras laterales o márgenes duplicados.
 */
export function imprimirOrdenCompraEnIframe(sourceEl: HTMLElement, titulo: string): void {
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

  // Clonar hojas de estilo activas (Tailwind / fuentes) para fidelidad 100%
  const headStyles = Array.from(
    document.querySelectorAll('link[rel="stylesheet"], style'),
  )
    .map((el) => el.outerHTML)
    .join('\n')

  const safeTitle = titulo.replace(/[<>]/g, '')

  doc.open()
  doc.write(`<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <title>${safeTitle}</title>
  ${headStyles}
  <style>
    @page {
      size: A4 portrait;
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
      width: 210mm !important;
      margin: 0 !important;
      padding: 0 !important;
      gap: 0 !important;
      background: #ffffff !important;
    }
    .oc-sheet {
      width: 210mm !important;
      height: 296.5mm !important;
      min-height: 296.5mm !important;
      max-height: 296.5mm !important;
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

  // Esperar carga de imágenes (logo de empresa) antes de abrir el diálogo de impresión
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

  // Fallback de seguridad si alguna imagen externa tarda demasiado
  setTimeout(triggerPrint, 1800)
}
