import { useState, useEffect } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  ArrowLeft, FileText, Receipt, Save, CheckCircle2, ChevronRight,
  Palette, Printer, Sliders, Settings2, Info, LayoutTemplate
} from 'lucide-react'
import toast from 'react-hot-toast'
import { getFormatosImpresion, updateFormatoImpresion } from '../../services/erp.service'
import { getEmpresaConfig, getSucursales } from '../../services/configuracion.service'
import { getMediaUrl } from '../../services/api'
import {
  TAMANOS_HOJA_OPTIONS,
  getPaperSpec,
  type TamanoHoja,
  type OrientacionHoja,
} from '../../utils/ocPrintLayout'

interface FormatoConfig {
  id?: number
  tipo: 'CARTA' | 'TIRILLA_80' | 'TIRILLA_58'
  tamanoHoja: TamanoHoja
  orientacion: OrientacionHoja
  margenSup: number
  margenInf: number
  margenIzq: number
  margenDer: number
  mostrarLogo: boolean
  colorAcento: string
  encabezado: string
  piePagina: string
}

const DEFAULTS: Record<string, FormatoConfig> = {
  CARTA: {
    tipo: 'CARTA',
    tamanoHoja: 'CARTA',
    orientacion: 'VERTICAL',
    margenSup: 10,
    margenInf: 10,
    margenIzq: 11,
    margenDer: 11,
    mostrarLogo: true,
    colorAcento: '#4F46E5',
    encabezado: 'DOCUMENTO OFICIAL DE FACTURACIÓN',
    piePagina: 'Gracias por su compra. Conserve esta factura para cualquier reclamo o garantía.',
  },
  TIRILLA_80: {
    tipo: 'TIRILLA_80',
    tamanoHoja: 'CARTA',
    orientacion: 'VERTICAL',
    margenSup: 5,
    margenInf: 5,
    margenIzq: 3,
    margenDer: 3,
    mostrarLogo: false,
    colorAcento: '#1E293B',
    encabezado: 'PUNTO DE VENTA AUTORIZADO',
    piePagina: 'Régimen Simple de Tributación. ¡Vuelva pronto!',
  },
  TIRILLA_58: {
    tipo: 'TIRILLA_58',
    tamanoHoja: 'CARTA',
    orientacion: 'VERTICAL',
    margenSup: 2,
    margenInf: 2,
    margenIzq: 2,
    margenDer: 2,
    mostrarLogo: false,
    colorAcento: '#000000',
    encabezado: 'TICKET DE VENTA',
    piePagina: 'Gracias por preferirnos.',
  },
}

