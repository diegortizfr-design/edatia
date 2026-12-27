-- Migración aditiva y 100% idempotente para el Módulo RRHH & Nómina (Colombia)
-- No altera ninguna tabla ni dato de clientes existentes.

CREATE TABLE IF NOT EXISTS "ParametroNomina" (
    "id" SERIAL NOT NULL,
    "empresaId" INTEGER NOT NULL,
    "anio" INTEGER NOT NULL,
    "smmlv" DECIMAL(14,2) NOT NULL DEFAULT 1423500,
    "auxilioTransporte" DECIMAL(14,2) NOT NULL DEFAULT 200000,
    "uvt" DECIMAL(14,2) NOT NULL DEFAULT 49799,
    "horasMesLegal" INTEGER NOT NULL DEFAULT 220,
    "topeAuxTransporteSmmlv" DECIMAL(5,2) NOT NULL DEFAULT 2,
    "exoneradoLey1607" BOOLEAN NOT NULL DEFAULT true,
    "saludEmpleadoPct" DECIMAL(6,4) NOT NULL DEFAULT 4,
    "pensionEmpleadoPct" DECIMAL(6,4) NOT NULL DEFAULT 4,
    "saludEmpleadorPct" DECIMAL(6,4) NOT NULL DEFAULT 8.5,
    "pensionEmpleadorPct" DECIMAL(6,4) NOT NULL DEFAULT 12,
    "ccfPct" DECIMAL(6,4) NOT NULL DEFAULT 4,
    "senaPct" DECIMAL(6,4) NOT NULL DEFAULT 2,
    "icbfPct" DECIMAL(6,4) NOT NULL DEFAULT 3,
    "arlRiesgo1Pct" DECIMAL(6,4) NOT NULL DEFAULT 0.522,
    "arlRiesgo2Pct" DECIMAL(6,4) NOT NULL DEFAULT 1.044,
    "arlRiesgo3Pct" DECIMAL(6,4) NOT NULL DEFAULT 2.436,
    "arlRiesgo4Pct" DECIMAL(6,4) NOT NULL DEFAULT 4.35,
    "arlRiesgo5Pct" DECIMAL(6,4) NOT NULL DEFAULT 6.96,
    "cesantiasPct" DECIMAL(6,4) NOT NULL DEFAULT 8.3333,
    "interesesCesantiasPct" DECIMAL(6,4) NOT NULL DEFAULT 1,
    "primaPct" DECIMAL(6,4) NOT NULL DEFAULT 8.3333,
    "vacacionesPct" DECIMAL(6,4) NOT NULL DEFAULT 4.1667,
    "pucSueldoAdmin" TEXT NOT NULL DEFAULT '510506',
    "pucSueldoVentas" TEXT NOT NULL DEFAULT '520506',
    "pucAuxTransporte" TEXT NOT NULL DEFAULT '510527',
    "pucHorasExtras" TEXT NOT NULL DEFAULT '510515',
    "pucComisiones" TEXT NOT NULL DEFAULT '5210',
    "pucAporteEps" TEXT NOT NULL DEFAULT '510545',
    "pucAportePension" TEXT NOT NULL DEFAULT '510548',
    "pucAporteArl" TEXT NOT NULL DEFAULT '510555',
    "pucAporteCcf" TEXT NOT NULL DEFAULT '510560',
    "pucProvisionCesantias" TEXT NOT NULL DEFAULT '510530',
    "pucProvisionIntereses" TEXT NOT NULL DEFAULT '510533',
    "pucProvisionPrima" TEXT NOT NULL DEFAULT '510536',
    "pucProvisionVacaciones" TEXT NOT NULL DEFAULT '510539',
    "pucSalariosPorPagar" TEXT NOT NULL DEFAULT '2505',
    "pucAportesPorPagar" TEXT NOT NULL DEFAULT '2370',
    "pucFondosPensionPagar" TEXT NOT NULL DEFAULT '2380',
    "pucRetefuentePagar" TEXT NOT NULL DEFAULT '2365',
    "pucPrestamosEmpleados" TEXT NOT NULL DEFAULT '1365',
    "pucPasivoCesantias" TEXT NOT NULL DEFAULT '2510',
    "pucPasivoIntereses" TEXT NOT NULL DEFAULT '2515',
    "pucPasivoPrima" TEXT NOT NULL DEFAULT '2520',
    "pucPasivoVacaciones" TEXT NOT NULL DEFAULT '2525',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ParametroNomina_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "Empleado" (
    "id" SERIAL NOT NULL,
    "empresaId" INTEGER NOT NULL,
    "terceroId" INTEGER NOT NULL,
    "sucursalId" INTEGER,
    "codigo" TEXT NOT NULL,
    "cargo" TEXT NOT NULL,
    "area" TEXT,
    "centroCosto" TEXT NOT NULL DEFAULT 'ADMIN',
    "tipoContrato" TEXT NOT NULL DEFAULT 'INDEFINIDO',
    "tipoSalario" TEXT NOT NULL DEFAULT 'ORDINARIO',
    "salarioBase" DECIMAL(14,2) NOT NULL,
    "aplicaAuxTransporte" BOOLEAN NOT NULL DEFAULT true,
    "frecuenciaPago" TEXT NOT NULL DEFAULT 'QUINCENAL',
    "fechaIngreso" TIMESTAMP(3) NOT NULL,
    "fechaFinContrato" TIMESTAMP(3),
    "fechaRetiro" TIMESTAMP(3),
    "motivoRetiro" TEXT,
    "fechaNacimiento" TIMESTAMP(3),
    "riesgoArl" INTEGER NOT NULL DEFAULT 1,
    "eps" TEXT,
    "fondoPension" TEXT,
    "fondoCesantias" TEXT,
    "arl" TEXT,
    "cajaCompensacion" TEXT,
    "banco" TEXT,
    "tipoCuenta" TEXT,
    "numeroCuenta" TEXT,
    "medioPago" TEXT NOT NULL DEFAULT 'TRANSFERENCIA',
    "tipoTrabajadorDian" TEXT NOT NULL DEFAULT '01',
    "subtipoTrabajadorDian" TEXT NOT NULL DEFAULT '00',
    "altoRiesgoPension" BOOLEAN NOT NULL DEFAULT false,
    "estado" TEXT NOT NULL DEFAULT 'ACTIVO',
    "observaciones" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Empleado_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "ConceptoNomina" (
    "id" SERIAL NOT NULL,
    "empresaId" INTEGER NOT NULL,
    "codigo" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "categoria" TEXT NOT NULL DEFAULT 'OTRO',
    "esSalarial" BOOLEAN NOT NULL DEFAULT true,
    "aplicaSeguridadSocial" BOOLEAN NOT NULL DEFAULT true,
    "factorHora" DECIMAL(6,4),
    "cuentaPucCodigo" TEXT,
    "codigoDian" TEXT,
    "esSistema" BOOLEAN NOT NULL DEFAULT false,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ConceptoNomina_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "NominaPeriodo" (
    "id" SERIAL NOT NULL,
    "empresaId" INTEGER NOT NULL,
    "numero" TEXT NOT NULL,
    "documentoConfigId" INTEGER,
    "nombre" TEXT NOT NULL,
    "frecuencia" TEXT NOT NULL DEFAULT 'QUINCENAL',
    "anio" INTEGER NOT NULL,
    "mes" INTEGER NOT NULL,
    "numeroPeriodo" INTEGER NOT NULL DEFAULT 1,
    "fechaInicio" TIMESTAMP(3) NOT NULL,
    "fechaFin" TIMESTAMP(3) NOT NULL,
    "fechaPago" TIMESTAMP(3) NOT NULL,
    "diasPeriodo" INTEGER NOT NULL DEFAULT 15,
    "totalEmpleados" INTEGER NOT NULL DEFAULT 0,
    "totalDevengado" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "totalDeducciones" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "totalNeto" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "totalAportesEmpleador" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "totalProvisiones" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "costoTotalEmpresa" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "estado" TEXT NOT NULL DEFAULT 'BORRADOR',
    "comprobanteId" INTEGER,
    "egresoId" INTEGER,
    "observaciones" TEXT,
    "usuarioId" INTEGER,
    "aprobadoPorId" INTEGER,
    "aprobadoAt" TIMESTAMP(3),
    "pagadoPorId" INTEGER,
    "pagadoAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "NominaPeriodo_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "NominaEmpleado" (
    "id" SERIAL NOT NULL,
    "empresaId" INTEGER NOT NULL,
    "periodoId" INTEGER NOT NULL,
    "empleadoId" INTEGER NOT NULL,
    "diasTrabajados" INTEGER NOT NULL DEFAULT 15,
    "diasIncapacidad" INTEGER NOT NULL DEFAULT 0,
    "diasLicenciaNoRem" INTEGER NOT NULL DEFAULT 0,
    "salarioBaseMensual" DECIMAL(14,2) NOT NULL,
    "salarioBasePeriodo" DECIMAL(14,2) NOT NULL,
    "auxilioTransporte" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "totalOtrosDevengados" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "ibc" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "totalDevengado" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "saludEmpleado" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "pensionEmpleado" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "fondoSolidaridad" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "retefuente" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "totalOtrasDeducciones" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "totalDeducciones" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "netoPagar" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "epsEmpleador" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "pensionEmpleador" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "arlEmpleador" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "ccfEmpleador" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "senaEmpleador" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "icbfEmpleador" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "totalAportesEmpleador" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "provCesantias" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "provInteresesCesantias" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "provPrima" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "provVacaciones" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "totalProvisiones" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "costoTotalEmpresa" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "cune" TEXT,
    "estadoDian" TEXT NOT NULL DEFAULT 'NO_APLICA',
    "xmlUrl" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "NominaEmpleado_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "NominaDetalle" (
    "id" SERIAL NOT NULL,
    "nominaEmpleadoId" INTEGER NOT NULL,
    "conceptoId" INTEGER,
    "codigo" TEXT NOT NULL,
    "descripcion" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "cantidad" DECIMAL(10,3) NOT NULL DEFAULT 1,
    "unidad" TEXT NOT NULL DEFAULT 'UND',
    "valorUnitario" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "valorTotal" DECIMAL(14,2) NOT NULL,
    "esSalarial" BOOLEAN NOT NULL DEFAULT true,
    "novedadId" INTEGER,
    "prestamoId" INTEGER,
    "orden" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "NominaDetalle_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "NovedadNomina" (
    "id" SERIAL NOT NULL,
    "empresaId" INTEGER NOT NULL,
    "empleadoId" INTEGER NOT NULL,
    "conceptoId" INTEGER NOT NULL,
    "periodoId" INTEGER,
    "fecha" TIMESTAMP(3) NOT NULL,
    "cantidad" DECIMAL(10,3) NOT NULL DEFAULT 1,
    "valorUnitario" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "valorTotal" DECIMAL(14,2) NOT NULL,
    "observacion" TEXT,
    "estado" TEXT NOT NULL DEFAULT 'PENDIENTE',
    "usuarioId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "NovedadNomina_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "PrestamoEmpleado" (
    "id" SERIAL NOT NULL,
    "empresaId" INTEGER NOT NULL,
    "empleadoId" INTEGER NOT NULL,
    "fechaDesembolso" TIMESTAMP(3) NOT NULL,
    "concepto" TEXT NOT NULL,
    "montoTotal" DECIMAL(14,2) NOT NULL,
    "cuotasTotales" INTEGER NOT NULL DEFAULT 1,
    "cuotasPagadas" INTEGER NOT NULL DEFAULT 0,
    "valorCuota" DECIMAL(14,2) NOT NULL,
    "saldoPendiente" DECIMAL(14,2) NOT NULL,
    "descuentoAutomatico" BOOLEAN NOT NULL DEFAULT true,
    "estado" TEXT NOT NULL DEFAULT 'ACTIVO',
    "observaciones" TEXT,
    "usuarioId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PrestamoEmpleado_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "PrestacionLiquidacion" (
    "id" SERIAL NOT NULL,
    "empresaId" INTEGER NOT NULL,
    "numero" TEXT NOT NULL,
    "empleadoId" INTEGER NOT NULL,
    "tipo" TEXT NOT NULL,
    "fechaInicio" TIMESTAMP(3) NOT NULL,
    "fechaCorte" TIMESTAMP(3) NOT NULL,
    "diasLiquidados" INTEGER NOT NULL,
    "salarioBase" DECIMAL(14,2) NOT NULL,
    "auxilioTransporte" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "promedioVariables" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "baseLiquidacion" DECIMAL(14,2) NOT NULL,
    "valorPrima" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "valorCesantias" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "valorInteresesCesantias" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "valorVacaciones" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "valorIndemnizacion" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "otrosDevengados" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "totalDeducciones" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "totalNeto" DECIMAL(15,2) NOT NULL,
    "motivoRetiro" TEXT,
    "detalleJson" JSONB,
    "observaciones" TEXT,
    "estado" TEXT NOT NULL DEFAULT 'BORRADOR',
    "comprobanteId" INTEGER,
    "egresoId" INTEGER,
    "usuarioId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PrestacionLiquidacion_pkey" PRIMARY KEY ("id")
);

-- Índices únicos y de búsqueda multi-tenant
CREATE UNIQUE INDEX IF NOT EXISTS "ParametroNomina_empresaId_anio_key" ON "ParametroNomina"("empresaId", "anio");
CREATE INDEX IF NOT EXISTS "ParametroNomina_empresaId_idx" ON "ParametroNomina"("empresaId");

CREATE UNIQUE INDEX IF NOT EXISTS "Empleado_terceroId_key" ON "Empleado"("terceroId");
CREATE UNIQUE INDEX IF NOT EXISTS "Empleado_empresaId_codigo_key" ON "Empleado"("empresaId", "codigo");
CREATE INDEX IF NOT EXISTS "Empleado_empresaId_estado_idx" ON "Empleado"("empresaId", "estado");
CREATE INDEX IF NOT EXISTS "Empleado_empresaId_sucursalId_idx" ON "Empleado"("empresaId", "sucursalId");

CREATE UNIQUE INDEX IF NOT EXISTS "ConceptoNomina_empresaId_codigo_key" ON "ConceptoNomina"("empresaId", "codigo");
CREATE INDEX IF NOT EXISTS "ConceptoNomina_empresaId_tipo_idx" ON "ConceptoNomina"("empresaId", "tipo");

CREATE UNIQUE INDEX IF NOT EXISTS "NominaPeriodo_empresaId_numero_key" ON "NominaPeriodo"("empresaId", "numero");
CREATE INDEX IF NOT EXISTS "NominaPeriodo_empresaId_estado_idx" ON "NominaPeriodo"("empresaId", "estado");
CREATE INDEX IF NOT EXISTS "NominaPeriodo_empresaId_anio_mes_idx" ON "NominaPeriodo"("empresaId", "anio", "mes");

CREATE UNIQUE INDEX IF NOT EXISTS "NominaEmpleado_periodoId_empleadoId_key" ON "NominaEmpleado"("periodoId", "empleadoId");
CREATE INDEX IF NOT EXISTS "NominaEmpleado_empresaId_periodoId_idx" ON "NominaEmpleado"("empresaId", "periodoId");
CREATE INDEX IF NOT EXISTS "NominaEmpleado_empresaId_empleadoId_idx" ON "NominaEmpleado"("empresaId", "empleadoId");

CREATE INDEX IF NOT EXISTS "NominaDetalle_nominaEmpleadoId_idx" ON "NominaDetalle"("nominaEmpleadoId");

CREATE INDEX IF NOT EXISTS "NovedadNomina_empresaId_estado_idx" ON "NovedadNomina"("empresaId", "estado");
CREATE INDEX IF NOT EXISTS "NovedadNomina_empresaId_empleadoId_idx" ON "NovedadNomina"("empresaId", "empleadoId");
CREATE INDEX IF NOT EXISTS "NovedadNomina_periodoId_idx" ON "NovedadNomina"("periodoId");

CREATE INDEX IF NOT EXISTS "PrestamoEmpleado_empresaId_estado_idx" ON "PrestamoEmpleado"("empresaId", "estado");
CREATE INDEX IF NOT EXISTS "PrestamoEmpleado_empresaId_empleadoId_idx" ON "PrestamoEmpleado"("empresaId", "empleadoId");

CREATE UNIQUE INDEX IF NOT EXISTS "PrestacionLiquidacion_empresaId_numero_key" ON "PrestacionLiquidacion"("empresaId", "numero");
CREATE INDEX IF NOT EXISTS "PrestacionLiquidacion_empresaId_tipo_idx" ON "PrestacionLiquidacion"("empresaId", "tipo");
CREATE INDEX IF NOT EXISTS "PrestacionLiquidacion_empresaId_empleadoId_idx" ON "PrestacionLiquidacion"("empresaId", "empleadoId");

-- Llaves foráneas idempotentes
DO $$ BEGIN ALTER TABLE "ParametroNomina" ADD CONSTRAINT "ParametroNomina_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN ALTER TABLE "Empleado" ADD CONSTRAINT "Empleado_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "Empleado" ADD CONSTRAINT "Empleado_terceroId_fkey" FOREIGN KEY ("terceroId") REFERENCES "Tercero"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "Empleado" ADD CONSTRAINT "Empleado_sucursalId_fkey" FOREIGN KEY ("sucursalId") REFERENCES "Sucursal"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN ALTER TABLE "ConceptoNomina" ADD CONSTRAINT "ConceptoNomina_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN ALTER TABLE "NominaPeriodo" ADD CONSTRAINT "NominaPeriodo_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "NominaPeriodo" ADD CONSTRAINT "NominaPeriodo_documentoConfigId_fkey" FOREIGN KEY ("documentoConfigId") REFERENCES "DocumentoConfig"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "NominaPeriodo" ADD CONSTRAINT "NominaPeriodo_comprobanteId_fkey" FOREIGN KEY ("comprobanteId") REFERENCES "Comprobante"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "NominaPeriodo" ADD CONSTRAINT "NominaPeriodo_egresoId_fkey" FOREIGN KEY ("egresoId") REFERENCES "Egreso"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN ALTER TABLE "NominaEmpleado" ADD CONSTRAINT "NominaEmpleado_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "NominaEmpleado" ADD CONSTRAINT "NominaEmpleado_periodoId_fkey" FOREIGN KEY ("periodoId") REFERENCES "NominaPeriodo"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "NominaEmpleado" ADD CONSTRAINT "NominaEmpleado_empleadoId_fkey" FOREIGN KEY ("empleadoId") REFERENCES "Empleado"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN ALTER TABLE "NominaDetalle" ADD CONSTRAINT "NominaDetalle_nominaEmpleadoId_fkey" FOREIGN KEY ("nominaEmpleadoId") REFERENCES "NominaEmpleado"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "NominaDetalle" ADD CONSTRAINT "NominaDetalle_conceptoId_fkey" FOREIGN KEY ("conceptoId") REFERENCES "ConceptoNomina"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN ALTER TABLE "NovedadNomina" ADD CONSTRAINT "NovedadNomina_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "NovedadNomina" ADD CONSTRAINT "NovedadNomina_empleadoId_fkey" FOREIGN KEY ("empleadoId") REFERENCES "Empleado"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "NovedadNomina" ADD CONSTRAINT "NovedadNomina_conceptoId_fkey" FOREIGN KEY ("conceptoId") REFERENCES "ConceptoNomina"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "NovedadNomina" ADD CONSTRAINT "NovedadNomina_periodoId_fkey" FOREIGN KEY ("periodoId") REFERENCES "NominaPeriodo"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN ALTER TABLE "PrestamoEmpleado" ADD CONSTRAINT "PrestamoEmpleado_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "PrestamoEmpleado" ADD CONSTRAINT "PrestamoEmpleado_empleadoId_fkey" FOREIGN KEY ("empleadoId") REFERENCES "Empleado"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN ALTER TABLE "PrestacionLiquidacion" ADD CONSTRAINT "PrestacionLiquidacion_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "PrestacionLiquidacion" ADD CONSTRAINT "PrestacionLiquidacion_empleadoId_fkey" FOREIGN KEY ("empleadoId") REFERENCES "Empleado"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "PrestacionLiquidacion" ADD CONSTRAINT "PrestacionLiquidacion_comprobanteId_fkey" FOREIGN KEY ("comprobanteId") REFERENCES "Comprobante"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "PrestacionLiquidacion" ADD CONSTRAINT "PrestacionLiquidacion_egresoId_fkey" FOREIGN KEY ("egresoId") REFERENCES "Egreso"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
