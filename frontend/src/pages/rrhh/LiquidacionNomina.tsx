import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import {
  getNominas,
  getNominaById,
  createNominaPeriodo,
  recalcularNominaPeriodo,
  aprobarNominaPeriodo,
  pagarNominaPeriodo,
  anularNominaPeriodo,
  NominaEmpleado,
} from '../../services/rrhh.service'
import { getCajasBancos } from '../../services/erp.service'
import { getApiError } from '../../services/api'
import { formatCOP, formatDate, getFechaLocalISO } from '../../lib/utils'
import { ColillaNominaModal } from './ColillaNominaModal'
import {
  Plus,
  RefreshCw,
  CheckCircle2,
  Wallet,
  FileText,
  Printer,
  XCircle,
  X,
  ArrowLeft,
  Calculator,
  Shield,
} from 'lucide-react'

const ESTADO_BADGE: Record<string, string> = {
  BORRADOR: 'bg-amber-50 text-amber-700 border-amber-200',
  APROBADA: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  PAGADA: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  ANULADA: 'bg-rose-50 text-rose-700 border-rose-200',
}

function defaultPeriodDates(frecuencia: string, anio: number, mes: number, numPer: number) {
  const pad = (n: number) => String(n).padStart(2, '0')
  const lastDay = new Date(Date.UTC(anio, mes, 0)).getUTCDate()
  if (frecuencia === 'MENSUAL') {
    return {
      fechaInicio: `${anio}-${pad(mes)}-01`,
      fechaFin: `${anio}-${pad(mes)}-${pad(lastDay)}`,
      fechaPago: `${anio}-${pad(mes)}-${pad(lastDay)}`,
      diasPeriodo: 30,
    }
  }
  if (frecuencia === 'SEMANAL') {
    const startDay = Math.min(lastDay, (numPer - 1) * 7 + 1)
    const endDay = Math.min(lastDay, startDay + 6)
    return {
      fechaInicio: `${anio}-${pad(mes)}-${pad(startDay)}`,
      fechaFin: `${anio}-${pad(mes)}-${pad(endDay)}`,
      fechaPago: `${anio}-${pad(mes)}-${pad(endDay)}`,
      diasPeriodo: 7,
    }
  }
  // QUINCENAL
  if (numPer === 1) {
    return {
      fechaInicio: `${anio}-${pad(mes)}-01`,
      fechaFin: `${anio}-${pad(mes)}-15`,
      fechaPago: `${anio}-${pad(mes)}-15`,
      diasPeriodo: 15,
    }
  }
  return {
    fechaInicio: `${anio}-${pad(mes)}-16`,
    fechaFin: `${anio}-${pad(mes)}-${pad(lastDay)}`,
    fechaPago: `${anio}-${pad(mes)}-${pad(lastDay)}`,
    diasPeriodo: 15,
  }
}