export function ConfigFormatosImpresion() {
  const queryClient = useQueryClient()
  const [activeFormat, setActiveFormat] = useState<'CARTA' | 'TIRILLA_80' | 'TIRILLA_58'>('CARTA')
  const [localConfigs, setLocalConfigs] = useState<Record<string, FormatoConfig>>(DEFAULTS)

  const { data: formatosFromDB } = useQuery({
    queryKey: ['formatos-impresion'],
    queryFn: getFormatosImpresion,
  })

  const { data: empresaConfig } = useQuery({
    queryKey: ['empresa-config'],
    queryFn: getEmpresaConfig,
  })

  const { data: sucursales = [] } = useQuery({
    queryKey: ['sucursales'],
    queryFn: getSucursales,
  })

  const logoEmpresaSrc = (() => {
    const raw = empresaConfig?.logo
    if (!raw || typeof raw !== 'string') return null
    const t = raw.trim()
    if (!t) return null
    if (t.startsWith('data:') || t.startsWith('http://') || t.startsWith('https://')) return t
    return getMediaUrl(t)
  })()
  const sucursalPreview = Array.isArray(sucursales) && sucursales.length > 0 ? sucursales[0] : null
  const sucursalNombrePreview = sucursalPreview?.nombre || 'SUCURSAL PRINCIPAL'
  const razonSocialPreview = empresaConfig?.nombre || empresaConfig?.nombreComercial || 'MI EMPRESA S.A.S.'
  const nitEmpresaPreview = empresaConfig?.nit
    ? (empresaConfig?.digitoVerificacion && !String(empresaConfig.nit).includes('-')
        ? `${empresaConfig.nit}-${empresaConfig.digitoVerificacion}`
        : empresaConfig.nit)
    : '900.123.456-7'
  const correoPreview = sucursalPreview?.correo || empresaConfig?.correoFacturacion || empresaConfig?.email || 'contacto@empresa.com'
  const dirPreview = [
    sucursalPreview?.direccion || empresaConfig?.direccion || 'Calle Principal # 10-20',
    [sucursalPreview?.municipio || empresaConfig?.municipio, sucursalPreview?.departamento || empresaConfig?.departamento].filter(Boolean).join(' - '),
  ].filter(Boolean).join(' · ')

  // Sync BD data into local state
  useEffect(() => {
    if (!formatosFromDB) return
    const merged = { ...DEFAULTS }
    for (const f of formatosFromDB) {
      merged[f.tipo] = {
        id: f.id,
        tipo: f.tipo,
        tamanoHoja: (f.tamanoHoja as TamanoHoja) ?? DEFAULTS[f.tipo]?.tamanoHoja ?? 'CARTA',
        orientacion: (f.orientacion as OrientacionHoja) ?? DEFAULTS[f.tipo]?.orientacion ?? 'VERTICAL',
        margenSup: f.margenSup ?? DEFAULTS[f.tipo]?.margenSup,
        margenInf: f.margenInf ?? DEFAULTS[f.tipo]?.margenInf,
        margenIzq: f.margenIzq ?? DEFAULTS[f.tipo]?.margenIzq,
        margenDer: f.margenDer ?? DEFAULTS[f.tipo]?.margenDer,
        mostrarLogo: f.mostrarLogo ?? DEFAULTS[f.tipo]?.mostrarLogo,
        colorAcento: f.colorAcento ?? DEFAULTS[f.tipo]?.colorAcento,
        encabezado: f.encabezado ?? DEFAULTS[f.tipo]?.encabezado ?? '',
        piePagina: f.piePagina ?? DEFAULTS[f.tipo]?.piePagina ?? '',
      }
    }
    setLocalConfigs(merged)
  }, [formatosFromDB])

  const saveMutation = useMutation({
    mutationFn: () => {
      const current = localConfigs[activeFormat]
      return updateFormatoImpresion(activeFormat, {
        tamanoHoja: current.tamanoHoja,
        orientacion: current.orientacion,
        margenSup: current.margenSup,
        margenInf: current.margenInf,
        margenIzq: current.margenIzq,
        margenDer: current.margenDer,
        mostrarLogo: current.mostrarLogo,
        colorAcento: current.colorAcento,
        encabezado: current.encabezado,
        piePagina: current.piePagina,
      })
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['formatos-impresion'] })
      toast.success('Formato guardado en la base de datos ✓')
    },
    onError: () => toast.error('Error al guardar el formato'),
  })

  const current = localConfigs[activeFormat]
  const paperPreviewSpec = getPaperSpec(current?.tamanoHoja, current?.orientacion)

  const handleChange = (key: keyof FormatoConfig, value: any) => {
    setLocalConfigs(prev => ({
      ...prev,
      [activeFormat]: { ...prev[activeFormat], [key]: value },
    }))
  }

  const handleSelectTamanoHoja = (tamano: TamanoHoja) => {
    const opt = TAMANOS_HOJA_OPTIONS.find(o => o.value === tamano)
    setLocalConfigs(prev => ({
      ...prev,
      [activeFormat]: {
        ...prev[activeFormat],
        tamanoHoja: tamano,
        orientacion: opt?.defaultOrientacion || 'VERTICAL',
      },
    }))
  }

  if (!current) return <div className="text-center py-20 text-slate-400">Cargando formatos...</div>

  return (
    <div className="w-full space-y-6">

      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-4 border-b border-slate-100 pb-4">
        <div>
          <div className="flex items-center gap-2 text-xs text-slate-400 mb-1">
            <span>Configuración</span>
            <ChevronRight size={12} />
            <span className="text-slate-500">General</span>
            <ChevronRight size={12} />
            <span className="text-slate-600 font-medium">Formatos de Impresión</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-800 flex items-center gap-2 tracking-tight">
            <LayoutTemplate size={24} className="text-indigo-600" />
            Formatos de Impresión
          </h1>
          <p className="text-slate-500 text-xs mt-0.5">
            Personaliza márgenes, colores y textos para comprobantes PDF y tirillas POS. Los cambios persisten en la base de datos.
          </p>
        </div>

        <button
          onClick={() => saveMutation.mutate()}
          disabled={saveMutation.isPending}
          className="flex items-center gap-2 px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-xl text-sm font-bold shadow-md shadow-indigo-100 active:scale-[0.98] transition-all"
        >
          {saveMutation.isPending ? (
            <><div className="animate-spin w-4 h-4 border-2 border-white border-t-transparent rounded-full" />Guardando...</>
          ) : (
            <><Save size={16} />Guardar formato</>
          )}
        </button>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-4 border-b border-slate-200 pb-0.5">
        {[
          { id: 'CARTA', label: 'Formato Hoja PDF', icon: FileText },
          { id: 'TIRILLA_80', label: 'Tirilla POS 80mm', icon: Receipt },
          { id: 'TIRILLA_58', label: 'Tirilla POS 58mm', icon: Printer }
        ].map(item => {
          const isActive = activeFormat === item.id
          const Icon = item.icon
          return (
            <button
              key={item.id}
              onClick={() => setActiveFormat(item.id as any)}
              className={`pb-2.5 text-xs font-bold uppercase tracking-wider transition-all relative flex items-center gap-1.5 ${
                isActive ? 'text-indigo-600 font-extrabold' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <Icon size={14} />
              {item.label}
              {isActive && <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-indigo-600 rounded-full" />}
            </button>
          )
        })}
      </div>

      {/* Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left panel */}
        <div className="lg:col-span-7 bg-white border border-slate-200/80 rounded-2xl p-6 shadow-sm space-y-6">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <Sliders size={16} className="text-indigo-600" />
            <h3 className="font-extrabold text-slate-800 text-sm uppercase tracking-wider">
              Parámetros — {activeFormat === 'CARTA' ? `${paperPreviewSpec.shortLabel} (${paperPreviewSpec.orientacion})` : current.tipo}
            </h3>
            {current.id && (
              <span className="ml-auto text-[10px] bg-emerald-50 text-emerald-600 font-bold px-2 py-0.5 rounded-full">
                ✓ En BD
              </span>
            )}
          </div>

          {activeFormat === 'CARTA' && (
            <div className="bg-slate-50/80 border border-slate-200/80 rounded-2xl p-4 space-y-4">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <h4 className="text-xs font-bold text-slate-500 uppercase tracking-widest flex items-center gap-1.5">
                  <FileText size={13} className="text-indigo-600" /> Formato de Hoja y Orientación
                </h4>
                <span className="text-[11px] font-mono font-bold text-indigo-700 bg-indigo-50 border border-indigo-100 px-2.5 py-0.5 rounded-full">
                  {paperPreviewSpec.widthMm} × {paperPreviewSpec.heightMm} mm
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold text-slate-500 uppercase">Tamaño de Hoja</label>
                  <select
                    value={current.tamanoHoja}
                    onChange={e => handleSelectTamanoHoja(e.target.value as TamanoHoja)}
                    className="w-full px-3 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-semibold text-slate-800 outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-500"
                  >
                    {TAMANOS_HOJA_OPTIONS.map(opt => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label} — {opt.dimensionsHint}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold text-slate-500 uppercase">Orientación</label>
                  <div className="grid grid-cols-2 gap-2">
                    {([
                      { id: 'VERTICAL', label: 'Vertical' },
                      { id: 'HORIZONTAL', label: 'Horizontal' },
                    ] as const).map(opt => {
                      const active = current.orientacion === opt.id
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => handleChange('orientacion', opt.id)}
                          className={`px-3 py-2.5 rounded-xl text-xs font-bold border transition-all ${
                            active
                              ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                              : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          {opt.label}
                        </button>
                      )
                    })}
                  </div>
                </div>
              </div>

              <p className="text-[11px] text-slate-500 leading-snug">
                Aplica dinámicamente a la vista previa, impresión y descarga PDF de comprobantes gráficos (Órdenes de Compra y documentos en hoja), ajustando saltos de página, encabezado y pie de página automáticamente.
              </p>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Márgenes */}
            <div className="space-y-4">
              <h4 className="text-xs font-bold text-slate-400 uppercase tracking-widest flex items-center gap-1.5">
                <Settings2 size={13} /> Márgenes (mm)
              </h4>
              <div className="grid grid-cols-2 gap-3">
                {(['margenSup', 'margenInf', 'margenIzq', 'margenDer'] as const).map(key => (
                  <div key={key} className="space-y-1">
                    <label className="text-[10px] font-bold text-slate-500 uppercase">
                      {key === 'margenSup' ? 'Superior' : key === 'margenInf' ? 'Inferior' : key === 'margenIzq' ? 'Izquierdo' : 'Derecho'}
                    </label>
                    <input
                      type="number"
                      value={(current as any)[key]}
                      onChange={e => handleChange(key, Number(e.target.value))}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-800 outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-500"
                    />
                  </div>
                ))}
              </div>
            </div>

            {/* Color */}
            <div className="space-y-4">
              <h4 className="text-xs font-bold text-slate-400 uppercase tracking-widest flex items-center gap-1.5">
                <Palette size={13} /> Identidad
              </h4>
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-500 uppercase">Color de Acento</label>
                <div className="flex items-center gap-3">
                  <input
                    type="color"
                    value={current.colorAcento}
                    onChange={e => handleChange('colorAcento', e.target.value)}
                    className="w-10 h-10 rounded-xl border border-slate-200 cursor-pointer p-1 bg-white"
                  />
                  <input
                    type="text"
                    value={current.colorAcento}
                    onChange={e => handleChange('colorAcento', e.target.value)}
                    className="flex-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-800 outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-500 font-mono"
                  />
                </div>
              </div>
              <label className="flex items-center gap-3 cursor-pointer group select-none bg-slate-50/50 border border-slate-100 rounded-xl p-3.5">
                <input
                  type="checkbox"
                  checked={current.mostrarLogo}
                  onChange={e => handleChange('mostrarLogo', e.target.checked)}
                  className="w-4 h-4 rounded text-indigo-600 accent-indigo-600"
                />
                <div className="text-xs">
                  <span className="block font-bold text-slate-700">Mostrar Logo</span>
                  <span className="text-[10px] text-slate-400">
                    Incluye el logo configurado en Empresa ({activeFormat === 'CARTA' ? 'solo aplica a Carta PDF' : `aplica a ${activeFormat === 'TIRILLA_80' ? 'Tirilla POS 80mm' : 'Tirilla POS 58mm'}`}).
                  </span>
                </div>
              </label>
              {current.mostrarLogo && !logoEmpresaSrc && (
                <div className="text-[11px] bg-amber-50 border border-amber-200 text-amber-800 rounded-xl px-3 py-2">
                  Tu empresa aún no tiene un logo cargado. Súbelo en <strong>Configuración → Empresa → Identidad</strong> para que aparezca al imprimir.
                </div>
              )}
            </div>
          </div>

          {/* Textos */}
          <div className="pt-4 border-t border-slate-100 space-y-4">
            <h4 className="text-xs font-bold text-slate-400 uppercase tracking-widest">Textos Personalizados</h4>
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wider">Encabezado Adicional (Opcional)</label>
              <p className="text-[11px] text-slate-400">
                Aparece después del logo, sucursal, razón social, NIT, correo y dirección. Déjalo vacío si no deseas texto extra arriba.
              </p>
              <input
                type="text"
                value={current.encabezado}
                onChange={e => handleChange('encabezado', e.target.value)}
                placeholder="Ej. PUNTO DE VENTA AUTORIZADO"
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-800 outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-500"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wider">Pie de Página (Final de la tirilla / documento)</label>
              <textarea
                value={current.piePagina}
                onChange={e => handleChange('piePagina', e.target.value)}
                placeholder="Términos comerciales, régimen o mensaje de agradecimiento..."
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-800 outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-500 h-24 resize-none"
              />
            </div>
          </div>
        </div>

        {/* Right panel: preview */}
        <div className="lg:col-span-5 bg-slate-800 rounded-2xl p-5 border border-slate-700 text-white space-y-4 sticky top-6">
          <div className="flex items-center justify-between border-b border-slate-700 pb-3">
            <h4 className="font-extrabold text-[10px] uppercase tracking-widest text-slate-400 flex items-center gap-2">
              <Printer className="h-4 w-4" />
              Vista Previa
            </h4>
            <span className="text-[10px] bg-slate-700 text-slate-300 px-2 py-0.5 rounded font-mono uppercase">
              {activeFormat === 'CARTA'
                ? `${paperPreviewSpec.shortLabel} · ${paperPreviewSpec.orientacion}`
                : current.tipo}
            </span>
          </div>

          {activeFormat === 'CARTA' && (
            <div
              className="bg-white text-slate-800 rounded-xl p-5 space-y-3 shadow-lg text-[10px] leading-relaxed mx-auto flex flex-col justify-between transition-all"
              style={{
                maxWidth: paperPreviewSpec.orientacion === 'HORIZONTAL' ? '360px' : '270px',
                aspectRatio: `${paperPreviewSpec.widthMm} / ${paperPreviewSpec.heightMm}`,
              }}
            >
              <div className="space-y-3">
                <div className="flex justify-between items-start gap-2">
                  <div className="min-w-0">
                    {current.mostrarLogo && (
                      logoEmpresaSrc ? (
                        <img src={logoEmpresaSrc} alt={razonSocialPreview} className="h-8 max-w-[100px] object-contain mb-1" />
                      ) : (
                        <div className="h-6 w-16 bg-slate-100 rounded flex items-center justify-center text-[7px] text-slate-400 font-bold border border-dashed border-slate-200 mb-1">LOGO</div>
                      )
                    )}
                    <div className="font-extrabold text-[11px] text-slate-900 leading-tight truncate">{razonSocialPreview}</div>
                    <div className="text-[8px] text-slate-400 leading-tight">NIT: {nitEmpresaPreview}</div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-bold text-[8.5px]" style={{ color: current.colorAcento }}>DOCUMENTO GRÁFICO</div>
                    <div className="font-bold text-slate-900 text-[11px]">OC-0014</div>
                    <div className="text-[7px] text-slate-400 uppercase">{paperPreviewSpec.shortLabel} · Pág 1/1</div>
                  </div>
                </div>
                <div className="border-t border-b border-slate-100 py-1.5 text-[8px] text-slate-500">
                  <div><strong>Tercero:</strong> PROVEEDOR / CLIENTE S.A.S</div>
                  <div><strong>Hoja:</strong> {paperPreviewSpec.widthMm} × {paperPreviewSpec.heightMm} mm ({paperPreviewSpec.orientacion.toLowerCase()})</div>
                </div>
                <div className="border-t border-slate-100 pt-1.5 text-right text-[8px] space-y-0.5">
                  <div>Subtotal: $2.000.000</div>
                  <div>IVA: $380.000</div>
                  <div className="font-extrabold text-slate-900 text-[9.5px]">Total: $2.380.000</div>
                </div>
              </div>
              <div className="pt-2 border-t border-dashed border-slate-200 text-[7px] text-slate-400 flex items-center justify-between gap-2">
                <span className="truncate italic">{current.piePagina || razonSocialPreview}</span>
                <span className="shrink-0 font-bold text-slate-500">Pág. 1 de 1</span>
              </div>
            </div>
          )}

          {(activeFormat === 'TIRILLA_80' || activeFormat === 'TIRILLA_58') && (
            <div className={`bg-white text-slate-800 rounded-xl p-4 shadow-lg text-[9px] leading-relaxed mx-auto font-mono ${
              activeFormat === 'TIRILLA_80' ? 'max-w-[220px]' : 'max-w-[175px]'
            }`}>
              <div className="text-center space-y-0.5">
                {current.mostrarLogo && (
                  logoEmpresaSrc ? (
                    <img
                      src={logoEmpresaSrc}
                      alt={razonSocialPreview}
                      className={`object-contain mx-auto mb-1.5 ${activeFormat === 'TIRILLA_80' ? 'max-h-12 max-w-[130px]' : 'max-h-10 max-w-[100px]'}`}
                    />
                  ) : (
                    <div className="h-6 w-12 bg-slate-100 rounded flex items-center justify-center text-[7px] text-slate-400 font-bold border border-dashed border-slate-200 mx-auto mb-1">LOGO</div>
                  )
                )}
                <div className="font-extrabold text-[10px] text-slate-950">{sucursalNombrePreview}</div>
                <div className="font-bold text-[9px] text-slate-900">{razonSocialPreview}</div>
                <div className="text-[7px] text-slate-600">NIT: {nitEmpresaPreview}</div>
                <div className="text-[7px] text-slate-500 break-all">{correoPreview}</div>
                <div className="text-[7px] text-slate-500">{dirPreview}</div>
                {current.encabezado && <div className="text-[7px] font-bold text-slate-800 pt-0.5">{current.encabezado}</div>}
              </div>
              <div className="border-t border-b border-dashed border-slate-200 py-1.5 my-1.5 text-[7px] text-slate-500">
                <div>DOC: POS-103</div>
                <div>FECHA: 2026-05-31 12:00</div>
              </div>
              <div className="border-t border-dashed border-slate-200 pt-1.5 mt-1.5 text-right text-[8px]">
                <div className="font-extrabold text-[9px]">TOTAL: $25.000</div>
              </div>
              {current.piePagina && (
                <div className="pt-2 border-t border-dashed border-slate-200 text-[6px] text-slate-400 text-center leading-tight whitespace-pre-line">
                  {current.piePagina}
                </div>
              )}
              <div className="mt-2 pt-1.5 border-t border-dotted border-slate-200 text-[5.5px] text-slate-400 text-center leading-tight space-y-0.5">
                <div>Edatia ERP · www.edatia.com</div>
                <div>3506659930 · contacto@edatia.com</div>
                <div>¿Necesitas un software contable y de facturación? Contáctanos</div>
              </div>
            </div>
          )}

          <div className="bg-slate-700/40 p-4 border border-slate-700/60 rounded-xl text-xs">
            <h5 className="font-extrabold text-slate-300">Nota técnica:</h5>
            <p className="text-slate-400 leading-normal text-[11px] mt-1">
              La plantilla se asocia directamente a los consecutivos de documentos. Los cambios se guardan en PostgreSQL — no dependen de caché del navegador.
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}
