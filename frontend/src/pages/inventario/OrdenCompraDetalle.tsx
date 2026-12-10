import { useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  getOrdenCompra, aprobarOrdenCompra, rechazarOrdenCompra, anularOrdenCompra, recibirOrdenCompra,
} from '../../services/inventario.service'
import { getDocumentosConfig, getEmpresaConfig } from '../../services/configuracion.service'
import { getFormatosImpresion } from '../../services/erp.service'
import { ArrowLeft, CheckCircle, XCircle, Package, Clock, AlertTriangle, ChevronDown, ChevronUp, Printer, FileText, Download, Loader2, RotateCcw } from 'lucide-react'
import { getApiError, getMediaUrl } from '../../services/api'
import { fmtCantidad } from '../../lib/utils'
import {
  getPaperSpec,
  imprimirOrdenCompraEnIframe,
  mmToPx,
  paginarItemsOC,
  resolveSheetMargins,
} from '../../utils/ocPrintLayout'

const ESTADOS: Record<string, { label: string; color: string }> = {
  BORRADOR:         { label: 'Borrador',    color: 'bg-slate-100 text-slate-600' },
  APROBADA:         { label: 'Aprobada',    color: 'bg-blue-100 text-blue-700 border-blue-200' },
  RECHAZADA:        { label: 'Rechazada',   color: 'bg-rose-100 text-rose-700 border-rose-200' },
  ENVIADA:          { label: 'Enviada',     color: 'bg-indigo-100 text-indigo-700' },
  RECIBIDA_PARCIAL: { label: 'Parcial',     color: 'bg-amber-100 text-amber-700' },
  RECIBIDA:         { label: 'Recibida',    color: 'bg-green-100 text-green-700' },
  ANULADA:          { label: 'Anulada',     color: 'bg-red-100 text-red-600' },
}

function fmt(n: number) {
  return new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(n)
}

function formatNit(nit?: string, dv?: string) {
  if (!nit) return ''
  const trimmed = nit.trim()
  if (!dv) return trimmed
  if (trimmed.includes('-')) return trimmed
  return `${trimmed}-${dv}`
}

function getRegimenFiscalLabel(empresa: any): string {
  const resps: string[] = Array.isArray(empresa?.responsabilidades) ? empresa.responsabilidades : []
  
  if (resps.includes('49') || resps.includes('R-49')) {
    return 'No Responsable de IVA'
  }
  if (resps.includes('48') || resps.includes('O-48')) {
    return 'Responsable de IVA'
  }
  if (resps.includes('O-47') || resps.includes('47') || empresa?.regimenFiscal === '47') {
    return 'Régimen Simple de Tributación'
  }

  if (empresa?.regimenFiscal === '49') return 'No Responsable de IVA'
  if (empresa?.regimenFiscal === '48') return 'Responsable de IVA'
  if (empresa?.regimenFiscal === '05') {
    return resps.includes('48') ? 'Responsable de IVA' : 'No Responsable de IVA'
  }

  return 'No Responsable de IVA'
}

