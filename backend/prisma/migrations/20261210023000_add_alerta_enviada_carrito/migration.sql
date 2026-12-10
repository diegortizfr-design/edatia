-- AlterTable
ALTER TABLE "CarritoAbandonado" ADD COLUMN "alertaEnviadaAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "CarritoAbandonado_estado_alertaEnviadaAt_updatedAt_idx" ON "CarritoAbandonado"("estado", "alertaEnviadaAt", "updatedAt");
