-- Garantizar todas las columnas de FacturaVenta usadas por Prisma (idempotente)
ALTER TABLE "FacturaVenta" ADD COLUMN IF NOT EXISTS "pedidoId" INTEGER;
ALTER TABLE "FacturaVenta" ADD COLUMN IF NOT EXISTS "vendedorNombre" TEXT;
ALTER TABLE "FacturaVenta" ADD COLUMN IF NOT EXISTS "vendedorId" INTEGER;
ALTER TABLE "FacturaVenta" ADD COLUMN IF NOT EXISTS "atendidoPor" TEXT;
ALTER TABLE "FacturaVenta" ADD COLUMN IF NOT EXISTS "canal" TEXT;
ALTER TABLE "FacturaVenta" ADD COLUMN IF NOT EXISTS "nivel" TEXT;
ALTER TABLE "FacturaVenta" ADD COLUMN IF NOT EXISTS "imprimeDcto" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "FacturaVenta" ADD COLUMN IF NOT EXISTS "tipoDocumento" TEXT NOT NULL DEFAULT 'FV';
ALTER TABLE "FacturaVenta" ADD COLUMN IF NOT EXISTS "direccion" TEXT;
ALTER TABLE "FacturaVenta" ADD COLUMN IF NOT EXISTS "sucursalCliente" TEXT;
ALTER TABLE "FacturaVenta" ADD COLUMN IF NOT EXISTS "documentoConfigId" INTEGER;
ALTER TABLE "FacturaVenta" ADD COLUMN IF NOT EXISTS "documentoCxcId" INTEGER;
ALTER TABLE "FacturaVenta" ADD COLUMN IF NOT EXISTS "numeroCxc" TEXT;
ALTER TABLE "FacturaVenta" ADD COLUMN IF NOT EXISTS "reciboCajaId" INTEGER;

-- Asegurar que FacturaVenta.clienteId y ReciboCaja.clienteId apunten a "Tercero" y no al antiguo "ClienteERP"
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_constraint c
    JOIN pg_class rel ON rel.oid = c.conrelid
    JOIN pg_class frel ON frel.oid = c.confrelid
    WHERE rel.relname = 'FacturaVenta'
      AND c.conname = 'FacturaVenta_clienteId_fkey'
      AND frel.relname = 'ClienteERP'
  ) THEN
    ALTER TABLE "FacturaVenta" DROP CONSTRAINT "FacturaVenta_clienteId_fkey";
    ALTER TABLE "FacturaVenta"
      ADD CONSTRAINT "FacturaVenta_clienteId_fkey"
      FOREIGN KEY ("clienteId") REFERENCES "Tercero"("id")
      ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_constraint c
    JOIN pg_class rel ON rel.oid = c.conrelid
    JOIN pg_class frel ON frel.oid = c.confrelid
    WHERE rel.relname = 'ReciboCaja'
      AND c.conname = 'ReciboCaja_clienteId_fkey'
      AND frel.relname = 'ClienteERP'
  ) THEN
    ALTER TABLE "ReciboCaja" DROP CONSTRAINT "ReciboCaja_clienteId_fkey";
    ALTER TABLE "ReciboCaja"
      ADD CONSTRAINT "ReciboCaja_clienteId_fkey"
      FOREIGN KEY ("clienteId") REFERENCES "Tercero"("id")
      ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'FacturaVenta_pedidoId_fkey'
  ) THEN
    ALTER TABLE "FacturaVenta"
      ADD CONSTRAINT "FacturaVenta_pedidoId_fkey"
      FOREIGN KEY ("pedidoId") REFERENCES "PedidoVenta"("id")
      ON DELETE SET NULL ON UPDATE CASCADE NOT VALID;
  END IF;
END $$;
