-- CreateTable
CREATE TABLE "CarritoAbandonado" (
    "id" SERIAL NOT NULL,
    "empresaId" INTEGER NOT NULL,
    "visitorId" VARCHAR(80) NOT NULL,
    "nombre" VARCHAR(120),
    "telefono" VARCHAR(32) NOT NULL,
    "telefonoNormalizado" VARCHAR(20) NOT NULL,
    "ciudad" VARCHAR(80),
    "barrio" VARCHAR(80),
    "direccion" VARCHAR(200),
    "items" JSONB NOT NULL,
    "cantidadItems" INTEGER NOT NULL DEFAULT 0,
    "totalEstimado" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "estado" TEXT NOT NULL DEFAULT 'ABANDONADO',
    "pedidoConvertidoId" INTEGER,
    "codigoAliado" VARCHAR(32),
    "contactadoAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CarritoAbandonado_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CarritoAbandonado_empresaId_estado_updatedAt_idx" ON "CarritoAbandonado"("empresaId", "estado", "updatedAt");

-- CreateIndex
CREATE INDEX "CarritoAbandonado_empresaId_telefonoNormalizado_idx" ON "CarritoAbandonado"("empresaId", "telefonoNormalizado");

-- CreateIndex
CREATE INDEX "CarritoAbandonado_empresaId_visitorId_idx" ON "CarritoAbandonado"("empresaId", "visitorId");
