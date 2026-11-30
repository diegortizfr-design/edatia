-- Dropear índices únicos globales heredados que rompen el aislamiento multi-inquilino
DROP INDEX IF EXISTS "MovimientoInventario_numero_key";
DROP INDEX IF EXISTS "RecepcionMercancia_numero_key";
DROP INDEX IF EXISTS "OrdenCompra_numero_key";

-- Dropear restricciones si existieran
ALTER TABLE "MovimientoInventario" DROP CONSTRAINT IF EXISTS "MovimientoInventario_numero_key";
ALTER TABLE "RecepcionMercancia" DROP CONSTRAINT IF EXISTS "RecepcionMercancia_numero_key";
ALTER TABLE "OrdenCompra" DROP CONSTRAINT IF EXISTS "OrdenCompra_numero_key";

-- Asegurar índices compuestos únicos aislados por empresa
CREATE UNIQUE INDEX IF NOT EXISTS "MovimientoInventario_empresaId_numero_key" ON "MovimientoInventario"("empresaId", "numero");
CREATE UNIQUE INDEX IF NOT EXISTS "RecepcionMercancia_empresaId_numero_key" ON "RecepcionMercancia"("empresaId", "numero");
CREATE UNIQUE INDEX IF NOT EXISTS "OrdenCompra_empresaId_numero_key" ON "OrdenCompra"("empresaId", "numero");
