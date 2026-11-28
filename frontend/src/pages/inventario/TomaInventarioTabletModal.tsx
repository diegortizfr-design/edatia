import { useState, useMemo, useEffect } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../../context/AuthContext'
import { postAjusteTomaFisicaBatch } from '../../services/inventario.service'
import { 
  Tablet, Search, Check, AlertCircle, X, Shield, Lock, Eye, EyeOff, 
  Plus, Minus, ArrowRight, RefreshCw, Printer, FileText, CheckCircle, 
  AlertTriangle, Layers, Save, Trash2, ArrowLeft, Filter, SlidersHorizontal,
  ChevronDown, ChevronUp, Package
} from 'lucide-react'
import toast from 'react-hot-toast'
import { getApiError } from '../../services/api'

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

  const [categoriaFiltro, setCategoriaFiltro] = useState<string>('todas')
  const [busqueda, setBusqueda] = useState('')
  const [soloDiferenciasReconteo, setSoloDiferenciasReconteo] = useState(false)
  const [reconteoIds, setReconteoIds] = useState<Set<number>>(new Set())

  // Fases: 'conteo' (Fase 1: Conteo físico) | 'conciliacion' (Fase 2: Comparativa de diferencias)
  const [fase, setFase] = useState<'conteo' | 'conciliacion'>('conteo')

  // Mapa de Conteos: clave "prod_{productoId}" o "var_{varianteId}" -> cantidad
  const [conteos, setConteos] = useState<Record<string, ConteoItem>>({})

  // Clave de almacenamiento en LocalStorage para borrador
  const storageKey = useMemo(() => {
    return `edatia_toma_tablet_${user?.empresaId || 0}_${bodegaId}`
  }, [user, bodegaId])

  // Cargar borrador guardado al seleccionar bodega
  useEffect(() => {
    try {
      const saved = localStorage.getItem(storageKey)
      if (saved) {
        const parsed = JSON.parse(saved)
        if (parsed && typeof parsed === 'object') {
          setConteos(parsed)
          toast.success('Se restauró un borrador previo de conteo para esta bodega', { id: 'restore-draft' })
        }
      }
    } catch {
      // Ignorar error de parsing
    }
  }, [storageKey])

  // Guardar en borrador manualmente
  const guardarBorrador = () => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(conteos))
      toast.success('Borrador guardado localmente en la tablet')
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

  // Filtrado de productos para la fase de conteo
  const productosFiltrados = useMemo(() => {
    return productos.filter(p => {
      // Si estamos en reconteo, solo mostrar los que tenían diferencias
      if (soloDiferenciasReconteo && !reconteoIds.has(p.id)) return false

      // Filtro de categoría
      if (categoriaFiltro !== 'todas' && String(p.categoriaId) !== categoriaFiltro) return false

      // Búsqueda por texto (nombre, sku, codigoBarras)
      if (busqueda.trim()) {
        const q = busqueda.toLowerCase().trim()
        const matchNombre = p.nombre?.toLowerCase().includes(q)
        const matchSku = p.sku?.toLowerCase().includes(q)
        const matchBar = p.codigoBarras?.toLowerCase().includes(q)
        const matchVar = p.variantes?.some((v: any) => 
          v.nombre?.toLowerCase().includes(q) || v.sku?.toLowerCase().includes(q)
        )
        return matchNombre || matchSku || matchBar || matchVar
      }

      return true
    })
  }, [productos, categoriaFiltro, busqueda, soloDiferenciasReconteo, reconteoIds])

  // Helper para obtener el stock del sistema de un producto o variante en la bodega actual
  const getStockSistema = (prod: any, varianteId?: number): number => {
    if (varianteId) {
      const v = prod.variantes?.find((x: any) => x.id === varianteId)
      const st = v?.stocks?.find((s: any) => s.bodegaId === bodegaId)
      return st ? parseFloat(st.cantidad.toString()) : 0
    }
    const st = prod.stocks?.find((s: any) => s.bodegaId === bodegaId)
    return st ? parseFloat(st.cantidad.toString()) : 0
  }

  // Handlers para actualizar conteo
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

  const handleIncrement = (productoId: number, delta: number, varianteId?: number) => {
    const key = varianteId ? `var_${varianteId}` : `prod_${productoId}`
    const actual = conteos[key]?.conteo ?? 0
    handleSetConteo(productoId, Math.max(0, actual + delta), varianteId)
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

  // Documentos de Configuración de tipo INVENTARIO / sigla AJ o AI
  const documentosAjuste = useMemo(() => {
    return (documentosConfig as any[]).filter(d => {
      if (d.tipoOperacion !== 'INVENTARIO' || d.estado !== 'ACTIVO') return false
      const sigla = (d.sigla || '').toUpperCase()
      const nombre = (d.nombre || '').toUpperCase()
      return sigla === 'AJ' || sigla === 'AI' || nombre.includes('AJUSTE')
    })
  }, [documentosConfig])

  // Pre-seleccionar documento AJ por defecto
  useEffect(() => {
    if (documentosAjuste.length > 0 && !documentoIdSeleccionado) {
      setDocumentoIdSeleccionado(documentosAjuste[0].id)
    }
  }, [documentosAjuste, documentoIdSeleccionado])

  // Pre-llenar motivo por defecto
  useEffect(() => {
    if (bodegaActual) {
      setMotivoAjuste(`Ajuste por Toma Física de Inventario en ${bodegaActual.nombre}`)
    }
  }, [bodegaActual])

  // Mutación para aplicar Ajuste Masivo bajo documento AJ
  const mutAjusteBatch = useMutation({
    mutationFn: postAjusteTomaFisicaBatch,
    onSuccess: (res: any) => {
      qc.invalidateQueries({ queryKey: ['productos-existencias'] })
      qc.invalidateQueries({ queryKey: ['stock'] })
      qc.invalidateQueries({ queryKey: ['kardex-movimientos'] })
      qc.invalidateQueries({ queryKey: ['documentos-config-existencias'] })
      toast.success(res?.mensaje || 'Ajuste de inventario aplicado exitosamente bajo documento AJ', { duration: 6000 })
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

  // Progreso de conteo
  const totalItemsEnVista = productosFiltrados.length
  const totalItemsContados = useMemo(() => {
    let count = 0
    productosFiltrados.forEach(p => {
      const tieneVars = p.variantes && p.variantes.length > 0
      if (tieneVars) {
        const algunaContada = p.variantes.some((v: any) => conteos[`var_${v.id}`]?.contado)
        if (algunaContada) count++
      } else {
        if (conteos[`prod_${p.id}`]?.contado) count++
      }
    })
    return count
  }, [productosFiltrados, conteos])

  const porcentajeProgreso = totalItemsEnVista > 0 
    ? Math.round((totalItemsContados / totalItemsEnVista) * 100)
    : 0

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/80 backdrop-blur-sm flex flex-col items-center justify-start p-2 sm:p-4 overflow-y-auto">
      {/* Contenedor Principal Adaptativo Tablet */}
      <div className="w-full max-w-6xl bg-white border border-slate-200 rounded-2xl shadow-2xl flex flex-col min-h-[92vh] max-h-[96vh] overflow-hidden">
        
        {/* Cabecera Superior Tablet */}
        <div className="px-5 py-3.5 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-emerald-500/20 text-emerald-400 rounded-xl border border-emerald-500/30">
              <Tablet size={22} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-extrabold text-base tracking-tight text-white">
                  Toma de Inventario Físico (Modo Tablet)
                </h2>
                {fase === 'conciliacion' && (
                  <span className="px-2 py-0.5 bg-amber-500 text-slate-950 text-[11px] font-black rounded-md uppercase tracking-wider">
                    Conciliación
                  </span>
                )}
                {soloDiferenciasReconteo && (
                  <span className="px-2 py-0.5 bg-sky-500 text-white text-[11px] font-black rounded-md uppercase tracking-wider">
                    Reconteo
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-400">
                {bodegaActual ? `Bodega: ${bodegaActual.nombre} (${bodegaActual.codigo})` : 'Seleccione una bodega'}
              </p>
            </div>
          </div>

          {/* Selector de Modo Guiado vs Ciegas y Botón Cerrar */}
          <div className="flex items-center gap-3">
            {/* Control Guiado vs Ciegas */}
            <div className="flex items-center gap-2 bg-slate-800/80 border border-slate-700/80 px-3 py-1.5 rounded-xl text-xs">
              {esAdmin ? (
                <>
                  <span className="text-slate-300 font-medium">Modo:</span>
                  <button
                    type="button"
                    onClick={() => setModoConteo('guiado')}
                    className={`px-2 py-1 rounded-lg font-bold transition-all ${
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
                    className={`px-2 py-1 rounded-lg font-bold transition-all ${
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
                  <span className="font-bold text-[11px] uppercase tracking-wider">Conteo a Ciegas</span>
                </div>
              )}
            </div>

            <button
              onClick={onClose}
              className="p-2 text-slate-400 hover:text-white hover:bg-slate-800 rounded-xl transition-colors"
            >
              <X size={20} />
            </button>
          </div>
        </div>

        {/* ── FASE 1: CONTEO FÍSICO ────────────────────────────────────────── */}
        {fase === 'conteo' && (
          <div className="flex-1 flex flex-col overflow-hidden">
            {/* Barra de Filtros y Configuración */}
            <div className="p-4 bg-slate-50/70 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2 flex-1 min-w-[280px]">
                {/* Buscador táctil */}
                <div className="relative flex-1">
                  <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    value={busqueda}
                    onChange={e => setBusqueda(e.target.value)}
                    placeholder="Escanear código de barras, SKU o buscar por nombre..."
                    className="w-full pl-10 pr-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-medium outline-none focus:ring-2 focus:ring-indigo-200 shadow-sm"
                  />
                  {busqueda && (
                    <button
                      onClick={() => setBusqueda('')}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    >
                      <X size={15} />
                    </button>
                  )}
                </div>

                {/* Selector de Bodega */}
                <select
                  value={bodegaId}
                  onChange={e => {
                    setBodegaId(Number(e.target.value))
                    setConteos({})
                  }}
                  className="p-2.5 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-700 outline-none focus:ring-2 focus:ring-indigo-200 shadow-sm"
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
                  className="p-2.5 bg-white border border-slate-200 rounded-xl text-xs font-medium text-slate-600 outline-none focus:ring-2 focus:ring-indigo-200 shadow-sm"
                >
                  <option value="todas">Todas las Categorías</option>
                  {categoriasDisponibles.map(c => (
                    <option key={c.id} value={c.id}>{c.nombre}</option>
                  ))}
                </select>
              </div>

              {/* Botones rápidos de borrador y reconteo */}
              <div className="flex items-center gap-2">
                {soloDiferenciasReconteo && (
                  <button
                    onClick={salirReconteo}
                    className="px-3 py-2 bg-sky-50 text-sky-700 border border-sky-200 rounded-xl text-xs font-bold hover:bg-sky-100 transition-colors flex items-center gap-1.5"
                  >
                    <ArrowLeft size={14} /> Ver Todo el Inventario
                  </button>
                )}
                <button
                  onClick={guardarBorrador}
                  className="px-3 py-2 bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 rounded-xl text-xs font-bold transition-all shadow-sm flex items-center gap-1.5"
                  title="Guardar borrador en memoria de la tablet"
                >
                  <Save size={14} /> Guardar Borrador
                </button>
                <button
                  onClick={limpiarConteo}
                  className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-xl transition-colors"
                  title="Reiniciar conteo"
                >
                  <Trash2 size={16} />
                </button>
              </div>
            </div>

            {/* Aviso de Modo A Ciegas para Colaborador */}
            {!esAdmin && (
              <div className="px-5 py-2.5 bg-amber-50/80 border-b border-amber-200/80 flex items-center gap-2 text-xs text-amber-900 font-medium">
                <Shield size={16} className="text-amber-600 shrink-0" />
                <span>Modo de Conteo a Ciegas activado por política de seguridad: el stock teórico está oculto para auditar el inventario físico real.</span>
              </div>
            )}

            {/* Lista Táctil de Productos (Scrollable) */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {productosFiltrados.map(prod => {
                const tieneVariantes = prod.variantes && prod.variantes.length > 0
                const keyProd = `prod_${prod.id}`
                const conteoActual = conteos[keyProd]?.conteo ?? 0
                const estaContado = conteos[keyProd]?.contado

                const stockSis = getStockSistema(prod)
                const mostrarStock = esAdmin && modoConteo === 'guiado'

                return (
                  <div
                    key={prod.id}
                    className={`bg-white border rounded-2xl p-4 transition-all shadow-sm ${
                      estaContado
                        ? 'border-emerald-200 bg-emerald-50/10'
                        : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    {/* Fila Principal de Producto */}
                    <div className="flex flex-wrap items-center justify-between gap-4">
                      {/* Datos del Producto */}
                      <div className="flex items-center gap-3.5 min-w-[240px] flex-1">
                        <div className="w-12 h-12 rounded-xl bg-slate-100 border border-slate-200/80 flex items-center justify-center shrink-0 overflow-hidden">
                          {prod.imagenUrl ? (
                            <img src={prod.imagenUrl} alt={prod.nombre} className="w-full h-full object-cover" />
                          ) : (
                            <Package size={22} className="text-slate-400" />
                          )}
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs font-bold text-indigo-600">
                              {prod.sku || 'SIN-SKU'}
                            </span>
                            {prod.categoria?.nombre && (
                              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                                {prod.categoria.nombre}
                              </span>
                            )}
                            {tieneVariantes && (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-violet-100 text-violet-700">
                                {prod.variantes.length} Variantes
                              </span>
                            )}
                          </div>
                          <h4 className="font-bold text-slate-800 text-sm mt-0.5">{prod.nombre}</h4>
                          {prod.codigoBarras && (
                            <span className="text-[11px] font-mono text-slate-400">
                              Código: {prod.codigoBarras}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Control Numérico Táctil (Si NO tiene variantes) */}
                      {!tieneVariantes && (
                        <div className="flex items-center gap-4">
                          {/* Stock Teórico (Solo en modo guiado para admin) */}
                          {mostrarStock && (
                            <div className="text-right pr-2">
                              <span className="text-[10px] uppercase font-bold text-slate-400 block">Sistema</span>
                              <span className="font-mono font-bold text-slate-700 text-sm">{stockSis}</span>
                            </div>
                          )}

                          {/* Botones Grandes Táctiles */}
                          <div className="flex items-center gap-1.5 bg-slate-100 p-1.5 rounded-2xl border border-slate-200">
                            <button
                              type="button"
                              onClick={() => handleIncrement(prod.id, -1)}
                              className="w-11 h-11 bg-white hover:bg-slate-50 text-slate-700 rounded-xl flex items-center justify-center font-bold text-lg active:scale-90 transition-all shadow-sm"
                            >
                              <Minus size={18} />
                            </button>

                            <input
                              type="number"
                              min={0}
                              value={estaContado ? conteoActual : ''}
                              placeholder="0"
                              onChange={e => handleSetConteo(prod.id, parseFloat(e.target.value) || 0)}
                              className="w-16 h-11 text-center font-mono font-black text-lg bg-white border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-emerald-400 shadow-inner"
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
                            className="px-2.5 py-1.5 bg-slate-200/80 hover:bg-slate-300 text-slate-600 text-xs font-bold rounded-lg transition-colors"
                            title="Marcar con saldo físico 0"
                          >
                            Cero (0)
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Desglose de Variantes (Tallas / Colores) */}
                    {tieneVariantes && (
                      <div className="mt-3 pt-3 border-t border-slate-100 space-y-2">
                        <div className="text-xs font-bold text-slate-600 flex items-center gap-1.5 mb-2">
                          <Layers size={14} className="text-violet-600" />
                          <span>Conteo por Talla / Variante en {bodegaActual?.nombre}:</span>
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
                                    ? 'bg-emerald-50/40 border-emerald-300'
                                    : 'bg-slate-50/70 border-slate-200'
                                }`}
                              >
                                <div>
                                  <span className="font-bold text-slate-800 text-xs block">
                                    {v.nombre}
                                  </span>
                                  <span className="text-[10px] font-mono text-slate-400">
                                    {v.sku || 'SIN-SKU'}
                                  </span>
                                  {mostrarStock && (
                                    <span className="text-[10px] text-slate-500 font-medium block">
                                      Sistema: <strong>{stockVarSis}</strong>
                                    </span>
                                  )}
                                </div>

                                {/* Controles numéricos por variante */}
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => handleIncrement(prod.id, -1, v.id)}
                                    className="w-8 h-8 bg-white text-slate-700 rounded-lg flex items-center justify-center font-bold active:scale-90 border border-slate-200 shadow-sm"
                                  >
                                    <Minus size={13} />
                                  </button>

                                  <input
                                    type="number"
                                    min={0}
                                    value={varContada ? cVar : ''}
                                    placeholder="0"
                                    onChange={e => handleSetConteo(prod.id, parseFloat(e.target.value) || 0, v.id)}
                                    className="w-12 h-8 text-center font-mono font-bold text-sm bg-white border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-emerald-400"
                                  />

                                  <button
                                    type="button"
                                    onClick={() => handleIncrement(prod.id, 1, v.id)}
                                    className="w-8 h-8 bg-emerald-600 text-white rounded-lg flex items-center justify-center font-bold active:scale-90 shadow-sm"
                                  >
                                    <Plus size={13} />
                                  </button>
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

            {/* Barra Inferior Fija de Progreso y Finalización */}
            <div className="p-4 bg-white border-t border-slate-200 shadow-lg flex flex-wrap items-center justify-between gap-4 shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-xl bg-indigo-50 border border-indigo-100 flex items-center justify-center font-black text-indigo-700 text-sm">
                  {porcentajeProgreso}%
                </div>
                <div>
                  <div className="text-xs font-bold text-slate-800">
                    Progreso: {totalItemsContados} de {totalItemsEnVista} productos contados
                  </div>
                  <div className="w-44 h-2 bg-slate-100 rounded-full overflow-hidden mt-1">
                    <div
                      className="h-full bg-emerald-500 rounded-full transition-all duration-300"
                      style={{ width: `${porcentajeProgreso}%` }}
                    />
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2.5 border border-slate-200 text-slate-600 hover:bg-slate-50 rounded-xl text-xs font-bold transition-colors"
                >
                  Cerrar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (totalItemsContados === 0) {
                      toast.error('Debes registrar el conteo de al menos un producto')
                      return
                    }
                    setFase('conciliacion')
                  }}
                  className="px-6 py-2.5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white rounded-xl text-sm font-extrabold flex items-center gap-2 shadow-lg shadow-emerald-200 active:scale-95 transition-all"
                >
                  Finalizar Conteo y Comparar <ArrowRight size={16} />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ── FASE 2: CONCILIACIÓN Y DISCREPANCIAS ──────────────────────────── */}
        {fase === 'conciliacion' && (
          <div className="flex-1 flex flex-col overflow-hidden">
            {/* Tarjetas Superiores de Métricas y Semáforo */}
            <div className="p-4 bg-slate-50/70 border-b border-slate-200 grid grid-cols-2 md:grid-cols-4 gap-3 shrink-0">
              {/* Total Contados */}
              <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-sm flex items-center gap-3">
                <div className="p-2.5 bg-slate-100 text-slate-700 rounded-xl">
                  <CheckCircle size={20} />
                </div>
                <div>
                  <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">Total Contados</span>
                  <span className="text-lg font-black text-slate-800">{metricas.totalContados} ref.</span>
                </div>
              </div>

              {/* Exactos / Cuadrados */}
              <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-sm flex items-center gap-3">
                <div className="p-2.5 bg-emerald-50 text-emerald-600 rounded-xl">
                  <Check size={20} />
                </div>
                <div>
                  <span className="text-[11px] font-bold text-emerald-600 uppercase tracking-wider block">Cuadrados (0)</span>
                  <span className="text-lg font-black text-emerald-700">{metricas.exactos} ref.</span>
                </div>
              </div>

              {/* Faltantes (Rojo) */}
              <div className="bg-white p-3.5 rounded-xl border border-red-200 shadow-sm flex items-center gap-3">
                <div className="p-2.5 bg-red-50 text-red-600 rounded-xl">
                  <AlertTriangle size={20} />
                </div>
                <div>
                  <span className="text-[11px] font-bold text-red-600 uppercase tracking-wider block">Faltantes</span>
                  <span className="text-lg font-black text-red-700">
                    -{metricas.unidadesFaltantes} uds ({metricas.faltantes} ref.)
                  </span>
                  <span className="text-[10px] text-red-500 font-bold block">{cop(metricas.dineroFaltante)}</span>
                </div>
              </div>

              {/* Sobrantes (Azul) */}
              <div className="bg-white p-3.5 rounded-xl border border-blue-200 shadow-sm flex items-center gap-3">
                <div className="p-2.5 bg-blue-50 text-blue-600 rounded-xl">
                  <Plus size={20} />
                </div>
                <div>
                  <span className="text-[11px] font-bold text-blue-600 uppercase tracking-wider block">Sobrantes</span>
                  <span className="text-lg font-black text-blue-700">
                    +{metricas.unidadesSobrantes} uds ({metricas.sobrantes} ref.)
                  </span>
                  <span className="text-[10px] text-blue-500 font-bold block">{cop(metricas.dineroSobrante)}</span>
                </div>
              </div>
            </div>

            {/* Tabla de Discrepancias */}
            <div className="flex-1 overflow-y-auto p-4">
              <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-slate-50 text-xs text-slate-500 uppercase tracking-wider border-b border-slate-200 font-semibold">
                      <th className="p-3 text-center w-12">
                        <input
                          type="checkbox"
                          checked={discrepancias.every(d => seleccionadosMap[d.key])}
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
                          <td className="p-3 text-center">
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

            {/* Acciones de Conciliación */}
            <div className="p-4 bg-white border-t border-slate-200 shadow-lg flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setFase('conteo')}
                  className="px-4 py-2.5 border border-slate-200 text-slate-700 hover:bg-slate-50 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5"
                >
                  <ArrowLeft size={15} /> Volver al Conteo
                </button>

                {/* Botón Reconteo de Diferencias */}
                {(metricas.faltantes > 0 || metricas.sobrantes > 0) && (
                  <button
                    type="button"
                    onClick={iniciarReconteoDiferencias}
                    className="px-4 py-2.5 bg-sky-50 text-sky-700 border border-sky-200 hover:bg-sky-100 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 shadow-sm"
                    title="Vuelve al conteo mostrando solo los productos con descuadre para verificar"
                  >
                    <RefreshCw size={14} /> Recontar Diferencias ({metricas.faltantes + metricas.sobrantes})
                  </button>
                )}

                {/* Imprimir / Exportar Acta */}
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-4 py-2.5 border border-slate-200 text-slate-700 hover:bg-slate-50 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5"
                >
                  <Printer size={15} /> Imprimir Acta
                </button>
              </div>

              {/* Botón Principal: Ajustar Inventario en Kardex */}
              <button
                type="button"
                onClick={() => setModalAjuste(true)}
                className="px-6 py-2.5 bg-gradient-to-r from-indigo-600 to-indigo-700 hover:from-indigo-700 hover:to-indigo-800 text-white rounded-xl text-sm font-extrabold flex items-center gap-2 shadow-lg shadow-indigo-100 active:scale-95 transition-all"
              >
                <Shield size={16} /> Ajustar Inventario en Kardex
              </button>
            </div>
          </div>
        )}

      </div>

      {/* ── MODAL FINAL: AUTORIZACIÓN Y AJUSTE CON DOCUMENTO AJ ─────────────── */}
      {modalAjuste && (
        <div className="fixed inset-0 z-60 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg border border-slate-100 overflow-hidden">
            <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-indigo-500/20 text-indigo-400 rounded-xl border border-indigo-500/30">
                  <Shield size={18} />
                </div>
                <div>
                  <h3 className="font-bold text-sm text-white">Autorizar y Aplicar Ajuste en Kardex</h3>
                  <p className="text-[11px] text-slate-400">
                    Se generará el documento legal de ajuste AJ y se afectará el Kardex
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
              {/* Documento de Configuración AJ */}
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
                    <option value="">Ajuste Estándar del Sistema (AJ)</option>
                  )}
                </select>
                <p className="text-[11px] text-slate-400 mt-1">
                  Todos los movimientos de esta toma física se asociarán a este documento con consecutivo formal.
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
    </div>
  )
}
