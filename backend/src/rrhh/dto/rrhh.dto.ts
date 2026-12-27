import {
  IsString,
  IsOptional,
  IsNumber,
  IsBoolean,
  IsInt,
  IsArray,
  Min,
  Max,
  IsIn,
} from 'class-validator';
import { Type } from 'class-transformer';

export class UpdateParametroNominaDto {
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) smmlv?: number;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) auxilioTransporte?: number;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) uvt?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(100) @Max(300) horasMesLegal?: number;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) topeAuxTransporteSmmlv?: number;
  @IsOptional() @IsBoolean() exoneradoLey1607?: boolean;

  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) saludEmpleadoPct?: number;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) pensionEmpleadoPct?: number;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) saludEmpleadorPct?: number;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) pensionEmpleadorPct?: number;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) ccfPct?: number;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) senaPct?: number;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) icbfPct?: number;

  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) arlRiesgo1Pct?: number;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) arlRiesgo2Pct?: number;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) arlRiesgo3Pct?: number;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) arlRiesgo4Pct?: number;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) arlRiesgo5Pct?: number;

  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) cesantiasPct?: number;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) interesesCesantiasPct?: number;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) primaPct?: number;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) vacacionesPct?: number;

  @IsOptional() @IsString() pucSueldoAdmin?: string;
  @IsOptional() @IsString() pucSueldoVentas?: string;
  @IsOptional() @IsString() pucAuxTransporte?: string;
  @IsOptional() @IsString() pucHorasExtras?: string;
  @IsOptional() @IsString() pucComisiones?: string;
  @IsOptional() @IsString() pucAporteEps?: string;
  @IsOptional() @IsString() pucAportePension?: string;
  @IsOptional() @IsString() pucAporteArl?: string;
  @IsOptional() @IsString() pucAporteCcf?: string;
  @IsOptional() @IsString() pucProvisionCesantias?: string;
  @IsOptional() @IsString() pucProvisionIntereses?: string;
  @IsOptional() @IsString() pucProvisionPrima?: string;
  @IsOptional() @IsString() pucProvisionVacaciones?: string;
  @IsOptional() @IsString() pucSalariosPorPagar?: string;
  @IsOptional() @IsString() pucAportesPorPagar?: string;
  @IsOptional() @IsString() pucFondosPensionPagar?: string;
  @IsOptional() @IsString() pucRetefuentePagar?: string;
  @IsOptional() @IsString() pucPrestamosEmpleados?: string;
  @IsOptional() @IsString() pucPasivoCesantias?: string;
  @IsOptional() @IsString() pucPasivoIntereses?: string;
  @IsOptional() @IsString() pucPasivoPrima?: string;
  @IsOptional() @IsString() pucPasivoVacaciones?: string;
}

export class CreateConceptoNominaDto {
  @IsString() codigo: string;
  @IsString() nombre: string;
  @IsString() @IsIn(['DEVENGADO', 'DEDUCCION']) tipo: string;
  @IsOptional() @IsString() categoria?: string;
  @IsOptional() @IsBoolean() esSalarial?: boolean;
  @IsOptional() @IsBoolean() aplicaSeguridadSocial?: boolean;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) factorHora?: number | null;
  @IsOptional() @IsString() cuentaPucCodigo?: string | null;
  @IsOptional() @IsString() codigoDian?: string | null;
  @IsOptional() @IsBoolean() activo?: boolean;
}

export class UpdateConceptoNominaDto {
  @IsOptional() @IsString() nombre?: string;
  @IsOptional() @IsString() categoria?: string;
  @IsOptional() @IsBoolean() esSalarial?: boolean;
  @IsOptional() @IsBoolean() aplicaSeguridadSocial?: boolean;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) factorHora?: number | null;
  @IsOptional() @IsString() cuentaPucCodigo?: string | null;
  @IsOptional() @IsString() codigoDian?: string | null;
  @IsOptional() @IsBoolean() activo?: boolean;
}

export class CreateEmpleadoDto {
  // Opción A: Vincular tercero existente
  @IsOptional() @Type(() => Number) @IsInt() terceroId?: number;

  // Opción B: Crear o actualizar datos personales del tercero
  @IsOptional() @IsString() tipoDocumento?: string;
  @IsOptional() @IsString() numeroDocumento?: string;
  @IsOptional() @IsString() nombre?: string;
  @IsOptional() @IsString() email?: string;
  @IsOptional() @IsString() telefono?: string;
  @IsOptional() @IsString() celular?: string;
  @IsOptional() @IsString() direccion?: string;
  @IsOptional() @IsString() municipio?: string;
  @IsOptional() @IsString() departamento?: string;

