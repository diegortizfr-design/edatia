-- Migrar consecutivos de inventario de @unique global a @@unique([empresaId, numero])
ALTER TABLE "MovimientoInventario" DROP CONSTRAINT IF EXISTS "MovimientoInventario_numero_key";
DROP INDEX IF EXISTS "MovimientoInventario_numero_key";
CREATE UNIQUE INDEX IF NOT EXISTS "MovimientoInventario_empresaId_numero_key" ON "MovimientoInventario"("empresaId", "numero");

ALTER TABLE "OrdenCompra" DROP CONSTRAINT IF EXISTS "OrdenCompra_numero_key";
DROP INDEX IF EXISTS "OrdenCompra_numero_key";
CREATE UNIQUE INDEX IF NOT EXISTS "OrdenCompra_empresaId_numero_key" ON "OrdenCompra"("empresaId", "numero");

ALTER TABLE "RecepcionMercancia" DROP CONSTRAINT IF EXISTS "RecepcionMercancia_numero_key";
DROP INDEX IF EXISTS "RecepcionMercancia_numero_key";
CREATE UNIQUE INDEX IF NOT EXISTS "RecepcionMercancia_empresaId_numero_key" ON "RecepcionMercancia"("empresaId", "numero");

