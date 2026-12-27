import api from './api'

// ═════════════════════════════════════════════════════════════════════════════
// TIPOS — MÓDULO RRHH & NÓMINA (COLOMBIA)
// ═════════════════════════════════════════════════════════════════════════════

export interface ParametroNomina {
  id: number
  empresaId: number
  anio: number
  smmlv: number | string
  auxilioTransporte: number | string
  uvt: number | string
  horasMesLegal: number
  topeAuxTransporteSmmlv: number | string
  exoneradoLey1607: boolean
  saludEmpleadoPct: number | string
  pensionEmpleadoPct: number | string
  saludEmpleadorPct: number | string
  pensionEmpleadorPct: number | string
  ccfPct: number | string
  senaPct: number | string
  icbfPct: number | string
  arlRiesgo1Pct: number | string
  arlRiesgo2Pct: number | string
  arlRiesgo3Pct: number | string
  arlRiesgo4Pct: number | string
  arlRiesgo5Pct: number | string
  cesantiasPct: number | string
  interesesCesantiasPct: number | string
  primaPct: number | string
  vacacionesPct: number | string
  pucSueldoAdmin: string
  pucSueldoVentas: string
  pucAuxTransporte: string
  pucHorasExtras: string
  pucComisiones: string
  pucAporteEps: string
  pucAportePension: string
  pucAporteArl: string
  pucAporteCcf: string
  pucProvisionCesantias: string
  pucProvisionIntereses: string
  pucProvisionPrima: string
  pucProvisionVacaciones: string
  pucSalariosPorPagar: string
  pucAportesPorPagar: string
  pucFondosPensionPagar: string
  pucRetefuentePagar: string
  pucPrestamosEmpleados: string
  pucPasivoCesantias: string
  pucPasivoIntereses: string
  pucPasivoPrima: string
  pucPasivoVacaciones: string
}

export interface ConceptoNomina {
  id: number
  empresaId: number
  codigo: string
  nombre: string
  tipo: 'DEVENGADO' | 'DEDUCCION'
  categoria: string
  esSalarial: boolean
  aplicaSeguridadSocial: boolean
  factorHora?: number | string | null
  cuentaPucCodigo?: string | null
  codigoDian?: string | null
  esSistema: boolean
  activo: boolean
}

export interface TerceroDisponible {
  id: number
  tipoDocumento: string
  numeroDocumento: string
  nombre: string
  email?: string | null
  telefono?: string | null
  celular?: string | null
  direccion?: string | null
  municipio?: string | null
  esColaborador: boolean
  esVendedor: boolean
}

export interface Empleado {
  id: number
  empresaId: number
  terceroId: number
  tercero: {
    id: number
    tipoDocumento: string
    numeroDocumento: string
    nombre: string
    email?: string | null
    telefono?: string | null
    celular?: string | null
    direccion?: string | null
    municipio?: string | null
    departamento?: string | null
  }
  sucursalId?: number | null
  sucursal?: { id: number; codigo: string; nombre: string } | null
  codigo: string
  cargo: string
  area?: string | null
  centroCosto: 'ADMIN' | 'VENTAS'
  tipoContrato: string
  tipoSalario: string
  salarioBase: number | string
  aplicaAuxTransporte: boolean
  frecuenciaPago: 'QUINCENAL' | 'MENSUAL' | 'SEMANAL'
  fechaIngreso: string
  fechaFinContrato?: string | null
  fechaRetiro?: string | null
  motivoRetiro?: string | null
  fechaNacimiento?: string | null
  riesgoArl: number
  eps?: string | null
  fondoPension?: string | null
  fondoCesantias?: string | null
  arl?: string | null
  cajaCompensacion?: string | null
  banco?: string | null
  tipoCuenta?: string | null
  numeroCuenta?: string | null
  medioPago: string
  tipoTrabajadorDian: string
  subtipoTrabajadorDian: string
  altoRiesgoPension: boolean
  estado: 'ACTIVO' | 'INACTIVO' | 'LICENCIA' | 'RETIRADO'
  observaciones?: string | null
  _count?: { prestamos: number; novedades: number }
}

export interface NovedadNomina {
  id: number
  empresaId: number
  empleadoId: number
  empleado: Empleado
  conceptoId: number
  concepto: ConceptoNomina
  periodoId?: number | null
  periodo?: { id: number; numero: string; nombre: string; estado: string } | null
  fecha: string
  cantidad: number | string
  valorUnitario: number | string
  valorTotal: number | string
  observacion?: string | null
  estado: 'PENDIENTE' | 'APLICADA' | 'ANULADA'
}

