import { useEffect, useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import {
  getParametrosNomina,
  updateParametroNomina,
  getConceptosNomina,
  createConceptoNomina,
  updateConceptoNomina,
  ConceptoNomina,
} from '../../services/rrhh.service'
import { getApiError } from '../../services/api'
import { SlidersHorizontal, Save, Plus, Check, X, Shield } from 'lucide-react'

const CURRENT_YEAR = new Date().getFullYear()

export function ParametrosNomina() {
  const qc = useQueryClient()
  const [anio, setAnio] = useState(CURRENT_YEAR)
  const [tab, setTab] = useState<'legales' | 'puc' | 'conceptos'>('legales')
  const [form, setForm] = useState<Record<string, any>>({})
  const [newConceptOpen, setNewConceptOpen] = useState(false)
  const [conceptForm, setConceptForm] = useState({
    codigo: '',
    nombre: '',
    tipo: 'DEVENGADO' as 'DEVENGADO' | 'DEDUCCION',
    categoria: 'BONIFICACION',
    esSalarial: true,
    aplicaSeguridadSocial: true,
    factorHora: '',
    cuentaPucCodigo: '',
    codigoDian: '',
  })

  const { data: paramData, isLoading } = useQuery({
    queryKey: ['rrhh-parametros', anio],
    queryFn: () => getParametrosNomina(anio),
  })

  const { data: conceptos = [] } = useQuery({
    queryKey: ['rrhh-conceptos'],
    queryFn: () => getConceptosNomina(),
  })

  useEffect(() => {
    if (paramData?.actual) {
      const p = paramData.actual
      setForm({
        smmlv: Number(p.smmlv),
        auxilioTransporte: Number(p.auxilioTransporte),
        uvt: Number(p.uvt),
        horasMesLegal: Number(p.horasMesLegal),
        topeAuxTransporteSmmlv: Number(p.topeAuxTransporteSmmlv),
        exoneradoLey1607: Boolean(p.exoneradoLey1607),
        saludEmpleadoPct: Number(p.saludEmpleadoPct),
        pensionEmpleadoPct: Number(p.pensionEmpleadoPct),
        saludEmpleadorPct: Number(p.saludEmpleadorPct),
        pensionEmpleadorPct: Number(p.pensionEmpleadorPct),
        ccfPct: Number(p.ccfPct),
        senaPct: Number(p.senaPct),
        icbfPct: Number(p.icbfPct),
        arlRiesgo1Pct: Number(p.arlRiesgo1Pct),
        arlRiesgo2Pct: Number(p.arlRiesgo2Pct),
        arlRiesgo3Pct: Number(p.arlRiesgo3Pct),
        arlRiesgo4Pct: Number(p.arlRiesgo4Pct),
        arlRiesgo5Pct: Number(p.arlRiesgo5Pct),
        cesantiasPct: Number(p.cesantiasPct),
        interesesCesantiasPct: Number(p.interesesCesantiasPct),
        primaPct: Number(p.primaPct),
        vacacionesPct: Number(p.vacacionesPct),
        pucSueldoAdmin: p.pucSueldoAdmin,
        pucSueldoVentas: p.pucSueldoVentas,
        pucAuxTransporte: p.pucAuxTransporte,
        pucHorasExtras: p.pucHorasExtras,
        pucComisiones: p.pucComisiones,
        pucAporteEps: p.pucAporteEps,
        pucAportePension: p.pucAportePension,
        pucAporteArl: p.pucAporteArl,
        pucAporteCcf: p.pucAporteCcf,
        pucProvisionCesantias: p.pucProvisionCesantias,
        pucProvisionIntereses: p.pucProvisionIntereses,
        pucProvisionPrima: p.pucProvisionPrima,
        pucProvisionVacaciones: p.pucProvisionVacaciones,
        pucSalariosPorPagar: p.pucSalariosPorPagar,
        pucAportesPorPagar: p.pucAportesPorPagar,
        pucFondosPensionPagar: p.pucFondosPensionPagar,
        pucRetefuentePagar: p.pucRetefuentePagar,
        pucPrestamosEmpleados: p.pucPrestamosEmpleados,
        pucPasivoCesantias: p.pucPasivoCesantias,
        pucPasivoIntereses: p.pucPasivoIntereses,
        pucPasivoPrima: p.pucPasivoPrima,
        pucPasivoVacaciones: p.pucPasivoVacaciones,
      })
    }
  }, [paramData])

  const saveParamMut = useMutation({
    mutationFn: () => updateParametroNomina(anio, form),
    onSuccess: () => {
      toast.success(`Parámetros de nómina ${anio} guardados`)
      qc.invalidateQueries({ queryKey: ['rrhh-parametros'] })
      qc.invalidateQueries({ queryKey: ['rrhh-dashboard'] })
    },
    onError: (err) => toast.error(getApiError(err, 'No se pudieron guardar los parámetros')),
  })

  const createConceptMut = useMutation({
    mutationFn: () =>
      createConceptoNomina({
        codigo: conceptForm.codigo,
        nombre: conceptForm.nombre,
        tipo: conceptForm.tipo,
        categoria: conceptForm.categoria,
        esSalarial: conceptForm.esSalarial,
        aplicaSeguridadSocial: conceptForm.aplicaSeguridadSocial,
        factorHora: conceptForm.factorHora ? Number(conceptForm.factorHora) : null,
        cuentaPucCodigo: conceptForm.cuentaPucCodigo || null,
        codigoDian: conceptForm.codigoDian || null,
      }),
    onSuccess: () => {
      toast.success('Concepto de nómina creado')
      qc.invalidateQueries({ queryKey: ['rrhh-conceptos'] })
      setNewConceptOpen(false)
      setConceptForm({
        codigo: '',
        nombre: '',
        tipo: 'DEVENGADO',
        categoria: 'BONIFICACION',
        esSalarial: true,
        aplicaSeguridadSocial: true,
        factorHora: '',
        cuentaPucCodigo: '',
        codigoDian: '',
      })
    },
    onError: (err) => toast.error(getApiError(err, 'Error creando concepto')),
  })

  const toggleConceptMut = useMutation({
    mutationFn: (c: ConceptoNomina) => updateConceptoNomina(c.id, { activo: !c.activo }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['rrhh-conceptos'] })
      toast.success('Estado del concepto actualizado')
    },
  })

  const numField = (key: string, label: string, step = '1', hint?: string) => (
    <div>
      <label className="block text-xs font-bold text-slate-700 mb-1">{label}</label>
      <input
        type="number"
        step={step}
        value={form[key] ?? ''}
        onChange={(e) => setForm({ ...form, [key]: e.target.value === '' ? '' : Number(e.target.value) })}
        className="w-full px-3 py-2 text-sm font-semibold border border-slate-200 rounded-xl bg-white"
      />
      {hint && <p className="text-[11px] text-slate-400 mt-1">{hint}</p>}
    </div>
  )

  const textField = (key: string, label: string) => (
    <div>
      <label className="block text-xs font-bold text-slate-700 mb-1">{label}</label>
      <input
        type="text"
        value={form[key] ?? ''}
        onChange={(e) => setForm({ ...form, [key]: e.target.value })}
        className="w-full px-3 py-2 text-sm font-mono font-semibold border border-slate-200 rounded-xl bg-white"
      />
    </div>
  )

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-indigo-600">
            <SlidersHorizontal size={14} />
            <span>Configuración RRHH</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 mt-0.5">Parámetros Legales y Conceptos</h1>
          <p className="text-sm text-slate-500">
            Configura SMMLV, Auxilio de Transporte, jornada Ley 2101, Exoneración Ley 1607, cuentas PUC y catálogo de conceptos.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={anio}
            onChange={(e) => setAnio(Number(e.target.value))}
            className="px-3.5 py-2 text-sm font-bold border border-slate-200 rounded-xl bg-white"
          >
            {[CURRENT_YEAR - 1, CURRENT_YEAR, CURRENT_YEAR + 1].map((y) => (
              <option key={y} value={y}>Año Fiscal {y}</option>
            ))}
          </select>
          {tab !== 'conceptos' && (
            <button
              onClick={() => saveParamMut.mutate()}
              disabled={saveParamMut.isPending}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold shadow-sm disabled:opacity-50"
            >
              <Save size={16} />
              <span>{saveParamMut.isPending ? 'Guardando...' : 'Guardar Cambios'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-2 border-b border-slate-200">
        {[
          { id: 'legales', label: 'Parámetros Legales Colombia' },
          { id: 'puc', label: 'Mapeo Contable PUC' },
          { id: 'conceptos', label: `Catálogo de Conceptos (${conceptos.length})` },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id as any)}
            className={`px-4 py-2.5 text-xs font-bold border-b-2 transition-colors ${
              tab === t.id ? 'border-indigo-600 text-indigo-600' : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {isLoading && tab !== 'conceptos' ? (
        <div className="p-10 text-center text-sm text-slate-500">Cargando parámetros {anio}...</div>
      ) : tab === 'legales' ? (
        <div className="space-y-6">
          {/* Valores base */}
          <div className="bg-white rounded-2xl border border-slate-200/80 p-6 shadow-xs space-y-5">
            <div className="flex items-center justify-between flex-wrap gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">Valores Base Legales — Año {anio}</h2>
                <p className="text-xs text-slate-500">Editables en cualquier momento cuando salga el decreto anual del Gobierno.</p>
              </div>
              <label className="flex items-center gap-2.5 px-4 py-2 rounded-xl bg-emerald-50 border border-emerald-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(form.exoneradoLey1607)}
                  onChange={(e) => setForm({ ...form, exoneradoLey1607: e.target.checked })}
                  className="rounded text-emerald-600 w-4 h-4"
                />
                <div className="text-xs">
                  <p className="font-bold text-emerald-900">Exonerado Ley 1607 (Art. 114-1 E.T.)</p>
                  <p className="text-[11px] text-emerald-700">Exime EPS 8.5%, SENA 2% e ICBF 3% para salarios &lt; 10 SMMLV</p>
                </div>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
              {numField('smmlv', 'SMMLV Mensual (COP)', '100')}
              {numField('auxilioTransporte', 'Auxilio Transporte (COP)', '100')}
              {numField('uvt', 'UVT Vigente (COP)', '1')}
              {numField('horasMesLegal', 'Horas Legales / Mes', '1', 'Ley 2101: 44h=220h · 42h=210h')}
              {numField('topeAuxTransporteSmmlv', 'Tope Aux. Transp. (SMMLV)', '0.5', 'Por ley: 2 SMMLV')}
            </div>
          </div>

          {/* Seguridad Social y Parafiscales */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white rounded-2xl border border-slate-200/80 p-6 shadow-xs space-y-4">
              <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                <Shield size={16} className="text-indigo-600" />
                <span>Seguridad Social y Parafiscales (%)</span>
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                {numField('saludEmpleadoPct', 'Salud Empleado %', '0.1')}
                {numField('pensionEmpleadoPct', 'Pensión Empleado %', '0.1')}
                {numField('saludEmpleadorPct', 'EPS Empleador %', '0.1')}
                {numField('pensionEmpleadorPct', 'Pensión Empleador %', '0.1')}
                {numField('ccfPct', 'Caja Comp. (CCF) %', '0.1')}
                {numField('senaPct', 'SENA %', '0.1')}
                {numField('icbfPct', 'ICBF %', '0.1')}
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200/80 p-6 shadow-xs space-y-4">
              <h3 className="text-sm font-extrabold text-slate-900">Niveles de Riesgo ARL (%) y Provisiones (%)</h3>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                {numField('arlRiesgo1Pct', 'ARL I %', '0.001')}
                {numField('arlRiesgo2Pct', 'ARL II %', '0.001')}
                {numField('arlRiesgo3Pct', 'ARL III %', '0.001')}
                {numField('arlRiesgo4Pct', 'ARL IV %', '0.001')}
                {numField('arlRiesgo5Pct', 'ARL V %', '0.001')}
              </div>
              <div className="pt-3 border-t border-slate-100 grid grid-cols-2 sm:grid-cols-4 gap-3">
                {numField('cesantiasPct', 'Cesantías %', '0.0001')}
                {numField('interesesCesantiasPct', 'Int. Cesantías %', '0.01')}
                {numField('primaPct', 'Prima %', '0.0001')}
                {numField('vacacionesPct', 'Vacaciones %', '0.0001')}
              </div>
            </div>
          </div>
        </div>
      ) : tab === 'puc' ? (
        <div className="bg-white rounded-2xl border border-slate-200/80 p-6 shadow-xs space-y-6">
          <div>
            <h2 className="text-base font-bold text-slate-900">Cuentas Contables PUC para Causación Automática</h2>
            <p className="text-xs text-slate-500">
              Al aprobar una nómina se genera el comprobante cuadrado usando estas cuentas (si una subcuenta no existe en tu PUC, se crea automáticamente).
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {textField('pucSueldoAdmin', 'Sueldos Administración (DB)')}
            {textField('pucSueldoVentas', 'Sueldos Ventas (DB)')}
            {textField('pucAuxTransporte', 'Auxilio Transporte (DB)')}
            {textField('pucHorasExtras', 'Horas Extras / Recargos (DB)')}
            {textField('pucComisiones', 'Comisiones Ventas (DB)')}
            {textField('pucAporteEps', 'Aporte EPS Empleador (DB)')}
            {textField('pucAportePension', 'Aporte Pensión Empleador (DB)')}
            {textField('pucAporteArl', 'Aporte ARL (DB)')}
            {textField('pucAporteCcf', 'Aporte CCF / Parafiscales (DB)')}
            {textField('pucProvisionCesantias', 'Gasto Cesantías (DB)')}
            {textField('pucProvisionIntereses', 'Gasto Int. Cesantías (DB)')}
            {textField('pucProvisionPrima', 'Gasto Prima (DB)')}
            {textField('pucProvisionVacaciones', 'Gasto Vacaciones (DB)')}
            {textField('pucSalariosPorPagar', 'Salarios por Pagar (CR)')}
            {textField('pucAportesPorPagar', 'Aportes EPS/ARL/CCF (CR)')}
            {textField('pucFondosPensionPagar', 'Fondos Pensión / Libranzas (CR)')}
            {textField('pucRetefuentePagar', 'ReteFuente Salarios (CR)')}
            {textField('pucPrestamosEmpleados', 'Préstamos a Empleados (CR)')}
            {textField('pucPasivoCesantias', 'Pasivo Cesantías (CR)')}
            {textField('pucPasivoIntereses', 'Pasivo Int. Cesantías (CR)')}
            {textField('pucPasivoPrima', 'Pasivo Prima (CR)')}
            {textField('pucPasivoVacaciones', 'Pasivo Vacaciones (CR)')}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              onClick={() => setNewConceptOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold"
            >
              <Plus size={15} /> Nuevo Concepto
            </button>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500 border-b border-slate-200/70">
                  <tr>
                    <th className="text-left px-4 py-3 font-bold">Código</th>
                    <th className="text-left px-3 py-3 font-bold">Nombre del Concepto</th>
                    <th className="text-center px-3 py-3 font-bold">Tipo</th>
                    <th className="text-center px-3 py-3 font-bold">Factor Hora</th>
                    <th className="text-center px-3 py-3 font-bold">Salarial / IBC</th>
                    <th className="text-center px-3 py-3 font-bold">PUC / DIAN</th>
                    <th className="text-center px-4 py-3 font-bold">Estado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {conceptos.map((c) => (
                    <tr key={c.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-2.5 font-mono text-xs font-bold text-slate-800">{c.codigo}</td>
                      <td className="px-3 py-2.5 font-semibold text-slate-800">{c.nombre}</td>
                      <td className="px-3 py-2.5 text-center">
                        <span className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-bold ${
                          c.tipo === 'DEVENGADO' ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
                        }`}>
                          {c.tipo}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-center text-xs font-semibold text-slate-600">
                        {c.factorHora ? `×${Number(c.factorHora)}` : '—'}
                      </td>
                      <td className="px-3 py-2.5 text-center text-xs text-slate-600">
                        {c.esSalarial ? 'Salarial' : 'No salarial'} · {c.aplicaSeguridadSocial ? 'Aplica IBC' : 'Sin IBC'}
                      </td>
                      <td className="px-3 py-2.5 text-center text-xs font-mono text-slate-500">
                        {c.cuentaPucCodigo || '—'} / {c.codigoDian || '—'}
                      </td>
                      <td className="px-4 py-2.5 text-center">
                        <button
                          onClick={() => toggleConceptMut.mutate(c)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold ${
                            c.activo ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100' : 'bg-slate-100 text-slate-500'
                          }`}
                        >
                          {c.activo ? <Check size={12} /> : <X size={12} />}
                          {c.activo ? 'Activo' : 'Inactivo'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {newConceptOpen && (
            <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
              <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-extrabold text-slate-900">Nuevo Concepto de Nómina</h3>
                  <button onClick={() => setNewConceptOpen(false)} className="p-1 text-slate-400 hover:text-slate-700"><X size={18} /></button>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Código *</label>
                    <input
                      type="text"
                      value={conceptForm.codigo}
                      onChange={(e) => setConceptForm({ ...conceptForm, codigo: e.target.value.toUpperCase() })}
                      placeholder="Ej: AUX_ROD"
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Tipo *</label>
                    <select
                      value={conceptForm.tipo}
                      onChange={(e) => setConceptForm({ ...conceptForm, tipo: e.target.value as any })}
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white"
                    >
                      <option value="DEVENGADO">DEVENGADO (+)</option>
                      <option value="DEDUCCION">DEDUCCION (-)</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Nombre *</label>
                  <input
                    type="text"
                    value={conceptForm.nombre}
                    onChange={(e) => setConceptForm({ ...conceptForm, nombre: e.target.value })}
                    placeholder="Ej: Auxilio de Rodamiento"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Factor Hora (opcional)</label>
                    <input
                      type="number"
                      step="0.05"
                      value={conceptForm.factorHora}
                      onChange={(e) => setConceptForm({ ...conceptForm, factorHora: e.target.value })}
                      placeholder="Ej: 1.25"
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Cuenta PUC (opcional)</label>
                    <input
                      type="text"
                      value={conceptForm.cuentaPucCodigo}
                      onChange={(e) => setConceptForm({ ...conceptForm, cuentaPucCodigo: e.target.value })}
                      placeholder="Ej: 510527"
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                    />
                  </div>
                </div>
                <div className="flex gap-5 pt-1">
                  <label className="flex items-center gap-2 text-xs font-bold text-slate-700">
                    <input
                      type="checkbox"
                      checked={conceptForm.esSalarial}
                      onChange={(e) => setConceptForm({ ...conceptForm, esSalarial: e.target.checked })}
                    />
                    Constituye salario
                  </label>
                  <label className="flex items-center gap-2 text-xs font-bold text-slate-700">
                    <input
                      type="checkbox"
                      checked={conceptForm.aplicaSeguridadSocial}
                      onChange={(e) => setConceptForm({ ...conceptForm, aplicaSeguridadSocial: e.target.checked })}
                    />
                    Base para Seguridad Social (IBC)
                  </label>
                </div>
                <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                  <button onClick={() => setNewConceptOpen(false)} className="px-4 py-2 text-xs font-bold text-slate-600">
                    Cancelar
                  </button>
                  <button
                    disabled={createConceptMut.isPending}
                    onClick={() => createConceptMut.mutate()}
                    className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700"
                  >
                    {createConceptMut.isPending ? 'Creando...' : 'Crear Concepto'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
