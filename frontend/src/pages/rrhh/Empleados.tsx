import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import {
  getEmpleados,
  createEmpleado,
  updateEmpleado,
  deleteEmpleado,
  getTercerosDisponiblesRrhh,
  Empleado,
  TerceroDisponible,
} from '../../services/rrhh.service'
import { getSucursales } from '../../services/configuracion.service'
import { getApiError } from '../../services/api'
import { formatCOP, formatDate, getFechaLocalISO } from '../../lib/utils'
import { CertificadoLaboralModal } from './CertificadoLaboralModal'
import {
  Users,
  Plus,
  Search,
  Edit2,
  Trash2,
  FileText,
  X,
  UserCheck,
  Building2,
  Shield,
  CreditCard,
} from 'lucide-react'

const EMPTY_FORM = {
  terceroId: '' as string | number,
  tipoDocumento: 'CC',
  numeroDocumento: '',
  nombre: '',
  email: '',
  telefono: '',
  celular: '',
  direccion: '',
  municipio: '',
  departamento: '',
  codigo: '',
  sucursalId: '' as string | number,
  cargo: '',
  area: '',
  centroCosto: 'ADMIN' as 'ADMIN' | 'VENTAS',
  tipoContrato: 'INDEFINIDO',
  tipoSalario: 'ORDINARIO',
  salarioBase: '1423500',
  aplicaAuxTransporte: true,
  frecuenciaPago: 'QUINCENAL',
  fechaIngreso: getFechaLocalISO(),
  fechaFinContrato: '',
  fechaNacimiento: '',
  riesgoArl: 1,
  eps: '',
  fondoPension: '',
  fondoCesantias: '',
  arl: '',
  cajaCompensacion: '',
  banco: '',
  tipoCuenta: 'AHORROS',
  numeroCuenta: '',
  medioPago: 'TRANSFERENCIA',
  estado: 'ACTIVO',
  observaciones: '',
}

const ESTADO_STYLE: Record<string, string> = {
  ACTIVO: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  INACTIVO: 'bg-slate-100 text-slate-600 border-slate-200',
  LICENCIA: 'bg-amber-50 text-amber-700 border-amber-200',
  RETIRADO: 'bg-rose-50 text-rose-700 border-rose-200',
}

function toInputDate(iso?: string | null): string {
  if (!iso) return ''
  return String(iso).slice(0, 10)
}

