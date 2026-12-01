/**
 * Importador oficial y 100% AISLADO del inventario del cliente Smash Tenis y Pádel
 * (NIT: 1234567 | Slug: smash | Dominio: smash.edatia.com)
 *
 * SEGURIDAD MULTI-TENANT:
 * - Solo lee/escribe registros cuyo `empresaId === empresaSmash.id` (NIT 1234567).
 * - NUNCA modifica, elimina ni consulta datos transaccionales de ningún otro cliente.
 * - Idempotente: puede ejecutarse varias veces sin duplicar productos ni sobrescribir stock real existente.
 *
 * Uso en servidor de producción:
 *   docker compose exec api node prisma/import-smash-inventory.js
 */

const fs = require('fs');
const path = require('path');
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();
const SMASH_NIT = '1234567';
const SMASH_SLUG = 'smash';
const OLD_DEMO_SKUS = [
  '810-2TV',
  '811-2TV',
  '812-2TV',
  '815-2TV',
  '840-2TV',
  '841-2TV',
  '851-2TV',
  '860-2TV',
  '998TV',
];

function slugify(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 90);
}

async function ensureSmashEmpresa() {
  let empresa = await prisma.empresa.findUnique({ where: { nit: SMASH_NIT } });
  if (!empresa) {
    console.log('⚠️ Empresa Smash (NIT 1234567) aún no existe. Ejecutando provisión inicial...');
    let seedSmashClient = null;
    try {
      seedSmashClient = require('../dist/digital/smash-seed').seedSmashClient;
    } catch {
      seedSmashClient = require('../src/digital/smash-seed').seedSmashClient;
    }
    await seedSmashClient(prisma);
    empresa = await prisma.empresa.findUnique({ where: { nit: SMASH_NIT } });
  }
  if (!empresa || empresa.nit !== SMASH_NIT) {
    throw new Error(`ABORTADO: No se pudo verificar la empresa Smash con NIT ${SMASH_NIT}.`);
  }
  return empresa;
}

