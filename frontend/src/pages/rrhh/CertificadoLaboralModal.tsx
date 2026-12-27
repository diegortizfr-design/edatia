import { useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import { Empleado } from '../../services/rrhh.service'
import { getEmpresaConfig, getFormatosImpresion } from '../../services/configuracion.service'
import { getMediaUrl } from '../../services/api'
import { formatCOP, formatDate } from '../../lib/utils'
import { numeroALetrasCOP } from '../../utils/numeroALetras'
import { exportarDocumentoGraficoPDF, getPaperSpec } from '../../utils/ocPrintLayout'
import { X, Download, Printer } from 'lucide-react'

const CONTRATO_LABEL: Record<string, string> = {
  INDEFINIDO: 'Término Indefinido',
  FIJO: 'Término Fijo',
  OBRA_LABOR: 'Obra o Labor',
  APRENDIZAJE: 'Contrato de Aprendizaje',
  PRESTACION_SERVICIOS: 'Prestación de Servicios',
}

interface Props {
  empleado: Empleado
  onClose: () => void
}

export function CertificadoLaboralModal({ empleado, onClose }: Props) {
  const sheetRef = useRef<HTMLDivElement>(null)
  const [exporting, setExporting] = useState(false)
  const [incluirSalario, setIncluirSalario] = useState(true)
  const [dirigidoA, setDirigidoA] = useState('A QUIEN INTERESE')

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
  const paperSpec = getPaperSpec(fmtCarta?.tamanoHoja || 'CARTA', 'VERTICAL')
  const accent = fmtCarta?.colorAcento || empresa?.colorPrimario || '#4F46E5'
  const logoUrl = empresa?.logo ? getMediaUrl(empresa.logo, false) : ''

  const hoyTexto = new Intl.DateTimeFormat('es-CO', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'America/Bogota',
  }).format(new Date())

  const handleDescargarPdf = async () => {
    if (!sheetRef.current) return
    setExporting(true)
    try {
      const safeName = (empleado.tercero?.nombre || empleado.codigo).replace(/[^a-zA-Z0-9_-]/g, '_')
      await exportarDocumentoGraficoPDF(
        sheetRef.current,
        `Certificado_Laboral_${safeName}.pdf`,
        paperSpec,
      )
      toast.success('Certificado laboral descargado en PDF')
    } catch (e: any) {
      toast.error(e?.message || 'Error al generar el PDF')
    } finally {
      setExporting(false)
    }
  }

  const salarioNum = Number(empleado.salarioBase || 0)

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-slate-100 rounded-2xl shadow-2xl w-full max-w-4xl max-h-[94vh] flex flex-col overflow-hidden">
        {/* Barra superior */}
        <div className="bg-white border-b border-slate-200 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 shrink-0 print:hidden">
          <div>
            <h3 className="text-base font-bold text-slate-900">Certificado Laboral</h3>
            <p className="text-xs text-slate-500">{empleado.tercero?.nombre} · {empleado.codigo}</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <input
              type="text"
              value={dirigidoA}
              onChange={(e) => setDirigidoA(e.target.value)}
              placeholder="Dirigido a..."
              className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-slate-50 w-44"
            />
            <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={incluirSalario}
                onChange={(e) => setIncluirSalario(e.target.checked)}
                className="rounded text-indigo-600"
              />
              Incluir salario
            </label>
            <button
              onClick={handleDescargarPdf}
              disabled={exporting}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold disabled:opacity-50"
            >
              <Download size={14} />
              <span>{exporting ? 'Generando...' : 'Descargar PDF'}</span>
            </button>
            <button
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold"
            >
              <Printer size={14} />
              <span>Imprimir</span>
            </button>
            <button onClick={onClose} className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg">
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Vista previa hoja */}
        <div className="flex-1 overflow-auto p-6 flex justify-center">
          <div ref={sheetRef} className="mx-auto">
            <div
              className="oc-sheet bg-white shadow-lg border border-slate-200 flex flex-col justify-between text-slate-800"
              style={{
                width: `${paperSpec.widthPx}px`,
                minHeight: `${paperSpec.safeHeightPx}px`,
                padding: '48px 56px',
                fontFamily: 'Inter, system-ui, sans-serif',
              }}
            >
              <div>
                {/* Membrete */}
                <div className="flex items-center justify-between pb-6 border-b-2" style={{ borderColor: accent }}>
                  <div className="flex items-center gap-4">
                    {logoUrl && fmtCarta?.mostrarLogo !== false && (
                      <img src={logoUrl} alt="Logo" className="h-14 w-auto max-w-[140px] object-contain" crossOrigin="anonymous" />
                    )}
                    <div>
                      <h1 className="text-lg font-black uppercase tracking-tight text-slate-900">
                        {empresa?.nombre || 'EMPRESA'}
                      </h1>
                      <p className="text-xs text-slate-600 font-semibold">
                        NIT: {empresa?.nit}{empresa?.digitoVerificacion ? `-${empresa.digitoVerificacion}` : ''}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {[empresa?.direccion, empresa?.municipio, empresa?.departamento].filter(Boolean).join(' · ')}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {[empresa?.telefono, empresa?.email].filter(Boolean).join(' · ')}
                      </p>
                    </div>
                  </div>
                  <div className="text-right text-xs text-slate-500">
                    <p className="font-bold uppercase tracking-widest text-[10px]" style={{ color: accent }}>
                      Gestión Humana
                    </p>
                    <p className="mt-1">{empresa?.municipio || 'Colombia'}, {hoyTexto}</p>
                  </div>
                </div>

                {/* Cuerpo */}
                <div className="mt-12 text-center">
                  <p className="text-xs font-bold uppercase tracking-widest text-slate-500">
                    {dirigidoA || 'A QUIEN INTERESE'}
                  </p>
                  <h2 className="text-xl font-black uppercase tracking-wide text-slate-900 mt-4">
                    CERTIFICACIÓN LABORAL
                  </h2>
                </div>

                <div className="mt-10 space-y-5 text-[14px] leading-8 text-justify text-slate-700">
                  <p>
                    <strong>{empresa?.nombre || 'LA EMPRESA'}</strong>, identificada con NIT{' '}
                    <strong>{empresa?.nit}{empresa?.digitoVerificacion ? `-${empresa.digitoVerificacion}` : ''}</strong>,
                    certifica que el(la) señor(a){' '}
                    <strong className="uppercase">{empleado.tercero?.nombre}</strong>, identificado(a) con{' '}
                    <strong>{empleado.tercero?.tipoDocumento || 'CC'} N.º {empleado.tercero?.numeroDocumento}</strong>,
                    {empleado.estado === 'RETIRADO' ? (
                      <>
                        {' '}laboró en nuestra compañía desde el <strong>{formatDate(empleado.fechaIngreso)}</strong>
                        {empleado.fechaRetiro ? <> hasta el <strong>{formatDate(empleado.fechaRetiro)}</strong></> : ''},
                        desempeñando el cargo de <strong>{empleado.cargo}</strong>
                      </>
                    ) : (
                      <>
                        {' '}se encuentra vinculado(a) laboralmente con nuestra compañía desde el{' '}
                        <strong>{formatDate(empleado.fechaIngreso)}</strong> hasta la fecha, desempeñando el cargo de{' '}
                        <strong>{empleado.cargo}</strong>
                      </>
                    )}
                    {empleado.area ? <> en el área de <strong>{empleado.area}</strong></> : ''}, mediante contrato{' '}
                    <strong>{CONTRATO_LABEL[empleado.tipoContrato] || empleado.tipoContrato}</strong>.
                  </p>

                  {incluirSalario && (
                    <p>
                      Por sus servicios devenga una asignación básica mensual de{' '}
                      <strong>{formatCOP(salarioNum)}</strong> ({numeroALetrasCOP(salarioNum)}), modalidad{' '}
                      <strong>{empleado.tipoSalario === 'INTEGRAL' ? 'Salario Integral' : 'Salario Ordinario'}</strong>
                      {empleado.aplicaAuxTransporte && empleado.tipoSalario !== 'INTEGRAL'
                        ? ', más el auxilio legal de transporte en los casos que aplique conforme a la ley vigente'
                        : ''}
                      .
                    </p>
                  )}

                  <p>
                    La presente certificación se expide a solicitud del(la) interesado(a) en la ciudad de{' '}
                    <strong>{empresa?.municipio || 'Colombia'}</strong>, a los <strong>{hoyTexto}</strong>.
                  </p>
                </div>

                {/* Firma */}
                <div className="mt-20">
                  <p className="text-sm text-slate-700 mb-14">Cordialmente,</p>
                  <div className="w-72 border-t border-slate-400 pt-2">
                    <p className="text-sm font-bold text-slate-900 uppercase">
                      {empresa?.representanteLegal || 'DIRECCIÓN DE GESTIÓN HUMANA'}
                    </p>
                    <p className="text-xs text-slate-600">
                      {empresa?.representanteLegal ? 'Representante Legal' : 'Recursos Humanos'}
                    </p>
                    <p className="text-xs font-semibold text-slate-500 mt-0.5">{empresa?.nombre}</p>
                  </div>
                </div>
              </div>

              {/* Pie de página */}
              <div className="pt-4 border-t border-slate-200 flex items-center justify-between text-[10px] text-slate-400">
                <span>Documento generado desde Edatia ERP · Módulo RRHH</span>
                <span>{empresa?.web || empresa?.email || ''}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
