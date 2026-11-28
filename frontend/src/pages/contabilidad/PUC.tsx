import { useState, useMemo } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { getCuentasPUC, seedPUC, createCuentaPUC, toggleCuentaPUC } from '../../services/contabilidad.service'
import { BookOpen, Plus, Search, CheckCircle, X, Lock, Shield, Info, AlertCircle, Check } from 'lucide-react'

const NIVEL_CFG: Record<number, { label: string; color: string; desc: string }> = {
  1: { label: 'Clase',     color: 'bg-purple-100 text-purple-700', desc: '1 dígito — Fijo legal' },
  2: { label: 'Grupo',     color: 'bg-blue-100 text-blue-700',   desc: '2 dígitos — Fijo legal' },
  3: { label: 'Cuenta',    color: 'bg-green-100 text-green-700',  desc: '4 dígitos' },
  4: { label: 'Subcuenta', color: 'bg-amber-100 text-amber-700', desc: '6 dígitos' },
  5: { label: 'Auxiliar',  color: 'bg-slate-100 text-slate-700',  desc: '8+ dígitos — Imputable' },
}

const TIPO_COLOR: Record<string, string> = {
  ACTIVO:     'bg-teal-100 text-teal-700',
  PASIVO:     'bg-orange-100 text-orange-700',
  PATRIMONIO: 'bg-violet-100 text-violet-700',
  INGRESO:    'bg-green-100 text-green-700',
  GASTO:      'bg-red-100 text-red-700',
  COSTO:      'bg-amber-100 text-amber-700',
}

