ALTER TABLE "EventoTienda" ADD COLUMN IF NOT EXISTS "codigoAliado" TEXT;
CREATE INDEX IF NOT EXISTS "EventoTienda_empresaId_codigoAliado_createdAt_idx"
  ON "EventoTienda"("empresaId", "codigoAliado", "createdAt");

