const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcrypt');

const prisma = new PrismaClient();

async function main() {
  console.log('🔄 Restableciendo contraseña para usuario admin de Smash (NIT: 1234567)...');
  
  const empresa = await prisma.empresa.findFirst({
    where: { nit: '1234567' }
  });

  if (!empresa) {
    console.error('❌ No se encontró la empresa con NIT 1234567.');
    process.exit(1);
  }

  const hash = await bcrypt.hash('Smash2026*', 12);

  const user = await prisma.user.upsert({
    where: {
      empresaId_usuario: {
        empresaId: empresa.id,
        usuario: 'admin'
      }
    },
    update: {
      password: hash,
      loginFallidosConsecutivos: 0,
      loginBloqueadoHasta: null,
      activo: true,
      email: 'admin@smash.com'
    },
    create: {
      empresaId: empresa.id,
      usuario: 'admin',
      email: 'admin@smash.com',
      nombre: 'Administrador Smash',
      password: hash,
      rol: 'admin',
      activo: true
    }
  });

  console.log('====================================================');
  console.log('✅ CONTRASEÑA ACTUALIZADA Y DESBLOQUEADA CON ÉXITO:');
  console.log(`   NIT:        1234567`);
  console.log(`   Usuario:    ${user.usuario}`);
  console.log(`   Contraseña: Smash2026*`);
  console.log('====================================================');
}

main()
  .catch((e) => {
    console.error('❌ Error:', e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