export function OrdenCompraDetalle() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const qc = useQueryClient()

  const [showRecepcion, setShowRecepcion] = useState(false)
  const [recItems, setRecItems] = useState<Record<number, string>>({})
  const [recLotes, setRecLotes] = useState<Record<number, string>>({})
  const [recVencimientos, setRecVencimientos] = useState<Record<number, string>>({})
  const [recSeriales, setRecSeriales] = useState<Record<number, string>>({})
  const [recNotas, setRecNotas] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [successMsg, setSuccessMsg] = useState<string | null>(null)
  const [showRecepciones, setShowRecepciones] = useState(false)

  // Modals state
  const [showAprobarModal, setShowAprobarModal] = useState(false)
  const [showRechazarModal, setShowRechazarModal] = useState(false)
  const [showAnularModificarModal, setShowAnularModificarModal] = useState(false)
  const [notasAprobacion, setNotasAprobacion] = useState('')
  const [notasRechazo, setNotasRechazo] = useState('')
  const [showPrintPreview, setShowPrintPreview] = useState(false)
  const [documentoConfigId, setDocumentoConfigId] = useState('')
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false)

  const { data: documentos = [] } = useQuery({
    queryKey: ['documentos-config'],
    queryFn: getDocumentosConfig,
  })

  const { data: empresaConfig } = useQuery({
    queryKey: ['empresa-config'],
    queryFn: getEmpresaConfig,
  })

  const { data: formatosImpresion = [] } = useQuery({
    queryKey: ['formatos-impresion'],
    queryFn: getFormatosImpresion,
  })

  const formatoCarta = Array.isArray(formatosImpresion)
    ? formatosImpresion.find((f: any) => f.tipo === 'CARTA')
    : undefined
  const paperSpec = getPaperSpec(formatoCarta?.tamanoHoja, formatoCarta?.orientacion)
  const sheetMargins = resolveSheetMargins(formatoCarta)

  const { data: oc, isLoading } = useQuery({
    queryKey: ['orden-compra', id],
    queryFn: () => getOrdenCompra(Number(id)),
  })

  const handleImprimirOC = () => {
    const element = document.getElementById('printable-voucher')
    if (!element) return
    imprimirOrdenCompraEnIframe(element, `Orden de Compra ${oc?.numero || id}`, paperSpec)
  }

  const handleDescargarPDF = async () => {
    const element = document.getElementById('printable-voucher')
    if (!element) return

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

      // Esperar a que el navegador aplique el modo sin espaciado entre hojas
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      )

      const opt = {
        margin: 0,
        filename: `Orden_Compra_${oc?.numero || id}.pdf`,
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
    } catch (err: any) {
      console.error('Error generando PDF:', err)
      setError('Hubo un inconveniente generando el archivo PDF. Puedes usar la opción Imprimir para Guardar como PDF.')
    } finally {
      element.classList.remove('oc-pdf-export')
      setIsGeneratingPdf(false)
    }
  }

  const aprobar = useMutation({
    mutationFn: (data: { notasAprobacion?: string }) => aprobarOrdenCompra(Number(id), data),
    onSuccess: () => { 
      qc.invalidateQueries({ queryKey: ['orden-compra', id] }); 
      qc.invalidateQueries({ queryKey: ['ordenes-compra'] });
      setShowAprobarModal(false);
      setNotasAprobacion('');
    },
    onError: (err: any) => setError(getApiError(err, 'Error al aprobar')),
  })

  const rechazar = useMutation({
    mutationFn: (data: { notasRechazo?: string }) => rechazarOrdenCompra(Number(id), data),
    onSuccess: () => { 
      qc.invalidateQueries({ queryKey: ['orden-compra', id] }); 
      qc.invalidateQueries({ queryKey: ['ordenes-compra'] });
      setShowRechazarModal(false);
      setNotasRechazo('');
    },
    onError: (err: any) => setError(getApiError(err, 'Error al rechazar')),
  })

  const anular = useMutation({
    mutationFn: () => anularOrdenCompra(Number(id)),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['orden-compra', id] }); qc.invalidateQueries({ queryKey: ['ordenes-compra'] }); navigate('/inventario/ordenes-compra') },
    onError: (err: any) => setError(getApiError(err, 'Error al anular')),
  })

  const anularYModificar = useMutation({
    mutationFn: () => anularOrdenCompra(Number(id)),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['orden-compra', id] })
      qc.invalidateQueries({ queryKey: ['ordenes-compra'] })
      qc.invalidateQueries({ queryKey: ['documentos-config'] })
      setShowAnularModificarModal(false)
      navigate('/inventario/ordenes-compra/nueva', {
        state: { regenerarDesdeOc: oc },
      })
    },
    onError: (err: any) => {
      setShowAnularModificarModal(false)
      setError(getApiError(err, 'Error al anular la orden para modificar'))
    },
  })

  const recibir = useMutation({
    mutationFn: (data: any) => recibirOrdenCompra(Number(id), data),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['orden-compra', id] })
      qc.invalidateQueries({ queryKey: ['ordenes-compra'] })
      qc.invalidateQueries({ queryKey: ['ocs-movimientos'] })
      qc.invalidateQueries({ queryKey: ['ocs-existencias'] })
      qc.invalidateQueries({ queryKey: ['facturas-compra'] })
      qc.invalidateQueries({ queryKey: ['recepciones-producto'] })
      qc.invalidateQueries({ queryKey: ['productos'] })
      qc.invalidateQueries({ queryKey: ['productos-existencias'] })
      qc.invalidateQueries({ queryKey: ['productos-movimientos'] })
      qc.invalidateQueries({ queryKey: ['stock'] })
      qc.invalidateQueries({ queryKey: ['stock-movimientos'] })
      qc.invalidateQueries({ queryKey: ['kardex-movimientos'] })
      qc.invalidateQueries({ queryKey: ['movimientos'] })
      qc.invalidateQueries({ queryKey: ['inv-kpis'] })
      setShowRecepcion(false)
      setRecItems({})
      setSuccessMsg(res.message)
      setTimeout(() => setSuccessMsg(null), 5000)
    },
    onError: (err: any) => {
      setError(getApiError(err, 'Error al registrar recepción'))
    },
  })

  function handleRecibir(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    
    // Check validations for batches and serials
    for (const item of oc.items) {
      const cantStr = recItems[item.id]
      const qty = parseFloat(cantStr)
      if (qty > 0) {
        if (item.producto?.manejaLotes && !recLotes[item.id]?.trim()) {
          return setError(`Debe especificar el número de lote para ${item.producto.nombre}`)
        }
        if (item.producto?.manejaSerial) {
          const serialList = (recSeriales[item.id] || '').split(/[\n,]+/).map(s => s.trim()).filter(Boolean)
          if (!recSeriales[item.id]?.trim()) {
            return setError(`Debe especificar los seriales para ${item.producto.nombre}`)
          }
          if (serialList.length !== Math.ceil(qty)) {
            return setError(`La cantidad de seriales (${serialList.length}) no coincide con la cantidad a recibir (${Math.ceil(qty)}) para ${item.producto.nombre}`)
          }
        }
      }
    }

    const itemsToSend = Object.entries(recItems)
      .filter(([, v]) => parseFloat(v) > 0)
      .map(([ocItemId, cantidadRecibida]) => {
        const idNum = +ocItemId
        const itemObj = oc.items.find((i: any) => i.id === idNum)
        const serialsParsed = itemObj?.producto?.manejaSerial 
          ? (recSeriales[idNum] || '').split(/[\n,]+/).map(s => s.trim()).filter(Boolean)
          : undefined

        return {
          ordenCompraItemId: idNum,
          cantidadRecibida: parseFloat(cantidadRecibida),
          loteNumero: itemObj?.producto?.manejaLotes ? recLotes[idNum] : undefined,
          fechaVencimiento: itemObj?.producto?.manejaLotes && recVencimientos[idNum] ? recVencimientos[idNum] : undefined,
          seriales: serialsParsed
        }
      })

    if (!documentoConfigId) return setError('Selecciona una resolución/documento RP')
    if (itemsToSend.length === 0) return setError('Ingresa al menos una cantidad a recibir')
    recibir.mutate({ items: itemsToSend, documentoConfigId: Number(documentoConfigId), notas: recNotas || undefined })
  }

  if (isLoading) return <div className="text-center py-20 text-slate-400">Cargando...</div>
  if (!oc) return <div className="text-center py-20 text-slate-400">Orden no encontrada</div>

  const estadoCfg = ESTADOS[oc.estado] ?? ESTADOS.BORRADOR
  const tieneFactura = oc.facturas && oc.facturas.length > 0
  const puedeAprobar = oc.estado === 'BORRADOR'
  const puedeAnular = !['RECIBIDA', 'ANULADA'].includes(oc.estado)
  const puedeAnularYModificar = puedeAnular && !tieneFactura && oc.estado !== 'RECIBIDA_PARCIAL'
  const puedeRecibir = ['APROBADA', 'RECIBIDA_PARCIAL'].includes(oc.estado) && tieneFactura
  const puedePasarFC = ['APROBADA', 'RECIBIDA_PARCIAL'].includes(oc.estado) && !tieneFactura

  const sucursalId = oc.bodega?.sucursalId
  const documentosFiltradosRP = documentos.filter((doc: any) => 
    doc.sigla === 'RP' && 
    doc.estado === 'ACTIVO' &&
    (doc.sucursalId === null || doc.sucursalId === sucursalId)
  )

  const empresaData = oc.empresa || empresaConfig || {
    nombre: 'EDATIA S.A.S',
    nit: '900.123.456',
    digitoVerificacion: '7',
    regimenFiscal: '49',
    responsabilidades: ['49'],
    telefono: '(601) 555-0199',
    email: 'info@edatia.com',
    correoFacturacion: 'info@edatia.com',
    direccion: '',
    municipio: '',
    logo: '',
  }

  const mostrarLogoOC = formatoCarta ? formatoCarta.mostrarLogo !== false : true
  const accentColor = formatoCarta?.colorAcento || '#4F46E5'
  const sheetPaddingPx = {
    top: mmToPx(sheetMargins.top),
    bottom: mmToPx(sheetMargins.bottom),
    left: mmToPx(sheetMargins.left),
    right: mmToPx(sheetMargins.right),
  }
  const logoEmpresaSrc = (() => {
    const raw = empresaData.logo
    if (!raw || typeof raw !== 'string') return ''
    const trimmed = raw.trim()
    if (!trimmed) return ''
    if (trimmed.startsWith('data:') || trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
      return trimmed
    }
    return getMediaUrl(trimmed, false)
  })()

  const empresaContactoLine = [
    empresaData.telefono ? `Tel: ${empresaData.telefono}` : null,
    empresaData.email || empresaData.correoFacturacion
      ? `Correo: ${empresaData.email || empresaData.correoFacturacion}`
      : null,
    empresaData.direccion ? `Dir: ${empresaData.direccion}` : null,
    empresaData.municipio ? empresaData.municipio : null,
  ]
    .filter(Boolean)
    .join(' · ')

  const proveedorDireccion = [oc.proveedor?.direccion, oc.proveedor?.municipio]
    .filter(Boolean)
    .join(', ')
  const proveedorDocCompleto = `${oc.proveedor?.tipoDocumento || 'NIT/CC'}: ${oc.proveedor?.numeroDocumento || 'N/A'}${oc.proveedor?.digitoVerificacion ? `-${oc.proveedor.digitoVerificacion}` : ''}`
  const fechaEmisionFmt = new Date(oc.fechaEmision).toLocaleDateString('es-CO', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  })
  const fechaEsperadaFmt = oc.fechaEsperada
    ? new Date(oc.fechaEsperada).toLocaleDateString('es-CO', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
      })
    : null

  const ocPages = paginarItemsOC(oc.items || [], {
    paperSpec,
    margins: sheetMargins,
    notas: oc.notas,
    headerExtraMm: empresaContactoLine.length > 85 ? 5 : 0,
    proveedorExtraMm: (oc.proveedor?.nombreComercial ? 4 : 0) + (proveedorDireccion.length > 48 ? 4 : 0),
  })

  return (
    <>
      <div className="max-w-5xl mx-auto space-y-5">
      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-3">
          <button onClick={() => navigate(-1)} className="p-2 rounded-lg hover:bg-slate-100">
            <ArrowLeft size={18} className="text-slate-500" />
          </button>
          <div>
            <div className="flex items-center gap-3">
              <h1 className="text-xl font-bold text-slate-800 font-mono">{oc.numero}</h1>
              <span className={`text-xs font-semibold px-2.5 py-1 rounded-full ${estadoCfg.color}`}>{estadoCfg.label}</span>
            </div>
            <p className="text-sm text-slate-400 mt-0.5">
              {oc.proveedor?.nombre} · {oc.bodega?.nombre} · {new Date(oc.fechaEmision).toLocaleDateString('es-CO', { day: '2-digit', month: 'long', year: 'numeric' })}
            </p>
          </div>
        </div>

        {/* Acciones */}
        <div className="flex flex-wrap justify-end gap-2 shrink-0 animate-fade-in">
          {puedeAprobar && (
            <>
              <button onClick={() => setShowAprobarModal(true)}
                className="flex items-center gap-1.5 px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-bold shadow-md shadow-indigo-100 transition-all active:scale-95">
                <CheckCircle size={15} /> Aprobar
              </button>
              <button onClick={() => setShowRechazarModal(true)}
                className="flex items-center gap-1.5 px-3.5 py-2 border border-rose-200 text-rose-700 hover:bg-rose-50 rounded-xl text-sm font-bold transition-all active:scale-95">
                <XCircle size={15} /> Rechazar
              </button>
            </>
          )}
          {['APROBADA', 'ENVIADA', 'RECIBIDA_PARCIAL', 'RECIBIDA'].includes(oc.estado) && (
            <button onClick={() => setShowPrintPreview(true)}
              className="flex items-center gap-1.5 px-3.5 py-2 border border-slate-200 text-slate-700 hover:bg-slate-50 rounded-xl text-sm font-bold transition-all active:scale-95">
              <Printer size={15} /> Formato Gráfico
            </button>
          )}
          {puedePasarFC && (
            <button onClick={() => navigate(`/inventario/compras/nueva-fc?ordenCompraId=${oc.id}`)}
              className="flex items-center gap-1.5 px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-bold shadow-md shadow-indigo-100 transition-all active:scale-95">
              <FileText size={15} /> Pasar OC a FC
            </button>
          )}

          {puedeAnularYModificar && (
            <button
              onClick={() => setShowAnularModificarModal(true)}
              disabled={anularYModificar.isPending}
              className="flex items-center gap-1.5 px-3.5 py-2 border border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100 rounded-xl text-sm font-bold transition-all active:scale-95 disabled:opacity-50"
              title="Anula esta OC y abre una nueva precargada con todos sus productos para corregirla"
            >
              <RotateCcw size={15} /> Anular y Modificar
            </button>
          )}

          {oc.estado === 'ANULADA' && (
            <button
              onClick={() => navigate('/inventario/ordenes-compra/nueva', { state: { regenerarDesdeOc: oc } })}
              className="flex items-center gap-1.5 px-3.5 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-sm font-bold shadow-sm transition-all active:scale-95"
              title="Crear una nueva OC precargada con todos los productos de esta OC anulada"
            >
              <RotateCcw size={15} /> Regenerar en Nueva OC
            </button>
          )}

          {puedeAnular && (
            <button onClick={() => { if (confirm('¿Seguro que deseas anular esta OC?')) anular.mutate() }} disabled={anular.isPending}
              className="flex items-center gap-1.5 px-3.5 py-2 border border-slate-200 text-slate-500 rounded-xl text-sm font-bold hover:bg-slate-50 hover:text-slate-700 transition-all disabled:opacity-50">
              <XCircle size={15} /> Anular
            </button>
          )}
        </div>
      </div>

      {error && <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg text-sm flex items-center gap-2"><AlertTriangle size={15} />{error}</div>}
      {successMsg && <div className="bg-green-50 border border-green-200 text-green-700 px-4 py-3 rounded-lg text-sm flex items-center gap-2"><CheckCircle size={15} />{successMsg}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Ítems de la OC */}
        <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 shadow-sm">
          <div className="px-5 py-4 border-b border-slate-100">
            <h2 className="font-semibold text-slate-800">Productos</h2>
          </div>
          <table className="w-full text-sm">
            <thead className="bg-slate-50">
              <tr>
                <th className="text-left px-4 py-2.5 text-xs font-semibold text-slate-500 uppercase">Producto</th>
                <th className="text-right px-4 py-2.5 text-xs font-semibold text-slate-500 uppercase">Cant.</th>
                <th className="text-right px-4 py-2.5 text-xs font-semibold text-slate-500 uppercase">Recibido</th>
                <th className="text-right px-4 py-2.5 text-xs font-semibold text-slate-500 uppercase hidden md:table-cell">Costo u.</th>
                <th className="text-right px-4 py-2.5 text-xs font-semibold text-slate-500 uppercase">IVA</th>
                <th className="text-right px-4 py-2.5 text-xs font-semibold text-slate-500 uppercase">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {oc.items.map(item => {
                const pct = parseFloat(String(item.cantidad)) > 0
                  ? (parseFloat(String(item.cantidadRecibida)) / parseFloat(String(item.cantidad))) * 100
                  : 0
                return (
                  <tr key={item.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <p className="font-medium text-slate-800">{item.producto?.nombre}</p>
                        {item.variante && (
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-100">
                            {item.variante.nombre}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-400 font-mono">{item.variante?.sku || item.producto?.sku}</p>
                    </td>
                    <td className="px-4 py-3 text-right text-slate-700 font-mono">{fmtCantidad(item.cantidad)}</td>
                    <td className="px-4 py-3 text-right">
                      <span className={`text-xs font-semibold ${pct >= 100 ? 'text-green-600' : pct > 0 ? 'text-amber-600' : 'text-slate-400'}`}>
                        {fmtCantidad(item.cantidadRecibida)}
                      </span>
                      <div className="w-16 bg-slate-100 rounded-full h-1 mt-1 ml-auto">
                        <div className={`h-1 rounded-full ${pct >= 100 ? 'bg-green-500' : 'bg-amber-400'}`} style={{ width: `${Math.min(pct, 100)}%` }} />
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right text-slate-600 hidden md:table-cell">{fmt(Number(item.costoUnitario))}</td>
                    <td className="px-4 py-3 text-right text-slate-600">
                      {Number(item.ivaValor) > 0 ? (
                        <span className="text-xs text-indigo-700 font-medium">
                          {fmt(Number(item.ivaValor))}
                        </span>
                      ) : (
                        <span className="text-xs text-slate-400">Sin IVA ($0)</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-slate-700">{fmt(Number(item.total))}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>

        {/* Resumen + datos */}
        <div className="space-y-4">
          {/* Totales */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
            <h3 className="font-semibold text-slate-800 mb-3">Resumen financiero</h3>
            <div className="space-y-2 text-sm">
              <div className="flex justify-between text-slate-600"><span>Subtotal</span><span className="font-mono">{fmt(Number(oc.subtotal))}</span></div>
              {Number(oc.descuento) > 0 && <div className="flex justify-between text-green-600"><span>Descuento</span><span className="font-mono">-{fmt(Number(oc.descuento))}</span></div>}
              <div className="flex justify-between text-slate-600">
                <span>IVA {Number(oc.iva) === 0 ? '(0% Sin IVA)' : ''}</span>
                <span className={`font-mono ${Number(oc.iva) > 0 ? 'text-indigo-600 font-semibold' : 'text-slate-400'}`}>
                  {fmt(Number(oc.iva))}
                </span>
              </div>
              <div className="flex justify-between font-bold text-slate-800 text-base pt-2 border-t border-slate-100"><span>Total</span><span className="font-mono">{fmt(Number(oc.total))}</span></div>
            </div>
          </div>

          {/* Proveedor */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
            <h3 className="font-semibold text-slate-800 mb-3">Proveedor</h3>
            <div className="space-y-1 text-sm text-slate-600">
              <p className="font-medium text-slate-800">{oc.proveedor?.nombre}</p>
              {oc.proveedor?.email && <p className="text-xs">{oc.proveedor.email}</p>}
              {oc.proveedor?.telefono && <p className="text-xs">{oc.proveedor.telefono}</p>}
            </div>
          </div>

          {/* Fechas */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
            <h3 className="font-semibold text-slate-800 mb-3 flex items-center gap-2"><Clock size={14} />Fechas</h3>
            <div className="space-y-2 text-xs text-slate-600">
              <div className="flex justify-between">
                <span className="text-slate-400">Emisión</span>
                <span>{new Date(oc.fechaEmision).toLocaleDateString('es-CO')}</span>
              </div>
              {oc.fechaEsperada && (
                <div className="flex justify-between">
                  <span className="text-slate-400">Esperada</span>
                  <span>{new Date(oc.fechaEsperada).toLocaleDateString('es-CO')}</span>
                </div>
              )}
              {oc.fechaRecepcion && (
                <div className="flex justify-between text-green-600">
                  <span>Recibida</span>
                  <span>{new Date(oc.fechaRecepcion).toLocaleDateString('es-CO')}</span>
                </div>
              )}
            </div>
          </div>

          {/* Auditoría Aprobación/Rechazo */}
          {(oc.aprobadoPor || oc.rechazadoPor) && (
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 animate-fade-in">
              <h3 className="font-semibold text-slate-800 mb-3 flex items-center gap-2">
                <CheckCircle size={14} className={oc.estado === 'RECHAZADA' ? 'text-rose-600' : 'text-indigo-600'} />
                Auditoría de Estado
              </h3>
              <div className="space-y-2 text-xs">
                {oc.aprobadoPor && (
                  <div className="space-y-1">
                    <p className="text-slate-400 font-semibold uppercase tracking-wider text-[9px]">Aprobación</p>
                    <p className="text-slate-700">
                      <strong>Por:</strong> {oc.aprobadoPor.nombre || oc.aprobadoPor.usuario}
                    </p>
                    <p className="text-slate-500">
                      <strong>Fecha:</strong> {new Date(oc.fechaAprobacion).toLocaleDateString('es-CO')} {new Date(oc.fechaAprobacion).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' })}
                    </p>
                    {oc.notasAprobacion && (
                      <p className="text-slate-600 bg-slate-50 p-2 rounded-lg border border-slate-100 mt-1 italic">
                        "{oc.notasAprobacion}"
                      </p>
                    )}
                  </div>
                )}
                {oc.rechazadoPor && (
                  <div className="space-y-1">
                    <p className="text-slate-400 font-semibold uppercase tracking-wider text-[9px]">Rechazo</p>
                    <p className="text-slate-700">
                      <strong>Por:</strong> {oc.rechazadoPor.nombre || oc.rechazadoPor.usuario}
                    </p>
                    <p className="text-slate-500">
                      <strong>Fecha:</strong> {new Date(oc.fechaRechazo).toLocaleDateString('es-CO')} {new Date(oc.fechaRechazo).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' })}
                    </p>
                    {oc.notasRechazo && (
                      <p className="text-slate-600 bg-rose-50/50 p-2 rounded-lg border border-rose-100 mt-1 italic">
                        "{oc.notasRechazo}"
                      </p>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Historial de recepciones */}
      {oc.recepciones && oc.recepciones.length > 0 && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm">
          <button
            onClick={() => setShowRecepciones(!showRecepciones)}
            className="w-full flex items-center justify-between px-5 py-4 hover:bg-slate-50 transition-colors"
          >
            <h2 className="font-semibold text-slate-800">Recepciones ({oc.recepciones.length})</h2>
            {showRecepciones ? <ChevronUp size={16} className="text-slate-400" /> : <ChevronDown size={16} className="text-slate-400" />}
          </button>
          {showRecepciones && (
            <div className="px-5 pb-5 space-y-3 border-t border-slate-100 pt-4">
              {oc.recepciones.map(rec => (
                <div key={rec.id} className="border border-slate-100 rounded-lg p-4">
                  <div className="flex items-center justify-between mb-2">
                    <p className="font-mono text-sm font-semibold text-slate-700">{rec.numero}</p>
                    <p className="text-xs text-slate-400">{new Date(rec.fecha).toLocaleDateString('es-CO', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</p>
                  </div>
                  {rec.notas && <p className="text-xs text-slate-500 mb-2">{rec.notas}</p>}
                  <div className="space-y-1">
                    {rec.items.map(ri => (
                      <div key={ri.id} className="flex items-center justify-between text-xs text-slate-600">
                        <span>{ri.ordenCompraItem?.producto?.nombre ?? `Ítem #${ri.ordenCompraItemId}`}</span>
                        <span className="font-semibold">{fmtCantidad(ri.cantidadRecibida)} · {fmt(Number(ri.costoUnitario))}/u</span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>

      {/* Modal de Aprobación */}
      {showAprobarModal && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl max-w-md w-full p-6 space-y-4 animate-scale-in">
            <div>
              <h3 className="text-base font-bold text-slate-800 flex items-center gap-2">
                <CheckCircle className="text-indigo-600" size={18} />
                Aprobar Orden de Compra
              </h3>
              <p className="text-xs text-slate-400 mt-1">La orden se marcará como APROBADA y quedará disponible para recibir mercancía y facturar.</p>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1.5">Observación / Notas de Aprobación</label>
                <textarea
                  value={notasAprobacion}
                  onChange={e => setNotasAprobacion(e.target.value)}
                  placeholder="Escribe comentarios u observaciones sobre la aprobación..."
                  className="w-full px-3 py-2 border border-slate-200 bg-slate-50 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 resize-none outline-none"
                  rows={3}
                />
              </div>
            </div>
            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => { setShowAprobarModal(false); setNotasAprobacion('') }}
                className="px-4 py-2 border border-slate-200 hover:bg-slate-50 text-slate-600 rounded-xl text-xs font-bold transition-all"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => aprobar.mutate({ notasAprobacion })}
                disabled={aprobar.isPending}
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition-all disabled:opacity-50"
              >
                {aprobar.isPending ? 'Aprobando...' : 'Confirmar Aprobación'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Anular y Modificar */}
      {showAnularModificarModal && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl max-w-md w-full p-6 space-y-4 animate-scale-in">
            <div>
              <h3 className="text-base font-bold text-amber-800 flex items-center gap-2">
                <RotateCcw className="text-amber-600" size={18} />
                Anular y Modificar Orden de Compra
              </h3>
              <p className="text-xs text-slate-600 mt-2 leading-relaxed">
                Esta acción <strong>anulará la orden {oc.numero}</strong> y te llevará inmediatamente al formulario de nueva OC precargado con el proveedor, bodega, resolución y los <strong>{oc.items.length} producto(s)</strong> para que los modifiques.
              </p>
              <div className="mt-3 p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                Al guardar la nueva orden modificada, el sistema le asignará automáticamente el <strong>siguiente consecutivo disponible</strong>.
              </div>
            </div>
            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setShowAnularModificarModal(false)}
                disabled={anularYModificar.isPending}
                className="px-4 py-2 border border-slate-200 hover:bg-slate-50 text-slate-600 rounded-xl text-xs font-bold transition-all"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => anularYModificar.mutate()}
                disabled={anularYModificar.isPending}
                className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold transition-all disabled:opacity-50 flex items-center gap-1.5"
              >
                {anularYModificar.isPending ? (
                  <>
                    <Loader2 size={14} className="animate-spin" /> Anulando...
                  </>
                ) : (
                  <>
                    <RotateCcw size={14} /> Confirmar: Anular y Modificar
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Rechazo */}
      {showRechazarModal && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl max-w-md w-full p-6 space-y-4 animate-scale-in">
            <div>
              <h3 className="text-base font-bold text-rose-700 flex items-center gap-2">
                <XCircle size={18} />
                Rechazar Orden de Compra
              </h3>
              <p className="text-xs text-slate-400 mt-1">La orden se marcará como RECHAZADA. Deberás justificar el motivo del rechazo.</p>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1.5">Justificación / Notas de Rechazo *</label>
                <textarea
                  value={notasRechazo}
                  onChange={e => setNotasRechazo(e.target.value)}
                  placeholder="Por favor, escribe detalladamente el motivo del rechazo..."
                  className="w-full px-3 py-2 border border-slate-200 bg-slate-50 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 resize-none outline-none"
                  rows={3}
                  required
                />
              </div>
            </div>
            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => { setShowRechazarModal(false); setNotasRechazo('') }}
                className="px-4 py-2 border border-slate-200 hover:bg-slate-50 text-slate-600 rounded-xl text-xs font-bold transition-all"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!notasRechazo.trim()) return alert('Debes justificar el rechazo')
                  rechazar.mutate({ notasRechazo })
                }}
                disabled={rechazar.isPending}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold transition-all disabled:opacity-50"
              >
                {rechazar.isPending ? 'Rechazando...' : 'Confirmar Rechazo'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Vista de Impresión / Formato Gráfico Multi-Página Dinámico */}
      {showPrintPreview && (
        <div className="fixed inset-0 bg-slate-900/65 backdrop-blur-sm flex flex-col justify-center items-center z-50 p-3 md:p-6 select-text">
          <div className="w-full max-w-[1160px] max-h-[92vh] bg-slate-100 rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col">
            
            {/* Modal Actions Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 border-b border-slate-200 bg-white shrink-0">
              <div className="flex items-center gap-2.5 min-w-0 flex-wrap">
                <FileText className="text-indigo-600 shrink-0" size={18} />
                <h3 className="font-extrabold text-slate-800 text-sm truncate">
                  Formato Gráfico de Orden de Compra (OC)
                </h3>
                <span
                  className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-100 shrink-0"
                  title="Configurado en Configuración → General → Formatos de Impresión"
                >
                  {paperSpec.shortLabel} · {paperSpec.orientacion === 'HORIZONTAL' ? 'Horizontal' : 'Vertical'} · {ocPages.length} {ocPages.length === 1 ? 'hoja' : 'hojas'}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleImprimirOC}
                  className="flex items-center gap-1.5 px-3.5 py-2 bg-slate-800 hover:bg-slate-900 text-white rounded-xl text-xs font-bold transition-all shadow-sm active:scale-95"
                  title={`Imprimir en formato ${paperSpec.shortLabel} (${paperSpec.widthMm} × ${paperSpec.heightMm} mm)`}
                >
                  <Printer size={14} /> Imprimir
                </button>
                <button
                  type="button"
                  onClick={handleDescargarPDF}
                  disabled={isGeneratingPdf}
                  className="flex items-center gap-1.5 px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition-all shadow-md active:scale-95 disabled:opacity-60"
                  title={`Descargar orden como PDF en formato ${paperSpec.shortLabel}`}
                >
                  {isGeneratingPdf ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
                  {isGeneratingPdf ? 'Generando PDF...' : 'Descargar PDF'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowPrintPreview(false)}
                  className="flex items-center gap-1.5 px-3 py-2 border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 rounded-xl text-xs font-bold transition-all"
                >
                  Cerrar
                </button>
              </div>
            </div>

            {/* Viewport con scroll horizontal/vertical limpio para hojas exactas según formato configurado */}
            <div className="flex-1 overflow-auto p-4 md:p-6 bg-slate-200/80">
              <div
                id="printable-voucher"
                className="oc-sheets-stack mx-auto flex flex-col gap-6"
                style={{ width: `${paperSpec.widthPx}px` }}
              >
                {ocPages.map((page) => (
                  <section
                    key={page.pageNumber}
                    className={`oc-sheet bg-white shadow-lg border border-slate-200/90 box-border flex flex-col text-slate-800 overflow-hidden ${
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
                    {/* Encabezado Oficial (repetido en todas las hojas) */}
                    <header className={`flex justify-between items-start border-b border-slate-200 gap-4 shrink-0 ${
                      paperSpec.isCompactSheet ? 'pb-2 mb-2' : 'pb-3.5 mb-3.5'
                    }`}>
                      <div className="flex items-start gap-3 min-w-0 flex-1">
                        {mostrarLogoOC && logoEmpresaSrc ? (
                          <img
                            src={logoEmpresaSrc}
                            alt={empresaData.nombre || 'Logo'}
                            crossOrigin="anonymous"
                            className={`${paperSpec.isCompactSheet ? 'h-9 max-w-[105px]' : 'h-12 max-w-[130px]'} object-contain rounded shrink-0`}
                          />
                        ) : (
                          <div
                            className={`${paperSpec.isCompactSheet ? 'h-9 w-9 text-sm' : 'h-11 w-11 text-base'} text-white flex items-center justify-center rounded-xl font-black shadow-sm shrink-0`}
                            style={{ backgroundColor: accentColor }}
                          >
                            {empresaData.nombre ? empresaData.nombre.charAt(0).toUpperCase() : 'E'}
                          </div>
                        )}
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <h2
                            className={`${paperSpec.isCompactSheet ? 'text-[14px]' : 'text-[17px]'} leading-tight font-extrabold tracking-tight uppercase break-words`}
                            style={{ color: accentColor }}
                          >
                            {empresaData.nombre || 'EDATIA S.A.S'}
                          </h2>
                          <p className={`${paperSpec.isCompactSheet ? 'text-[10px]' : 'text-[11px]'} text-slate-600 font-medium break-words`}>
                            NIT: {formatNit(empresaData.nit, empresaData.digitoVerificacion)} · {getRegimenFiscalLabel(empresaData)}
                          </p>
                          {empresaContactoLine && (
                            <p className={`${paperSpec.isCompactSheet ? 'text-[9px]' : 'text-[10px]'} text-slate-500 leading-snug break-words`}>
                              {empresaContactoLine}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="text-right space-y-0.5 shrink-0 pl-2">
                        <div
                          className="px-2.5 py-0.5 rounded-md text-[9.5px] font-extrabold inline-block border uppercase tracking-wider"
                          style={{
                            color: accentColor,
                            borderColor: `${accentColor}40`,
                            backgroundColor: `${accentColor}12`,
                          }}
                        >
                          ORDEN DE COMPRA
                        </div>
                        <h1 className={`${paperSpec.isCompactSheet ? 'text-[14px]' : 'text-[17px]'} font-bold font-mono text-slate-800 leading-tight`}>
                          {oc.numero}
                        </h1>
                        <p className="text-[9px] text-slate-500 uppercase tracking-wider font-bold">
                          Página {page.pageNumber} de {page.totalPages}
                        </p>
                      </div>
                    </header>

                    {/* Hoja 1: Bloque completo de Proveedor y Entrega */}
                    {page.isFirstPage ? (
                      <div className={`grid grid-cols-2 gap-4 leading-snug border-b border-slate-200 shrink-0 ${
                        paperSpec.isCompactSheet ? 'text-[10px] pb-2 mb-2' : 'text-[11px] pb-3.5 mb-3.5'
                      }`}>
                        <div className="min-w-0 break-words">
                          <h4 className="font-bold text-slate-400 uppercase tracking-wider text-[9px] mb-1">
                            PROVEEDOR
                          </h4>
                          <div className="space-y-0.5 text-slate-600">
                            <p className={`font-bold text-slate-800 break-words ${paperSpec.isCompactSheet ? 'text-[11px]' : 'text-[12.5px]'}`}>
                              {oc.proveedor?.nombre}
                            </p>
                            {oc.proveedor?.nombreComercial && oc.proveedor.nombreComercial !== oc.proveedor.nombre && (
                              <p className="italic text-[10px] text-slate-500 break-words">
                                ({oc.proveedor.nombreComercial})
                              </p>
                            )}
                            <p className="break-words">
                              <strong>{oc.proveedor?.tipoDocumento || 'NIT/CC'}:</strong>{' '}
                              {oc.proveedor?.numeroDocumento || 'N/A'}
                              {oc.proveedor?.digitoVerificacion ? `-${oc.proveedor.digitoVerificacion}` : ''}
                            </p>
                            <p className="break-words">
                              <strong>Correo:</strong> {oc.proveedor?.email || 'N/A'}
                            </p>
                            <p className="break-words">
                              <strong>Teléfono:</strong> {oc.proveedor?.telefono || oc.proveedor?.celular || 'N/A'}
                            </p>
                            {proveedorDireccion && (
                              <p className="break-words">
                                <strong>Dirección:</strong> {proveedorDireccion}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="min-w-0 break-words">
                          <h4 className="font-bold text-slate-400 uppercase tracking-wider text-[9px] mb-1">
                            DETALLE DE ENTREGA
                          </h4>
                          <div className="space-y-0.5 text-slate-600">
                            <p className="break-words">
                              <strong>Bodega Destino:</strong> {oc.bodega?.nombre} ({oc.bodega?.codigo})
                            </p>
                            <p>
                              <strong>Fecha Emisión:</strong> {fechaEmisionFmt}
                            </p>
                            {fechaEsperadaFmt && (
                              <p>
                                <strong>Fecha Esperada:</strong> {fechaEsperadaFmt}
                              </p>
                            )}
                            <p>
                              <strong>Estado OC:</strong>{' '}
                              <span className="font-bold uppercase" style={{ color: accentColor }}>
                                {oc.estado}
                              </span>
                            </p>
                          </div>
                        </div>
                      </div>
                    ) : (
                      /* Hojas 2+: Barra compacta de contexto de la OC */
                      <div className={`${paperSpec.isCompactSheet ? 'mb-2 py-1.5 text-[9.5px]' : 'mb-3.5 py-2 text-[10.5px]'} px-3 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-3 text-slate-600 shrink-0`}>
                        <div className="min-w-0 truncate">
                          <strong className="text-slate-800">Proveedor:</strong> {oc.proveedor?.nombre || 'N/A'}{' '}
                          <span className="text-slate-400">({proveedorDocCompleto})</span>
                          <span className="mx-1.5 text-slate-300">|</span>
                          <strong className="text-slate-800">Bodega:</strong> {oc.bodega?.nombre || 'N/A'}
                          <span className="mx-1.5 text-slate-300">|</span>
                          <strong className="text-slate-800">Emisión:</strong> {fechaEmisionFmt}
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

                    {/* Cuerpo principal de la hoja (ítems y/o bloque final) */}
                    <div className="flex-1 min-h-0 flex flex-col">
                      {page.items.length > 0 && (
                        <div className="space-y-1">
                          <h4 className="font-bold text-slate-400 uppercase tracking-wider text-[9px]">
                            {page.isFirstPage
                              ? 'Detalle de Productos Solicitados'
                              : 'Detalle de Productos Solicitados (Continuación)'}
                          </h4>
                          <table className={`w-full table-fixed border-collapse ${paperSpec.isCompactSheet ? 'text-[10px]' : 'text-[11px]'}`}>
                            <colgroup>
                              <col style={{ width: '13%' }} />
                              <col style={{ width: '34%' }} />
                              <col style={{ width: '7%' }} />
                              <col style={{ width: '13%' }} />
                              <col style={{ width: '7%' }} />
                              <col style={{ width: '12%' }} />
                              <col style={{ width: '14%' }} />
                            </colgroup>
                            <thead>
                              <tr className="bg-slate-50 border-y border-slate-200 text-slate-500 font-bold uppercase tracking-wider text-[8.5px]">
                                <th className="py-1.5 px-1.5 text-left">SKU</th>
                                <th className="py-1.5 px-1.5 text-left">Descripción del Producto</th>
                                <th className="py-1.5 px-1.5 text-right">Cant.</th>
                                <th className="py-1.5 px-1.5 text-right">Costo Unit.</th>
                                <th className="py-1.5 px-1.5 text-right">Dcto. %</th>
                                <th className="py-1.5 px-1.5 text-right">IVA</th>
                                <th className="py-1.5 px-1.5 text-right">Total</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {page.items.map((item: any) => {
                                const cant = parseFloat(String(item.cantidad))
                                const costo = parseFloat(String(item.costoUnitario))
                                const dcto = parseFloat(String(item.descuentoPct || 0))
                                const ivaGuardado = Number(item.ivaValor || 0)
                                return (
                                  <tr key={item.id} className="text-slate-700 align-top">
                                    <td className={`${paperSpec.isCompactSheet ? 'py-1' : 'py-1.5'} px-1.5 font-mono text-[9.5px] text-slate-500 break-words leading-snug`}>
                                      {item.variante?.sku || item.producto?.sku || '—'}
                                    </td>
                                    <td className={`${paperSpec.isCompactSheet ? 'py-1' : 'py-1.5'} px-1.5 font-semibold text-slate-800 break-words leading-snug`}>
                                      {item.producto?.nombre}
                                      {item.variante && (
                                        <span className="ml-1 text-[9.5px] text-indigo-600 font-normal">
                                          [{item.variante.nombre}]
                                        </span>
                                      )}
                                    </td>
                                    <td className={`${paperSpec.isCompactSheet ? 'py-1' : 'py-1.5'} px-1.5 text-right whitespace-nowrap tabular-nums`}>
                                      {fmtCantidad(cant)}
                                    </td>
                                    <td className={`${paperSpec.isCompactSheet ? 'py-1' : 'py-1.5'} px-1.5 text-right whitespace-nowrap tabular-nums`}>
                                      {fmt(costo)}
                                    </td>
                                    <td className={`${paperSpec.isCompactSheet ? 'py-1' : 'py-1.5'} px-1.5 text-right whitespace-nowrap tabular-nums`}>
                                      {dcto > 0 ? `${dcto.toFixed(1)}%` : '0%'}
                                    </td>
                                    <td className={`${paperSpec.isCompactSheet ? 'py-1' : 'py-1.5'} px-1.5 text-right whitespace-nowrap tabular-nums ${ivaGuardado > 0 ? 'text-slate-700' : 'text-slate-400'}`}>
                                      {fmt(ivaGuardado)}
                                    </td>
                                    <td className={`${paperSpec.isCompactSheet ? 'py-1' : 'py-1.5'} px-1.5 text-right font-semibold text-slate-900 whitespace-nowrap tabular-nums`}>
                                      {fmt(Number(item.total))}
                                    </td>
                                  </tr>
                                )
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}

                      {/* Aviso discreto cuando la orden continúa en la hoja siguiente */}
                      {!page.isLastPage && (
                        <div className="mt-auto pt-2 text-right text-[9.5px] italic text-slate-400">
                          Continúa en la página {page.pageNumber + 1} de {page.totalPages} →
                        </div>
                      )}

                      {/* Bloque Final: Notas, Totales y Firmas (solo en la última hoja, nunca cortado) */}
                      {page.showTotalsAndSignatures && (
                        <div className={`${paperSpec.isCompactSheet ? 'mt-2.5 space-y-3' : 'mt-4 space-y-5'} shrink-0`}>
                          <div className={`grid grid-cols-2 gap-4 border-t border-slate-200 items-start ${paperSpec.isCompactSheet ? 'pt-2.5' : 'pt-3.5'}`}>
                            <div className={`${paperSpec.isCompactSheet ? 'text-[10px] p-2.5' : 'text-[11px] p-3'} text-slate-500 bg-slate-50 border border-slate-100 rounded-xl space-y-1 min-w-0 break-words`}>
                              <h5 className="font-bold text-slate-400 uppercase tracking-widest text-[8.5px]">
                                Notas / Observaciones
                              </h5>
                              <p className="italic leading-snug whitespace-pre-line break-words">
                                {oc.notas || 'Sin observaciones adicionales en esta orden de compra.'}
                              </p>
                            </div>

                            <div className={`space-y-1 ${paperSpec.isCompactSheet ? 'text-[10px]' : 'text-[11px]'} text-slate-600 ml-auto w-full max-w-[270px] tabular-nums`}>
                              <div className="flex justify-between gap-2">
                                <span>Subtotal:</span>
                                <span className="font-medium whitespace-nowrap">{fmt(Number(oc.subtotal))}</span>
                              </div>
                              {Number(oc.descuento) > 0 && (
                                <div className="flex justify-between gap-2 text-green-600">
                                  <span>Descuento:</span>
                                  <span className="font-medium whitespace-nowrap">-{fmt(Number(oc.descuento))}</span>
                                </div>
                              )}
                              <div className="flex justify-between gap-2">
                                <span>IVA liquidado:</span>
                                <span className="font-medium whitespace-nowrap">{fmt(Number(oc.iva))}</span>
                              </div>
                              <div className={`flex justify-between gap-2 font-extrabold text-slate-900 border-t border-slate-200 pt-1.5 ${paperSpec.isCompactSheet ? 'text-[11.5px]' : 'text-[13px]'}`}>
                                <span>Total Orden:</span>
                                <span className="whitespace-nowrap">{fmt(Number(oc.total))}</span>
                              </div>
                            </div>
                          </div>

                          {/* Firmas */}
                          <div className={`grid grid-cols-2 gap-10 text-center text-slate-500 ${paperSpec.isCompactSheet ? 'pt-5 text-[10px]' : 'pt-10 text-[11px]'}`}>
                            <div className="space-y-0.5 border-t border-dashed border-slate-300 pt-2 max-w-[250px] mx-auto w-full">
                              <p className="font-bold text-slate-700">Autorizado Por (Gerencia/Auditoría)</p>
                              <p className="text-[9px] text-slate-400 truncate">
                                Usuario: {oc.aprobadoPor?.nombre || oc.aprobadoPor?.usuario || 'N/A'}
                              </p>
                              <p className="text-[9px] text-slate-400">
                                Fecha: {oc.fechaAprobacion ? new Date(oc.fechaAprobacion).toLocaleString('es-CO') : 'N/A'}
                              </p>
                            </div>
                            <div className="space-y-0.5 border-t border-dashed border-slate-300 pt-2 max-w-[250px] mx-auto w-full">
                              <p className="font-bold text-slate-700">Firma Recibido / Proveedor</p>
                              <p className="text-[9px] text-slate-400">Nombre:</p>
                              <p className="text-[9px] text-slate-400">Fecha aceptación:</p>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Pie de Página Fijo (respetado en TODAS las hojas) */}
                    <footer className="mt-auto pt-2 border-t border-slate-200 flex items-center justify-between gap-4 text-[9px] text-slate-400 shrink-0">
                      <div className="min-w-0 truncate">
                        {empresaData.nombre || 'EDATIA S.A.S'} · NIT {formatNit(empresaData.nit, empresaData.digitoVerificacion)} · Orden de Compra {oc.numero}
                      </div>
                      <div className="shrink-0 font-bold text-slate-500 tabular-nums">
                        Página {page.pageNumber} de {page.totalPages}
                      </div>
                    </footer>
                  </section>
                ))}
              </div>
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
      )}
    </>
  )
}