export interface PrestamoEmpleado {
  id: number
  empresaId: number
  empleadoId: number
  empleado: Empleado
  fechaDesembolso: string
  concepto: string
  montoTotal: number | string
  cuotasTotales: number
  cuotasPagadas: number
  valorCuota: number | string
  saldoPendiente: number | string
  descuentoAutomatico: boolean
  estado: 'ACTIVO' | 'PAGADO' | 'ANULADO'
  observaciones?: string | null
}

export interface NominaDetalle {
  id: number
  conceptoId?: number | null
  codigo: string
  descripcion: string
  tipo: 'DEVENGADO' | 'DEDUCCION'
  cantidad: number | string
  unidad: string
  valorUnitario: number | string
  valorTotal: number | string
  esSalarial: boolean
  novedadId?: number | null
  prestamoId?: number | null
  orden: number
}

export interface NominaEmpleado {
  id: number
  periodoId: number
  empleadoId: number
  empleado: Empleado
  diasTrabajados: number
  diasIncapacidad: number
  diasLicenciaNoRem: number
  salarioBaseMensual: number | string
  salarioBasePeriodo: number | string
  auxilioTransporte: number | string
  totalOtrosDevengados: number | string
  ibc: number | string
  totalDevengado: number | string
  saludEmpleado: number | string
  pensionEmpleado: number | string
  fondoSolidaridad: number | string
  retefuente: number | string
  totalOtrasDeducciones: number | string
  totalDeducciones: number | string
  netoPagar: number | string
  epsEmpleador: number | string
  pensionEmpleador: number | string
  arlEmpleador: number | string
  ccfEmpleador: number | string
  senaEmpleador: number | string
  icbfEmpleador: number | string
  totalAportesEmpleador: number | string
  provCesantias: number | string
  provInteresesCesantias: number | string
  provPrima: number | string
  provVacaciones: number | string
  totalProvisiones: number | string
  costoTotalEmpresa: number | string
  cune?: string | null
  estadoDian: string
  detalles: NominaDetalle[]
}

export interface NominaPeriodo {
  id: number
  empresaId: number
  numero: string
  nombre: string
  frecuencia: 'QUINCENAL' | 'MENSUAL' | 'SEMANAL'
  anio: number
  mes: number
  numeroPeriodo: number
  fechaInicio: string
  fechaFin: string
  fechaPago: string
  diasPeriodo: number
  totalEmpleados: number
  totalDevengado: number | string
  totalDeducciones: number | string
  totalNeto: number | string
  totalAportesEmpleador: number | string
  totalProvisiones: number | string
  costoTotalEmpresa: number | string
  estado: 'BORRADOR' | 'APROBADA' | 'PAGADA' | 'ANULADA'
  comprobanteId?: number | null
  comprobante?: { id: number; numero: string; estado?: string; lineas?: any[] } | null
  egresoId?: number | null
  egreso?: { id: number; numero: string; estado?: string; cajaBanco?: { id: number; nombre: string; tipo: string } | null } | null
  observaciones?: string | null
  empleados?: NominaEmpleado[]
  _count?: { empleados: number }
}

export interface PrestacionLiquidacion {
  id: number
  numero: string
  empleadoId: number
  empleado: Empleado
  tipo: 'PRIMA' | 'VACACIONES' | 'CESANTIAS' | 'LIQUIDACION_CONTRATO'
  fechaInicio: string
  fechaCorte: string
  diasLiquidados: number
  salarioBase: number | string
  auxilioTransporte: number | string
  promedioVariables: number | string
  baseLiquidacion: number | string
  valorPrima: number | string
  valorCesantias: number | string
  valorInteresesCesantias: number | string
  valorVacaciones: number | string
  valorIndemnizacion: number | string
  otrosDevengados: number | string
  totalDeducciones: number | string
  totalNeto: number | string
  motivoRetiro?: string | null
  observaciones?: string | null
  estado: 'BORRADOR' | 'APROBADA' | 'PAGADA' | 'ANULADA'
  egreso?: { id: number; numero: string } | null
}

// ═════════════════════════════════════════════════════════════════════════════
// ENDPOINTS REST — /api/v1/rrhh/*
// ═════════════════════════════════════════════════════════════════════════════

export const getRrhhDashboard = () =>
  api.get('/rrhh/dashboard').then((r) => r.data)

// Parámetros y Conceptos
export const getParametrosNomina = (anio?: number) =>
  api.get('/rrhh/parametros', { params: anio ? { anio } : undefined }).then((r) => r.data as { actual: ParametroNomina; anios: ParametroNomina[] })

export const updateParametroNomina = (anio: number, dto: Partial<ParametroNomina>) =>
  api.put(`/rrhh/parametros/${anio}`, dto).then((r) => r.data as ParametroNomina)

export const getConceptosNomina = (tipo?: string) =>
  api.get('/rrhh/conceptos', { params: tipo ? { tipo } : undefined }).then((r) => r.data as ConceptoNomina[])

