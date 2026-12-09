-- CreateTable
CREATE TABLE IF NOT EXISTS "CuotaIaEmpresa" (
    "id" SERIAL NOT NULL,
    "empresaId" INTEGER NOT NULL,
    "limiteImagenesMes" INTEGER NOT NULL DEFAULT 30,
    "limiteTextosMes" INTEGER NOT NULL DEFAULT 200,
    "bonusImagenes" INTEGER NOT NULL DEFAULT 0,
    "bonusTextos" INTEGER NOT NULL DEFAULT 0,
    "iaActiva" BOOLEAN NOT NULL DEFAULT true,
    "notas" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CuotaIaEmpresa_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "ConsumoIa" (
    "id" SERIAL NOT NULL,
    "empresaId" INTEGER NOT NULL,
    "usuarioId" INTEGER,
    "productoId" INTEGER,
    "tipo" TEXT NOT NULL,
    "categoria" TEXT NOT NULL,
    "modelo" TEXT NOT NULL,
    "cantidad" INTEGER NOT NULL DEFAULT 1,
    "usoBonus" BOOLEAN NOT NULL DEFAULT false,
    "costoEstimadoUsd" DECIMAL(10,6) NOT NULL DEFAULT 0,
    "exitoso" BOOLEAN NOT NULL DEFAULT true,
    "errorDetalle" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ConsumoIa_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "CuotaIaEmpresa_empresaId_key" ON "CuotaIaEmpresa"("empresaId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ConsumoIa_empresaId_categoria_createdAt_idx" ON "ConsumoIa"("empresaId", "categoria", "createdAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ConsumoIa_empresaId_createdAt_idx" ON "ConsumoIa"("empresaId", "createdAt");

-- AddForeignKey
ALTER TABLE "CuotaIaEmpresa" ADD CONSTRAINT "CuotaIaEmpresa_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConsumoIa" ADD CONSTRAINT "ConsumoIa_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE CASCADE ON UPDATE CASCADE;