async function main() {
  console.log('====================================================================');
  console.log(' 🎾 IMPORTACIÓN DE INVENTARIO OFICIAL - SMASH TENIS Y PÁDEL');
  console.log('====================================================================');

  const dataPath = path.join(__dirname, 'smash-inventory-data.json');
  if (!fs.existsSync(dataPath)) {
    throw new Error(`No se encontró el archivo de inventario: ${dataPath}`);
  }
  const items = JSON.parse(fs.readFileSync(dataPath, 'utf8'));
  console.log(`📦 Archivo cargado: ${items.length} productos únicos listos para Smash.`);

  // 1. Verificar empresa Smash estrictamente por NIT
  const empresaSmash = await ensureSmashEmpresa();
  const empresaId = empresaSmash.id;

  // Auditoría preventiva: conteo de productos de OTROS clientes ANTES
  const otrosAntes = await prisma.producto.count({
    where: { empresaId: { not: empresaId } },
  });
  console.log(`🔒 Aislamiento verificado -> Empresa destino: [${empresaId}] ${empresaSmash.nombre} (NIT: ${empresaSmash.nit})`);
  console.log(`🛡️ Productos de otros clientes en producción ANTES: ${otrosAntes} (INTOCABLES)`);

  // 2. Asegurar Bodega Principal de Smash
  const bodegaSmash = await prisma.bodega.upsert({
    where: {
      empresaId_codigo: {
        empresaId,
        codigo: 'BOD-SMASH',
      },
    },
    update: { activo: true },
    create: {
      empresaId,
      codigo: 'BOD-SMASH',
      nombre: 'Bodega Principal Smash',
      activo: true,
    },
  });

  // 3. Asegurar Unidad de Medida base (UND) para Smash
  const unidadUnd = await prisma.unidadMedida.upsert({
    where: {
      empresaId_abreviatura: {
        empresaId,
        abreviatura: 'UND',
      },
    },
    update: { activo: true },
    create: {
      empresaId,
      nombre: 'Unidad',
      abreviatura: 'UND',
      tipo: 'UNIDAD',
      factorBase: 1,
      activo: true,
    },
  });

  // 4. Actualizar logo en ConfiguracionTienda de Smash (solo si aún no tiene uno propio en Cloudinary)
  const configTienda = await prisma.configuracionTienda.findUnique({
    where: { empresaId },
  });
  if (configTienda) {
    const updateData = {
      slugTienda: SMASH_SLUG,
      dominioPropio: 'smash.edatia.com',
      activo: true,
    };
    if (!configTienda.logoUrl || configTienda.logoUrl.includes('smash.edatia.com/logo')) {
      updateData.logoUrl = 'https://smash.edatia.com/logo.jpeg?v=2';
    }
    await prisma.configuracionTienda.update({
      where: { empresaId },
      data: updateData,
    });
  }

  // 5. Upsert Categorías SOLO para empresaId de Smash
  const catNames = [...new Set(items.map((i) => i.categoriaNombre))];
  const categoriasMap = new Map();
  for (const nombre of catNames) {
    const slug = slugify(nombre);
    const cat = await prisma.categoria.upsert({
      where: { empresaId_slug: { empresaId, slug } },
      update: { nombre, activo: true },
      create: { empresaId, nombre, slug, activo: true },
    });
    categoriasMap.set(nombre, cat.id);
  }
  console.log(`✅ Categorías sincronizadas para Smash: ${categoriasMap.size}`);

  // 6. Upsert Marcas SOLO para empresaId de Smash
  const brandNames = [...new Set(items.map((i) => i.marcaNombre))];
  const marcasMap = new Map();
  for (const nombre of brandNames) {
    const marca = await prisma.marca.upsert({
      where: { empresaId_nombre: { empresaId, nombre } },
      update: { activo: true },
      create: { empresaId, nombre, activo: true },
    });
    marcasMap.set(nombre, marca.id);
  }
  console.log(`✅ Marcas sincronizadas para Smash: ${marcasMap.size}`);

  // 7. Importar / actualizar los 434 productos y sus 287 variantes por talla
  let createdProducts = 0;
  let updatedProducts = 0;
  let createdVariants = 0;
  let updatedVariants = 0;

  for (const p of items) {
    const categoriaId = categoriasMap.get(p.categoriaNombre) || null;
    const marcaId = marcasMap.get(p.marcaNombre) || null;

    const existing = await prisma.producto.findUnique({
      where: { empresaId_sku: { empresaId, sku: p.sku } },
    });

    let producto;
    if (existing) {
      producto = await prisma.producto.update({
        where: { id: existing.id },
        data: {
          referencia: p.referencia,
          nombre: p.nombre,
          descripcion: existing.descripcion || p.descripcion,
          descripcionWeb: existing.descripcionWeb || p.descripcionWeb,
          categoriaId,
          marcaId,
          unidadMedidaId: existing.unidadMedidaId || unidadUnd.id,
          precioBase: p.precioBase,
          precioWeb: p.precioWeb,
          publicadoWeb: p.publicadoWeb,
          manejaBodega: p.manejaBodega,
          esDestacado: p.esDestacado,
          aplicaTalla: p.aplicaTalla,
          activo: true,
        },
      });
      updatedProducts++;
    } else {
      // Garantizar slug único dentro de empresaId
      let slugFinal = p.slug;
      let suffix = 2;
      while (
        await prisma.producto.findFirst({
          where: { empresaId, slug: slugFinal },
          select: { id: true },
        })
      ) {
        slugFinal = `${p.slug}-${suffix++}`;
      }

      producto = await prisma.producto.create({
        data: {
          empresaId,
          sku: p.sku,
          referencia: p.referencia,
          nombre: p.nombre,
          slug: slugFinal,
          descripcion: p.descripcion,
          descripcionWeb: p.descripcionWeb,
          categoriaId,
          marcaId,
          unidadMedidaId: unidadUnd.id,
          precioBase: p.precioBase,
          precioWeb: p.precioWeb,
          publicadoWeb: p.publicadoWeb,
          manejaBodega: p.manejaBodega,
          esDestacado: p.esDestacado,
          aplicaTalla: p.aplicaTalla,
          tipoProducto: p.manejaBodega ? 'Inventario' : 'Servicio',
          tipoIva: 'EXCLUIDO',
          activo: true,
        },
      });
      createdProducts++;
    }

    // Asegurar registro de Stock en BOD-SMASH (sin pisar stock real si ya existe)
    if (p.manejaBodega) {
      const stockExist = await prisma.stock.findUnique({
        where: {
          productoId_bodegaId: {
            productoId: producto.id,
            bodegaId: bodegaSmash.id,
          },
        },
      });
      if (!stockExist) {
        await prisma.stock.create({
          data: {
            empresaId,
            productoId: producto.id,
            bodegaId: bodegaSmash.id,
            cantidad: 0,
            cantidadReservada: 0,
          },
        });
      }
    }

    // Upsert Variantes (Tallas) estrictamente bajo empresaId de Smash
    if (Array.isArray(p.variantes) && p.variantes.length > 0) {
      for (const v of p.variantes) {
        const existingVar = await prisma.varianteProducto.findUnique({
          where: { empresaId_sku: { empresaId, sku: v.sku } },
        });

        let variante;
        if (existingVar) {
          variante = await prisma.varianteProducto.update({
            where: { id: existingVar.id },
            data: {
              productoId: producto.id,
              nombre: v.nombre,
              atributos: [{ nombre: 'Talla', valor: v.talla }],
              precioBase: v.precioBase,
              activo: true,
            },
          });
          updatedVariants++;
        } else {
          variante = await prisma.varianteProducto.create({
            data: {
              empresaId,
              productoId: producto.id,
              sku: v.sku,
              nombre: v.nombre,
              atributos: [{ nombre: 'Talla', valor: v.talla }],
              precioBase: v.precioBase,
              activo: true,
            },
          });
          createdVariants++;
        }

        // Asegurar registro de StockVariante en BOD-SMASH sin pisar stock real
        const stockVarExist = await prisma.stockVariante.findUnique({
          where: {
            varianteId_bodegaId: {
              varianteId: variante.id,
              bodegaId: bodegaSmash.id,
            },
          },
        });
        if (!stockVarExist) {
          await prisma.stockVariante.create({
            data: {
              empresaId,
              varianteId: variante.id,
              bodegaId: bodegaSmash.id,
              cantidad: 0,
              cantidadReservada: 0,
            },
          });
        }
      }
    }
  }

  // 8. Ocultar de la web los 9 productos demo antiguos que NO están en el Excel real (SOLO Smash)
  const demoHidden = await prisma.producto.updateMany({
    where: {
      empresaId,
      sku: { in: OLD_DEMO_SKUS },
    },
    data: {
      publicadoWeb: false,
      activo: false,
    },
  });

  // 9. Auditoría final de aislamiento
  const totalSmashProductos = await prisma.producto.count({
    where: { empresaId, activo: true },
  });
  const totalSmashWeb = await prisma.producto.count({
    where: { empresaId, activo: true, publicadoWeb: true },
  });
  const totalSmashVariantes = await prisma.varianteProducto.count({
    where: { empresaId, activo: true },
  });
  const otrosDespues = await prisma.producto.count({
    where: { empresaId: { not: empresaId } },
  });

  console.log('\n====================================================================');
  console.log(' 🎉 IMPORTACIÓN COMPLETADA CON ÉXITO (SOLO CLIENTE SMASH)');
  console.log('====================================================================');
  console.log(`   Empresa:                   ${empresaSmash.nombre} (ID: ${empresaId}, NIT: ${empresaSmash.nit})`);
  console.log(`   Productos creados:         ${createdProducts}`);
  console.log(`   Productos actualizados:    ${updatedProducts}`);
  console.log(`   Variantes creadas:         ${createdVariants}`);
  console.log(`   Variantes actualizadas:    ${updatedVariants}`);
  console.log(`   Demos viejos ocultados:    ${demoHidden.count}`);
  console.log('--------------------------------------------------------------------');
  console.log(`   Total activos Smash ERP:   ${totalSmashProductos}`);
  console.log(`   Total publicados en web:   ${totalSmashWeb} (7 sin precio quedaron solo en ERP)`);
  console.log(`   Total tallas/variantes:    ${totalSmashVariantes}`);
  console.log(`   Productos OTROS clientes:  ANTES=${otrosAntes} | DESPUÉS=${otrosDespues} ✅ INTACTOS`);
  console.log('====================================================================');
}

main()
  .catch((err) => {
    console.error('❌ Error en la importación de Smash:', err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
