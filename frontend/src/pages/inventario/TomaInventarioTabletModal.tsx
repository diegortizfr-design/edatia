import { useState, useMemo, useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../../context/AuthContext'
import { postAjusteTomaFisicaBatch } from '../../services/inventario.service'
import { 
  ClipboardCheck, Search, Check, AlertCircle, X, Shield, Lock, Eye, EyeOff, 
  Plus, Minus, ArrowRight, RefreshCw, Printer, FileText, CheckCircle, 
  AlertTriangle, Layers, Save, Trash2, ArrowLeft, Filter, SlidersHorizontal,
  ChevronDown, ChevronUp, Package, RotateCcw, ScanLine
} from 'lucide-react'
import toast from 'react-hot-toast'
import { getApiError, getMediaUrl } from '../../services/api'

interface TomaInventarioProps {
  bodegas: any[]
  productos: any[]
  documentosConfig: any[]
  bodegaInicialId?: string
  onClose: () => void
}

interface ConteoItem {
  productoId: number
  varianteId?: number
  conteo: number
  contado: boolean
}

export function TomaInventarioTabletModal({
  bodegas,
  productos,
  documentosConfig,
  bodegaInicialId,
  onClose,
}: TomaInventarioProps) {
  const { user } = useAuth()
  const qc = useQueryClient()

  // 1. Roles y Permisos (Si es Admin puede elegir Guiado o Ciegas; si no, es Ciegas obligatorio)
  const esAdmin = useMemo(() => {
    const rol = (user?.rol || '').toUpperCase()
    return ['ADMIN', 'SUPERADMIN', 'PROPIETARIO', 'GERENTE'].includes(rol)
  }, [user])

  // Estado del Modo: si no es admin, forzar siempre a 'ciegas'
  const [modoConteo, setModoConteo] = useState<'guiado' | 'ciegas'>(() => {
    return esAdmin ? 'guiado' : 'ciegas'
  })

  useEffect(() => {
    if (!esAdmin) {
      setModoConteo('ciegas')
    }
  }, [esAdmin])

  // Selección de Bodega y Categoría
  const [bodegaId, setBodegaId] = useState<number>(() => {
    if (bodegaInicialId && bodegaInicialId !== 'todas') return Number(bodegaInicialId)
    return bodegas[0]?.id || 0
  })

  // Sincronizar bodega inicial SOLO si aún no hay bodega seleccionada (sin revertir cambios manuales)
  useEffect(() => {
    if ((!bodegaId || bodegaId === 0) && bodegas.length > 0) {
      if (bodegaInicialId && bodegaInicialId !== 'todas') {
        setBodegaId(Number(bodegaInicialId))
      } else {
        setBodegaId(bodegas[0].id)
      }
    }
  }, [bodegas, bodegaInicialId])

  const [categoriaFiltro, setCategoriaFiltro] = useState<string>('todas')
  const [estadoFiltro, setEstadoFiltro] = useState<'todos' | 'pendientes' | 'contados'>('todos')
  const [busqueda, setBusqueda] = useState('')
  const [soloDiferenciasReconteo, setSoloDiferenciasReconteo] = useState(false)
  const [reconteoIds, setReconteoIds] = useState<Set<number>>(new Set())
  const [imgErrors, setImgErrors] = useState<Record<number, boolean>>({})
  const searchInputRef = useRef<HTMLInputElement>(null)

  // Fases: 'conteo' (Fase 1: Conteo físico) | 'conciliacion' (Fase 2: Comparativa de diferencias)
  const [fase, setFase] = useState<'conteo' | 'conciliacion'>('conteo')

  // Mapa de Conteos: clave "prod_{productoId}" o "var_{varianteId}" -> cantidad
  const [conteos, setConteos] = useState<Record<string, ConteoItem>>({})

  // Clave de almacenamiento en LocalStorage para borrador (segura con fallback)
  const storageKey = useMemo(() => {
    const empId = user?.empresaId || localStorage.getItem('empresaId') || '1'
    return `edatia_toma_tablet_${empId}_${bodegaId}`
  }, [user, bodegaId])

  // Flag para evitar que el primer render sobreescriba el LocalStorage antes de cargarlo
  const borradorCargadoRef = useRef(false)

  // Cargar borrador guardado al seleccionar/cambiar bodega o al abrir
  useEffect(() => {
    if (!bodegaId) return
    borradorCargadoRef.current = false
    try {
      const saved = localStorage.getItem(storageKey)
      if (saved) {
        const parsed = JSON.parse(saved)
        if (parsed && typeof parsed === 'object' && Object.keys(parsed).length > 0) {
          setConteos(parsed)
          toast.success('Se restauró tu borrador de conteo previo para esta bodega', { id: 'restore-draft' })
        } else {
          setConteos({})
        }
      } else {
        setConteos({})
      }
    } catch {
      setConteos({})
    } finally {
      borradorCargadoRef.current = true
    }
  }, [storageKey, bodegaId])

  // AUTO-GUARDADO CONTINUO: cada vez que el usuario modifica un conteo se persiste en LocalStorage
  useEffect(() => {
    if (!borradorCargadoRef.current || !bodegaId) return
    try {
      if (Object.keys(conteos).length > 0) {
        localStorage.setItem(storageKey, JSON.stringify(conteos))
      } else {
        localStorage.removeItem(storageKey)
      }
    } catch (e) {
      console.warn('Error al auto-guardar borrador local', e)
    }
  }, [conteos, storageKey, bodegaId])

  // Guardar en borrador manualmente
  const guardarBorrador = () => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(conteos))
      toast.success('Borrador guardado localmente en este dispositivo')
    } catch {
      toast.error('No se pudo guardar el borrador local')
    }
  }

  // Limpiar borrador
  const limpiarConteo = () => {
    if (window.confirm('¿Seguro que deseas reiniciar y borrar todo el conteo actual?')) {
      setConteos({})
      localStorage.removeItem(storageKey)
      toast.success('Conteo reiniciado')
    }
  }

  // Bodega actual
  const bodegaActual = useMemo(() => {
    return bodegas.find(b => b.id === bodegaId)
  }, [bodegas, bodegaId])

  // Categorías disponibles
  const categoriasDisponibles = useMemo(() => {
    const setCats = new Map<string, string>()
    productos.forEach(p => {
      if (p.categoria?.nombre) {
        setCats.set(String(p.categoriaId), p.categoria.nombre)
      }
    })
    return Array.from(setCats.entries()).map(([id, nombre]) => ({ id, nombre }))
  }, [productos])

  // Helper para saber si un producto (o todas sus variantes) ya fue contado
  const isProductoContado = (p: any): boolean => {
    const tieneVars = Boolean(p.variantes && p.variantes.length > 0)
    if (tieneVars) {
      return p.variantes.every((v: any) => Boolean(conteos[`var_${v.id}`]?.contado))
    }
    return Boolean(conteos[`prod_${p.id}`]?.contado)
  }

  const getVariantesContadasCount = (p: any): number => {
    if (!p.variantes || p.variantes.length === 0) return 0
    return p.variantes.filter((v: any) => Boolean(conteos[`var_${v.id}`]?.contado)).length
  }

  // Base de productos tras filtros de reconteo, categoría y búsqueda (antes del filtro Pendientes/Contados)
  const productosBaseFiltrados = useMemo(() => {
    return productos.filter(p => {
      // Si estamos en reconteo, solo mostrar los que tenían diferencias
      if (soloDiferenciasReconteo && !reconteoIds.has(p.id)) return false

      // Filtro de categoría
      if (categoriaFiltro !== 'todas' && String(p.categoriaId) !== categoriaFiltro) return false

      // Búsqueda completa: nombre, sku, referencia, código de barras, códigos adicionales y variantes
      if (busqueda.trim()) {
        const q = busqueda.toLowerCase().trim()
        const matchNombre = p.nombre?.toLowerCase().includes(q)
        const matchSku = p.sku?.toLowerCase().includes(q)
        const matchRef = p.referencia?.toLowerCase().includes(q)
        const matchBar = p.codigoBarras?.toLowerCase().includes(q)
        const matchMultiBar = Array.isArray(p.codigosBarrasRel) && p.codigosBarrasRel.some((c: any) =>
          c.codigo?.toLowerCase().includes(q)
        )
        const matchVar = p.variantes?.some((v: any) =>
          v.nombre?.toLowerCase().includes(q) ||
          v.sku?.toLowerCase().includes(q) ||
          v.codigoBarras?.toLowerCase().includes(q)
        )
        return matchNombre || matchSku || matchRef || matchBar || matchMultiBar || matchVar
      }

      return true
    })
  }, [productos, categoriaFiltro, busqueda, soloDiferenciasReconteo, reconteoIds])

  // Contadores para las pestañas Todos / Pendientes / Contados
  const resumenFiltrosEstado = useMemo(() => {
    let contados = 0
    productosBaseFiltrados.forEach(p => {
      if (isProductoContado(p)) contados++
    })
    return {
      todos: productosBaseFiltrados.length,
      contados,
      pendientes: productosBaseFiltrados.length - contados,
    }
  }, [productosBaseFiltrados, conteos])

  // Filtrado final de productos para la fase de conteo
  const productosFiltrados = useMemo(() => {
    if (estadoFiltro === 'pendientes') {
      return productosBaseFiltrados.filter(p => !isProductoContado(p))
    }
    if (estadoFiltro === 'contados') {
      return productosBaseFiltrados.filter(p => isProductoContado(p))
    }
    return productosBaseFiltrados
  }, [productosBaseFiltrados, estadoFiltro, conteos])

  // Helper para obtener el stock del sistema de un producto o variante en la bodega actual
  const getStockSistema = (prod: any, varianteId?: number): number => {
    if (!prod) return 0

    if (varianteId) {
      const v = prod.variantes?.find((x: any) => Number(x.id) === Number(varianteId))
      const stockList = v?.stock || v?.stocks || []
      const st = stockList.find((s: any) => Number(s.bodegaId) === Number(bodegaId))
      return st ? parseFloat((st.cantidad ?? 0).toString()) : 0
    }

    const tieneVariantes = Boolean(prod.variantes && prod.variantes.length > 0)
    if (tieneVariantes) {
      return prod.variantes.reduce((acc: number, v: any) => {
        const stockList = v?.stock || v?.stocks || []
        const st = stockList.find((s: any) => Number(s.bodegaId) === Number(bodegaId))
        return acc + (st ? parseFloat((st.cantidad ?? 0).toString()) : 0)
      }, 0)
    }

    const stockList = prod.stock || prod.stocks || []
    const st = stockList.find((s: any) => Number(s.bodegaId) === Number(bodegaId))
    return st ? parseFloat((st.cantidad ?? 0).toString()) : 0
  }

  // Handlers para actualizar o desmarcar conteo
  const handleSetConteo = (productoId: number, valor: number, varianteId?: number) => {
    const key = varianteId ? `var_${varianteId}` : `prod_${productoId}`
    const cantLimpia = isNaN(valor) || valor < 0 ? 0 : valor

    setConteos(prev => ({
      ...prev,
      [key]: {
        productoId,
        varianteId,
        conteo: cantLimpia,
        contado: true,
      }
    }))
  }

  const handleClearConteo = (productoId: number, varianteId?: number) => {
    const key = varianteId ? `var_${varianteId}` : `prod_${productoId}`
    setConteos(prev => {
      if (!prev[key]) return prev
      const next = { ...prev }
      delete next[key]
      return next
    })
  }

  const handleInputConteo = (productoId: number, rawValue: string, varianteId?: number) => {
    if (rawValue.trim() === '') {
      handleClearConteo(productoId, varianteId)
      return
    }
    const parsed = parseFloat(rawValue)
    if (isNaN(parsed)) return
    handleSetConteo(productoId, Math.max(0, parsed), varianteId)
  }

  const handleIncrement = (productoId: number, delta: number, varianteId?: number) => {
    const key = varianteId ? `var_${varianteId}` : `prod_${productoId}`
    const actual = conteos[key]?.conteo ?? 0
    handleSetConteo(productoId, Math.max(0, actual + delta), varianteId)
  }

  // Escáner de código de barras rápido: al presionar Enter con coincidencia exacta suma +1 automático
  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return
    const q = busqueda.trim().toLowerCase()
    if (!q) return

    // 1. Buscar coincidencia exacta en variantes primero
    for (const p of productos) {
      if (Array.isArray(p.variantes) && p.variantes.length > 0) {
        const varExact = p.variantes.find((v: any) =>
          (v.codigoBarras && v.codigoBarras.toLowerCase() === q) ||
          (v.sku && v.sku.toLowerCase() === q)
        )
        if (varExact) {
          e.preventDefault()
          const key = `var_${varExact.id}`
          const nuevoTotal = (conteos[key]?.conteo ?? 0) + 1
          handleSetConteo(p.id, nuevoTotal, varExact.id)
          toast.success(`+1 → ${p.nombre} (${varExact.nombre}) · Total: ${nuevoTotal}`, { id: 'scan-add', duration: 2200 })
          setBusqueda('')
          return
        }
      }
    }

    // 2. Buscar coincidencia exacta en producto principal (código de barras, códigos adicionales, SKU o referencia)
    const prodExact = productos.find(p =>
      (p.codigoBarras && p.codigoBarras.toLowerCase() === q) ||
      (Array.isArray(p.codigosBarrasRel) && p.codigosBarrasRel.some((c: any) => c.codigo?.toLowerCase() === q)) ||
      (p.sku && p.sku.toLowerCase() === q) ||
      (p.referencia && p.referencia.toLowerCase() === q)
    )
    if (prodExact) {
      e.preventDefault()
      if (Array.isArray(prodExact.variantes) && prodExact.variantes.length > 0) {
        toast(`"${prodExact.nombre}" tiene variantes: selecciona la talla/variante abajo`, { icon: '📦', id: 'scan-var' })
        return
      }
      const key = `prod_${prodExact.id}`
      const nuevoTotal = (conteos[key]?.conteo ?? 0) + 1
      handleSetConteo(prodExact.id, nuevoTotal)
      toast.success(`+1 → ${prodExact.nombre} · Total: ${nuevoTotal}`, { id: 'scan-add', duration: 2200 })
      setBusqueda('')
    }
  }

  // Cálculo de discrepancias para la fase de conciliación
  const discrepancias = useMemo(() => {
    const items: Array<{
      producto: any
      variante?: any
      stockSistema: number
      conteoFisico: number
      diferencia: number
      costoUnitario: number
      impactoEconomico: number
      seleccionado: boolean
      key: string
    }> = []

    productos.forEach(prod => {
      const tieneVariantes = prod.variantes && prod.variantes.length > 0

      if (tieneVariantes) {
        prod.variantes.forEach((v: any) => {
          const key = `var_${v.id}`
          const c = conteos[key]
          // Si fue contado explícitamente o si estamos evaluando todo el catálogo de la bodega
          if (c?.contado) {
            const stockSis = getStockSistema(prod, v.id)
            const conteoFis = c.conteo
            const diff = conteoFis - stockSis
            const costo = parseFloat(prod.costoPromedio?.toString() || '0')
            items.push({
              producto: prod,
              variante: v,
              stockSistema: stockSis,
              conteoFisico: conteoFis,
              diferencia: diff,
              costoUnitario: costo,
              impactoEconomico: diff * costo,
              seleccionado: Math.abs(diff) >= 0.0001,
              key,
            })
          }
        })
      } else {
        const key = `prod_${prod.id}`
        const c = conteos[key]
        if (c?.contado) {
          const stockSis = getStockSistema(prod)
          const conteoFis = c.conteo
          const diff = conteoFis - stockSis
          const costo = parseFloat(prod.costoPromedio?.toString() || '0')
          items.push({
            producto: prod,
            stockSistema: stockSis,
            conteoFisico: conteoFis,
            diferencia: diff,
            costoUnitario: costo,
            impactoEconomico: diff * costo,
            seleccionado: Math.abs(diff) >= 0.0001,
            key,
          })
        }
      }
    })

    return items
  }, [productos, conteos, bodegaId])

  // Items seleccionados para aplicar ajuste
  const [seleccionadosMap, setSeleccionadosMap] = useState<Record<string, boolean>>({})

  // Inicializar selección de diferencias
  useEffect(() => {
    if (fase === 'conciliacion') {
      const init: Record<string, boolean> = {}
      discrepancias.forEach(d => {
        init[d.key] = Math.abs(d.diferencia) >= 0.0001
      })
      setSeleccionadosMap(init)
    }
  }, [fase, discrepancias])

  const toggleSeleccion = (key: string) => {
    setSeleccionadosMap(prev => ({ ...prev, [key]: !prev[key] }))
  }

  // Métricas de la conciliación
  const metricas = useMemo(() => {
    let exactos = 0
    let faltantes = 0
    let sobrantes = 0
    let unidadesFaltantes = 0
    let unidadesSobrantes = 0
    let dineroFaltante = 0
    let dineroSobrante = 0

    discrepancias.forEach(d => {
      if (Math.abs(d.diferencia) < 0.0001) {
        exactos++
      } else if (d.diferencia < 0) {
        faltantes++
        unidadesFaltantes += Math.abs(d.diferencia)
        dineroFaltante += Math.abs(d.impactoEconomico)
      } else {
        sobrantes++
        unidadesSobrantes += d.diferencia
        dineroSobrante += d.impactoEconomico
      }
    })

    return {
      totalContados: discrepancias.length,
      exactos,
      faltantes,
      sobrantes,
      unidadesFaltantes,
      unidadesSobrantes,
      dineroFaltante,
      dineroSobrante,
      balanceNetoDinero: dineroSobrante - dineroFaltante,
    }
  }, [discrepancias])

  // Modal final de Ajuste y Autorización
  const [modalAjuste, setModalAjuste] = useState(false)
  const [documentoIdSeleccionado, setDocumentoIdSeleccionado] = useState<number | ''>('')
  const [motivoAjuste, setMotivoAjuste] = useState('')
  const [codigoKardex, setCodigoKardex] = useState('')
  const [mostrarPass, setMostrarPass] = useState(false)

  // Documentos de Configuración de tipo INVENTARIO / sigla o prefijo AI (o AJ)
  const documentosAjuste = useMemo(() => {
    return (documentosConfig as any[]).filter(d => {
      if (d.tipoOperacion !== 'INVENTARIO' || d.estado !== 'ACTIVO') return false
      const sigla = (d.sigla || '').toUpperCase()
      const prefijo = (d.prefijo || '').toUpperCase()
      const nombre = (d.nombre || '').toUpperCase()
      return sigla === 'AI' || prefijo === 'AI' || sigla === 'AJ' || prefijo === 'AJ' || nombre.includes('AJUSTE')
    })
  }, [documentosConfig])

  // Pre-seleccionar documento AI por defecto (priorizar AI sobre AJ)
  useEffect(() => {
    if (documentosAjuste.length > 0 && !documentoIdSeleccionado) {
      const docAI = documentosAjuste.find(d => {
        const s = (d.sigla || d.prefijo || '').toUpperCase()
        return s === 'AI'
      }) || documentosAjuste[0]
      setDocumentoIdSeleccionado(docAI.id)
    }
  }, [documentosAjuste, documentoIdSeleccionado])

  // Pre-llenar motivo por defecto
  useEffect(() => {
    if (bodegaActual) {
      setMotivoAjuste(`Ajuste por Toma Física de Inventario en ${bodegaActual.nombre}`)
    }
  }, [bodegaActual])

  // Mutación para aplicar Ajuste Masivo bajo documento AI
  const mutAjusteBatch = useMutation({
    mutationFn: postAjusteTomaFisicaBatch,
    onSuccess: (res: any) => {
      qc.invalidateQueries({ queryKey: ['productos-existencias'] })
      qc.invalidateQueries({ queryKey: ['stock'] })
      qc.invalidateQueries({ queryKey: ['kardex-movimientos'] })
      qc.invalidateQueries({ queryKey: ['documentos-config-existencias'] })
      toast.success(res?.mensaje || 'Ajuste de inventario aplicado exitosamente bajo documento AI', { duration: 6000 })
      localStorage.removeItem(storageKey)
      setModalAjuste(false)
      onClose()
    },
    onError: (err: any) => {
      if (err?.response?.status === 403) {
        toast.error('Código de autorización de Kardex incorrecto. Verifique la contraseña configurada.')
      } else {
        toast.error(getApiError(err, 'Error al aplicar el ajuste de inventario'))
      }
    }
  })

  // Confirmar y procesar ajuste
  const handleConfirmarAjuste = (e: React.FormEvent) => {
    e.preventDefault()

    const itemsParaAjustar = discrepancias.filter(d => seleccionadosMap[d.key])
    if (itemsParaAjustar.length === 0) {
      toast.error('No hay productos seleccionados para ajustar')
      return
    }

    if (!codigoKardex.trim()) {
      toast.error('Ingresa el código de autorización de Kardex')
      return
    }

    // Agrupar items por producto padre
    const prodMap = new Map<number, {
      productoId: number
      nuevoStock?: number
      ajustesVariantes?: Array<{ varianteId: number; nuevoStock: number }>
    }>()

    itemsParaAjustar.forEach(item => {
      const pId = item.producto.id
      if (item.variante) {
        if (!prodMap.has(pId)) {
          prodMap.set(pId, { productoId: pId, ajustesVariantes: [] })
        }
        prodMap.get(pId)!.ajustesVariantes!.push({
          varianteId: item.variante.id,
          nuevoStock: item.conteoFisico,
        })
      } else {
        prodMap.set(pId, {
          productoId: pId,
          nuevoStock: item.conteoFisico,
        })
      }
    })

    mutAjusteBatch.mutate({
      bodegaId,
      motivo: motivoAjuste.trim(),
      codigoAutorizacion: codigoKardex.trim(),
      documentoId: documentoIdSeleccionado ? Number(documentoIdSeleccionado) : undefined,
      items: Array.from(prodMap.values()),
    })
  }

  // Recontar diferencias (segundo conteo)
  const iniciarReconteoDiferencias = () => {
    const idsDiff = new Set<number>()
    discrepancias.forEach(d => {
      if (Math.abs(d.diferencia) >= 0.0001) {
        idsDiff.add(d.producto.id)
      }
    })
    setReconteoIds(idsDiff)
    setSoloDiferenciasReconteo(true)
    setFase('conteo')
    toast('Modo Reconteo: Mostrando solo las referencias que arrojaron diferencia', { icon: '🔍' })
  }

  const salirReconteo = () => {
    setSoloDiferenciasReconteo(false)
    setReconteoIds(new Set())
  }

  // Formato de moneda COP
  const cop = (n: number) => {
    return new Intl.NumberFormat('es-CO', {
      style: 'currency',
      currency: 'COP',
      maximumFractionDigits: 0,
    }).format(n)
  }

  // Progreso de conteo (siempre sobre todos los productos de la categoría/búsqueda, sin alterarse al filtrar Pendientes)
  const totalItemsEnVista = resumenFiltrosEstado.todos
  const totalItemsContados = resumenFiltrosEstado.contados
  const totalReferenciasContadasGlobal = useMemo(() => Object.keys(conteos).length, [conteos])

  const porcentajeProgreso = totalItemsEnVista > 0
    ? Math.round((totalItemsContados / totalItemsEnVista) * 100)
    : 0

  return createPortal(
    <div id="toma-tablet-portal" className="fixed inset-0 z-[9999] bg-slate-900/95 backdrop-blur-sm flex flex-col h-[100dvh] w-screen overflow-hidden select-none">
      <div className="w-full h-full flex flex-col bg-slate-100 overflow-hidden toma-tablet-shell">
        
        {/* Cabecera Superior */}
        <header className="px-3 sm:px-6 py-2.5 sm:py-3 bg-slate-900 text-white flex items-center justify-between gap-2 shrink-0 border-b border-slate-800 print:hidden">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <div className="p-2 bg-emerald-500/20 text-emerald-400 rounded-xl border border-emerald-500/30 shrink-0">
              <ClipboardCheck size={20} className="sm:w-[22px] sm:h-[22px]" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="font-extrabold text-sm sm:text-base tracking-tight text-white truncate">
                  Toma de Inventario Físico
                </h2>
                {fase === 'conciliacion' && (
                  <span className="px-2 py-0.5 bg-amber-500 text-slate-950 text-[10px] sm:text-[11px] font-black rounded-md uppercase tracking-wider">
                    Conciliación
                  </span>
                )}
                {soloDiferenciasReconteo && (
                  <span className="px-2 py-0.5 bg-sky-500 text-white text-[10px] sm:text-[11px] font-black rounded-md uppercase tracking-wider">
                    Reconteo
                  </span>
                )}
              </div>
              <p className="text-[11px] sm:text-xs text-slate-400 truncate">
                {bodegaActual ? `Bodega: ${bodegaActual.nombre} (${bodegaActual.codigo})` : 'Seleccione una bodega'}
              </p>
            </div>
          </div>

          {/* Selector de Modo Guiado vs Ciegas y Botón Cerrar */}
          <div className="flex items-center gap-2 shrink-0">
            <div className="flex items-center gap-1.5 bg-slate-800 border border-slate-700 px-2 sm:px-3 py-1 sm:py-1.5 rounded-xl text-xs">
              {esAdmin ? (
                <>
                  <span className="text-slate-400 font-medium hidden sm:inline">Modo:</span>
                  <button
                    type="button"
                    onClick={() => setModoConteo('guiado')}
                    className={`px-2 py-0.5 sm:py-1 rounded-lg text-xs font-bold transition-all ${
                      modoConteo === 'guiado'
                        ? 'bg-emerald-600 text-white shadow-sm'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Guiado
                  </button>
                  <button
                    type="button"
                    onClick={() => setModoConteo('ciegas')}
                    className={`px-2 py-0.5 sm:py-1 rounded-lg text-xs font-bold transition-all ${
                      modoConteo === 'ciegas'
                        ? 'bg-amber-600 text-white shadow-sm'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    A Ciegas
                  </button>
                </>
              ) : (
                <div className="flex items-center gap-1.5 text-amber-400" title="Requiere rol Administrador para ver stock del sistema">
                  <Lock size={13} />
                  <span className="font-bold text-[10px] sm:text-[11px] uppercase tracking-wider">A Ciegas</span>
                </div>
              )}
            </div>

            <button
              onClick={onClose}
              className="p-2 text-slate-400 hover:text-white hover:bg-slate-800 rounded-xl transition-colors"
              title="Cerrar toma de inventario"
            >
              <X size={20} />
            </button>
          </div>
        </header>

        {/* ── FASE 1: CONTEO FÍSICO ────────────────────────────────────────── */}
        {fase === 'conteo' && (
          <div className="flex-1 flex flex-col overflow-hidden">
            {/* Barra de Filtros y Configuración */}
            <div className="p-2.5 sm:p-4 bg-white border-b border-slate-200 shadow-sm shrink-0">
              <div className="max-w-5xl mx-auto w-full flex flex-col md:flex-row gap-2.5 items-stretch md:items-center justify-between">
                
                {/* Buscador táctil + Escáner de barras */}
                <div className="relative flex-1 min-w-0">
                  <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    ref={searchInputRef}
                    value={busqueda}
                    onChange={e => setBusqueda(e.target.value)}
                    onKeyDown={handleSearchKeyDown}
                    placeholder="Escanear código (+1 con Enter), SKU, referencia o nombre..."
                    className="w-full pl-10 pr-24 py-2 bg-slate-50 hover:bg-white border border-slate-200 rounded-xl text-xs sm:text-sm font-medium outline-none focus:ring-2 focus:ring-emerald-400 focus:bg-white shadow-sm transition-all"
                  />
                  {busqueda ? (
                    <button
                      type="button"
                      onClick={() => { setBusqueda(''); searchInputRef.current?.focus() }}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    >
                      <X size={15} />
                    </button>
                  ) : (
                    <span className="hidden sm:inline-flex items-center gap-1 absolute right-2.5 top-1/2 -translate-y-1/2 px-2 py-0.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold pointer-events-none">
                      <ScanLine size={12} /> Enter = +1
                    </span>
                  )}
                </div>

                {/* Selectores y Acciones */}
                <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
                  {/* Selector de Bodega */}
                  <select
                    value={bodegaId}
                    onChange={e => setBodegaId(Number(e.target.value))}
                    className="flex-1 sm:flex-none p-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 outline-none focus:ring-2 focus:ring-emerald-400 shadow-sm"
                  >
                    {bodegas.map(b => (
                      <option key={b.id} value={b.id}>
                        Bodega: {b.nombre}
                      </option>
                    ))}
                  </select>

                  {/* Filtro de Categoría */}
                  <select
                    value={categoriaFiltro}
                    onChange={e => setCategoriaFiltro(e.target.value)}
                    className="flex-1 sm:flex-none p-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-700 outline-none focus:ring-2 focus:ring-emerald-400 shadow-sm"
                  >
                    <option value="todas">Todas las Categorías</option>
                    {categoriasDisponibles.map(c => (
                      <option key={c.id} value={c.id}>{c.nombre}</option>
                    ))}
                  </select>

                  {/* Botones de Borrador */}
                  <div className="flex items-center gap-1.5 shrink-0">
                    {soloDiferenciasReconteo && (
                      <button
                        onClick={salirReconteo}
                        className="px-2.5 py-2 bg-sky-50 text-sky-700 border border-sky-200 rounded-xl text-xs font-bold hover:bg-sky-100 transition-colors flex items-center gap-1"
                        title="Ver todo el inventario"
                      >
                        <ArrowLeft size={14} /> <span className="hidden sm:inline">Todo</span>
                      </button>
                    )}
                    <button
                      onClick={guardarBorrador}
                      className="px-3 py-2 bg-slate-50 border border-slate-200 text-slate-700 hover:bg-slate-100 rounded-xl text-xs font-bold transition-all shadow-sm flex items-center gap-1.5"
                      title="Guardar borrador en memoria local"
                    >
                      <Save size={14} /> <span className="hidden sm:inline">Guardar Borrador</span>
                    </button>
                    <button
                      onClick={limpiarConteo}
                      className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-xl transition-colors border border-slate-200"
                      title="Reiniciar conteo"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>

              </div>

              {/* Pestañas rápidas de avance: Todos / Pendientes / Contados */}
              <div className="max-w-5xl mx-auto w-full flex items-center gap-1.5 mt-2.5 pt-2.5 border-t border-slate-100 overflow-x-auto">
                <button
                  type="button"
                  onClick={() => setEstadoFiltro('todos')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap ${
                    estadoFiltro === 'todos'
                      ? 'bg-slate-900 text-white shadow-sm'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  Todos ({resumenFiltrosEstado.todos})
                </button>
                <button
                  type="button"
                  onClick={() => setEstadoFiltro('pendientes')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap ${
                    estadoFiltro === 'pendientes'
                      ? 'bg-amber-500 text-white shadow-sm'
                      : 'bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100'
                  }`}
                >
                  Pendientes ({resumenFiltrosEstado.pendientes})
                </button>
                <button
                  type="button"
                  onClick={() => setEstadoFiltro('contados')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap ${
                    estadoFiltro === 'contados'
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100'
                  }`}
                >
                  Contados ({resumenFiltrosEstado.contados})
                </button>
              </div>
            </div>

            {/* Aviso de Modo A Ciegas para Colaborador */}
            {!esAdmin && (
              <div className="px-4 py-2 bg-amber-50 border-b border-amber-200/80 flex items-center justify-center gap-2 text-xs text-amber-900 font-medium shrink-0">
                <Shield size={15} className="text-amber-600 shrink-0" />
                <span>Modo Conteo a Ciegas activo: el stock teórico está oculto para auditar el inventario físico real.</span>
              </div>
            )}

            {/* Lista Táctil de Productos (Scrollable) */}
            <div className="flex-1 overflow-y-auto p-2.5 sm:p-4">
              <div className="max-w-5xl mx-auto w-full space-y-3 pb-4">
                {productosFiltrados.map(prod => {
                  const tieneVariantes = prod.variantes && prod.variantes.length > 0
                  const keyProd = `prod_${prod.id}`
                  const conteoActual = conteos[keyProd]?.conteo ?? 0
                  const estaContado = tieneVariantes ? isProductoContado(prod) : Boolean(conteos[keyProd]?.contado)
                  const varsContadas = tieneVariantes ? getVariantesContadasCount(prod) : 0
                  const imgSrc = getMediaUrl(prod.imagen || prod.imagenUrl)

                  const stockSis = getStockSistema(prod)
                  const mostrarStock = esAdmin && modoConteo === 'guiado'

                  return (
                    <div
                      key={prod.id}
                      className={`bg-white border rounded-2xl p-3 sm:p-4 transition-all shadow-sm ${
                        estaContado
                          ? 'border-emerald-300 ring-1 ring-emerald-200 bg-emerald-50/15'
                          : varsContadas > 0
                            ? 'border-amber-300 ring-1 ring-amber-100 bg-amber-50/10'
                            : 'border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      {/* Fila Principal de Producto */}
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        {/* Datos del Producto */}
                        <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
                          <div className="w-12 h-12 rounded-xl bg-slate-100 border border-slate-200/80 flex items-center justify-center shrink-0 overflow-hidden">
                            {imgSrc && !imgErrors[prod.id] ? (
                              <img
                                src={imgSrc}
                                alt={prod.nombre}
                                loading="lazy"
                                onError={() => setImgErrors(prev => ({ ...prev, [prod.id]: true }))}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <Package size={22} className="text-slate-400" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-mono text-xs font-bold text-indigo-600">
                                {prod.sku || 'SIN-SKU'}
                              </span>
                              {(prod.valorMedida != null && Number(prod.valorMedida) > 0 && prod.unidadMedida?.abreviatura) && (
                                <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
                                  {Number(prod.valorMedida)} {prod.unidadMedida.abreviatura}
                                </span>
                              )}
                              {prod.categoria?.nombre && (
                                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 truncate max-w-[150px]">
                                  {prod.categoria.nombre}
                                </span>
                              )}
                              {tieneVariantes && (
                                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                  estaContado
                                    ? 'bg-emerald-100 text-emerald-700'
                                    : varsContadas > 0
                                      ? 'bg-amber-100 text-amber-800'
                                      : 'bg-violet-100 text-violet-700'
                                }`}>
                                  {varsContadas}/{prod.variantes.length} Variantes
                                </span>
                              )}
                              {estaContado && (
                                <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700">
                                  <Check size={11} /> Contado
                                </span>
                              )}
                            </div>
                            <h4 className="font-bold text-slate-800 text-sm mt-0.5 leading-snug">
                              {prod.nombre}
                            </h4>
                            {(prod.codigoBarras || prod.referencia) && (
                              <span className="text-[11px] font-mono text-slate-400 block">
                                {prod.codigoBarras ? `Código: ${prod.codigoBarras}` : ''}
                                {prod.codigoBarras && prod.referencia ? ' · ' : ''}
                                {prod.referencia ? `Ref: ${prod.referencia}` : ''}
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Control Numérico Táctil (Si NO tiene variantes) */}
                        {!tieneVariantes && (
                          <div className="flex items-center justify-between sm:justify-end gap-2 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100">
                            {/* Stock Teórico (Solo en modo guiado para admin) */}
                            {mostrarStock && (
                              <div className="flex flex-col items-start sm:items-end justify-center px-2.5 py-1 bg-slate-100/90 rounded-xl border border-slate-200">
                                <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Sistema</span>
                                <span className="font-mono font-extrabold text-slate-700 text-sm leading-tight">{stockSis}</span>
                              </div>
                            )}

                            {/* Botones Grandes Táctiles */}
                            <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-2xl border border-slate-200">
                              <button
                                type="button"
                                onClick={() => handleIncrement(prod.id, -1)}
                                className="w-11 h-11 bg-white hover:bg-slate-50 text-slate-700 rounded-xl flex items-center justify-center font-bold text-lg active:scale-90 transition-all shadow-sm"
                              >
                                <Minus size={18} />
                              </button>

                              <input
                                type="number"
                                inputMode="decimal"
                                min={0}
                                step="any"
                                value={estaContado ? conteoActual : ''}
                                placeholder="—"
                                onFocus={e => e.target.select()}
                                onChange={e => handleInputConteo(prod.id, e.target.value)}
                                className="w-16 h-11 text-center font-mono font-black text-lg bg-white border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-emerald-400 shadow-inner select-text"
                              />

                              <button
                                type="button"
                                onClick={() => handleIncrement(prod.id, 1)}
                                className="w-11 h-11 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl flex items-center justify-center font-bold text-lg active:scale-90 transition-all shadow-md shadow-emerald-200"
                              >
                                <Plus size={18} />
                              </button>
                            </div>

                            {/* Botón rápido cero */}
                            <button
                              type="button"
                              onClick={() => handleSetConteo(prod.id, 0)}
                              className="px-2.5 h-11 bg-slate-100 hover:bg-slate-200 text-slate-600 text-xs font-bold rounded-xl transition-colors border border-slate-200"
                              title="Confirmar saldo físico real en 0"
                            >
                              Cero (0)
                            </button>

                            {/* Botón Desmarcar si fue tocado por accidente */}
                            {estaContado && (
                              <button
                                type="button"
                                onClick={() => handleClearConteo(prod.id)}
                                className="w-10 h-11 bg-red-50 hover:bg-red-100 text-red-600 rounded-xl flex items-center justify-center transition-colors border border-red-200 shrink-0"
                                title="Desmarcar este conteo (volver a pendiente)"
                              >
                                <RotateCcw size={15} />
                              </button>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Desglose de Variantes (Tallas / Colores) */}
                      {tieneVariantes && (
                        <div className="mt-3 pt-3 border-t border-slate-100 space-y-2">
                          <div className="text-xs font-bold text-slate-600 flex items-center gap-1.5 mb-2">
                            <Layers size={14} className="text-violet-600" />
                            <span>Conteo por Talla / Variante:</span>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                            {prod.variantes.map((v: any) => {
                              const keyVar = `var_${v.id}`
                              const cVar = conteos[keyVar]?.conteo ?? 0
                              const varContada = conteos[keyVar]?.contado
                              const stockVarSis = getStockSistema(prod, v.id)

                              return (
                                <div
                                  key={v.id}
                                  className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 ${
                                    varContada
                                      ? 'bg-emerald-50/40 border-emerald-300 ring-1 ring-emerald-200'
                                      : 'bg-slate-50/70 border-slate-200'
                                  }`}
                                >
                                  <div className="min-w-0 flex-1">
                                    <div className="flex items-center gap-1">
                                      <span className="font-bold text-slate-800 text-xs truncate">
                                        {v.nombre}
                                      </span>
                                      {varContada && <Check size={12} className="text-emerald-600 shrink-0" />}
                                    </div>
                                    <span className="text-[10px] font-mono text-slate-400 block truncate">
                                      {v.sku || 'SIN-SKU'}
                                    </span>
                                    {mostrarStock && (
                                      <span className="text-[10px] text-slate-500 font-medium block">
                                        Sistema: <strong>{stockVarSis}</strong>
                                      </span>
                                    )}
                                  </div>

                                  {/* Controles numéricos por variante */}
                                  <div className="flex items-center gap-1 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() => handleIncrement(prod.id, -1, v.id)}
                                      className="w-9 h-9 bg-white text-slate-700 rounded-lg flex items-center justify-center font-bold active:scale-90 border border-slate-200 shadow-sm"
                                    >
                                      <Minus size={14} />
                                    </button>

                                    <input
                                      type="number"
                                      inputMode="decimal"
                                      min={0}
                                      step="any"
                                      value={varContada ? cVar : ''}
                                      placeholder="—"
                                      onFocus={e => e.target.select()}
                                      onChange={e => handleInputConteo(prod.id, e.target.value, v.id)}
                                      className="w-12 h-9 text-center font-mono font-bold text-sm bg-white border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-emerald-400 select-text"
                                    />

                                    <button
                                      type="button"
                                      onClick={() => handleIncrement(prod.id, 1, v.id)}
                                      className="w-9 h-9 bg-emerald-600 text-white rounded-lg flex items-center justify-center font-bold active:scale-90 shadow-sm"
                                    >
                                      <Plus size={14} />
                                    </button>

                                    {varContada && (
                                      <button
                                        type="button"
                                        onClick={() => handleClearConteo(prod.id, v.id)}
                                        className="w-8 h-9 bg-red-50 hover:bg-red-100 text-red-600 rounded-lg flex items-center justify-center border border-red-200"
                                        title="Desmarcar variante"
                                      >
                                        <RotateCcw size={12} />
                                      </button>
                                    )}
                                  </div>
                                </div>
                              )
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  )
                })}

                {productosFiltrados.length === 0 && (
                  <div className="text-center py-16 text-slate-400">
                    <Package size={36} className="mx-auto mb-2 opacity-40" />
                    <p className="font-medium text-sm">No se encontraron productos con los filtros aplicados.</p>
                  </div>
                )}
              </div>
            </div>

            {/* Barra Inferior Fija de Progreso y Finalización */}
            <footer className="p-3 sm:px-6 sm:py-3.5 bg-white border-t border-slate-200 shadow-lg shrink-0 z-20">
              <div className="max-w-5xl mx-auto w-full flex flex-col sm:flex-row items-center justify-between gap-3">
                <div className="flex items-center gap-3 w-full sm:w-auto">
                  <div className="w-11 h-11 rounded-xl bg-indigo-50 border border-indigo-100 flex items-center justify-center font-black text-indigo-700 text-sm shrink-0">
                    {porcentajeProgreso}%
                  </div>
                  <div className="flex-1 sm:flex-initial">
                    <div className="text-xs font-bold text-slate-800">
                      Progreso: {totalItemsContados} de {totalItemsEnVista} productos contados
                    </div>
                    <div className="w-full sm:w-48 h-2 bg-slate-100 rounded-full overflow-hidden mt-1">
                      <div
                        className="h-full bg-emerald-500 rounded-full transition-all duration-300"
                        style={{ width: `${porcentajeProgreso}%` }}
                      />
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2.5 w-full sm:w-auto justify-end">
                  <button
                    type="button"
                    onClick={onClose}
                    className="flex-1 sm:flex-none px-4 py-2.5 border border-slate-200 text-slate-600 hover:bg-slate-50 rounded-xl text-xs font-bold transition-colors text-center"
                  >
                    Cerrar
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (totalReferenciasContadasGlobal === 0) {
                        toast.error('Debes registrar el conteo de al menos un producto')
                        return
                      }
                      setFase('conciliacion')
                    }}
                    className="flex-1 sm:flex-none px-5 py-2.5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white rounded-xl text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 shadow-lg shadow-emerald-200 active:scale-95 transition-all text-center"
                  >
                    <span>Finalizar Conteo y Comparar</span>
                    <ArrowRight size={16} />
                  </button>
                </div>
              </div>
            </footer>
          </div>
        )}

        {/* ── FASE 2: CONCILIACIÓN Y DISCREPANCIAS ──────────────────────────── */}
        {fase === 'conciliacion' && (
          <div id="printable-acta-toma" className="flex-1 flex flex-col overflow-hidden">
            {/* Encabezado visible únicamente al imprimir el Acta */}
            <div className="hidden print:block px-4 pt-3 pb-2 border-b-2 border-slate-900 bg-white">
              <div className="flex items-center justify-between">
                <div>
                  <h1 className="text-lg font-black text-slate-900 uppercase">Acta de Conciliación — Toma de Inventario Físico</h1>
                  <p className="text-xs text-slate-600">
                    Bodega: <strong>{bodegaActual ? `${bodegaActual.nombre} (${bodegaActual.codigo})` : 'N/A'}</strong> · Responsable: <strong>{user?.nombre || user?.email || 'Usuario'}</strong>
                  </p>
                </div>
                <div className="text-right text-xs text-slate-600">
                  <div>Fecha: <strong>{new Date().toLocaleDateString('es-CO')}</strong></div>
                  <div>Hora: <strong>{new Date().toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' })}</strong></div>
                </div>
              </div>
            </div>

            {/* Tarjetas Superiores de Métricas y Semáforo */}
            <div className="p-3 sm:p-4 bg-white border-b border-slate-200 shadow-sm shrink-0">
              <div className="max-w-5xl mx-auto w-full grid grid-cols-2 md:grid-cols-4 gap-2.5 sm:gap-3">
                {/* Total Contados */}
                <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 shadow-sm flex items-center gap-3">
                  <div className="p-2.5 bg-slate-200/80 text-slate-700 rounded-xl shrink-0">
                    <CheckCircle size={20} />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[10px] sm:text-[11px] font-bold text-slate-400 uppercase tracking-wider block truncate">Total Contados</span>
                    <span className="text-base sm:text-lg font-black text-slate-800">{metricas.totalContados} ref.</span>
                  </div>
                </div>

                {/* Exactos / Cuadrados */}
                <div className="bg-emerald-50/50 p-3 rounded-xl border border-emerald-200 shadow-sm flex items-center gap-3">
                  <div className="p-2.5 bg-emerald-100 text-emerald-700 rounded-xl shrink-0">
                    <Check size={20} />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[10px] sm:text-[11px] font-bold text-emerald-700 uppercase tracking-wider block truncate">Cuadrados (0)</span>
                    <span className="text-base sm:text-lg font-black text-emerald-800">{metricas.exactos} ref.</span>
                  </div>
                </div>

                {/* Faltantes (Rojo) */}
                <div className="bg-red-50/50 p-3 rounded-xl border border-red-200 shadow-sm flex items-center gap-3">
                  <div className="p-2.5 bg-red-100 text-red-600 rounded-xl shrink-0">
                    <AlertTriangle size={20} />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[10px] sm:text-[11px] font-bold text-red-600 uppercase tracking-wider block truncate">Faltantes</span>
                    <span className="text-base sm:text-lg font-black text-red-700 block leading-tight">
                      -{metricas.unidadesFaltantes} uds ({metricas.faltantes} ref.)
                    </span>
                    <span className="text-[10px] text-red-500 font-bold block">{cop(metricas.dineroFaltante)}</span>
                  </div>
                </div>

                {/* Sobrantes (Azul) */}
                <div className="bg-blue-50/50 p-3 rounded-xl border border-blue-200 shadow-sm flex items-center gap-3">
                  <div className="p-2.5 bg-blue-100 text-blue-600 rounded-xl shrink-0">
                    <Plus size={20} />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[10px] sm:text-[11px] font-bold text-blue-600 uppercase tracking-wider block truncate">Sobrantes</span>
                    <span className="text-base sm:text-lg font-black text-blue-700 block leading-tight">
                      +{metricas.unidadesSobrantes} uds ({metricas.sobrantes} ref.)
                    </span>
                    <span className="text-[10px] text-blue-500 font-bold block">{cop(metricas.dineroSobrante)}</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Tabla de Discrepancias */}
            <div className="flex-1 overflow-y-auto p-2.5 sm:p-4 toma-print-scroll">
              <div className="max-w-5xl mx-auto w-full bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm min-w-[650px] print:min-w-0">
                    <thead>
                      <tr className="bg-slate-50 text-xs text-slate-500 uppercase tracking-wider border-b border-slate-200 font-semibold">
                        <th className="p-3 text-center w-12 print:hidden">
                          <input
                            type="checkbox"
                            checked={discrepancias.length > 0 && discrepancias.every(d => seleccionadosMap[d.key])}
                            onChange={e => {
                              const val = e.target.checked
                              const next: Record<string, boolean> = {}
                              discrepancias.forEach(d => { next[d.key] = val })
                              setSeleccionadosMap(next)
                            }}
                            className="rounded text-indigo-600 focus:ring-indigo-500"
                          />
                        </th>
                        <th className="p-3 text-left">Producto / Referencia</th>
                        <th className="p-3 text-center">Stock Sistema</th>
                        <th className="p-3 text-center">Conteo Físico</th>
                        <th className="p-3 text-center">Diferencia</th>
                        <th className="p-3 text-right">Costo Promedio</th>
                        <th className="p-3 text-right">Impacto en Dinero</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {discrepancias.map(d => {
                        const esExacto = Math.abs(d.diferencia) < 0.0001
                        const esFaltante = d.diferencia < -0.0001
                        const esSobrante = d.diferencia > 0.0001

                        return (
                          <tr
                            key={d.key}
                            className={`hover:bg-slate-50/80 transition-colors ${
                              esFaltante ? 'bg-red-50/20' : esSobrante ? 'bg-blue-50/20' : ''
                            }`}
                          >
                            <td className="p-3 text-center print:hidden">
                              <input
                                type="checkbox"
                                checked={!!seleccionadosMap[d.key]}
                                onChange={() => toggleSeleccion(d.key)}
                                className="rounded text-indigo-600 focus:ring-indigo-500"
                              />
                            </td>
                            <td className="p-3">
                              <div className="font-bold text-slate-800 text-xs">
                                {d.producto.nombre}
                              </div>
                              <div className="flex items-center gap-1.5 font-mono text-[11px] text-slate-400 mt-0.5">
                                <span>{d.variante?.sku || d.producto.sku || 'SIN-SKU'}</span>
                                {d.variante && (
                                  <span className="px-1.5 py-0.2 bg-violet-50 text-violet-700 rounded font-semibold text-[10px]">
                                    Talla: {d.variante.nombre}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="p-3 text-center font-mono font-bold text-slate-600 text-xs">
                              {d.stockSistema}
                            </td>
                            <td className="p-3 text-center font-mono font-black text-slate-900 text-sm">
                              {d.conteoFisico}
                            </td>
                            <td className="p-3 text-center font-mono font-black text-xs">
                              {esExacto && (
                                <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                                  Exacto (0)
                                </span>
                              )}
                              {esFaltante && (
                                <span className="px-2.5 py-1 rounded-full bg-red-50 text-red-700 border border-red-200 font-extrabold">
                                  {d.diferencia} (Faltante)
                                </span>
                              )}
                              {esSobrante && (
                                <span className="px-2.5 py-1 rounded-full bg-blue-50 text-blue-700 border border-blue-200 font-extrabold">
                                  +{d.diferencia} (Sobrante)
                                </span>
                              )}
                            </td>
                            <td className="p-3 text-right font-mono text-xs text-slate-600">
                              {cop(d.costoUnitario)}
                            </td>
                            <td className={`p-3 text-right font-mono font-bold text-xs ${
                              esFaltante ? 'text-red-600' : esSobrante ? 'text-blue-600' : 'text-slate-400'
                            }`}>
                              {cop(d.impactoEconomico)}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Bloque de firmas visible al imprimir el Acta */}
              <div className="hidden print:grid grid-cols-2 gap-12 max-w-5xl mx-auto mt-10 pt-4 text-xs text-slate-700">
                <div className="border-t border-slate-800 pt-1.5 text-center">
                  <div className="font-bold">Firma Responsable de Conteo</div>
                  <div className="text-[10px] text-slate-500 mt-0.5">C.C. _________________________</div>
                </div>
                <div className="border-t border-slate-800 pt-1.5 text-center">
                  <div className="font-bold">Firma Administrador / Auditoría</div>
                  <div className="text-[10px] text-slate-500 mt-0.5">C.C. _________________________</div>
                </div>
              </div>
            </div>

            {/* Acciones de Conciliación */}
            <footer className="p-3 sm:px-6 sm:py-3.5 bg-white border-t border-slate-200 shadow-lg shrink-0 z-20 print:hidden">
              <div className="max-w-5xl mx-auto w-full flex flex-col sm:flex-row items-center justify-between gap-3">
                <div className="flex items-center gap-2 flex-wrap w-full sm:w-auto">
                  <button
                    type="button"
                    onClick={() => setFase('conteo')}
                    className="flex-1 sm:flex-none px-3.5 py-2.5 border border-slate-200 text-slate-700 hover:bg-slate-50 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5"
                  >
                    <ArrowLeft size={15} /> Volver al Conteo
                  </button>

                  {/* Botón Reconteo de Diferencias */}
                  {(metricas.faltantes > 0 || metricas.sobrantes > 0) && (
                    <button
                      type="button"
                      onClick={iniciarReconteoDiferencias}
                      className="flex-1 sm:flex-none px-3.5 py-2.5 bg-sky-50 text-sky-700 border border-sky-200 hover:bg-sky-100 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 shadow-sm"
                      title="Vuelve al conteo mostrando solo los productos con descuadre para verificar"
                    >
                      <RefreshCw size={14} /> Recontar Diferencias ({metricas.faltantes + metricas.sobrantes})
                    </button>
                  )}

                  {/* Imprimir / Exportar Acta */}
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="px-3 py-2.5 border border-slate-200 text-slate-700 hover:bg-slate-50 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5"
                    title="Imprimir acta de inventario"
                  >
                    <Printer size={15} /> <span className="hidden md:inline">Imprimir Acta</span>
                  </button>
                </div>

                {/* Botón Principal: Ajustar Inventario en Kardex */}
                <button
                  type="button"
                  onClick={() => setModalAjuste(true)}
                  className="w-full sm:w-auto px-6 py-2.5 bg-gradient-to-r from-indigo-600 to-indigo-700 hover:from-indigo-700 hover:to-indigo-800 text-white rounded-xl text-sm font-extrabold flex items-center justify-center gap-2 shadow-lg shadow-indigo-100 active:scale-95 transition-all"
                >
                  <Shield size={16} /> Ajustar Inventario en Kardex
                </button>
              </div>
            </footer>
          </div>
        )}

      </div>

      {/* ── MODAL FINAL: AUTORIZACIÓN Y AJUSTE CON DOCUMENTO AI ─────────────── */}
      {modalAjuste && (
        <div className="fixed inset-0 z-[10000] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg border border-slate-100 overflow-hidden animate-fade-in">
            <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-indigo-500/20 text-indigo-400 rounded-xl border border-indigo-500/30">
                  <Shield size={18} />
                </div>
                <div>
                  <h3 className="font-bold text-sm text-white">Autorizar y Aplicar Ajuste en Kardex</h3>
                  <p className="text-[11px] text-slate-400">
                    Se generará el documento legal de ajuste AI (Ajuste de Inventario) y se afectará el Kardex
                  </p>
                </div>
              </div>
              <button
                onClick={() => setModalAjuste(false)}
                className="text-slate-400 hover:text-white"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleConfirmarAjuste} className="p-6 space-y-4">
              {/* Documento de Configuración AI */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Documento de Ajuste (Configuración - General - Documentos) *
                </label>
                <select
                  required
                  value={documentoIdSeleccionado}
                  onChange={e => setDocumentoIdSeleccionado(e.target.value ? Number(e.target.value) : '')}
                  className="w-full p-2.5 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 bg-white outline-none focus:ring-2 focus:ring-indigo-200 shadow-sm"
                >
                  {documentosAjuste.map(d => (
                    <option key={d.id} value={d.id}>
                      {d.prefijo} — {d.nombre} (Siguiente consecutivo: {d.prefijo}-{d.consecutivoSiguiente})
                    </option>
                  ))}
                  {documentosAjuste.length === 0 && (
                    <option value="">Ajuste Estándar del Sistema (AI)</option>
                  )}
                </select>
                <p className="text-[11px] text-slate-400 mt-1">
                  Todos los movimientos de esta toma física se asociarán a este documento con consecutivo formal AI.
                </p>
              </div>

              {/* Motivo o Justificación */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Motivo o Justificación del Ajuste *
                </label>
                <input
                  required
                  value={motivoAjuste}
                  onChange={e => setMotivoAjuste(e.target.value)}
                  placeholder="Ej: Ajuste por Toma Física de Inventario - Noviembre 2026"
                  className="w-full p-2.5 border border-slate-200 rounded-xl text-xs font-medium outline-none focus:ring-2 focus:ring-indigo-200"
                />
              </div>

              {/* Contraseña de Kardex */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center justify-between">
                  <span>Contraseña de Autorización de Kardex *</span>
                  <span className="text-[10px] text-slate-400 font-normal">
                    (Configuración &gt; Empresa)
                  </span>
                </label>
                <div className="relative">
                  <input
                    required
                    type={mostrarPass ? 'text' : 'password'}
                    value={codigoKardex}
                    onChange={e => setCodigoKardex(e.target.value)}
                    placeholder="Ingresa la clave de autorización de Kardex"
                    className="w-full pl-3.5 pr-10 py-2.5 border border-slate-200 rounded-xl text-xs font-mono font-bold outline-none focus:ring-2 focus:ring-indigo-200"
                  />
                  <button
                    type="button"
                    onClick={() => setMostrarPass(!mostrarPass)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  >
                    {mostrarPass ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              {/* Resumen de Ajustes a Aplicar */}
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-600 space-y-1">
                <div className="font-bold text-slate-800 flex items-center justify-between">
                  <span>Líneas a sincronizar:</span>
                  <span className="text-indigo-600 font-black">
                    {discrepancias.filter(d => seleccionadosMap[d.key]).length} producto(s)
                  </span>
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-500">
                  <span>Balance neto en dinero:</span>
                  <strong className={metricas.balanceNetoDinero < 0 ? 'text-red-600' : 'text-blue-600'}>
                    {cop(metricas.balanceNetoDinero)}
                  </strong>
                </div>
              </div>

              {/* Acciones */}
              <div className="flex gap-2.5 justify-end pt-2">
                <button
                  type="button"
                  onClick={() => setModalAjuste(false)}
                  className="px-4 py-2 border border-slate-200 text-slate-600 hover:bg-slate-50 rounded-xl text-xs font-bold transition-colors"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={mutAjusteBatch.isPending}
                  className="px-5 py-2 bg-indigo-600 text-white rounded-xl text-xs font-bold hover:bg-indigo-700 disabled:opacity-50 transition-all shadow-md shadow-indigo-100 flex items-center gap-1.5"
                >
                  {mutAjusteBatch.isPending ? 'Aplicando Ajustes...' : 'Confirmar y Ajustar en Kardex'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CSS dedicado para imprimir el Acta de Conciliación completa sin recortes */}
      <style>{`
        @media print {
          body > *:not(#toma-tablet-portal) {
            display: none !important;
          }
          #toma-tablet-portal {
            position: static !important;
            inset: auto !important;
            height: auto !important;
            width: 100% !important;
            overflow: visible !important;
            background: #ffffff !important;
          }
          #toma-tablet-portal .toma-tablet-shell,
          #printable-acta-toma,
          #toma-tablet-portal .toma-print-scroll {
            height: auto !important;
            overflow: visible !important;
            background: #ffffff !important;
          }
          #printable-acta-toma thead {
            display: table-header-group !important;
          }
          #printable-acta-toma tr {
            page-break-inside: avoid !important;
          }
          @page {
            size: letter portrait;
            margin: 10mm;
          }
        }
      `}</style>
    </div>,
    document.body
  )
}
