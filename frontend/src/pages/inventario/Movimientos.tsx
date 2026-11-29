import { useState, useEffect } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Link, useSearchParams } from 'react-router-dom'
import { 
  getOrdenesCompra, 
  getMovimientos, 
  getBodegas, 
  getProductos, 
  getFacturasCompra, 
  recibirTraslado, 
  getStock, 
  postAjuste,
  FacturaCompra,
  getRecepcionesProducto
} from '../../services/inventario.service'
import { 
  FileText, RotateCcw, AlertTriangle, Trash2, Search, ArrowUpRight, 
  ArrowDownLeft, ArrowLeftRight, Clock, CheckCircle, Plus, BookOpen, 
  HelpCircle, Sparkles, Layers, Box, CheckSquare, Printer, X 
} from 'lucide-react'
import { getDocumentosConfig } from '../../services/configuracion.service'

export function Movimientos() {
  const qc = useQueryClient()
  const [searchParams, setSearchParams] = useSearchParams()
  const docVerParam = searchParams.get('ver')
  const initialTab = searchParams.get('tab')
  const [activeTab, setActiveTab] = useState<'docs' | 'traslados-pendientes' | 'kardex' | 'bolsas'>(
    initialTab === 'traslados' || initialTab === 'traslados-pendientes' ? 'traslados-pendientes' :
    initialTab === 'kardex' ? 'kardex' :
    initialTab === 'bolsas' ? 'bolsas' : 'docs'
  )
  const [documentoVer, setDocumentoVer] = useState<any | null>(null)
  
  // Tab 1 filters
  const [filtroDocTipo, setFiltroDocTipo] = useState<string>('todos')
  const [filtroDocQ, setFiltroDocQ] = useState<string>('')

  // Tab Traslados filters
  const [filtroTrasladoEstado, setFiltroTrasladoEstado] = useState<'todos' | 'EN_TRANSITO' | 'RECIBIDO'>('todos')
  const [filtroTrasladoQ, setFiltroTrasladoQ] = useState<string>('')

  // Tab 2 filters
  const [kardexProductoId, setKardexProductoId] = useState<string>('todos')
  const [kardexBodegaId, setKardexBodegaId] = useState<string>('todos')
  const [kardexQ, setKardexQ] = useState<string>('')

  // Sub-tab inside Bolsas
  const [activeBolsaTab, setActiveBolsaTab] = useState<'averia' | 'perdida'>('averia')
  
  // Modals / forms for quick actions in bolsas
  const [bajaModalItem, setBajaModalItem] = useState<{ id: number; sku: string; nombre: string; cantidad: number; bodegaId: number; bolsa: 'averia' | 'perdida' } | null>(null)
  const [bajaObservacion, setBajaObservacion] = useState('')
  const [bajaAutorizado, setBajaAutorizado] = useState('')
  const [bajaCantidad, setBajaCantidad] = useState('')
  const [bajaError, setBajaError] = useState<string | null>(null)

  // 1. Fetch backend databases
  const { data: ocs = [] } = useQuery({ queryKey: ['ocs-movimientos'], queryFn: () => getOrdenesCompra() })
  const { data: movementsData } = useQuery({ 
    queryKey: ['kardex-movimientos'], 
    queryFn: () => getMovimientos({ limit: 100 }) 
  })
  const { data: bodegas = [] } = useQuery({ queryKey: ['bodegas-movimientos'], queryFn: getBodegas })
  const { data: productos = [] } = useQuery({ queryKey: ['productos-movimientos'], queryFn: () => getProductos({ activo: true }) })

  // 2. Fetch backend Facturas de Compra
  const { data: fcs = [] } = useQuery({
    queryKey: ['facturas-compra'],
    queryFn: () => getFacturasCompra()
  })

  // 3. Fetch backend stocks for Bags of Control
  const { data: stockItems = [] } = useQuery({
    queryKey: ['stock-movimientos'],
    queryFn: () => getStock()
  })

  const { data: recepciones = [] } = useQuery({
    queryKey: ['recepciones-producto'],
    queryFn: getRecepcionesProducto,
  })

  const { data: documentosConfig = [] } = useQuery({
    queryKey: ['documentos-config-movimientos'],
    queryFn: getDocumentosConfig,
  })

  const dbMovements = movementsData?.data || []

  // Resolve items and details for the selected document print view
  const getDocumentoDetalles = (doc: any) => {
    if (!doc) return null

    let itemsList: any[] = []
    let extraData: any = {}

    if (doc.tipo === 'OC') {
      const ocObj = ocs.find((o: any) => o.numero === doc.id || o.id === doc.dbId)
      if (ocObj) {
        itemsList = (ocObj.items || []).map((item: any) => ({
          sku: item.producto?.sku || 'S/SKU',
          nombre: item.producto?.nombre || 'Producto',
          cantidad: Number(item.cantidad),
          costoUnitario: Number(item.costoUnitario),
          descuento: (Number(item.cantidad) * Number(item.costoUnitario)) * ((item.descuentoPct || 0) / 100),
          iva: Number(item.ivaValor || 0),
          total: Number(item.total),
        }))
        extraData = {
          proveedor: ocObj.proveedor,
          bodega: ocObj.bodega,
          fechaEsperada: ocObj.fechaEsperada,
          subtotal: ocObj.subtotal,
          descuento: ocObj.descuento,
          iva: ocObj.iva,
          total: ocObj.total,
          notas: ocObj.notas,
        }
      }
    } else if (doc.tipo === 'RP') {
      let rpObj = (recepciones as any[]).find((r: any) => r.numero === doc.id || r.id === doc.dbId)
      let ocObj = ocs.find((o: any) => (o.recepciones || []).some((r: any) => r.numero === doc.id))
      if (!rpObj && ocObj) {
        rpObj = ocObj.recepciones?.find((r: any) => r.numero === doc.id)
      }
      let fcObj = fcs.find((f: any) => (f.recepciones || []).some((r: any) => r.numero === doc.id) || f.recepcionId === doc.id)
      if (!rpObj && fcObj) {
        rpObj = fcObj.recepciones?.find((r: any) => r.numero === doc.id)
      }

      if (rpObj) {
        if (!ocObj && rpObj.ordenCompra) ocObj = rpObj.ordenCompra
        if (!fcObj && rpObj.facturaCompra) fcObj = rpObj.facturaCompra

        const prov = rpObj.facturaCompra?.proveedor || rpObj.ordenCompra?.proveedor || fcObj?.proveedor || ocObj?.proveedor
        const bod = rpObj.bodega || rpObj.ordenCompra?.bodega || ocObj?.bodega || fcObj?.bodega

        itemsList = (rpObj.items || []).map((item: any, idx: number) => {
          let prodObj = item.producto || item.ordenCompraItem?.producto || item.facturaCompraItem?.producto || productos.find((p: any) => p.id === item.productoId)
          let varObj = item.variante || item.ordenCompraItem?.variante || item.facturaCompraItem?.variante

          // Fallback 1: Buscar en fcObj o fcs mediante facturaCompraItemId
          if ((!prodObj || !varObj) && item.facturaCompraItemId) {
            const fItem = fcObj?.items?.find((fi: any) => fi.id === item.facturaCompraItemId) ||
                          fcs.flatMap((f: any) => f.items || []).find((fi: any) => fi.id === item.facturaCompraItemId)
            if (fItem) {
              prodObj = prodObj || fItem.producto || productos.find((p: any) => p.id === fItem.productoId)
              varObj = varObj || fItem.variante
            }
          }

          // Fallback 2: Buscar en ocObj o ocs mediante ordenCompraItemId
          if ((!prodObj || !varObj) && item.ordenCompraItemId) {
            const oItem = ocObj?.items?.find((oi: any) => oi.id === item.ordenCompraItemId) ||
                          ocs.flatMap((o: any) => o.items || []).find((oi: any) => oi.id === item.ordenCompraItemId)
            if (oItem) {
              prodObj = prodObj || oItem.producto || productos.find((p: any) => p.id === oItem.productoId)
              varObj = varObj || oItem.variante
            }
          }

          // Fallback 3: Buscar en movimientos de Kardex asociados a esta RP
          if (!prodObj) {
            const relatedMov = dbMovements.find((m: any) =>
              (m.referenciaId === rpObj.numero || m.referenciaId === doc.id || (m.notas && m.notas.includes(rpObj.numero || doc.id))) &&
              (m.productoId === item.productoId || (item.cantidadRecibida && Math.abs(Number(m.cantidad)) === Number(item.cantidadRecibida)))
            )
            if (relatedMov) {
              prodObj = relatedMov.producto || productos.find((p: any) => p.id === relatedMov.productoId)
              if (!varObj && relatedMov.notas?.match(/\[Variante:\s*(.+?)\]/)) {
                varObj = { nombre: relatedMov.notas.match(/\[Variante:\s*(.+?)\]/)[1] }
              }
            }
          }

          // Fallback 4: Correlación posicional en fcObj o ocObj
          if (!prodObj && fcObj?.items?.[idx]) {
            const fi = fcObj.items[idx]
            prodObj = fi.producto || productos.find((p: any) => p.id === fi.productoId)
            varObj = varObj || fi.variante
          } else if (!prodObj && ocObj?.items?.[idx]) {
            const oi = ocObj.items[idx]
            prodObj = oi.producto || productos.find((p: any) => p.id === oi.productoId)
            varObj = varObj || oi.variante
          }

          const sku = varObj?.sku || prodObj?.sku || (prodObj?.codigoBarras ? String(prodObj.codigoBarras) : 'S/SKU')
          const nombre = varObj?.nombre ? `${prodObj?.nombre || 'Producto'} (${varObj.nombre})` : (prodObj?.nombre || 'Producto')

          return {
            sku,
            nombre,
            cantidad: Number(item.cantidadRecibida),
            costoUnitario: Number(item.costoUnitario),
            total: Number(item.cantidadRecibida) * Number(item.costoUnitario),
          }
        })

        extraData = {
          ocNumero: ocObj?.numero || rpObj.ordenCompra?.numero || null,
          fcNumero: fcObj?.numero || rpObj.facturaCompra?.numero || (fcObj?.consecutivoProveedor ? `FC ${fcObj.prefijoProveedor || ''} ${fcObj.consecutivoProveedor}` : null),
          proveedor: prov,
          bodega: bod,
          bodegaDestino: bod,
          notas: rpObj.notas,
          total: itemsList.reduce((acc, i) => acc + i.total, 0)
        }
      } else {
        // RP de Traslado o Recepción física registrada en movimientos
        const movs = dbMovements.filter((m: any) => {
          if (m.tipo !== 'TRASLADO_ENTRADA') return false
          const masterId = m.referenciaId || (m.numero ? m.numero.replace(/-\d+$/, '') : null)
          return masterId === doc.id || m.numero === doc.id
        })
        if (movs.length > 0) {
          itemsList = movs.map((m: any) => {
            const prodObj = m.producto || productos.find((p: any) => p.id === m.productoId)
            const varNombre = m.notas?.match(/\[Variante:\s*(.+?)\]/)?.[1]
            return {
              sku: prodObj?.sku || 'S/SKU',
              nombre: varNombre ? `${prodObj?.nombre || 'Producto'} (${varNombre})` : (prodObj?.nombre || 'Producto'),
              cantidad: Math.abs(Number(m.cantidad)),
              costoUnitario: Number(m.costoUnitario),
              total: Math.abs(Number(m.cantidad)) * Number(m.costoUnitario),
              lote: m.notas?.match(/\[Lote:\s*(.+?)\]/)?.[1] || null
            }
          })
          extraData = {
            bodega: movs[0].bodegaDestino || movs[0].bodegaOrigen,
            bodegaDestino: movs[0].bodegaDestino || movs[0].bodegaOrigen,
            notas: movs[0].notas,
            total: itemsList.reduce((acc, i) => acc + i.total, 0)
          }
        }
      }
    } else if (doc.tipo === 'FC') {
      const fcObj = fcs.find((f: any) => f.numero === doc.id || f.id === doc.dbId)
      if (fcObj) {
        itemsList = (fcObj.items || []).map((item: any) => {
          const prodObj = item.producto || productos.find((p: any) => p.id === item.productoId)
          const varObj = item.variante
          const sku = varObj?.sku || prodObj?.sku || (prodObj?.codigoBarras ? String(prodObj.codigoBarras) : 'S/SKU')
          const nombre = varObj?.nombre ? `${prodObj?.nombre || 'Producto'} (${varObj.nombre})` : (prodObj?.nombre || 'Producto')
          return {
            sku,
            nombre,
            cantidad: Number(item.cantidad),
            costoUnitario: Number(item.costoUnitario),
            total: Number(item.subtotal || (item.cantidad * item.costoUnitario)),
          }
        })
        extraData = {
          proveedor: fcObj.proveedor,
          fechaEmision: fcObj.fechaEmision,
          fechaVencimiento: fcObj.fechaVencimiento,
          subtotal: fcObj.subtotal,
          descuento: fcObj.descuento,
          iva: fcObj.iva,
          total: fcObj.total,
          xmlAdjunto: fcObj.xmlAdjunto,
          recepcionId: fcObj.recepcionId,
          notas: fcObj.notes || fcObj.notas,
        }
      }
    } else if (doc.tipo === 'AINE' || doc.tipo === 'AINS') {
      const movs = dbMovements.filter((m: any) => m.numero === doc.id)
      if (movs.length > 0) {
        itemsList = movs.map((m: any) => {
          const seriales = m.tipo === 'AJUSTE_POSITIVO' 
            ? (m.serialesEntrada || []) 
            : (m.serialesSalida || [])
          return {
            sku: m.producto?.sku || 'S/SKU',
            nombre: m.producto?.nombre || 'Producto',
            cantidad: Math.abs(Number(m.cantidad)),
            costoUnitario: Number(m.costoUnitario),
            total: Math.abs(Number(m.cantidad)) * Number(m.costoUnitario),
            seriales: seriales.map((s: any) => s.serial).join(', '),
            lote: m.notas?.match(/\[Lote:\s*(.+?)\]/)?.[1] || m.notas?.match(/\[Lotes FEFO:\s*(.+?)\]/)?.[1] || null
          }
        })
        extraData = {
          bodega: movs[0].bodegaOrigen || movs[0].bodegaDestino,
          concepto: movs[0].concepto,
          notas: movs[0].notas,
          usuarioId: movs[0].usuarioId,
          total: itemsList.reduce((acc, i) => acc + i.total, 0)
        }
      }
    } else if (doc.tipo === 'TI') {
      const movs = dbMovements.filter((m: any) => {
        if (m.tipo !== 'TRASLADO_SALIDA') return false
        const masterId = m.referenciaId || (m.numero ? m.numero.replace(/-\d+$/, '') : null)
        return masterId === doc.id || m.numero === doc.id
      })
      if (movs.length > 0) {
        itemsList = movs.map((m: any) => {
          const seriales = m.serialesSalida || m.serialesEntrada || []
          const prodObj = m.producto || productos.find((p: any) => p.id === m.productoId)
          const varNombre = m.notas?.match(/\[Variante:\s*(.+?)\]/)?.[1]
          return {
            sku: prodObj?.sku || 'S/SKU',
            nombre: varNombre ? `${prodObj?.nombre || 'Producto'} (${varNombre})` : (prodObj?.nombre || 'Producto'),
            cantidad: Math.abs(Number(m.cantidad)),
            costoUnitario: Number(m.costoUnitario),
            total: Math.abs(Number(m.cantidad)) * Number(m.costoUnitario),
            seriales: seriales.map((s: any) => s.serial).join(', '),
            lote: m.notas?.match(/\[Lote:\s*(.+?)\]/)?.[1] || null
          }
        })
        extraData = {
          bodegaOrigen: movs[0].bodegaOrigen,
          bodegaDestino: movs[0].bodegaDestino,
          notas: movs[0].notes || movs[0].notas,
          total: itemsList.reduce((acc, i) => acc + i.total, 0),
          estado: doc.estado,
        }
      }
    }

    return { itemsList, extraData }
  }

  // Helper para extraer el ID maestro del documento de traslado
  const getTransferDocId = (m: any) => {
    if (m.referenciaId) return m.referenciaId
    if (m.numero) {
      return m.numero.replace(/-E(-\d+)?$/, '').replace(/-\d+$/, '')
    }
    return `TI-${m.id}`
  }

  // Agrupar movimientos TRASLADO_SALIDA por documento maestro
  const trasladosGrouped = dbMovements
    .filter((m: any) => m.tipo === 'TRASLADO_SALIDA')
    .reduce((acc: Record<string, any>, m: any) => {
      const docId = getTransferDocId(m)
      if (!acc[docId]) {
        acc[docId] = {
          id: docId,
          dbId: m.id,
          numero: docId,
          tipo: 'TI',
          bodegaOrigenId: m.bodegaOrigenId,
          bodegaOrigenNombre: m.bodegaOrigen?.nombre || 'Bodega Origen',
          bodegaDestinoId: m.bodegaDestinoId,
          bodegaDestinoNombre: m.bodegaDestino?.nombre || 'Bodega Destino',
          items: [],
          totalCantidad: 0,
          totalCosto: 0,
          estado: m.estado || 'RECIBIDO',
          fecha: m.fechaMovimiento,
          fechaVerificacion: m.fechaVerificacion,
          autorizadoPor: 'Supervisor',
          notas: m.notas || ''
        }
      }
      acc[docId].items.push(m)
      acc[docId].totalCantidad += Number(m.cantidad || 0)
      acc[docId].totalCosto += Number(m.cantidad || 0) * Number(m.costoUnitario || 0)
      if (m.estado === 'EN_TRANSITO') {
        acc[docId].estado = 'EN_TRANSITO'
      }
      return acc
    }, {})

  const traslados = Object.values(trasladosGrouped).map((t: any) => {
    const itemCount = t.items.length
    const resumenProd = itemCount === 1 
      ? t.items[0]?.producto?.nombre || '1 producto' 
      : `${itemCount} productos trasladados`
    const resumenSku = itemCount === 1 ? (t.items[0]?.producto?.sku || '') : `${itemCount} referencias`

    return {
      ...t,
      productoNombre: resumenProd,
      productoSku: resumenSku,
      cantidad: t.totalCantidad,
    }
  })

  // Filtered traslados for the unified tab
  const trasladosFiltrados = traslados.filter((t: any) => {
    if (filtroTrasladoEstado !== 'todos' && t.estado !== filtroTrasladoEstado) return false
    if (filtroTrasladoQ) {
      const q = filtroTrasladoQ.toLowerCase()
      return (
        t.id.toLowerCase().includes(q) ||
        t.productoNombre.toLowerCase().includes(q) ||
        t.productoSku.toLowerCase().includes(q) ||
        t.bodegaOrigenNombre.toLowerCase().includes(q) ||
        t.bodegaDestinoNombre.toLowerCase().includes(q) ||
        t.items.some((it: any) => 
          it.producto?.nombre?.toLowerCase().includes(q) || 
          it.producto?.sku?.toLowerCase().includes(q)
        )
      )
    }
    return true
  })

  // Extract real adjustments from dbMovements
  const ajustes = dbMovements
    .filter((m: any) => m.tipo === 'AJUSTE_POSITIVO' || m.tipo === 'AJUSTE_NEGATIVO')
    .map((m: any) => {
      // Determine motivo if possible from notes/concept
      let motivo = 'GENERAL'
      const notasLower = (m.notas || '').toLowerCase()
      if (m.concepto === 'DAR_DE_BAJA' || notasLower.includes('baja contable') || notasLower.includes('dar de baja')) {
        motivo = 'DAR_DE_BAJA'
      } else if (notasLower.includes('averia') || notasLower.includes('avería')) {
        motivo = 'AVERIA'
      } else if (notasLower.includes('perdida') || notasLower.includes('pérdida')) {
        motivo = 'PERDIDA'
      }

      return {
        id: m.numero || `AI-${m.id}`,
        dbId: m.id,
        tipo: m.tipo === 'AJUSTE_POSITIVO' ? 'AINE' : 'AINS',
        motivo,
        bodegaNombre: m.bodegaOrigen?.nombre || m.bodegaDestino?.nombre || 'Bodega Especial',
        cantidad: Math.abs(Number(m.cantidad)),
        observacion: m.notas || m.concepto || '',
        autorizadoPor: 'Supervisor',
        fecha: m.fechaMovimiento
      }
    })

  // Extract bags of control from backend Stock items
  const bolsaAverias = stockItems
    .filter((s: any) => s.bodega?.codigo === 'B-AVERIAS' && Number(s.cantidad) > 0)
    .map((s: any) => ({
      id: s.id,
      sku: s.producto?.sku || '',
      nombre: s.producto?.nombre || 'Producto',
      cantidad: Number(s.cantidad),
      bodegaId: s.bodegaId,
      fecha: s.updatedAt || new Date().toISOString()
    }))

  const bolsaPerdidas = stockItems
    .filter((s: any) => s.bodega?.codigo === 'B-PERDIDAS' && Number(s.cantidad) > 0)
    .map((s: any) => ({
      id: s.id,
      sku: s.producto?.sku || '',
      nombre: s.producto?.nombre || 'Producto',
      cantidad: Number(s.cantidad),
      bodegaId: s.bodegaId,
      fecha: s.updatedAt || new Date().toISOString()
    }))

  const recibirTrasladoMutation = useMutation({
    mutationFn: ({ idNum, documentoId }: { idNum: number; documentoId?: number }) => recibirTraslado(idNum, documentoId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['kardex-movimientos'] })
      qc.invalidateQueries({ queryKey: ['productos-existencias'] })
      qc.invalidateQueries({ queryKey: ['stock'] })
      qc.invalidateQueries({ queryKey: ['stock-movimientos'] })
      qc.invalidateQueries({ queryKey: ['inv-kpis'] })
    },
    onError: (err: any) => {
      alert(err?.response?.data?.message || 'Error al verificar la recepción del traslado')
    }
  })

  // Dual verification: receive Traslado
  const handleVerifyTraslado = (id: string | number, documentoId?: number) => {
    recibirTrasladoMutation.mutate({ idNum: Number(id), documentoId })
  }

  // 3. Consolidate ALL documents
  const allDocs: any[] = []
  const addedRpIds = new Set<string>()

  // Add all global RPs first (from RecepcionMercancia)
  ;(recepciones as any[]).forEach((rp: any) => {
    if (addedRpIds.has(rp.numero)) return
    addedRpIds.add(rp.numero)
    const ocNum = rp.ordenCompra?.numero || ocs.find(o => o.id === rp.ordenCompraId || o.recepciones?.some((r: any) => r.numero === rp.numero))?.numero
    const fcNum = rp.facturaCompra?.numero || (rp.facturaCompra?.consecutivoProveedor ? `FC ${rp.facturaCompra.prefijoProveedor || ''} ${rp.facturaCompra.consecutivoProveedor}` : null) || fcs.find(f => f.recepcionId === rp.numero || f.id === rp.facturaCompraId)?.numero
    const bodegaNombre = rp.bodega?.nombre || rp.ordenCompra?.bodega?.nombre || 'Destino'

    allDocs.push({
      id: rp.numero,
      dbId: rp.id,
      tipo: 'RP',
      tipoLabel: 'Recepción de Mercancía',
      origenDestino: `Bodega: ${bodegaNombre}`,
      total: null,
      fecha: rp.fecha || rp.createdAt,
      estado: rp.inventarioAfectado ? 'PROCESADA' : 'PENDIENTE',
      documentosRelacionados: {
        oc: ocNum || null,
        fc: fcNum || null,
      }
    })
  })

  // Add OCs
  ocs.forEach(oc => {
    allDocs.push({
      id: oc.numero || `OC-SIM-${oc.id}`,
      dbId: oc.id,
      tipo: 'OC',
      tipoLabel: 'Orden de Compra',
      origenDestino: oc.proveedor?.nombre || 'Proveedor',
      total: oc.total,
      fecha: oc.fechaEmision,
      estado: oc.estado,
      documentosRelacionados: {
        rp: oc.recepciones?.map((r: any) => r.numero).join(', ') || null,
        fc: fcs.find(f => f.recepcionId && oc.recepciones?.some((r: any) => r.numero === f.recepcionId))?.id || null
      }
    })

    // Extract RPs from OCs
    if (oc.recepciones) {
      oc.recepciones.forEach((rp: any) => {
        if (addedRpIds.has(rp.numero)) return
        addedRpIds.add(rp.numero)
        allDocs.push({
          id: rp.numero,
          tipo: 'RP',
          tipoLabel: 'Recepción de Producto',
          origenDestino: `Bodega: ${oc.bodega?.nombre || 'Destino'}`,
          total: null,
          fecha: rp.fecha,
          estado: 'PROCESADA',
          documentosRelacionados: {
            oc: oc.numero,
            fc: fcs.find(f => f.recepcionId === rp.numero)?.id || null
          }
        })
      })
    }
  })

  // Add FCs
  fcs.forEach(fc => {
    allDocs.push({
      id: fc.numero,
      dbId: fc.id,
      tipo: 'FC',
      tipoLabel: 'Factura de Compra',
      origenDestino: fc.proveedor?.nombre || 'Proveedor',
      total: Number(fc.total),
      fecha: fc.fechaEmision,
      estado: fc.estado || (fc.recepcionId ? 'CRUZADA' : 'REGISTRADA'),
      documentosRelacionados: {
        rp: fc.recepcionId,
        oc: ocs.find(oc => oc.recepciones?.some((r: any) => r.numero === fc.recepcionId))?.numero || null
      }
    })
  })

  // Add AIs (Ajustes)
  ajustes.forEach(ai => {
    allDocs.push({
      id: ai.id,
      tipo: ai.tipo,
      tipoLabel: ai.tipo === 'AINE' ? 'Ajuste Entrada (AINE)' : `Ajuste Salida (AINS - ${ai.motivo})`,
      origenDestino: `Bodega: ${ai.bodegaNombre}`,
      total: null,
      fecha: ai.fecha,
      estado: 'COMPLETADO',
      documentosRelacionados: {
        autorizado: ai.autorizadoPor,
        obs: ai.observacion
      }
    })
  })

  // Add TIs (Traslados) - Consolidado en 1 solo documento maestro
  traslados.forEach((ti: any) => {
    allDocs.push({
      id: ti.id,
      dbId: ti.dbId,
      tipo: 'TI',
      tipoLabel: 'Traslado de Inventario',
      origenDestino: `De ${ti.bodegaOrigenNombre} a ${ti.bodegaDestinoNombre}`,
      total: ti.totalCosto > 0 ? ti.totalCosto : null,
      fecha: ti.fecha,
      estado: ti.estado,
      documentosRelacionados: {
        autorizado: ti.autorizadoPor,
        verif: ti.estado === 'RECIBIDO' ? 'Recibido y Verificado' : 'Pendiente Verificación',
        detalles: ti.productoNombre,
        notas: ti.notas
      }
    })
  })

  // Map and add TRASLADO_ENTRADA movements ONLY if it is an inter-branch reception with a real RP document
  const recepcionesTrasladoGrouped = dbMovements
    .filter((m: any) => {
      if (m.tipo !== 'TRASLADO_ENTRADA') return false
      // Solo traslados entre sucursales diferentes que fueron recibidos formalmente con documento RP
      const num = m.numero || ''
      const isRpDoc = num.startsWith('RP') || m.referenciaTipo === 'RP'
      return isRpDoc
    })
    .reduce((acc: Record<string, any>, m: any) => {
      const rpId = m.referenciaId || (m.numero ? m.numero.replace(/-\d+$/, '') : `RP-${m.id}`)
      const bodegaDestino = bodegas.find((b: any) => String(b.id) === String(m.bodegaDestinoId))
      const bodegaOrigen = bodegas.find((b: any) => String(b.id) === String(m.bodegaOrigenId))
      const mPar = dbMovements.find((x: any) => x.id === m.movimientoParId || (x.movimientoParId === m.id && x.tipo === 'TRASLADO_SALIDA'))
      const trasladoNumero = mPar?.referenciaId || mPar?.numero || 'S/Ref'

      if (!acc[rpId]) {
        acc[rpId] = {
          id: rpId,
          dbId: m.id,
          tipo: 'RP',
          tipoLabel: 'Recepción de Traslado (RP)',
          origenDestino: `Bodega: ${bodegaDestino?.nombre || 'Destino'}`,
          total: 0,
          fecha: m.fechaMovimiento,
          estado: m.estado || 'RECIBIDO',
          items: [],
          documentosRelacionados: {
            oc: null,
            fc: null,
            trasladoRef: trasladoNumero,
            bodegaOrigenNombre: bodegaOrigen?.nombre || 'Origen'
          }
        }
      }
      acc[rpId].items.push(m)
      acc[rpId].total += Number(m.cantidad || 0) * Number(m.costoUnitario || 0)
      return acc
    }, {})

  const recepcionesTraslado = Object.values(recepcionesTrasladoGrouped).map((rp: any) => ({
    ...rp,
    total: rp.total > 0 ? rp.total : null
  }))

  recepcionesTraslado.forEach(rp => {
    if (addedRpIds.has(rp.id)) return
    addedRpIds.add(rp.id)
    allDocs.push(rp)
  })

  // Sort and filter documents
  const sortedDocs = allDocs.sort((a, b) => new Date(b.fecha).getTime() - new Date(a.fecha).getTime())
  
  // Automatically open document from URL query param if present
  useEffect(() => {
    if (docVerParam && sortedDocs.length > 0) {
      const found = sortedDocs.find((d: any) => d.id === docVerParam)
      if (found) {
        setDocumentoVer(found)
      }
    }
  }, [docVerParam, sortedDocs])
  
  const filteredDocs = sortedDocs.filter(d => {
    const matchTipo = filtroDocTipo === 'todos' || 
      (filtroDocTipo === 'OC' && d.tipo === 'OC') ||
      (filtroDocTipo === 'FC' && d.tipo === 'FC') ||
      (filtroDocTipo === 'RP' && d.tipo === 'RP') ||
      (filtroDocTipo === 'TI' && d.tipo === 'TI') ||
      (filtroDocTipo === 'AI' && (d.tipo === 'AINE' || d.tipo === 'AINS'))

    const matchQ = !filtroDocQ || 
      d.id.toLowerCase().includes(filtroDocQ.toLowerCase()) ||
      d.origenDestino.toLowerCase().includes(filtroDocQ.toLowerCase()) ||
      d.tipoLabel.toLowerCase().includes(filtroDocQ.toLowerCase())

    return matchTipo && matchQ
  })

  // 4. Kardex list consolidation & deduplication
  const combinedMovements = dbMovements
    .filter((m: any, i: number, arr: any[]) => arr.findIndex(x => x.id === m.id) === i)
    .sort((a, b) => new Date(b.fechaMovimiento).getTime() - new Date(a.fechaMovimiento).getTime())

  // Helper para resolver el código de documento legible en Kardex
  const formatDocNumero = (m: any) => {
    // 1. Extraer número de recepción de las notas si existe (ej: "Recepción RP-6 ...")
    if (m.notas) {
      const matchRp = m.notas.match(/Recepci[oó]n\s+([A-Za-z0-9\-_]+)/i)
      if (matchRp && matchRp[1]) return matchRp[1]
    }

    // 2. Si referenciaId ya es un documento formateado (ej: "TIPC-3", "RP-6", "FE-101", "OC-2024-001")
    if (m.referenciaId && isNaN(Number(m.referenciaId))) {
      return m.referenciaId
    }

    // 3. Si el concepto es RECEPCION_COMPRA y referenciaId es numérico (ID de FC o OC)
    if (m.concepto === 'RECEPCION_COMPRA' || m.referenciaTipo === 'FACTURA_COMPRA') {
      const fc = fcs.find((f: any) => String(f.id) === String(m.referenciaId) || f.numero === m.referenciaId)
      if (fc?.recepcionId) return fc.recepcionId
      if (fc?.numero) return fc.numero
      if (m.referenciaId) return `RP-${m.referenciaId}`
    }

    // 4. Si es Orden de Compra y referenciaId es numérico
    if (m.referenciaTipo === 'OrdenCompra' || m.referenciaTipo === 'ORDEN_COMPRA') {
      const oc = ocs.find((o: any) => String(o.id) === String(m.referenciaId) || o.numero === m.referenciaId)
      if (oc?.numero) return oc.numero
      if (m.referenciaId) return `OC-${m.referenciaId}`
    }

    // 5. Si es Venta y el numeroMov es VTA-FE-102-1
    if (m.tipo === 'VENTA' || m.referenciaTipo === 'FACTURA_VENTA') {
      if (m.numero?.startsWith('VTA-')) {
        const parts = m.numero.split('-')
        if (parts.length >= 3) {
          return parts.slice(1, -1).join('-')
        }
      }
      if (m.referenciaId && !isNaN(Number(m.referenciaId))) {
        return `FV-${m.referenciaId}`
      }
    }

    // 6. Si es Venta POS (ej: FPBW-1)
    if (m.referenciaTipo === 'VENTA_POS') {
      return m.referenciaId || m.numero
    }

    if (m.numero?.startsWith('POS-')) {
      const parts = m.numero.split('-')
      if (parts.length >= 3) {
        return parts.slice(0, -1).join('-')
      }
    }

    return m.referenciaId || m.numero
  }

  const filteredKardex = combinedMovements.filter(m => {
    const matchProd = kardexProductoId === 'todos' || String(m.productoId) === kardexProductoId
    const matchBodega = kardexBodegaId === 'todos' || 
      (m.bodegaOrigen && String(m.bodegaOrigen.id) === kardexBodegaId) ||
      (m.bodegaDestino && String(m.bodegaDestino.id) === kardexBodegaId)
    
    const docDisplay = formatDocNumero(m).toLowerCase()
    const matchQ = !kardexQ || 
      m.numero.toLowerCase().includes(kardexQ.toLowerCase()) ||
      docDisplay.includes(kardexQ.toLowerCase()) ||
      (m.referenciaId && m.referenciaId.toLowerCase().includes(kardexQ.toLowerCase())) ||
      m.producto?.nombre.toLowerCase().includes(kardexQ.toLowerCase()) ||
      m.producto?.sku.toLowerCase().includes(kardexQ.toLowerCase())

    return matchProd && matchBodega && matchQ
  })

  // 5. Submit Definitive Baja from control bolsas
  const handleOpenBaja = (item: any, bolsa: 'averia' | 'perdida') => {
    setBajaModalItem({ ...item, bolsa })
    setBajaCantidad(String(item.cantidad))
    setBajaObservacion('')
    setBajaAutorizado('')
    setBajaError(null)
  }

  const postAjusteMutation = useMutation({
    mutationFn: (payload: any) => postAjuste(payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['kardex-movimientos'] })
      qc.invalidateQueries({ queryKey: ['productos-existencias'] })
      qc.invalidateQueries({ queryKey: ['stock'] })
      qc.invalidateQueries({ queryKey: ['stock-movimientos'] })
      qc.invalidateQueries({ queryKey: ['inv-kpis'] })
      setBajaModalItem(null)
    },
    onError: (err: any) => {
      setBajaError(err?.response?.data?.message || 'Error al procesar la baja definitiva')
    }
  })

  const handleSubmitBaja = () => {
    setBajaError(null)
    if (!bajaModalItem) return
    const cantVal = parseFloat(bajaCantidad)
    if (!bajaCantidad || cantVal <= 0 || cantVal > bajaModalItem.cantidad) {
      return setBajaError('Ingrese una cantidad válida que no supere el saldo de la bolsa')
    }
    if (!bajaObservacion.trim()) {
      return setBajaError('La justificación / observación es obligatoria para dar de baja definitiva')
    }
    if (!bajaAutorizado.trim()) {
      return setBajaError('Indique quién autoriza la baja definitiva')
    }

    const prodObj = productos.find(p => p.sku === bajaModalItem.sku)
    if (!prodObj) {
      return setBajaError('Producto no encontrado en catálogo')
    }

    // Build positive/negative adjustment payload (negative to deduct stock)
    const payload = {
      productoId: prodObj.id,
      bodegaId: bajaModalItem.bodegaId,
      cantidad: -cantVal,
      motivo: 'DAR_DE_BAJA',
      notas: `Baja contable definitiva desde Bolsa de ${bajaModalItem.bolsa === 'averia' ? 'Averías' : 'Pérdidas'}. Autorizado por: ${bajaAutorizado.trim()}. Justificación: ${bajaObservacion.trim()}`
    }

    postAjusteMutation.mutate(payload)
  }

  const fmtMoneda = (n: number) => {
    return new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(n)
  }

  const docDetalles = getDocumentoDetalles(documentoVer)



  return (
    <div className="space-y-6 relative">
      
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-4 border-b border-slate-100 pb-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-800 tracking-tight flex items-center gap-2.5">
            <RotateCcw className="text-indigo-600" />
            Movimientos y Traslados de Inventario
          </h1>
          <p className="text-slate-500 text-sm mt-0.5">
            Trazabilidad consolidada de documentos, traslados entre bodegas, kardex valorizado y control de mermas
          </p>
        </div>

        <div className="flex gap-2">
          <Link
            to="/inventario/control-existencias/nuevo-traslado"
            className="flex items-center gap-2 px-4 py-2.5 bg-slate-800 text-white rounded-xl text-xs font-bold hover:bg-slate-900 transition-all shadow-sm active:scale-95"
          >
            <ArrowLeftRight size={14} /> Registrar Traslado (TI)
          </Link>
          <Link
            to="/inventario/control-existencias/nuevo-ajuste"
            className="flex items-center gap-2 px-4 py-2.5 bg-indigo-600 text-white rounded-xl text-xs font-bold hover:bg-indigo-700 transition-all shadow-md active:scale-95"
          >
            <Plus size={14} /> Registrar Ajuste (AI)
          </Link>
        </div>
      </div>

      {/* Tabs */}
      <div className="bg-white border border-slate-200 rounded-2xl p-1.5 shadow-sm w-full md:w-fit flex flex-wrap md:flex-nowrap gap-1">
        {(
          [['docs', 'Historial de Documentos', sortedDocs.length], 
           ['traslados-pendientes', 'Traslados entre Bodegas', traslados.length],
           ['kardex', 'Kardex Valorizado (CPP)', combinedMovements.length], 
           ['bolsas', 'Bolsas de Control', (bolsaAverias.length + bolsaPerdidas.length)]
          ] as [typeof activeTab, string, number][]
        ).map(([tab, label, count]) => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            className={`flex items-center gap-2 px-5 py-3 rounded-xl text-xs font-bold transition-all ${
              activeTab === tab 
                ? 'bg-indigo-600 text-white shadow-md shadow-indigo-100' 
                : 'text-slate-600 hover:bg-slate-50 hover:text-slate-800'
            }`}
          >
            {label}
            <span className={`text-[10px] px-1.5 py-0.5 rounded-full ${
              activeTab === tab ? 'bg-indigo-500 text-white' : 'bg-slate-100 text-slate-500'
            }`}>
              {count}
            </span>
          </button>
        ))}
      </div>

      {/* TAB 1: Historial de Documentos */}
      {activeTab === 'docs' && (
        <div className="space-y-4">
          
          {/* Filtros */}
          <div className="flex gap-3 flex-wrap items-center bg-white border border-slate-200 rounded-2xl p-3.5 shadow-sm">
            <div className="flex items-center gap-1.5">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest px-2">Filtrar Tipo:</span>
              <div className="flex gap-1.5 flex-wrap">
                {(
                  [['todos', 'Todos'], 
                   ['OC', 'OC'], 
                   ['FC', 'FC'], 
                   ['RP', 'RP'], 
                   ['TI', 'Traslados'], 
                   ['AI', 'Ajustes']
                  ] as [string, string][]
                ).map(([key, label]) => (
                  <button
                    key={key}
                    onClick={() => setFiltroDocTipo(key)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-all ${
                      filtroDocTipo === key 
                        ? 'bg-indigo-50 text-indigo-700 border-indigo-200' 
                        : 'border-slate-100 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            
            <div className="relative flex-1 min-w-[200px]">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                value={filtroDocQ}
                onChange={e => setFiltroDocQ(e.target.value)}
                placeholder="Buscar por código de documento, proveedor..."
                className="w-full pl-8 pr-3 py-2 bg-slate-50 border border-slate-100 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/20 outline-none"
              />
            </div>
          </div>

          {/* Tabla de Documentos */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            {filteredDocs.length === 0 ? (
              <div className="text-center py-16 text-slate-400 text-sm font-semibold">
                No se encontraron documentos comerciales con los filtros indicados.
              </div>
            ) : (
              <div className="overflow-x-auto custom-scrollbar">
                <table className="w-full text-xs min-w-[850px]">
                  <thead className="bg-slate-50 border-b border-slate-200">
                    <tr className="text-slate-400 uppercase font-semibold text-[10px] tracking-wider">
                      <th className="text-left px-6 py-4">Documento</th>
                      <th className="text-left px-6 py-4">Tipo</th>
                      <th className="text-left px-6 py-4">Origen / Destino</th>
                      <th className="text-left px-6 py-4">Fecha</th>
                      <th className="text-center px-6 py-4">Estado</th>
                      <th className="text-right px-6 py-4">Total</th>
                      <th className="text-left px-6 py-4">Documentos Cruzados / Notas</th>
                      <th className="px-6 py-4"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredDocs.map((doc, idx) => {
                      let tagColor = "bg-slate-100 text-slate-700"
                      if (doc.estado === 'APROBADA' || doc.estado === 'RECIBIDO' || doc.estado === 'PROCESADA' || doc.estado === 'COMPLETADO') {
                        tagColor = "bg-green-50 text-green-700 border-green-150"
                      } else if (doc.estado === 'ENVIADA' || doc.estado === 'CRUZADA' || doc.estado === 'REGISTRADA') {
                        tagColor = "bg-blue-50 text-blue-700 border-blue-150"
                      } else if (doc.estado === 'EN_TRANSITO') {
                        tagColor = "bg-amber-50 text-amber-700 border-amber-150"
                      }

                      return (
                        <tr key={doc.id + '-' + idx} className="hover:bg-slate-50 transition-colors">
                          <td className="px-6 py-4 font-mono font-bold text-slate-700">
                            <button
                              onClick={() => setDocumentoVer(doc)}
                              className="text-indigo-600 hover:text-indigo-850 hover:underline font-bold text-left"
                            >
                              {doc.id}
                            </button>
                          </td>
                          <td className="px-6 py-4 font-semibold text-slate-800">{doc.tipoLabel}</td>
                          <td className="px-6 py-4 text-slate-600 font-medium">{doc.origenDestino}</td>
                          <td className="px-6 py-4 text-slate-400 font-medium">
                            {new Date(doc.fecha).toLocaleDateString('es-CO', { day: '2-digit', month: 'short', year: 'numeric' })}
                          </td>
                          <td className="px-6 py-4 text-center">
                            <span className={`inline-flex font-bold px-2 py-0.5 rounded text-[9px] ${tagColor}`}>
                              {doc.estado}
                            </span>
                          </td>
                          <td className="px-6 py-4 text-right font-extrabold text-slate-800">
                            {doc.total ? fmtMoneda(doc.total) : '—'}
                          </td>
                          <td className="px-6 py-4 text-slate-500 font-medium">
                            {doc.tipo === 'OC' && (
                              <p className="text-[10px]">
                                {doc.documentosRelacionados.rp ? `Recepción: ${doc.documentosRelacionados.rp}` : 'Sin recepción asociada'}
                                {doc.documentosRelacionados.fc && ` · Factura: ${doc.documentosRelacionados.fc}`}
                              </p>
                            )}
                            {doc.tipo === 'FC' && (
                              <p className="text-[10px]">
                                {doc.documentosRelacionados.rp ? `Cruce RP: ${doc.documentosRelacionados.rp}` : 'Cruce manual'}
                                {doc.documentosRelacionados.oc && ` · Orden: ${doc.documentosRelacionados.oc}`}
                              </p>
                            )}
                            {doc.tipo === 'RP' && (
                              <p className="text-[10px]">
                                {doc.documentosRelacionados.oc ? (
                                  <>
                                    Orden Origen: {doc.documentosRelacionados.oc}
                                    {doc.documentosRelacionados.fc && ` · Cruzado en Factura: ${doc.documentosRelacionados.fc}`}
                                  </>
                                ) : doc.documentosRelacionados.trasladoRef ? (
                                  <>
                                    Cruce Traslado: <span className="font-semibold text-indigo-650">{doc.documentosRelacionados.trasladoRef}</span> (Origen: {doc.documentosRelacionados.bodegaOrigenNombre})
                                  </>
                                ) : (
                                  'Recepción Directa'
                                )}
                              </p>
                            )}
                            {(doc.tipo === 'AINE' || doc.tipo === 'AINS') && (
                              <p className="text-[10px] truncate max-w-xs" title={doc.documentosRelacionados.obs}>
                                {`Autorizado: ${doc.documentosRelacionados.autorizado} · Obs: ${doc.documentosRelacionados.obs || 'S/N'}`}
                              </p>
                            )}
                            {doc.tipo === 'TI' && (
                              <p className="text-[10px]">
                                <span className="font-medium text-slate-700">{doc.documentosRelacionados.detalles}</span>
                                {' · '}
                                {doc.documentosRelacionados.rpRef ? (
                                  <>
                                    Cruce RP: <span className="font-semibold text-green-650">{doc.documentosRelacionados.rpRef}</span>
                                  </>
                                ) : (
                                  `Resp: ${doc.documentosRelacionados.autorizado} · ${doc.documentosRelacionados.verif}`
                                )}
                              </p>
                            )}
                          </td>
                          <td className="px-6 py-4 text-right">
                            <button
                              onClick={() => setDocumentoVer(doc)}
                              className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-650 font-semibold rounded text-[10px] transition-all"
                            >
                              Ver Comprobante
                            </button>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB: Traslados entre Bodegas */}
      {activeTab === 'traslados-pendientes' && (
        <div className="space-y-4">
          {/* Filtros de Traslados */}
          <div className="flex gap-3 flex-wrap items-center justify-between bg-white border border-slate-200 rounded-2xl p-3.5 shadow-sm">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest px-2">Estado:</span>
              <div className="flex gap-1.5">
                {[
                  ['todos', 'Todos', traslados.length],
                  ['EN_TRANSITO', 'En Tránsito (Pendientes)', traslados.filter(t => t.estado === 'EN_TRANSITO').length],
                  ['RECIBIDO', 'Recibidos', traslados.filter(t => t.estado === 'RECIBIDO').length]
                ].map(([val, label, count]) => (
                  <button
                    key={val}
                    onClick={() => setFiltroTrasladoEstado(val as any)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
                      filtroTrasladoEstado === val
                        ? 'bg-slate-800 text-white shadow-sm'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    <span>{label}</span>
                    <span className="text-[10px] opacity-75">({count})</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="relative min-w-[240px] flex-1 max-w-sm">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
              <input
                type="text"
                placeholder="Buscar por código, producto o bodega..."
                value={filtroTrasladoQ}
                onChange={e => setFiltroTrasladoQ(e.target.value)}
                className="w-full pl-9 pr-3 py-1.5 border border-slate-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              />
            </div>
          </div>

          {/* Tabla de Traslados */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            {trasladosFiltrados.length === 0 ? (
              <div className="text-center py-16 text-slate-400 text-sm font-semibold">
                No se encontraron traslados con los filtros seleccionados.
              </div>
            ) : (
              <div className="overflow-x-auto custom-scrollbar">
                <table className="w-full text-xs min-w-[850px]">
                  <thead className="bg-slate-50 border-b border-slate-200">
                    <tr className="text-slate-400 uppercase font-semibold text-[10px] tracking-wider">
                      <th className="text-left px-6 py-4">Doc / N° Traslado</th>
                      <th className="text-left px-6 py-4">Fecha</th>
                      <th className="text-left px-6 py-4">Bodega Origen</th>
                      <th className="text-left px-6 py-4">Bodega Destino</th>
                      <th className="text-left px-6 py-4">Producto</th>
                      <th className="text-right px-6 py-4">Cantidad</th>
                      <th className="text-center px-6 py-4">Estado</th>
                      <th className="text-right px-6 py-4">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {trasladosFiltrados.map(t => {
                      const isPending = t.estado === 'EN_TRANSITO'
                      return (
                        <tr key={t.id} className="hover:bg-slate-50 transition-colors">
                          <td className="px-6 py-4 font-mono font-bold text-slate-700">{t.id}</td>
                          <td className="px-6 py-4 text-slate-400 font-medium">
                            {new Date(t.fecha).toLocaleDateString('es-CO', { day: '2-digit', month: 'short', year: 'numeric' })}
                          </td>
                          <td className="px-6 py-4 text-slate-600 font-semibold">{t.bodegaOrigenNombre}</td>
                          <td className="px-6 py-4 text-slate-800 font-bold">{t.bodegaDestinoNombre}</td>
                          <td className="px-6 py-4">
                            <p className="font-semibold text-slate-800">{t.productoNombre}</p>
                            <p className="text-[10px] font-mono text-slate-400">{t.productoSku}</p>
                          </td>
                          <td className="px-6 py-4 text-right font-extrabold text-indigo-600">{t.cantidad}</td>
                          <td className="px-6 py-4 text-center">
                            <span className={`inline-flex items-center gap-1 font-bold px-2.5 py-0.5 rounded-full text-[10px] ${
                              isPending
                                ? 'bg-amber-50 text-amber-700 border border-amber-200'
                                : 'bg-green-50 text-green-700 border border-green-200'
                            }`}>
                              {isPending ? 'En Tránsito' : 'Recibido'}
                            </span>
                          </td>
                          <td className="px-6 py-4 text-right">
                            <div className="flex items-center justify-end gap-2">
                              {isPending && (
                                <button
                                  onClick={() => handleVerifyTraslado(t.dbId)}
                                  disabled={recibirTrasladoMutation.isPending}
                                  className="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded text-[10px] transition-all shadow-sm active:scale-95"
                                >
                                  {recibirTrasladoMutation.isPending ? 'Recibiendo...' : 'Recibir en Destino'}
                                </button>
                              )}
                              <button
                                onClick={() => {
                                  const matchingDoc = sortedDocs.find((d: any) => d.id === t.id)
                                  if (matchingDoc) setDocumentoVer(matchingDoc)
                                }}
                                className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-600 font-semibold rounded text-[10px] transition-all"
                              >
                                Ver Comprobante
                              </button>
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: Kardex Valorizado */}
      {activeTab === 'kardex' && (
        <div className="space-y-4">
          
          {/* Filtros de Kardex */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3 bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
            <div>
              <label className="block text-[9px] font-bold text-slate-400 uppercase tracking-widest mb-1">Filtrar Producto</label>
              <select
                value={kardexProductoId}
                onChange={e => setKardexProductoId(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs font-semibold focus:outline-none"
              >
                <option value="todos">Todos los productos</option>
                {productos.map(p => (
                  <option key={p.id} value={String(p.id)}>{p.nombre} ({p.sku})</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[9px] font-bold text-slate-400 uppercase tracking-widest mb-1">Filtrar Bodega</label>
              <select
                value={kardexBodegaId}
                onChange={e => setKardexBodegaId(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs font-semibold focus:outline-none"
              >
                <option value="todos">Todas las bodegas</option>
                {bodegas.map(b => (
                  <option key={b.id} value={String(b.id)}>{b.nombre}</option>
                ))}
              </select>
            </div>

            <div className="md:col-span-2">
              <label className="block text-[9px] font-bold text-slate-400 uppercase tracking-widest mb-1">Buscar por código/motivo</label>
              <input
                value={kardexQ}
                onChange={e => setKardexQ(e.target.value)}
                placeholder="Buscar por SKU, nombre, N° de documento..."
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs focus:outline-none"
              />
            </div>
          </div>

          {/* Tabla Kardex */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            {filteredKardex.length === 0 ? (
              <div className="text-center py-16 text-slate-400 text-sm font-semibold">
                No hay movimientos registrados para los criterios seleccionados.
              </div>
            ) : (
              <div className="overflow-x-auto custom-scrollbar">
                <table className="w-full text-xs min-w-[850px]">
                  <thead className="bg-slate-50 border-b border-slate-200">
                    <tr className="text-slate-400 uppercase font-semibold text-[10px] tracking-wider">
                      <th className="text-left px-6 py-4">Fecha</th>
                      <th className="text-left px-6 py-4">Doc / N°</th>
                      <th className="text-left px-6 py-4">Tipo Mov</th>
                      <th className="text-left px-6 py-4">Producto</th>
                      <th className="text-left px-6 py-4">Bodega</th>
                      <th className="text-right px-6 py-4">Cantidad</th>
                      <th className="text-right px-6 py-4">CPP Promedio</th>
                      <th className="text-right px-6 py-4">Costo Total</th>
                      <th className="text-left px-6 py-4">Justificación / Notas</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredKardex.map((m, idx) => {
                      let movColor = "text-slate-700 bg-slate-50"
                      let movLabel = m.tipo

                      if (m.tipo === 'AJUSTE_POSITIVO' || m.tipo === 'ENTRADA' || m.tipo === 'TRASLADO_ENTRADA') {
                        movColor = "text-green-700 bg-green-50 border-green-200"
                        movLabel = m.tipo === 'AJUSTE_POSITIVO' ? 'AJUSTE (+)' : m.tipo
                      } else if (m.tipo === 'AJUSTE_NEGATIVO' || m.tipo === 'SALIDA' || m.tipo === 'TRASLADO_SALIDA' || m.tipo === 'VENTA') {
                        movColor = "text-red-700 bg-red-50 border-red-200"
                        movLabel = m.tipo === 'VENTA' ? 'VENTA (−)' : (m.tipo === 'AJUSTE_NEGATIVO' ? 'AJUSTE (−)' : m.tipo)
                      }

                      const bodegaTxt = m.bodegaOrigen?.nombre || m.bodegaDestino?.nombre || 'General'

                      return (
                        <tr key={m.id + '-' + idx} className="hover:bg-slate-50 transition-colors">
                          <td className="px-6 py-4 text-slate-400 font-medium">
                            {new Date(m.fechaMovimiento).toLocaleDateString('es-CO', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                          </td>
                          <td className="px-6 py-4 font-mono font-bold text-slate-700" title={m.numero}>
                            {formatDocNumero(m)}
                          </td>
                          <td className="px-6 py-4 text-center">
                            <span className={`inline-flex font-bold px-2 py-0.5 rounded text-[9px] ${movColor}`}>
                              {movLabel}
                            </span>
                          </td>
                          <td className="px-6 py-4">
                            <p className="font-semibold text-slate-800">{m.producto?.nombre}</p>
                            <p className="text-[10px] font-mono text-slate-400">{m.producto?.sku}</p>
                          </td>
                          <td className="px-6 py-4 text-slate-500 font-medium">{bodegaTxt}</td>
                          <td className="px-6 py-4 text-right font-extrabold text-slate-800">{m.cantidad}</td>
                          <td className="px-6 py-4 text-right text-slate-600 font-semibold">{m.saldoCpp ? fmtMoneda(m.saldoCpp) : '—'}</td>
                          <td className="px-6 py-4 text-right text-slate-700 font-bold">{m.costoTotal ? fmtMoneda(m.costoTotal) : '—'}</td>
                          <td className="px-6 py-4 text-slate-400 font-medium truncate max-w-xs" title={m.concepto || m.notas}>
                            {m.concepto || m.notas || '—'}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: Bolsas de Control */}
      {activeTab === 'bolsas' && (
        <div className="space-y-4">
          
          <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm flex items-center justify-between flex-wrap gap-4">
            <div className="flex bg-slate-100 p-1 rounded-xl">
              <button
                onClick={() => setActiveBolsaTab('averia')}
                className={`px-4 py-2 text-xs font-bold rounded-lg transition-all ${
                  activeBolsaTab === 'averia' 
                    ? 'bg-white text-indigo-600 shadow-sm border border-slate-100' 
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                Bolsa de Averías ({bolsaAverias.length})
              </button>
              <button
                onClick={() => setActiveBolsaTab('perdida')}
                className={`px-4 py-2 text-xs font-bold rounded-lg transition-all ${
                  activeBolsaTab === 'perdida' 
                    ? 'bg-white text-indigo-600 shadow-sm border border-slate-100' 
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                Bolsa de Pérdidas ({bolsaPerdidas.length})
              </button>
            </div>

            <div className="flex gap-2 items-center text-xs text-slate-500">
              <HelpCircle size={14} className="text-indigo-500" />
              <span>Los productos en bolsas están apartados del stock disponible y esperando auditoría o destrucción física definitiva.</span>
            </div>
          </div>

          {/* Tabla de Bolsa Activa */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            {activeBolsaTab === 'averia' ? (
              bolsaAverias.length === 0 ? (
                <div className="text-center py-16 text-slate-400 text-sm font-semibold">
                  No hay productos registrados en la Bolsa de Averías.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200">
                      <tr className="text-slate-400 uppercase font-semibold text-[10px] tracking-wider">
                        <th className="text-left px-6 py-4">Producto</th>
                        <th className="text-left px-6 py-4">SKU</th>
                        <th className="text-center px-6 py-4">Cantidad Dañada / Averiada</th>
                        <th className="text-left px-6 py-4">Fecha Movimiento</th>
                        <th className="px-6 py-4"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {bolsaAverias.map(item => (
                        <tr key={item.sku} className="hover:bg-slate-50 transition-colors">
                          <td className="px-6 py-4 font-semibold text-slate-800">{item.nombre}</td>
                          <td className="px-6 py-4 font-mono font-medium text-slate-500">{item.sku}</td>
                          <td className="px-6 py-4 text-center font-extrabold text-red-600">{item.cantidad}</td>
                          <td className="px-6 py-4 text-slate-400 font-medium">
                            {new Date(item.fecha).toLocaleDateString('es-CO', { day: '2-digit', month: 'short', year: 'numeric' })}
                          </td>
                          <td className="px-6 py-4 text-right">
                            <button
                              onClick={() => handleOpenBaja(item, 'averia')}
                              className="px-3 py-1.5 bg-red-50 hover:bg-red-100 text-red-700 font-bold rounded-lg text-[10px] transition-colors"
                            >
                              Dar de Baja Definitiva
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
            ) : (
              bolsaPerdidas.length === 0 ? (
                <div className="text-center py-16 text-slate-400 text-sm font-semibold">
                  No hay productos registrados en la Bolsa de Pérdidas.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200">
                      <tr className="text-slate-400 uppercase font-semibold text-[10px] tracking-wider">
                        <th className="text-left px-6 py-4">Producto</th>
                        <th className="text-left px-6 py-4">SKU</th>
                        <th className="text-center px-6 py-4">Cantidad Perdida</th>
                        <th className="text-left px-6 py-4">Fecha Movimiento</th>
                        <th className="px-6 py-4"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {bolsaPerdidas.map(item => (
                        <tr key={item.sku} className="hover:bg-slate-50 transition-colors">
                          <td className="px-6 py-4 font-semibold text-slate-800">{item.nombre}</td>
                          <td className="px-6 py-4 font-mono font-medium text-slate-500">{item.sku}</td>
                          <td className="px-6 py-4 text-center font-extrabold text-red-600">{item.cantidad}</td>
                          <td className="px-6 py-4 text-slate-400 font-medium">
                            {new Date(item.fecha).toLocaleDateString('es-CO', { day: '2-digit', month: 'short', year: 'numeric' })}
                          </td>
                          <td className="px-6 py-4 text-right">
                            <button
                              onClick={() => handleOpenBaja(item, 'perdida')}
                              className="px-3 py-1.5 bg-red-50 hover:bg-red-100 text-red-700 font-bold rounded-lg text-[10px] transition-colors"
                            >
                              Dar de Baja Definitiva
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
            )}
          </div>
        </div>
      )}

      {/* Baja modal Simulation (Premium inline popup overlay) */}
      {bajaModalItem && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-2xl p-6 space-y-4 animate-in fade-in zoom-in-95 duration-200">
            <div className="flex items-center gap-2.5 text-red-600">
              <AlertTriangle size={20} />
              <h3 className="font-extrabold text-slate-800 text-base">Dar de Baja Definitiva</h3>
            </div>
            
            <p className="text-xs text-slate-500">
              Esta operación retirará físicamente y de forma definitiva el inventario del producto{' '}
              <strong className="text-slate-800 font-bold">{bajaModalItem.nombre}</strong>.
            </p>

            {bajaError && (
              <div className="bg-red-50 border border-red-200 text-red-700 p-2.5 rounded-lg text-[10px] font-bold">
                {bajaError}
              </div>
            )}

            <div className="space-y-3">
              <div>
                <label className="block text-[9px] font-bold text-slate-400 uppercase tracking-widest mb-1">Cantidad a retirar (Máx: {bajaModalItem.cantidad})</label>
                <input
                  type="number"
                  min="1"
                  step="1"
                  value={bajaCantidad}
                  onChange={e => setBajaCantidad(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-mono"
                />
              </div>

              <div>
                <label className="block text-[9px] font-bold text-slate-400 uppercase tracking-widest mb-1">Autorizado por *</label>
                <input
                  value={bajaAutorizado}
                  onChange={e => setBajaAutorizado(e.target.value)}
                  placeholder="Supervisor o Auditor de almacén"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs"
                />
              </div>

              <div>
                <label className="block text-[9px] font-bold text-slate-400 uppercase tracking-widest mb-1">Observación / Justificación de la baja *</label>
                <textarea
                  value={bajaObservacion}
                  onChange={e => setBajaObservacion(e.target.value)}
                  placeholder="Justifique detalladamente el motivo de la baja definitiva..."
                  rows={2}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs resize-none"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                onClick={() => setBajaModalItem(null)}
                className="px-3.5 py-2 border border-slate-200 text-slate-600 rounded-lg text-xs font-bold hover:bg-slate-50 transition-all"
              >
                Cancelar
              </button>
              <button
                onClick={handleSubmitBaja}
                className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg text-xs font-bold transition-all shadow-md"
              >
                Confirmar Baja Definitiva
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Document Print/Voucher Modal */}
      {documentoVer && docDetalles && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm no-print">
          <div className="w-full max-w-4xl bg-white rounded-2xl border border-slate-200 shadow-2xl flex flex-col max-h-[90vh] overflow-hidden animate-in fade-in zoom-in-95 duration-200">
            {/* Modal Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50">
              <div className="flex items-center gap-2">
                <FileText className="text-indigo-600" size={18} />
                <h3 className="font-extrabold text-slate-800 text-sm">
                  Vista de Impresión / Comprobante
                </h3>
              </div>
              <div className="flex items-center gap-2">

                <button
                  onClick={() => {
                    window.print()
                  }}
                  className="flex items-center gap-1.5 px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition-all shadow-md active:scale-95"
                >
                  <Printer size={14} /> Imprimir Documento
                </button>
                <button
                  onClick={() => {
                    setDocumentoVer(null)
                    if (searchParams.get('ver')) {
                      setSearchParams({}, { replace: true })
                    }
                  }}
                  className="flex items-center gap-1.5 px-3 py-2 border border-slate-200 hover:bg-slate-100 text-slate-600 rounded-xl text-xs font-bold transition-all"
                >
                  <X size={14} /> Cerrar
                </button>
              </div>
            </div>

            {/* Modal Scrollable Content */}
            <div className="overflow-y-auto p-8 flex-1 bg-slate-100/30">
              {/* Voucher Printable Layout */}
              <div 
                id="printable-voucher" 
                className="bg-white border border-slate-200 rounded-2xl p-8 shadow-sm space-y-6 max-w-[210mm] mx-auto text-slate-800"
                style={{ minHeight: '270mm' }}
              >
                {/* Header info */}
                <div className="flex justify-between items-start border-b border-slate-200 pb-6">
                  <div className="space-y-1">
                    <h2 className="text-xl font-black tracking-tight text-slate-900">EDATIA S.A.S.</h2>
                    <p className="text-[10px] text-slate-500 font-medium">NIT: 901.458.332-1</p>
                    <p className="text-[10px] text-slate-400">Régimen Común de IVA</p>
                    <p className="text-[10px] text-slate-400">Calle 100 # 15-22, Of. 504, Bogotá D.C.</p>
                    <p className="text-[10px] text-slate-400">Tel: +57 (601) 321-4567 | soporte@edatia.com</p>
                  </div>
                  
                  <div className="text-right space-y-2">
                    <div className="bg-slate-50 border border-slate-100 rounded-xl p-3 inline-block">
                      <span className="block text-[8px] font-black text-indigo-600 uppercase tracking-widest">
                        Comprobante Interno
                      </span>
                      <span className="block text-base font-black font-mono text-slate-900 mt-0.5">
                        {documentoVer.tipoLabel?.toUpperCase()}
                      </span>
                      <span className="block text-sm font-black font-mono text-indigo-600 mt-0.5">
                        N° {documentoVer.id}
                      </span>
                    </div>
                    <div className="text-[10px] text-slate-500 font-semibold space-y-0.5">
                      <p>Fecha Emisión: {new Date(documentoVer.fecha).toLocaleDateString('es-CO', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</p>
                      {docDetalles.extraData?.fechaVencimiento && (
                        <p className="text-red-600">Fecha Vencimiento: {new Date(docDetalles.extraData.fechaVencimiento).toLocaleDateString('es-CO', { day: '2-digit', month: '2-digit', year: 'numeric' })}</p>
                      )}
                      <p className="mt-1">
                        Estado:{' '}
                        <span className="font-extrabold uppercase text-slate-700 bg-slate-100 px-1.5 py-0.5 rounded text-[8px]">
                          {documentoVer.estado}
                        </span>
                      </p>
                    </div>
                  </div>
                </div>

                {/* Meta Grid */}
                <div className="grid grid-cols-2 gap-6 bg-slate-50 border border-slate-150 rounded-xl p-4 text-[11px] text-slate-600 leading-relaxed">
                  <div className="space-y-1">
                    {docDetalles.extraData?.proveedor ? (
                      <>
                        <h4 className="font-black text-slate-950 uppercase tracking-wider text-[9px] mb-1">Datos del Proveedor</h4>
                        <p><strong className="font-bold text-slate-750">Razón Social:</strong> {docDetalles.extraData.proveedor.nombre || docDetalles.extraData.proveedor.nombreComercial}</p>
                        <p><strong className="font-bold text-slate-750">NIT / Doc:</strong> {docDetalles.extraData.proveedor.numeroDocumento || docDetalles.extraData.proveedor.nit || 'S/N'}</p>
                        {docDetalles.extraData.proveedor.email && <p><strong className="font-bold text-slate-750">Email:</strong> {docDetalles.extraData.proveedor.email}</p>}
                        {docDetalles.extraData.proveedor.telefono && <p><strong className="font-bold text-slate-750">Teléfono:</strong> {docDetalles.extraData.proveedor.telefono}</p>}
                      </>
                    ) : (
                      <>
                        <h4 className="font-black text-slate-950 uppercase tracking-wider text-[9px] mb-1">Origen / Responsable</h4>
                        {docDetalles.extraData?.bodegaOrigen ? (
                          <p><strong className="font-bold text-slate-750">Bodega Origen:</strong> {docDetalles.extraData.bodegaOrigen.nombre || docDetalles.extraData.bodegaOrigen}</p>
                        ) : docDetalles.extraData?.bodega ? (
                          <p><strong className="font-bold text-slate-750">Bodega:</strong> {docDetalles.extraData.bodega.nombre || docDetalles.extraData.bodega}</p>
                        ) : (
                          <p><strong className="font-bold text-slate-750">Tercero:</strong> {documentoVer.origenDestino}</p>
                        )}
                        {docDetalles.extraData?.usuarioId && <p><strong className="font-bold text-slate-750">Usuario ID:</strong> {docDetalles.extraData.usuarioId}</p>}
                      </>
                    )}
                  </div>

                  <div className="space-y-1 border-l border-slate-200 pl-6">
                    <h4 className="font-black text-slate-950 uppercase tracking-wider text-[9px] mb-1">Detalles del Documento</h4>
                    {docDetalles.extraData?.bodegaDestino ? (
                      <p><strong className="font-bold text-slate-750">Bodega Destino:</strong> {docDetalles.extraData.bodegaDestino.nombre || docDetalles.extraData.bodegaDestino}</p>
                    ) : (docDetalles.extraData?.bodega && docDetalles.extraData?.proveedor) ? (
                      <p><strong className="font-bold text-slate-750">Bodega Destino:</strong> {docDetalles.extraData.bodega.nombre || docDetalles.extraData.bodega}</p>
                    ) : null}
                    {docDetalles.extraData?.ocNumero && (
                      <p><strong className="font-bold text-slate-750">Orden de Compra Ref:</strong> {docDetalles.extraData.ocNumero}</p>
                    )}
                    {docDetalles.extraData?.fcNumero && (
                      <p><strong className="font-bold text-slate-750">Factura de Compra Ref:</strong> {docDetalles.extraData.fcNumero}</p>
                    )}
                    {docDetalles.extraData?.recepcionId && (
                      <p><strong className="font-bold text-slate-750">Cruce Recepción N°:</strong> {docDetalles.extraData.recepcionId}</p>
                    )}
                    {docDetalles.extraData?.concepto && (
                      <p><strong className="font-bold text-slate-750">Concepto / Motivo:</strong> {docDetalles.extraData.concepto}</p>
                    )}
                    {docDetalles.extraData?.xmlAdjunto && (
                      <p><strong className="font-bold text-slate-750">Soporte XML:</strong> Cargado / Validado (Cruce Contable)</p>
                    )}
                  </div>
                </div>

                {/* Items Table */}
                <div className="border border-slate-200 rounded-xl overflow-hidden">
                  <table className="w-full text-left border-collapse text-[10px]">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold uppercase tracking-wider text-[9px]">
                        <th className="px-4 py-3">SKU</th>
                        <th className="px-4 py-3">Descripción del Producto</th>
                        <th className="px-4 py-3 text-right">Cant</th>
                        <th className="px-4 py-3 text-right">Costo Unit.</th>
                        {docDetalles.extraData?.descuento !== undefined && <th className="px-4 py-3 text-right">Desc</th>}
                        {docDetalles.extraData?.iva !== undefined && <th className="px-4 py-3 text-right">IVA</th>}
                        <th className="px-4 py-3 text-right">Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-150">
                      {docDetalles.itemsList.map((item: any, i: number) => (
                        <tr key={i} className="hover:bg-slate-50/50">
                          <td className="px-4 py-3 font-mono font-bold text-slate-650">{item.sku}</td>
                          <td className="px-4 py-3 space-y-1">
                            <span className="font-semibold text-slate-900">{item.nombre}</span>
                            {item.lote && (
                              <div className="flex gap-1.5 flex-wrap">
                                <span className="inline-flex items-center bg-amber-50 text-amber-800 border border-amber-200 px-1.5 py-0.5 rounded text-[8px] font-bold">
                                  Lote: {item.lote}
                                </span>
                              </div>
                            )}
                            {item.seriales && (
                              <div className="text-[8px] text-indigo-700 bg-indigo-50 border border-indigo-150 p-1.5 rounded leading-tight font-mono max-w-md">
                                <strong className="font-bold">Seriales:</strong> {item.seriales}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right font-extrabold text-slate-900">{item.cantidad}</td>
                          <td className="px-4 py-3 text-right text-slate-600 font-medium">
                            {fmtMoneda(item.costoUnitario)}
                          </td>
                          {docDetalles.extraData?.descuento !== undefined && (
                            <td className="px-4 py-3 text-right text-slate-600 font-medium">
                              {item.descuento ? fmtMoneda(item.descuento) : fmtMoneda(0)}
                            </td>
                          )}
                          {docDetalles.extraData?.iva !== undefined && (
                            <td className="px-4 py-3 text-right text-slate-600 font-medium">
                              {item.iva ? fmtMoneda(item.iva) : fmtMoneda(0)}
                            </td>
                          )}
                          <td className="px-4 py-3 text-right font-extrabold text-slate-900">
                            {fmtMoneda(item.total)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Voucher Summary */}
                <div className="flex justify-between items-start gap-8">
                  <div className="flex-1 space-y-2 bg-slate-50 border border-slate-100 rounded-xl p-4">
                    <h5 className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Observaciones / Notas</h5>
                    <p className="text-[10px] text-slate-600 leading-relaxed font-medium">
                      {docDetalles.extraData?.notas || docDetalles.extraData?.concepto || 'Sin observaciones registradas para este documento.'}
                    </p>
                  </div>

                  <div className="w-64 border border-slate-200 rounded-xl overflow-hidden divide-y divide-slate-150 text-[10px]">
                    {docDetalles.extraData?.subtotal !== undefined && (
                      <div className="flex justify-between px-4 py-2 text-slate-600 font-medium bg-slate-50">
                        <span>Subtotal Bruto</span>
                        <span>{fmtMoneda(docDetalles.extraData.subtotal)}</span>
                      </div>
                    )}
                    {docDetalles.extraData?.descuento !== undefined && docDetalles.extraData.descuento > 0 && (
                      <div className="flex justify-between px-4 py-2 text-slate-600 font-medium bg-slate-50">
                        <span>Descuentos (−)</span>
                        <span className="text-red-600 font-semibold">{fmtMoneda(docDetalles.extraData.descuento)}</span>
                      </div>
                    )}
                    {docDetalles.extraData?.iva !== undefined && (
                      <div className="flex justify-between px-4 py-2 text-slate-600 font-medium bg-slate-50">
                        <span>Impuestos (IVA)</span>
                        <span>{fmtMoneda(docDetalles.extraData.iva)}</span>
                      </div>
                    )}
                    <div className="flex justify-between px-4 py-3 bg-slate-900 text-white font-black text-xs">
                      <span>VALOR TOTAL</span>
                      <span>{fmtMoneda(docDetalles.extraData?.total || 0)}</span>
                    </div>
                  </div>
                </div>

                {/* Signatures */}
                <div className="grid grid-cols-3 gap-8 pt-12 text-[9px] text-slate-500">
                  <div className="space-y-1.5 text-center">
                    <div className="border-b border-slate-300 h-10 w-full"></div>
                    <p className="font-black uppercase tracking-wider text-[8px] text-slate-700">Elaborado por (Auxiliar)</p>
                    <p className="text-[8px] text-slate-400">Usuario Responsable</p>
                  </div>

                  <div className="space-y-1.5 text-center">
                    <div className="border-b border-slate-300 h-10 w-full"></div>
                    <p className="font-black uppercase tracking-wider text-[8px] text-slate-700">Autorizado por (Auditor)</p>
                    <p className="text-[8px] text-slate-400">Control & Calidad</p>
                  </div>

                  <div className="space-y-1.5 text-center">
                    <div className="border-b border-slate-300 h-10 w-full"></div>
                    <p className="font-black uppercase tracking-wider text-[8px] text-slate-700">Recibido por (Tercero)</p>
                    <p className="text-[8px] text-slate-400">Firma, Cédula / Sello</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Global CSS Style Tag for printing (hides app layout, shows ONLY the voucher card) */}
      <style dangerouslySetInnerHTML={{ __html: `
        @media print {
          body * {
            visibility: hidden !important;
          }
          
          #printable-voucher, #printable-voucher * {
            visibility: visible !important;
          }
          
          #printable-voucher {
            position: absolute !important;
            left: 0 !important;
            top: 0 !important;
            width: 100% !important;
            max-width: 100% !important;
            min-height: 0 !important;
            margin: 0 !important;
            padding: 0px !important;
            border: none !important;
            box-shadow: none !important;
            background: white !important;
          }
          
          tr {
            page-break-inside: avoid !important;
          }
          
          @page {
            margin: 1.5cm;
          }
        }
      ` }} />

    </div>
  )
}