export const createConceptoNomina = (dto: any) =>
  api.post('/rrhh/conceptos', dto).then((r) => r.data as ConceptoNomina)

export const updateConceptoNomina = (id: number, dto: any) =>
  api.patch(`/rrhh/conceptos/${id}`, dto).then((r) => r.data as ConceptoNomina)

// Empleados
export const getTercerosDisponiblesRrhh = (search?: string) =>
  api.get('/rrhh/terceros-disponibles', { params: search ? { search } : undefined }).then((r) => r.data as TerceroDisponible[])

export const getEmpleados = (params?: { estado?: string; search?: string; sucursalId?: number }) =>
  api.get('/rrhh/empleados', { params }).then((r) => r.data as Empleado[])

export const getEmpleadoById = (id: number) =>
  api.get(`/rrhh/empleados/${id}`).then((r) => r.data as Empleado)

export const createEmpleado = (dto: any) =>
  api.post('/rrhh/empleados', dto).then((r) => r.data as Empleado)

export const updateEmpleado = (id: number, dto: any) =>
  api.patch(`/rrhh/empleados/${id}`, dto).then((r) => r.data as Empleado)

export const deleteEmpleado = (id: number) =>
  api.delete(`/rrhh/empleados/${id}`).then((r) => r.data)

// Novedades y Préstamos
export const getNovedadesNomina = (params?: { estado?: string; empleadoId?: number; periodoId?: number }) =>
  api.get('/rrhh/novedades', { params }).then((r) => r.data as NovedadNomina[])

export const createNovedadNomina = (dto: any) =>
  api.post('/rrhh/novedades', dto).then((r) => r.data as NovedadNomina)

export const deleteNovedadNomina = (id: number) =>
  api.delete(`/rrhh/novedades/${id}`).then((r) => r.data)

export const getPrestamosEmpleados = (params?: { estado?: string; empleadoId?: number }) =>
  api.get('/rrhh/prestamos', { params }).then((r) => r.data as PrestamoEmpleado[])

export const createPrestamoEmpleado = (dto: any) =>
  api.post('/rrhh/prestamos', dto).then((r) => r.data as PrestamoEmpleado)

export const updatePrestamoEmpleado = (id: number, dto: any) =>
  api.patch(`/rrhh/prestamos/${id}`, dto).then((r) => r.data as PrestamoEmpleado)

// Períodos de Nómina
export const getNominas = (params?: { anio?: number; estado?: string }) =>
  api.get('/rrhh/nominas', { params }).then((r) => r.data as NominaPeriodo[])

export const getNominaById = (id: number) =>
  api.get(`/rrhh/nominas/${id}`).then((r) => r.data as NominaPeriodo)

export const createNominaPeriodo = (dto: any) =>
  api.post('/rrhh/nominas', dto).then((r) => r.data as NominaPeriodo)

export const recalcularNominaPeriodo = (id: number) =>
  api.post(`/rrhh/nominas/${id}/recalcular`).then((r) => r.data as NominaPeriodo)

export const aprobarNominaPeriodo = (id: number, dto?: { generarComprobanteContable?: boolean }) =>
  api.post(`/rrhh/nominas/${id}/aprobar`, dto || {}).then((r) => r.data as NominaPeriodo)

export const pagarNominaPeriodo = (id: number, dto: { cajaBancoId: number; medioPago?: string; fechaPago?: string; documentoConfigId?: number | null; referencia?: string; notas?: string }) =>
  api.post(`/rrhh/nominas/${id}/pagar`, dto).then((r) => r.data as NominaPeriodo)

export const anularNominaPeriodo = (id: number, dto: { motivo?: string; codigoAutorizacion?: string }) =>
  api.post(`/rrhh/nominas/${id}/anular`, dto).then((r) => r.data as NominaPeriodo)

// Prestaciones y Liquidaciones
export const getPrestaciones = (tipo?: string) =>
  api.get('/rrhh/prestaciones', { params: tipo ? { tipo } : undefined }).then((r) => r.data as PrestacionLiquidacion[])

export const previewPrestacion = (dto: any) =>
  api.post('/rrhh/prestaciones/preview', dto).then((r) => r.data)

export const createPrestacion = (dto: any) =>
  api.post('/rrhh/prestaciones', dto).then((r) => r.data as PrestacionLiquidacion)

export const pagarPrestacion = (id: number, dto: { cajaBancoId: number; medioPago?: string; fechaPago?: string; referencia?: string }) =>
  api.post(`/rrhh/prestaciones/${id}/pagar`, dto).then((r) => r.data as PrestacionLiquidacion)

export const anularPrestacion = (id: number) =>
  api.post(`/rrhh/prestaciones/${id}/anular`).then((r) => r.data)