export function LiquidacionNomina() {
  const qc = useQueryClient()
  const now = new Date()
  const initYear = now.getFullYear()
  const initMonth = now.getMonth() + 1
  const initDates = defaultPeriodDates('QUINCENAL', initYear, initMonth, now.getDate() <= 15 ? 1 : 2)

  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [detailTab, setDetailTab] = useState<'resumen' | 'pila' | 'contable'>('resumen')
  const [newModal, setNewModal] = useState(false)
  const [payModal, setPayModal] = useState(false)
  const [anularModal, setAnularModal] = useState(false)
  const [colillaTarget, setColillaTarget] = useState<{ mode: 'COLILLA' | 'PLANILLA'; emp?: NominaEmpleado | null } | null>(null)

  const [createForm, setCreateForm] = useState({
    frecuencia: 'QUINCENAL',
    anio: initYear,
    mes: initMonth,
    numeroPeriodo: now.getDate() <= 15 ? 1 : 2,
    fechaInicio: initDates.fechaInicio,
    fechaFin: initDates.fechaFin,
    fechaPago: initDates.fechaPago,
    diasPeriodo: initDates.diasPeriodo,
    nombre: '',
    observaciones: '',
  })

  const [payForm, setPayForm] = useState({
    cajaBancoId: '',
    medioPago: 'TRANSFERENCIA',
    fechaPago: getFechaLocalISO(),
    referencia: '',
    notas: '',
  })

  const [anularForm, setAnularForm] = useState({
    motivo: '',
    codigoAutorizacion: '',
  })

  const { data: nominas = [], isLoading } = useQuery({
    queryKey: ['rrhh-nominas'],
    queryFn: () => getNominas(),
  })

  const { data: detalle, isLoading: loadingDet } = useQuery({
    queryKey: ['rrhh-nomina-detalle', selectedId],
    queryFn: () => getNominaById(selectedId!),
    enabled: Boolean(selectedId),
  })

  const { data: cajasBancos = [] } = useQuery({
    queryKey: ['cajas-bancos'],
    queryFn: getCajasBancos,
    enabled: payModal,
  })

  const updateDatesPreset = (frecuencia: string, anio: number, mes: number, numPer: number) => {
    const d = defaultPeriodDates(frecuencia, anio, mes, numPer)
    setCreateForm((prev) => ({
      ...prev,
      frecuencia,
      anio,
      mes,
      numeroPeriodo: numPer,
      ...d,
    }))
  }

  const createMut = useMutation({
    mutationFn: () =>
      createNominaPeriodo({
        frecuencia: createForm.frecuencia,
        anio: Number(createForm.anio),
        mes: Number(createForm.mes),
        numeroPeriodo: Number(createForm.numeroPeriodo),
        fechaInicio: createForm.fechaInicio,
        fechaFin: createForm.fechaFin,
        fechaPago: createForm.fechaPago,
        diasPeriodo: Number(createForm.diasPeriodo),
        nombre: createForm.nombre.trim() || undefined,
        observaciones: createForm.observaciones.trim() || undefined,
      }),
    onSuccess: (created) => {
      toast.success(`Nómina ${created.numero} liquidada en borrador`)
      qc.invalidateQueries({ queryKey: ['rrhh-nominas'] })
      qc.invalidateQueries({ queryKey: ['rrhh-dashboard'] })
      setNewModal(false)
      setSelectedId(created.id)
    },
    onError: (err) => toast.error(getApiError(err, 'No se pudo generar la nómina')),
  })

  const recalcMut = useMutation({
    mutationFn: (id: number) => recalcularNominaPeriodo(id),
    onSuccess: () => {
      toast.success('Nómina recalculada con novedades y préstamos vigentes')
      qc.invalidateQueries({ queryKey: ['rrhh-nomina-detalle', selectedId] })
      qc.invalidateQueries({ queryKey: ['rrhh-nominas'] })
    },
    onError: (err) => toast.error(getApiError(err, 'Error al recalcular')),
  })

  const aprobarMut = useMutation({
    mutationFn: (id: number) => aprobarNominaPeriodo(id, { generarComprobanteContable: true }),
    onSuccess: (res) => {
      toast.success(
        res.comprobante
          ? `Nómina aprobada y causada en Contabilidad (${res.comprobante.numero})`
          : 'Nómina aprobada correctamente',
      )
      qc.invalidateQueries({ queryKey: ['rrhh-nomina-detalle', selectedId] })
      qc.invalidateQueries({ queryKey: ['rrhh-nominas'] })
      qc.invalidateQueries({ queryKey: ['rrhh-dashboard'] })
    },
    onError: (err) => toast.error(getApiError(err, 'Error al aprobar nómina')),
  })

  const pagarMut = useMutation({
    mutationFn: () => {
      if (!selectedId || !payForm.cajaBancoId) throw new Error('Selecciona la Caja o Banco de pago')
      return pagarNominaPeriodo(selectedId, {
        cajaBancoId: Number(payForm.cajaBancoId),
        medioPago: payForm.medioPago,
        fechaPago: payForm.fechaPago,
        referencia: payForm.referencia.trim() || undefined,
        notas: payForm.notas.trim() || undefined,
      })
    },
    onSuccess: (res) => {
      toast.success(`Pago registrado en Tesorería (${res.egreso?.numero || 'CE'})`)
      qc.invalidateQueries({ queryKey: ['rrhh-nomina-detalle', selectedId] })
      qc.invalidateQueries({ queryKey: ['rrhh-nominas'] })
      qc.invalidateQueries({ queryKey: ['rrhh-dashboard'] })
      setPayModal(false)
    },
    onError: (err: any) => toast.error(err?.response ? getApiError(err) : err?.message || 'Error al registrar pago'),
  })

  const anularMut = useMutation({
    mutationFn: () => {
      if (!selectedId) throw new Error('Nómina no seleccionada')
      return anularNominaPeriodo(selectedId, {
        motivo: anularForm.motivo.trim() || 'Anulación manual',
        codigoAutorizacion: anularForm.codigoAutorizacion.trim() || undefined,
      })
    },
    onSuccess: () => {
      toast.success('Nómina anulada correctamente')
      qc.invalidateQueries({ queryKey: ['rrhh-nomina-detalle', selectedId] })
      qc.invalidateQueries({ queryKey: ['rrhh-nominas'] })
      qc.invalidateQueries({ queryKey: ['rrhh-dashboard'] })
      setAnularModal(false)
      setAnularForm({ motivo: '', codigoAutorizacion: '' })
    },
    onError: (err) => toast.error(getApiError(err, 'No se pudo anular la nómina')),
  })

  // ── VISTA DETALLE DE UNA NÓMINA ───────────────────────────────────────────
  if (selectedId) {
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setSelectedId(null)}
              className="p-2 rounded-xl bg-white border border-slate-200 text-slate-600 hover:text-indigo-600 hover:border-indigo-300"
            >
              <ArrowLeft size={16} />
            </button>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-extrabold text-slate-900">
                  {detalle ? `${detalle.numero} — ${detalle.nombre}` : 'Cargando nómina...'}
                </h1>
                {detalle && (
                  <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${ESTADO_BADGE[detalle.estado] || ''}`}>
                    {detalle.estado}
                  </span>
                )}
              </div>
              {detalle && (
                <p className="text-xs text-slate-500 mt-0.5">
                  Período {formatDate(detalle.fechaInicio)} al {formatDate(detalle.fechaFin)} · Pago: {formatDate(detalle.fechaPago)}
                  {detalle.comprobante && ` · Contabilidad: ${detalle.comprobante.numero}`}
                  {detalle.egreso && ` · Egreso: ${detalle.egreso.numero}`}
                </p>
              )}
            </div>
          </div>

          {detalle && (
            <div className="flex flex-wrap items-center gap-2">
              {detalle.estado === 'BORRADOR' && (
                <>
                  <button
                    onClick={() => recalcMut.mutate(detalle.id)}
                    disabled={recalcMut.isPending}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:border-indigo-300 text-slate-700 text-xs font-bold"
                  >
                    <RefreshCw size={14} className={recalcMut.isPending ? 'animate-spin' : ''} />
                    <span>Recalcular</span>
                  </button>
                  <button
                    onClick={() => {
                      if (window.confirm('¿Aprobar esta nómina? Se aplicarán novedades/préstamos y se causará en Contabilidad.')) {
                        aprobarMut.mutate(detalle.id)
                      }
                    }}
                    disabled={aprobarMut.isPending}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-sm"
                  >
                    <CheckCircle2 size={14} />
                    <span>{aprobarMut.isPending ? 'Aprobando...' : 'Aprobar y Causar'}</span>
                  </button>
                </>
              )}

              {detalle.estado === 'APROBADA' && (
                <button
                  onClick={() => setPayModal(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm"
                >
                  <Wallet size={14} />
                  <span>Registrar Pago (CE)</span>
                </button>
              )}

              <button
                onClick={() => setColillaTarget({ mode: 'PLANILLA', emp: null })}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:border-indigo-300 text-slate-700 text-xs font-bold"
              >
                <Printer size={14} />
                <span>Planilla PDF</span>
              </button>

              {detalle.estado !== 'ANULADA' && (
                <button
                  onClick={() => setAnularModal(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold"
                >
                  <XCircle size={14} />
                  <span>Anular</span>
                </button>
              )}
            </div>
          )}
        </div>

        {loadingDet || !detalle ? (
          <div className="p-12 text-center text-sm text-slate-500">Cargando liquidación...</div>
        ) : (
          <>
            {/* KPIs del período */}
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
              <div className="bg-white rounded-2xl border border-slate-200/80 p-4">
                <p className="text-[11px] font-bold uppercase text-slate-400">Total Devengado</p>
                <p className="text-xl font-black text-slate-900 mt-1">{formatCOP(detalle.totalDevengado)}</p>
              </div>
              <div className="bg-white rounded-2xl border border-slate-200/80 p-4">
                <p className="text-[11px] font-bold uppercase text-slate-400">Total Deducciones</p>
                <p className="text-xl font-black text-rose-600 mt-1">{formatCOP(detalle.totalDeducciones)}</p>
              </div>
              <div className="bg-indigo-600 text-white rounded-2xl p-4 shadow-sm">
                <p className="text-[11px] font-bold uppercase text-indigo-100">Neto a Pagar</p>
                <p className="text-xl font-black mt-1">{formatCOP(detalle.totalNeto)}</p>
              </div>
              <div className="bg-white rounded-2xl border border-slate-200/80 p-4">
                <p className="text-[11px] font-bold uppercase text-slate-400">Aportes + Provisiones</p>
                <p className="text-xl font-black text-slate-900 mt-1">
                  {formatCOP(Number(detalle.totalAportesEmpleador) + Number(detalle.totalProvisiones))}
                </p>
              </div>
              <div className="bg-white rounded-2xl border border-slate-200/80 p-4">
                <p className="text-[11px] font-bold uppercase text-slate-400">Costo Total Empresa</p>
                <p className="text-xl font-black text-emerald-700 mt-1">{formatCOP(detalle.costoTotalEmpresa)}</p>
              </div>
            </div>

            {/* Sub-tabs */}
            <div className="flex gap-2 border-b border-slate-200">
              <button
                onClick={() => setDetailTab('resumen')}
                className={`px-4 py-2 text-xs font-bold border-b-2 ${detailTab === 'resumen' ? 'border-indigo-600 text-indigo-600' : 'border-transparent text-slate-500'}`}
              >
                Colillas por Empleado ({detalle.empleados?.length || 0})
              </button>
              <button
                onClick={() => setDetailTab('pila')}
                className={`px-4 py-2 text-xs font-bold border-b-2 flex items-center gap-1.5 ${detailTab === 'pila' ? 'border-indigo-600 text-indigo-600' : 'border-transparent text-slate-500'}`}
              >
                <Shield size={13} /> Aportes Patronales y Provisiones (Pre-PILA)
              </button>
              <button
                onClick={() => setDetailTab('contable')}
                className={`px-4 py-2 text-xs font-bold border-b-2 flex items-center gap-1.5 ${detailTab === 'contable' ? 'border-indigo-600 text-indigo-600' : 'border-transparent text-slate-500'}`}
              >
                <Calculator size={13} /> Comprobante Contable
              </button>
            </div>

            {detailTab === 'resumen' && (
              <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500 border-b border-slate-200/70">
                      <tr>
                        <th className="text-left px-4 py-3 font-bold">Empleado</th>
                        <th className="text-center px-2 py-3 font-bold">Días</th>
                        <th className="text-right px-3 py-3 font-bold">Sueldo Per.</th>
                        <th className="text-right px-3 py-3 font-bold">Aux. Trans.</th>
                        <th className="text-right px-3 py-3 font-bold">Otros Dev.</th>
                        <th className="text-right px-3 py-3 font-bold">Devengado</th>
                        <th className="text-right px-3 py-3 font-bold">Deducciones</th>
                        <th className="text-right px-3 py-3 font-bold">Neto a Pagar</th>
                        <th className="text-right px-4 py-3 font-bold">Colilla</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {(detalle.empleados || []).map((ne) => (
                        <tr key={ne.id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3">
                            <p className="font-bold text-slate-900">{ne.empleado?.tercero?.nombre}</p>
                            <p className="text-[11px] text-slate-500">
                              {ne.empleado?.codigo} · {ne.empleado?.cargo} · IBC: {formatCOP(ne.ibc)}
                            </p>
                          </td>
                          <td className="px-2 py-3 text-center font-bold text-slate-700">{ne.diasTrabajados}</td>
                          <td className="px-3 py-3 text-right text-slate-700">{formatCOP(ne.salarioBasePeriodo)}</td>
                          <td className="px-3 py-3 text-right text-slate-700">{formatCOP(ne.auxilioTransporte)}</td>
                          <td className="px-3 py-3 text-right text-emerald-700 font-semibold">{formatCOP(ne.totalOtrosDevengados)}</td>
                          <td className="px-3 py-3 text-right font-bold text-slate-900">{formatCOP(ne.totalDevengado)}</td>
                          <td className="px-3 py-3 text-right font-bold text-rose-600">{formatCOP(ne.totalDeducciones)}</td>
                          <td className="px-3 py-3 text-right font-black text-indigo-700">{formatCOP(ne.netoPagar)}</td>
                          <td className="px-4 py-3 text-right">
                            <button
                              onClick={() => setColillaTarget({ mode: 'COLILLA', emp: ne })}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold"
                            >
                              <FileText size={13} /> Colilla PDF
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {detailTab === 'pila' && (
              <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-500 border-b border-slate-200/70">
                      <tr>
                        <th className="text-left px-3 py-3 font-bold">Empleado</th>
                        <th className="text-right px-2 py-3 font-bold">IBC</th>
                        <th className="text-right px-2 py-3 font-bold">EPS Empr.</th>
                        <th className="text-right px-2 py-3 font-bold">Pensión 12%</th>
                        <th className="text-right px-2 py-3 font-bold">ARL</th>
                        <th className="text-right px-2 py-3 font-bold">CCF 4%</th>
                        <th className="text-right px-2 py-3 font-bold">SENA+ICBF</th>
                        <th className="text-right px-2 py-3 font-bold">Cesant.+Int</th>
                        <th className="text-right px-2 py-3 font-bold">Prima</th>
                        <th className="text-right px-2 py-3 font-bold">Vacaciones</th>
                        <th className="text-right px-3 py-3 font-bold">Costo Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {(detalle.empleados || []).map((ne) => (
                        <tr key={ne.id} className="hover:bg-slate-50/70">
                          <td className="px-3 py-2.5 font-bold text-slate-800">{ne.empleado?.tercero?.nombre}</td>
                          <td className="px-2 py-2.5 text-right">{formatCOP(ne.ibc)}</td>
                          <td className="px-2 py-2.5 text-right">{formatCOP(ne.epsEmpleador)}</td>
                          <td className="px-2 py-2.5 text-right">{formatCOP(ne.pensionEmpleador)}</td>
                          <td className="px-2 py-2.5 text-right">{formatCOP(ne.arlEmpleador)}</td>
                          <td className="px-2 py-2.5 text-right">{formatCOP(ne.ccfEmpleador)}</td>
                          <td className="px-2 py-2.5 text-right">{formatCOP(Number(ne.senaEmpleador) + Number(ne.icbfEmpleador))}</td>
                          <td className="px-2 py-2.5 text-right">{formatCOP(Number(ne.provCesantias) + Number(ne.provInteresesCesantias))}</td>
                          <td className="px-2 py-2.5 text-right">{formatCOP(ne.provPrima)}</td>
                          <td className="px-2 py-2.5 text-right">{formatCOP(ne.provVacaciones)}</td>
                          <td className="px-3 py-2.5 text-right font-black text-emerald-700">{formatCOP(ne.costoTotalEmpresa)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {detailTab === 'contable' && (
              <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs">
                {!detalle.comprobante ? (
                  <p className="text-sm text-slate-500 text-center py-6">
                    El comprobante contable se genera automáticamente al presionar <strong>Aprobar y Causar</strong>.
                  </p>
                ) : (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <div>
                        <h3 className="text-sm font-extrabold text-slate-900">
                          Comprobante Contable {detalle.comprobante.numero}
                        </h3>
                        <p className="text-xs text-slate-500">Asiento de causación en partida doble (PUC Decreto 2650)</p>
                      </div>
                      <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 text-xs font-bold">
                        {detalle.comprobante.estado || 'APROBADO'}
                      </span>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead className="bg-slate-50 text-[10px] uppercase text-slate-500 border-b border-slate-200">
                          <tr>
                            <th className="text-left px-3 py-2 font-bold">Cuenta PUC</th>
                            <th className="text-left px-3 py-2 font-bold">Descripción</th>
                            <th className="text-right px-3 py-2 font-bold">Débito</th>
                            <th className="text-right px-3 py-2 font-bold">Crédito</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {(detalle.comprobante.lineas || []).map((l: any) => (
                            <tr key={l.id}>
                              <td className="px-3 py-2 font-mono font-bold text-slate-800">
                                {l.cuenta?.codigo} — {l.cuenta?.nombre}
                              </td>
                              <td className="px-3 py-2 text-slate-600">{l.descripcion}</td>
                              <td className="px-3 py-2 text-right font-semibold text-slate-900">
                                {Number(l.debito) > 0 ? formatCOP(l.debito) : ''}
                              </td>
                              <td className="px-3 py-2 text-right font-semibold text-slate-900">
                                {Number(l.credito) > 0 ? formatCOP(l.credito) : ''}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            )}
          </>
        )}

        {/* Modal Pagar Nómina */}
        {payModal && detalle && (
          <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-extrabold text-slate-900">Registrar Pago de Nómina</h3>
                <button onClick={() => setPayModal(false)} className="p-1 text-slate-400 hover:text-slate-700"><X size={18} /></button>
              </div>
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3.5 text-center">
                <p className="text-xs font-bold text-emerald-800">Total Neto a Desembolsar</p>
                <p className="text-2xl font-black text-emerald-700">{formatCOP(detalle.totalNeto)}</p>
              </div>
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Caja o Cuenta Bancaria *</label>
                  <select
                    value={payForm.cajaBancoId}
                    onChange={(e) => setPayForm({ ...payForm, cajaBancoId: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white"
                  >
                    <option value="">Seleccionar caja o banco...</option>
                    {cajasBancos.filter((c: any) => c.activo !== false).map((c: any) => (
                      <option key={c.id} value={c.id}>{c.nombre} ({c.tipo})</option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Medio de Pago</label>
                    <select
                      value={payForm.medioPago}
                      onChange={(e) => setPayForm({ ...payForm, medioPago: e.target.value })}
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white"
                    >
                      <option value="TRANSFERENCIA">Transferencia</option>
                      <option value="EFECTIVO">Efectivo</option>
                      <option value="CHEQUE">Cheque</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Fecha de Pago</label>
                    <input
                      type="date"
                      value={payForm.fechaPago}
                      onChange={(e) => setPayForm({ ...payForm, fechaPago: e.target.value })}
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Referencia / Comprobante Bancario</label>
                  <input
                    type="text"
                    value={payForm.referencia}
                    onChange={(e) => setPayForm({ ...payForm, referencia: e.target.value })}
                    placeholder="Ej: Lote Dispersión Bancolombia #104"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button onClick={() => setPayModal(false)} className="px-4 py-2 text-xs font-bold text-slate-600">Cancelar</button>
                <button
                  disabled={pagarMut.isPending}
                  onClick={() => pagarMut.mutate()}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold disabled:opacity-50"
                >
                  {pagarMut.isPending ? 'Registrando...' : 'Confirmar Pago y Generar CE'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Modal Anular */}
        {anularModal && detalle && (
          <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-6 space-y-4">
              <h3 className="text-base font-extrabold text-rose-700">Anular Nómina {detalle.numero}</h3>
              <p className="text-xs text-slate-600">
                Al anular se liberan las novedades, se revierten cuotas de préstamos y se anulan comprobantes asociados.
              </p>
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Motivo de anulación</label>
                  <input
                    type="text"
                    value={anularForm.motivo}
                    onChange={(e) => setAnularForm({ ...anularForm, motivo: e.target.value })}
                    placeholder="Ej: Error en horas extras..."
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                  />
                </div>
                {detalle.estado !== 'BORRADOR' && (
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Código de Autorización de Anulación *</label>
                    <input
                      type="password"
                      value={anularForm.codigoAutorizacion}
                      onChange={(e) => setAnularForm({ ...anularForm, codigoAutorizacion: e.target.value })}
                      placeholder="Código configurado en Seguridad"
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                    />
                  </div>
                )}
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button onClick={() => setAnularModal(false)} className="px-4 py-2 text-xs font-bold text-slate-600">Cancelar</button>
                <button
                  disabled={anularMut.isPending}
                  onClick={() => anularMut.mutate()}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold"
                >
                  {anularMut.isPending ? 'Anulando...' : 'Confirmar Anulación'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Modal PDF Colilla / Planilla */}
        {colillaTarget && detalle && (
          <ColillaNominaModal
            periodo={detalle}
            nominaEmpleado={colillaTarget.emp}
            mode={colillaTarget.mode}
            onClose={() => setColillaTarget(null)}
          />
        )}
      </div>
    )
  }

  // ── VISTA LISTADO DE PERÍODOS DE NÓMINA ───────────────────────────────────
  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Liquidación de Nómina</h1>
          <p className="text-sm text-slate-500">
            Calcula nóminas quincenales, mensuales o semanales con ley laboral colombiana, colillas PDF, causación PUC y egreso bancario.
          </p>
        </div>
        <button
          onClick={() => setNewModal(true)}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold shadow-sm"
        >
          <Plus size={16} />
          <span>Nueva Liquidación</span>
        </button>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        {isLoading ? (
          <div className="p-10 text-center text-sm text-slate-500">Cargando períodos de nómina...</div>
        ) : nominas.length === 0 ? (
          <div className="p-14 text-center">
            <FileText size={38} className="mx-auto text-slate-300 mb-3" />
            <h3 className="text-base font-bold text-slate-800">Sin liquidaciones de nómina todavía</h3>
            <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
              Haz clic en <strong>Nueva Liquidación</strong> para calcular automáticamente sueldos, auxilio de transporte, novedades, salud, pensión, ARL y provisiones.
            </p>
            <button
              onClick={() => setNewModal(true)}
              className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700"
            >
              <Plus size={14} /> Generar Primera Nómina
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500 border-b border-slate-200/70">
                <tr>
                  <th className="text-left px-4 py-3 font-bold">Número / Período</th>
                  <th className="text-left px-3 py-3 font-bold">Fechas</th>
                  <th className="text-center px-3 py-3 font-bold">Empl.</th>
                  <th className="text-right px-3 py-3 font-bold">Devengado</th>
                  <th className="text-right px-3 py-3 font-bold">Deducciones</th>
                  <th className="text-right px-3 py-3 font-bold">Neto a Pagar</th>
                  <th className="text-right px-3 py-3 font-bold">Costo Empresa</th>
                  <th className="text-center px-3 py-3 font-bold">Estado</th>
                  <th className="text-right px-4 py-3 font-bold">Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {nominas.map((n) => (
                  <tr key={n.id} className="hover:bg-slate-50/80 cursor-pointer" onClick={() => setSelectedId(n.id)}>
                    <td className="px-4 py-3">
                      <p className="font-extrabold text-indigo-700">{n.numero}</p>
                      <p className="text-xs text-slate-600">{n.nombre}</p>
                    </td>
                    <td className="px-3 py-3 text-xs text-slate-600">
                      <p>{formatDate(n.fechaInicio)} — {formatDate(n.fechaFin)}</p>
                      <p className="text-[11px] text-slate-400">Pago: {formatDate(n.fechaPago)}</p>
                    </td>
                    <td className="px-3 py-3 text-center font-bold text-slate-700">{n.totalEmpleados}</td>
                    <td className="px-3 py-3 text-right font-semibold text-slate-700">{formatCOP(n.totalDevengado)}</td>
                    <td className="px-3 py-3 text-right text-rose-600 font-semibold">{formatCOP(n.totalDeducciones)}</td>
                    <td className="px-3 py-3 text-right font-black text-slate-900">{formatCOP(n.totalNeto)}</td>
                    <td className="px-3 py-3 text-right text-xs font-bold text-emerald-700">{formatCOP(n.costoTotalEmpresa)}</td>
                    <td className="px-3 py-3 text-center">
                      <span className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${ESTADO_BADGE[n.estado] || ''}`}>
                        {n.estado}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        onClick={(e) => {
                          e.stopPropagation()
                          setSelectedId(n.id)
                        }}
                        className="px-3 py-1.5 rounded-lg bg-indigo-50 text-indigo-700 hover:bg-indigo-100 text-xs font-bold"
                      >
                        Abrir
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal Crear Período de Nómina */}
      {newModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-extrabold text-slate-900">Nueva Liquidación de Nómina</h3>
                <p className="text-xs text-slate-500">Se calcularán automáticamente todos los empleados activos y sus novedades pendientes.</p>
              </div>
              <button onClick={() => setNewModal(false)} className="p-1 text-slate-400 hover:text-slate-700"><X size={18} /></button>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Frecuencia</label>
                <select
                  value={createForm.frecuencia}
                  onChange={(e) => updateDatesPreset(e.target.value, createForm.anio, createForm.mes, 1)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white"
                >
                  <option value="QUINCENAL">Quincenal</option>
                  <option value="MENSUAL">Mensual</option>
                  <option value="SEMANAL">Semanal</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Año</label>
                <input
                  type="number"
                  value={createForm.anio}
                  onChange={(e) => updateDatesPreset(createForm.frecuencia, Number(e.target.value), createForm.mes, createForm.numeroPeriodo)}
                  className="w-full px-3 py-2 text-sm font-bold border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Mes</label>
                <select
                  value={createForm.mes}
                  onChange={(e) => updateDatesPreset(createForm.frecuencia, createForm.anio, Number(e.target.value), createForm.numeroPeriodo)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white"
                >
                  {['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'].map((m, i) => (
                    <option key={i + 1} value={i + 1}>{m}</option>
                  ))}
                </select>
              </div>
            </div>

            {createForm.frecuencia !== 'MENSUAL' && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    {createForm.frecuencia === 'QUINCENAL' ? 'Quincena' : 'Semana'}
                  </label>
                  <select
                    value={createForm.numeroPeriodo}
                    onChange={(e) => updateDatesPreset(createForm.frecuencia, createForm.anio, createForm.mes, Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white"
                  >
                    {createForm.frecuencia === 'QUINCENAL' ? (
                      <>
                        <option value={1}>1ra Quincena (1 al 15)</option>
                        <option value={2}>2da Quincena (16 al fin de mes)</option>
                      </>
                    ) : (
                      [1, 2, 3, 4].map((s) => <option key={s} value={s}>Semana {s}</option>)
                    )}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Días a Liquidar</label>
                  <input
                    type="number"
                    min="1"
                    max="30"
                    value={createForm.diasPeriodo}
                    onChange={(e) => setCreateForm({ ...createForm, diasPeriodo: Number(e.target.value) })}
                    className="w-full px-3 py-2 text-sm font-bold border border-slate-200 rounded-xl"
                  />
                </div>
              </div>
            )}

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Desde</label>
                <input
                  type="date"
                  value={createForm.fechaInicio}
                  onChange={(e) => setCreateForm({ ...createForm, fechaInicio: e.target.value })}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Hasta</label>
                <input
                  type="date"
                  value={createForm.fechaFin}
                  onChange={(e) => setCreateForm({ ...createForm, fechaFin: e.target.value })}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Fecha Pago</label>
                <input
                  type="date"
                  value={createForm.fechaPago}
                  onChange={(e) => setCreateForm({ ...createForm, fechaPago: e.target.value })}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Nombre descriptivo (opcional)</label>
              <input
                type="text"
                value={createForm.nombre}
                onChange={(e) => setCreateForm({ ...createForm, nombre: e.target.value })}
                placeholder="Se autogenera si lo dejas vacío"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
              />
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
              <button onClick={() => setNewModal(false)} className="px-4 py-2 text-xs font-bold text-slate-600">Cancelar</button>
              <button
                disabled={createMut.isPending}
                onClick={() => createMut.mutate()}
                className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold disabled:opacity-50"
              >
                {createMut.isPending ? 'Calculando...' : 'Calcular Nómina'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