export function Empleados() {
  const qc = useQueryClient()
  const [search, setSearch] = useState('')
  const [estadoFilter, setEstadoFilter] = useState('ACTIVO')
  const [modalOpen, setModalOpen] = useState(false)
  const [modalTab, setModalTab] = useState<'personal' | 'contrato' | 'ss'>('personal')
  const [editing, setEditing] = useState<Empleado | null>(null)
  const [form, setForm] = useState({ ...EMPTY_FORM })
  const [importPickerOpen, setImportPickerOpen] = useState(false)
  const [terceroSearch, setTerceroSearch] = useState('')
  const [certEmpleado, setCertEmpleado] = useState<Empleado | null>(null)

  const { data: empleados = [], isLoading } = useQuery({
    queryKey: ['rrhh-empleados', estadoFilter, search],
    queryFn: () => getEmpleados({ estado: estadoFilter, search: search || undefined }),
  })

  const { data: sucursales = [] } = useQuery({
    queryKey: ['sucursales'],
    queryFn: getSucursales,
  })

  const { data: tercerosDisp = [] } = useQuery({
    queryKey: ['rrhh-terceros-disponibles', terceroSearch],
    queryFn: () => getTercerosDisponiblesRrhh(terceroSearch || undefined),
    enabled: importPickerOpen,
  })

  const saveMut = useMutation({
    mutationFn: async () => {
      if (!form.cargo.trim()) throw new Error('El cargo es obligatorio')
      if (!form.salarioBase || Number(form.salarioBase) < 0) throw new Error('Ingresa un salario base válido')
      if (!editing && !form.terceroId && (!form.numeroDocumento.trim() || !form.nombre.trim())) {
        throw new Error('Ingresa cédula y nombre del empleado, o impórtalo desde Terceros')
      }

      const payload: any = {
        nombre: form.nombre.trim() || undefined,
        email: form.email.trim() || undefined,
        telefono: form.telefono.trim() || undefined,
        celular: form.celular.trim() || undefined,
        direccion: form.direccion.trim() || undefined,
        municipio: form.municipio.trim() || undefined,
        departamento: form.departamento.trim() || undefined,
        codigo: form.codigo.trim() || undefined,
        sucursalId: form.sucursalId ? Number(form.sucursalId) : null,
        cargo: form.cargo.trim(),
        area: form.area.trim() || undefined,
        centroCosto: form.centroCosto,
        tipoContrato: form.tipoContrato,
        tipoSalario: form.tipoSalario,
        salarioBase: Number(form.salarioBase),
        aplicaAuxTransporte: Boolean(form.aplicaAuxTransporte),
        frecuenciaPago: form.frecuenciaPago,
        fechaIngreso: form.fechaIngreso,
        fechaFinContrato: form.fechaFinContrato || null,
        fechaNacimiento: form.fechaNacimiento || null,
        riesgoArl: Number(form.riesgoArl || 1),
        eps: form.eps.trim() || undefined,
        fondoPension: form.fondoPension.trim() || undefined,
        fondoCesantias: form.fondoCesantias.trim() || undefined,
        arl: form.arl.trim() || undefined,
        cajaCompensacion: form.cajaCompensacion.trim() || undefined,
        banco: form.banco.trim() || undefined,
        tipoCuenta: form.tipoCuenta || undefined,
        numeroCuenta: form.numeroCuenta.trim() || undefined,
        medioPago: form.medioPago,
        estado: form.estado,
        observaciones: form.observaciones.trim() || undefined,
      }

      if (!editing) {
        if (form.terceroId) {
          payload.terceroId = Number(form.terceroId)
        } else {
          payload.tipoDocumento = form.tipoDocumento
          payload.numeroDocumento = form.numeroDocumento.trim()
        }
        return createEmpleado(payload)
      }
      return updateEmpleado(editing.id, payload)
    },
    onSuccess: () => {
      toast.success(editing ? 'Empleado actualizado' : 'Empleado creado correctamente')
      qc.invalidateQueries({ queryKey: ['rrhh-empleados'] })
      qc.invalidateQueries({ queryKey: ['rrhh-dashboard'] })
      setModalOpen(false)
    },
    onError: (err: any) => toast.error(err?.response ? getApiError(err) : err?.message || 'Error al guardar'),
  })

  const deleteMut = useMutation({
    mutationFn: (id: number) => deleteEmpleado(id),
    onSuccess: (res: any) => {
      toast.success(res?.message || 'Empleado actualizado')
      qc.invalidateQueries({ queryKey: ['rrhh-empleados'] })
      qc.invalidateQueries({ queryKey: ['rrhh-dashboard'] })
    },
    onError: (err) => toast.error(getApiError(err, 'No se pudo eliminar')),
  })

  const openCreate = () => {
    setEditing(null)
    setForm({ ...EMPTY_FORM, fechaIngreso: getFechaLocalISO() })
    setModalTab('personal')
    setImportPickerOpen(false)
    setModalOpen(true)
  }

  const openEdit = (emp: Empleado) => {
    setEditing(emp)
    setForm({
      terceroId: emp.terceroId,
      tipoDocumento: emp.tercero?.tipoDocumento || 'CC',
      numeroDocumento: emp.tercero?.numeroDocumento || '',
      nombre: emp.tercero?.nombre || '',
      email: emp.tercero?.email || '',
      telefono: emp.tercero?.telefono || '',
      celular: emp.tercero?.celular || '',
      direccion: emp.tercero?.direccion || '',
      municipio: emp.tercero?.municipio || '',
      departamento: emp.tercero?.departamento || '',
      codigo: emp.codigo,
      sucursalId: emp.sucursalId || '',
      cargo: emp.cargo,
      area: emp.area || '',
      centroCosto: emp.centroCosto || 'ADMIN',
      tipoContrato: emp.tipoContrato || 'INDEFINIDO',
      tipoSalario: emp.tipoSalario || 'ORDINARIO',
      salarioBase: String(Number(emp.salarioBase || 0)),
      aplicaAuxTransporte: Boolean(emp.aplicaAuxTransporte),
      frecuenciaPago: emp.frecuenciaPago || 'QUINCENAL',
      fechaIngreso: toInputDate(emp.fechaIngreso) || getFechaLocalISO(),
      fechaFinContrato: toInputDate(emp.fechaFinContrato),
      fechaNacimiento: toInputDate(emp.fechaNacimiento),
      riesgoArl: emp.riesgoArl || 1,
      eps: emp.eps || '',
      fondoPension: emp.fondoPension || '',
      fondoCesantias: emp.fondoCesantias || '',
      arl: emp.arl || '',
      cajaCompensacion: emp.cajaCompensacion || '',
      banco: emp.banco || '',
      tipoCuenta: emp.tipoCuenta || 'AHORROS',
      numeroCuenta: emp.numeroCuenta || '',
      medioPago: emp.medioPago || 'TRANSFERENCIA',
      estado: emp.estado || 'ACTIVO',
      observaciones: emp.observaciones || '',
    })
    setModalTab('personal')
    setImportPickerOpen(false)
    setModalOpen(true)
  }

  const seleccionarTercero = (t: TerceroDisponible) => {
    setForm((prev) => ({
      ...prev,
      terceroId: t.id,
      tipoDocumento: t.tipoDocumento || 'CC',
      numeroDocumento: t.numeroDocumento || '',
      nombre: t.nombre || '',
      email: t.email || '',
      telefono: t.telefono || '',
      celular: t.celular || '',
      direccion: t.direccion || '',
      municipio: t.municipio || '',
    }))
    setImportPickerOpen(false)
    toast.success(`Tercero "${t.nombre}" vinculado`)
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Empleados y Contratos</h1>
          <p className="text-sm text-slate-500">
            Directorio laboral vinculado a Terceros, seguridad social, cuentas bancarias y certificados laborales PDF.
          </p>
        </div>
        <button
          onClick={openCreate}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold shadow-sm transition-all"
        >
          <Plus size={16} />
          <span>Nuevo Empleado</span>
        </button>
      </div>

      {/* Filtros */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-4 flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between shadow-xs">
        <div className="relative flex-1 max-w-md">
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por nombre, cédula, cargo o código..."
            className="w-full pl-10 pr-4 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
          />
        </div>
        <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl">
          {['ACTIVO', 'TODOS', 'LICENCIA', 'RETIRADO'].map((st) => (
            <button
              key={st}
              onClick={() => setEstadoFilter(st)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                estadoFilter === st ? 'bg-white text-indigo-600 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {st === 'TODOS' ? 'Todos' : st}
            </button>
          ))}
        </div>
      </div>

      {/* Tabla */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        {isLoading ? (
          <div className="p-10 text-center text-sm text-slate-500">Cargando empleados...</div>
        ) : empleados.length === 0 ? (
          <div className="p-12 text-center">
            <Users size={36} className="mx-auto text-slate-300 mb-3" />
            <h3 className="text-base font-bold text-slate-800">No hay empleados en este filtro</h3>
            <p className="text-xs text-slate-500 mt-1">
              Crea un nuevo empleado o impórtalo en 1 clic desde tus Terceros existentes.
            </p>
            <button
              onClick={openCreate}
              className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700"
            >
              <Plus size={14} /> Agregar primer empleado
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500 border-b border-slate-200/70">
                <tr>
                  <th className="text-left px-4 py-3 font-bold">Empleado</th>
                  <th className="text-left px-3 py-3 font-bold">Cargo / Área</th>
                  <th className="text-left px-3 py-3 font-bold">Contrato</th>
                  <th className="text-right px-3 py-3 font-bold">Salario Base</th>
                  <th className="text-left px-3 py-3 font-bold">Seg. Social / Banco</th>
                  <th className="text-center px-3 py-3 font-bold">Estado</th>
                  <th className="text-right px-4 py-3 font-bold">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {empleados.map((emp) => (
                  <tr key={emp.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-700 font-extrabold text-xs flex items-center justify-center shrink-0">
                          {(emp.tercero?.nombre || 'E').slice(0, 2).toUpperCase()}
                        </div>
                        <div>
                          <p className="font-bold text-slate-900">{emp.tercero?.nombre}</p>
                          <p className="text-xs text-slate-500">
                            {emp.codigo} · {emp.tercero?.tipoDocumento} {emp.tercero?.numeroDocumento}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      <p className="font-semibold text-slate-800">{emp.cargo}</p>
                      <p className="text-xs text-slate-500">
                        {emp.area || 'General'} · <span className="font-semibold">{emp.centroCosto === 'VENTAS' ? 'Ventas (5205)' : 'Admin (5105)'}</span>
                      </p>
                    </td>
                    <td className="px-3 py-3">
                      <p className="text-xs font-semibold text-slate-700">{emp.tipoContrato.replace(/_/g, ' ')}</p>
                      <p className="text-[11px] text-slate-500">
                        Ingreso: {formatDate(emp.fechaIngreso)} · {emp.frecuenciaPago}
                      </p>
                    </td>
                    <td className="px-3 py-3 text-right">
                      <p className="font-bold text-slate-900">{formatCOP(emp.salarioBase)}</p>
                      <p className="text-[11px] text-slate-500">
                        {emp.tipoSalario} {emp.aplicaAuxTransporte ? '· +Aux.' : ''}
                      </p>
                    </td>
                    <td className="px-3 py-3 text-xs text-slate-600">
                      <p className="truncate max-w-[180px]">{emp.eps || 'Sin EPS'} · ARL R{emp.riesgoArl}</p>
                      <p className="text-[11px] text-slate-400 truncate max-w-[180px]">
                        {emp.banco ? `${emp.banco} ${emp.numeroCuenta || ''}` : emp.medioPago}
                      </p>
                    </td>
                    <td className="px-3 py-3 text-center">
                      <span className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${ESTADO_STYLE[emp.estado] || 'bg-slate-100'}`}>
                        {emp.estado}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          onClick={() => setCertEmpleado(emp)}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 transition-colors"
                          title="Certificado Laboral PDF"
                        >
                          <FileText size={15} />
                        </button>
                        <button
                          onClick={() => openEdit(emp)}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 transition-colors"
                          title="Editar ficha"
                        >
                          <Edit2 size={15} />
                        </button>
                        <button
                          onClick={() => {
                            if (window.confirm(`¿Eliminar o retirar al empleado ${emp.tercero?.nombre}?`)) {
                              deleteMut.mutate(emp.id)
                            }
                          }}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                          title="Eliminar / Retirar"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal Crear / Editar Empleado */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h2 className="text-lg font-extrabold text-slate-900">
                  {editing ? `Editar Empleado — ${editing.codigo}` : 'Registrar Nuevo Empleado'}
                </h2>
                <p className="text-xs text-slate-500">
                  Cada empleado queda vinculado a un Tercero con rol colaborador para contabilidad y DIAN.
                </p>
              </div>
              <button onClick={() => setModalOpen(false)} className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100">
                <X size={18} />
              </button>
            </div>

            {/* Tabs */}
            <div className="px-6 pt-3 border-b border-slate-100 flex gap-2">
              {[
                { id: 'personal', label: '1. Datos Personales', icon: <UserCheck size={14} /> },
                { id: 'contrato', label: '2. Contrato y Salario', icon: <Building2 size={14} /> },
                { id: 'ss', label: '3. Seguridad Social y Banco', icon: <Shield size={14} /> },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setModalTab(t.id as any)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold border-b-2 transition-colors ${
                    modalTab === t.id
                      ? 'border-indigo-600 text-indigo-600'
                      : 'border-transparent text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {t.icon}
                  {t.label}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-4">
              {modalTab === 'personal' && (
                <>
                  {!editing && (
                    <div className="bg-indigo-50/70 border border-indigo-200/70 rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="text-xs">
                        <p className="font-bold text-indigo-900">
                          {form.terceroId ? `Tercero vinculado (#${form.terceroId})` : '¿Ya existe como Vendedor o Tercero?'}
                        </p>
                        <p className="text-indigo-700">
                          Puedes importarlo en 1 clic sin duplicar cédulas, o escribir sus datos abajo.
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        {form.terceroId && (
                          <button
                            type="button"
                            onClick={() => setForm((p) => ({ ...p, terceroId: '' }))}
                            className="px-3 py-1.5 rounded-lg bg-white border border-indigo-200 text-xs font-bold text-slate-600"
                          >
                            Desvincular
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setImportPickerOpen((v) => !v)}
                          className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700"
                        >
                          Importar desde Terceros
                        </button>
                      </div>
                    </div>
                  )}

                  {importPickerOpen && !editing && (
                    <div className="border border-slate-200 rounded-xl p-3 bg-slate-50 space-y-2">
                      <input
                        type="text"
                        value={terceroSearch}
                        onChange={(e) => setTerceroSearch(e.target.value)}
                        placeholder="Filtrar terceros por nombre o cédula..."
                        className="w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                      />
                      <div className="max-h-40 overflow-y-auto divide-y divide-slate-200/70 bg-white rounded-lg border border-slate-200">
                        {tercerosDisp.length === 0 ? (
                          <p className="p-3 text-xs text-slate-500 text-center">No hay terceros disponibles sin vincular.</p>
                        ) : (
                          tercerosDisp.map((t) => (
                            <button
                              key={t.id}
                              type="button"
                              onClick={() => seleccionarTercero(t)}
                              className="w-full text-left px-3 py-2 hover:bg-indigo-50 flex items-center justify-between text-xs"
                            >
                              <div>
                                <p className="font-bold text-slate-800">{t.nombre}</p>
                                <p className="text-slate-500">{t.tipoDocumento} {t.numeroDocumento} · {t.email || 'Sin correo'}</p>
                              </div>
                              <span className="text-indigo-600 font-bold">Elegir</span>
                            </button>
                          ))
                        )}
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Tipo Documento</label>
                      <select
                        value={form.tipoDocumento}
                        disabled={Boolean(editing || form.terceroId)}
                        onChange={(e) => setForm({ ...form, tipoDocumento: e.target.value })}
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white disabled:bg-slate-100"
                      >
                        <option value="CC">Cédula de Ciudadanía (CC)</option>
                        <option value="CE">Cédula de Extranjería (CE)</option>
                        <option value="PPT">Permiso Protección Temporal</option>
                        <option value="PASAPORTE">Pasaporte</option>
                        <option value="NIT">NIT</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Número Documento *</label>
                      <input
                        type="text"
                        value={form.numeroDocumento}
                        disabled={Boolean(editing || form.terceroId)}
                        onChange={(e) => setForm({ ...form, numeroDocumento: e.target.value })}
                        placeholder="Ej: 1116272490"
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl disabled:bg-slate-100"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Código Interno</label>
                      <input
                        type="text"
                        value={form.codigo}
                        onChange={(e) => setForm({ ...form, codigo: e.target.value })}
                        placeholder="Automático (EMP-001)"
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Nombre Completo *</label>
                      <input
                        type="text"
                        value={form.nombre}
                        onChange={(e) => setForm({ ...form, nombre: e.target.value })}
                        placeholder="Nombres y Apellidos"
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Fecha de Nacimiento</label>
                      <input
                        type="date"
                        value={form.fechaNacimiento}
                        onChange={(e) => setForm({ ...form, fechaNacimiento: e.target.value })}
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Correo Electrónico</label>
                      <input
                        type="email"
                        value={form.email}
                        onChange={(e) => setForm({ ...form, email: e.target.value })}
                        placeholder="correo@ejemplo.com"
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Celular</label>
                      <input
                        type="text"
                        value={form.celular}
                        onChange={(e) => setForm({ ...form, celular: e.target.value })}
                        placeholder="300 000 0000"
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Ciudad / Municipio</label>
                      <input
                        type="text"
                        value={form.municipio}
                        onChange={(e) => setForm({ ...form, municipio: e.target.value })}
                        placeholder="Ej: Cali"
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Dirección de Residencia</label>
                    <input
                      type="text"
                      value={form.direccion}
                      onChange={(e) => setForm({ ...form, direccion: e.target.value })}
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                    />
                  </div>
                </>
              )}

              {modalTab === 'contrato' && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Cargo *</label>
                      <input
                        type="text"
                        value={form.cargo}
                        onChange={(e) => setForm({ ...form, cargo: e.target.value })}
                        placeholder="Ej: Auxiliar de Bodega"
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Área / Departamento</label>
                      <input
                        type="text"
                        value={form.area}
                        onChange={(e) => setForm({ ...form, area: e.target.value })}
                        placeholder="Ej: Comercial, Logística"
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Sucursal</label>
                      <select
                        value={form.sucursalId}
                        onChange={(e) => setForm({ ...form, sucursalId: e.target.value })}
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white"
                      >
                        <option value="">Principal / Sin asignar</option>
                        {sucursales.map((s: any) => (
                          <option key={s.id} value={s.id}>{s.nombre}</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Centro de Costo Contable</label>
                      <select
                        value={form.centroCosto}
                        onChange={(e) => setForm({ ...form, centroCosto: e.target.value as any })}
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white"
                      >
                        <option value="ADMIN">Administración (PUC 5105)</option>
                        <option value="VENTAS">Ventas / Comercial (PUC 5205)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Tipo de Contrato</label>
                      <select
                        value={form.tipoContrato}
                        onChange={(e) => setForm({ ...form, tipoContrato: e.target.value })}
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white"
                      >
                        <option value="INDEFINIDO">Término Indefinido</option>
                        <option value="FIJO">Término Fijo</option>
                        <option value="OBRA_LABOR">Obra o Labor</option>
                        <option value="APRENDIZAJE">Aprendizaje (SENA)</option>
                        <option value="PRESTACION_SERVICIOS">Prestación de Servicios</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Frecuencia de Pago</label>
                      <select
                        value={form.frecuenciaPago}
                        onChange={(e) => setForm({ ...form, frecuenciaPago: e.target.value })}
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white"
                      >
                        <option value="QUINCENAL">Quincenal (15 días)</option>
                        <option value="MENSUAL">Mensual (30 días)</option>
                        <option value="SEMANAL">Semanal (7 días)</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Tipo de Salario</label>
                      <select
                        value={form.tipoSalario}
                        onChange={(e) => setForm({ ...form, tipoSalario: e.target.value })}
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white"
                      >
                        <option value="ORDINARIO">Ordinario</option>
                        <option value="INTEGRAL">Salario Integral (Factor 70/30)</option>
                        <option value="POR_DIAS">Por Días / Tiempo Parcial</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Salario Base Mensual (COP) *</label>
                      <input
                        type="number"
                        min={0}
                        step={1000}
                        value={form.salarioBase}
                        onChange={(e) => setForm({ ...form, salarioBase: e.target.value })}
                        className="w-full px-3 py-2 text-sm font-bold border border-slate-200 rounded-xl"
                      />
                    </div>
                    <div className="flex items-end pb-2">
                      <label className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={form.aplicaAuxTransporte}
                          onChange={(e) => setForm({ ...form, aplicaAuxTransporte: e.target.checked })}
                          className="rounded text-indigo-600 w-4 h-4"
                        />
                        <span>Aplica Auxilio de Transporte (si ≤ 2 SMMLV)</span>
                      </label>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Fecha de Ingreso *</label>
                      <input
                        type="date"
                        value={form.fechaIngreso}
                        onChange={(e) => setForm({ ...form, fechaIngreso: e.target.value })}
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Fecha Fin Contrato (si aplica)</label>
                      <input
                        type="date"
                        value={form.fechaFinContrato}
                        onChange={(e) => setForm({ ...form, fechaFinContrato: e.target.value })}
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Estado Laboral</label>
                      <select
                        value={form.estado}
                        onChange={(e) => setForm({ ...form, estado: e.target.value })}
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white"
                      >
                        <option value="ACTIVO">ACTIVO</option>
                        <option value="LICENCIA">LICENCIA</option>
                        <option value="INACTIVO">INACTIVO</option>
                        <option value="RETIRADO">RETIRADO</option>
                      </select>
                    </div>
                  </div>
                </>
              )}

              {modalTab === 'ss' && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">EPS</label>
                      <input
                        type="text"
                        value={form.eps}
                        onChange={(e) => setForm({ ...form, eps: e.target.value })}
                        placeholder="Ej: Sura, Sanitas, Nueva EPS"
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Fondo de Pensión</label>
                      <input
                        type="text"
                        value={form.fondoPension}
                        onChange={(e) => setForm({ ...form, fondoPension: e.target.value })}
                        placeholder="Ej: Porvenir, Protección, Colpensiones"
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Fondo de Cesantías</label>
                      <input
                        type="text"
                        value={form.fondoCesantias}
                        onChange={(e) => setForm({ ...form, fondoCesantias: e.target.value })}
                        placeholder="Ej: Porvenir, FNA"
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">ARL</label>
                      <input
                        type="text"
                        value={form.arl}
                        onChange={(e) => setForm({ ...form, arl: e.target.value })}
                        placeholder="Ej: Sura ARL, Positiva, Bolívar"
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Nivel de Riesgo ARL</label>
                      <select
                        value={form.riesgoArl}
                        onChange={(e) => setForm({ ...form, riesgoArl: Number(e.target.value) })}
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white"
                      >
                        <option value={1}>Riesgo I (0.522% — Oficina / Comercio)</option>
                        <option value={2}>Riesgo II (1.044% — Almacén / Bajo)</option>
                        <option value={3}>Riesgo III (2.436% — Taller / Medio)</option>
                        <option value={4}>Riesgo IV (4.350% — Transporte / Alto)</option>
                        <option value={5}>Riesgo V (6.960% — Construcción / Máx.)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Caja de Compensación</label>
                      <input
                        type="text"
                        value={form.cajaCompensacion}
                        onChange={(e) => setForm({ ...form, cajaCompensacion: e.target.value })}
                        placeholder="Ej: Comfandi, Comfenalco, Compensar"
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                      />
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-100">
                    <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 mb-3 flex items-center gap-1.5">
                      <CreditCard size={14} /> Datos Bancarios para Dispersión de Nómina
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">Medio de Pago</label>
                        <select
                          value={form.medioPago}
                          onChange={(e) => setForm({ ...form, medioPago: e.target.value })}
                          className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white"
                        >
                          <option value="TRANSFERENCIA">Transferencia</option>
                          <option value="EFECTIVO">Efectivo</option>
                          <option value="CHEQUE">Cheque</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">Banco / Billetera</label>
                        <input
                          type="text"
                          value={form.banco}
                          onChange={(e) => setForm({ ...form, banco: e.target.value })}
                          placeholder="Bancolombia, Nequi..."
                          className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">Tipo Cuenta</label>
                        <select
                          value={form.tipoCuenta}
                          onChange={(e) => setForm({ ...form, tipoCuenta: e.target.value })}
                          className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white"
                        >
                          <option value="AHORROS">Ahorros</option>
                          <option value="CORRIENTE">Corriente</option>
                          <option value="NEQUI">Nequi</option>
                          <option value="DAVIPLATA">Daviplata</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">Número de Cuenta</label>
                        <input
                          type="text"
                          value={form.numeroCuenta}
                          onChange={(e) => setForm({ ...form, numeroCuenta: e.target.value })}
                          placeholder="000-000000-00"
                          className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                        />
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Observaciones Internas</label>
                    <textarea
                      rows={2}
                      value={form.observaciones}
                      onChange={(e) => setForm({ ...form, observaciones: e.target.value })}
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                    />
                  </div>
                </>
              )}
            </div>

            <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex items-center justify-between">
              <div className="flex gap-2">
                {modalTab !== 'personal' && (
                  <button
                    type="button"
                    onClick={() => setModalTab(modalTab === 'ss' ? 'contrato' : 'personal')}
                    className="px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-700"
                  >
                    ← Anterior
                  </button>
                )}
                {modalTab !== 'ss' && (
                  <button
                    type="button"
                    onClick={() => setModalTab(modalTab === 'personal' ? 'contrato' : 'ss')}
                    className="px-3.5 py-2 rounded-xl bg-white border border-indigo-200 text-xs font-bold text-indigo-700"
                  >
                    Siguiente →
                  </button>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-200/60"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={saveMut.isPending}
                  onClick={() => saveMut.mutate()}
                  className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-sm disabled:opacity-50"
                >
                  {saveMut.isPending ? 'Guardando...' : editing ? 'Guardar Cambios' : 'Crear Empleado'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {certEmpleado && (
        <CertificadoLaboralModal empleado={certEmpleado} onClose={() => setCertEmpleado(null)} />
      )}
    </div>
  )
}