  // Datos laborales
  @IsOptional() @IsString() codigo?: string;
  @IsOptional() @Type(() => Number) @IsInt() sucursalId?: number | null;
  @IsString() cargo: string;
  @IsOptional() @IsString() area?: string;
  @IsOptional() @IsString() @IsIn(['ADMIN', 'VENTAS']) centroCosto?: string;
  @IsOptional() @IsString() tipoContrato?: string;
  @IsOptional() @IsString() tipoSalario?: string;
  @Type(() => Number) @IsNumber() @Min(0) salarioBase: number;
  @IsOptional() @IsBoolean() aplicaAuxTransporte?: boolean;
  @IsOptional() @IsString() frecuenciaPago?: string;

  @IsString() fechaIngreso: string;
  @IsOptional() @IsString() fechaFinContrato?: string | null;
  @IsOptional() @IsString() fechaRetiro?: string | null;
  @IsOptional() @IsString() motivoRetiro?: string | null;
  @IsOptional() @IsString() fechaNacimiento?: string | null;

  // Seguridad social
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(5) riesgoArl?: number;
  @IsOptional() @IsString() eps?: string;
  @IsOptional() @IsString() fondoPension?: string;
  @IsOptional() @IsString() fondoCesantias?: string;
  @IsOptional() @IsString() arl?: string;
  @IsOptional() @IsString() cajaCompensacion?: string;

  // Datos bancarios
  @IsOptional() @IsString() banco?: string;
  @IsOptional() @IsString() tipoCuenta?: string;
  @IsOptional() @IsString() numeroCuenta?: string;
  @IsOptional() @IsString() medioPago?: string;

  // DIAN
  @IsOptional() @IsString() tipoTrabajadorDian?: string;
  @IsOptional() @IsString() subtipoTrabajadorDian?: string;
  @IsOptional() @IsBoolean() altoRiesgoPension?: boolean;

  @IsOptional() @IsString() estado?: string;
  @IsOptional() @IsString() observaciones?: string;
}

export class UpdateEmpleadoDto {
  // Datos personales (se sincronizan con Tercero)
  @IsOptional() @IsString() tipoDocumento?: string;
  @IsOptional() @IsString() numeroDocumento?: string;
  @IsOptional() @IsString() nombre?: string;
  @IsOptional() @IsString() email?: string;
  @IsOptional() @IsString() telefono?: string;
  @IsOptional() @IsString() celular?: string;
  @IsOptional() @IsString() direccion?: string;
  @IsOptional() @IsString() municipio?: string;
  @IsOptional() @IsString() departamento?: string;

  // Datos laborales
  @IsOptional() @IsString() codigo?: string;
  @IsOptional() @Type(() => Number) @IsInt() sucursalId?: number | null;
  @IsOptional() @IsString() cargo?: string;
  @IsOptional() @IsString() area?: string;
  @IsOptional() @IsString() @IsIn(['ADMIN', 'VENTAS']) centroCosto?: string;
  @IsOptional() @IsString() tipoContrato?: string;
  @IsOptional() @IsString() tipoSalario?: string;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) salarioBase?: number;
  @IsOptional() @IsBoolean() aplicaAuxTransporte?: boolean;
  @IsOptional() @IsString() frecuenciaPago?: string;

  @IsOptional() @IsString() fechaIngreso?: string;
  @IsOptional() @IsString() fechaFinContrato?: string | null;
  @IsOptional() @IsString() fechaRetiro?: string | null;
  @IsOptional() @IsString() motivoRetiro?: string | null;
  @IsOptional() @IsString() fechaNacimiento?: string | null;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(5) riesgoArl?: number;
  @IsOptional() @IsString() eps?: string;
  @IsOptional() @IsString() fondoPension?: string;
  @IsOptional() @IsString() fondoCesantias?: string;
  @IsOptional() @IsString() arl?: string;
  @IsOptional() @IsString() cajaCompensacion?: string;

  @IsOptional() @IsString() banco?: string;
  @IsOptional() @IsString() tipoCuenta?: string;
  @IsOptional() @IsString() numeroCuenta?: string;
  @IsOptional() @IsString() medioPago?: string;

  @IsOptional() @IsString() tipoTrabajadorDian?: string;
  @IsOptional() @IsString() subtipoTrabajadorDian?: string;
  @IsOptional() @IsBoolean() altoRiesgoPension?: boolean;

  @IsOptional() @IsString() estado?: string;
  @IsOptional() @IsString() observaciones?: string;
}

