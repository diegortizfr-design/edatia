import { useMemo, useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import {
  getEmpleados,
  getConceptosNomina,
  getNovedadesNomina,
  createNovedadNomina,
  deleteNovedadNomina,
  getPrestamosEmpleados,
  createPrestamoEmpleado,
  updatePrestamoEmpleado,
  getParametrosNomina,
} from '../../services/rrhh.service'
import { getApiError } from '../../services/api'
import { formatCOP, formatDate, getFechaLocalISO } from '../../lib/utils'
import { Clock, Plus, Trash2, Wallet, X, CheckCircle2 } from 'lucide-react'

export function Novedades() {
  const qc = useQueryClient()
  const [tab, setTab] = useState<'novedades' | 'prestamos'>('novedades')
  const [estadoNov, setEstadoNov] = useState('PENDIENTE')
  const [novModal, setNovModal] = useState(false)
  const [prestModal, setPrestModal] = useState(false)

  const [novForm, setNovForm] = useState({
    empleadoId: '',
    conceptoId: '',
    fecha: getFechaLocalISO(),
    cantidad: '1',
    valorTotal: '',
    observacion: '',
  })

  const [prestForm, setPrestForm] = useState({
    empleadoId: '',
    fechaDesembolso: getFechaLocalISO(),
    concepto: 'Anticipo / Préstamo de nómina',
    montoTotal: '',
    cuotasTotales: '2',
    descuentoAutomatico: true,
    observaciones: '',
  })

  const { data: empleados = [] } = useQuery({
    queryKey: ['rrhh-empleados', 'ACTIVO', ''],
    queryFn: () => getEmpleados({ estado: 'ACTIVO' }),
  })

  const { data: conceptos = [] } = useQuery({
    queryKey: ['rrhh-conceptos'],
    queryFn: () => getConceptosNomina(),
  })

  const { data: paramData } = useQuery({
    queryKey: ['rrhh-parametros', new Date().getFullYear()],
    queryFn: () => getParametrosNomina(new Date().getFullYear()),
  })

  const { data: novedades = [], isLoading: loadingNov } = useQuery({
    queryKey: ['rrhh-novedades', estadoNov],
    queryFn: () => getNovedadesNomina({ estado: estadoNov }),
  })

  const { data: prestamos = [], isLoading: loadingPrest } = useQuery({
    queryKey: ['rrhh-prestamos'],
    queryFn: () => getPrestamosEmpleados({ estado: 'TODOS' }),
  })

  const conceptosManuales = useMemo(
    () => conceptos.filter((c) => c.activo && !c.esSistema),
    [conceptos],
  )

  const selectedEmp = useMemo(
    () => empleados.find((e) => String(e.id) === String(novForm.empleadoId)),
    [empleados, novForm.empleadoId],
  )
  const selectedConcept = useMemo(
    () => conceptosManuales.find((c) => String(c.id) === String(novForm.conceptoId)),
    [conceptosManuales, novForm.conceptoId],
  )

  const autoCalc = useMemo(() => {
    if (!selectedEmp || !selectedConcept) return null
    const salario = Number(selectedEmp.salarioBase || 0)
    const horasMes = Number(paramData?.actual?.horasMesLegal || 220)
    const smmlv = Number(paramData?.actual?.smmlv || 1423500)
    const cant = Number(novForm.cantidad || 0)
    if (cant <= 0) return null

    if (selectedConcept.factorHora && Number(selectedConcept.factorHora) > 0) {
      const horaOrd = salario / horasMes
      const unit = Math.round(horaOrd * Number(selectedConcept.factorHora))
      return { unit, total: Math.round(horaOrd * Number(selectedConcept.factorHora) * cant), unidad: 'horas' }
    }
    if (selectedConcept.codigo === 'INCAP_EPS') {
      const unit = Math.round(Math.max((salario / 30) * 0.6667, smmlv / 30))
      return { unit, total: Math.round(unit * cant), unidad: 'días' }
    }
    if (selectedConcept.codigo === 'LIC_NOREM' || selectedConcept.codigo === 'LIC_REM') {
      const unit = Math.round(salario / 30)
      return { unit, total: Math.round(unit * cant), unidad: 'días' }
    }
    return null
  }, [selectedEmp, selectedConcept, novForm.cantidad, paramData])

  const createNovMut = useMutation({
    mutationFn: () => {
      if (!novForm.empleadoId || !novForm.conceptoId) {
        throw new Error('Selecciona empleado y concepto')
      }
      const payload: any = {
        empleadoId: Number(novForm.empleadoId),
        conceptoId: Number(novForm.conceptoId),
        fecha: novForm.fecha,
        cantidad: Number(novForm.cantidad || 1),
        observacion: novForm.observacion.trim() || undefined,
      }
      if (novForm.valorTotal && Number(novForm.valorTotal) > 0) {
        payload.valorTotal = Number(novForm.valorTotal)
      }
      return createNovedadNomina(payload)
    },
    onSuccess: () => {
      toast.success('Novedad registrada')
      qc.invalidateQueries({ queryKey: ['rrhh-novedades'] })
      qc.invalidateQueries({ queryKey: ['rrhh-dashboard'] })
      setNovModal(false)
      setNovForm({
        empleadoId: '',
        conceptoId: '',
        fecha: getFechaLocalISO(),
        cantidad: '1',
        valorTotal: '',
        observacion: '',
      })
    },
    onError: (err: any) => toast.error(err?.response ? getApiError(err) : err?.message || 'Error al registrar'),
  })

  const deleteNovMut = useMutation({
    mutationFn: (id: number) => deleteNovedadNomina(id),
    onSuccess: () => {
      toast.success('Novedad eliminada')
      qc.invalidateQueries({ queryKey: ['rrhh-novedades'] })
      qc.invalidateQueries({ queryKey: ['rrhh-dashboard'] })
    },
    onError: (err) => toast.error(getApiError(err, 'No se pudo eliminar')),
  })

  const createPrestMut = useMutation({
    mutationFn: () => {
      if (!prestForm.empleadoId || !prestForm.montoTotal) {
        throw new Error('Selecciona empleado y monto del préstamo')
      }
      return createPrestamoEmpleado({
        empleadoId: Number(prestForm.empleadoId),
        fechaDesembolso: prestForm.fechaDesembolso,
        concepto: prestForm.concepto.trim() || 'Préstamo empleado',
        montoTotal: Number(prestForm.montoTotal),
        cuotasTotales: Number(prestForm.cuotasTotales || 1),
        descuentoAutomatico: prestForm.descuentoAutomatico,
        observaciones: prestForm.observaciones.trim() || undefined,
      })
    },
    onSuccess: () => {
      toast.success('Préstamo registrado con descuento automático')
      qc.invalidateQueries({ queryKey: ['rrhh-prestamos'] })
      qc.invalidateQueries({ queryKey: ['rrhh-dashboard'] })
      setPrestModal(false)
      setPrestForm({
        empleadoId: '',
        fechaDesembolso: getFechaLocalISO(),
        concepto: 'Anticipo / Préstamo de nómina',
        montoTotal: '',
        cuotasTotales: '2',
        descuentoAutomatico: true,
        observaciones: '',
      })
    },
    onError: (err: any) => toast.error(err?.response ? getApiError(err) : err?.message || 'Error al guardar'),
  })

  const markPaidPrestMut = useMutation({
    mutationFn: (id: number) => updatePrestamoEmpleado(id, { estado: 'PAGADO' }),
    onSuccess: () => {
      toast.success('Préstamo marcado como pagado')
      qc.invalidateQueries({ queryKey: ['rrhh-prestamos'] })
      qc.invalidateQueries({ queryKey: ['rrhh-dashboard'] })
    },
  })

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Novedades y Préstamos</h1>
          <p className="text-sm text-slate-500">
            Registra horas extras, recargos, comisiones, bonos, incapacidades y préstamos con cuotas automáticas en nómina.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setPrestModal(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-slate-200 hover:border-indigo-300 text-slate-700 text-sm font-bold shadow-xs"
          >
            <Wallet size={16} />
            <span>Nuevo Préstamo</span>
          </button>
          <button
            onClick={() => setNovModal(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold shadow-sm"
          >
            <Plus size={16} />
            <span>Registrar Novedad</span>
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center justify-between flex-wrap gap-3 border-b border-slate-200">
        <div className="flex gap-2">
          <button
            onClick={() => setTab('novedades')}
            className={`px-4 py-2.5 text-xs font-bold border-b-2 transition-colors flex items-center gap-1.5 ${
              tab === 'novedades' ? 'border-indigo-600 text-indigo-600' : 'border-transparent text-slate-500'
            }`}
          >
            <Clock size={14} /> Novedades de Nómina ({novedades.length})
          </button>
          <button
            onClick={() => setTab('prestamos')}
            className={`px-4 py-2.5 text-xs font-bold border-b-2 transition-colors flex items-center gap-1.5 ${
              tab === 'prestamos' ? 'border-indigo-600 text-indigo-600' : 'border-transparent text-slate-500'
            }`}
          >
            <Wallet size={14} /> Préstamos y Anticipos ({prestamos.length})
          </button>
        </div>

        {tab === 'novedades' && (
          <div className="flex items-center gap-1 pb-2">
            {['PENDIENTE', 'APLICADA', 'TODAS'].map((st) => (
              <button
                key={st}
                onClick={() => setEstadoNov(st)}
                className={`px-3 py-1 rounded-lg text-xs font-bold ${
                  estadoNov === st ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Contenido Tab Novedades */}
      {tab === 'novedades' ? (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
          {loadingNov ? (
            <div className="p-10 text-center text-sm text-slate-500">Cargando novedades...</div>
          ) : novedades.length === 0 ? (
            <div className="p-12 text-center">
              <Clock size={34} className="mx-auto text-slate-300 mb-2" />
              <p className="text-sm font-bold text-slate-700">No hay novedades registradas en este filtro</p>
              <p className="text-xs text-slate-500 mt-1">
                Registra horas extras, comisiones o deducciones para que se incluyan automáticamente en la próxima nómina.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500 border-b border-slate-200/70">
                  <tr>
                    <th className="text-left px-4 py-3 font-bold">Fecha</th>
                    <th className="text-left px-3 py-3 font-bold">Empleado</th>
                    <th className="text-left px-3 py-3 font-bold">Concepto</th>
                    <th className="text-center px-3 py-3 font-bold">Cant.</th>
                    <th className="text-right px-3 py-3 font-bold">Valor Total</th>
                    <th className="text-center px-3 py-3 font-bold">Estado / Nómina</th>
                    <th className="text-right px-4 py-3 font-bold">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {novedades.map((n) => (
                    <tr key={n.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 text-xs font-semibold text-slate-600">{formatDate(n.fecha)}</td>
                      <td className="px-3 py-3">
                        <p className="font-bold text-slate-900">{n.empleado?.tercero?.nombre}</p>
                        <p className="text-[11px] text-slate-500">{n.empleado?.codigo}</p>
                      </td>
                      <td className="px-3 py-3">
                        <span className={`inline-flex px-2 py-0.5 rounded text-[10px] font-bold mr-1.5 ${
                          n.concepto?.tipo === 'DEVENGADO' ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
                        }`}>
                          {n.concepto?.tipo === 'DEVENGADO' ? '+' : '-'}
                        </span>
                        <span className="font-semibold text-slate-800">{n.concepto?.nombre}</span>
                        {n.observacion && <p className="text-[11px] text-slate-500 mt-0.5">{n.observacion}</p>}
                      </td>
                      <td className="px-3 py-3 text-center font-semibold text-slate-700">{Number(n.cantidad)}</td>
                      <td className={`px-3 py-3 text-right font-bold ${
                        n.concepto?.tipo === 'DEVENGADO' ? 'text-emerald-700' : 'text-rose-700'
                      }`}>
                        {n.concepto?.tipo === 'DEVENGADO' ? '+' : '-'}{formatCOP(n.valorTotal)}
                      </td>
                      <td className="px-3 py-3 text-center">
                        <span className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                          n.estado === 'PENDIENTE' ? 'bg-amber-50 text-amber-700' : 'bg-indigo-50 text-indigo-700'
                        }`}>
                          {n.periodo ? n.periodo.numero : n.estado}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        {n.estado === 'PENDIENTE' && (
                          <button
                            onClick={() => deleteNovMut.mutate(n.id)}
                            className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg"
                            title="Eliminar novedad"
                          >
                            <Trash2 size={15} />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        /* Contenido Tab Préstamos */
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
          {loadingPrest ? (
            <div className="p-10 text-center text-sm text-slate-500">Cargando préstamos...</div>
          ) : prestamos.length === 0 ? (
            <div className="p-12 text-center">
              <Wallet size={34} className="mx-auto text-slate-300 mb-2" />
              <p className="text-sm font-bold text-slate-700">No hay préstamos o anticipos registrados</p>
              <p className="text-xs text-slate-500 mt-1">
                Registra préstamos y el motor descontará la cuota automáticamente en cada liquidación de nómina.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500 border-b border-slate-200/70">
                  <tr>
                    <th className="text-left px-4 py-3 font-bold">Empleado</th>
                    <th className="text-left px-3 py-3 font-bold">Concepto / Fecha</th>
                    <th className="text-right px-3 py-3 font-bold">Monto Total</th>
                    <th className="text-center px-3 py-3 font-bold">Cuotas</th>
                    <th className="text-right px-3 py-3 font-bold">Cuota / Saldo</th>
                    <th className="text-center px-3 py-3 font-bold">Estado</th>
                    <th className="text-right px-4 py-3 font-bold">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {prestamos.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <p className="font-bold text-slate-900">{p.empleado?.tercero?.nombre}</p>
                        <p className="text-[11px] text-slate-500">{p.empleado?.codigo}</p>
                      </td>
                      <td className="px-3 py-3">
                        <p className="font-semibold text-slate-800">{p.concepto}</p>
                        <p className="text-[11px] text-slate-500">Desembolso: {formatDate(p.fechaDesembolso)}</p>
                      </td>
                      <td className="px-3 py-3 text-right font-bold text-slate-800">{formatCOP(p.montoTotal)}</td>
                      <td className="px-3 py-3 text-center text-xs font-bold text-slate-700">
                        {p.cuotasPagadas} / {p.cuotasTotales}
                      </td>
                      <td className="px-3 py-3 text-right">
                        <p className="font-bold text-indigo-700">{formatCOP(p.saldoPendiente)}</p>
                        <p className="text-[11px] text-slate-500">Cuota: {formatCOP(p.valorCuota)}</p>
                      </td>
                      <td className="px-3 py-3 text-center">
                        <span className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                          p.estado === 'ACTIVO' ? 'bg-amber-50 text-amber-700' : 'bg-emerald-50 text-emerald-700'
                        }`}>
                          {p.estado}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        {p.estado === 'ACTIVO' && (
                          <button
                            onClick={() => markPaidPrestMut.mutate(p.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 text-xs font-bold"
                          >
                            <CheckCircle2 size={13} /> Saldar
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Modal Registrar Novedad */}
      {novModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-slate-900">Registrar Novedad de Nómina</h3>
              <button onClick={() => setNovModal(false)} className="p-1 text-slate-400 hover:text-slate-700"><X size={18} /></button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Empleado *</label>
                <select
                  value={novForm.empleadoId}
                  onChange={(e) => setNovForm({ ...novForm, empleadoId: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white"
                >
                  <option value="">Seleccionar empleado activo...</option>
                  {empleados.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.tercero?.nombre} ({e.codigo}) — {formatCOP(e.salarioBase)}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Concepto *</label>
                <select
                  value={novForm.conceptoId}
                  onChange={(e) => setNovForm({ ...novForm, conceptoId: e.target.value, valorTotal: '' })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white"
                >
                  <option value="">Seleccionar concepto...</option>
                  <optgroup label="DEVENGADOS (+)">
                    {conceptosManuales.filter((c) => c.tipo === 'DEVENGADO').map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nombre} {c.factorHora ? `(×${Number(c.factorHora)})` : ''}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="DEDUCCIONES (-)">
                    {conceptosManuales.filter((c) => c.tipo === 'DEDUCCION').map((c) => (
                      <option key={c.id} value={c.id}>{c.nombre}</option>
                    ))}
                  </optgroup>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Fecha *</label>
                  <input
                    type="date"
                    value={novForm.fecha}
                    onChange={(e) => setNovForm({ ...novForm, fecha: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Cantidad {autoCalc ? `(${autoCalc.unidad})` : '(horas / días / und)'}
                  </label>
                  <input
                    type="number"
                    min="0.5"
                    step="0.5"
                    value={novForm.cantidad}
                    onChange={(e) => setNovForm({ ...novForm, cantidad: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-bold border border-slate-200 rounded-xl"
                  />
                </div>
              </div>

              {autoCalc && (
                <div className="bg-indigo-50 border border-indigo-200 rounded-xl p-3 text-xs text-indigo-900">
                  <p className="font-bold">Cálculo automático según salario base:</p>
                  <p className="mt-0.5">
                    Valor unitario: <strong>{formatCOP(autoCalc.unit)}</strong> · Total estimado:{' '}
                    <strong className="text-indigo-700">{formatCOP(autoCalc.total)}</strong>
                  </p>
                  <p className="text-[11px] text-indigo-600 mt-0.5">Deja el campo "Valor Manual" vacío para usar este cálculo automático.</p>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Valor Total Manual (COP) {autoCalc ? '(opcional)' : '*'}
                </label>
                <input
                  type="number"
                  min="0"
                  step="100"
                  value={novForm.valorTotal}
                  onChange={(e) => setNovForm({ ...novForm, valorTotal: e.target.value })}
                  placeholder={autoCalc ? `Automático: ${formatCOP(autoCalc.total)}` : 'Ej: 150000'}
                  className="w-full px-3 py-2 text-sm font-bold border border-slate-200 rounded-xl"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Observación</label>
                <input
                  type="text"
                  value={novForm.observacion}
                  onChange={(e) => setNovForm({ ...novForm, observacion: e.target.value })}
                  placeholder="Ej: Comisión meta mensual, horas inventario..."
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
              <button onClick={() => setNovModal(false)} className="px-4 py-2 text-xs font-bold text-slate-600">Cancelar</button>
              <button
                disabled={createNovMut.isPending}
                onClick={() => createNovMut.mutate()}
                className="px-5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700 disabled:opacity-50"
              >
                {createNovMut.isPending ? 'Guardando...' : 'Guardar Novedad'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Nuevo Préstamo */}
      {prestModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-slate-900">Registrar Préstamo o Anticipo</h3>
              <button onClick={() => setPrestModal(false)} className="p-1 text-slate-400 hover:text-slate-700"><X size={18} /></button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Empleado *</label>
                <select
                  value={prestForm.empleadoId}
                  onChange={(e) => setPrestForm({ ...prestForm, empleadoId: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white"
                >
                  <option value="">Seleccionar empleado...</option>
                  {empleados.map((e) => (
                    <option key={e.id} value={e.id}>{e.tercero?.nombre} ({e.codigo})</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Concepto *</label>
                <input
                  type="text"
                  value={prestForm.concepto}
                  onChange={(e) => setPrestForm({ ...prestForm, concepto: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Fecha *</label>
                  <input
                    type="date"
                    value={prestForm.fechaDesembolso}
                    onChange={(e) => setPrestForm({ ...prestForm, fechaDesembolso: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Monto Total *</label>
                  <input
                    type="number"
                    min="1000"
                    step="1000"
                    value={prestForm.montoTotal}
                    onChange={(e) => setPrestForm({ ...prestForm, montoTotal: e.target.value })}
                    placeholder="300000"
                    className="w-full px-3 py-2 text-sm font-bold border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">N.º Cuotas *</label>
                  <input
                    type="number"
                    min="1"
                    max="60"
                    value={prestForm.cuotasTotales}
                    onChange={(e) => setPrestForm({ ...prestForm, cuotasTotales: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-bold border border-slate-200 rounded-xl"
                  />
                </div>
              </div>
              {Number(prestForm.montoTotal) > 0 && Number(prestForm.cuotasTotales) > 0 && (
                <p className="text-xs text-indigo-700 font-bold bg-indigo-50 px-3 py-2 rounded-xl">
                  Cuota automática por período: {formatCOP(Math.round(Number(prestForm.montoTotal) / Number(prestForm.cuotasTotales)))}
                </p>
              )}
              <label className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={prestForm.descuentoAutomatico}
                  onChange={(e) => setPrestForm({ ...prestForm, descuentoAutomatico: e.target.checked })}
                  className="rounded text-indigo-600"
                />
                Descontar cuota automáticamente en cada liquidación de nómina
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
              <button onClick={() => setPrestModal(false)} className="px-4 py-2 text-xs font-bold text-slate-600">Cancelar</button>
              <button
                disabled={createPrestMut.isPending}
                onClick={() => createPrestMut.mutate()}
                className="px-5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700 disabled:opacity-50"
              >
                {createPrestMut.isPending ? 'Guardando...' : 'Guardar Préstamo'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