export function PUC() {
  const qc = useQueryClient()
  const [busqueda, setBusqueda] = useState('')
  const [filtroNivel, setFiltroNivel] = useState('')
  const [filtroTipo, setFiltroTipo] = useState('')
  const [showForm, setShowForm] = useState(false)
  const [seedResult, setSeedResult] = useState<any>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const { data: cuentasData, isLoading } = useQuery(['puc'], () => getCuentasPUC())
  const cuentas: any[] = (cuentasData as any[]) ?? []

  const mutSeed = useMutation({
    mutationFn: seedPUC,
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ['puc'] })
      setSeedResult(r)
      setErrorMsg(null)
    },
    onError: (err: any) => setErrorMsg(extractError(err)),
  })

  const mutToggle = useMutation({
    mutationFn: toggleCuentaPUC,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['puc'] })
      setErrorMsg(null)
    },
    onError: (err: any) => setErrorMsg(extractError(err)),
  })

  const filtradas = useMemo(() => {
    return cuentas.filter(c => {
      const matchBusq = !busqueda ||
        c.codigo.startsWith(busqueda) ||
        c.nombre.toLowerCase().includes(busqueda.toLowerCase())
      const matchNivel = !filtroNivel || c.nivel === +filtroNivel
      const matchTipo  = !filtroTipo  || c.tipo === filtroTipo
      return matchBusq && matchNivel && matchTipo
    })
  }, [cuentas, busqueda, filtroNivel, filtroTipo])

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-800">PUC — Plan Único de Cuentas</h1>
          <p className="text-slate-500 text-sm mt-0.5">
            Decreto 2650 / NIIF — Estructura contable colombiana
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => mutSeed.mutate()}
            disabled={mutSeed.isPending}
            className="px-4 py-2 border border-slate-200 rounded-lg text-sm text-slate-600 hover:bg-slate-50 disabled:opacity-50 transition-colors"
          >
            {mutSeed.isPending ? 'Sembrando...' : 'Sembrar PUC estándar'}
          </button>
          <button
            onClick={() => setShowForm(true)}
            className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm font-medium hover:bg-indigo-700 shadow-sm transition-colors"
          >
            <Plus size={16} /> Nueva cuenta
          </button>
        </div>
      </div>

      {/* Banner informativo asesor contable */}
      <div className="bg-gradient-to-r from-indigo-50/80 via-blue-50/70 to-slate-50 border border-indigo-100 rounded-xl p-4 flex items-start gap-3.5 text-xs text-indigo-950 shadow-sm">
        <Shield size={20} className="text-indigo-600 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <div className="font-semibold text-indigo-900 text-sm">
            Estructura Contable Protegida (Normativa Decreto 2650)
          </div>
          <p className="text-slate-600 leading-relaxed">
            Las <strong>Clases (Nivel 1)</strong> y los <strong>Grupos (Nivel 2)</strong> son estructurales e intocables para garantizar la integridad de los balances y reportes fiscales DIAN. Puedes crear libremente <strong>Cuentas (Nivel 3)</strong>, <strong>Subcuentas (Nivel 4)</strong> y <strong>Cuentas Auxiliares (Nivel 5)</strong>, las cuales heredan automáticamente la naturaleza y el tipo de su cuenta padre.
          </p>
        </div>
      </div>

      {/* Alerta de error global */}
      {errorMsg && (
        <div className="flex items-center gap-3 bg-red-50 border border-red-200 rounded-xl px-4 py-3">
          <AlertCircle size={18} className="text-red-600 shrink-0" />
          <span className="text-red-800 text-sm font-medium">{errorMsg}</span>
          <button onClick={() => setErrorMsg(null)} className="ml-auto text-red-400 hover:text-red-600">
            <X size={15} />
          </button>
        </div>
      )}

      {/* Mensaje de siembra */}
      {seedResult && (
        <div className="flex items-center gap-3 bg-green-50 border border-green-200 rounded-xl px-4 py-3">
          <CheckCircle size={16} className="text-green-600 shrink-0" />
          <span className="text-green-800 text-sm font-medium">
            Siembra completada: <strong>{seedResult.creadas}</strong> cuentas creadas,{' '}
            <strong>{seedResult.omitidas}</strong> omitidas (ya existían)
          </span>
          <button onClick={() => setSeedResult(null)} className="ml-auto"><X size={14} className="text-green-500" /></button>
        </div>
      )}

      {/* Filtros */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 flex flex-wrap gap-3 items-center">
        <div className="relative">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            value={busqueda}
            onChange={e => setBusqueda(e.target.value)}
            placeholder="Código o nombre..."
            className="pl-8 pr-3 py-2.5 border border-slate-200 rounded-lg text-sm outline-none focus:ring-2 focus:ring-indigo-200 w-56"
          />
        </div>
        <select
          value={filtroNivel}
          onChange={e => setFiltroNivel(e.target.value)}
          className="p-2.5 border border-slate-200 rounded-lg text-sm outline-none focus:ring-2 focus:ring-indigo-200 bg-white"
        >
          <option value="">Todos los niveles</option>
          {[1,2,3,4,5].map(n => (
            <option key={n} value={n}>
              Nivel {n} — {NIVEL_CFG[n]?.label}
            </option>
          ))}
        </select>
        <select
          value={filtroTipo}
          onChange={e => setFiltroTipo(e.target.value)}
          className="p-2.5 border border-slate-200 rounded-lg text-sm outline-none focus:ring-2 focus:ring-indigo-200 bg-white"
        >
          <option value="">Todos los tipos</option>
          {['ACTIVO','PASIVO','PATRIMONIO','INGRESO','GASTO','COSTO'].map(t => (
            <option key={t} value={t}>{t}</option>
          ))}
        </select>
        <span className="ml-auto text-xs text-slate-400">
          Mostrando {filtradas.length} de {cuentas.length} cuenta(s)
        </span>
      </div>

      {/* Tabla del PUC */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        {isLoading && <p className="text-center py-16 text-slate-400">Cargando PUC...</p>}
        {!isLoading && (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-xs text-slate-400 uppercase tracking-wide border-b border-slate-100 bg-slate-50/50">
                  <th className="px-4 py-3 text-left font-semibold">Código</th>
                  <th className="px-4 py-3 text-left font-semibold">Nombre</th>
                  <th className="px-4 py-3 text-left font-semibold">Nivel</th>
                  <th className="px-4 py-3 text-left font-semibold">Naturaleza</th>
                  <th className="px-4 py-3 text-left font-semibold">Tipo</th>
                  <th className="px-4 py-3 text-left font-semibold">Fiscal / DIAN</th>
                  <th className="px-4 py-3 text-center font-semibold">Estado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {filtradas.map((c: any) => {
                  const esIntocable = c.nivel <= 2
                  return (
                    <tr
                      key={c.id}
                      className={`hover:bg-slate-50 transition-colors ${
                        c.nivel === 1
                          ? 'bg-purple-50/20 font-semibold'
                          : c.nivel === 2
                          ? 'bg-blue-50/10 font-medium'
                          : ''
                      }`}
                    >
                      {/* Código con sangría jerárquica */}
                      <td
                        className="px-4 py-2.5 font-mono text-xs font-bold text-slate-700"
                        style={{ paddingLeft: `${(c.nivel - 1) * 14 + 16}px` }}
                      >
                        {c.codigo}
                      </td>

                      {/* Nombre */}
                      <td className={`px-4 py-2.5 text-xs ${esIntocable ? 'font-semibold text-slate-900' : 'text-slate-700'}`}>
                        {c.nombre}
                      </td>

                      {/* Nivel */}
                      <td className="px-4 py-2.5">
                        <span className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full ${NIVEL_CFG[c.nivel]?.color ?? ''}`}>
                          {esIntocable && <Lock size={10} className="shrink-0" />}
                          {NIVEL_CFG[c.nivel]?.label ?? c.nivel}
                        </span>
                      </td>

                      {/* Naturaleza */}
                      <td className="px-4 py-2.5">
                        <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${c.naturaleza === 'DEBITO' ? 'bg-blue-100 text-blue-700' : 'bg-emerald-100 text-emerald-700'}`}>
                          {c.naturaleza}
                        </span>
                      </td>

                      {/* Tipo */}
                      <td className="px-4 py-2.5">
                        <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${TIPO_COLOR[c.tipo] ?? 'bg-slate-100 text-slate-600'}`}>
                          {c.tipo}
                        </span>
                      </td>

                      {/* Fiscal / DIAN */}
                      <td className="px-4 py-2.5 text-[11px]">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {c.requiereNit && (
                            <span className="px-1.5 py-0.5 bg-sky-50 text-sky-700 border border-sky-200 rounded font-medium" title="Exige Tercero / NIT para medios magnéticos">
                              NIT
                            </span>
                          )}
                          {c.requiereCentro && (
                            <span className="px-1.5 py-0.5 bg-violet-50 text-violet-700 border border-violet-200 rounded font-medium" title="Exige Centro de Costos">
                              CC
                            </span>
                          )}
                          {!c.requiereNit && !c.requiereCentro && (
                            <span className="text-slate-300">—</span>
                          )}
                        </div>
                      </td>

                      {/* Estado / Intocable vs Toggle */}
                      <td className="px-4 py-2.5 text-center">
                        {esIntocable ? (
                          <div
                            className="inline-flex items-center gap-1 text-slate-400 select-none py-1 px-2 rounded-full bg-slate-100 border border-slate-200/70"
                            title="Clase o Grupo estructural e intocable según la norma contable colombiana (Decreto 2650)"
                          >
                            <Lock size={11} className="text-slate-500" />
                            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-600">
                              Fijo
                            </span>
                          </div>
                        ) : (
                          <button
                            onClick={() => mutToggle.mutate(c.id)}
                            disabled={mutToggle.isPending}
                            title={c.activo ? 'Clic para desactivar cuenta' : 'Clic para activar cuenta'}
                            className={`w-9 h-5 rounded-full transition-colors relative inline-block align-middle ${
                              c.activo ? 'bg-indigo-600' : 'bg-slate-200'
                            }`}
                          >
                            <span
                              className={`absolute top-0.5 w-4 h-4 bg-white rounded-full shadow transition-all ${
                                c.activo ? 'left-4' : 'left-0.5'
                              }`}
                            />
                          </button>
                        )}
                      </td>
                    </tr>
                  )
                })}

                {filtradas.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-4 py-16 text-center text-slate-400">
                      {cuentas.length === 0
                        ? 'No hay cuentas en el catálogo. Usa el botón "Sembrar PUC estándar" para inicializar el plan de cuentas colombiano.'
                        : 'No se encontraron cuentas con los filtros seleccionados.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal de creación de cuenta asistido */}
      {showForm && (
        <NuevaCuentaModal
          cuentasExistentes={cuentas}
          onClose={() => setShowForm(false)}
          onSuccess={() => {
            qc.invalidateQueries({ queryKey: ['puc'] })
            setShowForm(false)
          }}
        />
      )}
    </div>
  )
}

function extractError(err: any): string {
  if (!err) return 'Error al procesar la solicitud'
  const msg = err.response?.data?.message ?? err.response?.data?.error ?? err.message
  if (typeof msg === 'string') return msg
  if (typeof msg === 'object') return msg.error || msg.message || JSON.stringify(msg)
  return String(msg)
}

interface ModalProps {
  cuentasExistentes: any[]
  onClose: () => void
  onSuccess: () => void
}

function NuevaCuentaModal({ cuentasExistentes, onClose, onSuccess }: ModalProps) {
  // Solo se permite crear Nivel 3 (Cuenta), 4 (Subcuenta) o 5 (Auxiliar)
  const [nivel, setNivel] = useState<'3' | '4' | '5'>('5')
  const [codigoPadre, setCodigoPadre] = useState('')
  const [codigo, setCodigo] = useState('')
  const [nombre, setNombre] = useState('')
  const [naturaleza, setNaturaleza] = useState<'DEBITO' | 'CREDITO'>('DEBITO')
  const [tipo, setTipo] = useState('ACTIVO')
  const [requiereNit, setRequiereNit] = useState(false)
  const [requiereCentro, setRequiereCentro] = useState(false)
  const [padreSeleccionado, setPadreSeleccionado] = useState<any | null>(null)

  // Cuentas elegibles para ser padre según el nivel seleccionado
  const padresElegibles = useMemo(() => {
    const nivelTarget = Number(nivel)
    if (nivelTarget === 3) {
      // Para crear Cuenta (Nivel 3, 4 dígitos), el padre debe ser Grupo (Nivel 2, 2 dígitos)
      return cuentasExistentes.filter(c => c.nivel === 2 && c.activo)
    } else if (nivelTarget === 4) {
      // Para crear Subcuenta (Nivel 4, 6 dígitos), el padre debe ser Cuenta (Nivel 3, 4 dígitos)
      return cuentasExistentes.filter(c => c.nivel === 3 && c.activo)
    } else {
      // Para crear Auxiliar (Nivel 5, 8+ dígitos), el padre preferible es Subcuenta (Nivel 4, 6 dígitos) o Cuenta (Nivel 3)
      return cuentasExistentes.filter(c => (c.nivel === 4 || c.nivel === 3) && c.activo)
    }
  }, [cuentasExistentes, nivel])

  // Al seleccionar cuenta padre
  const handleSelectPadre = (padreCodigo: string) => {
    setCodigoPadre(padreCodigo)
    const p = cuentasExistentes.find(c => c.codigo === padreCodigo)
    if (p) {
      setPadreSeleccionado(p)
      setTipo(p.tipo)
      setNaturaleza(p.naturaleza)
      // Sugerir prefijo de código si el actual no empieza con el padre
      if (!codigo.startsWith(p.codigo)) {
        setCodigo(p.codigo)
      }
      // Recomendar NIT si es cuenta típica de balance o gasto
      if (['1110', '1305', '2205', '2335', '2365', '2368', '2408', '51', '52'].some(pref => p.codigo.startsWith(pref))) {
        setRequiereNit(true)
      }
    } else {
      setPadreSeleccionado(null)
    }
  }

  // Al cambiar el nivel deseado
  const handleChangeNivel = (nuevoNivel: '3' | '4' | '5') => {
    setNivel(nuevoNivel)
    setCodigoPadre('')
    setPadreSeleccionado(null)
    setCodigo('')
  }

  const mut = useMutation({
    mutationFn: createCuentaPUC,
    onSuccess,
  })

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    mut.mutate({
      codigo: codigo.trim(),
      nombre: nombre.trim(),
      nivel: Number(nivel),
      codigoPadre: codigoPadre.trim() || undefined,
      naturaleza,
      tipo,
      requiereNit,
      requiereCentro,
    })
  }

  const longitudRequerida = nivel === '3' ? '4' : nivel === '4' ? '6' : '8 o más'
  const codigoLimpio = codigo.replace(/\D/g, '')
  const esCodigoValido =
    (nivel === '3' && codigoLimpio.length === 4) ||
    (nivel === '4' && codigoLimpio.length === 6) ||
    (nivel === '5' && codigoLimpio.length >= 8)

  const iniciaConPadre = !codigoPadre || codigoLimpio.startsWith(codigoPadre)

  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden border border-slate-100 flex flex-col max-h-[90vh]">
        {/* Cabecera */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50/50">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-indigo-50 text-indigo-600 rounded-lg">
              <BookOpen size={18} />
            </div>
            <div>
              <h2 className="font-bold text-slate-800 text-base">Crear Cuenta en el PUC</h2>
              <p className="text-xs text-slate-500">
                Clase y Grupo protegidos · Creación a nivel de detalle
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 p-1.5 rounded-lg hover:bg-slate-100 transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {/* Formulario */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4 overflow-y-auto">
          {/* Selector de Nivel Contable */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Nivel de la Cuenta *
            </label>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => handleChangeNivel('3')}
                className={`py-2 px-3 rounded-lg border text-xs font-semibold flex flex-col items-center gap-1 transition-all ${
                  nivel === '3'
                    ? 'border-indigo-600 bg-indigo-50/50 text-indigo-700 ring-2 ring-indigo-100'
                    : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                <span>Cuenta</span>
                <span className="text-[10px] text-slate-400 font-normal">4 dígitos</span>
              </button>

              <button
                type="button"
                onClick={() => handleChangeNivel('4')}
                className={`py-2 px-3 rounded-lg border text-xs font-semibold flex flex-col items-center gap-1 transition-all ${
                  nivel === '4'
                    ? 'border-indigo-600 bg-indigo-50/50 text-indigo-700 ring-2 ring-indigo-100'
                    : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                <span>Subcuenta</span>
                <span className="text-[10px] text-slate-400 font-normal">6 dígitos</span>
              </button>

              <button
                type="button"
                onClick={() => handleChangeNivel('5')}
                className={`py-2 px-3 rounded-lg border text-xs font-semibold flex flex-col items-center gap-1 transition-all ${
                  nivel === '5'
                    ? 'border-indigo-600 bg-indigo-50/50 text-indigo-700 ring-2 ring-indigo-100'
                    : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                <span>Auxiliar</span>
                <span className="text-[10px] text-slate-400 font-normal">8+ dígitos (Imputable)</span>
              </button>
            </div>
            <p className="text-[11px] text-slate-400 mt-1">
              {NIVEL_CFG[+nivel]?.desc} — Las Clases (1) y Grupos (2) son intocables por normativa contable.
            </p>
          </div>

          {/* Cuenta Superior / Padre */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Cuenta Superior / Padre *
            </label>
            <select
              required
              value={codigoPadre}
              onChange={e => handleSelectPadre(e.target.value)}
              className="w-full p-2.5 border border-slate-200 rounded-lg text-sm bg-white outline-none focus:ring-2 focus:ring-indigo-200 font-mono"
            >
              <option value="">-- Selecciona la cuenta superior ({padresElegibles.length} disponibles) --</option>
              {padresElegibles.map(p => (
                <option key={p.codigo} value={p.codigo}>
                  {p.codigo} — {p.nombre} ({p.tipo})
                </option>
              ))}
            </select>
            {padreSeleccionado && (
              <div className="mt-1.5 p-2 bg-slate-50 border border-slate-200/70 rounded-md text-[11px] text-slate-600 flex items-center justify-between">
                <span>
                  Hereda Tipo: <strong className="text-slate-800">{padreSeleccionado.tipo}</strong> | Naturaleza: <strong className="text-slate-800">{padreSeleccionado.naturaleza}</strong>
                </span>
                <span className="text-emerald-600 font-semibold flex items-center gap-1">
                  <Check size={12} /> Vinculada
                </span>
              </div>
            )}
          </div>

          {/* Código y Nombre */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Código Contable *
              </label>
              <input
                required
                value={codigo}
                onChange={e => setCodigo(e.target.value.replace(/\D/g, ''))}
                placeholder={
                  nivel === '3' ? 'Ej: 1115' : nivel === '4' ? 'Ej: 110515' : 'Ej: 11050501'
                }
                className={`w-full p-2.5 border rounded-lg text-sm font-mono outline-none focus:ring-2 ${
                  codigo && (!esCodigoValido || !iniciaConPadre)
                    ? 'border-red-300 focus:ring-red-200 bg-red-50/20'
                    : 'border-slate-200 focus:ring-indigo-200'
                }`}
              />
              <span className="text-[10px] text-slate-400 mt-0.5 block">
                Requiere {longitudRequerida} dígitos.
              </span>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Nombre de la Cuenta *
              </label>
              <input
                required
                value={nombre}
                onChange={e => setNombre(e.target.value)}
                placeholder="Ej: Bancolombia Cta Ahorros #123"
                className="w-full p-2.5 border border-slate-200 rounded-lg text-sm outline-none focus:ring-2 focus:ring-indigo-200"
              />
            </div>
          </div>

          {/* Advertencia de validación en tiempo real */}
          {codigo && !iniciaConPadre && (
            <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-lg text-amber-800 text-xs flex items-center gap-2">
              <AlertCircle size={14} className="shrink-0 text-amber-600" />
              <span>El código debe comenzar obligatoriamente con el prefijo de la cuenta padre ({codigoPadre}).</span>
            </div>
          )}

          {/* Tipo y Naturaleza heredados */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Naturaleza (Heredada)
              </label>
              <select
                value={naturaleza}
                onChange={e => setNaturaleza(e.target.value as any)}
                className="w-full p-2.5 border border-slate-200 rounded-lg text-sm outline-none focus:ring-2 focus:ring-indigo-200 bg-white"
              >
                <option value="DEBITO">DÉBITO</option>
                <option value="CREDITO">CRÉDITO</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Tipo (Heredado de la Clase)
              </label>
              <input
                readOnly
                value={tipo}
                className="w-full p-2.5 border border-slate-200 rounded-lg text-sm bg-slate-100 text-slate-600 cursor-not-allowed font-medium"
              />
            </div>
          </div>

          {/* Parámetros DIAN y Medios Magnéticos */}
          <div className="pt-2 border-t border-slate-100 space-y-2">
            <div className="text-xs font-semibold text-slate-700">Configuración Fiscal & Contable:</div>
            <label className="flex items-start gap-2.5 p-2 rounded-lg border border-slate-100 hover:bg-slate-50 cursor-pointer">
              <input
                type="checkbox"
                checked={requiereNit}
                onChange={e => setRequiereNit(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              <div className="text-xs">
                <span className="font-semibold text-slate-800">Exige Tercero / NIT</span>
                <p className="text-slate-500 text-[11px]">
                  Obligatorio para generar Formatos de Medios Magnéticos DIAN (Bancos, Clientes, Proveedores, Retenciones y Gastos).
                </p>
              </div>
            </label>

            <label className="flex items-start gap-2.5 p-2 rounded-lg border border-slate-100 hover:bg-slate-50 cursor-pointer">
              <input
                type="checkbox"
                checked={requiereCentro}
                onChange={e => setRequiereCentro(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              <div className="text-xs">
                <span className="font-semibold text-slate-800">Exige Centro de Costos</span>
                <p className="text-slate-500 text-[11px]">
                  Permite imputar y segregar el gasto o costo por sucursal, proyecto o departamento.
                </p>
              </div>
            </label>
          </div>

          {/* Error del servidor */}
          {mut.isError && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-600 text-xs font-medium">
              {extractError(mut.error)}
            </div>
          )}

          {/* Acciones */}
          <div className="flex gap-3 justify-end pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 border border-slate-200 rounded-lg text-sm text-slate-600 hover:bg-slate-50 transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={mut.isPending || !esCodigoValido || !iniciaConPadre || !codigoPadre}
              className="px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm font-medium hover:bg-indigo-700 disabled:opacity-50 transition-colors shadow-sm"
            >
              {mut.isPending ? 'Guardando...' : 'Crear Cuenta'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