export class CreateNovedadNominaDto {
  @Type(() => Number) @IsInt() empleadoId: number;
  @Type(() => Number) @IsInt() conceptoId: number;
  @IsOptional() @Type(() => Number) @IsInt() periodoId?: number | null;
  @IsString() fecha: string;
  @Type(() => Number) @IsNumber() @Min(0.001) cantidad: number;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) valorUnitario?: number;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) valorTotal?: number;
  @IsOptional() @IsString() observacion?: string;
}

export class CreatePrestamoEmpleadoDto {
  @Type(() => Number) @IsInt() empleadoId: number;
  @IsString() fechaDesembolso: string;
  @IsString() concepto: string;
  @Type(() => Number) @IsNumber() @Min(1) montoTotal: number;
  @Type(() => Number) @IsInt() @Min(1) cuotasTotales: number;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(1) valorCuota?: number;
  @IsOptional() @IsBoolean() descuentoAutomatico?: boolean;
  @IsOptional() @IsString() observaciones?: string;
}

export class UpdatePrestamoEmpleadoDto {
  @IsOptional() @IsString() concepto?: string;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(1) valorCuota?: number;
  @IsOptional() @IsBoolean() descuentoAutomatico?: boolean;
  @IsOptional() @IsString() @IsIn(['ACTIVO', 'PAGADO', 'ANULADO']) estado?: string;
  @IsOptional() @IsString() observaciones?: string;
}

export class CreateNominaPeriodoDto {
  @IsOptional() @IsString() nombre?: string;
  @IsString() @IsIn(['QUINCENAL', 'MENSUAL', 'SEMANAL']) frecuencia: string;
  @Type(() => Number) @IsInt() @Min(2020) @Max(2100) anio: number;
  @Type(() => Number) @IsInt() @Min(1) @Max(12) mes: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(5) numeroPeriodo?: number;
  @IsString() fechaInicio: string;
  @IsString() fechaFin: string;
  @IsString() fechaPago: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(30) diasPeriodo?: number;
  @IsOptional() @Type(() => Number) @IsInt() documentoConfigId?: number | null;
  @IsOptional() @IsArray() @Type(() => Number) empleadoIds?: number[];
  @IsOptional() @IsString() observaciones?: string;
}

export class AprobarNominaDto {
  @IsOptional() @IsBoolean() generarComprobanteContable?: boolean;
}

export class PagarNominaDto {
  @Type(() => Number) @IsInt() cajaBancoId: number;
  @IsOptional() @IsString() medioPago?: string;
  @IsOptional() @IsString() fechaPago?: string;
  @IsOptional() @Type(() => Number) @IsInt() documentoConfigId?: number | null;
  @IsOptional() @IsString() referencia?: string;
  @IsOptional() @IsString() notas?: string;
}

export class AnularNominaDto {
  @IsOptional() @IsString() motivo?: string;
  @IsOptional() @IsString() codigoAutorizacion?: string;
}

export class CreatePrestacionDto {
  @Type(() => Number) @IsInt() empleadoId: number;
  @IsString() @IsIn(['PRIMA', 'VACACIONES', 'CESANTIAS', 'LIQUIDACION_CONTRATO']) tipo: string;
  @IsString() fechaInicio: string;
  @IsString() fechaCorte: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) diasLiquidados?: number;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) promedioVariables?: number;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) valorIndemnizacion?: number;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) otrosDevengados?: number;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) totalDeducciones?: number;
  @IsOptional() @IsString() motivoRetiro?: string;
  @IsOptional() @IsString() observaciones?: string;
  @IsOptional() @IsBoolean() retirarEmpleado?: boolean;
}

export class PagarPrestacionDto {
  @Type(() => Number) @IsInt() cajaBancoId: number;
  @IsOptional() @IsString() medioPago?: string;
  @IsOptional() @IsString() fechaPago?: string;
  @IsOptional() @Type(() => Number) @IsInt() documentoConfigId?: number | null;
  @IsOptional() @IsString() referencia?: string;
}
