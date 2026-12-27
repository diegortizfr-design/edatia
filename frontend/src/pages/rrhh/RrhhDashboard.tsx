import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { getRrhhDashboard } from '../../services/rrhh.service'
import { formatCOP, formatDate } from '../../lib/utils'
import {
  Users,
  Briefcase,
  Clock,
  FileText,
  Award,
  SlidersHorizontal,
  ArrowRight,
  AlertCircle,
  Wallet,
  CheckCircle2,
  Calendar,
} from 'lucide-react'

const ESTADO_BADGE: Record<string, string> = {
  BORRADOR: 'bg-amber-50 text-amber-700 border-amber-200',
  APROBADA: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  PAGADA: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  ANULADA: 'bg-rose-50 text-rose-700 border-rose-200',
}

export function RrhhDashboard() {
  const { data, isLoading } = useQuery({
    queryKey: ['rrhh-dashboard'],
    queryFn: getRrhhDashboard,
  })

  const kpis = data?.kpis || {
    empleadosActivos: 0,
    empleadosTotal: 0,
    nominaMensualBase: 0,
    costoUltimaNomina: 0,
    netoUltimaNomina: 0,
    novedadesPendientes: 0,
    prestamosActivosCount: 0,
    saldoPrestamos: 0,
    nominasBorrador: 0,
  }

  const param = data?.parametroActual
  const nominasRecientes = data?.nominasRecientes || []
  const contratosPorVencer = data?.contratosPorVencer || []
  const cumpleanosMes = data?.cumpleanosMes || []

  return (
    <div className="space-y-6">
      {/* Encabezado */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-indigo-600">
            <Briefcase size={14} />
            <span>Talento Humano & Nómina Colombia</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 mt-0.5">Panel de RRHH y Nómina</h1>
          <p className="text-sm text-slate-500">
            Control de empleados, novedades, liquidación periódica, colillas PDF, prestaciones sociales e integración contable.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            to="/rrhh/empleados"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white border border-slate-200 hover:border-indigo-300 text-slate-700 hover:text-indigo-700 text-sm font-semibold shadow-xs transition-all"
          >
            <Users size={16} />
            <span>Empleados</span>
          </Link>
          <Link
            to="/rrhh/nomina"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold shadow-sm transition-all"
          >
            <FileText size={16} />
            <span>Liquidar Nómina</span>
          </Link>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-400">Empleados Activos</span>
            <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <Users size={18} />
            </div>
          </div>
          <p className="text-3xl font-black text-slate-900 mt-3">{isLoading ? '—' : kpis.empleadosActivos}</p>
          <p className="text-xs text-slate-500 mt-1">
            De {kpis.empleadosTotal} registrados · Base mensual {formatCOP(kpis.nominaMensualBase)}
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-400">Última Nómina (Neto)</span>
            <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <Wallet size={18} />
            </div>
          </div>
          <p className="text-3xl font-black text-slate-900 mt-3">{isLoading ? '—' : formatCOP(kpis.netoUltimaNomina)}</p>
          <p className="text-xs text-slate-500 mt-1">
            Costo total empresa: <span className="font-semibold text-slate-700">{formatCOP(kpis.costoUltimaNomina)}</span>
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-400">Novedades Pendientes</span>
            <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
              <Clock size={18} />
            </div>
          </div>
          <p className="text-3xl font-black text-slate-900 mt-3">{isLoading ? '—' : kpis.novedadesPendientes}</p>
          <p className="text-xs text-slate-500 mt-1">
            Listas para aplicarse en la próxima liquidación
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-400">Préstamos Activos</span>
            <div className="w-9 h-9 rounded-xl bg-violet-50 text-violet-600 flex items-center justify-center">
              <Award size={18} />
            </div>
          </div>
          <p className="text-3xl font-black text-slate-900 mt-3">{isLoading ? '—' : formatCOP(kpis.saldoPrestamos)}</p>
          <p className="text-xs text-slate-500 mt-1">
            {kpis.prestamosActivosCount} préstamo(s) con descuento automático
          </p>
        </div>
      </div>

      {/* Accesos rápidos */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3">
        {[
          { to: '/rrhh/empleados', title: 'Empleados y Contratos', desc: 'Fichas, SS, bancos y certificados PDF', icon: <Users size={18} />, color: 'text-indigo-600 bg-indigo-50' },
          { to: '/rrhh/novedades', title: 'Novedades y Préstamos', desc: 'Horas extras, comisiones, incapacidades', icon: <Clock size={18} />, color: 'text-amber-600 bg-amber-50' },
          { to: '/rrhh/nomina', title: 'Liquidación de Nómina', desc: 'Quincenal, mensual, colillas y pagos', icon: <FileText size={18} />, color: 'text-emerald-600 bg-emerald-50' },
          { to: '/rrhh/prestaciones', title: 'Prestaciones Sociales', desc: 'Prima, vacaciones, cesantías, retiro', icon: <Award size={18} />, color: 'text-violet-600 bg-violet-50' },
          { to: '/rrhh/configuracion', title: 'Parámetros Legales', desc: 'SMMLV, Ley 1607, ARL, PUC y conceptos', icon: <SlidersHorizontal size={18} />, color: 'text-slate-700 bg-slate-100' },
        ].map((card) => (
          <Link
            key={card.to}
            to={card.to}
            className="group bg-white rounded-2xl border border-slate-200/80 hover:border-indigo-300 p-4 transition-all shadow-xs hover:shadow-md flex flex-col justify-between"
          >
            <div>
              <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${card.color}`}>
                {card.icon}
              </div>
              <h3 className="text-sm font-bold text-slate-900 mt-3 group-hover:text-indigo-600 transition-colors">
                {card.title}
              </h3>
              <p className="text-xs text-slate-500 mt-1 leading-relaxed">{card.desc}</p>
            </div>
            <div className="flex items-center gap-1 text-xs font-bold text-indigo-600 mt-3">
              <span>Abrir</span>
              <ArrowRight size={13} className="group-hover:translate-x-0.5 transition-transform" />
            </div>
          </Link>
        ))}
      </div>

      {/* Grid Inferior: Últimas Nóminas + Alertas y Parámetros */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900">Últimas Liquidaciones de Nómina</h2>
              <p className="text-xs text-slate-500">Historial reciente con estado contable y de tesorería</p>
            </div>
            <Link to="/rrhh/nomina" className="text-xs font-bold text-indigo-600 hover:underline">
              Ver todas →
            </Link>
          </div>

          {nominasRecientes.length === 0 ? (
            <div className="p-10 text-center">
              <FileText size={32} className="mx-auto text-slate-300 mb-2" />
              <p className="text-sm font-semibold text-slate-700">Aún no has liquidado tu primera nómina</p>
              <p className="text-xs text-slate-500 mt-1">
                Registra tus empleados en <strong>Empleados y Contratos</strong> y genera la primera liquidación en 1 clic.
              </p>
              <Link
                to="/rrhh/nomina"
                className="inline-flex items-center gap-1.5 mt-4 px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700"
              >
                Crear primera nómina
              </Link>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="text-left px-4 py-3 font-bold">Número / Período</th>
                    <th className="text-center px-3 py-3 font-bold">Empl.</th>
                    <th className="text-right px-3 py-3 font-bold">Neto a Pagar</th>
                    <th className="text-right px-3 py-3 font-bold">Costo Empresa</th>
                    <th className="text-center px-4 py-3 font-bold">Estado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {nominasRecientes.map((n: any) => (
                    <tr key={n.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <Link to="/rrhh/nomina" className="font-bold text-slate-900 hover:text-indigo-600">
                          {n.numero}
                        </Link>
                        <p className="text-xs text-slate-500">{n.nombre}</p>
                      </td>
                      <td className="px-3 py-3 text-center font-semibold text-slate-700">{n.totalEmpleados}</td>
                      <td className="px-3 py-3 text-right font-bold text-slate-900">{formatCOP(n.totalNeto)}</td>
                      <td className="px-3 py-3 text-right text-xs font-semibold text-slate-600">{formatCOP(n.costoTotalEmpresa)}</td>
                      <td className="px-4 py-3 text-center">
                        <span className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${ESTADO_BADGE[n.estado] || 'bg-slate-100 text-slate-600'}`}>
                          {n.estado}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="space-y-4">
          {/* Resumen Parámetros Activos */}
          {param && (
            <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-bold text-slate-900">Parámetros Legales {param.anio}</h3>
                <Link to="/rrhh/configuracion" className="text-xs font-bold text-indigo-600 hover:underline">
                  Editar
                </Link>
              </div>
              <div className="space-y-2 text-xs">
                <div className="flex justify-between py-1 border-b border-slate-100">
                  <span className="text-slate-500">SMMLV</span>
                  <span className="font-bold text-slate-800">{formatCOP(param.smmlv)}</span>
                </div>
                <div className="flex justify-between py-1 border-b border-slate-100">
                  <span className="text-slate-500">Auxilio de Transporte</span>
                  <span className="font-bold text-slate-800">{formatCOP(param.auxilioTransporte)}</span>
                </div>
                <div className="flex justify-between py-1 border-b border-slate-100">
                  <span className="text-slate-500">Jornada Legal (horas/mes)</span>
                  <span className="font-bold text-slate-800">{param.horasMesLegal} h</span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-slate-500">Exoneración Ley 1607</span>
                  <span className={`font-bold ${param.exoneradoLey1607 ? 'text-emerald-600' : 'text-slate-600'}`}>
                    {param.exoneradoLey1607 ? 'Activa (Art. 114-1 E.T.)' : 'Inactiva'}
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* Alertas de contratos y cumpleaños */}
          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs space-y-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <AlertCircle size={15} className="text-amber-500" />
                <span>Contratos por vencer (45 días)</span>
              </h3>
              {contratosPorVencer.length === 0 ? (
                <p className="text-xs text-slate-500 mt-2 flex items-center gap-1.5">
                  <CheckCircle2 size={13} className="text-emerald-500" />
                  Sin contratos próximos a vencer.
                </p>
              ) : (
                <ul className="mt-2 space-y-2">
                  {contratosPorVencer.map((c: any) => (
                    <li key={c.id} className="text-xs bg-amber-50/70 border border-amber-200/70 rounded-lg p-2.5">
                      <p className="font-bold text-slate-800">{c.nombre}</p>
                      <p className="text-slate-500">{c.cargo} · Vence {formatDate(c.fechaFinContrato)}</p>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="pt-3 border-t border-slate-100">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <Calendar size={15} className="text-indigo-500" />
                <span>Cumpleaños del mes</span>
              </h3>
              {cumpleanosMes.length === 0 ? (
                <p className="text-xs text-slate-500 mt-2">Sin cumpleaños registrados este mes.</p>
              ) : (
                <ul className="mt-2 space-y-1.5">
                  {cumpleanosMes.map((c: any) => (
                    <li key={c.id} className="flex items-center justify-between text-xs py-1">
                      <span className="font-semibold text-slate-700">{c.nombre}</span>
                      <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 font-bold">Día {c.dia}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
