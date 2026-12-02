import { useState, useEffect, useMemo } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate, useSearchParams } from 'react-router-dom'
import {
  Plus, Trash2, Edit3, CheckCircle2, SlidersHorizontal,
  Layers, ArrowLeft, Save, Package, Info, Percent,
  Scale, Tag, AlertTriangle, FileText, Eye,
  Upload, Download, FileSpreadsheet, Loader2, X, Printer,
  Globe, EyeOff
} from 'lucide-react'
import toast from 'react-hot-toast'
import { getProductos, createProducto, updateProducto, deleteProducto, importarProductosMasivo } from '../../services/inventario.service'
import { getMediaUrl } from '../../services/api'
import {
  getCategorias,
  getMarcas,
  getUnidadesMedida,
  getGruposProducto,
  getSubgruposProducto,
  getColoresProducto,
  getTallasProducto,
  getClasificacionesContables,
  getTagsProducto,
  getImpuestos
} from '../../services/erp.service'

// ── Interfaces ──────────────────────────────────────────────────────────────

interface MasterItem {
  id: string;
  nombre: string;
  activo: boolean;
  extra?: string;
  parentId?: string;
}

function Barcode({ size = 24, className = "" }: { size?: number; className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="M3 5v14" />
      <path d="M8 5v14" />
      <path d="M12 5v14" />
      <path d="M17 5v14" />
      <path d="M21 5v14" />
    </svg>
  )
}

function generateRandomEAN13(): string {
  let code = "770"
  for (let i = 0; i < 9; i++) {
    code += Math.floor(Math.random() * 10).toString()
  }

  let sum = 0
  for (let i = 0; i < 12; i++) {
    const digit = parseInt(code[i], 10)
    if (i % 2 === 0) {
      sum += digit * 1
    } else {
      sum += digit * 3
    }
  }

  const remainder = sum % 10
  const checkDigit = remainder === 0 ? 0 : 10 - remainder

  return code + checkDigit.toString()
}

function formatCOP(val: number | string | null | undefined): string {
  if (val === null || val === undefined || val === '') return ''
  const numeric = String(val).replace(/\D/g, '')
  if (!numeric) return ''
  return numeric.replace(/\B(?=(\d{3})+(?!\d))/g, '.')
}

function parseCOP(val: string): number {
  const clean = val.replace(/\./g, '')
  return Number(clean) || 0
}

function getErrorMessage(err: any, fallback: string): string {
  const msg = err?.response?.data?.message
  if (Array.isArray(msg)) {
    return msg.join(', ')
  }
  if (typeof msg === 'object' && msg !== null) {
    return JSON.stringify(msg)
  }
  if (typeof msg === 'string') {
    return msg
  }
  return fallback
}

function BarcodeSVG({ value }: { value: string }) {
  if (!value) return null
  return (
    <div className="flex flex-col items-center p-3 bg-slate-50 border border-slate-200/60 rounded-xl w-full max-w-[220px]">
      <svg className="w-full h-10" viewBox="0 0 100 40" preserveAspectRatio="none">
        <g fill="currentColor" className="text-slate-800">
          <rect x="0" y="0" width="2" height="35" />
          <rect x="3" y="0" width="1" height="35" />
          <rect x="6" y="0" width="2" height="32" />
          <rect x="10" y="0" width="3" height="32" />
          <rect x="15" y="0" width="1" height="32" />
          <rect x="18" y="0" width="2" height="32" />
          <rect x="22" y="0" width="4" height="32" />
          <rect x="28" y="0" width="1" height="32" />
          <rect x="31" y="0" width="2" height="32" />
          <rect x="35" y="0" width="1" height="35" />
          <rect x="37" y="0" width="1" height="35" />
          <rect x="40" y="0" width="3" height="32" />
          <rect x="45" y="0" width="1" height="32" />
          <rect x="48" y="0" width="2" height="32" />
          <rect x="52" y="0" width="4" height="32" />
          <rect x="58" y="0" width="1" height="32" />
          <rect x="61" y="0" width="2" height="32" />
          <rect x="65" y="0" width="3" height="32" />
          <rect x="70" y="0" width="1" height="32" />
          <rect x="73" y="0" width="2" height="32" />
          <rect x="77" y="0" width="4" height="32" />
          <rect x="83" y="0" width="1" height="32" />
          <rect x="86" y="0" width="2" height="32" />
          <rect x="90" y="0" width="3" height="32" />
          <rect x="95" y="0" width="2" height="35" />
          <rect x="98" y="0" width="1" height="35" />
        </g>
      </svg>
      <span className="font-mono text-[10px] font-bold text-slate-500 tracking-[0.2em] mt-1">{value}</span>
    </div>
  )
}

const DEFAULT_FORM = {
  sku: '',
  nombre: '',
  referencia: '',
  activo: true,
  descripcionAlterna: '',
  comisionValor: 0,
  comisionPct: 0,
  ubicacion1: '',
  ubicacion2: '',

  // Cubicaje
  presentacion: '',
  pesoUnidad: 0,
  paca: '',
  pacaCantidad: 0,
  dimensiones: '',
  multiploVenta: 1,
  pacaAlto: 0,
  pacaAncho: 0,
  pacaProfundidad: 0,
  cubicaje: 0,

  // Caracteristicas
  esRegalo: false,
  esKit: false,
  esLote: false,
  esImportado: false,
  esDescargable: false,
  bolsaP: false,
  aplicaSerial: false,
  esFacturable: true,
  esAjustable: true,
  receta: false,
  publicadoWeb: false,
  esDestacado: false,
  precioWeb: 0,

  // Categorizacion
  categoriaId: '',
  subcategoriaId: '',
  grupoId: '',
  subgrupoId: '',
  unidadMedidaId: '',
  valorMedida: '',
  colorId: '',
  marcaId: '',
  clasificacionId: '',
  productoGrupo: '',
  centroCosto: '',
  tipoProducto: 'Inventario',
  aplicaTalla: 'No',
  aplicaColor: 'No',
  selectedTags: [] as string[],

  // Costos, Promoción
  costo: 0,
  costoPromedio: 0,
  costoUltimo: 0,
  costoI: 0,
  promocionActiva: false,
  promocionDescuentoPct: 0,
  promocionDescuentoValor: 0,
  promocionFechaLimite: '',
  noAutoAddPos: false,

  // Precios
  precios: Array(11).fill(0),
  observacion: '',
  liquidarIva: true,
  productoExentoIva: false,
  appliedTaxIds: [] as string[],
}

const DEFAULT_SYSTEM_IMPUESTOS: any[] = []

function getLocalMaster(key: string): MasterItem[] {
  const data = localStorage.getItem(key)
  if (!data) return []
  try {
    return JSON.parse(data)
  } catch (e) {
    return []
  }
}

