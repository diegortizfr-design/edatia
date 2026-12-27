import { useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import { NominaEmpleado, NominaPeriodo } from '../../services/rrhh.service'
import { getEmpresaConfig, getFormatosImpresion } from '../../services/configuracion.service'
import { getMediaUrl } from '../../services/api'
import { formatCOP, formatDate } from '../../lib/utils'
import { numeroALetrasCOP } from '../../utils/numeroALetras'
import { exportarDocumentoGraficoPDF, getPaperSpec } from '../../utils/ocPrintLayout'
import { X, Download, Printer } from 'lucide-react'

interface Props {
  periodo: NominaPeriodo
  nominaEmpleado?: NominaEmpleado | null
  mode: 'COLILLA' | 'PLANILLA'
  onClose: () => void
}

export function ColillaNominaModal({ periodo, nominaEmpleado, mode, onClose }: Props) {
  const sheetRef = useRef<HTMLDivElement>(null)
  const [exporting, setExporting] = useState(false)

  const { data: empresa } = useQuery({
    queryKey: ['empresa-config'],
    queryFn: getEmpresaConfig,
  })
  const { data: formatos } = useQuery({
    queryKey: ['formatos-impresion'],
    queryFn: getFormatosImpresion,
  })

  const fmtCarta = Array.isArray(formatos)
    ? formatos.find((f: any) => f.tipo === 'CARTA')
    : null

  const paperSpec = getPaperSpec(
    fmtCarta?.tamanoHoja || 'CARTA',
    mode === 'PLANILLA' ? 'HORIZONTAL' : 'VERTICAL',
  )
  const accent = fmtCarta?.colorAcento || empresa?.colorPrimario || '#4F46E5'
  const logoUrl = empresa?.logo ? getMediaUrl(empresa.logo, false) : ''

  const handleDownloadPdf = async () => {
    if (!sheetRef.current) return
    setExporting(true)
    try {
      const fname =
        mode === 'COLILLA' && nominaEmpleado
          ? `Colilla_${periodo.numero}_${(nominaEmpleado.empleado?.tercero?.nombre || nominaEmpleado.empleado?.codigo).replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`
          : `Planilla_Nomina_${periodo.numero}.pdf`
      await exportarDocumentoGraficoPDF(sheetRef.current, fname, paperSpec)
      toast.success('PDF generado correctamente')
    } catch (e: any) {
      toast.error(e?.message || 'Error generando PDF')
    } finally {
      setExporting(false)
    }
  }

  const devengados = nominaEmpleado?.detalles.filter((d) => d.tipo === 'DEVENGADO') || []
  const deducciones = nominaEmpleado?.detalles.filter((d) => d.tipo === 'DEDUCCION') || []

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-slate-100 rounded-2xl shadow-2xl w-full max-w-6xl max-h-[94vh] flex flex-col overflow-hidden">
        <div className="bg-white border-b border-slate-200 px-5 py-3.5 flex items-center justify-between gap-3 shrink-0 print:hidden">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              {mode === 'COLILLA' ? 'Desprendible de Pago (Colilla de Nómina)' : 'Planilla Resumen de Nómina'}
            </h3>
            <p className="text-xs text-slate-500">
              {periodo.numero} · {periodo.nombre}
              {nominaEmpleado ? ` · ${nominaEmpleado.empleado?.tercero?.nombre}` : ''}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handleDownloadPdf}
              disabled={exporting}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold disabled:opacity-50"
            >
              <Download size={14} />
              <span>{exporting ? 'Generando PDF...' : 'Descargar PDF'}</span>
            </button>
            <button
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold"
            >
              <Printer size={14} />
              <span>Imprimir</span>
            </button>
            <button onClick={onClose} className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg">
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-auto p-6 flex justify-center">
          <div ref={sheetRef} className="mx-auto">
            {mode === 'COLILLA' && nominaEmpleado ? (
              <div
                className="oc-sheet bg-white shadow-lg border border-slate-200 flex flex-col justify-between text-slate-800"
                style={{
                  width: `${paperSpec.widthPx}px`,
                  minHeight: `${paperSpec.safeHeightPx}px`,
                  padding: '34px 40px',
                  fontFamily: 'Inter, system-ui, sans-serif',
                }}
              >
                <div className="space-y-5">
                  {/* Encabezado */}
                  <div className="flex items-start justify-between pb-4 border-b-2" style={{ borderColor: accent }}>
                    <div className="flex items-center gap-3">
                      {logoUrl && fmtCarta?.mostrarLogo !== false && (
                        <img src={logoUrl} alt="Logo" className="h-12 w-auto max-w-[120px] object-contain" crossOrigin="anonymous" />
                      )}
                      <div>
                        <h1 className="text-base font-black uppercase text-slate-900">{empresa?.nombre || 'EMPRESA'}</h1>
                        <p className="text-[11px] font-semibold text-slate-600">
                          NIT: {empresa?.nit}{empresa?.digitoVerificacion ? `-${empresa.digitoVerificacion}` : ''}
                        </p>
                        <p className="text-[10px] text-slate-500">
                          {[empresa?.direccion, empresa?.municipio, empresa?.telefono].filter(Boolean).join(' · ')}
                        </p>
                      </div>
                    </div>
                    <div className="text-right">
                      <span
                        className="inline-block px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider text-white"
                        style={{ backgroundColor: accent }}
                      >
                        Desprendible de Pago
                      </span>
                      <p className="text-lg font-black text-slate-900 mt-1">{periodo.numero}</p>
                      <p className="text-[11px] text-slate-500">{periodo.nombre}</p>
                    </div>
                  </div>

                  {/* Ficha empleado y período */}
                  <div className="grid grid-cols-2 gap-4 bg-slate-50 border border-slate-200/80 rounded-xl p-3.5 text-[11px]">
                    <div className="space-y-1">
                      <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">Datos del Colaborador</p>
                      <p className="text-sm font-extrabold text-slate-900">{nominaEmpleado.empleado?.tercero?.nombre}</p>
                      <p><span className="text-slate-500">Documento:</span> <strong>{nominaEmpleado.empleado?.tercero?.tipoDocumento} {nominaEmpleado.empleado?.tercero?.numeroDocumento}</strong></p>
                      <p><span className="text-slate-500">Cargo:</span> <strong>{nominaEmpleado.empleado?.cargo}</strong> {nominaEmpleado.empleado?.area ? `(${nominaEmpleado.empleado.area})` : ''}</p>
                      <p><span className="text-slate-500">Salario Básico:</span> <strong>{formatCOP(nominaEmpleado.salarioBaseMensual)}</strong> · <span className="text-slate-500">IBC:</span> <strong>{formatCOP(nominaEmpleado.ibc)}</strong></p>
                    </div>
                    <div className="space-y-1">
                      <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">Detalle del Período y Pago</p>
                      <p><span className="text-slate-500">Período:</span> <strong>{formatDate(periodo.fechaInicio)} al {formatDate(periodo.fechaFin)}</strong></p>
                      <p><span className="text-slate-500">Fecha de Pago:</span> <strong>{formatDate(periodo.fechaPago)}</strong> · <span className="text-slate-500">Días laborados:</span> <strong>{nominaEmpleado.diasTrabajados}</strong></p>
                      <p><span className="text-slate-500">EPS / Pensión:</span> <strong>{nominaEmpleado.empleado?.eps || 'N/A'}</strong> / <strong>{nominaEmpleado.empleado?.fondoPension || 'N/A'}</strong></p>
                      <p><span className="text-slate-500">Cuenta Pago:</span> <strong>{nominaEmpleado.empleado?.banco ? `${nominaEmpleado.empleado.banco} (${nominaEmpleado.empleado.tipoCuenta || ''}) ${nominaEmpleado.empleado.numeroCuenta || ''}` : nominaEmpleado.empleado?.medioPago}</strong></p>
                    </div>
                  </div>

                  {/* Dos columnas: Devengados vs Deducciones */}
                  <div className="grid grid-cols-2 gap-4">
                    {/* Devengados */}
                    <div className="border border-slate-200 rounded-xl overflow-hidden">
                      <div className="bg-emerald-50 border-b border-emerald-200 px-3 py-2 flex justify-between text-[11px] font-extrabold text-emerald-900 uppercase">
                        <span>Devengados</span>
                        <span>Valor</span>
                      </div>
                      <table className="w-full text-[11px]">
                        <tbody className="divide-y divide-slate-100">
                          {devengados.map((d) => (
                            <tr key={d.id}>
                              <td className="px-3 py-2">
                                <p className="font-semibold text-slate-800">{d.descripcion}</p>
                                <p className="text-[10px] text-slate-400">{Number(d.cantidad)} {d.unidad.toLowerCase()}</p>
                              </td>
                              <td className="px-3 py-2 text-right font-bold text-slate-900 whitespace-nowrap">
                                {formatCOP(d.valorTotal)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot>
                          <tr className="bg-emerald-50/60 border-t border-emerald-200 font-extrabold text-emerald-900">
                            <td className="px-3 py-2">TOTAL DEVENGADO</td>
                            <td className="px-3 py-2 text-right">{formatCOP(nominaEmpleado.totalDevengado)}</td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>

                    {/* Deducciones */}
                    <div className="border border-slate-200 rounded-xl overflow-hidden flex flex-col justify-between">
                      <div>
                        <div className="bg-rose-50 border-b border-rose-200 px-3 py-2 flex justify-between text-[11px] font-extrabold text-rose-900 uppercase">
                          <span>Deducciones</span>
                          <span>Valor</span>
                        </div>
                        <table className="w-full text-[11px]">
                          <tbody className="divide-y divide-slate-100">
                            {deducciones.length === 0 ? (
                              <tr>
                                <td colSpan={2} className="px-3 py-4 text-center text-slate-400">Sin deducciones en este período</td>
                              </tr>
                            ) : (
                              deducciones.map((d) => (
                                <tr key={d.id}>
                                  <td className="px-3 py-2">
                                    <p className="font-semibold text-slate-800">{d.descripcion}</p>
                                  </td>
                                  <td className="px-3 py-2 text-right font-bold text-rose-700 whitespace-nowrap">
                                    {formatCOP(d.valorTotal)}
                                  </td>
                                </tr>
                              ))
                            )}
                          </tbody>
                        </table>
                      </div>
                      <div className="bg-rose-50/60 border-t border-rose-200 px-3 py-2 flex justify-between text-[11px] font-extrabold text-rose-900">
                        <span>TOTAL DEDUCCIONES</span>
                        <span>{formatCOP(nominaEmpleado.totalDeducciones)}</span>
                      </div>
                    </div>
                  </div>

                  {/* Neto a pagar destacado */}
                  <div className="rounded-xl p-4 flex items-center justify-between border-2" style={{ borderColor: accent, backgroundColor: '#F8FAFC' }}>
                    <div>
                      <p className="text-[10px] font-extrabold uppercase tracking-widest text-slate-500">Neto a Pagar al Colaborador</p>
                      <p className="text-[11px] font-semibold text-slate-600 mt-0.5 uppercase">
                        SON: {numeroALetrasCOP(nominaEmpleado.netoPagar)}
                      </p>
                    </div>
                    <p className="text-2xl font-black" style={{ color: accent }}>
                      {formatCOP(nominaEmpleado.netoPagar)}
                    </p>
                  </div>

                  {/* Firmas */}
                  <div className="grid grid-cols-2 gap-12 pt-14 text-center text-xs">
                    <div className="border-t border-slate-400 pt-2">
                      <p className="font-bold text-slate-800 uppercase">{empresa?.nombre || 'Empleador'}</p>
                      <p className="text-[10px] text-slate-500">Firma Autorizada / Gestión Humana</p>
                    </div>
                    <div className="border-t border-slate-400 pt-2">
                      <p className="font-bold text-slate-800 uppercase">{nominaEmpleado.empleado?.tercero?.nombre}</p>
                      <p className="text-[10px] text-slate-500">
                        Recibí Conforme · {nominaEmpleado.empleado?.tercero?.tipoDocumento} {nominaEmpleado.empleado?.tercero?.numeroDocumento}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-200 flex justify-between text-[10px] text-slate-400">
                  <span>Comprobante generado por Edatia ERP · Módulo Nómina Colombia</span>
                  <span>Estado: {periodo.estado}</span>
                </div>
              </div>
            ) : (
              /* PLANILLA RESUMEN HORIZONTAL */
              <div
                className="oc-sheet bg-white shadow-lg border border-slate-200 flex flex-col justify-between text-slate-800"
                style={{
                  width: `${paperSpec.widthPx}px`,
                  minHeight: `${paperSpec.safeHeightPx}px`,
                  padding: '28px 34px',
                  fontFamily: 'Inter, system-ui, sans-serif',
                }}
              >
                <div className="space-y-4">
                  <div className="flex items-center justify-between pb-3 border-b-2" style={{ borderColor: accent }}>
                    <div className="flex items-center gap-3">
                      {logoUrl && fmtCarta?.mostrarLogo !== false && (
                        <img src={logoUrl} alt="Logo" className="h-10 w-auto max-w-[110px] object-contain" crossOrigin="anonymous" />
                      )}
                      <div>
                        <h1 className="text-base font-black uppercase text-slate-900">{empresa?.nombre || 'EMPRESA'}</h1>
                        <p className="text-[11px] text-slate-500">NIT: {empresa?.nit} · Planilla Resumen de Nómina</p>
                      </div>
                    </div>
                    <div className="text-right">
                      <p className="text-base font-black text-slate-900">{periodo.numero} — {periodo.nombre}</p>
                      <p className="text-[11px] text-slate-500">
                        {formatDate(periodo.fechaInicio)} al {formatDate(periodo.fechaFin)} · Pago: {formatDate(periodo.fechaPago)} · Estado: {periodo.estado}
                      </p>
                    </div>
                  </div>

                  <table className="w-full text-[10px] border border-slate-200">
                    <thead className="bg-slate-800 text-white uppercase">
                      <tr>
                        <th className="text-left px-2 py-2">Empleado</th>
                        <th className="text-center px-1.5 py-2">Días</th>
                        <th className="text-right px-2 py-2">Sueldo Per.</th>
                        <th className="text-right px-2 py-2">Aux. Trans.</th>
                        <th className="text-right px-2 py-2">Otros Dev.</th>
                        <th className="text-right px-2 py-2">Devengado</th>
                        <th className="text-right px-2 py-2">Salud+Pen.</th>
                        <th className="text-right px-2 py-2">Otras Ded.</th>
                        <th className="text-right px-2 py-2">Neto Pagar</th>
                        <th className="text-right px-2 py-2">Aportes Emp.</th>
                        <th className="text-right px-2 py-2">Provisiones</th>
                        <th className="text-right px-2 py-2">Costo Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {(periodo.empleados || []).map((ne) => (
                        <tr key={ne.id}>
                          <td className="px-2 py-1.5">
                            <p className="font-bold text-slate-900">{ne.empleado?.tercero?.nombre}</p>
                            <p className="text-[9px] text-slate-500">{ne.empleado?.tercero?.numeroDocumento} · {ne.empleado?.cargo}</p>
                          </td>
                          <td className="px-1.5 py-1.5 text-center font-semibold">{ne.diasTrabajados}</td>
                          <td className="px-2 py-1.5 text-right">{formatCOP(ne.salarioBasePeriodo)}</td>
                          <td className="px-2 py-1.5 text-right">{formatCOP(ne.auxilioTransporte)}</td>
                          <td className="px-2 py-1.5 text-right">{formatCOP(ne.totalOtrosDevengados)}</td>
                          <td className="px-2 py-1.5 text-right font-bold">{formatCOP(ne.totalDevengado)}</td>
                          <td className="px-2 py-1.5 text-right text-rose-700">
                            {formatCOP(Number(ne.saludEmpleado) + Number(ne.pensionEmpleado) + Number(ne.fondoSolidaridad))}
                          </td>
                          <td className="px-2 py-1.5 text-right text-rose-700">
                            {formatCOP(Number(ne.retefuente) + Number(ne.totalOtrasDeducciones))}
                          </td>
                          <td className="px-2 py-1.5 text-right font-black text-indigo-800">{formatCOP(ne.netoPagar)}</td>
                          <td className="px-2 py-1.5 text-right">{formatCOP(ne.totalAportesEmpleador)}</td>
                          <td className="px-2 py-1.5 text-right">{formatCOP(ne.totalProvisiones)}</td>
                          <td className="px-2 py-1.5 text-right font-bold">{formatCOP(ne.costoTotalEmpresa)}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot className="bg-slate-100 font-black text-slate-900 border-t-2 border-slate-300">
                      <tr>
                        <td colSpan={5} className="px-2 py-2 uppercase">Totales ({periodo.totalEmpleados} empleados)</td>
                        <td className="px-2 py-2 text-right">{formatCOP(periodo.totalDevengado)}</td>
                        <td colSpan={2} className="px-2 py-2 text-right text-rose-800">{formatCOP(periodo.totalDeducciones)}</td>
                        <td className="px-2 py-2 text-right text-indigo-800">{formatCOP(periodo.totalNeto)}</td>
                        <td className="px-2 py-2 text-right">{formatCOP(periodo.totalAportesEmpleador)}</td>
                        <td className="px-2 py-2 text-right">{formatCOP(periodo.totalProvisiones)}</td>
                        <td className="px-2 py-2 text-right">{formatCOP(periodo.costoTotalEmpresa)}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>

                <div className="pt-3 border-t border-slate-200 flex justify-between text-[10px] text-slate-400">
                  <span>Planilla generada por Edatia ERP · {periodo.comprobante ? `Comprobante: ${periodo.comprobante.numero}` : 'Sin causar'} {periodo.egreso ? `· Egreso: ${periodo.egreso.numero}` : ''}</span>
                  <span>SON NETO: {numeroALetrasCOP(periodo.totalNeto)}</span>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
