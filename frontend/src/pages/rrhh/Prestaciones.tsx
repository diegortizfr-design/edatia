import { useRef, useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import {
  getEmpleados,
  getPrestaciones,
  previewPrestacion,
  createPrestacion,
  pagarPrestacion,
  PrestacionLiquidacion,
} from '../../services/rrhh.service'
import { getEmpresaConfig, getFormatosImpresion } from '../../services/configuracion.service'
import { getCajasBancos } from '../../services/erp.service'
import { getApiError, getMediaUrl } from '../../services/api'
import { formatCOP, formatDate, getFechaLocalISO } from '../../lib/utils'
import { numeroALetrasCOP } from '../../utils/numeroALetras'
import { exportarDocumentoGraficoPDF, getPaperSpec } from '../../utils/ocPrintLayout'
import { Award, Plus, Calculator, Wallet, FileText, Download, Printer, X } from 'lucide-react'

const TIPO_LABEL: Record<string, string> = {
  PRIMA: 'Prima de Servicios',
  VACACIONES: 'Vacaciones',
  CESANTIAS: 'Cesantías + Intereses',
  LIQUIDACION_CONTRATO: 'Liquidación Definitiva de Contrato',
}

export function Prestaciones() {
  const qc = useQueryClient()
  const sheetRef = useRef<HTMLDivElement>(null)
  const [modalOpen, setModalOpen] = useState(false)
  const [previewData, setPreviewData] = useState<any>(null)
  const [pdfTarget, setPdfTarget] = useState<PrestacionLiquidacion | null>(null)
  const [payTarget, setPayTarget] = useState<PrestacionLiquidacion | null>(null)
  const [cajaBancoId, setCajaBancoId] = useState('')
  const [exporting, setExporting] = useState(false)

  const [form, setForm] = useState({
    empleadoId: '',
    tipo: 'PRIMA' as 'PRIMA' | 'VACACIONES' | 'CESANTIAS' | 'LIQUIDACION_CONTRATO',
    fechaInicio: `${new Date().getFullYear()}-01-01`,
    fechaCorte: getFechaLocalISO(),
    promedioVariables: '0',
    valorIndemnizacion: '0',
    otrosDevengados: '0',
    totalDeducciones: '',
    motivoRetiro: '',
    observaciones: '',
    retirarEmpleado: false,
  })

  const { data: empleados = [] } = useQuery({
    queryKey: ['rrhh-empleados', 'TODOS', ''],
    queryFn: () => getEmpleados({ estado: 'TODOS' }),
  })

  const { data: prestaciones = [], isLoading } = useQuery({
    queryKey: ['rrhh-prestaciones'],
    queryFn: () => getPrestaciones(),
  })

  const { data: empresa } = useQuery({
    queryKey: ['empresa-config'],
    queryFn: getEmpresaConfig,
    enabled: Boolean(pdfTarget),
  })
  const { data: formatos } = useQuery({
    queryKey: ['formatos-impresion'],
    queryFn: getFormatosImpresion,
    enabled: Boolean(pdfTarget),
  })
  const { data: cajasBancos = [] } = useQuery({
    queryKey: ['cajas-bancos'],
    queryFn: getCajasBancos,
    enabled: Boolean(payTarget),
  })

  const buildPayload = () => {
    const payload: any = {
      empleadoId: Number(form.empleadoId),
      tipo: form.tipo,
      fechaInicio: form.fechaInicio,
      fechaCorte: form.fechaCorte,
      promedioVariables: Number(form.promedioVariables || 0),
      valorIndemnizacion: Number(form.valorIndemnizacion || 0),
      otrosDevengados: Number(form.otrosDevengados || 0),
      motivoRetiro: form.motivoRetiro.trim() || undefined,
      observaciones: form.observaciones.trim() || undefined,
      retirarEmpleado: Boolean(form.retirarEmpleado),
    }
    if (form.totalDeducciones !== '') {
      payload.totalDeducciones = Number(form.totalDeducciones)
    }
    return payload
  }

  const previewMut = useMutation({
    mutationFn: () => {
      if (!form.empleadoId) throw new Error('Selecciona un empleado')
      return previewPrestacion(buildPayload())
    },
    onSuccess: (res) => setPreviewData(res),
    onError: (err: any) => toast.error(err?.response ? getApiError(err) : err?.message || 'Error calculando'),
  })

  const createMut = useMutation({
    mutationFn: () => {
      if (!form.empleadoId) throw new Error('Selecciona un empleado')
      return createPrestacion(buildPayload())
    },
    onSuccess: (created) => {
      toast.success(`Liquidación ${created.numero} generada`)
      qc.invalidateQueries({ queryKey: ['rrhh-prestaciones'] })
      qc.invalidateQueries({ queryKey: ['rrhh-empleados'] })
      qc.invalidateQueries({ queryKey: ['rrhh-dashboard'] })
      setModalOpen(false)
      setPreviewData(null)
      setPdfTarget(created)
    },
    onError: (err: any) => toast.error(err?.response ? getApiError(err) : err?.message || 'Error guardando'),
  })

  const pagarMut = useMutation({
    mutationFn: () => {
      if (!payTarget || !cajaBancoId) throw new Error('Selecciona Caja o Banco')
      return pagarPrestacion(payTarget.id, {
        cajaBancoId: Number(cajaBancoId),
        medioPago: 'TRANSFERENCIA',
        fechaPago: getFechaLocalISO(),
      })
    },
    onSuccess: () => {
      toast.success('Pago de prestación registrado en Tesorería')
      qc.invalidateQueries({ queryKey: ['rrhh-prestaciones'] })
      setPayTarget(null)
      setCajaBancoId('')
    },
    onError: (err: any) => toast.error(err?.response ? getApiError(err) : err?.message || 'Error registrando pago'),
  })

  const fmtCarta = Array.isArray(formatos) ? formatos.find((f: any) => f.tipo === 'CARTA') : null
  const paperSpec = getPaperSpec(fmtCarta?.tamanoHoja || 'CARTA', 'VERTICAL')
  const accent = fmtCarta?.colorAcento || empresa?.colorPrimario || '#4F46E5'
  const logoUrl = empresa?.logo ? getMediaUrl(empresa.logo, false) : ''

  const handleDescargarPdf = async () => {
    if (!sheetRef.current || !pdfTarget) return
    setExporting(true)
    try {
      await exportarDocumentoGraficoPDF(sheetRef.current, `Liquidacion_${pdfTarget.numero}.pdf`, paperSpec)
      toast.success('Comprobante descargado en PDF')
    } catch (e: any) {
      toast.error(e?.message || 'Error al generar PDF')
    } finally {
      setExporting(false)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Prestaciones Sociales y Liquidaciones</h1>
          <p className="text-sm text-slate-500">
            Calcula Prima de Servicios, Vacaciones, Cesantías + Intereses (12%) y Liquidación Definitiva de Contrato con PDF oficial.
          </p>
        </div>
        <button
          onClick={() => {
            setPreviewData(null)
            setModalOpen(true)
          }}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold shadow-sm"
        >
          <Plus size={16} />
          <span>Nueva Liquidación</span>
        </button>
      </div>

      {/* Tabla */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        {isLoading ? (
          <div className="p-10 text-center text-sm text-slate-500">Cargando prestaciones...</div>
        ) : prestaciones.length === 0 ? (
          <div className="p-14 text-center">
            <Award size={38} className="mx-auto text-slate-300 mb-3" />
            <h3 className="text-base font-bold text-slate-800">Sin liquidaciones de prestaciones registradas</h3>
            <p className="text-xs text-slate-500 mt-1">
              Genera primas semestrales, vacaciones, cesantías o liquidaciones definitivas en segundos.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500 border-b border-slate-200/70">
                <tr>
                  <th className="text-left px-4 py-3 font-bold">Número / Tipo</th>
                  <th className="text-left px-3 py-3 font-bold">Empleado</th>
                  <th className="text-left px-3 py-3 font-bold">Período Base</th>
                  <th className="text-center px-3 py-3 font-bold">Días</th>
                  <th className="text-right px-3 py-3 font-bold">Total Neto</th>
                  <th className="text-center px-3 py-3 font-bold">Estado</th>
                  <th className="text-right px-4 py-3 font-bold">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {prestaciones.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <p className="font-extrabold text-indigo-700">{p.numero}</p>
                      <p className="text-xs text-slate-600">{TIPO_LABEL[p.tipo] || p.tipo}</p>
                    </td>
                    <td className="px-3 py-3">
                      <p className="font-bold text-slate-900">{p.empleado?.tercero?.nombre}</p>
                      <p className="text-[11px] text-slate-500">{p.empleado?.cargo}</p>
                    </td>
                    <td className="px-3 py-3 text-xs text-slate-600">
                      {formatDate(p.fechaInicio)} → {formatDate(p.fechaCorte)}
                    </td>
                    <td className="px-3 py-3 text-center font-bold text-slate-700">{p.diasLiquidados}</td>
                    <td className="px-3 py-3 text-right font-black text-slate-900">{formatCOP(p.totalNeto)}</td>
                    <td className="px-3 py-3 text-center">
                      <span className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                        p.estado === 'PAGADA' ? 'bg-emerald-50 text-emerald-700' : 'bg-indigo-50 text-indigo-700'
                      }`}>
                        {p.estado}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          onClick={() => setPdfTarget(p)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-50 text-indigo-700 hover:bg-indigo-100 text-xs font-bold"
                        >
                          <FileText size={13} /> PDF
                        </button>
                        {p.estado !== 'PAGADA' && p.estado !== 'ANULADA' && (
                          <button
                            onClick={() => setPayTarget(p)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 text-xs font-bold"
                          >
                            <Wallet size={13} /> Pagar
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal Calculadora */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-base font-extrabold text-slate-900">Calculadora de Prestaciones y Liquidación</h3>
              <button onClick={() => setModalOpen(false)} className="p-1 text-slate-400 hover:text-slate-700"><X size={18} /></button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Tipo de Liquidación *</label>
                  <select
                    value={form.tipo}
                    onChange={(e) => {
                      setForm({ ...form, tipo: e.target.value as any })
                      setPreviewData(null)
                    }}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white"
                  >
                    <option value="PRIMA">Prima de Servicios (Jun / Dic)</option>
                    <option value="VACACIONES">Vacaciones</option>
                    <option value="CESANTIAS">Cesantías + Intereses (12%)</option>
                    <option value="LIQUIDACION_CONTRATO">Liquidación Definitiva de Contrato</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Empleado *</label>
                  <select
                    value={form.empleadoId}
                    onChange={(e) => {
                      const emp = empleados.find((x) => String(x.id) === e.target.value)
                      setForm({
                        ...form,
                        empleadoId: e.target.value,
                        fechaInicio:
                          form.tipo === 'LIQUIDACION_CONTRATO' && emp?.fechaIngreso
                            ? String(emp.fechaIngreso).slice(0, 10)
                            : form.fechaInicio,
                      })
                      setPreviewData(null)
                    }}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white"
                  >
                    <option value="">Seleccionar empleado...</option>
                    {empleados.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.tercero?.nombre} ({e.codigo}) — {formatCOP(e.salarioBase)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Fecha Inicio *</label>
                  <input
                    type="date"
                    value={form.fechaInicio}
                    onChange={(e) => setForm({ ...form, fechaInicio: e.target.value })}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Fecha Corte *</label>
                  <input
                    type="date"
                    value={form.fechaCorte}
                    onChange={(e) => setForm({ ...form, fechaCorte: e.target.value })}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Prom. Variables</label>
                  <input
                    type="number"
                    min="0"
                    value={form.promedioVariables}
                    onChange={(e) => setForm({ ...form, promedioVariables: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-bold border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Deducciones</label>
                  <input
                    type="number"
                    min="0"
                    value={form.totalDeducciones}
                    onChange={(e) => setForm({ ...form, totalDeducciones: e.target.value })}
                    placeholder="Auto préstamos"
                    className="w-full px-3 py-2 text-sm font-bold border border-slate-200 rounded-xl"
                  />
                </div>
              </div>

              {form.tipo === 'LIQUIDACION_CONTRATO' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-rose-50/50 border border-rose-200/70 rounded-xl p-3.5">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Motivo del Retiro</label>
                    <input
                      type="text"
                      value={form.motivoRetiro}
                      onChange={(e) => setForm({ ...form, motivoRetiro: e.target.value })}
                      placeholder="Ej: Renuncia voluntaria / Terminación contrato"
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Indemnización (si aplica)</label>
                    <input
                      type="number"
                      min="0"
                      value={form.valorIndemnizacion}
                      onChange={(e) => setForm({ ...form, valorIndemnizacion: e.target.value })}
                      className="w-full px-3 py-2 text-xs font-bold bg-white border border-slate-200 rounded-xl"
                    />
                  </div>
                  <label className="sm:col-span-2 flex items-center gap-2 text-xs font-bold text-rose-900 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.retirarEmpleado}
                      onChange={(e) => setForm({ ...form, retirarEmpleado: e.target.checked })}
                    />
                    Cambiar automáticamente el estado del empleado a RETIRADO al guardar
                  </label>
                </div>
              )}

              <button
                type="button"
                onClick={() => previewMut.mutate()}
                disabled={previewMut.isPending}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold"
              >
                <Calculator size={15} />
                <span>{previewMut.isPending ? 'Calculando...' : 'Calcular Previsualización'}</span>
              </button>

              {previewData && (
                <div className="bg-indigo-50/60 border border-indigo-200 rounded-2xl p-4 space-y-2 text-xs">
                  <div className="flex justify-between font-bold text-slate-700">
                    <span>Días liquidados (año comercial 360)</span>
                    <span>{previewData.diasLiquidados} días</span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>Base Liquidación (Salario + Aux. Transp. + Variables)</span>
                    <span className="font-bold">{formatCOP(previewData.baseLiquidacion)}</span>
                  </div>
                  <div className="border-t border-indigo-200/80 my-2 pt-2 space-y-1.5">
                    {previewData.valorPrima > 0 && (
                      <div className="flex justify-between"><span>Prima de Servicios</span><strong>{formatCOP(previewData.valorPrima)}</strong></div>
                    )}
                    {previewData.valorCesantias > 0 && (
                      <div className="flex justify-between"><span>Cesantías</span><strong>{formatCOP(previewData.valorCesantias)}</strong></div>
                    )}
                    {previewData.valorInteresesCesantias > 0 && (
                      <div className="flex justify-between"><span>Intereses sobre Cesantías (12%)</span><strong>{formatCOP(previewData.valorInteresesCesantias)}</strong></div>
                    )}
                    {previewData.valorVacaciones > 0 && (
                      <div className="flex justify-between"><span>Vacaciones</span><strong>{formatCOP(previewData.valorVacaciones)}</strong></div>
                    )}
                    {previewData.valorIndemnizacion > 0 && (
                      <div className="flex justify-between"><span>Indemnización</span><strong>{formatCOP(previewData.valorIndemnizacion)}</strong></div>
                    )}
                    {previewData.totalDeducciones > 0 && (
                      <div className="flex justify-between text-rose-700"><span>(-) Deducciones / Préstamos</span><strong>-{formatCOP(previewData.totalDeducciones)}</strong></div>
                    )}
                  </div>
                  <div className="border-t-2 border-indigo-300 pt-2 flex justify-between text-base font-black text-indigo-800">
                    <span>TOTAL NETO A PAGAR</span>
                    <span>{formatCOP(previewData.totalNeto)}</span>
                  </div>
                </div>
              )}
            </div>

            <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex justify-end gap-2">
              <button onClick={() => setModalOpen(false)} className="px-4 py-2 text-xs font-bold text-slate-600">Cancelar</button>
              <button
                disabled={createMut.isPending || !previewData}
                onClick={() => createMut.mutate()}
                className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold disabled:opacity-50"
              >
                {createMut.isPending ? 'Guardando...' : 'Guardar y Generar PDF'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Pagar Prestación */}
      {payTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-6 space-y-4">
            <h3 className="text-base font-extrabold text-slate-900">Pagar {payTarget.numero}</h3>
            <p className="text-xs text-slate-600">
              Beneficiario: <strong>{payTarget.empleado?.tercero?.nombre}</strong> · Neto: <strong>{formatCOP(payTarget.totalNeto)}</strong>
            </p>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Caja o Banco *</label>
              <select
                value={cajaBancoId}
                onChange={(e) => setCajaBancoId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white"
              >
                <option value="">Seleccionar...</option>
                {cajasBancos.filter((c: any) => c.activo !== false).map((c: any) => (
                  <option key={c.id} value={c.id}>{c.nombre} ({c.tipo})</option>
                ))}
              </select>
            </div>
            <div className="flex justify-end gap-2">
              <button onClick={() => setPayTarget(null)} className="px-4 py-2 text-xs font-bold text-slate-600">Cancelar</button>
              <button
                disabled={pagarMut.isPending}
                onClick={() => pagarMut.mutate()}
                className="px-5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700"
              >
                {pagarMut.isPending ? 'Pagando...' : 'Confirmar Pago'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal PDF Comprobante de Prestación / Liquidación */}
      {pdfTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-slate-100 rounded-2xl shadow-2xl w-full max-w-4xl max-h-[94vh] flex flex-col overflow-hidden">
            <div className="bg-white border-b border-slate-200 px-5 py-3.5 flex items-center justify-between print:hidden">
              <h3 className="text-sm font-extrabold text-slate-900">
                Comprobante {pdfTarget.numero} — {TIPO_LABEL[pdfTarget.tipo]}
              </h3>
              <div className="flex items-center gap-2">
                <button
                  onClick={handleDescargarPdf}
                  disabled={exporting}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-indigo-600 text-white text-xs font-bold"
                >
                  <Download size={14} /> {exporting ? 'Generando...' : 'Descargar PDF'}
                </button>
                <button onClick={() => window.print()} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold">
                  <Printer size={14} /> Imprimir
                </button>
                <button onClick={() => setPdfTarget(null)} className="p-1.5 text-slate-400 hover:text-slate-700"><X size={18} /></button>
              </div>
            </div>
            <div className="flex-1 overflow-auto p-6 flex justify-center">
              <div ref={sheetRef} className="mx-auto">
                <div
                  className="oc-sheet bg-white shadow-lg border border-slate-200 flex flex-col justify-between text-slate-800"
                  style={{
                    width: `${paperSpec.widthPx}px`,
                    minHeight: `${paperSpec.safeHeightPx}px`,
                    padding: '40px 46px',
                    fontFamily: 'Inter, system-ui, sans-serif',
                  }}
                >
                  <div className="space-y-6">
                    <div className="flex items-start justify-between pb-4 border-b-2" style={{ borderColor: accent }}>
                      <div className="flex items-center gap-3">
                        {logoUrl && <img src={logoUrl} alt="Logo" className="h-12 w-auto max-w-[120px] object-contain" crossOrigin="anonymous" />}
                        <div>
                          <h1 className="text-base font-black uppercase text-slate-900">{empresa?.nombre || 'EMPRESA'}</h1>
                          <p className="text-xs text-slate-600">NIT: {empresa?.nit}</p>
                        </div>
                      </div>
                      <div className="text-right">
                        <span className="inline-block px-2.5 py-0.5 rounded-full text-[10px] font-bold text-white uppercase" style={{ backgroundColor: accent }}>
                          {TIPO_LABEL[pdfTarget.tipo]}
                        </span>
                        <p className="text-lg font-black text-slate-900 mt-1">{pdfTarget.numero}</p>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-4 bg-slate-50 border border-slate-200 rounded-xl p-4 text-xs">
                      <div className="space-y-1">
                        <p className="text-sm font-black text-slate-900">{pdfTarget.empleado?.tercero?.nombre}</p>
                        <p>Documento: <strong>{pdfTarget.empleado?.tercero?.tipoDocumento} {pdfTarget.empleado?.tercero?.numeroDocumento}</strong></p>
                        <p>Cargo: <strong>{pdfTarget.empleado?.cargo}</strong></p>
                        {pdfTarget.motivoRetiro && <p>Motivo Retiro: <strong>{pdfTarget.motivoRetiro}</strong></p>}
                      </div>
                      <div className="space-y-1">
                        <p>Período: <strong>{formatDate(pdfTarget.fechaInicio)} al {formatDate(pdfTarget.fechaCorte)}</strong></p>
                        <p>Días Liquidados: <strong>{pdfTarget.diasLiquidados} días</strong></p>
                        <p>Salario Base: <strong>{formatCOP(pdfTarget.salarioBase)}</strong> · Aux. Transp: <strong>{formatCOP(pdfTarget.auxilioTransporte)}</strong></p>
                        <p>Base Liquidación: <strong>{formatCOP(pdfTarget.baseLiquidacion)}</strong></p>
                      </div>
                    </div>

                    <table className="w-full text-xs border border-slate-200">
                      <thead className="bg-slate-800 text-white uppercase">
                        <tr>
                          <th className="text-left px-4 py-2.5">Concepto de Liquidación</th>
                          <th className="text-right px-4 py-2.5">Valor</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {Number(pdfTarget.valorPrima) > 0 && (
                          <tr><td className="px-4 py-2.5 font-semibold">Prima de Servicios</td><td className="px-4 py-2.5 text-right font-bold">{formatCOP(pdfTarget.valorPrima)}</td></tr>
                        )}
                        {Number(pdfTarget.valorCesantias) > 0 && (
                          <tr><td className="px-4 py-2.5 font-semibold">Cesantías</td><td className="px-4 py-2.5 text-right font-bold">{formatCOP(pdfTarget.valorCesantias)}</td></tr>
                        )}
                        {Number(pdfTarget.valorInteresesCesantias) > 0 && (
                          <tr><td className="px-4 py-2.5 font-semibold">Intereses sobre Cesantías (12% anual)</td><td className="px-4 py-2.5 text-right font-bold">{formatCOP(pdfTarget.valorInteresesCesantias)}</td></tr>
                        )}
                        {Number(pdfTarget.valorVacaciones) > 0 && (
                          <tr><td className="px-4 py-2.5 font-semibold">Vacaciones</td><td className="px-4 py-2.5 text-right font-bold">{formatCOP(pdfTarget.valorVacaciones)}</td></tr>
                        )}
                        {Number(pdfTarget.valorIndemnizacion) > 0 && (
                          <tr><td className="px-4 py-2.5 font-semibold">Indemnización</td><td className="px-4 py-2.5 text-right font-bold">{formatCOP(pdfTarget.valorIndemnizacion)}</td></tr>
                        )}
                        {Number(pdfTarget.otrosDevengados) > 0 && (
                          <tr><td className="px-4 py-2.5 font-semibold">Otros Devengados</td><td className="px-4 py-2.5 text-right font-bold">{formatCOP(pdfTarget.otrosDevengados)}</td></tr>
                        )}
                        {Number(pdfTarget.totalDeducciones) > 0 && (
                          <tr className="text-rose-700"><td className="px-4 py-2.5 font-semibold">(-) Deducciones / Saldo Préstamos</td><td className="px-4 py-2.5 text-right font-bold">-{formatCOP(pdfTarget.totalDeducciones)}</td></tr>
                        )}
                      </tbody>
                    </table>

                    <div className="rounded-xl p-4 border-2 flex items-center justify-between" style={{ borderColor: accent }}>
                      <div>
                        <p className="text-[10px] font-bold uppercase text-slate-500">Total Neto Liquidado</p>
                        <p className="text-xs font-semibold text-slate-700 uppercase mt-0.5">SON: {numeroALetrasCOP(pdfTarget.totalNeto)}</p>
                      </div>
                      <p className="text-2xl font-black" style={{ color: accent }}>{formatCOP(pdfTarget.totalNeto)}</p>
                    </div>

                    <div className="grid grid-cols-2 gap-14 pt-16 text-center text-xs">
                      <div className="border-t border-slate-400 pt-2">
                        <p className="font-bold uppercase">{empresa?.nombre || 'Empleador'}</p>
                        <p className="text-[10px] text-slate-500">Firma Empleador</p>
                      </div>
                      <div className="border-t border-slate-400 pt-2">
                        <p className="font-bold uppercase">{pdfTarget.empleado?.tercero?.nombre}</p>
                        <p className="text-[10px] text-slate-500">Recibí Conforme y a Paz y Salvo</p>
                      </div>
                    </div>
                  </div>
                  <div className="pt-3 border-t border-slate-200 flex justify-between text-[10px] text-slate-400">
                    <span>Generado desde Edatia ERP · Módulo RRHH y Nómina</span>
                    <span>Estado: {pdfTarget.estado}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