export function ConfigProductos() {
  const qc = useQueryClient()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const editParam = searchParams.get('edit')
  const [viewMode, setViewMode] = useState<'list' | 'form'>('list')
  const [editingId, setEditingId] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [successMsg, setSuccessMsg] = useState<string | null>(null)

  // Barcode scanner modal states
  const [showBarcodeModal, setShowBarcodeModal] = useState(false)
  const [barcodeInput, setBarcodeInput] = useState('')

  // Bulk Excel Import modal states
  const [showImportModal, setShowImportModal] = useState(false)
  const [isImporting, setIsImporting] = useState(false)
  const [importFileName, setImportFileName] = useState('')
  const [importPreviewRows, setImportPreviewRows] = useState<any[]>([])
  const [importResult, setImportResult] = useState<{ creados: number; actualizados: number; fallidos: number; errores: string[] } | null>(null)
  const [importError, setImportError] = useState<string | null>(null)

  // Cost taxes state
  const [costTaxIds, setCostTaxIds] = useState<string[]>([])

  // Filters State
  const [filterSku, setFilterSku] = useState('')
  const [filterReferencia, setFilterReferencia] = useState('')
  const [filterNombre, setFilterNombre] = useState('')
  const [filterActivo, setFilterActivo] = useState<string>('true')
  const [filterCategoria, setFilterCategoria] = useState('')
  const [filterSubcategoria, setFilterSubcategoria] = useState('')
  const [filterGrupo, setFilterGrupo] = useState('')
  const [filterSubgrupo, setFilterSubgrupo] = useState('')
  const [filterMarca, setFilterMarca] = useState('')
  const [filterClasificacion, setFilterClasificacion] = useState('')
  const [filterSinCosto, setFilterSinCosto] = useState<boolean>(false)
  const [filterWeb, setFilterWeb] = useState<'all' | 'published' | 'hidden'>('all')
  const [togglingWebId, setTogglingWebId] = useState<number | null>(null)

  // Form State
  const [formData, setFormData] = useState(DEFAULT_FORM)

  // Load masters via React Query
  const { data: catData = [] } = useQuery({ queryKey: ['categorias'], queryFn: getCategorias })
  const { data: marcaData = [] } = useQuery({ queryKey: ['marcas'], queryFn: getMarcas })
  const { data: undData = [] } = useQuery({ queryKey: ['unidades_medida'], queryFn: getUnidadesMedida })
  const { data: grpData = [] } = useQuery({ queryKey: ['grupos_producto'], queryFn: getGruposProducto })
  const { data: subgrpData = [] } = useQuery({ queryKey: ['subgrupos_producto'], queryFn: getSubgruposProducto })
  const { data: colData = [] } = useQuery({ queryKey: ['colores_producto'], queryFn: getColoresProducto })
  const { data: talData = [] } = useQuery({ queryKey: ['tallas_producto'], queryFn: getTallasProducto })
  const { data: clasifData = [] } = useQuery({ queryKey: ['clasificaciones_contables'], queryFn: getClasificacionesContables })
  const { data: tagData = [] } = useQuery({ queryKey: ['tags_producto'], queryFn: getTagsProducto })
  const { data: taxData = [] } = useQuery({ queryKey: ['impuestos'], queryFn: getImpuestos })

  // Map to MasterItem arrays
  const categorias: MasterItem[] = catData.map((x: any) => ({
    id: String(x.id),
    nombre: x.nombre,
    activo: x.activo ?? true,
    parentId: x.parentId ? String(x.parentId) : undefined,
  }))
  const marcas: MasterItem[] = marcaData.map((x: any) => ({ id: String(x.id), nombre: x.nombre, activo: x.activo ?? true }))
  const unidades: MasterItem[] = undData.map((x: any) => ({ id: String(x.id), nombre: x.nombre, activo: x.activo ?? true, extra: x.abreviatura }))
  const grupos: MasterItem[] = grpData.map((x: any) => ({ id: String(x.id), nombre: x.nombre, activo: x.activo ?? true }))
  const subgrupos: MasterItem[] = subgrpData.map((x: any) => ({ id: String(x.id), nombre: x.nombre, activo: x.activo ?? true, parentId: String(x.grupoId) }))
  const colores: MasterItem[] = colData.map((x: any) => ({ id: String(x.id), nombre: x.nombre, activo: x.activo ?? true }))
  const tallas: MasterItem[] = talData.map((x: any) => ({ id: String(x.id), nombre: x.nombre, activo: x.activo ?? true }))
  const clasificaciones: MasterItem[] = clasifData.map((x: any) => ({ id: String(x.id), nombre: x.nombre, activo: x.activo ?? true, extra: x.pucCuenta }))
  const tags: MasterItem[] = tagData.map((x: any) => ({ id: String(x.id), nombre: x.nombre, activo: x.activo ?? true }))
  // Impuestos cargados dinámicamente desde Configuración Contable (/impuestos)
  const systemTaxes: any[] = Array.isArray(taxData) ? taxData : []

  // Helper para verificar si un impuesto está seleccionado por su ID real de la base de datos
  const isTaxSelected = (taxId: string | number, selectedList: string[]) => {
    if (!selectedList || !Array.isArray(selectedList)) return false
    const sId = String(taxId)
    if (selectedList.includes(sId)) return true
    const taxObj = systemTaxes.find(t => String(t.id) === sId)
    if (taxObj && selectedList.includes(taxObj.nombre)) return true
    return false
  }

  // Obtener IDs de impuestos por defecto configurados en el sistema contable
  const getDefaultTaxIds = () => {
    const activeIva = systemTaxes.filter(t => (t.tipo === 'IVA' || t.tipo === 'CONSUMO') && (t.activo !== false && t.estado !== 'INACTIVO'))
    if (activeIva.length === 0) return []
    const def = activeIva.find(t => t.esDefecto) || activeIva[0]
    return [String(def.id)]
  }

  const getAppliedTaxRate = (pForm: any) => {
    if (!pForm) return 0
    if (pForm.productoExentoIva) return 0 // Exento de todo impuesto en ventas -> 0%
    if (pForm.liquidarIva === false) return 0 // No liquidar impuestos seleccionados -> 0%

    let rate = 0
    const taxesList = Array.isArray(pForm.appliedTaxIds) ? pForm.appliedTaxIds : []
    taxesList.forEach((taxId: string) => {
      const tax = systemTaxes.find(t => String(t.id) === String(taxId) || String(t.nombre) === String(taxId))
      if (tax && (tax.activo !== false && tax.estado !== 'INACTIVO')) {
        rate += Number(tax.tarifa || tax.porcentaje) || 0
      }
    })
    return rate
  }

  // Get products query
  const { data: dbProducts = [], isLoading } = useQuery({
    queryKey: ['config_productos'],
    queryFn: () => getProductos({ activo: undefined }), // get all
  })

  // Merge database products
  const products = dbProducts.map((p: any) => {
    let initCatId = ''
    let initSubcatId = ''
    if (p.categoriaId) {
      const rawCat = catData.find((c: any) => c.id === p.categoriaId)
      if (rawCat && rawCat.parentId) {
        initCatId = String(rawCat.parentId)
        initSubcatId = String(rawCat.id)
      } else {
        initCatId = String(p.categoriaId)
        initSubcatId = ''
      }
    }

    return {
      ...p,
      extData: {
        ...DEFAULT_FORM,
        ...p,
        categoriaId: initCatId,
        subcategoriaId: initSubcatId,
        grupoId: p.grupoId ? String(p.grupoId) : '',
        subgrupoId: p.subgrupoId ? String(p.subgrupoId) : '',
        unidadMedidaId: p.unidadMedidaId ? String(p.unidadMedidaId) : '',
        valorMedida: p.valorMedida !== null && p.valorMedida !== undefined && p.valorMedida !== '' ? String(Number(p.valorMedida)) : '',
        colorId: p.colorId ? String(p.colorId) : '',
        marcaId: p.marcaId ? String(p.marcaId) : '',
        clasificacionId: p.clasificacionId ? String(p.clasificacionId) : '',
        precios: (Array.isArray(p.precios) && p.precios.length > 0) ? p.precios : [p.precioBase || 0, ...Array(10).fill(0)],
        selectedTags: Array.isArray(p.selectedTags) ? p.selectedTags : DEFAULT_FORM.selectedTags,
        appliedTaxIds: Array.isArray(p.appliedTaxIds)
          ? p.appliedTaxIds
          : ((p.tipoIva === 'EXENTO' || p.tipoIva === 'EXCLUIDO' || p.productoExentoIva || p.liquidarIva === false) ? [] : DEFAULT_FORM.appliedTaxIds),
      }
    }
  })

  const pendingCostCount = products.filter(p => (Number(p.extData.costo) || Number(p.costoPromedio) || Number(p.extData.costoUltimo) || 0) === 0).length
  const publishedWebCount = products.filter(p => !!p.publicadoWeb).length
  const hiddenWebCount = products.filter(p => !p.publicadoWeb).length

  const handleToggleWeb = async (p: any) => {
    try {
      setTogglingWebId(p.id)
      const nextVal = !p.publicadoWeb
      await updateProducto(p.id, { publicadoWeb: nextVal })
      await qc.invalidateQueries({ queryKey: ['config_productos'] })
      toast.success(
        nextVal
          ? `"${p.nombre}" publicado en la tienda virtual ✓`
          : `"${p.nombre}" retirado de la tienda virtual (solo inventario) ✓`
      )
    } catch (err: any) {
      toast.error('No se pudo actualizar el estado en tienda virtual')
    } finally {
      setTogglingWebId(null)
    }
  }

  // Pre-load edit if editParam is present
  useEffect(() => {
    if (editParam && products.length > 0) {
      const prodId = Number(editParam)
      const p = products.find((x: any) => x.id === prodId)
      if (p) {
        handleOpenEdit(p)
        // Clear parameter from URL
        searchParams.delete('edit')
        setSearchParams(searchParams, { replace: true })
      }
    }
  }, [editParam, products])

  // Filter products locally
  const filteredProducts = products.filter(p => {
    if (filterSinCosto) {
      const c = Number(p.extData.costo) || Number(p.costoPromedio) || Number(p.extData.costoUltimo) || 0
      if (c > 0) return false
    }
    if (filterWeb !== 'all') {
      const isPub = filterWeb === 'published'
      if (!!p.publicadoWeb !== isPub) return false
    }
    if (filterSku && !p.sku.toLowerCase().includes(filterSku.toLowerCase())) return false
    if (filterReferencia && !(p.referencia || '').toLowerCase().includes(filterReferencia.toLowerCase())) return false
    if (filterNombre && !p.nombre.toLowerCase().includes(filterNombre.toLowerCase())) return false
    if (filterActivo !== 'all') {
      const isAct = filterActivo === 'true'
      if (p.activo !== isAct) return false
    }
    if (filterCategoria) {
      const matchCat = p.extData.categoriaId === filterCategoria ||
        p.extData.subcategoriaId === filterCategoria ||
        (p.categoria?.parentId && String(p.categoria.parentId) === filterCategoria)
      if (!matchCat) return false
    }
    if (filterSubcategoria) {
      const matchSub = p.extData.subcategoriaId === filterSubcategoria ||
        String(p.categoriaId) === filterSubcategoria
      if (!matchSub) return false
    }
    if (filterGrupo && p.extData.grupoId !== filterGrupo) return false
    if (filterSubgrupo && p.extData.subgrupoId !== filterSubgrupo) return false
    if (filterMarca && p.extData.marcaId !== filterMarca) return false
    if (filterClasificacion && p.extData.clasificacionId !== filterClasificacion) return false
    return true
  })

  // Dynamic filter lists
  const availableSubgroups = subgrupos.filter(sg => !formData.grupoId || sg.parentId === formData.grupoId)

  const rootCategorias = useMemo(() => {
    return categorias.filter(c => !c.parentId)
  }, [categorias])

  const subcategorias = useMemo(() => {
    return categorias.filter(c => !!c.parentId)
  }, [categorias])

  const availableSubcategories = useMemo(() => {
    if (!formData.categoriaId) return []
    return categorias.filter(c => c.parentId && String(c.parentId) === String(formData.categoriaId))
  }, [categorias, formData.categoriaId])

  const filterAvailableSubcategories = useMemo(() => {
    if (!filterCategoria) return subcategorias
    return categorias.filter(c => c.parentId && String(c.parentId) === String(filterCategoria))
  }, [categorias, filterCategoria, subcategorias])

  // Calculations for Cubicaje automatically on changes
  useEffect(() => {
    const alto = Number(formData.pacaAlto) || 0
    const ancho = Number(formData.pacaAncho) || 0
    const prof = Number(formData.pacaProfundidad) || 0
    const calcCubicaje = (alto * ancho * prof) / 1000000 // In cubic meters (m3) if in cm
    setFormData(prev => ({
      ...prev,
      cubicaje: parseFloat(calcCubicaje.toFixed(6))
    }))
  }, [formData.pacaAlto, formData.pacaAncho, formData.pacaProfundidad])

  // Auto-calcular Costo IVA Integrado basado estrictamente en el Costo Unitario Base y los impuestos de compra seleccionados
  useEffect(() => {
    const baseCost = Number(formData.costo) || 0
    let rate = 0
    costTaxIds.forEach((taxId) => {
      const tax = systemTaxes.find(t => String(t.id) === String(taxId) || String(t.nombre) === String(taxId))
      if (tax && (tax.activo !== false && tax.estado !== 'INACTIVO')) {
        rate += Number(tax.tarifa || tax.porcentaje) || 0
      }
    })
    const integratedCost = baseCost * (1 + rate / 100)
    setFormData(prev => ({
      ...prev,
      costoI: Math.round(integratedCost)
    }))
  }, [formData.costo, costTaxIds, systemTaxes])

  const showNotification = (msg: string) => {
    setSuccessMsg(msg)
    setTimeout(() => setSuccessMsg(null), 3000)
  }

  // --- Export & Bulk Import Helpers ---
  const escapeCsv = (val: any): string => {
    if (val === null || val === undefined) return ''
    const str = String(val).trim()
    if (str.includes(';') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
      return `"${str.replace(/"/g, '""')}"`
    }
    return str
  }

  const handleExportProductsExcel = () => {
    if (filteredProducts.length === 0) {
      setError('No hay productos para exportar con los filtros actuales.')
      return
    }

    const headers = [
      'SKU',
      'Nombre',
      'Codigo_Barras',
      'Referencia',
      'Categoria',
      'Marca',
      'Grupo',
      'Subgrupo',
      'Unidad_Medida',
      'Bodega',
      'Costo_Unitario',
      'Precio_Venta',
      'Precio_2',
      'Tipo_IVA',
      'Stock_Actual',
      'Stock_Minimo',
      'Punto_Reorden',
      'Ubicacion',
      'Maneja_Lotes',
      'Numero_Lote',
      'Fecha_Vencimiento',
      'Clase_ABC',
      'Estado',
      'Publicado_Tienda_Virtual',
      'Descripcion'
    ]

    const rows = filteredProducts.map(p => {
      const totalStock = p.stock && Array.isArray(p.stock)
        ? p.stock.reduce((acc: number, s: any) => acc + parseFloat(s.cantidad ?? 0), 0)
        : 0
      const bodegaNombre = p.stock?.[0]?.bodega?.nombre || 'Bodega Principal'
      const rawCatObj = catData.find((c: any) => c.id === (p.categoriaId || Number(p.extData?.subcategoriaId || p.extData?.categoriaId)))
      const catNombre = rawCatObj
        ? (rawCatObj.parent ? `${rawCatObj.parent.nombre} > ${rawCatObj.nombre}` : rawCatObj.nombre)
        : (p.categoria?.parent ? `${p.categoria.parent.nombre} > ${p.categoria.nombre}` : (p.categoria?.nombre || ''))
      const marcaNombre = p.marca?.nombre || marcas.find(m => String(m.id) === String(p.extData?.marcaId || p.marcaId))?.nombre || ''
      const grupoNombre = p.grupo?.nombre || grupos.find(g => String(g.id) === String(p.extData?.grupoId || p.grupoId))?.nombre || ''
      const subgrupoNombre = p.subgrupo?.nombre || subgrupos.find(sg => String(sg.id) === String(p.extData?.subgrupoId || p.subgrupoId))?.nombre || ''
      const unidadBase = p.unidadMedida?.abreviatura || p.unidadMedida?.nombre || unidades.find(u => String(u.id) === String(p.extData?.unidadMedidaId || p.unidadMedidaId))?.extra || 'UND'
      const valorMedidaNum = p.valorMedida !== null && p.valorMedida !== undefined && p.valorMedida !== '' ? Number(p.valorMedida) : null
      const unidadMedida = valorMedidaNum && valorMedidaNum > 0 ? `${valorMedidaNum} ${unidadBase}` : unidadBase
      const costo = Number(p.extData?.costo || p.costo || p.costoPromedio || 0)
      const precio1 = Number(p.extData?.precioBase || p.precioBase || (Array.isArray(p.precios) ? p.precios[0] : 0) || 0)
      const precio2 = Number(Array.isArray(p.precios) ? p.precios[1] : (Array.isArray(p.extData?.precios) ? p.extData.precios[1] : 0) || 0)

      return [
        escapeCsv(p.sku),
        escapeCsv(p.nombre),
        escapeCsv(p.codigoBarras || ''),
        escapeCsv(p.referencia || ''),
        escapeCsv(catNombre),
        escapeCsv(marcaNombre),
        escapeCsv(grupoNombre),
        escapeCsv(subgrupoNombre),
        escapeCsv(unidadMedida),
        escapeCsv(bodegaNombre),
        costo,
        precio1,
        precio2,
        escapeCsv(p.tipoIva || 'GRAVADO_19'),
        totalStock,
        Number(p.stockMinimo || 0),
        Number(p.puntoReorden || 0),
        escapeCsv(p.ubicacion1 || p.ubicacion || ''),
        p.manejaLotes ? 'SI' : 'NO',
        escapeCsv(p.lotes?.[0]?.numero || ''),
        escapeCsv(p.lotes?.[0]?.fechaVencimiento ? String(p.lotes[0].fechaVencimiento).split('T')[0] : ''),
        escapeCsv(p.claseAbc || ''),
        p.activo ? 'ACTIVO' : 'INACTIVO',
        p.publicadoWeb ? 'SI' : 'NO',
        escapeCsv(p.descripcion || '')
      ].join(';')
    })

    const csvContent = '\uFEFF' + headers.join(';') + '\r\n' + rows.join('\r\n')
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    const dateStr = new Date().toISOString().split('T')[0]
    link.setAttribute('href', url)
    link.setAttribute('download', `Productos_Edatia_${dateStr}.csv`)
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)

    showNotification(`Excel generado exitosamente con ${filteredProducts.length} productos.`)
  }

  const handleDownloadTemplate = () => {
    const headers = [
      'SKU',
      'Nombre',
      'Codigo_Barras',
      'Referencia',
      'Categoria',
      'Marca',
      'Unidad_Medida',
      'Bodega',
      'Costo_Unitario',
      'Precio_Venta',
      'Precio_2',
      'Tipo_IVA',
      'Stock_Inicial',
      'Stock_Minimo',
      'Punto_Reorden',
      'Ubicacion',
      'Maneja_Lotes',
      'Numero_Lote',
      'Fecha_Vencimiento',
      'Descripcion'
    ]

    const csvContent = '\uFEFF' + headers.join(';') + '\r\n'
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.setAttribute('href', url)
    link.setAttribute('download', 'plantilla_inventario_edatia.csv')
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
  }

  const parseCsvText = (text: string) => {
    let cleanText = text.replace(/^\uFEFF/, '')
    const lines = cleanText.split(/\r\n|\n|\r/).filter(l => l.trim().length > 0)
    if (lines.length < 2) return []

    const headerLine = lines[0]
    const semiCount = (headerLine.match(/;/g) || []).length
    const commaCount = (headerLine.match(/,/g) || []).length
    const delimiter = semiCount >= commaCount ? ';' : ','

    const parseLine = (line: string): string[] => {
      const values: string[] = []
      let current = ''
      let insideQuotes = false
      for (let i = 0; i < line.length; i++) {
        const char = line[i]
        if (char === '"') {
          if (insideQuotes && line[i + 1] === '"') {
            current += '"'
            i++
          } else {
            insideQuotes = !insideQuotes
          }
        } else if (char === delimiter && !insideQuotes) {
          values.push(current.trim())
          current = ''
        } else {
          current += char
        }
      }
      values.push(current.trim())
      return values
    }

    const rawHeaders = parseLine(lines[0])
    const headers = rawHeaders.map(h => h.toLowerCase().replace(/[^a-z0-9]/g, ''))

    const items: any[] = []
    for (let i = 1; i < lines.length; i++) {
      const cols = parseLine(lines[i])
      if (cols.length === 0 || cols.every(c => c === '')) continue

      const rowObj: any = {}
      headers.forEach((h, idx) => {
        const val = cols[idx] !== undefined ? cols[idx] : ''
        if (h.includes('sku') || h === 'codigo') rowObj.sku = val
        else if (h.includes('barras') || h === 'ean' || h === 'codigobarras') rowObj.codigoBarras = val
        else if (h.includes('nombre') || h.includes('descripcion') || h === 'producto') {
          if (!rowObj.nombre) rowObj.nombre = val
          else rowObj.descripcion = val
        }
        else if (h.includes('referencia') || h === 'ref') rowObj.referencia = val
        else if (h.includes('categoria') || h === 'cat') rowObj.categoria = val
        else if (h.includes('marca')) rowObj.marca = val
        else if (h.includes('unidad') || h === 'medida' || h === 'und') rowObj.unidadMedida = val
        else if (h.includes('bodega')) rowObj.bodega = val
        else if (h.includes('costo')) rowObj.costoUnitario = val
        else if (h.includes('precio2')) rowObj.precio2 = val
        else if (h.includes('precio') || h.includes('venta')) rowObj.precioVenta = val
        else if (h.includes('iva') || h.includes('impuesto')) rowObj.tipoIva = val
        else if (h.includes('stockinicial') || h === 'stock' || h === 'cantidad') rowObj.stockInicial = val
        else if (h.includes('stockmin') || h === 'minimo') rowObj.stockMinimo = val
        else if (h.includes('reorden') || h === 'puntoreorden') rowObj.puntoReorden = val
        else if (h.includes('ubicacion')) rowObj.ubicacion = val
        else if (h.includes('manejalote') || h === 'lotes') rowObj.manejaLotes = val
        else if (h.includes('numerolote') || h === 'lote') rowObj.numeroLote = val
        else if (h.includes('vencimiento') || h === 'fechavencimiento' || h === 'expiracion') rowObj.fechaVencimiento = val
        else if (h.includes('desc') || h === 'detalle') rowObj.descripcion = val
      })

      if (rowObj.sku || rowObj.nombre) {
        items.push(rowObj)
      }
    }

    return items
  }

  const handleFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    setImportError(null)
    setImportResult(null)
    const file = e.target.files?.[0]
    if (!file) return

    setImportFileName(file.name)
    const reader = new FileReader()
    reader.onload = (event) => {
      try {
        // Detección de codificación: Excel guarda "CSV UTF-8" en UTF-8, pero
        // "CSV (delimitado por comas)" en Windows-1252 (ANSI). Intentamos UTF-8
        // estricto y, si hay bytes inválidos, re-decodificamos como Windows-1252
        // para no corromper Ñ, tildes, etc.
        const buffer = event.target?.result as ArrayBuffer
        let text: string
        try {
          text = new TextDecoder('utf-8', { fatal: true }).decode(buffer)
        } catch {
          text = new TextDecoder('windows-1252').decode(buffer)
        }
        const parsed = parseCsvText(text)
        if (parsed.length === 0) {
          setImportError('No se encontraron registros válidos en el archivo. Verifica el encabezado y contenido.')
          setImportPreviewRows([])
          return
        }
        setImportPreviewRows(parsed)
      } catch (err: any) {
        setImportError(`Error al leer el archivo CSV: ${err.message}`)
      }
    }
    reader.onerror = () => {
      setImportError('No se pudo leer el archivo seleccionado.')
    }
    reader.readAsArrayBuffer(file)
  }

  const handleExecuteImport = async () => {
    if (importPreviewRows.length === 0) return
    setIsImporting(true)
    setImportError(null)

    try {
      const res = await importarProductosMasivo(importPreviewRows)
      setImportResult(res)
      qc.invalidateQueries({ queryKey: ['config_productos'] })
      showNotification(`Carga completada: ${res.creados} creados, ${res.actualizados} actualizados.`)
    } catch (err: any) {
      setImportError(getErrorMessage(err, 'Ocurrió un error durante la importación masiva.'))
    } finally {
      setIsImporting(false)
    }
  }

  const resetImportModal = () => {
    setShowImportModal(false)
    setIsImporting(false)
    setImportFileName('')
    setImportPreviewRows([])
    setImportResult(null)
    setImportError(null)
  }

  const handleOpenNew = () => {
    setEditingId(null)
    const defTaxes = getDefaultTaxIds()
    setFormData({
      ...DEFAULT_FORM,
      appliedTaxIds: defTaxes,
      liquidarIva: defTaxes.length > 0,
      precios: Array(11).fill(0)
    })
    setCostTaxIds([]) // Impuestos de compra inician limpios para que el usuario seleccione
    setError(null)
    setBarcodeInput('')
    setShowBarcodeModal(true)
  }

  const handleBarcodeSubmit = (codeToUse: string) => {
    const finalCode = codeToUse.trim()
    setFormData(prev => ({
      ...prev,
      sku: finalCode
    }))
    setShowBarcodeModal(false)
    setViewMode('form')
  }

  const handleOpenEdit = (p: any) => {
    setEditingId(p.id)

    // 1. Impuestos de VENTA (appliedTaxIds)
    let initialSalesTaxes: string[] = []
    const isExempt = p.extData?.productoExentoIva || p.productoExentoIva || p.tipoIva === 'EXENTO'
    if (!isExempt) {
      const savedTaxes = Array.isArray(p.extData?.appliedTaxIds) && p.extData.appliedTaxIds.length > 0
        ? p.extData.appliedTaxIds
        : (Array.isArray(p.appliedTaxIds) && p.appliedTaxIds.length > 0 ? p.appliedTaxIds : [])

      if (savedTaxes.length > 0) {
        initialSalesTaxes = savedTaxes.map(String)
      } else if (p.tipoIva === 'GRAVADO_5' || p.tipoIva === 'IVA_5') {
        const t5 = systemTaxes.find(t => Number(t.tarifa) === 5)
        if (t5) initialSalesTaxes = [String(t5.id)]
      } else if (p.tipoIva === 'GRAVADO_19' || p.tipoIva === 'IVA_19') {
        const t19 = systemTaxes.find(t => Number(t.tarifa) === 19)
        if (t19) initialSalesTaxes = [String(t19.id)]
      } else {
        const def = systemTaxes.find(t => t.esDefecto) || systemTaxes[0]
        if (def) initialSalesTaxes = [String(def.id)]
      }
    }

    // 2. Impuestos de COSTO / COMPRA (costTaxIds) cargados de costeo o inferidos de costoI vs costo
    let initialCostTaxes: string[] = []
    const costeoObj = p.costeo || p.extData?.costeo
    if (costeoObj && typeof costeoObj === 'object' && Array.isArray(costeoObj.costTaxIds)) {
      initialCostTaxes = costeoObj.costTaxIds.map(String)
    } else {
      const cBase = Number(p.costo || p.extData?.costo || 0)
      const cIva = Number(p.costoI || p.extData?.costoI || 0)
      if (cBase > 0 && cIva > cBase) {
        const diffRate = Math.round(((cIva / cBase) - 1) * 100)
        const match = systemTaxes.find(t => Number(t.tarifa) === diffRate)
        if (match) initialCostTaxes = [String(match.id)]
      }
    }

    const currentPrecios = (Array.isArray(p.precios) && p.precios.length > 0)
      ? p.precios
      : ((Array.isArray(p.extData?.precios) && p.extData.precios.length > 0)
        ? p.extData.precios
        : [p.precioBase || 0, ...Array(10).fill(0)])

    setFormData({
      ...DEFAULT_FORM,
      ...p.extData,
      sku: p.sku,
      nombre: p.nombre,
      referencia: p.referencia || '',
      activo: p.activo,
      publicadoWeb: !!p.publicadoWeb,
      esDestacado: !!p.esDestacado || !!p.extData?.esDestacado,
      precioWeb: p.precioWeb || p.precioBase || currentPrecios[0] || 0,
      precios: currentPrecios,
      appliedTaxIds: initialSalesTaxes,
      liquidarIva: !isExempt && (p.extData?.liquidarIva !== false && p.liquidarIva !== false && initialSalesTaxes.length > 0),
      productoExentoIva: !!isExempt,
    })
    setCostTaxIds(initialCostTaxes)
    setError(null)
    setViewMode('form')
  }

  const handleDeleteProduct = async (p: any) => {
    if (window.confirm(`¿Está seguro de eliminar físicamente el producto "${p.nombre}" (SKU: ${p.sku})? Esto borrará el registro de la base de datos.`)) {
      try {
        await deleteProducto(p.id)
        qc.invalidateQueries({ queryKey: ['config_productos'] })
        showNotification('Producto eliminado correctamente de la base de datos.')
      } catch (err: any) {
        setError(getErrorMessage(err, 'No se pudo eliminar el producto. Podría tener movimientos contables o transacciones asociadas.'))
        setTimeout(() => setError(null), 5000)
      }
    }
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)

    if (!formData.sku || !formData.nombre) {
      setError('El SKU y el Nombre del producto son obligatorios.')
      return
    }

    const price1 = Number(formData.precios[0]) || 0

    // Full payload for database API (whitelisted to match backend CreateProductoDto and UpdateProductoDto)
    const payload: any = {
      sku: formData.sku,
      nombre: formData.nombre,
      referencia: formData.referencia || null,
      descripcion: formData.descripcionAlterna || null,
      descripcionAlterna: formData.descripcionAlterna || null,
      categoriaId: formData.subcategoriaId ? Number(formData.subcategoriaId) : (formData.categoriaId ? Number(formData.categoriaId) : null),
      grupoId: formData.grupoId ? Number(formData.grupoId) : null,
      subgrupoId: formData.subgrupoId ? Number(formData.subgrupoId) : null,
      unidadMedidaId: formData.unidadMedidaId ? Number(formData.unidadMedidaId) : null,
      valorMedida: formData.valorMedida !== '' && formData.valorMedida !== null && formData.valorMedida !== undefined ? Number(formData.valorMedida) : null,
      colorId: formData.colorId ? Number(formData.colorId) : null,
      marcaId: formData.marcaId ? Number(formData.marcaId) : null,
      clasificacionId: formData.clasificacionId ? Number(formData.clasificacionId) : null,
      precioBase: price1,
      precioWeb: price1,
      costo: Number(formData.costo) || 0,
      costoUltimo: Number(formData.costoUltimo) || 0,
      costoI: Number(formData.costoI) || 0,
      pesoUnidad: Number(formData.pesoUnidad) || 0,
      pacaCantidad: Number(formData.pacaCantidad) || 0,
      multiploVenta: Number(formData.multiploVenta) || 1,
      pacaAlto: Number(formData.pacaAlto) || 0,
      pacaAncho: Number(formData.pacaAncho) || 0,
      pacaProfundidad: Number(formData.pacaProfundidad) || 0,
      cubicaje: Number(formData.cubicaje) || 0,
      comisionValor: Number(formData.comisionValor) || 0,
      comisionPct: Number(formData.comisionPct) || 0,
      ubicacion1: formData.ubicacion1 || null,
      ubicacion2: formData.ubicacion2 || null,
      presentacion: formData.presentacion || null,
      esRegalo: !!formData.esRegalo,
      esKit: !!formData.esKit,
      esImportado: !!formData.esImportado,
      esDescargable: !!formData.esDescargable,
      bolsaP: !!formData.bolsaP,
      esFacturable: !!formData.esFacturable,
      esAjustable: !!formData.esAjustable,
      receta: !!formData.receta,
      publicadoWeb: !!formData.publicadoWeb,
      esDestacado: !!formData.esDestacado,
      noAutoAddPos: !!formData.noAutoAddPos,
      manejaBodega: true,
      manejaLotes: !!formData.esLote,
      manejaSerial: !!formData.aplicaSerial,
      tipoProducto: formData.tipoProducto || 'Inventario',
      aplicaTalla: formData.aplicaTalla || 'No',
      aplicaColor: formData.aplicaColor || 'No',
      selectedTags: formData.selectedTags || [],
      precios: formData.precios || Array(11).fill(0),
      observacion: formData.observacion || null,
      costeo: {
        costTaxIds: costTaxIds
      },
      liquidarIva: !formData.productoExentoIva && formData.liquidarIva && (formData.appliedTaxIds || []).length > 0,
      productoExentoIva: !!formData.productoExentoIva,
      appliedTaxIds: formData.appliedTaxIds || [],
      tipoIva: formData.productoExentoIva
        ? 'EXENTO'
        : (!formData.liquidarIva || (formData.appliedTaxIds || []).length === 0)
          ? 'EXCLUIDO'
          : (() => {
            const selectedTaxes = systemTaxes.filter(t => isTaxSelected(t.id, formData.appliedTaxIds))
            const rate = selectedTaxes.reduce((acc, t) => acc + (Number(t.tarifa) || 0), 0)
            if (rate === 5) return 'GRAVADO_5'
            if (rate === 19) return 'GRAVADO_19'
            return rate > 0 ? `GRAVADO_${rate}` : 'EXCLUIDO'
          })(),
    }

    if (!editingId && formData.sku) {
      payload.codigos = [
        {
          codigo: formData.sku,
          tipo: 'EAN13',
          descripcion: 'Código principal de creación',
          esPrincipal: true
        }
      ]
    }

    if (editingId) {
      payload.activo = !!formData.activo
    }

    try {
      let savedProduct: any
      if (editingId) {
        savedProduct = await updateProducto(editingId, payload)
      } else {
        savedProduct = await createProducto(payload)

        // Autogenerate Ficha Técnica PDF document link
        const pdfDoc = {
          id: Date.now(),
          nombre: `Ficha Técnica - ${savedProduct.nombre}`,
          tipo: 'PDF',
          url: `/configuracion/productos/${savedProduct.id}/detalle?print=true`,
          descripcion: 'Ficha técnica oficial de especificaciones autogenerada por el sistema.',
          size: 150 * 1024 // 150 KB estimated size
        }

        // Save PDF link to product's documentos array
        await updateProducto(savedProduct.id, {
          documentos: [pdfDoc]
        })
      }

      qc.invalidateQueries({ queryKey: ['config_productos'] })
      showNotification(`Producto ${editingId ? 'actualizado' : 'creado'} exitosamente en el ERP.`)
      navigate(`/configuracion/productos/${savedProduct.id}/detalle`)
    } catch (err: any) {
      setError(getErrorMessage(err, 'Ocurrió un error al guardar el producto.'))
    }
  }

  const handlePriceChange = (index: number, value: number) => {
    const updatedPrices = [...formData.precios]
    updatedPrices[index] = value
    setFormData(prev => ({
      ...prev,
      precios: updatedPrices
    }))
  }

  const toggleTag = (tagId: string) => {
    const isSelected = formData.selectedTags.includes(tagId)
    const updated = isSelected
      ? formData.selectedTags.filter(t => t !== tagId)
      : [...formData.selectedTags, tagId]
    setFormData(prev => ({
      ...prev,
      selectedTags: updated
    }))
  }

  const handlePrintLabel = async (p: any) => {
    try {
      const taxRate = getAppliedTaxRate(p.extData)
      const p1Iva = (Number(p.extData.precios?.[0]) || Number(p.precioBase) || 0) * (1 + taxRate / 100)
      const formattedPrice = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', minimumFractionDigits: 0 }).format(p1Iva)

      const res = await fetch('http://localhost:8080/print', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          texto: `${p.nombre.substring(0, 25)}\nPrecio: ${formattedPrice}\nSKU: ${p.sku}\n`,
          barcode: p.codigoBarras || '',
          barcodeFormat: 'EAN13',
          anchoPapel: 58,
          cortarPapel: false
        })
      })
      if (!res.ok) throw new Error('Error en el agente de impresión')
      setSuccessMsg('Etiqueta enviada a la impresora')
      setTimeout(() => setSuccessMsg(null), 3000)
    } catch (err: any) {
      setError('No se pudo imprimir. Verifica que edatia-print-agent esté ejecutándose.')
      setTimeout(() => setError(null), 5000)
    }
  }

  return (
    <div className="w-full space-y-6">
      {successMsg && (
        <div className="fixed top-5 right-5 bg-emerald-600 text-white px-5 py-3 rounded-2xl shadow-xl z-50 flex items-center gap-2 font-bold animate-bounce text-sm">
          <CheckCircle2 size={18} /> {successMsg}
        </div>
      )}

      {error && (
        <div className="bg-rose-50 border border-rose-200 text-rose-800 p-4 rounded-2xl text-xs font-semibold flex items-start gap-2 w-full shadow-sm">
          <AlertTriangle size={16} className="text-rose-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold text-rose-950 mb-0.5">Error en la operación</p>
            <p>{error}</p>
          </div>
        </div>
      )}

      {viewMode === 'list' ? (
        <>
          {/* Header */}
          <div className="flex items-center justify-between flex-wrap gap-4 border-b border-slate-100 pb-4">
            <div>
              <div className="flex items-center gap-2 text-xs text-slate-400 mb-1">
                <span>Configuración</span>
                <span className="text-slate-300">/</span>
                <span>Productos</span>
                <span className="text-slate-300">/</span>
                <span className="text-slate-600 font-medium">Catálogo General</span>
              </div>
              <h1 className="text-2xl font-extrabold text-slate-800 flex items-center gap-2 tracking-tight">
                <Package size={24} className="text-indigo-600" />
                Configuración y Creación de Productos
              </h1>
              <p className="text-slate-500 text-xs mt-0.5">
                Módulo maestro para crear, editar, parametrizar y eliminar los productos del sistema ERP.
              </p>
            </div>

            <div className="flex items-center gap-2.5 flex-wrap">
              <button
                type="button"
                onClick={handleExportProductsExcel}
                className="flex items-center gap-2 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-bold shadow-md shadow-emerald-100 hover:shadow-lg transition-all active:scale-[0.98]"
                title={`Descarga los ${filteredProducts.length} productos en formato Excel (.csv compatible)`}
              >
                <Download size={16} />
                Descargar Excel Productos
                <span className="bg-emerald-700/80 text-emerald-100 text-xs px-2 py-0.5 rounded-full font-bold ml-0.5">
                  {filteredProducts.length}
                </span>
              </button>

              <button
                type="button"
                onClick={handleDownloadTemplate}
                className="flex items-center gap-2 px-4 py-2.5 bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200/80 rounded-xl text-sm font-bold shadow-sm hover:shadow transition-all active:scale-[0.98]"
                title="Descarga la plantilla vacía de Excel (.csv) con el formato y ejemplos listos para diligenciar"
              >
                <FileSpreadsheet size={16} className="text-emerald-600" />
                Plantilla Vacía
              </button>

              <button
                type="button"
                onClick={() => {
                  setImportResult(null)
                  setImportError(null)
                  setImportFileName('')
                  setImportPreviewRows([])
                  setShowImportModal(true)
                }}
                className="flex items-center gap-2 px-4 py-2.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-xl text-sm font-bold shadow-sm hover:shadow transition-all active:scale-[0.98]"
              >
                <Upload size={16} className="text-indigo-600" />
                Carga Masiva Excel
              </button>

              <button
                type="button"
                onClick={handleOpenNew}
                className="flex items-center gap-2 px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-bold shadow-md shadow-indigo-100 hover:shadow-lg active:scale-[0.98] transition-all"
              >
                <Plus size={16} />
                Nuevo Producto
              </button>
            </div>
          </div>

          {/* Quick Metrics & Storefront Status Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <button
              type="button"
              onClick={() => { setFilterWeb('all'); setFilterSinCosto(false) }}
              className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${filterWeb === 'all' && !filterSinCosto
                  ? 'bg-indigo-50/70 border-indigo-200 ring-2 ring-indigo-500/20 shadow-sm'
                  : 'bg-white border-slate-200/80 hover:bg-slate-50 shadow-xs'
                }`}
            >
              <div className="flex items-center justify-between mb-2">
                <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Total Productos</span>
                <div className="w-8 h-8 rounded-xl bg-indigo-100/70 text-indigo-700 flex items-center justify-center">
                  <Package size={16} />
                </div>
              </div>
              <div className="text-2xl font-black text-slate-800 tracking-tight">{products.length}</div>
              <p className="text-[11px] text-slate-400 mt-0.5">En el inventario del ERP</p>
            </button>

            <button
              type="button"
              onClick={() => setFilterWeb(prev => prev === 'published' ? 'all' : 'published')}
              className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${filterWeb === 'published'
                  ? 'bg-emerald-50/80 border-emerald-300 ring-2 ring-emerald-500/30 shadow-sm'
                  : 'bg-white border-slate-200/80 hover:bg-emerald-50/30 shadow-xs'
                }`}
            >
              <div className="flex items-center justify-between mb-2">
                <span className="text-[11px] font-bold text-emerald-800 uppercase tracking-wider flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                  Publicados en Tienda
                </span>
                <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
                  <Globe size={16} />
                </div>
              </div>
              <div className="text-2xl font-black text-emerald-700 tracking-tight">{publishedWebCount}</div>
              <p className="text-[11px] text-emerald-600/80 mt-0.5 font-medium">
                {filterWeb === 'published' ? 'Mostrando activos en Baby World' : 'Visibles en Baby World (Clic para filtrar)'}
              </p>
            </button>

            <button
              type="button"
              onClick={() => setFilterWeb(prev => prev === 'hidden' ? 'all' : 'hidden')}
              className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${filterWeb === 'hidden'
                  ? 'bg-slate-100 border-slate-400 ring-2 ring-slate-400/30 shadow-sm'
                  : 'bg-white border-slate-200/80 hover:bg-slate-50 shadow-xs'
                }`}
            >
              <div className="flex items-center justify-between mb-2">
                <span className="text-[11px] font-bold text-slate-600 uppercase tracking-wider">Solo Inventario (Ocultos)</span>
                <div className="w-8 h-8 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center">
                  <EyeOff size={16} />
                </div>
              </div>
              <div className="text-2xl font-black text-slate-700 tracking-tight">{hiddenWebCount}</div>
              <p className="text-[11px] text-slate-400 mt-0.5">
                {filterWeb === 'hidden' ? 'Mostrando solo inventario ERP' : 'Ocultos en tienda (Clic para filtrar)'}
              </p>
            </button>

            <button
              type="button"
              onClick={() => setFilterSinCosto(prev => !prev)}
              className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${filterSinCosto
                  ? 'bg-amber-50/80 border-amber-300 ring-2 ring-amber-500/30 shadow-sm'
                  : 'bg-white border-slate-200/80 hover:bg-amber-50/30 shadow-xs'
                }`}
            >
              <div className="flex items-center justify-between mb-2">
                <span className="text-[11px] font-bold text-amber-800 uppercase tracking-wider">Sin Costo Asignado</span>
                <div className="w-8 h-8 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center">
                  <AlertTriangle size={16} />
                </div>
              </div>
              <div className="text-2xl font-black text-amber-700 tracking-tight">{pendingCostCount}</div>
              <p className="text-[11px] text-amber-600/80 mt-0.5 font-medium">
                {filterSinCosto ? 'Mostrando sin costo' : 'Requieren costeo (Clic para filtrar)'}
              </p>
            </button>
          </div>

          {/* Advanced Filter Panel */}
          <div className="bg-white border border-slate-200/80 rounded-2xl shadow-sm p-5 space-y-4">
            <div className="flex items-center gap-2 text-xs font-extrabold text-slate-700 uppercase tracking-widest border-b border-slate-100 pb-2">
              <SlidersHorizontal size={14} className="text-indigo-600" />
              Panel de Filtros y Búsqueda Avanzada
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Código / SKU</label>
                <input
                  type="text"
                  value={filterSku}
                  onChange={e => setFilterSku(e.target.value)}
                  placeholder="Ej. P-001..."
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 focus:ring-2 focus:ring-indigo-100 focus:border-indigo-500 outline-none transition-all"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Referencia Fábrica</label>
                <input
                  type="text"
                  value={filterReferencia}
                  onChange={e => setFilterReferencia(e.target.value)}
                  placeholder="Buscar referencia..."
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 focus:ring-2 focus:ring-indigo-100 focus:border-indigo-500 outline-none transition-all"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Descripción / Nombre</label>
                <input
                  type="text"
                  value={filterNombre}
                  onChange={e => setFilterNombre(e.target.value)}
                  placeholder="Nombre del producto..."
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 focus:ring-2 focus:ring-indigo-100 focus:border-indigo-500 outline-none transition-all"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Estado</label>
                <select
                  value={filterActivo}
                  onChange={e => setFilterActivo(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 focus:ring-2 focus:ring-indigo-100 focus:border-indigo-500 outline-none transition-all cursor-pointer"
                >
                  <option value="true">Activos</option>
                  <option value="false">Inactivos</option>
                  <option value="all">Todos</option>
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Categoría</label>
                <select
                  value={filterCategoria}
                  onChange={e => {
                    setFilterCategoria(e.target.value)
                    setFilterSubcategoria('')
                  }}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 focus:ring-2 focus:ring-indigo-100 focus:border-indigo-500 outline-none transition-all cursor-pointer"
                >
                  <option value="">-- Todas las Categorías --</option>
                  {rootCategorias.map(c => <option key={c.id} value={c.id}>{c.nombre}</option>)}
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Subcategoría</label>
                <select
                  value={filterSubcategoria}
                  onChange={e => setFilterSubcategoria(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 focus:ring-2 focus:ring-indigo-100 focus:border-indigo-500 outline-none transition-all cursor-pointer"
                >
                  <option value="">-- Todas las Subcategorías --</option>
                  {filterAvailableSubcategories.map(sc => <option key={sc.id} value={sc.id}>{sc.nombre}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Grupo</label>
                <select
                  value={filterGrupo}
                  onChange={e => setFilterGrupo(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 focus:ring-2 focus:ring-indigo-100 focus:border-indigo-500 outline-none transition-all cursor-pointer"
                >
                  <option value="">-- Todos los Grupos --</option>
                  {grupos.map(g => <option key={g.id} value={g.id}>{g.nombre}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Subgrupo</label>
                <select
                  value={filterSubgrupo}
                  onChange={e => setFilterSubgrupo(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 focus:ring-2 focus:ring-indigo-100 focus:border-indigo-500 outline-none transition-all cursor-pointer"
                >
                  <option value="">-- Todos los Subgrupos --</option>
                  {subgrupos.map(sg => <option key={sg.id} value={sg.id}>{sg.nombre}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Marca</label>
                <select
                  value={filterMarca}
                  onChange={e => setFilterMarca(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 focus:ring-2 focus:ring-indigo-100 focus:border-indigo-500 outline-none transition-all cursor-pointer"
                >
                  <option value="">-- Todas las Marcas --</option>
                  {marcas.map(m => <option key={m.id} value={m.id}>{m.nombre}</option>)}
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Tienda Virtual</label>
                <select
                  value={filterWeb}
                  onChange={e => setFilterWeb(e.target.value as any)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 focus:ring-2 focus:ring-indigo-100 focus:border-indigo-500 outline-none transition-all cursor-pointer font-medium"
                >
                  <option value="all">🌐 Tienda: Todos ({products.length})</option>
                  <option value="published">✅ Publicados en Tienda ({publishedWebCount})</option>
                  <option value="hidden">⚪ No Publicados / Solo ERP ({hiddenWebCount})</option>
                </select>
              </div>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-slate-100 flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setFilterSinCosto(prev => !prev)}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 active:scale-95 ${filterSinCosto
                    ? 'bg-amber-500 text-white shadow-sm shadow-amber-500/30 ring-2 ring-amber-400'
                    : 'bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200/80'
                  }`}
                title="Filtrar productos creados al vuelo en el POS o sin costo asignado"
              >
                <AlertTriangle size={13} className={filterSinCosto ? 'text-white' : 'text-amber-600'} />
                <span>⚠️ Pendientes de Costo ({pendingCostCount})</span>
              </button>

              <button
                onClick={() => {
                  setFilterSku('')
                  setFilterReferencia('')
                  setFilterNombre('')
                  setFilterActivo('true')
                  setFilterCategoria('')
                  setFilterSubcategoria('')
                  setFilterGrupo('')
                  setFilterSubgrupo('')
                  setFilterMarca('')
                  setFilterClasificacion('')
                  setFilterSinCosto(false)
                  setFilterWeb('all')
                }}
                className="px-4 py-2 border border-slate-200 text-slate-500 hover:bg-slate-50 rounded-xl text-xs font-semibold transition-all active:scale-[0.98]"
              >
                Limpiar Filtros
              </button>
            </div>
          </div>

          {/* Table Listing */}
          <div className="bg-white border border-slate-200/80 rounded-2xl shadow-sm overflow-hidden">
            <div className="overflow-x-auto custom-scrollbar">
              <table className="w-full text-left border-collapse min-w-[850px]">
                <thead>
                  <tr className="bg-slate-50/75 border-b border-slate-100">
                    <th className="p-4 text-xs font-bold text-slate-500 uppercase tracking-wider w-24">Acciones</th>
                    <th className="p-4 text-xs font-bold text-slate-500 uppercase tracking-wider">Código (SKU)</th>
                    <th className="p-4 text-xs font-bold text-slate-500 uppercase tracking-wider">Descripción</th>
                    <th className="p-4 text-xs font-bold text-slate-500 uppercase tracking-wider text-right">Precio 1 + Imp.</th>
                    <th className="p-4 text-xs font-bold text-slate-500 uppercase tracking-wider">Tipo</th>
                    <th className="p-4 text-xs font-bold text-slate-500 uppercase tracking-wider text-right">Costo Último</th>
                    <th className="p-4 text-xs font-bold text-slate-500 uppercase tracking-wider">Categoría</th>
                    <th className="p-4 text-xs font-bold text-slate-500 uppercase tracking-wider text-center">Tienda Web</th>
                    <th className="p-4 text-xs font-bold text-slate-500 uppercase tracking-wider text-center">Estado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {isLoading ? (
                    <tr>
                      <td colSpan={9} className="p-8 text-center text-slate-400 italic">
                        Cargando catálogo de productos...
                      </td>
                    </tr>
                  ) : filteredProducts.length > 0 ? (
                    filteredProducts.map(p => {
                      const taxRate = getAppliedTaxRate(p.extData)
                      const p1 = Number(p.extData.precios?.[0]) || Number(p.precioBase) || 0
                      const p1Iva = p1 * (1 + taxRate / 100)

                      const rawCatObj = catData.find((c: any) => c.id === (p.categoriaId || Number(p.extData?.subcategoriaId || p.extData?.categoriaId)))
                      const catName = rawCatObj
                        ? (rawCatObj.parent ? `${rawCatObj.parent.nombre} > ${rawCatObj.nombre}` : rawCatObj.nombre)
                        : (p.categoria?.parent ? `${p.categoria.parent.nombre} > ${p.categoria.nombre}` : (p.categoria?.nombre || '—'))
                      const costVal = Number(p.extData.costoUltimo) || Number(p.costoPromedio) || Number(p.extData.costo) || 0

                      return (
                        <tr key={p.id} className="hover:bg-slate-50/50 transition-colors">
                          <td className="p-4">
                            <div className="flex items-center gap-1">
                              <button
                                onClick={() => navigate(`/configuracion/productos/${p.id}/detalle`)}
                                className="p-1.5 text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 rounded-lg transition-all"
                                title="Ver detalle del producto"
                              >
                                <Eye size={15} />
                              </button>
                              <button
                                onClick={() => handleOpenEdit(p)}
                                className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-all"
                                title="Editar ficha técnica completa"
                              >
                                <Edit3 size={15} />
                              </button>
                              <button
                                onClick={() => handleDeleteProduct(p)}
                                className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-all"
                                title="Eliminar producto"
                              >
                                <Trash2 size={15} />
                              </button>
                            </div>
                          </td>
                          <td className="p-4 font-mono font-bold text-slate-700">{p.sku}</td>
                          <td className="p-4">
                            <div className="flex items-center gap-3">
                              {p.imagen && (
                                <a
                                  href={getMediaUrl(p.imagen)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="w-8 h-8 rounded-lg bg-slate-100 border border-slate-200 overflow-hidden shrink-0 flex items-center justify-center hover:opacity-80 transition-opacity cursor-pointer"
                                  title="Ver imagen completa"
                                >
                                  <img src={getMediaUrl(p.imagen)} alt={p.nombre} className="w-full h-full object-cover" />
                                </a>
                              )}
                              <div>
                                <div className="font-bold text-slate-800">{p.nombre}</div>
                                {p.referencia && <div className="text-[10px] text-slate-400">Ref: {p.referencia}</div>}
                              </div>
                            </div>
                          </td>
                          <td className="p-4 text-right font-mono font-semibold text-slate-700">
                            ${p1Iva.toLocaleString('es-CO', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}
                          </td>
                          <td className="p-4 text-slate-600 font-medium">{p.extData.tipoProducto || 'Inventario'}</td>
                          <td className="p-4 text-right font-mono text-slate-600">
                            {costVal === 0 ? (
                              <div className="flex flex-col items-end">
                                <span className="text-slate-400 font-mono">$0</span>
                                <span className="text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200">
                                  ⚠️ Sin costo
                                </span>
                              </div>
                            ) : (
                              `$${costVal.toLocaleString('es-CO', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`
                            )}
                          </td>
                          <td className="p-4 font-medium text-slate-600">{catName}</td>
                          <td className="p-4 text-center">
                            <button
                              type="button"
                              onClick={() => handleToggleWeb(p)}
                              disabled={togglingWebId === p.id}
                              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold tracking-wide transition-all shadow-xs active:scale-95 cursor-pointer ${p.publicadoWeb
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 hover:border-emerald-300'
                                  : 'bg-slate-100 text-slate-500 border border-slate-200 hover:bg-slate-200 hover:text-slate-700'
                                }`}
                              title={
                                p.publicadoWeb
                                  ? 'Publicado en la tienda virtual de Baby World. Haz clic para ocultarlo y dejarlo solo en inventario.'
                                  : 'Oculto en la tienda virtual (solo inventario ERP). Haz clic para publicarlo en Baby World.'
                              }
                            >
                              {togglingWebId === p.id ? (
                                <Loader2 size={13} className="animate-spin text-indigo-600" />
                              ) : p.publicadoWeb ? (
                                <Globe size={13} className="text-emerald-600 shrink-0" />
                              ) : (
                                <EyeOff size={13} className="text-slate-400 shrink-0" />
                              )}
                              <span>{p.publicadoWeb ? 'Publicado' : 'No publicado'}</span>
                            </button>
                          </td>
                          <td className="p-4 text-center">
                            <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold tracking-wide uppercase ${p.activo
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-100'
                                : 'bg-rose-50 text-rose-700 border border-rose-100'
                              }`}>
                              {p.activo ? 'Activo' : 'Inactivo'}
                            </span>
                          </td>
                        </tr>
                      )
                    })
                  ) : (
                    <tr>
                      <td colSpan={9} className="p-8 text-center text-slate-400 italic">
                        No se encontraron productos registrados con los criterios seleccionados.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : (
        <>
          {/* Form Header */}
          <div className="flex items-center justify-between flex-wrap gap-4 border-b border-slate-100 pb-4">
            <div className="flex items-center gap-3">
              <button
                onClick={() => setViewMode('list')}
                className="p-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-500 hover:text-slate-700 rounded-xl transition-all shadow-sm"
              >
                <ArrowLeft size={16} />
              </button>
              <div>
                <div className="flex items-center gap-2 text-xs text-slate-400 mb-1">
                  <span>Productos</span>
                  <span className="text-slate-300">/</span>
                  <span className="text-slate-500 cursor-pointer hover:text-indigo-600" onClick={() => setViewMode('list')}>Administración</span>
                  <span className="text-slate-300">/</span>
                  <span className="text-slate-600 font-medium">{editingId ? 'Editar Producto' : 'Crear Producto'}</span>
                </div>
                <h1 className="text-2xl font-extrabold text-slate-800 flex items-center gap-2 tracking-tight">
                  <SlidersHorizontal size={22} className="text-indigo-600" />
                  {editingId ? `Ficha Técnica: ${formData.nombre}` : 'Nuevo Registro de Producto'}
                </h1>
                <p className="text-slate-500 text-xs mt-0.5">
                  Completa la parametrización técnica, clasificación tributaria, costos y matriz de precios.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setViewMode('list')}
                className="px-5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-sm font-bold active:scale-[0.98] transition-all"
              >
                Cancelar
              </button>
              <button
                onClick={handleSave}
                className="flex items-center gap-2 px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-bold shadow-md shadow-indigo-100 hover:shadow-lg active:scale-[0.98] transition-all"
              >
                <Save size={16} />
                Guardar Producto
              </button>
            </div>
          </div>

          {/* Form */}
          <form onSubmit={handleSave} className="space-y-6 w-full">

            {/* SECTION 1: INFORMACION GENERAL */}
            <div className="bg-white border border-slate-200/85 rounded-2xl shadow-sm p-6 space-y-4">
              <h2 className="text-sm font-extrabold text-slate-800 uppercase tracking-widest flex items-center gap-2 border-b border-slate-100 pb-3">
                <Info size={16} className="text-indigo-600" />
                1. Información General del Producto
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                <div className="md:col-span-3">
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1.5">Código Único (SKU) *</label>
                  <input
                    type="text"
                    required
                    value={formData.sku}
                    onChange={e => setFormData(prev => ({ ...prev, sku: e.target.value }))}
                    placeholder="Ej. REF-ORO-A1"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-500 transition-all"
                  />
                  {formData.sku && (
                    <div className="mt-2.5">
                      <BarcodeSVG value={formData.sku} />
                    </div>
                  )}
                </div>
                <div className="md:col-span-3">
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1.5">Ref. Fábrica / Catálogo</label>
                  <input
                    type="text"
                    value={formData.referencia}
                    onChange={e => setFormData(prev => ({ ...prev, referencia: e.target.value }))}
                    placeholder="Código de fábrica"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-500 transition-all"
                  />
                </div>
                <div className="md:col-span-4">
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1.5">Descripción / Nombre del Producto *</label>
                  <input
                    type="text"
                    required
                    value={formData.nombre}
                    onChange={e => setFormData(prev => ({ ...prev, nombre: e.target.value }))}
                    placeholder="Ej. Anillo Solitario Oro Amarillo 18k"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-500 transition-all"
                  />
                </div>
                <div className="md:col-span-2 flex items-end">
                  <label className="flex items-center gap-2 p-2 bg-slate-50 rounded-xl border border-slate-200 w-full cursor-pointer hover:bg-slate-100/50 transition-all h-[34px]">
                    <input
                      type="checkbox"
                      checked={formData.activo}
                      onChange={e => setFormData(prev => ({ ...prev, activo: e.target.checked }))}
                      className="rounded text-indigo-600 focus:ring-indigo-500 h-4 w-4"
                    />
                    <span className="text-xs font-bold text-slate-700">Activo</span>
                  </label>
                </div>

                <div className="md:col-span-4">
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1.5">Descripción Comercial / Alterna</label>
                  <input
                    type="text"
                    value={formData.descripcionAlterna}
                    onChange={e => setFormData(prev => ({ ...prev, descripcionAlterna: e.target.value }))}
                    placeholder="Nombre corto o comercial de visualización"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-500 transition-all"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1.5">Comisión Fija ($)</label>
                  <input
                    type="text"
                    value={formatCOP(formData.comisionValor)}
                    onChange={e => setFormData(prev => ({ ...prev, comisionValor: parseCOP(e.target.value) }))}
                    placeholder="0"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-500 transition-all font-mono"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1.5">Comisión (%)</label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={formData.comisionPct || ''}
                    onChange={e => setFormData(prev => ({ ...prev, comisionPct: Number(e.target.value) }))}
                    placeholder="0%"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-500 transition-all"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1.5">Ubicación Bodega 1</label>
                  <input
                    type="text"
                    value={formData.ubicacion1}
                    onChange={e => setFormData(prev => ({ ...prev, ubicacion1: e.target.value }))}
                    placeholder="Ej. Vitrina A1"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-500 transition-all"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1.5">Ubicación Bodega 2</label>
                  <input
                    type="text"
                    value={formData.ubicacion2}
                    onChange={e => setFormData(prev => ({ ...prev, ubicacion2: e.target.value }))}
                    placeholder="Ej. Cajón B2"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-500 transition-all"
                  />
                </div>
              </div>
            </div>

            {/* SECTION 2: CUBICAJE Y DIMENSIONES */}
            <div className="bg-white border border-slate-200/85 rounded-2xl shadow-sm p-6 space-y-4">
              <h2 className="text-sm font-extrabold text-slate-800 uppercase tracking-widest flex items-center gap-2 border-b border-slate-100 pb-3">
                <Scale size={16} className="text-indigo-600" />
                2. Cubicaje, Dimensión y Presentaciones
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-4">
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1.5">Presentación</label>
                  <input
                    type="text"
                    value={formData.presentacion}
                    onChange={e => setFormData(prev => ({ ...prev, presentacion: e.target.value }))}
                    placeholder="Ej. Caja, Bolsa, Estuche"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-500 transition-all"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1.5">Peso Unidad (g / kg)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={formData.pesoUnidad || ''}
                    onChange={e => setFormData(prev => ({ ...prev, pesoUnidad: Number(e.target.value) }))}
                    placeholder="0"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-500 transition-all"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1.5">Paca (Embalaje)</label>
                  <input
                    type="text"
                    value={formData.paca}
                    onChange={e => setFormData(prev => ({ ...prev, paca: e.target.value }))}
                    placeholder="Ej. Master Carton"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-500 transition-all"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1.5">Cantidad x Paca</label>
                  <input
                    type="number"
                    min="0"
                    value={formData.pacaCantidad || ''}
                    onChange={e => setFormData(prev => ({ ...prev, pacaCantidad: Number(e.target.value) }))}
                    placeholder="0"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-500 transition-all"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1.5">Múltiplo de Venta</label>
                  <input
                    type="number"
                    min="1"
                    value={formData.multiploVenta || ''}
                    onChange={e => setFormData(prev => ({ ...prev, multiploVenta: Number(e.target.value) }))}
                    placeholder="1"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-500 transition-all"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1.5">Paca Alto (cm)</label>
                  <input
                    type="number"
                    min="0"
                    value={formData.pacaAlto || ''}
                    onChange={e => setFormData(prev => ({ ...prev, pacaAlto: Number(e.target.value) }))}
                    placeholder="0"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-500 transition-all"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1.5">Paca Ancho (cm)</label>
                  <input
                    type="number"
                    min="0"
                    value={formData.pacaAncho || ''}
                    onChange={e => setFormData(prev => ({ ...prev, pacaAncho: Number(e.target.value) }))}
                    placeholder="0"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-500 transition-all"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1.5">Paca Profundidad (cm)</label>
                  <input
                    type="number"
                    min="0"
                    value={formData.pacaProfundidad || ''}
                    onChange={e => setFormData(prev => ({ ...prev, pacaProfundidad: Number(e.target.value) }))}
                    placeholder="0"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-500 transition-all"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1.5">Volumen / Cubicaje (m³)</label>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      disabled
                      value={formData.cubicaje || 0}
                      className="w-full px-3 py-2 bg-slate-100 border border-slate-200 rounded-xl text-xs font-mono font-bold text-slate-500 outline-none"
                    />
                    <span className="text-xs text-slate-400 font-bold shrink-0">m³</span>
                  </div>
                </div>
              </div>
            </div>

            {/* SECTION 3: CARACTERISTICAS CHECKBOXES */}
            <div className="bg-white border border-slate-200/85 rounded-2xl shadow-sm p-6 space-y-4">
              <h2 className="text-sm font-extrabold text-slate-800 uppercase tracking-widest flex items-center gap-2 border-b border-slate-100 pb-3">
                <SlidersHorizontal size={16} className="text-indigo-600" />
                3. Características Especiales (Checkboxes)
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
                {[
                  { key: 'esRegalo', label: 'Es Regalo', desc: 'Artículo de obsequio' },
                  { key: 'esKit', label: 'Es Kit / Combo', desc: 'Agrupa productos' },
                  { key: 'esLote', label: 'Maneja Lote', desc: 'Control de trazabilidad' },
                  { key: 'esImportado', label: 'Es Importado', desc: 'Código arancelario' },
                  { key: 'esDescargable', label: 'Es Descargable', desc: 'Servicio digital' },
                  { key: 'bolsaP', label: 'Bolsa Plast.', desc: 'Impuesto de bolsa' },
                  { key: 'aplicaSerial', label: 'Aplica Serial', desc: 'Control de seriales' },
                  { key: 'esFacturable', label: 'Facturable', desc: 'Venta comercial' },
                  { key: 'esAjustable', label: 'Ajustable', desc: 'Permite ajuste stock' },
                  { key: 'receta', label: 'Maneja Receta', desc: 'Materia prima / BOP' },
                  { key: 'publicadoWeb', label: '🌐 Tienda Virtual', desc: 'Visible en catálogo web' },
                ].map(item => (
                  <label key={item.key} className="flex flex-col p-3 bg-slate-50 border border-slate-200/60 rounded-xl cursor-pointer hover:bg-slate-100/50 transition-all">
                    <div className="flex items-center gap-2 mb-1">
                      <input
                        type="checkbox"
                        checked={(formData as any)[item.key]}
                        onChange={e => setFormData(prev => ({ ...prev, [item.key]: e.target.checked }))}
                        className="rounded text-indigo-600 focus:ring-indigo-500 h-4 w-4"
                      />
                      <span className="text-xs font-bold text-slate-800">{item.label}</span>
                    </div>
                    <span className="text-[9px] text-slate-400 font-medium ml-6">{item.desc}</span>
                  </label>
                ))}
              </div>
            </div>

            {/* SECTION 4: CATEGORIZACION Y MAESTROS */}
            <div className="bg-white border border-slate-200/85 rounded-2xl shadow-sm p-6 space-y-4">
              <h2 className="text-sm font-extrabold text-slate-800 uppercase tracking-widest flex items-center gap-2 border-b border-slate-100 pb-3">
                <Layers size={16} className="text-indigo-600" />
                4. Categorización desde Maestros Paramétricos
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1.5">Categoría Comercial (Raíz)</label>
                  <select
                    value={formData.categoriaId}
                    onChange={e => setFormData(prev => ({ ...prev, categoriaId: e.target.value, subcategoriaId: '' }))}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-500 transition-all cursor-pointer"
                  >
                    <option value="">-- Seleccionar Categoría --</option>
                    {rootCategorias.filter(c => c.activo).map(c => (
                      <option key={c.id} value={c.id}>{c.nombre}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1.5 flex items-center justify-between">
                    <span>Subcategoría Comercial</span>
                    {availableSubcategories.length === 0 && formData.categoriaId && (
                      <span className="text-[9px] text-slate-400 font-normal lowercase">(sin subcategorías)</span>
                    )}
                  </label>
                  <select
                    value={formData.subcategoriaId}
                    onChange={e => setFormData(prev => ({ ...prev, subcategoriaId: e.target.value }))}
                    disabled={!formData.categoriaId || availableSubcategories.length === 0}
                    className={`w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-500 transition-all cursor-pointer ${(!formData.categoriaId || availableSubcategories.length === 0) ? 'opacity-60 cursor-not-allowed' : ''
                      }`}
                  >
                    <option value="">-- Seleccionar Subcategoría --</option>
                    {availableSubcategories.filter(sc => sc.activo).map(sc => (
                      <option key={sc.id} value={sc.id}>{sc.nombre}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1.5">Marca Maestro</label>
                  <select
                    value={formData.marcaId}
                    onChange={e => setFormData(prev => ({ ...prev, marcaId: e.target.value }))}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-500 transition-all cursor-pointer"
                  >
                    <option value="">-- Seleccionar Marca --</option>
                    {marcas.filter(m => m.activo).map(m => (
                      <option key={m.id} value={m.id}>{m.nombre}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1.5 flex items-center justify-between">
                    <span>Unidad de Medida y Cantidad</span>
                    {formData.unidadMedidaId && formData.valorMedida && Number(formData.valorMedida) > 0 && (
                      <span className="text-[10px] font-extrabold text-indigo-600 bg-indigo-50 px-1.5 py-0.5 rounded-md">
                        {formData.valorMedida} {unidades.find(u => String(u.id) === String(formData.unidadMedidaId))?.extra || ''}
                      </span>
                    )}
                  </label>
                  <div className="flex items-center gap-2">
                    <select
                      value={formData.unidadMedidaId}
                      onChange={e => setFormData(prev => ({ ...prev, unidadMedidaId: e.target.value }))}
                      className="flex-1 min-w-0 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-500 transition-all cursor-pointer"
                    >
                      <option value="">-- Seleccionar Unidad --</option>
                      {unidades.filter(u => u.activo).map(u => (
                        <option key={u.id} value={u.id}>{u.nombre} ({u.extra || 'und'})</option>
                      ))}
                    </select>
                    <div className="relative w-28 shrink-0">
                      <input
                        type="number"
                        step="any"
                        min="0"
                        placeholder="Ej: 100"
                        title="Valor numérico de la medida (Ej: 100 para 100 ML)"
                        value={formData.valorMedida}
                        onChange={e => setFormData(prev => ({ ...prev, valorMedida: e.target.value }))}
                        className="w-full pl-2.5 pr-9 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 placeholder:text-slate-400 outline-none focus:bg-white focus:ring-2 focus:ring-indigo-100 focus:border-indigo-500 transition-all"
                      />
                      <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-bold text-slate-400 uppercase pointer-events-none">
                        {unidades.find(u => String(u.id) === String(formData.unidadMedidaId))?.extra || '—'}
                      </span>
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1.5">Grupo Contable (PUC)</label>
                  <select
                    value={formData.grupoId}
                    onChange={e => setFormData(prev => ({ ...prev, grupoId: e.target.value, subgrupoId: '' }))}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-500 transition-all cursor-pointer"
                  >
                    <option value="">-- Seleccionar Grupo Contable --</option>
                    {grupos.filter(g => g.activo).map(g => (
                      <option key={g.id} value={g.id}>{g.nombre}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1.5">Subgrupo Contable</label>
                  <select
                    value={formData.subgrupoId}
                    onChange={e => setFormData(prev => ({ ...prev, subgrupoId: e.target.value }))}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-500 transition-all cursor-pointer"
                  >
                    <option value="">-- Seleccionar Subgrupo Contable --</option>
                    {availableSubgroups.filter(sg => sg.activo).map(sg => (
                      <option key={sg.id} value={sg.id}>{sg.nombre}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1.5">Clasificación Contable (PUC)</label>
                  <select
                    value={formData.clasificacionId}
                    onChange={e => setFormData(prev => ({ ...prev, clasificacionId: e.target.value }))}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-500 transition-all cursor-pointer font-mono"
                  >
                    <option value="">-- Seleccionar Cuenta --</option>
                    {clasificaciones.filter(cl => cl.activo).map(cl => (
                      <option key={cl.id} value={cl.id}>{cl.extra || ''} - {cl.nombre}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1.5">Tipo de Producto</label>
                  <select
                    value={formData.tipoProducto}
                    onChange={e => setFormData(prev => ({ ...prev, tipoProducto: e.target.value }))}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-500 transition-all cursor-pointer"
                  >
                    <option value="Inventario">Inventario (Físico)</option>
                    <option value="Servicio">Servicio / Mano de Obra</option>
                    <option value="Activo Fijo">Activo Fijo</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1.5">Color Maestro</label>
                  <select
                    value={formData.colorId}
                    onChange={e => setFormData(prev => ({ ...prev, colorId: e.target.value }))}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-500 transition-all cursor-pointer"
                  >
                    <option value="">-- Seleccionar Color --</option>
                    {colores.filter(c => c.activo).map(c => (
                      <option key={c.id} value={c.id}>{c.nombre}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1.5">Grupo Producto ERP</label>
                  <input
                    type="text"
                    value={formData.productoGrupo}
                    onChange={e => setFormData(prev => ({ ...prev, productoGrupo: e.target.value }))}
                    placeholder="Grupo comercial ERP"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1.5">Centro de Costo</label>
                  <input
                    type="text"
                    value={formData.centroCosto}
                    onChange={e => setFormData(prev => ({ ...prev, centroCosto: e.target.value }))}
                    placeholder="Ej. CC-VENTAS"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 outline-none"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1.5">¿Aplica Talla?</label>
                    <select
                      value={formData.aplicaTalla}
                      onChange={e => setFormData(prev => ({ ...prev, aplicaTalla: e.target.value }))}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 outline-none"
                    >
                      <option value="No">No</option>
                      <option value="Si">Sí (Configurable)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1.5">¿Aplica Color?</label>
                    <select
                      value={formData.aplicaColor}
                      onChange={e => setFormData(prev => ({ ...prev, aplicaColor: e.target.value }))}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 outline-none"
                    >
                      <option value="No">No</option>
                      <option value="Si">Sí (Configurable)</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Tags Selector */}
              <div className="pt-2">
                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-2">Etiquetas / Tags de Clasificación</label>
                <div className="flex flex-wrap gap-2">
                  {tags.map(t => {
                    const isSelected = formData.selectedTags.includes(t.id)
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => toggleTag(t.id)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all ${isSelected
                            ? 'bg-indigo-50 border-indigo-200 text-indigo-700 shadow-sm'
                            : 'bg-slate-50 border-slate-200 text-slate-500 hover:bg-slate-100'
                          }`}
                      >
                        {t.nombre}
                      </button>
                    )
                  })}
                  {tags.length === 0 && (
                    <span className="text-xs text-slate-400 italic">No hay etiquetas creadas en Maestros.</span>
                  )}
                </div>
              </div>
            </div>

            {/* SECTION 5: COSTOS Y PROMOCION */}
            <div className="bg-white border border-slate-200/85 rounded-2xl shadow-sm p-6 space-y-4">
              <h2 className="text-sm font-extrabold text-slate-800 uppercase tracking-widest flex items-center gap-2 border-b border-slate-100 pb-3">
                <Percent size={16} className="text-indigo-600" />
                5. Costos y Campañas de Promoción
              </h2>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                {/* Costos col */}
                <div className="md:col-span-6 grid grid-cols-2 gap-4 border-r border-slate-100 pr-4">
                  <div className="col-span-2 text-xs font-extrabold text-slate-700 uppercase tracking-wider mb-0.5">Estructura de Costos ($)</div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1.5">Costo Unitario Base</label>
                    <input
                      type="text"
                      value={formatCOP(formData.costo)}
                      onChange={e => setFormData(prev => ({ ...prev, costo: parseCOP(e.target.value) }))}
                      placeholder="0"
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-500 transition-all font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1.5">Costo IVA Integrado</label>
                    <input
                      type="text"
                      value={formatCOP(formData.costoI)}
                      onChange={e => setFormData(prev => ({ ...prev, costoI: parseCOP(e.target.value) }))}
                      placeholder="0"
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-500 transition-all font-mono"
                    />
                  </div>

                  <div className="col-span-2 space-y-1">
                    <div className="flex items-center justify-between">
                      <label className="block text-[9px] font-extrabold text-slate-500 uppercase tracking-wider">
                        Impuestos Aplicados al Costo (Compras / Factura Proveedor)
                      </label>
                      <button
                        type="button"
                        onClick={() => navigate('/configuracion/impuestos')}
                        className="text-[9px] font-bold text-indigo-600 hover:underline"
                      >
                        Gestionar en Configuración Contable
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1.5 mt-0.5">
                      {systemTaxes.filter(t => (t.tipo === 'IVA' || t.tipo === 'CONSUMO') && (t.activo !== false && t.estado !== 'INACTIVO')).map(tax => {
                        const isChecked = isTaxSelected(tax.id, costTaxIds)
                        const sId = String(tax.id)
                        return (
                          <button
                            key={tax.id}
                            type="button"
                            onClick={() => {
                              const updated = isChecked
                                ? costTaxIds.filter(id => id !== sId && id !== tax.nombre)
                                : [...costTaxIds, sId]
                              setCostTaxIds(updated)
                            }}
                            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-[10px] font-bold transition-all ${isChecked
                                ? 'bg-indigo-50 border-indigo-200 text-indigo-700 shadow-sm'
                                : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100/60'
                              }`}
                          >
                            <input
                              type="checkbox"
                              checked={isChecked}
                              readOnly
                              className="rounded text-indigo-600 focus:ring-indigo-500 h-3 w-3 pointer-events-none"
                            />
                            {tax.nombre} ({tax.tarifa || tax.porcentaje}%)
                          </button>
                        )
                      })}
                      {systemTaxes.filter(t => (t.tipo === 'IVA' || t.tipo === 'CONSUMO') && (t.activo !== false && t.estado !== 'INACTIVO')).length === 0 && (
                        <div className="text-[10px] text-amber-700 bg-amber-50 px-3 py-2 rounded-xl border border-amber-200 flex items-center justify-between w-full">
                          <span>No hay impuestos de IVA o Consumo creados en Configuración Contable.</span>
                          <button
                            type="button"
                            onClick={() => navigate('/configuracion/impuestos')}
                            className="font-bold underline text-indigo-600 ml-2"
                          >
                            Crear Impuestos
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1.5">Costo Promedio (CPP)</label>
                    <input
                      type="text"
                      value={formatCOP(formData.costoPromedio)}
                      onChange={e => setFormData(prev => ({ ...prev, costoPromedio: parseCOP(e.target.value) }))}
                      placeholder="0"
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-500 transition-all font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1.5">Costo Última Compra</label>
                    <input
                      type="text"
                      value={formatCOP(formData.costoUltimo)}
                      onChange={e => setFormData(prev => ({ ...prev, costoUltimo: parseCOP(e.target.value) }))}
                      placeholder="0"
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-500 transition-all font-mono"
                    />
                  </div>
                </div>

                {/* Promoción col */}
                <div className="md:col-span-6 space-y-3 pl-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold text-slate-700 uppercase tracking-wider">Ajustes de Campañas / Ofertas</span>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={formData.promocionActiva}
                        onChange={e => setFormData(prev => ({ ...prev, promocionActiva: e.target.checked }))}
                        className="rounded text-indigo-600 h-3.5 w-3.5"
                      />
                      <span className="text-[10px] font-extrabold text-indigo-600 uppercase">Activar Promoción</span>
                    </label>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1.5">Descuento (%)</label>
                      <input
                        type="number"
                        disabled={!formData.promocionActiva}
                        value={formData.promocionDescuentoPct || ''}
                        onChange={e => setFormData(prev => ({ ...prev, promocionDescuentoPct: Number(e.target.value) }))}
                        placeholder="0%"
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 outline-none disabled:opacity-50"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1.5">Descuento ($ Valor)</label>
                      <input
                        type="number"
                        disabled={!formData.promocionActiva}
                        value={formData.promocionDescuentoValor || ''}
                        onChange={e => setFormData(prev => ({ ...prev, promocionDescuentoValor: Number(e.target.value) }))}
                        placeholder="0"
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 outline-none disabled:opacity-50"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1.5">Fecha Límite Campaña</label>
                      <input
                        type="date"
                        disabled={!formData.promocionActiva}
                        value={formData.promocionFechaLimite}
                        onChange={e => setFormData(prev => ({ ...prev, promocionFechaLimite: e.target.value }))}
                        className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 outline-none disabled:opacity-50 cursor-pointer"
                      />
                    </div>
                    <div className="flex items-end">
                      <label className={`flex items-center gap-2 p-2 bg-slate-50 rounded-xl border border-slate-200 w-full cursor-pointer hover:bg-slate-100/50 transition-all h-[34px] ${!formData.promocionActiva && 'opacity-50 pointer-events-none'}`}>
                        <input
                          type="checkbox"
                          disabled={!formData.promocionActiva}
                          checked={formData.noAutoAddPos}
                          onChange={e => setFormData(prev => ({ ...prev, noAutoAddPos: e.target.checked }))}
                          className="rounded text-indigo-600 h-4 w-4"
                        />
                        <span className="text-[10px] font-bold text-slate-700">No Auto-Add POS</span>
                      </label>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* SECTION 6: IMPUESTOS Y MATRIZ DE PRECIOS DE VENTA */}
            <div className="bg-white border border-slate-200/85 rounded-2xl shadow-sm p-6 space-y-6">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div>
                  <h2 className="text-sm font-extrabold text-slate-800 uppercase tracking-widest flex items-center gap-2">
                    <Tag size={16} className="text-indigo-600" />
                    6. Impuestos y Niveles de Precios de Venta
                  </h2>
                  <p className="text-[10px] text-slate-400 font-medium mt-0.5">
                    Configure la estructura tributaria de salida y los niveles de precio al público y por mayor
                  </p>
                </div>
                <span className="text-[10px] font-extrabold text-indigo-600 bg-indigo-50 px-3 py-1 rounded-full border border-indigo-100 flex items-center gap-1.5 shadow-sm">
                  <Percent size={12} /> IVA Venta Aplicado: {getAppliedTaxRate(formData)}%
                </span>
              </div>

              {/* Controles de IVA e Impuestos */}
              <div className="bg-slate-50/50 border border-slate-200/60 p-5 rounded-2xl grid grid-cols-1 md:grid-cols-12 gap-6">

                {/* Column 1: Checkboxes de Control */}
                <div className="md:col-span-4 space-y-3">
                  <span className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider">Control Tributario de Venta</span>

                  <label className={`flex items-center gap-3 p-3 bg-white border border-slate-200 rounded-xl transition-all shadow-sm ${formData.productoExentoIva ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer hover:bg-slate-50'
                    }`}>
                    <input
                      type="checkbox"
                      disabled={formData.productoExentoIva}
                      checked={formData.liquidarIva && !formData.productoExentoIva}
                      onChange={e => setFormData(prev => ({ ...prev, liquidarIva: e.target.checked }))}
                      className="rounded text-indigo-600 focus:ring-indigo-500 h-4 w-4 disabled:opacity-50"
                    />
                    <div className="leading-tight">
                      <p className="text-xs font-bold text-slate-700">Liquidar impuestos seleccionados</p>
                      <p className="text-[9px] text-slate-400">Aplica las tarifas de los impuestos marcados a la facturación</p>
                    </div>
                  </label>

                  <label className="flex items-center gap-3 p-3 bg-white border border-slate-200 rounded-xl cursor-pointer hover:bg-slate-50 transition-all shadow-sm">
                    <input
                      type="checkbox"
                      checked={formData.productoExentoIva}
                      onChange={e => setFormData(prev => ({
                        ...prev,
                        productoExentoIva: e.target.checked,
                        liquidarIva: e.target.checked ? false : prev.liquidarIva
                      }))}
                      className="rounded text-indigo-600 focus:ring-indigo-500 h-4 w-4"
                    />
                    <div className="leading-tight">
                      <p className="text-xs font-bold text-slate-700">Producto exento de impuestos</p>
                      <p className="text-[9px] text-slate-400">El producto no está gravado con IVA en venta (Tarifa 0%)</p>
                    </div>
                  </label>
                </div>

                {/* Column 2: Checklist de Impuestos del Sistema */}
                <div className="md:col-span-8 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                      Impuestos Aplicables a la Venta (Configuración Contable)
                    </span>
                    <button
                      type="button"
                      onClick={() => navigate('/configuracion/impuestos')}
                      className="text-[9px] font-bold text-indigo-600 hover:underline"
                    >
                      Ver Catálogo de Impuestos
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {systemTaxes.filter(t => (t.tipo === 'IVA' || t.tipo === 'CONSUMO') && (t.activo !== false && t.estado !== 'INACTIVO')).map(tax => {
                      const isChecked = isTaxSelected(tax.id, formData.appliedTaxIds)
                      const isExempt = formData.productoExentoIva
                      const isNotLiquidated = !formData.liquidarIva
                      const displayRate = isExempt || isNotLiquidated ? 0 : (tax.tarifa || tax.porcentaje)
                      const sId = String(tax.id)

                      return (
                        <label
                          key={tax.id}
                          className={`flex items-center gap-2.5 p-3 rounded-xl border transition-all bg-white shadow-sm ${isExempt
                              ? 'opacity-40 cursor-not-allowed border-slate-100'
                              : isChecked
                                ? 'border-indigo-300 bg-indigo-50/30 cursor-pointer hover:bg-indigo-50/50'
                                : 'border-slate-200 cursor-pointer hover:bg-slate-50'
                            }`}
                        >
                          <input
                            type="checkbox"
                            disabled={isExempt}
                            checked={isChecked && !isExempt}
                            onChange={() => {
                              const currentTaxes = Array.isArray(formData.appliedTaxIds) ? formData.appliedTaxIds : []
                              const updated = isChecked
                                ? currentTaxes.filter(id => id !== sId && id !== tax.nombre)
                                : [...currentTaxes, sId]
                              setFormData(prev => ({
                                ...prev,
                                appliedTaxIds: updated,
                                liquidarIva: updated.length > 0
                              }))
                            }}
                            className="rounded text-indigo-600 focus:ring-indigo-500 h-4 w-4 disabled:opacity-40"
                          />
                          <div className="leading-tight">
                            <span className="text-xs font-bold text-slate-800">{tax.nombre}</span>
                            <span className="text-[9px] block text-slate-400">
                              Tarifa: {tax.tarifa}% {
                                isExempt
                                  ? <span className="text-rose-500 font-bold">(Exento)</span>
                                  : isNotLiquidated
                                    ? <span className="text-amber-500 font-bold">(No liquidado)</span>
                                    : <span className="text-emerald-600 font-bold">(Liquidando: {displayRate}%)</span>
                              }
                            </span>
                          </div>
                        </label>
                      )
                    })}
                    {systemTaxes.filter(t => (t.tipo === 'IVA' || t.tipo === 'CONSUMO') && (t.activo !== false && t.estado !== 'INACTIVO')).length === 0 && (
                      <div className="text-xs text-amber-700 bg-amber-50 col-span-2 py-3 px-4 rounded-xl border border-amber-200 flex items-center justify-between">
                        <span>No hay impuestos de IVA o Consumo creados en la configuración contable.</span>
                        <button
                          type="button"
                          onClick={() => navigate('/configuracion/impuestos')}
                          className="text-xs font-bold text-indigo-600 underline ml-2 hover:text-indigo-800"
                        >
                          Crear en Configuración &gt; Impuestos
                        </button>
                      </div>
                    )}
                  </div>
                </div>

              </div>

              {/* NIVELES DE PRECIO (MÍNIMO 2 NIVELES: BASE / DETAL Y MAYORISTA) */}
              <div className="space-y-3 pt-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-extrabold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                      <Tag size={15} className="text-indigo-600" />
                      Niveles de Precios de Venta
                    </span>
                    <span className="text-[10px] text-slate-400 font-medium">
                      (Precios oficiales para POS, Facturación y E-commerce)
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* NIVEL 1: PRECIO BASE / DETAL */}
                  {(() => {
                    const p1 = Number(formData.precios[0]) || 0
                    const taxRate = getAppliedTaxRate(formData)
                    const p1ConIva = p1 * (1 + taxRate / 100)
                    const costoRef = Number(formData.costoI) || Number(formData.costo) || 0
                    const margenValor = p1 - costoRef
                    const margenPct = p1 > 0 ? ((margenValor / p1) * 100).toFixed(1) : '0'

                    return (
                      <div className="p-4 bg-emerald-50/40 border-2 border-emerald-200/80 rounded-2xl space-y-3 shadow-sm hover:shadow-md transition-all">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <span className="px-2 py-0.5 bg-emerald-600 text-white text-[10px] font-extrabold rounded-md uppercase tracking-wider">
                              Nivel 1
                            </span>
                            <span className="text-xs font-extrabold text-slate-800 uppercase tracking-tight">
                              Precio de Venta Base (Detal / Público) *
                            </span>
                          </div>
                          <span className="text-[10px] font-bold text-emerald-700 bg-emerald-100/60 px-2 py-0.5 rounded-full">
                            Principal
                          </span>
                        </div>

                        <div>
                          <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">
                            Precio de Venta (Antes de Impuestos) *
                          </label>
                          <div className="relative">
                            <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-bold text-emerald-700">$</span>
                            <input
                              type="text"
                              required
                              value={formatCOP(p1)}
                              onChange={e => handlePriceChange(0, parseCOP(e.target.value))}
                              placeholder="0"
                              className="w-full pl-8 pr-3 py-2.5 bg-white border border-emerald-300 rounded-xl text-sm font-bold text-emerald-950 outline-none focus:ring-2 focus:ring-emerald-400 focus:border-emerald-500 transition-all font-mono shadow-inner"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2 pt-2 border-t border-emerald-200/60 text-xs">
                          <div className="p-2 bg-white/80 rounded-xl border border-emerald-100">
                            <span className="text-[10px] font-bold text-slate-400 block uppercase">Margen Ganancia</span>
                            <span className={`font-mono font-extrabold text-xs ${margenValor >= 0 ? 'text-emerald-700' : 'text-rose-600'}`}>
                              ${formatCOP(margenValor)} ({margenPct}%)
                            </span>
                          </div>
                          <div className="p-2 bg-emerald-100/40 rounded-xl border border-emerald-200/80">
                            <span className="text-[10px] font-bold text-emerald-800 block uppercase">Precio Final + Impuesto</span>
                            <span className="font-mono font-extrabold text-sm text-emerald-900">
                              ${Math.round(p1ConIva).toLocaleString('es-CO')}
                            </span>
                          </div>
                        </div>
                      </div>
                    )
                  })()}

                  {/* NIVEL 2: PRECIO MAYORISTA */}
                  {(() => {
                    const p2 = Number(formData.precios[1]) || 0
                    const taxRate = getAppliedTaxRate(formData)
                    const p2ConIva = p2 * (1 + taxRate / 100)
                    const costoRef = Number(formData.costoI) || Number(formData.costo) || 0
                    const margenValor = p2 - costoRef
                    const margenPct = p2 > 0 ? ((margenValor / p2) * 100).toFixed(1) : '0'

                    return (
                      <div className="p-4 bg-indigo-50/40 border-2 border-indigo-200/80 rounded-2xl space-y-3 shadow-sm hover:shadow-md transition-all">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <span className="px-2 py-0.5 bg-indigo-600 text-white text-[10px] font-extrabold rounded-md uppercase tracking-wider">
                              Nivel 2
                            </span>
                            <span className="text-xs font-extrabold text-slate-800 uppercase tracking-tight">
                              Precio Mayorista (P2 / Distribuidor)
                            </span>
                          </div>
                          <span className="text-[10px] font-bold text-indigo-700 bg-indigo-100/60 px-2 py-0.5 rounded-full">
                            Por Mayor
                          </span>
                        </div>

                        <div>
                          <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">
                            Precio Mayorista (Antes de Impuestos)
                          </label>
                          <div className="relative">
                            <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-bold text-indigo-700">$</span>
                            <input
                              type="text"
                              value={formatCOP(p2)}
                              onChange={e => handlePriceChange(1, parseCOP(e.target.value))}
                              placeholder="0"
                              className="w-full pl-8 pr-3 py-2.5 bg-white border border-indigo-300 rounded-xl text-sm font-bold text-indigo-950 outline-none focus:ring-2 focus:ring-indigo-400 focus:border-indigo-500 transition-all font-mono shadow-inner"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2 pt-2 border-t border-indigo-200/60 text-xs">
                          <div className="p-2 bg-white/80 rounded-xl border border-indigo-100">
                            <span className="text-[10px] font-bold text-slate-400 block uppercase">Margen Ganancia</span>
                            <span className={`font-mono font-extrabold text-xs ${margenValor >= 0 ? 'text-indigo-700' : 'text-rose-600'}`}>
                              ${formatCOP(margenValor)} ({margenPct}%)
                            </span>
                          </div>
                          <div className="p-2 bg-indigo-100/40 rounded-xl border border-indigo-200/80">
                            <span className="text-[10px] font-bold text-indigo-800 block uppercase">Precio Final + Impuesto</span>
                            <span className="font-mono font-extrabold text-sm text-indigo-900">
                              ${Math.round(p2ConIva).toLocaleString('es-CO')}
                            </span>
                          </div>
                        </div>
                      </div>
                    )
                  })()}
                </div>
              </div>
            </div>

            {/* OBSERVACIONES */}
            <div className="bg-white border border-slate-200/85 rounded-2xl shadow-sm p-6 space-y-4">
              <h2 className="text-sm font-extrabold text-slate-800 uppercase tracking-widest flex items-center gap-2 border-b border-slate-100 pb-3">
                <FileText size={16} className="text-indigo-600" />
                Observaciones Contables / Generales
              </h2>
              <textarea
                value={formData.observacion}
                onChange={e => setFormData(prev => ({ ...prev, observacion: e.target.value }))}
                placeholder="Ingresa notas o especificaciones de Auditoría/Clasificación de este producto..."
                rows={3}
                className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-500 transition-all"
              />
            </div>

            {/* ACTIONS */}
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setViewMode('list')}
                className="px-6 py-3 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-sm font-bold active:scale-[0.98] transition-all"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="flex items-center gap-2 px-8 py-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-bold shadow-md shadow-indigo-100 hover:shadow-lg active:scale-[0.98] transition-all"
              >
                <Save size={16} />
                Guardar Ficha Técnica
              </button>
            </div>
          </form>
        </>
      )}

      {showBarcodeModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-3xl border border-slate-200/80 shadow-2xl w-full max-w-md overflow-hidden p-6 space-y-6">
            <div className="text-center space-y-2">
              <div className="mx-auto w-12 h-12 bg-indigo-50 border border-indigo-100 text-indigo-600 rounded-2xl flex items-center justify-center">
                <Barcode size={24} />
              </div>
              <h2 className="text-lg font-extrabold text-slate-800">Ingresa código de barras</h2>
              <p className="text-slate-500 text-xs px-4">
                Escribe el código manualmente o lee el código de barras con tu lector.
              </p>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault()
                handleBarcodeSubmit(barcodeInput)
              }}
              className="space-y-4"
            >
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <input
                    type="text"
                    autoFocus
                    value={barcodeInput}
                    onChange={(e) => setBarcodeInput(e.target.value)}
                    placeholder="Ej. 7701234567890"
                    className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm font-mono font-bold text-slate-700 outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-500 transition-all"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const code = generateRandomEAN13()
                    setBarcodeInput(code)
                  }}
                  className="px-4 py-3 bg-indigo-50 hover:bg-indigo-100 border border-indigo-100 text-indigo-600 rounded-xl text-xs font-bold transition-all active:scale-[0.97]"
                >
                  Crear aleatorio
                </button>
              </div>

              <div className="text-center bg-slate-50 py-3 rounded-xl border border-dashed border-slate-200">
                <span className="text-[11px] text-slate-500 font-semibold block">
                  ⚡ O lee el código de barras con tu lector
                </span>
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowBarcodeModal(false)
                    setViewMode('list')
                  }}
                  className="px-5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold active:scale-[0.98] transition-all"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={!barcodeInput.trim()}
                  className="px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-md shadow-indigo-100 hover:shadow-lg active:scale-[0.98] transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Continuar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Bulk Excel / CSV Import Modal */}
      {showImportModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-4xl w-full shadow-2xl border border-slate-100 p-6 md:p-8 space-y-6 animate-in fade-in zoom-in-95 duration-150 my-8">

            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center border border-emerald-100 shadow-sm">
                  <FileSpreadsheet size={24} />
                </div>
                <div>
                  <h3 className="text-lg font-black text-slate-800 tracking-tight">
                    Carga Masiva de Productos e Inventario
                  </h3>
                  <p className="text-xs text-slate-500">
                    Importa catálogo masivo, precios, costos, impuestos y saldos iniciales de inventario desde Excel / CSV.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={resetImportModal}
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 flex items-center justify-center transition-all"
              >
                <X size={16} />
              </button>
            </div>

            {/* Instruction Steps */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="p-3.5 bg-slate-50 border border-slate-200/70 rounded-2xl">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-800 mb-1">
                  <span className="w-5 h-5 rounded-full bg-indigo-600 text-white text-[10px] flex items-center justify-center font-black">1</span>
                  Descarga la Plantilla
                </div>
                <p className="text-[11px] text-slate-500">
                  Usa el formato CSV delimitado por punto y coma (;) compatible con Excel en español.
                </p>
              </div>

              <div className="p-3.5 bg-slate-50 border border-slate-200/70 rounded-2xl">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-800 mb-1">
                  <span className="w-5 h-5 rounded-full bg-indigo-600 text-white text-[10px] flex items-center justify-center font-black">2</span>
                  Llena tus Productos
                </div>
                <p className="text-[11px] text-slate-500">
                  Ingresa SKU, Nombre, Costo, Precios, Categoría, Marca, IVA (EXENTO/EXCLUIDO/GRAVADO_19) y Stock Inicial.
                </p>
              </div>

              <div className="p-3.5 bg-slate-50 border border-slate-200/70 rounded-2xl">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-800 mb-1">
                  <span className="w-5 h-5 rounded-full bg-indigo-600 text-white text-[10px] flex items-center justify-center font-black">3</span>
                  Sube y Procesa
                </div>
                <p className="text-[11px] text-slate-500">
                  El sistema crea categorías, marcas, productos y genera las entradas a Kardex automáticamente.
                </p>
              </div>
            </div>

            {/* Import Result Feedback */}
            {importResult && (
              <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-2xl space-y-3">
                <div className="flex items-center gap-2 text-sm font-black text-emerald-900">
                  <CheckCircle2 size={18} className="text-emerald-600" />
                  ¡Proceso de importación finalizado con éxito!
                </div>
                <div className="grid grid-cols-3 gap-3 text-center">
                  <div className="p-2.5 bg-white rounded-xl border border-emerald-100 shadow-sm">
                    <span className="block text-xl font-black text-emerald-700">{importResult.creados}</span>
                    <span className="text-[10px] uppercase font-bold text-emerald-800">Productos Creados</span>
                  </div>
                  <div className="p-2.5 bg-white rounded-xl border border-blue-100 shadow-sm">
                    <span className="block text-xl font-black text-blue-700">{importResult.actualizados}</span>
                    <span className="text-[10px] uppercase font-bold text-blue-800">Productos Actualizados</span>
                  </div>
                  <div className="p-2.5 bg-white rounded-xl border border-rose-100 shadow-sm">
                    <span className="block text-xl font-black text-rose-700">{importResult.fallidos}</span>
                    <span className="text-[10px] uppercase font-bold text-rose-800">Filas con Error</span>
                  </div>
                </div>

                {importResult.errores && importResult.errores.length > 0 && (
                  <div className="mt-2 text-xs text-rose-800 bg-rose-50/80 p-3 rounded-xl border border-rose-200 max-h-36 overflow-y-auto">
                    <p className="font-bold mb-1">Detalle de incidencias:</p>
                    <ul className="list-disc list-inside space-y-0.5 text-[11px]">
                      {importResult.errores.map((err, idx) => (
                        <li key={idx}>{err}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}

            {/* Error message */}
            {importError && (
              <div className="p-4 bg-rose-50 border border-rose-200 rounded-2xl text-xs text-rose-800 flex items-start gap-2">
                <AlertTriangle size={16} className="text-rose-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold">Error en la carga</p>
                  <p>{importError}</p>
                </div>
              </div>
            )}

            {/* File Upload Dropzone */}
            {!importResult && (
              <div className="space-y-4">
                <label className="block border-2 border-dashed border-slate-300 hover:border-indigo-400 bg-slate-50/60 hover:bg-indigo-50/20 rounded-2xl p-8 text-center cursor-pointer transition-all group">
                  <input
                    type="file"
                    accept=".csv,text/csv,text/plain"
                    onChange={handleFileSelected}
                    className="hidden"
                  />
                  <div className="w-14 h-14 mx-auto mb-3 rounded-2xl bg-indigo-50 group-hover:bg-indigo-100 text-indigo-600 flex items-center justify-center transition-colors">
                    <Upload size={28} />
                  </div>
                  <p className="text-sm font-bold text-slate-700 group-hover:text-indigo-600 transition-colors">
                    {importFileName ? `Archivo seleccionado: ${importFileName}` : 'Haz clic aquí para seleccionar tu archivo CSV / Excel'}
                  </p>
                  <p className="text-xs text-slate-400 mt-1">
                    Archivos soportados: .csv delimitado por punto y coma (;) o comas
                  </p>
                </label>

                {/* Rows Preview */}
                {importPreviewRows.length > 0 && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-extrabold uppercase text-slate-600 tracking-wider flex items-center gap-1.5">
                        <CheckCircle2 size={14} className="text-emerald-600" />
                        Vista previa ({importPreviewRows.length} productos detectados)
                      </span>
                      <span className="text-[11px] text-slate-400">Mostrando los primeros registros</span>
                    </div>

                    <div className="border border-slate-200 rounded-xl overflow-x-auto max-h-48 overflow-y-auto">
                      <table className="w-full text-left text-xs border-collapse">
                        <thead className="bg-slate-50 sticky top-0 border-b border-slate-200 text-slate-500 font-bold uppercase text-[10px]">
                          <tr>
                            <th className="p-2.5">SKU</th>
                            <th className="p-2.5">Nombre</th>
                            <th className="p-2.5">Categoría</th>
                            <th className="p-2.5 text-right">Costo</th>
                            <th className="p-2.5 text-right">Precio Venta</th>
                            <th className="p-2.5">IVA</th>
                            <th className="p-2.5 text-center">Stock Inicial</th>
                            <th className="p-2.5">Bodega</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 text-[11px]">
                          {importPreviewRows.slice(0, 5).map((row, idx) => (
                            <tr key={idx} className="hover:bg-slate-50/50">
                              <td className="p-2.5 font-mono font-bold text-indigo-600">{row.sku || '—'}</td>
                              <td className="p-2.5 font-medium text-slate-800 max-w-[200px] truncate">{row.nombre || '—'}</td>
                              <td className="p-2.5 text-slate-600">{row.categoria || '—'}</td>
                              <td className="p-2.5 text-right font-mono text-slate-600">${formatCOP(row.costoUnitario || 0)}</td>
                              <td className="p-2.5 text-right font-mono font-bold text-emerald-600">${formatCOP(row.precioVenta || 0)}</td>
                              <td className="p-2.5">
                                <span className={`px-2 py-0.5 rounded-full text-[9px] font-extrabold ${(row.tipoIva || '').includes('EXENTO')
                                    ? 'bg-emerald-50 text-emerald-700'
                                    : (row.tipoIva || '').includes('5')
                                      ? 'bg-blue-50 text-blue-700'
                                      : 'bg-amber-50 text-amber-700'
                                  }`}>
                                  {row.tipoIva || 'GRAVADO_19'}
                                </span>
                              </td>
                              <td className="p-2.5 text-center font-bold text-slate-700">{row.stockInicial || 0}</td>
                              <td className="p-2.5 text-slate-500">{row.bodega || 'Principal'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    {importPreviewRows.length > 5 && (
                      <p className="text-[11px] text-slate-400 text-center italic">
                        ... y {importPreviewRows.length - 5} productos adicionales listos para procesar.
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Modal Actions */}
            <div className="flex items-center justify-between pt-3 border-t border-slate-100 flex-wrap gap-3">
              <button
                type="button"
                onClick={handleDownloadTemplate}
                className="flex items-center gap-2 px-4 py-2.5 bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-xl text-xs font-bold transition-all"
              >
                <Download size={14} className="text-emerald-600" />
                Descargar Plantilla CSV
              </button>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={resetImportModal}
                  className="px-5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-all active:scale-[0.98]"
                >
                  {importResult ? 'Cerrar y Ver Productos' : 'Cancelar'}
                </button>

                {!importResult && (
                  <button
                    type="button"
                    disabled={importPreviewRows.length === 0 || isImporting}
                    onClick={handleExecuteImport}
                    className="flex items-center gap-2 px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-md shadow-emerald-100 hover:shadow-lg transition-all active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {isImporting ? (
                      <>
                        <Loader2 size={16} className="animate-spin" />
                        Procesando Importación...
                      </>
                    ) : (
                      <>
                        <Upload size={16} />
                        Procesar Carga Masiva ({importPreviewRows.length})
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>

          </div>
        </div>
      )}
    </div>
  )
}
